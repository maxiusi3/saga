import type { Story } from '@/lib/stories'
import { buildStandaloneKeepsakeHtml, type KeepsakeChapterInput } from '@/lib/keepsake-export'

export interface MemoirImageItem {
  url: string
  thumbUrl?: string
  caption?: string
}

export interface MemoirStoryItem extends Story {
  storyteller_name?: string
  duration?: number
  audio_duration?: number
  category?: string
  images?: MemoirImageItem[]
}

export interface MemoirChapter {
  id: string
  chapterNumber: number
  title: string
  eraLabel: string
  stories: MemoirStoryItem[]
  totalDurationSec: number
  readingMinutes: number
}

export interface MemoirBookModel {
  projectName: string
  projectDescription: string | null
  chapters: MemoirChapter[]
  totalStories: number
  totalDurationSec: number
  totalReadingMinutes: number
  storytellers: string[]
}

function isZh(locale: string): boolean {
  return locale.toLowerCase().startsWith('zh')
}

function storySortTimestamp(story: MemoirStoryItem): number {
  const source = story.happened_at || story.created_at
  const parsed = Date.parse(source)
  return Number.isFinite(parsed) ? parsed : 0
}

function extractValidYear(value?: string | null): number | null {
  if (!value) return null
  const match = /^(\d{4})/.exec(value.trim())
  if (!match) return null
  const year = Number(match[1])
  return Number.isInteger(year) && year >= 1850 && year <= 2100 ? year : null
}

function storyDurationSeconds(story: MemoirStoryItem): number {
  const raw = story.duration ?? story.audio_duration ?? 0
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? Math.round(raw) : 0
}

export function estimateReadingMinutes(text: string): number {
  const clean = text.trim()
  if (!clean) return 1
  const cjkChars = (clean.match(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g) || []).length
  const nonCjkText = clean.replace(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g, ' ').trim()
  const words = nonCjkText ? nonCjkText.split(/\s+/).filter(Boolean).length : 0
  const minutes = cjkChars / 300 + words / 200
  return Math.max(1, Math.ceil(minutes))
}

export function extractPullQuote(story: MemoirStoryItem): string | null {
  const raw = (story.ai_summary || story.transcript || '').replace(/\s+/g, ' ').trim()
  if (!raw) return null
  const sentences = raw
    .split(/(?<=[。！？.!?])\s*/)
    .map((s) => s.trim())
    .filter(Boolean)
  const candidate = sentences.find((s) => s.length >= 24 && s.length <= 160) ?? sentences[0]
  if (!candidate || candidate.length < 18) return null
  return candidate.length > 160 ? `${candidate.slice(0, 157)}...` : candidate
}

function resolveGroupKey(
  story: MemoirStoryItem,
  useDecades: boolean,
  zh: boolean,
): { key: string; title: string; eraLabel: string } {
  if (useDecades) {
    const year = extractValidYear(story.happened_at)
    if (year !== null) {
      const decade = Math.floor(year / 10) * 10
      const label = zh ? `${decade} 年代` : `${decade}s`
      return { key: `decade-${decade}`, title: label, eraLabel: label }
    }
  }

  const category = story.category?.trim()
  if (category) {
    return { key: `cat-${category.toLowerCase()}`, title: category, eraLabel: category }
  }

  const fallback = zh ? '家族记忆' : 'Family Memories'
  return { key: 'family-memories', title: fallback, eraLabel: fallback }
}

export function buildMemoirBook(
  project: { name: string; description?: string | null },
  stories: readonly MemoirStoryItem[],
  locale: string,
): MemoirBookModel {
  const zh = isZh(locale)
  const sorted = [...stories].sort((a, b) => storySortTimestamp(a) - storySortTimestamp(b))

  const distinctDecades = new Set<number>()
  for (const story of sorted) {
    const year = extractValidYear(story.happened_at)
    if (year !== null) distinctDecades.add(Math.floor(year / 10) * 10)
  }
  const useDecades = distinctDecades.size > 0

  const groups = new Map<string, { title: string; eraLabel: string; stories: MemoirStoryItem[] }>()
  for (const story of sorted) {
    const group = resolveGroupKey(story, useDecades, zh)
    const existing = groups.get(group.key)
    if (existing) {
      existing.stories.push(story)
    } else {
      groups.set(group.key, { title: group.title, eraLabel: group.eraLabel, stories: [story] })
    }
  }

  const chapters: MemoirChapter[] = []
  let chapterNumber = 1
  for (const [key, group] of groups.entries()) {
    const totalDurationSec = group.stories.reduce((sum, s) => sum + storyDurationSeconds(s), 0)
    const combinedText = group.stories.map((s) => `${s.ai_summary || ''}\n${s.transcript || s.content || ''}`).join('\n')
    chapters.push({
      id: `chapter-${chapterNumber}-${key}`,
      chapterNumber,
      title: group.title,
      eraLabel: group.eraLabel,
      stories: group.stories,
      totalDurationSec,
      readingMinutes: estimateReadingMinutes(combinedText),
    })
    chapterNumber += 1
  }

  const storytellers = Array.from(
    new Set(
      sorted
        .map((s) => s.storyteller_name?.trim())
        .filter((name): name is string => Boolean(name)),
    ),
  )

  return {
    projectName: project.name || (zh ? '家族回忆录' : 'Family Memoir'),
    projectDescription: project.description ?? null,
    chapters,
    totalStories: sorted.length,
    totalDurationSec: chapters.reduce((sum, c) => sum + c.totalDurationSec, 0),
    totalReadingMinutes: chapters.reduce((sum, c) => sum + c.readingMinutes, 0),
    storytellers,
  }
}

export function buildProjectMemoirHtml(book: MemoirBookModel, locale: string): string {
  const zh = isZh(locale)
  const chapters: KeepsakeChapterInput[] = book.chapters.flatMap((chapter) =>
    chapter.stories.map((story) => ({
      id: story.id,
      title: story.title || story.ai_generated_title || (zh ? '未命名故事' : 'Untitled Story'),
      chapterHeading: zh
        ? `第 ${chapter.chapterNumber} 章 · ${chapter.title}`
        : `Chapter ${chapter.chapterNumber} · ${chapter.title}`,
      storytellerLabel: story.storyteller_name || null,
      happenedAt: story.happened_at || null,
      createdAt: story.created_at || null,
      summary: story.ai_summary || null,
      transcript: story.transcript || story.content || '',
      followUpQuestions: Array.isArray(story.ai_follow_up_questions) ? story.ai_follow_up_questions : undefined,
    })),
  )

  return buildStandaloneKeepsakeHtml({
    bookTitle: book.projectName,
    subtitle: book.projectDescription,
    locale,
    chapters,
  })
}
