import { LucideIcon } from 'lucide-react'
import { ReactNode } from 'react'

export default function EmptyState({ icon: Icon, title, text, action }: { icon: LucideIcon; title: string; text: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <span className="mb-4 grid h-12 w-12 place-items-center rounded-xl border border-line bg-elevated">
        <Icon size={22} className="text-violet-soft" />
      </span>
      <h3 className="font-display text-base font-medium">{title}</h3>
      <p className="mt-1.5 max-w-sm text-sm text-mute">{text}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}
