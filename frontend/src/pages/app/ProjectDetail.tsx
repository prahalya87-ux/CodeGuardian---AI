import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Calendar, GitBranch, History, Pencil, Trash2 } from 'lucide-react'
import { api, ApiError } from '../../lib/api'
import { Project } from '../../lib/types'
import { useProjects } from '../../context/ProjectContext'
import Skeleton from '../../components/ui/Skeleton'
import EmptyState from '../../components/ui/EmptyState'
import ProjectFormModal from '../../components/app/ProjectFormModal'
import ConfirmDeleteModal from '../../components/app/ConfirmDeleteModal'
import ScanPanel from '../../components/app/ScanPanel'
import MembersPanel from '../../components/app/MembersPanel'
import { ScanBadge } from './Projects'

export default function ProjectDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { refresh } = useProjects()
  const [project, setProject] = useState<Project | null>(null)
  const [error, setError] = useState('')
  const [edit, setEdit] = useState(false)
  const [del, setDel] = useState(false)

  useEffect(() => {
    setProject(null); setError('')
    api<{ project: Project }>(`/api/projects/${id}`)
      .then((r) => setProject(r.project))
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load the project'))
  }, [id])

  // refresh counts / score after a scan finishes
  const reload = useCallback(async () => {
    try {
      const r = await api<{ project: Project }>(`/api/projects/${id}`)
      setProject(r.project)
      setError('')
      await refresh()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not refresh the project')
    }
  }, [id, refresh])

  if (error) {
    return (
      <div className="card"><EmptyState icon={History} title="Project unavailable" text={error}
        action={<Link to="/app/projects" className="btn-ghost">Back to projects</Link>} /></div>
    )
  }
  if (!project) return <div className="space-y-4"><Skeleton className="h-10 w-64" /><Skeleton className="h-40" /><Skeleton className="h-56" /></div>

  const owner = project.my_role === 'owner'
  const stats = [
    { label: 'Security score', value: project.security_score ?? '—' },
    { label: 'Scans run', value: project.scan_count },
    { label: 'Open vulnerabilities', value: project.open_vulns },
  ]

  return (
    <div>
      <Link to="/app/projects" className="mb-4 inline-flex items-center gap-1.5 text-sm text-mute hover:text-ink"><ArrowLeft size={14} /> Projects</Link>

      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold">{project.name}</h1>
          <p className="mt-1 max-w-2xl text-sm text-mute">{project.description || 'No description'}</p>
          <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-mute">
            <ScanBadge status={project.latest_scan_status} />
            <span className="flex items-center gap-1"><Calendar size={13} /> Created {new Date(project.created_at).toLocaleDateString()}</span>
            {project.repo_url && (
              <a href={project.repo_url} target="_blank" rel="noreferrer" className="flex items-center gap-1 font-mono hover:text-ink"><GitBranch size={13} /> {project.repo_url.replace('https://github.com/', '')}</a>
            )}
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {project.languages.map((l) => <span key={l} className="rounded border border-line px-1.5 py-0.5 font-mono text-[10px] text-slate-300">{l}</span>)}
          </div>
        </div>
        {owner && (
          <div className="flex gap-2">
            <button className="btn-ghost" onClick={() => setEdit(true)}><Pencil size={15} /> Edit</button>
            <button className="btn-ghost hover:text-crit" onClick={() => setDel(true)}><Trash2 size={15} /> Delete</button>
          </div>
        )}
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        {stats.map((s) => (
          <div key={s.label} className="card p-5">
            <div className="text-sm text-mute">{s.label}</div>
            <div className="mt-2 font-display text-3xl font-semibold tabular-nums">{s.value}</div>
          </div>
        ))}
      </div>

      <MembersPanel project={project} />

      <ScanPanel project={project} onFinished={reload} />

      <ProjectFormModal open={edit} project={project} onClose={() => setEdit(false)} onSaved={(p) => { setProject(p); refresh() }} />
      <ConfirmDeleteModal project={del ? project : null} onClose={() => setDel(false)} onDeleted={() => { refresh(); navigate('/app/projects') }} />
    </div>
  )
}
