import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { FolderPlus, FolderKanban, GitBranch, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { useProjects } from '../../context/ProjectContext'
import { Project } from '../../lib/types'
import EmptyState from '../../components/ui/EmptyState'
import Skeleton from '../../components/ui/Skeleton'
import ProjectFormModal from '../../components/app/ProjectFormModal'
import ConfirmDeleteModal from '../../components/app/ConfirmDeleteModal'

export function ScanBadge({ status }: { status: string | null }) {
  const map: Record<string, string> = {
    completed: 'text-ok border-ok/30 bg-ok/10',
    running: 'text-cyan border-cyan/30 bg-cyan/10',
    queued: 'text-cyan border-cyan/30 bg-cyan/10',
    failed: 'text-crit border-crit/30 bg-crit/10',
    partial: 'text-warn border-warn/30 bg-warn/10',
  }
  const label = status === 'partial' ? 'limited coverage' : status
  return (
    <span className={`rounded border px-1.5 py-0.5 font-mono text-[10px] uppercase ${status ? map[status] : 'border-line text-mute'}`}>
      {label ?? 'No scans yet'}
    </span>
  )
}

function ProjectCard({ p, onEdit, onDelete }: { p: Project; onEdit: () => void; onDelete: () => void }) {
  const owner = p.my_role === 'owner'
  return (
    <div className="card card-hover group relative flex flex-col p-5">
      <Link to={`/app/projects/${p.id}`} className="absolute inset-0 z-0 rounded-xl" aria-label={`Open ${p.name}`} />
      <div className="relative z-10 flex items-start justify-between gap-3 pointer-events-none">
        <div className="min-w-0">
          <h3 className="truncate font-display text-lg font-medium">{p.name}</h3>
          <div className="mt-1 flex items-center gap-1.5"><ScanBadge status={p.latest_scan_status} />{p.is_demo ? <span className="rounded border border-warn/30 bg-warn/10 px-1.5 py-0.5 font-mono text-[10px] uppercase text-warn">Demo data</span> : null}</div>
        </div>
        <div className="text-right">
          <div className="font-display text-2xl font-semibold tabular-nums">{p.security_score ?? '—'}</div>
          <div className="text-[10px] uppercase tracking-wider text-mute">Score</div>
        </div>
      </div>
      <p className="relative mt-3 line-clamp-2 min-h-[2.5rem] text-sm text-mute pointer-events-none">{p.description || 'No description'}</p>
      <div className="relative mt-3 flex flex-wrap gap-1.5 pointer-events-none">
        {p.languages.length ? p.languages.map((l) => (
          <span key={l} className="rounded border border-line px-1.5 py-0.5 font-mono text-[10px] text-slate-300">{l}</span>
        )) : <span className="text-xs text-slate-500">No languages set</span>}
      </div>
      <div className="relative mt-4 flex items-center justify-between border-t border-line pt-3 text-xs text-mute">
        <span className="pointer-events-none">{p.scan_count} scans · {p.open_vulns} open</span>
        <div className="z-10 flex items-center gap-1">
          {p.repo_url && (
            <a href={p.repo_url} target="_blank" rel="noreferrer" aria-label="Open repository" className="rounded p-1.5 hover:bg-card hover:text-ink"><GitBranch size={14} /></a>
          )}
          {owner && (
            <>
              <button aria-label="Edit project" onClick={onEdit} className="rounded p-1.5 hover:bg-card hover:text-ink"><Pencil size={14} /></button>
              <button aria-label="Delete project" onClick={onDelete} className="rounded p-1.5 hover:bg-card hover:text-crit"><Trash2 size={14} /></button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

export default function Projects() {
  const { projects, loading, refresh } = useProjects()
  const [q, setQ] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Project | null>(null)
  const [deleting, setDeleting] = useState<Project | null>(null)

  const filtered = useMemo(
    () => projects.filter((p) => p.name.toLowerCase().includes(q.toLowerCase())), [projects, q])

  const openCreate = () => { setEditing(null); setFormOpen(true) }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold">Projects</h1>
          <p className="mt-1 text-sm text-mute">Each project keeps its own scans, debt history and security memory.</p>
        </div>
        <button className="btn-primary" onClick={openCreate}><Plus size={16} /> New project</button>
      </div>

      {projects.length > 0 && (
        <div className="relative mb-5 max-w-sm">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input className="input py-2 pl-9" placeholder="Filter projects…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      )}

      {loading ? (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-52" />)}
        </div>
      ) : projects.length === 0 ? (
        <div className="card">
          <EmptyState icon={FolderPlus} title="Create your first project"
            text="A project holds your source code scans, vulnerabilities and security debt history."
            action={<button className="btn-primary" onClick={openCreate}><Plus size={16} /> New project</button>} />
        </div>
      ) : filtered.length === 0 ? (
        <div className="card"><EmptyState icon={FolderKanban} title="No matching projects" text={`Nothing matches "${q}".`} /></div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((p) => (
            <ProjectCard key={p.id} p={p} onEdit={() => { setEditing(p); setFormOpen(true) }} onDelete={() => setDeleting(p)} />
          ))}
        </div>
      )}

      <ProjectFormModal open={formOpen} project={editing} onClose={() => setFormOpen(false)} onSaved={() => refresh()} />
      <ConfirmDeleteModal project={deleting} onClose={() => setDeleting(null)} onDeleted={() => refresh()} />
    </div>
  )
}
