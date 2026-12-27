import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Search, ShieldCheck, Sparkles } from 'lucide-react'
import { api } from '../../lib/api'
import { Severity, toolLabel, Vulnerability } from '../../lib/types'
import { useProjects } from '../../context/ProjectContext'
import SeverityBadge from '../../components/ui/SeverityBadge'
import StatusBadge from '../../components/ui/StatusBadge'
import Skeleton from '../../components/ui/Skeleton'
import EmptyState from '../../components/ui/EmptyState'
import VulnerabilityPanel from '../../components/app/VulnerabilityPanel'

interface ListResponse { vulnerabilities: Vulnerability[]; total: number; page: number; page_size: number; counts: Record<Severity, number> }
const sevs: Severity[] = ['critical', 'high', 'medium', 'low']
const statuses = [['', 'Any status'], ['open', 'Open'], ['in_progress', 'In progress'], ['awaiting_verification', 'Awaiting verification'], ['verified_fixed', 'Verified fixed'], ['reopened', 'Reopened']]
const tools = [['', 'Any tool'], ['semgrep', 'Semgrep'], ['bandit', 'Bandit'], ['gitleaks', 'Gitleaks'], ['osv', 'OSV Scanner'], ['builtin', 'CodeGuardian built-in']]

export default function Vulnerabilities() {
  const { selectedId, projects } = useProjects()
  const [params, setParams] = useSearchParams()
  const openId = params.get('open') ? Number(params.get('open')) : null

  const [severity, setSeverity] = useState<Severity | ''>('')
  const [status, setStatus] = useState('')
  const [tool, setTool] = useState('')
  const [q, setQ] = useState('')
  const [debounced, setDebounced] = useState('')
  const [page, setPage] = useState(1)
  const [data, setData] = useState<ListResponse | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => { const t = setTimeout(() => setDebounced(q), 300); return () => clearTimeout(t) }, [q])
  useEffect(() => { setPage(1) }, [severity, status, tool, debounced, selectedId])

  useEffect(() => {
    const p = new URLSearchParams({ page: String(page) })
    if (selectedId) p.set('project_id', String(selectedId))
    if (severity) p.set('severity', severity)
    if (status) p.set('status', status)
    if (tool) p.set('tool', tool)
    if (debounced) p.set('q', debounced)
    setError(false)
    api<ListResponse>(`/api/vulnerabilities?${p}`).then(setData).catch(() => { setError(true); setData(null) })
  }, [page, selectedId, severity, status, tool, debounced])

  const setOpen = (id: number | null) => {
    const next = new URLSearchParams(params)
    id ? next.set('open', String(id)) : next.delete('open')
    setParams(next, { replace: true })
  }

  const current = projects.find((p) => p.id === selectedId)
  const pages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1
  const select = 'input w-auto py-2 pr-8 text-xs'

  return (
    <div>
      <h1 className="font-display text-2xl font-semibold">Vulnerabilities</h1>
      <p className="mt-1 text-sm text-mute">{current ? `Findings for ${current.name}` : 'Findings across all your projects'}. Select a row for details and an AI explanation.</p>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        {sevs.map((s) => (
          <button key={s} onClick={() => setSeverity(severity === s ? '' : s)}
            className={`rounded-lg border px-3 py-1.5 text-xs capitalize transition ${severity === s ? 'border-violet bg-violet/15' : 'border-line text-mute hover:border-slate-500/50'}`}>
            {s} <span className="ml-1 font-mono text-ink">{data ? data.counts[s] : '–'}</span>
          </button>
        ))}
        <div className="relative ml-auto min-w-[200px] flex-1 sm:flex-none">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input className="input py-2 pl-9 text-xs" placeholder="Search title, file, rule, CWE…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className={select} value={status} onChange={(e) => setStatus(e.target.value)}>{statuses.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <select className={select} value={tool} onChange={(e) => setTool(e.target.value)}>{tools.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      </div>

      <div className="card mt-4 overflow-hidden">
        {error ? (
          <EmptyState icon={ShieldCheck} title="Could not load vulnerabilities" text="Check that the backend is running and the Phase 4 migration has been applied." />
        ) : !data ? (
          <div className="space-y-2 p-5">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : data.total === 0 ? (
          <EmptyState icon={ShieldCheck}
            title={severity || status || tool || debounced ? 'No findings match these filters' : 'No vulnerabilities recorded'}
            text={severity || status || tool || debounced ? 'Try clearing a filter.' : 'Run a scan from a project page. Findings from the scanners appear here.'} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="text-left text-xs uppercase tracking-wider text-mute">
                <tr className="border-b border-line"><th className="px-5 py-2.5 font-medium">Severity</th><th className="font-medium">Finding</th>
                  {!selectedId && <th className="font-medium">Project</th>}<th className="font-medium">Status</th><th className="font-medium">Tool</th><th className="px-5 font-medium">Detected</th></tr>
              </thead>
              <tbody>
                {data.vulnerabilities.map((v) => (
                  <tr key={v.id} onClick={() => setOpen(v.id)} className="cursor-pointer border-b border-line/60 last:border-0 hover:bg-elevated">
                    <td className="px-5 py-3"><SeverityBadge severity={v.severity} /></td>
                    <td className="max-w-md py-3 pr-4"><div className="flex items-center gap-2"><span className="truncate">{v.title}</span>{v.has_ai ? <Sparkles size={12} className="shrink-0 text-violet-soft" /> : null}</div>
                      <div className="mt-0.5 truncate font-mono text-xs text-mute">{v.file_path}{v.line_number ? `:${v.line_number}` : ''}{v.cwe ? ` · ${v.cwe}` : ''}</div></td>
                    {!selectedId && <td className="pr-4 text-mute">{v.project_name}</td>}
                    <td className="pr-4"><StatusBadge status={v.status} /></td>
                    <td className="pr-4 font-mono text-xs text-mute">{toolLabel(v.tool)}</td>
                    <td className="px-5 text-xs text-mute">{new Date(v.detected_at).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && data.total > data.page_size && (
          <div className="flex items-center justify-between border-t border-line px-5 py-3 text-xs text-mute">
            <span>{data.total} findings · page {page} of {pages}</span>
            <div className="flex gap-2">
              <button className="btn-ghost px-2 py-1" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Previous page"><ChevronLeft size={14} /></button>
              <button className="btn-ghost px-2 py-1" disabled={page >= pages} onClick={() => setPage(page + 1)} aria-label="Next page"><ChevronRight size={14} /></button>
            </div>
          </div>
        )}
      </div>

      <VulnerabilityPanel id={openId} onClose={() => setOpen(null)} />
    </div>
  )
}
