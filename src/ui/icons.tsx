export function IconUndo() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M6 4 3 7l3 3" />
      <path d="M3 7h6.2a3.3 3.3 0 0 1 0 6.6H7" />
    </svg>
  )
}

export function IconRedo() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="m10 4 3 3-3 3" />
      <path d="M13 7H6.8a3.3 3.3 0 0 0 0 6.6H9" />
    </svg>
  )
}

export function IconPlay() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M5 3.4 12.4 8 5 12.6z" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function IconPause() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M5.4 3.5h1.8v9H5.4zM8.8 3.5h1.8v9H8.8z" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function IconStart() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M4.5 3.5v9" />
      <path d="M12 3.6 6.6 8 12 12.4z" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function IconEnd() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M11.5 3.5v9" />
      <path d="M4 3.6 9.4 8 4 12.4z" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function IconStepBack() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M10 3.6 5 8l5 4.4z" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function IconStepForward() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M6 3.6 11 8l-5 4.4z" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function IconEye({ off }: { off?: boolean }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M1.8 8S4.2 4 8 4s6.2 4 6.2 4-2.4 4-6.2 4-6.2-4-6.2-4Z" />
      <circle cx="8" cy="8" r="1.7" />
      {off ? <path d="M3 13 13 3" /> : null}
    </svg>
  )
}

export function IconLock({ locked }: { locked?: boolean }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <rect x="3.6" y="7" width="8.8" height="6" rx="1.2" />
      <path d={locked ? 'M5.6 7V5.4a2.4 2.4 0 0 1 4.8 0V7' : 'M5.6 7V5.4a2.4 2.4 0 0 1 4.8 0'} />
    </svg>
  )
}

export function IconRect() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <rect x="2.6" y="4" width="10.8" height="8" rx="1" />
    </svg>
  )
}

export function IconEllipse() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="5" />
    </svg>
  )
}

export function IconText() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M3.4 4h9.2M8 4v8.4M6.2 12.4h3.6" />
    </svg>
  )
}

export function IconImage() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <rect x="2.4" y="3.6" width="11.2" height="8.8" rx="1.2" />
      <circle cx="6" cy="6.6" r="1" />
      <path d="m3.6 11.6 3.1-3 2.2 2.1 1.7-1.5 1.8 2.4" />
    </svg>
  )
}

export function IconClose() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M4 4l8 8M12 4l-8 8" />
    </svg>
  )
}

export function IconDownload() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M8 3v7.4M5 8l3 2.6L11 8M3.4 12.6h9.2" />
    </svg>
  )
}

export function IconKey() {
  return (
    <svg viewBox="0 0 12 12" aria-hidden="true">
      <rect className="kf-shape" x="2.4" y="2.4" width="7.2" height="7.2" rx="0.8" transform="rotate(45 6 6)" />
    </svg>
  )
}

export function KindGlyph({ kind }: { kind: string }) {
  if (kind === 'rect') return <IconRect />
  if (kind === 'ellipse') return <IconEllipse />
  if (kind === 'text') return <IconText />
  return <IconImage />
}

export function AudioGlyph() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M3 6.4v3.2M5.6 4.6v6.8M8.2 3.2v9.6M10.8 5.4v5.2M13.4 6.8v2.4" />
    </svg>
  )
}
