import { VulnStatus } from '../../lib/types'

const map: Record<VulnStatus, { label: string; cls: string }> = {
  open: { label: 'Open', cls: 'text-crit border-crit/30 bg-crit/10' },
  in_progress: { label: 'In progress', cls: 'text-warn border-warn/30 bg-warn/10' },
  awaiting_verification: { label: 'Awaiting verification', cls: 'text-cyan border-cyan/30 bg-cyan/10' },
  verified_fixed: { label: 'Verified fixed', cls: 'text-ok border-ok/30 bg-ok/10' },
  reopened: { label: 'Reopened', cls: 'text-violet-soft border-violet/40 bg-violet/10' },
}

export default function StatusBadge({ status }: { status: VulnStatus }) {
  const m = map[status]
  return <span className={`whitespace-nowrap rounded border px-1.5 py-0.5 font-mono text-[10px] uppercase ${m.cls}`}>{m.label}</span>
}
