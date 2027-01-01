import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, FolderPlus, Info, Loader2, MinusCircle, PlayCircle, ShieldCheck, XOctagon } from 'lucide-react'
import { api, ApiError } from '../../lib/api'
import { GateCheck, GateResult, GateState } from '../../lib/types'
import { useActiveProject } from '../../lib/useActiveProject'
import ProjectSelect from '../../components/ui/ProjectSelect'
import Skeleton from '../../components/ui/Skeleton'
import EmptyState from '../../components/ui/EmptyState'
import PolicyEditor from '../../components/app/PolicyEditor'

const look: Record<GateResult, { cls: string; ring: string; Icon: typeof ShieldCheck; text: string }> = {
  PASS: { cls: 'text-ok', ring: 'border-ok/40 bg-ok/10', Icon: ShieldCheck, text: 'Ready to deploy' },
  WARNING: { cls: 'text-warn', ring: 'border-warn/40 bg-warn/10', Icon: AlertTriangle, text: 'Deploy with caution' },
  BLOCKED: { cls: 'text-crit', ring: 'border-crit/40 bg-crit/10', Icon: XOctagon, text: 'Deployment blocked' },
}
const chip = (r: GateResult) => <span className={`rounded border px-1.5 py-0.5 font-mono text-[10px] uppercase ${look[r].ring} ${look[r].cls}`}>{r}</span>

function Check({ c }: { c: GateCheck }) {
  const [open, setOpen] = useState(false)
  const icon = c.status === 'pass' ? <CheckCircle2 size={17} className="text-ok" /> : c.status === 'warn' ? <AlertTriangle size={17} className="text-warn" /> : c.status === 'block' ? <XOctagon size={17} className="text-crit" /> : <MinusCircle size={17} className="text-slate-600" />
  return (
    <div className="border-b border-line/60 last:border-0">
      <button className="flex w-full items-start gap-3 px-5 py-3 text-left" onClick={() => c.items.length && setOpen(!open)}>
        <span className="mt-0.5">{icon}</span>
        <div className="min-w-0 flex-1"><div className={`text-sm ${c.status === 'disabled' ? 'text-slate-500' : ''}`}>{c.label}</div><div className="mt-0.5 text-xs text-mute">{c.detail}</div></div>
        {c.items.length > 0 && (open ? <ChevronDown size={15} className="mt-1 text-mute" /> : <ChevronRight size={15} className="mt-1 text-mute" />)}</button>
      {open && <ul className="space-y-1 pb-3 pl-12 pr-5">{c.items.map((i) => <li key={i.id}><Link to={`/app/vulnerabilities?open=${i.id}`} className="flex justify-between gap-3 text-xs hover:text-violet-soft"><span className="truncate">{i.title}</span><span className="shrink-0 font-mono text-mute">{i.file}{i.line ? `:${i.line}` : ''}</span></Link></li>)}</ul>}
    </div>
  )
}

export default function Gate() {
  const { pid, setPid, projects, loading, project } = useActiveProject()
  const [st, setSt] = useState<GateState | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!pid) return
    try {
      const state = await api<GateState>(`/api/projects/${pid}/gate`)
      setSt(state)
      setError('')
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load the gate')
    }
  }, [pid])
  useEffect(() => { setSt(null); void load() }, [load])

  async function record() {
    setBusy(true)
    try {
      await api(`/api/projects/${pid}/gate/evaluate`, { method: 'POST' })
      await load()
    }
    catch (e) { setError(e instanceof ApiError ? e.message : 'Evaluation failed') } finally { setBusy(false) }
  }

  if (!loading && projects.length === 0) return <div><h1 className="font-display text-2xl font-semibold">Production Security Gate</h1><div className="card mt-6"><EmptyState icon={FolderPlus} title="No projects yet" text="Create a project and run a scan to evaluate its deployment readiness." action={<Link to="/app/projects" className="btn-primary">Go to projects</Link>} /></div></div>

  const cur = st?.current
  const L = cur ? look[cur.result] : null
  const issues = cur?.checks.filter((c) => c.status === 'block' || c.status === 'warn') ?? []

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div><h1 className="font-display text-2xl font-semibold">Production Security Gate</h1><p className="mt-1 text-sm text-mute">Your configured policies, enforced against real findings before anything ships.</p></div>
        <ProjectSelect projects={projects} value={pid} onChange={setPid} />
      </div>
      {project?.is_demo ? <div className="flex items-center gap-2 rounded-lg border border-warn/30 bg-warn/10 px-4 py-2.5 text-sm text-warn"><Info size={15} /> Demo data: synthetic findings.</div> : null}
      {error && <div className="flex items-start gap-2 rounded-lg border border-crit/30 bg-crit/10 p-3 text-sm text-crit"><AlertTriangle size={15} className="mt-0.5 shrink-0" />{error}</div>}
      {!st && !error && <div className="space-y-4"><Skeleton className="h-36" /><Skeleton className="h-64" /></div>}

      {st && cur && L && (
        <>
          <div className={`card flex flex-wrap items-center justify-between gap-5 border p-6 ${L.ring}`}>
            <div className="flex items-center gap-5"><L.Icon size={44} className={L.cls} />
              <div><div className={`font-display text-4xl font-semibold tracking-tight ${L.cls}`}>{cur.result}</div><div className="mt-1 text-sm text-mute">{L.text}{cur.scan_id !== null ? ` · based on scan #${cur.scan_id}` : ' · no completed scan yet'}</div></div></div>
            <div className="text-right"><div className="text-sm">{issues.length === 0 ? 'No policy violations' : `${issues.filter((c) => c.status === 'block').length} blocking · ${issues.filter((c) => c.status === 'warn').length} warning`}</div>
              <button className="btn-primary mt-3" onClick={record} disabled={busy}>{busy ? <Loader2 size={15} className="animate-spin" /> : <PlayCircle size={15} />} Evaluate &amp; record</button></div>
          </div>
          <p className="-mt-3 text-xs text-slate-500">This is a live reading. “Evaluate &amp; record” saves it to the history (and alerts you if blocked). Findings stay blocking until a re-scan verifies the fix, even if the latest scan no longer reports them.</p>

          <div className="card overflow-hidden"><h2 className="border-b border-line px-5 py-3.5 font-display text-base font-medium">Policy checks</h2>{cur.checks.map((c) => <Check key={c.policy} c={c} />)}</div>

          <div className="card p-5"><h2 className="mb-1 font-display text-base font-medium">Policies</h2><p className="mb-3 text-sm text-mute">Turn policies on or off and set their thresholds.</p>
            <PolicyEditor projectId={pid!} policies={st.policies} canEdit={st.can_edit} onSaved={load} /></div>

          <div className="card overflow-hidden"><h2 className="border-b border-line px-5 py-3.5 font-display text-base font-medium">Previous evaluations</h2>
            {st.history.length === 0 ? <EmptyState icon={ShieldCheck} title="No recorded evaluations" text="Evaluations you record, or that run from CI, appear here." /> : (
              <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-sm"><tbody>{st.history.map((h) => {
                const bad = h.checks?.filter((c) => c.status === 'block' || c.status === 'warn').length ?? 0
                return (<tr key={h.id} className="border-b border-line/60 last:border-0"><td className="px-5 py-3">{chip(h.result)}</td>
                  <td className="text-xs text-mute">{bad} issue(s)</td><td className="text-xs text-mute">{h.source === 'github_actions' ? 'GitHub Actions' : `Manual${h.by_name ? ` · ${h.by_name}` : ''}`}</td>
                  <td className="font-mono text-xs text-mute">{h.ref ? h.ref.slice(0, 10) : ''}</td><td className="px-5 text-right text-xs text-mute">{new Date(h.evaluated_at).toLocaleString()}</td></tr>)})}</tbody></table></div>)}
          </div>
        </>)}
    </div>
  )
}
