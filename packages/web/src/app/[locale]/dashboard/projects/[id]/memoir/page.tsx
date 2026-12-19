'use client'

import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { useLocale } from 'next-intl'
import { Skeleton } from '@/components/ui/skeleton'
import { Button } from '@/components/ui/button'
import { FamilyMemoirReader } from '@/components/memoir/FamilyMemoirReader'
import { projectService, type ProjectWithMembers } from '@/lib/projects'
import { storyService } from '@/lib/stories'
import type { MemoirStoryItem } from '@/lib/memoir-book'
import { useAuthStore } from '@/stores/auth-store'
import { localizePath } from '@/lib/i18n/locale-path'

export default function ProjectMemoirPage() {
  const params = useParams()
  const locale = useLocale()
  const { user } = useAuthStore()
  const projectId = params.id as string
  const zh = locale.toLowerCase().startsWith('zh')

  const [project, setProject] = useState<ProjectWithMembers | null>(null)
  const [stories, setStories] = useState<MemoirStoryItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    const loadMemoir = async () => {
      if (!user?.id) {
        if (active) {
          setError(zh ? '请先登录后阅读家族回忆录。' : 'Please sign in to read this family memoir.')
          setLoading(false)
        }
        return
      }
      try {
        setLoading(true)
        setError(null)
        const userProjects = await projectService.getUserProjects(user.id)
        const target = (userProjects || []).find((item) => item.id === projectId) ?? null
        if (!target) {
          if (active) {
            setError(zh ? '未找到该项目或暂无访问权限。' : 'Project not found or access denied.')
            setLoading(false)
          }
          return
        }
        const projectStories = await storyService.getStoriesByProject(projectId)
        if (!active) return
        setProject(target)
        setStories((projectStories || []) as MemoirStoryItem[])
      } catch {
        if (active) {
          setError(zh ? '加载回忆录失败，请刷新重试。' : 'Failed to load the family memoir.')
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadMemoir()
    return () => {
      active = false
    }
  }, [projectId, user?.id, zh])

  if (loading) {
    return (
      <div className="min-h-screen bg-parchment-100 p-8">
        <div className="mx-auto max-w-4xl space-y-6">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-64 w-full rounded-2xl" />
          <Skeleton className="h-96 w-full rounded-2xl" />
        </div>
      </div>
    )
  }

  if (error || !project) {
    return (
      <div className="min-h-screen bg-parchment-100 px-6 py-20 text-center space-y-4">
        <h1 className="font-serif text-2xl font-bold text-stone-900">
          {error || (zh ? '未找到项目' : 'Project not found')}
        </h1>
        <Button asChild variant="outline">
          <Link href={localizePath('/dashboard', locale)}>
            {zh ? '返回工作台' : 'Back to Dashboard'}
          </Link>
        </Button>
      </div>
    )
  }

  return (
    <FamilyMemoirReader
      projectId={project.id}
      projectName={project.name}
      projectDescription={project.description}
      stories={stories}
      locale={locale}
    />
  )
}
