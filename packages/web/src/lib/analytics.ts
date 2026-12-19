import { track } from '@vercel/analytics'

export type FunnelEventName =
  | 'cta_clicked'
  | 'waitlist_submitted'
  | 'first_story_started'
  | 'first_story_recording_started'
  | 'first_story_sample_used'
  | 'first_story_generated'
  | 'signin_started'
  | 'project_created'
  | 'invitation_sent'
  | 'recording_started'
  | 'story_saved'
  | 'second_story_started'

export type AnalyticsPrimitive = string | number | boolean

const FORBIDDEN_KEY_PATTERN = /email|transcript|content|token|password|secret|message/i
const MAX_STRING_LENGTH = 80

export function sanitizeAnalyticsProps(
  props?: Record<string, unknown>,
): Record<string, AnalyticsPrimitive> {
  if (!props) return {}
  const clean: Record<string, AnalyticsPrimitive> = {}
  for (const [key, value] of Object.entries(props)) {
    if (FORBIDDEN_KEY_PATTERN.test(key)) continue
    if (typeof value === 'string') {
      clean[key] = value.slice(0, MAX_STRING_LENGTH)
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      clean[key] = value
    } else if (typeof value === 'boolean') {
      clean[key] = value
    }
  }
  return clean
}

export function trackFunnelEvent(
  name: FunnelEventName,
  props?: Record<string, unknown>,
): void {
  if (typeof window === 'undefined') return
  try {
    const cleanProps = sanitizeAnalyticsProps(props)
    if (Object.keys(cleanProps).length > 0) {
      track(name, cleanProps)
    } else {
      track(name)
    }
  } catch {
    // Analytics must never interrupt user flows when blocked by browser extensions.
  }
}
