/** @jest-environment node */
import { createHash } from 'node:crypto'
import { getStoryTtsConfiguration, parseStoryTtsRequest, synthesizeStoryAudio } from '../story-tts'

const actorId = '22222222-2222-4222-8222-222222222222'
const storyId = '11111111-1111-4111-8111-111111111111'
const projectId = '33333333-3333-4333-8333-333333333333'
const assetId = '55555555-5555-4555-8555-555555555555'
const now = new Date('2026-11-10T12:00:00Z')

const evidence = {
  provider: 'mistral',
  accountOrOrgId: 'local-mistral-org',
  modelId: 'voxtral-mini-tts-3-1',
  allowedRegions: ['eu', 'global'],
  trainingOptOutConfirmed: true,
  zeroDataRetentionConfirmed: true,
  maxRetentionDaysAllowed: 0,
  evidenceDate: '2026-11-01T00:00:00Z',
  evidenceReference: 'controlled-mistral-tts-zdr',
}

const env = {
  MEDIA_ASSETS_ENABLED: 'true',
  G2_TTS_ENABLED: 'true',
  MISTRAL_API_KEY: 'controlled-mistral-key',
  G2_TTS_POLICY_EVIDENCE: JSON.stringify(evidence),
  NEXT_PUBLIC_SUPABASE_URL: 'https://storage.example.test',
  SUPABASE_SERVICE_ROLE_KEY: 'controlled-storage-key',
}

const refAudio = new Uint8Array([10, 20, 30, 40, 50])
const outputMp3 = new Uint8Array([0xff, 0xfb, 0x90, 0x64])
const policyVersion = getStoryTtsConfiguration({ env, now }).policyVersion!

function fixture() {
  const rows: Record<string, Array<Record<string, any>>> = {
    stories: [{
      id: storyId,
      project_id: projectId,
      status: 'ready',
      transcript: '孩子，这是我年轻时候在港口工作的一段回忆。',
      audio_url: `/api/media/assets/${assetId}/play`,
    }],
    media_assets: [{
      id: assetId,
      project_id: projectId,
      story_id: storyId,
      bucket: 'saga',
      object_key: 'recordings/elder.mp3',
      kind: 'original_audio',
      state: 'ready',
      byte_size: refAudio.byteLength,
      sha256: createHash('sha256').update(refAudio).digest('hex'),
    }],
    deletion_requests: [],
    recording_output_candidates: [],
  }
  const admin = {
    rpc() {
      const q = {
        abortSignal: () => q,
        retry: () => Promise.resolve({
          data: { revision: null, assertions: [], transcript: null, approvedRevisions: [], sourceChanged: false, canApprove: true },
          error: null,
        }),
      }
      return q
    },
    from(table: string) {
      let selected = rows[table] ?? []
      let single = false
      const q: any = {
        select: () => q,
        eq: (key: string, value: unknown) => { selected = selected.filter(r => r[key] === value); return q },
        in: (key: string, values: unknown[]) => { selected = selected.filter(r => values.includes(r[key])); return q },
        not: (key: string, _op: string, value: unknown) => { selected = selected.filter(r => r[key] !== value); return q },
        limit: (limit: number) => { selected = selected.slice(0, limit); return q },
        maybeSingle: () => { single = true; return q },
        abortSignal: () => q,
        retry: () => Promise.resolve({ data: single ? selected[0] ?? null : selected, error: null }),
      }
      return q
    },
  }
  const calls: Array<{ url: string; init: RequestInit }> = []
  let storageResponse = () => new Response(refAudio, { headers: { 'content-length': String(refAudio.byteLength) } })
  const fetcher: typeof fetch = async (url, init) => {
    calls.push({ url: String(url), init: init! })
    if (String(url).startsWith(env.NEXT_PUBLIC_SUPABASE_URL)) return storageResponse()
    return new Response(outputMp3, {
      status: 200,
      headers: { 'Content-Type': 'audio/mpeg', 'content-length': String(outputMp3.byteLength) },
    })
  }
  return { rows, admin, calls, fetcher, setStorage: (fn: () => Response) => { storageResponse = fn } }
}

describe('ZDR-gated Mistral Voxtral audiobook TTS boundary', () => {
  it('enables readiness from G2_TTS_POLICY_EVIDENCE or PROVIDER_POLICY_EVIDENCE_JSON and rotates policyVersion by region', () => {
    const config = getStoryTtsConfiguration({ env, now })
    expect(config).toMatchObject({
      ready: true,
      provider: 'mistral',
      model: 'voxtral-mini-tts-3-1',
      region: 'eu',
      requiresConsent: true,
      supportsVoiceCloning: true,
      maxChars: 4000,
    })
    expect(config.policyVersion).toMatch(/^g2-tts-[a-f0-9]{64}$/)
    expect(JSON.stringify(config)).not.toContain('controlled-mistral-key')

    const fromArray = getStoryTtsConfiguration({
      env: {
        ...env,
        G2_TTS_POLICY_EVIDENCE: undefined,
        PROVIDER_POLICY_EVIDENCE_JSON: JSON.stringify([evidence]),
      },
      now,
    })
    expect(fromArray.ready).toBe(true)

    const globalConfig = getStoryTtsConfiguration({ env: { ...env, G2_TTS_REGION: 'global' }, now })
    expect(globalConfig.ready).toBe(true)
    expect(globalConfig.policyVersion).not.toBe(config.policyVersion)
  })

  it.each([
    { G2_TTS_ENABLED: 'false' },
    { MEDIA_ASSETS_ENABLED: 'false' },
    { MISTRAL_API_KEY: '' },
    { G2_TTS_POLICY_EVIDENCE: JSON.stringify({ ...evidence, zeroDataRetentionConfirmed: false, maxRetentionDaysAllowed: 7 }) },
    { G2_TTS_POLICY_EVIDENCE: JSON.stringify({ ...evidence, trainingOptOutConfirmed: false }) },
    { G2_TTS_POLICY_EVIDENCE: JSON.stringify({ ...evidence, modelId: 'voxtral-small-transcribe-3-1' }) },
    { G2_TTS_REGION: 'us' },
    { G2_TTS_POLICY_EVIDENCE: JSON.stringify({ ...evidence, evidenceDate: '2026-01-01T00:00:00Z' }) },
  ])('fails closed for non-ZDR or incomplete TTS configuration %#', patch => {
    expect(getStoryTtsConfiguration({ env: { ...env, ...patch }, now }).ready).toBe(false)
  })

  it.each([
    { consent: true, policyVersion: 'p', provider: 'mistral' },
    { consent: true, policyVersion: 'p', model: 'voxtral-mini-tts-3-1' },
    { consent: true, policyVersion: 'p', url: 'https://attacker.test' },
    { consent: true, policyVersion: 'p', ref_audio: 'AAAA' },
    { consent: true, policyVersion: 'p', format: 'flac' },
    { consent: true, policyVersion: 'p', text: 'a'.repeat(4001) },
    { consent: 'yes', policyVersion: 'p' },
    { consent: true },
  ])('rejects invalid or overridden TTS request %#', raw => {
    expect(() => parseStoryTtsRequest(raw)).toThrow()
  })

  it('synthesizes preset voice audio to the pinned EU Mistral speech endpoint with normalized language', async () => {
    const f = fixture()
    const result = await synthesizeStoryAudio(
      actorId,
      storyId,
      { consent: true, policyVersion, voiceMode: 'preset', format: 'mp3', language: 'zh-CN' },
      { admin: f.admin, env, now, fetch: f.fetcher },
    )
    expect(result).toMatchObject({
      contentType: 'audio/mpeg',
      format: 'mp3',
      provider: 'mistral',
      model: 'voxtral-mini-tts-3-1',
      region: 'eu',
      policyVersion,
    })
    expect(result.audio).toEqual(outputMp3)
    expect(f.calls).toHaveLength(1)
    expect(f.calls[0].url).toBe('https://api.eu.mistral.ai/v1/audio/speech')
    expect(new Headers(f.calls[0].init.headers).get('Authorization')).toBe('Bearer controlled-mistral-key')
    expect(JSON.parse(String(f.calls[0].init.body))).toEqual({
      model: 'voxtral-mini-tts-3-1',
      input: '孩子，这是我年轻时候在港口工作的一段回忆。',
      response_format: 'mp3',
      voice_id: 'gb_jane_neutral',
      language: 'zh',
    })
  })

  it('clones same-story verified audio bytes via base64 ref_audio', async () => {
    const f = fixture()
    await synthesizeStoryAudio(
      actorId,
      storyId,
      { consent: true, policyVersion, text: '测试声音克隆。', voiceMode: 'story_audio_clone', format: 'mp3' },
      { admin: f.admin, env, now, fetch: f.fetcher },
    )
    expect(f.calls).toHaveLength(2)
    expect(f.calls[0].url).toBe('https://storage.example.test/storage/v1/object/saga/recordings/elder.mp3')
    expect(f.calls[1].url).toBe('https://api.eu.mistral.ai/v1/audio/speech')
    expect(JSON.parse(String(f.calls[1].init.body))).toEqual({
      model: 'voxtral-mini-tts-3-1',
      input: '测试声音克隆。',
      response_format: 'mp3',
      ref_audio: Buffer.from(refAudio).toString('base64'),
    })
  })

  it('blocks tombstoned stories, unconsented calls, stale policies, and checksum mismatches', async () => {
    const tomb = fixture()
    tomb.rows.deletion_requests.push({ subject_id: storyId, project_id: projectId, tombstone_at: now.toISOString() })
    await expect(
      synthesizeStoryAudio(actorId, storyId, { consent: true, policyVersion, voiceMode: 'preset', format: 'mp3' }, { admin: tomb.admin, env, now, fetch: tomb.fetcher }),
    ).rejects.toMatchObject({ code: 'source_changed' })
    expect(tomb.calls).toHaveLength(0)

    const unconsented = fixture()
    await expect(
      synthesizeStoryAudio(actorId, storyId, { consent: false, policyVersion, voiceMode: 'preset', format: 'mp3' }, { admin: unconsented.admin, env, now, fetch: unconsented.fetcher }),
    ).rejects.toMatchObject({ code: 'consent_required' })

    const stale = fixture()
    await expect(
      synthesizeStoryAudio(actorId, storyId, { consent: true, policyVersion: 'stale', voiceMode: 'preset', format: 'mp3' }, { admin: stale.admin, env, now, fetch: stale.fetcher }),
    ).rejects.toMatchObject({ code: 'policy_changed' })

    const badHash = fixture()
    badHash.setStorage(() => new Response(new Uint8Array([99, 98, 97, 96, 95]), { headers: { 'content-length': '5' } }))
    await expect(
      synthesizeStoryAudio(actorId, storyId, { consent: true, policyVersion, voiceMode: 'story_audio_clone', format: 'mp3' }, { admin: badHash.admin, env, now, fetch: badHash.fetcher }),
    ).rejects.toMatchObject({ code: 'unavailable' })
    expect(badHash.calls).toHaveLength(1)
  })
})
