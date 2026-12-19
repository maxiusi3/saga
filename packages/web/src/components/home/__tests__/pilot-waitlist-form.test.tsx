import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { PilotWaitlistForm } from '../pilot-waitlist-form'

const mockTrack = jest.fn()

jest.mock('@/lib/analytics', () => ({
  trackFunnelEvent: (...args: unknown[]) => mockTrack(...args),
}))

describe('PilotWaitlistForm', () => {
  const originalFetch = global.fetch

  beforeEach(() => {
    jest.clearAllMocks()
    window.history.replaceState(null, '', '/en?utm_source=reddit&utm_medium=post&utm_campaign=pilot10')
    global.fetch = jest.fn() as unknown as typeof fetch
  })

  afterEach(() => {
    global.fetch = originalFetch
  })

  it('submits email, locale, entry_path, relation, and UTM params to /api/waitlist', async () => {
    ;(global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ success: true }),
    })

    render(<PilotWaitlistForm source="home_pilot" />)

    fireEvent.change(screen.getByLabelText('emailLabel'), { target: { value: 'family@example.com' } })
    fireEvent.change(screen.getByLabelText('relationLabel'), { target: { value: 'mom' } })
    fireEvent.click(screen.getByRole('button', { name: 'submit' }))

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        '/api/waitlist',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            email: 'family@example.com',
            source: 'home_pilot',
            locale: 'en',
            entry_path: '/en',
            utm_source: 'reddit',
            utm_medium: 'post',
            utm_campaign: 'pilot10',
            storyteller_relation: 'mom',
          }),
        }),
      )
    })

    expect(await screen.findByRole('status')).toHaveTextContent('successTitle')
    expect(mockTrack).toHaveBeenCalledWith('waitlist_submitted', expect.objectContaining({ source: 'home_pilot', locale: 'en' }))
  })

  it('handles 409 alreadyRegistered with reassuring status message', async () => {
    ;(global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: false,
      status: 409,
      json: async () => ({ alreadyRegistered: true }),
    })

    render(<PilotWaitlistForm source="home_pilot" />)
    fireEvent.change(screen.getByLabelText('emailLabel'), { target: { value: 'dup@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'submit' }))

    expect(await screen.findByRole('status')).toHaveTextContent('alreadyRegisteredTitle')
  })

  it('keeps entered email and displays inline alert on server failure', async () => {
    ;(global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => ({ error: 'Failed' }),
    })

    render(<PilotWaitlistForm source="home_pilot" />)
    const input = screen.getByLabelText('emailLabel')
    fireEvent.change(input, { target: { value: 'keepme@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'submit' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('errorGeneric')
    expect(input).toHaveValue('keepme@example.com')
  })
})
