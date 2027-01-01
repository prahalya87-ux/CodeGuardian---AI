import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Activity, AlertTriangle, BarChart3, CheckCircle2, ClipboardList, FolderPlus, Plus, RotateCcw, ScanSearch, ShieldAlert, TrendingUp } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useProjects } from '../../context/ProjectContext'
import { api } from '../../lib/api'
import { DashboardSummary, Severity } from '../../lib/types'
import { sevColors, tooltipStyle } from '../../lib/chart'
import Skeleton from '../../components/ui/Skeleton'
import EmptyState from '../../components/ui/EmptyState'
import ScoreRing from '../../components/ui/ScoreRing'
import Delta from '../../components/ui/Delta'
import SeverityBadge from '../../components/ui/SeverityBadge'
import StatusBadge from '../../components/ui/StatusBadge'

const sevs: Severity[] = ['critical', 'high', 'medium', 'low']
const icons = { scan: ScanSearch, fix: CheckCircle2, reappeared: RotateCcw }
const iconTone = { scan: 'text-cyan', fix: 'text-ok', reappeared: 'text-violet-soft' }

function Card({ title, children, className = '' }: { title: string; children: React.ReactNode; className?: string }) {
  return <div className={`card p-5 ${className}`}><h2 className="mb-4 text-sm text-mute">{title}</h2>{children}</div>
}

export default function Overview() {
  const { user } = useAuth()
  const { projects, loading, selectedId } = useProjects()
  const [d, setD] = useState<DashboardSummary | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    setD(null)
    setError('')
    api<DashboardSummary>(`/api/dashboard/summary${selectedId ? `?project_id=${selectedId}` : ''}`)
      .then(setD)
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load dashboard data'))
  }, [selectedId, projects.length])

  const current = projects.find((p) => p.id === selectedId)
  const first = user?.full_name.split(' ')[0]

  if (!loading && projects.length === 0) {
    return (
      <div>
        <h1 className="font-display text-2xl font-semibold">Welcome, {first}</h1>
        <div className="card mt-6"><EmptyState icon={FolderPlus} title="Start with a project" text="Create a project, then upload code to scan. Every number on this dashboard comes from your own scans, nothing is pre-filled."
          action={<Link to="/app/projects" className="btn-primary"><Plus size={16} /> Create project</Link>} /></div>
      </div>
    )
  }

  const hasScans = !!d && d.scans > 0
  const dist = d ? sevs.map((s) => ({ name: s, value: d.severity[s] })).filter((x) => x.value > 0) : []
  const trend = d?.debt_trend.map((p) => ({ label: new Date(p.t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), debt: p.debt })) ?? []
  const rem = d?.remediation

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold">Welcome back, {first}</h1>
        <p className="mt-1 text-sm text-mute">{current ? `Showing ${current.name}` : 'Showing all your projects'}</p>
      </div>
      {error && <div role="alert" className="rounded-lg border border-crit/30 bg-crit/10 p-3 text-sm text-crit">{error}</div>}

      {d?.deteriorating.length ? (
        <div className="flex items-start gap-3 rounded-xl border border-crit/30 bg-crit/10 p-4 text-sm text-crit">
          <TrendingUp size={18} className="mt-0.5 shrink-0" />
          <div><div className="font-medium">Security debt is rising</div>
            <div className="mt-0.5 text-crit/80">{d.deteriorating.map((x) => `${x.name} (${x.change_pct > 0 ? '+' : ''}${x.change_pct}% last scan)`).join(' · ')}</div></div>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Overall security score">
          {!d ? <Skeleton className="mx-auto h-36 w-36 rounded-full" /> : (
            <div className="flex items-center gap-6">
              <ScoreRing value={d.security_score} />
              <div className="text-xs text-mute">{d.security_score === null ? 'No completed scan yet.' : <>Latest scan{d.projects > 1 ? ', averaged across projects' : ''}. Higher is better.</>}</div>
            </div>
          )}
        </Card>
        <Card title="Security debt">
          {!d ? <Skeleton className="h-24" /> : d.debt.current === null ? <p className="text-sm text-mute">Calculated after the first completed scan.</p> : (
            <>
              <div className="font-display text-5xl font-semibold tabular-nums">{d.debt.current}</div>
              <div className="mt-2"><Delta value={d.debt.delta} /></div>
              <Link to="/app/debt" className="mt-4 inline-block text-xs text-violet-soft hover:underline">Open debt intelligence →</Link>
            </>
          )}
        </Card>
        <Card title="Open vulnerabilities">
          <div className="grid grid-cols-2 gap-3">
            {sevs.map((s) => (
              <div key={s} className="rounded-lg border border-line bg-bg2 p-3">
                <div className="font-display text-2xl font-semibold tabular-nums" style={{ color: sevColors[s] }}>{d ? d.severity[s] : '–'}</div>
                <div className="text-xs capitalize text-mute">{s}</div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.7fr_1fr]">
        <Card title="Security debt trend">
          {!d ? <Skeleton className="h-60" /> : trend.length < 2 ? (
            <EmptyState icon={BarChart3} title={trend.length ? 'One measurement so far' : 'No trend yet'} text="The trend line needs at least two completed scans." />
          ) : (
            <div className="h-60"><ResponsiveContainer width="100%" height="100%"><AreaChart data={trend}>
              <defs><linearGradient id="ovDebt" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#F28C45" stopOpacity={0.45} /><stop offset="100%" stopColor="#F28C45" stopOpacity={0} /></linearGradient></defs>
              <CartesianGrid stroke="rgba(148,163,184,0.1)" vertical={false} />
              <XAxis dataKey="label" stroke="#475569" fontSize={11} tickLine={false} axisLine={false} />
              <YAxis stroke="#475569" fontSize={11} tickLine={false} axisLine={false} width={36} />
              <Tooltip contentStyle={tooltipStyle} />
              <Area type="monotone" dataKey="debt" name="Debt" stroke="#F28C45" strokeWidth={2} fill="url(#ovDebt)" />
            </AreaChart></ResponsiveContainer></div>
          )}
        </Card>
        <Card title="Vulnerability distribution">
          {!d ? <Skeleton className="h-60" /> : dist.length === 0 ? (
            <EmptyState icon={ShieldAlert} title={hasScans ? 'No open vulnerabilities' : 'No data yet'} text={hasScans ? 'Nothing unresolved was recorded.' : 'Appears after your first scan.'} />
          ) : (
            <>
              <div className="h-44"><ResponsiveContainer width="100%" height="100%"><PieChart>
                <Pie data={dist} dataKey="value" nameKey="name" innerRadius={50} outerRadius={72} paddingAngle={3} stroke="none">{dist.map((x) => <Cell key={x.name} fill={sevColors[x.name]} />)}</Pie>
                <Tooltip contentStyle={tooltipStyle} />
              </PieChart></ResponsiveContainer></div>
              <div className="mt-2 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-mute">{dist.map((x) => <span key={x.name} className="flex items-center gap-1.5 capitalize"><span className="h-2 w-2 rounded-full" style={{ background: sevColors[x.name] }} />{x.name} {x.value}</span>)}</div>
            </>
          )}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.7fr_1fr]">
        <div className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-5 py-3.5"><h2 className="text-sm text-mute">Recent security findings</h2><Link to="/app/vulnerabilities" className="text-xs text-violet-soft hover:underline">View all</Link></div>
          {!d ? <div className="space-y-2 p-5">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10" />)}</div> : d.recent_findings.length === 0 ? (
            <EmptyState icon={ShieldAlert} title="No findings yet" text="Findings from your scans appear here." />
          ) : (
            <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-sm"><tbody>
              {d.recent_findings.map((f) => (
                <tr key={f.id} className="border-b border-line/60 last:border-0 hover:bg-elevated">
                  <td className="px-5 py-2.5"><SeverityBadge severity={f.severity} /></td>
                  <td className="max-w-xs py-2.5 pr-3"><Link to={`/app/vulnerabilities?open=${f.id}`} className="block truncate hover:text-violet-soft">{f.title}</Link><div className="text-xs text-mute">{f.project_name}</div></td>
                  <td className="pr-3"><StatusBadge status={f.status} /></td>
                  <td className="pr-3 text-xs text-mute">{f.assignee ?? 'Unassigned'}</td>
                  <td className="px-5 text-xs text-mute">{new Date(f.detected_at).toLocaleDateString()}</td>
                </tr>))}
            </tbody></table></div>
          )}
        </div>

        <Card title="Remediation progress">
          {!d || !rem ? <Skeleton className="h-40" /> : rem.total === 0 ? (
            <EmptyState icon={ClipboardList} title="No remediation tasks" text="Tasks created from vulnerabilities are tracked here (completed, pending, overdue)." />
          ) : (
            <>
              <div className="h-2.5 overflow-hidden rounded-full bg-slate-700/40"><div className="h-full rounded-full bg-ok transition-all duration-700" style={{ width: `${(rem.completed / rem.total) * 100}%` }} /></div>
              <div className="mt-4 grid grid-cols-3 gap-3 text-center">
                <div><div className="font-display text-2xl font-semibold text-ok">{rem.completed}</div><div className="text-xs text-mute">Completed</div></div>
                <div><div className="font-display text-2xl font-semibold">{rem.pending}</div><div className="text-xs text-mute">Pending</div></div>
                <div><div className={`font-display text-2xl font-semibold ${rem.overdue ? 'text-crit' : ''}`}>{rem.overdue}</div><div className="text-xs text-mute">Overdue</div></div>
              </div>
            </>
          )}
        </Card>
      </div>

      <Card title="Security activity">
        {!d ? <Skeleton className="h-32" /> : d.activity.length === 0 ? (
          <EmptyState icon={Activity} title="No activity yet" text="Scans, verified fixes and reappearing vulnerabilities show up here as they happen." />
        ) : (
          <ol className="space-y-4 border-l border-line pl-5">
            {d.activity.map((a, i) => {
              const Icon = icons[a.type]
              return (
                <li key={i} className="relative">
                  <span className="absolute -left-[31px] grid h-5 w-5 place-items-center rounded-full border border-line bg-bg2"><Icon size={11} className={iconTone[a.type]} /></span>
                  <Link to={a.link} className="text-sm hover:text-violet-soft">{a.title}<span className="text-mute"> · {a.detail}</span></Link>
                  <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500">{a.project_name}<span>·</span>{new Date(a.at).toLocaleString()}</div>
                </li>
              )
            })}
          </ol>
        )}
      </Card>
      {d && !hasScans && <p className="flex items-center gap-2 text-xs text-slate-500"><AlertTriangle size={12} /> No scans have run yet, so charts and scores are empty rather than filled with sample numbers.</p>}
    </div>
  )
}
