import { fireEvent, render, screen } from '@testing-library/react'
import { FamilyMemoirReader } from '../FamilyMemoirReader'
import type { MemoirStoryItem } from '@/lib/memoir-book'

const sampleStories: MemoirStoryItem[] = [
  {
    id: 'story-1',
    project_id: 'proj-1',
    storyteller_id: 'u1',
    storyteller_name: 'Mom',
    title: 'The Rainy Lunchbox',
    ai_summary: 'Mom biked a hot lunchbox wrapped in a cotton towel through the rain.',
    transcript: 'Whenever it poured during primary school, she rode straight to the gate.',
    happened_at: '1984-05-10T00:00:00.000Z',
    duration: 95,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'story-2',
    project_id: 'proj-1',
    storyteller_id: 'u2',
    storyteller_name: 'Dad',
    title: 'The Pocket Radio',
    ai_summary: 'He saved his first paycheck to buy a tiny pocket radio.',
    transcript: 'At night I listened to weather forecasts beside my pillow.',
    happened_at: '1975-09-01T00:00:00.000Z',
    duration: 120,
    created_at: '2026-01-02T00:00:00.000Z',
    updated_at: '2026-01-02T00:00:00.000Z',
  },
]

describe('FamilyMemoirReader', () => {
  const originalCreateObjectURL = URL.createObjectURL
  const originalRevokeObjectURL = URL.revokeObjectURL
  const originalPrint = window.print

  beforeEach(() => {
    URL.createObjectURL = jest.fn(() => 'blob:memoir')
    URL.revokeObjectURL = jest.fn()
    window.print = jest.fn()
  })

  afterEach(() => {
    URL.createObjectURL = originalCreateObjectURL
    URL.revokeObjectURL = originalRevokeObjectURL
    window.print = originalPrint
  })

  it('groups stories chronologically, toggles font size and timeline view, prints, and downloads HTML', () => {
    render(
      <FamilyMemoirReader
        projectId="proj-1"
        projectName="Lin Family Memoir"
        projectDescription="Three generations of voices"
        stories={sampleStories}
        locale="en"
      />,
    )

    expect(screen.getByRole('heading', { name: 'Lin Family Memoir' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '1970s' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '1980s' })).toBeInTheDocument()

    // Reading font scale toggle
    const xlargeButton = screen.getByRole('button', { name: 'A++' })
    fireEvent.click(xlargeButton)
    expect(xlargeButton).toHaveAttribute('aria-pressed', 'true')

    // Switch to timeline view and back
    fireEvent.click(screen.getByRole('button', { name: 'Timeline' }))
    expect(screen.getByLabelText('Timeline overview')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Book' }))

    // Print and keepsake export
    fireEvent.click(screen.getByRole('button', { name: /Print \/ PDF/i }))
    expect(window.print).toHaveBeenCalledTimes(1)

    const clickSpy = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    fireEvent.click(screen.getByRole('button', { name: /Download Keepsake \(\.html\)/i }))
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1)
    expect(clickSpy).toHaveBeenCalledTimes(1)
    clickSpy.mockRestore()
  })

  it('renders an inviting empty state when no stories exist yet', () => {
    render(
      <FamilyMemoirReader
        projectId="proj-1"
        projectName="Empty Archive"
        stories={[]}
        locale="en"
      />,
    )

    expect(screen.getByText(/waiting for its first chapter/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Record the First Story/i })).toHaveAttribute(
      'href',
      '/en/dashboard/projects/proj-1/record',
    )
    expect(screen.getByRole('button', { name: /Download Keepsake/i })).toBeDisabled()
  })
})
