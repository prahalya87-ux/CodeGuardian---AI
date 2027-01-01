import { ChangeEvent, DragEvent, InputHTMLAttributes, useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AlertCircle, GitBranch, History, Loader2, UploadCloud } from 'lucide-react'
import { api, apiUpload, ApiError } from '../../lib/api'
import { Project, Scan } from '../../lib/types'
import EmptyState from '../ui/EmptyState'
import Skeleton from '../ui/Skeleton'
import { ScanBadge } from '../../pages/app/Projects'

const active = (s: Scan) => s.status === 'queued' || s.status === 'running'
const MAX_UPLOAD_BYTES = 300 * 1024 * 1024
const IGNORED_FOLDER_NAMES = new Set(['.git', 'node_modules', 'venv', '.venv', '__pycache__', '.tox', '.mypy_cache', 'site-packages'])
const folderInputAttributes = { webkitdirectory: '' } as InputHTMLAttributes<HTMLInputElement> & { webkitdirectory: string }

export default function ScanPanel({ project, onFinished }: { project: Project; onFinished: () => void }) {
  const [scans, setScans] = useState<Scan[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [historyError, setHistoryError] = useState('')
  const [drag, setDrag] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const folderInput = useRef<HTMLInputElement>(null)
  const wasActive = useRef(false)
  const canScan = project.my_role !== 'viewer'

  const load = useCallback(async () => {
    try {
      const r = await api<{ scans: Scan[] }>(`/api/projects/${project.id}/scans`)
      setScans(r.scans)
      setHistoryError('')
      const running = r.scans.some(active)
      if (wasActive.current && !running) onFinished()
      wasActive.current = running
    } catch (e) {
      setHistoryError(e instanceof ApiError ? e.message : 'Could not load scan history')
    }
  }, [project.id, onFinished])

  useEffect(() => { load() }, [load])
  useEffect(() => {
    if (!scans?.some(active)) return
    const t = setInterval(load, 2000)
    return () => clearInterval(t)
  }, [scans, load])

  async function sendUpload(form: FormData, endpoint = '') {
    setBusy(true)
    try {
      await apiUpload(`/api/projects/${project.id}/scans${endpoint}`, form)
      wasActive.current = true
      await load()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Upload failed')
    } finally {
      setBusy(false)
    }
  }

  async function uploadZip(file: File) {
    setError('')
    if (!file.name.toLowerCase().endsWith('.zip')) return setError('Only .zip archives are supported.')
    if (file.size > MAX_UPLOAD_BYTES) return setError('The archive is larger than the 300 MB upload limit.')
    const form = new FormData()
    form.append('file', file)
    await sendUpload(form)
  }

  async function uploadFolder(files: File[]) {
    setError('')
    const selected = files.filter((file) => !file.webkitRelativePath.split('/').some((part) => IGNORED_FOLDER_NAMES.has(part.toLowerCase())))
    if (!selected.length) return setError('The selected folder has no files that can be scanned.')
    if (selected.some((file) => !file.webkitRelativePath)) return setError('Choose a folder so its file paths are preserved.')
    if (selected.reduce((total, file) => total + file.size, 0) > MAX_UPLOAD_BYTES)
      return setError('The selected folder is larger than the 300 MB upload limit.')

    const form = new FormData()
    form.append('paths', JSON.stringify(selected.map((file) => file.webkitRelativePath)))
    selected.forEach((file) => form.append('files', file, file.name))
    await sendUpload(form, '/folder')
  }

  async function scanGithub() {
    setError(''); setBusy(true)
    try {
      await api(`/api/projects/${project.id}/scans/github`, { method: 'POST' })
      wasActive.current = true
      await load()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not start the scan')
    } finally {
      setBusy(false)
    }
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault(); setDrag(false)
    const f = e.dataTransfer.files?.[0]
    if (f) uploadZip(f)
  }

  const running = scans?.some(active)
  const scored = (scans || []).filter((s) => s.security_score !== null && (s.status === 'completed' || s.status === 'partial')).reverse()
  const trend = scored.map((s) => ({ name: `#${s.id}`, score: s.security_score }))

  return (
    <div className="space-y-6">
      {canScan && (
        <div className="card p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-display text-base font-medium">Run a security scan</h2>
            {running && <span className="flex items-center gap-2 font-mono text-xs text-cyan"><Loader2 size={13} className="animate-spin" /> scan in progress</span>}
          </div>
          {error && <div className="mb-4 flex items-start gap-2 rounded-lg border border-crit/30 bg-crit/10 p-3 text-sm text-crit"><AlertCircle size={16} className="mt-0.5 shrink-0" />{error}</div>}
          <div className="grid gap-4 md:grid-cols-[2fr_1fr]">
            <div onDragOver={(e) => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)} onDrop={onDrop}
              onClick={() => !busy && !running && input.current?.click()}
              className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-4 py-8 text-center transition ${drag ? 'border-violet bg-violet/10' : 'border-line hover:border-violet/50'} ${busy || running ? 'pointer-events-none opacity-60' : ''}`}>
              <UploadCloud className="mb-2 text-violet-soft" />
              <div className="text-sm">Drop a <span className="font-mono">.zip</span> here, or choose a ZIP or source folder</div>
              <div className="mt-1 text-xs text-mute">Python, JavaScript, TypeScript, Java · uploads up to 300 MB</div>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <button type="button" className="btn-ghost" disabled={busy || !!running}
                  onClick={(e) => { e.stopPropagation(); input.current?.click() }}>Choose ZIP</button>
                <button type="button" className="btn-primary" disabled={busy || !!running}
                  onClick={(e) => { e.stopPropagation(); folderInput.current?.click() }}>Select folder</button>
              </div>
              <input ref={input} type="file" accept=".zip" hidden onClick={(e) => e.stopPropagation()}
                onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadZip(f); e.target.value = '' }} />
              <input ref={folderInput} {...folderInputAttributes} type="file" multiple hidden onClick={(e) => e.stopPropagation()}
                onChange={(e: ChangeEvent<HTMLInputElement>) => {
                  const files = e.currentTarget.files ? Array.from(e.currentTarget.files) : []
                  e.currentTarget.value = ''
                  if (files.length) uploadFolder(files)
                }} />
            </div>
            <div className="flex flex-col justify-center rounded-lg border border-line p-4">
              <div className="flex items-center gap-2 text-sm"><GitBranch size={15} className="text-cyan" /> GitHub repository</div>
              <p className="mt-1 truncate font-mono text-xs text-mute">{project.repo_url ? project.repo_url.replace('https://github.com/', '') : 'No repository URL set'}</p>
              <button className="btn-ghost mt-3" disabled={!project.repo_url || busy || !!running} onClick={scanGithub}>
                {busy ? <Loader2 size={15} className="animate-spin" /> : <GitBranch size={15} />} Scan repository
              </button>
              <p className="mt-2 text-[11px] text-slate-500">{project.repo_url ? 'Public repositories only (latest default branch).' : 'Add a public GitHub URL with Edit project to enable repository scans.'}</p>
            </div>
          </div>
        </div>
      )}

      {trend.length >= 2 && (
        <div className="card p-5">
          <div className="mb-3 text-sm text-mute">Security score across scans <span className="text-slate-500">(higher is better)</span></div>
          <div className="h-44">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trend}>
                <CartesianGrid stroke="rgba(148,163,184,0.1)" vertical={false} />
                <XAxis dataKey="name" stroke="#475569" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis domain={[0, 100]} stroke="#475569" fontSize={11} tickLine={false} axisLine={false} width={30} />
                <Tooltip contentStyle={{ background: '#242D26', border: '1px solid rgba(148,163,184,.2)', borderRadius: 8, fontSize: 12 }} />
                <Line type="monotone" dataKey="score" stroke="#6DD7B0" strokeWidth={2} dot={{ r: 3, fill: '#6DD7B0' }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      <div className="card overflow-hidden">
        <div className="border-b border-line px-5 py-3.5 font-display text-base font-medium">Scan history</div>
        {historyError ? <div role="alert" className="p-5 text-sm text-crit">{historyError}</div>
        : scans === null ? (
          <div className="space-y-2 p-5">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10" />)}</div>
        ) : scans.length === 0 ? (
          <EmptyState icon={History} title="No scans yet" text="Upload a ZIP or scan the linked GitHub repository. Results are recorded here so scores can be compared over time." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="text-left text-xs uppercase tracking-wider text-mute">
                <tr className="border-b border-line">
                  <th className="px-5 py-2.5 font-medium">Scan</th><th className="py-2.5 font-medium">Status</th>
                  <th className="py-2.5 font-medium">Score</th><th className="py-2.5 font-medium">Findings</th>
                  <th className="py-2.5 font-medium">Files</th><th className="py-2.5 font-medium">Duration</th>
                  <th className="px-5 py-2.5 font-medium">Started</th>
                </tr>
              </thead>
              <tbody>
                {scans.map((s, i) => {
                  const prev = scans.slice(i + 1).find((x) => x.security_score !== null)
                  const delta = s.security_score !== null && prev ? s.security_score - (prev.security_score as number) : null
                  return (
                    <tr key={s.id} className="border-b border-line/60 last:border-0 hover:bg-elevated">
                      <td className="px-5 py-3"><Link to={`/app/scans/${s.id}`} className="font-mono text-violet-soft hover:underline">#{s.id}</Link>
                        <span className="ml-2 text-xs text-mute">{s.source === 'github' ? 'GitHub' : s.source_label}</span>
                        {s.purpose === 'verification' && <span className="ml-2 rounded border border-cyan/30 px-1 font-mono text-[9px] uppercase text-cyan">fix check</span>}</td>
                      <td><ScanBadge status={s.status} /></td>
                      <td className="tabular-nums">{s.security_score ?? '—'}
                        {delta !== null && delta !== 0 && <span className={`ml-1.5 font-mono text-xs ${delta > 0 ? 'text-ok' : 'text-crit'}`}>{delta > 0 ? '▲' : '▼'}{Math.abs(delta)}</span>}</td>
                      <td className="tabular-nums">{active(s) ? '…' : s.total_findings}</td>
                      <td className="tabular-nums">{active(s) ? '…' : s.files_scanned}</td>
                      <td className="font-mono text-xs text-mute">{s.duration_seconds !== null ? `${s.duration_seconds}s` : '—'}</td>
                      <td className="px-5 text-xs text-mute">{new Date(s.created_at).toLocaleString()}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
