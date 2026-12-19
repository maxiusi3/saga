'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useTranslations, useLocale } from 'next-intl'
import {
  BookOpen,
  Mic,
  FileText,
  Lock,
  ArrowRight,
  MessageSquareHeart,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import LocaleSwitcher from '@/components/i18n/LocaleSwitcher'
import { PilotWaitlistForm } from '@/components/home/pilot-waitlist-form'
import { FIRST_STORY_SAMPLES, isChineseLocale } from '@/lib/first-story-samples'
import { trackFunnelEvent } from '@/lib/analytics'

export default function HomePage() {
  const t = useTranslations('pages.home')
  const router = useRouter()
  const locale = useLocale()
  const zh = isChineseLocale(locale)
  const langKey = zh ? 'zh-CN' : 'en'
  const sample = FIRST_STORY_SAMPLES[0]

  const renderWithBreaks = (text: string) => {
    const parts = text.split('\n')
    return parts.map((line, idx) => (
      <span key={idx}>
        {line}
        {idx < parts.length - 1 && <br />}
      </span>
    ))
  }

  useEffect(() => {
    const query = new URLSearchParams(window.location.search)
    const fragment = new URLSearchParams(window.location.hash.slice(1))
    // Preserve bare invite-link guidance; it carries no credential or token.
    if (!window.location.hash && query.size === 1 && query.get('type') === 'invite') {
      router.push(`/${locale}/accept-invitation`)
      return
    }
    const keys = ['access_token', 'refresh_token', 'token_type', 'type', 'expires_in', 'expires_at', 'provider_token', 'provider_refresh_token', 'code', 'token_hash', 'error', 'error_code', 'error_description']
    if (!keys.some(key => query.has(key) || fragment.has(key))) return
    try { window.history.replaceState(window.history.state, '', window.location.pathname) } catch { /* best effort */ }
    router.replace(`/${locale}/auth/signin?error=auth_failed`)
  }, [router, locale])

  return (
    <>
      {/* Navigation */}
      <nav className="fixed top-0 left-0 right-0 z-50 bg-white/85 backdrop-blur-md border-b border-stone-200/70">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-4">
          <Link href={`/${locale}`} className="flex items-center gap-2">
            <BookOpen className="w-6 h-6 text-[#2D5A3D]" />
            <span className="text-xl font-bold text-[#2D5A3D]">{t('navigation.brandName')}</span>
          </Link>
          <div className="hidden md:flex items-center gap-8 text-sm font-medium text-stone-700">
            <a href="#what-you-get" className="hover:text-[#2D5A3D] transition-colors">
              {t('navigation.whatYouGet')}
            </a>
            <a href="#how-it-works" className="hover:text-[#2D5A3D] transition-colors">
              {t('navigation.howItWorks')}
            </a>
            <Link
              href={`/${locale}/first-story`}
              className="hover:text-[#2D5A3D] transition-colors"
              onClick={() => trackFunnelEvent('cta_clicked', { location: 'nav', target: 'first_story', locale })}
            >
              {t('navigation.tryFirstStory')}
            </Link>
          </div>
          <div className="flex items-center gap-3">
            <LocaleSwitcher />
            <Link
              href={`/${locale}/auth/signin`}
              className="hidden sm:inline-block text-sm font-medium text-stone-700 hover:text-[#2D5A3D] transition-colors px-2"
            >
              {t('navigation.signIn')}
            </Link>
            <a
              href="#pilot-apply"
              onClick={() => trackFunnelEvent('cta_clicked', { location: 'nav', target: 'pilot_apply', locale })}
            >
              <Button className="bg-[#F59E0B] text-white hover:bg-[#D97706]">
                {t('navigation.applyPilot')}
              </Button>
            </a>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="relative min-h-[92vh] flex items-center justify-center overflow-hidden pt-20">
        <div
          className="absolute inset-0 bg-cover bg-center"
          style={{
            backgroundImage: "url('/cta-background.jpg')",
          }}
        >
          <div className="absolute inset-0 bg-gradient-to-br from-[#2D5A3D]/95 via-[#3D6B4D]/92 to-[#234730]/96"></div>
        </div>

        <div className="relative z-10 text-center px-6 py-16 max-w-4xl">
          <p className="text-xs md:text-sm uppercase tracking-[0.28em] text-[#F59E0B] font-semibold mb-6">
            {t('hero.tagline')}
          </p>
          <h1 className="font-serif text-4xl sm:text-6xl lg:text-7xl font-bold text-white mb-6 leading-[1.14] tracking-tight">
            {renderWithBreaks(t('hero.title'))}
          </h1>
          <p className="text-lg md:text-xl text-white/90 mb-10 max-w-2xl mx-auto leading-relaxed">
            {t('hero.subtitle')}
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center items-center">
            <Link
              href={`/${locale}/first-story`}
              onClick={() => trackFunnelEvent('cta_clicked', { location: 'hero', target: 'first_story', locale })}
            >
              <Button
                size="lg"
                className="bg-[#F59E0B] text-white hover:bg-[#D97706] text-lg px-9 py-6 rounded-xl shadow-2xl transition-all duration-300 hover:-translate-y-0.5 font-semibold group"
              >
                <Mic className="mr-2 w-5 h-5" />
                {t('hero.ctaPrimary')}
                <ArrowRight className="ml-2 w-5 h-5 group-hover:translate-x-1 transition-transform" />
              </Button>
            </Link>
            <a
              href="#pilot-apply"
              onClick={() => trackFunnelEvent('cta_clicked', { location: 'hero', target: 'pilot_apply', locale })}
            >
              <Button
                variant="outline"
                size="lg"
                className="bg-white/10 text-white border-2 border-white/40 hover:bg-white/20 hover:border-white text-lg px-9 py-6 rounded-xl backdrop-blur-md transition-all duration-300"
              >
                {t('hero.ctaSecondary')}
              </Button>
            </a>
          </div>
          <p className="mt-6 text-sm text-white/80">{t('hero.note')}</p>
        </div>
      </section>

      {/* What You Get */}
      <section id="what-you-get" className="py-24 px-6 bg-[#F8F5EE]">
        <div className="max-w-6xl mx-auto">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <p className="text-xs md:text-sm uppercase tracking-[0.28em] text-[#2D5A3D]/80 font-semibold mb-4">
              {t('whatYouGet.tagline')}
            </p>
            <h2 className="font-serif text-3xl md:text-5xl font-bold mb-5 tracking-tight text-[#2D5A3D]">
              {renderWithBreaks(t('whatYouGet.title'))}
            </h2>
            <p className="text-lg text-stone-600 leading-relaxed">
              {t('whatYouGet.subtitle')}
            </p>
          </div>
          <div className="grid md:grid-cols-3 gap-7">
            <div className="bg-white rounded-2xl p-8 border-t-4 border-t-[#2D5A3D] shadow-sm">
              <div className="w-12 h-12 bg-[#F5F1E8] rounded-xl flex items-center justify-center mb-5">
                <MessageSquareHeart className="w-6 h-6 text-[#2D5A3D]" />
              </div>
              <h3 className="text-xl font-bold mb-3 text-[#2D5A3D]">
                {t('whatYouGet.card1Title')}
              </h3>
              <p className="text-stone-600 leading-relaxed">
                {t('whatYouGet.card1Description')}
              </p>
            </div>
            <div className="bg-white rounded-2xl p-8 border-t-4 border-t-[#F59E0B] shadow-sm">
              <div className="w-12 h-12 bg-[#F5F1E8] rounded-xl flex items-center justify-center mb-5">
                <FileText className="w-6 h-6 text-[#2D5A3D]" />
              </div>
              <h3 className="text-xl font-bold mb-3 text-[#2D5A3D]">
                {t('whatYouGet.card2Title')}
              </h3>
              <p className="text-stone-600 leading-relaxed">
                {t('whatYouGet.card2Description')}
              </p>
            </div>
            <div className="bg-white rounded-2xl p-8 border-t-4 border-t-[#2D5A3D] shadow-sm">
              <div className="w-12 h-12 bg-[#F5F1E8] rounded-xl flex items-center justify-center mb-5">
                <Lock className="w-6 h-6 text-[#2D5A3D]" />
              </div>
              <h3 className="text-xl font-bold mb-3 text-[#2D5A3D]">
                {t('whatYouGet.card3Title')}
              </h3>
              <p className="text-stone-600 leading-relaxed">
                {t('whatYouGet.card3Description')}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Honestly Labeled Sample Keepsake Preview */}
      <section className="py-20 px-6 bg-parchment-50 border-y border-stone-200/80">
        <div className="max-w-5xl mx-auto space-y-8">
          <div className="text-center max-w-2xl mx-auto space-y-3">
            <span className="inline-block rounded-full bg-sage-100 px-3.5 py-1 text-xs font-semibold text-sage-700">
              {zh ? '示例整理效果预览（内置示例）' : 'Sample Output Preview (Built-in Sample)'}
            </span>
            <h2 className="font-serif text-3xl md:text-4xl font-bold text-sage-700 tracking-tight">
              {zh ? '一段 60 秒口述，如何变成可珍藏的一页故事' : 'See How One Short Voice Note Becomes a Keepsake Page'}
            </h2>
          </div>

          <div className="grid md:grid-cols-2 gap-6 items-stretch">
            <div className="rounded-2xl border border-stone-200 bg-white p-7 space-y-4 flex flex-col justify-between">
              <div className="space-y-3">
                <p className="text-xs font-semibold text-stone-500">
                  {zh ? '输入 · 原始口述片段（示例）' : 'Input · Spoken snippet (sample)'}
                </p>
                <p className="text-sm font-medium text-sage-700 bg-sage-50 rounded-xl px-4 py-3">
                  {sample.prompt[langKey]}
                </p>
                <p className="text-sm leading-relaxed text-stone-700 whitespace-pre-wrap">
                  &ldquo;{sample.transcript[langKey]}&rdquo;
                </p>
              </div>
              <p className="text-xs text-stone-500 pt-3 border-t border-stone-100">
                {zh ? '原始声音与逐字稿始终独立保留。' : 'Original voice and verbatim transcript stay preserved separately.'}
              </p>
            </div>

            <div className="rounded-2xl border border-sage-200 border-t-4 border-t-sage-600 bg-white p-7 shadow-sm space-y-4 flex flex-col justify-between">
              <div className="space-y-4">
                <p className="text-xs font-semibold text-sage-600">
                  {zh ? '输出 · 整理后的故事纪念页' : 'Output · Structured keepsake page'}
                </p>
                <h3 className="font-serif text-2xl font-bold text-stone-900 leading-snug">
                  {sample.fallback[langKey].title}
                </h3>
                <p className="text-sm leading-relaxed text-stone-700 bg-parchment-100 rounded-xl p-4 border-l-4 border-sage-600">
                  {sample.fallback[langKey].summary}
                </p>
                <blockquote className="font-serif italic text-sm text-stone-600 border-l-2 border-amber-500 pl-3">
                  {sample.fallback[langKey].comfortNote}
                </blockquote>
                <div className="space-y-1.5 pt-2">
                  <p className="text-xs font-semibold text-sage-700">
                    {zh ? '推荐下一轮追问：' : 'Suggested next questions:'}
                  </p>
                  <ul className="space-y-1 text-xs text-stone-600 list-disc pl-4">
                    {sample.fallback[langKey].followUpQuestions.slice(0, 2).map((q) => (
                      <li key={q}>{q}</li>
                    ))}
                  </ul>
                </div>
              </div>
              <div className="pt-3 border-t border-stone-100">
                <Link
                  href={`/${locale}/first-story`}
                  onClick={() => trackFunnelEvent('cta_clicked', { location: 'sample_preview', target: 'first_story', locale })}
                >
                  <Button variant="outline" className="w-full border-sage-600 text-sage-700 hover:bg-sage-50">
                    <Mic className="mr-2 h-4 w-4" />
                    {zh ? '用你的记忆或示例亲自试一次' : 'Try it with your own voice or a sample'}
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="py-24 px-6 bg-white">
        <div className="max-w-4xl mx-auto">
          <div className="text-center mb-16">
            <p className="text-xs md:text-sm uppercase tracking-[0.28em] text-[#2D5A3D]/80 font-semibold mb-4">
              {t('howItWorks.tagline')}
            </p>
            <h2 className="font-serif text-3xl md:text-5xl font-bold tracking-tight leading-tight text-[#2D5A3D]">
              {renderWithBreaks(t('howItWorks.title'))}
            </h2>
          </div>
          <div className="space-y-10">
            {[1, 2, 3].map((step) => (
              <div key={step} className="grid md:grid-cols-[72px_1fr] gap-5 items-start">
                <div className="w-14 h-14 rounded-full bg-[#2D5A3D] text-white flex items-center justify-center text-xl font-bold shrink-0">
                  {step}
                </div>
                <div>
                  <h3 className="text-xl md:text-2xl font-bold mb-2 text-stone-900">
                    {t(`howItWorks.step${step}.title`)}
                  </h3>
                  <p className="text-base md:text-lg text-stone-600 leading-relaxed">
                    {t(`howItWorks.step${step}.description`)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Pilot Waitlist Application */}
      <section id="pilot-apply" className="py-24 px-6 bg-gradient-to-br from-[#2D5A3D] via-[#356345] to-[#234730] text-white">
        <div className="max-w-2xl mx-auto text-center">
          <p className="text-xs md:text-sm uppercase tracking-[0.28em] text-[#F59E0B] font-semibold mb-4">
            {t('pilotForm.tagline')}
          </p>
          <h2 className="font-serif text-3xl md:text-5xl font-bold mb-5 leading-tight tracking-tight">
            {t('pilotForm.title')}
          </h2>
          <p className="text-base md:text-lg mb-10 leading-relaxed text-white/90">
            {t('pilotForm.subtitle')}
          </p>
          <PilotWaitlistForm source="home_pilot" />
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-[#1F3F2B] text-white py-14 px-6">
        <div className="max-w-6xl mx-auto">
          <div className="grid md:grid-cols-[2fr_1fr_1fr] gap-10 mb-10">
            <div>
              <div className="flex items-center gap-2 mb-4">
                <div className="w-8 h-8 bg-white/10 rounded-lg flex items-center justify-center">
                  <BookOpen className="w-5 h-5 text-white" />
                </div>
                <div className="text-xl font-bold">{t('footer.brandName')}</div>
              </div>
              <p className="text-white/75 leading-relaxed max-w-md text-sm">
                {t('footer.tagline')}
              </p>
            </div>
            <div>
              <h4 className="font-semibold mb-4 uppercase tracking-wider text-white/60 text-xs">
                {t('footer.product.title')}
              </h4>
              <ul className="space-y-2.5 text-sm text-white/85">
                <li>
                  <a href="#what-you-get" className="hover:text-white transition-colors">
                    {t('footer.product.whatYouGet')}
                  </a>
                </li>
                <li>
                  <a href="#how-it-works" className="hover:text-white transition-colors">
                    {t('footer.product.howItWorks')}
                  </a>
                </li>
                <li>
                  <Link href={`/${locale}/first-story`} className="hover:text-white transition-colors">
                    {t('footer.product.tryFirstStory')}
                  </Link>
                </li>
                <li>
                  <a href="#pilot-apply" className="hover:text-white transition-colors">
                    {t('footer.product.applyPilot')}
                  </a>
                </li>
                <li>
                  <Link href={`/${locale}/auth/signin`} className="hover:text-white transition-colors">
                    {t('footer.product.signIn')}
                  </Link>
                </li>
              </ul>
            </div>
            <div>
              <h4 className="font-semibold mb-4 uppercase tracking-wider text-white/60 text-xs">
                {t('footer.legal.title')}
              </h4>
              <ul className="space-y-2.5 text-sm text-white/85">
                <li>
                  <Link href={`/${locale}/privacy-pledge`} className="hover:text-white transition-colors">
                    {t('footer.legal.privacyPledge')}
                  </Link>
                </li>
                <li>
                  <Link href={`/${locale}/privacy`} className="hover:text-white transition-colors">
                    {t('footer.legal.privacy')}
                  </Link>
                </li>
                <li>
                  <Link href={`/${locale}/terms`} className="hover:text-white transition-colors">
                    {t('footer.legal.terms')}
                  </Link>
                </li>
                <li>
                  <Link href={`/${locale}/accessibility`} className="hover:text-white transition-colors">
                    {t('footer.legal.accessibility')}
                  </Link>
                </li>
              </ul>
            </div>
          </div>
          <div className="border-t border-white/15 pt-6 text-center text-white/65 text-sm">
            {t('footer.copyright')}
          </div>
        </div>
      </footer>
    </>
  )
}
