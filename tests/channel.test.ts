import { describe, expect, it } from 'vitest'
import {
  channelKeyframeAt,
  moveKeyframe,
  removeKeyframe,
  sampleChannel,
  upsertKeyframe
} from '../src/engine/channel'
import { LINEAR } from '../src/engine/easing'
import { baseLayer } from '../src/engine/defaults'

const channel = {
  keyframes: [
    { id: 'a', t: 0, v: 0, easing: LINEAR },
    { id: 'b', t: 1000, v: 100, easing: LINEAR }
  ]
}

describe('channel sampling', () => {
  it('returns the base value when a channel has no keyframes', () => {
    expect(sampleChannel(undefined, 42, 500)).toBe(42)
    expect(sampleChannel({ keyframes: [] }, 42, 500)).toBe(42)
  })

  it('clamps before the first and after the last keyframe', () => {
    expect(sampleChannel(channel, 0, -500)).toBe(0)
    expect(sampleChannel(channel, 0, 5000)).toBe(100)
  })

  it('interpolates linearly between keyframes', () => {
    expect(sampleChannel(channel, 0, 250)).toBeCloseTo(25, 6)
    expect(sampleChannel(channel, 0, 750)).toBeCloseTo(75, 6)
  })

  it('uses the left keyframe easing on each segment', () => {
    const held = {
      keyframes: [
        { id: 'a', t: 0, v: 0, easing: { kind: 'hold' as const, x1: 0, y1: 0, x2: 1, y2: 1 } },
        { id: 'b', t: 1000, v: 100, easing: LINEAR }
      ]
    }
    expect(sampleChannel(held, 0, 999)).toBe(0)
    expect(sampleChannel(held, 0, 1000)).toBe(100)
  })

  it('keeps a single keyframe constant across the timeline', () => {
    const single = { keyframes: [{ id: 'a', t: 500, v: 7, easing: LINEAR }] }
    expect(sampleChannel(single, 0, 0)).toBe(7)
    expect(sampleChannel(single, 0, 9000)).toBe(7)
  })
})

describe('keyframe editing', () => {
  it('adds a keyframe and keeps keys sorted', () => {
    let layer = baseLayer('rect', 'Box')
    layer = upsertKeyframe(layer, 'x', 500, 10)
    layer = upsertKeyframe(layer, 'x', 100, 20)
    expect(layer.channels.x?.keyframes.map((k) => k.t)).toEqual([100, 500])
  })

  it('replaces the value when a keyframe already sits on that time', () => {
    let layer = baseLayer('rect', 'Box')
    layer = upsertKeyframe(layer, 'x', 500, 10)
    layer = upsertKeyframe(layer, 'x', 500, 99)
    expect(layer.channels.x?.keyframes).toHaveLength(1)
    expect(layer.channels.x?.keyframes[0].v).toBe(99)
  })

  it('finds a keyframe within half a millisecond', () => {
    expect(channelKeyframeAt(channel, 999.7)?.id).toBe('b')
    expect(channelKeyframeAt(channel, 900)).toBeNull()
  })

  it('removes a keyframe and drops the empty channel', () => {
    let layer = baseLayer('rect', 'Box')
    layer = upsertKeyframe(layer, 'opacity', 0, 1)
    const id = layer.channels.opacity!.keyframes[0].id
    layer = removeKeyframe(layer, 'opacity', id)
    expect(layer.channels.opacity).toBeUndefined()
  })

  it('retimes a keyframe and re-sorts', () => {
    let layer = baseLayer('rect', 'Box')
    layer = upsertKeyframe(layer, 'y', 0, 0)
    layer = upsertKeyframe(layer, 'y', 1000, 50)
    const id = layer.channels.y!.keyframes[1].id
    layer = moveKeyframe(layer, 'y', id, -100)
    expect(layer.channels.y!.keyframes.map((k) => k.t)).toEqual([-100, 0])
  })
})
