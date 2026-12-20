import { Muxer as Mp4Muxer, ArrayBufferTarget as Mp4Target } from 'mp4-muxer'
import { Muxer as WebmMuxer, ArrayBufferTarget as WebmTarget } from 'webm-muxer'
import type { ExportRequest, ExportSuccess, MixedAudioInput, WorkerMessage } from './protocol'
import { frameCount } from '../engine/time'
import { renderFrame } from '../engine/render'
import type { ImageSource } from '../engine/render'

type Poster = (message: WorkerMessage, transfer?: Transferable[]) => void

function even(n: number): number {
  return Math.max(2, Math.round(n / 2) * 2)
}

export function bitrateFor(width: number, height: number, quality: number): number {
  const pixels = width * height
  return Math.round(pixels * quality)
}

async function loadImages(assets: { id: string; blob: Blob }[]): Promise<Map<string, ImageSource>> {
  const map = new Map<string, ImageSource>()
  for (const asset of assets) {
    try {
      const bitmap = await createImageBitmap(asset.blob)
      map.set(asset.id, bitmap)
    } catch {
      map.set(asset.id, undefined as unknown as ImageSource)
    }
  }
  return map
}

interface AudioPlan {
  config: AudioEncoderConfig
  codec: string
  channels: number
  sampleRate: number
}

async function planAudio(format: 'mp4' | 'webm', audio: MixedAudioInput | null | undefined): Promise<AudioPlan | null> {
  if (!audio || audio.channels.length === 0) return null
  if (typeof AudioEncoder === 'undefined') return null
  const sampleRate = format === 'webm' ? 48000 : audio.sampleRate
  const config: AudioEncoderConfig = {
    codec: format === 'mp4' ? 'mp4a.40.2' : 'opus',
    sampleRate,
    numberOfChannels: 2,
    bitrate: 128000
  }
  try {
    const support = await AudioEncoder.isConfigSupported(config)
    if (!support.supported) return null
  } catch {
    return null
  }
  return { config, codec: config.codec, channels: 2, sampleRate }
}

async function encodeAudioTrack(
  encoder: AudioEncoder,
  audio: MixedAudioInput,
  plan: AudioPlan
): Promise<void> {
  const left = audio.channels[0]
  const right = audio.channels[1] ?? audio.channels[0]
  const total = left.length
  const frameSize = 1024
  for (let offset = 0; offset < total; offset += frameSize) {
    const count = Math.min(frameSize, total - offset)
    const planar = new Float32Array(count * 2)
    planar.set(left.subarray(offset, offset + count), 0)
    planar.set(right.subarray(offset, offset + count), count)
    const data = new AudioData({
      format: 'f32-planar',
      sampleRate: audio.sampleRate,
      numberOfFrames: count,
      numberOfChannels: 2,
      timestamp: Math.round((offset / audio.sampleRate) * 1e6),
      data: planar
    })
    encoder.encode(data)
    data.close()
  }
  await encoder.flush()
  encoder.close()
  void plan
}

export async function runExport(request: ExportRequest, post: Poster): Promise<void> {
  const started = performance.now()
  const { project, settings } = request
  const width = even(project.width * settings.scale)
  const height = even(project.height * settings.scale)
  const fps = project.fps
  const total = frameCount(project.duration, fps)
  const canvas = new OffscreenCanvas(width, height)
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) throw new Error('OffscreenCanvas 2D context unavailable')
  const images = await loadImages(request.assets)
  const scale = width / project.width
  const renderCtx = { images, scale }

  const audioPlan = await planAudio(settings.format, request.audio)
  const target = settings.format === 'mp4' ? new Mp4Target() : new WebmTarget()
  const muxer =
    settings.format === 'mp4'
      ? new Mp4Muxer({
          target: target as Mp4Target,
          video: { codec: 'avc', width, height, frameRate: fps },
          ...(audioPlan
            ? { audio: { codec: 'aac' as const, numberOfChannels: 2, sampleRate: audioPlan.sampleRate } }
            : {}),
          fastStart: 'in-memory'
        })
      : new WebmMuxer({
          target: target as WebmTarget,
          video: { codec: 'V_VP9', width, height, frameRate: fps },
          ...(audioPlan
            ? { audio: { codec: 'A_OPUS', numberOfChannels: 2, sampleRate: audioPlan.sampleRate } }
            : {})
        })

  let audioError: Error | null = null
  if (audioPlan && request.audio) {
    const audioEncoder = new AudioEncoder({
      output: (chunk, meta) => {
        muxer.addAudioChunk(chunk, meta)
      },
      error: (error) => {
        audioError = error instanceof Error ? error : new Error(String(error))
      }
    })
    audioEncoder.configure(audioPlan.config)
    await encodeAudioTrack(audioEncoder, request.audio, audioPlan)
    if (audioError) throw audioError
  }

  const codec = settings.format === 'mp4' ? 'avc1.4d0028' : 'vp09.00.10.08'
  const config: VideoEncoderConfig = {
    codec,
    width,
    height,
    bitrate: settings.bitrate,
    framerate: fps,
    latencyMode: 'quality'
  }
  if (settings.format === 'mp4') config.avc = { format: 'avc' }

  const support = await VideoEncoder.isConfigSupported(config)
  if (!support.supported) throw new Error(`Encoder rejected ${codec} at ${width}x${height}`)

  let encoderError: Error | null = null
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      muxer.addVideoChunk(chunk, meta)
    },
    error: (error) => {
      encoderError = error instanceof Error ? error : new Error(String(error))
    }
  })
  encoder.configure(config)

  const keyEvery = Math.max(1, Math.round(fps * 2))
  for (let index = 0; index < total; index++) {
    if (encoderError) throw encoderError
    const time = (index * 1000) / fps
    renderFrame(ctx, project, time, renderCtx)
    const frame = new VideoFrame(canvas, {
      timestamp: Math.round((index * 1e6) / fps),
      duration: Math.round(1e6 / fps)
    })
    encoder.encode(frame, { keyFrame: index % keyEvery === 0 })
    frame.close()
    while (encoder.encodeQueueSize > 6) {
      await new Promise((resolve) => setTimeout(resolve, 1))
      if (encoderError) throw encoderError
    }
    if (index % 5 === 0 || index === total - 1) {
      post({ type: 'progress', frame: index + 1, total })
    }
  }

  if (settings.format === 'webm') {
    const padTime = (total * 1000) / fps
    renderFrame(ctx, project, padTime, renderCtx)
    const pad = new VideoFrame(canvas, {
      timestamp: Math.round((total * 1e6) / fps),
      duration: Math.round(1e6 / fps)
    })
    encoder.encode(pad, { keyFrame: false })
    pad.close()
    await encoder.flush()
  }

  await encoder.flush()
  encoder.close()
  if (encoderError) throw encoderError
  muxer.finalize()

  const buffer = target.buffer
  if (!buffer || buffer.byteLength === 0) throw new Error('Muxer produced an empty file')
  const result: ExportSuccess = {
    buffer,
    format: settings.format,
    codec,
    frames: settings.format === 'webm' ? total + 1 : total,
    width,
    height,
    renderMs: Math.round(performance.now() - started),
    audioIncluded: Boolean(audioPlan),
    audioCodec: audioPlan ? audioPlan.codec : null
  }
  post({ type: 'done', result }, [buffer])
}

export function startWorker(): void {
  self.onmessage = async (event: MessageEvent<ExportRequest>) => {
    try {
      await runExport(event.data, (message, transfer) => {
        ;(self as unknown as Worker).postMessage(message, transfer ?? [])
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      ;(self as unknown as Worker).postMessage({ type: 'error', message })
    }
  }
}
