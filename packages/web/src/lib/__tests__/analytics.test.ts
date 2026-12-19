import { sanitizeAnalyticsProps, trackFunnelEvent } from '../analytics'

const mockTrack = jest.fn()

jest.mock('@vercel/analytics', () => ({
  track: (...args: unknown[]) => mockTrack(...args),
}))

describe('funnel analytics', () => {
  beforeEach(() => {
    mockTrack.mockClear()
  })

  it('strips PII keys and non-primitive values and truncates long strings', () => {
    const longValue = 'a'.repeat(120)
    const result = sanitizeAnalyticsProps({
      locale: 'zh-CN',
      durationSec: 42,
      usedSample: true,
      email: 'parent@example.com',
      transcript: 'private story text',
      content: 'secret memory',
      token: 'tok_123',
      password: 'pw',
      secret: 'sec',
      message: 'note',
      nested: { a: 1 },
      badNum: Number.NaN,
      label: longValue,
    })

    expect(result).toEqual({
      locale: 'zh-CN',
      durationSec: 42,
      usedSample: true,
      label: 'a'.repeat(80),
    })
  })

  it('forwards sanitized properties to @vercel/analytics track()', () => {
    trackFunnelEvent('waitlist_submitted', {
      locale: 'en',
      source: 'home_pilot',
      email: 'never-send@example.com',
    })

    expect(mockTrack).toHaveBeenCalledWith('waitlist_submitted', {
      locale: 'en',
      source: 'home_pilot',
    })
  })
})
