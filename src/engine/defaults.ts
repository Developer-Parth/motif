import type { Easing, Layer, Project, PropId, TextContent } from './types'
import { uid } from './channel'
import { LINEAR } from './easing'

export const BEZIER_IN_OUT: Easing = { kind: 'bezier', x1: 0.65, y1: 0, x2: 0.35, y2: 1 }
export const BEZIER_OUT: Easing = { kind: 'bezier', x1: 0.16, y1: 1, x2: 0.3, y2: 1 }
export const BEZIER_IN: Easing = { kind: 'bezier', x1: 0.7, y1: 0, x2: 0.84, y2: 0 }

const FONT_STACK = '"Inter Tight", "Helvetica Neue", Helvetica, Arial, sans-serif'
const MONO_STACK = '"JetBrains Mono", ui-monospace, "SF Mono", Menlo, monospace'

export function textContent(value: string, overrides: Partial<TextContent> = {}): TextContent {
  return {
    value,
    weight: 600,
    family: FONT_STACK,
    align: 'center',
    tracking: 0,
    lineHeight: 1.05,
    ...overrides
  }
}

export function baseLayer(kind: Layer['kind'], name: string): Layer {
  return {
    id: uid('l'),
    name,
    kind,
    visible: true,
    locked: false,
    start: 0,
    end: 8000,
    color: '#ededef',
    base: {},
    channels: {}
  }
}

export function keyframes(
  entries: { t: number; v: number; easing?: Easing }[]
): { keyframes: { id: string; t: number; v: number; easing: Easing }[] } {
  return {
    keyframes: entries.map((e) => ({ id: uid(), t: e.t, v: e.v, easing: e.easing ?? LINEAR }))
  }
}

export function demoProject(): Project {
  const grid = baseLayer('rect', 'Grid rule')
  grid.color = '#1d1d21'
  grid.base = { x: 0, y: 372, width: 1600, height: 2 }
  grid.channels = {
    scaleX: keyframes([
      { t: 0, v: 0, easing: BEZIER_IN_OUT },
      { t: 900, v: 1, easing: LINEAR }
    ])
  }

  const badge = baseLayer('rect', 'Badge')
  badge.color = '#ff6a3d'
  badge.base = { x: -560, y: -392, width: 12, height: 12, radius: 6 }
  badge.channels = {
    x: keyframes([
      { t: 120, v: -700, easing: BEZIER_OUT },
      { t: 760, v: -560, easing: LINEAR }
    ]),
    opacity: keyframes([
      { t: 120, v: 0, easing: BEZIER_OUT },
      { t: 420, v: 1, easing: LINEAR }
    ])
  }

  const kicker = baseLayer('text', 'Kicker')
  kicker.color = '#8a8a92'
  kicker.text = textContent('MOTION SYSTEM / 001', {
    weight: 500,
    family: MONO_STACK,
    align: 'left',
    tracking: 160
  })
  kicker.base = { x: 208, y: -392, width: 900, height: 80, fontSize: 22 }
  kicker.channels = {
    opacity: keyframes([
      { t: 240, v: 0, easing: BEZIER_OUT },
      { t: 700, v: 1, easing: LINEAR }
    ])
  }

  const title = baseLayer('text', 'Title')
  title.color = '#f2f2f4'
  title.text = textContent('Motion, made\nframe by frame', { weight: 700, tracking: -22 })
  title.base = { x: 0, y: -60, width: 1600, height: 400, fontSize: 168 }
  title.channels = {
    y: keyframes([
      { t: 0, v: 40, easing: BEZIER_OUT },
      { t: 820, v: -60, easing: LINEAR }
    ]),
    opacity: keyframes([
      { t: 0, v: 0, easing: BEZIER_OUT },
      { t: 620, v: 1, easing: LINEAR }
    ]),
    blur: keyframes([
      { t: 0, v: 18, easing: BEZIER_OUT },
      { t: 820, v: 0, easing: LINEAR }
    ])
  }

  const sub = baseLayer('text', 'Subtitle')
  sub.color = '#a2a2aa'
  sub.text = textContent('Keyframes, bezier curves and a real clock. Exported in the browser.', {
    weight: 400,
    tracking: -4
  })
  sub.base = { x: 0, y: 160, width: 1400, height: 90, fontSize: 34 }
  sub.channels = {
    opacity: keyframes([
      { t: 620, v: 0, easing: BEZIER_OUT },
      { t: 1200, v: 1, easing: LINEAR }
    ])
  }

  const chip = baseLayer('rect', 'Chip')
  chip.color = '#ff6a3d'
  chip.base = { x: 0, y: 322, width: 260, height: 56, radius: 28 }
  chip.channels = {
    scaleX: keyframes([
      { t: 1100, v: 0.2, easing: BEZIER_OUT },
      { t: 1560, v: 1, easing: LINEAR }
    ]),
    scaleY: keyframes([
      { t: 1100, v: 0.6, easing: BEZIER_OUT },
      { t: 1560, v: 1, easing: LINEAR }
    ]),
    opacity: keyframes([
      { t: 1100, v: 0, easing: BEZIER_OUT },
      { t: 1400, v: 1, easing: LINEAR }
    ])
  }

  const chipLabel = baseLayer('text', 'Chip label')
  chipLabel.color = '#0d0d0f'
  chipLabel.text = textContent('RENDERED AT 30 FPS', {
    weight: 700,
    family: MONO_STACK,
    tracking: 90
  })
  chipLabel.base = { x: 0, y: 322, width: 320, height: 56, fontSize: 18 }
  chipLabel.channels = {
    opacity: keyframes([
      { t: 1300, v: 0, easing: BEZIER_OUT },
      { t: 1560, v: 1, easing: LINEAR }
    ])
  }

  const dot = baseLayer('ellipse', 'Dot')
  dot.color = '#f2f2f4'
  dot.base = { x: 700, y: -420, width: 18, height: 18 }
  dot.channels = {
    y: keyframes([
      { t: 200, v: -520, easing: BEZIER_IN_OUT },
      { t: 1800, v: -420, easing: LINEAR }
    ]),
    scaleX: keyframes([
      { t: 200, v: 0, easing: BEZIER_IN_OUT },
      { t: 600, v: 1, easing: LINEAR }
    ]),
    scaleY: keyframes([
      { t: 200, v: 0, easing: BEZIER_IN_OUT },
      { t: 600, v: 1, easing: LINEAR }
    ])
  }

  return {
    id: uid('p'),
    name: 'Untitled sequence',
    width: 1920,
    height: 1080,
    fps: 30,
    duration: 4000,
    background: '#0d0d0f',
    layers: [grid, badge, kicker, title, sub, chip, chipLabel, dot],
    assets: [],
    audio: []
  }
}

export function emptyProject(): Project {
  const title = baseLayer('text', 'Title')
  title.text = textContent('New sequence', { weight: 700, tracking: -18 })
  title.base = { x: 0, y: 0, width: 1400, height: 300, fontSize: 140 }
  return {
    id: uid('p'),
    name: 'Untitled sequence',
    width: 1920,
    height: 1080,
    fps: 30,
    duration: 5000,
    background: '#0d0d0f',
    layers: [title],
    assets: [],
    audio: []
  }
}

export function layerDefaults(kind: Layer['kind']): Partial<Record<PropId, number>> {
  if (kind === 'text') return { width: 800, height: 200, fontSize: 96 }
  if (kind === 'image') return { width: 480, height: 320 }
  if (kind === 'ellipse') return { width: 240, height: 240 }
  return { width: 360, height: 240, radius: 12 }
}
