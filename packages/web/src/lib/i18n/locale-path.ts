import { locales, defaultLocale, type Locale } from '@/i18n/config'

const SUPPORTED_LOCALES = new Set<string>(locales)
const EXTERNAL_OR_PROTOCOL_PATTERN = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i

export function isSupportedLocale(value: string): value is Locale {
  return SUPPORTED_LOCALES.has(value)
}

/**
 * Ensures an internal app path is prefixed with a valid supported locale exactly once.
 * External URLs (http/https/mailto/tel/protocol-relative) and hash-only anchors pass through unchanged.
 */
export function localizePath(path: string, locale?: string): string {
  if (!path || path.startsWith('#') || EXTERNAL_OR_PROTOCOL_PATTERN.test(path)) {
    return path
  }

  const normalized = path.startsWith('/') ? path : `/${path}`
  const suffixIndex = normalized.search(/[?#]/)
  const pathname = suffixIndex === -1 ? normalized : normalized.slice(0, suffixIndex)
  const suffix = suffixIndex === -1 ? '' : normalized.slice(suffixIndex)

  const firstSegment = pathname.split('/')[1]
  if (firstSegment && isSupportedLocale(firstSegment)) {
    return normalized
  }

  const safeLocale: Locale = locale && isSupportedLocale(locale) ? locale : defaultLocale
  if (pathname === '/') {
    return `/${safeLocale}${suffix}`
  }

  return `/${safeLocale}${pathname}${suffix}`
}
