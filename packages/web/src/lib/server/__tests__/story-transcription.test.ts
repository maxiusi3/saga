/** @jest-environment node */
import {
  buildContextBiasTerms,
  getTranscriptionConfiguration,
  parseElevenLabsTranscript,
  parseMistralTranscript,
  parseTranscriptionRequest,
} from '../story-transcription'

const now = new Date('2026-11-10T12:00:00Z')
const evidence = { provider: 'elevenlabs', accountOrOrgId: 'local-test-account', modelId: 'scribe_v2', allowedRegions: ['us'], trainingOptOutConfirmed: true, zeroDataRetentionConfirmed: true, maxRetentionDaysAllowed: 0, evidenceDate: '2026-11-01T00:00:00Z', evidenceReference: 'controlled-policy-fixture' }
const env = { MEDIA_ASSETS_ENABLED: 'true', G2_TRANSCRIPTION_ENABLED: 'true', ELEVENLABS_API_KEY: 'controlled-key', G2_ASR_POLICY_EVIDENCE: JSON.stringify(evidence), NEXT_PUBLIC_SUPABASE_URL: 'https://storage.example.test', SUPABASE_SERVICE_ROLE_KEY: 'controlled-storage-key' }
const requestId = '44444444-4444-4444-8444-444444444444'
const word = (text: string, start: number, end: number, speaker_id = 'speaker_0', type = 'word') => ({ text, start, end, speaker_id, type })

describe('configured ElevenLabs transcription boundary', () => {
  it('binds consent policy version to the verified account evidence, without exposing credentials', () => {
    const config = getTranscriptionConfiguration({ env, now })
    expect(config).toMatchObject({ ready: true, provider: 'elevenlabs', model: 'scribe_v2', region: 'us', requiresConsent: true })
    expect(config.policyVersion).toMatch(/^g2-asr-[a-f0-9]{64}$/)
    const changed = getTranscriptionConfiguration({ env: { ...env, G2_ASR_POLICY_EVIDENCE: JSON.stringify({ ...evidence, accountOrOrgId: 'different-account' }) }, now })
    expect(changed.policyVersion).not.toBe(config.policyVersion)
    expect(JSON.stringify(config)).not.toContain('controlled-key')
    expect(JSON.stringify(config)).not.toContain('local-test-account')
  })
  it.each([
    { G2_TRANSCRIPTION_ENABLED: 'false' }, { MEDIA_ASSETS_ENABLED: 'false' }, { ELEVENLABS_API_KEY: '' }, { G2_ASR_POLICY_EVIDENCE: '{}' },
    { G2_ASR_POLICY_EVIDENCE: JSON.stringify({ ...evidence, modelId: 'unknown' }) },
    { G2_ASR_POLICY_EVIDENCE: JSON.stringify({ ...evidence, allowedRegions: ['eu'] }) },
    { G2_ASR_POLICY_EVIDENCE: JSON.stringify({ ...evidence, evidenceDate: '2026-01-01T00:00:00Z' }) },
    { SUPABASE_SERVICE_ROLE_KEY: '' }, { ELEVENLABS_API_KEY: 'invalid\nkey' },
  ])('fails closed for incomplete server configuration %#', patch => {
    expect(getTranscriptionConfiguration({ env: { ...env, ...patch }, now }).ready).toBe(false)
  })
  it('retains speech, audio events and speaker boundaries with provider timings and unknown confidence', () => {
    const result = parseElevenLabsTranscript({ text: 'Grandma remembered. [laughter] Yes.', language_code: 'eng', words: [word('Grandma', 0, .5), word(' ', .5, .5, 'speaker_0', 'spacing'), word('remembered.', .5, 1), word(' ', 1, 1, 'speaker_0', 'spacing'), word('[laughter]', 1, 2, 'speaker_0', 'audio_event'), word(' ', 2, 2, 'speaker_0', 'spacing'), word('Yes.', 2.1, 2.5, 'speaker_1')] }, 3000)
    expect(result).toEqual({ language: 'eng', fullText: 'Grandma remembered. [laughter]\n\nYes.', segments: [
      { text: 'Grandma remembered. [laughter]', start_ms: 0, end_ms: 2000, confidence: null, speaker_label: 'speaker_0' },
      { text: 'Yes.', start_ms: 2100, end_ms: 2500, confidence: null, speaker_label: 'speaker_1' },
    ] })
  })
  it.each([
    { text: '', words: [] }, { text: '[mock transcript]', words: [word('[mock transcript]', 0, 1)] },
    { text: 'omitted words', words: [word('omitted', 0, 1)] }, { text: 'x', words: [word('x', -1, 1)] },
    { text: 'x', words: [word('x', 0, Infinity)] }, { text: 'x', words: [word('x', 0, 4)] },
    { text: 'x', words: [word('x', 1, .5)] }, { text: 'x', words: [word('x', 0, 0)] },
    { text: 'xy', words: [word('x', 1, 2), word('y', .5, 1)] }, { text: 'x', words: [word('x', 0, 1, 'speaker_0', 'unknown')] },
    { transcripts: [{ text: 'x', words: [word('x', 0, 1)] }] },
  ])('rejects incomplete, simulated or invalid timed output %#', body => {
    expect(() => parseElevenLabsTranscript({ language_code: 'eng', ...body }, 3000)).toThrow()
  })
  it('retains Chinese wording across speaker changes without requiring invented spaces', () => {
    const result = parseElevenLabsTranscript({ text: '她说记得。', language_code: 'zho', words: [word('她说', 0, 1), word('记得。', 1, 2, 'speaker_1')] }, 3000)
    expect(result.fullText).toBe('她说\n\n记得。')
  })
  it('splits a long speaker turn without dropping any words', () => {
    const words = Array.from({ length: 240 }, (_, index) => word(`word${index} `, index / 10, (index + 1) / 10))
    const result = parseElevenLabsTranscript({ text: words.map(w => w.text).join(''), language_code: 'eng', words }, 24000)
    expect(result.segments.length).toBeGreaterThan(1)
    expect(result.fullText.replace(/\s+/g, ' ').trim()).toBe(words.map(w => w.text).join('').trim())
    expect(result.segments.every(segment => segment.text.length <= 1200)).toBe(true)
  })
  it.each([
    { requestId, consent: true, policyVersion: 'p', provider: 'client' },
    { requestId, consent: true, policyVersion: 'p', url: 'https://attacker.test' },
    { requestId, consent: 'true', policyVersion: 'p' }, { requestId: 'bad', consent: true, policyVersion: 'p' },
    { requestId, consent: true }, { requestId, consent: true, policyVersion: 'p', expectedVersion: -1 },
    { requestId, consent: true, policyVersion: 'p', expectedVersion: null },
  ])('rejects client provider overrides or incomplete request %#', raw => expect(() => parseTranscriptionRequest(raw)).toThrow())
  it('defaults an initial transcript to edit version zero', () => expect(parseTranscriptionRequest({ requestId, consent: true, policyVersion: 'p' })).toEqual({ requestId, consent: true, policyVersion: 'p', expectedVersion: 0 }))
})

describe('configured Mistral Voxtral transcription boundary', () => {
  const mistralEvidence = {
    provider: 'mistral',
    accountOrOrgId: 'local-mistral-org',
    modelId: 'voxtral-small-transcribe-3-1',
    allowedRegions: ['eu', 'global'],
    trainingOptOutConfirmed: true,
    zeroDataRetentionConfirmed: true,
    maxRetentionDaysAllowed: 0,
    evidenceDate: '2026-11-01T00:00:00Z',
    evidenceReference: 'controlled-mistral-zdr-fixture',
  }
  const mistralEnv = {
    MEDIA_ASSETS_ENABLED: 'true',
    G2_TRANSCRIPTION_ENABLED: 'true',
    G2_ASR_PROVIDER: 'mistral',
    MISTRAL_API_KEY: 'controlled-mistral-key',
    G2_ASR_POLICY_EVIDENCE: JSON.stringify(mistralEvidence),
    NEXT_PUBLIC_SUPABASE_URL: 'https://storage.example.test',
    SUPABASE_SERVICE_ROLE_KEY: 'controlled-storage-key',
  }

  it('defaults Mistral to voxtral-small-transcribe-3-1 in EU and rotates policyVersion on region or model change', () => {
    const euConfig = getTranscriptionConfiguration({ env: mistralEnv, now })
    expect(euConfig).toMatchObject({
      ready: true,
      provider: 'mistral',
      model: 'voxtral-small-transcribe-3-1',
      region: 'eu',
      requiresConsent: true,
    })
    expect(euConfig.policyVersion).toMatch(/^g2-asr-[a-f0-9]{64}$/)
    expect(JSON.stringify(euConfig)).not.toContain('controlled-mistral-key')
    expect(JSON.stringify(euConfig)).not.toContain('local-mistral-org')

    const globalConfig = getTranscriptionConfiguration({ env: { ...mistralEnv, G2_ASR_REGION: 'global' }, now })
    expect(globalConfig.ready).toBe(true)
    expect(globalConfig.region).toBe('global')
    expect(globalConfig.policyVersion).not.toBe(euConfig.policyVersion)

    const miniConfig = getTranscriptionConfiguration({
      env: {
        ...mistralEnv,
        G2_ASR_MODEL: 'voxtral-mini-transcribe-3-1',
        G2_ASR_POLICY_EVIDENCE: JSON.stringify({ ...mistralEvidence, modelId: 'voxtral-mini-transcribe-3-1' }),
      },
      now,
    })
    expect(miniConfig.ready).toBe(true)
    expect(miniConfig.model).toBe('voxtral-mini-transcribe-3-1')
    expect(miniConfig.policyVersion).not.toBe(euConfig.policyVersion)
  })

  it.each([
    { MISTRAL_API_KEY: '' },
    { MISTRAL_API_KEY: 'bad key' },
    { G2_ASR_POLICY_EVIDENCE: JSON.stringify({ ...mistralEvidence, provider: 'elevenlabs', modelId: 'scribe_v2' }) },
    { G2_ASR_POLICY_EVIDENCE: JSON.stringify({ ...mistralEvidence, modelId: 'voxtral-mini-transcribe-3-1' }) },
    { G2_ASR_REGION: 'us' },
    { G2_ASR_REGION: 'ap-east-1' },
    { G2_ASR_MODEL: 'mistral-large-latest' },
  ])('fails closed for invalid or mismatched Mistral config %#', patch => {
    expect(getTranscriptionConfiguration({ env: { ...mistralEnv, ...patch }, now }).ready).toBe(false)
  })

  it('parses valid multi-speaker Chinese and English Voxtral segments', () => {
    const zhResult = parseMistralTranscript({
      text: '她说记得那年夏天。我也记得。',
      language: 'zh',
      segments: [
        { text: '她说记得那年夏天。', start: 0.0, end: 1.5, speaker_id: 'speaker_1' },
        { text: '我也记得。', start: 1.6, end: 2.8, speaker_id: 'speaker_2' },
      ],
    }, 3000)
    expect(zhResult).toEqual({
      language: 'zh',
      fullText: '她说记得那年夏天。\n\n我也记得。',
      segments: [
        { text: '她说记得那年夏天。', start_ms: 0, end_ms: 1500, confidence: null, speaker_label: 'speaker_1' },
        { text: '我也记得。', start_ms: 1600, end_ms: 2800, confidence: null, speaker_label: 'speaker_2' },
      ],
    })

    const enResult = parseMistralTranscript({
      text: 'Hello Grandma. Hi dear.',
      language: 'en',
      segments: [
        { text: ' Hello Grandma. ', start: 0, end: 1.2, speaker_id: 'speaker_1' },
        { text: 'Hi dear.', start: 1.2, end: 2.5 },
      ],
    }, 3000)
    expect(enResult.segments).toEqual([
      { text: 'Hello Grandma.', start_ms: 0, end_ms: 1200, confidence: null, speaker_label: 'speaker_1' },
      { text: 'Hi dear.', start_ms: 1200, end_ms: 2500, confidence: null, speaker_label: 'unknown' },
    ])
  })

  it.each([
    { text: 'Hello.', language: '', segments: [{ text: 'Hello.', start: 0, end: 1 }] },
    { text: 'Hello.', segments: [{ text: 'Hello.', start: 0, end: 1 }] },
    { text: 'Hello.', language: 'en', segments: [] },
    { text: '[mock transcript]', language: 'en', segments: [{ text: '[mock transcript]', start: 0, end: 1 }] },
    { text: 'Hello world.', language: 'en', segments: [{ text: 'Hello', start: 0, end: 1 }] },
    { text: 'ab', language: 'en', segments: [{ text: 'a', start: 0, end: 2 }, { text: 'b', start: 1.5, end: 2.5 }] },
    { text: 'a', language: 'en', segments: [{ text: 'a', start: 0, end: 3.1 }] },
    { text: 'a'.repeat(1201), language: 'en', segments: [{ text: 'a'.repeat(1201), start: 0, end: 1 }] },
  ])('rejects invalid Voxtral transcript payload %#', body => {
    expect(() => parseMistralTranscript(body, 3000)).toThrow()
  })

  it('sanitizes, deduplicates, filters emails/control chars, and caps context_bias terms at 50', () => {
    const terms = buildContextBiasTerms({
      projectName: '  林氏  家族传记  ',
      storyTitle: '汕头老街的夏天',
      memberNames: [
        '林伯',
        '林伯',
        'Alice Wang',
        'alice wang',
        'secret@example.com',
        'Bad\nName',
        'A',
        'x'.repeat(65),
        ...Array.from({ length: 60 }, (_, idx) => `成员${idx}`),
      ],
    })
    expect(terms.slice(0, 4)).toEqual(['林氏 家族传记', '汕头老街的夏天', '林伯', 'Alice Wang'])
    expect(terms).not.toContain('secret@example.com')
    expect(terms).not.toContain('Bad\nName')
    expect(terms).not.toContain('A')
    expect(terms).toHaveLength(50)
  })
})
