# Tab Audio Recorder

A Chrome extension that records the audio playing in a tab, then lets you trim, level and export it as WAV or MP3. Everything stays on your computer.

![The editor](store/screenshot-1-editor.png)

## Features

**Record**
- One click records the current tab: lectures, podcasts, streams, meetings, web apps.
- Pause and resume, with a timer and a live level meter.
- Opus 128 kbps (small files), Opus 256 kbps (high quality) or lossless.
- Recording continues after the popup closes; the toolbar icon shows REC or II.

**Edit**
- Waveform editor: drag to select, drag the green edges to adjust, click to move the playhead.
- Zoom with Ctrl+scroll or the toolbar, and pan by scrolling or dragging the overview strip.
- Selection edges can snap to the nearest quiet spot, so cuts don't click.
- Delete parts, undo and redo, loop the selection, play at 0.5× to 2×.
- Collect several regions and export them all at once.

**Sound**
- **Max peak:** as loud as possible without clipping.
- **Loudness:** evens out quiet recordings, with a limiter that prevents distortion.
- Manual volume (−12 to +24 dB) and fade in / fade out.

**Export**
- WAV or MP3 (128, 192 or 320 kbps), stereo or mono, original or reduced sample rate.
- Download, or drag the file straight into a folder.

<p>
  <img src="store/screenshot-3-popup.png" width="49%" alt="The popup while recording">
  <img src="store/screenshot-2-editor-light.png" width="49%" alt="The editor in light mode">
</p>

## Install

Requires Chrome 116 or later.

1. Clone this repository.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the repository folder.

## Usage

1. Open the tab you want to record and click the extension's toolbar icon.
2. Pick a quality and click **Record this tab**.
3. Click **Stop** when done. The editor opens in a new tab.
4. Select the part you want, adjust the sound, and click **Export selection**.

Past recordings are listed in the popup; click one to reopen it in the editor.

### Keyboard shortcuts

| Action | Keys |
|---|---|
| Play / pause | Space |
| Select everything | Esc |
| Delete selection | Del |
| Add selection as region | R |
| Undo / redo | Ctrl+Z / Ctrl+Shift+Z |
| Zoom in / out | + / − or Ctrl+scroll |
| Zoom to selection / fit all | S / 0 |
| Playhead to selection start | Home |

## Privacy

Recordings and settings are stored only in your browser (IndexedDB and localStorage). The extension makes no network requests: no accounts, no analytics, no uploads. See [PRIVACY.md](PRIVACY.md).

Please only record content you have the right to record.

## Development

Plain JavaScript modules, with no framework and no build step. Load the folder unpacked and reload the extension after changes.

| File | Role |
|---|---|
| `popup.html` / `popup.js` | Start, pause and stop recording; list recent recordings |
| `background.js` | Service worker: starts the offscreen recorder, updates the toolbar badge and icon, opens the editor |
| `offscreen.html` / `offscreen.js` | Captures the tab with MediaRecorder and saves the result |
| `editor.html` / `editor.js` | Waveform editor, playback, volume, export |
| `audio.js` | Pure audio helpers: peak buckets, loudness stats, quiet-spot search, cutting, WAV/MP3 encoding |
| `db.js` | IndexedDB storage for recordings |
| `ui.js` | Icons and the segmented control |
| `style.css` | Design system: tokens, components, then screen layouts |
| `vendor/lame.min.js` | MP3 encoder ([lamejs](https://github.com/zhuker/lamejs)) |

Run the tests (Node 18+):

```bash
node test.mjs
```

Build the Chrome Web Store package (runs the tests, writes `dist/tab-audio-recorder-<version>.zip`):

```bash
./build.sh
```

Store listing text and images are in [`store/`](store/).

## Third-party code

MP3 export uses [lamejs](https://github.com/zhuker/lamejs), a JavaScript port of the [LAME](https://lame.sourceforge.net) encoder, licensed under the LGPL 3.0. See [`vendor/NOTICE.txt`](vendor/NOTICE.txt).

## AI notice

This project was made entirely with AI.
