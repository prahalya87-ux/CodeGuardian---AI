import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react'

/** Change in security debt: an increase is bad (red), a decrease is good (green). */
export default function Delta({ value, suffix = '' }: { value: number | null | undefined; suffix?: string }) {
  if (value === null || value === undefined) return <span className="font-mono text-xs text-slate-500">first measurement</span>
  if (value === 0) return <span className="flex items-center gap-1 font-mono text-xs text-mute"><Minus size={13} /> no change</span>
  const worse = value > 0
  const Icon = worse ? ArrowUpRight : ArrowDownRight
  return <span className={`flex items-center gap-1 font-mono text-xs ${worse ? 'text-crit' : 'text-ok'}`}><Icon size={13} />{Math.abs(value)}{suffix} {worse ? 'higher' : 'lower'} than previous scan</span>
}
