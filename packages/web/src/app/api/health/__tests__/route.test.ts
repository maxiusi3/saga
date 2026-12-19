/**
 * @jest-environment node
 */

const mockGetSupabaseAdmin = jest.fn()

jest.mock('@/lib/supabase', () => ({
  getSupabaseAdmin: () => mockGetSupabaseAdmin(),
}))

import { GET, HEAD } from '../route'

describe('/api/health', () => {
  const originalEnv = process.env

  beforeEach(() => {
    jest.clearAllMocks()
    process.env = { ...originalEnv }
    delete process.env.SKIP_HEALTH_DB_PROBE
    delete process.env.VERCEL_ENV
    delete process.env.SUPABASE_PRODUCTION_PROJECT_REF
    delete process.env.PRODUCTION_SUPABASE_URL
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://prodref.supabase.co'
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-test-key'
  })

  afterEach(() => {
    jest.useRealTimers()
    process.env = originalEnv
  })

  function mockHeadCountQuery(result: unknown) {
    const abortSignal = jest.fn().mockReturnValue(result)
    const select = jest.fn().mockReturnValue({ abortSignal })
    const from = jest.fn().mockReturnValue({ select })
    mockGetSupabaseAdmin.mockReturnValue({ from })
    return { from, select, abortSignal }
  }

  it('HEAD returns 200 without probing Supabase', async () => {
    const response = await HEAD()
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(mockGetSupabaseAdmin).not.toHaveBeenCalled()
  })

  it('GET returns 200 unconfigured when env vars are missing or probe is skipped', async () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY
    let response = await GET()
    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toMatchObject({
      status: 'ok',
      checks: { database: 'unconfigured' },
    })
    expect(mockGetSupabaseAdmin).not.toHaveBeenCalled()

    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-test-key'
    process.env.SKIP_HEALTH_DB_PROBE = 'true'
    response = await GET()
    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toMatchObject({
      status: 'ok',
      checks: { database: 'unconfigured' },
    })
    expect(mockGetSupabaseAdmin).not.toHaveBeenCalled()
  })

  it('GET returns 200 ok when the Supabase head count query succeeds', async () => {
    const mocks = mockHeadCountQuery(Promise.resolve({ error: null }))
    const response = await GET()
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(body.status).toBe('ok')
    expect(body.checks).toEqual({ database: 'ok' })
    expect(mocks.from).toHaveBeenCalledWith('waitlist_signups')
    expect(mocks.select).toHaveBeenCalledWith('id', { count: 'exact', head: true })
    expect(mocks.abortSignal).toHaveBeenCalled()
  })

  it('GET returns 503 degraded without leaking raw Postgres errors', async () => {
    mockHeadCountQuery(Promise.resolve({ error: { message: 'secret_pg_error_text' } }))
    const response = await GET()
    const rawText = await response.text()
    const body = JSON.parse(rawText)

    expect(response.status).toBe(503)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(body.status).toBe('degraded')
    expect(body.checks).toEqual({ database: 'unreachable' })
    expect(rawText).not.toContain('secret_pg_error_text')
  })

  it('GET returns 503 degraded when the probe times out', async () => {
    jest.useFakeTimers()
    mockHeadCountQuery(new Promise(() => {}))

    const pending = GET()
    jest.advanceTimersByTime(5000)
    const response = await pending
    const body = await response.json()

    expect(response.status).toBe(503)
    expect(body.status).toBe('degraded')
    expect(body.checks).toEqual({ database: 'unreachable' })
  })

  it('GET surfaces previewIsolation status only in preview deployments', async () => {
    mockHeadCountQuery(Promise.resolve({ error: null }))
    process.env.VERCEL_ENV = 'preview'
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://prodref.supabase.co'
    process.env.SUPABASE_PRODUCTION_PROJECT_REF = 'prodref'

    const response = await GET()
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(body.checks).toEqual({
      database: 'ok',
      previewIsolation: 'shared_with_production',
    })
  })
})
