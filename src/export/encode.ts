import { Muxer as Mp4Muxer, ArrayBufferTarget as Mp4Target } from 'mp4-muxer'
import { Muxer as WebmMuxer, ArrayBufferTarget as WebmTarget } from 'webm-muxer'
import type { ExportRequest, ExportSuccess, WorkerMessage } from './protocol'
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

  const target = settings.format === 'mp4' ? new Mp4Target() : new WebmTarget()
  const muxer =
    settings.format === 'mp4'
      ? new Mp4Muxer({
          target: target as Mp4Target,
          video: { codec: 'avc', width, height, frameRate: fps },
          fastStart: 'in-memory'
        })
      : new WebmMuxer({
          target: target as WebmTarget,
          video: { codec: 'V_VP9', width, height, frameRate: fps }
        })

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
    frames: total,
    width,
    height,
    renderMs: Math.round(performance.now() - started)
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
