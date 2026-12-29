import { FormEvent, useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ArrowLeft, Loader2 } from 'lucide-react'
import AuthLayout from '../components/auth/AuthLayout'
import { api, ApiError } from '../lib/api'

export default function ResetPassword() {
  const location = useLocation()
  const token = useMemo(() => new URLSearchParams(location.hash.slice(1)).get('token') || '', [location.hash])
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [done, setDone] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    setFieldErrors({})
    if (!token) return setError('This reset link is invalid or expired. Request a new link.')
    if (password !== confirmPassword) return setFieldErrors({ confirm_password: 'Passwords do not match' })

    setBusy(true)
    try {
      await api('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, password, confirm_password: confirmPassword }),
      })
      setDone(true)
      setPassword('')
      setConfirmPassword('')
      window.history.replaceState(null, '', `${location.pathname}${location.search}`)
    } catch (err) {
      if (err instanceof ApiError) {
        setFieldErrors(err.fields || {})
        if (!err.fields) setError(err.message)
      } else {
        setError('Could not reset the password. Request a new link and try again.')
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout title="Choose a new password" subtitle="Reset links expire after 60 minutes and can only be used once.">
      {done ? (
        <div role="status" className="space-y-4">
          <p className="rounded-lg border border-ok/30 bg-ok/10 p-3 text-sm text-ok">Password changed successfully.</p>
          <Link to="/login" className="btn-primary w-full">Go to login</Link>
        </div>
      ) : !token ? (
        <div className="space-y-4">
          <p role="alert" className="rounded-lg border border-crit/30 bg-crit/10 p-3 text-sm text-crit">This reset link is invalid or expired. Request a new link.</p>
          <Link to="/forgot-password" className="btn-primary w-full">Request a new link</Link>
        </div>
      ) : (
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          {error && <p role="alert" className="rounded-lg border border-crit/30 bg-crit/10 p-3 text-sm text-crit">{error}</p>}
          <div>
            <label className="mb-1.5 block text-sm text-mute" htmlFor="password">New password</label>
            <input id="password" type="password" autoComplete="new-password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} />
            {fieldErrors.password ? <p className="mt-1 text-xs text-crit">{fieldErrors.password}</p> : <p className="mt-1 text-xs text-slate-500">8+ characters, letters and numbers</p>}
          </div>
          <div>
            <label className="mb-1.5 block text-sm text-mute" htmlFor="confirm-password">Confirm new password</label>
            <input id="confirm-password" type="password" autoComplete="new-password" className="input" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
            {fieldErrors.confirm_password && <p className="mt-1 text-xs text-crit">{fieldErrors.confirm_password}</p>}
          </div>
          <button className="btn-primary w-full" disabled={busy}>
            {busy && <Loader2 size={16} className="animate-spin" />} Change password
          </button>
        </form>
      )}
      {!done && <Link to="/login" className="mt-6 flex items-center justify-center gap-2 text-sm text-mute hover:text-ink"><ArrowLeft size={14} /> Back to login</Link>}
    </AuthLayout>
  )
}
