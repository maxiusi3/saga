import {
  buildStandaloneKeepsakeHtml,
  escapeKeepsakeHtml,
  formatFamilyShareMessage,
} from '../keepsake-export'

describe('keepsake-export', () => {
  it('escapes HTML special characters strictly', () => {
    expect(escapeKeepsakeHtml(`<script>alert("xss")</script> & 'ok'`)).toBe(
      '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &#39;ok&#39;',
    )
  })

  it('builds a clean standalone heirloom HTML keepsake with TOC for multiple chapters', () => {
    const html = buildStandaloneKeepsakeHtml({
      bookTitle: '妈妈的故事册',
      subtitle: '雨天与老屋的记忆',
      locale: 'zh-CN',
      exportedAt: '2026-12-20T00:00:00.000Z',
      chapters: [
        {
          id: 's1',
          title: '雨天校门口的热饭盒',
          chapterHeading: '第一章 · 童年',
          storytellerLabel: '妈妈',
          summary: '妈妈冒雨骑车送葱花蛋羹。',
          comfortNote: '湿透的毛巾与冒着热气的蛋羹。',
          transcript: '上小学那会儿只要一下大雨……',
          followUpQuestions: ['当时校门口还有什么小摊？'],
        },
        {
          id: 's2',
          title: '夏夜纳凉的竹床',
          storytellerLabel: '妈妈',
          transcript: '晚上大家把竹床搬到院子里看星星。',
        },
      ],
    })

    expect(html).toContain('<!DOCTYPE html>')
    expect(html).toContain('<html lang="zh-CN">')
    expect(html).toContain('妈妈的故事册')
    expect(html).toContain('class="toc"')
    expect(html).toContain('#chapter-1')
    expect(html).toContain('#chapter-2')
    expect(html).toContain('@media print')
    expect(html).toContain('Content-Security-Policy')
  })

  it('neutralizes XSS payloads in titles, summaries, transcripts, and follow-ups', () => {
    const payload = `<img src=x onerror="alert(1)"><script>evil()</script>`
    const html = buildStandaloneKeepsakeHtml({
      bookTitle: payload,
      locale: 'en',
      chapters: [
        {
          id: 'xss',
          title: payload,
          summary: payload,
          transcript: payload,
          comfortNote: payload,
          prompt: payload,
          followUpQuestions: [payload],
        },
      ],
    })

    expect(html).not.toContain('<script>evil()</script>')
    expect(html).not.toContain('<img src=x')
    expect(html).toContain('&lt;script&gt;evil()&lt;/script&gt;')
    expect(html).toContain('&lt;img src=x onerror=&quot;alert(1)&quot;&gt;')
  })

  it('omits TOC when exporting a single story keepsake', () => {
    const html = buildStandaloneKeepsakeHtml({
      bookTitle: 'Single Story',
      locale: 'en',
      chapters: [{ id: 'only', title: 'Warm Lunchbox', transcript: 'Rainy afternoon.' }],
    })
    expect(html).not.toContain('<nav class="toc"')
    expect(html).toContain('1 story')
  })

  it('formats a warm family chat share message with optional link', () => {
    const message = formatFamilyShareMessage(
      {
        id: 's1',
        title: 'The Warm Lunchbox',
        storytellerLabel: 'Mom',
        summary: 'She biked a hot lunch through the pouring rain.',
        comfortNote: 'Steady everyday care.',
        transcript: 'Full text here',
      },
      'en',
      'https://yoursaga.de5.net/en/dashboard/projects/1/stories/s1',
    )

    expect(message).toContain('The Warm Lunchbox')
    expect(message).toContain('Mom')
    expect(message).toContain('She biked a hot lunch through the pouring rain.')
    expect(message).toContain('Steady everyday care.')
    expect(message).toContain('Read & listen: https://yoursaga.de5.net/en/dashboard/projects/1/stories/s1')
  })
})
