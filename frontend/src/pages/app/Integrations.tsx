import { FormEvent, useCallback, useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, Copy, GitBranch, KeyRound, Loader2, Plus, Sparkles, Trash2, XCircle } from 'lucide-react'
import { api, ApiError } from '../../lib/api'
import { ToolInfo, toolLabel } from '../../lib/types'
import { useActiveProject } from '../../lib/useActiveProject'
import ProjectSelect from '../../components/ui/ProjectSelect'
import Skeleton from '../../components/ui/Skeleton'

interface Scanners { tools: ToolInfo[]; config: { semgrep_config: string; tool_timeout_seconds: number; max_zip_mb: number; max_zip_files: number }; ai: { configured: boolean; model: string } }
interface Token { id: number; name: string; token_prefix: string; last_used_at: string | null; created_at: string }

const workflow = (origin: string) => `name: CodeGuardian security gate
on: [push, pull_request]
jobs:
  gate:
    runs-on: ubuntu-latest
    env:
      CG_URL: ${origin}                      # must be reachable from GitHub
      CG_TOKEN: \${{ secrets.CODEGUARDIAN_TOKEN }}
    steps:
      - uses: actions/checkout@v4
      - name: Upload source for scanning
        run: |
          zip -qr source.zip . -x '.git/*'
          ID=$(curl -sf -H "X-CodeGuardian-Token: $CG_TOKEN" -F file=@source.zip "$CG_URL/api/gate/scan" | jq -r .scan_id)
          echo "SCAN_ID=$ID" >> "$GITHUB_ENV"
      - name: Wait for the scan
        run: |
          for i in $(seq 1 60); do
            S=$(curl -sf -H "X-CodeGuardian-Token: $CG_TOKEN" "$CG_URL/api/gate/scan/$SCAN_ID" | jq -r .status)
            if [ "$S" = "completed" ] || [ "$S" = "partial" ]; then exit 0; fi
            if [ "$S" = "failed" ]; then echo "Scan failed"; exit 1; fi
            sleep 10
          done
          echo "Timed out waiting for the scan"; exit 1
      - name: Evaluate the gate
        run: |
          R=$(curl -sf -X POST -H "X-CodeGuardian-Token: $CG_TOKEN" -H 'Content-Type: application/json' \\
              -d "{\\"ref\\":\\"$GITHUB_SHA\\"}" "$CG_URL/api/gate/evaluate")
          echo "$R" | jq .
          [ "$(echo "$R" | jq -r .result)" != "BLOCKED" ]
`

export default function Integrations() {
  const { pid, setPid, projects, project } = useActiveProject()
  const [sc, setSc] = useState<Scanners | null>(null)
  const [tokens, setTokens] = useState<Token[]>([])
  const [name, setName] = useState('')
  const [fresh, setFresh] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState('')
  const owner = project?.my_role === 'owner'

  useEffect(() => { api<Scanners>('/api/settings/scanners').then(setSc).catch(() => {}) }, [])
  const loadTokens = useCallback(() => {
    if (!pid || !owner) { setTokens([]); return }
    api<{ tokens: Token[] }>(`/api/projects/${pid}/tokens`).then((r) => setTokens(r.tokens)).catch(() => {})
  }, [pid, owner])
  useEffect(() => { setFresh(''); loadTokens() }, [loadTokens])

  async function create(e: FormEvent) {
    e.preventDefault(); setError(''); setBusy(true)
    try { const r = await api<{ token: string }>(`/api/projects/${pid}/tokens`, { method: 'POST', body: JSON.stringify({ name }) }); setFresh(r.token); setName(''); loadTokens() }
    catch (err) { setError(err instanceof ApiError ? (err.fields?.name || err.message) : 'Could not create the token') } finally { setBusy(false) }
  }
  async function revoke(id: number) { await api(`/api/projects/${pid}/tokens/${id}`, { method: 'DELETE' }); loadTokens() }
  const copy = async (text: string, key: string) => { try { await navigator.clipboard.writeText(text); setCopied(key); setTimeout(() => setCopied(''), 1500) } catch { /* clipboard unavailable */ } }

  return (
    <div className="space-y-6">
      <div><h1 className="font-display text-2xl font-semibold">Integrations</h1><p className="mt-1 text-sm text-mute">Scanners, AI, GitHub and CI/CD, with their real status.</p></div>

      <section className="card overflow-hidden"><h2 className="border-b border-line px-5 py-3.5 font-display text-base font-medium">Security scanners</h2>
        {!sc ? <div className="space-y-2 p-5"><Skeleton className="h-10" /><Skeleton className="h-10" /></div> : (
          <>{sc.tools.map((t) => (
            <div key={t.name} className="flex flex-wrap items-center gap-x-5 gap-y-1 border-b border-line/60 px-5 py-3 last:border-0">
              <div className="w-36"><div className="font-mono text-sm">{toolLabel(t.name)}</div><div className="text-xs text-mute">{t.purpose}</div></div>
              <div className={`flex w-32 items-center gap-1.5 text-xs ${t.installed ? 'text-ok' : 'text-warn'}`}>{t.installed ? <CheckCircle2 size={14} /> : <XCircle size={14} />}{t.installed ? 'Installed' : 'Not installed'}</div>
              <div className="min-w-0 flex-1 truncate font-mono text-xs text-mute">{t.installed ? t.version : `Install: ${t.hint}`}</div></div>))}
            <div className="border-t border-line bg-bg2 px-5 py-3 font-mono text-xs text-mute">semgrep rules: {sc.config.semgrep_config} · tool timeout {sc.config.tool_timeout_seconds}s · uploads ≤ 50 MB, extracted ≤ {sc.config.max_zip_mb} MB / {sc.config.max_zip_files} files (set in backend/.env)</div></>)}
      </section>

      <section className="card p-5"><h2 className="mb-3 flex items-center gap-2 font-display text-base font-medium"><Sparkles size={16} className="text-violet-soft" /> AI explanations</h2>
        {!sc ? <Skeleton className="h-6" /> : sc.ai.configured ? <p className="flex items-center gap-2 text-sm text-ok"><CheckCircle2 size={15} /> Configured · model <span className="font-mono">{sc.ai.model}</span></p>
          : <p className="flex items-center gap-2 text-sm text-warn"><AlertTriangle size={15} /> No API key set. Explanations fall back to scanner information. Add <span className="font-mono">ANTHROPIC_API_KEY</span> to backend/.env.</p>}</section>

      <section className="card p-5"><h2 className="mb-3 flex items-center gap-2 font-display text-base font-medium"><GitBranch size={16} className="text-cyan" /> GitHub repositories</h2>
        <p className="mb-3 text-sm text-mute">Public repositories are cloned with Git and scanned. Private repositories are not supported in this build.</p>
        <div className="divide-y divide-line/60">{projects.map((p) => (
          <div key={p.id} className="flex items-center justify-between gap-3 py-2 text-sm"><span>{p.name}</span><span className="truncate font-mono text-xs text-mute">{p.repo_url ? p.repo_url.replace('https://github.com/', '') : 'not linked (edit the project to add a URL)'}</span></div>))}
          {projects.length === 0 && <p className="py-2 text-sm text-mute">No projects yet.</p>}</div></section>

      <section className="card p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><h2 className="flex items-center gap-2 font-display text-base font-medium"><KeyRound size={16} className="text-warn" /> CI/CD: GitHub Actions gate</h2>
          <ProjectSelect projects={projects} value={pid} onChange={setPid} /></div>
        {!owner ? <p className="text-sm text-mute">Only the project owner can manage CI tokens.</p> : (
          <>
            <p className="mb-4 text-sm text-mute">A token lets a pipeline upload source, wait for the scan, then ask the gate for PASS / WARNING / BLOCKED. A blocked result fails the job.</p>
            {fresh && <div className="mb-4 rounded-lg border border-warn/30 bg-warn/10 p-3"><div className="mb-1 text-xs text-warn">Copy this token now. It cannot be shown again.</div>
              <div className="flex items-center gap-2"><code className="flex-1 break-all font-mono text-xs">{fresh}</code><button className="btn-ghost px-2 py-1.5" onClick={() => copy(fresh, 'tok')} aria-label="Copy token">{copied === 'tok' ? <CheckCircle2 size={14} className="text-ok" /> : <Copy size={14} />}</button></div></div>}
            <form onSubmit={create} className="mb-4 flex flex-wrap gap-2"><input className="input max-w-xs py-2 text-sm" placeholder="Token name, e.g. github-actions" value={name} onChange={(e) => setName(e.target.value)} />
              <button className="btn-primary py-2" disabled={busy}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />} Create token</button></form>
            {error && <p className="mb-3 text-xs text-crit">{error}</p>}
            {tokens.length > 0 && <div className="mb-5 divide-y divide-line/60 rounded-lg border border-line">{tokens.map((t) => (
              <div key={t.id} className="flex items-center gap-3 px-4 py-2.5 text-sm"><span className="flex-1">{t.name}</span><span className="font-mono text-xs text-mute">{t.token_prefix}…</span>
                <span className="text-xs text-slate-500">{t.last_used_at ? `used ${new Date(t.last_used_at).toLocaleDateString()}` : 'never used'}</span>
                <button aria-label={`Revoke ${t.name}`} onClick={() => revoke(t.id)} className="text-mute hover:text-crit"><Trash2 size={14} /></button></div>))}</div>}
            <div className="mb-2 flex items-center justify-between text-xs text-mute"><span>Workflow file: <span className="font-mono">.github/workflows/codeguardian.yml</span></span>
              <button className="flex items-center gap-1 hover:text-ink" onClick={() => copy(workflow(window.location.origin.replace(':5173', ':5000')), 'wf')}>{copied === 'wf' ? <CheckCircle2 size={13} className="text-ok" /> : <Copy size={13} />} Copy</button></div>
            <pre className="overflow-x-auto rounded-lg border border-line bg-bg p-3 font-mono text-[11px] leading-relaxed text-slate-300">{workflow(window.location.origin.replace(':5173', ':5000'))}</pre>
            <p className="mt-2 text-xs text-slate-500">Save the token as the repository secret <span className="font-mono">CODEGUARDIAN_TOKEN</span>. GitHub's runners must be able to reach <span className="font-mono">CG_URL</span>, so a backend on localhost needs a public URL or tunnel.</p>
          </>)}
      </section>
    </div>
  )
}
