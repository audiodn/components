# Changelog

## 0.8.0

### Added

- Player host events on the element (bubbling, composed): `adn-play`, `adn-pause`, `adn-ended`, `adn-timeupdate` (≤ every 250 ms), `adn-track-change`, `adn-output-selected`. Each carries `{ trackId, output, isPreview, currentTime, duration }`, so pages can track listens or prompt a purchase when a preview ends.
- Uploader `upload-progress` event `{ file, trackId, progress, loaded, total }`. The recorder's `upload-progress` now also carries `progress` (same value as `percent`).
- `REFERENCE.md` and `reference.json` (exported as `@audiodn/components/reference.json`): every attribute, event, and `--adn-*` variable, generated from source (`npm run reference`; tests fail when stale).

### Fixed

- Uploader accepts audio files with an empty or generic MIME type by extension (e.g. `.flac` / `.m4a` on Windows, `.opus` on older Safari).
- Uploader error messages are localized (en, fr, es, de).
- Preview detection uses the output type and a valid capture window, so full outputs that carry metadata are never clipped and malformed preview data no longer breaks playback.
- Internal seek events are composed.
- Settings-menu icon color variable is `--adn-settingsmenu-color-icon` (the misspelled `--adn-settingsmenur-color-icon` still works).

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
