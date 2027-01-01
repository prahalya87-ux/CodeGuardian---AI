import { FormEvent, useCallback, useEffect, useState } from 'react'
import { Loader2, Trash2, UserPlus } from 'lucide-react'
import { api, ApiError } from '../../lib/api'
import { Member, Project } from '../../lib/types'

export default function MembersPanel({ project }: { project: Project }) {
  const [members, setMembers] = useState<Member[]>([])
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<'developer' | 'viewer'>('developer')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const owner = project.my_role === 'owner'

  const load = useCallback(() => {
    api<{ members: Member[] }>(`/api/projects/${project.id}/members`)
      .then((r) => { setMembers(r.members); setError('') })
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Could not load project members'))
  }, [project.id])
  useEffect(() => { load() }, [load])

  async function add(e: FormEvent) {
    e.preventDefault(); setError('')
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return setError('Enter a valid email address')
    setBusy(true)
    try {
      const r = await api<{ members: Member[] }>(`/api/projects/${project.id}/members`, { method: 'POST', body: JSON.stringify({ email, role }) })
      setMembers(r.members); setEmail(''); setError('')
    } catch (err) { setError(err instanceof ApiError ? (err.fields?.email || err.message) : 'Could not add member') }
    finally { setBusy(false) }
  }

  async function remove(uid: number) {
    try {
      const r = await api<{ members: Member[] }>(`/api/projects/${project.id}/members/${uid}`, { method: 'DELETE' })
      setMembers(r.members); setError('')
    } catch (err) { setError(err instanceof ApiError ? err.message : 'Could not remove member') }
  }

  return (
    <div className="card mb-6">
      <div className="border-b border-line px-5 py-3.5 font-display text-base font-medium">Team</div>
      {error && <div role="alert" className="px-5 pt-3 text-xs text-crit">{error}</div>}
      <div className="divide-y divide-line/60">
        {members.map((m) => (
          <div key={m.user_id} className="flex items-center gap-3 px-5 py-2.5">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-elevated text-xs font-semibold">{m.full_name.split(' ').map((s) => s[0]).slice(0, 2).join('').toUpperCase()}</span>
            <div className="min-w-0 flex-1"><div className="truncate text-sm">{m.full_name}</div><div className="truncate font-mono text-xs text-mute">{m.email}</div></div>
            <span className="rounded border border-line px-1.5 font-mono text-[10px] uppercase text-mute">{m.role}</span>
            {owner && m.role !== 'owner' && <button aria-label={`Remove ${m.full_name}`} onClick={() => remove(m.user_id)} className="text-mute hover:text-crit"><Trash2 size={14} /></button>}
          </div>
        ))}
      </div>
      {owner && (
        <form onSubmit={add} noValidate className="border-t border-line p-4">
          <div className="flex flex-wrap gap-2">
            <input className="input min-w-[200px] flex-1 py-2" placeholder="Teammate's email (must have an account)" value={email} onChange={(e) => setEmail(e.target.value)} />
            <select className="input w-auto py-2" value={role} onChange={(e) => setRole(e.target.value as 'developer' | 'viewer')}><option value="developer">Developer</option><option value="viewer">Viewer</option></select>
            <button className="btn-primary py-2" disabled={busy}>{busy ? <Loader2 size={15} className="animate-spin" /> : <UserPlus size={15} />} Add</button>
          </div>
        </form>
      )}
    </div>
  )
}
