import { createHash } from 'node:crypto'
import type { getSupabaseAdmin } from '@/lib/supabase'
import { isReviewUuid } from '@/lib/story-review-contract'
import { assertNonSimulatedText } from './ai-capability-gateway'
import {
  APPROVED_TTS_PROVIDERS,
  resolveActiveTtsCapabilityConfig,
  verifyProviderPolicyEvidence,
  type SupportedTtsProvider,
} from './provider-policy-verification'
import { normalizeMistralLanguage } from './quick-transcribe'
import { readStoryReview, StoryReviewError } from './story-review-service'

const MISTRAL_SPEECH_URLS: Record<'eu' | 'us' | 'global', string> = {
  eu: 'https://api.eu.mistral.ai/v1/audio/speech',
  us: 'https://api.us.mistral.ai/v1/audio/speech',
  global: 'https://api.mistral.ai/v1/audio/speech',
}

const MAX_TTS_INPUT_CHARS = 4000
const MAX_CLONE_REF_AUDIO_BYTES = 10 * 1024 * 1024
const MAX_TTS_RESPONSE_BYTES = 16 * 1024 * 1024
const MAX_EVIDENCE_ITEMS = 100
const DEFAULT_PRESET_VOICE_ID = 'gb_jane_neutral'
const ALLOWED_REQUEST_KEYS = new Set([
  'consent',
  'policyVersion',
  'text',
  'voiceMode',
  'voiceId',
  'format',
  'language',
])
const TTS_CONTENT_TYPES = {
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  opus: 'audio/ogg',
} as const

type Environment = Record<string, string | undefined>
type ConfigurationOptions = { env?: Environment; now?: Date }
type Query = PromiseLike<{ data: unknown; error: unknown }> & {
  abortSignal(signal: AbortSignal): Query
  retry(enabled: boolean): Query
}
type Row = Record<string, unknown>

export type StoryTtsFormat = keyof typeof TTS_CONTENT_TYPES
export type StoryTtsVoiceMode = 'preset' | 'story_audio_clone'

export interface StoryTtsConfiguration {
  ready: boolean
  provider: SupportedTtsProvider
  model: string
  region: string
  policyVersion: string | null
  requiresConsent: true
  supportsVoiceCloning: true
  maxChars: number
}

export interface StoryTtsRequest {
  consent: boolean
  policyVersion: string
  text?: string
  voiceMode: StoryTtsVoiceMode
  voiceId?: string
  format: StoryTtsFormat
  language?: string
}

export interface StoryTtsResult {
  audio: Uint8Array<ArrayBuffer>
  contentType: string
  format: StoryTtsFormat
  provider: SupportedTtsProvider
  model: string
  region: string
  policyVersion: string
  charCount: number
}

export class StoryTtsError extends Error {
  constructor(public readonly status: number, public readonly code: string) {
    super(
      code === 'consent_required'
        ? 'Cloud voice synthesis consent is required.'
        : code === 'policy_changed'
          ? 'The voice synthesis policy changed. Reload before consenting.'
          : code === 'source_changed'
            ? 'The story or reference audio changed. Reload before continuing.'
            : status === 400
              ? 'Invalid voice synthesis request.'
              : 'Voice synthesis is unavailable.',
    )
    this.name = 'StoryTtsError'
  }
}

function unavailable(): never { throw new StoryTtsError(503, 'unavailable') }
function invalidOutput(): never { throw new StoryTtsError(502, 'provider_invalid_response') }

function storageConfiguration(env: Environment) {
  try {
    const base = new URL(env.NEXT_PUBLIC_SUPABASE_URL ?? '')
    if (
      (base.protocol !== 'https:' && !(base.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)))
      || base.username || base.password || base.search || base.hash || base.pathname !== '/'
      || !env.SUPABASE_SERVICE_ROLE_KEY || /\s/.test(env.SUPABASE_SERVICE_ROLE_KEY)
    ) {
      unavailable()
    }
    return { base: base.origin, key: env.SUPABASE_SERVICE_ROLE_KEY }
  } catch {
    unavailable()
  }
}

function loadTtsPolicyEvidence(env: Environment, provider: SupportedTtsProvider, modelId: string): unknown {
  if (env.G2_TTS_POLICY_EVIDENCE?.trim()) {
    return JSON.parse(env.G2_TTS_POLICY_EVIDENCE)
  }
  if (env.PROVIDER_POLICY_EVIDENCE_JSON?.trim()) {
    const raw = JSON.parse(env.PROVIDER_POLICY_EVIDENCE_JSON)
    if (!Array.isArray(raw)) return null
    return raw
      .slice(0, MAX_EVIDENCE_ITEMS)
      .find(item => (
        item
        && typeof item === 'object'
        && !Array.isArray(item)
        && (item as Record<string, unknown>).provider === provider
        && (item as Record<string, unknown>).modelId === modelId
      )) ?? null
  }
  return null
}

function policyConfiguration(options: ConfigurationOptions) {
  const env = options.env ?? process.env
  const active = resolveActiveTtsCapabilityConfig(env)
  if (!active) return null
  const apiKey = env[active.apiKeyEnvVar]
  if (env.MEDIA_ASSETS_ENABLED !== 'true' || env.G2_TTS_ENABLED !== 'true' || !apiKey || /\s/.test(apiKey)) return null
  try {
    const candidate = loadTtsPolicyEvidence(env, active.provider, active.modelId)
    if (!candidate) return null
    const verified = verifyProviderPolicyEvidence(candidate, { now: options.now, targetRegion: active.region })
    if (
      !verified.valid
      || !verified.parsed
      || verified.parsed.provider !== active.provider
      || verified.parsed.modelId !== active.modelId
      || verified.parsed.trainingOptOutConfirmed !== true
      || verified.parsed.zeroDataRetentionConfirmed !== true
    ) {
      return null
    }
    const policyVersion = `g2-tts-${createHash('sha256').update(JSON.stringify({ evidence: verified.parsed, region: active.region })).digest('hex')}`
    return { active, apiKey, evidence: verified.parsed, policyVersion }
  } catch {
    return null
  }
}

/** Public readiness never exposes API credentials or account policy documents. */
export function getStoryTtsConfiguration(options: ConfigurationOptions = {}): StoryTtsConfiguration {
  const env = options.env ?? process.env
  const policy = policyConfiguration(options)
  const active = resolveActiveTtsCapabilityConfig(env)
  const fallback = APPROVED_TTS_PROVIDERS.mistral
  const display = active ?? {
    provider: fallback.provider,
    modelId: fallback.defaultModelId,
    region: fallback.defaultRegion,
  }
  return {
    ready: policy !== null,
    provider: display.provider,
    model: display.modelId,
    region: display.region,
    policyVersion: policy?.policyVersion ?? null,
    requiresConsent: true,
    supportsVoiceCloning: true,
    maxChars: MAX_TTS_INPUT_CHARS,
  }
}

/** Validate client TTS request strictly; reject provider/model/url/ref_audio overrides. */
export function parseStoryTtsRequest(raw: unknown): StoryTtsRequest {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new StoryTtsError(400, 'invalid_request')
  }
  const body = raw as Record<string, unknown>
  if (Object.keys(body).some(key => !ALLOWED_REQUEST_KEYS.has(key))) {
    throw new StoryTtsError(400, 'invalid_request')
  }
  if (
    typeof body.consent !== 'boolean'
    || typeof body.policyVersion !== 'string'
    || !body.policyVersion.trim()
    || body.policyVersion.length > 100
  ) {
    throw new StoryTtsError(400, 'invalid_request')
  }

  let text: string | undefined
  if (body.text !== undefined) {
    if (typeof body.text !== 'string' || body.text.includes('\0')) {
      throw new StoryTtsError(400, 'invalid_request')
    }
    const trimmed = body.text.trim()
    if (!trimmed || [...trimmed].length > MAX_TTS_INPUT_CHARS) {
      throw new StoryTtsError(400, 'invalid_request')
    }
    text = trimmed
  }

  const voiceModeRaw = body.voiceMode === undefined ? 'preset' : body.voiceMode
  if (voiceModeRaw !== 'preset' && voiceModeRaw !== 'story_audio_clone') {
    throw new StoryTtsError(400, 'invalid_request')
  }

  const formatRaw = body.format === undefined ? 'mp3' : body.format
  if (formatRaw !== 'mp3' && formatRaw !== 'wav' && formatRaw !== 'opus') {
    throw new StoryTtsError(400, 'invalid_request')
  }

  let voiceId: string | undefined
  if (body.voiceId !== undefined) {
    if (typeof body.voiceId !== 'string' || !/^[A-Za-z0-9._-]{1,100}$/.test(body.voiceId)) {
      throw new StoryTtsError(400, 'invalid_request')
    }
    voiceId = body.voiceId
  }

  let language: string | undefined
  if (body.language !== undefined) {
    if (typeof body.language !== 'string' || body.language.length > 35) {
      throw new StoryTtsError(400, 'invalid_request')
    }
    language = body.language
  }

  return {
    consent: body.consent,
    policyVersion: body.policyVersion.trim(),
    ...(text !== undefined ? { text } : {}),
    voiceMode: voiceModeRaw,
    ...(voiceId !== undefined ? { voiceId } : {}),
    format: formatRaw,
    ...(language !== undefined ? { language } : {}),
  }
}

type ExecutionOptions = ConfigurationOptions & {
  admin: ReturnType<typeof getSupabaseAdmin>
  fetch?: typeof fetch
  signal?: AbortSignal
  timeoutMs?: number
}

function operationScope(caller: AbortSignal | undefined, timeoutMs: number) {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60_000) unavailable()
  const controller = new AbortController()
  const abort = () => controller.abort()
  caller?.addEventListener('abort', abort, { once: true })
  if (caller?.aborted) abort()
  const timer = setTimeout(abort, timeoutMs)
  return {
    signal: controller.signal,
    async wait<T>(promise: PromiseLike<T>): Promise<T> {
      let rejectAbort: () => void = () => {}
      const interrupted = new Promise<never>((_, reject) => {
        rejectAbort = () => reject(new StoryTtsError(503, 'unavailable'))
        controller.signal.addEventListener('abort', rejectAbort, { once: true })
        if (controller.signal.aborted) rejectAbort()
      })
      try {
        const result = await Promise.race([promise, interrupted])
        if (controller.signal.aborted) unavailable()
        return result
      } finally {
        controller.signal.removeEventListener('abort', rejectAbort)
      }
    },
    close() {
      clearTimeout(timer)
      caller?.removeEventListener('abort', abort)
      abort()
    },
  }
}

type Scope = ReturnType<typeof operationScope>

function row(data: unknown): Row {
  if (!data || typeof data !== 'object' || Array.isArray(data)) unavailable()
  return data as Row
}

async function query(builder: Query, scope: Scope): Promise<unknown> {
  const result = await scope.wait(builder.abortSignal(scope.signal).retry(false))
  if (result.error) unavailable()
  return result.data
}

async function boundedBytes(response: Response, limit: number, scope: Scope, provider: boolean): Promise<Uint8Array<ArrayBuffer>> {
  const fail = () => (provider ? invalidOutput() : unavailable())
  const declared = response.headers.get('content-length')
  const encoding = response.headers.get('content-encoding')
  if (
    response.status !== 200
    || response.redirected
    || !response.body
    || (declared !== null && (!/^[1-9][0-9]*$/.test(declared) || Number(declared) > limit))
    || (encoding !== null && encoding !== 'identity')
  ) {
    void response.body?.cancel().catch(() => {})
    if (provider && response.status !== 200) throw new StoryTtsError(502, 'provider_unavailable')
    fail()
  }
  const reader = response.body!.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const item = await scope.wait(reader.read())
      if (item.done) break
      if (!(item.value instanceof Uint8Array) || item.value.byteLength > limit - size) fail()
      size += item.value.byteLength
      chunks.push(item.value)
    }
    if (!size || (declared !== null && Number(declared) !== size)) fail()
    const bytes = new Uint8Array(new ArrayBuffer(size))
    let offset = 0
    for (const chunk of chunks) {
      bytes.set(chunk, offset)
      offset += chunk.byteLength
    }
    return bytes
  } finally {
    void reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

/** Synthesize authorized story narration via Mistral Voxtral TTS 3.1 under strict Pay-as-you-go + ZDR policy. */
export async function synthesizeStoryAudio(
  actorId: string,
  storyId: string,
  input: StoryTtsRequest,
  options: ExecutionOptions,
): Promise<StoryTtsResult> {
  if (typeof window !== 'undefined' || !isReviewUuid(actorId) || !isReviewUuid(storyId)) {
    throw new StoryTtsError(400, 'invalid_request')
  }
  const request = parseStoryTtsRequest(input)
  const policy = policyConfiguration(options)
  if (!policy) unavailable()
  if (request.policyVersion !== policy.policyVersion) throw new StoryTtsError(409, 'policy_changed')
  if (!request.consent) throw new StoryTtsError(403, 'consent_required')

  const env = options.env ?? process.env
  const scope = operationScope(options.signal, options.timeoutMs ?? 60_000)
  const fetcher = options.fetch ?? fetch
  const fetchOwned = async (url: string, init: RequestInit) => {
    const pending = fetcher(url, { ...init, redirect: 'error', cache: 'no-store', signal: scope.signal })
    void pending.then(response => {
      if (scope.signal.aborted) void response.body?.cancel().catch(() => {})
    }, () => {})
    return scope.wait(pending)
  }

  try {
    await scope.wait(readStoryReview(actorId, storyId, { admin: options.admin, signal: scope.signal }))
    const story = row(await query(
      options.admin.from('stories').select('id,project_id,status,transcript,audio_url').eq('id', storyId).maybeSingle(),
      scope,
    ))
    if (story.id !== storyId || !isReviewUuid(story.project_id) || story.status === 'deleted') {
      unavailable()
    }

    const text = request.text ?? (typeof story.transcript === 'string' ? story.transcript.trim() : '')
    const charCount = [...text].length
    if (!text || charCount > MAX_TTS_INPUT_CHARS) {
      throw new StoryTtsError(400, 'invalid_request')
    }
    try {
      assertNonSimulatedText(text)
    } catch {
      throw new StoryTtsError(400, 'invalid_request')
    }

    const subjects: string[] = [storyId, story.project_id]
    let refAudioBase64: string | undefined

    if (request.voiceMode === 'story_audio_clone') {
      const storage = storageConfiguration(env)
      const match = typeof story.audio_url === 'string'
        ? /^\/api\/media\/assets\/([a-f0-9-]+)\/play$/i.exec(story.audio_url)
        : null
      if (!match || !isReviewUuid(match[1])) throw new StoryTtsError(409, 'source_changed')

      const asset = row(await query(
        options.admin.from('media_assets').select('*').eq('id', match[1]).maybeSingle(),
        scope,
      ))
      if (
        asset.id !== match[1]
        || asset.story_id !== storyId
        || asset.project_id !== story.project_id
        || asset.state !== 'ready'
        || !['original_audio', 'derived_audio'].includes(String(asset.kind))
        || !Number.isSafeInteger(asset.byte_size)
        || Number(asset.byte_size) < 1
        || Number(asset.byte_size) > MAX_CLONE_REF_AUDIO_BYTES
        || typeof asset.sha256 !== 'string'
        || !/^[a-f0-9]{64}$/.test(asset.sha256)
        || !['saga', 'audio-recordings', 'recording-candidates'].includes(String(asset.bucket))
        || typeof asset.object_key !== 'string'
        || asset.object_key.length > 1024
        || /[\\\x00-\x1f\x7f]/.test(asset.object_key)
        || asset.object_key.split('/').some(part => !part || part === '.' || part === '..')
        || asset.tombstone_at != null
      ) {
        throw new StoryTtsError(409, 'source_changed')
      }

      subjects.push(asset.id as string)
      if (asset.bucket === 'recording-candidates') {
        const candidates = await query(
          options.admin
            .from('recording_output_candidates')
            .select('session_id,asset_id,project_id,bucket,object_key,state')
            .eq('asset_id', asset.id)
            .limit(2),
          scope,
        )
        if (!Array.isArray(candidates) || candidates.length !== 1) unavailable()
        const candidate = row(candidates[0])
        if (
          !isReviewUuid(candidate.session_id)
          || candidate.project_id !== asset.project_id
          || candidate.bucket !== asset.bucket
          || candidate.object_key !== asset.object_key
          || candidate.state !== 'prepared'
        ) {
          unavailable()
        }
        subjects.push(candidate.session_id)
      }

      const preTombstones = await query(
        options.admin
          .from('deletion_requests')
          .select('subject_id,tombstone_at')
          .eq('project_id', story.project_id)
          .in('subject_id', subjects)
          .not('tombstone_at', 'is', null),
        scope,
      )
      if (!Array.isArray(preTombstones)) unavailable()
      if (preTombstones.length > 0) throw new StoryTtsError(409, 'source_changed')

      const path = [asset.bucket as string, ...(asset.object_key as string).split('/')].map(encodeURIComponent).join('/')
      const refBytes = await boundedBytes(
        await fetchOwned(`${storage.base}/storage/v1/object/${path}`, {
          method: 'GET',
          headers: { Authorization: `Bearer ${storage.key}`, apikey: storage.key, 'Accept-Encoding': 'identity' },
        }),
        asset.byte_size as number,
        scope,
        false,
      )
      if (
        refBytes.byteLength !== asset.byte_size
        || createHash('sha256').update(refBytes).digest('hex') !== asset.sha256
      ) {
        unavailable()
      }
      refAudioBase64 = Buffer.from(refBytes).toString('base64')
    } else {
      const tombstones = await query(
        options.admin
          .from('deletion_requests')
          .select('subject_id,tombstone_at')
          .eq('project_id', story.project_id)
          .in('subject_id', subjects)
          .not('tombstone_at', 'is', null),
        scope,
      )
      if (!Array.isArray(tombstones)) unavailable()
      if (tombstones.length > 0) throw new StoryTtsError(409, 'source_changed')
    }

    const payload: Record<string, unknown> = {
      model: policy.active.modelId,
      input: text,
      response_format: request.format,
    }
    if (request.voiceMode === 'story_audio_clone' && refAudioBase64) {
      payload.ref_audio = refAudioBase64
    } else {
      payload.voice_id = request.voiceId || env.G2_TTS_DEFAULT_VOICE_ID?.trim() || DEFAULT_PRESET_VOICE_ID
    }
    const normalizedLanguage = normalizeMistralLanguage(request.language)
    if (normalizedLanguage) payload.language = normalizedLanguage

    const response = await fetchOwned(MISTRAL_SPEECH_URLS[policy.active.region as 'eu' | 'us' | 'global'], {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${policy.apiKey}`,
        'Content-Type': 'application/json',
        'Accept-Encoding': 'identity',
      },
      body: JSON.stringify(payload),
    })

    const audio = await boundedBytes(response, MAX_TTS_RESPONSE_BYTES, scope, true)
    return {
      audio,
      contentType: TTS_CONTENT_TYPES[request.format],
      format: request.format,
      provider: policy.active.provider,
      model: policy.active.modelId,
      region: policy.active.region,
      policyVersion: policy.policyVersion,
      charCount,
    }
  } catch (error) {
    if (error instanceof StoryTtsError && !scope.signal.aborted) throw error
    if (error instanceof StoryReviewError && !scope.signal.aborted) throw error
    unavailable()
  } finally {
    scope.close()
  }
}
