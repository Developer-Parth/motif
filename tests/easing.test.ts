import { describe, expect, it } from 'vitest'
import { bezierPoint, easeProgress, solveBezierT } from '../src/engine/easing'
import type { Easing } from '../src/engine/types'

const css = (x1: number, y1: number, x2: number, y2: number): Easing => ({ kind: 'bezier', x1, y1, x2, y2 })

describe('cubic bezier easing', () => {
  it('solves x(t) back to t within 1e-5 for 1000 sample points', () => {
    let worst = 0
    for (let i = 0; i <= 1000; i++) {
      const x = i / 1000
      const t = solveBezierT(x, 0.42, 0.58)
      const back = bezierPoint(t, 0.42, 0.58)
      worst = Math.max(worst, Math.abs(back - x))
    }
    expect(worst).toBeLessThan(1e-5)
  })

  it('matches browser cubic-bezier(0.42, 0, 0.58, 1) at known points', () => {
    const ease = css(0.42, 0, 0.58, 1)
    expect(easeProgress(ease, 0)).toBeCloseTo(0, 6)
    expect(easeProgress(ease, 0.5)).toBeCloseTo(0.5, 4)
    expect(easeProgress(ease, 1)).toBeCloseTo(1, 6)
  })

  it('is monotonic for a standard ease curve', () => {
    const ease = css(0.25, 0.1, 0.25, 1)
    let prev = -Infinity
    for (let i = 0; i <= 200; i++) {
      const v = easeProgress(ease, i / 200)
      expect(v).toBeGreaterThanOrEqual(prev - 1e-9)
      prev = v
    }
  })

  it('overshoots above 1 for a back-out curve', () => {
    const ease = css(0.34, 1.56, 0.64, 1)
    let peak = 0
    for (let i = 0; i <= 100; i++) peak = Math.max(peak, easeProgress(ease, i / 100))
    expect(peak).toBeGreaterThan(1.05)
  })

  it('holds a value until the segment ends', () => {
    const hold: Easing = { kind: 'hold', x1: 0, y1: 0, x2: 1, y2: 1 }
    expect(easeProgress(hold, 0.99)).toBe(0)
    expect(easeProgress(hold, 1)).toBe(1)
  })

  it('clamps outside the unit interval', () => {
    expect(easeProgress(css(0.3, 0, 0.7, 1), -1)).toBe(0)
    expect(easeProgress(css(0.3, 0, 0.7, 1), 2)).toBe(1)
  })
})
