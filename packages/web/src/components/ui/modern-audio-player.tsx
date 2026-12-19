'use client'

import * as React from 'react'
import { cn } from '@/lib/utils'
import { Play, Pause, SkipBack, SkipForward, Volume2, Download } from 'lucide-react'
import { EnhancedButton } from './enhanced-button'

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5] as const

export function formatAudioTime(time: number): string {
  if (!Number.isFinite(time) || time < 0) return '0:00'
  const minutes = Math.floor(time / 60)
  const seconds = Math.floor(time % 60)
  return `${minutes}:${seconds.toString().padStart(2, '0')}`
}

/** Deterministic waveform heights so SSR and client renders never flicker or mismatch. */
export function generateWaveformBars(seed: string, count = 40): number[] {
  let hash = 2166136261
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  const bars: number[] = []
  for (let i = 0; i < count; i += 1) {
    hash ^= i + 0x9e3779b9
    hash = Math.imul(hash, 2246822507)
    const normalized = ((hash >>> 0) % 1000) / 1000
    const envelope = 0.45 + 0.55 * Math.sin(((i + 0.5) / count) * Math.PI)
    bars.push(Math.round(Math.max(20, Math.min(100, (24 + normalized * 76) * envelope))))
  }
  return bars
}

interface ModernAudioPlayerProps {
  src: string
  title?: string
  subtitle?: string
  className?: string
  showDownload?: boolean
  onDownload?: () => void
  onPrevSegment?: () => void
  onNextSegment?: () => void
}

export function ModernAudioPlayer({
  src,
  title,
  subtitle,
  className,
  showDownload = false,
  onDownload,
  onPrevSegment,
  onNextSegment,
}: ModernAudioPlayerProps) {
  const audioRef = React.useRef<HTMLAudioElement>(null)
  const [isPlaying, setIsPlaying] = React.useState(false)
  const [currentTime, setCurrentTime] = React.useState(0)
  const [duration, setDuration] = React.useState(0)
  const [volume, setVolume] = React.useState(1)
  const [speedIndex, setSpeedIndex] = React.useState(1)
  const [playbackError, setPlaybackError] = React.useState<string | null>(null)

  const playbackRate = SPEED_OPTIONS[speedIndex]
  const bars = React.useMemo(() => generateWaveformBars(src || 'saga-audio', 40), [src])

  React.useEffect(() => {
    setIsPlaying(false)
    setCurrentTime(0)
    setDuration(0)
    setPlaybackError(null)
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current.currentTime = 0
      audioRef.current.playbackRate = playbackRate
    }
  }, [src])

  React.useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate
    }
  }, [playbackRate])

  const togglePlayPause = async () => {
    const element = audioRef.current
    if (!element || !src) return
    setPlaybackError(null)
    if (!element.paused) {
      element.pause()
      return
    }
    try {
      await element.play()
    } catch {
      setIsPlaying(false)
      setPlaybackError('Audio could not be played. Check the recording and try again.')
    }
  }

  const handleTimeUpdate = () => {
    if (audioRef.current) {
      setCurrentTime(audioRef.current.currentTime)
    }
  }

  const handleLoadedMetadata = () => {
    if (audioRef.current && Number.isFinite(audioRef.current.duration)) {
      setDuration(audioRef.current.duration)
    }
  }

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const time = parseFloat(e.target.value)
    if (audioRef.current && Number.isFinite(time)) {
      audioRef.current.currentTime = time
      setCurrentTime(time)
    }
  }

  const handleBarSeek = (barIndex: number) => {
    if (!audioRef.current || duration <= 0) return
    const nextTime = (barIndex / bars.length) * duration
    audioRef.current.currentTime = nextTime
    setCurrentTime(nextTime)
  }

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const vol = parseFloat(e.target.value)
    setVolume(vol)
    if (audioRef.current) {
      audioRef.current.volume = vol
    }
  }

  const cyclePlaybackSpeed = () => {
    setSpeedIndex((prev) => (prev + 1) % SPEED_OPTIONS.length)
  }

  const handleDownload = () => {
    if (onDownload) {
      onDownload()
      return
    }
    if (!src) return
    const link = document.createElement('a')
    link.href = src
    link.download = ''
    link.target = '_blank'
    link.rel = 'noopener noreferrer'
    link.click()
  }

  const skipBackward = () => {
    if (onPrevSegment) {
      onPrevSegment()
      return
    }
    if (audioRef.current) {
      audioRef.current.currentTime = Math.max(0, audioRef.current.currentTime - 10)
    }
  }

  const skipForward = () => {
    if (onNextSegment) {
      onNextSegment()
      return
    }
    if (audioRef.current) {
      audioRef.current.currentTime = Math.min(duration || 0, audioRef.current.currentTime + 10)
    }
  }

  const progressRatio = duration > 0 ? currentTime / duration : 0

  return (
    <div className={cn('bg-gradient-to-br from-primary/5 to-secondary/5 rounded-2xl p-6 border border-primary/10', className)}>
      <audio
        ref={audioRef}
        src={src || undefined}
        onTimeUpdate={handleTimeUpdate}
        onLoadedMetadata={handleLoadedMetadata}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => setIsPlaying(false)}
        onError={() => {
          setIsPlaying(false)
          if (src) setPlaybackError('Audio is currently unavailable.')
        }}
      />

      {/* Header */}
      {(title || subtitle) && (
        <div className="mb-4">
          {title && <h3 className="font-semibold text-lg text-foreground mb-1">{title}</h3>}
          {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
        </div>
      )}

      {/* Deterministic Interactive Waveform */}
      <div className="mb-5">
        <div className="flex items-center justify-center h-16 bg-primary/10 rounded-lg mb-2 px-3">
          <div className="flex items-end space-x-1 h-9 w-full justify-center">
            {bars.map((height, i) => (
              <button
                key={i}
                type="button"
                tabIndex={-1}
                aria-hidden="true"
                disabled={duration <= 0}
                onClick={() => handleBarSeek(i)}
                className={cn(
                  'w-1.5 rounded-full transition-colors duration-150 disabled:cursor-default',
                  i < progressRatio * bars.length ? 'bg-primary' : 'bg-primary/25 hover:bg-primary/50',
                )}
                style={{ height: `${height}%` }}
              />
            ))}
          </div>
        </div>

        {/* Progress Bar */}
        <div className="flex items-center space-x-3">
          <span className="text-xs text-muted-foreground font-mono w-10">
            {formatAudioTime(currentTime)}
          </span>
          <input
            type="range"
            aria-label="Audio progress"
            min="0"
            max={duration || 0}
            step="0.1"
            value={currentTime}
            disabled={duration <= 0}
            onChange={handleSeek}
            className="flex-1 h-2 bg-primary/20 rounded-lg appearance-none cursor-pointer slider disabled:opacity-50"
          />
          <span className="text-xs text-muted-foreground font-mono w-10 text-right">
            {formatAudioTime(duration)}
          </span>
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center space-x-2">
          <EnhancedButton
            variant="ghost"
            size="icon"
            aria-label={onPrevSegment ? 'Previous segment' : 'Skip back 10 seconds'}
            onClick={skipBackward}
            className="h-10 w-10 rounded-full hover:bg-primary/10"
          >
            <SkipBack className="h-4 w-4" />
          </EnhancedButton>

          <EnhancedButton
            variant="default"
            size="icon"
            disabled={!src}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            onClick={() => { void togglePlayPause() }}
            className="h-12 w-12 rounded-full shadow-lg hover:shadow-xl"
          >
            {isPlaying ? (
              <Pause className="h-5 w-5" />
            ) : (
              <Play className="h-5 w-5 ml-0.5" />
            )}
          </EnhancedButton>

          <EnhancedButton
            variant="ghost"
            size="icon"
            aria-label={onNextSegment ? 'Next segment' : 'Skip forward 10 seconds'}
            onClick={skipForward}
            className="h-10 w-10 rounded-full hover:bg-primary/10"
          >
            <SkipForward className="h-4 w-4" />
          </EnhancedButton>
        </div>

        <div className="flex items-center space-x-3">
          <button
            type="button"
            aria-label={`Playback speed ${playbackRate}x`}
            onClick={cyclePlaybackSpeed}
            className="min-h-[36px] rounded-full border border-primary/25 bg-white/80 px-2.5 text-xs font-semibold text-primary hover:bg-primary/10"
          >
            {playbackRate}×
          </button>

          {/* Volume Control */}
          <div className="flex items-center space-x-2">
            <Volume2 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            <input
              type="range"
              aria-label="Volume"
              min="0"
              max="1"
              step="0.1"
              value={volume}
              onChange={handleVolumeChange}
              className="w-20 h-2 bg-primary/20 rounded-lg appearance-none cursor-pointer slider"
            />
          </div>

          {/* Download Button */}
          {showDownload && (
            <EnhancedButton
              variant="ghost"
              size="icon"
              disabled={!src && !onDownload}
              aria-label="Download audio"
              onClick={handleDownload}
              className="h-10 w-10 rounded-full hover:bg-primary/10"
            >
              <Download className="h-4 w-4" />
            </EnhancedButton>
          )}
        </div>
      </div>

      {playbackError && (
        <p role="alert" className="mt-3 text-xs font-medium text-red-700">
          {playbackError}
        </p>
      )}

      <style jsx>{`
        .slider::-webkit-slider-thumb {
          appearance: none;
          height: 16px;
          width: 16px;
          border-radius: 50%;
          background: var(--primary);
          cursor: pointer;
          box-shadow: 0 2px 4px rgba(0, 0, 0, 0.2);
        }

        .slider::-moz-range-thumb {
          height: 16px;
          width: 16px;
          border-radius: 50%;
          background: var(--primary);
          cursor: pointer;
          border: none;
          box-shadow: 0 2px 4px rgba(0, 0, 0, 0.2);
        }
      `}</style>
    </div>
  )
}
