import json
import shutil
import subprocess
import tempfile
import threading
import time
from pathlib import Path

from ...db import execute, query
from .extract import ScanError, inventory, prune, safe_extract
from .models import ToolResult
from .normalize import dedupe
from .runners import clean_env, run_bandit, run_builtin, run_gitleaks, run_osv, run_semgrep

SEV_WEIGHT = {"critical": 12, "high": 7, "medium": 3, "low": 1}
CFG_KEYS = ("SEMGREP_CONFIG", "SCAN_TOOL_TIMEOUT", "MAX_ZIP_UNCOMPRESSED_BYTES", "MAX_ZIP_FILES")


def score_from_counts(counts: dict) -> int:
    """Map weighted findings (critical 12, high 7, medium 3, low 1) to a 0-100 risk score."""
    risk = sum(SEV_WEIGHT[k] * counts.get(k, 0) for k in SEV_WEIGHT)
    return round(100 / (1 + risk / 100))


def _update(scan_id, **fields):
    cols = ", ".join(f"{k}=%s" for k in fields)
    execute(f"UPDATE scans SET {cols} WHERE id=%s", (*fields.values(), scan_id))


def _step(scan_id, progress, step):
    _update(scan_id, progress=progress, current_step=step)


def recover_stuck_scans():
    """Scans left 'running' by a server restart can never finish, so mark them failed."""
    execute("UPDATE scans SET status='failed', error_message='Scan interrupted by a server restart.', "
            "finished_at=NOW() WHERE status IN ('queued','running')")


def start_scan(app, scan_id, project_id, user_id, kind, zip_path=None, repo_url=None, verification_id=None, commit=None):
    cfg = {k: app.config[k] for k in CFG_KEYS}
    t = threading.Thread(target=_run, args=(app, cfg, scan_id, project_id, user_id, kind, zip_path, repo_url, verification_id, commit), daemon=True)
    t.start()


def _run(app, cfg, scan_id, project_id, user_id, kind, zip_path, repo_url, verification_id=None, commit=None):
    workdir = Path(tempfile.mkdtemp(prefix="cg_scan_"))
    try:
        with app.app_context():
            try:
                _execute(cfg, scan_id, project_id, user_id, kind, zip_path, repo_url, workdir, verification_id, commit)
            except ScanError as e:
                _fail(scan_id, project_id, user_id, str(e), verification_id)
            except Exception as e:  # never leave a scan stuck in "running"
                _fail(scan_id, project_id, user_id, f"Unexpected scan error: {e}", verification_id)
    finally:
        shutil.rmtree(workdir, ignore_errors=True)
        if zip_path:
            Path(zip_path).unlink(missing_ok=True)


def _fail(scan_id, project_id, user_id, message, verification_id=None):
    _update(scan_id, status="failed", error_message=message[:1000], progress=100, current_step="Failed",
            finished_at=time.strftime("%Y-%m-%d %H:%M:%S"))
    _notify(user_id, project_id, "scan_failed", "Scan failed", message[:300])
    if verification_id:
        from ..verification import mark_inconclusive
        mark_inconclusive(verification_id, project_id, f"The verification scan could not complete: {message}")


def _notify(user_id, project_id, ntype, title, body):
    if user_id:
        execute("INSERT INTO notifications (user_id, project_id, type, title, body) VALUES (%s,%s,%s,%s,%s)",
                (user_id, project_id, ntype, title, body))


def _git(args, timeout, cwd=None):
    env = clean_env()
    env["GIT_TERMINAL_PROMPT"] = "0"
    try:
        return subprocess.run(["git", "-c", "core.symlinks=false", "-c", "protocol.file.allow=never", *args], cwd=cwd,
                              capture_output=True, text=True, timeout=max(timeout, 120), env=env)
    except subprocess.TimeoutExpired:
        raise ScanError("A git operation timed out.")


def _clone(repo_url, dest: Path, timeout, commit=None):
    import re
    if not re.match(r"^https://github\.com/[\w.-]+/[\w.-]+?(\.git)?/?$", repo_url or ""):
        raise ScanError("Repository URL must be a public GitHub URL.")
    if not shutil.which("git"):
        raise ScanError("Git is not installed on the server, so repositories cannot be cloned.")
    if commit:
        if not re.match(r"^[0-9a-fA-F]{40}$", commit):
            raise ScanError("A commit must be the full 40-character SHA.")
        dest.mkdir(parents=True, exist_ok=True)
        for args in (["init", "-q"], ["remote", "add", "origin", repo_url], ["fetch", "-q", "--depth", "1", "origin", commit],
                     ["checkout", "-q", "FETCH_HEAD"]):
            p = _git(args, timeout, cwd=str(dest))
            if p.returncode != 0:
                raise ScanError("Could not fetch that commit. Check the SHA and that the repository is public. " + (p.stderr or "").strip()[-200:])
        return
    p = _git(["clone", "--depth", "1", "--no-tags", repo_url, str(dest)], timeout)
    if p.returncode != 0:
        raise ScanError("Could not clone the repository. It may be private or the URL may be wrong. " + (p.stderr or "").strip()[-200:])


def _execute(cfg, scan_id, project_id, user_id, kind, zip_path, repo_url, workdir: Path, verification_id=None, commit=None):
    t0 = time.perf_counter()
    src, out = workdir / "src", workdir / "out"
    out.mkdir()
    _update(scan_id, status="running", started_at=time.strftime("%Y-%m-%d %H:%M:%S"))

    _step(scan_id, 5, "Preparing source code")
    if kind == "zip":
        safe_extract(zip_path, src, cfg["MAX_ZIP_UNCOMPRESSED_BYTES"], cfg["MAX_ZIP_FILES"])
    else:
        _clone(repo_url, src, cfg["SCAN_TOOL_TIMEOUT"], commit)
    prune(src)
    inv = inventory(src)
    if inv["total_files"] == 0:
        raise ScanError("No files were found in the submitted source.")

    results: list[ToolResult] = []
    plan = [
        (15, "Running Semgrep / built-in static analysis", lambda: run_semgrep(src, cfg, inv) if shutil.which("semgrep")
         else run_builtin(src, inv)),
        (40, "Running Bandit (Python security)", lambda: run_bandit(src, cfg, inv)),
        (60, "Running Gitleaks (secret detection)", lambda: run_gitleaks(src, cfg, inv, out)),
        (80, "Running OSV Scanner (dependencies)", lambda: run_osv(src, cfg, inv)),
    ]
    for progress, label, fn in plan:
        _step(scan_id, progress, label)
        results.append(fn())

    _step(scan_id, 92, "Normalising and saving findings")
    ran = [r for r in results if r.executed]
    if not ran:
        # Save what happened with each tool, then fail honestly.
        _save_tool_results(scan_id, results)
        raise ScanError("No security scanner could run, so nothing was scanned. See the tool details for how to fix this.")

    raw_findings = [f for r in ran for f in r.findings]
    findings = dedupe(raw_findings)  # also assigns fingerprints
    counts = {k: 0 for k in SEV_WEIGHT}
    for f in findings:
        counts[f.severity] += 1

    _save_tool_results(scan_id, results)
    pre = None
    if verification_id:
        from ..verification import capture_pre_state
        pre = capture_pre_state(project_id, findings)  # must run before findings are saved
    new_critical = _persist(project_id, scan_id, findings)

    degraded = any(r.state in ("missing", "error") for r in results)
    status = "partial" if degraded else "completed"
    score = score_from_counts(counts)
    duration = round(time.perf_counter() - t0, 2)
    _update(scan_id, status=status, progress=100, current_step="Complete" if not degraded else "Complete (some tools did not run)",
            files_scanned=inv["source_files"], total_findings=len(findings), security_score=score,
            duration_seconds=duration, tools_run=",".join(r.tool for r in ran), severity_counts=json.dumps(counts),
            finished_at=time.strftime("%Y-%m-%d %H:%M:%S"))

    if not verification_id:  # verification scans may be partial uploads, so they are not debt measurements
        try:
            from ..debt import record_snapshot, significant_increase
            record_snapshot(scan_id)
            inc = significant_increase(project_id)
            if inc:
                _notify(user_id, project_id, "debt_increase", "Security debt increased significantly",
                        f"Debt rose from {inc[0]} to {inc[1]} since the previous scan.")
        except Exception:
            pass  # history is rebuilt on demand if this fails

    if verification_id:
        from ..verification import evaluate
        evaluate(verification_id, scan_id, project_id, user_id, results, raw_findings, findings, pre, src)
        return

    note = " Some scanners did not run, so the result is partial." if degraded else ""
    _notify(user_id, project_id, "scan_complete", "Scan finished",
            f"{len(findings)} finding(s), security score {score}.{note}")
    if new_critical:
        _notify(user_id, project_id, "critical_found", "Critical vulnerabilities detected",
                f"{new_critical} new critical finding(s) in the latest scan.")


def _save_tool_results(scan_id, results):
    for r in results:
        execute("INSERT INTO scan_results (scan_id, tool, executed, exit_code, raw_output, finding_count, state, message) "
                "VALUES (%s,%s,%s,%s,%s,%s,%s,%s)",
                (scan_id, r.tool, 1 if r.executed else 0, r.exit_code, r.raw or None, len(r.findings), r.state, (r.message or "")[:600]))


def _persist(project_id, scan_id, findings) -> int:
    """Upsert findings by fingerprint. A previously verified-fixed issue that returns is marked Reopened
    and logged as a reappearance in Security Memory."""
    new_critical = 0
    for f in findings:
        pattern = f"{f.tool}:{f.rule_id}"
        row = query("SELECT id, status FROM vulnerabilities WHERE project_id=%s AND fingerprint=%s",
                    (project_id, f.fingerprint), one=True)
        if not row:
            vid = execute(
                """INSERT INTO vulnerabilities (project_id, first_scan_id, last_scan_id, fingerprint, title, tool, rule_id, cwe,
                   severity, file_path, line_number, code_snippet, scanner_description)
                   VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
                (project_id, scan_id, scan_id, f.fingerprint, f.title[:255], f.tool, f.rule_id[:255], f.cwe, f.severity,
                 f.file_path[:500], f.line, f.snippet, f.description))
            execute("INSERT INTO security_memory (project_id, vulnerability_id, pattern_key, event) VALUES (%s,%s,%s,'detected')",
                    (project_id, vid, pattern[:255]))
            if f.severity == "critical":
                new_critical += 1
        else:
            vid = row["id"]
            if row["status"] == "verified_fixed":
                execute("UPDATE vulnerabilities SET status='reopened', recurrence_count=recurrence_count+1, resolved_at=NULL, "
                        "last_scan_id=%s, line_number=%s, code_snippet=%s WHERE id=%s", (scan_id, f.line, f.snippet, vid))
                execute("INSERT INTO security_memory (project_id, vulnerability_id, pattern_key, event) VALUES (%s,%s,%s,'reappeared')",
                        (project_id, vid, pattern[:255]))
            else:
                execute("UPDATE vulnerabilities SET last_scan_id=%s, line_number=%s, code_snippet=%s WHERE id=%s",
                        (scan_id, f.line, f.snippet, vid))
        execute("INSERT IGNORE INTO scan_findings (scan_id, vulnerability_id) VALUES (%s,%s)", (scan_id, vid))
    return new_critical
