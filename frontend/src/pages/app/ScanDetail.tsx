import { Fragment, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import { AlertTriangle, ArrowLeft, CheckCircle2, ChevronDown, ChevronRight, Info, MinusCircle, ShieldCheck, XCircle } from 'lucide-react'
import { api, ApiError } from '../../lib/api'
import { Finding, Scan, Severity, ToolResult } from '../../lib/types'
import SeverityBadge from '../../components/ui/SeverityBadge'
import Skeleton from '../../components/ui/Skeleton'
import EmptyState from '../../components/ui/EmptyState'
import { ScanBadge } from './Projects'

const toolMeta: Record<string, { label: string; purpose: string }> = {
  semgrep: { label: 'Semgrep', purpose: 'Static analysis' },
  bandit: { label: 'Bandit', purpose: 'Python security' },
  gitleaks: { label: 'Gitleaks', purpose: 'Exposed secrets' },
  osv: { label: 'OSV Scanner', purpose: 'Dependency vulnerabilities' },
}

function ToolState({ t }: { t: ToolResult }) {
  const map = {
    ok: { icon: CheckCircle2, text: 'Executed', cls: 'text-ok' },
    skipped: { icon: MinusCircle, text: 'Skipped', cls: 'text-mute' },
    missing: { icon: XCircle, text: 'Not installed', cls: 'text-warn' },
    error: { icon: XCircle, text: 'Failed', cls: 'text-crit' },
  }[t.state]
  return <span className={`flex items-center gap-1.5 text-xs ${map.cls}`}><map.icon size={14} />{map.text}</span>
}

function toolName(t: ToolResult) {
  if (t.message?.startsWith('Built-in fallback scan')) return 'CodeGuardian built-in'
  return toolMeta[t.tool]?.label || t.tool
}

const sevs: Severity[] = ['critical', 'high', 'medium', 'low']

export default function ScanDetail() {
  const { id } = useParams()
  const [scan, setScan] = useState<Scan | null>(null)
  const [tools, setTools] = useState<ToolResult[]>([])
  const [findings, setFindings] = useState<Finding[]>([])
  const [error, setError] = useState('')
  const [filter, setFilter] = useState<Severity | 'all'>('all')
  const [open, setOpen] = useState<number | null>(null)

  useEffect(() => {
    let stop = false
    let timer: ReturnType<typeof setTimeout>
    const load = async () => {
      try {
        const r = await api<{ scan: Scan; tools: ToolResult[]; findings: Finding[] }>(`/api/scans/${id}`)
        if (stop) return
        setScan(r.scan); setTools(r.tools); setFindings(r.findings)
        if (r.scan.status === 'queued' || r.scan.status === 'running') timer = setTimeout(load, 1500)
      } catch (e) {
        if (!stop) setError(e instanceof ApiError ? e.message : 'Could not load the scan')
      }
    }
    load()
    return () => { stop = true; clearTimeout(timer) }
  }, [id])

  const shown = useMemo(() => (filter === 'all' ? findings : findings.filter((f) => f.severity === filter)), [findings, filter])

  if (error) return <div className="card"><EmptyState icon={Info} title="Scan unavailable" text={error} action={<Link to="/app/scans" className="btn-ghost">Back to scans</Link>} /></div>
  if (!scan) return <div className="space-y-4"><Skeleton className="h-10 w-64" /><Skeleton className="h-32" /><Skeleton className="h-64" /></div>

  const running = scan.status === 'queued' || scan.status === 'running'
  const counts = scan.severity_counts
  const weightedRisk = counts
    ? 12 * counts.critical + 7 * counts.high + 3 * counts.medium + counts.low
    : null
  const executedTools = tools.filter((t) => t.state === 'ok').map(toolName)
  const unavailableTools = tools.filter((t) => t.state === 'missing' || t.state === 'error').map(toolName)

  return (
    <div>
      <Link to={`/app/projects/${scan.project_id}`} className="mb-4 inline-flex items-center gap-1.5 text-sm text-mute hover:text-ink"><ArrowLeft size={14} /> {scan.project_name}</Link>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="font-display text-2xl font-semibold">Scan #{scan.id}</h1>
        <ScanBadge status={scan.status} />
        <span className="font-mono text-xs text-mute">{scan.source === 'github' ? 'GitHub' : scan.source_label} · {new Date(scan.created_at).toLocaleString()}</span>
      </div>

      {scan.source_label?.startsWith('DEMO') && (
        <div className="mb-6 flex items-start gap-3 rounded-xl border border-warn/30 bg-warn/10 p-4 text-sm text-warn">
          <AlertTriangle size={18} className="mt-0.5 shrink-0" /><div><div className="font-medium">Demo data</div><div className="mt-1 text-warn/80">This scan is synthetic. No scanner was run; it exists only to demonstrate history, debt and memory.</div></div>
        </div>
      )}

      {running && (
        <div className="card mb-6 p-5">
          <div className="mb-2 flex justify-between text-sm"><span>{scan.current_step}</span><span className="font-mono text-cyan">{scan.progress}%</span></div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-700/40">
            <motion.div className="h-full rounded-full bg-gradient-to-r from-violet to-cyan" animate={{ width: `${scan.progress}%` }} transition={{ duration: 0.6 }} />
          </div>
        </div>
      )}

      {scan.status === 'failed' && (
        <div className="mb-6 flex items-start gap-3 rounded-xl border border-crit/30 bg-crit/10 p-4 text-sm text-crit">
          <XCircle size={18} className="mt-0.5 shrink-0" /><div><div className="font-medium">Scan failed — no results were produced</div><div className="mt-1 text-crit/80">{scan.error_message}</div></div>
        </div>
      )}
      {scan.status === 'partial' && (
        <div className="mb-6 flex items-start gap-3 rounded-xl border border-warn/30 bg-warn/10 p-4 text-sm text-warn">
          <AlertTriangle size={18} className="mt-0.5 shrink-0" /><div><div className="font-medium">Scan finished with limited scanner coverage</div>
            <div className="mt-1 text-warn/80">
              Score includes findings from {executedTools.length ? executedTools.join(', ') : 'the scanners that executed'}.
              {unavailableTools.length > 0 && ` ${unavailableTools.join(', ')} did not run, so their findings are not counted.`}
              {' '}Missing scanner results can make this score higher than a fully covered scan.
            </div>
          </div>
        </div>
      )}

      {!running && scan.status !== 'failed' && (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { l: 'Security score', v: scan.security_score ?? '—', detail: weightedRisk === null ? undefined : `${weightedRisk} weighted risk points from ${scan.total_findings} findings` },
            { l: 'Findings', v: scan.total_findings },
            { l: 'Source files scanned', v: scan.files_scanned },
            { l: 'Duration', v: scan.duration_seconds !== null ? `${scan.duration_seconds}s` : '—' },
          ].map((s) => (
            <div key={s.l} className="card p-5"><div className="text-sm text-mute">{s.l}</div><div className="mt-2 font-display text-3xl font-semibold tabular-nums">{s.v}</div>
              {'detail' in s && s.detail && <div className="mt-1 text-xs text-mute">{s.detail}</div>}
            </div>
          ))}
        </div>
      )}

      {tools.length > 0 && (
        <div className="card mb-6 overflow-hidden">
          <div className="border-b border-line px-5 py-3.5 font-display text-base font-medium">Scanner execution</div>
          {tools.map((t) => (
            <div key={t.tool} className="flex flex-wrap items-center gap-x-6 gap-y-1 border-b border-line/60 px-5 py-3 last:border-0">
              <div className="w-36"><div className="font-mono text-sm">{toolName(t)}</div><div className="text-xs text-mute">{t.message?.startsWith('Built-in fallback scan') ? 'Baseline static analysis' : toolMeta[t.tool]?.purpose}</div></div>
              <div className="w-32"><ToolState t={t} /></div>
              <div className="min-w-0 flex-1 text-xs text-mute">{t.message}</div>
              {t.state === 'ok' && <div className="font-mono text-xs">{t.finding_count} raw</div>}
            </div>
          ))}
        </div>
      )}

      {!running && scan.status !== 'failed' && (
        <div className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3.5">
            <div className="font-display text-base font-medium">Findings</div>
            <div className="flex flex-wrap gap-1.5">
              {(['all', ...sevs] as const).map((s) => (
                <button key={s} onClick={() => setFilter(s)}
                  className={`rounded-md border px-2.5 py-1 font-mono text-xs capitalize transition ${filter === s ? 'border-violet bg-violet/15' : 'border-line text-mute hover:border-slate-500/50'}`}>
                  {s}{s !== 'all' && counts ? ` ${counts[s]}` : ''}
                </button>
              ))}
            </div>
          </div>
          {shown.length === 0 ? (
            <EmptyState icon={ShieldCheck} title={findings.length ? 'No findings at this severity' : 'No vulnerabilities detected'}
              text={findings.length ? 'Try another filter.' : 'The scanners that ran reported nothing. This only covers the tools shown above and is not a guarantee the code is secure.'} />
          ) : (
            <table className="w-full text-sm">
              <tbody>
                {shown.map((f) => (
                  <Fragment key={f.id}>
                    <tr onClick={() => setOpen(open === f.id ? null : f.id)} className="cursor-pointer border-b border-line/60 hover:bg-elevated">
                      <td className="w-8 pl-4 text-mute">{open === f.id ? <ChevronDown size={15} /> : <ChevronRight size={15} />}</td>
                      <td className="w-24 py-3"><SeverityBadge severity={f.severity} /></td>
                      <td className="py-3 pr-4"><div>{f.title}</div>
                        <div className="mt-0.5 font-mono text-xs text-mute">{f.file_path}{f.line_number ? `:${f.line_number}` : ''}</div></td>
                      <td className="hidden px-4 font-mono text-xs text-mute sm:table-cell">{f.cwe || '—'}</td>
                      <td className="hidden pr-5 font-mono text-xs text-mute sm:table-cell">{toolMeta[f.tool]?.label || f.tool}</td>
                    </tr>
                    {open === f.id && (
                      <tr className="border-b border-line/60 bg-bg2">
                        <td colSpan={5} className="px-6 py-4">
                          {f.scanner_description && <p className="mb-3 text-sm text-mute">{f.scanner_description}</p>}
                          {f.code_snippet && <pre className="overflow-x-auto rounded-lg border border-line bg-bg p-3 font-mono text-xs leading-relaxed text-slate-300">{f.code_snippet}</pre>}
                          <div className="mt-3 flex items-center justify-between font-mono text-[11px] text-slate-500"><span>rule: {f.rule_id}{f.recurrence_count > 0 ? ` · returned ${f.recurrence_count}×` : ''}</span>
                            <Link to={`/app/vulnerabilities?open=${f.id}`} className="text-violet-soft hover:underline">Full analysis + AI explanation →</Link></div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          )}
          <div className="border-t border-line px-5 py-3 text-xs text-slate-500">
            Higher is better. This is a relative risk score, not a “percent secure” rating: 100 ÷ (1 + weighted findings ÷ 100).
            Critical/high/medium/low findings weigh 12/7/3/1. Only findings from scanners marked Executed above count toward the score.
            {weightedRisk !== null && ` This scan: 12×${counts?.critical ?? 0} + 7×${counts?.high ?? 0} + 3×${counts?.medium ?? 0} + ${counts?.low ?? 0} = ${weightedRisk}; 100 ÷ (1 + ${weightedRisk} ÷ 100) = ${scan.security_score}.`}
          </div>
        </div>
      )}
    </div>
  )
}
