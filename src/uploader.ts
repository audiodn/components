import { LitElement, html, css } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'
import { createUploadSession, getUploadSession, getTrackUploadUrl, type UploadSessionData } from './lib/api.ts'
import { SessionExpiryTimer } from './lib/session.ts'
import { iconCloudUpload, iconAlert } from './lib/constants.ts'
import { globalReset, globalVariables, themePalette } from './global-css.ts'
import { accentForTheme, isDark as isColorDark, parseHex } from './lib/color.ts'
import { t, type Locale } from './lib/i18n.ts'
import './components/notification.ts'
import type { CSSResult } from 'lit'
import type { AudioDnNotification } from './components/notification.ts'

export type Theme = 'auto' | 'dark' | 'light'

interface UploadingFile extends File {
  uploadProgress?: number;
  uploadError?: string;
  uploadUrl?: string;
  trackId?: string;
  xhr?: XMLHttpRequest;
  isComplete?: boolean;
  _removeTimeout?: ReturnType<typeof setTimeout>;
}

declare global {
  interface HTMLElementTagNameMap {
    'audiodn-uploader': AudiodnUploader
  }
}

const PROGRESS_THROTTLE_MS = 100

// A single slick loader is shown for at most this long while the upload session
// is created. It disappears as soon as the session is ready, or when this timer
// elapses — whichever comes first.
const LOADER_DURATION_MS = 1000

@customElement('audiodn-uploader')
export class AudiodnUploader extends LitElement {
  /** Server-minted upload session id. Use this or `api-key`, not both. */
  @property({ type: String, attribute: 'upload-session-id' })
  uploadSessionId?: string

  /** Scoped Client-Side Uploader key; the component creates its own upload sessions. Never an API Access key. */
  @property({ type: String, attribute: 'api-key' })
  apiKey?: string

  /** Collection that receives the files, when the key or session is not already collection-scoped. */
  @property({ type: String, attribute: 'collection-id' })
  collectionId?: string

  /** Accent color (hex) for buttons and progress. */
  @property({ type: String, attribute: 'accent-color' })
  accentColor: string = '#fe008a'

  /** `auto` (follows the OS), `dark`, or `light`. */
  @property({ type: String, attribute: 'theme', reflect: true })
  theme: Theme = 'auto'

  /** UI language: `en`, `fr`, `es`, or `de`. */
  @property({ type: String, attribute: 'locale', reflect: true })
  locale: Locale = 'en'

  /** Disable selecting and dropping files. */
  @property({ type: Boolean, attribute: 'disabled' })
  disabled: boolean = false

  /**
   * Max number of files that may be uploaded while this component instance
   * is mounted. `0` / unset = unlimited. Counts every file accepted into the
   * queue for the lifetime of the element (completed uploads still count after
   * they leave the UI). Refreshing the page resets the counter.
   */
  @property({ type: Number, attribute: 'limit' })
  limit: number = 0

  @property({ type: Object, attribute: false })
  sessionData?: UploadSessionData

  @property({ type: String, attribute: false })
  error?: string

  @state()
  files: UploadingFile[] = []

  /** Files accepted into the queue for this component instance (never decreases). */
  @state()
  private _acceptedTotal: number = 0

  @state()
  isLoading: boolean = true

  @state()
  showLoader: boolean = true

  @state()
  isDragover: boolean = false

  private _progressTimers = new Map<UploadingFile, number>()
  private _removeTimeouts: ReturnType<typeof setTimeout>[] = []
  private _sessionTimer = new SessionExpiryTimer()
  private _loaderTimer?: ReturnType<typeof setTimeout>
  private _schemeQuery?: MediaQueryList
  private _onSchemeChange = () => {
    // Only the `auto` theme tracks the OS setting; re-tint the accent so it
    // keeps enough contrast against the newly-preferred background.
    if (this.theme === 'auto') this.applyAccent()
  }

  static styles = styles({ globalReset, globalVariables })

  render () {
    return template.call(this)
  }

  private getEffectiveTheme (): 'light' | 'dark' {
    if (this.theme === 'light' || this.theme === 'dark') return this.theme
    // Fall back to `dark` when the OS preference can't be read (e.g. SSR, older
    // environments); this matches the base CSS palette.
    if (!this._schemeQuery) return 'dark'
    return this._schemeQuery.matches ? 'dark' : 'light'
  }

  // Tint the configured accent (only as much as needed) so it clears a minimum
  // contrast ratio against the active theme's background, then set the accent
  // and its foreground (`--_color-accent-alt`, e.g. the browse-button label).
  private applyAccent () {
    const effectiveTheme = this.getEffectiveTheme()
    const accent = accentForTheme(this.accentColor, effectiveTheme) || this.accentColor

    this.style.setProperty('--_color-accent', accent)

    const rgb = parseHex(accent)
    if (rgb) {
      this.style.setProperty('--_color-accent-rgb', `${rgb.r}, ${rgb.g}, ${rgb.b}`)
    }

    this.style.setProperty(
      '--_color-accent-alt',
      `var(--adn-color-accent-alt, ${isColorDark(accent) ? '#fff' : '#1c1c1e'})`
    )
  }

  updated (changedProperties: Map<string, unknown>) {
    if (
      (changedProperties.has('accentColor') && changedProperties.get('accentColor') !== undefined) ||
      changedProperties.has('theme')
    ) {
      this.applyAccent()
    }
  }

  async connectedCallback () {
    super.connectedCallback()
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      this._schemeQuery = window.matchMedia('(prefers-color-scheme: dark)')
      this._schemeQuery.addEventListener('change', this._onSchemeChange)
    }
    if (this.hasAttribute('accent-color')) {
      this.applyAccent()
    }
    await this.loadSession()
  }

  disconnectedCallback () {
    super.disconnectedCallback()
    this._sessionTimer.clear()
    this._schemeQuery?.removeEventListener('change', this._onSchemeChange)
    this._schemeQuery = undefined
    if (this._loaderTimer) {
      clearTimeout(this._loaderTimer)
      this._loaderTimer = undefined
    }
    for (const file of this.files) {
      if (file.xhr) {
        file.xhr.abort()
        file.xhr = undefined
      }
      if (file._removeTimeout) {
        clearTimeout(file._removeTimeout)
      }
    }
    for (const timeout of this._removeTimeouts) {
      clearTimeout(timeout)
    }
    this._removeTimeouts = []
    this._progressTimers.clear()
  }

  private notify (
    type: 'error' | 'success' | 'info' | 'warning',
    message: string,
    options?: { action?: { label: string, onClick: () => void }, duration?: number }
  ) {
    const el = this.shadowRoot?.querySelector<AudioDnNotification>('audiodn-notification')
    el?.add(type, message, options)
  }

  retryLoadSession () {
    this.error = undefined
    this.disabled = false
    this.isLoading = true
    this.loadSession()
  }

  // Show the loader and arm a max-duration timer. If loading takes longer than
  // LOADER_DURATION_MS the loader clears anyway and the drop zone renders.
  private startLoader () {
    this.showLoader = true
    if (this._loaderTimer) clearTimeout(this._loaderTimer)
    this._loaderTimer = setTimeout(() => {
      this.showLoader = false
      this._loaderTimer = undefined
    }, LOADER_DURATION_MS)
  }

  // Hide the loader immediately (loading finished before the timer elapsed).
  private dismissLoader () {
    if (this._loaderTimer) {
      clearTimeout(this._loaderTimer)
      this._loaderTimer = undefined
    }
    this.showLoader = false
  }

  async loadSession () {
    this.startLoader()
    try {
      let sessionData = null
      if (this.uploadSessionId) {
        try {
          sessionData = await getUploadSession(this.uploadSessionId, this.locale)
        } catch (err) {
          const errorMessage = err instanceof Error ? err.message : 'Failed to initialize upload session: Could not fetch existing session'
          throw new Error(errorMessage)
        }
      } else if (this.apiKey) {
        try {
          sessionData = await createUploadSession(
            this.apiKey,
            this.collectionId,
            this.locale
          )
        } catch (err) {
          const errorMessage = err instanceof Error ? err.message : 'Failed to initialize upload session: Could not create new session'
          throw new Error(errorMessage)
        }
      } else {
        this.error = 'Either upload-session-id or api-key must be provided'
        return
      }

      if (!sessionData) {
        this.error = 'Failed to initialize upload session: No session data received'
        return
      }

      this.sessionData = sessionData
      this.scheduleSessionExpiry()

      const hasThemeOverride = getComputedStyle(this).getPropertyValue('--adn-color-accent').trim()
      if (this.sessionData.player_color && !this.hasAttribute('accent-color') && !hasThemeOverride) {
        this.accentColor = this.sessionData.player_color
        this.applyAccent()
      }
    } catch (err) {
      this.error = err instanceof Error ? err.message : 'Failed to initialize upload session: Unknown error occurred'
      // `this.error` may be a server message; show it verbatim (per spec) but
      // keep the actionable label localized.
      this.notify('error', this.error, {
        action: { label: t(this.locale, 'action.retry'), onClick: () => this.retryLoadSession() },
      })
      this.dispatchEvent(new CustomEvent('session-error', {
        detail: { error: this.error },
        bubbles: true,
        composed: true
      }))
    } finally {
      this.isLoading = false
      this.dismissLoader()
    }
  }

  private scheduleSessionExpiry () {
    const expiresAt = this.sessionData?.expires_at
    if (!expiresAt) return

    this._sessionTimer.schedule(new Date(expiresAt), {
      onWarning: () => {
        if (this.apiKey) this.refreshUploadSession()
      },
      onExpiry: () => {
        if (this.apiKey) {
          this.refreshUploadSession()
        } else {
          this.disabled = true
          this.dispatchEvent(new CustomEvent('adn-session-expired', {
            detail: { uploadSessionId: this.sessionData?.upload_session_id },
            bubbles: true,
            composed: true,
          }))
        }
      },
    })
  }

  private async refreshUploadSession () {
    if (!this.apiKey) return

    try {
      this.sessionData = await createUploadSession(this.apiKey, this.collectionId, this.locale)
      this.uploadSessionId = this.sessionData.upload_session_id
      this.scheduleSessionExpiry()

      this.dispatchEvent(new CustomEvent('adn-session-refreshed', {
        detail: { uploadSessionId: this.sessionData.upload_session_id },
        bubbles: true,
        composed: true,
      }))
    } catch (err) {
      console.error('Upload session refresh failed:', err)
      this.disabled = true
      this.notify('error', t(this.locale, 'uploader.notify.sessionExpired'), {
        action: { label: t(this.locale, 'action.reload'), onClick: () => this.retryLoadSession() },
      })
      this.dispatchEvent(new CustomEvent('adn-session-expired', {
        detail: { uploadSessionId: this.sessionData?.upload_session_id },
        bubbles: true,
        composed: true,
      }))
    }
  }

  handleDragOver (e: DragEvent) {
    if (this.disabled || this.isLoading || this.isAtLimit) return
    e.preventDefault()
    e.stopPropagation()
    this.isDragover = true
  }

  handleDragLeave (e: DragEvent) {
    if (this.disabled || this.isLoading) return
    e.preventDefault()
    e.stopPropagation()
    this.isDragover = false
  }

  handleDrop (e: DragEvent) {
    if (this.disabled || this.isLoading) return
    e.preventDefault()
    e.stopPropagation()
    this.isDragover = false

    if (this.isAtLimit) {
      this.notify('warning', t(this.locale, 'uploader.notify.limitExceeded', { limit: this.limit }))
      return
    }

    const files = e.dataTransfer?.files
    if (files) {
      this.handleFiles(files)
    }
  }

  handleFileSelect (e: Event) {
    if (this.disabled || this.isLoading) return
    const input = e.target as HTMLInputElement
    if (input.files) {
      this.handleFiles(input.files)
    }
    input.value = ''
  }

  formatFileSize (bytes: number): string {
    if (bytes === 0) return '0 Bytes'
    const k = 1024
    const sizes = ['Bytes', 'KB', 'MB', 'GB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]
  }

  private async uploadFile (file: UploadingFile) {
    if (!this.sessionData?.upload_session_id) {
      file.uploadError = t(this.locale, 'uploader.error.noSession')
      this.requestUpdate()
      return
    }

    try {
      const uploadData = await getTrackUploadUrl(
        this.sessionData.upload_session_id,
        file.name,
        file.size,
        this.locale
      )

      if (!uploadData?.track_upload.upload_url) {
        file.uploadError = t(this.locale, 'uploader.error.noUploadUrl')
        this.requestUpdate()
        return
      }

      file.uploadUrl = uploadData.track_upload.upload_url
      file.trackId = uploadData.track_id

      const xhr = new XMLHttpRequest()
      file.xhr = xhr
      xhr.open('PUT', file.uploadUrl!)

      let lastProgressUpdate = 0
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) {
          const now = Date.now()
          if (now - lastProgressUpdate >= PROGRESS_THROTTLE_MS || event.loaded === event.total) {
            lastProgressUpdate = now
            file.uploadProgress = (event.loaded / event.total) * 100
            this.requestUpdate()
            this.dispatchEvent(new CustomEvent('upload-progress', {
              detail: { file, trackId: file.trackId, progress: file.uploadProgress, loaded: event.loaded, total: event.total },
              bubbles: true,
              composed: true
            }))
          }
        }
      }

      xhr.onload = () => {
        if (xhr.status === 200 || xhr.status === 201 || xhr.status === 204) {
          file.uploadProgress = 100
          file.isComplete = true
          this.notify('success', t(this.locale, 'uploader.notify.uploadSuccess', { filename: file.name }))
          this.dispatchEvent(new CustomEvent('file-uploaded', {
            detail: { file, trackId: file.trackId },
            bubbles: true,
            composed: true
          }))

          const timeout = setTimeout(() => {
            this.files = this.files.filter(f => f !== file)
            this.requestUpdate()
          }, 8000)
          file._removeTimeout = timeout
          this._removeTimeouts.push(timeout)
        } else {
          file.uploadError = t(this.locale, 'uploader.error.status', { status: xhr.status })
          this.notify('error', t(this.locale, 'uploader.notify.uploadFailed', { filename: file.name }), {
            action: { label: t(this.locale, 'action.retry'), onClick: () => this.retryUpload(file) },
          })
        }
        file.xhr = undefined
        this.requestUpdate()
      }

      xhr.onerror = () => {
        file.uploadError = t(this.locale, 'uploader.error.network')
        file.xhr = undefined
        this.notify('error', t(this.locale, 'uploader.notify.networkError', { filename: file.name }), {
          action: { label: t(this.locale, 'action.retry'), onClick: () => this.retryUpload(file) },
        })
        this.requestUpdate()
      }

      xhr.send(file)
    } catch (err) {
      file.uploadError = err instanceof Error && err.message ? err.message : t(this.locale, 'uploader.error.generic')
      file.xhr = undefined
      // `file.uploadError` can be a server message; pass it through untranslated.
      this.notify('error', t(this.locale, 'uploader.notify.uploadFailedDetail', { filename: file.name, error: file.uploadError }), {
        action: { label: t(this.locale, 'action.retry'), onClick: () => this.retryUpload(file) },
      })
      this.requestUpdate()
    }
  }

  cancelUpload (file: UploadingFile) {
    if (file.xhr) {
      file.xhr.abort()
      file.uploadError = t(this.locale, 'uploader.error.cancelled')
      file.xhr = undefined
      this.requestUpdate()
    }
  }

  removeFile (file: UploadingFile) {
    if (file.xhr) {
      file.xhr.abort()
      file.xhr = undefined
    }
    if (file._removeTimeout) {
      clearTimeout(file._removeTimeout)
    }
    this.files = this.files.filter(f => f !== file)
  }

  retryUpload (file: UploadingFile) {
    file.uploadError = undefined
    file.uploadProgress = 0
    file.isComplete = false
    this.requestUpdate()
    this.uploadFile(file)
  }

  private handleFiles (files: FileList) {
    const audioFiles = Array.from(files).filter(isAudioFile)

    if (audioFiles.length === 0) {
      this.notify('warning', t(this.locale, 'uploader.notify.noAudioFiles'))
      return
    }

    const remaining = this.remainingSlots
    if (remaining !== null && remaining <= 0) {
      this.notify('warning', t(this.locale, 'uploader.notify.limitExceeded', { limit: this.limit }))
      return
    }

    const accepted = remaining === null ? audioFiles : audioFiles.slice(0, remaining)
    if (accepted.length < audioFiles.length) {
      this.notify('warning', t(this.locale, 'uploader.notify.limitExceeded', { limit: this.limit }))
    }

    const newFiles = accepted.map(file => {
      const uploadingFile = file as UploadingFile
      uploadingFile.uploadProgress = 0
      return uploadingFile
    })

    this._acceptedTotal += newFiles.length
    this.files = [...this.files, ...newFiles]

    newFiles.forEach(file => this.uploadFile(file))

    this.dispatchEvent(new CustomEvent('files-selected', {
      detail: { files: accepted },
      bubbles: true,
      composed: true
    }))
  }

  /** `null` means unlimited; otherwise how many more files may be added. */
  protected get remainingSlots (): number | null {
    if (!this.limit || this.limit < 1) return null
    return Math.max(0, this.limit - this._acceptedTotal)
  }

  protected get isAtLimit (): boolean {
    return this.remainingSlots === 0
  }

  protected get totalProgress (): number {
    if (this.files.length === 0) return 0
    const activeFiles = this.files.filter(f => !f.uploadError || f.isComplete)
    if (activeFiles.length === 0) return 0
    const total = activeFiles.reduce((sum, f) => sum + (f.uploadProgress || 0), 0)
    return Math.round(total / activeFiles.length)
  }

  protected handleUploadZoneKeydown (e: KeyboardEvent) {
    if (this.disabled || this.isAtLimit) return
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      this.shadowRoot?.querySelector('input')?.click()
    }
  }
}

function template (this: AudiodnUploader) {
  const totalFiles = this.files.filter(f => !f.uploadError).length
  const showTotalProgress = totalFiles > 1
  const selectionDisabled = this.disabled || this.isAtLimit
  const allowMultiple = this.limit !== 1

  return html`
    <audiodn-notification .locale=${this.locale}></audiodn-notification>

    ${this.error
      ? html`
          <div class="uploader-error-state" role="alert">
            <div class="uploader-error-icon">${iconAlert}</div>
            <div class="uploader-error-text">${this.error}</div>
            <button class="uploader-browse-button" @click=${() => this.retryLoadSession()}>
              ${t(this.locale, 'uploader.error.tryAgain')}
            </button>
          </div>
        `
      : this.showLoader
        ? html`
            <div class="uploader-loading" role="status" aria-label=${t(this.locale, 'uploader.aria.loading')}>
              <span class="uploader-loader" aria-hidden="true"></span>
              <span class="sr-only">${t(this.locale, 'uploader.loadingText')}</span>
            </div>
          `
        : html`
            <div class="uploader-upload-container ${selectionDisabled ? 'disabled' : ''} ${this.isDragover ? 'dragover' : ''}"
                 role="region"
                 aria-label=${t(this.locale, 'uploader.aria.fileArea')}
                 @dragover=${this.handleDragOver}
                 @dragleave=${this.handleDragLeave}
                 @drop=${this.handleDrop}>
              <div class="uploader-upload-icon">
                ${iconCloudUpload}
              </div>
              <div class="uploader-upload-title">${t(this.locale, 'uploader.dropHeading')}</div>
              <div class="uploader-divider">
                <span>${t(this.locale, 'uploader.or')}</span>
              </div>
              <button class="uploader-browse-button"
                      ?disabled=${selectionDisabled}
                      @click=${() => this.shadowRoot?.querySelector('input')?.click()}
                      @keydown=${(e: KeyboardEvent) => this.handleUploadZoneKeydown(e)}>
                ${t(this.locale, 'uploader.browseFiles')}
              </button>
              <input type="file"
                     ?multiple=${allowMultiple}
                     accept="audio/*"
                     ?disabled=${selectionDisabled}
                     @change=${this.handleFileSelect}
                     aria-label=${t(this.locale, 'uploader.aria.selectFiles')}>
            </div>
          `
    }

    ${showTotalProgress
? html`
      <div class="uploader-total-progress" role="progressbar" aria-valuenow="${this.totalProgress}" aria-valuemin="0" aria-valuemax="100" aria-label=${t(this.locale, 'uploader.aria.totalProgress')}>
        <div class="uploader-total-progress-bar" style="width: ${this.totalProgress}%"></div>
        <span class="uploader-total-progress-text">${t(this.locale, 'uploader.totalProgressText', { percent: this.totalProgress })}</span>
      </div>
    `
: ''}

    ${this.files.length > 0
      ? html`
          <div class="uploader-file-list" role="list" aria-label=${t(this.locale, 'uploader.aria.queue')}>
            ${this.files.map(file => html`
              <div class="uploader-file-item ${file.isComplete ? 'uploader-file-item-complete' : ''}" role="listitem">
                <div class="uploader-file-icon">🎵</div>
                <div class="uploader-file-info">
                  <div class="uploader-file-name">${file.name}</div>
                  <div class="uploader-file-size">${this.formatFileSize(file.size)}</div>
                  ${file.uploadError
                    ? html`
                        <div class="uploader-file-error" role="alert">${file.uploadError}</div>
                      `
                    : ''}
                </div>
                ${!file.uploadError && !file.isComplete
                  ? html`
                      <div class="uploader-progress-donut" role="progressbar" aria-valuenow="${Math.round(file.uploadProgress || 0)}" aria-valuemin="0" aria-valuemax="100" aria-label=${t(this.locale, 'uploader.aria.fileProgress', { filename: file.name })}>
                        <svg viewBox="0 0 36 36" class="uploader-progress-circle">
                          <path
                            d="M18 2.0845
                              a 15.9155 15.9155 0 0 1 0 31.831
                              a 15.9155 15.9155 0 0 1 0 -31.831"
                            fill="none"
                            stroke="var(--_border-color)"
                            stroke-width="3"
                          />
                          <path
                            d="M18 2.0845
                              a 15.9155 15.9155 0 0 1 0 31.831
                              a 15.9155 15.9155 0 0 1 0 -31.831"
                            fill="none"
                            stroke="var(--_color-accent)"
                            stroke-width="3"
                            stroke-dasharray="${file.uploadProgress || 0}, 100"
                          />
                        </svg>
                        <span class="uploader-progress-text">${Math.round(file.uploadProgress || 0)}%</span>
                      </div>
                    `
                  : ''}
                ${file.uploadError && !file.isComplete
                  ? html`
                      <button class="uploader-retry-button" @click=${() => this.retryUpload(file)} aria-label=${t(this.locale, 'uploader.aria.retryFile', { filename: file.name })}>
                        <svg viewBox="0 0 24 24" width="16" height="16">
                          <path d="M17.65 6.35C16.2 4.9 14.21 4 12 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08c-.82 2.33-3.04 4-5.65 4-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z" fill="currentColor"/>
                        </svg>
                      </button>
                    `
                  : ''}
                <button class="uploader-cancel-button" @click=${() => file.xhr ? this.cancelUpload(file) : this.removeFile(file)} aria-label=${file.xhr ? t(this.locale, 'uploader.aria.cancelUpload', { filename: file.name }) : t(this.locale, 'uploader.aria.removeFile', { filename: file.name })}>
                  <svg viewBox="0 0 24 24" width="16" height="16">
                    <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" fill="currentColor"/>
                  </svg>
                </button>
              </div>
            `)}
          </div>
        `
      : ''}
  `
}

function styles ({
  globalReset,
  globalVariables
}: {
  globalReset: CSSResult,
  globalVariables: CSSResult
}) {
  return css`
    ${globalReset}
    ${themePalette}

    :host {
      ${globalVariables}

      --_bg: var(--adn-bg, #000);
      --_bg-light: var(--adn-bg-light, #333);
      --_color-font: var(--adn-color-font, #fff);
      --_color-font-muted: var(--adn-color-font-muted, #bbb);
      --_color-accent: var(--adn-color-accent, #fe008a);
      --_color-accent-rgb: var(--adn-color-accent-rgb, 254, 0, 138);
      --_color-accent-alt: var(--adn-color-accent-alt, #fff);
      --_color-error: var(--adn-color-error, #dc2626);
      --_color-error-light: var(--adn-color-error-light, #fca5a5);
      --_color-highlight: var(--adn-color-highlight, rgba(255, 255, 255, 0.1));
      --_border-color: var(--adn-border-color, #555);
      --_radius: var(--adn-radius, 8px);
      --_transition: all var(--adn-animation-speed, 300ms) ease;
      --_transition-fast: all var(--adn-animation-speed-short, 150ms) ease;
      --_text-small: var(--adn-text-small, var(--step--1));
      --_text-regular: var(--adn-text-regular, var(--step-0));
      --_text-large: var(--adn-text-large, var(--step-1));

      -webkit-font-smoothing: antialiased;
      font-family: sans-serif;
      font-synthesis: none;
      -moz-osx-font-smoothing: grayscale;
      -webkit-text-size-adjust: none;
      -moz-text-size-adjust: none;
      text-size-adjust: none;
      display: block;
      background: var(--_bg);
      color: var(--_color-font);
      padding: var(--adn-padding, var(--space-s));
      font-size: var(--_text-regular);
      width: 100%;
      max-width: 100%;
      box-sizing: border-box;
      position: relative;
      overflow: hidden;
      border: var(--adn-main-border);
      border-radius: var(--_radius);
      box-shadow: var(--adn-box-shadow);
    }

    .uploader-error-state {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: var(--space-s);
      padding: var(--space-l) var(--space-s);
      text-align: center;
      border: 2px dashed color-mix(in srgb, var(--_color-error) 45%, var(--_border-color));
      border-radius: var(--_radius);
    }

    .uploader-error-icon {
      color: var(--_color-error);
      display: inline-flex;
    }

    .uploader-error-icon svg {
      width: 36px;
      height: 36px;
    }

    .uploader-error-text {
      color: var(--_color-error-light);
      font-size: var(--_text-small);
      max-width: 40ch;
      word-break: break-word;
    }

    .uploader-upload-container {
      padding: var(--space-l);
      text-align: center;
      background: var(--_bg);
      transition: var(--_transition);
      cursor: pointer;
      border: 2px dashed var(--_border-color);
      border-radius: var(--_radius);
    }

    .uploader-upload-container.disabled {
      opacity: 0.5;
      cursor: not-allowed;
      pointer-events: none;
    }

    .uploader-upload-container:hover {
      background: var(--_bg-light);
      border-color: var(--_color-accent);
    }

    .uploader-upload-container.dragover {
      background: rgba(var(--_color-accent-rgb), 0.08);
      border-color: var(--_color-accent);
      border-style: solid;
    }

    .uploader-upload-icon {
      font-size: var(--step-3);
      color: var(--_color-accent);
      margin-bottom: var(--space-s);
      margin-inline: auto;
      width: 48px;
    }

    .uploader-upload-title {
      color: var(--_color-font);
      margin-bottom: var(--space-m);
      font-size: var(--_text-large);
      font-weight: 500;
    }

    .uploader-divider {
      display: flex;
      align-items: center;
      text-align: center;
      margin: var(--space-m) 0;
      color: var(--_color-font-muted);
    }

    .uploader-divider::before,
    .uploader-divider::after {
      content: '';
      flex: 1;
      border-bottom: 1px solid var(--_border-color);
    }

    .uploader-divider span {
      padding: 0 var(--space-s);
      font-size: var(--_text-small);
    }

    .uploader-browse-button {
      background: var(--_color-accent);
      color: var(--_color-accent-alt);
      border: none;
      padding: var(--space-xs) var(--space-s);
      border-radius: 4px;
      font-size: var(--_text-small);
      font-weight: 500;
      cursor: pointer;
      min-height: 44px;
      min-width: 44px;
      transition: var(--_transition-fast);
    }

    .uploader-browse-button:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }

    .uploader-browse-button:hover {
      opacity: 0.85;
    }

    .uploader-browse-button:focus-visible {
      outline: 2px solid var(--_color-font);
      outline-offset: 2px;
    }

    .uploader-total-progress {
      position: relative;
      height: 24px;
      background: var(--_bg-light);
      border-radius: 4px;
      margin-top: var(--space-xs);
      overflow: hidden;
    }

    .uploader-total-progress-bar {
      height: 100%;
      background: var(--_color-accent);
      transition: width 200ms ease;
      opacity: 0.3;
    }

    .uploader-total-progress-text {
      position: absolute;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: var(--step--2);
      color: var(--_color-font);
    }

    .uploader-file-list {
      background: var(--_bg);
      border-top: 1px solid var(--_border-color);
      padding-top: var(--space-2xs);
      overflow: hidden;
    }

    .uploader-file-item {
      display: flex;
      align-items: center;
      padding: var(--space-xs) var(--space-s);
      border-bottom: 1px solid var(--_border-color);
      color: var(--_color-font);
      gap: var(--space-xs);
      transition: opacity 300ms ease, max-height 300ms ease;
      max-height: 100px;
    }

    .uploader-file-item-complete {
      opacity: 0.5;
    }

    .uploader-file-item:last-child {
      border-bottom: none;
    }

    .uploader-file-icon {
      color: var(--_color-accent);
      margin-right: var(--space-xs);
      flex-shrink: 0;
    }

    .uploader-file-info {
      flex: 1;
      min-width: 0;
    }

    .uploader-file-name {
      font-size: var(--_text-small);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .uploader-file-size {
      color: var(--_color-font-muted);
      font-size: var(--step--2);
    }

    .uploader-progress-donut {
      position: relative;
      width: 36px;
      height: 36px;
      flex-shrink: 0;
    }

    .uploader-progress-circle {
      transform: rotate(-90deg);
      width: 100%;
      height: 100%;
    }

    .uploader-progress-text {
      position: absolute;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      font-size: var(--step--3);
      color: var(--_color-font-muted);
    }

    .uploader-file-error {
      color: var(--_color-error-light);
      font-size: var(--step--2);
      margin-top: var(--space-2xs);
    }

    .uploader-cancel-button,
    .uploader-retry-button {
      background: none;
      border: none;
      color: var(--_color-font-muted);
      padding: 8px;
      cursor: pointer;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      min-width: 44px;
      min-height: 44px;
      transition: var(--_transition-fast);
      flex-shrink: 0;
    }

    .uploader-cancel-button:hover {
      background: var(--_color-highlight);
      color: var(--_color-error);
    }

    .uploader-retry-button:hover {
      background: var(--_color-highlight);
      color: var(--_color-accent);
    }

    .uploader-cancel-button:focus-visible,
    .uploader-retry-button:focus-visible {
      outline: 2px solid var(--_color-accent);
      outline-offset: 2px;
    }

    input[type="file"] {
      display: none;
    }

    /* A single slick spinner sized to the drop zone so the layout doesn't jump. */
    .uploader-loading {
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 148px;
      padding: var(--space-l);
      border: 2px dashed var(--_border-color);
      border-radius: var(--_radius);
    }

    .uploader-loader {
      width: var(--adn-loader-size, 40px);
      height: var(--adn-loader-size, 40px);
      border-radius: 50%;
      border: var(--adn-loader-thickness, 3px) solid color-mix(in srgb, var(--_color-font) 18%, transparent);
      border-top-color: var(--_color-accent);
      animation: adn-loader-spin 0.8s linear infinite;
    }

    /* Reveal the drop zone with a soft fade after the loader clears. */
    .uploader-upload-container {
      animation: adn-fade-in var(--adn-animation-speed, 300ms) ease-in-out;
    }

    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
      border-width: 0;
    }

    @keyframes adn-loader-spin {
      to { transform: rotate(360deg); }
    }

    @keyframes adn-fade-in {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    @media (prefers-reduced-motion: reduce) {
      .uploader-loader { animation-duration: 1.6s; }
      .uploader-upload-container { animation: none; }
    }
  `
}

// Browsers report an empty (or generic) MIME type for common audio formats on
// some systems (e.g. .flac / .m4a on Windows, .opus on older Safari). Accept
// those by extension so drag-and-drop and the file picker behave the same.
const AUDIO_EXTENSIONS = new Set([
  'mp3', 'wav', 'wave', 'flac', 'aac', 'm4a', 'm4b', 'mp4', 'ogg', 'oga', 'opus',
  'webm', 'aif', 'aiff', 'aifc', 'caf', 'wma', 'amr', 'alac', 'mka', '3gp',
])
const GENERIC_TYPES = new Set(['', 'application/octet-stream', 'video/mp4', 'video/ogg', 'video/webm', 'video/3gpp'])

export function isAudioFile (file: { name: string, type: string }): boolean {
  const type = (file.type || '').toLowerCase()
  if (type.startsWith('audio/')) return true
  if (!GENERIC_TYPES.has(type)) return false
  const ext = file.name.toLowerCase().split('.').pop() || ''
  return AUDIO_EXTENSIONS.has(ext)
}
