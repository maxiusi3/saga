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

async function withRetry<T>(fn: () => Promise<T>, retries = 2): Promise<T> {
  try {
    return await fn()
  } catch (err) {
    if (retries <= 0 || err instanceof InvalidAIResponseError) throw err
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

export async function transcribeAudioBuffer({
  buffer,
  filename,
  mimeType,
  language,
}: TranscribeAudioInput): Promise<TranscribeAudioOutput> {
  const config = getQuickTranscriptionConfig()
  if (!config) {
    throw new TranscriptionConfigError()
  }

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
    const response = await fetch(config.endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: outForm,
    })

    if (!response.ok) {
      const errorBody = await safeJson(response)
      const { status } = response
      console.error(`${providerLabel} API error: ${status}`, errorBody)
      if (status === 401) {
        throw new Error(`Unauthorized: Invalid ${providerLabel} API key.`)
      }
      if (status === 429) {
        throw new Error('Rate limit exceeded. Please try again later.')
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
