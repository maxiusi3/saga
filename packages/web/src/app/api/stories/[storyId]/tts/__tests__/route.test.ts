/** @jest-environment node */
import { NextRequest, NextResponse } from 'next/server'
import { GET, POST } from '../route'

const mockAuth = jest.fn()
const mockAdmin = jest.fn()
const mockReadReview = jest.fn()
const mockSynthesize = jest.fn()

jest.mock('@/lib/server/auth', () => ({ getAuthenticatedUser: (...args: unknown[]) => mockAuth(...args) }))
jest.mock('@/lib/supabase', () => ({ getSupabaseAdmin: () => mockAdmin() }))
jest.mock('@/lib/server/story-review-service', () => ({
  ...jest.requireActual('@/lib/server/story-review-service'),
  readStoryReview: (...args: unknown[]) => mockReadReview(...args),
}))
jest.mock('@/lib/server/story-tts', () => ({
  ...jest.requireActual('@/lib/server/story-tts'),
  synthesizeStoryAudio: (...args: unknown[]) => mockSynthesize(...args),
}))

const storyId = '11111111-1111-4111-8111-111111111111'
const actorId = '22222222-2222-4222-8222-222222222222'
const context = { params: Promise.resolve({ storyId }) }
const body = { consent: true, policyVersion: 'g2-tts-policy', voiceMode: 'preset', format: 'mp3' }

function request(input?: unknown) {
  return new NextRequest(
    `http://localhost/api/stories/${storyId}/tts`,
    input === undefined
      ? undefined
      : { method: 'POST', body: JSON.stringify(input), headers: { 'content-type': 'application/json' } },
  )
}

describe('story TTS route', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    process.env.MEDIA_ASSETS_ENABLED = 'true'
    delete process.env.G2_TTS_ENABLED
    mockAuth.mockResolvedValue({
      ok: true,
      user: { id: actorId },
      headers: new Headers({ 'Set-Cookie': 'session=refreshed' }),
    })
    mockAdmin.mockReturnValue({})
    mockReadReview.mockResolvedValue({ revision: null, assertions: [] })
    mockSynthesize.mockResolvedValue({
      audio: new Uint8Array([1, 2, 3, 4]),
      contentType: 'audio/mpeg',
      format: 'mp3',
      provider: 'mistral',
      model: 'voxtral-mini-tts-3-1',
      region: 'eu',
      policyVersion: 'g2-tts-policy',
      charCount: 10,
    })
  })

  afterEach(() => {
    delete process.env.MEDIA_ASSETS_ENABLED
    delete process.env.G2_TTS_ENABLED
  })

  it('disables TTS before auth when MEDIA_ASSETS_ENABLED is not true', async () => {
    process.env.MEDIA_ASSETS_ENABLED = 'false'
    expect((await POST(request(body), context)).status).toBe(404)
    expect(mockAuth).not.toHaveBeenCalled()
    expect(mockSynthesize).not.toHaveBeenCalled()
  })

  it('keeps authentication rejection without loading privileged state', async () => {
    mockAuth.mockResolvedValue({ ok: false, response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) })
    expect((await GET(request(), context)).status).toBe(401)
    expect(mockAdmin).not.toHaveBeenCalled()
  })

  it('returns safe unconfigured readiness after story authorization', async () => {
    const response = await GET(request(), context)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      tts: {
        ready: false,
        provider: 'mistral',
        model: 'voxtral-mini-tts-3-1',
        region: 'eu',
        policyVersion: null,
        requiresConsent: true,
        supportsVoiceCloning: true,
        maxChars: 4000,
      },
    })
    expect(mockReadReview).toHaveBeenCalledWith(actorId, storyId, expect.any(Object))
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(response.headers.get('set-cookie')).toBe('session=refreshed')
  })

  it('returns binary audio with safe provider metadata headers on POST', async () => {
    const response = await POST(request(body), context)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('audio/mpeg')
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(response.headers.get('x-saga-tts-provider')).toBe('mistral')
    expect(response.headers.get('x-saga-tts-model')).toBe('voxtral-mini-tts-3-1')
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3, 4]))
  })

  it('rejects client provider overrides and hides unexpected errors', async () => {
    expect((await POST(request({ ...body, provider: 'attacker' }), context)).status).toBe(400)
    expect(mockSynthesize).not.toHaveBeenCalled()

    mockSynthesize.mockRejectedValue(new Error('secret key leak'))
    const response = await POST(request(body), context)
    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({ error: 'Voice synthesis is unavailable.', code: 'unavailable' })
  })
})
