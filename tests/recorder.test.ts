import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { fixture } from '@open-wc/testing'
import {
  AudiodnRecorder,
  DEFAULT_RECORDER_BITRATE,
  DEFAULT_RECORDER_CODEC,
  mimeCandidatesForCodec,
  nextInlineLevel,
  resolveRecorderBitrate,
  resolveRecorderCodec,
} from '../src/recorder'

const mockSessionData = {
  ok: true,
  upload_session_id: 'up-sess-1',
  upload_session: { id: 'up-sess-1', upload_session_id: 'up-sess-1', expires_at: new Date(Date.now() + 3600_000).toISOString() },
  player_color: '#123456',
  expires_at: new Date(Date.now() + 3600_000).toISOString(),
}

const mockCreateUploadSessionWithTrack = vi.fn()
const mockGetUploadSession = vi.fn()
const mockGetTrackUploadUrl = vi.fn()
const mockSchedule = vi.fn()
const mockClear = vi.fn()

vi.mock('../src/lib/api', () => ({
  createUploadSessionWithTrack: (...args: unknown[]) => mockCreateUploadSessionWithTrack(...args),
  getUploadSession: (...args: unknown[]) => mockGetUploadSession(...args),
  getTrackUploadUrl: (...args: unknown[]) => mockGetTrackUploadUrl(...args),
}))

vi.mock('../src/lib/session', () => ({
  SessionExpiryTimer: vi.fn().mockImplementation(() => ({
    schedule: mockSchedule,
    clear: mockClear,
  })),
}))

class MockXHR {
  static instances: MockXHR[] = []
  status = 200
  upload: { onprogress: ((e: ProgressEvent) => void) | null } = { onprogress: null }
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  onabort: (() => void) | null = null
  open = vi.fn()
  send = vi.fn()
  abort = vi.fn(() => { this.onabort?.() })
  constructor () {
    MockXHR.instances.push(this)
  }
}

type MockMediaRecorderCtor = {
  instances: Array<{
    state: string
    mimeType: string
    audioBitsPerSecond?: number
    options?: { mimeType?: string; audioBitsPerSecond?: number }
    stop: () => void
    pause: () => void
    resume: () => void
  }>
  isTypeSupported: ReturnType<typeof vi.fn>
}

function getMockMediaRecorder (): MockMediaRecorderCtor {
  return (globalThis as unknown as { MockMediaRecorder: MockMediaRecorderCtor }).MockMediaRecorder
}

describe('AudiodnRecorder', () => {
  let element: AudiodnRecorder

  beforeEach(() => {
    mockCreateUploadSessionWithTrack.mockReset()
    mockGetUploadSession.mockReset()
    mockGetTrackUploadUrl.mockReset()
    mockSchedule.mockReset()
    mockClear.mockReset()
    MockXHR.instances = []
    getMockMediaRecorder().instances = []
    getMockMediaRecorder().isTypeSupported.mockReturnValue(true)
    vi.stubGlobal('XMLHttpRequest', MockXHR as unknown as typeof XMLHttpRequest)
    vi.mocked(navigator.mediaDevices.getUserMedia).mockResolvedValue({
      getTracks: () => [{ stop: vi.fn() }],
      getAudioTracks: () => [{ stop: vi.fn(), getSettings: () => ({}) }],
    } as unknown as MediaStream)
    vi.mocked(navigator.mediaDevices.enumerateDevices).mockResolvedValue([])
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  async function createRecorder (attrs: Record<string, string> = {}) {
    const el = document.createElement('audiodn-recorder')
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    element = await fixture(el) as unknown as AudiodnRecorder
    await element.updateComplete
    return element
  }

  async function notificationMessage (): Promise<string | undefined> {
    const notif = element.shadowRoot?.querySelector('audiodn-notification') as
      (HTMLElement & { updateComplete: Promise<unknown> }) | null
    await notif?.updateComplete
    return notif?.shadowRoot?.querySelector('.notification-message')?.textContent?.trim()
  }

  describe('Session loading', () => {
    it('accepts api-key without creating a session up front', async () => {
      await createRecorder({ 'api-key': 'key-1', 'collection-id': 'col-1' })

      expect(mockCreateUploadSessionWithTrack).not.toHaveBeenCalled()
      expect(mockGetUploadSession).not.toHaveBeenCalled()
      expect(element.error).toBeUndefined()
      expect(element.isLoading).toBe(false)
      expect(element.mode).toBe('idle')
    })

    it('fetches an existing session from upload-session-id', async () => {
      mockGetUploadSession.mockResolvedValue(structuredClone(mockSessionData))
      await createRecorder({ 'upload-session-id': 'up-sess-1' })

      expect(mockGetUploadSession).toHaveBeenCalledWith('up-sess-1', 'en')
      expect(element.sessionData?.upload_session_id).toBe('up-sess-1')
      expect(mockSchedule).toHaveBeenCalledTimes(1)
    })

    it('errors when neither api-key nor upload-session-id is provided', async () => {
      await createRecorder()
      expect(element.error).toBe('Either upload-session-id or api-key must be provided')
    })

    it('surfaces a session fetch failure and emits session-error', async () => {
      mockGetUploadSession.mockRejectedValue(new Error('Server said no'))
      const errorSpy = vi.fn()
      const el = document.createElement('audiodn-recorder')
      el.setAttribute('upload-session-id', 'up-sess-1')
      el.addEventListener('session-error', errorSpy)
      element = await fixture(el) as unknown as AudiodnRecorder
      await element.updateComplete

      expect(element.error).toBe('Server said no')
      expect(errorSpy).toHaveBeenCalled()
      expect(await notificationMessage()).toBe('Server said no')
    })
  })

  describe('Codec / bitrate / stereo attributes', () => {
    it('defaults codec=opus, bitrate=64, stereo=false', async () => {
      await createRecorder({ 'api-key': 'key-1', 'collection-id': 'col-1' })
      expect(element.codec).toBe(DEFAULT_RECORDER_CODEC)
      expect(element.bitrate).toBe(DEFAULT_RECORDER_BITRATE)
      expect(element.stereo).toBe(false)
    })

    it('falls back unknown codec to opus', () => {
      expect(resolveRecorderCodec('mp3')).toBe('opus')
      expect(resolveRecorderCodec('ogg')).toBe('opus')
      expect(resolveRecorderCodec('aac')).toBe('aac')
      expect(resolveRecorderCodec('OPUS')).toBe('opus')
    })

    it('falls back invalid bitrate to 64', () => {
      expect(resolveRecorderBitrate(7)).toBe(64)
      expect(resolveRecorderBitrate(321)).toBe(64)
      expect(resolveRecorderBitrate('nope')).toBe(64)
      expect(resolveRecorderBitrate(128)).toBe(128)
    })

    it('inline level meter attacks instantly and decays smoothly', () => {
      // Louder input is shown at once.
      expect(nextInlineLevel(0.2, 0.9)).toBeCloseTo(0.9)
      // Quieter input falls gradually instead of snapping to silence.
      const decayed = nextInlineLevel(0.9, 0.1)
      expect(decayed).toBeGreaterThan(0.1)
      expect(decayed).toBeLessThan(0.9)
      // Amplitudes are clamped to the 0..1 display range.
      expect(nextInlineLevel(0, 5)).toBe(1)
      expect(nextInlineLevel(0, -1)).toBe(0)
    })

    it('prefers opus MIME candidates before the global list', () => {
      const candidates = mimeCandidatesForCodec('opus')
      expect(candidates[0]).toBe('audio/webm;codecs=opus')
      expect(candidates[1]).toBe('audio/ogg;codecs=opus')
    })

    it('prefers aac MIME candidates (mp4) first', () => {
      const candidates = mimeCandidatesForCodec('aac')
      expect(candidates[0]).toBe('audio/mp4')
      expect(candidates[1]).toBe('audio/mp4;codecs=mp4a.40.2')
    })

    it('uses aac MIME when codec=aac and only mp4 is supported', async () => {
      getMockMediaRecorder().isTypeSupported.mockImplementation((mime: string) =>
        mime.startsWith('audio/mp4'),
      )
      await createRecorder({
        'api-key': 'key-1',
        'collection-id': 'col-1',
        codec: 'aac',
        bitrate: '96',
      })
      await element.startRecording()
      const rec = getMockMediaRecorder().instances[0]
      expect(rec?.options?.mimeType).toMatch(/^audio\/mp4/)
      expect(rec?.options?.audioBitsPerSecond).toBe(96_000)
    })

    it('requests stereo channelCount when stereo is set', async () => {
      await createRecorder({
        'api-key': 'key-1',
        'collection-id': 'col-1',
        stereo: '',
      })
      expect(element.stereo).toBe(true)
      await element.startRecording()
      expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledWith({
        audio: { channelCount: { ideal: 2 } },
      })
    })

    it('retries MediaRecorder without bitrate when constructor rejects bitrate', async () => {
      const Original = getMockMediaRecorder()
      let attempt = 0
      class ThrowingMediaRecorder {
        static isTypeSupported = Original.isTypeSupported
        static instances = Original.instances
        state: 'inactive' | 'recording' | 'paused' = 'inactive'
        mimeType: string
        options?: { mimeType?: string; audioBitsPerSecond?: number }
        ondataavailable: ((e: { data: Blob }) => void) | null = null
        onstop: (() => void) | null = null

        constructor (
          _stream: MediaStream,
          opts?: { mimeType?: string; audioBitsPerSecond?: number },
        ) {
          attempt += 1
          if (opts?.audioBitsPerSecond != null) {
            throw new Error('bitrate unsupported')
          }
          this.mimeType = opts?.mimeType || 'audio/webm;codecs=opus'
          this.options = opts
          Original.instances.push(this)
        }

        start () { this.state = 'recording' }
        pause () { this.state = 'paused' }
        resume () { this.state = 'recording' }
        stop () {
          this.state = 'inactive'
          this.onstop?.()
        }
      }
      vi.stubGlobal('MediaRecorder', ThrowingMediaRecorder)

      await createRecorder({ 'api-key': 'key-1', 'collection-id': 'col-1', bitrate: '64' })
      await element.startRecording()
      expect(attempt).toBeGreaterThanOrEqual(2)
      expect(Original.instances).toHaveLength(1)
      expect(Original.instances[0]?.options?.audioBitsPerSecond).toBeUndefined()
    })
  })

  describe('Recording', () => {
    beforeEach(async () => {
      await createRecorder({ 'api-key': 'key-1', 'collection-id': 'col-1' })
    })

    it('starts recording on mic click (toggle mode)', async () => {
      const startedSpy = vi.fn()
      element.addEventListener('recording-started', startedSpy)

      await element.startRecording()
      await element.updateComplete

      expect(element.mode).toBe('recording')
      expect(startedSpy).toHaveBeenCalled()
      expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledWith({
        audio: { channelCount: { ideal: 1 } },
      })
      expect(getMockMediaRecorder().instances).toHaveLength(1)
    })

    it('enters a countdown (not immediate recording) on mic click', async () => {
      element.handleMicClick()
      await element.updateComplete
      await Promise.resolve()
      await element.updateComplete

      expect(element.mode).toBe('countdown')
      expect(element.countdownValue).toBe(3)
      // The recorder is acquired ahead of time so it's ready the instant the
      // countdown ends, but it must not have actually started recording yet.
      expect(getMockMediaRecorder().instances[0]?.state).not.toBe('recording')
      expect(element.shadowRoot?.querySelector('.recorder-countdown-number')?.textContent?.trim()).toBe('3')
    })

    it('counts down 3-2-1 then starts recording automatically', async () => {
      vi.useFakeTimers()
      try {
        const startedSpy = vi.fn()
        element.addEventListener('recording-started', startedSpy)

        await element.startCountdown()
        await element.updateComplete
        expect(element.mode).toBe('countdown')
        expect(element.countdownValue).toBe(3)

        await vi.advanceTimersByTimeAsync(500)
        expect(element.countdownValue).toBe(2)
        expect(element.mode).toBe('countdown')

        await vi.advanceTimersByTimeAsync(500)
        expect(element.countdownValue).toBe(1)
        expect(element.mode).toBe('countdown')

        await vi.advanceTimersByTimeAsync(500)
        expect(element.mode).toBe('recording')
        expect(startedSpy).toHaveBeenCalledTimes(1)
      } finally {
        vi.useRealTimers()
      }
    })

    it('cancels the countdown and releases the mic on a second click', async () => {
      vi.useFakeTimers()
      try {
        const stopTrack = vi.fn()
        vi.mocked(navigator.mediaDevices.getUserMedia).mockResolvedValue({
          getTracks: () => [{ stop: stopTrack }],
          getAudioTracks: () => [{ stop: stopTrack, getSettings: () => ({}) }],
        } as unknown as MediaStream)
        const discardedSpy = vi.fn()
        element.addEventListener('recording-discarded', discardedSpy)

        await element.startCountdown()
        await element.updateComplete
        expect(element.mode).toBe('countdown')

        element.handleMicClick()
        await element.updateComplete

        expect(element.mode).toBe('idle')
        expect(element.countdownValue).toBe(0)
        expect(stopTrack).toHaveBeenCalled()
        expect(discardedSpy).toHaveBeenCalledTimes(1)

        // No lingering timer should flip it back into recording.
        await vi.advanceTimersByTimeAsync(5000)
        expect(element.mode).toBe('idle')
        expect(getMockMediaRecorder().instances[0]?.state).not.toBe('recording')
      } finally {
        vi.useRealTimers()
      }
    })

    it('honors a custom countdown attribute length', async () => {
      vi.useFakeTimers()
      try {
        element.countdown = 2
        const startedSpy = vi.fn()
        element.addEventListener('recording-started', startedSpy)

        await element.startCountdown()
        await element.updateComplete
        expect(element.mode).toBe('countdown')
        expect(element.countdownValue).toBe(2)

        await vi.advanceTimersByTimeAsync(500)
        expect(element.countdownValue).toBe(1)

        await vi.advanceTimersByTimeAsync(500)
        expect(element.mode).toBe('recording')
        expect(startedSpy).toHaveBeenCalledTimes(1)
      } finally {
        vi.useRealTimers()
      }
    })

    it('skips the countdown when countdown="0"', async () => {
      element.countdown = 0
      const startedSpy = vi.fn()
      element.addEventListener('recording-started', startedSpy)

      await element.startCountdown()
      await element.updateComplete

      expect(element.mode).toBe('recording')
      expect(startedSpy).toHaveBeenCalledTimes(1)
      expect(element.shadowRoot?.querySelector('.recorder-countdown-number')).to.not.exist
    })

    it('clamps countdown to a safe range', () => {
      element.countdown = -5
      expect(element.effectiveCountdown()).toBe(3)
      element.countdown = 99
      expect(element.effectiveCountdown()).toBe(10)
      element.countdown = 1.9
      expect(element.effectiveCountdown()).toBe(1)
    })

    it('stops recording when the main button is clicked again', async () => {
      await element.startRecording()
      await element.updateComplete
      expect(element.mode).toBe('recording')
      expect(element.shadowRoot?.querySelector('.recorder-mic-button.is-recording')).to.exist

      element.handleMicClick()
      await element.updateComplete
      await Promise.resolve()
      await element.updateComplete

      expect(element.mode).toBe('preview')
    })

    it('stops recording and enters preview', async () => {
      const stoppedSpy = vi.fn()
      element.addEventListener('recording-stopped', stoppedSpy)

      await element.startRecording()
      element.stopRecording()
      await element.updateComplete
      // allow computeLevels microtasks
      await Promise.resolve()
      await element.updateComplete

      expect(element.mode).toBe('preview')
      expect(stoppedSpy).toHaveBeenCalled()
      expect(element.shadowRoot?.querySelector('.recorder-wave-box')).to.exist
    })

    it('pauses and resumes recording', async () => {
      await element.startRecording()
      element.pauseRecording()
      expect(element.isPaused).toBe(true)
      expect(getMockMediaRecorder().instances[0]!.state).toBe('paused')

      element.resumeRecording()
      expect(element.isPaused).toBe(false)
      expect(getMockMediaRecorder().instances[0]!.state).toBe('recording')
    })

    it('discards a recording and returns to idle', async () => {
      const discardSpy = vi.fn()
      element.addEventListener('recording-discarded', discardSpy)

      await element.startRecording()
      element.stopRecording()
      await element.updateComplete

      element.discardRecording()
      await element.updateComplete

      expect(element.mode).toBe('idle')
      expect(discardSpy).toHaveBeenCalled()
    })

    it('advances preview progress when media duration is Infinity', async () => {
      await element.startRecording()
      // Seed a known recorded duration before stop so effectiveDuration has a fallback.
      element.elapsedSeconds = 4
      element.stopRecording()
      await element.updateComplete
      await Promise.resolve()
      await element.updateComplete

      expect(element.mode).toBe('preview')
      expect(element.durationSeconds).toBeGreaterThan(0)

      // Simulate WebM: HTMLAudioElement.duration is Infinity while currentTime advances.
      const audio = (element as unknown as { _previewAudio: HTMLAudioElement | null })._previewAudio
      expect(audio).toBeTruthy()
      Object.defineProperty(audio!, 'duration', { configurable: true, get: () => Infinity })
      Object.defineProperty(audio!, 'currentTime', { configurable: true, writable: true, value: 2 })

      ;(element as unknown as { onPreviewTimeUpdate: () => void }).onPreviewTimeUpdate()
      await element.updateComplete

      expect(element.previewProgress).toBeCloseTo(0.5, 5)
      expect(element.effectiveDuration()).toBeGreaterThan(0)
      expect(Number.isFinite(element.effectiveDuration())).toBe(true)
    })

    it('shows discard, play/pause, and confirm controls in preview', async () => {
      await element.startRecording()
      element.stopRecording()
      await element.updateComplete

      const controls = element.shadowRoot?.querySelectorAll('.recorder-preview .recorder-control-btn')
      expect(controls?.length).toBe(3)
      expect(element.shadowRoot?.querySelector('.recorder-wave-box')).to.exist
    })

    it('generates a UTC-based voice filename', () => {
      const name = element.generateFileName('audio/webm;codecs=opus')
      expect(name).toMatch(/^voice-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z\.webm$/)
    })

    it('formats timers as HH:MM:SS and MM:SS', () => {
      expect(element.formatHms(10)).toBe('00:00:10')
      expect(element.formatHms(3661)).toBe('01:01:01')
      expect(element.formatMmSs(32)).toBe('00:32')
      expect(element.formatMmSs(125)).toBe('02:05')
    })
  })

  describe('Upload flow (api-key)', () => {
    beforeEach(async () => {
      await createRecorder({ 'api-key': 'key-1', 'collection-id': 'col-1', 'accent-color': '#7c3aed' })
      await element.startRecording()
      element.stopRecording()
      await element.updateComplete
      await Promise.resolve()
    })

    it('creates session+track in one request and PUTs the blob', async () => {
      mockCreateUploadSessionWithTrack.mockResolvedValue({
        ...mockSessionData,
        track_id: 'track-1',
        track_upload: { upload_url: 'https://cdn.test/put', method: 'PUT' },
      })
      const uploadedSpy = vi.fn()
      element.addEventListener('file-uploaded', uploadedSpy)

      const sendPromise = element.sendRecording()
      await Promise.resolve()

      expect(mockCreateUploadSessionWithTrack).toHaveBeenCalledWith(
        'key-1',
        'col-1',
        expect.stringMatching(/^voice-/),
        { player_color: '#7c3aed' },
        'en'
      )

      const xhr = MockXHR.instances[0]
      expect(xhr).toBeDefined()
      expect(xhr!.open).toHaveBeenCalledWith('PUT', 'https://cdn.test/put')

      xhr!.status = 200
      xhr!.onload?.()
      await sendPromise
      await element.updateComplete

      expect(uploadedSpy).toHaveBeenCalled()
      const detail = uploadedSpy.mock.calls[0]![0].detail
      expect(detail.trackId).toBe('track-1')
      expect(detail.fileName).toMatch(/^voice-.*\.webm$/)
      expect(detail.blob).toBeInstanceOf(Blob)
      expect(element.mode).toBe('done')
    })

    it('hides the host with display:none when auto-hide is set', async () => {
      element.autoHide = true
      mockCreateUploadSessionWithTrack.mockResolvedValue({
        ...mockSessionData,
        track_id: 'track-1',
        track_upload: { upload_url: 'https://cdn.test/put', method: 'PUT' },
      })

      const sendPromise = element.sendRecording()
      await Promise.resolve()
      MockXHR.instances[0]!.status = 200
      MockXHR.instances[0]!.onload?.()
      await sendPromise
      await element.updateComplete

      expect(element.mode).toBe('done')
      expect(element.style.display).toBe('none')
    })

    it('does not hide the host when auto-hide is unset', async () => {
      mockCreateUploadSessionWithTrack.mockResolvedValue({
        ...mockSessionData,
        track_id: 'track-1',
        track_upload: { upload_url: 'https://cdn.test/put', method: 'PUT' },
      })

      const sendPromise = element.sendRecording()
      await Promise.resolve()
      MockXHR.instances[0]!.status = 200
      MockXHR.instances[0]!.onload?.()
      await sendPromise
      await element.updateComplete

      expect(element.mode).toBe('done')
      expect(element.style.display).not.toBe('none')
    })

    it('records progress and emits upload-progress', async () => {
      mockCreateUploadSessionWithTrack.mockResolvedValue({
        ...mockSessionData,
        track_id: 'track-1',
        track_upload: { upload_url: 'https://cdn.test/put' },
      })
      const progressSpy = vi.fn()
      element.addEventListener('upload-progress', progressSpy)

      const sendPromise = element.sendRecording()
      await Promise.resolve()

      MockXHR.instances[0]!.upload.onprogress?.(
        { lengthComputable: true, loaded: 40, total: 100 } as ProgressEvent
      )
      await element.updateComplete

      expect(element.uploadProgress).toBe(40)
      expect(progressSpy).toHaveBeenCalled()
      expect(element.shadowRoot?.querySelector('.recorder-upload-percent')?.textContent?.trim()).toBe('40%')
      expect(element.shadowRoot?.querySelector('.recorder-uploading .recorder-lower-slot')).to.exist
      expect(element.shadowRoot?.querySelector('.recorder-control-btn--cancel')).to.exist

      MockXHR.instances[0]!.status = 200
      MockXHR.instances[0]!.onload?.()
      await sendPromise
    })

    it('cancels an in-flight upload and returns to preview', async () => {
      mockCreateUploadSessionWithTrack.mockResolvedValue({
        ...mockSessionData,
        track_id: 'track-1',
        track_upload: { upload_url: 'https://cdn.test/put' },
      })

      const sendPromise = element.sendRecording()
      await Promise.resolve()
      expect(element.mode).toBe('uploading')

      element.cancelUpload()
      await sendPromise.catch(() => undefined)
      await element.updateComplete

      expect(element.mode).toBe('preview')
    })

    it('returns to preview and notifies on upload failure', async () => {
      mockCreateUploadSessionWithTrack.mockResolvedValue({
        ...mockSessionData,
        track_id: 'track-1',
        track_upload: { upload_url: 'https://cdn.test/put' },
      })

      const sendPromise = element.sendRecording()
      await Promise.resolve()

      MockXHR.instances[0]!.status = 500
      MockXHR.instances[0]!.onload?.()
      await sendPromise
      await element.updateComplete

      expect(element.mode).toBe('preview')
      expect(await notificationMessage()).toMatch(/Upload failed/)
    })
  })

  describe('Upload flow (upload-session-id)', () => {
    it('uses getTrackUploadUrl for a pre-created session', async () => {
      mockGetUploadSession.mockResolvedValue(structuredClone(mockSessionData))
      mockGetTrackUploadUrl.mockResolvedValue({
        ok: true,
        track_id: 'track-2',
        track_upload: { upload_url: 'https://cdn.test/put2' },
      })
      await createRecorder({ 'upload-session-id': 'up-sess-1' })

      await element.startRecording()
      element.stopRecording()
      await element.updateComplete
      await Promise.resolve()

      const sendPromise = element.sendRecording()
      await Promise.resolve()

      expect(mockGetTrackUploadUrl).toHaveBeenCalledWith(
        'up-sess-1',
        expect.stringMatching(/^voice-/),
        expect.any(Number),
        'en'
      )
      expect(mockCreateUploadSessionWithTrack).not.toHaveBeenCalled()

      MockXHR.instances[0]!.status = 204
      MockXHR.instances[0]!.onload?.()
      await sendPromise
      expect(element.mode).toBe('done')
    })
  })

  describe('Rendering', () => {
    it('renders the idle mic button once ready', async () => {
      await createRecorder({ 'api-key': 'key-1' })
      expect(element.shadowRoot?.querySelector('.recorder-mic-button')).to.exist
    })

    it('renders the error state with the message verbatim', async () => {
      await createRecorder()
      const text = element.shadowRoot?.querySelector('.recorder-error-text')
      expect(text?.textContent?.trim()).toBe('Either upload-session-id or api-key must be provided')
    })

    it('hides the mic device menu when only one audio input exists', async () => {
      vi.mocked(navigator.mediaDevices.enumerateDevices).mockResolvedValue([
        { deviceId: 'mic-1', kind: 'audioinput', label: 'Built-in Mic', groupId: 'g1' } as MediaDeviceInfo,
      ])
      await createRecorder({ 'api-key': 'key-1' })
      await element.refreshAudioInputs()
      await element.updateComplete
      expect(element.shadowRoot?.querySelector('.recorder-device')).to.not.exist
    })

    it('shows the mic device menu when multiple audio inputs exist', async () => {
      vi.mocked(navigator.mediaDevices.enumerateDevices).mockResolvedValue([
        { deviceId: 'mic-1', kind: 'audioinput', label: 'Built-in Mic', groupId: 'g1' } as MediaDeviceInfo,
        { deviceId: 'mic-2', kind: 'audioinput', label: 'USB Mic', groupId: 'g2' } as MediaDeviceInfo,
        { deviceId: 'spk-1', kind: 'audiooutput', label: 'Speakers', groupId: 'g3' } as MediaDeviceInfo,
      ])
      await createRecorder({ 'api-key': 'key-1' })
      await element.refreshAudioInputs()
      await element.updateComplete
      expect(element.shadowRoot?.querySelector('.recorder-device-button')).to.exist
      expect(element.shadowRoot?.querySelector('.recorder-device-menu')).to.not.exist

      element.toggleDeviceMenu()
      await element.updateComplete
      // Fixed positioning runs after updateComplete inside toggleDeviceMenu
      await Promise.resolve()
      const options = element.shadowRoot?.querySelectorAll('.recorder-device-option')
      expect(options?.length).toBe(2)
      expect(options?.[1].textContent).to.include('USB Mic')
    })

    it('selects a microphone and closes the menu', async () => {
      vi.mocked(navigator.mediaDevices.enumerateDevices).mockResolvedValue([
        { deviceId: 'mic-1', kind: 'audioinput', label: 'Built-in Mic', groupId: 'g1' } as MediaDeviceInfo,
        { deviceId: 'mic-2', kind: 'audioinput', label: 'USB Mic', groupId: 'g2' } as MediaDeviceInfo,
      ])
      await createRecorder({ 'api-key': 'key-1' })
      await element.refreshAudioInputs()
      await element.toggleDeviceMenu()
      await element.updateComplete

      element.selectAudioInput('mic-2')
      await element.updateComplete
      expect(element._selectedDeviceId).toBe('mic-2')
      expect(element._deviceMenuOpen).toBe(false)
    })

    it('passes the selected deviceId into getUserMedia', async () => {
      vi.mocked(navigator.mediaDevices.enumerateDevices).mockResolvedValue([
        { deviceId: 'mic-1', kind: 'audioinput', label: 'Built-in Mic', groupId: 'g1' } as MediaDeviceInfo,
        { deviceId: 'mic-2', kind: 'audioinput', label: 'USB Mic', groupId: 'g2' } as MediaDeviceInfo,
      ])
      await createRecorder({ 'api-key': 'key-1', countdown: '0' })
      await element.refreshAudioInputs()
      element.selectAudioInput('mic-2')
      await element.startRecording()
      expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledWith({
        audio: {
          channelCount: { ideal: 1 },
          deviceId: { exact: 'mic-2' },
        },
      })
    })

    it('persists and broadcasts the selected mic', async () => {
      await createRecorder({ 'api-key': 'key-1' })
      const spy = vi.fn()
      document.addEventListener('adn-inputchange', spy)

      element.selectAudioInput('mic-2')

      expect(sessionStorage.setItem).toHaveBeenCalledWith(
        'audioInputDeviceId',
        expect.stringContaining('mic-2')
      )
      expect(spy).toHaveBeenCalledWith(expect.objectContaining({
        detail: { origin: element, data: 'mic-2' },
      }))

      document.removeEventListener('adn-inputchange', spy)
    })

    it('adopts a mic change broadcast by another recorder', async () => {
      await createRecorder({ 'api-key': 'key-1' })
      vi.mocked(sessionStorage.getItem).mockReturnValue(JSON.stringify({ data: 'mic-2' }))

      document.dispatchEvent(new CustomEvent('adn-inputchange', {
        detail: { origin: {}, data: 'mic-2' },
      }))

      expect(element._selectedDeviceId).toBe('mic-2')
    })

    it('ignores its own mic change broadcast', async () => {
      await createRecorder({ 'api-key': 'key-1' })
      element._selectedDeviceId = 'mic-1'
      vi.mocked(sessionStorage.getItem).mockReturnValue(JSON.stringify({ data: 'mic-2' }))

      document.dispatchEvent(new CustomEvent('adn-inputchange', {
        detail: { origin: element, data: 'mic-2' },
      }))

      expect(element._selectedDeviceId).toBe('mic-1')
    })
  })

  describe('Inline variant', () => {
    it('always shows two buttons; source button is disabled with one input', async () => {
      await createRecorder({ 'api-key': 'key-1', variant: 'inline' })
      expect(element.isInline()).toBe(true)
      expect(element.shadowRoot?.querySelector('.recorder-inline-record')).to.exist
      // Regular panel layout should not be used.
      expect(element.shadowRoot?.querySelector('.recorder-mic-button')).to.not.exist
      // The source button is present (never hidden) but disabled with one input.
      const source = element.shadowRoot?.querySelector('.recorder-device-button') as HTMLButtonElement
      expect(source).to.exist
      expect(source.disabled).toBe(true)
    })

    it('enables the source menu button when multiple inputs exist', async () => {
      vi.mocked(navigator.mediaDevices.enumerateDevices).mockResolvedValue([
        { deviceId: 'mic-1', kind: 'audioinput', label: 'Built-in Mic', groupId: 'g1' } as MediaDeviceInfo,
        { deviceId: 'mic-2', kind: 'audioinput', label: 'USB Mic', groupId: 'g2' } as MediaDeviceInfo,
      ])
      await createRecorder({ 'api-key': 'key-1', variant: 'inline' })
      await element.refreshAudioInputs()
      await element.updateComplete
      const source = element.shadowRoot?.querySelector('.recorder-device-button') as HTMLButtonElement
      expect(source).to.exist
      expect(source.disabled).toBe(false)
    })

    it('applies the height parameter as the square button size', async () => {
      await createRecorder({ 'api-key': 'key-1', variant: 'inline', height: '72' })
      expect(element.inlineButtonSize()).toBe(72)
      // Published on the host so padding, gap, and buttons all scale together.
      expect(element.style.getPropertyValue('--_inline-size')).toBe('72px')
    })

    it('clamps a too-small height to a usable minimum', async () => {
      await createRecorder({ 'api-key': 'key-1', variant: 'inline', height: '4' })
      expect(element.inlineButtonSize()).toBe(24)
    })

    it('marks the record button as recording (border animation hook)', async () => {
      await createRecorder({ 'api-key': 'key-1', variant: 'inline' })
      await element.startRecording()
      await element.updateComplete
      expect(element.mode).toBe('recording')
      expect(element.shadowRoot?.querySelector('.recorder-inline-record.is-recording')).to.exist
    })

    it('publishes the live voice level for the recording ring while recording', async () => {
      await createRecorder({ 'api-key': 'key-1', variant: 'inline' })
      await element.startRecording()
      await element.updateComplete
      // The ring is driven live (not by the fixed pulse) when levels run.
      const ring = element.shadowRoot?.querySelector('.recorder-inline-ring')
      expect(ring?.classList.contains('is-live')).toBe(true)
      expect(element.style.getPropertyValue('--_inline-level')).not.toBe('')
      element.stopRecording()
      expect(element.style.getPropertyValue('--_inline-level')).toBe('0')
    })

    it('does not publish a live level in the panel variant', async () => {
      await createRecorder({ 'api-key': 'key-1' })
      await element.startRecording()
      await element.updateComplete
      expect(element.style.getPropertyValue('--_inline-level')).toBe('')
      element.stopRecording()
    })

    it('shows a confirm button and contextual menu in preview', async () => {
      await createRecorder({ 'api-key': 'key-1', variant: 'inline' })
      await element.startRecording()
      element.stopRecording()
      await element.updateComplete
      await Promise.resolve()
      await element.updateComplete

      expect(element.mode).toBe('preview')
      expect(element.shadowRoot?.querySelector('.recorder-inline-confirm')).to.exist
      const trigger = element.shadowRoot?.querySelector('.recorder-menu-trigger')
      expect(trigger).to.exist

      await element.toggleDeviceMenu()
      await element.updateComplete
      await Promise.resolve()
      const items = element.shadowRoot?.querySelectorAll('.recorder-menu-item')
      expect(items?.length).toBe(2)
      expect(items?.[0].textContent).to.include('Preview')
      expect(items?.[1].textContent).to.include('Delete')
    })

    it('does not render the notification banner (too small in inline)', async () => {
      await createRecorder({ 'api-key': 'key-1', variant: 'inline' })
      expect(element.shadowRoot?.querySelector('audiodn-notification')).to.not.exist
    })

    it('shows a red warning glyph when an upload fails', async () => {
      mockCreateUploadSessionWithTrack.mockRejectedValue(new Error('boom'))
      await createRecorder({ 'api-key': 'key-1', 'collection-id': 'col-1', variant: 'inline' })
      await element.startRecording()
      element.stopRecording()
      await element.updateComplete
      await Promise.resolve()
      await element.updateComplete

      await element.sendRecording()
      await element.updateComplete

      expect(element._inlineError).toBe(true)
      expect(element.shadowRoot?.querySelector('.recorder-inline-warn')).to.exist
    })

    it('discards from the contextual menu', async () => {
      await createRecorder({ 'api-key': 'key-1', variant: 'inline' })
      await element.startRecording()
      element.stopRecording()
      await element.updateComplete
      await Promise.resolve()
      await element.updateComplete

      element.menuDelete()
      await element.updateComplete
      expect(element.mode).toBe('idle')
      expect(element._deviceMenuOpen).toBe(false)
    })

    it('confirms (uploads) from the inline confirm button', async () => {
      mockCreateUploadSessionWithTrack.mockResolvedValue({
        ...mockSessionData,
        track_id: 'track-1',
        track_upload: { upload_url: 'https://cdn.test/put' },
      })
      await createRecorder({ 'api-key': 'key-1', 'collection-id': 'col-1', variant: 'inline' })
      await element.startRecording()
      element.stopRecording()
      await element.updateComplete
      await Promise.resolve()
      await element.updateComplete

      const confirm = element.shadowRoot?.querySelector('.recorder-inline-confirm') as HTMLButtonElement
      expect(confirm).to.exist
      confirm.click()
      await Promise.resolve()
      await element.updateComplete
      expect(element.mode).toBe('uploading')

      // Two-button silhouette: circular progress + an enabled contextual menu.
      expect(element.shadowRoot?.querySelector('.recorder-inline-progress')).to.exist
      expect(element.shadowRoot?.querySelector('.recorder-inline-cancel')).to.not.exist
      const uploadingButtons = element.shadowRoot?.querySelectorAll('.recorder-inline-buttons > *')
      expect(uploadingButtons?.length).toBe(2)
      const menu = element.shadowRoot?.querySelector('.recorder-menu-trigger') as HTMLButtonElement
      expect(menu?.disabled).toBe(false)

      await element.toggleDeviceMenu()
      await element.updateComplete
      await Promise.resolve()
      const items = element.shadowRoot?.querySelectorAll('.recorder-menu-item')
      expect(items?.length).toBe(1)
      expect(items?.[0].textContent).to.include('Stop upload')
    })

    it('keeps two buttons in the done state (disabled menu placeholder)', async () => {
      await createRecorder({ 'api-key': 'key-1', variant: 'inline' })
      // Drive straight into the done state.
      ;(element as unknown as { mode: string }).mode = 'done'
      await element.updateComplete

      expect(element.shadowRoot?.querySelector('.recorder-inline-check')).to.exist
      const menu = element.shadowRoot?.querySelector('.recorder-device-button') as HTMLButtonElement
      expect(menu).to.exist
      expect(menu.disabled).toBe(true)
    })
  })

  describe('Cleanup', () => {
    it('clears the session timer on disconnect', async () => {
      mockGetUploadSession.mockResolvedValue(structuredClone(mockSessionData))
      await createRecorder({ 'upload-session-id': 'up-sess-1' })
      element.disconnectedCallback()
      expect(mockClear).toHaveBeenCalled()
    })
  })
})
