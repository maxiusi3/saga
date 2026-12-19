import { InvalidAIResponseError, parseTranscriptionResponse } from '@/lib/ai-response'

const SILICONFLOW_ENDPOINT = 'https://api.siliconflow.cn/v1/audio/transcriptions'

export class TranscriptionConfigError extends Error {
  constructor() {
    super('Server configuration error: Missing SiliconFlow API key.')
    this.name = 'TranscriptionConfigError'
  }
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
  const apiKey = process.env.SILICONFLOW_API_KEY
  const model = process.env.SILICONFLOW_MODEL || 'FunAudioLLM/SenseVoiceSmall'

  if (!apiKey) {
    throw new TranscriptionConfigError()
  }

  const outForm = new FormData()
  const audioBlob = new Blob([buffer], { type: mimeType })
  outForm.append('file', audioBlob, filename)
  outForm.append('model', model)
  outForm.append('language', language)

  console.log(`Transcribing audio of size ${buffer.byteLength} bytes using model ${model}`)

  const doRequest = async (): Promise<TranscribeAudioOutput> => {
    const response = await fetch(SILICONFLOW_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body: outForm,
    })

    if (!response.ok) {
      const errorBody = await safeJson(response)
      const { status } = response
      console.error(`SiliconFlow API error: ${status}`, errorBody)
      if (status === 401) {
        throw new Error('Unauthorized: Invalid SiliconFlow API key.')
      }
      if (status === 429) {
        throw new Error('Rate limit exceeded. Please try again later.')
      }
      throw new Error(`SiliconFlow API request failed with status ${status}`)
    }

    const data = await response.json()
    const result = parseTranscriptionResponse(data)
    const detectedLanguage = data.language || language
    return { ...result, language: detectedLanguage }
  }

  return withRetry(doRequest, 2)
}
