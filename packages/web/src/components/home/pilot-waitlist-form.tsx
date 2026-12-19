'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useLocale, useTranslations } from 'next-intl'
import { CheckCircle2, ArrowRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { trackFunnelEvent } from '@/lib/analytics'

export interface PilotWaitlistFormProps {
  source: string
  defaultRelation?: string
  compact?: boolean
  onSuccess?: (email: string) => void
}

type SubmitState = 'idle' | 'submitting' | 'success' | 'already_registered'

export function PilotWaitlistForm({
  source,
  defaultRelation = '',
  compact = false,
  onSuccess,
}: PilotWaitlistFormProps) {
  const t = useTranslations('pages.home.pilotForm')
  const locale = useLocale()
  const [email, setEmail] = useState('')
  const [relation, setRelation] = useState(defaultRelation)
  const [message, setMessage] = useState('')
  const [status, setStatus] = useState<SubmitState>('idle')
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (status === 'submitting') return

    const trimmedEmail = email.trim()
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError(t('errorInvalidEmail'))
      return
    }

    setStatus('submitting')
    setError(null)

    const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams()
    const entryPath = typeof window !== 'undefined' ? window.location.pathname : `/${locale}`

    try {
      const response = await fetch('/api/waitlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: trimmedEmail,
          source,
          locale,
          entry_path: entryPath,
          utm_source: params.get('utm_source') || undefined,
          utm_medium: params.get('utm_medium') || undefined,
          utm_campaign: params.get('utm_campaign') || undefined,
          storyteller_relation: relation || undefined,
          message: !compact && message.trim() ? message.trim() : undefined,
        }),
      })

      const json = await response.json().catch(() => ({}))

      if (response.status === 409 && json?.alreadyRegistered) {
        setStatus('already_registered')
        trackFunnelEvent('waitlist_submitted', { locale, source, duplicate: true })
        onSuccess?.(trimmedEmail)
        return
      }

      if (!response.ok) {
        setStatus('idle')
        setError(response.status === 400 ? t('errorInvalidEmail') : t('errorGeneric'))
        return
      }

      setStatus('success')
      trackFunnelEvent('waitlist_submitted', {
        locale,
        source,
        hasRelation: Boolean(relation),
        duplicate: false,
      })
      onSuccess?.(trimmedEmail)
    } catch {
      setStatus('idle')
      setError(t('errorGeneric'))
    }
  }

  if (status === 'success' || status === 'already_registered') {
    const isDup = status === 'already_registered'
    return (
      <div
        role="status"
        className={`rounded-2xl border p-6 text-left ${
          compact
            ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
            : 'border-white/30 bg-white/10 text-white backdrop-blur-md'
        }`}
      >
        <div className="flex items-start gap-3">
          <CheckCircle2 className={`mt-0.5 h-6 w-6 shrink-0 ${compact ? 'text-emerald-700' : 'text-[#F59E0B]'}`} />
          <div className="space-y-2">
            <h3 className="text-lg font-semibold">
              {isDup ? t('alreadyRegisteredTitle') : t('successTitle')}
            </h3>
            <p className={`text-sm leading-relaxed ${compact ? 'text-emerald-900' : 'text-white/90'}`}>
              {isDup ? t('alreadyRegisteredBody') : t('successBody')}
            </p>
            {!compact && (
              <Link
                href={`/${locale}/first-story`}
                className="inline-flex items-center gap-1.5 text-sm font-semibold underline underline-offset-4 hover:opacity-90"
              >
                {t('tryFirstStoryLink')}
                <ArrowRight className="h-4 w-4" />
              </Link>
            )}
          </div>
        </div>
      </div>
    )
  }

  const inputClass = compact
    ? 'w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-sm text-stone-900 placeholder:text-stone-400 focus:border-[#2D5A3D] focus:outline-none focus:ring-2 focus:ring-[#2D5A3D]/20'
    : 'w-full rounded-xl border-2 border-white/30 bg-white/10 px-4 py-3.5 text-base text-white placeholder:text-white/60 backdrop-blur-md focus:border-white focus:bg-white/20 focus:outline-none focus:ring-2 focus:ring-white/40'

  const selectClass = compact
    ? 'w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-sm text-stone-900 focus:border-[#2D5A3D] focus:outline-none focus:ring-2 focus:ring-[#2D5A3D]/20'
    : 'w-full rounded-xl border-2 border-white/30 bg-[#234730] px-4 py-3.5 text-base text-white focus:border-white focus:outline-none focus:ring-2 focus:ring-white/40'

  const labelClass = compact
    ? 'block text-sm font-medium text-stone-700 mb-1.5'
    : 'block text-sm font-medium text-white/90 mb-1.5'

  return (
    <form onSubmit={handleSubmit} className="space-y-4 text-left" noValidate>
      <div className={compact ? 'grid gap-3 sm:grid-cols-[1.5fr_1fr_auto] sm:items-end' : 'grid gap-4 sm:grid-cols-2'}>
        <div>
          <label htmlFor={`pilot-email-${source}`} className={labelClass}>
            {t('emailLabel')}
          </label>
          <input
            id={`pilot-email-${source}`}
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={t('emailPlaceholder')}
            className={inputClass}
          />
        </div>

        <div>
          <label htmlFor={`pilot-relation-${source}`} className={labelClass}>
            {t('relationLabel')}
          </label>
          <select
            id={`pilot-relation-${source}`}
            value={relation}
            onChange={(e) => setRelation(e.target.value)}
            className={selectClass}
          >
            <option value="">{t('relationPlaceholder')}</option>
            <option value="mom">{t('relations.mom')}</option>
            <option value="dad">{t('relations.dad')}</option>
            <option value="grandmother">{t('relations.grandmother')}</option>
            <option value="grandfather">{t('relations.grandfather')}</option>
            <option value="other">{t('relations.other')}</option>
          </select>
        </div>

        {compact && (
          <Button
            type="submit"
            disabled={status === 'submitting'}
            className="h-[46px] rounded-xl bg-[#F59E0B] px-6 font-semibold text-white hover:bg-[#D97706] whitespace-nowrap"
          >
            {status === 'submitting' ? t('submitting') : t('submit')}
          </Button>
        )}
      </div>

      {!compact && (
        <>
          <div>
            <label htmlFor={`pilot-message-${source}`} className={labelClass}>
              {t('messageLabel')}
            </label>
            <textarea
              id={`pilot-message-${source}`}
              rows={2}
              maxLength={500}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={t('messagePlaceholder')}
              className={inputClass}
            />
          </div>

          <Button
            type="submit"
            size="lg"
            disabled={status === 'submitting'}
            className="w-full h-14 rounded-xl bg-[#F59E0B] text-base font-semibold text-white shadow-xl transition-all hover:bg-[#D97706]"
          >
            {status === 'submitting' ? t('submitting') : t('submit')}
            <ArrowRight className="ml-2 h-5 w-5" />
          </Button>
        </>
      )}

      {error && (
        <p role="alert" className={`text-sm font-medium ${compact ? 'text-red-700' : 'text-amber-200'}`}>
          {error}
        </p>
      )}

      <p className={`text-xs ${compact ? 'text-stone-500' : 'text-white/75'}`}>
        {t('privacyNote')}
      </p>
    </form>
  )
}
