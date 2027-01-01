import { FormEvent, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Loader2 } from 'lucide-react'
import { api, ApiError } from '../../lib/api'
import { useAuth } from '../../context/AuthContext'
import { usePrefs } from '../../context/PrefsContext'
import { useActiveProject } from '../../lib/useActiveProject'
import { GateState } from '../../lib/types'
import ProjectSelect from '../../components/ui/ProjectSelect'
import Skeleton from '../../components/ui/Skeleton'
import PolicyEditor from '../../components/app/PolicyEditor'

function Section({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) {
  return <section className="card p-5"><h2 className="font-display text-base font-medium">{title}</h2>{desc && <p className="mb-4 mt-1 text-sm text-mute">{desc}</p>}<div className={desc ? '' : 'mt-4'}>{children}</div></section>
}
const Msg = ({ m }: { m: { ok: boolean; text: string } | null }) => m ? <span className={`flex items-center gap-1.5 text-sm ${m.ok ? 'text-ok' : 'text-crit'}`}>{m.ok && <Check size={14} />}{m.text}</span> : null

export default function Settings() {
  const { user } = useAuth()
  const { reduceMotion, setReduceMotion } = usePrefs()
  const { pid, setPid, projects } = useActiveProject()
  const [name, setName] = useState(user?.full_name ?? '')
  const [pm, setPm] = useState<{ ok: boolean; text: string } | null>(null)
  const [cur, setCur] = useState(''); const [next, setNext] = useState('')
  const [pwm, setPwm] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState('')
  const [prefs, setPrefs] = useState<{ key: string; label: string; description: string; enabled: boolean }[] | null>(null)
  const [gate, setGate] = useState<GateState | null>(null)
  const [prefsError, setPrefsError] = useState('')
  const [gateError, setGateError] = useState('')

  useEffect(() => {
    api<{ preferences: typeof prefs }>('/api/settings/notifications')
      .then((r) => { setPrefs(r.preferences); setPrefsError('') })
      .catch((e) => setPrefsError(e instanceof ApiError ? e.message : 'Could not load notification preferences'))
  }, [])
  const loadGate = () => {
    if (pid) api<GateState>(`/api/projects/${pid}/gate`)
      .then((r) => { setGate(r); setGateError('') })
      .catch((e) => setGateError(e instanceof ApiError ? e.message : 'Could not load security policies'))
  }
  useEffect(() => { setGate(null); loadGate() }, [pid])  // eslint-disable-line react-hooks/exhaustive-deps

  async function saveProfile(e: FormEvent) {
    e.preventDefault(); setPm(null); setBusy('p')
    try { await api('/api/auth/profile', { method: 'PATCH', body: JSON.stringify({ full_name: name }) }); setPm({ ok: true, text: 'Saved. Your new name shows after the next page load.' }) }
    catch (err) { setPm({ ok: false, text: err instanceof ApiError ? (err.fields?.full_name || err.message) : 'Could not save' }) } finally { setBusy('') }
  }
  async function savePassword(e: FormEvent) {
    e.preventDefault(); setPwm(null); setBusy('w')
    try { await api('/api/auth/password', { method: 'POST', body: JSON.stringify({ current_password: cur, new_password: next }) }); setCur(''); setNext(''); setPwm({ ok: true, text: 'Password changed.' }) }
    catch (err) { setPwm({ ok: false, text: err instanceof ApiError ? (err.fields?.current_password || err.fields?.new_password || err.message) : 'Could not change password' }) } finally { setBusy('') }
  }
  async function toggle(key: string, enabled: boolean) {
    setPrefs((p) => p!.map((x) => (x.key === key ? { ...x, enabled } : x)))
    try { await api('/api/settings/notifications', { method: 'PUT', body: JSON.stringify({ [key]: enabled }) }) }
    catch (e) {
      setPrefs((p) => p?.map((x) => (x.key === key ? { ...x, enabled: !enabled } : x)) ?? null)
      setPrefsError(e instanceof ApiError ? e.message : 'Could not save notification preference')
    }
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div><h1 className="font-display text-2xl font-semibold">Settings</h1><p className="mt-1 text-sm text-mute">Your profile, notifications, appearance and project security policies.</p></div>

      <Section title="Profile" desc={`Signed in as ${user?.email}`}>
        <form onSubmit={saveProfile} className="flex flex-wrap items-center gap-3"><input className="input max-w-xs" value={name} onChange={(e) => setName(e.target.value)} aria-label="Full name" />
          <button className="btn-primary" disabled={busy === 'p'}>{busy === 'p' && <Loader2 size={15} className="animate-spin" />} Save</button><Msg m={pm} /></form></Section>

      <Section title="Password">
        <form onSubmit={savePassword} className="flex flex-wrap items-end gap-3">
          <label className="text-xs text-mute">Current<input type="password" autoComplete="current-password" className="input mt-1 w-52" value={cur} onChange={(e) => setCur(e.target.value)} /></label>
          <label className="text-xs text-mute">New (8+, letters and numbers)<input type="password" autoComplete="new-password" className="input mt-1 w-56" value={next} onChange={(e) => setNext(e.target.value)} /></label>
          <button className="btn-primary" disabled={busy === 'w' || !cur || !next}>{busy === 'w' && <Loader2 size={15} className="animate-spin" />} Change</button><Msg m={pwm} /></form></Section>

      <Section title="Notification preferences" desc="Choose which alerts appear in your notification centre.">
        {prefsError ? <div role="alert" className="text-sm text-crit">{prefsError}</div>
        : !prefs ? <Skeleton className="h-40" /> : <div className="divide-y divide-line/60">{prefs.map((p) => (
          <div key={p.key} className="flex items-center gap-4 py-3"><button role="switch" aria-checked={p.enabled} aria-label={p.label} onClick={() => toggle(p.key, !p.enabled)}
            className={`relative h-6 w-11 shrink-0 rounded-full transition ${p.enabled ? 'bg-violet' : 'bg-slate-600'}`}><span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${p.enabled ? 'left-[22px]' : 'left-0.5'}`} /></button>
            <div><div className="text-sm">{p.label}</div><div className="text-xs text-mute">{p.description}</div></div></div>))}</div>}</Section>

      <Section title="Appearance" desc="CodeGuardian AI uses a dark theme. A light theme is not available in this build.">
        <div className="flex items-center gap-4"><button role="switch" aria-checked={reduceMotion} aria-label="Reduce motion" onClick={() => setReduceMotion(!reduceMotion)}
          className={`relative h-6 w-11 shrink-0 rounded-full transition ${reduceMotion ? 'bg-violet' : 'bg-slate-600'}`}><span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${reduceMotion ? 'left-[22px]' : 'left-0.5'}`} /></button>
          <div><div className="text-sm">Reduce motion</div><div className="text-xs text-mute">Turns off animations and transitions on this device.</div></div></div></Section>

      <Section title="Security policies" desc="The rules the production gate enforces for a project.">
        <div className="mb-3"><ProjectSelect projects={projects} value={pid} onChange={setPid} /></div>
        {gateError ? <div role="alert" className="text-sm text-crit">{gateError}</div>
        : !gate ? <Skeleton className="h-48" /> : <PolicyEditor projectId={pid!} policies={gate.policies} canEdit={gate.can_edit} onSaved={loadGate} />}
        <Link to="/app/gate" className="mt-3 inline-block text-xs text-violet-soft hover:underline">Open the security gate →</Link></Section>

      <Section title="Projects, GitHub and API" desc="Project details and repository links are edited on each project page. Scanner status, GitHub and CI tokens live under Integrations.">
        <div className="flex gap-3"><Link to="/app/projects" className="btn-ghost">Manage projects</Link><Link to="/app/integrations" className="btn-ghost">Integrations &amp; API tokens</Link></div></Section>
    </div>
  )
}
