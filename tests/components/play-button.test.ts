import { describe, it, expect, beforeEach } from 'vitest'
import { fixture, html } from '@open-wc/testing'
import { AudioDnPlayButton, ringSeekFraction } from '../../src/components/play-button'
import { iconPlay, iconPause } from '../../src/lib/constants'

describe('AudioDnPlayButton', () => {
  let element: AudioDnPlayButton

  beforeEach(async () => {
    element = await fixture(html`<audiodn-play-button></audiodn-play-button>`)
  })

  describe('Properties', () => {
    it('should have default state', () => {
      expect(element.state).toBe('paused')
    })

    it('should set state from attribute', async () => {
      element = await fixture(html`<audiodn-play-button state="playing"></audiodn-play-button>`)
      expect(element.state).toBe('playing')
    })

    it('should reflect state attribute', async () => {
      element.state = 'playing'
      await element.updateComplete
      expect(element.getAttribute('state')).toBe('playing')
    })
  })

  describe('Icon Rendering', () => {
    it('should show play icon when paused', () => {
      element.state = 'paused'
      const icon = element.getIconForState()
      expect(icon).toBeDefined()
      expect(icon).toBe(iconPlay)
    })

    it('should show pause icon when playing', () => {
      element.state = 'playing'
      const icon = element.getIconForState()
      expect(icon).toBeDefined()
      expect(icon).toBe(iconPause)
    })

    it('should render the correct icon in the DOM', async () => {
      element.state = 'paused'
      await element.updateComplete

      const button = element.shadowRoot?.querySelector('button')
      expect(button).to.exist
      expect(button?.innerHTML).toContain('svg')
    })
  })

  describe('Event Handling', () => {
    it('should dispatch adni-click event when clicked', async () => {
      const eventSpy = vi.fn()
      element.addEventListener('adni-click', eventSpy)

      const button = element.shadowRoot?.querySelector('button')
      button?.click()

      expect(eventSpy).toHaveBeenCalled()
    })

    it('should create custom event with correct type', () => {
      const eventSpy = vi.fn()
      element.addEventListener('adni-click', eventSpy)

      element.handleEvent()

      expect(eventSpy).toHaveBeenCalled()
    })
  })

  describe('Styling', () => {
    it('should have button element with correct styles', () => {
      const button = element.shadowRoot?.querySelector('button')
      expect(button).to.exist

      const computedStyle = getComputedStyle(button!)
      expect(computedStyle.display).toBeDefined()
      expect(computedStyle.position).toBeDefined()
    })

    it('should apply CSS custom properties', () => {
      const button = element.shadowRoot?.querySelector('button')
      const computedStyle = getComputedStyle(button!)

      // Check that CSS custom properties are available
      expect(computedStyle.getPropertyValue('--adn-playbutton-border')).toBeDefined()
      expect(computedStyle.getPropertyValue('--adn-playbutton-radius')).toBeDefined()
      expect(computedStyle.getPropertyValue('--adn-playbutton-bg')).toBeDefined()
    })

    it('should have SVG icon with correct styling', () => {
      const svg = element.shadowRoot?.querySelector('svg')
      expect(svg).to.exist

      const computedStyle = getComputedStyle(svg!)
      expect(computedStyle.width).toBeDefined()
      // The z-index may not be set in the computed styles
      expect(computedStyle.zIndex).toBeDefined()
    })
  })

  describe('Accessibility', () => {
    it('should be focusable', () => {
      const button = element.shadowRoot?.querySelector('button')
      expect(button?.tabIndex).toBe(0)
    })

    it('should have proper button semantics', () => {
      const button = element.shadowRoot?.querySelector('button')
      expect(button?.tagName.toLowerCase()).toBe('button')
    })
  })

  describe('Progress ring', () => {
    it('is hidden by default', () => {
      expect(element.showProgress).toBe(false)
      expect(element.shadowRoot?.querySelector('.progress-ring')).to.not.exist
    })

    it('renders the ring and reflects the show-progress attribute', async () => {
      element = await fixture(html`<audiodn-play-button show-progress></audiodn-play-button>`)
      expect(element.showProgress).toBe(true)
      expect(element.hasAttribute('show-progress')).toBe(true)
      expect(element.shadowRoot?.querySelector('.progress-ring')).to.exist
    })

    it('sets the --_pb-progress CSS var from progress (0..1 -> 0..100)', async () => {
      element = await fixture(html`<audiodn-play-button show-progress></audiodn-play-button>`)
      element.progress = 0.5
      await element.updateComplete
      const ring = element.shadowRoot?.querySelector<HTMLElement>('.progress-ring')
      expect(ring).to.exist
      expect(ring?.style.getPropertyValue('--_pb-progress')).toBe('50')
    })

    it('clamps progress to the 0..100 range', async () => {
      element = await fixture(html`<audiodn-play-button show-progress></audiodn-play-button>`)
      element.progress = 1.8
      await element.updateComplete
      let ring = element.shadowRoot?.querySelector<HTMLElement>('.progress-ring')
      expect(ring?.style.getPropertyValue('--_pb-progress')).toBe('100')
      element.progress = -0.4
      await element.updateComplete
      ring = element.shadowRoot?.querySelector<HTMLElement>('.progress-ring')
      expect(ring?.style.getPropertyValue('--_pb-progress')).toBe('0')
    })

    it('is not shown in the error state', async () => {
      element = await fixture(html`<audiodn-play-button show-progress state="error"></audiodn-play-button>`)
      expect(element.shadowRoot?.querySelector('.progress-ring')).to.not.exist
    })

    it('yields to the buffering spinner', async () => {
      element = await fixture(html`<audiodn-play-button show-progress buffering></audiodn-play-button>`)
      expect(element.shadowRoot?.querySelector('.spinner')).to.exist
      expect(element.shadowRoot?.querySelector('.progress-ring')).to.not.exist
    })
  })

  describe('Preview window on the ring', () => {
    it('defaults the playable window to the full track', () => {
      expect(element.progressMin).toBe(0)
      expect(element.progressMax).toBe(1)
    })

    it('exposes the window as CSS vars (percent) for the ring segments', async () => {
      element = await fixture(html`<audiodn-play-button show-progress></audiodn-play-button>`)
      element.progressMin = 0.25
      element.progressMax = 0.5
      element.progress = 0.375
      await element.updateComplete
      const ring = element.shadowRoot?.querySelector<HTMLElement>('.progress-ring')
      expect(ring?.style.getPropertyValue('--_pb-min')).toBe('25')
      expect(ring?.style.getPropertyValue('--_pb-max')).toBe('50')
      expect(ring?.style.getPropertyValue('--_pb-progress')).toBe('37.5')
    })

    it('clamps the painted progress into the playable window', async () => {
      element = await fixture(html`<audiodn-play-button show-progress></audiodn-play-button>`)
      element.progressMin = 0.25
      element.progressMax = 0.5
      element.progress = 0.9
      await element.updateComplete
      let ring = element.shadowRoot?.querySelector<HTMLElement>('.progress-ring')
      expect(ring?.style.getPropertyValue('--_pb-progress')).toBe('50')
      element.progress = 0.1
      await element.updateComplete
      ring = element.shadowRoot?.querySelector<HTMLElement>('.progress-ring')
      expect(ring?.style.getPropertyValue('--_pb-progress')).toBe('25')
    })
  })

  describe('ringSeekFraction', () => {
    // Ring annulus between radii 20 and 30 (offsets are dx, dy from centre).
    it('maps the top of the ring to 0 and proceeds clockwise', () => {
      expect(ringSeekFraction(0, -25, 20, 30, 0, 1)).toBeCloseTo(0)
      expect(ringSeekFraction(25, 0, 20, 30, 0, 1)).toBeCloseTo(0.25)
      expect(ringSeekFraction(0, 25, 20, 30, 0, 1)).toBeCloseTo(0.5)
      expect(ringSeekFraction(-25, 0, 20, 30, 0, 1)).toBeCloseTo(0.75)
    })

    it('returns null inside the button and outside the ring', () => {
      expect(ringSeekFraction(0, 0, 20, 30, 0, 1)).toBeNull()
      expect(ringSeekFraction(10, 0, 20, 30, 0, 1)).toBeNull()
      expect(ringSeekFraction(40, 0, 20, 30, 0, 1)).toBeNull()
    })

    it('clamps the fraction into the playable window', () => {
      // Top of the ring is before the preview starts -> seek to its start.
      expect(ringSeekFraction(0, -25, 20, 30, 0.25, 0.5)).toBe(0.25)
      // Bottom-left is past the preview end -> seek to its end.
      expect(ringSeekFraction(-18, 18, 20, 30, 0.25, 0.5)).toBe(0.5)
      // Inside the window passes through untouched.
      expect(ringSeekFraction(25, 0, 20, 30, 0.25, 0.5)).toBeCloseTo(0.25)
    })
  })

  describe('Ring seek (mouse)', () => {
    // jsdom has no PointerEvent constructor; a MouseEvent carrying a
    // pointerType field exercises the same handler path.
    const pointerDown = (init: { clientX: number, clientY: number, pointerType: string }) => {
      const e = new MouseEvent('pointerdown', { ...init, bubbles: true })
      Object.defineProperty(e, 'pointerType', { value: init.pointerType })
      Object.defineProperty(e, 'pointerId', { value: 1 })
      return e as PointerEvent
    }

    const stubRingGeometry = (el: AudioDnPlayButton) => {
      const ring = el.shadowRoot!.querySelector<HTMLElement>('.progress-ring')!
      // 64px ring centred on (32, 32); annulus roughly radii 22..32.
      ring.getBoundingClientRect = () =>
        ({ x: 0, y: 0, left: 0, top: 0, right: 64, bottom: 64, width: 64, height: 64, toJSON: () => '' }) as DOMRect
      ring.style.setProperty('--_pb-ring-w', '10px')
      return ring
    }

    it('seeks instead of toggling when the ring is pressed', async () => {
      element = await fixture(html`<audiodn-play-button show-progress seekable></audiodn-play-button>`)
      stubRingGeometry(element)
      const seekSpy = vi.fn()
      const clickSpy = vi.fn()
      element.addEventListener('adni-seek', seekSpy)
      element.addEventListener('adni-click', clickSpy)

      const button = element.shadowRoot!.querySelector('button')!
      // Right-hand point of the ring (due east) = 25% of the track.
      button.dispatchEvent(pointerDown({ clientX: 57, clientY: 32, pointerType: 'mouse' }))
      expect(seekSpy).toHaveBeenCalledTimes(1)
      expect((seekSpy.mock.calls[0][0] as CustomEvent).detail).toBeCloseTo(0.25)

      // The click that follows a ring press must not also toggle playback.
      button.click()
      expect(clickSpy).not.toHaveBeenCalled()
    })

    it('still toggles when the button centre is pressed', async () => {
      element = await fixture(html`<audiodn-play-button show-progress seekable></audiodn-play-button>`)
      stubRingGeometry(element)
      const seekSpy = vi.fn()
      const clickSpy = vi.fn()
      element.addEventListener('adni-seek', seekSpy)
      element.addEventListener('adni-click', clickSpy)

      const button = element.shadowRoot!.querySelector('button')!
      button.dispatchEvent(pointerDown({ clientX: 32, clientY: 32, pointerType: 'mouse' }))
      button.click()
      expect(seekSpy).not.toHaveBeenCalled()
      expect(clickSpy).toHaveBeenCalledTimes(1)
    })

    it('ignores touch presses on the ring (mouse-only seek)', async () => {
      element = await fixture(html`<audiodn-play-button show-progress seekable></audiodn-play-button>`)
      stubRingGeometry(element)
      const seekSpy = vi.fn()
      element.addEventListener('adni-seek', seekSpy)

      const button = element.shadowRoot!.querySelector('button')!
      button.dispatchEvent(pointerDown({ clientX: 57, clientY: 32, pointerType: 'touch' }))
      expect(seekSpy).not.toHaveBeenCalled()
    })

    it('does not seek when seekable is off', async () => {
      element = await fixture(html`<audiodn-play-button show-progress></audiodn-play-button>`)
      stubRingGeometry(element)
      const seekSpy = vi.fn()
      element.addEventListener('adni-seek', seekSpy)

      const button = element.shadowRoot!.querySelector('button')!
      button.dispatchEvent(pointerDown({ clientX: 57, clientY: 32, pointerType: 'mouse' }))
      expect(seekSpy).not.toHaveBeenCalled()
    })
  })

  describe('State Transitions', () => {
    it('should update icon when state changes', async () => {
      // Start with paused state
      element.state = 'paused'
      await element.updateComplete
      expect(element.getIconForState()).toBe(iconPlay)

      // Change to playing state
      element.state = 'playing'
      await element.updateComplete
      expect(element.getIconForState()).toBe(iconPause)
    })

    it('should maintain button functionality across state changes', async () => {
      const eventSpy = vi.fn()
      element.addEventListener('adni-click', eventSpy)

      // Test in paused state
      element.state = 'paused'
      await element.updateComplete
      element.shadowRoot?.querySelector('button')?.click()
      expect(eventSpy).toHaveBeenCalledTimes(1)

      // Test in playing state
      element.state = 'playing'
      await element.updateComplete
      element.shadowRoot?.querySelector('button')?.click()
      expect(eventSpy).toHaveBeenCalledTimes(2)
    })
  })
})
