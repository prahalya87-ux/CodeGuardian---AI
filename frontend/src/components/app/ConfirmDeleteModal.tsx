import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import Modal from '../ui/Modal'
import { api, ApiError } from '../../lib/api'
import { Project } from '../../lib/types'

export default function ConfirmDeleteModal({ project, onClose, onDeleted }: { project: Project | null; onClose: () => void; onDeleted: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function remove() {
    if (!project) return
    setBusy(true); setError('')
    try {
      await api(`/api/projects/${project.id}`, { method: 'DELETE' })
      onDeleted()
      onClose()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete the project')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open={!!project} onClose={onClose} title="Delete project">
      <p className="text-sm text-mute">
        This permanently deletes <span className="font-medium text-ink">{project?.name}</span> along with its scans, vulnerabilities,
        tasks and history. This cannot be undone.
      </p>
      {error && <p className="mt-3 text-sm text-crit">{error}</p>}
      <div className="mt-6 flex justify-end gap-3">
        <button className="btn-ghost" onClick={onClose}>Cancel</button>
        <button className="btn bg-crit text-white hover:bg-red-400" onClick={remove} disabled={busy}>
          {busy && <Loader2 size={16} className="animate-spin" />} Delete project
        </button>
      </div>
    </Modal>
  )
}
