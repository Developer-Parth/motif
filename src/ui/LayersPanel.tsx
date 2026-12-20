import { addLayer, deleteLayer, reorderLayer, selectLayer, toggleLayerFlag, useEditor } from '../state/store'
import { AudioGlyph, IconEye, IconLock, KindGlyph } from './icons'
import type { LayerKind } from '../engine/types'

const KINDS: { kind: LayerKind; label: string }[] = [
  { kind: 'rect', label: 'Rect' },
  { kind: 'ellipse', label: 'Ellipse' },
  { kind: 'text', label: 'Text' },
  { kind: 'image', label: 'Image' }
]

export function LayersPanel({ onPickImage, onPickAudio }: { onPickImage: () => void; onPickAudio: () => void }) {
  const { project, selection } = useEditor()
  const ordered = [...project.layers].reverse()

  return (
    <aside className="panel panel-left">
      <div className="panel-head">
        <span className="panel-title">Layers</span>
        <span className="panel-count">{project.layers.length}</span>
      </div>
      <div className="layers" role="list">
        {ordered.map((layer) => (
          <div
            key={layer.id}
            role="listitem"
            className={`layer-row${selection.layerId === layer.id ? ' selected' : ''}${layer.visible ? '' : ' off'}`}
            onClick={() => selectLayer(layer.id)}
            onDoubleClick={() => reorderLayer(layer.id, 1)}
            title={layer.name}
          >
            <span className="layer-glyph">
              <KindGlyph kind={layer.kind} />
            </span>
            <span className="layer-name">{layer.name}</span>
            <span className="layer-flags">
              <button
                className={`flag-btn${layer.visible ? '' : ' on'}`}
                title={layer.visible ? 'Hide layer' : 'Show layer'}
                onClick={(event) => {
                  event.stopPropagation()
                  toggleLayerFlag(layer.id, 'visible')
                }}
              >
                <IconEye off={!layer.visible} />
              </button>
              <button
                className={`flag-btn${layer.locked ? ' on' : ''}`}
                title={layer.locked ? 'Unlock layer' : 'Lock layer'}
                onClick={(event) => {
                  event.stopPropagation()
                  toggleLayerFlag(layer.id, 'locked')
                }}
              >
                <IconLock locked={layer.locked} />
              </button>
              <button
                className="flag-btn"
                title="Delete layer"
                onClick={(event) => {
                  event.stopPropagation()
                  deleteLayer(layer.id)
                }}
              >
                ×
              </button>
            </span>
          </div>
        ))}
      </div>
      <div className="layers-foot five">
        <button className="add-layer" onClick={onPickAudio} title="Add an audio track">
          <AudioGlyph />
          Audio
        </button>
        {KINDS.map(({ kind, label }) => (
          <button
            key={kind}
            className="add-layer"
            onClick={() => (kind === 'image' ? onPickImage() : addLayer(kind))}
            title={`Add ${label.toLowerCase()} layer`}
          >
            <KindGlyph kind={kind} />
            {label}
          </button>
        ))}
      </div>
    </aside>
  )
}
