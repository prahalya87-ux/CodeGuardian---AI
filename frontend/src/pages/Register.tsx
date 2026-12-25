import { FormEvent, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { AlertCircle, Eye, EyeOff, Loader2 } from 'lucide-react'
import AuthLayout from '../components/auth/AuthLayout'
import { useAuth } from '../context/AuthContext'
import { ApiError } from '../lib/api'

export default function Register() {
  const { user, register } = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState({ full_name: '', email: '', password: '', confirm: '' })
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})

  if (user) return <Navigate to="/app" replace />

  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value })

  function validate() {
    const e: Record<string, string> = {}
    if (form.full_name.trim().length < 2) e.full_name = 'Enter your full name'
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email)) e.email = 'Enter a valid email address'
    if (form.password.length < 8 || !/\d/.test(form.password) || !/[A-Za-z]/.test(form.password))
      e.password = 'Use 8+ characters with letters and numbers'
    if (form.confirm !== form.password) e.confirm = 'Passwords do not match'
    return e
  }

  async function onSubmit(ev: FormEvent) {
    ev.preventDefault()
    setError('')
    const v = validate()
    setErrors(v)
    if (Object.keys(v).length) return
    setBusy(true)
    try {
      await register(form.full_name.trim(), form.email, form.password)
      navigate('/app')
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fields || {})
        if (!err.fields) setError(err.message)
      } else setError('Registration failed')
    } finally {
      setBusy(false)
    }
  }

  const field = (k: 'full_name' | 'email', label: string, type = 'text', ph = '') => (
    <div>
      <label className="mb-1.5 block text-sm text-mute" htmlFor={k}>{label}</label>
      <input id={k} type={type} className="input" placeholder={ph} value={form[k]} onChange={set(k)} />
      {errors[k] && <p className="mt-1 text-xs text-crit">{errors[k]}</p>}
    </div>
  )

  return (
    <AuthLayout title="Create your account" subtitle="Start tracking and eliminating security debt.">
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-crit/30 bg-crit/10 p-3 text-sm text-crit">
            <AlertCircle size={16} className="mt-0.5 shrink-0" /> {error}
          </div>
        )}
        {field('full_name', 'Full name', 'text', 'Your name')}
        {field('email', 'Email', 'email', 'you@company.com')}
        <div>
          <label className="mb-1.5 block text-sm text-mute" htmlFor="password">Password</label>
          <div className="relative">
            <input id="password" type={show ? 'text' : 'password'} className="input pr-10" value={form.password} onChange={set('password')} />
            <button type="button" aria-label="Toggle password visibility" onClick={() => setShow(!show)} className="absolute right-3 top-1/2 -translate-y-1/2 text-mute hover:text-ink">
              {show ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
          {errors.password ? <p className="mt-1 text-xs text-crit">{errors.password}</p> : <p className="mt-1 text-xs text-slate-500">8+ characters, letters and numbers</p>}
        </div>
        <div>
          <label className="mb-1.5 block text-sm text-mute" htmlFor="confirm">Confirm password</label>
          <input id="confirm" type={show ? 'text' : 'password'} className="input" value={form.confirm} onChange={set('confirm')} />
          {errors.confirm && <p className="mt-1 text-xs text-crit">{errors.confirm}</p>}
        </div>
        <button className="btn-primary w-full" disabled={busy}>
          {busy && <Loader2 size={16} className="animate-spin" />} Create account
        </button>
      </form>
      <p className="mt-6 text-center text-sm text-mute">
        Already have an account? <Link to="/login" className="text-violet-soft hover:underline">Log in</Link>
      </p>
    </AuthLayout>
  )
}
