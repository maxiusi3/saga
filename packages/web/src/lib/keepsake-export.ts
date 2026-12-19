export interface KeepsakeChapterInput {
  id: string
  title: string
  summary?: string | null
  transcript: string
  comfortNote?: string | null
  prompt?: string | null
  storytellerLabel?: string | null
  happenedAt?: string | null
  createdAt?: string | null
  followUpQuestions?: string[]
  chapterHeading?: string | null
}

export interface StandaloneKeepsakeHtmlInput {
  bookTitle: string
  subtitle?: string | null
  locale: string
  exportedAt?: string
  chapters: readonly KeepsakeChapterInput[]
  footerNote?: string | null
}

function isZh(locale: string): boolean {
  return locale.toLowerCase().startsWith('zh')
}

export function escapeKeepsakeHtml(value: string | null | undefined): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function formatDisplayDate(value: string | null | undefined, locale: string): string {
  if (!value) return ''
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return String(value).slice(0, 32)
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

export function formatFamilyShareMessage(
  story: KeepsakeChapterInput,
  locale: string,
  shareUrl?: string,
): string {
  const zh = isZh(locale)
  const lines: string[] = [story.title.trim() || (zh ? '家庭故事' : 'Family Story')]

  const metaParts = [story.storytellerLabel?.trim(), story.happenedAt ? formatDisplayDate(story.happenedAt, locale) : '']
    .filter((item): item is string => Boolean(item))
  if (metaParts.length > 0) {
    lines.push(metaParts.join(' · '))
  }

  if (story.summary?.trim()) {
    lines.push('', story.summary.trim())
  }

  if (story.comfortNote?.trim()) {
    lines.push('', zh ? `「${story.comfortNote.trim()}」` : `"${story.comfortNote.trim()}"`)
  }

  if (shareUrl?.trim()) {
    lines.push('', zh ? `查看与收听：${shareUrl.trim()}` : `Read & listen: ${shareUrl.trim()}`)
  }

  return lines.join('\n')
}

export function buildStandaloneKeepsakeHtml(input: StandaloneKeepsakeHtmlInput): string {
  const zh = isZh(input.locale)
  const langAttr = escapeKeepsakeHtml(input.locale || 'en')
  const safeTitle = escapeKeepsakeHtml(input.bookTitle || (zh ? '家族故事纪念册' : 'Family Story Keepsake'))
  const safeSubtitle = input.subtitle ? escapeKeepsakeHtml(input.subtitle) : ''
  const exportedDate = formatDisplayDate(input.exportedAt ?? new Date().toISOString(), input.locale)
  const safeExportedDate = escapeKeepsakeHtml(exportedDate)
  const safeFooter = escapeKeepsakeHtml(
    input.footerNote ??
      (zh
        ? '本纪念册由 UR Saga 生成，可离线保存、打印或装订为 PDF。'
        : 'Generated with UR Saga. Self-contained for offline reading, printing, or saving as PDF.'),
  )

  const tocHtml =
    input.chapters.length > 1
      ? `<nav class="toc" aria-label="${zh ? '目录' : 'Table of contents'}">
      <h2>${zh ? '目录' : 'Contents'}</h2>
      <ol>
        ${input.chapters
          .map(
            (chapter, index) => `<li><a href="#chapter-${index + 1}">${escapeKeepsakeHtml(
              chapter.title || (zh ? `故事 ${index + 1}` : `Story ${index + 1}`),
            )}</a>${
              chapter.chapterHeading
                ? `<span class="toc-meta">${escapeKeepsakeHtml(chapter.chapterHeading)}</span>`
                : ''
            }</li>`,
          )
          .join('\n        ')}
      </ol>
    </nav>`
      : ''

  const chaptersHtml = input.chapters
    .map((chapter, index) => {
      const chapterTitle = escapeKeepsakeHtml(
        chapter.title || (zh ? `故事 ${index + 1}` : `Story ${index + 1}`),
      )
      const metaItems: string[] = []
      if (chapter.storytellerLabel) metaItems.push(escapeKeepsakeHtml(chapter.storytellerLabel))
      if (chapter.happenedAt) metaItems.push(escapeKeepsakeHtml(formatDisplayDate(chapter.happenedAt, input.locale)))
      else if (chapter.createdAt) metaItems.push(escapeKeepsakeHtml(formatDisplayDate(chapter.createdAt, input.locale)))

      const followUpsHtml =
        chapter.followUpQuestions && chapter.followUpQuestions.length > 0
          ? `<div class="followups">
          <h4>${zh ? '可以继续追问的问题' : 'Questions for the Next Conversation'}</h4>
          <ul>
            ${chapter.followUpQuestions.map((q) => `<li>${escapeKeepsakeHtml(q)}</li>`).join('\n            ')}
          </ul>
        </div>`
          : ''

      return `<article class="chapter" id="chapter-${index + 1}">
      <div class="chapter-kicker">${
        chapter.chapterHeading
          ? escapeKeepsakeHtml(chapter.chapterHeading)
          : zh
            ? `第 ${index + 1} 篇`
            : `Chapter ${index + 1}`
      }</div>
      <h3>${chapterTitle}</h3>
      ${metaItems.length > 0 ? `<p class="meta">${metaItems.join(' · ')}</p>` : ''}
      ${
        chapter.prompt
          ? `<p class="prompt"><strong>${zh ? '当时的问题：' : 'Prompt: '}</strong>${escapeKeepsakeHtml(chapter.prompt)}</p>`
          : ''
      }
      ${
        chapter.summary
          ? `<section class="summary-box">
          <h4>${zh ? '整理摘要' : 'Edited Summary'}</h4>
          <p>${escapeKeepsakeHtml(chapter.summary)}</p>
        </section>`
          : ''
      }
      ${chapter.comfortNote ? `<blockquote class="reflection">${escapeKeepsakeHtml(chapter.comfortNote)}</blockquote>` : ''}
      <section class="transcript-box">
        <h4>${zh ? '原始口述记录' : 'Original Spoken Transcript'}</h4>
        <div class="transcript">${escapeKeepsakeHtml(chapter.transcript || '')}</div>
      </section>
      ${followUpsHtml}
    </article>`
    })
    .join('\n    ')

  return `<!DOCTYPE html>
<html lang="${langAttr}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'" />
  <title>${safeTitle}</title>
  <style>
    :root {
      --bg: #F8F5EE;
      --paper: #FFFFFF;
      --ink: #1C1917;
      --muted: #57534E;
      --sage: #2D5A3D;
      --border: #E5DFD3;
      --tint: #F3EFE4;
      --amber: #D97706;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 2rem 1rem 4rem;
      background: var(--bg);
      color: var(--ink);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
      line-height: 1.75;
    }
    .book {
      max-width: 780px;
      margin: 0 auto;
    }
    .toolbar {
      display: flex;
      justify-content: flex-end;
      margin-bottom: 1.25rem;
    }
    .print-btn {
      appearance: none;
      border: 1px solid var(--sage);
      background: var(--sage);
      color: #fff;
      font-size: 0.9rem;
      font-weight: 600;
      padding: 0.55rem 1.15rem;
      border-radius: 999px;
      cursor: pointer;
    }
    .cover {
      background: var(--paper);
      border: 1px solid var(--border);
      border-top: 6px solid var(--sage);
      border-radius: 16px;
      padding: 3rem 2.25rem;
      text-align: center;
      margin-bottom: 2rem;
    }
    .cover-label {
      font-size: 0.78rem;
      letter-spacing: 0.2em;
      text-transform: uppercase;
      color: var(--sage);
      font-weight: 600;
      margin-bottom: 1rem;
    }
    h1, h2, h3 {
      font-family: "Iowan Old Style", "Palatino Linotype", Georgia, "Songti SC", "Noto Serif CJK SC", STSong, serif;
      color: var(--sage);
      margin-top: 0;
    }
    .cover h1 {
      font-size: 2.2rem;
      line-height: 1.25;
      margin-bottom: 0.75rem;
    }
    .subtitle {
      color: var(--muted);
      max-width: 560px;
      margin: 0 auto 1.25rem;
      font-size: 1rem;
    }
    .cover-meta {
      color: var(--muted);
      font-size: 0.85rem;
    }
    .toc {
      background: var(--paper);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 1.5rem 2rem;
      margin-bottom: 2rem;
    }
    .toc h2 { font-size: 1.25rem; margin-bottom: 0.75rem; }
    .toc ol { margin: 0; padding-left: 1.25rem; }
    .toc li { margin: 0.4rem 0; }
    .toc a { color: var(--ink); text-decoration: none; font-weight: 500; }
    .toc a:hover { color: var(--sage); text-decoration: underline; }
    .toc-meta { color: var(--muted); font-size: 0.85rem; margin-left: 0.6rem; }
    .chapter {
      background: var(--paper);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 2rem;
      margin-bottom: 1.75rem;
    }
    .chapter-kicker {
      font-size: 0.8rem;
      font-weight: 600;
      color: var(--amber);
      margin-bottom: 0.35rem;
    }
    .chapter h3 { font-size: 1.55rem; margin-bottom: 0.35rem; line-height: 1.3; }
    .meta { color: var(--muted); font-size: 0.88rem; margin: 0 0 1rem; }
    .prompt {
      background: var(--tint);
      border-radius: 10px;
      padding: 0.75rem 1rem;
      font-size: 0.92rem;
      color: var(--muted);
    }
    .summary-box {
      margin: 1.25rem 0;
      padding: 1rem 1.25rem;
      background: var(--tint);
      border-left: 4px solid var(--sage);
      border-radius: 0 10px 10px 0;
    }
    h4 {
      margin: 0 0 0.4rem;
      font-size: 0.85rem;
      color: var(--sage);
      font-weight: 600;
    }
    .summary-box p { margin: 0; }
    .reflection {
      margin: 1rem 0 1.25rem;
      padding: 0.75rem 1.15rem;
      border-left: 3px solid var(--amber);
      color: var(--muted);
      font-style: italic;
    }
    .transcript-box {
      margin-top: 1.25rem;
      padding-top: 1.25rem;
      border-top: 1px solid var(--border);
    }
    .transcript {
      white-space: pre-wrap;
      font-size: 0.96rem;
      color: var(--ink);
    }
    .followups {
      margin-top: 1.25rem;
      padding-top: 1rem;
      border-top: 1px dashed var(--border);
    }
    .followups ul { margin: 0.35rem 0 0; padding-left: 1.2rem; color: var(--muted); font-size: 0.92rem; }
    footer {
      text-align: center;
      color: var(--muted);
      font-size: 0.82rem;
      margin-top: 2.5rem;
    }
    @media print {
      @page { margin: 18mm 16mm; }
      body { background: #fff; padding: 0; font-size: 11pt; }
      .no-print { display: none !important; }
      .cover { border: none; border-top: 4px solid var(--sage); break-after: page; page-break-after: always; }
      .toc { break-after: page; page-break-after: always; border: none; }
      .chapter { border-color: #d6d3d1; break-inside: avoid; page-break-inside: avoid; }
    }
  </style>
</head>
<body>
  <div class="book">
    <div class="toolbar no-print">
      <button type="button" class="print-btn" onclick="window.print()">${zh ? '打印 / 保存为 PDF' : 'Print / Save as PDF'}</button>
    </div>
    <header class="cover">
      <div class="cover-label">${zh ? '家族声音纪念册' : 'Family Voice Keepsake'}</div>
      <h1>${safeTitle}</h1>
      ${safeSubtitle ? `<p class="subtitle">${safeSubtitle}</p>` : ''}
      <p class="cover-meta">${input.chapters.length} ${zh ? '篇故事' : input.chapters.length === 1 ? 'story' : 'stories'} · ${safeExportedDate}</p>
    </header>
    ${tocHtml}
    <main>
      ${chaptersHtml}
    </main>
    <footer>${safeFooter}</footer>
  </div>
</body>
</html>
`
}

export function triggerTextFileDownload(
  filename: string,
  content: string,
  mimeType: string,
): void {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}
