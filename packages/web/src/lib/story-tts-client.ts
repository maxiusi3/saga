import { useAuthStore } from '@/stores/auth-store'
import { ReviewHttpError } from './story-review-client'

export interface StoryTtsReadiness {
  ready: boolean
  provider: string
  model: string
  region: string
  policyVersion: string | null
  requiresConsent: boolean
  supportsVoiceCloning: boolean
  maxChars: number
}

export interface StoryTtsRequestBody {
  consent: boolean
  policyVersion: string
  text?: string
  voiceMode: 'preset' | 'story_audio_clone'
  voiceId?: string
  format?: 'mp3' | 'wav' | 'opus'
  language?: string
}

async function getAuthHeaders(includeJsonContentType = false): Promise<Record<string, string>> {
  const actorId = useAuthStore.getState().user?.id
  const token = await useAuthStore.getState().getAccessToken()
  if (!token || !actorId || useAuthStore.getState().user?.id !== actorId) {
    throw new ReviewHttpError(401, 'tts_session_changed')
  }
  return {
    Authorization: `Bearer ${token}`,
    ...(includeJsonContentType ? { 'Content-Type': 'application/json' } : {}),
  }
}

export async function readStoryTtsReadiness(storyId: string): Promise<StoryTtsReadiness> {
  const headers = await getAuthHeaders(false)
  const response = await fetch(`/api/stories/${encodeURIComponent(storyId)}/tts`, {
    method: 'GET',
    cache: 'no-store',
    headers,
  })
  const value = await response.json()
  if (!response.ok) {
    throw new ReviewHttpError(response.status, typeof value?.code === 'string' ? value.code : 'tts_unavailable')
  }
  if (typeof value?.tts?.ready !== 'boolean') {
    throw new Error('Invalid TTS readiness')
  }
  return value.tts as StoryTtsReadiness
}

export async function synthesizeStoryTts(
  storyId: string,
  body: StoryTtsRequestBody,
): Promise<{ blob: Blob; contentType: string }> {
  const headers = await getAuthHeaders(true)
  const response = await fetch(`/api/stories/${encodeURIComponent(storyId)}/tts`, {
    method: 'POST',
    cache: 'no-store',
    headers,
    body: JSON.stringify(body),
  })
  if (!response.ok) {
    let code = 'tts_unavailable'
    try {
      const value = await response.json()
      if (typeof value?.code === 'string') code = value.code
    } catch {
      // Keep safe generic fallback code.
    }
    throw new ReviewHttpError(response.status, code)
  }
  return {
    blob: await response.blob(),
    contentType: response.headers.get('content-type') || 'audio/mpeg',
  }
}
