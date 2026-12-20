import { useCallback, useEffect, useRef, useState } from 'react'
import {
  beginGesture,
  endGesture,
  getState,
  selectLayer,
  setPlaying,
  setProp,
  setTime,
  useEditor
} from '../state/store'
import { hitTest, renderFrame } from '../engine/render'
import type { ImageSource } from '../engine/render'
import { resolveLayer } from '../engine/scene'
import { layerMatrix } from '../engine/matrix'
import { snapToFrame } from '../engine/time'
import { readAssets } from '../persist/db'
import { audioContext, ensureRunning, loadAudioAsset, playAudio } from '../audio/engine'
import type { AudioHandle } from '../audio/engine'

interface DragState {
  layerId: string
  startX: number
  startY: number
  originX: number
  originY: number
}

export function Stage() {
  const state = useEditor()
  const { project, time, selection, playing } = state
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const imagesRef = useRef<Map<string, ImageSource>>(new Map())
  const dragRef = useRef<DragState | null>(null)
  const [scale, setScale] = useState(0.4)
  const [fps, setFps] = useState(0)
  const [frameIndex, setFrameIndex] = useState(0)
  const [dropped, setDropped] = useState(0)
  const [imageTick, setImageTick] = useState(0)
  const renderedRef = useRef(0)
  const droppedRef = useRef(0)
  const lastIndexRef = useRef(-1)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      const imageAssets = state.project.assets.filter((a) => (a.kind ?? 'image') === 'image')
      const audioAssets = state.project.assets.filter((a) => a.kind === 'audio')
      const blobs = await readAssets([...imageAssets.map((a) => a.id), ...audioAssets.map((a) => a.id)])
      const map = new Map<string, ImageSource>()
      for (const asset of blobs) {
        const ref = state.project.assets.find((a) => a.id === asset.id)
        if (ref?.kind === 'audio') {
          try {
            await loadAudioAsset(asset.id, asset.blob)
          } catch {
            continue
          }
          continue
        }
        try {
          map.set(asset.id, await createImageBitmap(asset.blob))
        } catch {
          continue
        }
      }
      if (!cancelled) {
        imagesRef.current = map
        setImageTick((tick) => tick + 1)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [state.project.assets])

  useEffect(() => {
    const element = wrapRef.current
    if (!element) return
    const fit = () => {
      const rect = element.getBoundingClientRect()
      const next = Math.min((rect.width - 72) / project.width, (rect.height - 72) / project.height, 1)
      setScale(Math.max(0.05, next))
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(element)
    return () => observer.disconnect()
  }, [project.width, project.height])

  useEffect(() => {
    if (!playing) {
      setFps(0)
      setDropped(0)
      lastIndexRef.current = -1
      return
    }
    let raf = 0
    let handle: AudioHandle | null = null
    let cancelled = false
    let clock: () => number = () => 0
    const meter = window.setInterval(() => {
      setFps(renderedRef.current * 2)
      setDropped(droppedRef.current)
      renderedRef.current = 0
      droppedRef.current = 0
    }, 500)

    const run = async () => {
      const first = getState()
      const base = first.time >= first.project.duration ? 0 : first.time
      const hasAudio = (first.project.audio ?? []).length > 0
      if (hasAudio) {
        await ensureRunning()
        if (cancelled) return
        const ctx = audioContext()
        handle = playAudio(getState().project, base)
        const t0 = handle.startedAt
        clock = () => (ctx.currentTime - t0) * 1000
      } else {
        const t0 = performance.now()
        clock = () => performance.now() - t0
      }
      const tick = () => {
        const current = getState()
        if (!current.playing) return
        let next = base + clock()
        if (next >= current.project.duration) {
          if (current.loop) {
            setTime(0)
            setPlaying(false)
            window.setTimeout(() => setPlaying(true), 30)
            return
          }
          setTime(current.project.duration)
          setPlaying(false)
          return
        }
        setTime(next)
        const index = Math.floor((next / 1000) * current.project.fps)
        if (index !== lastIndexRef.current) {
          if (lastIndexRef.current >= 0 && index > lastIndexRef.current + 1) {
            droppedRef.current += index - lastIndexRef.current - 1
          }
          lastIndexRef.current = index
          renderedRef.current += 1
        }
        raf = requestAnimationFrame(tick)
      }
      raf = requestAnimationFrame(tick)
    }
    void run()

    return () => {
      cancelled = true
      cancelAnimationFrame(raf)
      window.clearInterval(meter)
      if (handle) handle.stop()
    }
  }, [playing])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const width = Math.round(project.width * dpr)
    const height = Math.round(project.height * dpr)
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const frame = snapToFrame(time, project.fps)
    setFrameIndex(Math.round((frame / 1000) * project.fps))
    renderFrame(ctx, project, frame, { images: imagesRef.current, scale: dpr })

    const selected = selection.layerId ? project.layers.find((l) => l.id === selection.layerId) : null
    if (selected) {
      const resolved = resolveLayer(selected, frame)
      if (resolved.active) {
        const m = layerMatrix(resolved.values)
        const hw = resolved.width / 2
        const hh = resolved.height / 2
        const cx = project.width / 2
        const cy = project.height / 2
        const corners = [
          [-hw, -hh],
          [hw, -hh],
          [hw, hh],
          [-hw, hh]
        ].map(([x, y]) => ({ x: cx + m.a * x + m.c * y + m.e, y: cy + m.b * x + m.d * y + m.f }))
        ctx.save()
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        ctx.strokeStyle = '#ff6a3d'
        ctx.lineWidth = 1 / scale
        ctx.setLineDash([5 / scale, 4 / scale])
        ctx.beginPath()
        corners.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)))
        ctx.closePath()
        ctx.stroke()
        ctx.setLineDash([])
        ctx.fillStyle = '#ff6a3d'
        for (const p of corners) ctx.fillRect(p.x - 2.5 / scale, p.y - 2.5 / scale, 5 / scale, 5 / scale)
        ctx.restore()
      }
    }
  }, [project, time, selection.layerId, scale, imageTick])

  const toProject = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current
      if (!canvas) return { x: 0, y: 0 }
      const rect = canvas.getBoundingClientRect()
      return {
        x: ((clientX - rect.left) / rect.width) * project.width,
        y: ((clientY - rect.top) / rect.height) * project.height
      }
    },
    [project.width, project.height]
  )

  const onPointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0) return
    const point = toProject(event.clientX, event.clientY)
    const hit = hitTest(project, snapToFrame(time, project.fps), point)
    if (!hit) {
      selectLayer(null)
      return
    }
    selectLayer(hit)
    const layer = project.layers.find((l) => l.id === hit)
    if (!layer || layer.locked) return
    const resolved = resolveLayer(layer, snapToFrame(time, project.fps))
    beginGesture()
    dragRef.current = {
      layerId: hit,
      startX: point.x,
      startY: point.y,
      originX: resolved.values.x,
      originY: resolved.values.y
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const onPointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current
    if (!drag) return
    const point = toProject(event.clientX, event.clientY)
    const dx = point.x - drag.startX
    const dy = point.y - drag.startY
    setProp(drag.layerId, 'x', Math.round(drag.originX + dx), false)
    setProp(drag.layerId, 'y', Math.round(drag.originY + dy), false)
  }

  const onPointerUp = () => {
    if (!dragRef.current) return
    dragRef.current = null
    endGesture('Move layer')
  }

  return (
    <main className="stage" ref={wrapRef}>
      <div className="stage-hud top">
        <span>
          <b>{project.width}</b> × <b>{project.height}</b>
        </span>
        <span>
          <b>{Math.round(scale * 100)}%</b>
        </span>
        <span>
          <b>{project.fps}</b> fps sequence
        </span>
      </div>
      <div className="stage-inner" style={{ width: project.width * scale, height: project.height * scale }}>
        <canvas
          ref={canvasRef}
          className="stage-canvas"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        />
      </div>
      <div className="stage-hud bottom">
        <span>
          frame <b>{String(frameIndex).padStart(3, '0')}</b> / {Math.round((project.duration / 1000) * project.fps)}
        </span>
        <span>
          <b>{playing ? fps : 0}</b>/{project.fps} fps
        </span>
        <span>
          dropped <b>{playing ? dropped : 0}</b>
        </span>
        <span>
          t <b>{(snapToFrame(time, project.fps) / 1000).toFixed(2)}</b> s
        </span>
      </div>
    </main>
  )
}
