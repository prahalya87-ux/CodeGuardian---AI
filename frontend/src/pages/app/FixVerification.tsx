import { FormEvent, useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import { AlertTriangle, CheckCheck, CheckCircle2, GitBranch, Info, Loader2, UploadCloud, XCircle } from 'lucide-react'
import { api, apiUpload, ApiError } from '../../lib/api'
import { Task, toolLabel, VerificationRun } from '../../lib/types'
import { useProjects } from '../../context/ProjectContext'
import ResultBadge from '../../components/ui/ResultBadge'
import SeverityBadge from '../../components/ui/SeverityBadge'
import CodeBlock from '../../components/ui/CodeBlock'
import Skeleton from '../../components/ui/Skeleton'
import EmptyState from '../../components/ui/EmptyState'

function RunDetail({ id }: { id: number }) {
  const [run, setRun] = useState<VerificationRun | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let stop = false; let timer: ReturnType<typeof setTimeout>
    setRun(null); setError('')
    const tick = async () => {
      try {
        const r = await api<{ verification: VerificationRun }>(`/api/verifications/${id}`)
        if (stop) return
        setRun(r.verification)
        if (r.verification.result === 'pending') timer = setTimeout(tick, 1500)
      } catch (e) { if (!stop) setError(e instanceof ApiError ? e.message : 'Could not load this verification') }
    }
    tick()
    return () => { stop = true; clearTimeout(timer) }
  }, [id])

  if (error) return <div className="card"><EmptyState icon={AlertTriangle} title="Unavailable" text={error} /></div>
  if (!run) return <Skeleton className="h-64" />
  const c = run.comparison

  return (
    <div className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
        <div className="min-w-0"><div className="mb-1.5 flex items-center gap-2"><ResultBadge result={run.result} /><SeverityBadge severity={run.severity} /></div>
          <h2 className="font-display text-lg font-semibold">{run.title}</h2></div>
        {run.rescan_id && <Link to={`/app/scans/${run.rescan_id}`} className="btn-ghost py-2 text-xs">Verification scan #{run.rescan_id}</Link>}
      </div>

      {run.result === 'pending' && (
        <div className="border-b border-line p-5">
          <div className="mb-2 flex justify-between text-sm"><span>{run.current_step ?? 'Queued'}</span><span className="font-mono text-cyan">{run.progress ?? 0}%</span></div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-700/40"><motion.div className="h-full rounded-full bg-gradient-to-r from-violet to-cyan" animate={{ width: `${run.progress ?? 0}%` }} /></div>
          <p className="mt-2 text-xs text-mute">Re-running the scanners on the submitted code. The result depends only on what they find.</p>
        </div>)}

      {run.result !== 'pending' && run.reason && (
        <div className={`flex items-start gap-3 border-b border-line p-5 text-sm ${run.result === 'verified_fixed' ? 'text-ok' : run.result === 'failed' ? 'text-crit' : 'text-warn'}`}>
          {run.result === 'verified_fixed' ? <CheckCircle2 size={18} className="mt-0.5 shrink-0" /> : run.result === 'failed' ? <XCircle size={18} className="mt-0.5 shrink-0" /> : <AlertTriangle size={18} className="mt-0.5 shrink-0" />}
          <div>{run.reason}{run.result === 'inconclusive' && <div className="mt-1 text-xs opacity-80">Nothing was marked fixed. Resubmit once the problem above is resolved.</div>}</div></div>)}

      {c && (
        <div className="grid gap-px bg-line md:grid-cols-2">
          <div className="bg-card p-5">
            <div className="mb-3 font-mono text-[11px] uppercase tracking-wider text-mute">Before</div>
            <div className="font-mono text-xs text-mute">{c.original.file}{c.original.line ? `:${c.original.line}` : ''}</div>
            <div className="mt-1 text-sm">{c.original.title}</div>
            {c.original.snippet && <div className="mt-3"><CodeBlock code={c.original.snippet} label="flagged code at detection" /></div>}
            <dl className="mt-4 space-y-1.5 text-sm"><div className="flex justify-between"><dt className="text-mute">Findings in this file</dt><dd className="font-mono">{c.file_findings_before}</dd></div>
              <div className="flex justify-between"><dt className="text-mute">Original finding</dt><dd className="font-mono text-crit">detected</dd></div></dl>
          </div>
          <div className="bg-card p-5">
            <div className="mb-3 font-mono text-[11px] uppercase tracking-wider text-mute">After (scan #{c.scan.id})</div>
            <dl className="space-y-1.5 text-sm">
              <div className="flex justify-between"><dt className="text-mute">Scanner ({toolLabel(c.tool)})</dt><dd className={`font-mono ${c.tool_state === 'ok' ? 'text-ok' : 'text-warn'}`}>{c.tool_state === 'ok' ? 'executed' : c.tool_state}</dd></div>
              <div className="flex justify-between"><dt className="text-mute">Affected file present</dt><dd className="font-mono">{c.file_present ? 'yes' : 'no'}</dd></div>
              <div className="flex justify-between"><dt className="text-mute">Original finding</dt>
                <dd className={`font-mono ${c.still_present === null ? 'text-warn' : c.still_present ? 'text-crit' : 'text-ok'}`}>{c.still_present === null ? 'could not be checked' : c.still_present ? 'still detected' : 'not detected'}</dd></div>
              <div className="flex justify-between"><dt className="text-mute">Findings in this file</dt><dd className="font-mono">{c.file_findings_after}</dd></div>
              <div className="flex justify-between"><dt className="text-mute">Total findings in submission</dt><dd className="font-mono">{c.scan.total_findings}</dd></div>
            </dl>
            {c.tool_state !== 'ok' && <p className="mt-3 text-xs text-warn">{c.tool_message}</p>}
            {c.remaining.length > 0 && <div className="mt-3 rounded-lg border border-crit/30 bg-crit/10 p-3 text-xs text-crit">Still detected: {c.remaining.map((r) => `${r.title}${r.line ? ` (line ${r.line})` : ''}`).join('; ')}</div>}
          </div>
        </div>)}

      {c && c.new_count > 0 && (
        <div className="border-t border-line p-5">
          <div className="mb-2 flex items-center gap-2 text-sm font-medium text-warn"><AlertTriangle size={15} /> {c.new_count} new issue(s) detected in the submitted code</div>
          <ul className="space-y-1.5">{c.new_findings.map((n, i) => (
            <li key={i} className="flex items-center gap-2 text-sm"><SeverityBadge severity={n.severity} /><span className="truncate">{n.title}</span><span className="ml-auto shrink-0 font-mono text-xs text-mute">{n.file}{n.line ? `:${n.line}` : ''}</span></li>))}</ul>
          <p className="mt-2 text-xs text-slate-500">These were never seen in this project before and were saved as new findings. They do not change the result for the original issue.</p>
        </div>)}

      <div className="flex items-start gap-1.5 border-t border-line px-5 py-3 text-[11px] text-slate-500"><Info size={12} className="mt-0.5 shrink-0" />
        Verification scans are recorded in scan history but are not counted in security debt trends, because a submission may not be the whole project.</div>
    </div>
  )
}

export default function FixVerification() {
  const { selectedId, projects } = useProjects()
  const [params, setParams] = useSearchParams()
  const [tasks, setTasks] = useState<Task[] | null>(null)
  const [runs, setRuns] = useState<VerificationRun[] | null>(null)
  const [taskId, setTaskId] = useState(params.get('task') ?? '')
  const [source, setSource] = useState<'zip' | 'github'>('zip')
  const [file, setFile] = useState<File | null>(null)
  const [commit, setCommit] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const selectedRun = params.get('run') ? Number(params.get('run')) : null

  const load = useCallback(() => {
    const q = selectedId ? `?project_id=${selectedId}` : ''
    setLoadError('')
    Promise.all([
      api<{ tasks: Task[] }>(`/api/tasks${q}`),
      api<{ verifications: VerificationRun[] }>(`/api/verifications${q}`),
    ]).then(([taskResponse, verificationResponse]) => {
      setTasks(taskResponse.tasks.filter((t) => t.board_status === 'in_progress' || t.board_status === 'review'))
      setRuns(verificationResponse.verifications)
    }).catch((e) => {
      setTasks(null)
      setRuns(null)
      setLoadError(e instanceof ApiError ? e.message : 'Could not load fix verification data')
    })
  }, [selectedId])
  useEffect(() => { load() }, [load])
  useEffect(() => { if (runs?.some((r) => r.result === 'pending')) { const t = setInterval(load, 3000); return () => clearInterval(t) } }, [runs, load])

  const task = tasks?.find((t) => String(t.id) === taskId)
  const project = projects.find((p) => p.id === task?.project_id)

  async function submit(e: FormEvent) {
    e.preventDefault(); setError('')
    if (!task) return setError('Choose the task this fix is for.')
    const form = new FormData()
    form.append('source', source); form.append('note', note)
    if (source === 'zip') {
      if (!file) return setError('Choose the updated project as a .zip file.')
      if (file.size > 300 * 1024 * 1024) return setError('The archive is larger than the 300 MB upload limit.')
      form.append('file', file)
    } else {
      if (commit && !/^[0-9a-fA-F]{40}$/.test(commit)) return setError('Enter the full 40-character commit SHA, or leave it empty for the latest default branch.')
      form.append('commit', commit)
    }
    setBusy(true)
    try {
      const r = await apiUpload<{ verification: VerificationRun }>(`/api/tasks/${task.id}/verify`, form)
      setFile(null); setNote(''); setCommit(''); load()
      setParams({ run: String(r.verification.id) }, { replace: true })
    } catch (err) { setError(err instanceof ApiError ? err.message : 'Could not submit the fix') }
    finally { setBusy(false) }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold">Fix Verification</h1>
        <p className="mt-1 text-sm text-mute">A fix counts only when a re-scan confirms it. Clicking a button never marks anything fixed.</p>
      </div>

      <form onSubmit={submit} className="card p-5">
        <h2 className="mb-4 font-display text-base font-medium">Submit a fix</h2>
        {error && <div className="mb-4 flex items-start gap-2 rounded-lg border border-crit/30 bg-crit/10 p-3 text-sm text-crit"><AlertTriangle size={15} className="mt-0.5 shrink-0" />{error}</div>}
        {loadError && <div role="alert" className="mb-4 text-sm text-crit">{loadError}</div>}
        {tasks === null ? <Skeleton className="h-20" />
        : tasks.length === 0 ? <p className="text-sm text-mute">No tasks are In Progress or in Review. Create a task from a vulnerability and move it to In Progress first. <Link to="/app/tasks" className="text-violet-soft hover:underline">Open the board</Link></p> : (
          <div className="space-y-4">
            <div><label className="mb-1.5 block text-sm text-mute" htmlFor="vt">Task</label>
              <select id="vt" className="input" value={taskId} onChange={(e) => setTaskId(e.target.value)}><option value="">Select the task you fixed…</option>
                {tasks.map((t) => <option key={t.id} value={t.id}>[{t.severity}] {t.title} — {t.file_path}</option>)}</select></div>
            <div className="flex gap-2">
              {(['zip', 'github'] as const).map((s) => (
                <button type="button" key={s} onClick={() => setSource(s)} className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm transition ${source === s ? 'border-violet bg-violet/15' : 'border-line text-mute hover:border-slate-500/50'}`}>
                  {s === 'zip' ? <UploadCloud size={15} /> : <GitBranch size={15} />}{s === 'zip' ? 'Upload updated ZIP' : 'GitHub repository'}</button>))}
            </div>
            {source === 'zip' ? (
              <div><div onClick={() => input.current?.click()} className="cursor-pointer rounded-lg border border-dashed border-line px-4 py-6 text-center text-sm hover:border-violet/50">
                {file ? <span className="font-mono">{file.name}</span> : <span className="text-mute">Click to choose the <span className="font-mono">.zip</span> of the updated project</span>}
                <input ref={input} type="file" accept=".zip" hidden onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></div>
                <p className="mt-1.5 text-xs text-slate-500">Submit the whole project, not just the changed file, so the fix is checked in context.</p></div>
            ) : (
              <div><p className="mb-2 font-mono text-xs text-mute">{project?.repo_url ? project.repo_url.replace('https://github.com/', '') : 'Select a task whose project has a GitHub URL'}</p>
                <input className="input font-mono text-xs" placeholder="Commit SHA (optional, full 40 characters). Empty = latest default branch." value={commit} onChange={(e) => setCommit(e.target.value)} /></div>)}
            <div><label className="mb-1.5 block text-sm text-mute" htmlFor="vn">What did you change? <span className="text-slate-500">(optional, kept in Security Memory if verified)</span></label>
              <textarea id="vn" rows={2} maxLength={1000} className="input resize-none" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Replaced string concatenation with a parameterised query" /></div>
            <button className="btn-primary" disabled={busy}>{busy ? <Loader2 size={15} className="animate-spin" /> : <CheckCheck size={15} />} Submit for verification</button>
          </div>)}
      </form>

      {selectedRun && <RunDetail id={selectedRun} />}

      <div className="card overflow-hidden">
        <h2 className="border-b border-line px-5 py-3.5 font-display text-base font-medium">Verification history</h2>
        {runs === null && loadError ? <div role="alert" className="p-5 text-sm text-crit">{loadError}</div>
        : runs === null ? <div className="space-y-2 p-5">{[0, 1].map((i) => <Skeleton key={i} className="h-10" />)}</div>
        : runs.length === 0 ? <EmptyState icon={CheckCheck} title="No verifications yet" text="Submitted fixes and their re-scan results are listed here." /> : (
          <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-sm"><tbody>
            {runs.map((r) => (
              <tr key={r.id} onClick={() => setParams({ run: String(r.id) }, { replace: true })} className={`cursor-pointer border-b border-line/60 last:border-0 hover:bg-elevated ${selectedRun === r.id ? 'bg-elevated' : ''}`}>
                <td className="px-5 py-3"><ResultBadge result={r.result} /></td>
                <td className="max-w-sm py-3 pr-4"><div className="truncate">{r.title}</div><div className="truncate font-mono text-xs text-mute">{r.file_path}</div></td>
                <td className="pr-4 text-xs text-mute">{r.project_name}</td>
                <td className="pr-4 text-xs text-mute">{r.submitted_by_name}</td>
                <td className="px-5 text-xs text-mute">{new Date(r.created_at).toLocaleString()}</td></tr>))}
          </tbody></table></div>)}
      </div>
    </div>
  )
}
