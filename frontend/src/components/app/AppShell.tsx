import { useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { motion } from 'framer-motion'
import Sidebar from './Sidebar'
import Header from './Header'
import { ProjectProvider } from '../../context/ProjectContext'

export default function AppShell() {
  const [drawer, setDrawer] = useState(false)
  const loc = useLocation()

  return (
    <ProjectProvider>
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
              <Outlet />
            </motion.main>
        </div>
      </div>
    </ProjectProvider>
  )
}
