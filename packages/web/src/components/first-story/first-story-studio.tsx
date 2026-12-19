'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useLocale } from 'next-intl'
import {
  ArrowLeft,
  BookOpen,
  Copy,
  Download,
  Loader2,
  Mic,
  RefreshCw,
  Sparkles,
  Square,
  Type,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { PilotWaitlistForm } from '@/components/home/pilot-waitlist-form'
import {
  FIRST_STORY_SAMPLES,
  STORYTELLER_RELATIONS,
  getRelationPrompts,
  isChineseLocale,
  type StorytellerRelationId,
} from '@/lib/first-story-samples'
import { trackFunnelEvent } from '@/lib/analytics'

const MAX_SECONDS = 60

interface GeneratedPreview {
  transcript: string
  title: string
  summary: string
  comfortNote: string
  followUpQuestions: string[]
  mode: 'ai' | 'fallback'
  audioUrl?: string | null
  usedSample?: boolean
}

export function FirstStoryStudio() {
  const locale = useLocale()
  const zh = isChineseLocale(locale)
  const langKey = zh ? 'zh-CN' : 'en'

  const [relation, setRelation] = useState<StorytellerRelationId>('mom')
  const [promptIndex, setPromptIndex] = useState(0)
  const [customPrompt, setCustomPrompt] = useState<string | null>(null)
  const [inputMode, setInputMode] = useState<'voice' | 'text'>('voice')
  const [typedText, setTypedText] = useState('')
  const [recording, setRecording] = useState(false)
  const [elapsedSec, setElapsedSec] = useState(0)
  const [localAudioUrl, setLocalAudioUrl] = useState<string | null>(null)
  const [processing, setProcessing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<GeneratedPreview | null>(null)
  const [copied, setCopied] = useState(false)

  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const mountedRef = useRef(true)

  const prompts = getRelationPrompts(relation, locale)
  const activePrompt = customPrompt || prompts[promptIndex % prompts.length]

  useEffect(() => {
    trackFunnelEvent('first_story_started', { locale })
    return () => {
      mountedRef.current = false
      if (timerRef.current) clearInterval(timerRef.current)
      streamRef.current?.getTracks().forEach((track) => track.stop())
    }
  }, [locale])

  useEffect(() => {
    return () => {
      if (localAudioUrl) URL.revokeObjectURL(localAudioUrl)
    }
  }, [localAudioUrl])

  const stopTracks = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
  }

  const submitPreview = async (
    body: FormData | string,
    isJson: boolean,
    audioPreviewUrl: string | null,
    usedSample: boolean,
  ) => {
    setProcessing(true)
    setError(null)
    try {
      const response = await fetch('/api/first-story/preview', {
        method: 'POST',
        headers: isJson ? { 'Content-Type': 'application/json' } : undefined,
        body,
      })
      const json = await response.json().catch(() => ({}))
      if (!response.ok) {
        setError(
          json?.error ||
            (zh
              ? '暂时无法生成故事预览，请重试或使用示例故事。'
              : 'Could not generate the story preview. Please try again or use a sample story.'),
        )
        return
      }
      if (!mountedRef.current) return
      setResult({
        transcript: json.transcript,
        title: json.title,
        summary: json.summary,
        comfortNote: json.comfortNote || '',
        followUpQuestions: Array.isArray(json.followUpQuestions) ? json.followUpQuestions : [],
        mode: json.mode === 'ai' ? 'ai' : 'fallback',
        audioUrl: audioPreviewUrl,
        usedSample,
      })
      trackFunnelEvent('first_story_generated', {
        locale,
        relation,
        mode: json.mode === 'ai' ? 'ai' : 'fallback',
        usedSample,
      })
    } catch {
      setError(
        zh
          ? '网络请求失败，请检查网络或先试试示例故事。'
          : 'Network error. Please retry or try a sample story.',
      )
    } finally {
      if (mountedRef.current) setProcessing(false)
    }
  }

  const handleStopRecording = () => {
    const recorder = mediaRecorderRef.current
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop()
    }
    setRecording(false)
    stopTracks()
  }

  const handleStartRecording = async () => {
    setError(null)
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError(
        zh
          ? '当前浏览器不支持直接录音，请改用「文字试写」或「一键示例故事」。'
          : 'Direct browser recording is unavailable here. Try typing a memory or using a sample story.',
      )
      setInputMode('text')
      return
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      streamRef.current = stream
      chunksRef.current = []
      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']
      const mimeType = preferredTypes.find((type) => MediaRecorder.isTypeSupported?.(type))
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream)
      mediaRecorderRef.current = recorder

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) chunksRef.current.push(event.data)
      }

      recorder.onstop = () => {
        const finalType = recorder.mimeType || mimeType || 'audio/webm'
        const blob = new Blob(chunksRef.current, { type: finalType })
        if (blob.size === 0) {
          setError(zh ? '没有录到声音，请重试或改用示例故事。' : 'No audio was captured. Please retry or use a sample story.')
          return
        }
        const ext = finalType.includes('mp4') ? 'm4a' : 'webm'
        const url = URL.createObjectURL(blob)
        if (localAudioUrl) URL.revokeObjectURL(localAudioUrl)
        setLocalAudioUrl(url)

        const formData = new FormData()
        formData.append('audio', new File([blob], `first-story.${ext}`, { type: finalType }))
        formData.append('locale', locale)
        formData.append('relation', relation)
        formData.append('prompt', activePrompt)
        void submitPreview(formData, false, url, false)
      }

      recorder.start()
      setRecording(true)
      setElapsedSec(0)
      trackFunnelEvent('first_story_recording_started', { locale, relation })

      timerRef.current = setInterval(() => {
        setElapsedSec((prev) => {
          const next = prev + 1
          if (next >= MAX_SECONDS) {
            handleStopRecording()
            return MAX_SECONDS
          }
          return next
        })
      }, 1000)
    } catch {
      stopTracks()
      setError(
        zh
          ? '无法打开麦克风，请在浏览器允许权限，或直接点击下方「示例故事」。'
          : 'Microphone access was denied. You can allow mic access or click a sample story below.',
      )
    }
  }

  const handleUseSample = (sampleId: string) => {
    trackFunnelEvent('first_story_sample_used', { locale, sampleId })
    void submitPreview(
      JSON.stringify({ mode: 'sample', sampleId, locale, relation }),
      true,
      null,
      true,
    )
  }

  const handleSubmitText = (event: React.FormEvent) => {
    event.preventDefault()
    const clean = typedText.trim()
    if (clean.length < 10) {
      setError(zh ? '请至少输入 10 个字的故事片段。' : 'Please enter at least 10 characters.')
      return
    }
    void submitPreview(
      JSON.stringify({ mode: 'text', transcript: clean, prompt: activePrompt, locale, relation }),
      true,
      null,
      false,
    )
  }

  const formatOutputText = (story: GeneratedPreview) => {
    const lines = [
      story.title,
      '',
      story.summary,
      '',
      zh ? '—— 原始转录 ——' : '— Transcript —',
      story.transcript,
    ]
    if (story.followUpQuestions.length > 0) {
      lines.push('', zh ? '—— 推荐追问 ——' : '— Follow-up questions —')
      story.followUpQuestions.forEach((q, idx) => lines.push(`${idx + 1}. ${q}`))
    }
    return lines.join('\n')
  }

  const handleCopy = async () => {
    if (!result) return
    try {
      await navigator.clipboard.writeText(formatOutputText(result))
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setError(zh ? '复制失败，请手动选中文本复制。' : 'Copy failed; please select the text manually.')
    }
  }

  const handleDownload = () => {
    if (!result) return
    const blob = new Blob([formatOutputText(result)], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `saga-first-story.txt`
    link.click()
    URL.revokeObjectURL(url)
  }

  const handleFollowUpClick = (question: string) => {
    setCustomPrompt(question)
    setResult(null)
    setTypedText('')
    setElapsedSec(0)
    setError(null)
    trackFunnelEvent('second_story_started', { locale, relation, source: 'first_story_followup' })
  }

  const formatTimer = (sec: number) => `0:${String(sec).padStart(2, '0')}`

  return (
    <div className="min-h-screen bg-[#F8F5EE] text-stone-900">
      <header className="border-b border-stone-200 bg-white/90 backdrop-blur-sm">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-6 py-4">
          <Link href={`/${locale}`} className="inline-flex items-center gap-2 text-sm font-medium text-stone-700 hover:text-[#2D5A3D]">
            <ArrowLeft className="h-4 w-4" />
            {zh ? '返回首页' : 'Back home'}
          </Link>
          <div className="flex items-center gap-2 font-bold text-[#2D5A3D]">
            <BookOpen className="h-5 w-5" />
            <span>{zh ? 'Saga 60 秒首故事体验' : 'Saga 60-Second Story'}</span>
          </div>
          <Link href={`/${locale}/auth/signin`} className="text-sm font-medium text-stone-700 hover:text-[#2D5A3D]">
            {zh ? '登录' : 'Sign in'}
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-6 py-10 space-y-8">
        <div className="text-center space-y-3">
          <p className="text-xs uppercase tracking-[0.25em] text-[#2D5A3D] font-semibold">
            {zh ? '无需登录 · 无需付费 · 10 分钟拿到第一份成果' : 'No login · No purchase · Real output in minutes'}
          </p>
          <h1 className="text-3xl sm:text-4xl font-bold text-[#2D5A3D]">
            {zh ? '先体验一次完整的家族故事整理' : 'Hear & Read Your First Family Story'}
          </h1>
          <p className="text-stone-600 max-w-2xl mx-auto">
            {zh
              ? '选一位家人、看一个具体问题，录 60 秒或直接点示例故事，立刻看到转录、标题、摘要和下一轮追问。'
              : 'Pick a family member, read one gentle question, and record 60 seconds—or try a labeled sample—to get a transcript, title, summary, and follow-up questions.'}
          </p>
        </div>

        {/* Step 1: Choose storyteller & starter question */}
        <Card className="p-6 space-y-5 border-stone-200 bg-white shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-stone-900">
              {zh ? '1. 你想先记录谁的故事？' : '1. Who would you like to capture first?'}
            </h2>
          </div>
          <div className="flex flex-wrap gap-2">
            {STORYTELLER_RELATIONS.map((option) => {
              const selected = option.id === relation
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => {
                    setRelation(option.id)
                    setPromptIndex(0)
                    setCustomPrompt(null)
                  }}
                  className={`rounded-full border px-4 py-2 text-sm font-medium transition-colors ${
                    selected
                      ? 'border-[#2D5A3D] bg-[#2D5A3D] text-white'
                      : 'border-stone-300 bg-white text-stone-700 hover:border-[#2D5A3D]'
                  }`}
                >
                  {option.label[langKey]}
                </button>
              )
            })}
          </div>

          <div className="rounded-xl bg-[#F5F1E8] p-5 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#2D5A3D]">
              {customPrompt
                ? zh ? '已选追问' : 'Selected follow-up question'
                : zh ? '今天只需回答这一题' : 'Starter question'}
            </p>
            <p className="text-lg sm:text-xl font-medium text-stone-900 leading-relaxed">
              {activePrompt}
            </p>
            <button
              type="button"
              onClick={() => {
                setCustomPrompt(null)
                setPromptIndex((prev) => prev + 1)
              }}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[#2D5A3D] hover:underline"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {zh ? '换一个问题' : 'Another question'}
            </button>
          </div>
        </Card>

        {/* Step 2: Record, type, or use sample */}
        {!result && (
          <Card className="p-6 space-y-6 border-stone-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-semibold text-stone-900">
                {zh ? '2. 录 60 秒语音，或直接试一段示例' : '2. Record 60 seconds, type, or try a sample'}
              </h2>
              <div className="flex rounded-lg border border-stone-200 p-1 text-xs font-medium">
                <button
                  type="button"
                  onClick={() => setInputMode('voice')}
                  className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 ${
                    inputMode === 'voice' ? 'bg-[#2D5A3D] text-white' : 'text-stone-600'
                  }`}
                >
                  <Mic className="h-3.5 w-3.5" />
                  {zh ? '语音' : 'Voice'}
                </button>
                <button
                  type="button"
                  onClick={() => setInputMode('text')}
                  className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 ${
                    inputMode === 'text' ? 'bg-[#2D5A3D] text-white' : 'text-stone-600'
                  }`}
                >
                  <Type className="h-3.5 w-3.5" />
                  {zh ? '文字' : 'Type'}
                </button>
              </div>
            </div>

            {inputMode === 'voice' ? (
              <div className="rounded-xl border border-dashed border-stone-300 bg-stone-50 p-6 text-center space-y-4">
                <div className="text-3xl font-mono font-semibold text-[#2D5A3D]">
                  {formatTimer(elapsedSec)} <span className="text-base text-stone-400">/ 1:00</span>
                </div>
                {recording ? (
                  <Button
                    type="button"
                    size="lg"
                    onClick={handleStopRecording}
                    className="bg-red-600 hover:bg-red-700 text-white rounded-xl px-8"
                  >
                    <Square className="mr-2 h-4 w-4 fill-current" />
                    {zh ? '停止并生成故事' : 'Stop & Generate Story'}
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="lg"
                    disabled={processing}
                    onClick={() => void handleStartRecording()}
                    className="bg-[#2D5A3D] hover:bg-[#234730] text-white rounded-xl px-8"
                  >
                    <Mic className="mr-2 h-5 w-5" />
                    {zh ? '开始录制 60 秒' : 'Start 60-Second Recording'}
                  </Button>
                )}
                <p className="text-xs text-stone-500">
                  {zh
                    ? '音频仅用于本次即时预览整理，不会在未登录前公开或永久入库。'
                    : 'Your preview clip is only processed for this instant result and is not stored in a public archive.'}
                </p>
              </div>
            ) : (
              <form onSubmit={handleSubmitText} className="space-y-3">
                <textarea
                  rows={4}
                  maxLength={2000}
                  value={typedText}
                  onChange={(e) => setTypedText(e.target.value)}
                  placeholder={
                    zh
                      ? '写下 2–3 句父母的故事，我们立即帮你整理成标题、摘要和后续追问…'
                      : 'Write 2–3 sentences about a family memory to preview the title, summary, and follow-ups…'
                  }
                  className="w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-sm focus:border-[#2D5A3D] focus:outline-none focus:ring-2 focus:ring-[#2D5A3D]/20"
                />
                <Button
                  type="submit"
                  disabled={processing}
                  className="bg-[#2D5A3D] hover:bg-[#234730] text-white rounded-xl"
                >
                  <Sparkles className="mr-2 h-4 w-4" />
                  {zh ? '生成整理结果' : 'Generate Story Result'}
                </Button>
              </form>
            )}

            <div className="border-t border-stone-200 pt-5 space-y-3">
              <p className="text-sm font-medium text-stone-700">
                {zh ? '不想开麦克风？一键体验示例音频故事：' : 'No mic handy? Preview a labeled sample story:'}
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                {FIRST_STORY_SAMPLES.map((sample) => (
                  <button
                    key={sample.id}
                    type="button"
                    disabled={processing || recording}
                    onClick={() => handleUseSample(sample.id)}
                    className="rounded-xl border border-stone-200 bg-[#F8F5EE] p-4 text-left text-sm font-medium text-stone-800 transition hover:border-[#2D5A3D] hover:bg-[#F1ECE0] disabled:opacity-50"
                  >
                    {sample.label[langKey]}
                  </button>
                ))}
              </div>
            </div>

            {processing && (
              <div role="status" className="flex items-center justify-center gap-2 rounded-xl bg-emerald-50 p-4 text-sm font-medium text-emerald-900">
                <Loader2 className="h-4 w-4 animate-spin" />
                {zh ? '正在转录并整理标题、摘要和追问…' : 'Transcribing and organizing your story preview…'}
              </div>
            )}

            {error && (
              <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
                {error}
              </p>
            )}
          </Card>
        )}

        {/* Step 3: Real output card + Follow-ups + Pilot form */}
        {result && (
          <div className="space-y-6">
            <Card className="p-6 sm:p-8 space-y-5 border-[#2D5A3D]/25 bg-white shadow-md">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#2D5A3D]">
                    {result.usedSample
                      ? zh ? '示例故事整理结果' : 'Sample story preview'
                      : zh ? '你的首段故事结果' : 'Your first story result'}
                    {' · '}
                    {result.mode === 'ai'
                      ? zh ? 'AI 实时生成' : 'AI generated'
                      : zh ? '内置模板整理' : 'Structured template'}
                  </p>
                  <h2 className="text-2xl sm:text-3xl font-bold text-stone-900">{result.title}</h2>
                </div>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => void handleCopy()}>
                    <Copy className="mr-1.5 h-4 w-4" />
                    {copied ? (zh ? '已复制' : 'Copied') : (zh ? '复制文字' : 'Copy')}
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={handleDownload}>
                    <Download className="mr-1.5 h-4 w-4" />
                    {zh ? '下载 .txt' : 'Download .txt'}
                  </Button>
                </div>
              </div>

              {result.audioUrl && (
                <audio controls src={result.audioUrl} className="w-full" />
              )}

              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-stone-700">{zh ? '整理摘要' : 'Summary'}</h3>
                <p className="text-base leading-relaxed text-stone-800">{result.summary}</p>
              </div>

              {result.comfortNote && (
                <div className="rounded-xl bg-[#F5F1E8] p-4 text-sm leading-relaxed text-stone-700">
                  {result.comfortNote}
                </div>
              )}

              <div className="space-y-2 border-t border-stone-200 pt-4">
                <h3 className="text-sm font-semibold text-stone-700">{zh ? '原始转录' : 'Transcript'}</h3>
                <p className="text-sm leading-relaxed text-stone-600 whitespace-pre-wrap">{result.transcript}</p>
              </div>

              {result.followUpQuestions.length > 0 && (
                <div className="space-y-3 border-t border-stone-200 pt-4">
                  <h3 className="text-sm font-semibold text-[#2D5A3D]">
                    {zh ? '点击任意追问，立刻录第二段故事：' : 'Click a follow-up to record a second story:'}
                  </h3>
                  <div className="space-y-2">
                    {result.followUpQuestions.map((question) => (
                      <button
                        key={question}
                        type="button"
                        onClick={() => handleFollowUpClick(question)}
                        className="w-full rounded-xl border border-stone-200 bg-stone-50 px-4 py-3 text-left text-sm text-stone-800 transition hover:border-[#2D5A3D] hover:bg-[#F5F1E8]"
                      >
                        {question}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setResult(null)
                    setError(null)
                  }}
                >
                  {zh ? '再试一次' : 'Try another recording'}
                </Button>
              </div>
            </Card>

            {/* Step 4: Low-friction pilot signup after seeing value */}
            <Card className="p-6 sm:p-8 space-y-4 border-stone-200 bg-white shadow-sm">
              <div className="space-y-1">
                <h3 className="text-xl font-bold text-[#2D5A3D]">
                  {zh ? '觉得这种效果适合父母？' : 'Like how this turned out?'}
                </h3>
                <p className="text-sm text-stone-600">
                  {zh
                    ? '留下邮箱加入首批 10 个免费试点家庭。我们会在 48 小时内联系你，协助完成父母的正式第一次访谈。'
                    : 'Leave your email for our free 10-family pilot. We will reach out within 48 hours to help run your parent’s first interview.'}
                </p>
              </div>
              <PilotWaitlistForm
                source="first_story_completed"
                defaultRelation={relation === 'self' ? 'mom' : relation}
                compact
              />
              <p className="text-xs text-stone-500">
                {zh ? '已经收到试点邀请？' : 'Already invited to the pilot?'}{' '}
                <Link href={`/${locale}/auth/signin`} className="font-medium text-[#2D5A3D] underline">
                  {zh ? '直接登录' : 'Sign in'}
                </Link>
              </p>
            </Card>
          </div>
        )}
      </main>
    </div>
  )
}
