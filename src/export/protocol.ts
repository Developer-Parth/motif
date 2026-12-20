import type { Project } from '../engine/types'

export type ExportFormat = 'mp4' | 'webm'

export interface ExportSettings {
  format: ExportFormat
  scale: number
  bitrate: number
}

export interface ExportRequest {
  project: Project
  assets: { id: string; blob: Blob }[]
  settings: ExportSettings
}

export interface ExportProgress {
  frame: number
  total: number
}

export interface ExportSuccess {
  buffer: ArrayBuffer
  format: ExportFormat
  codec: string
  frames: number
  width: number
  height: number
  renderMs: number
}

export type WorkerMessage =
  | { type: 'progress'; frame: number; total: number }
  | { type: 'done'; result: ExportSuccess }
  | { type: 'error'; message: string }
