import { NextRequest, NextResponse } from 'next/server'

export type JsonBodyResult =
  | { ok: true; body: Record<string, unknown> }
  | { ok: false; response: NextResponse }

/**
 * Safely parses a JSON object request body, returning 400 (never 500) with the provided
 * headers when the body is malformed JSON or not a plain JSON object.
 */
export async function parseAiJsonObject(
  request: NextRequest,
  headers: HeadersInit,
): Promise<JsonBodyResult> {
  try {
    const parsed: unknown = await request.json()
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        ok: false,
        response: NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400, headers }),
      }
    }
    return { ok: true, body: parsed as Record<string, unknown> }
  } catch {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400, headers }),
    }
  }
}
