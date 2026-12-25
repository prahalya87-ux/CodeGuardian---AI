import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Brain, FolderPlus, History, Info, Lightbulb, Repeat } from 'lucide-react'
import { api, ApiError } from '../../lib/api'
import { MemoryData, Recurrence } from '../../lib/types'
import { useActiveProject } from '../../lib/useActiveProject'
import ProjectSelect from '../../components/ui/ProjectSelect'
import Skeleton from '../../components/ui/Skeleton'
import EmptyState from '../../components/ui/EmptyState'
import SeverityBadge from '../../components/ui/SeverityBadge'
import StatusBadge from '../../components/ui/StatusBadge'
import CodeBlock from '../../components/ui/CodeBlock'

const fmt = (d: string | null | undefined) => (d ? new Date(d).toLocaleDateString() : 'unknown date')

function RecurrenceCard({ r }: { r: Recurrence }) {
  const hasRecord = !!(r.previous.note || r.previous.diff)
  return (
    <div className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-violet/5 px-5 py-3">
        <div className="flex items-center gap-2 font-mono text-xs text-violet-soft"><Repeat size={14} /> {r.kind === 'same_finding' ? 'Same finding returned' : 'Same pattern reappeared elsewhere'}</div>
        <span className="font-mono text-[11px] text-mute">{r.pattern}</span>
      </div>
      <div className="grid gap-5 p-5 lg:grid-cols-2">
        <div>
          <div className="mb-1.5 font-mono text-[11px] uppercase tracking-wider text-mute">Now</div>
          <Link to={`/app/vulnerabilities?open=${r.current.id}`} className="block rounded-lg border border-line bg-bg2 p-3 hover:border-violet/40">
            <div className="mb-1.5 flex items-center gap-2"><SeverityBadge severity={r.current.severity} /><StatusBadge status={r.current.status} /></div>
            <div className="text-sm">{r.current.title}</div>
            <div className="mt-0.5 font-mono text-xs text-mute">{r.current.file}{r.current.line ? `:${r.current.line}` : ''}</div>
          </Link>
        </div>
        <div>
          <div className="mb-1.5 font-mono text-[11px] uppercase tracking-wider text-mute">Earlier finding</div>
          <Link to={`/app/vulnerabilities?open=${r.previous.id}`} className="block rounded-lg border border-line bg-bg2 p-3 hover:border-violet/40">
            <div className="text-sm">{r.previous.title ?? r.current.title}</div>
            <div className="mt-0.5 font-mono text-xs text-mute">{r.previous.file ?? r.current.file}</div>
            <div className="mt-1.5 text-xs text-ok">Verified fixed {fmt(r.previous.resolved_at)}</div>
          </Link>
        </div>
      </div>
      <div className="grid gap-5 border-t border-line p-5 lg:grid-cols-2">
        <div>
          <div className="mb-2 flex items-center gap-1.5 text-sm font-medium"><Info size={14} className="text-cyan" /> Why it may have returned</div>
          <ul className="space-y-1.5 text-sm text-slate-300">{r.why.map((w, i) => <li key={i} className="flex gap-2"><span className="text-slate-600">•</span>{w}</li>)}</ul>
          <p className="mt-2 text-[11px] text-slate-500">Derived from stored scan history, not generated.</p>
        </div>
        <div>
          <div className="mb-2 flex items-center gap-1.5 text-sm font-medium"><Lightbulb size={14} className="text-warn" /> Previously verified resolution</div>
          {hasRecord ? (
            <>{r.previous.note && <p className="text-sm text-slate-300">{r.previous.note}</p>}{r.previous.diff && <div className="mt-2"><CodeBlock code={r.previous.diff} label="verified fix" copyable /></div>}</>
          ) : <p className="rounded-lg border border-line bg-bg2 p-3 text-sm text-mute">No remediation record was stored for the earlier fix. Fixes verified through Fix Verification are recorded here automatically.</p>}
        </div>
      </div>
    </div>
  )
}

export default function SecurityMemory() {
  const { pid, setPid, projects, loading, project } = useActiveProject()
  const [data, setData] = useState<MemoryData | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!pid) return
    setData(null); setError('')
    api<MemoryData>(`/api/projects/${pid}/memory`).then(setData).catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load security memory'))
  }, [pid])

  if (!loading && projects.length === 0) {
    return <div><h1 className="font-display text-2xl font-semibold">Security Memory</h1>
      <div className="card mt-6"><EmptyState icon={FolderPlus} title="No projects yet" text="Memory is built from a project's scan history." action={<Link to="/app/projects" className="btn-primary">Go to projects</Link>} /></div></div>
  }

  const m = data?.matrix
  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold">Security Memory</h1>
          <p className="mt-1 text-sm text-mute">What this project has detected, fixed and seen come back, from stored history only.</p>
        </div>
        <ProjectSelect projects={projects} value={pid} onChange={setPid} />
      </div>
      {project?.is_demo ? <div className="mb-4 flex items-center gap-2 rounded-lg border border-warn/30 bg-warn/10 px-4 py-2.5 text-sm text-warn"><Info size={15} /> Demo data: synthetic history, not produced by real scans.</div> : null}
      {error && <div className="card"><EmptyState icon={Brain} title="Could not load memory" text={error} /></div>}
      {!data && !error && <div className="space-y-4"><Skeleton className="h-40" /><Skeleton className="h-64" /></div>}

      {data && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="card p-5"><div className="text-sm text-mute">Patterns remembered</div><div className="mt-2 font-display text-3xl font-semibold">{data.patterns.length}</div></div>
            <div className="card p-5"><div className="text-sm text-mute">Recurring issues</div><div className="mt-2 font-display text-3xl font-semibold text-violet-soft">{data.recurrences.length}</div></div>
            <div className="card p-5"><div className="text-sm text-mute">Verified fixes on record</div><div className="mt-2 font-display text-3xl font-semibold">{data.patterns.reduce((a, p) => a + p.resolved, 0)}</div></div>
          </div>

          <section>
            <h2 className="mb-3 font-display text-lg font-medium">Recurring issues</h2>
            {data.recurrences.length === 0 ? (
              <div className="card"><EmptyState icon={History} title="Nothing has come back yet" text="A recurrence is recorded when a finding is verified fixed and later returns, or when the same rule triggers again in new code after an earlier fix." /></div>
            ) : <div className="space-y-4">{data.recurrences.map((r, i) => <RecurrenceCard key={i} r={r} />)}</div>}
          </section>

          {m && m.rows.length > 0 && (
            <section className="card p-5">
              <h2 className="font-display text-base font-medium">Pattern history across scans</h2>
              <p className="mb-4 mt-1 text-xs text-mute">Each cell shows how many findings of a pattern were present in that scan. Gaps followed by a return mean a pattern came back.</p>
              <div className="overflow-x-auto">
                <div className="min-w-[560px]" style={{ display: 'grid', gridTemplateColumns: `minmax(200px,1.6fr) repeat(${m.scans.length}, minmax(34px,1fr))`, gap: 4 }}>
                  <div />
                  {m.scans.map((s) => <div key={s.id} className="text-center font-mono text-[10px] text-mute" title={new Date(s.date).toLocaleString()}>#{s.id}</div>)}
                  {m.rows.map((row) => (
                    <div key={row.pattern} className="contents">
                      <div className="min-w-0 pr-3"><div className="truncate text-xs">{row.title}</div><div className="truncate font-mono text-[10px] text-slate-500">{row.pattern}</div></div>
                      {row.counts.map((c, i) => (
                        <div key={i} title={`${c} finding(s) in scan #${m.scans[i].id}`} className="grid h-8 place-items-center rounded font-mono text-[10px]"
                          style={{ background: c ? `rgba(242,140,69,${Math.min(0.2 + c * 0.25, 0.9)})` : 'rgba(148,163,184,0.07)' }}>{c || ''}</div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}

          <section className="card overflow-hidden">
            <h2 className="border-b border-line px-5 py-3.5 font-display text-base font-medium">All remembered patterns</h2>
            {data.patterns.length === 0 ? <EmptyState icon={Brain} title="No history yet" text="Memory starts with the first scan. Every detection, verified fix and reappearance is recorded." /> : (
              <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-sm">
                <thead className="text-left text-xs uppercase tracking-wider text-mute"><tr className="border-b border-line"><th className="px-5 py-2.5 font-medium">Pattern</th><th className="font-medium">Severity</th><th className="font-medium">Findings</th><th className="font-medium">Files</th><th className="font-medium">Fixed</th><th className="font-medium">Returned</th><th className="px-5 font-medium">Last event</th></tr></thead>
                <tbody>{data.patterns.map((p) => (
                  <tr key={p.pattern_key} className="border-b border-line/60 last:border-0"><td className="px-5 py-2.5"><div>{p.title}</div><div className="font-mono text-xs text-mute">{p.pattern_key}</div></td>
                    <td><SeverityBadge severity={p.severity} /></td><td className="tabular-nums">{p.vulns}</td><td className="tabular-nums">{p.files}</td>
                    <td className="tabular-nums text-ok">{p.resolved}</td><td className={`tabular-nums ${p.reappeared ? 'text-violet-soft' : ''}`}>{p.reappeared}</td>
                    <td className="px-5 text-xs text-mute">{new Date(p.last_event).toLocaleDateString()}</td></tr>
                ))}</tbody></table></div>
            )}
          </section>
        </div>
      )}
    </div>
  )
}
