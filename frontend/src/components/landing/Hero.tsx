import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Area, AreaChart, ResponsiveContainer } from 'recharts'
import { ArrowRight, ScanLine } from 'lucide-react'

const findings = [
  { file: 'auth/login.py', issue: 'SQL injection', sev: 'critical' },
  { file: 'api/upload.js', issue: 'Path traversal', sev: 'high' },
  { file: 'config/.env', issue: 'Exposed secret', sev: 'critical' },
  { file: 'utils/hash.ts', issue: 'Weak hash (MD5)', sev: 'medium' },
  { file: 'pom.xml', issue: 'Vulnerable dependency', sev: 'high' },
]
const scoreWeight: Record<string, number> = { critical: 12, high: 7, medium: 3, low: 1 }
const sevColor: Record<string, string> = {
  critical: 'text-crit bg-crit/10 border-crit/30',
  high: 'text-warn bg-warn/10 border-warn/30',
  medium: 'text-warn bg-warn/10 border-warn/30',
}
const trend = [38, 44, 41, 52, 58, 49, 36, 27].map((v, i) => ({ i, v }))

function HeroPreview() {
  const [step, setStep] = useState(0)

  useEffect(() => {
    const t = setInterval(() => setStep((s) => (s >= findings.length + 2 ? 0 : s + 1)), 1100)
    return () => clearInterval(t)
  }, [])

  const found = findings.slice(0, Math.min(step, findings.length))
  const weightedFindings = found.reduce((total, finding) => total + scoreWeight[finding.sev], 0)
  const score = Math.round(100 / (1 + weightedFindings / 100))
  const circ = 2 * Math.PI * 52
  const scoreColor = score > 75 ? '#22C55E' : score > 55 ? '#F59E0B' : '#EF4444'

  return (
    <div className="relative">
      <div className="absolute -inset-8 -z-10 rounded-full bg-violet/20 blur-3xl" />
      <div className="card overflow-hidden shadow-glow">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <div className="flex items-center gap-2 font-mono text-xs text-mute">
            <ScanLine size={14} className="text-cyan" />
            {step < findings.length ? 'scanning…' : 'scan complete'}
          </div>
          <span className="rounded border border-line px-2 py-0.5 font-mono text-[10px] text-mute">SAMPLE DATA</span>
        </div>

        <div className="grid gap-px bg-line sm:grid-cols-[170px_1fr]">
          <div className="flex flex-col items-center justify-center bg-card p-5">
            <div className="relative h-32 w-32">
              <svg viewBox="0 0 120 120" className="-rotate-90">
                <circle cx="60" cy="60" r="52" fill="none" stroke="rgba(148,163,184,0.12)" strokeWidth="8" />
                <circle
                  cx="60" cy="60" r="52" fill="none" stroke={scoreColor} strokeWidth="8" strokeLinecap="round"
                  strokeDasharray={circ} strokeDashoffset={circ * (1 - score / 100)}
                  style={{ transition: 'stroke-dashoffset 0.8s ease, stroke 0.8s ease' }}
                />
              </svg>
              <div className="absolute inset-0 grid place-items-center text-center">
                <div>
                  <div className="font-display text-3xl font-semibold tabular-nums">{score}</div>
                  <div className="text-[10px] uppercase tracking-wider text-mute">Security score</div>
                </div>
              </div>
            </div>
          </div>

          <div className="relative overflow-hidden bg-card p-4">
            <div className="mb-2 font-mono text-[11px] uppercase tracking-wider text-mute">Findings</div>
            <div className="space-y-2">
              {findings.map((f, i) => (
                <div key={f.file} className="flex h-9 items-center justify-between rounded-md border border-line bg-bg2 px-3 font-mono text-xs">
                  <span className="truncate text-slate-300">{f.file}</span>
                  {i < found.length ? (
                    <motion.span
                      initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }}
                      className={`ml-2 shrink-0 rounded border px-1.5 py-0.5 text-[10px] ${sevColor[f.sev]}`}
                    >
                      {f.issue}
                    </motion.span>
                  ) : i === step ? (
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-cyan" />
                  ) : null}
                </div>
              ))}
            </div>
            {step < findings.length && (
              <div className="pointer-events-none absolute inset-x-0 h-px bg-gradient-to-r from-transparent via-cyan to-transparent" style={{ animation: 'scan 3.2s linear infinite' }} />
            )}
          </div>
        </div>

        <div className="border-t border-line bg-card p-4">
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="text-mute">Security debt trend</span>
            <span className="font-mono text-ok">↓ improving</span>
          </div>
          <div className="h-20">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trend}>
                <defs>
                  <linearGradient id="hg" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#F28C45" stopOpacity={0.45} />
                    <stop offset="100%" stopColor="#F28C45" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <Area type="monotone" dataKey="v" stroke="#F28C45" strokeWidth={2} fill="url(#hg)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  )
}

export default function Hero() {
  return (
    <section className="relative overflow-hidden pt-32 md:pt-40">
      <div className="grid-bg absolute inset-0 -z-10" />
      <div className="mx-auto grid max-w-7xl items-center gap-14 px-5 pb-24 lg:grid-cols-[1.05fr_1fr]">
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
          <div className="eyebrow mb-5">Predictive security debt intelligence</div>
          <h1 className="font-display text-4xl font-semibold leading-[1.08] tracking-tight sm:text-5xl lg:text-[56px]">
            Your Code Has Security Debt.{' '}
            <span className="bg-gradient-to-r from-violet-soft to-cyan bg-clip-text text-transparent">
              We Help You Eliminate It.
            </span>
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-mute">
            An intelligent security debt management platform that detects vulnerabilities, predicts recurring risks,
            verifies remediation and keeps your software development lifecycle secure.
          </p>
          <div className="mt-9 flex flex-wrap gap-3">
            <Link to="/register" className="btn-primary px-5 py-3">
              Start Securing Your Code <ArrowRight size={16} />
            </Link>
            <a href="#how-it-works" className="btn-ghost px-5 py-3">Explore Platform</a>
          </div>
          <p className="mt-6 font-mono text-xs text-slate-500">Semgrep / CodeGuardian built-in fallback · Bandit · Gitleaks · OSV Scanner</p>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.15 }}>
          <HeroPreview />
        </motion.div>
      </div>
    </section>
  )
}
