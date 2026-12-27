import { ReactNode } from 'react'
import { motion } from 'framer-motion'
import {
  Brain, ChevronRight, ClipboardCheck, Clock, Database, FileSearch, GitBranch, History,
  LineChart, Lock, PackageSearch, ShieldAlert, ShieldCheck, Sparkles, Target, Upload, UserCheck, Wand2, Workflow,
} from 'lucide-react'

function Section({ id, eyebrow, title, intro, children }: { id?: string; eyebrow: string; title: string; intro?: string; children: ReactNode }) {
  return (
    <section id={id} className="mx-auto max-w-7xl scroll-mt-20 px-5 py-20">
      <motion.div initial={{ opacity: 0, y: 14 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-60px' }} transition={{ duration: 0.45 }}>
        <div className="eyebrow mb-3">{eyebrow}</div>
        <h2 className="max-w-3xl font-display text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h2>
        {intro && <p className="mt-4 max-w-2xl text-mute">{intro}</p>}
        <div className="mt-12">{children}</div>
      </motion.div>
    </section>
  )
}

export function Problem() {
  const gaps = [
    { icon: Clock, title: 'Snapshots, not history', text: 'A scan shows today. It cannot tell you that the same injection flaw has returned three times this quarter.' },
    { icon: ClipboardCheck, title: 'Fixes are taken on trust', text: 'Tickets get closed when someone clicks "done". Nobody re-scans to prove the vulnerability is actually gone.' },
    { icon: LineChart, title: 'Debt grows unseen', text: 'Findings age quietly. Without a measure of accumulated risk, teams cannot see their security posture deteriorating.' },
  ]
  return (
    <Section eyebrow="The problem" title="Why traditional security scanning isn't enough"
      intro="Scanners find issues. They do not remember them, prove they were fixed, or show where your risk is heading.">
      <div className="grid gap-5 md:grid-cols-3">
        {gaps.map((g) => (
          <div key={g.title} className="card card-hover p-6">
            <g.icon className="mb-4 text-crit" size={22} />
            <h3 className="font-display text-lg font-medium">{g.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-mute">{g.text}</p>
          </div>
        ))}
      </div>
    </Section>
  )
}

export function HowItWorks() {
  const steps = [
    { icon: Upload, t: 'Upload', d: 'Upload a ZIP or connect a GitHub repository.' },
    { icon: FileSearch, t: 'Scan', d: 'Semgrep (or its CodeGuardian built-in fallback), Bandit, Gitleaks and OSV run in isolation.' },
    { icon: Brain, t: 'Explain', d: 'Every finding gets a plain-language explanation and a safer example.' },
    { icon: Target, t: 'Prioritise', d: 'Findings feed a transparent security debt score.' },
    { icon: ShieldCheck, t: 'Verify', d: 'Fixes are re-scanned and gated before deployment.' },
  ]
  return (
    <Section id="how-it-works" eyebrow="How it works" title="From upload to a verified, deployable build">
      <div className="grid gap-4 md:grid-cols-5">
        {steps.map((s, i) => (
          <div key={s.t} className="card relative p-5">
            <span className="font-mono text-xs text-violet-soft">0{i + 1}</span>
            <s.icon className="my-3 text-cyan" size={22} />
            <h3 className="font-display text-base font-medium">{s.t}</h3>
            <p className="mt-1.5 text-sm text-mute">{s.d}</p>
          </div>
        ))}
      </div>
    </Section>
  )
}

export function Features() {
  const items = [
    { icon: Sparkles, t: 'AI security explanations', d: 'Why it is dangerous, what it enables, and a safer code example. Scanner output stays the source of truth.' },
    { icon: LineChart, t: 'Security debt intelligence', d: 'Severity, age, exposure and recurrence combine into one transparent score with a clearly labelled trend.' },
    { icon: History, t: 'Security memory', d: 'When a past issue returns, see the earlier finding, how it was fixed and why it may have come back.' },
    { icon: ClipboardCheck, t: 'Fix verification', d: 'A fix only counts when a re-scan confirms the original finding is gone and nothing new appeared.' },
    { icon: Wand2, t: 'Risk simulator', d: 'Model remediation strategies and see projected debt, kept visibly separate from measured results.' },
    { icon: Lock, t: 'Production security gate', d: 'Configurable policies return PASS, WARNING or BLOCKED before anything ships.' },
  ]
  return (
    <Section id="features" eyebrow="Core innovation" title="Built around security debt, not just findings">
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((f) => (
          <div key={f.t} className="card card-hover p-6">
            <span className="mb-4 grid h-10 w-10 place-items-center rounded-lg border border-violet/30 bg-violet/10">
              <f.icon size={19} className="text-violet-soft" />
            </span>
            <h3 className="font-display text-lg font-medium">{f.t}</h3>
            <p className="mt-2 text-sm leading-relaxed text-mute">{f.d}</p>
          </div>
        ))}
      </div>
    </Section>
  )
}

export function Lifecycle() {
  const stages = [
    { t: 'Open', c: 'text-crit border-crit/40' },
    { t: 'In Progress', c: 'text-warn border-warn/40' },
    { t: 'Awaiting Verification', c: 'text-cyan border-cyan/40' },
    { t: 'Verified Fixed', c: 'text-ok border-ok/40' },
  ]
  return (
    <Section eyebrow="Security debt lifecycle" title="Every vulnerability has a status that has to be earned"
      intro="A finding moves forward only through real events. A failed re-scan reopens it, and the history is kept.">
      <div className="card flex flex-col items-stretch gap-3 p-6 md:flex-row md:items-center">
        {stages.map((s, i) => (
          <div key={s.t} className="flex flex-1 items-center gap-3">
            <div className={`flex-1 rounded-lg border bg-bg2 px-4 py-3 text-center font-mono text-sm ${s.c}`}>{s.t}</div>
            {i < stages.length - 1 && <ChevronRight className="hidden shrink-0 text-slate-600 md:block" />}
          </div>
        ))}
      </div>
      <p className="mt-4 flex items-center gap-2 text-sm text-mute">
        <ShieldAlert size={16} className="text-warn" /> If a re-scan still finds the issue, the status becomes <span className="font-mono text-warn">Reopened</span>.
      </p>
    </Section>
  )
}

export function Integrations() {
  const tools = [
    { icon: FileSearch, n: 'Semgrep', d: 'Static analysis (SAST)' },
    { icon: FileSearch, n: 'CodeGuardian built-in', d: 'Static analysis fallback when Semgrep is unavailable' },
    { icon: ShieldAlert, n: 'Bandit', d: 'Python security checks' },
    { icon: Lock, n: 'Gitleaks', d: 'Exposed secrets' },
    { icon: PackageSearch, n: 'OSV Scanner', d: 'Vulnerable dependencies' },
    { icon: GitBranch, n: 'GitHub', d: 'Repositories & Actions' },
    { icon: Database, n: 'MySQL', d: 'Persistent project history' },
    { icon: Workflow, n: 'REST API', d: 'JWT-secured Flask backend' },
    { icon: UserCheck, n: 'Access control', d: 'User and project level' },
  ]
  return (
    <Section id="integrations" eyebrow="Technology" title="Real scanners. Real data.">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {tools.map((t) => (
          <div key={t.n} className="card card-hover p-4">
            <t.icon size={20} className="mb-3 text-cyan" />
            <div className="font-mono text-sm">{t.n}</div>
            <div className="mt-0.5 text-xs text-mute">{t.d}</div>
          </div>
        ))}
      </div>
    </Section>
  )
}
