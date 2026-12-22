/** @jest-environment jsdom */
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { StoryTtsControl } from '../StoryTtsControl'
import { readStoryTtsReadiness, synthesizeStoryTts } from '@/lib/story-tts-client'

jest.mock('@/lib/story-tts-client', () => ({
  readStoryTtsReadiness: jest.fn(),
  synthesizeStoryTts: jest.fn(),
}))

const mockRead = jest.mocked(readStoryTtsReadiness)
const mockSynthesize = jest.mocked(synthesizeStoryTts)

const readyConfig = {
  ready: true,
  provider: 'mistral',
  model: 'voxtral-mini-tts-3-1',
  region: 'eu',
  policyVersion: 'g2-tts-policy-v1',
  requiresConsent: true,
  supportsVoiceCloning: true,
  maxChars: 4000,
}

const originalCreateObjectURL = URL.createObjectURL
const originalRevokeObjectURL = URL.revokeObjectURL

beforeEach(() => {
  jest.clearAllMocks()
  mockRead.mockResolvedValue(readyConfig)
  mockSynthesize.mockResolvedValue({
    blob: new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/mpeg' }),
    contentType: 'audio/mpeg',
  })
  URL.createObjectURL = jest.fn(() => 'blob:story-narration-1')
  URL.revokeObjectURL = jest.fn()
})

afterAll(() => {
  URL.createObjectURL = originalCreateObjectURL
  URL.revokeObjectURL = originalRevokeObjectURL
})

it('renders Mistral EU metadata accurately, requires explicit consent, plays audio, and revokes blob URL on unmount', async () => {
  const { unmount } = render(
    <StoryTtsControl storyId="story-1" actorId="actor-1" locale="en" hasText />,
  )

  const link = await screen.findByRole('link', { name: 'Read the Mistral AI privacy policy' })
  expect(link).toHaveAttribute('href', 'https://legal.mistral.ai/terms/privacy-policy')
  expect(screen.getByText(/Audio will be processed in the European Union\./)).toBeInTheDocument()

  const button = screen.getByRole('button', { name: 'Generate narration audio' })
  expect(button).toBeDisabled()

  fireEvent.click(screen.getByRole('checkbox'))
  expect(button).toBeEnabled()
  fireEvent.click(button)

  await waitFor(() => expect(mockSynthesize).toHaveBeenCalledWith('story-1', {
    consent: true,
    policyVersion: 'g2-tts-policy-v1',
    voiceMode: 'preset',
    format: 'mp3',
    language: 'en',
  }))

  const audio = await screen.findByLabelText('Play generated narration audio')
  expect(audio).toHaveAttribute('src', 'blob:story-narration-1')
  unmount()
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:story-narration-1')
})

it('resets consent when switching to voice cloning and sends story_audio_clone mode in zh', async () => {
  render(
    <StoryTtsControl storyId="story-1" actorId="actor-1" locale="zh-CN" hasAudioSource hasText />,
  )

  const zhLink = await screen.findByRole('link', { name: '查看 Mistral AI 隐私政策' })
  expect(zhLink).toHaveAttribute('href', 'https://legal.mistral.ai/terms/privacy-policy')
  expect(screen.getByText(/语音将在欧盟处理。/)).toBeInTheDocument()

  const checkbox = screen.getByRole('checkbox')
  fireEvent.click(checkbox)
  expect(checkbox).toBeChecked()

  fireEvent.click(screen.getByRole('radio', { name: '使用本故事录音克隆长辈声音' }))
  expect(checkbox).not.toBeChecked()
  expect(screen.getByText(/零样本声音克隆与语音合成/)).toBeInTheDocument()

  fireEvent.click(checkbox)
  fireEvent.click(screen.getByRole('button', { name: '生成有声朗读' }))

  await waitFor(() => expect(mockSynthesize).toHaveBeenCalledWith('story-1', {
    consent: true,
    policyVersion: 'g2-tts-policy-v1',
    voiceMode: 'story_audio_clone',
    format: 'mp3',
    language: 'zh-CN',
  }))
})

it('disables voice cloning when the story has no audio source', async () => {
  render(
    <StoryTtsControl storyId="story-1" actorId="actor-1" locale="en" hasAudioSource={false} hasText />,
  )

  const cloneRadio = await screen.findByRole('radio', { name: "Clone voice from this story's recording" })
  expect(cloneRadio).toBeDisabled()
})

it('fails closed without a consent checkbox when readiness is false or provider is unknown', async () => {
  mockRead.mockResolvedValueOnce({ ...readyConfig, ready: false, policyVersion: null })
  const { unmount } = render(
    <StoryTtsControl storyId="story-1" actorId="actor-1" locale="en" hasText />,
  )
  await screen.findByText(/Audiobook narration is unavailable/)
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  unmount()

  mockRead.mockResolvedValueOnce({ ...readyConfig, provider: 'unknown-provider' })
  render(
    <StoryTtsControl storyId="story-1" actorId="actor-1" locale="zh-CN" hasText />,
  )
  await screen.findByText(/有声传记朗读暂未启用/)
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
})
