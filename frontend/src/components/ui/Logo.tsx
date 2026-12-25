import { ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'

export default function Logo() {
  return (
    <Link to="/" className="flex items-center gap-2.5">
      <span className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-violet to-cyan/80 shadow-glow">
        <ShieldCheck size={18} className="text-white" />
      </span>
      <span className="font-display text-[17px] font-semibold tracking-tight">
        CodeGuardian <span className="text-violet-soft">AI</span>
      </span>
    </Link>
  )
}
