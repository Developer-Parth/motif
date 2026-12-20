import type { Project } from './types'
import { resolveScene } from './scene'
import { layerMatrix } from './matrix'

export type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
export type ImageSource = CanvasImageSource

export interface RenderContext {
  images: Map<string, ImageSource>
  scale?: number
}

export function roundRectPath(
  ctx: Ctx2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.max(0, Math.min(r, Math.min(w, h) / 2))
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.lineTo(x + w - radius, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius)
  ctx.lineTo(x + w, y + h - radius)
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h)
  ctx.lineTo(x + radius, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius)
  ctx.lineTo(x, y + radius)
  ctx.quadraticCurveTo(x, y, x + radius, y)
  ctx.closePath()
}

function drawText(ctx: Ctx2D, state: ReturnType<typeof resolveScene>[number]): void {
  const text = state.layer.text
  if (!text) return
  const size = state.values.fontSize
  const lineHeight = size * text.lineHeight
  ctx.font = `${text.weight} ${size}px ${text.family}`
  ctx.textAlign = text.align
  ctx.textBaseline = 'middle'
  ctx.fillStyle = state.layer.color
  const spacing = (text.tracking / 1000) * size
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${spacing}px`
  const maxWidth = Math.abs(state.values.width)
  const lines: string[] = []
  for (const paragraph of text.value.split('\n')) {
    if (maxWidth <= 0 || paragraph.length === 0) {
      lines.push(paragraph)
      continue
    }
    let line = ''
    for (const word of paragraph.split(' ')) {
      const candidate = line ? `${line} ${word}` : word
      if (!line || ctx.measureText(candidate).width <= maxWidth) line = candidate
      else {
        lines.push(line)
        line = word
      }
    }
    lines.push(line)
  }
  const anchor = text.align === 'left' ? -state.values.width / 2 : text.align === 'right' ? state.values.width / 2 : 0
  const offset = ((lines.length - 1) * lineHeight) / 2
  lines.forEach((line, i) => {
    ctx.fillText(line, anchor, i * lineHeight - offset)
  })
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px'
}

export function renderFrame(
  ctx: Ctx2D,
  project: Project,
  time: number,
  rc: RenderContext
): void {
  const scale = rc.scale ?? 1
  ctx.save()
  ctx.setTransform(scale, 0, 0, scale, 0, 0)
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
  ctx.filter = 'none'
  ctx.fillStyle = project.background
  ctx.fillRect(0, 0, project.width, project.height)

  const states = resolveScene(project, time)
  for (const state of states) {
    if (!state.active || state.opacity <= 0.001) continue
    const m = layerMatrix(state.values)
    ctx.save()
    ctx.translate(project.width / 2, project.height / 2)
    ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f)
    ctx.globalAlpha = Math.max(0, Math.min(1, state.opacity))
    if (state.blur > 0) ctx.filter = `blur(${state.blur}px)`

    if (state.layer.kind === 'rect') {
      ctx.fillStyle = state.layer.color
      roundRectPath(ctx, -state.width / 2, -state.height / 2, state.width, state.height, state.values.radius)
      ctx.fill()
    } else if (state.layer.kind === 'ellipse') {
      ctx.fillStyle = state.layer.color
      ctx.beginPath()
      ctx.ellipse(0, 0, Math.abs(state.width) / 2, Math.abs(state.height) / 2, 0, 0, Math.PI * 2)
      ctx.fill()
    } else if (state.layer.kind === 'text') {
      drawText(ctx, state)
    } else if (state.layer.kind === 'image') {
      const asset = state.layer.assetId ? rc.images.get(state.layer.assetId) : undefined
      if (asset) {
        ctx.drawImage(asset, -state.width / 2, -state.height / 2, state.width, state.height)
      }
    }
    ctx.restore()
  }
  ctx.restore()
}

export function hitTest(
  project: Project,
  time: number,
  point: { x: number; y: number }
): string | null {
  const states = resolveScene(project, time)
  for (let i = states.length - 1; i >= 0; i--) {
    const state = states[i]
    if (!state.active || state.layer.locked) continue
    const m = layerMatrix(state.values)
    const det = m.a * m.d - m.b * m.c
    if (Math.abs(det) < 1e-9) continue
    const dx = point.x - project.width / 2 - m.e
    const dy = point.y - project.height / 2 - m.f
    const lx = (m.d * dx - m.c * dy) / det
    const ly = (-m.b * dx + m.a * dy) / det
    if (state.layer.kind === 'ellipse') {
      const rx = Math.abs(state.width) / 2
      const ry = Math.abs(state.height) / 2
      if (rx > 0 && ry > 0 && (lx * lx) / (rx * rx) + (ly * ly) / (ry * ry) <= 1) return state.layer.id
      continue
    }
    if (Math.abs(lx) <= state.width / 2 && Math.abs(ly) <= state.height / 2) return state.layer.id
  }
  return null
}
