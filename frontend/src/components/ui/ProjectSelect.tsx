import { Project } from '../../lib/types'

export default function ProjectSelect({ projects, value, onChange }: { projects: Project[]; value: number | null; onChange: (id: number) => void }) {
  return (
    <select className="input w-auto max-w-[260px] py-2 pr-8 text-sm" value={value ?? ''} onChange={(e) => onChange(Number(e.target.value))} aria-label="Project">
      {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
    </select>
  )
}
