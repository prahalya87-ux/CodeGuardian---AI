import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AlertTriangle, Download, FileSpreadsheet, FileText, FolderPlus, Info, Loader2 } from 'lucide-react'
import { api, ApiError } from '../../lib/api'
import { download } from '../../lib/download'
import { ReportData } from '../../lib/types'
import { useActiveProject } from '../../lib/useActiveProject'
import { sevColors, tooltipStyle } from '../../lib/chart'
import ProjectSelect from '../../components/ui/ProjectSelect'
import Skeleton from '../../components/ui/Skeleton'
import EmptyState from '../../components/ui/EmptyState'

const CSVS = [['vulnerabilities', 'Vulnerabilities'], ['tasks', 'Remediation tasks'], ['debt_history', 'Debt history'], ['gate_history', 'Gate history']]

export default function Reports() {
  const { pid, setPid, projects, loading } = useActiveProject()
  const [r, setR] = useState<ReportData | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')

  useEffect(() => {
    if (!pid) return
    setR(null); setError('')
    api<{ report: ReportData }>(`/api/projects/${pid}/report`).then((x) => setR(x.report)).catch((e) => setError(e instanceof ApiError ? e.message : 'Could not build the report'))
  }, [pid])

  async function get(kind: string, path: string, name: string) {
    setBusy(kind); setError('')
    try { await download(path, name) } catch (e) { setError(e instanceof Error ? e.message : 'Download failed') } finally { setBusy('') }
  }

  if (!loading && projects.length === 0) return <div><h1 className="font-display text-2xl font-semibold">Reports</h1><div className="card mt-6"><EmptyState icon={FolderPlus} title="No projects yet" text="Reports are generated from a project's real scan and remediation data." action={<Link to="/app/projects" className="btn-primary">Go to projects</Link>} /></div></div>

  const sevTotal = r ? Object.values(r.severity).reduce((a, b) => a + b, 0) : 0
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div><h1 className="font-display text-2xl font-semibold">Reports &amp; Analytics</h1><p className="mt-1 text-sm text-mute">Security posture, debt, remediation and gate history for one project.</p></div>
        <ProjectSelect projects={projects} value={pid} onChange={setPid} />
      </div>
      {error && <div className="flex items-start gap-2 rounded-lg border border-crit/30 bg-crit/10 p-3 text-sm text-crit"><AlertTriangle size={15} className="mt-0.5 shrink-0" />{error}</div>}
      {r?.project.is_demo && <div className="flex items-center gap-2 rounded-lg border border-warn/30 bg-warn/10 px-4 py-2.5 text-sm text-warn"><Info size={15} /> Demo data: exports are marked as synthetic.</div>}

      <div className="card flex flex-wrap items-center gap-3 p-5">
        <button className="btn-primary" disabled={!r || !!busy} onClick={() => get('pdf', `/api/projects/${pid}/report.pdf`, 'security-report.pdf')}>
          {busy === 'pdf' ? <Loader2 size={15} className="animate-spin" /> : <FileText size={15} />} Download PDF report</button>
        <span className="mx-1 hidden h-6 w-px bg-line sm:block" />
        <span className="text-sm text-mute">CSV:</span>
        {CSVS.map(([k, l]) => (
          <button key={k} className="btn-ghost py-2 text-xs" disabled={!r || !!busy} onClick={() => get(k, `/api/projects/${pid}/report.csv?type=${k}`, `${k}.csv`)}>
            {busy === k ? <Loader2 size={13} className="animate-spin" /> : <FileSpreadsheet size={13} />} {l}</button>))}
      </div>

      {!r && !error && <div className="space-y-4"><Skeleton className="h-32" /><Skeleton className="h-64" /></div>}
      {r && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[['Security score', r.posture.score ?? '—'], ['Security debt', r.posture.debt ?? '—'], ['Scans analysed', r.posture.scans], ['Trend estimate', r.posture.direction ?? 'not enough history']].map(([l, v]) => (
              <div key={l as string} className="card p-5"><div className="text-sm text-mute">{l}</div><div className="mt-2 font-display text-2xl font-semibold capitalize">{v}</div></div>))}
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="card p-5"><h2 className="mb-4 text-sm text-mute">Vulnerability distribution (unresolved)</h2>
              {sevTotal === 0 ? <p className="text-sm text-mute">No unresolved findings.</p> : <div className="space-y-3">{(['critical', 'high', 'medium', 'low'] as const).map((s) => (
                <div key={s}><div className="mb-1 flex justify-between text-xs"><span className="capitalize text-mute">{s}</span><span className="font-mono">{r.severity[s]}</span></div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-700/40"><div className="h-full rounded-full" style={{ width: `${(r.severity[s] / sevTotal) * 100}%`, background: sevColors[s] }} /></div></div>))}</div>}</div>
            <div className="card p-5"><h2 className="mb-2 text-sm text-mute">Security debt trend</h2>
              {r.debt_history.length < 2 ? <p className="text-sm text-mute">At least two completed scans are needed for a trend.</p> : (
                <div className="h-40"><ResponsiveContainer width="100%" height="100%"><AreaChart data={r.debt_history.map((h) => ({ n: `#${h.scan_id}`, debt: h.debt }))}>
                  <defs><linearGradient id="rp" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#8B5CF6" stopOpacity={0.4} /><stop offset="100%" stopColor="#8B5CF6" stopOpacity={0} /></linearGradient></defs>
                  <XAxis dataKey="n" stroke="#475569" fontSize={11} tickLine={false} axisLine={false} /><YAxis stroke="#475569" fontSize={11} tickLine={false} axisLine={false} width={34} /><Tooltip contentStyle={tooltipStyle} />
                  <Area dataKey="debt" stroke="#8B5CF6" strokeWidth={2} fill="url(#rp)" /></AreaChart></ResponsiveContainer></div>)}</div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {[['Tasks', r.remediation.tasks_total], ['Completed', r.remediation.completed], ['Pending', r.remediation.pending], ['Overdue', r.remediation.overdue],
              ['Avg. time to fix', r.remediation.avg_fix_days === null ? '—' : `${r.remediation.avg_fix_days}d`]].map(([l, v]) => (
              <div key={l as string} className="card p-4"><div className="text-xs text-mute">{l}</div><div className="mt-1 font-display text-2xl font-semibold">{v}</div></div>))}
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="card overflow-hidden"><h2 className="border-b border-line px-5 py-3.5 font-display text-base font-medium">Developer task status</h2>
              {r.developers.length === 0 ? <p className="p-5 text-sm text-mute">No remediation tasks yet.</p> : <table className="w-full text-sm"><thead className="text-left text-xs uppercase text-mute"><tr className="border-b border-line"><th className="px-5 py-2 font-medium">Developer</th><th className="font-medium">Open</th><th className="font-medium">Active</th><th className="font-medium">Review</th><th className="font-medium">Done</th><th className="px-5 font-medium">Late</th></tr></thead>
                <tbody>{r.developers.map((d) => <tr key={d.name} className="border-b border-line/60 last:border-0"><td className="px-5 py-2">{d.name}</td><td>{d.open_c}</td><td>{d.in_progress}</td><td>{d.review}</td><td className="text-ok">{d.verified}</td><td className={`px-5 ${d.overdue ? 'text-crit' : ''}`}>{d.overdue}</td></tr>)}</tbody></table>}</div>
            <div className="card overflow-hidden"><h2 className="border-b border-line px-5 py-3.5 font-display text-base font-medium">Production gate history</h2>
              {r.gate_history.length === 0 ? <p className="p-5 text-sm text-mute">The gate has not been evaluated yet.</p> : <table className="w-full text-sm"><tbody>{r.gate_history.map((g, i) => (
                <tr key={i} className="border-b border-line/60 last:border-0"><td className={`px-5 py-2 font-mono text-xs ${g.result === 'PASS' ? 'text-ok' : g.result === 'WARNING' ? 'text-warn' : 'text-crit'}`}>{g.result}</td><td className="text-xs text-mute">{g.issues} issue(s)</td><td className="text-xs text-mute">{g.source === 'github_actions' ? 'GitHub Actions' : 'Manual'}</td><td className="px-5 text-right text-xs text-mute">{new Date(g.at).toLocaleString()}</td></tr>))}</tbody></table>}</div>
          </div>

          <div className="card overflow-hidden"><h2 className="border-b border-line px-5 py-3.5 font-display text-base font-medium">Recurring issues</h2>
            {r.recurring.length === 0 ? <p className="p-5 text-sm text-mute">No repeated or returning patterns.</p> : <table className="w-full text-sm"><tbody>{r.recurring.map((x) => (
              <tr key={x.pattern} className="border-b border-line/60 last:border-0"><td className="px-5 py-2.5"><div>{x.title}</div><div className="font-mono text-xs text-mute">{x.pattern}</div></td><td className="text-xs text-mute">{x.occurrences} open</td><td className="px-5 text-right text-xs text-violet-soft">{x.returns} returned after fix</td></tr>))}</tbody></table>}</div>
          <p className="flex items-center gap-1.5 text-xs text-slate-500"><Download size={12} /> Generated {new Date(r.generated_at).toLocaleString()} from stored project data.</p>
        </>)}
    </div>
  )
}
