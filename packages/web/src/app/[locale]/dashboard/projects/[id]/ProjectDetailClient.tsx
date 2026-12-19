'use client'

import { useState, useEffect, useRef } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { EnhancedButton } from '@/components/ui/enhanced-button'
import { EnhancedCard } from '@/components/ui/enhanced-card'
import { StoryCard } from '@/components/ui/story-card'
import { FilterTabs } from '@/components/ui/filter-tabs'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Search, BookOpen, Plus, Users, Download, RefreshCw, X } from 'lucide-react'
import Link from 'next/link'
import {
  ActionPermissionGate,
  PermissionProvider,
} from '@/components/permissions/PermissionGate'
import { UserRole, getRoleDisplayInfo, calculateUserPermissions } from '@saga/shared/lib/permissions'
import { projectService, ProjectWithMembers } from '@/lib/projects'
import { storyService, Story } from '@/lib/stories'
import { useAuthStore } from '@/stores/auth-store'
import { toast } from 'react-hot-toast'
import { ErrorBoundary } from '@/components/error-boundary'
import { ConnectedProjectHub } from '@/components/projects/ConnectedProjectHub'
import { localizePath } from '@/lib/i18n/locale-path'
import { buildMemoirBook, buildProjectMemoirHtml, type MemoirStoryItem } from '@/lib/memoir-book'
import { triggerTextFileDownload } from '@/lib/keepsake-export'

interface StoryWithDetails extends Story {
  storyteller_name?: string
  storyteller_avatar?: string
  duration?: number
  category?: string
  prompt?: string
  ai_content?: unknown
  interaction_summary?: {
    comments: number
    followups: number
    appreciations: number
  }
  has_new_interactions?: boolean
  type?: 'story' | 'chapter_summary'
  comments_count?: number
  follow_ups_count?: number
  latest_interaction_time?: string | null
}

interface ChapterSummary {
  id: string
  chapter_number: number
  chapter_title: string
  ai_summary: string
  story_count: number
  total_duration: number
  created_at: string
  themes: string[]
  key_moments: string[]
  type: 'chapter_summary'
}

export default function ProjectDetailClient({ mediaAssetsEnabled = false }: { mediaAssetsEnabled?: boolean }) {
  const params = useParams()
  const { user } = useAuthStore()
  return <ProjectDetailContent key={`${params.id}:${user?.id ?? 'signed-out'}`} mediaAssetsEnabled={mediaAssetsEnabled} />
}

function ProjectDetailContent({ mediaAssetsEnabled }: { mediaAssetsEnabled: boolean }) {
  const params = useParams()
  const router = useRouter()
  const { user } = useAuthStore()
  const projectId = params.id as string
  const locale = useLocale()
  const zh = locale.toLowerCase().startsWith('zh')
  const tProjects = useTranslations('projects')
  const tCommon = useTranslations('common')
  const withLocale = (path: string) => localizePath(path, locale)

  const [project, setProject] = useState<ProjectWithMembers | null>(null)
  const [stories, setStories] = useState<StoryWithDetails[]>([])
  const [searchQuery, setSearchQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [selectedStorytellerFilter, setSelectedStorytellerFilter] = useState<string>('all')
  const [selectedThemeFilter, setSelectedThemeFilter] = useState<string>('all')
  const [sortBy, setSortBy] = useState<'latest' | 'oldest' | 'most-comments'>('latest')
  const [visibleCount, setVisibleCount] = useState(12)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const loadProject = async () => {
      if (!user?.id) {
        setError('User not authenticated')
        setLoading(false)
        return
      }

      try {
        setLoading(true)
        setError(null)

        // Load real project data
        const userProjects = await projectService.getUserProjects(user.id)

        if (!userProjects || !Array.isArray(userProjects)) {
          setError('Failed to load projects')
          setLoading(false)
          return
        }

        const project = userProjects.find(p => p.id === projectId)

        if (!project) {
          setError('Project not found or access denied')
          setLoading(false)
          return
        }

        // Ensure members is always an array before setting state
        const safeProject = {
          ...project,
          members: Array.isArray(project.members) ? project.members : []
        }

        setProject(safeProject)

        // Load real stories from database
        try {
          const projectStories = await storyService.getStoriesByProject(projectId)
          setStories(projectStories || [])
        } catch (storyError) {
          // Don't fail the whole page if stories can't be loaded
          setStories([])
        }
      } catch (error) {
        setError('Failed to load project data')
      } finally {
        setLoading(false)
      }
    }

    loadProject()
  }, [projectId, user?.id])

  // A ref closes the interval before React renders the disabled button.
  const deletingRef = useRef(new Set<string>())
  const [deletingStories, setDeletingStories] = useState<Set<string>>(new Set())

  // Handle story deletion
  const handleDeleteStory = async (storyId: string) => {
    if (!mediaAssetsEnabled || deletingRef.current.has(storyId)) return
    if (!confirm(tProjects('detail.deleteConfirm'))) return
    deletingRef.current.add(storyId)
    setDeletingStories(new Set(deletingRef.current))
    try {
      const accepted = await storyService.deleteStory(storyId, projectId)
      if (accepted) {
        setStories(prev => prev.filter(story => story.id !== storyId))
        toast.success(tProjects('detail.deleteAccepted'))
      } else {
        toast.error(tProjects('detail.deleteUnconfirmed'))
      }
    } catch {
      toast.error(tProjects('detail.deleteUnconfirmed'))
    } finally {
      deletingRef.current.delete(storyId)
      setDeletingStories(new Set(deletingRef.current))
    }
  }

  const handleRefreshFeed = async () => {
    if (refreshing) return
    setRefreshing(true)
    try {
      const projectStories = await storyService.getStoriesByProject(projectId)
      setStories(projectStories || [])
      toast.success(zh ? '故事列表已刷新' : 'Story feed refreshed')
    } catch {
      toast.error(zh ? '刷新失败，请重试' : 'Could not refresh stories')
    } finally {
      setRefreshing(false)
    }
  }

  const handleDownloadKeepsake = () => {
    if (!project || safeStories.length === 0) return
    const book = buildMemoirBook(
      { name: project.name, description: project.description },
      safeStories as MemoirStoryItem[],
      locale,
    )
    const html = buildProjectMemoirHtml(book, locale)
    const slug = project.name.replace(/[^a-zA-Z0-9\u4e00-\u9fff]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'family-memoir'
    triggerTextFileDownload(`${slug}-keepsake.html`, html, 'text/html;charset=utf-8')
    toast.success(zh ? '纪念册 HTML 已开始下载' : 'Keepsake HTML download started')
  }

  // Filter and sort stories
  const safeStories = Array.isArray(stories) ? stories : []
  const now = new Date()
  const storiesThisMonth = safeStories.filter(story => {
    const created = new Date(story.created_at)
    return (
      !Number.isNaN(created.getTime()) &&
      created.getFullYear() === now.getFullYear() &&
      created.getMonth() === now.getMonth()
    )
  }).length
  const normalizedQuery = searchQuery.trim().toLowerCase()
  const themeOptions = Array.from(
    new Set([
      ...safeStories.map(s => s?.category?.trim()).filter((c): c is string => Boolean(c)),
      'childhood',
      'family',
      'immigration',
    ]),
  )
  const filteredStories = safeStories.filter(story => {
    if (normalizedQuery) {
      const haystack = [
        story.title,
        story.ai_generated_title,
        story.ai_summary,
        story.transcript,
        story.category,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      if (!haystack.includes(normalizedQuery)) return false
    }
    if (selectedStorytellerFilter !== 'all' && story.storyteller_name !== selectedStorytellerFilter) {
      return false
    }
    if (selectedThemeFilter !== 'all') {
      const target = selectedThemeFilter.toLowerCase()
      const categoryMatches = (story.category || '').toLowerCase() === target
      const textMatches = [story.title, story.ai_summary, story.transcript]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(target)
      if (!categoryMatches && !textMatches) return false
    }
    return true
  }).sort((a, b) => {
    switch (sortBy) {
      case 'latest':
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      case 'oldest':
        return new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      case 'most-comments':
        return (b.comments_count || 0) - (a.comments_count || 0)
      default:
        return 0
    }
  })
  const visibleStories = filteredStories.slice(0, visibleCount)
  const hasActiveFilters = Boolean(normalizedQuery) || selectedStorytellerFilter !== 'all' || selectedThemeFilter !== 'all'

  // Get unique storytellers for filter
  const storytellers = Array.from(new Set(safeStories.map(s => s?.storyteller_name).filter(Boolean)))

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="flex justify-between items-center">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-10 w-10" />
        </div>
        <Skeleton className="h-10 w-full max-w-md" />
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-32 w-full" />
          ))}
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="text-center py-16">
        <h1 className="text-2xl font-bold text-foreground">{tCommon('status.error')}</h1>
        <p className="text-muted-foreground mt-2">{error}</p>
        <Link href={withLocale('/dashboard')}>
          <EnhancedButton variant="outline">
            {tCommon('actions.back')} to Dashboard
          </EnhancedButton>
        </Link>
      </div>
    )
  }

  if (!project) {
    return (
      <div className="text-center py-16">
        <h1 className="text-2xl font-bold text-foreground">{tProjects('errors.notFound')}</h1>
        <Link href={withLocale('/dashboard')}>
          <EnhancedButton variant="outline">
            {tCommon('actions.back')} to Dashboard
          </EnhancedButton>
        </Link>
      </div>
    )
  }

  // CRITICAL: Ensure all arrays are initialized before any rendering
  if (!project.members || !Array.isArray(project.members)) {
    project.members = []
  }

  const roleInfo = project.user_role ? getRoleDisplayInfo(project.user_role) : null

  const permissions = calculateUserPermissions(project.user_role as UserRole, project.is_owner)

  try {
    return (
      <ErrorBoundary>
        <PermissionProvider
          userRole={project.user_role}
          isProjectOwner={project.is_owner}
          projectId={projectId}
        >
        <div className="min-h-screen bg-gradient-to-br from-sage-50 to-sage-100 p-6">
        <div className="max-w-7xl mx-auto">
          {/* Header */}
          <div className="flex items-center justify-between mb-8">
            <div>
              <h1 className="text-3xl font-bold text-gray-900 mb-2">{project.name}</h1>
              <div className="flex items-center gap-4">
                <Badge className="bg-yellow-100 text-yellow-800">{safeStories.length} {tProjects('detail.stats.stories')}</Badge>
                {roleInfo && (
                  <Badge variant={roleInfo.color as any}>
                    <span className="mr-1">{roleInfo.icon}</span>
                    {roleInfo.label}
                    {project.is_owner && ` (${tProjects('roles.owner')})`}
                  </Badge>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Link href={withLocale(`/dashboard/projects/${projectId}/memoir`)}>
                <EnhancedButton variant="outline" size="sm">
                  <BookOpen className="w-4 h-4 mr-2" />
                  {zh ? '阅读家族回忆录' : 'Read Memoir'}
                </EnhancedButton>
              </Link>
              {project.is_owner && (
                <Link href={withLocale(`/dashboard/projects/${projectId}/settings`)}>
                  <EnhancedButton variant="outline" size="sm">
                    <Users className="w-4 h-4 mr-2" />
                    {tProjects('detail.actions.manageProject')}
                  </EnhancedButton>
                </Link>
              )}
              <ActionPermissionGate
                action="canCreateStories"
                userRole={project.user_role}
                isProjectOwner={project.is_owner}
              >
                <Link href={withLocale(`/dashboard/projects/${projectId}/record`)}>
                  <EnhancedButton>
                    <Plus className="w-4 h-4 mr-2" />
                    {tProjects('detail.actions.recordNewStory')}
                  </EnhancedButton>
                </Link>
              </ActionPermissionGate>
            </div>
          </div>

          {mediaAssetsEnabled && user?.id && <ConnectedProjectHub
            projectId={projectId} projectName={project.name} userId={user.id} locale={locale}
            canUpload={permissions.canCreateStories || permissions.canInviteMembers}
            canRecord={permissions.canCreateStories} canInvite={permissions.canInviteMembers}
          />}

          <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
            {/* Filters Sidebar */}
            <div className="lg:col-span-1">
              <EnhancedCard>
                <div className="p-6">
                  <h3 className="font-semibold text-gray-900 mb-4">{tProjects('detail.filters.title')}</h3>

                  {/* Search Input */}
                  <div className="mb-6">
                    <label htmlFor="project-story-search" className="text-sm font-medium text-gray-700 mb-2 block">
                      {zh ? '搜索故事' : 'Search Stories'}
                    </label>
                    <div className="relative">
                      <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <Input
                        id="project-story-search"
                        value={searchQuery}
                        onChange={(e) => {
                          setSearchQuery(e.target.value)
                          setVisibleCount(12)
                        }}
                        placeholder={zh ? '标题、摘要或内容关键词' : 'Title, summary, or transcript...'}
                        className="pl-9 pr-8"
                      />
                      {searchQuery && (
                        <button
                          type="button"
                          aria-label={zh ? '清除搜索' : 'Clear search'}
                          onClick={() => setSearchQuery('')}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Storyteller Filter */}
                  <div className="mb-6">
                    <label htmlFor="storyteller-filter" className="text-sm font-medium text-gray-700 mb-2 block">{tProjects('detail.filters.allStorytellers')}</label>
                    <select
                      id="storyteller-filter"
                      value={selectedStorytellerFilter}
                      onChange={(e) => {
                        setSelectedStorytellerFilter(e.target.value)
                        setVisibleCount(12)
                      }}
                      className="w-full p-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-sage-500"
                    >
                      <option value="all">{tProjects('detail.filters.allStorytellers')}</option>
                      {storytellers.map(storyteller => (
                        <option key={storyteller} value={storyteller}>{storyteller}</option>
                      ))}
                    </select>
                  </div>

                  {/* Theme Filter */}
                  <div className="mb-6">
                    <label htmlFor="theme-filter" className="text-sm font-medium text-gray-700 mb-2 block">{tProjects('detail.filters.allThemes')}</label>
                    <select
                      id="theme-filter"
                      value={selectedThemeFilter}
                      onChange={(e) => {
                        setSelectedThemeFilter(e.target.value)
                        setVisibleCount(12)
                      }}
                      className="w-full p-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-sage-500"
                    >
                      <option value="all">{tProjects('detail.filters.allThemes')}</option>
                      {themeOptions.map(theme => {
                        const preset = theme === 'childhood' || theme === 'family' || theme === 'immigration'
                        return (
                          <option key={theme} value={theme}>
                            {preset ? tProjects(`detail.filters.themes.${theme}`) : theme}
                          </option>
                        )
                      })}
                    </select>
                  </div>

                  {/* Sort Options */}
                  <div className="mb-6">
                    <label className="text-sm font-medium text-gray-700 mb-2 block">{tProjects('detail.filters.sortBy')}</label>
                    <FilterTabs
                      options={[
                        { value: 'latest', label: tProjects('detail.filters.sortOptions.latest') },
                        { value: 'oldest', label: tProjects('detail.filters.sortOptions.oldest') },
                        { value: 'most-comments', label: tProjects('detail.filters.sortOptions.mostComments') }
                      ]}
                      value={sortBy}
                      onValueChange={(value: string) => setSortBy(value as any)}
                    />
                  </div>
                </div>
              </EnhancedCard>

              {/* Quick Actions */}
              <EnhancedCard className="mt-6">
                <div className="p-6">
                  <h3 className="font-semibold text-gray-900 mb-4">{tProjects('detail.quickActions.title')}</h3>
                  <div className="space-y-3">
                    <Link href={withLocale(`/dashboard/projects/${projectId}/memoir`)} className="block">
                      <EnhancedButton variant="outline" size="sm" className="w-full justify-start">
                        <BookOpen className="w-4 h-4 mr-2" />
                        {zh ? '阅读家族回忆录' : 'Read Family Memoir'}
                      </EnhancedButton>
                    </Link>
                    <EnhancedButton
                      variant="outline"
                      size="sm"
                      className="w-full justify-start"
                      disabled={safeStories.length === 0}
                      onClick={handleDownloadKeepsake}
                    >
                      <Download className="w-4 h-4 mr-2" />
                      {zh ? '下载纪念册 (.html)' : 'Download Keepsake (.html)'}
                    </EnhancedButton>
                    <EnhancedButton
                      variant="outline"
                      size="sm"
                      className="w-full justify-start"
                      disabled={refreshing}
                      onClick={() => { void handleRefreshFeed() }}
                    >
                      <RefreshCw className={`w-4 h-4 mr-2 ${refreshing ? 'animate-spin' : ''}`} />
                      {tProjects('detail.quickActions.refreshFeed')}
                    </EnhancedButton>
                  </div>
                </div>
              </EnhancedCard>

              {/* Story Statistics */}
              <EnhancedCard className="mt-6">
                <div className="p-6">
                  <h3 className="font-semibold text-gray-900 mb-4">{tProjects('detail.statistics.title')}</h3>
                  <div className="space-y-3 text-sm">
                    <div className="flex justify-between">
                      <span className="text-gray-600">{tProjects('detail.statistics.totalStories')}</span>
                      <span className="font-medium">{stories.length}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-600">{tProjects('detail.statistics.thisMonth')}</span>
                      <span className="font-medium">{storiesThisMonth}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-600">{tProjects('detail.statistics.totalComments')}</span>
                      <span className="font-medium">{stories.reduce((sum, s) => sum + (s.comments_count || 0), 0)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-600">{tProjects('detail.statistics.followUpQuestions')}</span>
                      <span className="font-medium">{stories.reduce((sum, s) => sum + (s.follow_ups_count || 0), 0)}</span>
                    </div>
                  </div>
                </div>
              </EnhancedCard>
            </div>

            {/* Main Content */}
            <div className="lg:col-span-3">
              {/* Real Archive Overview & Memoir Entry Banner */}
              <EnhancedCard className="mb-6 border-sage-200 bg-white">
                <div className="p-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1">
                    <h3 className="font-serif text-lg font-semibold text-sage-800">
                      {zh ? '家族档案概览' : 'Family Archive Overview'}
                    </h3>
                    <p className="text-sm text-stone-600">
                      {zh
                        ? `创建于 ${new Date(project.created_at).toLocaleDateString(locale)} · ${safeStories.length} 篇故事 · ${project.members.length || project.member_count || 0} 位成员`
                        : `Created ${new Date(project.created_at).toLocaleDateString(locale)} · ${safeStories.length} ${safeStories.length === 1 ? 'story' : 'stories'} · ${project.members.length || project.member_count || 0} ${(project.members.length || project.member_count || 0) === 1 ? 'member' : 'members'}`}
                    </p>
                  </div>
                  <Link href={withLocale(`/dashboard/projects/${projectId}/memoir`)}>
                    <EnhancedButton size="sm" className="bg-sage-600 text-white hover:bg-sage-700">
                      <BookOpen className="w-4 h-4 mr-2" />
                      {zh ? '打开家族回忆录阅读模式' : 'Read Family Memoir'}
                    </EnhancedButton>
                  </Link>
                </div>
              </EnhancedCard>

              {/* Stories List */}
              {filteredStories.length === 0 ? (
                <EnhancedCard className="p-12 text-center bg-gradient-to-br from-primary/5 to-primary/10 border-primary/20">
                  <div className="max-w-md mx-auto space-y-6">
                    <div className="text-5xl mb-4">{tProjects('detail.empty.emoji')}</div>
                    {hasActiveFilters && safeStories.length > 0 ? (
                      <div className="space-y-4">
                        <h2 className="text-2xl font-semibold text-foreground">
                          {zh ? '没有符合筛选条件的故事' : 'No stories match these filters'}
                        </h2>
                        <p className="text-muted-foreground">
                          {zh ? '试试清空搜索词或切换其他主题筛选。' : 'Clear your search query or reset the filters to view all stories.'}
                        </p>
                        <EnhancedButton
                          variant="outline"
                          onClick={() => {
                            setSearchQuery('')
                            setSelectedStorytellerFilter('all')
                            setSelectedThemeFilter('all')
                          }}
                        >
                          {zh ? '清空筛选' : 'Clear filters'}
                        </EnhancedButton>
                      </div>
                    ) : (
                      <>
                        <div className="space-y-3">
                          <h2 className="text-2xl font-semibold text-foreground">{tProjects('detail.empty.title')}</h2>
                          <p className="text-muted-foreground">
                            {project.user_role === 'storyteller'
                              ? tProjects('detail.empty.storytellerMessage')
                              : tProjects('detail.empty.facilitatorMessage')
                            }
                          </p>
                        </div>

                        <ActionPermissionGate
                          action="canCreateStories"
                          userRole={project.user_role}
                          isProjectOwner={project.is_owner}
                        >
                          <Link href={withLocale(`/dashboard/projects/${projectId}/record`)}>
                            <EnhancedButton size="lg">
                              <BookOpen className="h-5 w-5 mr-2" />
                              {tProjects('detail.empty.action')}
                            </EnhancedButton>
                          </Link>
                        </ActionPermissionGate>
                      </>
                    )}
                  </div>
                </EnhancedCard>
              ) : (
                <div className="space-y-4">
                  {visibleStories.map((story) => {
                    // Get story text preview (first 50 characters)
                    const textPreview = story.transcript
                      ? story.transcript.substring(0, 50) + (story.transcript.length > 50 ? '...' : '')
                      : story.ai_summary?.substring(0, 50) + (story.ai_summary && story.ai_summary.length > 50 ? '...' : '') || 'No content available'

                    return (
                      <StoryCard
                        key={story.id}
                        id={story.id}
                        title={story.title || story.ai_generated_title || 'Untitled Story'}
                        author={{
                          name: story.storyteller_name || 'Unknown',
                          avatar: story.storyteller_avatar,
                          role: roleInfo?.label
                        }}
                        duration={story.duration ? `${Math.floor(story.duration / 60)}:${String(story.duration % 60).padStart(2, '0')}` : '0:00'}
                        createdAt={new Date(story.created_at).toLocaleDateString('en-US', {
                          year: 'numeric',
                          month: 'short',
                          day: 'numeric'
                        })}
                        description={textPreview}
                        tags={story.category ? [{ label: story.category, color: 'primary' as const }] : []}
                        stats={{
                          comments: story.comments_count || 0,
                          followUps: story.follow_ups_count || 0
                        }}
                        lastInteractionTime={story.latest_interaction_time
                          ? new Date(story.latest_interaction_time).toLocaleDateString('en-US', {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit'
                            })
                          : undefined
                        }
                        onDelete={mediaAssetsEnabled && permissions.canDeleteStories ? () => handleDeleteStory(story.id) : undefined}
                        deleting={deletingStories.has(story.id)}
                        deleteLabel={tProjects(deletingStories.has(story.id) ? 'detail.deletePending' : 'detail.deleteAction')}
                        onPlay={() => router.push(withLocale(`/dashboard/projects/${projectId}/stories/${story.id}`))}
                        onComment={() => router.push(withLocale(`/dashboard/projects/${projectId}/stories/${story.id}#comments`))}
                        className="cursor-pointer hover:shadow-lg transition-shadow"
                      />
                    )
                  })}

                  {/* Load More Button (only when additional stories exist) */}
                  {filteredStories.length > visibleCount && (
                    <div className="text-center pt-6">
                      <EnhancedButton
                        variant="outline"
                        onClick={() => setVisibleCount(count => count + 12)}
                      >
                        {tProjects('detail.loadMore')} ({filteredStories.length - visibleCount})
                      </EnhancedButton>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
      </PermissionProvider>
      </ErrorBoundary>
    )
  } catch (renderError) {
    return (
      <div className="text-center py-16">
        <h1 className="text-2xl font-bold text-foreground">Render Error</h1>
        <p className="text-muted-foreground mt-2">Unable to render this project. Please refresh.</p>
        <Link href={withLocale('/dashboard')}>
          <EnhancedButton variant="outline">
            Back to Dashboard
          </EnhancedButton>
        </Link>
      </div>
    )
  }
}
