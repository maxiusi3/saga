import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getSupabaseAdmin } from '@/lib/supabase'
import { getAuthenticatedUser } from '@/lib/server/auth'
import { createFixedWindowLimiter, rateLimitHeaders } from '@/lib/server/rate-limit'

const waitlistLimiter = createFixedWindowLimiter({ max: 10, windowMs: 60 * 60 * 1000 })

const WaitlistSignupSchema = z.object({
  email: z.string().trim().toLowerCase().email('Invalid email address').max(254),
  package_interest: z.enum(['standard', 'premium', 'enterprise']).optional(),
  message: z.string().trim().max(500).optional(),
  source: z.string().trim().max(100).optional(),
  locale: z.string().trim().max(16).optional(),
  entry_path: z.string().trim().max(200).optional(),
  utm_source: z.string().trim().max(100).optional(),
  utm_medium: z.string().trim().max(100).optional(),
  utm_campaign: z.string().trim().max(100).optional(),
  storyteller_relation: z.string().trim().max(60).optional(),
})

function clientIpKey(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for')
  const first = forwarded?.split(',')[0]?.trim()
  const realIp = request.headers.get('x-real-ip')?.trim()
  return first || realIp || 'anonymous'
}

function buildFallbackSource(data: z.infer<typeof WaitlistSignupSchema>): string {
  const parts = [data.source || 'home_pilot']
  if (data.locale) parts.push(`loc=${data.locale}`)
  if (data.storyteller_relation) parts.push(`rel=${data.storyteller_relation}`)
  if (data.utm_source) parts.push(`utm=${data.utm_source}`)
  if (data.utm_campaign) parts.push(`camp=${data.utm_campaign}`)
  return parts.join('|').slice(0, 240)
}

export async function POST(request: NextRequest) {
  const limit = waitlistLimiter.check(`waitlist:${clientIpKey(request)}`)
  const headers = rateLimitHeaders(limit)

  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many requests. Please try again later.' },
      { status: 429, headers },
    )
  }

  try {
    let body: unknown
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400, headers })
    }

    const validation = WaitlistSignupSchema.safeParse(body)
    if (!validation.success) {
      return NextResponse.json(
        { error: 'Invalid input', details: validation.error.issues },
        { status: 400, headers },
      )
    }

    const payload = validation.data
    const supabase = getSupabaseAdmin()

    let userId: string | null = null
    const authHeader = request.headers.get('authorization')
    if (authHeader?.startsWith('Bearer ')) {
      const token = authHeader.substring(7)
      const { data: { user } } = await supabase.auth.getUser(token)
      userId = user?.id || null
    }

    const coreRow = {
      email: payload.email,
      user_id: userId,
      package_interest: payload.package_interest || null,
      message: payload.message || null,
      source: payload.source || 'home_pilot',
    }

    let { data, error } = await supabase
      .from('waitlist_signups')
      .insert({
        ...coreRow,
        locale: payload.locale || null,
        entry_path: payload.entry_path || null,
        utm_source: payload.utm_source || null,
        utm_medium: payload.utm_medium || null,
        utm_campaign: payload.utm_campaign || null,
        storyteller_relation: payload.storyteller_relation || null,
      })
      .select('id, email, created_at')
      .single()

    // Fallback gracefully if the deployment runs before the metadata migration is applied.
    if (error?.code === '42703') {
      const retry = await supabase
        .from('waitlist_signups')
        .insert({
          ...coreRow,
          source: buildFallbackSource(payload),
        })
        .select('id, email, created_at')
        .single()
      data = retry.data
      error = retry.error
    }

    if (error) {
      if (error.code === '23505') {
        return NextResponse.json(
          {
            error: 'Email already registered',
            alreadyRegistered: true,
            message: 'You are already on the family pilot list.',
          },
          { status: 409, headers },
        )
      }

      console.error('Waitlist signup error:', error)
      return NextResponse.json(
        { error: 'Failed to join waitlist' },
        { status: 500, headers },
      )
    }

    return NextResponse.json(
      {
        success: true,
        message: 'Successfully joined the family pilot list.',
        data: {
          id: data.id,
          email: data.email,
          created_at: data.created_at,
        },
      },
      { headers },
    )
  } catch (error) {
    console.error('Waitlist API error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500, headers },
    )
  }
}

// GET: Authenticated check limited to the caller's own email address (prevents enumeration).
export async function GET(request: NextRequest) {
  const auth = await getAuthenticatedUser(request)
  if (!auth.ok) return auth.response

  try {
    const ownEmail = auth.user.email?.trim().toLowerCase()
    if (!ownEmail) {
      return NextResponse.json(
        { error: 'Account email is required' },
        { status: 400, headers: auth.headers },
      )
    }

    const { searchParams } = new URL(request.url)
    const requestedEmail = searchParams.get('email')?.trim().toLowerCase()
    if (requestedEmail && requestedEmail !== ownEmail) {
      return NextResponse.json(
        { error: 'Forbidden' },
        { status: 403, headers: auth.headers },
      )
    }

    const supabase = getSupabaseAdmin()
    const { data, error } = await supabase
      .from('waitlist_signups')
      .select('id, email, created_at, package_interest')
      .eq('email', ownEmail)
      .single()

    if (error) {
      if (error.code === 'PGRST116') {
        return NextResponse.json({ registered: false }, { headers: auth.headers })
      }
      throw error
    }

    return NextResponse.json(
      {
        registered: true,
        data: {
          id: data.id,
          email: data.email,
          created_at: data.created_at,
          package_interest: data.package_interest,
        },
      },
      { headers: auth.headers },
    )
  } catch (error) {
    console.error('Waitlist check error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500, headers: auth.headers },
    )
  }
}
