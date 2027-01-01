import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from 'react'
import { api, ApiError } from '../lib/api'
import { Project } from '../lib/types'

interface ProjectState {
  projects: Project[]
  loading: boolean
  error: string
  selectedId: number | null // null = all projects
  select: (id: number | null) => void
  refresh: () => Promise<void>
}

const Ctx = createContext<ProjectState | null>(null)
const KEY = 'cg_selected_project'

export function ProjectProvider({ children }: { children: ReactNode }) {
  const [projects, setProjects] = useState<Project[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedId, setSelectedId] = useState<number | null>(() => {
    const stored = Number(localStorage.getItem(KEY))
    return Number.isSafeInteger(stored) && stored > 0 ? stored : null
  })
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    try {
      const r = await api<{ projects: Project[] }>('/api/projects')
      setProjects(r.projects)
      setError('')
      // drop a stale selection (e.g. project was deleted)
      setSelectedId((cur) => (cur && !r.projects.some((p) => p.id === cur) ? null : cur))
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load projects')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { refresh() }, [refresh])
  useEffect(() => {
    if (selectedId === null) localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, String(selectedId))
  }, [selectedId])

  const select = (id: number | null) => {
    setSelectedId(id)
  }

  return <Ctx.Provider value={{ projects, loading, error, selectedId, select, refresh }}>{children}</Ctx.Provider>
}

export function useProjects() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useProjects must be used inside ProjectProvider')
  return c
}
