import { FormEvent, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { AlertCircle, Eye, EyeOff, Loader2 } from 'lucide-react'
import AuthLayout from '../components/auth/AuthLayout'
import { useAuth } from '../context/AuthContext'
import { ApiError } from '../lib/api'

export default function Login() {
  const { user, login } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [touched, setTouched] = useState(false)

  if (user) return <Navigate to="/app" replace />

  const emailBad = touched && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)
  const pwBad = touched && password.length === 0

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setTouched(true)
    setError('')
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !password) return
    setBusy(true)
    try {
      await login(email, password)
      navigate('/app')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Login failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout title="Welcome back" subtitle="Log in to your security workspace.">
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-crit/30 bg-crit/10 p-3 text-sm text-crit">
            <AlertCircle size={16} className="mt-0.5 shrink-0" /> {error}
          </div>
        )}
        <div>
          <label className="mb-1.5 block text-sm text-mute" htmlFor="email">Email</label>
          <input id="email" type="email" autoComplete="email" className="input" placeholder="you@company.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          {emailBad && <p className="mt-1 text-xs text-crit">Enter a valid email address</p>}
        </div>
        <div>
          <div className="mb-1.5 flex justify-between text-sm">
            <label className="text-mute" htmlFor="password">Password</label>
            <Link to="/forgot-password" className="text-violet-soft hover:underline">Forgot?</Link>
          </div>
          <div className="relative">
            <input id="password" type={show ? 'text' : 'password'} autoComplete="current-password" className="input pr-10" value={password} onChange={(e) => setPassword(e.target.value)} />
            <button type="button" aria-label="Toggle password visibility" onClick={() => setShow(!show)} className="absolute right-3 top-1/2 -translate-y-1/2 text-mute hover:text-ink">
              {show ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
          {pwBad && <p className="mt-1 text-xs text-crit">Enter your password</p>}
        </div>
        <button className="btn-primary w-full" disabled={busy}>
          {busy && <Loader2 size={16} className="animate-spin" />} Log in
        </button>
      </form>
      <p className="mt-6 text-center text-sm text-mute">
        New here? <Link to="/register" className="text-violet-soft hover:underline">Create an account</Link>
      </p>
    </AuthLayout>
  )
}
