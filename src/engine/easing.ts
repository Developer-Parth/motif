import type { Easing } from './types'

export const LINEAR: Easing = { kind: 'linear', x1: 0, y1: 0, x2: 1, y2: 1 }
export const HOLD: Easing = { kind: 'hold', x1: 0, y1: 0, x2: 1, y2: 1 }

export const EASING_PRESETS: { name: string; easing: Easing }[] = [
  { name: 'Linear', easing: { kind: 'bezier', x1: 0, y1: 0, x2: 1, y2: 1 } },
  { name: 'Ease', easing: { kind: 'bezier', x1: 0.25, y1: 0.1, x2: 0.25, y2: 1 } },
  { name: 'In', easing: { kind: 'bezier', x1: 0.42, y1: 0, x2: 1, y2: 1 } },
  { name: 'Out', easing: { kind: 'bezier', x1: 0, y1: 0, x2: 0.58, y2: 1 } },
  { name: 'In Out', easing: { kind: 'bezier', x1: 0.42, y1: 0, x2: 0.58, y2: 1 } },
  { name: 'Snap', easing: { kind: 'bezier', x1: 0.2, y1: 0, x2: 0, y2: 1 } },
  { name: 'Overshoot', easing: { kind: 'bezier', x1: 0.34, y1: 1.56, x2: 0.64, y2: 1 } },
  { name: 'Hold', easing: HOLD }
]

export function bezierPoint(t: number, p1: number, p2: number): number {
  const mt = 1 - t
  return 3 * mt * mt * t * p1 + 3 * mt * t * t * p2 + t * t * t
}

export function bezierSlope(t: number, p1: number, p2: number): number {
  const mt = 1 - t
  return 3 * mt * mt * p1 + 6 * mt * t * (p2 - p1) + 3 * t * t * (1 - p2)
}

export function solveBezierT(x: number, x1: number, x2: number): number {
  if (x <= 0) return 0
  if (x >= 1) return 1
  let t = x
  for (let i = 0; i < 8; i++) {
    const err = bezierPoint(t, x1, x2) - x
    if (Math.abs(err) < 1e-7) return t
    const slope = bezierSlope(t, x1, x2)
    if (Math.abs(slope) < 1e-7) break
    t -= err / slope
  }
  let lo = 0
  let hi = 1
  t = x
  for (let i = 0; i < 60; i++) {
    const value = bezierPoint(t, x1, x2)
    if (Math.abs(value - x) < 1e-7) return t
    if (value < x) lo = t
    else hi = t
    t = (lo + hi) / 2
  }
  return t
}

export function easeProgress(easing: Easing, x: number): number {
  if (easing.kind === 'linear') return x
  if (easing.kind === 'hold') return x >= 1 ? 1 : 0
  const t = solveBezierT(x, easing.x1, easing.x2)
  return bezierPoint(t, easing.y1, easing.y2)
}
