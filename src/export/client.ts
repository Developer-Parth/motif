import type { ExportRequest, ExportSettings, ExportSuccess, WorkerMessage } from './protocol'
import type { Project } from '../engine/types'

export interface ExportResult {
  blob: Blob
  url: string
  format: string
  codec: string
  frames: number
  width: number
  height: number
  bytes: number
  durationMs: number
  renderMs: number
  path: 'webcodecs' | 'mediarecorder'
}

export interface Capabilities {
  webcodecs: boolean
  avc: boolean
  vp9: boolean
  mediaRecorder: boolean
}

export async function probeCapabilities(width: number, height: number, fps: number): Promise<Capabilities> {
  const hasEncoder = typeof VideoEncoder !== 'undefined'
  let avc = false
  let vp9 = false
  if (hasEncoder) {
    for (const codec of ['avc1.4d0028', 'vp09.00.10.08']) {
      try {
        const result = await VideoEncoder.isConfigSupported({
          codec,
          width: Math.min(width, 1920),
          height: Math.min(height, 1080),
          bitrate: 4_000_000,
          framerate: fps
        })
        if (codec.startsWith('avc')) avc = Boolean(result.supported)
        else vp9 = Boolean(result.supported)
      } catch {
        if (codec.startsWith('avc')) avc = false
        else vp9 = false
      }
    }
  }
  const mediaRecorder =
    typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement !== 'undefined'
      ? MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ||
        MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
      : false
  return { webcodecs: hasEncoder, avc, vp9, mediaRecorder }
}

export function exportProject(
  project: Project,
  assets: { id: string; blob: Blob }[],
  settings: ExportSettings,
  onProgress: (frame: number, total: number) => void
): Promise<ExportResult> {
  const request: ExportRequest = { project, assets, settings }
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  return new Promise<ExportResult>((resolve, reject) => {
    worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
      const message = event.data
      if (message.type === 'progress') {
        onProgress(message.frame, message.total)
      } else if (message.type === 'done') {
        const success: ExportSuccess = message.result
        const blob = new Blob([success.buffer], {
          type: success.format === 'mp4' ? 'video/mp4' : 'video/webm'
        })
        worker.terminate()
        resolve({
          blob,
          url: URL.createObjectURL(blob),
          format: success.format,
          codec: success.codec,
          frames: success.frames,
          width: success.width,
          height: success.height,
          bytes: blob.size,
          durationMs: (success.frames / project.fps) * 1000,
          renderMs: success.renderMs,
          path: 'webcodecs'
        })
      } else if (message.type === 'error') {
        worker.terminate()
        reject(new Error(message.message))
      }
    }
    worker.onerror = (event) => {
      worker.terminate()
      reject(new Error(event.message || 'Export worker failed'))
    }
    worker.postMessage(request)
  })
}

export function recordFallback(
  project: Project,
  images: Map<string, CanvasImageSource>,
  fps: number,
  render: (ctx: CanvasRenderingContext2D, time: number) => void,
  onProgress: (frame: number, total: number) => void
): Promise<ExportResult> {
  const canvas = document.createElement('canvas')
  canvas.width = project.width
  canvas.height = project.height
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) return Promise.reject(new Error('Canvas unavailable'))
  const stream = canvas.captureStream(fps)
  const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : 'video/webm;codecs=vp8'
  const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 })
  const chunks: BlobPart[] = []
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data)
  }
  const total = Math.max(1, Math.round((project.duration / 1000) * fps))
  const started = performance.now()
  return new Promise<ExportResult>((resolve, reject) => {
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: 'video/webm' })
      resolve({
        blob,
        url: URL.createObjectURL(blob),
        format: 'webm',
        codec: mime,
        frames: total,
        width: project.width,
        height: project.height,
        bytes: blob.size,
        durationMs: project.duration,
        renderMs: Math.round(performance.now() - started),
        path: 'mediarecorder'
      })
    }
    recorder.onerror = () => reject(new Error('MediaRecorder failed'))
    recorder.start()
    const frameMs = 1000 / fps
    const t0 = performance.now()
    let index = 0
    const step = () => {
      if (index >= total) {
        recorder.stop()
        return
      }
      const target = index * frameMs
      const wait = target - (performance.now() - t0)
      if (wait > 0) {
        window.setTimeout(step, wait)
        return
      }
      render(ctx, target)
      index++
      onProgress(index, total)
      window.setTimeout(step, 0)
    }
    void images
    step()
  })
}
