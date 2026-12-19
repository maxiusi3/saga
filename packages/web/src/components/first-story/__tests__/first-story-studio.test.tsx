import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { FirstStoryStudio } from '../first-story-studio'

const mockTrack = jest.fn()

jest.mock('@/lib/analytics', () => ({
  trackFunnelEvent: (...args: unknown[]) => mockTrack(...args),
}))

describe('FirstStoryStudio', () => {
  const originalFetch = global.fetch
  const originalClipboard = navigator.clipboard
  const originalCreateObjectURL = URL.createObjectURL
  const originalRevokeObjectURL = URL.revokeObjectURL

  beforeEach(() => {
    jest.clearAllMocks()
    global.fetch = jest.fn() as unknown as typeof fetch
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: jest.fn().mockResolvedValue(undefined) },
    })
    URL.createObjectURL = jest.fn(() => 'blob:keepsake-preview')
    URL.revokeObjectURL = jest.fn()
  })

  afterEach(() => {
    global.fetch = originalFetch
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: originalClipboard,
    })
    URL.createObjectURL = originalCreateObjectURL
    URL.revokeObjectURL = originalRevokeObjectURL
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

  it('accumulates multiple session stories, supports family chat copy, and exports a keepsake HTML file', async () => {
    ;(global.fetch as jest.Mock)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          mode: 'fallback',
          title: 'Story One Title',
          summary: 'First memory summary.',
          comfortNote: 'Warm detail one.',
          transcript: 'First spoken memory transcript.',
          followUpQuestions: ['Tell me more about the gate?'],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          mode: 'fallback',
          title: 'Story Two Title',
          summary: 'Second memory summary.',
          comfortNote: 'Warm detail two.',
          transcript: 'Second spoken memory transcript.',
          followUpQuestions: [],
        }),
      })

    render(<FirstStoryStudio />)
    fireEvent.click(screen.getByRole('button', { name: /Sample: The warm lunchbox/i }))
    expect(await screen.findByText('Story One Title')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Copy for Family Chat/i }))
    await waitFor(() => {
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith(expect.stringContaining('Story One Title'))
    })

    // Click follow-up to start round two and keep Story One in session keepsake strip
    fireEvent.click(screen.getByRole('button', { name: 'Tell me more about the gate?' }))
    expect(screen.getByText(/Your session keepsake \(1 story\)/i)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Sample: Dad’s first paycheck/i }))
    expect(await screen.findByText('Story Two Title')).toBeInTheDocument()
    expect(screen.getByText(/Your session keepsake \(2 stories\)/i)).toBeInTheDocument()

    // Can switch back to Story One
    fireEvent.click(screen.getByRole('button', { name: /1\. Story One Title/i }))
    expect(await screen.findByText('First spoken memory transcript.')).toBeInTheDocument()

    // Trigger combined HTML keepsake download
    const clickSpy = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    fireEvent.click(screen.getByRole('button', { name: /Export Keepsake \(\.html\)/i }))
    expect(URL.createObjectURL).toHaveBeenCalled()
    expect(clickSpy).toHaveBeenCalled()
    clickSpy.mockRestore()
  })
})
