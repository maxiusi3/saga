#!/usr/bin/env node
/**
 * Standalone Mistral Voxtral 3.1 real-audio evaluation script (zero external dependencies).
 * Evaluates ASR (diarization + segment timestamps + context_bias) and zero-shot TTS cloning.
 *
 * Requires MISTRAL_API_KEY in the environment. Never logs or prints the API key.
 */
import { readFile, writeFile } from 'node:fs/promises'
import { basename, extname, resolve } from 'node:path'

const ENDPOINT_ORIGINS = {
  eu: 'https://api.eu.mistral.ai',
  us: 'https://api.us.mistral.ai',
  global: 'https://api.mistral.ai',
}

const MIME_BY_EXT = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.mp4': 'audio/mp4',
  '.webm': 'audio/webm',
  '.ogg': 'audio/ogg',
  '.flac': 'audio/flac',
}

const TTS_FORMATS = new Set(['mp3', 'wav', 'flac', 'opus', 'pcm'])
const TTS_USD_PER_MILLION_CHARS = 13

function printHelp() {
  console.log(`Usage:
  MISTRAL_API_KEY=... node scripts/mistral-voxtral-eval.mjs [options]

ASR options (Voxtral Transcribe 3.1):
  --audio <path>        Path to a local audio file (.mp3, .wav, .m4a, .webm, .ogg, .flac)
  --asr-model <id>      ASR model ID (default: voxtral-small-transcribe-3-1)
  --language <code>     Optional ISO 639-1 language hint (e.g. zh, yue, en)
  --bias "a,b,c"        Comma-separated proper nouns / names / places for context_bias

TTS options (Voxtral Mini TTS 3.1):
  --tts-text <text>     Text to synthesize
  --tts-model <id>      TTS model ID (default: voxtral-mini-tts-3-1)
  --ref-audio <path>    Reference audio clip (3-25s) for zero-shot voice cloning
  --voice-id <id>       Preset or saved workspace voice_id (alternative to --ref-audio)
  --format <fmt>        Output format: mp3 | wav | flac | opus | pcm (default: mp3)
  --tts-out <path>      Output audio path (default: ./voxtral-tts-output.<format>)

Common options:
  --region <region>     eu | us | global (default: global; eu/us carry ~1.1x surcharge)
  --help                Show this help message and exit

Examples:
  MISTRAL_API_KEY=... node scripts/mistral-voxtral-eval.mjs \\
    --audio ./sample.m4a --language zh --bias "林伯,梅兰芳,汕头老街"

  MISTRAL_API_KEY=... node scripts/mistral-voxtral-eval.mjs \\
    --tts-text "孩子，这是我年轻时候在港口工作的一段回忆。" \\
    --ref-audio ./elder-10s.mp3 --format mp3 --tts-out ./out.mp3
`)
}

function parseArgs(argv) {
  const opts = {
    asrModel: 'voxtral-small-transcribe-3-1',
    ttsModel: 'voxtral-mini-tts-3-1',
    region: 'global',
    format: 'mp3',
    help: false,
  }
  const valueFlags = {
    '--audio': 'audio',
    '--asr-model': 'asrModel',
    '--language': 'language',
    '--bias': 'bias',
    '--tts-text': 'ttsText',
    '--tts-model': 'ttsModel',
    '--ref-audio': 'refAudio',
    '--voice-id': 'voiceId',
    '--format': 'format',
    '--tts-out': 'ttsOut',
    '--region': 'region',
  }

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--help' || arg === '-h') {
      opts.help = true
      return opts
    }
    const key = valueFlags[arg]
    if (!key) {
      throw new Error(`Unknown option: ${arg}`)
    }
    const next = argv[i + 1]
    if (next === undefined || next.startsWith('--')) {
      throw new Error(`Missing value for option: ${arg}`)
    }
    opts[key] = next
    i += 1
  }
  return opts
}

function formatSeconds(sec) {
  if (typeof sec !== 'number' || !Number.isFinite(sec)) return '??:??'
  const totalMs = Math.max(0, Math.round(sec * 1000))
  const mins = Math.floor(totalMs / 60000)
  const remSec = ((totalMs % 60000) / 1000).toFixed(2).padStart(5, '0')
  return `${String(mins).padStart(2, '0')}:${remSec}`
}

function splitBiasTerms(raw) {
  if (!raw) return []
  return raw
    .split(/[,，]/)
    .map((term) => term.trim())
    .filter((term) => term.length > 0)
}

async function runAsr(opts, origin, apiKey) {
  const filePath = resolve(opts.audio)
  const bytes = await readFile(filePath)
  const mime = MIME_BY_EXT[extname(filePath).toLowerCase()] || 'application/octet-stream'

  const form = new FormData()
  form.append('file', new Blob([bytes], { type: mime }), basename(filePath))
  form.append('model', opts.asrModel)
  form.append('timestamp_granularities', 'segment')
  form.append('diarize', 'true')
  if (opts.language) form.append('language', opts.language.trim())
  const biasTerms = splitBiasTerms(opts.bias)
  for (const term of biasTerms) form.append('context_bias', term)

  console.log(`\n[ASR] POST ${origin}/v1/audio/transcriptions`)
  console.log(`[ASR] model=${opts.asrModel} file=${basename(filePath)} bytes=${bytes.byteLength} language=${opts.language || 'auto'} biasTerms=${biasTerms.length}`)

  const startedAt = Date.now()
  const response = await fetch(`${origin}/v1/audio/transcriptions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
  })
  const elapsedMs = Date.now() - startedAt
  const text = await response.text()
  if (!response.ok) {
    throw new Error(`ASR request failed (${response.status}): ${text.slice(0, 500)}`)
  }
  const data = JSON.parse(text)

  console.log(`[ASR] latency=${elapsedMs}ms detected_language=${data.language || 'unknown'}`)
  if (data.usage) {
    console.log(`[ASR] usage=${JSON.stringify(data.usage)}`)
  }
  console.log('\n--- Full Text ---')
  console.log(data.text || '(empty)')

  const segments = Array.isArray(data.segments) ? data.segments : []
  console.log(`\n--- Speaker Timeline (${segments.length} segments) ---`)
  for (const seg of segments) {
    const speaker = seg.speaker_id || 'unknown'
    console.log(`[${formatSeconds(seg.start)}–${formatSeconds(seg.end)}] ${speaker}: ${String(seg.text || '').trim()}`)
  }
}

async function runTts(opts, origin, apiKey) {
  if (!TTS_FORMATS.has(opts.format)) {
    throw new Error(`Unsupported --format "${opts.format}". Allowed: ${[...TTS_FORMATS].join(', ')}`)
  }
  if (!opts.refAudio && !opts.voiceId) {
    throw new Error('TTS requires either --ref-audio <path> (zero-shot cloning) or --voice-id <id>.')
  }

  const payload = {
    model: opts.ttsModel,
    input: opts.ttsText,
    response_format: opts.format,
  }
  if (opts.voiceId) {
    payload.voice_id = opts.voiceId.trim()
  } else {
    const refBytes = await readFile(resolve(opts.refAudio))
    payload.ref_audio = refBytes.toString('base64')
  }

  const outputPath = resolve(opts.ttsOut || `./voxtral-tts-output.${opts.format}`)
  const charCount = [...opts.ttsText].length
  const multiplier = opts.region === 'global' ? 1 : 1.1
  const estCostUsd = (charCount / 1_000_000) * TTS_USD_PER_MILLION_CHARS * multiplier

  console.log(`\n[TTS] POST ${origin}/v1/audio/speech`)
  console.log(`[TTS] model=${opts.ttsModel} chars=${charCount} format=${opts.format} mode=${opts.voiceId ? 'voice_id' : 'ref_audio'} est_cost=$${estCostUsd.toFixed(6)}`)

  const startedAt = Date.now()
  const response = await fetch(`${origin}/v1/audio/speech`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })
  const elapsedMs = Date.now() - startedAt
  if (!response.ok) {
    const errText = await response.text()
    throw new Error(`TTS request failed (${response.status}): ${errText.slice(0, 500)}`)
  }
  const audioBytes = Buffer.from(await response.arrayBuffer())
  await writeFile(outputPath, audioBytes)

  console.log(`[TTS] latency=${elapsedMs}ms bytes=${audioBytes.byteLength} saved=${outputPath}`)
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))
  if (opts.help) {
    printHelp()
    return
  }

  if (!opts.audio && !opts.ttsText) {
    printHelp()
    throw new Error('Provide --audio <path> for ASR and/or --tts-text <text> for TTS.')
  }

  const region = opts.region.toLowerCase()
  const origin = ENDPOINT_ORIGINS[region]
  if (!origin) {
    throw new Error(`Invalid --region "${opts.region}". Allowed: eu, us, global`)
  }

  const apiKey = process.env.MISTRAL_API_KEY?.trim()
  if (!apiKey) {
    throw new Error('Missing MISTRAL_API_KEY environment variable.')
  }

  if (opts.audio) await runAsr(opts, origin, apiKey)
  if (opts.ttsText) await runTts(opts, origin, apiKey)
}

main().catch((err) => {
  console.error(`\n[ERROR] ${err instanceof Error ? err.message : String(err)}`)
  process.exit(1)
})
