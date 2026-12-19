/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server'

const mockIsTextAiConfigured = jest.fn()
const mockRunAiTask = jest.fn()
const mockTranscribeAudioBuffer = jest.fn()

jest.mock('@/lib/server/ai-runner', () => ({
  isTextAiConfigured: (...args: unknown[]) => mockIsTextAiConfigured(...args),
  runAiTask: (...args: unknown[]) => mockRunAiTask(...args),
}))

jest.mock('@/lib/server/siliconflow-transcribe', () => ({
  transcribeAudioBuffer: (...args: unknown[]) => mockTranscribeAudioBuffer(...args),
  TranscriptionConfigError: class TranscriptionConfigError extends Error {},
}))

let ipCounter = 0
function nextIp() {
  ipCounter += 1
  return `198.18.0.${ipCounter}`
}

async function loadRoute() {
  return import('../route')
}

describe('/api/first-story/preview', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockIsTextAiConfigured.mockReturnValue(true)
    mockRunAiTask.mockResolvedValue({
      output: {
        title: 'AI Title',
        summary: 'AI Summary',
        comfortNote: 'Warm note',
        followUpQuestions: ['Q1?', 'Q2?', 'Q3?'],
      },
      metadata: {},
    })
    mockTranscribeAudioBuffer.mockResolvedValue({
      text: 'This is a real spoken family story about our Sunday dinner.',
      language: 'en',
    })
  })

  it('returns AI-structured output in sample mode', async () => {
    const { POST } = await loadRoute()
    const res = await POST(
      new NextRequest('http://localhost/api/first-story/preview', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': nextIp() },
        body: JSON.stringify({ mode: 'sample', sampleId: 'rainy-bicycle-lunch', locale: 'en' }),
      }),
    )
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.mode).toBe('ai')
    expect(json.title).toBe('AI Title')
    expect(json.followUpQuestions).toHaveLength(3)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
  })

  it('falls back cleanly when AI is unavailable in sample mode', async () => {
    mockIsTextAiConfigured.mockReturnValueOnce(false)
    const { POST } = await loadRoute()
    const res = await POST(
      new NextRequest('http://localhost/api/first-story/preview', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': nextIp() },
        body: JSON.stringify({ mode: 'sample', sampleId: 'rainy-bicycle-lunch', locale: 'zh-CN' }),
      }),
    )
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.mode).toBe('fallback')
    expect(json.title).toBeTruthy()
    expect(json.followUpQuestions.length).toBeGreaterThanOrEqual(3)
  })

  it('validates text mode minimum length with 400', async () => {
    const { POST } = await loadRoute()
    const res = await POST(
      new NextRequest('http://localhost/api/first-story/preview', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': nextIp() },
        body: JSON.stringify({ mode: 'text', transcript: 'short', locale: 'en' }),
      }),
    )
    expect(res.status).toBe(400)
  })

  it('transcribes multipart audio and returns structured preview', async () => {
    const { POST } = await loadRoute()
    const form = new FormData()
    form.append('audio', new File([new Uint8Array(1024)], 'clip.webm', { type: 'audio/webm' }))
    form.append('locale', 'en')
    form.append('relation', 'mom')

    const res = await POST(
      new NextRequest('http://localhost/api/first-story/preview', {
        method: 'POST',
        headers: { 'x-forwarded-for': nextIp() },
        body: form,
      }),
    )
    expect(res.status).toBe(200)
    expect(mockTranscribeAudioBuffer).toHaveBeenCalledTimes(1)
    const json = await res.json()
    expect(json.title).toBe('AI Title')
    expect(json.transcript).toContain('Sunday dinner')
  })

  it('rejects audio uploads larger than 2MB with 413', async () => {
    const { POST } = await loadRoute()
    const form = new FormData()
    form.append('audio', new File([new Uint8Array(2 * 1024 * 1024 + 10)], 'big.webm', { type: 'audio/webm' }))
    const res = await POST(
      new NextRequest('http://localhost/api/first-story/preview', {
        method: 'POST',
        headers: { 'x-forwarded-for': nextIp() },
        body: form,
      }),
    )
    expect(res.status).toBe(413)
    expect(mockTranscribeAudioBuffer).not.toHaveBeenCalled()
  })

  it('rate limits repeated requests from the same IP with 429', async () => {
    const { POST } = await loadRoute()
    const ip = '198.18.99.5'
    let status = 0
    for (let i = 0; i < 9; i += 1) {
      const res = await POST(
        new NextRequest('http://localhost/api/first-story/preview', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
          body: JSON.stringify({ mode: 'sample', sampleId: 'rainy-bicycle-lunch', locale: 'en' }),
        }),
      )
      status = res.status
    }
    expect(status).toBe(429)
  })
})
