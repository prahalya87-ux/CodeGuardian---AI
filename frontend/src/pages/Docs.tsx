import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import Logo from '../components/ui/Logo'

const Code = ({ children }: { children: string }) => <pre className="my-3 overflow-x-auto rounded-lg border border-line bg-bg p-3 font-mono text-xs leading-relaxed text-slate-300">{children}</pre>
const H = ({ id, children }: { id: string; children: string }) => <h2 id={id} className="mb-3 mt-12 scroll-mt-24 font-display text-2xl font-semibold">{children}</h2>
const toc = [['quick-start', 'Quick start'], ['scanning', 'Scanning'], ['debt', 'Security debt'], ['verification', 'Fix verification'], ['gate', 'Security gate & CI'], ['api', 'API'], ['limits', 'Limits']]

export default function Docs() {
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-line bg-bg/85 backdrop-blur-lg">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5"><Logo /><Link to="/" className="flex items-center gap-1.5 text-sm text-mute hover:text-ink"><ArrowLeft size={14} /> Back to site</Link></div></header>
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-10 lg:grid-cols-[200px_1fr]">
        <nav className="hidden lg:block"><div className="sticky top-24 space-y-2 text-sm">{toc.map(([id, l]) => <a key={id} href={`#${id}`} className="block text-mute hover:text-ink">{l}</a>)}</div></nav>
        <main className="max-w-3xl text-sm leading-relaxed text-slate-300">
          <h1 className="font-display text-4xl font-semibold text-ink">Documentation</h1>
          <p className="mt-3 text-mute">How CodeGuardian AI measures, tracks and verifies security debt.</p>

          <H id="quick-start">Quick start</H>
          <ol className="list-decimal space-y-2 pl-5">
            <li>Create an account and a project. Add a GitHub URL if you want repository scans.</li>
            <li>Open the project, then select a source folder, upload a ZIP, or scan its linked public GitHub repository.</li>
            <li>Review findings under <b>Vulnerabilities</b>. Open one for the scanner details and an optional AI explanation.</li>
            <li>Create a remediation task, assign it, and move it to <b>In Progress</b>.</li>
            <li>Submit the fix under <b>Fix Verification</b>. It becomes <i>Verified</i> only if the re-scan confirms it.</li>
            <li>Check the <b>Production Gate</b> for PASS / WARNING / BLOCKED.</li>
          </ol>
          <p className="mt-3">For a demo with history, run <span className="font-mono text-ink">python seed_demo.py you@email.com</span> in <span className="font-mono">backend/</span>. It creates a project clearly labelled as synthetic demo data.</p>

          <H id="scanning">Scanning</H>
          <p>Choose a ZIP or select a source folder in the project scanner, or link a public GitHub URL in project settings and scan its latest default branch. Semgrep runs static analysis when installed; otherwise, the CodeGuardian built-in scanner runs and is reported as <code>builtin</code>, not Semgrep. Bandit checks Python, Gitleaks detects and redacts secrets, and OSV Scanner checks dependencies. Each tool is reported as Executed, Skipped, Not installed or Failed. A scan where some tools did not run is <i>partial</i>; a scan where none ran is <i>failed</i>. Uploaded code is only read by the analysers and is never executed.</p>
          <p className="mt-3">Findings are normalised to critical, high, medium or low, de-duplicated, and fingerprinted by rule, file and flagged code so they are tracked across scans. The score is <code>round(100 / (1 + weighted findings / 100))</code>, with critical/high/medium/low weights of 12/7/3/1. It reflects findings from scanners that ran, not a percent-secure rating.</p>

          <H id="debt">Security debt</H>
          <p>Each unresolved finding adds <span className="font-mono text-ink">base × age × exposure × recurrence</span>.</p>
          <Code>{`base        critical 40 | high 20 | medium 8 | low 2
age         1 + min(age_days, 90) / 90          (1.0x to 2.0x)
exposure    Gitleaks secrets 1.5 | request-handling paths 1.25 | test code 0.5 | else 1.0
recurrence  1 + 0.5 * min(times returned, 3)    (1.0x to 2.5x)
SLA         critical 7d | high 30d | medium 90d | low 180d`}</Code>
          <p>Predictions need at least four scans, use a straight-line trend, and are always shown as estimates. Exploitability is reflected only through scanner severity; exposure is a path-name heuristic.</p>

          <H id="verification">Fix verification</H>
          <p>A fix is accepted only when the scanner that found the issue ran in the re-scan, the affected file was in the submission, and the finding (same rule, same file, within 10 lines) is no longer detected. Otherwise the result is <i>still present</i> or <i>inconclusive</i>. Nothing is ever marked fixed by a button click. Verification scans do not count towards the debt trend.</p>

          <H id="gate">Security gate &amp; CI</H>
          <p>Policies per project: block on unresolved critical findings, flag high findings, block on Gitleaks-detected secrets, require a recent scan, require verification of submitted fixes. The result is BLOCKED if any blocking policy fails, WARNING if only warnings, otherwise PASS. Findings stay blocking until verified fixed.</p>
          <p className="mt-3">For GitHub Actions, create a token under <b>Integrations</b>, store it as <span className="font-mono">CODEGUARDIAN_TOKEN</span>, and use the workflow shown there. Your backend must be reachable from GitHub.</p>

          <H id="api">API</H>
          <p>JSON over HTTPS. Browser clients send <span className="font-mono">Authorization: Bearer &lt;jwt&gt;</span>; CI sends <span className="font-mono">X-CodeGuardian-Token</span>.</p>
          <Code>{`POST /api/auth/register | /login          account and session
GET  /api/projects                        your projects (membership enforced)
POST /api/projects/:id/scans              multipart ZIP upload
POST /api/projects/:id/scans/folder       multipart folder upload
POST /api/projects/:id/scans/github       scan linked public GitHub repository
GET  /api/scans/:id                       progress, tool states, findings
GET  /api/projects/:id/debt               debt, history, estimate
POST /api/tasks/:id/verify                submit a fix for re-scan
GET  /api/projects/:id/gate               live gate result + policies
GET  /api/projects/:id/report.pdf|.csv    exports

CI (token):  POST /api/gate/scan   GET /api/gate/scan/:id   POST /api/gate/evaluate`}</Code>

          <H id="limits">Limits</H>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>ZIP and folder uploads up to 300 MB; archives/folders expand to at most 300 MB / 20,000 files (configurable).</li>
            <li>Public GitHub repositories only. Private repositories are not supported.</li>
            <li>Results are only as complete as the scanners installed; no scanner finds every vulnerability.</li>
            <li>A passing gate means the configured policies passed, not that the software is secure.</li>
          </ul>
        </main>
      </div>
    </div>
  )
}
