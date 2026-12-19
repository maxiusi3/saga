import { locales, defaultLocale } from '@/i18n/config'
import { isSupportedLocale, localizePath } from '../locale-path'

describe('locale-path', () => {
  it('recognizes all 8 configured locales', () => {
    for (const locale of locales) {
      expect(isSupportedLocale(locale)).toBe(true)
    }
    expect(isSupportedLocale('xx')).toBe(false)
    expect(isSupportedLocale('en-US')).toBe(false)
    expect(isSupportedLocale('')).toBe(false)
  })

  it('prefixes internal paths for every supported locale', () => {
    for (const locale of locales) {
      expect(localizePath('/dashboard', locale)).toBe(`/${locale}/dashboard`)
      expect(localizePath('dashboard/projects', locale)).toBe(`/${locale}/dashboard/projects`)
      expect(localizePath('/', locale)).toBe(`/${locale}`)
    }
  })

  it('never double-prefixes paths that already begin with a supported locale', () => {
    for (const locale of locales) {
      expect(localizePath(`/${locale}/dashboard`, 'en')).toBe(`/${locale}/dashboard`)
      expect(localizePath(`/${locale}?tab=all#top`, 'zh-CN')).toBe(`/${locale}?tab=all#top`)
    }
  })

  it('preserves query strings and hash fragments when prefixing', () => {
    expect(localizePath('/dashboard/projects/1/record?parent=abc&prompt=hi#start', 'ja')).toBe(
      '/ja/dashboard/projects/1/record?parent=abc&prompt=hi#start',
    )
    expect(localizePath('/#pilot-apply', 'ko')).toBe('/ko#pilot-apply')
  })

  it('passes through external URLs, protocols, and hash-only anchors untouched', () => {
    expect(localizePath('https://yoursaga.de5.net/en', 'zh-CN')).toBe('https://yoursaga.de5.net/en')
    expect(localizePath('http://example.com', 'fr')).toBe('http://example.com')
    expect(localizePath('mailto:hello@example.com', 'es')).toBe('mailto:hello@example.com')
    expect(localizePath('tel:+15551234567', 'pt')).toBe('tel:+15551234567')
    expect(localizePath('#pilot-apply', 'zh-TW')).toBe('#pilot-apply')
    expect(localizePath('', 'en')).toBe('')
  })

  it('falls back to defaultLocale when locale is missing or unsupported', () => {
    expect(localizePath('/dashboard')).toBe(`/${defaultLocale}/dashboard`)
    expect(localizePath('/dashboard', 'unsupported-locale')).toBe(`/${defaultLocale}/dashboard`)
  })
})
