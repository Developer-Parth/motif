import { useSyncExternalStore } from 'react'
import type { AudioClip, Easing, Layer, LayerKind, Project, PropId } from '../engine/types'
import {
  baseValue,
  channelKeyframeAt,
  moveKeyframe as moveKeyframeInLayer,
  removeKeyframe as removeKeyframeFromLayer,
  setKeyframeEasing,
  setStaticValue,
  upsertKeyframe,
  uid
} from '../engine/channel'
import { BEZIER_OUT, demoProject, emptyProject, layerDefaults, textContent } from '../engine/defaults'
import { clamp, snapToFrame } from '../engine/time'

export interface Selection {
  layerId: string | null
  prop: PropId | null
  keyframeId: string | null
  audioClipId: string | null
}

export interface ExportResultView {
  url: string
  format: string
  codec: string
  frames: number
  width: number
  height: number
  bytes: number
  durationMs: number
  renderMs: number
  path: string
  fileName: string
  audioIncluded: boolean
  audioCodec: string | null
  formatNote: string | null
}

export interface ExportStatus {
  state: 'idle' | 'running' | 'done' | 'error'
  frame: number
  total: number
  message: string
  result: ExportResultView | null
}

export interface EditorState {
  project: Project
  time: number
  playing: boolean
  loop: boolean
  selection: Selection
  past: { project: Project; label: string }[]
  future: { project: Project; label: string }[]
  zoom: number
  snap: boolean
  toast: string
  exportStatus: ExportStatus
  savedAt: number | null
  dirty: boolean
}

const emptyExport: ExportStatus = { state: 'idle', frame: 0, total: 0, message: '', result: null }

function initialState(): EditorState {
  const project = demoProject()
  const title = project.layers.find((layer) => layer.name === 'Title')
  return {
    project,
    time: 1900,
    playing: false,
    loop: true,
    selection: { layerId: title ? title.id : null, prop: null, keyframeId: null, audioClipId: null },
    past: [],
    future: [],
    zoom: 150,
    snap: true,
    toast: '',
    exportStatus: { ...emptyExport },
    savedAt: null,
    dirty: false
  }
}

let state: EditorState = initialState()
const listeners = new Set<() => void>()

function emit(): void {
  for (const listener of listeners) listener()
}

function set(patch: Partial<EditorState>): void {
  state = { ...state, ...patch }
  emit()
}

export function getState(): EditorState {
  return state
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useEditor(): EditorState {
  return useSyncExternalStore(subscribe, getState, getState)
}

let gestureSnapshot: Project | null = null

export function beginGesture(): void {
  gestureSnapshot = state.project
}

export function endGesture(label: string): void {
  const snapshot = gestureSnapshot
  gestureSnapshot = null
  if (!snapshot || snapshot === state.project) return
  set({
    past: [...state.past, { project: snapshot, label }].slice(-120),
    future: [],
    dirty: true
  })
}

export function editProject(fn: (project: Project) => Project, label: string, history = true): void {
  const next = fn(state.project)
  if (next === state.project) return
  if (history && !gestureSnapshot) {
    set({
      project: next,
      past: [...state.past, { project: state.project, label }].slice(-120),
      future: [],
      dirty: true
    })
    return
  }
  set({ project: next, dirty: true })
}

export function undo(): void {
  const entry = state.past[state.past.length - 1]
  if (!entry) return
  set({
    project: entry.project,
    past: state.past.slice(0, -1),
    future: [{ project: state.project, label: entry.label }, ...state.future].slice(0, 120),
    dirty: true,
    toast: `Undo ${entry.label}`
  })
}

export function redo(): void {
  const entry = state.future[0]
  if (!entry) return
  set({
    project: entry.project,
    past: [...state.past, { project: state.project, label: entry.label }].slice(-120),
    future: state.future.slice(1),
    dirty: true,
    toast: `Redo ${entry.label}`
  })
}

export function setTime(time: number, snap = false): void {
  const project = state.project
  const next = clamp(snap ? snapToFrame(time, project.fps) : time, 0, project.duration)
  if (next === state.time) return
  set({ time: next })
}

export function setPlaying(playing: boolean): void {
  if (playing && state.time >= state.project.duration) set({ time: 0 })
  set({ playing })
}

export function togglePlaying(): void {
  setPlaying(!state.playing)
}

export function setLoop(loop: boolean): void {
  set({ loop })
}

export function setSnap(snap: boolean): void {
  set({ snap })
}

export function setZoom(zoom: number): void {
  set({ zoom: clamp(zoom, 24, 1200) })
}

export function selectLayer(layerId: string | null): void {
  set({ selection: { layerId, prop: null, keyframeId: null, audioClipId: null } })
}

export function selectKeyframe(layerId: string, prop: PropId, keyframeId: string): void {
  set({ selection: { layerId, prop, keyframeId, audioClipId: null } })
}

export function selectAudioClip(audioClipId: string | null): void {
  set({ selection: { layerId: null, prop: null, keyframeId: null, audioClipId } })
}

export function clearSelection(): void {
  set({ selection: { layerId: null, prop: null, keyframeId: null, audioClipId: null } })
}

export function addAudioClip(clip: AudioClip): void {
  editProject((project) => ({ ...project, audio: [...(project.audio ?? []), clip] }), 'Add audio')
  selectAudioClip(clip.id)
}

export function updateAudioClip(id: string, patch: Partial<AudioClip>, history = true): void {
  editProject(
    (project) => ({
      ...project,
      audio: (project.audio ?? []).map((clip) => (clip.id === id ? { ...clip, ...patch } : clip))
    }),
    'Edit audio',
    history
  )
}

export function removeAudioClip(id: string): void {
  editProject((project) => ({ ...project, audio: (project.audio ?? []).filter((clip) => clip.id !== id) }), 'Remove audio')
  set({ selection: { layerId: null, prop: null, keyframeId: null, audioClipId: null } })
}

export function toast(message: string): void {
  set({ toast: message })
}

export function updateLayer(layerId: string, fn: (layer: Layer) => Layer, label: string, history = true): void {
  editProject(
    (project) => ({
      ...project,
      layers: project.layers.map((layer) => (layer.id === layerId ? fn(layer) : layer))
    }),
    label,
    history
  )
}

function sampleCurrent(layer: Layer, prop: PropId, t: number): number {
  const channel = layer.channels[prop]
  if (channel && channel.keyframes.length > 0) {
    const kf = channelKeyframeAt(channel, t)
    if (kf) return kf.v
    const before = [...channel.keyframes].reverse().find((k) => k.t <= t) ?? channel.keyframes[0]
    return before.v
  }
  return baseValue(layer, prop)
}

export function setProp(layerId: string, prop: PropId, value: number, history = true): void {
  const project = state.project
  const t = snapToFrame(state.time, project.fps)
  updateLayer(
    layerId,
    (layer) => {
      const channel = layer.channels[prop]
      if (channel && channel.keyframes.length > 0) {
        const existing = channelKeyframeAt(channel, t)
        return upsertKeyframe(layer, prop, t, value, existing?.easing ?? BEZIER_OUT)
      }
      return setStaticValue(layer, prop, value)
    },
    `Set ${prop}`,
    history
  )
}

export function toggleKeyframe(layerId: string, prop: PropId): void {
  const project = state.project
  const t = snapToFrame(state.time, project.fps)
  const layer = project.layers.find((l) => l.id === layerId)
  if (!layer) return
  const channel = layer.channels[prop]
  const existing = channelKeyframeAt(channel, t)
  if (existing) {
    updateLayer(layerId, (l) => removeKeyframeFromLayer(l, prop, existing.id), `Remove ${prop} key`)
    set({ selection: { layerId, prop: null, keyframeId: null, audioClipId: null } })
    return
  }
  const value = sampleCurrent(layer, prop, t)
  editProject((p) => ({
    ...p,
    layers: p.layers.map((l) => (l.id === layerId ? upsertKeyframe(l, prop, t, value, BEZIER_OUT) : l))
  }), `Add ${prop} key`)
  const next = state.project.layers.find((l) => l.id === layerId)
  const created = next?.channels[prop]?.keyframes.find((k) => Math.abs(k.t - t) < 0.5)
  if (created) set({ selection: { layerId, prop, keyframeId: created.id, audioClipId: null } })
}

export function removeKeyframe(layerId: string, prop: PropId, keyframeId: string): void {
  updateLayer(layerId, (l) => removeKeyframeFromLayer(l, prop, keyframeId), 'Delete key')
  set({ selection: { layerId, prop: null, keyframeId: null, audioClipId: null } })
}

export function setEasing(layerId: string, prop: PropId, keyframeId: string, easing: Easing, history = true): void {
  updateLayer(layerId, (l) => setKeyframeEasing(l, prop, keyframeId, easing), 'Set easing', history)
}

export function moveKeyframe(layerId: string, prop: PropId, keyframeId: string, t: number, history = false): void {
  const project = state.project
  const next = clamp(state.snap ? snapToFrame(t, project.fps) : t, 0, project.duration)
  updateLayer(layerId, (l) => moveKeyframeInLayer(l, prop, keyframeId, next), 'Move key', history)
}

export function addLayer(kind: LayerKind): void {
  const project = state.project
  const count = project.layers.filter((l) => l.kind === kind).length + 1
  const names: Record<LayerKind, string> = {
    rect: 'Rectangle',
    ellipse: 'Ellipse',
    text: 'Text',
    image: 'Image'
  }
  const layer: Layer = {
    id: uid('l'),
    name: `${names[kind]} ${count}`,
    kind,
    visible: true,
    locked: false,
    start: 0,
    end: project.duration,
    color: kind === 'text' ? '#f2f2f4' : '#ff6a3d',
    base: { x: 0, y: 0, ...layerDefaults(kind) },
    channels: {},
    text: kind === 'text' ? textContent('Text', { weight: 600, tracking: -12 }) : undefined
  }
  editProject((p) => ({ ...p, layers: [...p.layers, layer] }), `Add ${names[kind]}`)
  selectLayer(layer.id)
}

export function duplicateLayer(layerId: string): void {
  const project = state.project
  const layer = project.layers.find((l) => l.id === layerId)
  if (!layer) return
  const copy: Layer = {
    ...layer,
    id: uid('l'),
    name: `${layer.name} copy`,
    channels: Object.fromEntries(
      Object.entries(layer.channels).map(([prop, channel]) => [
        prop,
        { keyframes: (channel?.keyframes ?? []).map((k) => ({ ...k, id: uid() })) }
      ])
    )
  }
  const index = project.layers.findIndex((l) => l.id === layerId)
  const layers = [...project.layers]
  layers.splice(index + 1, 0, copy)
  editProject((p) => ({ ...p, layers }), 'Duplicate layer')
  selectLayer(copy.id)
}

export function deleteLayer(layerId: string): void {
  editProject((p) => ({ ...p, layers: p.layers.filter((l) => l.id !== layerId) }), 'Delete layer')
  clearSelection()
}

export function reorderLayer(layerId: string, direction: -1 | 1): void {
  const project = state.project
  const index = project.layers.findIndex((l) => l.id === layerId)
  const target = index + direction
  if (index < 0 || target < 0 || target >= project.layers.length) return
  const layers = [...project.layers]
  const [moved] = layers.splice(index, 1)
  layers.splice(target, 0, moved)
  editProject((p) => ({ ...p, layers }), 'Reorder layer')
}

export function renameLayer(layerId: string, name: string): void {
  updateLayer(layerId, (l) => ({ ...l, name }), 'Rename layer')
}

export function toggleLayerFlag(layerId: string, flag: 'visible' | 'locked'): void {
  updateLayer(layerId, (l) => ({ ...l, [flag]: !l[flag] }), flag === 'visible' ? 'Toggle visibility' : 'Toggle lock')
}

export function setLayerWindow(layerId: string, start: number, end: number): void {
  const project = state.project
  updateLayer(
    layerId,
    (l) => ({
      ...l,
      start: clamp(start, 0, project.duration),
      end: clamp(end, 0, project.duration)
    }),
    'Trim layer'
  )
}

export function updateText(layerId: string, patch: Partial<NonNullable<Layer['text']>>): void {
  updateLayer(layerId, (l) => ({ ...l, text: { ...(l.text ?? textContent('Text')), ...patch } }), 'Edit text')
}

export function setLayerColor(layerId: string, color: string): void {
  updateLayer(layerId, (l) => ({ ...l, color }), 'Set color')
}

export function renameProjectName(name: string): void {
  const trimmed = name.trim()
  if (!trimmed) return
  editProject((p) => ({ ...p, name: trimmed }), 'Rename project')
}

export function setProjectSettings(
  patch: Partial<Pick<Project, 'name' | 'width' | 'height' | 'fps' | 'duration' | 'background'>>
): void {
  editProject((p) => {
    const next = { ...p, ...patch }
    if (patch.duration !== undefined) {
      next.layers = p.layers.map((l) => ({ ...l, end: Math.min(l.end, patch.duration as number) }))
    }
    return next
  }, 'Project settings')
}

export function loadProject(project: Project): void {
  set({
    project,
    time: 0,
    playing: false,
    selection: { layerId: project.layers[0]?.id ?? null, prop: null, keyframeId: null, audioClipId: null },
    past: [],
    future: [],
    exportStatus: { ...emptyExport },
    dirty: false
  })
}

export function newProject(): void {
  loadProject(emptyProject())
}

export function setExportStatus(patch: Partial<ExportStatus>): void {
  set({ exportStatus: { ...state.exportStatus, ...patch } })
}

export function markSaved(savedAt: number): void {
  set({ savedAt, dirty: false })
}

export function resetToast(): void {
  if (state.toast) set({ toast: '' })
}

export function currentLayer(): Layer | null {
  const id = state.selection.layerId
  if (!id) return null
  return state.project.layers.find((l) => l.id === id) ?? null
}

export function selectedKeyframe(): { prop: PropId; id: string; t: number; v: number; easing: Easing } | null {
  const { layerId, prop, keyframeId } = state.selection
  if (!layerId || !prop || !keyframeId) return null
  const layer = state.project.layers.find((l) => l.id === layerId)
  const channel = layer?.channels[prop]
  const kf = channel?.keyframes.find((k) => k.id === keyframeId)
  if (!kf) return null
  return { prop, id: kf.id, t: kf.t, v: kf.v, easing: kf.easing }
}
