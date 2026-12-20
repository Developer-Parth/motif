import { useRef, useState } from 'react'
import type { Easing } from '../engine/types'
import { bezierPoint, EASING_PRESETS } from '../engine/easing'

interface Props {
  easing: Easing
  onChange: (easing: Easing, commit: boolean) => void
  onStart: () => void
}

const SIZE = 100
const PAD = 10
const SPAN = SIZE - PAD * 2

function toSvg(x: number, y: number): { sx: number; sy: number } {
  return { sx: PAD + x * SPAN, sy: SIZE - PAD - y * SPAN }
}

export function BezierEditor({ easing, onChange, onStart }: Props) {
  const svgRef = useRef<SVGSVGElement>(null)
  const [dragging, setDragging] = useState<1 | 2 | null>(null)
  const curve = easing.kind === 'bezier' ? easing : { x1: 0.25, y1: 0.1, x2: 0.25, y2: 1 }

  const points: { x: number; y: number }[] = []
  for (let i = 0; i <= 48; i++) {
    const t = i / 48
    points.push({ x: bezierPoint(t, curve.x1, curve.x2), y: bezierPoint(t, curve.y1, curve.y2) })
  }
  const path = points
    .map((p, i) => {
      const { sx, sy } = toSvg(p.x, p.y)
      return `${i === 0 ? 'M' : 'L'}${sx.toFixed(2)} ${sy.toFixed(2)}`
    })
    .join(' ')

  const p0 = toSvg(0, 0)
  const p3 = toSvg(1, 1)
  const p1 = toSvg(curve.x1, curve.y1)
  const p2 = toSvg(curve.x2, curve.y2)

  const update = (handle: 1 | 2, clientX: number, clientY: number, commit: boolean) => {
    const svg = svgRef.current
    if (!svg) return
    const rect = svg.getBoundingClientRect()
    const sx = ((clientX - rect.left) / rect.width) * SIZE
    const sy = ((clientY - rect.top) / rect.height) * SIZE
    const x = Math.min(1, Math.max(0, Math.round(((sx - PAD) / SPAN) * 100) / 100))
    const y = Math.round(((SIZE - PAD - sy) / SPAN) * 100) / 100
    const next: Easing = {
      kind: 'bezier',
      x1: handle === 1 ? x : curve.x1,
      y1: handle === 1 ? y : curve.y1,
      x2: handle === 2 ? x : curve.x2,
      y2: handle === 2 ? y : curve.y2
    }
    onChange(next, commit)
  }

  return (
    <div className="bezier-wrap">
      <svg
        ref={svgRef}
        className="bezier-svg"
        viewBox={`-6 -14 ${SIZE + 12} ${SIZE + 28}`}
        onPointerMove={(event) => {
          if (!dragging) return
          update(dragging, event.clientX, event.clientY, false)
        }}
        onPointerUp={(event) => {
          if (!dragging) return
          update(dragging, event.clientX, event.clientY, true)
          setDragging(null)
        }}
        onPointerLeave={() => setDragging(null)}
      >
        <rect x={PAD} y={PAD} width={SPAN} height={SPAN} fill="none" stroke="#232329" strokeWidth="0.6" />
        {[0.25, 0.5, 0.75].map((g) => (
          <g key={g}>
            <line x1={PAD + g * SPAN} y1={PAD} x2={PAD + g * SPAN} y2={PAD + SPAN} stroke="#17171c" strokeWidth="0.6" />
            <line x1={PAD} y1={PAD + g * SPAN} x2={PAD + SPAN} y2={PAD + g * SPAN} stroke="#17171c" strokeWidth="0.6" />
          </g>
        ))}
        <line x1={p0.sx} y1={p0.sy} x2={p3.sx} y2={p3.sy} stroke="#2a2a31" strokeWidth="0.6" strokeDasharray="2 2" />
        <line x1={p0.sx} y1={p0.sy} x2={p1.sx} y2={p1.sy} stroke="#4a4a55" strokeWidth="0.8" />
        <line x1={p3.sx} y1={p3.sy} x2={p2.sx} y2={p2.sy} stroke="#4a4a55" strokeWidth="0.8" />
        <path d={path} fill="none" stroke="#ff6a3d" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx={p0.sx} cy={p0.sy} r="1.8" fill="#8b8b93" />
        <circle cx={p3.sx} cy={p3.sy} r="1.8" fill="#8b8b93" />
        <circle
          cx={p1.sx}
          cy={p1.sy}
          r="3.2"
          fill={dragging === 1 ? '#ff6a3d' : '#16161a'}
          stroke="#ff6a3d"
          strokeWidth="1.2"
          style={{ cursor: 'grab' }}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId)
            onStart()
            setDragging(1)
          }}
        />
        <circle
          cx={p2.sx}
          cy={p2.sy}
          r="3.2"
          fill={dragging === 2 ? '#ff6a3d' : '#16161a'}
          stroke="#ff6a3d"
          strokeWidth="1.2"
          style={{ cursor: 'grab' }}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId)
            onStart()
            setDragging(2)
          }}
        />
      </svg>
      <div className="easing-readout">
        <span>
          cubic-bezier(<b>{curve.x1.toFixed(2)}</b>, <b>{curve.y1.toFixed(2)}</b>, <b>{curve.x2.toFixed(2)}</b>,{' '}
          <b>{curve.y2.toFixed(2)}</b>)
        </span>
        <span>{easing.kind === 'hold' ? 'hold' : 'bezier'}</span>
      </div>
      <div className="preset-row">
        {EASING_PRESETS.map((preset) => {
          const on =
            preset.easing.kind === easing.kind &&
            (preset.easing.kind !== 'bezier' ||
              (Math.abs(preset.easing.x1 - curve.x1) < 0.005 &&
                Math.abs(preset.easing.y1 - curve.y1) < 0.005 &&
                Math.abs(preset.easing.x2 - curve.x2) < 0.005 &&
                Math.abs(preset.easing.y2 - curve.y2) < 0.005))
          return (
            <button
              key={preset.name}
              className={`chip${on ? ' on' : ''}`}
              onClick={() => {
                onStart()
                onChange(preset.easing, true)
              }}
            >
              {preset.name}
            </button>
          )
        })}
      </div>
    </div>
  )
}
