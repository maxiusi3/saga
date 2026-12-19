/**
 * @jest-environment node
 */
import { NextRequest, NextResponse } from 'next/server'

const mockInsert = jest.fn()
const mockSelectSingle = jest.fn()
const mockGetUser = jest.fn()
const mockGetAuthenticatedUser = jest.fn()

jest.mock('@/lib/supabase', () => ({
  getSupabaseAdmin: () => ({
    auth: { getUser: (...args: unknown[]) => mockGetUser(...args) },
    from: () => ({
      insert: (row: unknown) => {
        mockInsert(row)
        return {
          select: () => ({
            single: () => mockSelectSingle(row),
          }),
        }
      },
      select: () => ({
        eq: () => ({
          single: () => mockSelectSingle(),
        }),
      }),
    }),
  }),
}))

jest.mock('@/lib/server/auth', () => ({
  getAuthenticatedUser: (...args: unknown[]) => mockGetAuthenticatedUser(...args),
}))

let ipSeq = 0
function nextIp() {
  ipSeq += 1
  return `203.0.113.${ipSeq}`
}

async function loadRoute() {
  return import('../route')
}

describe('/api/waitlist', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockSelectSingle.mockResolvedValue({
      data: { id: 'wl-1', email: 'family@example.com', created_at: '2026-12-19T00:00:00Z' },
      error: null,
    })
  })

  it('stores pilot metadata fields on valid POST', async () => {
    const { POST } = await loadRoute()
    const res = await POST(
      new NextRequest('http://localhost/api/waitlist', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': nextIp() },
        body: JSON.stringify({
          email: 'Family@Example.com',
          source: 'home_pilot',
          locale: 'zh-CN',
          entry_path: '/zh-CN',
          utm_source: 'wechat',
          utm_medium: 'social',
          utm_campaign: 'pilot10',
          storyteller_relation: 'mom',
        }),
      }),
    )

    expect(res.status).toBe(200)
    expect(mockInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'family@example.com',
        source: 'home_pilot',
        locale: 'zh-CN',
        entry_path: '/zh-CN',
        utm_source: 'wechat',
        utm_medium: 'social',
        utm_campaign: 'pilot10',
        storyteller_relation: 'mom',
      }),
    )
    const json = await res.json()
    expect(json.success).toBe(true)
  })

  it('rejects invalid email with 400', async () => {
    const { POST } = await loadRoute()
    const res = await POST(
      new NextRequest('http://localhost/api/waitlist', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': nextIp() },
        body: JSON.stringify({ email: 'not-an-email' }),
      }),
    )
    expect(res.status).toBe(400)
    expect(mockInsert).not.toHaveBeenCalled()
  })

  it('returns 409 alreadyRegistered on duplicate email', async () => {
    mockSelectSingle.mockResolvedValueOnce({ data: null, error: { code: '23505' } })
    const { POST } = await loadRoute()
    const res = await POST(
      new NextRequest('http://localhost/api/waitlist', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': nextIp() },
        body: JSON.stringify({ email: 'dup@example.com' }),
      }),
    )
    expect(res.status).toBe(409)
    const json = await res.json()
    expect(json.alreadyRegistered).toBe(true)
  })

  it('falls back to core columns when Postgres reports missing metadata column (42703)', async () => {
    mockSelectSingle
      .mockResolvedValueOnce({ data: null, error: { code: '42703' } })
      .mockResolvedValueOnce({
        data: { id: 'wl-2', email: 'fallback@example.com', created_at: '2026-12-19T00:00:00Z' },
        error: null,
      })

    const { POST } = await loadRoute()
    const res = await POST(
      new NextRequest('http://localhost/api/waitlist', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': nextIp() },
        body: JSON.stringify({
          email: 'fallback@example.com',
          locale: 'en',
          storyteller_relation: 'dad',
          utm_source: 'reddit',
        }),
      }),
    )

    expect(res.status).toBe(200)
    expect(mockInsert).toHaveBeenCalledTimes(2)
    expect(mockInsert.mock.calls[1][0]).toEqual(
      expect.objectContaining({
        email: 'fallback@example.com',
        source: 'home_pilot|loc=en|rel=dad|utm=reddit',
      }),
    )
  })

  it('rate limits repeated POST requests from the same IP with 429', async () => {
    const { POST } = await loadRoute()
    const ip = '198.51.100.77'
    let lastStatus = 0
    for (let i = 0; i < 11; i += 1) {
      const res = await POST(
        new NextRequest('http://localhost/api/waitlist', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
          body: JSON.stringify({ email: `user${i}@example.com` }),
        }),
      )
      lastStatus = res.status
    }
    expect(lastStatus).toBe(429)
  })

  it('rejects unauthenticated GET with 401', async () => {
    mockGetAuthenticatedUser.mockResolvedValueOnce({
      ok: false,
      response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    })
    const { GET } = await loadRoute()
    const res = await GET(new NextRequest('http://localhost/api/waitlist?email=a@example.com'))
    expect(res.status).toBe(401)
  })

  it('forbids querying another user email on GET with 403', async () => {
    mockGetAuthenticatedUser.mockResolvedValueOnce({
      ok: true,
      user: { id: 'u1', email: 'me@example.com' },
      headers: new Headers(),
    })
    const { GET } = await loadRoute()
    const res = await GET(new NextRequest('http://localhost/api/waitlist?email=other@example.com'))
    expect(res.status).toBe(403)
  })

  it('returns caller signup status on GET for own email', async () => {
    mockGetAuthenticatedUser.mockResolvedValueOnce({
      ok: true,
      user: { id: 'u1', email: 'family@example.com' },
      headers: new Headers(),
    })
    const { GET } = await loadRoute()
    const res = await GET(new NextRequest('http://localhost/api/waitlist?email=family@example.com'))
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.registered).toBe(true)
    expect(json.data.email).toBe('family@example.com')
  })
})
