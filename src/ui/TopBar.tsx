import { useEffect, useRef } from 'react'
import { useEditor, redo, renameProjectName, undo } from '../state/store'
import { IconRedo, IconUndo } from './icons'

interface Props {
  onExport: () => void
  onProjects: () => void
}

function savedLabel(savedAt: number | null, dirty: boolean): string {
  if (dirty) return 'unsaved'
  if (!savedAt) return 'not saved'
  const seconds = Math.round((Date.now() - savedAt) / 1000)
  if (seconds < 5) return 'saved'
  if (seconds < 60) return `saved ${seconds}s ago`
  return `saved ${Math.round(seconds / 60)}m ago`
}

export function TopBar({ onExport, onProjects }: Props) {
  const state = useEditor()
  const nameRef = useRef<HTMLInputElement>(null)
  const { project, past, future, savedAt, dirty } = state

  useEffect(() => {
    if (nameRef.current) nameRef.current.value = project.name
  }, [project.id])

  return (
    <header className="topbar">
      <div className="brand">
        <span className="brand-mark" />
        MOTIF
      </div>
      <div className="topbar-divider" />
      <input
        ref={nameRef}
        className="project-name"
        defaultValue={project.name}
        aria-label="Project name"
        onBlur={(event) => renameProjectName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur()
        }}
      />
      <div className="meta-row">
        <span className="meta-chip">
          <b>{project.width}</b>×<b>{project.height}</b>
        </span>
        <span className="meta-chip">
          <b>{project.fps}</b> fps
        </span>
        <span className="meta-chip">
          <b>{(project.duration / 1000).toFixed(2)}</b> s
        </span>
        <span className="meta-chip">
          <b>{project.layers.length}</b> layers
        </span>
      </div>
      <div className="spacer" />
      <div className="save-state" title="Projects are stored in this browser">
        <span className={`save-dot${dirty ? ' dirty' : ''}`} />
        {savedLabel(savedAt, dirty)}
      </div>
      <button className="icon-btn" onClick={undo} disabled={past.length === 0} title="Undo (⌘Z)">
        <IconUndo />
      </button>
      <button className="icon-btn" onClick={redo} disabled={future.length === 0} title="Redo (⇧⌘Z)">
        <IconRedo />
      </button>
      <button className="btn btn-quiet" onClick={onProjects}>
        Projects
      </button>
      <button className="btn btn-primary" onClick={onExport}>
        Export
      </button>
    </header>
  )
}
