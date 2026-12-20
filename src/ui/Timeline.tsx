import { useEffect, useMemo, useRef } from 'react'
import { peaksFor } from '../audio/engine'
import {
  beginGesture,
  endGesture,
  moveKeyframe,
  selectKeyframe,
  selectLayer,
  setLayerWindow,
  selectAudioClip,
  setLoop,
  setPlaying,
  setSnap,
  updateAudioClip,
  setTime,
  setZoom,
  toggleKeyframe,
  useEditor
} from '../state/store'
import type { AudioClip, Layer, PropId } from '../engine/types'
import { clamp, formatTimecode, snapToFrame } from '../engine/time'
import { IconEnd, IconPause, IconPlay, IconStart, IconStepBack, IconStepForward } from './icons'

const PROPS: { id: PropId; label: string }[] = [
  { id: 'x', label: 'x' },
  { id: 'y', label: 'y' },
  { id: 'scaleX', label: 'scaleX' },
  { id: 'scaleY', label: 'scaleY' },
  { id: 'rotation', label: 'rotation' },
  { id: 'opacity', label: 'opacity' },
  { id: 'width', label: 'width' },
  { id: 'height', label: 'height' },
  { id: 'radius', label: 'radius' },
  { id: 'fontSize', label: 'fontSize' },
  { id: 'blur', label: 'blur' }
]

type Row =
  | { key: string; type: 'layer'; layer: Layer }
  | { key: string; type: 'prop'; layer: Layer; prop: PropId }
  | { key: string; type: 'audio'; clip: AudioClip }

type Drag =
  | { kind: 'playhead' }
  | { kind: 'key'; layerId: string; prop: PropId; keyframeId: string }
  | { kind: 'bar'; layerId: string; mode: 'start' | 'end' | 'move'; t0: number; start: number; end: number }
  | { kind: 'audio'; clipId: string; mode: 'start' | 'end' | 'move'; t0: number; start: number; offset: number; duration: number; sourceDuration: number }

export function Timeline() {
  const state = useEditor()
  const { project, time, playing, loop, snap, zoom, selection } = state
  const pxPerMs = zoom / 1000
  const innerRef = useRef<HTMLDivElement>(null)
  const tracksRef = useRef<HTMLDivElement>(null)
  const gutterRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<Drag | null>(null)
  const pxRef = useRef(pxPerMs)
  pxRef.current = pxPerMs

  const ordered = useMemo(() => [...project.layers].reverse(), [project.layers])

  const rows = useMemo<Row[]>(() => {
    const out: Row[] = []
    for (const clip of project.audio ?? []) out.push({ key: `audio:${clip.id}`, type: 'audio', clip })
    for (const layer of ordered) {
      out.push({ key: layer.id, type: 'layer', layer })
      if (layer.id === selection.layerId) {
        for (const prop of PROPS) {
          const channel = layer.channels[prop.id]
          if (channel && channel.keyframes.length > 0) {
            out.push({ key: `${layer.id}:${prop.id}`, type: 'prop', layer, prop: prop.id })
          }
        }
      }
    }
    return out
  }, [ordered, selection.layerId, project.audio])

  const totalWidth = Math.max(600, project.duration * pxPerMs + 48)

  useEffect(() => {
    const move = (event: PointerEvent) => {
      const drag = dragRef.current
      const inner = innerRef.current
      if (!drag || !inner) return
      const rect = inner.getBoundingClientRect()
      const raw = clamp((event.clientX - rect.left) / pxRef.current, 0, project.duration)
      if (drag.kind === 'playhead') {
        setTime(snap ? snapToFrame(raw, project.fps) : raw)
        return
      }
      if (drag.kind === 'key') {
        moveKeyframe(drag.layerId, drag.prop, drag.keyframeId, raw, false)
        return
      }
      if (drag.kind === 'audio') {
        const delta = raw - drag.t0
        if (drag.mode === 'move') {
          const start = clamp(drag.start + delta, 0, Math.max(0, project.duration - drag.duration))
          updateAudioClip(drag.clipId, { start }, false)
          return
        }
        if (drag.mode === 'start') {
          const shift = clamp(delta, -drag.offset, drag.duration - 100)
          updateAudioClip(
            drag.clipId,
            { start: drag.start + shift, offset: drag.offset + shift, duration: drag.duration - shift },
            false
          )
          return
        }
        const grow = clamp(delta, -drag.duration + 100, drag.sourceDuration - drag.offset - drag.duration)
        updateAudioClip(drag.clipId, { duration: drag.duration + grow }, false)
        return
      }
      const delta = raw - drag.t0
      const length = drag.end - drag.start
      if (drag.mode === 'move') {
        const start = clamp(drag.start + delta, 0, project.duration - length)
        setLayerWindow(drag.layerId, start, start + length)
      } else if (drag.mode === 'start') {
        setLayerWindow(drag.layerId, Math.min(raw, drag.end - 1000 / project.fps), drag.end)
      } else {
        setLayerWindow(drag.layerId, drag.start, Math.max(raw, drag.start + 1000 / project.fps))
      }
    }
    const up = () => {
      if (!dragRef.current) return
      const kind = dragRef.current.kind
      dragRef.current = null
      if (kind !== 'playhead') endGesture('Timeline edit')
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
  }, [project.duration, project.fps, snap])

  const timeAt = (clientX: number): number => {
    const inner = innerRef.current
    if (!inner) return 0
    const rect = inner.getBoundingClientRect()
    return clamp((clientX - rect.left) / pxPerMs, 0, project.duration)
  }

  const stepMs = useMemo(() => {
    const options = [50, 100, 200, 250, 500, 1000, 2000, 5000, 10000, 20000]
    return options.find((s) => s * pxPerMs >= 64) ?? 20000
  }, [pxPerMs])

  const ticks = useMemo(() => {
    const out: number[] = []
    for (let t = 0; t <= project.duration; t += stepMs) out.push(t)
    return out
  }, [project.duration, stepMs])

  const step = (frames: number) => {
    setTime(clamp(snapToFrame(time, project.fps) + frames * (1000 / project.fps), 0, project.duration))
  }

  return (
    <section className="timeline">
      <div className="tl-head">
        <div className="transport">
          <button className="icon-btn" title="Go to start (Home)" onClick={() => setTime(0)}>
            <IconStart />
          </button>
          <button className="icon-btn" title="Previous frame (←)" onClick={() => step(-1)}>
            <IconStepBack />
          </button>
          <button className="icon-btn" title="Play / pause (space)" onClick={() => setPlaying(!playing)}>
            {playing ? <IconPause /> : <IconPlay />}
          </button>
          <button className="icon-btn" title="Next frame (→)" onClick={() => step(1)}>
            <IconStepForward />
          </button>
          <button className="icon-btn" title="Go to end (End)" onClick={() => setTime(project.duration)}>
            <IconEnd />
          </button>
        </div>
        <div className="timecode">
          {formatTimecode(snapToFrame(time, project.fps), project.fps)} <span>/ {formatTimecode(project.duration, project.fps)}</span>
        </div>
        <button
          className={`chip${loop ? ' on' : ''}`}
          onClick={() => setLoop(!loop)}
          title="Loop preview"
        >
          Loop
        </button>
        <button
          className={`chip${snap ? ' on' : ''}`}
          onClick={() => setSnap(!snap)}
          title="Snap to frames"
        >
          Snap
        </button>
        <div className="tl-tools">
          <span className="panel-count">zoom</span>
          <input
            className="zoom-slider"
            type="range"
            min={40}
            max={420}
            value={zoom}
            onChange={(event) => setZoom(Number(event.target.value))}
            aria-label="Timeline zoom"
          />
          <span className="panel-count">{Math.round(pxPerMs * 1000)} px/s</span>
        </div>
      </div>
      <div className="tl-body">
        <div className="tl-gutter">
          <div className="tl-gutter-head">TRACKS</div>
          <div
            className="tl-gutter-list"
            ref={gutterRef}
            onWheel={(event) => {
              if (tracksRef.current) tracksRef.current.scrollTop += event.deltaY
            }}
          >
            {rows.map((row) =>
              row.type === 'layer' ? (
                <div
                  key={row.key}
                  className={`tl-gutter-row layer${row.layer.id === selection.layerId ? ' selected' : ''}`}
                  onClick={() => selectLayer(row.layer.id)}
                >
                  <span className="swatch" style={{ background: row.layer.color }} />
                  {row.layer.name}
                </div>
              ) : row.type === 'audio' ? (
                <div
                  key={row.key}
                  className={`tl-gutter-row audio${selection.audioClipId === row.clip.id ? ' selected' : ''}`}
                  onClick={() => selectAudioClip(row.clip.id)}
                >
                  <span className="swatch audio-swatch" />
                  {row.clip.name}
                </div>
              ) : (
                <div
                  key={row.key}
                  className={`tl-gutter-row prop${selection.prop === row.prop ? ' selected' : ''}`}
                  onClick={() => selectLayer(row.layer.id)}
                >
                  {row.prop}
                </div>
              )
            )}
          </div>
        </div>
        <div
          className="tl-tracks"
          ref={tracksRef}
          onScroll={(event) => {
            if (gutterRef.current) gutterRef.current.scrollTop = event.currentTarget.scrollTop
          }}
        >
          <div className="tl-tracks-inner" ref={innerRef} style={{ width: totalWidth }}>
            <div
              className="tl-ruler"
              onPointerDown={(event) => {
                dragRef.current = { kind: 'playhead' }
                setTime(snap ? snapToFrame(timeAt(event.clientX), project.fps) : timeAt(event.clientX))
              }}
            >
              {ticks.map((tick) => (
                <div key={tick} className="tl-ruler-tick" style={{ left: tick * pxPerMs }}>
                  <span className="tl-ruler-label">
                    {stepMs < 1000 ? `${(tick / 1000).toFixed(1)}s` : `${Math.round(tick / 1000)}s`}
                  </span>
                </div>
              ))}
            </div>
            {rows.map((row) =>
              row.type === 'layer' ? (
                <div
                  key={row.key}
                  className={`tl-row${row.layer.id === selection.layerId ? ' selected' : ''}`}
                  onClick={() => selectLayer(row.layer.id)}
                  onDoubleClick={(event) => {
                    const t = snapToFrame(timeAt(event.clientX), project.fps)
                    setTime(t)
                    const layer = row.layer
                    const targets: PropId[] =
                      Object.keys(layer.channels).length > 0
                        ? (Object.keys(layer.channels) as PropId[])
                        : ['x', 'y', 'opacity']
                    for (const prop of targets) toggleKeyframe(layer.id, prop)
                  }}
                >
                  <div
                    className="tl-bar"
                    style={{
                      left: row.layer.start * pxPerMs,
                      width: Math.max(8, (row.layer.end - row.layer.start) * pxPerMs)
                    }}
                    onPointerDown={(event) => {
                      event.stopPropagation()
                      const bar = event.currentTarget.getBoundingClientRect()
                      const offset = event.clientX - bar.left
                      const mode: 'start' | 'end' | 'move' =
                        offset < 7 ? 'start' : offset > bar.width - 7 ? 'end' : 'move'
                      beginGesture()
                      dragRef.current = {
                        kind: 'bar',
                        layerId: row.layer.id,
                        mode,
                        t0: timeAt(event.clientX),
                        start: row.layer.start,
                        end: row.layer.end
                      }
                    }}
                  />
                  {aggregateKeys(row.layer).map((t) => (
                    <span key={t} className="kf readonly" style={{ left: t * pxPerMs }} />
                  ))}
                </div>
              ) : row.type === 'audio' ? (
                <div
                  key={row.key}
                  className={`tl-row audio-row${selection.audioClipId === row.clip.id ? ' selected' : ''}`}
                  onClick={() => selectAudioClip(row.clip.id)}
                >
                  <div
                    className="audio-bar"
                    style={{ left: row.clip.start * pxPerMs, width: Math.max(10, row.clip.duration * pxPerMs) }}
                    onPointerDown={(event) => {
                      event.stopPropagation()
                      selectAudioClip(row.clip.id)
                      const bar = event.currentTarget.getBoundingClientRect()
                      const offsetX = event.clientX - bar.left
                      const mode: 'start' | 'end' | 'move' =
                        offsetX < 7 ? 'start' : offsetX > bar.width - 7 ? 'end' : 'move'
                      beginGesture()
                      dragRef.current = {
                        kind: 'audio',
                        clipId: row.clip.id,
                        mode,
                        t0: timeAt(event.clientX),
                        start: row.clip.start,
                        offset: row.clip.offset,
                        duration: row.clip.duration,
                        sourceDuration: row.clip.sourceDuration
                      }
                    }}
                  >
                    <Waveform clip={row.clip} width={Math.max(10, row.clip.duration * pxPerMs)} />
                  </div>
                </div>
              ) : (
                <div
                  key={row.key}
                  className="tl-row prop-row"
                  onDoubleClick={(event) => {
                    const t = snapToFrame(timeAt(event.clientX), project.fps)
                    setTime(t)
                    toggleKeyframe(row.layer.id, row.prop)
                  }}
                >
                  {(row.layer.channels[row.prop]?.keyframes ?? []).map((kf) => (
                    <span
                      key={kf.id}
                      className={`kf${
                        selection.keyframeId === kf.id && selection.prop === row.prop ? ' selected' : ''
                      }`}
                      style={{ left: kf.t * pxPerMs }}
                      onPointerDown={(event) => {
                        event.stopPropagation()
                        selectKeyframe(row.layer.id, row.prop, kf.id)
                        beginGesture()
                        dragRef.current = {
                          kind: 'key',
                          layerId: row.layer.id,
                          prop: row.prop,
                          keyframeId: kf.id
                        }
                      }}
                    />
                  ))}
                </div>
              )
            )}
            {rows.length === 0 ? <div className="tl-empty">Add a layer to start animating.</div> : null}
            <div className="playhead" style={{ left: time * pxPerMs }}>
              <span className="playhead-head" />
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

function aggregateKeys(layer: Layer): number[] {
  const times = new Set<number>()
  for (const prop of PROPS) {
    const channel = layer.channels[prop.id]
    if (!channel) continue
    for (const kf of channel.keyframes) times.add(Math.round(kf.t))
  }
  return [...times].sort((a, b) => a - b)
}


function Waveform({ clip, width }: { clip: AudioClip; width: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = Math.max(1, Math.round(width * dpr))
    canvas.height = Math.round(22 * dpr)
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, width, 22)
    const peaks = peaksFor(clip.assetId)
    if (!peaks) {
      ctx.fillStyle = 'rgba(236, 236, 237, 0.22)'
      ctx.fillRect(0, 10, width, 2)
      return
    }
    const from = (clip.offset / Math.max(1, clip.sourceDuration)) * peaks.length
    const span = (clip.duration / Math.max(1, clip.sourceDuration)) * peaks.length
    ctx.fillStyle = 'rgba(190, 214, 224, 0.6)'
    for (let i = 0; i < width; i++) {
      const start = Math.floor(from + (i / width) * span)
      const end = Math.max(start + 1, Math.floor(from + ((i + 1) / width) * span))
      let peak = 0
      for (let j = start; j < end; j++) peak = Math.max(peak, peaks[j] ?? 0)
      const height = Math.max(1, peak * 20)
      ctx.fillRect(i, 11 - height / 2, 1, height)
    }
    const fadeInWidth = clip.fadeIn > 0 ? Math.min(width, (clip.fadeIn / clip.duration) * width) : 0
    const fadeOutWidth = clip.fadeOut > 0 ? Math.min(width, (clip.fadeOut / clip.duration) * width) : 0
    ctx.strokeStyle = 'rgba(255, 106, 61, 0.75)'
    ctx.lineWidth = 1
    if (fadeInWidth > 0) {
      ctx.beginPath()
      ctx.moveTo(0, 21)
      ctx.lineTo(fadeInWidth, 1)
      ctx.stroke()
    }
    if (fadeOutWidth > 0) {
      ctx.beginPath()
      ctx.moveTo(width - fadeOutWidth, 1)
      ctx.lineTo(width, 21)
      ctx.stroke()
    }
  }, [clip.assetId, clip.offset, clip.duration, clip.sourceDuration, clip.fadeIn, clip.fadeOut, width])
  return <canvas ref={ref} className="wave" style={{ width, height: 22 }} />
}
