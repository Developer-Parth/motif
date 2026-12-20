# Motif

A motion-design engine that runs entirely in the browser. Layers, keyframes, draggable bezier easing, and a real video file at the end — rendered frame by frame in a worker, not recorded off the screen.

**[Open it → motif-zeta-cyan.vercel.app](https://motif-zeta-cyan.vercel.app/)**

![Motif editor](docs/editor.png)

## What it does

- **Layers** — rectangles, ellipses, text, imported images. Transform, opacity and blur are animatable.
- **A real timeline** — every property gets its own keyframe channel. Keys drag to retime, double-click a track to set a key at that frame, and the playhead scrubs the same render path that playback uses.
- **Bezier easing you can shape** — click any keyframe and drag its two control handles. Eight presets, plus the exact `cubic-bezier()` readout. The solver is Newton-Raphson with a bisection fallback, accurate to 1e-5.
- **Export to MP4 or WebM** — WebCodecs `VideoEncoder` + `mp4-muxer` / `webm-muxer`, driven from a Web Worker over an `OffscreenCanvas`. The UI stays live while frames encode.
- **Audio** — import a track, place it on the timeline with its own bar, trim both ends, set gain, and see its waveform. Playback runs on the AudioContext clock, so the picture follows the sound instead of drifting against it.
- **Local projects** — the whole sequence, keyframes and imported images, saved in IndexedDB with autosave. Snapshot undo/redo coalesces a drag into one step.

![Easing editor](docs/easing.png)

## Export pipeline

The export path is the part that usually gets faked with a `MediaRecorder` screen capture, so here is exactly what happens:

1. The worker receives a serialisable copy of the project plus image blobs.
2. For each frame it renders into an `OffscreenCanvas` at `project × scale`, using the same `renderFrame()` the preview calls.
3. `VideoFrame` timestamps are computed as `index × 1e6 / fps` microseconds, so frame N is always at exactly `N / fps` seconds.
4. If the project has audio, the timeline is mixed down first with an `OfflineAudioContext`, then encoded with `AudioEncoder` (Opus for WebM, AAC for MP4) and muxed as a second track.
5. Chunks go through a muxer (`avc` in MP4, `V_VP9` in WebM) with a keyframe every two seconds.
6. Back-pressure is honoured: the loop waits while `encoder.encodeQueueSize > 6`.
7. Progress is posted back per frame; the finished `ArrayBuffer` is transferred, not copied.

Measured in headless Chrome 159 on this machine, exporting the demo sequence at 960×540:

| Container | Codec | Frames | Duration | Size | Render + encode |
| --- | --- | --- | --- | --- | --- |
| MP4 | H.264 Main (`avc1.4d0028`) | 60 | 2.000 s | 185,586 B | 351 ms |
| WebM | VP9 (`vp09.00.10.08`) | 30 | 1.000 s | 119,591 B | 377 ms |
| WebM + Opus | VP9 + Opus 48 kHz stereo | 120 | 4.000 s | 213,777 B | 431 ms |

`ffprobe` reads both files back as 60/30 frames at the expected resolution, and frame 45 of the MP4 is the composition, not a black frame.

![Export result](docs/export-result.png)

AAC encoding is not available in every browser — headless Chrome on Linux, which is what the verification runs on, cannot encode AAC at all, while it encodes Opus fine. So an MP4 export of a project with audio checks for AAC first; if it is missing, the export switches to WebM with Opus and the result panel says so in plain words instead of handing back a silent MP4. MP4 with sound works in browsers that can encode AAC.

If `VideoEncoder` is missing, the app falls back to a real-time `MediaRecorder` capture and labels the result as a fallback. The verification run exercises that path too: it produced a 1920x1080 VP9 WebM of 100,968 bytes from a 1 s sequence.

## Timeline model

Each layer holds `base` values plus `channels: { [property]: { keyframes } }`. A keyframe is `{ t, v, easing }`, and the easing on a keyframe shapes the segment that starts at it. Sampling is a binary-free linear scan over a sorted key array — fine for the key counts a motion piece carries — with clamping before the first and after the last key. `hold` easing steps; `linear` is identity; `bezier` runs the solver.

Frame timing is separate from wall time: `frameTime(i, fps) = i × 1000 / fps`, `snapToFrame` rounds to the nearest boundary, and the preview renders whatever frame the clock lands on. That is why the stage HUD can show `30/30 fps` and a dropped-frame count instead of a vague "smooth".

## Shortcuts

| Key | Action |
| --- | --- |
| `space` | play / pause |
| `←` `→` | step one frame (`shift` = ten) |
| `Home` / `End` | jump to start / end |
| `K` | keyframe every animated property at the playhead |
| `⌘Z` / `⇧⌘Z` | undo / redo |
| `⌘D` | duplicate layer |
| `⌘S` | save now |
| `Delete` | delete the selected keyframe, or the layer |
| `[` `]` | zoom the timeline |
| `L` | loop |
| `N` | frame snapping |

## Architecture

```
src/engine/     pure math and rendering, no React
  types.ts      project, layer, channel, keyframe shapes
  easing.ts     cubic-bezier solver and presets
  channel.ts    sampling, keyframe editing
  matrix.ts     2D affine transforms
  scene.ts      resolving a project at a time
  render.ts     canvas drawing and hit testing
  time.ts       frame math
src/state/      store, undo/redo, selection
src/persist/    IndexedDB projects and assets
src/export/     worker, encoder, muxer, client, MediaRecorder fallback
src/ui/         editor surface
scripts/verify.mjs   end-to-end proof in headless Chrome
```

The engine has no DOM dependency beyond `CanvasRenderingContext2D`-shaped contexts, which is what lets the same renderer run in the preview and in the export worker.

## Verification

```bash
npm ci
npm test          # 26 unit tests: easing, channels, transforms, frame math
npm run build
node scripts/verify.mjs   # needs Chrome at /usr/bin/google-chrome or CHROME_PATH
```

`verify.mjs` drives the built app in headless Chrome and checks, in order: WebCodecs availability, an MP4 export (frame count, size, resolution), a WebM export, the MediaRecorder fallback path, audio import, a WebM export carrying an Opus stream, a `volumedetect` check that the exported audio is not silence (mean volume -15.2 dB), save to IndexedDB, edit-then-reload restoring the saved value, undo/redo of a property, keyframe add + undo, image import reaching the canvas (pixel sampled), and the imported asset surviving a page reload. It also writes `docs/editor.png`, `docs/easing.png`, `docs/export-result.png` and `docs/narrow.png`.

Latest run: **15 of 15 checks pass, 0 console errors**.

The same export was repeated against the deployed build at `https://motif-zeta-cyan.vercel.app/`: 60 frames, 185,586 bytes, H.264, 2.000 s, 348 ms render, no console errors.

## Limits, stated plainly

- Audio is clip-based: place, trim, gain. There are no fades, no per-clip automation and no audio effects.
- MP4 with sound depends on the browser having an AAC encoder; where it does not, the export falls back to WebM + Opus and says so.
- Text wraps to the layer width and honours explicit newlines; there are no rich text runs, weights per span or per-character animation.
- The MediaRecorder fallback runs in real time, so a 30 s piece takes 30 s and can drift a few frames long.
- WebM duration metadata omits the final frame's duration (0.967 s read back for a 30-frame 30 fps clip); the MP4 is exact.
- Waveforms are drawn from the decoded file's peaks, so a clip that has never been decoded (a project loaded cold, before play or export) shows a flat line until it is decoded.
- Desktop-first: below 820 px wide the editor shows a notice instead of a squeezed layout.
- Single project per browser profile at a time; no collaboration or cloud sync.

## Run it

```bash
npm install
npm run dev
```

Free to use, MIT licensed.
