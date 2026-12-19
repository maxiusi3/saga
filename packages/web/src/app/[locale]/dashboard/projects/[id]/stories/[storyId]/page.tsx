'use client'

import { useState, useEffect } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { EnhancedButton } from '@/components/ui/enhanced-button'
import { EnhancedCard, EnhancedCardContent, EnhancedCardHeader, EnhancedCardTitle } from '@/components/ui/enhanced-card'
import { ModernAudioPlayer } from '@/components/ui/modern-audio-player'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Edit, Share, Download, Heart, MessageCircle, ChevronLeft, Printer, Mic } from 'lucide-react'
import { createClientSupabase } from '@/lib/supabase'
import Link from 'next/link'
import { useLocale, useTranslations } from 'next-intl'
import { storyService, Story } from '@/lib/stories'
import { useAuthStore } from '@/stores/auth-store'
import { StoryInteractions } from '@/components/interactions/story-interactions'
import { StoryReviewPanel } from '@/components/stories/StoryReviewPanel'
import { PublicArchivePanel } from '@/components/stories/PublicArchivePanel'
import { agentService } from '@/lib/agent-service'
import { publicArchiveService, type PublicArchiveContributionStatus } from '@/lib/public-archive-service'
import type { PublicArchiveApprovedEventSummary } from '@saga/shared/types/public-archive'
import { StorageService } from '@/lib/storage'
import { localizePath } from '@/lib/i18n/locale-path'
import {
  buildStandaloneKeepsakeHtml,
  formatFamilyShareMessage,
  triggerTextFileDownload,
} from '@/lib/keepsake-export'
import { toast } from 'sonner'

export default function StoryDetailPage() {
  const params = useParams()
  const router = useRouter()
  const { user } = useAuthStore()
  const locale = useLocale()
  const zh = locale.toLowerCase().startsWith('zh')
  const t = useTranslations('stories')
  const withLocale = (path: string) => localizePath(path, locale)
  const projectId = params.id as string
  const storyId = params.storyId as string

  const [story, setStory] = useState<Story | null>(null)
  const [isEditingTitle, setIsEditingTitle] = useState(false)
  const [editedTitle, setEditedTitle] = useState('')
  const [isFavorite, setIsFavorite] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [userRole, setUserRole] = useState<'facilitator' | 'storyteller' | null>(null)
  const [segments, setSegments] = useState<any[]>([])
  const [selectedIndex, setSelectedIndex] = useState<number>(0)
  const [isEditingSeg, setIsEditingSeg] = useState<boolean>(false)
  const [editedSegContent, setEditedSegContent] = useState<string>('')
  const [viewerOpen, setViewerOpen] = useState<boolean>(false)
  const [viewerIdx, setViewerIdx] = useState<number>(0)
  const [editingImages, setEditingImages] = useState<Array<{ url: string; thumbUrl: string }>>([])
  const [segmentsCollapsed, setSegmentsCollapsed] = useState<boolean>(false)
  const [commentViewerOpen, setCommentViewerOpen] = useState<boolean>(false)
  const [commentViewerIdx, setCommentViewerIdx] = useState<number>(0)
  const [publicContribution, setPublicContribution] = useState<PublicArchiveContributionStatus | null>(null)
  const [approvedPublicEvents, setApprovedPublicEvents] = useState<PublicArchiveApprovedEventSummary[]>([])
  // removed legacy comment images selection state

  useEffect(() => {
    const loadStory = async () => {
      if (!user?.id) {
        setError('User not authenticated')
        setLoading(false)
        return
      }

      try {
        setLoading(true)
        setError(null)

        // Load real story data
        const storyData = await storyService.getStoryById(storyId)
        if (!storyData) {
          setError('Story not found or access denied')
          setLoading(false)
          return
        }

        setStory(storyData)
        setEditedTitle(storyData.title || '')
        try {
          const rawFavs = localStorage.getItem(`saga:favorites:${user.id}`)
          const favs = rawFavs ? (JSON.parse(rawFavs) as string[]) : []
          setIsFavorite(Array.isArray(favs) && favs.includes(storyData.id))
        } catch {
          setIsFavorite(false)
        }
        
        // Determine user role - check if user is the storyteller
        const isStoryteller = storyData.storyteller_id === user.id
        setUserRole(isStoryteller ? 'storyteller' : 'facilitator')

        const segs = Array.isArray((storyData as any).segments) ? (storyData as any).segments : []
        segs.sort((a: any, b: any) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
        setSegments(segs)
        setSelectedIndex(0)

        try {
          const [contribution, events] = await Promise.all([
            publicArchiveService.getContributionStatus(storyId),
            publicArchiveService.getApprovedEvents(),
          ])
          setPublicContribution(contribution)
          setApprovedPublicEvents(events)
        } catch (error) {
          console.warn('[story/page] failed to load public archive status:', error)
          setPublicContribution(null)
          setApprovedPublicEvents([])
        }

        // removed legacy build of comment images list for selection
      } catch (error) {
        console.error('Error loading story:', error)
        setError('Failed to load story data')
      } finally {
        setLoading(false)
      }
    }

    loadStory()
  }, [storyId, user?.id])

  const handleSaveTitle = async () => {
    if (!story || !editedTitle.trim()) return

    try {
      const success = await storyService.updateStory(story.id, { title: editedTitle.trim() })
      if (success) {
        setStory(prev => prev ? { ...prev, title: editedTitle.trim() } : null)
        setIsEditingTitle(false)
        toast.success('Title updated successfully')
      } else {
        toast.error('Failed to update title')
      }
    } catch (error) {
      console.error('Error updating title:', error)
      toast.error('Failed to update title')
    }
  }

  const canEditStory = userRole === 'storyteller' && story?.storyteller_id === user?.id

  const activeAudioUrl =
    (selectedIndex === 0 ? story?.audio_url : segments[selectedIndex - 1]?.audio_url) || ''

  const handleToggleFavorite = () => {
    if (!story || !user?.id) return
    const key = `saga:favorites:${user.id}`
    try {
      const raw = localStorage.getItem(key)
      const list: string[] = raw ? JSON.parse(raw) : []
      const nextSet = new Set(Array.isArray(list) ? list : [])
      const nextFav = !nextSet.has(story.id)
      if (nextFav) nextSet.add(story.id)
      else nextSet.delete(story.id)
      localStorage.setItem(key, JSON.stringify(Array.from(nextSet)))
      setIsFavorite(nextFav)
      toast.success(nextFav ? (zh ? '已加入收藏' : 'Added to favorites') : (zh ? '已取消收藏' : 'Removed from favorites'))
    } catch {
      toast.error(zh ? '无法保存收藏状态' : 'Could not update favorites')
    }
  }

  const handleShareStory = async () => {
    if (!story) return
    const url = typeof window !== 'undefined' ? window.location.href : ''
    const message = formatFamilyShareMessage(
      {
        id: story.id,
        title: story.title || story.ai_generated_title || 'Family Story',
        summary: story.ai_summary || null,
        transcript: story.transcript || '',
        happenedAt: story.happened_at || null,
        createdAt: story.created_at,
      },
      locale,
      url,
    )
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title: story.title, text: message, url })
        return
      }
      await navigator.clipboard.writeText(message)
      toast.success(zh ? '已复制分享文案与链接' : 'Share summary and link copied')
    } catch {
      toast.error(zh ? '复制失败，请手动复制页面链接' : 'Could not share; please copy the page URL')
    }
  }

  const handleExportStoryKeepsake = () => {
    if (!story) return
    const html = buildStandaloneKeepsakeHtml({
      bookTitle: story.title || story.ai_generated_title || (zh ? '家庭故事' : 'Family Story'),
      locale,
      chapters: [
        {
          id: story.id,
          title: story.title || story.ai_generated_title || (zh ? '未命名故事' : 'Untitled Story'),
          summary: story.ai_summary || null,
          transcript: story.transcript || story.content || '',
          happenedAt: story.happened_at || null,
          createdAt: story.created_at,
          followUpQuestions: Array.isArray(story.ai_follow_up_questions) ? story.ai_follow_up_questions : undefined,
        },
      ],
    })
    const slug = (story.title || 'story').replace(/[^a-zA-Z0-9\u4e00-\u9fff]+/g, '-').slice(0, 40) || 'story'
    triggerTextFileDownload(`${slug}-keepsake.html`, html, 'text/html;charset=utf-8')
    toast.success(zh ? '故事纪念页已开始下载' : 'Story keepsake HTML downloaded')
  }

  const handleDownloadAudio = () => {
    if (!activeAudioUrl) {
      toast.error(zh ? '当前片段暂无可下载的音频' : 'No audio recording is attached to this segment')
      return
    }
    const link = document.createElement('a')
    link.href = activeAudioUrl
    link.download = ''
    link.target = '_blank'
    link.rel = 'noopener noreferrer'
    link.click()
  }



  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-sage-50 to-sage-100 p-6">
        <div className="max-w-7xl mx-auto">
          <div className="animate-pulse space-y-6">
            <div className="h-8 bg-gray-200 rounded w-1/4"></div>
            <div className="h-64 bg-gray-200 rounded"></div>
            <div className="h-32 bg-gray-200 rounded"></div>
          </div>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-sage-50 to-sage-100 p-6">
        <div className="max-w-7xl mx-auto text-center py-16">
          <h1 className="text-2xl font-bold text-gray-900">Error</h1>
          <p className="text-gray-600 mt-2">{error}</p>
          <Link href={withLocale(`/dashboard/projects/${projectId}`)}>
            <EnhancedButton variant="outline" className="mt-4">
              Back to Project
            </EnhancedButton>
          </Link>
        </div>
      </div>
    )
  }

  if (!story) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-sage-50 to-sage-100 p-6">
        <div className="max-w-7xl mx-auto text-center py-16">
          <h1 className="text-2xl font-bold text-gray-900">Story not found</h1>
          <Link href={withLocale(`/dashboard/projects/${projectId}`)}>
            <EnhancedButton variant="outline" className="mt-4">
              Back to Project
            </EnhancedButton>
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-sage-50 to-sage-100">
      <div className="max-w-7xl mx-auto p-6">
        {/* Header */}
        <div className="no-print flex flex-wrap items-center gap-4 mb-8">
          <Link href={withLocale(`/dashboard/projects/${projectId}`)}>
            <EnhancedButton variant="secondary" size="sm">
              <ChevronLeft className="h-4 w-4 mr-2" />
              {t('detail.backToStories')}
            </EnhancedButton>
          </Link>
          <div className="flex flex-wrap items-center gap-3 ml-auto">
            <EnhancedButton variant="default" size="sm" onClick={() => {
              const search = new URLSearchParams({ parent: String(storyId) })
              router.push(withLocale(`/dashboard/projects/${projectId}/record?${search.toString()}`))
            }}>
              <Mic className="h-4 w-4 mr-2" />
              {t('detail.recordFollowUp')}
            </EnhancedButton>
            <EnhancedButton variant="outline" size="sm" onClick={() => { void handleShareStory() }}>
              <Share className="h-4 w-4 mr-2" />
              Share
            </EnhancedButton>
            <EnhancedButton variant="outline" size="sm" onClick={handleExportStoryKeepsake}>
              <Download className="h-4 w-4 mr-2" />
              Export
            </EnhancedButton>
            <EnhancedButton variant="outline" size="sm" onClick={() => window.print()} aria-label={zh ? '打印纪念页' : 'Print story'}>
              <Printer className="h-4 w-4" />
            </EnhancedButton>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Main Content */}
          <div className="lg:col-span-2 space-y-6">
            {/* Story Header */}
            <EnhancedCard>
              <EnhancedCardHeader className="pb-3">
                {/* Header content removed for cleaner layout */}
              </EnhancedCardHeader>
              <EnhancedCardContent>
              {/* Story Title */}
                <div className="mb-6">
                  {isEditingTitle && canEditStory ? (
                    <div className="flex gap-2">
                      <Input
                        value={editedTitle}
                        onChange={(e) => setEditedTitle(e.target.value)}
                        className="text-2xl font-bold"
                        placeholder="Story title..."
                      />
                      <EnhancedButton onClick={handleSaveTitle} size="sm">
                        Save
                      </EnhancedButton>
                      <EnhancedButton 
                        variant="outline" 
                        onClick={() => {
                          setIsEditingTitle(false)
                          setEditedTitle(story.title)
                        }}
                        size="sm"
                      >
                        Cancel
                      </EnhancedButton>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between">
                      <h1 className="text-2xl font-bold text-gray-900">{story.title}</h1>
                      {canEditStory && (
                        <EnhancedButton 
                          variant="outline" 
                          size="sm"
                          onClick={() => setIsEditingTitle(true)}
                        >
                          <Edit className="h-4 w-4 mr-2" />
                          Edit
                        </EnhancedButton>
                      )}
                    </div>
                  )}
                </div>



                {/* Audio Player */}
                <div className="no-print mb-6">
                  <ModernAudioPlayer
                    src={activeAudioUrl}
                    showDownload={Boolean(activeAudioUrl)}
                    onDownload={handleDownloadAudio}
                    onPrevSegment={() => {
                      if (selectedIndex > 0) {
                        const nextIndex = selectedIndex - 1
                        setSelectedIndex(nextIndex)
                        setIsEditingSeg(false)
                        const text = nextIndex === 0 ? (story.transcript || '') : (segments[nextIndex - 1]?.transcript || '')
                        setEditedSegContent(text)
                      }
                    }}
                    onNextSegment={() => {
                      if (selectedIndex < segments.length) {
                        const nextIndex = selectedIndex + 1
                        setSelectedIndex(nextIndex)
                        setIsEditingSeg(false)
                        const text = nextIndex === 0 ? (story.transcript || '') : (segments[nextIndex - 1]?.transcript || '')
                        setEditedSegContent(text)
                      }
                    }}
                  />
                </div>

                {/* removed generic story images grid above transcript; replacing with comment images section below */}

                {/* Transcript */}
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-lg font-semibold text-gray-900">Transcript</h3>
                    {canEditStory && (
                      <EnhancedButton 
                        variant="outline" 
                        size="sm"
                        onClick={() => {
                          setIsEditingSeg(!isEditingSeg)
                          const text = selectedIndex === 0 ? (story.transcript || '') : (segments[selectedIndex - 1]?.transcript || '')
                          setEditedSegContent(text)
                          const imgs = selectedIndex === 0 ? (Array.isArray((story as any).images) ? (story as any).images : []) : (Array.isArray(segments[selectedIndex - 1]?.images) ? segments[selectedIndex - 1].images : [])
                          setEditingImages(imgs.slice())
                        }}
                      >
                        <Edit className="h-4 w-4 mr-2" />
                        {isEditingSeg ? 'Cancel' : 'Edit'}
                      </EnhancedButton>
                    )}
                  </div>
                  
                  {isEditingSeg ? (
                    <div className="space-y-4">
                      <Textarea
                        value={editedSegContent}
                        onChange={(e) => setEditedSegContent(e.target.value)}
                        rows={10}
                        aria-label={zh ? '编辑故事文字稿' : 'Edit story transcript'}
                        className="min-h-[220px] bg-white font-sans text-base leading-relaxed"
                      />
                      <div className="space-y-2">
                        <div className="flex flex-wrap gap-2">
                          {editingImages.map((img, idx) => (
                            <div key={idx} className="relative">
                              <img src={img.thumbUrl || img.url} alt="img" className="w-16 h-16 object-cover rounded" />
                              <button
                                className="absolute -top-2 -right-2 bg-red-600 text-white rounded-full w-6 h-6"
                                onClick={() => {
                                  setEditingImages(prev => prev.filter((_, i) => i !== idx))
                                }}
                                aria-label="Remove"
                              >
                                ×
                              </button>
                            </div>
                          ))}
                        </div>
                        <input type="file" accept="image/jpeg,image/png" multiple onChange={async (e) => {
                          const files = Array.from(e.target.files || []).slice(0, 6)
                          const storage = new StorageService()
                          const ups: Array<{ url: string; thumbUrl: string }> = []
                          for (let i = 0; i < files.length; i++) {
                            const res = await storage.uploadImageWithThumb(files[i], `images/stories/${storyId}`)
                            if (res.success && res.url && res.thumbUrl) ups.push({ url: res.url, thumbUrl: res.thumbUrl })
                          }
                          setEditingImages(prev => [...prev, ...ups])
                        }} />
                      </div>
                      <div className="flex gap-2">
                        <EnhancedButton onClick={async () => {
                          try {
                            if (selectedIndex === 0) {
                              const ok = await storyService.updateStory(story.id, { transcript: editedSegContent, images: editingImages as any })
                              if (ok) {
                                setStory(prev => prev ? { ...prev, transcript: editedSegContent, images: editingImages as any } : prev)
                              }
                            } else {
                              const headers: Record<string, string> = { 'Content-Type': 'application/json' }
                              const supa = createClientSupabase()
                              const { data: { session } } = await supa.auth.getSession()
                              if (session?.access_token) headers['Authorization'] = `Bearer ${session.access_token}`
                              const next = segments.slice()
                              next[selectedIndex - 1] = { ...next[selectedIndex - 1], transcript: editedSegContent, images: editingImages }
                              const resp = await fetch(`/api/stories/${storyId}/segments`, { method: 'POST', credentials: 'include', headers, body: JSON.stringify({ segments: next }) })
                              if (resp.ok) setSegments(next)
                            }
                            setIsEditingSeg(false)
                            toast.success('Saved')
                          } catch {
                            toast.error('Save failed')
                          }
                        }}>
                          Save
                        </EnhancedButton>
                        <EnhancedButton variant="outline" onClick={() => { setIsEditingSeg(false) }}>
                          Cancel
                        </EnhancedButton>
                      </div>
                    </div>
                  ) : (
                    <div className="prose prose-gray max-w-none">
                      <div className="text-gray-700 leading-relaxed whitespace-pre-wrap">{selectedIndex === 0 ? (story.transcript || '') : (segments[selectedIndex - 1]?.transcript || '')}</div>
                      {selectedIndex > 0 && Array.isArray(segments[selectedIndex - 1]?.images) && segments[selectedIndex - 1].images.length > 0 && (
                        <div className="mt-3 flex flex-wrap gap-2">
                          {segments[selectedIndex - 1].images.map((img: any, idx: number) => (
                            <img key={idx} src={img.thumbUrl || img.url} alt="img" className="w-16 h-16 object-cover rounded cursor-zoom-in" onClick={() => { setViewerIdx(idx); setViewerOpen(true) }} />
                          ))}
                        </div>
                      )}
                      {/* Comment Images from interactions (added to story) */}
                      {selectedIndex === 0 && Array.isArray((story as any).images) && (story as any).images.filter((i: any) => i.source === 'comment').length > 0 && (
                        <div className="mt-6">
                          <h4 className="text-sm font-medium text-gray-700 mb-2">Comment Images</h4>
                          <div className="grid grid-cols-3 gap-2">
                            {((story as any).images as any[]).filter((i: any) => i.source === 'comment').map((img: any, idx: number) => (
                              <div key={idx} className="aspect-square rounded overflow-hidden">
                                <img
                                  src={img.thumbUrl || img.url}
                                  alt="comment"
                                  className="w-full h-full object-cover cursor-zoom-in"
                                  onClick={() => { setCommentViewerIdx(idx); setCommentViewerOpen(true) }}
                                />
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </EnhancedCardContent>
            </EnhancedCard>
            {/* Segments moved to sidebar */}

            {user?.id && <StoryReviewPanel storyId={storyId} actorId={user.id} locale={locale} />}

            <PublicArchivePanel
              storyId={storyId}
              userRole={userRole}
              isStoryteller={story.storyteller_id === user?.id}
              contribution={publicContribution}
              approvedEvents={approvedPublicEvents}
              onGeneratePreview={async () => {
                await agentService.processStoryWithEditorAgent({ storyId })
                return publicArchiveService.generatePreview(storyId)
              }}
              onCommit={async (previewId) => {
                await publicArchiveService.commitContribution(storyId, previewId)
                setPublicContribution(await publicArchiveService.getContributionStatus(storyId))
                setApprovedPublicEvents(await publicArchiveService.getApprovedEvents())
              }}
              onInvite={() => publicArchiveService.inviteStoryteller(storyId)}
              onWithdraw={async (contributionId) => {
                await publicArchiveService.withdrawContribution(contributionId)
                setPublicContribution(await publicArchiveService.getContributionStatus(storyId))
                setApprovedPublicEvents(await publicArchiveService.getApprovedEvents())
              }}
            />

            {/* Comments and Follow-up Questions */}
            <StoryInteractions
              storyId={storyId}
              projectId={projectId}
              userRole={userRole || 'facilitator'}
              isProjectOwner={false}
              isStoryteller={story.storyteller_id === user?.id}
            />

            {/* removed legacy comment images selection card */}
          </div>

          {/* Sidebar */}
          <div className="space-y-6">
            {/* Segments at top */}
            <EnhancedCard>
              <EnhancedCardHeader className="flex items-center justify-between">
                <EnhancedCardTitle>Segments</EnhancedCardTitle>
                <div className="text-xs text-muted-foreground">{[...segments].length + 1} segments</div>
              </EnhancedCardHeader>
              <EnhancedCardContent>
                <div className="mb-2">
                  <EnhancedButton variant="outline" size="sm" onClick={() => setSegmentsCollapsed(v => !v)}>
                    {segmentsCollapsed ? 'Expand' : 'Collapse'}
                  </EnhancedButton>
                </div>
                {!segmentsCollapsed && (
                  <div className="space-y-3">
                    {[{ id: 'original', created_at: story.created_at, audio_url: story.audio_url, transcript: story.transcript }, ...segments].map((item: any, idx: number) => (
                      <button key={item.id || idx} className={`w-full text-left p-3 rounded border transition ${selectedIndex === idx ? 'border-blue-500 bg-blue-50' : 'hover:bg-sage-50'}`} onClick={() => {
                        setSelectedIndex(idx)
                        setIsEditingSeg(false)
                        const text = idx === 0 ? (story.transcript || '') : (segments[idx - 1]?.transcript || '')
                        setEditedSegContent(text)
                      }}>
                        <h3 className="text-lg font-semibold">{idx === 0 ? 'Original' : `Segment ${idx}`}</h3>
                        <div className="text-xs text-muted-foreground mt-1">{new Date(item.created_at).toLocaleString()}</div>
                      </button>
                    ))}
                  </div>
                )}
                {segmentsCollapsed && (
                  <div>
                    {(() => {
                      const item = [{ id: 'original', created_at: story.created_at }, ...segments][selectedIndex]
                      return (
                        <div className="p-3 rounded border bg-sage-50">
                          <h3 className="text-lg font-semibold">{selectedIndex === 0 ? 'Original' : `Segment ${selectedIndex}`}</h3>
                          <div className="text-xs text-muted-foreground mt-1">{new Date(item.created_at).toLocaleString()}</div>
                        </div>
                      )
                    })()}
                  </div>
                )}
              </EnhancedCardContent>
            </EnhancedCard>
            {/* AI Suggested Questions */}
            {story.ai_follow_up_questions && story.ai_follow_up_questions.length > 0 && (
              <EnhancedCard>
                <EnhancedCardHeader>
                  <EnhancedCardTitle className="flex items-center gap-2">
                    <MessageCircle className="w-5 h-5 text-sage-600" />
                    {t('detail.aiSuggestedQuestions')}
                  </EnhancedCardTitle>
                </EnhancedCardHeader>
                <EnhancedCardContent>
                  <div className="space-y-2">
                    {story.ai_follow_up_questions.map((question, index) => (
                      <button
                        key={index}
                        type="button"
                        onClick={() => {
                          const search = new URLSearchParams({
                            parent: String(storyId),
                            prompt: question,
                          })
                          router.push(withLocale(`/dashboard/projects/${projectId}/record?${search.toString()}`))
                        }}
                        className="text-left p-3 text-sm text-gray-700 hover:bg-sage-50 rounded-lg border border-gray-200 w-full transition-colors"
                      >
                        {question}
                      </button>
                    ))}
                  </div>
                </EnhancedCardContent>
              </EnhancedCard>
            )}

            {/* Story Actions */}
            <EnhancedCard className="no-print">
              <EnhancedCardHeader>
                <EnhancedCardTitle>Story Actions</EnhancedCardTitle>
              </EnhancedCardHeader>
              <EnhancedCardContent>
                <div className="space-y-3">
                  <EnhancedButton
                    variant="outline"
                    size="sm"
                    aria-pressed={isFavorite}
                    onClick={handleToggleFavorite}
                    className="w-full justify-start"
                  >
                    <Heart className={`w-4 h-4 mr-2 ${isFavorite ? 'fill-rose-500 text-rose-500' : ''}`} />
                    {isFavorite ? (zh ? '已收藏' : 'Favorited') : t('detail.addToFavorites')}
                  </EnhancedButton>
                  <EnhancedButton
                    variant="outline"
                    size="sm"
                    disabled={!activeAudioUrl}
                    onClick={handleDownloadAudio}
                    className="w-full justify-start"
                  >
                    <Download className="w-4 h-4 mr-2" />
                    {t('detail.downloadAudio')}
                  </EnhancedButton>
                  <EnhancedButton
                    variant="outline"
                    size="sm"
                    onClick={() => { void handleShareStory() }}
                    className="w-full justify-start"
                  >
                    <Share className="w-4 h-4 mr-2" />
                    {t('actions.shareStory')}
                  </EnhancedButton>
                </div>
              </EnhancedCardContent>
            </EnhancedCard>

            
          </div>
        </div>
      </div>
      {viewerOpen && selectedIndex > 0 && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-[9999]" onClick={() => setViewerOpen(false)}>
          <div className="relative max-w-4xl w-full px-6" onClick={(e) => e.stopPropagation()}>
            <img src={segments[selectedIndex - 1].images[viewerIdx]?.url} alt="full" className="max-h-[80vh] mx-auto" />
            <div className="absolute left-4 top-1/2 -translate-y-1/2">
              <EnhancedButton variant="secondary" onClick={() => setViewerIdx((viewerIdx - 1 + segments[selectedIndex - 1].images.length) % segments[selectedIndex - 1].images.length)}>◀</EnhancedButton>
            </div>
            <div className="absolute right-4 top-1/2 -translate-y-1/2">
              <EnhancedButton variant="secondary" onClick={() => setViewerIdx((viewerIdx + 1) % segments[selectedIndex - 1].images.length)}>▶</EnhancedButton>
            </div>
            <div className="absolute right-4 top-4">
              <EnhancedButton variant="secondary" onClick={() => setViewerOpen(false)}>✕</EnhancedButton>
            </div>
          </div>
        </div>
      )}

      {commentViewerOpen && Array.isArray((story as any).images) && ((story as any).images.filter((i: any) => i.source === 'comment').length > 0) && (
        <div className="fixed inset-0 bg-black/80 z-[9999]" onClick={() => setCommentViewerOpen(false)}>
          <div className="absolute inset-0 flex items-center justify-center" onClick={(e) => e.stopPropagation()}>
            <img src={((story as any).images as any[]).filter((i: any) => i.source === 'comment')[commentViewerIdx]?.url} alt="full" className="max-h-[80vh] max-w-[90vw] object-contain" />
          </div>
          <div className="absolute left-2 top-1/2 -translate-y-1/2">
            <EnhancedButton variant="secondary" className="rounded-full" onClick={(e) => { e.stopPropagation(); const list = ((story as any).images as any[]).filter((i: any) => i.source === 'comment'); setCommentViewerIdx((commentViewerIdx - 1 + list.length) % list.length) }}>◀</EnhancedButton>
          </div>
          <div className="absolute right-2 top-1/2 -translate-y-1/2">
            <EnhancedButton variant="secondary" className="rounded-full" onClick={(e) => { e.stopPropagation(); const list = ((story as any).images as any[]).filter((i: any) => i.source === 'comment'); setCommentViewerIdx((commentViewerIdx + 1) % list.length) }}>▶</EnhancedButton>
          </div>
          <div className="absolute right-4 top-4">
            <EnhancedButton variant="secondary" className="rounded-full" onClick={(e) => { e.stopPropagation(); setCommentViewerOpen(false) }}>×</EnhancedButton>
          </div>
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 text-white text-sm">
            {commentViewerIdx + 1}/{((story as any).images as any[]).filter((i: any) => i.source === 'comment').length}
          </div>
        </div>
      )}
    </div>
  )
}
// removed legacy handler for selecting comment images into story
