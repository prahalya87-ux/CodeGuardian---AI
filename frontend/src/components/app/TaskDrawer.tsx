import { FormEvent, useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { AlertTriangle, ExternalLink, Loader2, Send, Trash2, X } from 'lucide-react'
import { api, ApiError } from '../../lib/api'
import { BoardStatus, Member, Priority, Task, VerifyResult } from '../../lib/types'
import SeverityBadge from '../ui/SeverityBadge'
import ResultBadge from '../ui/ResultBadge'
import Skeleton from '../ui/Skeleton'

interface VerRow { id: number; result: VerifyResult; reason: string | null; created_at: string }

export default function TaskDrawer({ id, onClose, onChanged }: { id: number | null; onClose: () => void; onChanged: () => void }) {
  const [task, setTask] = useState<Task | null>(null)
  const [vers, setVers] = useState<VerRow[]>([])
  const [members, setMembers] = useState<Member[]>([])
  const [error, setError] = useState('')
  const [membersError, setMembersError] = useState('')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmDel, setConfirmDel] = useState(false)

  const load = useCallback(async () => {
    if (!id) return
    try {
      const r = await api<{ task: Task; verifications: VerRow[] }>(`/api/tasks/${id}`)
      setTask(r.task); setVers(r.verifications)
      setMembersError('')
      api<{ members: Member[] }>(`/api/projects/${r.task.project_id}/members`)
        .then((m) => setMembers(m.members.filter((x) => x.role !== 'viewer')))
        .catch((e) => setMembersError(e instanceof ApiError ? e.message : 'Could not load project members'))
    } catch (e) { setError(e instanceof ApiError ? e.message : 'Could not load the task') }
  }, [id])

  useEffect(() => { setTask(null); setError(''); setConfirmDel(false); load() }, [load])
  useEffect(() => {
    if (!id) return
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [id, onClose])

  async function patch(body: Record<string, unknown>) {
    setError('')
    try {
      const r = await api<{ task: Task }>(`/api/tasks/${id}`, { method: 'PATCH', body: JSON.stringify(body) })
      setTask(r.task); onChanged()
    } catch (e) { setError(e instanceof ApiError ? e.message : 'Update failed') }
  }

  async function comment(e: FormEvent) {
    e.preventDefault()
    if (!text.trim()) return
    setBusy(true)
    try {
      const r = await api<{ comments: Task['comments'] }>(`/api/tasks/${id}/comments`, { method: 'POST', body: JSON.stringify({ text }) })
      setTask((t) => (t ? { ...t, comments: r.comments, comment_count: r.comments?.length ?? 0 } : t)); setText(''); onChanged()
    } catch (err) { setError(err instanceof ApiError ? err.message : 'Could not add comment') }
    finally { setBusy(false) }
  }

  async function remove() {
    try { await api(`/api/tasks/${id}`, { method: 'DELETE' }); onChanged(); onClose() }
    catch (e) { setError(e instanceof ApiError ? e.message : 'Could not delete'); setConfirmDel(false) }
  }

  const locked = task?.board_status === 'verified'
  const label = 'mb-1 block text-xs text-mute'

  return (
    <AnimatePresence>
      {id && (
        <div className="fixed inset-0 z-[60]">
          <motion.div className="absolute inset-0 bg-black/60 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.aside role="dialog" aria-label="Task details" className="absolute inset-y-0 right-0 flex w-full max-w-lg flex-col border-l border-line bg-bg2 shadow-2xl"
            initial={{ x: 48, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 48, opacity: 0 }} transition={{ duration: 0.2 }}>
            <div className="flex items-start justify-between gap-4 border-b border-line px-6 py-4">
              {task ? <div className="min-w-0"><div className="mb-2 flex items-center gap-2"><SeverityBadge severity={task.severity} />{task.last_result && <ResultBadge result={task.last_result} />}</div>
                <h2 className="font-display text-lg font-semibold leading-snug">{task.title}</h2>
                <p className="mt-1 break-all font-mono text-xs text-mute">{task.file_path}{task.line_number ? `:${task.line_number}` : ''}</p></div> : <Skeleton className="h-14 w-72" />}
              <button onClick={onClose} aria-label="Close" className="text-mute hover:text-ink"><X size={18} /></button>
            </div>

            <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
              {error && <div className="flex items-start gap-2 rounded-lg border border-crit/30 bg-crit/10 p-3 text-sm text-crit"><AlertTriangle size={15} className="mt-0.5 shrink-0" />{error}</div>}
              {!task && !error && <Skeleton className="h-40" />}
              {task && (
                <>
                  {locked && <div className="rounded-lg border border-ok/30 bg-ok/10 p-3 text-sm text-ok">Verified by re-scan. This task is locked.</div>}
                  <div className="grid grid-cols-2 gap-3">
                    <div><label className={label}>Status</label>
                      <select className="input py-2 text-sm" disabled={locked} value={task.board_status} onChange={(e) => patch({ board_status: e.target.value })}>
                        <option value="open">Open</option><option value="in_progress">In progress</option><option value="review">Review (awaiting verification)</option>{locked && <option value="verified">Verified</option>}</select></div>
                    <div><label className={label}>Priority</label>
                      <select className="input py-2 text-sm" disabled={locked} value={task.priority} onChange={(e) => patch({ priority: e.target.value as Priority })}>{['low', 'medium', 'high', 'urgent'].map((p) => <option key={p} value={p}>{p}</option>)}</select></div>
                    <div><label className={label}>Assignee</label>
                      <select className="input py-2 text-sm" disabled={locked} value={task.assignee_id ?? ''} onChange={(e) => patch({ assignee_id: e.target.value ? Number(e.target.value) : null })}>
                        <option value="">Unassigned</option>{members.map((m) => <option key={m.user_id} value={m.user_id}>{m.full_name}</option>)}</select></div>
                    {membersError && <p role="alert" className="col-span-2 text-xs text-crit">{membersError}</p>}
                    <div><label className={label}>Deadline {task.overdue && <span className="ml-1 text-crit">overdue</span>}</label>
                      <input type="date" className="input py-2 text-sm" disabled={locked} value={task.due_date?.slice(0, 10) ?? ''} onChange={(e) => patch({ due_date: e.target.value || null })} /></div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Link to={`/app/vulnerabilities?open=${task.vulnerability_id}`} className="btn-ghost py-2 text-xs"><ExternalLink size={13} /> Vulnerability details</Link>
                    {!locked && <Link to={`/app/verification?task=${task.id}`} className="btn-primary py-2 text-xs">Submit fix for verification</Link>}
                  </div>

                  <section>
                    <h3 className="mb-2 font-mono text-[11px] uppercase tracking-[0.14em] text-mute">Verification history</h3>
                    {vers.length === 0 ? <p className="text-sm text-mute">No fix has been submitted yet.</p> : (
                      <ul className="space-y-2">{vers.map((v) => (
                        <li key={v.id} className="rounded-lg border border-line bg-card p-3"><div className="flex items-center justify-between"><ResultBadge result={v.result} />
                          <Link to={`/app/verification?run=${v.id}`} className="text-xs text-violet-soft hover:underline">Details</Link></div>
                          {v.reason && <p className="mt-1.5 text-xs text-mute">{v.reason}</p>}</li>))}</ul>)}
                  </section>

                  <section>
                    <h3 className="mb-2 font-mono text-[11px] uppercase tracking-[0.14em] text-mute">Comments</h3>
                    <div className="space-y-3">
                      {(task.comments ?? []).length === 0 && <p className="text-sm text-mute">No comments yet.</p>}
                      {task.comments?.map((c, i) => (
                        <div key={i} className="rounded-lg border border-line bg-card p-3"><div className="flex justify-between text-xs"><span className="font-medium">{c.name}</span><span className="text-slate-500">{new Date(c.at).toLocaleString()}</span></div>
                          <p className="mt-1 whitespace-pre-wrap text-sm text-slate-300">{c.text}</p></div>))}
                    </div>
                    {!locked && (
                      <form onSubmit={comment} className="mt-3 flex gap-2"><input className="input py-2 text-sm" placeholder="Add a comment…" maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} />
                        <button className="btn-ghost px-3" disabled={busy || !text.trim()} aria-label="Send comment">{busy ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}</button></form>)}
                  </section>

                  {!locked && (
                    <div className="border-t border-line pt-4">
                      {confirmDel ? <div className="flex items-center gap-3 text-sm"><span className="text-mute">Delete this task?</span><button className="text-crit hover:underline" onClick={remove}>Delete</button><button className="text-mute hover:underline" onClick={() => setConfirmDel(false)}>Cancel</button></div>
                        : <button className="flex items-center gap-1.5 text-xs text-mute hover:text-crit" onClick={() => setConfirmDel(true)}><Trash2 size={13} /> Delete task</button>}
                    </div>)}
                </>
              )}
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  )
}
