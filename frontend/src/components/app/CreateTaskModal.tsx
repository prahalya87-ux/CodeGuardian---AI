import { FormEvent, useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import Modal from '../ui/Modal'
import { api, ApiError } from '../../lib/api'
import { Member, Priority, Severity } from '../../lib/types'

const SLA: Record<Severity, number> = { critical: 7, high: 30, medium: 90, low: 180 }
const PRIO: Record<Severity, Priority> = { critical: 'urgent', high: 'high', medium: 'medium', low: 'low' }
const addDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10) }

export default function CreateTaskModal({ open, vuln, projectId, onClose, onCreated }: {
  open: boolean; vuln: { id: number; title: string; severity: Severity }; projectId: number; onClose: () => void; onCreated: () => void
}) {
  const [members, setMembers] = useState<Member[]>([])
  const [assignee, setAssignee] = useState('')
  const [due, setDue] = useState('')
  const [priority, setPriority] = useState<Priority>('medium')
  const [error, setError] = useState('')
  const [membersError, setMembersError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    setError(''); setMembersError(''); setAssignee(''); setDue(addDays(SLA[vuln.severity])); setPriority(PRIO[vuln.severity])
    api<{ members: Member[] }>(`/api/projects/${projectId}/members`)
      .then((r) => setMembers(r.members.filter((m) => m.role !== 'viewer')))
      .catch((e) => setMembersError(e instanceof ApiError ? e.message : 'Could not load project members'))
  }, [open, vuln, projectId])

  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError('')
    try {
      await api('/api/tasks', { method: 'POST', body: JSON.stringify({ vulnerability_id: vuln.id, assignee_id: assignee ? Number(assignee) : null, due_date: due || null, priority }) })
      onCreated(); onClose()
    } catch (err) { setError(err instanceof ApiError ? err.message : 'Could not create the task') }
    finally { setBusy(false) }
  }

  return (
    <Modal open={open} onClose={onClose} title="Create remediation task">
      <form onSubmit={submit} className="space-y-4">
        <p className="rounded-lg border border-line bg-bg2 p-3 text-sm">{vuln.title}</p>
        {error && <div className="rounded-lg border border-crit/30 bg-crit/10 p-3 text-sm text-crit">{error}</div>}
        <div><label className="mb-1.5 block text-sm text-mute" htmlFor="ta">Assign to</label>
          <select id="ta" className="input" value={assignee} onChange={(e) => setAssignee(e.target.value)}><option value="">Unassigned</option>{members.map((m) => <option key={m.user_id} value={m.user_id}>{m.full_name}</option>)}</select></div>
        {membersError && <p role="alert" className="text-sm text-crit">{membersError}</p>}
        <div className="grid grid-cols-2 gap-3">
          <div><label className="mb-1.5 block text-sm text-mute" htmlFor="td">Deadline</label><input id="td" type="date" className="input" value={due} onChange={(e) => setDue(e.target.value)} /></div>
          <div><label className="mb-1.5 block text-sm text-mute" htmlFor="tp">Priority</label>
            <select id="tp" className="input" value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>{['low', 'medium', 'high', 'urgent'].map((p) => <option key={p} value={p}>{p}</option>)}</select></div>
        </div>
        <p className="text-xs text-slate-500">Deadline and priority default from the {vuln.severity} severity SLA ({SLA[vuln.severity]} days).</p>
        <div className="flex justify-end gap-3 pt-1"><button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={busy}>{busy && <Loader2 size={15} className="animate-spin" />} Create task</button></div>
      </form>
    </Modal>
  )
}
