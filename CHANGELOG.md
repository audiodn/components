# Changelog

## 0.7.0

### Added

- Inline player: the progress ring is seekable with a mouse. Hovering widens and thickens the ring (floating over the page, no layout shift) with a playhead dot; click or drag on the ring to seek. Touch presses still toggle play/pause. New theming vars: `--adn-playbutton-progress-width-hover`, `--adn-playbutton-progress-hover-grow`.
- Inline player: preview outputs render as a bounded slice of the ring — only the preview range is solid, the rest of the track is hatched with boundary ticks (`--adn-playbutton-progress-unavailable`, `--adn-playbutton-progress-boundary`), and ring seeking is clamped inside the slice.
- Inline recorder: while recording, the ring around the record button follows the live voice level (fast attack, smooth decay) instead of the fixed pulse, so it is obvious the microphone is hearing you. The fixed pulse remains as the fallback when no analyser is available.

## 0.6.0

### Breaking

- Player `size` scale rotated so the largest layout is the default:
  - old `large` → `regular` (new default)
  - old `regular` → `small`
  - old `small` → `x-small`
  - `large` is no longer a defined size (reserved for a future bigger layout)

Existing embeds that set `size="regular"` or `size="small"` will render one tier larger. Omit `size` (or set `regular`) for the recommended full player.

### Changed

- Cover art still fetches the matching image resolution via an internal layout→image-key map (`coverImageKeyFor`).
- Waveform progress is hidden only on `x-small` (previously `small`).
- Dependencies refreshed within current majors (Lit 3.3.x).
