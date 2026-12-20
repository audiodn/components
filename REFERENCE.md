# Reference

Generated from source by `npm run reference` for @audiodn/components 0.8.0. Do not edit by hand.

## `<audiodn-player>`

Load: `https://unpkg.com/@audiodn/components@0.8.0/dist/player.js`

| Attribute | Type | Default | Description |
| --- | --- | --- | --- |
| `play-session-id` | string |  | Server-minted play session id. Use this or `api-key`, not both. |
| `api-key` | string |  | Scoped Client-Side Player key; the player creates its own play sessions. Use this or `play-session-id`. Never an API Access key. Not reflected, so it does not appear in serialized HTML. |
| `scope` | string |  | What to play: `track` or `collection`. |
| `id` | string |  | Track or collection id matching `scope`. |
| `variants` (deprecated) | string |  | Use `outputs`. Still accepted so existing embeds keep working. When both are set, this deprecated value wins. |
| `output-indexes` (deprecated) | string |  | Use `outputs`. Still accepted. Ignored when `outputs` or `variants` is set. |
| `outputs` | string |  | Comma-separated delivery outputs, in priority order. The first is selected by default. |
| `size` | string | `regular` | Default-layout size: `regular`, `small`, or `x-small`. |
| `variant` | 'default' \| 'inline' | `default` | Layout variant. `default` is the full player; `inline` is a compact play/pause button (with a progress ring) plus the settings menu, leaving the host page to present any track information itself. |
| `height` | number |  | Play-button size (px) for the `inline` variant. Ignored otherwise. |
| `theme` | string | `auto` | `auto` (follows the OS), `dark`, or `light`. |
| `locale` | string | `en` | UI language: `en`, `fr`, `es`, or `de`. |
| `volume` | number | `0.7` | Initial volume, 0–1. The listener's last volume is remembered across players. |
| `autoplay` | boolean | `false` | Start playing once loaded (browsers may block autoplay with sound). |
| `downloadable` | boolean | `false` | Client-side download default. The API key's is_downloadable is the real, server-enforced gate: the session stores (key AND this), so setting this to true can never enable downloads the key forbids. When the key forbids it the download endpoint returns 403 and we surface a localized notification. |
| `session-ttl` | number |  | api-key mode: play session length in seconds. Sessions refresh automatically before they expire. |
| `waveform-variant` | string | `vertical` | Waveform style: `vertical`, `reflection`, or `wavy`. |
| `waveform-height` | number | `120` | Waveform height in px. |
| `waveform-line-width` | number | `2` | Waveform bar width in px. |
| `waveform-line-color` | string | `#888888` | Waveform bar color. |
| `waveform-gap` | number | `3` | Gap between waveform bars in px. |
| `waveform-scale-strength` | number | `0.4` | How strongly quiet passages are scaled up (0–1). |

Events: `adn-ended`, `adn-output-selected`, `adn-pause`, `adn-play`, `adn-session-expired`, `adn-session-refreshed`, `adn-timeupdate`, `adn-track-change`

## `<audiodn-uploader>`

Load: `https://unpkg.com/@audiodn/components@0.8.0/dist/uploader.js`

| Attribute | Type | Default | Description |
| --- | --- | --- | --- |
| `upload-session-id` | string |  | Server-minted upload session id. Use this or `api-key`, not both. |
| `api-key` | string |  | Scoped Client-Side Uploader key; the component creates its own upload sessions. Never an API Access key. |
| `collection-id` | string |  | Collection that receives the files, when the key or session is not already collection-scoped. |
| `accent-color` | string | `#fe008a` | Accent color (hex) for buttons and progress. |
| `theme` | string | `auto` | `auto` (follows the OS), `dark`, or `light`. |
| `locale` | string | `en` | UI language: `en`, `fr`, `es`, or `de`. |
| `disabled` | boolean | `false` | Disable selecting and dropping files. |
| `limit` | number | `0` | Max number of files that may be uploaded while this component instance is mounted. `0` / unset = unlimited. Counts every file accepted into the queue for the lifetime of the element (completed uploads still count after they leave the UI). Refreshing the page resets the counter. |

Events: `adn-session-expired`, `adn-session-refreshed`, `file-uploaded`, `files-selected`, `session-error`, `upload-progress`

## `<audiodn-recorder>`

Load: `https://unpkg.com/@audiodn/components@0.8.0/dist/recorder.js`

| Attribute | Type | Default | Description |
| --- | --- | --- | --- |
| `upload-session-id` | string |  | Server-minted upload session id. Use this or `api-key`, not both. |
| `api-key` | string |  | Scoped Client-Side Uploader key; the component creates its own upload sessions. Never an API Access key. |
| `collection-id` | string |  | Collection that receives the recording, when the key or session is not already collection-scoped. |
| `accent-color` | string | `#fe008a` | Accent color (hex) for buttons and the level meter. |
| `theme` | string | `auto` | `auto` (follows the OS), `dark`, or `light`. |
| `locale` | string | `en` | UI language: `en`, `fr`, `es`, or `de`. |
| `disabled` | boolean | `false` | Disable recording. |
| `max-duration` | number | `0` | Max recording length in seconds. `0` = unlimited. |
| `countdown` | number | `3` | Pre-record countdown length (e.g. `3` → 3‑2‑1). `0` skips the countdown and starts recording immediately. |
| `auto-hide` | boolean | `false` | When true, the host is set to `display: none` after a successful upload. Hosts can clear the inline style (or remove/re-add the element) to show it again. |
| `variant` | string | `panel` | Layout: `panel` (default), `regular`, or `inline` (a single button with a live voice-level ring). |
| `height` | number | `56` | Button size (px) for the `inline` variant. Buttons are square (width = height). |
| `codec` | string | `opus` | Capture codec (matches AudioDN transcode output presets). Supported: `opus` (default), `aac`. Unsupported values fall back to `opus`. |
| `bitrate` | number | `64` | Target audio bitrate in kbps (`audioBitsPerSecond`). Default `64`. Values outside 8–320 fall back to the default. If the browser rejects the bitrate, recording continues without an explicit bitrate. |
| `stereo` | boolean | `false` | When true, request stereo capture. Default `false` (mono) for voice. |

Events: `adn-session-expired`, `adn-session-refreshed`, `file-uploaded`, `recording-discarded`, `recording-started`, `recording-stopped`, `session-error`, `upload-progress`

## `<audiodn-waveform>`

Load: `https://unpkg.com/@audiodn/components@0.8.0/dist/waveform.js`

| Attribute | Type | Default | Description |
| --- | --- | --- | --- |
| `height` | number | `120` | Height in px. |
| `line-color` | string | `#888888` | Bar color. |
| `line-width` | number | `2` | Bar width in px. |
| `gap` | number | `3` | Gap between bars in px. |
| `variant` | string | `vertical` | Style: `vertical`, `reflection`, or `wavy`. |
| `locale` | string | `en` | Language for accessible labels: `en`, `fr`, `es`, or `de`. |
| `scale-strength` | number | `0.4` | How strongly quiet passages are scaled up (0–1). |
| `reflection-angle` | number | `45` | Max lean of the reflection in degrees (reached at 0% / 100% progress). |
| `reflection-size` | number | `0.25` | Reflection height as a fraction of the main waveform height. |
| `reflection-opacity` | number | `0.55` | Opacity of the reflection at the baseline (fades to 0 downward). |
| `highlight-from` | number | `0` | Start of the highlighted range (0–1). |
| `highlight-width` | number | `1` | Width of the highlighted range (0–1). |
| `min` | number | `0` | Start of the visible range (0–1). |
| `max` | number | `1` | End of the visible range (0–1). |
| `duration` | number | `0` | Track length in seconds (for accessible labels). |
| `progress` | number | `0` | Playback position (0–1); bars before it use the progress color. |

Events: none

## CSS custom properties

Set on the element or any ancestor; they cross the shadow DOM.

- **global**: `--adn-animation-speed`, `--adn-animation-speed-short`, `--adn-bg`, `--adn-bg-light`, `--adn-border-color`, `--adn-box-shadow`, `--adn-color-accent`, `--adn-color-accent-alt`, `--adn-color-accent-dark`, `--adn-color-accent-light`, `--adn-color-accent-rgb`, `--adn-color-error`, `--adn-color-error-light`, `--adn-color-font`, `--adn-color-font-muted`, `--adn-color-highlight`, `--adn-font-family`, `--adn-gap`, `--adn-height-slider`, `--adn-icon-size`, `--adn-inline-padding`, `--adn-loader-size`, `--adn-loader-thickness`, `--adn-main-border`, `--adn-padding`, `--adn-radius`, `--adn-row-controls`, `--adn-row-info`, `--adn-row-progress`, `--adn-text-large`, `--adn-text-regular`, `--adn-text-small`, `--adn-thumb-size`, `--adn-thumb-size-hover`, `--adn-volume-max-width`, `--adn-width-highlight`, `--adn-width-slider`
- **coverart**: `--adn-coverart-bg`, `--adn-coverart-bg-placeholder`, `--adn-coverart-border`, `--adn-coverart-box-shadow`, `--adn-coverart-color-font`, `--adn-coverart-color-placeholder`, `--adn-coverart-filter`, `--adn-coverart-height`, `--adn-coverart-padding`, `--adn-coverart-radius`, `--adn-coverart-size`, `--adn-coverart-transform`, `--adn-coverart-transition`, `--adn-coverart-width`
- **notification**: `--adn-notification-bg-error`, `--adn-notification-bg-info`, `--adn-notification-bg-success`, `--adn-notification-bg-warning`, `--adn-notification-box-shadow`, `--adn-notification-font-size`, `--adn-notification-gap`, `--adn-notification-padding`, `--adn-notification-radius`
- **playbutton**: `--adn-playbutton-bg`, `--adn-playbutton-bg-error`, `--adn-playbutton-border`, `--adn-playbutton-box-shadow`, `--adn-playbutton-color`, `--adn-playbutton-color-error`, `--adn-playbutton-height`, `--adn-playbutton-padding`, `--adn-playbutton-progress-boundary`, `--adn-playbutton-progress-color`, `--adn-playbutton-progress-dot-border`, `--adn-playbutton-progress-gap`, `--adn-playbutton-progress-hover-grow`, `--adn-playbutton-progress-track`, `--adn-playbutton-progress-unavailable`, `--adn-playbutton-progress-width`, `--adn-playbutton-progress-width-hover`, `--adn-playbutton-radius`, `--adn-playbutton-size`, `--adn-playbutton-touch`, `--adn-playbutton-transform`, `--adn-playbutton-transition`, `--adn-playbutton-width`, `--adn-playbutton-width-icon`
- **playtime**: `--adn-playtime-bg`, `--adn-playtime-border`, `--adn-playtime-box-shadow`, `--adn-playtime-color-font`, `--adn-playtime-color-font-elapsed`, `--adn-playtime-color-font-separator`, `--adn-playtime-font-size`, `--adn-playtime-gap`, `--adn-playtime-height`, `--adn-playtime-padding`, `--adn-playtime-radius`, `--adn-playtime-width`
- **progress**: `--adn-progress-bg`, `--adn-progress-border`, `--adn-progress-border-slider`, `--adn-progress-border-thumb`, `--adn-progress-box-shadow`, `--adn-progress-color-highlight`, `--adn-progress-color-slider`, `--adn-progress-color-thumb`, `--adn-progress-height`, `--adn-progress-padding`, `--adn-progress-padding-input`, `--adn-progress-radius`, `--adn-progress-radius-slider`, `--adn-progress-radius-thumb`, `--adn-progress-size-thumb`, `--adn-progress-size-thumb-hover`, `--adn-progress-transition-thumb`, `--adn-progress-width`
- **settingsmenu**: `--adn-settingsmenu-bg`, `--adn-settingsmenu-bg-popover`, `--adn-settingsmenu-bg-toggle`, `--adn-settingsmenu-border`, `--adn-settingsmenu-border-popover`, `--adn-settingsmenu-box-shadow`, `--adn-settingsmenu-box-shadow-popover`, `--adn-settingsmenu-color-check`, `--adn-settingsmenu-color-highlight`, `--adn-settingsmenu-color-icon`, `--adn-settingsmenu-color-item`, `--adn-settingsmenu-font-size`, `--adn-settingsmenu-min-touch`, `--adn-settingsmenu-min-width-popover`, `--adn-settingsmenu-padding`, `--adn-settingsmenu-padding-item`, `--adn-settingsmenu-padding-popover`, `--adn-settingsmenu-radius`, `--adn-settingsmenu-radius-item`, `--adn-settingsmenu-radius-popover`, `--adn-settingsmenu-size-width`
- **tracklist**: `--adn-tracklist-bg`, `--adn-tracklist-border`, `--adn-tracklist-box-shadow`, `--adn-tracklist-color-font`, `--adn-tracklist-color-highlight`, `--adn-tracklist-color-highlight-indicator`, `--adn-tracklist-color-number`, `--adn-tracklist-color-number-active`, `--adn-tracklist-color-slider`, `--adn-tracklist-color-thumb`, `--adn-tracklist-gap`, `--adn-tracklist-gap-number`, `--adn-tracklist-max-height`, `--adn-tracklist-padding`, `--adn-tracklist-padding-item`, `--adn-tracklist-radius`, `--adn-tracklist-radius-thumb`, `--adn-tracklist-size-highlight`, `--adn-tracklist-transition`, `--adn-tracklist-width-number`, `--adn-tracklist-width-scrollbar`
- **tracktitle**: `--adn-tracktitle-bg`, `--adn-tracktitle-border`, `--adn-tracktitle-box-shadow`, `--adn-tracktitle-color-fg`, `--adn-tracktitle-color-fg-subtitle`, `--adn-tracktitle-font-size`, `--adn-tracktitle-font-size-subtitle`, `--adn-tracktitle-gap`, `--adn-tracktitle-padding`, `--adn-tracktitle-radius`, `--adn-tracktitle-width`
- **volumecontrol**: `--adn-volumecontrol-bg`, `--adn-volumecontrol-border`, `--adn-volumecontrol-border-slider`, `--adn-volumecontrol-border-thumb`, `--adn-volumecontrol-box-shadow`, `--adn-volumecontrol-color-highlight`, `--adn-volumecontrol-color-icon`, `--adn-volumecontrol-color-slider-bg`, `--adn-volumecontrol-color-thumb`, `--adn-volumecontrol-gap`, `--adn-volumecontrol-height-slider`, `--adn-volumecontrol-padding`, `--adn-volumecontrol-padding-slider`, `--adn-volumecontrol-radius`, `--adn-volumecontrol-radius-slider`, `--adn-volumecontrol-radius-thumb`, `--adn-volumecontrol-size-icon`, `--adn-volumecontrol-size-thumb`, `--adn-volumecontrol-size-thumb-hover`, `--adn-volumecontrol-transition-thumb`, `--adn-volumecontrol-width`
- **waveform**: `--adn-waveform-bg`, `--adn-waveform-border`, `--adn-waveform-color-playhead`, `--adn-waveform-padding`, `--adn-waveform-playhead-width`, `--adn-waveform-radius`
