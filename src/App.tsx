import { useCallback, useEffect, useRef, useState } from 'react'
import { TopBar } from './ui/TopBar'
import { LayersPanel } from './ui/LayersPanel'
import { Stage } from './ui/Stage'
import { Inspector } from './ui/Inspector'
import { Timeline } from './ui/Timeline'
import { ExportPanel } from './ui/ExportPanel'
import { ProjectsDialog } from './ui/ProjectsDialog'
import {
  deleteLayer,
  duplicateLayer,
  getState,
  loadProject,
  markSaved,
  redo,
  removeKeyframe,
  resetToast,
  setExportStatus,
  setPlaying,
  setProp,
  setSnap,
  setTime,
  setZoom,
  toggleKeyframe,
  togglePlaying,
  undo,
  useEditor
} from './state/store'
import { editProject, selectAudioClip, selectLayer, updateAudioClip } from './state/store'
import { demoProject } from './engine/defaults'
import { baseValue, sampleChannel } from './engine/channel'
import { loadAudioAsset, renderMix } from './audio/engine'
import type { AudioClip } from './engine/types'
import type { Project, PropId } from './engine/types'
import { clamp, snapToFrame } from './engine/time'
import { exportProject, probeCapabilities, recordFallback } from './export/client'
import type { Capabilities } from './export/client'
import type { ExportSettings } from './export/protocol'
import { listProjects, putAsset, readAssets, readProject, saveProject } from './persist/db'
import { uid } from './engine/channel'
import { renderFrame } from './engine/render'

export function App() {
  const state = useEditor()
  const [exportOpen, setExportOpen] = useState(false)
  const [projectsOpen, setProjectsOpen] = useState(false)
  const [capabilities, setCapabilities] = useState<Capabilities | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const audioRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let cancelled = false
    void probeCapabilities(state.project.width, state.project.height, state.project.fps).then((caps) => {
      if (!cancelled) setCapabilities(caps)
    })
    return () => {
      cancelled = true
    }
  }, [state.project.width, state.project.height, state.project.fps])

  useEffect(() => {
    if (!state.dirty) return
    const id = window.setTimeout(async () => {
      const at = await saveProject(getState().project)
      markSaved(at)
    }, 700)
    return () => window.clearTimeout(id)
  }, [state.dirty, state.project])

  useEffect(() => {
    if (!state.toast) return
    const id = window.setTimeout(resetToast, 1800)
    return () => window.clearTimeout(id)
  }, [state.toast])

  const runExport = useCallback(
    async (settings: ExportSettings) => {
      const current = getState()
      const project = current.project
      const assets = await readAssets(project.assets.map((a) => a.id))
      for (const asset of project.assets) {
        if (asset.kind !== 'audio') continue
        const found = assets.find((a) => a.id === asset.id)
        if (!found) continue
        try {
          await loadAudioAsset(asset.id, found.blob)
        } catch {
          continue
        }
      }
      const mix = await renderMix(project)
      const slug = project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'sequence'
      const fileName = `motif-${slug}-${project.fps}fps.${settings.format}`
      try {
        const useWebCodecs =
          capabilities?.webcodecs && (settings.format === 'webm' ? capabilities.vp9 : capabilities.avc)
        const result = useWebCodecs
          ? await exportProject(project, assets, settings, (frame, total) => setExportStatus({ frame, total }), mix)
          : await (async () => {
              const images = new Map<string, CanvasImageSource>()
              for (const asset of assets) {
                try {
                  images.set(asset.id, await createImageBitmap(asset.blob))
                } catch {
                  continue
                }
              }
              return recordFallback(
                project,
                images,
                project.fps,
                (ctx, time) => {
                  ctx.setTransform(1, 0, 0, 1, 0, 0)
                  renderFrame(ctx, project, time, { images })
                },
                (frame, total) => setExportStatus({ frame, total })
              )
            })()
        setExportStatus({
          state: 'done',
          frame: result.frames,
          total: result.frames,
          result: { ...result, fileName }
        })
      } catch (error) {
        setExportStatus({
          state: 'error',
          message: error instanceof Error ? error.message : String(error)
        })
      }
    },
    [capabilities]
  )

  const saveNow = useCallback(async () => {
    const at = await saveProject(getState().project)
    markSaved(at)
  }, [])

  useEffect(() => {
    if (state.savedAt !== null || state.dirty) return
    const id = window.setTimeout(() => {
      void saveNow()
    }, 1400)
    return () => window.clearTimeout(id)
  }, [state.savedAt, state.dirty, saveNow])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const typing =
        !!target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      if (typing) return
      const mod = event.metaKey || event.ctrlKey
      const key = event.key.toLowerCase()
      const current = getState()
      const project = current.project
      const frameMs = 1000 / project.fps

      if (mod && key === 'z') {
        event.preventDefault()
        if (event.shiftKey) redo()
        else undo()
        return
      }
      if (mod && key === 's') {
        event.preventDefault()
        void saveNow()
        return
      }
      if (mod && key === 'd') {
        event.preventDefault()
        if (current.selection.layerId) duplicateLayer(current.selection.layerId)
        return
      }
      if (mod) return

      switch (event.key) {
        case ' ':
          event.preventDefault()
          togglePlaying()
          break
        case 'ArrowLeft':
          event.preventDefault()
          setTime(clamp(snapToFrame(current.time, project.fps) - frameMs * (event.shiftKey ? 10 : 1), 0, project.duration))
          break
        case 'ArrowRight':
          event.preventDefault()
          setTime(clamp(snapToFrame(current.time, project.fps) + frameMs * (event.shiftKey ? 10 : 1), 0, project.duration))
          break
        case 'Home':
          setTime(0)
          break
        case 'End':
          setTime(project.duration)
          break
        case 'k':
        case 'K': {
          const layer = project.layers.find((l) => l.id === current.selection.layerId)
          if (!layer) break
          const animated = Object.keys(layer.channels) as PropId[]
          const targets: PropId[] = animated.length > 0 ? animated : ['x', 'y', 'opacity']
          for (const prop of targets) toggleKeyframe(layer.id, prop)
          break
        }
        case 'Delete':
        case 'Backspace': {
          const { layerId, prop, keyframeId } = current.selection
          if (layerId && prop && keyframeId) removeKeyframe(layerId, prop, keyframeId)
          else if (layerId) deleteLayer(layerId)
          break
        }
        case 'Escape':
          selectLayer(null)
          break
        case '[':
          setZoom(current.zoom / 1.25)
          break
        case ']':
          setZoom(current.zoom * 1.25)
          break
        case 'l':
        case 'L':
          setPlaying(!current.playing)
          break
        case 'n':
        case 'N':
          setSnap(!current.snap)
          break
        default:
          break
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [saveNow])

  useEffect(() => {
    const api = {
      project: () => getState().project,
      exportCurrent: async (options: { format?: 'mp4' | 'webm'; scale?: number; duration?: number }) => {
        const project: Project = {
          ...getState().project,
          duration: options.duration ?? getState().project.duration
        }
        const assets = await readAssets(project.assets.map((a) => a.id))
        for (const asset of project.assets) {
          if (asset.kind !== 'audio') continue
          const found = assets.find((a) => a.id === asset.id)
          if (found) await loadAudioAsset(asset.id, found.blob)
        }
        const mix = await renderMix(project)
        const result = await exportProject(
          project,
          assets,
          { format: options.format ?? 'mp4', scale: options.scale ?? 0.5, bitrate: 6_000_000 },
          () => undefined,
          mix
        )
        const buffer = await result.blob.arrayBuffer()
        const bytes = new Uint8Array(buffer)
        let binary = ''
        const chunk = 0x8000
        for (let i = 0; i < bytes.length; i += chunk) {
          binary += String.fromCharCode(...Array.from(bytes.subarray(i, i + chunk)))
        }
        return {
          b64: btoa(binary),
          bytes: result.bytes,
          frames: result.frames,
          width: result.width,
          height: result.height,
          format: result.format,
          codec: result.codec,
          audioIncluded: result.audioIncluded,
          audioCodec: result.audioCodec,
          renderMs: result.renderMs,
          durationMs: result.durationMs
        }
      },
      exportFallbackTest: async () => {
        const base = demoProject()
        const project: Project = { ...base, duration: 1000 }
        const result = await recordFallback(
          project,
          new Map(),
          project.fps,
          (ctx, time) => {
            ctx.setTransform(1, 0, 0, 1, 0, 0)
            renderFrame(ctx, project, time, { images: new Map() })
          },
          () => undefined
        )
        const buffer = await result.blob.arrayBuffer()
        const bytes = new Uint8Array(buffer)
        let binary = ''
        const chunk = 0x8000
        for (let i = 0; i < bytes.length; i += chunk) {
          binary += String.fromCharCode(...Array.from(bytes.subarray(i, i + chunk)))
        }
        return {
          b64: btoa(binary),
          bytes: result.bytes,
          frames: result.frames,
          width: result.width,
          height: result.height,
          format: result.format,
          path: result.path,
          renderMs: result.renderMs
        }
      },
      save: async () => {
        const at = await saveProject(getState().project)
        markSaved(at)
        return at
      },
      projects: () => listProjects(),
      open: async (id: string) => {
        const project = await readProject(id)
        if (!project) return null
        loadProject(project)
        return {
          name: project.name,
          layers: project.layers.length,
          keyframes: project.layers.reduce(
            (sum, layer) =>
              sum + Object.values(layer.channels).reduce((n, channel) => n + (channel?.keyframes.length ?? 0), 0),
            0
          )
        }
      },
      setTime: (ms: number) => setTime(ms),
      setAudioFades: (id: string, fadeIn: number, fadeOut: number) => updateAudioClip(id, { fadeIn, fadeOut }),
      selectByName: (name: string) => {
        const layer = getState().project.layers.find((l) => l.name === name)
        if (layer) selectLayer(layer.id)
        return layer?.id ?? null
      },
      setProp: (layerId: string, prop: PropId, value: number) => setProp(layerId, prop, value),
      readProp: (layerId: string, prop: PropId) => {
        const layer = getState().project.layers.find((l) => l.id === layerId)
        if (!layer) return null
        const t = snapToFrame(getState().time, getState().project.fps)
        return sampleChannel(layer.channels[prop], baseValue(layer, prop), t)
      },
      history: () => ({ past: getState().past.length, future: getState().future.length }),
      undo: () => undo(),
      redo: () => redo(),
      toggleKeyframe: (layerId: string, prop: PropId) => toggleKeyframe(layerId, prop),
      keyframeCount: () =>
        getState().project.layers.reduce(
          (sum, layer) =>
            sum + Object.values(layer.channels).reduce((n, channel) => n + (channel?.keyframes.length ?? 0), 0),
          0
        ),
      exportTest: async (options: {
        width?: number
        height?: number
        fps?: number
        duration?: number
        format?: 'mp4' | 'webm'
        scale?: number
      }) => {
        const base = demoProject()
        const project: Project = {
          ...base,
          width: options.width ?? base.width,
          height: options.height ?? base.height,
          fps: options.fps ?? 30,
          duration: options.duration ?? 2000
        }
        const result = await exportProject(
          project,
          [],
          { format: options.format ?? 'mp4', scale: options.scale ?? 1, bitrate: 6_000_000 },
          () => undefined
        )
        const buffer = await result.blob.arrayBuffer()
        const bytes = new Uint8Array(buffer)
        let binary = ''
        const chunk = 0x8000
        for (let i = 0; i < bytes.length; i += chunk) {
          binary += String.fromCharCode(...Array.from(bytes.subarray(i, i + chunk)))
        }
        return {
          b64: btoa(binary),
          bytes: result.bytes,
          frames: result.frames,
          width: result.width,
          height: result.height,
          format: result.format,
          codec: result.codec,
          renderMs: result.renderMs,
          durationMs: result.durationMs,
          path: result.path
        }
      }
    }
    ;(window as unknown as { __motif: typeof api }).__motif = api
  }, [])

  const onPickImage = () => fileRef.current?.click()
  const onPickAudio = () => audioRef.current?.click()

  const onAudioFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const assetId = uid('a')
    await putAsset(assetId, file.name, file.type, file)
    let duration = 4000
    try {
      const buffer = await loadAudioAsset(assetId, file)
      duration = Math.round(buffer.duration * 1000)
    } catch {
      return
    }
    const clip: AudioClip = {
      id: uid('c'),
      assetId,
      name: file.name.replace(/\.[^.]+$/, ''),
      start: 0,
      offset: 0,
      duration,
      gain: 1,
      fadeIn: 0,
      fadeOut: 0,
      sourceDuration: duration
    }
    editProject(
      (project) => ({
        ...project,
        assets: [
          ...project.assets,
          { id: assetId, name: file.name, width: 0, height: 0, kind: 'audio', duration }
        ],
        audio: [...(project.audio ?? []), clip]
      }),
      'Import audio'
    )
    selectAudioClip(clip.id)
  }

  const onFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const bitmap = await createImageBitmap(file)
    const assetId = uid('a')
    await putAsset(assetId, file.name, file.type, file)
    const layerId = uid('l')
    editProject(
      (project) => ({
        ...project,
        assets: [...project.assets, { id: assetId, name: file.name, width: bitmap.width, height: bitmap.height }],
        layers: [
          ...project.layers,
          {
            id: layerId,
            name: file.name.replace(/\.[^.]+$/, ''),
            kind: 'image',
            visible: true,
            locked: false,
            start: 0,
            end: project.duration,
            color: '#ffffff',
            base: { x: 0, y: 0, width: Math.min(bitmap.width, project.width), height: Math.min(bitmap.height, project.height) },
            channels: {},
            assetId
          }
        ]
      }),
      'Import image'
    )
    bitmap.close()
    selectLayer(layerId)
  }

  return (
    <div className="app">
      <TopBar onExport={() => setExportOpen(true)} onProjects={() => setProjectsOpen(true)} />
      <div className="workspace">
        <LayersPanel onPickImage={onPickImage} onPickAudio={onPickAudio} />
        <Stage />
        <Inspector />
      </div>
      <Timeline />
      <ExportPanel
        open={exportOpen}
        capabilities={capabilities}
        onClose={() => setExportOpen(false)}
        onRender={(settings) => void runExport(settings)}
      />
      <ProjectsDialog open={projectsOpen} onClose={() => setProjectsOpen(false)} />
      {state.toast ? <div className="toast">{state.toast}</div> : null}
      <div className="narrow-notice">
        Motif is a desktop editor: the timeline and inspector need about 1280px. Open it on a wider screen to
        animate and export.
      </div>
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={(event) => void onFile(event)} />
      <input ref={audioRef} type="file" accept="audio/*" hidden onChange={(event) => void onAudioFile(event)} />
    </div>
  )
}
