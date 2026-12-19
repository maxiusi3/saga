'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, BookOpen, Clock, Download, Mic, Printer, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ModernAudioPlayer } from '@/components/ui/modern-audio-player'
import { localizePath } from '@/lib/i18n/locale-path'
import {
  buildMemoirBook,
  buildProjectMemoirHtml,
  extractPullQuote,
  type MemoirStoryItem,
} from '@/lib/memoir-book'
import { triggerTextFileDownload } from '@/lib/keepsake-export'

type FontScale = 'normal' | 'large' | 'xlarge'
type ViewMode = 'book' | 'timeline'

const PROSE_SCALE_CLASS: Record<FontScale, string> = {
  normal: 'text-base leading-relaxed',
  large: 'text-lg leading-8',
  xlarge: 'text-xl leading-9',
}

export interface FamilyMemoirReaderProps {
  projectId: string
  projectName: string
  projectDescription?: string | null
  stories: readonly MemoirStoryItem[]
  locale: string
}

export function FamilyMemoirReader({
  projectId,
  projectName,
  projectDescription,
  stories,
  locale,
}: FamilyMemoirReaderProps) {
  const zh = locale.toLowerCase().startsWith('zh')
  const [fontScale, setFontScale] = useState<FontScale>('normal')
  const [viewMode, setViewMode] = useState<ViewMode>('book')

  const book = useMemo(
    () => buildMemoirBook({ name: projectName, description: projectDescription }, stories, locale),
    [projectName, projectDescription, stories, locale],
  )

  const formatAudioMinutes = (seconds: number) => {
    if (seconds <= 0) return zh ? '0 分钟' : '0 min'
    const mins = Math.max(1, Math.round(seconds / 60))
    return zh ? `${mins} 分钟` : `${mins} min`
  }

  const formatDate = (value?: string | null) => {
    if (!value) return ''
    const parsed = new Date(value)
    if (Number.isNaN(parsed.getTime())) return ''
    try {
      return parsed.toLocaleDateString(locale || 'en', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    } catch {
      return parsed.toISOString().slice(0, 10)
    }
  }

  const handleDownloadHtml = () => {
    const html = buildProjectMemoirHtml(book, locale)
    const slug = projectName.replace(/[^a-zA-Z0-9\u4e00-\u9fff]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'family-memoir'
    triggerTextFileDownload(`${slug}-keepsake.html`, html, 'text/html;charset=utf-8')
  }

  return (
    <div className="min-h-screen -mx-4 sm:-mx-6 lg:-mx-8 -my-8 print:m-0 bg-parchment-100 text-stone-900">
      {/* Sticky Reader Toolbar */}
      <div className="no-print sticky top-0 z-30 border-b border-sage-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link
            href={localizePath(`/dashboard/projects/${projectId}`, locale)}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-sage-700 hover:text-sage-900"
          >
            <ArrowLeft className="h-4 w-4" />
            {zh ? '返回项目' : 'Back to Project'}
          </Link>

          <div className="flex flex-wrap items-center gap-2">
            {/* Font size selector */}
            <div
              role="group"
              aria-label={zh ? '阅读字号' : 'Reading text size'}
              className="inline-flex rounded-lg border border-stone-200 bg-parchment-50 p-0.5 text-xs font-semibold"
            >
              {([
                { key: 'normal', label: 'A' },
                { key: 'large', label: 'A+' },
                { key: 'xlarge', label: 'A++' },
              ] as const).map((option) => (
                <button
                  key={option.key}
                  type="button"
                  aria-pressed={fontScale === option.key}
                  onClick={() => setFontScale(option.key)}
                  className={`rounded-md px-2.5 py-1.5 transition-colors ${
                    fontScale === option.key
                      ? 'bg-sage-600 text-white'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>

            {/* View mode switcher */}
            <div
              role="group"
              aria-label={zh ? '视图模式' : 'Reading view'}
              className="inline-flex rounded-lg border border-stone-200 bg-parchment-50 p-0.5 text-xs font-medium"
            >
              <button
                type="button"
                aria-pressed={viewMode === 'book'}
                onClick={() => setViewMode('book')}
                className={`rounded-md px-3 py-1.5 transition-colors ${
                  viewMode === 'book' ? 'bg-sage-600 text-white' : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {zh ? '阅读册' : 'Book'}
              </button>
              <button
                type="button"
                aria-pressed={viewMode === 'timeline'}
                onClick={() => setViewMode('timeline')}
                className={`rounded-md px-3 py-1.5 transition-colors ${
                  viewMode === 'timeline' ? 'bg-sage-600 text-white' : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {zh ? '时间轴' : 'Timeline'}
              </button>
            </div>

            <Button type="button" variant="outline" size="sm" onClick={() => window.print()}>
              <Printer className="mr-1.5 h-4 w-4" />
              {zh ? '打印 / PDF' : 'Print / PDF'}
            </Button>

            <Button
              type="button"
              size="sm"
              disabled={book.totalStories === 0}
              className="bg-sage-600 text-white hover:bg-sage-700"
              onClick={handleDownloadHtml}
            >
              <Download className="mr-1.5 h-4 w-4" />
              {zh ? '下载纪念册 (.html)' : 'Download Keepsake (.html)'}
            </Button>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 space-y-10">
        {/* Book Cover & Dedication */}
        <header className="memoir-cover-page rounded-2xl border border-sage-200 border-t-8 border-t-sage-600 bg-white px-8 py-14 text-center shadow-sm space-y-6">
          <p className="text-xs font-semibold uppercase tracking-[0.26em] text-sage-600">
            {zh ? '家族声音回忆录' : 'Family Voice Memoir'}
          </p>
          <h1 className="font-serif text-4xl sm:text-5xl font-bold text-sage-800 leading-tight">
            {book.projectName}
          </h1>
          {book.projectDescription && (
            <p className="mx-auto max-w-xl text-base sm:text-lg text-stone-600 leading-relaxed">
              {book.projectDescription}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-center gap-6 pt-4 text-sm text-stone-600">
            <span className="inline-flex items-center gap-1.5">
              <BookOpen className="h-4 w-4 text-sage-600" />
              {book.totalStories} {zh ? '篇故事' : book.totalStories === 1 ? 'story' : 'stories'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-4 w-4 text-sage-600" />
              {zh ? `约 ${book.totalReadingMinutes} 分钟阅读` : `${book.totalReadingMinutes} min read`}
            </span>
            {book.totalDurationSec > 0 && (
              <span className="inline-flex items-center gap-1.5">
                <Mic className="h-4 w-4 text-sage-600" />
                {formatAudioMinutes(book.totalDurationSec)}
              </span>
            )}
            {book.storytellers.length > 0 && (
              <span className="inline-flex items-center gap-1.5">
                <Users className="h-4 w-4 text-sage-600" />
                {book.storytellers.join(zh ? '、' : ', ')}
              </span>
            )}
          </div>

          {/* Clickable Table of Contents */}
          {book.chapters.length > 0 && (
            <nav
              aria-label={zh ? '章节目录' : 'Table of contents'}
              className="mx-auto mt-8 max-w-lg rounded-xl border border-stone-200 bg-parchment-50 p-5 text-left"
            >
              <h2 className="font-serif text-base font-semibold text-sage-700 mb-3">
                {zh ? '目录' : 'Contents'}
              </h2>
              <ol className="space-y-2 text-sm">
                {book.chapters.map((chapter) => (
                  <li key={chapter.id} className="flex items-baseline justify-between gap-4">
                    <a
                      href={`#${chapter.id}`}
                      className="font-medium text-stone-800 hover:text-sage-700 hover:underline"
                    >
                      {zh
                        ? `第 ${chapter.chapterNumber} 章 · ${chapter.title}`
                        : `Chapter ${chapter.chapterNumber} · ${chapter.title}`}
                    </a>
                    <span className="text-xs text-stone-500 shrink-0">
                      {chapter.stories.length} {zh ? '篇' : chapter.stories.length === 1 ? 'story' : 'stories'}
                    </span>
                  </li>
                ))}
              </ol>
            </nav>
          )}
        </header>

        {/* Empty State */}
        {book.totalStories === 0 ? (
          <section className="rounded-2xl border border-dashed border-sage-300 bg-white p-12 text-center space-y-5">
            <BookOpen className="mx-auto h-10 w-10 text-sage-500" />
            <div className="space-y-2">
              <h2 className="font-serif text-2xl font-bold text-stone-900">
                {zh ? '这本回忆录正等待第一篇故事' : 'Your family memoir is waiting for its first chapter'}
              </h2>
              <p className="mx-auto max-w-md text-stone-600">
                {zh
                  ? '录下第一段 1–3 分钟的语音回忆后，这里会自动排版成可阅读、可打印的家族纪念册。'
                  : 'Once you record your first short memory, it will appear here laid out as a calm, printable keepsake book.'}
              </p>
            </div>
            <Button asChild size="lg" className="bg-sage-600 hover:bg-sage-700 text-white">
              <Link href={localizePath(`/dashboard/projects/${projectId}/record`, locale)}>
                <Mic className="mr-2 h-4 w-4" />
                {zh ? '录制第一段故事' : 'Record the First Story'}
              </Link>
            </Button>
          </section>
        ) : viewMode === 'timeline' ? (
          /* Timeline Overview */
          <section aria-label={zh ? '时间轴视图' : 'Timeline overview'} className="space-y-6">
            <div className="relative border-l-2 border-sage-300 pl-6 space-y-8">
              {book.chapters.map((chapter) => (
                <div key={chapter.id} id={chapter.id} className="space-y-4">
                  <div className="relative">
                    <span
                      aria-hidden="true"
                      className="absolute -left-[33px] top-1.5 h-4 w-4 rounded-full border-2 border-white bg-sage-600"
                    />
                    <h2 className="font-serif text-2xl font-bold text-sage-800">{chapter.title}</h2>
                  </div>
                  <div className="space-y-3">
                    {chapter.stories.map((story) => (
                      <article
                        key={story.id}
                        className="memoir-story-block rounded-xl border border-stone-200 bg-white p-5 shadow-sm space-y-2"
                      >
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <h3 className="font-serif text-xl font-semibold text-stone-900">
                            {story.title || story.ai_generated_title || (zh ? '未命名故事' : 'Untitled Story')}
                          </h3>
                          <span className="text-xs text-stone-500">
                            {formatDate(story.happened_at || story.created_at)}
                          </span>
                        </div>
                        {story.ai_summary && (
                          <p className="text-sm text-stone-700 leading-relaxed">{story.ai_summary}</p>
                        )}
                        <div className="no-print pt-1">
                          <Link
                            href={localizePath(`/dashboard/projects/${projectId}/stories/${story.id}`, locale)}
                            className="text-xs font-semibold text-sage-700 hover:underline"
                          >
                            {zh ? '打开完整故事页 →' : 'Open story details'}
                          </Link>
                        </div>
                      </article>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : (
          /* Book Reading Mode */
          <div className="space-y-12">
            {book.chapters.map((chapter) => (
              <section key={chapter.id} id={chapter.id} className="memoir-chapter-card space-y-6">
                <div className="border-b border-sage-200 pb-3">
                  <p className="text-xs font-semibold text-amber-700">
                    {zh ? `第 ${chapter.chapterNumber} 章` : `Chapter ${chapter.chapterNumber}`}
                  </p>
                  <h2 className="font-serif text-3xl font-bold text-sage-800">{chapter.title}</h2>
                </div>

                <div className="space-y-8">
                  {chapter.stories.map((story) => {
                    const pullQuote = extractPullQuote(story)
                    const dateLabel = formatDate(story.happened_at || story.created_at)
                    return (
                      <article
                        key={story.id}
                        className="memoir-story-block rounded-2xl border border-stone-200 bg-white p-6 sm:p-10 shadow-sm space-y-6"
                      >
                        <header className="space-y-2 border-b border-stone-100 pb-4">
                          <h3 className="font-serif text-2xl sm:text-3xl font-bold text-stone-900 leading-snug">
                            {story.title || story.ai_generated_title || (zh ? '未命名故事' : 'Untitled Story')}
                          </h3>
                          <p className="text-sm text-stone-500">
                            {[story.storyteller_name, dateLabel].filter(Boolean).join(' · ')}
                          </p>
                        </header>

                        {pullQuote && (
                          <blockquote className="border-l-4 border-amber-500 pl-5 font-serif text-lg sm:text-xl italic leading-relaxed text-stone-700">
                            &ldquo;{pullQuote}&rdquo;
                          </blockquote>
                        )}

                        {story.audio_url && (
                          <div className="no-print">
                            <ModernAudioPlayer src={story.audio_url} showDownload />
                          </div>
                        )}

                        {story.ai_summary && (
                          <section className="rounded-xl bg-parchment-100 border-l-4 border-sage-600 p-5 space-y-1.5">
                            <h4 className="text-xs font-semibold text-sage-700">
                              {zh ? '整理摘要（AI 辅助整理）' : 'Summary (AI-assisted draft)'}
                            </h4>
                            <p className={`${PROSE_SCALE_CLASS[fontScale]} text-stone-800`}>
                              {story.ai_summary}
                            </p>
                          </section>
                        )}

                        <section className="space-y-2">
                          <h4 className="text-xs font-semibold text-stone-500">
                            {zh ? '原始口述记录' : 'Original Spoken Transcript'}
                          </h4>
                          <p className={`${PROSE_SCALE_CLASS[fontScale]} whitespace-pre-wrap text-stone-800`}>
                            {story.transcript || story.content || (zh ? '暂无文字记录' : 'No transcript recorded yet.')}
                          </p>
                        </section>

                        {Array.isArray(story.images) && story.images.length > 0 && (
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2">
                            {story.images.map((image, idx) => (
                              <figure key={`${image.url}-${idx}`} className="overflow-hidden rounded-xl border border-stone-200">
                                <img
                                  src={image.thumbUrl || image.url}
                                  alt={image.caption || story.title}
                                  className="h-44 w-full object-cover"
                                />
                                {image.caption && (
                                  <figcaption className="px-3 py-2 text-xs text-stone-600 bg-parchment-50">
                                    {image.caption}
                                  </figcaption>
                                )}
                              </figure>
                            ))}
                          </div>
                        )}

                        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 pt-4 text-sm">
                          <Link
                            href={localizePath(`/dashboard/projects/${projectId}/stories/${story.id}`, locale)}
                            className="font-medium text-sage-700 hover:underline"
                          >
                            {zh ? '查看与编辑详情' : 'View story details'}
                          </Link>
                          <Link
                            href={localizePath(`/dashboard/projects/${projectId}/record?parent=${encodeURIComponent(story.id)}`, locale)}
                            className="inline-flex items-center gap-1.5 font-medium text-amber-700 hover:underline"
                          >
                            <Mic className="h-3.5 w-3.5" />
                            {zh ? '围绕这段记忆追问' : 'Record a follow-up'}
                          </Link>
                        </div>
                      </article>
                    )
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
