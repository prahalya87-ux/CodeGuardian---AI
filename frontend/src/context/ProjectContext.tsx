import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from 'react'
import { api } from '../lib/api'
import { Project } from '../lib/types'

interface ProjectState {
  projects: Project[]
  loading: boolean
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
    const v = localStorage.getItem(KEY)
    return v ? Number(v) : null
  })

  const refresh = useCallback(async () => {
    try {
      const r = await api<{ projects: Project[] }>('/api/projects')
      setProjects(r.projects)
      // drop a stale selection (e.g. project was deleted)
      setSelectedId((cur) => (cur && !r.projects.some((p) => p.id === cur) ? null : cur))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { refresh() }, [refresh])

  const select = (id: number | null) => {
    setSelectedId(id)
    id ? localStorage.setItem(KEY, String(id)) : localStorage.removeItem(KEY)
  }

  return <Ctx.Provider value={{ projects, loading, selectedId, select, refresh }}>{children}</Ctx.Provider>
}

export function useProjects() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useProjects must be used inside ProjectProvider')
  return c
}
