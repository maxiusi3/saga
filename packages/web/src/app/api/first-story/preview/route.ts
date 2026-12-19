import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { storyMetadataTask } from '@saga/shared/ai'
import { audioMimeType } from '@/lib/media-reference'
import { createFixedWindowLimiter, rateLimitHeaders } from '@/lib/server/rate-limit'
import { isTextAiConfigured, runAiTask } from '@/lib/server/ai-runner'
import { transcribeAudioBuffer, TranscriptionConfigError } from '@/lib/server/siliconflow-transcribe'
import {
  buildFallbackStoryResult,
  getSampleById,
  isChineseLocale,
  type StorytellerRelationId,
} from '@/lib/first-story-samples'

const MAX_PREVIEW_AUDIO_BYTES = 2 * 1024 * 1024
const previewLimiter = createFixedWindowLimiter({ max: 8, windowMs: 60 * 60 * 1000 })

const RelationEnum = z.enum(['mom', 'dad', 'grandmother', 'grandfather', 'self']).optional()

const JsonPreviewSchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('sample'),
    sampleId: z.string().trim().max(80).optional(),
    locale: z.string().trim().max(16).optional(),
    relation: RelationEnum,
  }),
  z.object({
    mode: z.literal('text'),
    transcript: z.string().trim().min(10).max(2000),
    prompt: z.string().trim().max(400).optional(),
    locale: z.string().trim().max(16).optional(),
    relation: RelationEnum,
  }),
])

function clientIpKey(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for')
  const first = forwarded?.split(',')[0]?.trim()
  const realIp = request.headers.get('x-real-ip')?.trim()
  return first || realIp || 'anonymous'
}

function responseHeaders(extra: HeadersInit): Headers {
  const headers = new Headers(extra)
  headers.set('Cache-Control', 'no-store')
  return headers
}

async function generateStructuredStory({
  transcript,
  promptContext,
  locale,
  relation,
  sampleFallback,
}: {
  transcript: string
  promptContext?: string | null
  locale: string
  relation?: StorytellerRelationId
  sampleFallback?: ReturnType<typeof buildFallbackStoryResult>
}) {
  if (isTextAiConfigured(storyMetadataTask.tier)) {
    try {
      const { output } = await runAiTask(storyMetadataTask, {
        transcript,
        promptContext: promptContext ?? null,
        locale,
      })
      return {
        transcript,
        title: output.title,
        summary: output.summary,
        comfortNote: output.comfortNote ?? sampleFallback?.comfortNote ?? '',
        followUpQuestions:
          output.followUpQuestions.length > 0
            ? output.followUpQuestions
            : sampleFallback?.followUpQuestions ?? [],
        mode: 'ai' as const,
      }
    } catch (error) {
      console.warn('First-story preview AI fallback triggered:', error instanceof Error ? error.message : 'unknown')
    }
  }

  const fallback = sampleFallback ?? buildFallbackStoryResult({ transcript, locale, relation })
  return {
    transcript,
    title: fallback.title,
    summary: fallback.summary,
    comfortNote: fallback.comfortNote,
    followUpQuestions: fallback.followUpQuestions,
    mode: 'fallback' as const,
  }
}

export async function POST(request: NextRequest) {
  const limit = previewLimiter.check(`first-story:${clientIpKey(request)}`)
  const headers = responseHeaders(rateLimitHeaders(limit))

  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Rate limit exceeded. Please try again later.' },
      { status: 429, headers },
    )
  }

  const contentType = request.headers.get('content-type') || ''

  try {
    if (contentType.includes('multipart/form-data')) {
      const contentLength = Number(request.headers.get('content-length') || 0)
      if (contentLength > MAX_PREVIEW_AUDIO_BYTES + 256 * 1024) {
        return NextResponse.json(
          { error: 'Audio clip too large. Keep your preview under 60 seconds (max 2MB).' },
          { status: 413, headers },
        )
      }

      let formData: FormData
      try {
        formData = await request.formData()
      } catch {
        return NextResponse.json({ error: 'Invalid audio request' }, { status: 400, headers })
      }

      const audioFile = formData.get('audio')
      const locale = String(formData.get('locale') || 'en').slice(0, 16)
      const prompt = String(formData.get('prompt') || '').slice(0, 400)
      const relationRaw = String(formData.get('relation') || '')
      const relationParsed = RelationEnum.safeParse(relationRaw || undefined)
      const relation = relationParsed.success ? relationParsed.data : undefined

      if (!(audioFile instanceof File) || audioFile.size === 0) {
        return NextResponse.json({ error: 'No audio recording provided' }, { status: 400, headers })
      }
      if (audioFile.size > MAX_PREVIEW_AUDIO_BYTES) {
        return NextResponse.json(
          { error: 'Audio clip too large. Keep your preview under 60 seconds (max 2MB).' },
          { status: 413, headers },
        )
      }

      const buffer = await audioFile.arrayBuffer()
      const filename = audioFile.name || 'first-story.webm'
      const mimeType = audioMimeType(audioFile.type, filename)

      let transcriptResult
      try {
        transcriptResult = await transcribeAudioBuffer({
          buffer,
          filename,
          mimeType,
          language: locale,
        })
      } catch (error) {
        if (error instanceof TranscriptionConfigError) {
          return NextResponse.json(
            { error: 'Voice transcription is temporarily unavailable. Try typing a memory or using a sample story.' },
            { status: 503, headers },
          )
        }
        return NextResponse.json(
          { error: 'Could not transcribe this clip. Please try again or use a sample story.' },
          { status: 502, headers },
        )
      }

      const transcript = transcriptResult.text.trim()
      if (!transcript) {
        return NextResponse.json(
          { error: 'No speech detected in this clip. Please speak closer to the mic or type your memory.' },
          { status: 422, headers },
        )
      }

      const payload = await generateStructuredStory({
        transcript,
        promptContext: prompt || null,
        locale,
        relation,
      })

      return NextResponse.json(payload, { headers })
    }

    let rawBody: unknown
    try {
      rawBody = await request.json()
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400, headers })
    }

    const parsed = JsonPreviewSchema.safeParse(rawBody)
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid input', details: parsed.error.issues },
        { status: 400, headers },
      )
    }

    const data = parsed.data
    const locale = data.locale || 'en'
    const zh = isChineseLocale(locale)

    if (data.mode === 'sample') {
      const sample = getSampleById(data.sampleId)
      const langKey = zh ? 'zh-CN' : 'en'
      const payload = await generateStructuredStory({
        transcript: sample.transcript[langKey],
        promptContext: sample.prompt[langKey],
        locale,
        relation: data.relation ?? sample.relation,
        sampleFallback: sample.fallback[langKey],
      })
      return NextResponse.json(payload, { headers })
    }

    const payload = await generateStructuredStory({
      transcript: data.transcript,
      promptContext: data.prompt ?? null,
      locale,
      relation: data.relation,
    })

    return NextResponse.json(payload, { headers })
  } catch (error) {
    console.error('First-story preview error:', error)
    return NextResponse.json(
      { error: 'Failed to prepare your story preview. Please try again.' },
      { status: 500, headers },
    )
  }
}
