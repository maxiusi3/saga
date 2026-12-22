import { InvalidAIResponseError, parseTranscriptionResponse } from '@/lib/ai-response'

const SILICONFLOW_ENDPOINT = 'https://api.siliconflow.cn/v1/audio/transcriptions'
const MISTRAL_TRANSCRIPTION_ENDPOINTS: Record<'eu' | 'us' | 'global', string> = {
  eu: 'https://api.eu.mistral.ai/v1/audio/transcriptions',
  us: 'https://api.us.mistral.ai/v1/audio/transcriptions',
  global: 'https://api.mistral.ai/v1/audio/transcriptions',
}
const APPROVED_MISTRAL_QUICK_MODELS = new Set([
  'voxtral-small-transcribe-3-1',
  'voxtral-mini-transcribe-3-1',
])

export interface QuickTranscriptionConfig {
  provider: 'mistral' | 'siliconflow'
  apiKey: string
  endpoint: string
  model: string
  region?: 'eu' | 'us' | 'global'
}

export class TranscriptionConfigError extends Error {
  constructor() {
    super('Server configuration error: Missing transcription API key.')
    this.name = 'TranscriptionConfigError'
  }
}

/** Normalize BCP-47 / locale tags into Mistral Voxtral ISO 639-1/639-3 hints; omit auto/invalid values. */
export function normalizeMistralLanguage(raw?: string): string | undefined {
  if (typeof raw !== 'string') return undefined
  const normalized = raw.trim().toLowerCase()
  if (!normalized || normalized === 'auto') return undefined
  if (normalized === 'yue' || normalized.startsWith('yue-') || normalized.startsWith('yue_')) {
    return 'yue'
  }
  const base = normalized.split(/[-_]/)[0]
  return /^[a-z]{2,3}$/.test(base) ? base : undefined
}

function buildMistralQuickConfig(env: Record<string, string | undefined>): QuickTranscriptionConfig | null {
  const apiKey = env.MISTRAL_API_KEY?.trim()
  if (!apiKey || /\s/.test(apiKey)) return null
  const region = (env.MISTRAL_ASR_REGION || 'global').trim().toLowerCase()
  if (region !== 'eu' && region !== 'us' && region !== 'global') return null
  const model = (env.MISTRAL_ASR_MODEL || 'voxtral-small-transcribe-3-1').trim()
  if (!APPROVED_MISTRAL_QUICK_MODELS.has(model)) return null
  return {
    provider: 'mistral',
    apiKey,
    endpoint: MISTRAL_TRANSCRIPTION_ENDPOINTS[region],
    model,
    region,
  }
}

function buildSiliconFlowQuickConfig(env: Record<string, string | undefined>): QuickTranscriptionConfig | null {
  const apiKey = env.SILICONFLOW_API_KEY?.trim()
  if (!apiKey || /\s/.test(apiKey)) return null
  return {
    provider: 'siliconflow',
    apiKey,
    endpoint: SILICONFLOW_ENDPOINT,
    model: env.SILICONFLOW_MODEL?.trim() || 'FunAudioLLM/SenseVoiceSmall',
  }
}

/** Resolve quick-transcription provider config; auto-prefers Mistral when MISTRAL_API_KEY is configured. */
export function getQuickTranscriptionConfig(
  env: Record<string, string | undefined> = process.env,
): QuickTranscriptionConfig | null {
  const explicitProvider = env.ASR_PROVIDER?.trim().toLowerCase()
  if (explicitProvider === 'mistral') return buildMistralQuickConfig(env)
  if (explicitProvider === 'siliconflow') return buildSiliconFlowQuickConfig(env)
  if (explicitProvider) return null
  return env.MISTRAL_API_KEY?.trim()
    ? buildMistralQuickConfig(env)
    : buildSiliconFlowQuickConfig(env)
}

class ProviderFallbackError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly failFast = false,
  ) {
    super(message)
    this.name = 'ProviderFallbackError'
  }
}

/** Resolve automatic SiliconFlow fallback when Mistral is primary and ASR_PROVIDER is not pinned. */
export function getQuickTranscriptionFallbackConfig(
  primary: QuickTranscriptionConfig,
  env: Record<string, string | undefined> = process.env,
): QuickTranscriptionConfig | null {
  if (env.ASR_PROVIDER?.trim()) return null
  if (primary.provider !== 'mistral') return null
  return buildSiliconFlowQuickConfig(env)
}

async function withRetry<T>(fn: () => Promise<T>, retries = 2): Promise<T> {
  try {
    return await fn()
  } catch (err) {
    if (
      retries <= 0
      || err instanceof InvalidAIResponseError
      || (err instanceof ProviderFallbackError && err.failFast)
    ) {
      throw err
    }
    const delay = (3 - retries) * 800
    await new Promise((resolve) => setTimeout(resolve, delay))
    return withRetry(fn, retries - 1)
  }
}

async function safeJson(res: Response) {
  try {
    return await res.json()
  } catch {
    try {
      return await res.text()
    } catch {
      return ''
    }
  }
}

export interface TranscribeAudioInput {
  buffer: ArrayBuffer
  filename: string
  mimeType: string
  language: string
}

export type TranscribeAudioOutput = ReturnType<typeof parseTranscriptionResponse> & {
  language: string
}

async function callTranscriptionProvider(
  config: QuickTranscriptionConfig,
  { buffer, filename, mimeType, language }: TranscribeAudioInput,
  { failFastOnQuota }: { failFastOnQuota: boolean },
): Promise<TranscribeAudioOutput> {
  const outForm = new FormData()
  const audioBlob = new Blob([buffer], { type: mimeType })
  outForm.append('file', audioBlob, filename)
  outForm.append('model', config.model)
  if (config.provider === 'mistral') {
    const normalizedLang = normalizeMistralLanguage(language)
    if (normalizedLang) outForm.append('language', normalizedLang)
  } else {
    outForm.append('language', language)
  }

  const providerLabel = config.provider === 'mistral' ? 'Mistral' : 'SiliconFlow'
  console.log(`Transcribing audio of size ${buffer.byteLength} bytes using ${providerLabel} model ${config.model}`)

  const doRequest = async (): Promise<TranscribeAudioOutput> => {
    let response: Response
    try {
      response = await fetch(config.endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
        },
        body: outForm,
      })
    } catch (networkErr) {
      const message = networkErr instanceof Error ? networkErr.message : `${providerLabel} API network error`
      throw new ProviderFallbackError(message, undefined, false)
    }

    if (!response.ok) {
      const errorBody = await safeJson(response)
      const { status } = response
      console.error(`${providerLabel} API error: ${status}`, errorBody)
      if (status === 401) {
        throw new Error(`Unauthorized: Invalid ${providerLabel} API key.`)
      }
      if (status === 429) {
        throw new ProviderFallbackError('Rate limit exceeded. Please try again later.', 429, failFastOnQuota)
      }
      if (status === 402) {
        throw new ProviderFallbackError(`${providerLabel} API request failed with status ${status}`, 402, failFastOnQuota)
      }
      if (status >= 500) {
        throw new ProviderFallbackError(`${providerLabel} API request failed with status ${status}`, status, false)
      }
      throw new Error(`${providerLabel} API request failed with status ${status}`)
    }

    const data = await response.json()
    const result = parseTranscriptionResponse(data)
    const detectedLanguage = data.language || language
    return { ...result, language: detectedLanguage }
  }

  return withRetry(doRequest, 2)
}

export async function transcribeAudioBuffer(input: TranscribeAudioInput): Promise<TranscribeAudioOutput> {
  const config = getQuickTranscriptionConfig()
  if (!config) {
    throw new TranscriptionConfigError()
  }

  const fallback = getQuickTranscriptionFallbackConfig(config)
  try {
    return await callTranscriptionProvider(config, input, { failFastOnQuota: Boolean(fallback) })
  } catch (err) {
    if (fallback && err instanceof ProviderFallbackError) {
      console.warn('Mistral transcription rate-limited/unavailable; falling back to SiliconFlow')
      return callTranscriptionProvider(fallback, input, { failFastOnQuota: false })
    }
    throw err
  }
}
