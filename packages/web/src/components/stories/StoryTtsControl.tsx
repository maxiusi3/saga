'use client'

import { useEffect, useId, useRef, useState } from 'react'
import {
  readStoryTtsReadiness,
  synthesizeStoryTts,
  type StoryTtsReadiness,
} from '@/lib/story-tts-client'

const PROVIDER_DISPLAY: Record<string, { name: string; privacyUrl: string }> = {
  mistral: { name: 'Mistral AI', privacyUrl: 'https://legal.mistral.ai/terms/privacy-policy' },
}

const REGION_DISPLAY: Record<string, { zh: string; en: string }> = {
  eu: { zh: '欧盟', en: 'the European Union' },
  us: { zh: '美国', en: 'the United States' },
  global: { zh: 'Mistral 全球节点', en: 'Mistral global servers' },
}

const buttonClass = 'min-h-11 rounded-md border border-stone-300 px-3 py-2 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-700 disabled:cursor-not-allowed disabled:opacity-40'

export interface StoryTtsControlProps {
  storyId: string
  actorId: string
  locale: string
  hasAudioSource?: boolean
  hasText?: boolean
  disabled?: boolean
}

export function StoryTtsControl({
  storyId,
  actorId,
  locale,
  hasAudioSource = false,
  hasText = false,
  disabled = false,
}: StoryTtsControlProps) {
  const zh = locale.startsWith('zh')
  const modeGroupName = useId()
  const [config, setConfig] = useState<StoryTtsReadiness | null>(null)
  const [voiceMode, setVoiceMode] = useState<'preset' | 'story_audio_clone'>('preset')
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [audioUrl, setAudioUrl] = useState<string | null>(null)

  const epoch = useRef(0)
  const inflight = useRef(false)
  const activeUrl = useRef<string | null>(null)
  const identity = useRef({ storyId, actorId })

  if (identity.current.storyId !== storyId || identity.current.actorId !== actorId) {
    identity.current = { storyId, actorId }
    epoch.current += 1
  }

  function revokeActiveUrl() {
    if (activeUrl.current) {
      URL.revokeObjectURL(activeUrl.current)
      activeUrl.current = null
    }
  }

  useEffect(() => {
    const current = ++epoch.current
    revokeActiveUrl()
    setConfig(null)
    setVoiceMode('preset')
    setConsent(false)
    setBusy(false)
    setError('')
    setAudioUrl(null)
    inflight.current = false

    void readStoryTtsReadiness(storyId)
      .then((value) => {
        if (epoch.current === current) setConfig(value)
      })
      .catch(() => {})

    return () => {
      epoch.current += 1
      revokeActiveUrl()
    }
  }, [storyId, actorId])

  useEffect(() => {
    if (!hasAudioSource && voiceMode === 'story_audio_clone') {
      setVoiceMode('preset')
      setConsent(false)
    }
  }, [hasAudioSource, voiceMode])

  function handleModeChange(nextMode: 'preset' | 'story_audio_clone') {
    if (nextMode === voiceMode) return
    setVoiceMode(nextMode)
    setConsent(false)
    setError('')
  }

  async function generate() {
    if (!config?.policyVersion || !consent || !hasText || inflight.current || disabled) return
    inflight.current = true
    setBusy(true)
    setError('')
    const current = epoch.current
    try {
      const { blob } = await synthesizeStoryTts(storyId, {
        consent: true,
        policyVersion: config.policyVersion,
        voiceMode,
        format: 'mp3',
        language: locale,
      })
      if (epoch.current !== current) return
      revokeActiveUrl()
      const nextUrl = URL.createObjectURL(blob)
      activeUrl.current = nextUrl
      setAudioUrl(nextUrl)
      setConsent(false)
    } catch (cause) {
      if (epoch.current !== current) return
      const code = cause && typeof cause === 'object' && 'code' in cause
        ? String((cause as { code: unknown }).code)
        : cause instanceof Error
          ? cause.message
          : ''
      setError(
        code === 'policy_changed'
          ? (zh ? '语音合成条款已改变，请重新加载后确认。' : 'Voice synthesis policy changed. Reload and review the terms.')
          : (zh ? '有声朗读生成失败，请稍后重试。' : 'Could not generate narration audio. Please try again later.'),
      )
    } finally {
      if (epoch.current === current) {
        setBusy(false)
        inflight.current = false
      }
    }
  }

  if (!config) return null
  const providerInfo = PROVIDER_DISPLAY[config.provider]
  const regionInfo = REGION_DISPLAY[config.region]
  if (!config.ready || !providerInfo || !regionInfo) {
    return (
      <p className="text-sm text-stone-600">
        {zh
          ? '有声传记朗读暂未启用，需先完成服务商零留存合规配置。'
          : 'Audiobook narration is unavailable until zero-data-retention policy compliance is configured.'}
      </p>
    )
  }

  const regionLabel = zh ? regionInfo.zh : regionInfo.en
  const consentLabel = voiceMode === 'story_audio_clone'
    ? (zh
      ? `我同意将本故事文字与已保存的录音样本发送至 ${providerInfo.name}，在${regionLabel}进行零样本声音克隆与语音合成。`
      : `I agree to send this story text and saved recording sample to ${providerInfo.name} for zero-shot voice cloning and speech synthesis in ${regionLabel}.`)
    : (zh
      ? `我同意将本故事文字发送至 ${providerInfo.name}，在${regionLabel}合成标准旁白语音。`
      : `I agree to send this story text to ${providerInfo.name} for standard speech synthesis in ${regionLabel}.`)

  return (
    <section
      aria-label={zh ? '有声传记朗读' : 'Audiobook narration'}
      className="space-y-3 rounded-lg border border-stone-200 bg-white p-4"
    >
      <p className="text-sm leading-6 text-stone-700">
        {zh
          ? `使用 ${providerInfo.name}（${config.model}）将当前故事文字合成为有声朗读。`
          : `Use ${providerInfo.name} (${config.model}) to synthesize this story into narration audio.`}
      </p>
      <p className="text-sm leading-6 text-stone-600">
        {zh ? `语音将在${regionLabel}处理。` : `Audio will be processed in ${regionLabel}.`}{' '}
        <a
          className="underline underline-offset-2"
          href={providerInfo.privacyUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          {zh ? `查看 ${providerInfo.name} 隐私政策` : `Read the ${providerInfo.name} privacy policy`}
        </a>
      </p>

      <fieldset className="space-y-2 text-sm" disabled={busy || disabled}>
        <legend className="font-medium text-stone-800">
          {zh ? '选择声音模式' : 'Choose voice mode'}
        </legend>
        <label className="flex items-center gap-2">
          <input
            type="radio"
            name={modeGroupName}
            value="preset"
            checked={voiceMode === 'preset'}
            onChange={() => handleModeChange('preset')}
          />
          <span>{zh ? '标准旁白' : 'Standard narration'}</span>
        </label>
        <label className="flex items-center gap-2">
          <input
            type="radio"
            name={modeGroupName}
            value="story_audio_clone"
            checked={voiceMode === 'story_audio_clone'}
            disabled={!hasAudioSource}
            onChange={() => handleModeChange('story_audio_clone')}
          />
          <span>
            {zh ? '使用本故事录音克隆长辈声音' : "Clone voice from this story's recording"}
          </span>
        </label>
      </fieldset>

      <label className="flex items-start gap-3 text-sm leading-6">
        <input
          className="mt-1 h-5 w-5"
          type="checkbox"
          checked={consent}
          disabled={busy || disabled || !hasText}
          onChange={(e) => setConsent(e.target.checked)}
        />
        <span>{consentLabel}</span>
      </label>

      <button
        type="button"
        className={buttonClass}
        disabled={!consent || !hasText || busy || disabled}
        onClick={() => void generate()}
      >
        {busy
          ? (zh ? '正在合成朗读…' : 'Generating audio…')
          : (zh ? '生成有声朗读' : 'Generate narration audio')}
      </button>

      {error && (
        <p role="alert" className="text-sm text-amber-900">
          {error}
        </p>
      )}

      {audioUrl && (
        <div className="space-y-2 pt-1">
          <audio
            aria-label={zh ? '试听生成的有声朗读' : 'Play generated narration audio'}
            controls
            src={audioUrl}
            className="w-full"
          />
          <a
            href={audioUrl}
            download="story-narration.mp3"
            className="inline-block text-sm font-medium text-emerald-800 underline underline-offset-2"
          >
            {zh ? '下载 MP3' : 'Download MP3'}
          </a>
        </div>
      )}
    </section>
  )
}
