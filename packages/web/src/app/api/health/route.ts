import { NextResponse } from 'next/server'
import { assessPreviewDatabaseIsolation } from '@/lib/config'
import { getSupabaseAdmin } from '@/lib/supabase'

export const dynamic = 'force-dynamic'

const HEALTH_DB_TIMEOUT_MS = 5000
const PLACEHOLDER_TOKENS = ['your_', '_here', 'placeholder']

type DatabaseHealthStatus = 'ok' | 'unconfigured' | 'unreachable'

function hasUsableSupabaseConfig(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (!url || !serviceRoleKey) return false

  const loweredUrl = url.toLowerCase()
  const loweredKey = serviceRoleKey.toLowerCase()
  if (
    PLACEHOLDER_TOKENS.some(
      (token) => loweredUrl.includes(token) || loweredKey.includes(token),
    )
  ) {
    return false
  }

  try {
    const parsed = new URL(url)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

async function probeDatabase(): Promise<DatabaseHealthStatus> {
  if (process.env.SKIP_HEALTH_DB_PROBE === 'true') {
    return 'unconfigured'
  }
  if (!hasUsableSupabaseConfig()) {
    return 'unconfigured'
  }

  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined

  try {
    const admin = getSupabaseAdmin()
    let query = admin
      .from('waitlist_signups')
      .select('id', { count: 'exact', head: true })

    if (typeof query.abortSignal === 'function') {
      query = query.abortSignal(controller.signal)
    }

    const timeoutPromise = new Promise<{ error: Error }>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort()
        reject(new Error('health_db_timeout'))
      }, HEALTH_DB_TIMEOUT_MS)
    })

    const queryPromise = Promise.resolve(query).catch(() => ({
      error: { message: 'probe_failed' },
    }))

    const result = (await Promise.race([queryPromise, timeoutPromise])) as {
      error?: unknown
    }
    return result?.error ? 'unreachable' : 'ok'
  } catch {
    return 'unreachable'
  } finally {
    if (timer) clearTimeout(timer)
  }
}

export async function GET() {
  const database = await probeDatabase()
  const isolation = assessPreviewDatabaseIsolation(process.env)

  const checks: Record<string, string> = { database }
  if (isolation.status !== 'not_applicable') {
    checks.previewIsolation = isolation.status
  }

  if (database === 'unreachable') {
    return NextResponse.json(
      { status: 'degraded', timestamp: Date.now(), checks },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  return NextResponse.json(
    { status: 'ok', timestamp: Date.now(), checks },
    { status: 200, headers: { 'Cache-Control': 'no-store' } },
  )
}

export async function HEAD() {
  return new NextResponse(null, {
    status: 200,
    headers: { 'Cache-Control': 'no-store' },
  })
}
