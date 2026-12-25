import { VerifyResult } from '../../lib/types'

const map: Record<VerifyResult, { label: string; cls: string }> = {
  pending: { label: 'Verifying…', cls: 'text-cyan border-cyan/30 bg-cyan/10' },
  verified_fixed: { label: 'Verified fixed', cls: 'text-ok border-ok/30 bg-ok/10' },
  failed: { label: 'Still present', cls: 'text-crit border-crit/30 bg-crit/10' },
  inconclusive: { label: 'Inconclusive', cls: 'text-warn border-warn/30 bg-warn/10' },
}

export default function ResultBadge({ result }: { result: VerifyResult }) {
  const m = map[result]
  return <span className={`whitespace-nowrap rounded border px-1.5 py-0.5 font-mono text-[10px] uppercase ${m.cls}`}>{m.label}</span>
}
