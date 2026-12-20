import { useRef, useState } from 'react'
import {
  beginGesture,
  editProject,
  endGesture,
  removeAudioClip,
  selectLayer,
  updateAudioClip,
  setEasing,
  setLayerColor,
  setLayerWindow,
  setProjectSettings,
  setProp,
  toggleKeyframe,
  updateText,
  useEditor,
  renameLayer
} from '../state/store'
import type { Layer, PropId } from '../engine/types'
import { baseValue, channelKeyframeAt, sampleChannel } from '../engine/channel'
import { formatTimecode, snapToFrame } from '../engine/time'
import { BezierEditor } from './BezierEditor'
import { IconKey } from './icons'

interface FieldProps {
  label: string
  value: number
  step?: number
  precision?: number
  suffix?: string
  onChange: (value: number, commit: boolean) => void
  onKeyToggle?: () => void
  keyState?: 'none' | 'has' | 'here'
}

function formatValue(value: number, precision: number): string {
  if (!Number.isFinite(value)) return '0'
  const rounded = Number(value.toFixed(precision))
  return String(rounded)
}

function NumberField({ label, value, step = 1, precision = 1, suffix, onChange, onKeyToggle, keyState = 'none' }: FieldProps) {
  const [text, setText] = useState<string | null>(null)
  const scrub = useRef<{ x: number; value: number } | null>(null)

  return (
    <div className="field-row">
      <span
        className="field-label"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId)
          scrub.current = { x: event.clientX, value }
          beginGesture()
        }}
        onPointerMove={(event) => {
          if (!scrub.current) return
          const dx = event.clientX - scrub.current.x
          const factor = event.shiftKey ? 10 : 1
          onChange(scrub.current.value + dx * step * factor, false)
        }}
        onPointerUp={() => {
          if (!scrub.current) return
          scrub.current = null
          endGesture(`Scrub ${label}`)
        }}
      >
        {label}
      </span>
      <input
        className="field-input"
        value={text ?? formatValue(value, precision)}
        spellCheck={false}
        onChange={(event) => setText(event.target.value)}
        onFocus={(event) => {
          setText(formatValue(value, precision))
          event.currentTarget.select()
        }}
        onBlur={() => {
          if (text !== null) {
            const parsed = Number.parseFloat(text)
            if (Number.isFinite(parsed)) onChange(parsed, true)
          }
          setText(null)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur()
          if (event.key === 'Escape') {
            setText(null)
            event.currentTarget.blur()
          }
        }}
      />
      {onKeyToggle ? (
        <button
          className={`key-btn${keyState === 'here' ? ' here' : keyState === 'has' ? ' has' : ''}`}
          title={keyState === 'here' ? 'Remove keyframe at playhead' : 'Add keyframe at playhead'}
          onClick={onKeyToggle}
        >
          <IconKey />
        </button>
      ) : (
        <span />
      )}
      {suffix ? <span style={{ display: 'none' }}>{suffix}</span> : null}
    </div>
  )
}

const TRANSFORM_PROPS: { id: PropId; label: string; step: number; precision: number }[] = [
  { id: 'x', label: 'X', step: 1, precision: 1 },
  { id: 'y', label: 'Y', step: 1, precision: 1 },
  { id: 'scaleX', label: 'Scale X', step: 0.01, precision: 2 },
  { id: 'scaleY', label: 'Scale Y', step: 0.01, precision: 2 },
  { id: 'rotation', label: 'Rotation', step: 1, precision: 1 },
  { id: 'opacity', label: 'Opacity', step: 0.01, precision: 2 },
  { id: 'blur', label: 'Blur', step: 0.5, precision: 1 }
]

export function Inspector() {
  const state = useEditor()
  const { project, selection, time } = state
  const layer = project.layers.find((l) => l.id === selection.layerId) ?? null
  const frameTime = snapToFrame(time, project.fps)
  const audioClip = selection.audioClipId
    ? (project.audio ?? []).find((clip) => clip.id === selection.audioClipId) ?? null
    : null

  if (audioClip) {
    return (
      <aside className="panel panel-right">
        <div className="panel-head">
          <span className="panel-title">Audio</span>
          <span className="panel-count">{audioClip.sourceDuration > 0 ? `${(audioClip.sourceDuration / 1000).toFixed(2)}s` : ''}</span>
        </div>
        <div className="inspector">
          <div className="section">
            <div className="section-title">Clip</div>
            <input className="field-input" style={{ width: '100%', textAlign: 'left' }} value={audioClip.name} readOnly />
            <div className="cap-row">
              <span>Source length</span>
              <span className="color-value">{(audioClip.sourceDuration / 1000).toFixed(2)}s</span>
            </div>
          </div>
          <div className="section">
            <div className="section-title">Timing</div>
            <div className="inline-fields">
              <label className="mini-field">
                <span className="mini-label">Start (ms)</span>
                <input
                  className="field-input"
                  defaultValue={Math.round(audioClip.start)}
                  key={`as${audioClip.id}${audioClip.start}`}
                  onBlur={(event) => updateAudioClip(audioClip.id, { start: Math.max(0, Number(event.target.value) || 0) })}
                />
              </label>
              <label className="mini-field">
                <span className="mini-label">Trim in (ms)</span>
                <input
                  className="field-input"
                  defaultValue={Math.round(audioClip.offset)}
                  key={`ao${audioClip.id}${audioClip.offset}`}
                  onBlur={(event) => updateAudioClip(audioClip.id, { offset: Math.max(0, Number(event.target.value) || 0) })}
                />
              </label>
              <label className="mini-field">
                <span className="mini-label">Length (ms)</span>
                <input
                  className="field-input"
                  defaultValue={Math.round(audioClip.duration)}
                  key={`ad${audioClip.id}${audioClip.duration}`}
                  onBlur={(event) => updateAudioClip(audioClip.id, { duration: Math.max(100, Number(event.target.value) || 100) })}
                />
              </label>
              <label className="mini-field">
                <span className="mini-label">Fade in (ms)</span>
                <input
                  className="field-input"
                  defaultValue={Math.round(audioClip.fadeIn ?? 0)}
                  key={`af${audioClip.id}${audioClip.fadeIn}`}
                  onBlur={(event) =>
                    updateAudioClip(audioClip.id, {
                      fadeIn: Math.max(0, Math.min(audioClip.duration, Number(event.target.value) || 0))
                    })
                  }
                />
              </label>
              <label className="mini-field">
                <span className="mini-label">Fade out (ms)</span>
                <input
                  className="field-input"
                  defaultValue={Math.round(audioClip.fadeOut ?? 0)}
                  key={`afo${audioClip.id}${audioClip.fadeOut}`}
                  onBlur={(event) =>
                    updateAudioClip(audioClip.id, {
                      fadeOut: Math.max(0, Math.min(audioClip.duration, Number(event.target.value) || 0))
                    })
                  }
                />
              </label>
            </div>
          </div>
          <div className="section">
            <div className="section-title">Gain</div>
            <div className="gain-row">
              <input
                className="gain-slider"
                type="range"
                min={0}
                max={2}
                step={0.01}
                value={audioClip.gain}
                onPointerDown={beginGesture}
                onChange={(event) => updateAudioClip(audioClip.id, { gain: Number(event.target.value) }, false)}
                onPointerUp={() => endGesture('Set gain')}
              />
              <span className="color-value">{audioClip.gain.toFixed(2)}</span>
            </div>
            <p className="note" style={{ marginTop: 8 }}>
              Gain and fades are applied in the preview and baked into the exported mix.
            </p>
          </div>
          <div className="section">
            <button className="btn btn-quiet" style={{ width: '100%', justifyContent: 'center' }} onClick={() => removeAudioClip(audioClip.id)}>
              Remove clip
            </button>
          </div>
        </div>
      </aside>
    )
  }

  if (!layer) {
    return (
      <aside className="panel panel-right">
        <div className="panel-head">
          <span className="panel-title">Sequence</span>
          <span className="panel-count">{project.name}</span>
        </div>
        <div className="inspector">
          <div className="section">
            <div className="section-title">Canvas</div>
            <div className="inline-fields">
              <label className="mini-field">
                <span className="mini-label">Width</span>
                <input
                  className="field-input"
                  defaultValue={project.width}
                  key={`w${project.width}`}
                  onBlur={(event) => setProjectSettings({ width: Math.max(64, Number(event.target.value) || project.width) })}
                />
              </label>
              <label className="mini-field">
                <span className="mini-label">Height</span>
                <input
                  className="field-input"
                  defaultValue={project.height}
                  key={`h${project.height}`}
                  onBlur={(event) => setProjectSettings({ height: Math.max(64, Number(event.target.value) || project.height) })}
                />
              </label>
              <label className="mini-field">
                <span className="mini-label">Frame rate</span>
                <input
                  className="field-input"
                  defaultValue={project.fps}
                  key={`f${project.fps}`}
                  onBlur={(event) => setProjectSettings({ fps: Math.max(1, Number(event.target.value) || project.fps) })}
                />
              </label>
              <label className="mini-field">
                <span className="mini-label">Duration (ms)</span>
                <input
                  className="field-input"
                  defaultValue={project.duration}
                  key={`d${project.duration}`}
                  onBlur={(event) =>
                    setProjectSettings({ duration: Math.max(100, Number(event.target.value) || project.duration) })
                  }
                />
              </label>
            </div>
            <div className="field-row" style={{ marginTop: 6 }}>
              <span className="field-label">Background</span>
              <span className="color-value">{project.background}</span>
              <span className="color-swatch">
                <input
                  type="color"
                  value={project.background}
                  onChange={(event) => setProjectSettings({ background: event.target.value })}
                />
              </span>
            </div>
          </div>
          <div className="section">
            <div className="section-title">Shortcuts</div>
            <div className="cap-row">
              <span>Play / pause</span>
              <span className="kbd">space</span>
            </div>
            <div className="cap-row">
              <span>Step one frame</span>
              <span className="kbd">← →</span>
            </div>
            <div className="cap-row">
              <span>Key all transform props</span>
              <span className="kbd">K</span>
            </div>
            <div className="cap-row">
              <span>Duplicate layer</span>
              <span className="kbd">⌘D</span>
            </div>
            <div className="cap-row">
              <span>Undo / redo</span>
              <span className="kbd">⌘Z</span>
            </div>
          </div>
          <div className="empty">Select a layer to edit its transform, timing and easing.</div>
        </div>
      </aside>
    )
  }

  const selectedKf = selection.keyframeId
    ? layer.channels[selection.prop as PropId]?.keyframes.find((k) => k.id === selection.keyframeId)
    : null
  const channel = selection.prop ? layer.channels[selection.prop] : undefined
  const nextKf = selectedKf && channel ? channel.keyframes.find((k) => k.t > selectedKf.t) : null

  const keyStateFor = (prop: PropId): 'none' | 'has' | 'here' => {
    const ch = layer.channels[prop]
    if (!ch || ch.keyframes.length === 0) return 'none'
    return channelKeyframeAt(ch, frameTime) ? 'here' : 'has'
  }

  return (
    <aside className="panel panel-right">
      <div className="panel-head">
        <span className="panel-title">Inspector</span>
        <span className="panel-count">{layer.kind}</span>
      </div>
      <div className="inspector">
        <div className="section">
          <div className="section-title">Layer</div>
          <input
            className="field-input"
            style={{ width: '100%', textAlign: 'left' }}
            defaultValue={layer.name}
            key={layer.id + layer.name}
            onBlur={(event) => renameLayer(layer.id, event.target.value.trim() || layer.name)}
          />
          <div className="color-row" style={{ marginTop: 8 }}>
            <span className="color-swatch">
              <input type="color" value={layer.color} onChange={(event) => setLayerColor(layer.id, event.target.value)} />
            </span>
            <span className="color-value">{layer.color}</span>
            <span className="spacer" />
            <button className="chip" onClick={() => selectLayer(null)}>
              Deselect
            </button>
          </div>
        </div>

        <div className="section">
          <div className="section-title">Transform</div>
          {TRANSFORM_PROPS.map((prop) => (
            <NumberField
              key={prop.id}
              label={prop.label}
              value={layerValue(layer, prop.id, frameTime)}
              step={prop.step}
              precision={prop.precision}
              keyState={keyStateFor(prop.id)}
              onChange={(value, commit) => setProp(layer.id, prop.id, value, commit)}
              onKeyToggle={() => toggleKeyframe(layer.id, prop.id)}
            />
          ))}
        </div>

        {layer.kind !== 'text' ? (
          <div className="section">
            <div className="section-title">{layer.kind === 'image' ? 'Frame' : 'Shape'}</div>
            <NumberField
              label="Width"
              value={layerValue(layer, 'width', frameTime)}
              precision={0}
              keyState={keyStateFor('width')}
              onChange={(value, commit) => setProp(layer.id, 'width', value, commit)}
              onKeyToggle={() => toggleKeyframe(layer.id, 'width')}
            />
            <NumberField
              label="Height"
              value={layerValue(layer, 'height', frameTime)}
              precision={0}
              keyState={keyStateFor('height')}
              onChange={(value, commit) => setProp(layer.id, 'height', value, commit)}
              onKeyToggle={() => toggleKeyframe(layer.id, 'height')}
            />
            {layer.kind === 'rect' ? (
              <NumberField
                label="Corner radius"
                value={layerValue(layer, 'radius', frameTime)}
                precision={0}
                keyState={keyStateFor('radius')}
                onChange={(value, commit) => setProp(layer.id, 'radius', value, commit)}
                onKeyToggle={() => toggleKeyframe(layer.id, 'radius')}
              />
            ) : null}
          </div>
        ) : null}

        {layer.kind === 'text' ? (
          <div className="section">
            <div className="section-title">Type</div>
            <textarea
              className="text-input"
              value={layer.text?.value ?? ''}
              onChange={(event) => updateText(layer.id, { value: event.target.value })}
            />
            <div className="inline-fields" style={{ marginTop: 8 }}>
              <label className="mini-field">
                <span className="mini-label">Size</span>
                <input
                  className="field-input"
                  defaultValue={layerValue(layer, 'fontSize', frameTime)}
                  key={`size${layer.id}${frameTime}`}
                  onBlur={(event) => setProp(layer.id, 'fontSize', Number(event.target.value) || 12)}
                />
              </label>
              <label className="mini-field">
                <span className="mini-label">Weight</span>
                <select
                  className="field-input"
                  value={layer.text?.weight ?? 600}
                  onChange={(event) => updateText(layer.id, { weight: Number(event.target.value) })}
                >
                  {[400, 500, 600, 700].map((w) => (
                    <option key={w} value={w}>
                      {w}
                    </option>
                  ))}
                </select>
              </label>
              <label className="mini-field">
                <span className="mini-label">Tracking</span>
                <input
                  className="field-input"
                  defaultValue={layer.text?.tracking ?? 0}
                  key={`tr${layer.id}`}
                  onBlur={(event) => updateText(layer.id, { tracking: Number(event.target.value) || 0 })}
                />
              </label>
              <label className="mini-field">
                <span className="mini-label">Line height</span>
                <input
                  className="field-input"
                  defaultValue={layer.text?.lineHeight ?? 1.05}
                  key={`lh${layer.id}`}
                  onBlur={(event) => updateText(layer.id, { lineHeight: Number(event.target.value) || 1 })}
                />
              </label>
            </div>
            <div className="seg" style={{ marginTop: 8 }}>
              {(['left', 'center', 'right'] as const).map((align) => (
                <button
                  key={align}
                  className={layer.text?.align === align ? 'on' : ''}
                  onClick={() => updateText(layer.id, { align })}
                >
                  {align}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <div className="section">
          <div className="section-title">Timing</div>
          <div className="inline-fields">
            <label className="mini-field">
              <span className="mini-label">In (ms)</span>
              <input
                className="field-input"
                defaultValue={Math.round(layer.start)}
                key={`s${layer.id}${layer.start}`}
                onBlur={(event) => setLayerWindow(layer.id, Number(event.target.value) || 0, layer.end)}
              />
            </label>
            <label className="mini-field">
              <span className="mini-label">Out (ms)</span>
              <input
                className="field-input"
                defaultValue={Math.round(layer.end)}
                key={`e${layer.id}${layer.end}`}
                onBlur={(event) => setLayerWindow(layer.id, layer.start, Number(event.target.value) || project.duration)}
              />
            </label>
          </div>
          <div className="cap-row">
            <span>Playhead</span>
            <span className="color-value">{formatTimecode(frameTime, project.fps)}</span>
          </div>
        </div>

        {selectedKf && selection.prop ? (
          <div className="section">
            <div className="section-title">Easing · {selection.prop}</div>
            <BezierEditor
              easing={selectedKf.easing}
              onStart={beginGesture}
              onChange={(easing, commit) => {
                setEasing(layer.id, selection.prop as PropId, selectedKf.id, easing, false)
                if (commit) endGesture('Set easing')
              }}
            />
            <div className="cap-row" style={{ marginTop: 8 }}>
              <span>Segment</span>
              <span className="color-value">
                {formatTimecode(selectedKf.t, project.fps)} → {nextKf ? formatTimecode(nextKf.t, project.fps) : 'end'}
              </span>
            </div>
            <div className="cap-row">
              <span>Key value</span>
              <span className="color-value">{selectedKf.v.toFixed(2)}</span>
            </div>
            <button
              className="btn btn-quiet"
              style={{ width: '100%', justifyContent: 'center', marginTop: 6 }}
              onClick={() => {
                const kf = selectedKf
                editProject(
                  (p) => ({
                    ...p,
                    layers: p.layers.map((l) =>
                      l.id === layer.id
                        ? {
                            ...l,
                            channels: {
                              ...l.channels,
                              [selection.prop as PropId]: {
                                keyframes: (l.channels[selection.prop as PropId]?.keyframes ?? []).filter((k) => k.id !== kf.id)
                              }
                            }
                          }
                        : l
                    )
                  }),
                  'Delete key'
                )
              }}
            >
              Delete keyframe
            </button>
          </div>
        ) : (
          <div className="empty">
            Click a keyframe in the timeline to edit its easing curve. Drag the curve handles to shape the motion.
          </div>
        )}
      </div>
    </aside>
  )
}

function layerValue(layer: Layer, prop: PropId, time: number): number {
  return sampleChannel(layer.channels[prop], baseValue(layer, prop), time)
}
