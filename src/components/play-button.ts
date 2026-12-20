import { LitElement, html, css, nothing } from 'lit'
import { customElement, property } from 'lit/decorators.js'
import { iconPlay, iconPause, iconRetry } from '../lib/constants.ts'
import { t, type Locale } from '../lib/i18n.ts'
import type { TemplateResult } from 'lit'

declare global {
  interface HTMLElementTagNameMap {
    'audiodn-play-button': AudioDnPlayButton;
  }
}

/**
 * Map a point on the progress ring to a track fraction (0..1), or `null`
 * when the point is not on the ring annulus between `innerRadius` and
 * `outerRadius`. Offsets are relative to the ring centre; the fraction runs
 * clockwise from 12 o'clock, matching the ring's conic sweep. The result is
 * clamped into the playable window [min, max] (a preview slice for preview
 * outputs, the whole track otherwise).
 */
export function ringSeekFraction (
  dx: number,
  dy: number,
  innerRadius: number,
  outerRadius: number,
  min: number,
  max: number
): number | null {
  const r = Math.hypot(dx, dy)
  if (!Number.isFinite(r) || r < innerRadius || r > outerRadius) return null
  let fraction = Math.atan2(dx, -dy) / (2 * Math.PI)
  if (fraction < 0) fraction += 1
  const lo = Math.min(min, max)
  const hi = Math.max(min, max)
  return Math.min(hi, Math.max(lo, fraction))
}

@customElement('audiodn-play-button')
export class AudioDnPlayButton extends LitElement {
  @property({ type: String, attribute: 'state', reflect: true })
  state: string = 'paused'

  @property({ type: Boolean, attribute: 'buffering', reflect: true })
  buffering: boolean = false

  /** Playback progress (0..1) for the optional ring. Only shown when `showProgress`. */
  @property({ type: Number, attribute: 'progress' })
  progress: number = 0

  /** When true, draw a circular progress ring around the button (inline player). */
  @property({ type: Boolean, attribute: 'show-progress', reflect: true })
  showProgress: boolean = false

  /**
   * Playable window start as a track fraction (0..1). For a preview output
   * this is where the preview slice begins; the ring renders everything
   * before it as unavailable. Defaults to the whole track.
   */
  @property({ type: Number, attribute: 'progress-min' })
  progressMin: number = 0

  /** Playable window end as a track fraction (0..1); see `progressMin`. */
  @property({ type: Number, attribute: 'progress-max' })
  progressMax: number = 1

  /**
   * When true (and the ring is shown), a mouse press on the ring seeks
   * instead of toggling playback, and the ring thickens on hover. Touch
   * presses always toggle; seeking on touch devices belongs to the full
   * player's progress bar.
   */
  @property({ type: Boolean, attribute: 'seekable', reflect: true })
  seekable: boolean = false

  @property({ type: String, attribute: 'locale' })
  locale: Locale = 'en'

  static styles = styles()

  render () {
    return template.call(this)
  }

  getIconForState () {
    return {
      playing: iconPause,
      paused: iconPlay,
      error: iconRetry,
    }[this.state] ?? iconPlay
  }

  getLabel () {
    if (this.state === 'error') return t(this.locale, 'playButton.retry')
    if (this.buffering) return t(this.locale, 'playButton.loading')
    return this.state === 'playing'
      ? t(this.locale, 'playButton.pause')
      : t(this.locale, 'playButton.play')
  }

  handleEvent () {
    // A ring press ends in a click; swallow that one click so seeking does
    // not also toggle play/pause.
    if (this._suppressNextClick) {
      this._suppressNextClick = false
      return
    }
    this.dispatchEvent(new CustomEvent('adni-click'))
  }

  private _ringScrubbing = false
  private _suppressNextClick = false

  /** Whether ring seeking can currently happen (ring visible + enabled). */
  private ringSeekActive (): boolean {
    return this.seekable && this.showProgress && !this.buffering && this.state !== 'error'
  }

  /**
   * Track fraction for a pointer position, or null when it misses the ring.
   * While scrubbing (`dragging`), any radius counts so the seek follows the
   * pointer's angle even when it strays off the annulus mid-drag.
   */
  private fractionAtPoint (clientX: number, clientY: number, dragging = false): number | null {
    const ring = this.shadowRoot?.querySelector<HTMLElement>('.progress-ring')
    if (!ring) return null
    const rect = ring.getBoundingClientRect()
    if (rect.width <= 0) return null
    const dx = clientX - (rect.left + rect.width / 2)
    const dy = clientY - (rect.top + rect.height / 2)
    const outer = rect.width / 2
    if (dragging) {
      return ringSeekFraction(dx, dy, 2, Number.POSITIVE_INFINITY, this.progressMin, this.progressMax)
    }
    // The press that starts a seek happens over the hover-thickened ring;
    // read its width, falling back to the hover default.
    const parsed = Number.parseFloat(getComputedStyle(ring).getPropertyValue('--_pb-ring-w'))
    const ringWidth = Number.isFinite(parsed) && parsed > 0 ? parsed : 10
    const slop = 4
    return ringSeekFraction(dx, dy, outer - ringWidth - slop, outer + slop, this.progressMin, this.progressMax)
  }

  private dispatchSeek (fraction: number) {
    this.dispatchEvent(new CustomEvent('adni-seek', { detail: fraction, bubbles: true, composed: true }))
  }

  handlePointerDown (e: PointerEvent) {
    // Mouse-only by design: touch (and pen) presses keep toggle behaviour.
    if (e.pointerType !== 'mouse' || e.button !== 0) return
    if (!this.ringSeekActive()) return
    const fraction = this.fractionAtPoint(e.clientX, e.clientY)
    if (fraction === null) return
    e.preventDefault()
    this._ringScrubbing = true
    this._suppressNextClick = true
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    } catch { /* capture is best-effort */ }
    this.dispatchSeek(fraction)
  }

  handlePointerMove (e: PointerEvent) {
    if (!this._ringScrubbing) return
    const fraction = this.fractionAtPoint(e.clientX, e.clientY, true)
    if (fraction !== null) this.dispatchSeek(fraction)
  }

  handlePointerEnd () {
    this._ringScrubbing = false
    // The click following pointerup consumes the suppress flag; if the
    // browser swallowed that click (cancelled pointerdown), clear the flag
    // here instead so the next genuine click is not eaten.
    setTimeout(() => { this._suppressNextClick = false }, 0)
  }
}

const toPct = (fraction: number): number =>
  Math.round(Math.max(0, Math.min(1, fraction)) * 1000) / 10

function template (this: AudioDnPlayButton): TemplateResult {
  const showSpinner = this.buffering && this.state !== 'error'
  const showRing = this.showProgress && !showSpinner && this.state !== 'error'
  const min = Math.min(this.progressMin, this.progressMax)
  const max = Math.max(this.progressMin, this.progressMax)
  // Paint progress only inside the playable window: before a preview starts
  // the playhead sits at its first frame, never in the unavailable arc.
  const pct = toPct(Math.min(max, Math.max(min, this.progress)))
  const ringStyle = `--_pb-progress:${pct};--_pb-min:${toPct(min)};--_pb-max:${toPct(max)}`

  return html`<button
    @click=${this}
    @pointerdown=${(e: PointerEvent) => this.handlePointerDown(e)}
    @pointermove=${(e: PointerEvent) => this.handlePointerMove(e)}
    @pointerup=${() => this.handlePointerEnd()}
    @pointercancel=${() => this.handlePointerEnd()}
    aria-label=${this.getLabel()}
    aria-pressed=${this.state === 'playing'}
    aria-busy=${showSpinner ? 'true' : 'false'}
  >
    ${showSpinner ? html`<span class="spinner" aria-hidden="true"></span>` : nothing}
    ${showRing
      ? html`<span class="progress-ring" style=${ringStyle} aria-hidden="true"></span>
             <span class="progress-dot" style=${ringStyle} aria-hidden="true"></span>`
      : nothing}
    ${this.getIconForState()}
  </button>`
}

function styles () {
  return css`
    /* Registered so the hover thickening can transition smoothly where
       supported; unregistered it simply switches. */
    @property --_pb-ring-w {
      syntax: '<length>';
      inherits: true;
      initial-value: 3px;
    }

    button {
      /* Visual circle size (falls back to the size-scale value); the button
         itself stays at a 44px minimum tap target for accessibility. */
      --_pb-size: var(--adn-playbutton-width, var(--_playbutton-size));
      --_pb-ring-size: calc(var(--_pb-size) + var(--adn-playbutton-progress-gap, 8px));
      --_pb-ring-w: var(--adn-playbutton-progress-width, 3px);

      -webkit-appearance: none;
      appearance: none;
      border: none;
      background: transparent;
      min-width: var(--adn-playbutton-touch, 44px);
      min-height: var(--adn-playbutton-touch, 44px);
      color: var(--adn-playbutton-color, var(--_color-accent-alt));
      padding: var(--adn-playbutton-padding, 0);
      display: grid;
      place-content: center;
      position: relative;
      cursor: pointer;

      &::before {
        content: '';
        position: absolute;
        top: 50%;
        left: 50%;
        width: var(--_pb-size);
        height: var(--adn-playbutton-height, var(--_pb-size));
        transform: translate(-50%, -50%);
        border: var(--adn-playbutton-border, unset);
        border-radius: var(--adn-playbutton-radius, 50%);
        background: var(--adn-playbutton-bg, var(--_color-accent));
        box-shadow: var(--adn-playbutton-box-shadow);
        transition: var(--adn-playbutton-transition, var(--_transition));
      }

      &:hover::before {
        transform: translate(-50%, -50%) var(--adn-playbutton-transform, scale(1.06));
      }

      &:focus-visible {
        outline: none;
      }

      &:focus-visible::before {
        outline: 2px solid var(--adn-playbutton-color, var(--_color-accent-alt));
        outline-offset: 2px;
      }
    }

    /* Error state: neutral/muted circle so it reads as "unavailable, tap to retry". */
    :host([state="error"]) button::before {
      background: var(--adn-playbutton-bg-error, var(--_bg-light, #444));
    }

    :host([state="error"]) button {
      color: var(--adn-playbutton-color-error, var(--_color-font, #fff));
    }

    svg {
      width: var(--adn-playbutton-width-icon, calc(var(--_pb-size) * 0.55));
      place-self: center;
      position: relative;
      z-index: 1;
    }

    /* When the ring is shown (inline player), the button can be quite small. Keep
       the glyph legible by boosting it below ~40px, mirroring the recorder inline
       icon scaling. */
    :host([show-progress]) svg {
      width: var(--adn-playbutton-width-icon, calc(var(--_pb-size) * 0.55 + max(0px, (40px - var(--_pb-size)) * 0.3)));
    }

    /* Buffering: fade the icon and overlay a spinning ring on the circle. */
    :host([buffering]:not([state="error"])) svg {
      opacity: 0.35;
    }

    .spinner {
      position: absolute;
      top: 50%;
      left: 50%;
      width: calc(var(--_pb-size) * 0.72);
      height: calc(var(--_pb-size) * 0.72);
      transform: translate(-50%, -50%);
      border-radius: 50%;
      border: 2px solid transparent;
      border-top-color: var(--adn-playbutton-color, var(--_color-accent-alt));
      z-index: 2;
      animation: pb-spin 0.7s linear infinite;
    }

    /* Determinate progress ring encircling the button. The conic sweep starts at
       12 o'clock and fills clockwise (the right half is covered first). The
       playable window (--_pb-min .. --_pb-max) paints as played accent +
       unplayed track; anything outside it (e.g. the rest of the track around
       a preview slice) falls through to a hatched "unavailable" underlay so
       it visibly exists but cannot be played or seeked to. Purely decorative
       — progress is announced elsewhere. */
    .progress-ring {
      position: absolute;
      top: 50%;
      left: 50%;
      width: var(--_pb-ring-size);
      height: var(--_pb-ring-size);
      transform: translate(-50%, -50%);
      border-radius: 50%;
      pointer-events: none;
      z-index: 0;
      background:
        /* Boundary ticks marking where the playable window starts and ends. */
        conic-gradient(
          from calc(var(--_pb-min, 0) * 3.6deg - 1deg),
          var(--adn-playbutton-progress-boundary, color-mix(in srgb, var(--_color-font, #fff) 70%, transparent)) 0deg 2deg,
          transparent 2deg
        ),
        conic-gradient(
          from calc(var(--_pb-max, 100) * 3.6deg - 1deg),
          var(--adn-playbutton-progress-boundary, color-mix(in srgb, var(--_color-font, #fff) 70%, transparent)) 0deg 2deg,
          transparent 2deg
        ),
        conic-gradient(
          transparent calc(var(--_pb-min, 0) * 1%),
          var(--adn-playbutton-progress-color, var(--_color-accent)) calc(var(--_pb-min, 0) * 1%),
          var(--adn-playbutton-progress-color, var(--_color-accent)) calc(var(--_pb-progress, 0) * 1%),
          var(--adn-playbutton-progress-track, color-mix(in srgb, var(--_color-font, #fff) 20%, transparent)) calc(var(--_pb-progress, 0) * 1%),
          var(--adn-playbutton-progress-track, color-mix(in srgb, var(--_color-font, #fff) 20%, transparent)) calc(var(--_pb-max, 100) * 1%),
          transparent calc(var(--_pb-max, 100) * 1%)
        ),
        repeating-conic-gradient(
          var(--adn-playbutton-progress-unavailable, color-mix(in srgb, var(--_color-font, #fff) 12%, transparent)) 0deg 3deg,
          transparent 3deg 9deg
        );
      -webkit-mask: radial-gradient(farthest-side, transparent calc(100% - var(--_pb-ring-w)), #000 calc(100% - var(--_pb-ring-w)));
      mask: radial-gradient(farthest-side, transparent calc(100% - var(--_pb-ring-w)), #000 calc(100% - var(--_pb-ring-w)));
    }

    /* Playhead dot riding the ring at the current position. Only surfaces in
       the hover (seek) state below; parked invisible otherwise. The square
       matches the ring diameter and rotates, so the dot stays on the ring. */
    .progress-dot {
      position: absolute;
      top: 50%;
      left: 50%;
      width: var(--_pb-ring-size);
      height: var(--_pb-ring-size);
      transform: translate(-50%, -50%) rotate(calc(var(--_pb-progress, 0) * 3.6deg));
      pointer-events: none;
      z-index: 1;
      opacity: 0;
      transition: opacity 150ms ease;
    }

    .progress-dot::before {
      content: '';
      position: absolute;
      top: calc(var(--_pb-ring-w) / 2);
      left: 50%;
      width: calc(var(--_pb-ring-w) + 5px);
      aspect-ratio: 1;
      border-radius: 50%;
      transform: translate(-50%, -50%);
      background: var(--adn-playbutton-progress-color, var(--_color-accent));
      border: 2px solid var(--adn-playbutton-progress-dot-border, var(--_bg, #000));
      box-sizing: border-box;
    }

    /* Seekable ring (inline player): give the button a hit box that covers
       the hover-grown ring, then pull the layout footprint back to what the
       plain button occupied (44px touch target or the icon width) with an
       equal negative margin. Hover growth therefore floats over its
       surroundings and never shifts anything above or below the player. */
    :host([show-progress][seekable]) button {
      width: calc(var(--_pb-size) + var(--adn-playbutton-progress-gap, 8px) + var(--adn-playbutton-progress-hover-grow, 12px));
      height: calc(var(--_pb-size) + var(--adn-playbutton-progress-gap, 8px) + var(--adn-playbutton-progress-hover-grow, 12px));
      margin: calc((max(var(--adn-playbutton-touch, 44px), var(--_pb-size) * 0.55) - (var(--_pb-size) + var(--adn-playbutton-progress-gap, 8px) + var(--adn-playbutton-progress-hover-grow, 12px))) / 2);
    }

    /* Mouse only (hover-capable fine pointer): the ring jumps out — wider
       and thicker — so it reads as something you can grab, and the playhead
       dot appears. Touch layouts keep the slim display ring. */
    @media (hover: hover) and (pointer: fine) {
      :host([seekable]) .progress-ring,
      :host([seekable]) .progress-dot {
        transition: width 180ms ease, height 180ms ease, --_pb-ring-w 180ms ease, opacity 150ms ease;
      }

      :host([seekable]) button:hover {
        --_pb-ring-size: calc(var(--_pb-size) + var(--adn-playbutton-progress-gap, 8px) + var(--adn-playbutton-progress-hover-grow, 12px));
        --_pb-ring-w: var(--adn-playbutton-progress-width-hover, 10px);
      }

      :host([seekable]) button:hover .progress-dot {
        opacity: 1;
      }
    }

    @keyframes pb-spin {
      to { transform: translate(-50%, -50%) rotate(360deg); }
    }

    @media (prefers-reduced-motion: reduce) {
      .spinner { animation-duration: 1.4s; }
      .progress-ring, .progress-dot { transition: none; }
    }
  `
}
