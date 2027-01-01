import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Area, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AlertTriangle, BarChart3, Clock, FolderPlus, Info, Repeat, ShieldAlert, TrendingDown, TrendingUp } from 'lucide-react'
import { api, ApiError } from '../../lib/api'
import { DebtData, PortfolioRow, Severity } from '../../lib/types'
import { useActiveProject } from '../../lib/useActiveProject'
import { sevColors, tooltipStyle } from '../../lib/chart'
import ProjectSelect from '../../components/ui/ProjectSelect'
import Skeleton from '../../components/ui/Skeleton'
import EmptyState from '../../components/ui/EmptyState'
import Delta from '../../components/ui/Delta'
import SeverityBadge from '../../components/ui/SeverityBadge'

const sevs: Severity[] = ['critical', 'high', 'medium', 'low']

function Stat({ icon: Icon, label, value, sub, tone = '' }: { icon: typeof Clock; label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: string }) {
  return (
    <div className="card p-5">
      <div className="flex items-center gap-2 text-sm text-mute"><Icon size={15} className="text-violet-soft" /> {label}</div>
      <div className={`mt-2 font-display text-3xl font-semibold tabular-nums ${tone}`}>{value}</div>
      {sub && <div className="mt-1.5 text-xs text-mute">{sub}</div>}
    </div>
  )
}

export default function DebtIntelligence() {
  const { pid, setPid, projects, loading, project } = useActiveProject()
  const [data, setData] = useState<DebtData | null>(null)
  const [error, setError] = useState('')
  const [portfolio, setPortfolio] = useState<PortfolioRow[]>([])
  const [portfolioError, setPortfolioError] = useState('')

  useEffect(() => {
    if (!pid) return
    setData(null); setError('')
    api<DebtData>(`/api/projects/${pid}/debt`).then(setData).catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load security debt'))
  }, [pid])
  useEffect(() => {
    api<{ projects: PortfolioRow[] }>('/api/debt/portfolio')
      .then((r) => { setPortfolio(r.projects); setPortfolioError('') })
      .catch((e) => setPortfolioError(e instanceof ApiError ? e.message : 'Could not load the project portfolio'))
  }, [])

  const chart = useMemo(() => {
    if (!data?.history.length) return []
    const rows: Record<string, number | string | number[] | undefined>[] = data.history.map((h) => ({ name: `#${h.scan_id}`, debt: h.debt }))
    const pred = data.prediction
    if (pred?.available && pred.points) {
      const last = rows[rows.length - 1]
      last.projected = last.debt as number
      last.range = [last.debt as number, last.debt as number]
      pred.points.forEach((p) => rows.push({ name: `+${p.step}`, projected: p.projected, range: [p.low, p.high] }))
    }
    return rows
  }, [data])

  if (!loading && projects.length === 0) {
    return <div><h1 className="font-display text-2xl font-semibold">Security Debt Intelligence</h1>
      <div className="card mt-6"><EmptyState icon={FolderPlus} title="No projects yet" text="Create a project and run scans to start measuring security debt." action={<Link to="/app/projects" className="btn-primary">Go to projects</Link>} /></div></div>
  }

  const pred = data?.prediction
  const cur = data?.current

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold">Security Debt Intelligence</h1>
          <p className="mt-1 text-sm text-mute">Accumulated, age-weighted risk from real scan results, plus history-based estimates.</p>
        </div>
        <ProjectSelect projects={projects} value={pid} onChange={setPid} />
      </div>

      {project?.is_demo ? <div className="mb-4 flex items-center gap-2 rounded-lg border border-warn/30 bg-warn/10 px-4 py-2.5 text-sm text-warn"><Info size={15} /> Demo data: synthetic history for presentation, not produced by real scans.</div> : null}
      {portfolioError && <div role="alert" className="mb-4 rounded-lg border border-crit/30 bg-crit/10 p-3 text-sm text-crit">{portfolioError}</div>}
      {error && <div className="card"><EmptyState icon={AlertTriangle} title="Could not load debt data" text={error} /></div>}
      {!data && !error && <div className="space-y-4"><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-28" />)}</div><Skeleton className="h-80" /></div>}

      {data && !data.has_data && (
        <div className="card"><EmptyState icon={BarChart3} title="No completed scans yet" text="Security debt is calculated from scan results. Run a scan on this project to see its first measurement."
          action={<Link to={`/app/projects/${data.project.id}`} className="btn-primary">Open project</Link>} /></div>
      )}

      {data?.has_data && cur && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <Stat icon={BarChart3} label="Total security debt" value={cur.debt} sub={<Delta value={cur.delta} />} />
            <Stat icon={ShieldAlert} label="Critical unresolved" value={data.critical_count} tone={data.critical_count ? 'text-crit' : ''} sub="In the latest scan" />
            <Stat icon={Clock} label="Avg. remediation time" value={data.avg_remediation_days === null ? '—' : `${data.avg_remediation_days}d`}
              sub={data.avg_remediation_days === null ? 'No verified fixes yet' : `${data.verified_fixed_count} verified fix(es)`} />
            <Stat icon={AlertTriangle} label="Overdue (SLA)" value={data.overdue_count} tone={data.overdue_count ? 'text-warn' : ''} sub="Critical 7d · High 30d · Med 90d · Low 180d" />
            <Stat icon={Repeat} label="Not re-observed" value={data.unconfirmed_count} sub="Unverified, absent from latest scan" />
          </div>

          <div className="grid gap-6 lg:grid-cols-[1.7fr_1fr]">
            <div className="card p-5">
              <div className="mb-1 flex items-center justify-between">
                <h2 className="font-display text-base font-medium">Risk timeline</h2>
                <span className="font-mono text-[10px] uppercase text-mute">measured vs estimated</span>
              </div>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={chart}>
                    <defs><linearGradient id="debtFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#F28C45" stopOpacity={0.4} /><stop offset="100%" stopColor="#F28C45" stopOpacity={0} /></linearGradient></defs>
                    <CartesianGrid stroke="rgba(148,163,184,0.1)" vertical={false} />
                    <XAxis dataKey="name" stroke="#475569" fontSize={11} tickLine={false} axisLine={false} />
                    <YAxis stroke="#475569" fontSize={11} tickLine={false} axisLine={false} width={40} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Area type="monotone" dataKey="range" name="Estimate range" stroke="none" fill="#6DD7B0" fillOpacity={0.12} />
                    <Line type="monotone" dataKey="debt" name="Measured debt" stroke="#F28C45" strokeWidth={2.5} dot={{ r: 3, fill: '#F28C45' }} connectNulls={false} />
                    <Line type="monotone" dataKey="projected" name="Estimated (not measured)" stroke="#6DD7B0" strokeWidth={2} strokeDasharray="6 4" dot={{ r: 3, fill: '#6DD7B0' }} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="card p-5">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-display text-base font-medium">Predictive analysis</h2>
                <span className="rounded border border-cyan/30 bg-cyan/10 px-1.5 py-0.5 font-mono text-[10px] uppercase text-cyan">Estimate</span>
              </div>
              {pred?.available ? (
                <>
                  <div className={`flex items-center gap-2 font-display text-xl font-semibold capitalize ${pred.direction === 'deteriorating' ? 'text-crit' : pred.direction === 'improving' ? 'text-ok' : 'text-mute'}`}>
                    {pred.direction === 'improving' ? <TrendingDown size={20} /> : <TrendingUp size={20} />} {pred.direction}
                  </div>
                  <p className="mt-1 text-xs text-mute">Based on the last {pred.basis_scans} scans · trend {pred.slope_per_scan && pred.slope_per_scan > 0 ? '+' : ''}{pred.slope_per_scan} per scan · confidence {pred.confidence}</p>
                  <div className="mt-4 space-y-2">
                    {pred.points?.map((p) => (
                      <div key={p.step} className="flex items-center justify-between rounded-lg border border-line bg-bg2 px-3 py-2 text-sm">
                        <span className="text-mute">Next scan +{p.step}</span>
                        <span className="font-mono">{p.projected} <span className="text-xs text-slate-500">({p.low}–{p.high})</span></span>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <div className="rounded-lg border border-line bg-bg2 p-4 text-sm text-mute">{pred?.reason}</div>
              )}
              <p className="mt-4 flex items-start gap-1.5 text-[11px] leading-relaxed text-slate-500"><Info size={12} className="mt-0.5 shrink-0" />{pred?.note}</p>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="card p-5">
              <h2 className="mb-4 font-display text-base font-medium">Debt by severity</h2>
              <div className="space-y-3">
                {sevs.map((s) => {
                  const v = cur.by_severity[s]; const pct = cur.debt ? (v / cur.debt) * 100 : 0
                  return (
                    <div key={s}>
                      <div className="mb-1 flex justify-between text-xs"><span className="capitalize text-mute">{s} · {cur.counts[s]} finding(s)</span><span className="font-mono">{v}</span></div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-700/40"><div className="h-full rounded-full transition-all duration-700" style={{ width: `${pct}%`, background: sevColors[s] }} /></div>
                    </div>
                  )
                })}
              </div>
            </div>
            <div className="card overflow-hidden">
              <h2 className="border-b border-line px-5 py-3.5 font-display text-base font-medium">Hotspot files</h2>
              <table className="w-full text-sm"><tbody>
                {data.hotspots?.map((h) => (
                  <tr key={h.file} className="border-b border-line/60 last:border-0"><td className="px-5 py-2.5 font-mono text-xs">{h.file}</td>
                    <td className="text-xs text-mute">{h.findings} finding(s)</td><td className="px-5 text-right font-mono">{h.debt}</td></tr>
                ))}
              </tbody></table>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="card overflow-hidden">
              <h2 className="border-b border-line px-5 py-3.5 font-display text-base font-medium">Critical unresolved</h2>
              {data.critical_unresolved?.length ? data.critical_unresolved.map((c) => (
                <Link key={c.id} to={`/app/vulnerabilities?open=${c.id}`} className="flex items-center justify-between gap-3 border-b border-line/60 px-5 py-3 last:border-0 hover:bg-elevated">
                  <div className="min-w-0"><div className="truncate text-sm">{c.title}</div><div className="truncate font-mono text-xs text-mute">{c.file}{c.line ? `:${c.line}` : ''}</div></div>
                  <span className="shrink-0 font-mono text-xs text-crit">{c.age_days}d old</span>
                </Link>
              )) : <div className="px-5 py-8 text-center text-sm text-mute">No critical findings in the latest scan.</div>}
            </div>
            <div className="card overflow-hidden">
              <h2 className="border-b border-line px-5 py-3.5 font-display text-base font-medium">Overdue vulnerabilities</h2>
              {data.overdue?.length ? data.overdue.map((o) => (
                <Link key={o.id} to={`/app/vulnerabilities?open=${o.id}`} className="flex items-center justify-between gap-3 border-b border-line/60 px-5 py-3 last:border-0 hover:bg-elevated">
                  <div className="flex min-w-0 items-center gap-2"><SeverityBadge severity={o.severity} /><span className="truncate text-sm">{o.title}</span></div>
                  <span className="shrink-0 font-mono text-xs text-warn">{o.age_days}d / {o.sla_days}d SLA</span>
                </Link>
              )) : <div className="px-5 py-8 text-center text-sm text-mute">Nothing is past its SLA.</div>}
            </div>
          </div>

          <div className="card overflow-hidden">
            <h2 className="border-b border-line px-5 py-3.5 font-display text-base font-medium">Recurring vulnerability categories</h2>
            {data.repeated_patterns?.length ? (
              <table className="w-full text-sm"><thead className="text-left text-xs uppercase tracking-wider text-mute"><tr className="border-b border-line">
                <th className="px-5 py-2.5 font-medium">Pattern</th><th className="font-medium">Open occurrences</th><th className="font-medium">Files</th><th className="px-5 font-medium">Returned after fix</th></tr></thead>
                <tbody>{data.repeated_patterns.map((r) => (
                  <tr key={r.pattern} className="border-b border-line/60 last:border-0"><td className="px-5 py-2.5"><div>{r.title}</div><div className="font-mono text-xs text-mute">{r.pattern}</div></td>
                    <td className="tabular-nums">{r.occurrences}</td><td className="tabular-nums">{r.files}</td><td className="px-5 tabular-nums">{r.returns ?? 0}</td></tr>
                ))}</tbody></table>
            ) : <div className="px-5 py-8 text-center text-sm text-mute">No pattern appears more than once yet.</div>}
          </div>

          <details className="card p-5 text-sm">
            <summary className="cursor-pointer font-display text-base font-medium">How security debt is calculated</summary>
            <p className="mt-3 text-mute">Each unresolved finding adds <span className="font-mono text-ink">base × age × exposure × recurrence</span>. Project debt is the sum for the findings a scan observed.</p>
            <ul className="mt-3 space-y-1.5 font-mono text-xs text-slate-300">
              <li>base: critical {data.formula.base.critical} · high {data.formula.base.high} · medium {data.formula.base.medium} · low {data.formula.base.low}</li>
              <li>age: {data.formula.age}</li><li>exposure: {data.formula.exposure}</li><li>recurrence: {data.formula.recurrence}</li>
            </ul>
            <p className="mt-3 text-xs text-slate-500">Exploitability is reflected through the scanner's severity only. No external exploit feeds are used. Exposure is a path-name heuristic, not a network analysis.</p>
          </details>

          {portfolio.length > 1 && (
            <div className="card overflow-hidden">
              <h2 className="border-b border-line px-5 py-3.5 font-display text-base font-medium">All projects</h2>
              <table className="w-full text-sm"><tbody>{portfolio.map((p) => (
                <tr key={p.id} onClick={() => setPid(p.id)} className="cursor-pointer border-b border-line/60 last:border-0 hover:bg-elevated">
                  <td className="px-5 py-3">{p.name}</td><td className="text-xs text-mute">{p.scans} scan(s)</td>
                  <td className="font-mono">{p.debt ?? '—'}</td>
                  <td className="px-5 text-right text-xs">{p.direction === 'deteriorating' ? <span className="text-crit">deteriorating</span> : p.direction === 'improving' ? <span className="text-ok">improving</span> : <span className="text-mute">{p.direction ?? 'not enough history'}</span>}</td>
                </tr>))}</tbody></table>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
