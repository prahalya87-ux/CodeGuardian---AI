import { Navigate, Route, Routes } from 'react-router-dom'
import { ReactNode } from 'react'
import { useAuth } from './context/AuthContext'
import Landing from './pages/Landing'
import Login from './pages/Login'
import Register from './pages/Register'
import ForgotPassword from './pages/ForgotPassword'
import ResetPassword from './pages/ResetPassword'
import AppShell from './components/app/AppShell'
import Overview from './pages/app/Overview'
import Projects from './pages/app/Projects'
import ProjectDetail from './pages/app/ProjectDetail'
import Scans from './pages/app/Scans'
import ScanDetail from './pages/app/ScanDetail'
import Vulnerabilities from './pages/app/Vulnerabilities'
import DebtIntelligence from './pages/app/DebtIntelligence'
import SecurityMemory from './pages/app/SecurityMemory'
import Tasks from './pages/app/Tasks'
import FixVerification from './pages/app/FixVerification'
import Simulator from './pages/app/Simulator'
import Gate from './pages/app/Gate'
import Reports from './pages/app/Reports'
import Integrations from './pages/app/Integrations'
import Settings from './pages/app/Settings'
import Docs from './pages/Docs'

function Protected({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth()
  if (loading) return <div className="grid min-h-screen place-items-center text-mute">Loading…</div>
  return user ? <>{children}</> : <Navigate to="/login" replace />
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/docs" element={<Docs />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/app" element={<Protected><AppShell /></Protected>}>
        <Route index element={<Overview />} />
        <Route path="projects" element={<Projects />} />
        <Route path="projects/:id" element={<ProjectDetail />} />
        <Route path="scans" element={<Scans />} />
        <Route path="scans/:id" element={<ScanDetail />} />
        <Route path="vulnerabilities" element={<Vulnerabilities />} />
        <Route path="debt" element={<DebtIntelligence />} />
        <Route path="memory" element={<SecurityMemory />} />
        <Route path="tasks" element={<Tasks />} />
        <Route path="verification" element={<FixVerification />} />
        <Route path="simulator" element={<Simulator />} />
        <Route path="gate" element={<Gate />} />
        <Route path="reports" element={<Reports />} />
        <Route path="integrations" element={<Integrations />} />
        <Route path="settings" element={<Settings />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
