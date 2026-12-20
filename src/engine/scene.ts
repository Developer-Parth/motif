import type { Layer, LayerState, Project, PropId } from './types'
import { DEFAULT_PROPS } from './types'
import { baseValue, sampleChannel } from './channel'

export function isLayerActive(layer: Layer, t: number): boolean {
  return layer.visible && t >= layer.start && t <= layer.end
}

export function resolveLayer(layer: Layer, t: number): LayerState {
  const values = { ...DEFAULT_PROPS }
  const ids = Object.keys(DEFAULT_PROPS) as PropId[]
  for (const id of ids) {
    values[id] = sampleChannel(layer.channels[id], baseValue(layer, id), t)
  }
  return {
    layer,
    values,
    opacity: values.opacity,
    blur: values.blur,
    width: values.width,
    height: values.height,
    active: isLayerActive(layer, t)
  }
}

export function resolveScene(project: Project, t: number): LayerState[] {
  return project.layers.map((layer) => resolveLayer(layer, t))
}

export function activeLayerStates(project: Project, t: number): LayerState[] {
  return resolveScene(project, t).filter((s) => s.active && s.opacity > 0.001)
}

export function layerSize(state: LayerState, project: Project): { w: number; h: number } {
  if (state.layer.kind === 'image') {
    const asset = project.assets.find((a) => a.id === state.layer.assetId)
    if (asset) return { w: state.values.width || asset.width, h: state.values.height || asset.height }
  }
  if (state.layer.kind === 'text') {
    return { w: state.values.width, h: state.values.height }
  }
  return { w: state.values.width, h: state.values.height }
}

export function projectDurationFrames(project: Project): number {
  return Math.max(1, Math.round((project.duration / 1000) * project.fps))
}
