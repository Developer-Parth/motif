export type LayerKind = 'rect' | 'ellipse' | 'text' | 'image'

export type PropId =
  | 'x'
  | 'y'
  | 'scaleX'
  | 'scaleY'
  | 'rotation'
  | 'opacity'
  | 'width'
  | 'height'
  | 'radius'
  | 'fontSize'
  | 'blur'

export type EasingKind = 'linear' | 'hold' | 'bezier'

export interface Easing {
  kind: EasingKind
  x1: number
  y1: number
  x2: number
  y2: number
}

export interface Keyframe {
  id: string
  t: number
  v: number
  easing: Easing
}

export interface Channel {
  keyframes: Keyframe[]
}

export interface TextContent {
  value: string
  weight: number
  family: string
  align: 'left' | 'center' | 'right'
  tracking: number
  lineHeight: number
}

export interface Layer {
  id: string
  name: string
  kind: LayerKind
  visible: boolean
  locked: boolean
  start: number
  end: number
  color: string
  base: Partial<Record<PropId, number>>
  channels: Partial<Record<PropId, Channel>>
  text?: TextContent
  assetId?: string
}

export interface AssetRef {
  id: string
  name: string
  width: number
  height: number
  kind?: 'image' | 'audio'
  duration?: number
}

export interface AudioClip {
  id: string
  assetId: string
  name: string
  start: number
  offset: number
  duration: number
  gain: number
  fadeIn: number
  fadeOut: number
  sourceDuration: number
}

export interface Project {
  id: string
  name: string
  width: number
  height: number
  fps: number
  duration: number
  background: string
  layers: Layer[]
  assets: AssetRef[]
  audio: AudioClip[]
}

export interface LayerState {
  layer: Layer
  values: Record<PropId, number>
  opacity: number
  blur: number
  width: number
  height: number
  active: boolean
}

export const DEFAULT_PROPS: Record<PropId, number> = {
  x: 0,
  y: 0,
  scaleX: 1,
  scaleY: 1,
  rotation: 0,
  opacity: 1,
  width: 320,
  height: 320,
  radius: 0,
  fontSize: 72,
  blur: 0
}

export const PROP_LABELS: Record<PropId, string> = {
  x: 'X',
  y: 'Y',
  scaleX: 'Scale X',
  scaleY: 'Scale Y',
  rotation: 'Rotation',
  opacity: 'Opacity',
  width: 'Width',
  height: 'Height',
  radius: 'Radius',
  fontSize: 'Size',
  blur: 'Blur'
}
