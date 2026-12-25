import Navbar from '../components/landing/Navbar'
import Hero from '../components/landing/Hero'
import { Features, HowItWorks, Integrations, Lifecycle, Problem } from '../components/landing/Sections'
import DashboardPreview from '../components/landing/DashboardPreview'
import { Cta, Footer } from '../components/landing/CtaFooter'

export default function Landing() {
  return (
    <div className="min-h-screen">
      <Navbar />
      <Hero />
      <Problem />
      <HowItWorks />
      <Features />
      <Lifecycle />
      <Integrations />
      <DashboardPreview />
      <Cta />
      <Footer />
    </div>
  )
}
