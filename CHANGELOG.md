# Changelog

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
