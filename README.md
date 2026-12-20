# Motif

A motion-design editor that runs in a browser tab and exports a real video file. Layers, keyframes, bezier curves you can drag, an audio track, and a frame-accurate render pipeline that ends in MP4 or WebM.

**[motif-zeta-cyan.vercel.app](https://motif-zeta-cyan.vercel.app/)**

![The Motif editor](docs/editor.png)

[![ci](https://github.com/Developer-Parth/motif/actions/workflows/ci.yml/badge.svg)](https://github.com/Developer-Parth/motif/actions/workflows/ci.yml)

A 30 second demo, recorded from the deployed app: [docs/demo.mp4](docs/demo.mp4). It opens Projects, plays the sequence, drags a bezier handle, adds an audio track with fades, exports, and plays the finished file back.

## What it is

Motif is a small After Effects, built around one hard part: getting the picture and the sound to line up with the clock, then getting that same result into a file. You put shapes, text and images on a canvas, animate their properties with keyframes, shape the motion with bezier curves, lay a track underneath, and press export. The file you get is encoded frame by frame from the same renderer that drew the preview.

It is not a video editor. There is no footage, no cuts, no transitions between clips. It is for titles, lower thirds, animated logos, short loops: the things people usually open a timeline tool for and then export a 4-second clip.

## What it does

**Canvas and layers.** Rectangles with corner radius, ellipses, text, imported images. Each layer has position, scale, rotation, opacity and blur, plus its own in and out point on the timeline.

**Keyframes per property.** Every animatable property has its own channel. A keyframe is a time, a value and an easing curve. Drag a keyframe to retime it, double click a track to set one, press `K` to key everything that is already animated.

**Bezier easing you can shape.** Select a keyframe and two handles appear on a curve. Drag them and the segment that starts at that keyframe changes shape. There are eight presets, the exact `cubic-bezier()` values are printed under the curve, and overshoot is allowed because real motion overshoots.

**Audio.** Import a file, place it on the timeline, trim both ends, set gain, set fade in and fade out. The waveform is drawn from the decoded peaks, and the fades are drawn on top of it.

**Video export.** H.264 in MP4, VP9 in WebM, Opus audio for WebM, AAC for MP4 where the browser can encode it. Rendered off the main thread, with progress, in a worker.

**Local projects.** The sequence, keyframes, images and audio live in IndexedDB. Autosave every 700 ms, a project list, and undo and redo that treat a whole drag as one step.

![Shaping an easing curve](docs/easing.png)

## Why the timeline is clock-driven

Most browser animation loops do this: on every animation frame, add the last frame's delta to a running time. It drifts. A slow frame, a tab that loses focus, a garbage collection pause, and the running time is no longer the time you think it is. Music makes that obvious, because sound does not drift.

Motif keeps one source of truth for time and derives everything from it:

```
elapsed = clock() - startedAt
time    = base + elapsed
frame   = floor(time / 1000 * fps)
```

`clock()` is `AudioContext.currentTime` when the sequence has audio, so the picture follows the audio hardware clock, and `performance.now()` when it does not. The renderer is asked for the frame that time lands on, not for "the next frame", so a dropped frame shows up as a dropped frame instead of silently stretching the sequence. The stage HUD prints the rendered frame rate against the sequence frame rate and a dropped-frame count, which is how you can tell the difference between "smooth" and "actually 30 frames per second".

Scrubbing uses the same path. Dragging the playhead sets the same `time`, the same renderer draws it, so what you see while dragging is exactly what the export will render at that timestamp.

## How the export works

![An export finishing](docs/export-result.png)

1. The project is serialised and sent to a worker, along with image blobs and a mixed audio buffer.
2. Audio is mixed first, on the main thread, with an `OfflineAudioContext`: each clip is scheduled with its offset, length, gain and fade ramps, and the result is a stereo `Float32Array` pair for the whole sequence.
3. The worker encodes audio with `AudioEncoder` (Opus for WebM, AAC for MP4) into the muxer's audio track.
4. For each frame, the worker renders into an `OffscreenCanvas` at project size times the export scale, using the same `renderFrame()` the preview calls.
5. Each frame becomes a `VideoFrame` with a timestamp of exactly `index * 1e6 / fps` microseconds, and is encoded with a keyframe every two seconds.
6. Back-pressure is honoured: the loop waits while `encoder.encodeQueueSize` is above 6, so a fast encoder cannot be flooded by a fast renderer.
7. `mp4-muxer` or `webm-muxer` writes the container. The finished `ArrayBuffer` is transferred to the UI, not copied.

Two container details that are easy to get wrong, and are handled here:

- **MP4 needs AAC, and not every browser can encode it.** Headless Chrome on Linux, which is what the verification runs on, cannot. When a project has audio and the browser cannot encode AAC, the export switches to WebM with Opus and the result panel says so in one sentence, instead of handing back a silent MP4.
- **WebM writes its duration from the last block's timestamp.** With N frames the container reads one frame short. Motif encodes one extra frame at the end, so the container duration matches the sequence exactly. That is why a 4 second WebM reports 121 encoded frames for 120 frames of content.

## What is measured

Numbers from the verification run, all read back from the files with `ffprobe` and `ffmpeg`, not from the app's own counters.

| Export | Codec | Frames | Duration | Size | Render and encode |
| --- | --- | --- | --- | --- | --- |
| MP4, 960x540, no audio | H.264 Main | 60 | 2.000 s | 185,586 B | 460 ms |
| WebM, 960x540, no audio | VP9 | 31 (30 + pad) | 1.000 s | 120,462 B | 440 ms |
| WebM, 960x540, Opus | VP9 + Opus 48 kHz stereo | 121 (120 + pad) | 4.000 s | 213,777 B | 431 ms |
| MediaRecorder fallback | VP9, real time | 30 | 1.186 s | 85,991 B | real time |

The exported audio is checked for signal, not just presence: `volumedetect` reads a mean volume of -15.2 dB on the file with the tone, so it is not silence.

The test suite:

- **34 unit tests** over the parts that are pure math: the bezier solver against 1000 samples (worst error under 1e-5), monotonicity, overshoot, channel clamping and interpolation, keyframe add, replace, retime and remove, transform matrix composition, scene resolution across every frame, frame timing, and the audio gain envelope for fades.
- **16 end-to-end checks** in headless Chrome against the built app: WebCodecs availability, an MP4 export (frame count, size, resolution), a WebM export, the MediaRecorder fallback, audio import, an Opus audio stream in the file, the WebM duration, a volume check that the audio is not silence, a save to IndexedDB, an edit followed by a load that restores the saved value, undo and redo, keyframe add and undo, image import reaching the canvas (a pixel is sampled), and the imported assets surviving a page reload.

```bash
npm ci
npm test
npm run build
node scripts/verify.mjs
```

`verify.mjs` needs Chrome at `/usr/bin/google-chrome`, or set `CHROME_PATH`. It writes its output files and screenshots to `verify-out/`. Point it at a deployment with `BASE_URL=https://motif-zeta-cyan.vercel.app/ node scripts/verify.mjs`.

The screenshots and the demo come from two more scripts: `scripts/screens.mjs` drives the UI and writes `docs/editor.png`, `docs/easing.png`, `docs/export-result.png` and `docs/narrow.png`; `scripts/demo.mjs` records the demo through Chrome's screencast and assembles it with ffmpeg.

## Run it

```bash
npm install
npm run dev
```

Build with `npm run build`; the output in `dist/` is static and can be hosted anywhere. The deployed copy runs on Vercel's free tier and redeploys on every push to `main`.

## Shortcuts

| Key | Action |
| --- | --- |
| `space` | play and pause |
| `←` `→` | step one frame, `shift` for ten |
| `Home` `End` | go to start or end |
| `K` | keyframe every animated property at the playhead |
| `⌘Z` `⇧⌘Z` | undo and redo |
| `⌘D` | duplicate the selected layer |
| `⌘S` | save now |
| `Delete` | delete the selected keyframe, or the layer |
| `[` `]` | zoom the timeline |
| `L` | loop |
| `N` | frame snapping |

## Limits, stated plainly

- Audio is clip based: place, trim, gain, fades. No per-clip automation, no effects, no ducking.
- Text wraps to the layer width and honours newlines. There are no rich text runs and no per-character animation.
- MP4 with sound depends on the browser having an AAC encoder. Where it does not, the export falls back to WebM with Opus and says so.
- The MediaRecorder fallback records in real time and cannot carry the mixed audio track.
- Waveforms come from decoded peaks, so a clip in a project loaded cold shows a flat line until it is decoded on play or export.
- Desktop first: below 820 px wide the editor shows a notice instead of a squeezed layout.
- One project open at a time. No collaboration, no cloud sync, no version history beyond undo.

## Architecture

```
src/engine/     pure math and drawing, no React
  types.ts      project, layer, channel, keyframe, audio clip shapes
  easing.ts     cubic bezier solver and presets
  channel.ts    sampling and keyframe editing
  matrix.ts     2D affine transforms
  scene.ts      resolving a project at a time
  render.ts     canvas drawing and hit testing
  time.ts       frame math
src/audio/      decode, peaks, gain envelopes, offline mix
src/state/      store, undo and redo, selection
src/persist/    IndexedDB projects and assets
src/export/     worker, encoder, muxer, client, MediaRecorder fallback
src/ui/         the editor surface
scripts/        verification, screenshots, tone generator
```

The engine has no DOM dependency beyond a canvas 2D context, which is what lets the same renderer draw the preview and the export frames.

MIT licensed.
