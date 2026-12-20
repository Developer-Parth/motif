import type { Channel, Easing, Keyframe, Layer, PropId } from './types'
import { DEFAULT_PROPS } from './types'
import { easeProgress, LINEAR } from './easing'

let counter = 0
export function uid(prefix = 'k'): string {
  counter += 1
  return `${prefix}${Date.now().toString(36)}${counter.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`
}

export function sortKeyframes(channel: Channel): Channel {
  return { keyframes: [...channel.keyframes].sort((a, b) => a.t - b.t) }
}

export function sampleChannel(channel: Channel | undefined, base: number, t: number): number {
  if (!channel || channel.keyframes.length === 0) return base
  const keys = channel.keyframes
  if (keys.length === 1) return keys[0].v
  if (t <= keys[0].t) return keys[0].v
  const last = keys[keys.length - 1]
  if (t >= last.t) return last.v
  let i = 0
  while (i < keys.length - 1 && keys[i + 1].t <= t) i++
  const a = keys[i]
  const b = keys[i + 1]
  const span = b.t - a.t
  if (span <= 0) return b.v
  const local = (t - a.t) / span
  const eased = easeProgress(a.easing, local)
  return a.v + (b.v - a.v) * eased
}

export function baseValue(layer: Layer, prop: PropId): number {
  return layer.base[prop] ?? DEFAULT_PROPS[prop]
}

export function sampleLayerValues(layer: Layer, t: number): Record<PropId, number> {
  const out = { ...DEFAULT_PROPS }
  const ids = Object.keys(DEFAULT_PROPS) as PropId[]
  for (const id of ids) {
    const base = layer.base[id] ?? DEFAULT_PROPS[id]
    out[id] = sampleChannel(layer.channels[id], base, t)
  }
  return out
}

export function upsertKeyframe(
  layer: Layer,
  prop: PropId,
  t: number,
  v: number,
  easing: Easing = LINEAR
): Layer {
  const channel = layer.channels[prop] ?? { keyframes: [] }
  const existing = channel.keyframes.find((k) => Math.abs(k.t - t) < 0.5)
  const nextKeys: Keyframe[] = existing
    ? channel.keyframes.map((k) => (k.id === existing.id ? { ...k, v } : k))
    : [...channel.keyframes, { id: uid(), t, v, easing }]
  const nextChannel = sortKeyframes({ keyframes: nextKeys })
  return {
    ...layer,
    channels: { ...layer.channels, [prop]: nextChannel }
  }
}

export function setStaticValue(layer: Layer, prop: PropId, v: number): Layer {
  return { ...layer, base: { ...layer.base, [prop]: v } }
}

export function removeKeyframe(layer: Layer, prop: PropId, id: string): Layer {
  const channel = layer.channels[prop]
  if (!channel) return layer
  const keyframes = channel.keyframes.filter((k) => k.id !== id)
  const channels = { ...layer.channels }
  if (keyframes.length === 0) delete channels[prop]
  else channels[prop] = { keyframes }
  return { ...layer, channels }
}

export function setKeyframeEasing(layer: Layer, prop: PropId, id: string, easing: Easing): Layer {
  const channel = layer.channels[prop]
  if (!channel) return layer
  return {
    ...layer,
    channels: {
      ...layer.channels,
      [prop]: {
        keyframes: channel.keyframes.map((k) => (k.id === id ? { ...k, easing } : k))
      }
    }
  }
}

export function moveKeyframe(layer: Layer, prop: PropId, id: string, t: number): Layer {
  const channel = layer.channels[prop]
  if (!channel) return layer
  return {
    ...layer,
    channels: {
      ...layer.channels,
      [prop]: sortKeyframes({
        keyframes: channel.keyframes.map((k) => (k.id === id ? { ...k, t } : k))
      })
    }
  }
}

export function channelKeyframeAt(channel: Channel | undefined, t: number): Keyframe | null {
  if (!channel) return null
  return channel.keyframes.find((k) => Math.abs(k.t - t) < 0.5) ?? null
}
