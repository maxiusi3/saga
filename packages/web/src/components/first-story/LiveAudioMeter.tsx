'use client'

import { useEffect, useState } from 'react'

const BAR_COUNT = 16
const RESTING_LEVELS = Array.from({ length: BAR_COUNT }, () => 14)

export interface LiveAudioMeterProps {
  stream: MediaStream | null
  active: boolean
  locale?: string
}

export function LiveAudioMeter({ stream, active, locale = 'en' }: LiveAudioMeterProps) {
  const zh = locale.toLowerCase().startsWith('zh')
  const [levels, setLevels] = useState<number[]>(RESTING_LEVELS)
  const [quietHint, setQuietHint] = useState(false)

  useEffect(() => {
    if (!active || !stream) {
      setLevels(RESTING_LEVELS)
      setQuietHint(false)
      return
    }

    const AudioCtx =
      typeof window !== 'undefined'
        ? window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        : undefined

    if (!AudioCtx) {
      setLevels(RESTING_LEVELS.map((_, i) => 22 + ((i * 17) % 30)))
      return
    }

    let frameId: number | null = null
    let audioContext: AudioContext | null = null
    let source: MediaStreamAudioSourceNode | null = null
    let quietSince = Date.now()
    let hasHeardVoice = false
    let cancelled = false

    try {
      audioContext = new AudioCtx()
      const analyser = audioContext.createAnalyser()
      analyser.fftSize = 64
      analyser.smoothingTimeConstant = 0.72
      source = audioContext.createMediaStreamSource(stream)
      source.connect(analyser)

      const bins = new Uint8Array(analyser.frequencyBinCount)

      const sample = () => {
        if (cancelled) return
        analyser.getByteFrequencyData(bins)
        let peak = 0
        const next: number[] = []
        for (let i = 0; i < BAR_COUNT; i += 1) {
          const binIndex = Math.min(bins.length - 1, Math.floor((i / BAR_COUNT) * Math.min(bins.length, 24)))
          const value = bins[binIndex] ?? 0
          if (value > peak) peak = value
          next.push(Math.max(12, Math.round((value / 255) * 100)))
        }
        setLevels(next)

        if (peak > 22) {
          hasHeardVoice = true
          quietSince = Date.now()
          setQuietHint(false)
        } else if (!hasHeardVoice && Date.now() - quietSince > 3500) {
          setQuietHint(true)
        }

        frameId = window.requestAnimationFrame(sample)
      }

      frameId = window.requestAnimationFrame(sample)
    } catch {
      setLevels(RESTING_LEVELS.map((_, i) => 22 + ((i * 17) % 30)))
    }

    return () => {
      cancelled = true
      if (frameId !== null && typeof window !== 'undefined') {
        window.cancelAnimationFrame(frameId)
      }
      try {
        source?.disconnect()
      } catch {
        // Ignore teardown errors when track already ended
      }
      if (audioContext && audioContext.state !== 'closed') {
        void audioContext.close().catch(() => {})
      }
    }
  }, [active, stream])

  if (!active) return null

  return (
    <div role="status" aria-live="polite" className="space-y-2">
      <div className="mx-auto flex h-12 max-w-xs items-center justify-center gap-1.5 rounded-full bg-sage-50 px-5 border border-sage-200">
        {levels.map((level, index) => (
          <span
            key={index}
            className={`w-1.5 rounded-full transition-[height] duration-75 ${
              level > 60 ? 'bg-amber-500' : 'bg-sage-600'
            }`}
            style={{ height: `${Math.max(14, Math.min(100, level))}%` }}
            aria-hidden="true"
          />
        ))}
      </div>
      <p className="text-xs font-medium text-sage-700">
        {quietHint
          ? zh
            ? '暂时没听到声音，可以检查麦克风或再靠近一点说话。'
            : 'We haven’t heard your voice yet — check your mic or speak a bit closer.'
          : zh
            ? '正在收音，像平时聊天一样自然讲述即可。'
            : 'Mic active — speak naturally, pauses are welcome.'}
      </p>
    </div>
  )
}
