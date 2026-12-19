'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Navigation } from '@/components/layout/navigation'
import Link from 'next/link'
import { BookOpen, Mic, User as UserIcon } from 'lucide-react'
import { Button } from '@/components/ui'
import { useAuthStore } from '@/stores/auth-store'
import { useLocale, useTranslations } from 'next-intl'

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const { user, isAuthenticated, isLoading, initialize } = useAuthStore()
  const router = useRouter()
  const [initialized, setInitialized] = useState(false)
  const locale = useLocale()
  const t = useTranslations('common')

  const withLocale = (path: string) => {
    const normalized = path.startsWith('/') ? path : `/${path}`
    const seg = normalized.split('/')[1]
    if (seg === 'en' || seg === 'zh-CN' || seg === 'zh-TW') return normalized
    return `/${locale}${normalized}`
  }

  useEffect(() => {
    // Initialize auth store only once
    if (!user && !isLoading && !initialized) {
      setInitialized(true)
      initialize()
    }
  }, [user, isLoading, initialized, initialize])

  useEffect(() => {
    // Add delay before redirecting to allow session sync
    if (!isLoading && !isAuthenticated) {
      const timer = setTimeout(() => {
        router.push(withLocale('/auth/signin'))
      }, 2000) // Wait 2 seconds for auth state to sync

      return () => {
        clearTimeout(timer)
      }
    }
  }, [isAuthenticated, isLoading, router])

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    )
  }

  if (!isAuthenticated || !user) {
    return null
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Navigation */}
      <Navigation />

      {/* Main Content */}
      <main id="main-content" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {children}
      </main>

      {/* Mobile Navigation */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 bg-background border-t border-border shadow-lg">
        <div className="flex justify-around">
          <Button asChild variant="ghost" className="flex-1 flex-col h-auto py-2 text-xs rounded-none">
            <Link href={withLocale('/dashboard')}>
              <BookOpen className="w-5 h-5 mb-1" />
              <span className="font-medium">{t('mobileNav.mySagas')}</span>
            </Link>
          </Button>
          <Button asChild variant="ghost" className="flex-1 flex-col h-auto py-2 text-xs rounded-none">
            <Link href={withLocale('/first-story')}>
              <Mic className="w-5 h-5 mb-1" />
              <span>{locale.toLowerCase().startsWith('zh') ? '60 秒试录' : '60s Story'}</span>
            </Link>
          </Button>
          <Button asChild variant="ghost" className="flex-1 flex-col h-auto py-2 text-xs rounded-none">
            <Link href={withLocale('/dashboard/profile')}>
              <UserIcon className="w-5 h-5 mb-1" />
              <span>{t('nav.profile')}</span>
            </Link>
          </Button>
        </div>
      </nav>

      {/* Bottom padding for mobile nav */}
      <div className="md:hidden h-20"></div>
    </div>
  )
}
