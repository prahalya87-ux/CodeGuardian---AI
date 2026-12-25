import { NavLink } from 'react-router-dom'
import {
  Activity, BarChart3, Brain, CheckCheck, FileText, FlaskConical, FolderKanban, KanbanSquare,
  LayoutDashboard, LucideIcon, Plug, ScanSearch, Settings, ShieldAlert, ShieldCheck,
} from 'lucide-react'
import Logo from '../ui/Logo'

interface Item { label: string; to?: string; icon: LucideIcon; end?: boolean }

// Items without `to` are built in later phases and are shown disabled, not as fake pages.
const items: Item[] = [
  { label: 'Overview', to: '/app', icon: LayoutDashboard, end: true },
  { label: 'Projects', to: '/app/projects', icon: FolderKanban },
  { label: 'Security Scans', to: '/app/scans', icon: ScanSearch },
  { label: 'Vulnerabilities', to: '/app/vulnerabilities', icon: ShieldAlert },
  { label: 'Security Debt Intelligence', to: '/app/debt', icon: BarChart3 },
  { label: 'Security Memory', to: '/app/memory', icon: Brain },
  { label: 'Fix Verification', to: '/app/verification', icon: CheckCheck },
  { label: 'Production Gate', to: '/app/gate', icon: ShieldCheck },
  { label: 'Risk Simulator', to: '/app/simulator', icon: FlaskConical },
  { label: 'Remediation Tasks', to: '/app/tasks', icon: KanbanSquare },
  { label: 'Reports', to: '/app/reports', icon: FileText },
  { label: 'Integrations', to: '/app/integrations', icon: Plug },
  { label: 'Settings', to: '/app/settings', icon: Settings },
]

export default function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <aside className="flex h-full w-64 flex-col border-r border-line bg-bg2">
      <div className="flex h-16 items-center px-5"><Logo /></div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-3">
        {items.map((it) =>
          it.to ? (
            <NavLink key={it.label} to={it.to} end={it.end} onClick={onNavigate}
              className={({ isActive }) =>
                `group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition ${
                  isActive ? 'bg-violet/15 text-ink' : 'text-mute hover:bg-elevated hover:text-ink'
                }`}>
              {({ isActive }) => (
                <>
                  {isActive && <span className="absolute -left-3 top-1/2 h-5 w-0.5 -translate-y-1/2 rounded bg-violet" />}
                  <it.icon size={17} className={isActive ? 'text-violet-soft' : ''} />
                  {it.label}
                </>
              )}
            </NavLink>
          ) : (
            <div key={it.label} title="Coming in a later build phase" className="flex cursor-not-allowed items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-600">
              <it.icon size={17} />
              <span className="truncate">{it.label}</span>
              <span className="ml-auto rounded border border-line px-1.5 font-mono text-[9px] uppercase">Soon</span>
            </div>
          ),
        )}
      </nav>
      <div className="flex items-center gap-2 border-t border-line px-5 py-4 font-mono text-[11px] text-slate-500">
        <Activity size={12} className="text-ok" /> v1.0 · all phases built
      </div>
    </aside>
  )
}
