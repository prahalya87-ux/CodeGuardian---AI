import { Severity } from '../../lib/types'

const styles: Record<Severity, string> = {
  critical: 'text-crit border-crit/30 bg-crit/10',
  high: 'text-warn border-warn/30 bg-warn/10',
  medium: 'text-cyan border-cyan/30 bg-cyan/10',
  low: 'text-violet-soft border-violet/30 bg-violet/10',
}

export default function SeverityBadge({ severity }: { severity: Severity }) {
  return <span className={`rounded border px-1.5 py-0.5 font-mono text-[10px] uppercase ${styles[severity]}`}>{severity}</span>
}
