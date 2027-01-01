import { useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { motion } from 'framer-motion'
import Sidebar from './Sidebar'
import Header from './Header'
import { ProjectProvider, useProjects } from '../../context/ProjectContext'

function ShellContent() {
  const { error: projectError, refresh } = useProjects()
  const [drawer, setDrawer] = useState(false)
  const loc = useLocation()

  return (
    <div className="flex min-h-screen">
      <div className="sticky top-0 hidden h-screen md:block"><Sidebar /></div>
      {drawer && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 bg-black/60" onClick={() => setDrawer(false)} />
          <div className="absolute inset-y-0 left-0"><Sidebar onNavigate={() => setDrawer(false)} /></div>
        </div>
      )}
      <div className="min-w-0 flex-1">
        <Header onMenu={() => setDrawer(true)} />
        <motion.main key={loc.pathname} className="mx-auto max-w-7xl p-4 md:p-8"
          initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }}>
          {projectError ? (
            <div role="alert" className="card mx-auto max-w-xl p-6 text-center">
              <h1 className="font-display text-xl font-semibold">Projects unavailable</h1>
              <p className="mt-2 text-sm text-mute">{projectError}</p>
              <button className="btn-primary mt-4" onClick={() => void refresh()}>Retry</button>
            </div>
          ) : (
              <Outlet />
          )}
        </motion.main>
      </div>
    </div>
  )
}

export default function AppShell() {
  return <ProjectProvider><ShellContent /></ProjectProvider>
}
