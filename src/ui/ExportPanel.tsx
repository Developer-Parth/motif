import { useEffect, useState } from 'react'
import { setExportStatus, useEditor } from '../state/store'
import type { Capabilities } from '../export/client'
import type { ExportFormat, ExportSettings } from '../export/protocol'
import { frameCount } from '../engine/time'
import { IconClose, IconDownload } from './icons'

interface Props {
  open: boolean
  capabilities: Capabilities | null
  onClose: () => void
  onRender: (settings: ExportSettings) => void
}

function bytesLabel(bytes: number): string {
  if (bytes > 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
  return `${(bytes / 1024).toFixed(0)} KB`
}

export function ExportPanel({ open, capabilities, onClose, onRender }: Props) {
  const state = useEditor()
  const { project, exportStatus } = state
  const [format, setFormat] = useState<ExportFormat>('mp4')
  const [aacAvailable, setAacAvailable] = useState<boolean | null>(null)
  const [scale, setScale] = useState(1)
  const [bitrate, setBitrate] = useState(10_000_000)

  useEffect(() => {
    if (!open) return
    if (capabilities && !capabilities.avc && capabilities.vp9) setFormat('webm')
  }, [open, capabilities])

  useEffect(() => {
    if (!open || typeof AudioEncoder === 'undefined') return
    let cancelled = false
    void AudioEncoder.isConfigSupported({
      codec: 'mp4a.40.2',
      sampleRate: 48000,
      numberOfChannels: 2,
      bitrate: 128000
    })
      .then((result) => {
        if (!cancelled) setAacAvailable(Boolean(result.supported))
      })
      .catch(() => {
        if (!cancelled) setAacAvailable(false)
      })
    return () => {
      cancelled = true
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  const frames = frameCount(project.duration, project.fps)
  const running = exportStatus.state === 'running'
  const result = exportStatus.result
  const progress = exportStatus.total ? Math.round((exportStatus.frame / exportStatus.total) * 100) : 0

  return (
    <div className="modal-backdrop" onPointerDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-label="Export video">
        <div className="modal-head">
          <span className="modal-title">Export</span>
          <button className="icon-btn" onClick={onClose} title="Close">
            <IconClose />
          </button>
        </div>
        <div className="modal-body">
          <div className="stat-grid">
            <div className="stat">
              <div className="stat-label">Frames</div>
              <div className="stat-value">{frames}</div>
            </div>
            <div className="stat">
              <div className="stat-label">Resolution</div>
              <div className="stat-value">
                {Math.round(project.width * scale)}×{Math.round(project.height * scale)}
              </div>
            </div>
            <div className="stat">
              <div className="stat-label">Duration</div>
              <div className="stat-value">{(project.duration / 1000).toFixed(2)}s</div>
            </div>
            <div className="stat">
              <div className="stat-label">Frame rate</div>
              <div className="stat-value">{project.fps} fps</div>
            </div>
            <div className="stat">
              <div className="stat-label">Audio clips</div>
              <div className="stat-value">{(project.audio ?? []).length}</div>
            </div>
            <div className="stat">
              <div className="stat-label">Audio codec</div>
              <div className="stat-value">
                {format === 'webm' ? 'Opus' : aacAvailable === null ? 'AAC' : aacAvailable ? 'AAC' : 'Opus (WebM)'}
              </div>
            </div>
          </div>

          <div className="export-grid">
            <label className="mini-field">
              <span className="mini-label">Format</span>
              <div className="seg">
                <button className={format === 'mp4' ? 'on' : ''} onClick={() => setFormat('mp4')} disabled={running}>
                  MP4
                </button>
                <button className={format === 'webm' ? 'on' : ''} onClick={() => setFormat('webm')} disabled={running}>
                  WebM
                </button>
              </div>
            </label>
            <label className="mini-field">
              <span className="mini-label">Scale</span>
              <div className="seg">
                {[1, 0.75, 0.5].map((s) => (
                  <button key={s} className={scale === s ? 'on' : ''} onClick={() => setScale(s)} disabled={running}>
                    {s * 100}%
                  </button>
                ))}
              </div>
            </label>
          </div>

          <label className="mini-field">
            <span className="mini-label">Bitrate</span>
            <div className="seg">
              {[4_000_000, 10_000_000, 18_000_000].map((b) => (
                <button key={b} className={bitrate === b ? 'on' : ''} onClick={() => setBitrate(b)} disabled={running}>
                  {b / 1_000_000} Mbps
                </button>
              ))}
            </div>
          </label>

          <div>
            <div className="cap-row">
              <span>WebCodecs encoder</span>
              <span className={capabilities?.webcodecs ? 'cap-yes' : 'cap-no'}>
                {capabilities ? (capabilities.webcodecs ? 'available' : 'unavailable') : 'checking'}
              </span>
            </div>
            <div className="cap-row">
              <span>H.264 / MP4</span>
              <span className={capabilities?.avc ? 'cap-yes' : 'cap-no'}>
                {capabilities ? (capabilities.avc ? 'available' : 'unavailable') : 'checking'}
              </span>
            </div>
            <div className="cap-row">
              <span>VP9 / WebM</span>
              <span className={capabilities?.vp9 ? 'cap-yes' : 'cap-no'}>
                {capabilities ? (capabilities.vp9 ? 'available' : 'unavailable') : 'checking'}
              </span>
            </div>
            <div className="cap-row">
              <span>MediaRecorder fallback</span>
              <span className={capabilities?.mediaRecorder ? 'cap-yes' : 'cap-no'}>
                {capabilities ? (capabilities.mediaRecorder ? 'available' : 'unavailable') : 'checking'}
              </span>
            </div>
          </div>

          {running ? (
            <div>
              <div className="progress">
                <div className="progress-bar" style={{ width: `${progress}%` }} />
              </div>
              <div className="easing-readout" style={{ marginTop: 6 }}>
                <span>
                  rendering frame <b>{exportStatus.frame}</b> of <b>{exportStatus.total}</b>
                </span>
                <span>{progress}%</span>
              </div>
            </div>
          ) : null}

          {exportStatus.state === 'error' ? <div className="note" style={{ color: '#ff8a6a' }}>{exportStatus.message}</div> : null}

          {result ? (
            <div>
              <video className="preview" src={result.url} controls loop playsInline />
              <div className="stat-grid" style={{ marginTop: 10 }}>
                <div className="stat">
                  <div className="stat-label">File size</div>
                  <div className="stat-value">{bytesLabel(result.bytes)}</div>
                </div>
                <div className="stat">
                  <div className="stat-label">Frames encoded</div>
                  <div className="stat-value">{result.frames}</div>
                </div>
                <div className="stat">
                  <div className="stat-label">Render time</div>
                  <div className="stat-value">{(result.renderMs / 1000).toFixed(2)}s</div>
                </div>
                <div className="stat">
                  <div className="stat-label">ms / frame</div>
                  <div className="stat-value">{(result.renderMs / result.frames).toFixed(1)}</div>
                </div>
                <div className="stat">
                  <div className="stat-label">Container</div>
                  <div className="stat-value">{result.format.toUpperCase()}</div>
                </div>
                <div className="stat">
                  <div className="stat-label">Codec</div>
                  <div className="stat-value">{result.codec.split('.')[0]}</div>
                </div>
                <div className="stat">
                  <div className="stat-label">Audio</div>
                  <div className="stat-value">
                    {result.audioIncluded ? (result.audioCodec === 'opus' ? 'Opus' : 'AAC') : 'none'}
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          {result?.formatNote ? (
            <p className="note" style={{ color: '#e8c547' }}>
              {result.formatNote}
            </p>
          ) : null}
          <p className="note">
            Frames are rendered off the main thread into an OffscreenCanvas, encoded with WebCodecs and muxed
            in the worker. Nothing leaves this browser.
          </p>
        </div>
        <div className="modal-foot">
          {result ? (
            <a className="btn btn-primary" href={result.url} download={result.fileName}>
              <IconDownload />
              Download {result.format.toUpperCase()}
            </a>
          ) : (
            <button
              className="btn btn-primary"
              disabled={running}
              onClick={() => {
                setExportStatus({ state: 'running', frame: 0, total: frames, message: '', result: null })
                onRender({ format, scale, bitrate })
              }}
            >
              {running ? 'Rendering…' : `Render ${format.toUpperCase()}`}
            </button>
          )}
          <span className="spacer" />
          <button className="btn btn-quiet" onClick={onClose}>
            {result ? 'Close' : 'Cancel'}
          </button>
        </div>
      </div>
    </div>
  )
}
