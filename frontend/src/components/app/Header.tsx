import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, Check, ChevronDown, FolderKanban, LogOut, Menu, Search } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useProjects } from '../../context/ProjectContext'
import { api } from '../../lib/api'
import { Notification } from '../../lib/types'

function useOutside(onOutside: () => void) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && onOutside()
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [onOutside])
  return ref
}

function ProjectSelector() {
  const { projects, selectedId, select } = useProjects()
  const [open, setOpen] = useState(false)
  const ref = useOutside(useCallback(() => setOpen(false), []))
  const current = projects.find((p) => p.id === selectedId)

  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen(!open)} className="btn-ghost max-w-[200px] py-2">
        <FolderKanban size={15} className="shrink-0 text-violet-soft" />
        <span className="truncate">{current ? current.name : 'All projects'}</span>
        <ChevronDown size={14} className="shrink-0" />
      </button>
      {open && (
        <div className="card absolute left-0 top-full z-40 mt-2 w-64 bg-elevated p-1.5">
          <button onClick={() => { select(null); setOpen(false) }} className="flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm hover:bg-card">
            All projects {selectedId === null && <Check size={14} className="text-cyan" />}
          </button>
          {projects.map((p) => (
            <button key={p.id} onClick={() => { select(p.id); setOpen(false) }} className="flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm hover:bg-card">
              <span className="truncate">{p.name}</span>
              {selectedId === p.id && <Check size={14} className="text-cyan" />}
            </button>
          ))}
          {projects.length === 0 && <div className="px-3 py-2 text-sm text-mute">No projects yet</div>}
        </div>
      )}
    </div>
  )
}

function GlobalSearch() {
  const { projects } = useProjects()
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const ref = useOutside(useCallback(() => setOpen(false), []))
  const results = q.trim() ? projects.filter((p) => p.name.toLowerCase().includes(q.toLowerCase())).slice(0, 6) : []

  return (
    <div className="relative hidden w-full max-w-sm md:block" ref={ref}>
      <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
      <input className="input py-2 pl-9" placeholder="Search projects…" value={q}
        onChange={(e) => { setQ(e.target.value); setOpen(true) }} onFocus={() => setOpen(true)} />
      {open && q.trim() && (
        <div className="card absolute left-0 right-0 top-full z-40 mt-2 bg-elevated p-1.5">
          {results.length === 0 && <div className="px-3 py-2 text-sm text-mute">No matching projects</div>}
          {results.map((p) => (
            <button key={p.id} onClick={() => { navigate(`/app/projects/${p.id}`); setQ(''); setOpen(false) }}
              className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm hover:bg-card">
              <FolderKanban size={14} className="text-violet-soft" /> {p.name}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function Notifications() {
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<Notification[]>([])
  const [unread, setUnread] = useState(0)
  const [error, setError] = useState('')
  const ref = useOutside(useCallback(() => setOpen(false), []))

  const load = useCallback(async () => {
    try {
      const r = await api<{ notifications: Notification[]; unread: number }>('/api/notifications')
      setItems(r.notifications)
      setUnread(r.unread)
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load notifications')
    }
  }, [])

  useEffect(() => {
    load()
    const t = setInterval(load, 60000)
    return () => clearInterval(t)
  }, [load])

  async function readAll() {
    try {
      await api('/api/notifications/read-all', { method: 'POST' })
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not mark notifications as read')
    }
  }

  return (
    <div className="relative" ref={ref}>
      <button aria-label="Notifications" onClick={() => setOpen(!open)} className="btn-ghost relative px-2.5 py-2">
        <Bell size={16} />
        {unread > 0 && <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-crit px-1 text-[10px] font-medium text-white">{unread}</span>}
      </button>
      {open && (
        <div className="card absolute right-0 top-full z-40 mt-2 w-80 bg-elevated">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <span className="text-sm font-medium">Notifications</span>
            {unread > 0 && <button onClick={readAll} className="text-xs text-violet-soft hover:underline">Mark all read</button>}
          </div>
          {error && <div role="alert" className="border-b border-line px-4 py-2 text-xs text-crit">{error}</div>}
          <div className="max-h-80 overflow-y-auto">
            {items.length === 0 ? (
              <div className="px-4 py-8 text-center text-sm text-mute">No notifications yet. You'll be alerted when scans finish or critical issues are found.</div>
            ) : items.map((n) => (
              <div key={n.id} className="border-b border-line/60 px-4 py-3 last:border-0">
                <div className="flex items-start gap-2">
                  {!n.is_read && <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-cyan" />}
                  <div>
                    <div className="text-sm">{n.title}</div>
                    {n.body && <div className="mt-0.5 text-xs text-mute">{n.body}</div>}
                    <div className="mt-1 font-mono text-[10px] text-slate-500">{new Date(n.created_at).toLocaleString()}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function UserMenu() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const ref = useOutside(useCallback(() => setOpen(false), []))
  const initials = (user?.full_name || '?').split(' ').map((s) => s[0]).slice(0, 2).join('').toUpperCase()

  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen(!open)} aria-label="Account" className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-violet to-cyan/70 text-xs font-semibold text-white">
        {initials}
      </button>
      {open && (
        <div className="card absolute right-0 top-full z-40 mt-2 w-60 bg-elevated p-1.5">
          <div className="border-b border-line px-3 py-2.5">
            <div className="truncate text-sm font-medium">{user?.full_name}</div>
            <div className="truncate font-mono text-xs text-mute">{user?.email}</div>
            <div className="mt-1.5 inline-block rounded border border-line px-1.5 font-mono text-[10px] uppercase text-mute">{user?.role}</div>
          </div>
          <button onClick={() => { logout(); navigate('/') }} className="mt-1 flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-mute hover:bg-card hover:text-ink">
            <LogOut size={15} /> Log out
          </button>
        </div>
      )}
    </div>
  )
}

export default function Header({ onMenu }: { onMenu: () => void }) {
  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-bg/85 px-4 backdrop-blur-lg md:px-6">
      <button className="md:hidden" aria-label="Open menu" onClick={onMenu}><Menu /></button>
      <ProjectSelector />
      <GlobalSearch />
      <div className="ml-auto flex items-center gap-3">
        <Notifications />
        <UserMenu />
      </div>
    </header>
  )
}
