import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Area, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AlertTriangle, BarChart3, FlaskConical, FolderPlus, Trophy } from 'lucide-react'
import { api, ApiError } from '../../lib/api'
import { SimFinding, SimInput } from '../../lib/types'
import { useActiveProject } from '../../lib/useActiveProject'
import { tooltipStyle } from '../../lib/chart'
import ProjectSelect from '../../components/ui/ProjectSelect'
import Skeleton from '../../components/ui/Skeleton'
import EmptyState from '../../components/ui/EmptyState'

type Strategy = 'debt' | 'oldest' | 'recurring' | 'hotspot'
const STRATEGIES: { key: Strategy; label: string; hint: string }[] = [
  { key: 'debt', label: 'Highest debt first', hint: 'Fix the findings that add the most debt' },
  { key: 'oldest', label: 'Oldest first', hint: 'Clear the longest-standing findings' },
  { key: 'recurring', label: 'Recurring first', hint: 'Start with issues that keep coming back' },
  { key: 'hotspot', label: 'Hotspot files first', hint: 'Fix the files with the most findings' },
]

function pick(findings: SimFinding[], sev: 'critical' | 'high', n: number, s: Strategy, fileCount: Record<string, number>) {
  const pool = findings.filter((f) => f.severity === sev)
  const key = (f: SimFinding) => s === 'debt' ? [f.debt] : s === 'oldest' ? [f.age_days, f.debt] : s === 'recurring' ? [f.recurrence, f.debt] : [fileCount[f.file], f.debt]
  return [...pool].sort((a, b) => { const x = key(a), y = key(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return y[i] - x[i]; return 0 }).slice(0, n)
}

export default function Simulator() {
  const { pid, setPid, projects, loading, project } = useActiveProject()
  const [data, setData] = useState<SimInput | null>(null)
  const [error, setError] = useState('')
  const [crit, setCrit] = useState(0)
  const [high, setHigh] = useState(0)
  const [strategy, setStrategy] = useState<Strategy>('debt')
  const [hCrit, setHCrit] = useState(8)
  const [hHigh, setHHigh] = useState(4)
  const [capacity, setCapacity] = useState(20)

  useEffect(() => {
    if (!pid) return
    setData(null)
    setError('')
    api<SimInput>(`/api/projects/${pid}/simulator`).then((d) => {
      setData(d)
      const f = d.findings ?? []
      setCrit(Math.min(f.filter((x) => x.severity === 'critical').length, 2)); setHigh(Math.min(f.filter((x) => x.severity === 'high').length, 2))
    }).catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load simulator data'))
  }, [pid])

  const findings = data?.findings ?? []
  const nCrit = findings.filter((f) => f.severity === 'critical').length
  const nHigh = findings.filter((f) => f.severity === 'high').length
  const fileCount = useMemo(() => findings.reduce<Record<string, number>>((a, f) => ({ ...a, [f.file]: (a[f.file] ?? 0) + 1 }), {}), [findings])
  const current = data?.current_debt ?? 0

  const run = (s: Strategy) => {
    const chosen = [...pick(findings, 'critical', crit, s, fileCount), ...pick(findings, 'high', high, s, fileCount)]
    const removed = chosen.reduce((a, f) => a + f.debt, 0)
    const hours = crit * hCrit + high * hHigh
    return { chosen, removed: Math.round(removed * 10) / 10, projected: Math.round((current - removed) * 10) / 10, hours }
  }
  const sim = run(strategy)
  const comparison = STRATEGIES.map((s) => ({ ...s, ...run(s.key) }))
  const best = Math.max(...comparison.map((c) => c.removed))

  // burn-down: fixes are done in order (criticals first), at `capacity` hours per week
  const burn = useMemo(() => {
    const seq = [...sim.chosen.filter((f) => f.severity === 'critical').map((f) => ({ f, h: hCrit })), ...sim.chosen.filter((f) => f.severity === 'high').map((f) => ({ f, h: hHigh }))]
    const weeks = Math.max(1, Math.ceil(sim.hours / Math.max(capacity, 1)))
    return Array.from({ length: weeks + 1 }, (_, w) => {
      let used = 0, done = 0
      for (const x of seq) { used += x.h; if (used <= w * capacity) done += x.f.debt }
      return { week: `Week ${w}`, simulated: Math.round((current - done) * 10) / 10, baseline: current }
    })
  }, [sim, capacity, hCrit, hHigh, current])

  if (!loading && projects.length === 0) return <div><h1 className="font-display text-2xl font-semibold">Risk Simulator</h1><div className="card mt-6"><EmptyState icon={FolderPlus} title="No projects yet" text="The simulator works on a project's scanned findings." action={<Link to="/app/projects" className="btn-primary">Go to projects</Link>} /></div></div>

  const slider = 'w-full accent-violet'
  const pct = current ? Math.round((sim.removed / current) * 100) : 0
  const total = findings.length

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div><h1 className="font-display text-2xl font-semibold">Security Debt Impact Simulator</h1>
          <p className="mt-1 text-sm text-mute">Try remediation strategies on your real findings and see the projected effect on debt.</p></div>
        <ProjectSelect projects={projects} value={pid} onChange={setPid} />
      </div>

      <div className="mb-5 flex items-center gap-2 rounded-lg border border-cyan/30 bg-cyan/10 px-4 py-2.5 text-sm text-cyan"><FlaskConical size={15} className="shrink-0" />
        Simulation: projected values below are estimates from the sliders. Only “Current debt” is a measured value from your latest scan.</div>
      {project?.is_demo ? <div className="mb-5 flex items-center gap-2 rounded-lg border border-warn/30 bg-warn/10 px-4 py-2.5 text-sm text-warn"><AlertTriangle size={15} /> Demo data: synthetic findings.</div> : null}

      {error ? <div role="alert" className="rounded-lg border border-crit/30 bg-crit/10 p-3 text-sm text-crit">{error}</div>
      : !data ? <div className="grid gap-4 lg:grid-cols-[1fr_1.6fr]"><Skeleton className="h-96" /><Skeleton className="h-96" /></div>
      : !data.has_data ? <div className="card"><EmptyState icon={BarChart3} title="No completed scans yet" text="Run a scan so the simulator has real findings to work with." action={<Link to={`/app/projects/${pid}`} className="btn-primary">Open project</Link>} /></div>
      : total === 0 ? <div className="card"><EmptyState icon={Trophy} title="Nothing to remediate" text="The latest scan has no unresolved findings." /></div> : (
        <div className="grid gap-6 lg:grid-cols-[1fr_1.6fr]">
          <div className="card space-y-5 p-5">
            <h2 className="font-display text-base font-medium">Scenario</h2>
            <div><div className="mb-1 flex justify-between text-sm"><label htmlFor="sc">Critical to resolve</label><span className="font-mono">{crit} / {nCrit}</span></div>
              <input id="sc" type="range" min={0} max={nCrit} value={crit} onChange={(e) => setCrit(Number(e.target.value))} className={slider} disabled={nCrit === 0} /></div>
            <div><div className="mb-1 flex justify-between text-sm"><label htmlFor="sh">High to resolve</label><span className="font-mono">{high} / {nHigh}</span></div>
              <input id="sh" type="range" min={0} max={nHigh} value={high} onChange={(e) => setHigh(Number(e.target.value))} className={slider} disabled={nHigh === 0} /></div>
            <div><label className="mb-1.5 block text-sm" htmlFor="st">Remediation priority</label>
              <select id="st" className="input py-2 text-sm" value={strategy} onChange={(e) => setStrategy(e.target.value as Strategy)}>{STRATEGIES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select>
              <p className="mt-1 text-xs text-slate-500">{STRATEGIES.find((s) => s.key === strategy)?.hint}</p></div>
            <div className="border-t border-line pt-4"><div className="mb-3 text-sm font-medium">Estimated effort</div>
              <div className="grid grid-cols-3 gap-3 text-xs">
                {[['Hours / critical', hCrit, setHCrit], ['Hours / high', hHigh, setHHigh], ['Team hours / week', capacity, setCapacity]].map(([l, v, set]) => (
                  <label key={l as string} className="text-mute">{l as string}<input type="number" min={1} max={500} value={v as number} onChange={(e) => (set as (n: number) => void)(Math.max(1, Number(e.target.value) || 1))} className="input mt-1 py-1.5 text-center text-sm" /></label>))}
              </div></div>
          </div>

          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="card p-5"><div className="text-sm text-mute">Current debt</div><div className="mt-2 font-display text-3xl font-semibold">{current}</div><div className="mt-1 font-mono text-[10px] uppercase text-ok">measured</div></div>
              <div className="card border-cyan/30 p-5"><div className="text-sm text-mute">Projected debt</div><div className="mt-2 font-display text-3xl font-semibold text-cyan">{sim.projected}</div><div className="mt-1 font-mono text-[10px] uppercase text-cyan">simulated</div></div>
              <div className="card border-cyan/30 p-5"><div className="text-sm text-mute">Debt removed</div><div className="mt-2 font-display text-3xl font-semibold text-cyan">{pct}%</div><div className="mt-1 font-mono text-[10px] uppercase text-cyan">simulated</div></div>
            </div>
            <div className="grid gap-4 sm:grid-cols-3 text-sm">
              <div className="card p-4"><div className="text-mute">Fixes planned</div><div className="mt-1 font-display text-xl">{crit + high} of {total}</div></div>
              <div className="card p-4"><div className="text-mute">Remaining unresolved</div><div className="mt-1 font-display text-xl">{total - crit - high}</div></div>
              <div className="card p-4"><div className="text-mute">Estimated effort</div><div className="mt-1 font-display text-xl">{sim.hours}h <span className="text-xs text-mute">≈ {Math.max(0, Math.ceil(sim.hours / capacity))} wk</span></div></div>
            </div>
            <div className="card p-5"><div className="mb-2 text-sm text-mute">Projected burn-down <span className="text-slate-500">(simulated)</span></div>
              <div className="h-56"><ResponsiveContainer width="100%" height="100%"><ComposedChart data={burn}>
                <CartesianGrid stroke="rgba(148,163,184,0.1)" vertical={false} /><XAxis dataKey="week" stroke="#475569" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke="#475569" fontSize={11} tickLine={false} axisLine={false} width={40} domain={[0, 'auto']} /><Tooltip contentStyle={tooltipStyle} /><Legend wrapperStyle={{ fontSize: 11 }} />
                <Area dataKey="simulated" name="Simulated debt" stroke="#6DD7B0" strokeDasharray="6 4" strokeWidth={2} fill="#6DD7B0" fillOpacity={0.12} />
                <Line dataKey="baseline" name="No action (measured today)" stroke="#F28C45" strokeWidth={2} dot={false} />
              </ComposedChart></ResponsiveContainer></div></div>
          </div>

          <div className="lg:col-span-2">
            <h2 className="mb-3 font-display text-base font-medium">Strategy comparison <span className="text-sm font-normal text-mute">for {crit} critical + {high} high fixes</span></h2>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {comparison.map((c) => (
                <button key={c.key} onClick={() => setStrategy(c.key)} className={`card card-hover p-4 text-left ${strategy === c.key ? 'border-cyan/50' : ''}`}>
                  <div className="flex items-center justify-between text-sm font-medium">{c.label}{c.removed === best && best > 0 && <Trophy size={14} className="text-warn" />}</div>
                  <div className="mt-3 font-display text-2xl font-semibold text-cyan">{c.projected}</div>
                  <div className="text-xs text-mute">projected debt · removes {c.removed}</div></button>))}
            </div>
            <p className="mt-3 text-xs text-slate-500">Strategies differ only in which findings of each severity are fixed first. Debt per finding comes from the debt formula (age, exposure, recurrence). Real outcomes depend on verified fixes.</p>
          </div>
        </div>)}
    </div>
  )
}
