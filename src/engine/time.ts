export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v))
}

export function frameCount(duration: number, fps: number): number {
  return Math.max(1, Math.round((duration / 1000) * fps))
}

export function frameTime(index: number, fps: number): number {
  return (index * 1000) / fps
}

export function snapToFrame(t: number, fps: number): number {
  return Math.round((t * fps) / 1000) * (1000 / fps)
}

export function frameTimestamps(duration: number, fps: number): number[] {
  const count = frameCount(duration, fps)
  const out: number[] = []
  for (let i = 0; i < count; i++) out.push(frameTime(i, fps))
  return out
}

export function formatTime(ms: number): string {
  const total = Math.max(0, ms)
  const seconds = Math.floor(total / 1000)
  const frames = Math.floor(((total % 1000) / 1000) * 100)
  return `${String(seconds).padStart(2, '0')}.${String(frames).padStart(2, '0')}`
}

export function formatTimecode(ms: number, fps: number): string {
  const totalFrames = Math.round((ms / 1000) * fps)
  const f = totalFrames % fps
  const totalSeconds = Math.floor(totalFrames / fps)
  const s = totalSeconds % 60
  const m = Math.floor(totalSeconds / 60)
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}:${String(f).padStart(2, '0')}`
}
