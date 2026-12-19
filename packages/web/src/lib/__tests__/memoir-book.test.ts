import {
  buildMemoirBook,
  buildProjectMemoirHtml,
  estimateReadingMinutes,
  extractPullQuote,
  type MemoirStoryItem,
} from '../memoir-book'

function makeStory(overrides: Partial<MemoirStoryItem> & { id: string; title: string }): MemoirStoryItem {
  return {
    project_id: 'proj-1',
    storyteller_id: 'user-1',
    created_at: '2026-01-10T00:00:00.000Z',
    updated_at: '2026-01-10T00:00:00.000Z',
    ...overrides,
  }
}

describe('memoir-book', () => {
  it('estimates reading minutes for both English and CJK text', () => {
    expect(estimateReadingMinutes('')).toBe(1)
    expect(estimateReadingMinutes('word '.repeat(450))).toBe(3)
    expect(estimateReadingMinutes('记忆'.repeat(300))).toBe(2)
  })

  it('extracts a clean pull quote from summary or transcript', () => {
    const story = makeStory({
      id: 'q1',
      title: 'Rainy Day',
      ai_summary: 'Short. Mom wrapped the warm lunchbox in an old towel and biked through pouring rain.',
    })
    expect(extractPullQuote(story)).toBe(
      'Mom wrapped the warm lunchbox in an old towel and biked through pouring rain.',
    )

    expect(extractPullQuote(makeStory({ id: 'q2', title: 'Empty', transcript: 'Hi.' }))).toBeNull()
  })

  it('sorts stories chronologically and groups them by decade in en and zh-CN', () => {
    const stories: MemoirStoryItem[] = [
      makeStory({
        id: 's-1985',
        title: 'First Bicycle',
        happened_at: '1985-06-01T00:00:00.000Z',
        storyteller_name: 'Dad',
        duration: 120,
        transcript: 'I rode my blue bike across town.',
      }),
      makeStory({
        id: 's-1968',
        title: 'Grandma Kitchen',
        happened_at: '1968-03-12T00:00:00.000Z',
        storyteller_name: 'Mom',
        duration: 90,
        transcript: 'The smell of warm dumplings filled the courtyard.',
      }),
    ]

    const enBook = buildMemoirBook({ name: 'Our Family Book', description: 'Collected stories' }, stories, 'en')
    expect(enBook.totalStories).toBe(2)
    expect(enBook.totalDurationSec).toBe(210)
    expect(enBook.storytellers).toEqual(['Mom', 'Dad'])
    expect(enBook.chapters.map((c) => c.title)).toEqual(['1960s', '1980s'])
    expect(enBook.chapters[0].stories[0].id).toBe('s-1968')

    const zhBook = buildMemoirBook({ name: '家庭回忆录' }, stories, 'zh-CN')
    expect(zhBook.chapters.map((c) => c.title)).toEqual(['1960 年代', '1980 年代'])

    const html = buildProjectMemoirHtml(zhBook, 'zh-CN')
    expect(html).toContain('家庭回忆录')
    expect(html).toContain('第 1 章 · 1960 年代')
    expect(html).toContain('Grandma Kitchen')
  })

  it('handles empty story lists gracefully', () => {
    const book = buildMemoirBook({ name: 'New Archive' }, [], 'en')
    expect(book.totalStories).toBe(0)
    expect(book.chapters).toEqual([])
    expect(book.totalDurationSec).toBe(0)
    expect(book.totalReadingMinutes).toBe(0)
  })
})
