import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Menu, X } from 'lucide-react'
import Logo from '../ui/Logo'

const links = [
  { label: 'Product', href: '#product' },
  { label: 'Features', href: '#features' },
  { label: 'How It Works', href: '#how-it-works' },
  { label: 'Documentation', href: '/docs' },
]

export default function Navbar() {
  const [scrolled, setScrolled] = useState(false)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12)
    onScroll()
    window.addEventListener('scroll', onScroll)
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 transition ${
        scrolled || open ? 'border-b border-line bg-bg/85 backdrop-blur-lg' : ''
      }`}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-5">
        <Logo />
        <nav className="hidden items-center gap-8 md:flex">
          {links.map((l) => (
            l.href.startsWith('/') ? (
              <Link key={l.href} to={l.href} className="text-sm text-mute transition hover:text-ink">{l.label}</Link>
            ) : (
              <a key={l.href} href={l.href} className="text-sm text-mute transition hover:text-ink">{l.label}</a>
            )
          ))}
        </nav>
        <div className="hidden items-center gap-3 md:flex">
          <Link to="/login" className="btn-ghost py-2">Login</Link>
          <Link to="/register" className="btn-primary py-2">Get Started</Link>
        </div>
        <button className="md:hidden" aria-label="Menu" onClick={() => setOpen(!open)}>
          {open ? <X /> : <Menu />}
        </button>
      </div>
      {open && (
        <div className="space-y-1 border-t border-line px-5 pb-5 pt-3 md:hidden">
          {links.map((l) => (
            l.href.startsWith('/') ? (
              <Link key={l.href} to={l.href} onClick={() => setOpen(false)} className="block py-2 text-mute">{l.label}</Link>
            ) : (
              <a key={l.href} href={l.href} onClick={() => setOpen(false)} className="block py-2 text-mute">{l.label}</a>
            )
          ))}
          <div className="flex gap-3 pt-3">
            <Link to="/login" className="btn-ghost flex-1">Login</Link>
            <Link to="/register" className="btn-primary flex-1">Get Started</Link>
          </div>
        </div>
      )}
    </header>
  )
}
