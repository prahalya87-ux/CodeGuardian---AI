import { useEffect, useState } from 'react'
import { Check, Loader2 } from 'lucide-react'
import { api, ApiError } from '../../lib/api'

export interface PolicyRow { key: string; label: string; threshold: string | null; enabled: boolean; threshold_value?: number | null }

export default function PolicyEditor({ projectId, policies, canEdit, onSaved }: { projectId: number; policies: PolicyRow[]; canEdit: boolean; onSaved: () => void }) {
  const [rows, setRows] = useState<PolicyRow[]>(policies)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  useEffect(() => { setRows(policies); setMsg(null) }, [policies])

  const set = (key: string, patch: Partial<PolicyRow>) => setRows((r) => r.map((p) => (p.key === key ? { ...p, ...patch } : p)))

  async function save() {
    setBusy(true); setMsg(null)
    const body: Record<string, { enabled: boolean; threshold: number }> = {}
    for (const p of rows) {
      const t = Number(p.threshold_value ?? 0)
      if (!Number.isInteger(t) || t < 0) { setBusy(false); return setMsg({ ok: false, text: `${p.label}: enter a whole number, 0 or more.` }) }
      body[p.key] = { enabled: p.enabled, threshold: t }
    }
    try {
      await api(`/api/projects/${projectId}/gate/policies`, { method: 'PUT', body: JSON.stringify(body) })
      setMsg({ ok: true, text: 'Policies saved.' }); onSaved()
    } catch (e) { setMsg({ ok: false, text: e instanceof ApiError ? e.message : 'Could not save policies' }) }
    finally { setBusy(false) }
  }

  return (
    <div>
      <div className="divide-y divide-line/60">
        {rows.map((p) => (
          <div key={p.key} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
            <button role="switch" aria-checked={p.enabled} aria-label={p.label} disabled={!canEdit} onClick={() => set(p.key, { enabled: !p.enabled })}
              className={`relative h-6 w-11 shrink-0 rounded-full transition ${p.enabled ? 'bg-violet' : 'bg-slate-600'} ${canEdit ? '' : 'opacity-60'}`}>
              <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${p.enabled ? 'left-[22px]' : 'left-0.5'}`} /></button>
            <div className="min-w-0 flex-1 text-sm">{p.label}</div>
            {p.threshold && (
              <label className="flex items-center gap-2 text-xs text-mute">{p.threshold}
                <input type="number" min={0} disabled={!canEdit || !p.enabled} value={p.threshold_value ?? 0} onChange={(e) => set(p.key, { threshold_value: e.target.value === '' ? 0 : Number(e.target.value) })}
                  className="input w-20 py-1.5 text-center text-sm" /></label>)}
          </div>))}
      </div>
      {canEdit ? (
        <div className="mt-4 flex items-center gap-3"><button className="btn-primary" onClick={save} disabled={busy}>{busy && <Loader2 size={15} className="animate-spin" />} Save policies</button>
          {msg && <span className={`flex items-center gap-1.5 text-sm ${msg.ok ? 'text-ok' : 'text-crit'}`}>{msg.ok && <Check size={14} />}{msg.text}</span>}</div>
      ) : <p className="mt-3 text-xs text-slate-500">Only the project owner can change policies.</p>}
    </div>
  )
}
