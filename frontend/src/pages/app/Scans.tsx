import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ScanSearch } from 'lucide-react'
import { api, ApiError } from '../../lib/api'
import { Scan } from '../../lib/types'
import { useProjects } from '../../context/ProjectContext'
import Skeleton from '../../components/ui/Skeleton'
import EmptyState from '../../components/ui/EmptyState'
import { ScanBadge } from './Projects'

export default function Scans() {
  const { selectedId, projects } = useProjects()
  const [scans, setScans] = useState<Scan[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    setScans(null)
    setError('')
    const load = () => api<{ scans: Scan[] }>(`/api/scans${selectedId ? `?project_id=${selectedId}` : ''}`)
      .then((r) => { setScans(r.scans); setError('') })
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load scans'))
    load()
    const t = setInterval(load, 5000)
    return () => clearInterval(t)
  }, [selectedId])

  const current = projects.find((p) => p.id === selectedId)

  return (
    <div>
      <h1 className="font-display text-2xl font-semibold">Security Scans</h1>
      <p className="mt-1 text-sm text-mute">{current ? `Scans for ${current.name}` : 'Scans across all your projects'}. Start a new scan from a project page.</p>

      <div className="card mt-6 overflow-hidden">
        {error ? <div role="alert" className="p-5 text-sm text-crit">{error}</div>
        : scans === null ? <div className="space-y-2 p-5">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10" />)}</div>
        : scans.length === 0 ? (
          <EmptyState icon={ScanSearch} title="No scans yet" text="Open a project and upload a ZIP (or scan its GitHub repository) to run your first scan."
            action={<Link to="/app/projects" className="btn-primary">Go to projects</Link>} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="text-left text-xs uppercase tracking-wider text-mute">
                <tr className="border-b border-line"><th className="px-5 py-2.5 font-medium">Scan</th><th className="font-medium">Project</th><th className="font-medium">Status</th><th className="font-medium">Score</th><th className="font-medium">Findings</th><th className="px-5 font-medium">Started</th></tr>
              </thead>
              <tbody>
                {scans.map((s) => (
                  <tr key={s.id} className="border-b border-line/60 last:border-0 hover:bg-elevated">
                    <td className="px-5 py-3"><Link to={`/app/scans/${s.id}`} className="font-mono text-violet-soft hover:underline">#{s.id}</Link></td>
                    <td>{s.project_name}</td>
                    <td><ScanBadge status={s.status} /></td>
                    <td className="tabular-nums">{s.security_score ?? '—'}</td>
                    <td className="tabular-nums">{s.status === 'running' || s.status === 'queued' ? '…' : s.total_findings}</td>
                    <td className="px-5 text-xs text-mute">{new Date(s.created_at).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
