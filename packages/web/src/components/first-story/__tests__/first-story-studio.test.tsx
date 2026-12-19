import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { FirstStoryStudio } from '../first-story-studio'

const mockTrack = jest.fn()

jest.mock('@/lib/analytics', () => ({
  trackFunnelEvent: (...args: unknown[]) => mockTrack(...args),
}))

describe('FirstStoryStudio', () => {
  const originalFetch = global.fetch

  beforeEach(() => {
    jest.clearAllMocks()
    global.fetch = jest.fn() as unknown as typeof fetch
  })

  afterEach(() => {
    global.fetch = originalFetch
  })

  it('updates the starter question when picking another family member', () => {
    render(<FirstStoryStudio />)
    const momPrompt = screen.getByText(/childhood home that you can still smell/i)
    expect(momPrompt).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Dad' }))
    expect(screen.getByText(/very first job/i)).toBeInTheDocument()
  })

  it('generates a sample story preview and lets user click a follow-up to start round two', async () => {
    ;(global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        mode: 'fallback',
        title: 'The Warm Lunchbox Through the Rain',
        summary: 'Mom biked a warm lunchbox through the rain.',
        comfortNote: 'Quiet care in ordinary mornings.',
        transcript: 'Whenever it poured during primary school...',
        followUpQuestions: [
          'What did the school gate look like?',
          'Did she stay to eat with you?',
        ],
      }),
    })

    render(<FirstStoryStudio />)
    fireEvent.click(screen.getByRole('button', { name: /Sample: The warm lunchbox/i }))

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        '/api/first-story/preview',
        expect.objectContaining({ method: 'POST' }),
      )
    })

    expect(await screen.findByText('The Warm Lunchbox Through the Rain')).toBeInTheDocument()
    expect(screen.getByText('Mom biked a warm lunchbox through the rain.')).toBeInTheDocument()
    expect(screen.getByText('Whenever it poured during primary school...')).toBeInTheDocument()
    expect(screen.getByLabelText('emailLabel')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'What did the school gate look like?' }))
    expect(await screen.findByText('Selected follow-up question')).toBeInTheDocument()
    expect(mockTrack).toHaveBeenCalledWith('second_story_started', expect.objectContaining({ source: 'first_story_followup' }))
  })
})
