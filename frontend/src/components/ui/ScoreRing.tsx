import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'

function useCountUp(target: number, ms = 900) {
  const [v, setV] = useState(0)
  useEffect(() => {
    let raf = 0
    const start = performance.now()
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / ms)
      setV(Math.round(target * (1 - Math.pow(1 - p, 3))))
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, ms])
  return v
}

export default function ScoreRing({ value, size = 150 }: { value: number | null; size?: number }) {
  const shown = useCountUp(value ?? 0)
  const r = 52, c = 2 * Math.PI * r
  const color = value === null ? '#475569' : value > 75 ? '#22C55E' : value > 55 ? '#F59E0B' : '#EF4444'
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg viewBox="0 0 120 120" className="-rotate-90">
        <circle cx="60" cy="60" r={r} fill="none" stroke="rgba(148,163,184,0.12)" strokeWidth="8" />
        <motion.circle cx="60" cy="60" r={r} fill="none" stroke={color} strokeWidth="8" strokeLinecap="round" strokeDasharray={c}
          initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - (value ?? 0) / 100) }} transition={{ duration: 0.9, ease: 'easeOut' }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          <div className="font-display text-4xl font-semibold tabular-nums">{value === null ? '—' : shown}</div>
          <div className="text-[10px] uppercase tracking-wider text-mute">out of 100</div>
        </div>
      </div>
    </div>
  )
}
