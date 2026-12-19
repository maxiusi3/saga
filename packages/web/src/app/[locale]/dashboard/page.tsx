'use client'

import { useState, useEffect } from 'react'
import { EnhancedButton } from '@/components/ui/enhanced-button'
import { ProjectCard } from '@/components/ui/project-card'
import { EnhancedCard, EnhancedCardContent, EnhancedCardHeader, EnhancedCardTitle } from '@/components/ui/enhanced-card'
import { BookOpen, Plus, Mic, ArrowRight, Lightbulb } from 'lucide-react'
import { projectService, ProjectWithMembers } from '@/lib/projects'
import { useAuthStore } from '@/stores/auth-store'
import { Skeleton } from '@/components/ui/skeleton'
import { useLocale, useTranslations } from 'next-intl'
import Link from 'next/link'
import { deriveDashboardFocus } from '@/lib/onboarding-state'
import { trackFunnelEvent } from '@/lib/analytics'

export default function DashboardPage() {
  const { user } = useAuthStore()
  const locale = useLocale()
  const tDashboard = useTranslations('dashboard')
  const zh = locale.toLowerCase().startsWith('zh')
  const withLocale = (path: string) => {
    if (!path.startsWith('/')) return path
    if (path === `/${locale}` || path.startsWith(`/${locale}/`)) return path
    return `/${locale}${path}`
  }
  const [projects, setProjects] = useState<ProjectWithMembers[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const loadDashboardData = async () => {
      if (!user?.id) {
        setProjects([])
        setLoading(false)
        return
      }

      try {
        setLoading(true)
        const projectsPromise = projectService.getUserProjects(user.id)
        const timeoutPromise = new Promise<ProjectWithMembers[]>((_, reject) =>
          setTimeout(() => reject(new Error('Projects fetch timeout')), 5000),
        )
        const userProjects = await Promise.race([projectsPromise, timeoutPromise])
        setProjects(userProjects || [])
      } catch (projectError) {
        console.warn('Dashboard: Projects fetch failed:', projectError)
        setProjects([])
      } finally {
        setLoading(false)
      }
    }

    loadDashboardData()
  }, [user?.id])

  const ownedProjects = projects.filter((p) => p.is_owner)
  const participatingProjects = projects.filter((p) => !p.is_owner)
  const focus = deriveDashboardFocus({ ownedProjects, participatingProjects })

  if (loading) {
    return (
      <div className="min-h-screen bg-background">
        <header className="border-b border-border bg-background/95 backdrop-blur-sm">
          <div className="container mx-auto px-6 py-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-4">
                <Skeleton className="w-10 h-10 rounded-xl" />
                <div>
                  <Skeleton className="h-8 w-48 mb-2" />
                  <Skeleton className="h-4 w-64" />
                </div>
              </div>
              <Skeleton className="h-10 w-40" />
            </div>
          </div>
        </header>
        <main id="main-content" className="container-responsive container mx-auto px-6 py-8" aria-busy="true">
          <Skeleton className="h-36 w-full mb-8" />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {[1, 2].map((i) => (
              <Skeleton key={i} className="h-48" />
            ))}
          </div>
        </main>
      </div>
    )
  }

  const focusCopy = {
    first_story: {
      title: zh ? '开始你的第一段 60 秒故事' : 'Start your first 60-second story',
      subtitle: zh
        ? '试点期间无需购买项目即可先试录 60 秒，立即看到转录、标题和追问。正式家庭项目可通过试点申请开通。'
        : 'No purchase needed to try your first 60-second recording and see a transcript, title, and follow-ups today.',
      primaryLabel: zh ? '开始 60 秒试录' : 'Start 60-Second Story',
      secondaryLabel: zh ? '申请免费家庭试点' : 'Apply for Free Pilot',
    },
    record_invited: {
      title: zh ? '有人邀请你讲第一段故事' : 'Ready to record your first invited story',
      subtitle: zh
        ? '点一下直接进入录音页，回答一个轻松的具体问题即可。'
        : 'Open the recorder to answer one simple, gentle question in your own voice.',
      primaryLabel: zh ? '开始第一次访谈' : 'Start First Interview',
      secondaryLabel: zh ? '查看项目' : 'Open Project',
    },
    record_first: {
      title: zh ? '录下这个项目的第一段故事' : 'Record the first story in your project',
      subtitle: zh
        ? '不必一次讲完人生，先从一段 1–2 分钟的小回忆开始。'
        : 'You do not need to finish everything at once—start with one short memory.',
      primaryLabel: zh ? '开始第一次访谈' : 'Start First Interview',
      secondaryLabel: zh ? '查看项目' : 'Open Project',
    },
    record_next: {
      title: zh ? '继续记录下一段故事' : 'Record your next story',
      subtitle: zh
        ? '每一次短对话都会自然积累成家族章节。'
        : 'Each short conversation adds another chapter to your family archive.',
      primaryLabel: zh ? '继续录制故事' : 'Record Next Story',
      secondaryLabel: zh ? '查看已有故事' : 'View Stories',
    },
  }[focus.kind]

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b border-border bg-background/95 backdrop-blur-sm">
        <div className="container mx-auto px-6 py-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center space-x-4">
              <div className="w-10 h-10 bg-gradient-to-br from-primary to-secondary rounded-xl flex items-center justify-center">
                <BookOpen className="h-6 w-6 text-white" />
              </div>
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold text-foreground">
                  {tDashboard('page.welcome', {
                    name: user?.user_metadata?.name || user?.email?.split('@')[0] || 'User',
                  })}
                </h1>
                <p className="text-muted-foreground">
                  {projects.length} {tDashboard('welcomeHeader.metrics.projects')}
                </p>
              </div>
            </div>
            <EnhancedButton
              asChild
              size="lg"
              className="touch-target mobile-full bg-gradient-to-r from-primary to-secondary hover:from-primary/90 hover:to-secondary/90"
            >
              <Link
                href={withLocale('/dashboard/projects/create')}
                aria-label={tDashboard('actions.createNewSaga')}
              >
                {tDashboard('actions.createNewSaga')}
                <Plus className="h-5 w-5 ml-2" />
              </Link>
            </EnhancedButton>
          </div>
        </div>
      </header>

      <main id="main-content" className="container-responsive container mx-auto px-6 py-8">
        <div className="space-y-8">
          {/* Single Primary Action Focus Card (derived from real server state) */}
          <section aria-label={focusCopy.title}>
            <EnhancedCard className="p-6 sm:p-8 bg-gradient-to-br from-primary/10 to-secondary/5 border-primary/25">
              <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-2 max-w-2xl">
                  <h2 className="text-xl sm:text-2xl font-bold text-foreground">
                    {focusCopy.title}
                  </h2>
                  <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
                    {focusCopy.subtitle}
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row gap-3 shrink-0">
                  <EnhancedButton asChild size="lg" className="touch-target">
                    <Link
                      href={withLocale(focus.primaryHref)}
                      onClick={() =>
                        trackFunnelEvent(
                          focus.kind === 'first_story' ? 'cta_clicked' : 'recording_started',
                          { locale, source: 'dashboard_focus', kind: focus.kind },
                        )
                      }
                    >
                      <Mic className="h-4 w-4 mr-2" />
                      {focusCopy.primaryLabel}
                    </Link>
                  </EnhancedButton>
                  <EnhancedButton asChild variant="outline" size="lg" className="touch-target">
                    <Link href={withLocale(focus.secondaryHref)}>
                      {focusCopy.secondaryLabel}
                      <ArrowRight className="h-4 w-4 ml-2" />
                    </Link>
                  </EnhancedButton>
                </div>
              </div>
            </EnhancedCard>
          </section>

          {/* My Projects */}
          <section>
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-semibold text-foreground">{tDashboard('sections.myProjects')}</h2>
              <span className="text-sm text-muted-foreground">
                {tDashboard('page.ownedCount', { count: ownedProjects.length })}
              </span>
            </div>

            {ownedProjects.length === 0 ? (
              <EnhancedCard
                className="p-8 text-center bg-gradient-to-br from-primary/5 to-primary/10 border-primary/20"
                role="list"
                aria-label={tDashboard('sections.myProjects')}
              >
                <div className="space-y-4" role="listitem">
                  <div className="text-4xl mb-4">{tDashboard('page.empty.owned.emoji')}</div>
                  <h3 className="text-lg font-semibold text-foreground">{tDashboard('page.empty.owned.title')}</h3>
                  <p className="text-muted-foreground">{tDashboard('page.empty.owned.subtitle')}</p>
                  <div className="flex flex-col sm:flex-row gap-3 justify-center">
                    <EnhancedButton asChild className="touch-target-large mobile-full">
                      <Link href={withLocale('/first-story')}>
                        <Mic className="h-4 w-4 mr-2" />
                        {zh ? '体验 60 秒首故事' : 'Try 60-Second Story'}
                      </Link>
                    </EnhancedButton>
                    <EnhancedButton asChild variant="outline" className="touch-target mobile-full">
                      <Link
                        href={withLocale('/dashboard/projects/create')}
                        aria-label={tDashboard('actions.createNewSaga')}
                      >
                        <Plus className="h-4 w-4 mr-2" />
                        {tDashboard('actions.createNewSaga')}
                      </Link>
                    </EnhancedButton>
                  </div>
                </div>
              </EnhancedCard>
            ) : (
              <div className="grid-responsive grid grid-cols-1 md:grid-cols-2 gap-6" role="list" aria-label={tDashboard('sections.myProjects')}>
                {ownedProjects.map((project) => (
                  <div key={project.id} role="listitem">
                    <ProjectCard
                      id={project.id}
                      title={project.name}
                      description={project.description || ''}
                      createdAt={new Date(project.created_at).toLocaleDateString(locale, { month: 'long', year: 'numeric' })}
                      storyCount={project.story_count}
                      status={project.status as 'active' | 'archived'}
                      members={project.members.map((m) => ({
                        id: m.id,
                        name: `User ${m.user_id.slice(0, 8)}`,
                        role: m.role as 'owner' | 'facilitator' | 'storyteller',
                        status: m.status as 'active' | 'pending',
                      }))}
                      isOwner={project.is_owner}
                      onEnter={() => { window.location.href = withLocale(`/dashboard/projects/${project.id}`) }}
                      onManage={() => { window.location.href = withLocale(`/dashboard/projects/${project.id}/settings`) }}
                      onMore={() => { window.location.href = withLocale(`/dashboard/projects/${project.id}/settings`) }}
                    />
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Participating Projects */}
          <section>
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-semibold text-foreground">{tDashboard('sections.projectsImIn')}</h2>
              <span className="text-sm text-muted-foreground">
                {tDashboard('page.participatingCount', { count: participatingProjects.length })}
              </span>
            </div>

            {participatingProjects.length === 0 ? (
              <EnhancedCard className="p-8 text-center" role="list" aria-label={tDashboard('sections.projectsImIn')}>
                <div className="space-y-4" role="listitem">
                  <div className="text-4xl mb-4">{tDashboard('page.empty.participating.emoji')}</div>
                  <h3 className="text-lg font-semibold text-foreground">{tDashboard('page.empty.participating.title')}</h3>
                  <p className="text-muted-foreground">{tDashboard('page.empty.participating.subtitle')}</p>
                </div>
              </EnhancedCard>
            ) : (
              <div className="grid-responsive grid grid-cols-1 md:grid-cols-2 gap-6" role="list" aria-label={tDashboard('sections.projectsImIn')}>
                {participatingProjects.map((project) => (
                  <div key={project.id} role="listitem">
                    <ProjectCard
                      id={project.id}
                      title={project.name}
                      description={project.description || ''}
                      createdAt={new Date(project.created_at).toLocaleDateString(locale, { month: 'long', year: 'numeric' })}
                      storyCount={project.story_count}
                      status={project.status as 'active' | 'archived'}
                      members={project.members.map((m) => ({
                        id: m.id,
                        name: `User ${m.user_id.slice(0, 8)}`,
                        role: m.role as 'owner' | 'facilitator' | 'storyteller',
                        status: m.status as 'active' | 'pending',
                      }))}
                      isOwner={project.is_owner}
                      onEnter={() => { window.location.href = withLocale(`/dashboard/projects/${project.id}`) }}
                      onMore={() => { window.location.href = withLocale(`/dashboard/projects/${project.id}`) }}
                    />
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Quick Actions (real wired links) */}
          <section>
            <EnhancedCard className="bg-gradient-to-br from-primary/5 to-secondary/5 border-primary/20">
              <EnhancedCardHeader>
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-gradient-to-br from-primary/20 to-secondary/20 rounded-lg flex items-center justify-center">
                    <Lightbulb className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <EnhancedCardTitle>{tDashboard('page.quickActions.title')}</EnhancedCardTitle>
                    <p className="text-sm text-muted-foreground">{tDashboard('page.quickActions.subtitle')}</p>
                  </div>
                </div>
              </EnhancedCardHeader>
              <EnhancedCardContent>
                <div className="flex flex-wrap gap-3">
                  <EnhancedButton asChild variant="default" size="sm">
                    <Link
                      href={withLocale(focus.primaryHref)}
                      onClick={() =>
                        trackFunnelEvent('recording_started', {
                          locale,
                          source: 'dashboard_quick_actions',
                        })
                      }
                    >
                      {tDashboard('page.quickActions.recordStory')}
                    </Link>
                  </EnhancedButton>
                  <EnhancedButton asChild variant="outline" size="sm">
                    <Link href={withLocale(focus.secondaryHref)}>
                      {focus.kind === 'first_story'
                        ? zh ? '申请免费试点' : 'Apply for Pilot'
                        : tDashboard('page.quickActions.reviewPending')}
                    </Link>
                  </EnhancedButton>
                </div>
              </EnhancedCardContent>
            </EnhancedCard>
          </section>

          <div className="grid-responsive" aria-hidden="true" />
        </div>
      </main>
    </div>
  )
}
