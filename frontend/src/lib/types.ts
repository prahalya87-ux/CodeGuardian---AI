export type Role = 'owner' | 'developer' | 'viewer'

export interface Project {
  id: number
  name: string
  description: string | null
  repo_url: string | null
  languages: string[]
  is_demo: number
  created_at: string
  my_role: Role
  latest_scan_status: string | null
  security_score: number | null
  scan_count: number
  open_vulns: number
}

export interface Summary {
  projects: number
  scans: number
  open_total: number
  severity: { critical: number; high: number; medium: number; low: number }
}

export interface Notification {
  id: number
  type: string
  title: string
  body: string | null
  is_read: number
  created_at: string
}

export const LANGUAGES = ['Python', 'JavaScript', 'TypeScript', 'Java'] as const
export const toolLabel = (tool: string) => tool === 'builtin' ? 'CodeGuardian built-in' : tool

export type Severity = 'critical' | 'high' | 'medium' | 'low'
export type ScanStatus = 'queued' | 'running' | 'completed' | 'failed' | 'partial'

export interface Scan {
  id: number
  project_id: number
  project_name?: string
  source: 'zip' | 'github'
  source_label: string | null
  status: ScanStatus
  progress: number
  current_step: string | null
  files_scanned: number
  total_findings: number
  security_score: number | null
  duration_seconds: number | null
  severity_counts: Record<Severity, number> | null
  tools_run: string | null
  error_message: string | null
  created_at: string
  finished_at: string | null
  purpose?: 'scan' | 'verification'
}

export interface ToolResult {
  tool: string
  state: 'ok' | 'skipped' | 'missing' | 'error'
  message: string | null
  exit_code: number | null
  finding_count: number
}

export interface Finding {
  id: number
  title: string
  tool: string
  rule_id: string
  cwe: string | null
  severity: Severity
  file_path: string
  line_number: number | null
  code_snippet: string | null
  scanner_description: string | null
  status: string
  recurrence_count: number
}

export type VulnStatus = 'open' | 'in_progress' | 'awaiting_verification' | 'verified_fixed' | 'reopened'

export interface Vulnerability {
  id: number
  project_id: number
  project_name: string
  title: string
  tool: string
  rule_id: string
  cwe: string | null
  severity: Severity
  file_path: string
  line_number: number | null
  status: VulnStatus
  recurrence_count: number
  detected_at: string
  first_scan_id: number
  last_scan_id: number
  has_ai: number
}

export interface AiExplanation {
  why_dangerous: string
  impact: string
  remediation: string
  safer_code: string
  confidence_note: string
  model: string
  generated_at: string
}

export interface VulnDetail extends Omit<Vulnerability, 'has_ai'> {
  code_snippet: string | null
  scanner_description: string | null
  ai_explanation: AiExplanation | null
  ai_available: boolean
  resolved_at: string | null
  task: { id: number; board_status: string; due_date: string | null; priority: string; assignee_name: string | null } | null
  history: { event: 'detected' | 'resolved' | 'reappeared'; remediation_note: string | null; created_at: string }[]
}

export interface DebtHistoryPoint { scan_id: number; t: string; debt: number; score: number | null; counts: Record<Severity, number> }

export interface Prediction {
  available: boolean
  reason?: string
  note: string
  basis_scans?: number
  direction?: 'improving' | 'stable' | 'deteriorating'
  confidence?: 'low' | 'moderate'
  slope_per_scan?: number
  points?: { step: number; projected: number; low: number; high: number }[]
}

export interface DebtData {
  project: { id: number; name: string; is_demo: number }
  has_data: boolean
  history: DebtHistoryPoint[]
  formula: { base: Record<Severity, number>; age: string; exposure: string; recurrence: string; sla_days: Record<Severity, number> }
  current?: { debt: number; previous: number | null; delta: number | null; score: number | null; scan_id: number; counts: Record<Severity, number>; by_severity: Record<Severity, number> }
  critical_unresolved?: { id: number; title: string; file: string; line: number | null; age_days: number }[]
  critical_count?: number
  overdue?: { id: number; title: string; severity: Severity; age_days: number; sla_days: number }[]
  overdue_count?: number
  avg_remediation_days?: number | null
  verified_fixed_count?: number
  unconfirmed_count?: number
  hotspots?: { file: string; debt: number; findings: number }[]
  repeated_patterns?: { pattern: string; title: string; occurrences: number; files: number; returns: number | null }[]
  prediction?: Prediction
}

export interface PortfolioRow { id: number; name: string; is_demo: number; scans: number; debt: number | null; delta: number | null; direction: string | null }

export interface Recurrence {
  kind: 'same_finding' | 'same_pattern'
  pattern: string
  current: { id: number; title: string; file: string; line: number | null; severity: Severity; status: VulnStatus; detected_at: string | null }
  previous: { id: number; resolved_at: string | null; note: string | null; diff: string | null; file?: string; title?: string }
  why: string[]
}

export interface MemoryData {
  patterns: { pattern_key: string; title: string; vulns: number; detected: number; reappeared: number; resolved: number; files: number; last_event: string; severity: Severity }[]
  recurrences: Recurrence[]
  matrix: { scans: { id: number; date: string }[]; rows: { pattern: string; title: string; counts: number[] }[] }
}

export interface DashboardSummary {
  projects: number
  scans: number
  open_total: number
  severity: Record<Severity, number>
  security_score: number | null
  debt: { current: number | null; delta: number | null }
  debt_trend: { t: string; debt: number }[]
  recent_findings: { id: number; title: string; severity: Severity; status: VulnStatus; detected_at: string; project_name: string; assignee: string | null }[]
  remediation: { completed: number; pending: number; overdue: number; total: number }
  activity: { type: 'scan' | 'fix' | 'reappeared'; title: string; detail: string; at: string; project_name: string; link: string }[]
  deteriorating: { project_id: number; name: string; change_pct: number }[]
}

export type BoardStatus = 'open' | 'in_progress' | 'review' | 'verified'
export type Priority = 'low' | 'medium' | 'high' | 'urgent'
export type VerifyResult = 'pending' | 'verified_fixed' | 'failed' | 'inconclusive'

export interface Member { user_id: number; full_name: string; email: string; role: 'owner' | 'developer' | 'viewer' }

export interface Task {
  id: number
  project_id: number
  project_name: string
  vulnerability_id: number
  title: string
  severity: Severity
  file_path: string
  line_number: number | null
  tool: string
  assignee_id: number | null
  assignee_name: string | null
  priority: Priority
  board_status: BoardStatus
  due_date: string | null
  created_at: string
  comment_count: number
  overdue: boolean
  last_result: VerifyResult | null
  comments?: { user_id: number; name: string; text: string; at: string }[]
}

export interface VerificationRun {
  id: number
  task_id: number
  vulnerability_id: number
  result: VerifyResult
  reason: string | null
  source: 'zip' | 'github'
  note: string | null
  new_findings_count: number
  still_present: number | null
  created_at: string
  finished_at: string | null
  rescan_id: number | null
  title: string
  severity: Severity
  file_path: string
  line_number: number | null
  project_id: number
  project_name: string
  submitted_by_name: string | null
  scan_status: ScanStatus | null
  progress: number | null
  current_step: string | null
  comparison?: Comparison | null
}

export interface Comparison {
  tool: string
  tool_state: string
  tool_message: string
  file_present: boolean
  original: { id: number; title: string; severity: Severity; file: string; line: number | null; rule: string; snippet: string | null }
  still_present: boolean | null
  remaining: { title: string; line: number | null; severity: Severity }[]
  file_findings_before: number
  file_findings_after: number
  new_count: number
  new_findings: { title: string; severity: Severity; file: string; line: number | null; tool: string }[]
  scan: { id: number; total_findings: number; score: number | null }
}

export type GateResult = 'PASS' | 'WARNING' | 'BLOCKED'
export interface GateCheck { policy: string; label: string; status: 'pass' | 'warn' | 'block' | 'disabled'; detail: string; items: { id: number; title: string; file: string; line: number | null }[] }
export interface GateEval { result: GateResult; checks: GateCheck[]; scan_id: number | null }
export interface GatePolicy { key: string; label: string; threshold: string | null; level: string; enabled: boolean }
export interface GateState {
  current: GateEval
  policies: { key: string; label: string; threshold: string | null; enabled: boolean; threshold_value: number | null }[]
  history: { id: number; result: GateResult; source: string; ref: string | null; scan_id: number | null; evaluated_at: string; by_name: string | null; checks: GateCheck[] | null }[]
  can_edit: boolean
  is_demo: boolean
}

export interface SimFinding { id: number; title: string; severity: Severity; file: string; debt: number; age_days: number; recurrence: number }
export interface SimInput { has_data: boolean; scan_id?: number; current_debt?: number; findings?: SimFinding[] }

export interface ReportData {
  project: { id: number; name: string; is_demo: boolean }
  generated_at: string
  posture: { score: number | null; debt: number | null; scans: number; direction: string | null }
  severity: Record<Severity, number>
  debt_history: DebtHistoryPoint[]
  remediation: { tasks_total: number; completed: number; pending: number; overdue: number; avg_fix_days: number | null; verified_fixes: number; verification_runs: number; verified_ok: number; verification_failed: number }
  developers: { name: string; open_c: number; in_progress: number; review: number; verified: number; overdue: number }[]
  recurring: { pattern: string; title: string; occurrences: number; returns: number }[]
  gate_history: { result: GateResult; source: string; ref: string | null; at: string; issues: number }[]
  top_findings: { title: string; severity: Severity; status: string; file_path: string; line_number: number | null }[]
}

export interface ToolInfo { name: string; purpose: string; installed: boolean; version: string | null; hint: string }
