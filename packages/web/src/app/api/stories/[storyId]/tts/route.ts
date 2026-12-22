import { NextRequest, NextResponse } from 'next/server'
import { getAuthenticatedUser } from '@/lib/server/auth'
import { getSupabaseAdmin } from '@/lib/supabase'
import { isReviewUuid } from '@/lib/story-review-contract'
import { readStoryReview, StoryReviewError } from '@/lib/server/story-review-service'
import {
  getStoryTtsConfiguration,
  parseStoryTtsRequest,
  StoryTtsError,
  synthesizeStoryAudio,
} from '@/lib/server/story-tts'

export const runtime = 'nodejs'

const MAX_BODY_BYTES = 16 * 1024

type Context = { params: Promise<{ storyId: string }> }

function jsonReply(body: unknown, status: number, headers?: Headers) {
  const response = NextResponse.json(body, { status })
  headers?.forEach((value, key) => response.headers.set(key, value))
  response.headers.set('Cache-Control', 'no-store')
  return response
}

async function readBody(request: NextRequest) {
  const reader = request.body?.getReader()
  if (!reader) throw new StoryTtsError(400, 'invalid_request')
  const chunks: Uint8Array[] = []
  let size = 0
  let rejectRead: () => void = () => {}
  const aborted = new Promise<never>((_, reject) => {
    rejectRead = () => reject(new StoryTtsError(400, 'invalid_request'))
  })
  request.signal.addEventListener('abort', rejectRead, { once: true })
  const timer = setTimeout(rejectRead, 5000)
  try {
    if (request.signal.aborted) throw new StoryTtsError(400, 'invalid_request')
    while (true) {
      const item = await Promise.race([reader.read(), aborted])
      if (item.done) break
      size += item.value.byteLength
      if (size > MAX_BODY_BYTES) throw new StoryTtsError(400, 'invalid_request')
      chunks.push(item.value)
    }
    const bytes = new Uint8Array(size)
    let offset = 0
    for (const chunk of chunks) {
      bytes.set(chunk, offset)
      offset += chunk.byteLength
    }
    return parseStoryTtsRequest(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)))
  } finally {
    clearTimeout(timer)
    request.signal.removeEventListener('abort', rejectRead)
    void reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

async function handle(request: NextRequest, context: Context, writing: boolean) {
  if (process.env.MEDIA_ASSETS_ENABLED !== 'true') {
    return jsonReply({ error: 'Voice synthesis is unavailable.', code: 'unavailable' }, 404)
  }
  const auth = await getAuthenticatedUser(request)
  if (!auth.ok) return auth.response
  const { storyId } = await context.params
  if (!isReviewUuid(storyId)) {
    return jsonReply({ error: 'Invalid story id.', code: 'invalid_request' }, 400, auth.headers)
  }

  let input
  if (writing) {
    try {
      input = await readBody(request)
    } catch {
      return jsonReply({ error: 'Invalid voice synthesis request.', code: 'invalid_request' }, 400, auth.headers)
    }
  }

  try {
    const options = { admin: getSupabaseAdmin(), signal: request.signal }
    if (!input) {
      await readStoryReview(auth.user.id, storyId, options)
      return jsonReply({ tts: getStoryTtsConfiguration() }, 200, auth.headers)
    }
    const result = await synthesizeStoryAudio(auth.user.id, storyId, input, options)
    const response = new NextResponse(Buffer.from(result.audio), {
      status: 200,
      headers: {
        'Content-Type': result.contentType,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'X-Saga-TTS-Provider': result.provider,
        'X-Saga-TTS-Model': result.model,
      },
    })
    auth.headers.forEach((value, key) => response.headers.set(key, value))
    return response
  } catch (error) {
    if (error instanceof StoryReviewError) {
      return jsonReply(
        { error: error.message, code: error.status === 409 ? 'source_changed' : error.status === 403 ? 'access_denied' : 'unavailable' },
        error.status,
        auth.headers,
      )
    }
    const safe = error instanceof StoryTtsError ? error : new StoryTtsError(503, 'unavailable')
    return jsonReply({ error: safe.message, code: safe.code }, safe.status, auth.headers)
  }
}

export function GET(request: NextRequest, context: Context) { return handle(request, context, false) }
export function POST(request: NextRequest, context: Context) { return handle(request, context, true) }
