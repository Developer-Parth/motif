import { describe, expect, it } from 'vitest'
import { gainPlan } from '../src/audio/engine'
import type { AudioClip } from '../src/engine/types'

const clip = (patch: Partial<AudioClip> = {}): AudioClip => ({
  id: 'c1',
  assetId: 'a1',
  name: 'bed',
  start: 0,
  offset: 0,
  duration: 2000,
  gain: 1,
  fadeIn: 0,
  fadeOut: 0,
  sourceDuration: 4000,
  ...patch
})

describe('audio gain envelope', () => {
  it('holds the clip gain when there are no fades', () => {
    const plan = gainPlan(clip(), 0)
    expect(plan.initial).toBe(1)
    expect(plan.rampToLevel).toBeNull()
    expect(plan.fadeOutStart).toBeNull()
    expect(plan.end).toBeNull()
  })

  it('ramps from silence over the fade in', () => {
    const plan = gainPlan(clip({ fadeIn: 500 }), 0)
    expect(plan.initial).toBe(0)
    expect(plan.rampToLevel).toBe(500)
  })

  it('starts part way up the fade when playback begins mid fade', () => {
    const plan = gainPlan(clip({ fadeIn: 500 }), 250)
    expect(plan.initial).toBeCloseTo(0.5, 6)
    expect(plan.rampToLevel).toBe(250)
  })

  it('skips the fade ramp once it has passed', () => {
    const plan = gainPlan(clip({ fadeIn: 500 }), 600)
    expect(plan.initial).toBe(1)
    expect(plan.rampToLevel).toBeNull()
  })

  it('schedules a fade out to zero at the clip end', () => {
    const plan = gainPlan(clip({ fadeOut: 400 }), 0)
    expect(plan.fadeOutStart).toBe(1600)
    expect(plan.end).toBe(2000)
  })

  it('starts inside the fade out when playback begins there', () => {
    const plan = gainPlan(clip({ fadeOut: 400 }), 1700)
    expect(plan.fadeOutStart).toBeNull()
    expect(plan.end).toBe(300)
  })

  it('applies the clip gain to the level it ramps to', () => {
    const plan = gainPlan(clip({ fadeIn: 300, gain: 0.4 }), 150)
    expect(plan.initial).toBeCloseTo(0.2, 6)
    expect(plan.rampToLevel).toBe(150)
  })

  it('clamps fades that are longer than the clip', () => {
    const plan = gainPlan(clip({ duration: 800, fadeIn: 5000, fadeOut: 5000 }), 0)
    expect(plan.rampToLevel).toBe(800)
    expect(plan.fadeOutStart).toBeNull()
    expect(plan.end).toBe(800)
  })
})
