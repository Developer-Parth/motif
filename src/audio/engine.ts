import type { AudioClip, Project } from '../engine/types'

let context: AudioContext | null = null
export const bufferCache = new Map<string, AudioBuffer>()
export const peaksCache = new Map<string, number[]>()

export function audioContext(): AudioContext {
  if (!context) context = new AudioContext({ latencyHint: 'interactive' })
  return context
}

export async function ensureRunning(): Promise<void> {
  const ctx = audioContext()
  if (ctx.state !== 'running') {
    try {
      await ctx.resume()
    } catch {
      return
    }
  }
}

export function computePeaks(buffer: AudioBuffer, buckets = 480): number[] {
  const data = buffer.getChannelData(0)
  const size = Math.max(1, Math.floor(data.length / buckets))
  const peaks: number[] = []
  for (let i = 0; i < buckets; i++) {
    let peak = 0
    const start = i * size
    const end = Math.min(data.length, start + size)
    for (let j = start; j < end; j += 16) {
      const value = Math.abs(data[j])
      if (value > peak) peak = value
    }
    peaks.push(peak)
  }
  return peaks
}

export async function loadAudioAsset(assetId: string, blob: Blob): Promise<AudioBuffer> {
  const cached = bufferCache.get(assetId)
  if (cached) return cached
  const buffer = await audioContext().decodeAudioData(await blob.arrayBuffer())
  bufferCache.set(assetId, buffer)
  peaksCache.set(assetId, computePeaks(buffer))
  return buffer
}

export function peaksFor(assetId: string): number[] | null {
  return peaksCache.get(assetId) ?? null
}

export interface GainPlan {
  initial: number
  rampToLevel: number | null
  fadeOutStart: number | null
  end: number | null
}

export function gainPlan(clip: AudioClip, fromMs: number): GainPlan {
  const start = clip.start
  const end = clip.start + clip.duration
  const fadeIn = Math.max(0, Math.min(clip.fadeIn ?? 0, clip.duration))
  const fadeOut = Math.max(0, Math.min(clip.fadeOut ?? 0, clip.duration))
  const position = Math.max(fromMs, start)
  const level = clip.gain
  const posInClip = position - start
  const initial = fadeIn > 0 ? level * Math.min(1, posInClip / fadeIn) : level
  const rampToLevel = fadeIn > 0 && posInClip < fadeIn ? fadeIn - posInClip : null
  if (fadeOut <= 0) return { initial, rampToLevel, fadeOutStart: null, end: null }
  const fadeStart = end - fadeOut
  return {
    initial,
    rampToLevel,
    fadeOutStart: position < fadeStart ? fadeStart - position : null,
    end: Math.max(0, end - position)
  }
}

export function scheduleGain(gain: GainNode, clip: AudioClip, fromMs: number, when: number): void {
  const param = gain.gain
  const plan = gainPlan(clip, fromMs)
  param.cancelScheduledValues(when)
  param.setValueAtTime(plan.initial, when)
  if (plan.rampToLevel !== null) {
    param.linearRampToValueAtTime(clip.gain, when + plan.rampToLevel / 1000)
  }
  if (plan.fadeOutStart !== null) {
    param.setValueAtTime(clip.gain, when + plan.fadeOutStart / 1000)
  }
  if (plan.end !== null) {
    param.linearRampToValueAtTime(0, when + plan.end / 1000)
  }
}

export interface AudioHandle {
  startedAt: number
  stop: () => void
}

export function playAudio(project: Project, fromMs: number): AudioHandle {
  const ctx = audioContext()
  const master = ctx.createGain()
  master.connect(ctx.destination)
  const startedAt = ctx.currentTime
  const sources: AudioBufferSourceNode[] = []
  for (const clip of project.audio ?? []) {
    const buffer = bufferCache.get(clip.assetId)
    if (!buffer) continue
    const clipEnd = clip.start + clip.duration
    if (fromMs >= clipEnd) continue
    const when = startedAt + Math.max(0, (clip.start - fromMs) / 1000)
    const skip = Math.max(0, fromMs - clip.start)
    const offset = (clip.offset + skip) / 1000
    const length = Math.max(0, (clipEnd - Math.max(fromMs, clip.start)) / 1000)
    if (length <= 0 || offset >= buffer.duration) continue
    const source = ctx.createBufferSource()
    source.buffer = buffer
    const gain = ctx.createGain()
    scheduleGain(gain, clip, fromMs, when)
    source.connect(gain)
    gain.connect(master)
    source.start(when, offset, Math.min(length, buffer.duration - offset))
    sources.push(source)
  }
  return {
    startedAt,
    stop: () => {
      for (const source of sources) {
        try {
          source.stop()
        } catch {
          continue
        }
      }
      master.disconnect()
    }
  }
}

export interface MixedAudio {
  sampleRate: number
  channels: Float32Array[]
  durationMs: number
}

export async function renderMix(project: Project, sampleRate = 48000): Promise<MixedAudio | null> {
  const clips = project.audio ?? []
  if (clips.length === 0) return null
  const length = Math.max(1, Math.ceil((project.duration / 1000) * sampleRate))
  const offline = new OfflineAudioContext(2, length, sampleRate)
  let scheduled = 0
  for (const clip of clips) {
    const buffer = bufferCache.get(clip.assetId)
    if (!buffer) continue
    const source = offline.createBufferSource()
    source.buffer = buffer
    const gain = offline.createGain()
    scheduleGain(gain, clip, clip.start, clip.start / 1000)
    source.connect(gain)
    gain.connect(offline.destination)
    source.start(clip.start / 1000, clip.offset / 1000, clip.duration / 1000)
    scheduled += 1
  }
  if (scheduled === 0) return null
  const rendered = await offline.startRendering()
  const left = new Float32Array(rendered.getChannelData(0))
  const right = new Float32Array(rendered.numberOfChannels > 1 ? rendered.getChannelData(1) : rendered.getChannelData(0))
  return { sampleRate, channels: [left, right], durationMs: project.duration }
}

export function clipAt(clips: AudioClip[], timeMs: number): AudioClip | null {
  for (const clip of clips) {
    if (timeMs >= clip.start && timeMs <= clip.start + clip.duration) return clip
  }
  return null
}
