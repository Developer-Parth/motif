import type { Project } from '../engine/types'

const DB_NAME = 'motif'
const DB_VERSION = 1
const PROJECTS = 'projects'
const ASSETS = 'assets'

export interface ProjectRecord {
  id: string
  name: string
  updatedAt: number
  data: Project
}

export interface ProjectSummary {
  id: string
  name: string
  updatedAt: number
  layers: number
  duration: number
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(PROJECTS)) db.createObjectStore(PROJECTS, { keyPath: 'id' })
      if (!db.objectStoreNames.contains(ASSETS)) db.createObjectStore(ASSETS, { keyPath: 'id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB open failed'))
  })
}

async function run<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  return new Promise<T>((resolve, reject) => {
    const transaction = db.transaction(store, mode)
    const request = fn(transaction.objectStore(store))
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'))
    transaction.oncomplete = () => db.close()
  })
}

export async function saveProject(project: Project): Promise<number> {
  const record: ProjectRecord = {
    id: project.id,
    name: project.name,
    updatedAt: Date.now(),
    data: project
  }
  await run(PROJECTS, 'readwrite', (s) => s.put(record))
  return record.updatedAt
}

export async function listProjects(): Promise<ProjectSummary[]> {
  const records = await run<ProjectRecord[]>(PROJECTS, 'readonly', (s) => s.getAll())
  return records
    .map((r) => ({
      id: r.id,
      name: r.name,
      updatedAt: r.updatedAt,
      layers: r.data.layers.length,
      duration: r.data.duration
    }))
    .sort((a, b) => b.updatedAt - a.updatedAt)
}

export function normalizeProject(project: Project): Project {
  return {
    ...project,
    audio: (project.audio ?? []).map((clip) => ({
      ...clip,
      fadeIn: clip.fadeIn ?? 0,
      fadeOut: clip.fadeOut ?? 0
    })),
    assets: (project.assets ?? []).map((asset) => ({ ...asset, kind: asset.kind ?? 'image' }))
  }
}

export async function readProject(id: string): Promise<Project | null> {
  const record = await run<ProjectRecord | undefined>(PROJECTS, 'readonly', (s) => s.get(id))
  return record ? normalizeProject(record.data) : null
}

export async function deleteProject(id: string): Promise<void> {
  await run(PROJECTS, 'readwrite', (s) => s.delete(id))
}

export async function putAsset(id: string, name: string, type: string, blob: Blob): Promise<void> {
  await run(ASSETS, 'readwrite', (s) => s.put({ id, name, type, blob }))
}

export async function readAssets(ids: string[]): Promise<{ id: string; blob: Blob }[]> {
  const all = await run<{ id: string; blob: Blob }[]>(ASSETS, 'readonly', (s) => s.getAll())
  return all.filter((a) => ids.includes(a.id)).map((a) => ({ id: a.id, blob: a.blob }))
}
