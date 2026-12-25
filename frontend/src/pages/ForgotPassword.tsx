import { FormEvent, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, CheckCircle2, Loader2 } from 'lucide-react'
import AuthLayout from '../components/auth/AuthLayout'
import { api, ApiError } from '../lib/api'

export default function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState('')
  const [error, setError] = useState('')

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return setError('Enter a valid email address')
    setBusy(true)
    try {
      const r = await api<{ message: string }>('/api/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) })
      setDone(r.message)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Request failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout title="Reset your password" subtitle="Enter your email and we'll send reset instructions.">
      {done ? (
        <div className="flex items-start gap-2 rounded-lg border border-ok/30 bg-ok/10 p-3 text-sm text-ok">
          <CheckCircle2 size={16} className="mt-0.5 shrink-0" /> {done}
        </div>
      ) : (
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <div>
            <label className="mb-1.5 block text-sm text-mute" htmlFor="email">Email</label>
            <input id="email" type="email" className="input" placeholder="you@company.com" value={email} onChange={(e) => setEmail(e.target.value)} />
            {error && <p className="mt-1 text-xs text-crit">{error}</p>}
          </div>
          <button className="btn-primary w-full" disabled={busy}>
            {busy && <Loader2 size={16} className="animate-spin" />} Send reset link
          </button>
        </form>
      )}
      <Link to="/login" className="mt-6 flex items-center justify-center gap-2 text-sm text-mute hover:text-ink"><ArrowLeft size={14} /> Back to login</Link>
    </AuthLayout>
  )
}
