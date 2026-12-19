import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ModernAudioPlayer, formatAudioTime, generateWaveformBars } from '@/components/ui/modern-audio-player'

describe('ModernAudioPlayer', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('formats audio time safely for invalid, negative, and valid durations', () => {
    expect(formatAudioTime(NaN)).toBe('0:00')
    expect(formatAudioTime(Infinity)).toBe('0:00')
    expect(formatAudioTime(-5)).toBe('0:00')
    expect(formatAudioTime(0)).toBe('0:00')
    expect(formatAudioTime(125)).toBe('2:05')
  })

  it('generates deterministic waveform bars for the same seed', () => {
    const first = generateWaveformBars('https://example.com/story-1.mp3', 40)
    const second = generateWaveformBars('https://example.com/story-1.mp3', 40)
    const different = generateWaveformBars('https://example.com/story-2.mp3', 40)

    expect(first).toEqual(second)
    expect(first).not.toEqual(different)
    expect(first).toHaveLength(40)
  })

  it('cycles playback speed and handles play promise rejection honestly', async () => {
    jest.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
    jest.spyOn(HTMLMediaElement.prototype, 'play').mockRejectedValue(new Error('blocked'))

    render(<ModernAudioPlayer src="https://example.com/a.mp3" showDownload />)

    const speedBtn = screen.getByRole('button', { name: /Playback speed 1x/i })
    fireEvent.click(speedBtn)
    expect(screen.getByRole('button', { name: /Playback speed 1\.25x/i })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Playback speed 1\.25x/i }))
    expect(screen.getByRole('button', { name: /Playback speed 1\.5x/i })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Playback speed 1\.5x/i }))
    expect(screen.getByRole('button', { name: /Playback speed 0\.75x/i })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/could not be played/i)
    })
  })
})
