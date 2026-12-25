import { FormEvent, useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import Modal from '../ui/Modal'
import { api, ApiError } from '../../lib/api'
import { LANGUAGES, Project } from '../../lib/types'

interface Props {
  open: boolean
  project?: Project | null // present = edit mode
  onClose: () => void
  onSaved: (p: Project) => void
}

export default function ProjectFormModal({ open, project, onClose, onSaved }: Props) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [repo, setRepo] = useState('')
  const [langs, setLangs] = useState<string[]>([])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  // reset the form each time the modal opens
  useEffect(() => {
    if (!open) return
    setName(project?.name || '')
    setDescription(project?.description || '')
    setRepo(project?.repo_url || '')
    setLangs(project?.languages || [])
    setErrors({}); setError('')
  }, [open, project])

  const toggle = (l: string) => setLangs((cur) => (cur.includes(l) ? cur.filter((x) => x !== l) : [...cur, l]))

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    const v: Record<string, string> = {}
    if (name.trim().length < 2) v.name = 'Project name must be at least 2 characters'
    if (repo.trim() && !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+?(\.git)?\/?$/.test(repo.trim()))
      v.repo_url = 'Enter a GitHub URL like https://github.com/owner/repo'
    setErrors(v)
    if (Object.keys(v).length) return

    setBusy(true)
    try {
      const body = JSON.stringify({ name, description, repo_url: repo, languages: langs })
      const r = project
        ? await api<{ project: Project }>(`/api/projects/${project.id}`, { method: 'PUT', body })
        : await api<{ project: Project }>('/api/projects', { method: 'POST', body })
      onSaved(r.project)
      onClose()
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fields || {})
        if (!err.fields) setError(err.message)
      } else setError('Could not save the project')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={project ? 'Edit project' : 'Create project'}>
      <form onSubmit={submit} noValidate className="space-y-4">
        {error && <div className="rounded-lg border border-crit/30 bg-crit/10 p-3 text-sm text-crit">{error}</div>}
        <div>
          <label className="mb-1.5 block text-sm text-mute" htmlFor="pname">Project name</label>
          <input id="pname" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Payments API" autoFocus />
          {errors.name && <p className="mt-1 text-xs text-crit">{errors.name}</p>}
        </div>
        <div>
          <label className="mb-1.5 block text-sm text-mute" htmlFor="pdesc">Description <span className="text-slate-500">(optional)</span></label>
          <textarea id="pdesc" rows={3} className="input resize-none" value={description} onChange={(e) => setDescription(e.target.value)} />
          {errors.description && <p className="mt-1 text-xs text-crit">{errors.description}</p>}
        </div>
        <div>
          <label className="mb-1.5 block text-sm text-mute" htmlFor="prepo">GitHub repository URL <span className="text-slate-500">(optional)</span></label>
          <input id="prepo" className="input font-mono text-xs" value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="https://github.com/owner/repo" />
          {errors.repo_url && <p className="mt-1 text-xs text-crit">{errors.repo_url}</p>}
        </div>
        <div>
          <div className="mb-1.5 text-sm text-mute">Languages</div>
          <div className="flex flex-wrap gap-2">
            {LANGUAGES.map((l) => (
              <button type="button" key={l} onClick={() => toggle(l)}
                className={`rounded-md border px-3 py-1.5 font-mono text-xs transition ${langs.includes(l) ? 'border-violet bg-violet/15 text-ink' : 'border-line text-mute hover:border-slate-500/50'}`}>
                {l}
              </button>
            ))}
          </div>
          {errors.languages && <p className="mt-1 text-xs text-crit">{errors.languages}</p>}
        </div>
        <div className="flex justify-end gap-3 pt-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={busy}>
            {busy && <Loader2 size={16} className="animate-spin" />} {project ? 'Save changes' : 'Create project'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
