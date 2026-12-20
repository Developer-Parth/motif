import fs from 'node:fs'

export function writeTone(path, { seconds = 3, rate = 48000, frequency = 220, gain = 0.32 } = {}) {
  const frames = Math.round(rate * seconds)
  const bytes = Buffer.alloc(44 + frames * 4)
  bytes.write('RIFF', 0)
  bytes.writeUInt32LE(36 + frames * 4, 4)
  bytes.write('WAVE', 8)
  bytes.write('fmt ', 12)
  bytes.writeUInt32LE(16, 16)
  bytes.writeUInt16LE(1, 20)
  bytes.writeUInt16LE(2, 22)
  bytes.writeUInt32LE(rate, 24)
  bytes.writeUInt32LE(rate * 4, 28)
  bytes.writeUInt16LE(4, 32)
  bytes.writeUInt16LE(16, 34)
  bytes.write('data', 36)
  bytes.writeUInt32LE(frames * 4, 40)
  for (let i = 0; i < frames; i++) {
    const t = i / rate
    const swell = Math.min(1, t / 0.4) * Math.min(1, (seconds - t) / 0.6)
    const sample = Math.sin(2 * Math.PI * frequency * t) * 0.7 + Math.sin(2 * Math.PI * frequency * 2 * t) * 0.3
    const value = Math.max(-1, Math.min(1, sample * gain * swell))
    const int = Math.round(value * 32767)
    bytes.writeInt16LE(int, 44 + i * 4)
    bytes.writeInt16LE(int, 46 + i * 4)
  }
  fs.writeFileSync(path, bytes)
  return path
}
