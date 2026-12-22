/** @jest-environment node */
import {
  getQuickTranscriptionConfig,
  getQuickTranscriptionFallbackConfig,
  normalizeMistralLanguage,
  transcribeAudioBuffer,
  TranscriptionConfigError,
} from '../quick-transcribe'

describe('quick transcription provider resolution', () => {
  const originalEnv = process.env
  const originalFetch = global.fetch

  beforeEach(() => {
    process.env = { ...originalEnv }
    for (const key of [
      'ASR_PROVIDER',
      'MISTRAL_API_KEY',
      'MISTRAL_ASR_MODEL',
      'MISTRAL_ASR_REGION',
      'G2_ASR_MODEL',
      'G2_ASR_REGION',
      'SILICONFLOW_API_KEY',
      'SILICONFLOW_MODEL',
    ]) {
      delete process.env[key]
    }
  })

  afterEach(() => {
    process.env = originalEnv
    global.fetch = originalFetch
  })

  it('normalizes locale tags to Mistral ISO language hints and omits auto or invalid tags', () => {
    expect(normalizeMistralLanguage('zh-CN')).toBe('zh')
    expect(normalizeMistralLanguage('zh-TW')).toBe('zh')
    expect(normalizeMistralLanguage('en-US')).toBe('en')
    expect(normalizeMistralLanguage('yue-HK')).toBe('yue')
    expect(normalizeMistralLanguage('auto')).toBeUndefined()
    expect(normalizeMistralLanguage('')).toBeUndefined()
    expect(normalizeMistralLanguage('invalid_12345')).toBeUndefined()
  })

  it('auto-prefers Mistral global with voxtral-small-transcribe-3-1 when MISTRAL_API_KEY is configured', () => {
    expect(
      getQuickTranscriptionConfig({
        MISTRAL_API_KEY: 'sk-mistral-test',
        SILICONFLOW_API_KEY: 'sk-siliconflow-test',
      }),
    ).toEqual({
      provider: 'mistral',
      apiKey: 'sk-mistral-test',
      endpoint: 'https://api.mistral.ai/v1/audio/transcriptions',
      model: 'voxtral-small-transcribe-3-1',
      region: 'global',
    })
  })

  it('falls back to SiliconFlow when only SILICONFLOW_API_KEY is set or ASR_PROVIDER=siliconflow', () => {
    expect(
      getQuickTranscriptionConfig({
        SILICONFLOW_API_KEY: 'sk-siliconflow-test',
      }),
    ).toEqual({
      provider: 'siliconflow',
      apiKey: 'sk-siliconflow-test',
      endpoint: 'https://api.siliconflow.cn/v1/audio/transcriptions',
      model: 'FunAudioLLM/SenseVoiceSmall',
    })

    expect(
      getQuickTranscriptionConfig({
        ASR_PROVIDER: 'siliconflow',
        MISTRAL_API_KEY: 'sk-mistral-test',
        SILICONFLOW_API_KEY: 'sk-siliconflow-test',
        SILICONFLOW_MODEL: 'TeleAI/TeleSpeechASR',
      }),
    ).toEqual({
      provider: 'siliconflow',
      apiKey: 'sk-siliconflow-test',
      endpoint: 'https://api.siliconflow.cn/v1/audio/transcriptions',
      model: 'TeleAI/TeleSpeechASR',
    })
  })

  it('respects Mistral region and approved model overrides and fails closed on invalid settings', () => {
    expect(
      getQuickTranscriptionConfig({
        MISTRAL_API_KEY: 'sk-mistral-test',
        MISTRAL_ASR_REGION: 'eu',
        MISTRAL_ASR_MODEL: 'voxtral-mini-transcribe-3-1',
      }),
    ).toEqual({
      provider: 'mistral',
      apiKey: 'sk-mistral-test',
      endpoint: 'https://api.eu.mistral.ai/v1/audio/transcriptions',
      model: 'voxtral-mini-transcribe-3-1',
      region: 'eu',
    })

    expect(
      getQuickTranscriptionConfig({
        MISTRAL_API_KEY: 'sk-mistral-test',
        MISTRAL_ASR_REGION: 'us',
      })?.endpoint,
    ).toBe('https://api.us.mistral.ai/v1/audio/transcriptions')

    expect(
      getQuickTranscriptionConfig({
        MISTRAL_API_KEY: 'sk-mistral-test',
        G2_ASR_REGION: 'eu',
        G2_ASR_MODEL: 'voxtral-mini-transcribe-3-1',
      }),
    ).toMatchObject({
      region: 'global',
      model: 'voxtral-small-transcribe-3-1',
    })

    expect(getQuickTranscriptionConfig({ ASR_PROVIDER: 'unknown', MISTRAL_API_KEY: 'sk-mistral-test' })).toBeNull()
    expect(getQuickTranscriptionConfig({ MISTRAL_API_KEY: 'sk-mistral-test', MISTRAL_ASR_MODEL: 'mistral-large-latest' })).toBeNull()
    expect(getQuickTranscriptionConfig({ MISTRAL_API_KEY: 'sk-mistral-test', MISTRAL_ASR_REGION: 'ap-east-1' })).toBeNull()
    expect(getQuickTranscriptionConfig({ MISTRAL_API_KEY: 'bad key with space' })).toBeNull()
  })

  it('sends normalized language and model to the pinned global Mistral endpoint', async () => {
    process.env.MISTRAL_API_KEY = 'sk-mistral-live-test'
    const fetchMock = jest.fn(async () => new Response(JSON.stringify({ text: '你好', language: 'zh' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }))
    global.fetch = fetchMock as unknown as typeof fetch

    const result = await transcribeAudioBuffer({
      buffer: new Uint8Array([1, 2, 3]).buffer,
      filename: 'clip.webm',
      mimeType: 'audio/webm',
      language: 'zh-CN',
    })

    expect(result).toEqual({ text: '你好', language: 'zh' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.mistral.ai/v1/audio/transcriptions')
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer sk-mistral-live-test')
    const form = init.body as FormData
    expect(form.get('model')).toBe('voxtral-small-transcribe-3-1')
    expect(form.get('language')).toBe('zh')
  })

  it('omits language field on Mistral when language is auto', async () => {
    process.env.MISTRAL_API_KEY = 'sk-mistral-live-test'
    const fetchMock = jest.fn(async () => new Response(JSON.stringify({ text: 'Hello', language: 'en' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }))
    global.fetch = fetchMock as unknown as typeof fetch

    await transcribeAudioBuffer({
      buffer: new Uint8Array([1, 2, 3]).buffer,
      filename: 'clip.webm',
      mimeType: 'audio/webm',
      language: 'auto',
    })

    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    const form = init.body as FormData
    expect(form.has('language')).toBe(false)
  })

  it('throws TranscriptionConfigError when no transcription key is configured', async () => {
    await expect(
      transcribeAudioBuffer({
        buffer: new Uint8Array([1, 2, 3]).buffer,
        filename: 'clip.webm',
        mimeType: 'audio/webm',
        language: 'en',
      }),
    ).rejects.toThrow(TranscriptionConfigError)
  })

  it('fails fast to SiliconFlow on Mistral 429 when both keys are set and ASR_PROVIDER is unset', async () => {
    process.env.MISTRAL_API_KEY = 'sk-mistral-live-test'
    process.env.SILICONFLOW_API_KEY = 'sk-siliconflow-fallback'
    const fetchMock = jest.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'rate limit' }), { status: 429 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ text: '回退转写成功', language: 'zh' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }))
    global.fetch = fetchMock as unknown as typeof fetch

    const result = await transcribeAudioBuffer({
      buffer: new Uint8Array([1, 2, 3]).buffer,
      filename: 'clip.webm',
      mimeType: 'audio/webm',
      language: 'zh-CN',
    })

    expect(result).toEqual({ text: '回退转写成功', language: 'zh' })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe('https://api.mistral.ai/v1/audio/transcriptions')
    expect((fetchMock.mock.calls[1] as unknown as [string])[0]).toBe('https://api.siliconflow.cn/v1/audio/transcriptions')
    expect((fetchMock.mock.calls[1] as unknown as [string, RequestInit])[1].body).toBeInstanceOf(FormData)
  })

  it('falls back to SiliconFlow on Mistral 503 after exhausting primary retries', async () => {
    process.env.MISTRAL_API_KEY = 'sk-mistral-live-test'
    process.env.SILICONFLOW_API_KEY = 'sk-siliconflow-fallback'
    const fetchMock = jest.fn()
      .mockResolvedValueOnce(new Response('unavailable', { status: 503 }))
      .mockResolvedValueOnce(new Response('unavailable', { status: 503 }))
      .mockResolvedValueOnce(new Response('unavailable', { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ text: '备援成功', language: 'zh' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }))
    global.fetch = fetchMock as unknown as typeof fetch

    const result = await transcribeAudioBuffer({
      buffer: new Uint8Array([1, 2, 3]).buffer,
      filename: 'clip.webm',
      mimeType: 'audio/webm',
      language: 'zh-CN',
    })

    expect(result).toEqual({ text: '备援成功', language: 'zh' })
    expect(fetchMock).toHaveBeenCalledTimes(4)
    expect((fetchMock.mock.calls[3] as unknown as [string])[0]).toBe('https://api.siliconflow.cn/v1/audio/transcriptions')
  })

  it('does not fall back when ASR_PROVIDER=mistral is explicitly pinned', async () => {
    process.env.ASR_PROVIDER = 'mistral'
    process.env.MISTRAL_API_KEY = 'sk-mistral-live-test'
    process.env.SILICONFLOW_API_KEY = 'sk-siliconflow-fallback'

    const primary = getQuickTranscriptionConfig()!
    expect(getQuickTranscriptionFallbackConfig(primary)).toBeNull()

    const fetchMock = jest.fn(async () => new Response('rate limit', { status: 429 }))
    global.fetch = fetchMock as unknown as typeof fetch

    await expect(
      transcribeAudioBuffer({
        buffer: new Uint8Array([1, 2, 3]).buffer,
        filename: 'clip.webm',
        mimeType: 'audio/webm',
        language: 'zh-CN',
      }),
    ).rejects.toThrow('Rate limit exceeded. Please try again later.')
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('throws rate limit error on Mistral 429 when no SiliconFlow fallback key exists', async () => {
    process.env.MISTRAL_API_KEY = 'sk-mistral-live-test'
    const fetchMock = jest.fn(async () => new Response('rate limit', { status: 429 }))
    global.fetch = fetchMock as unknown as typeof fetch

    await expect(
      transcribeAudioBuffer({
        buffer: new Uint8Array([1, 2, 3]).buffer,
        filename: 'clip.webm',
        mimeType: 'audio/webm',
        language: 'zh-CN',
      }),
    ).rejects.toThrow('Rate limit exceeded. Please try again later.')
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })
})
