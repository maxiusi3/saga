import { locales } from '@/i18n/config'
import { buildMemoirBook, buildProjectMemoirHtml } from '@/lib/memoir-book'
import { getMemoirCopy, getRecordingCopy, resolveCopyLocale } from '../memoir-recording-copy'

describe('memoir-recording-copy (8 locales)', () => {
  it('resolves all 8 configured locales and regional variants cleanly', () => {
    for (const locale of locales) {
      expect(resolveCopyLocale(locale)).toBe(locale)
    }
    expect(resolveCopyLocale('zh-HK')).toBe('zh-TW')
    expect(resolveCopyLocale('zh-Hant')).toBe('zh-TW')
    expect(resolveCopyLocale('zh')).toBe('zh-CN')
    expect(resolveCopyLocale('ja-JP')).toBe('ja')
    expect(resolveCopyLocale('ko-KR')).toBe('ko')
    expect(resolveCopyLocale('es-MX')).toBe('es')
    expect(resolveCopyLocale('fr-CA')).toBe('fr')
    expect(resolveCopyLocale('pt-BR')).toBe('pt')
    expect(resolveCopyLocale('de')).toBe('en')
  })

  it('provides distinct non-English localized copy for every non-English locale', () => {
    const enMemoir = getMemoirCopy('en')
    const enRec = getRecordingCopy('en')

    for (const locale of locales) {
      const memoir = getMemoirCopy(locale)
      const rec = getRecordingCopy(locale)
      expect(memoir.backToProject.length).toBeGreaterThan(0)
      expect(memoir.emptyTitle.length).toBeGreaterThan(0)
      expect(rec.hubHeading.length).toBeGreaterThan(0)
      expect(rec.micActive.length).toBeGreaterThan(0)

      if (locale !== 'en') {
        expect(memoir.emptyTitle).not.toBe(enMemoir.emptyTitle)
        expect(memoir.originalTranscriptLabel).not.toBe(enMemoir.originalTranscriptLabel)
        expect(rec.hubHeading).not.toBe(enRec.hubHeading)
        expect(rec.textFallbackSave).not.toBe(enRec.textFallbackSave)
      }
    }
  })

  it('renders native decade headings in memoir books and HTML exports', () => {
    const story = {
      id: 's1',
      project_id: 'p1',
      storyteller_id: 'u1',
      title: 'Memory',
      transcript: 'A warm memory from 1982.',
      happened_at: '1982-04-01T00:00:00.000Z',
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
    }

    const expected: Record<string, string> = {
      en: '1980s',
      'zh-CN': '1980 年代',
      'zh-TW': '1980 年代',
      ja: '1980年代',
      ko: '1980년대',
      es: 'Años 1980',
      fr: 'Années 1980',
      pt: 'Anos 1980',
    }

    for (const [locale, expectedTitle] of Object.entries(expected)) {
      const book = buildMemoirBook({ name: 'Family Book' }, [story], locale)
      expect(book.chapters[0].title).toBe(expectedTitle)
      const html = buildProjectMemoirHtml(book, locale)
      expect(html).toContain(expectedTitle)
      expect(html).toContain(`<html lang="${locale}">`)
    }
  })
})
