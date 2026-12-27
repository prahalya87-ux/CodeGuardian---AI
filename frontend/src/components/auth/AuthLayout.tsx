import { ReactNode } from 'react'
import { motion } from 'framer-motion'
import { CheckCircle2 } from 'lucide-react'
import Logo from '../ui/Logo'

const points = [
  'Real scans with Semgrep or the CodeGuardian built-in fallback, Bandit, Gitleaks and OSV',
  'Security debt scored transparently, never guessed',
  'Fixes verified by re-scanning, not by clicking a button',
]

export default function AuthLayout({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden overflow-hidden border-r border-line bg-bg2 p-12 lg:flex lg:flex-col lg:justify-between">
        <div className="grid-bg absolute inset-0" />
        <div className="relative"><Logo /></div>
        <div className="relative">
          <h2 className="max-w-md font-display text-3xl font-semibold leading-tight">Don't just detect. Predict, prevent & eliminate security debt.</h2>
          <ul className="mt-8 space-y-3">
            {points.map((p) => (
              <li key={p} className="flex items-start gap-3 text-sm text-mute"><CheckCircle2 size={18} className="mt-0.5 shrink-0 text-cyan" />{p}</li>
            ))}
          </ul>
        </div>
        <div className="relative font-mono text-xs text-slate-500">CodeGuardian AI</div>
      </div>

      <div className="flex items-center justify-center px-5 py-12">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-sm">
          <div className="mb-8 lg:hidden"><Logo /></div>
          <h1 className="font-display text-2xl font-semibold">{title}</h1>
          <p className="mb-8 mt-1.5 text-sm text-mute">{subtitle}</p>
          {children}
        </motion.div>
      </div>
    </div>
  )
}
