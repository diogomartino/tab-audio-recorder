# Chrome Web Store submission

Everything to paste into the developer dashboard (https://chrome.google.com/webstore/devconsole), field by field.

## Package

Upload `dist/tab-audio-recorder-1.0.0.zip` (create it with `./build.sh` from the project folder).

## Store listing tab

**Name** (from the manifest): Tab Audio Recorder

**Summary** (from the manifest, max 132 characters):
Record the audio playing in a tab, then trim, level and export it as WAV or MP3. Everything stays on your computer.

**Description:**

```
Record the sound from any browser tab, then edit and export it without leaving Chrome.

RECORD
• One click records the audio of the current tab: lectures, podcasts, live streams, meetings, web apps.
• Pause and resume while recording, with a timer and live level meter.
• Choose Opus (small files), Opus high quality, or lossless.
• Recording keeps going after you close the popup.

EDIT
• A real waveform editor: drag to select, drag the edges to adjust, click to move the playhead.
• Zoom with Ctrl+scroll or the toolbar, and pan with the overview strip.
• Selection edges can snap to the nearest quiet spot so cuts don't click.
• Delete parts, undo and redo, loop the selection, play at 0.5× to 2× speed.
• Mark several regions and export them all at once.

SOUND
• "Max peak" makes it as loud as possible without clipping.
• "Loudness" evens out quiet recordings, with a built-in limiter that prevents distortion.
• Manual volume and fade in / fade out.

EXPORT
• WAV or MP3 (128 to 320 kbps), stereo or mono, original or reduced sample rate.
• Download, or drag the file straight into a folder.

PRIVATE BY DESIGN
• Recordings are stored only in your browser on your computer.
• No accounts, no uploads, no analytics, no network requests.

Keyboard shortcuts: Space play/pause, R add region, Del delete selection, Ctrl+Z undo, S zoom to selection, 0 fit all.

Please only record content you have the right to record.
```

**Category:** Tools

**Language:** English

**Graphic assets** (all in this folder):

| Field | File |
|---|---|
| Store icon (128×128) | `icon-128.png` |
| Screenshots (1280×800), in this order | `screenshot-1-editor.png`, `screenshot-2-editor-light.png`, `screenshot-3-popup.png` |
| Small promo tile (440×280) | `promo-small-440x280.png` |
| Marquee promo tile (1400×560, optional) | `promo-marquee-1400x560.png` |

**Homepage / support URL:** your repository or project page (optional).

## Privacy practices tab

**Single purpose:**
Records the audio of a browser tab the user chooses, and lets the user trim and export that recording as an audio file.

**Permission justifications:**

- **tabCapture:** Needed to capture the audio stream of the tab the user chooses to record. Capture starts only when the user clicks "Record this tab".
- **offscreen:** The recording runs in an offscreen document so it continues after the popup closes. MV3 service workers cannot use MediaRecorder.
- **activeTab:** Identifies the tab the user is on when they click the extension, so that tab is the one recorded and its title can be used to name the recording.
- **unlimitedStorage:** Recordings are kept locally in IndexedDB until the user exports or deletes them. Long recordings (for example an hour-long lecture in lossless quality) exceed the default storage quota.

**Remote code:** No, I am not using remote code. (All scripts, including the MP3 encoder, are bundled in the package.)

**Data usage:** Do not tick any data type. The extension does not collect or transmit user data.

Tick all three certifications:
- I do not sell or transfer user data to third parties, outside of the approved use cases.
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
- I do not use or transfer user data to determine creditworthiness or for lending purposes.

**Privacy policy URL:** host `PRIVACY.md` publicly (for example in a public GitHub repository or as a GitHub Gist) and paste its link.

## Distribution tab

Visibility: Public (or Unlisted for a soft launch). Regions: all.

## Before you submit

- [ ] Load `dist/` unzipped in `chrome://extensions` (Developer mode → Load unpacked on an extracted copy) and test: record, pause/resume, stop, editor opens, cut, export WAV and MP3, drag out, delete from popup.
- [ ] Bump `version` in `manifest.json` for every later upload.
- [ ] Keep YouTube, Spotify or "download music" out of the name, description and screenshots. Store policy rejects tools pitched at downloading copyrighted media.
