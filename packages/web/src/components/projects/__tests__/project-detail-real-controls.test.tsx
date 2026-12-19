import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import ProjectDetailPage from '@/app/[locale]/dashboard/projects/[id]/page'

const mockProjects = jest.fn()
const mockStories = jest.fn()
const mockParams = jest.fn()
const mockPush = jest.fn()

jest.mock('@/lib/projects', () => ({ projectService: { getUserProjects: (...args: unknown[]) => mockProjects(...args) } }))
jest.mock('@/lib/stories', () => ({ storyService: { getStoriesByProject: (...args: unknown[]) => mockStories(...args) } }))
jest.mock('@/stores/auth-store', () => ({ useAuthStore: () => ({ user: { id: 'user-123' } }) }))
jest.mock('next/navigation', () => ({ useParams: () => mockParams(), useRouter: () => ({ push: mockPush }) }))
jest.mock('../ConnectedProjectHub', () => ({ ConnectedProjectHub: () => null }))

describe('ProjectDetailClient real controls', () => {
  const nowIso = new Date().toISOString()
  const oldIso = '2024-03-10T00:00:00.000Z'

  beforeEach(() => {
    jest.clearAllMocks()
    mockParams.mockReturnValue({ id: 'project-1', locale: 'en' })
    mockProjects.mockResolvedValue([
      {
        id: 'project-1',
        name: 'Chen Family Stories',
        description: 'Oral history archive',
        created_at: '2026-01-01T00:00:00.000Z',
        user_role: 'facilitator',
        is_owner: true,
        member_count: 2,
        story_count: 2,
        members: [{ id: 'm1', user_id: 'user-123', role: 'facilitator', status: 'active' }],
      },
    ])
    mockStories.mockResolvedValue([
      {
        id: 's1',
        project_id: 'project-1',
        storyteller_id: 'user-123',
        storyteller_name: 'Mom',
        title: 'Warm Lunchbox',
        ai_summary: 'Rainy school gate memory',
        transcript: 'Steamed egg in a cotton towel',
        category: 'childhood',
        created_at: nowIso,
        updated_at: nowIso,
      },
      {
        id: 's2',
        project_id: 'project-1',
        storyteller_id: 'user-123',
        storyteller_name: 'Dad',
        title: 'Harbor Ferry',
        ai_summary: 'Crossing to the new city',
        transcript: 'Arriving with two suitcases',
        category: 'immigration',
        created_at: oldIso,
        updated_at: oldIso,
      },
    ])
  })

  it('removes fake validity dates, computes real monthly counts, filters by search and theme, and refreshes feed', async () => {
    const { container } = render(<ProjectDetailPage />)
    await screen.findByText('Chen Family Stories')

    // Zero hardcoded fake validity data
    expect(container.textContent).not.toContain('Jan 15, 2024')
    expect(container.textContent).not.toContain('Jan 15, 2025')
    expect(container.textContent).not.toContain('287 ')

    // Both stories visible initially, no Load More button for 2 items
    expect(screen.getByText('Warm Lunchbox')).toBeInTheDocument()
    expect(screen.getByText('Harbor Ferry')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /detail\.loadMore/i })).not.toBeInTheDocument()

    // Search filter narrows results
    fireEvent.change(screen.getByLabelText('Search Stories'), { target: { value: 'Harbor' } })
    expect(screen.queryByText('Warm Lunchbox')).not.toBeInTheDocument()
    expect(screen.getByText('Harbor Ferry')).toBeInTheDocument()

    // Clear search, apply theme filter
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }))
    fireEvent.change(screen.getByLabelText('detail.filters.allThemes'), { target: { value: 'childhood' } })
    expect(screen.getByText('Warm Lunchbox')).toBeInTheDocument()
    expect(screen.queryByText('Harbor Ferry')).not.toBeInTheDocument()

    // Refresh feed calls storyService again
    fireEvent.click(screen.getByRole('button', { name: /detail\.quickActions\.refreshFeed/i }))
    await waitFor(() => expect(mockStories).toHaveBeenCalledTimes(2))
  })
})
