import { useEffect, useState } from 'react'
import { deleteProject, listProjects, readProject, saveProject } from '../persist/db'
import type { ProjectSummary } from '../persist/db'
import { loadProject, newProject, useEditor } from '../state/store'
import { IconClose } from './icons'

interface Props {
  open: boolean
  onClose: () => void
}

function when(ts: number): string {
  const diff = Date.now() - ts
  if (diff < 60_000) return 'just now'
  if (diff < 3_600_000) return `${Math.round(diff / 60_000)} min ago`
  if (diff < 86_400_000) return `${Math.round(diff / 3_600_000)} h ago`
  return new Date(ts).toLocaleDateString()
}

export function ProjectsDialog({ open, onClose }: Props) {
  const state = useEditor()
  const [items, setItems] = useState<ProjectSummary[]>([])
  const [busy, setBusy] = useState(false)

  const refresh = async () => {
    const list = await listProjects()
    setItems(list)
  }

  useEffect(() => {
    if (!open) return
    void refresh()
  }, [open])

  if (!open) return null

  return (
    <div className="modal-backdrop" onPointerDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-label="Projects">
        <div className="modal-head">
          <span className="modal-title">Projects</span>
          <button className="icon-btn" onClick={onClose} title="Close">
            <IconClose />
          </button>
        </div>
        <div className="modal-body">
          <div className="list">
            {items.length === 0 ? <div className="list-row">No saved projects yet.</div> : null}
            {items.map((item) => (
              <div key={item.id} className="list-row">
                <div className="grow">
                  <div className="list-name">
                    {item.name}
                    {item.id === state.project.id ? ' · open' : ''}
                  </div>
                  <div className="list-meta">
                    {item.layers} layers · {(item.duration / 1000).toFixed(2)}s · {when(item.updatedAt)}
                  </div>
                </div>
                <button
                  className="btn btn-quiet"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true)
                    const project = await readProject(item.id)
                    setBusy(false)
                    if (project) {
                      loadProject(project)
                      onClose()
                    }
                  }}
                >
                  Open
                </button>
                <button
                  className="chip"
                  disabled={busy}
                  onClick={async () => {
                    await deleteProject(item.id)
                    await refresh()
                  }}
                >
                  Delete
                </button>
              </div>
            ))}
          </div>
          <p className="note">
            Projects live in this browser's IndexedDB. Saving writes the whole sequence, including keyframes and
            imported images, under its project id.
          </p>
        </div>
        <div className="modal-foot">
          <button
            className="btn"
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              await saveProject(state.project)
              await refresh()
              setBusy(false)
            }}
          >
            Save now
          </button>
          <button
            className="btn"
            onClick={() => {
              newProject()
              onClose()
            }}
          >
            New sequence
          </button>
          <span className="spacer" />
          <button className="btn btn-quiet" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  )
}
