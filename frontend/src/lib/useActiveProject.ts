import { useEffect, useState } from 'react'
import { useProjects } from '../context/ProjectContext'

/** Pages that analyse one project at a time: follows the header selector, falls back to the first project. */
export function useActiveProject() {
  const { projects, selectedId, loading } = useProjects()
  const [local, setLocal] = useState<number | null>(null)
  useEffect(() => { setLocal(null) }, [selectedId])
  const pid = local ?? selectedId ?? projects[0]?.id ?? null
  return { pid, setPid: setLocal, projects, loading, project: projects.find((p) => p.id === pid) ?? null }
}
