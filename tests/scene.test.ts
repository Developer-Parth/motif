import { describe, expect, it } from 'vitest'
import { demoProject } from '../src/engine/defaults'
import { activeLayerStates, resolveLayer, resolveScene } from '../src/engine/scene'
import { layerMatrix, applyToPoint } from '../src/engine/matrix'
import { frameCount, frameTime, frameTimestamps, snapToFrame } from '../src/engine/time'

describe('scene resolution', () => {
  const project = demoProject()

  it('animates the title between its first and last keyframe', () => {
    const title = project.layers.find((l) => l.name === 'Title')!
    const at0 = resolveLayer(title, 0)
    const at410 = resolveLayer(title, 410)
    const at900 = resolveLayer(title, 900)
    expect(at0.values.y).toBeCloseTo(40, 3)
    expect(at410.values.y).toBeGreaterThan(at900.values.y)
    expect(at410.values.y).toBeLessThan(40)
    expect(at900.values.y).toBeCloseTo(-60, 3)
  })

  it('fades the title in and settles the blur to zero', () => {
    const title = project.layers.find((l) => l.name === 'Title')!
    expect(resolveLayer(title, 0).opacity).toBe(0)
    expect(resolveLayer(title, 310).opacity).toBeGreaterThan(0)
    expect(resolveLayer(title, 310).opacity).toBeLessThan(1)
    expect(resolveLayer(title, 900).opacity).toBe(1)
    expect(resolveLayer(title, 900).blur).toBe(0)
  })

  it('respects layer visibility and time windows', () => {
    const layer = project.layers[0]
    const trimmed = { ...layer, start: 1000, end: 2000 }
    expect(resolveLayer(trimmed, 500).active).toBe(false)
    expect(resolveLayer(trimmed, 1500).active).toBe(true)
    expect(resolveLayer({ ...trimmed, visible: false }, 1500).active).toBe(false)
    expect(activeLayerStates({ ...project, layers: [trimmed] }, 500)).toHaveLength(0)
  })

  it('resolves every layer at every frame without NaN', () => {
    const stamps = frameTimestamps(project.duration, project.fps)
    for (const t of stamps) {
      for (const state of resolveScene(project, t)) {
        for (const v of Object.values(state.values)) expect(Number.isFinite(v)).toBe(true)
      }
    }
  })
})

describe('transform matrix', () => {
  it('composes translate, rotate and scale in that order', () => {
    const m = layerMatrix({ x: 100, y: 50, scaleX: 2, scaleY: 3, rotation: 0 })
    expect(applyToPoint(m, 10, 10)).toEqual({ x: 120, y: 80 })
  })

  it('rotates 90 degrees clockwise in canvas space', () => {
    const m = layerMatrix({ x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 90 })
    const p = applyToPoint(m, 1, 0)
    expect(p.x).toBeCloseTo(0, 6)
    expect(p.y).toBeCloseTo(1, 6)
  })

  it('scales after rotating', () => {
    const m = layerMatrix({ x: 0, y: 0, scaleX: 2, scaleY: 2, rotation: 90 })
    const p = applyToPoint(m, 1, 0)
    expect(p.x).toBeCloseTo(0, 6)
    expect(p.y).toBeCloseTo(2, 6)
  })
})

describe('timeline math', () => {
  it('counts frames from duration and fps', () => {
    expect(frameCount(4000, 30)).toBe(120)
    expect(frameCount(1000, 60)).toBe(60)
    expect(frameCount(10, 30)).toBe(1)
  })

  it('spaces frame timestamps evenly and ends before the duration', () => {
    const stamps = frameTimestamps(2000, 30)
    expect(stamps).toHaveLength(60)
    expect(stamps[0]).toBe(0)
    expect(stamps[1]).toBeCloseTo(33.333, 3)
    expect(stamps[59]).toBeCloseTo(1966.667, 2)
    expect(stamps[59]).toBeLessThan(2000)
  })

  it('snaps arbitrary times to the nearest frame boundary', () => {
    expect(snapToFrame(51, 30)).toBeCloseTo(66.667, 3)
    expect(snapToFrame(49, 30)).toBeCloseTo(33.333, 3)
    expect(frameTime(3, 30)).toBe(100)
  })
})
