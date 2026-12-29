import { FormEvent, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Loader2 } from 'lucide-react'
import AuthLayout from '../components/auth/AuthLayout'
import { api, ApiError } from '../lib/api'

export default function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    setMessage('')
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return setError('Enter a valid email address')
    setBusy(true)
    try {
      const result = await api<{ message: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      })
      setMessage(result.message)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Request failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout title="Reset your password" subtitle="We’ll email you a secure link to choose a new password.">
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {message && <div role="status" className="rounded-lg border border-ok/30 bg-ok/10 p-3 text-sm text-ok">{message} Check your inbox and spam folder.</div>}
        {error && <div role="alert" className="rounded-lg border border-crit/30 bg-crit/10 p-3 text-sm text-crit">{error}</div>}
        <div>
          <label className="mb-1.5 block text-sm text-mute" htmlFor="email">Email</label>
          <input id="email" type="email" className="input" placeholder="you@company.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <button className="btn-primary w-full" disabled={busy}>
          {busy && <Loader2 size={16} className="animate-spin" />} Send reset link
        </button>
      </form>
      <Link to="/login" className="mt-6 flex items-center justify-center gap-2 text-sm text-mute hover:text-ink"><ArrowLeft size={14} /> Back to login</Link>
    </AuthLayout>
  )
}
