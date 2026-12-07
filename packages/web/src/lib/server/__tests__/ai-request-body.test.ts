/** @jest-environment node */

import { NextRequest } from 'next/server'
import { parseAiJsonObject } from '../ai-request-body'

describe('parseAiJsonObject', () => {
  const headers = { 'X-RateLimit-Remaining': '29' }

  it('returns parsed object for valid JSON object bodies', async () => {
    const req = new NextRequest('http://localhost/api/ai/test', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ transcript: 'hello' }),
    })
    const result = await parseAiJsonObject(req, headers)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.body).toEqual({ transcript: 'hello' })
    }
  })

  it('returns 400 with preserved headers on malformed JSON', async () => {
    const req = new NextRequest('http://localhost/api/ai/test', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{invalid-json',
    })
    const result = await parseAiJsonObject(req, headers)
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.response.status).toBe(400)
      expect(result.response.headers.get('X-RateLimit-Remaining')).toBe('29')
      expect(await result.response.json()).toEqual({ error: 'Invalid JSON request body' })
    }
  })

  it.each(['[]', 'null', '"just a string"', '123'])('returns 400 with preserved headers for non-object JSON payload %s', async (raw) => {
    const req = new NextRequest('http://localhost/api/ai/test', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: raw,
    })
    const result = await parseAiJsonObject(req, headers)
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.response.status).toBe(400)
      expect(result.response.headers.get('X-RateLimit-Remaining')).toBe('29')
    }
  })
})
