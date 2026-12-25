import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import Logo from '../ui/Logo'

export function Cta() {
  return (
    <section className="mx-auto max-w-7xl px-5 py-20">
      <div className="card relative overflow-hidden p-10 text-center md:p-16">
        <div className="absolute inset-0 -z-0 bg-gradient-to-br from-violet/15 via-transparent to-cyan/10" />
        <div className="relative">
          <h2 className="mx-auto max-w-2xl font-display text-3xl font-semibold tracking-tight sm:text-4xl">
            Stop carrying security debt you can't see.
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-mute">Create an account, upload a project and get your first measured security debt score.</p>
          <Link to="/register" className="btn-primary mt-8 px-6 py-3">Start Securing Your Code <ArrowRight size={16} /></Link>
        </div>
      </div>
    </section>
  )
}

export function Footer() {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-5 py-10 md:flex-row md:items-center">
        <div>
          <Logo />
          <p className="mt-3 text-sm text-mute">Don't just detect. Predict, prevent & eliminate security debt.</p>
        </div>
        <div className="flex gap-6 text-sm text-mute">
          <a href="#features" className="hover:text-ink">Features</a>
          <a href="#how-it-works" className="hover:text-ink">How it works</a>
          <Link to="/login" className="hover:text-ink">Login</Link>
          <Link to="/register" className="hover:text-ink">Get started</Link>
        </div>
      </div>
      <div className="border-t border-line py-5 text-center font-mono text-xs text-slate-500">© {new Date().getFullYear()} CodeGuardian AI</div>
    </footer>
  )
}
