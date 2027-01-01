import { DragEvent, useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CalendarClock, ClipboardList, Lock, MessageSquare, X } from 'lucide-react'
import { api, ApiError } from '../../lib/api'
import { BoardStatus, Severity, Task } from '../../lib/types'
import { useProjects } from '../../context/ProjectContext'
import SeverityBadge from '../../components/ui/SeverityBadge'
import ResultBadge from '../../components/ui/ResultBadge'
import Skeleton from '../../components/ui/Skeleton'
import EmptyState from '../../components/ui/EmptyState'
import TaskDrawer from '../../components/app/TaskDrawer'

const COLUMNS: { key: BoardStatus; label: string; hint: string }[] = [
  { key: 'open', label: 'Open', hint: 'Not started' },
  { key: 'in_progress', label: 'In Progress', hint: 'Being fixed' },
  { key: 'review', label: 'Review', hint: 'Awaiting verification' },
  { key: 'verified', label: 'Verified', hint: 'Confirmed by re-scan' },
]
const prioTone: Record<string, string> = { urgent: 'text-crit', high: 'text-warn', medium: 'text-cyan', low: 'text-mute' }
const initials = (n: string | null) => (n ? n.split(' ').map((s) => s[0]).slice(0, 2).join('').toUpperCase() : '?')

export default function Tasks() {
  const { selectedId, projects } = useProjects()
  const [params, setParams] = useSearchParams()
  const openId = params.get('task') ? Number(params.get('task')) : null
  const [tasks, setTasks] = useState<Task[] | null>(null)
  const [loadError, setLoadError] = useState('')
  const [assignee, setAssignee] = useState('')
  const [severity, setSeverity] = useState('')
  const [dragId, setDragId] = useState<number | null>(null)
  const [over, setOver] = useState<BoardStatus | null>(null)
  const [notice, setNotice] = useState<{ text: string; tone: 'warn' | 'info' } | null>(null)

  const load = useCallback(() => {
    const p = new URLSearchParams()
    if (selectedId) p.set('project_id', String(selectedId))
    if (assignee === 'me') p.set('assignee', 'me'); else if (assignee) p.set('assignee_id', assignee)
    if (severity) p.set('severity', severity)
    api<{ tasks: Task[] }>(`/api/tasks?${p}`)
      .then((r) => { setTasks(r.tasks); setLoadError('') })
      .catch((e) => { setTasks(null); setLoadError(e instanceof ApiError ? e.message : 'Could not load remediation tasks') })
  }, [selectedId, assignee, severity])
  useEffect(() => { setTasks(null); setLoadError(''); load() }, [load])

  const people = useMemo(() => {
    const m = new Map<number, string>()
    tasks?.forEach((t) => t.assignee_id && t.assignee_name && m.set(t.assignee_id, t.assignee_name))
    return [...m.entries()]
  }, [tasks])

  const setOpen = (id: number | null) => {
    const n = new URLSearchParams(params)
    id ? n.set('task', String(id)) : n.delete('task')
    setParams(n, { replace: true })
  }

  async function drop(e: DragEvent, col: BoardStatus) {
    e.preventDefault(); setOver(null)
    const t = tasks?.find((x) => x.id === dragId); setDragId(null)
    if (!t || t.board_status === col) return
    if (t.board_status === 'verified') return setNotice({ text: 'Verified tasks are locked.', tone: 'warn' })
    if (col === 'verified') return setNotice({ text: 'A task becomes Verified only when a re-scan confirms the fix. Submit the fix in Fix Verification.', tone: 'warn' })
    const prev = tasks
    setTasks((cur) => cur!.map((x) => (x.id === t.id ? { ...x, board_status: col } : x)))
    try {
      await api(`/api/tasks/${t.id}`, { method: 'PATCH', body: JSON.stringify({ board_status: col }) })
      setNotice(col === 'review' ? { text: 'Marked as awaiting verification. Submit the fix in Fix Verification to confirm it.', tone: 'info' } : null)
      load()
    } catch (err) {
      setTasks(prev); setNotice({ text: err instanceof ApiError ? err.message : 'Could not move the task', tone: 'warn' })
    }
  }

  const current = projects.find((p) => p.id === selectedId)
  const select = 'input w-auto py-2 pr-8 text-xs'

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold">Remediation Tasks</h1>
          <p className="mt-1 text-sm text-mute">{current ? current.name : 'All projects'} · drag cards between columns. Create tasks from a vulnerability's detail panel.</p>
        </div>
        <div className="flex gap-2">
          <select className={select} value={assignee} onChange={(e) => setAssignee(e.target.value)} aria-label="Filter by developer">
            <option value="">Any developer</option><option value="me">Assigned to me</option>{people.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select>
          <select className={select} value={severity} onChange={(e) => setSeverity(e.target.value)} aria-label="Filter by severity">
            <option value="">Any severity</option>{(['critical', 'high', 'medium', 'low'] as Severity[]).map((s) => <option key={s} value={s}>{s}</option>)}</select>
        </div>
      </div>

      {notice && (
        <div className={`mb-4 flex items-start justify-between gap-3 rounded-lg border p-3 text-sm ${notice.tone === 'warn' ? 'border-warn/30 bg-warn/10 text-warn' : 'border-cyan/30 bg-cyan/10 text-cyan'}`}>
          <span>{notice.text} {notice.tone === 'info' && <Link to="/app/verification" className="underline">Open Fix Verification</Link>}</span>
          <button onClick={() => setNotice(null)} aria-label="Dismiss"><X size={15} /></button></div>)}

      {loadError ? <div role="alert" className="rounded-lg border border-crit/30 bg-crit/10 p-3 text-sm text-crit">{loadError}</div>
      : tasks === null ? <div className="grid gap-4 md:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-72" />)}</div>
      : tasks.length === 0 && !assignee && !severity ? (
        <div className="card"><EmptyState icon={ClipboardList} title="No remediation tasks yet" text="Open a vulnerability and choose “Create remediation task” to assign it, set a deadline and track it to a verified fix."
          action={<Link to="/app/vulnerabilities" className="btn-primary">Browse vulnerabilities</Link>} /></div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {COLUMNS.map((col) => {
            const items = tasks.filter((t) => t.board_status === col.key)
            return (
              <div key={col.key} onDragOver={(e) => { e.preventDefault(); setOver(col.key) }} onDragLeave={() => setOver(null)} onDrop={(e) => drop(e, col.key)}
                className={`flex min-h-[280px] flex-col rounded-xl border bg-bg2 transition ${over === col.key ? 'border-violet/60 bg-violet/5' : 'border-line'}`}>
                <div className="flex items-center justify-between border-b border-line px-4 py-3">
                  <div><div className="flex items-center gap-1.5 text-sm font-medium">{col.key === 'verified' && <Lock size={12} className="text-ok" />}{col.label}</div><div className="text-[11px] text-slate-500">{col.hint}</div></div>
                  <span className="rounded bg-elevated px-1.5 font-mono text-xs">{items.length}</span>
                </div>
                <div className="flex-1 space-y-2.5 p-3">
                  {items.map((t) => (
                    <div key={t.id} draggable={t.board_status !== 'verified'} onDragStart={() => setDragId(t.id)} onDragEnd={() => { setDragId(null); setOver(null) }}
                      onClick={() => setOpen(t.id)} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setOpen(t.id)}
                      className={`card cursor-pointer p-3 transition hover:border-violet/40 ${dragId === t.id ? 'opacity-40' : ''}`}>
                      <div className="mb-2 flex items-center justify-between"><SeverityBadge severity={t.severity} /><span className={`font-mono text-[10px] uppercase ${prioTone[t.priority]}`}>{t.priority}</span></div>
                      <div className="text-sm leading-snug">{t.title}</div>
                      <div className="mt-1 truncate font-mono text-[11px] text-mute">{t.file_path}{t.line_number ? `:${t.line_number}` : ''}</div>
                      {!selectedId && <div className="mt-1 text-[11px] text-slate-500">{t.project_name}</div>}
                      {t.last_result && t.last_result !== 'verified_fixed' && <div className="mt-2"><ResultBadge result={t.last_result} /></div>}
                      <div className="mt-3 flex items-center justify-between text-[11px] text-mute">
                        <span className={`flex items-center gap-1 ${t.overdue ? 'text-crit' : ''}`}><CalendarClock size={12} />{t.due_date ? new Date(t.due_date).toLocaleDateString() : 'No deadline'}{t.overdue && ' · overdue'}</span>
                        <span className="flex items-center gap-2">{t.comment_count > 0 && <span className="flex items-center gap-1"><MessageSquare size={12} />{t.comment_count}</span>}
                          <span title={t.assignee_name ?? 'Unassigned'} className="grid h-6 w-6 place-items-center rounded-full bg-elevated text-[10px] font-semibold text-ink">{initials(t.assignee_name)}</span></span>
                      </div>
                    </div>
                  ))}
                  {items.length === 0 && <div className="grid h-20 place-items-center rounded-lg border border-dashed border-line text-xs text-slate-600">{col.key === 'verified' ? 'Fixes confirmed by re-scan' : 'Drop here'}</div>}
                </div>
              </div>)
          })}
        </div>
      )}
      <TaskDrawer id={openId} onClose={() => setOpen(null)} onChanged={load} />
    </div>
  )
}
