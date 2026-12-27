"""One runner per security tool. Each returns a ToolResult whose `state` is honest:
ok = ran and parsed, skipped = not applicable, missing = not installed, error = ran but failed."""
import importlib.util
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Optional, Tuple

from .models import Finding, ToolResult

# Scanners get a minimal environment so server secrets (DB password, JWT key) never reach them.
SAFE_ENV_KEYS = (
    "PATH", "HOME", "USERPROFILE", "SYSTEMROOT", "TEMP", "TMP", "TMPDIR", "LANG", "LC_ALL",
    "APPDATA", "LOCALAPPDATA", "SSL_CERT_FILE", "REQUESTS_CA_BUNDLE", "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY",
)


def clean_env() -> dict:
    env = {k: os.environ[k] for k in SAFE_ENV_KEYS if k in os.environ}
    env["PYTHONUTF8"] = "1"
    return env


def _exec(tool: str, args: list, cwd: Path, timeout: int) -> Tuple[Optional[subprocess.CompletedProcess], Optional[str]]:
    try:
        proc = subprocess.run(args, cwd=str(cwd), capture_output=True, text=True, encoding="utf-8",
                              errors="replace", timeout=timeout, shell=False, env=clean_env())
        return proc, None
    except subprocess.TimeoutExpired:
        return None, f"{tool} timed out after {timeout}s"
    except OSError as e:
        return None, f"{tool} could not start: {e}"


def _tail(s: str, n: int = 400) -> str:
    s = (s or "").strip()
    return s[-n:] if len(s) > n else s


def norm_path(p: str) -> str:
    p = (p or "").replace("\\", "/")
    while p.startswith("./"):
        p = p[2:]
    return p.lstrip("/")


def read_context(src: Path, rel: str, line) -> Tuple[Optional[str], Optional[str]]:
    """Return (snippet with line numbers, text of the flagged line) read from the extracted source."""
    if not line:
        return None, None
    try:
        p = (src / rel).resolve()
        if src.resolve() not in p.parents or p.stat().st_size > 2_000_000:
            return None, None
        lines = p.read_text(encoding="utf-8", errors="replace").splitlines()
    except OSError:
        return None, None
    if line < 1 or line > len(lines):
        return None, None
    start, end = max(1, line - 2), min(len(lines), line + 2)
    snippet = "\n".join(f"{'>' if n == line else ' '}{n:>4} | {lines[n - 1][:200]}" for n in range(start, end + 1))
    return snippet, lines[line - 1].strip()[:300]


def first_cwe(v) -> Optional[str]:
    if isinstance(v, list):
        v = v[0] if v else ""
    m = re.search(r"CWE-\d+", str(v or ""), re.I)
    return m.group(0).upper() if m else None


def humanize(rule: str) -> str:
    s = re.split(r"[./]", rule)[-1].replace("-", " ").replace("_", " ").strip()
    return s[:1].upper() + s[1:] if s else rule


# ---------------------------------------------------------------- Built-in fallback
FALLBACK_RULES = (
    ("hardcoded_secret", "Hardcoded credential", "CRITICAL", "CWE-798",
     re.compile(r"""(?ix)\b(?:password|passwd|pwd|secret|api[_-]?key|access[_-]?token)\b\s*[:=]\s*['"][^'\"]{8,}['"]""")),
    ("dangerous_eval", "Dangerous dynamic code execution", "HIGH", "CWE-95",
     re.compile(r"(?ix)\b(?:eval|exec)\s*\(")),
    ("sql_string_format", "Possible SQL injection", "MEDIUM", "CWE-89",
     re.compile(r"(?ix)\b(?:execute|query|raw)\s*\(\s*(?:f['\"]|['\"][^'\"]*['\"]\s*\+|[\w.]+\.format\s*\()")),
    ("javascript_innerhtml", "Unsafe HTML sink", "MEDIUM", "CWE-79",
     re.compile(r"(?i)\b(?:innerHTML|outerHTML)\s*=")),
    ("python_debug", "Python debug mode enabled", "LOW", "CWE-489",
     re.compile(r"(?ix)\bdebug\s*=\s*(?:true|1|['\"]true['\"])" )),
    ("dangerous_shell", "Potential command injection", "HIGH", "CWE-78",
     re.compile(r"(?ix)\bos\.system\s*\(|\bsubprocess\.(?:call|run|Popen)\s*\([^)]*\bshell\s*=\s*true")),
)


def run_builtin(src: Path, inv: dict) -> ToolResult:
    """Dependency-free baseline scanner used when external scanners are missing."""
    if inv["source_files"] == 0:
        return ToolResult("builtin", "skipped", "No supported source files found.")

    findings = []
    for p in sorted(src.rglob("*")):
        if not p.is_file() or p.suffix.lower() not in {".py", ".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx", ".java"}:
            continue
        try:
            lines = p.read_text(encoding="utf-8", errors="replace").splitlines()
        except OSError:
            continue
        rel = norm_path(str(p.relative_to(src)))
        for line_no, line in enumerate(lines, 1):
            stripped = line.strip()
            if not stripped or stripped.startswith(("#", "//")):
                continue
            for rule_id, title, severity, cwe, pattern in FALLBACK_RULES:
                if not pattern.search(line):
                    continue
                sev = severity.lower()
                snippet, text = read_context(src, rel, line_no)
                findings.append(Finding("builtin", f"builtin.{rule_id}", title, sev, rel, line_no, cwe,
                                        snippet, f"CodeGuardian built-in rule: {title}.",
                                        anchor=text or f"L{line_no}"))
    return ToolResult("builtin", "ok",
                      f"Built-in fallback scan completed with {len(findings)} finding(s)",
                      0, "", findings)


# ---------------------------------------------------------------- Semgrep
def run_semgrep(src: Path, cfg: dict, inv: dict) -> ToolResult:
    if inv["source_files"] == 0:
        return ToolResult("semgrep", "skipped", "No Python, JavaScript, TypeScript or Java files found.")
    exe = shutil.which("semgrep")
    if not exe:
        return ToolResult("semgrep", "missing", "Semgrep is not installed. Install it with `pip install semgrep`, then restart the backend.")

    args = [exe, "--config", cfg["SEMGREP_CONFIG"], "--json", "--quiet", "--disable-version-check", "--timeout", "20"]
    if cfg["SEMGREP_CONFIG"] != "auto":   # `--config auto` requires metrics to stay enabled
        args.append("--metrics=off")
    args.append(".")

    proc, err = _exec("semgrep", args, src, cfg["SCAN_TOOL_TIMEOUT"])
    if err:
        return ToolResult("semgrep", "error", err)
    try:
        data = json.loads(proc.stdout)
        results = data["results"]
    except (ValueError, KeyError):
        hint = " Semgrep's `auto` rules need internet access; set SEMGREP_CONFIG to a local ruleset for offline use."
        return ToolResult("semgrep", "error", f"Semgrep produced no usable output. {_tail(proc.stderr)}{hint}", proc.returncode)

    findings = []
    for r in results:
        extra, meta = r.get("extra", {}), r.get("extra", {}).get("metadata", {}) or {}
        sev = {"ERROR": "high", "WARNING": "medium", "INFO": "low"}.get(str(extra.get("severity")).upper(), "medium")
        if sev == "high" and str(meta.get("impact", "")).upper() == "HIGH" and str(meta.get("likelihood", "")).upper() == "HIGH":
            sev = "critical"
        rel, line = norm_path(r.get("path", "")), (r.get("start") or {}).get("line")
        snippet, text = read_context(src, rel, line)
        findings.append(Finding("semgrep", r.get("check_id", "semgrep"), humanize(r.get("check_id", "Semgrep finding")), sev,
                                rel, line, first_cwe(meta.get("cwe")), snippet, extra.get("message"),
                                anchor=text or f"L{line}"))
    return ToolResult("semgrep", "ok", f"{len(findings)} finding(s)", proc.returncode, proc.stdout[:50000], findings)


# ---------------------------------------------------------------- Bandit
def run_bandit(src: Path, cfg: dict, inv: dict) -> ToolResult:
    if ".py" not in inv["exts"]:
        return ToolResult("bandit", "skipped", "No Python files found.")
    exe = shutil.which("bandit")
    base = [exe] if exe else ([sys.executable, "-m", "bandit"] if importlib.util.find_spec("bandit") else None)
    if not base:
        return ToolResult("bandit", "missing", "Bandit is not installed. Run `pip install bandit`, then restart the backend.")

    proc, err = _exec("bandit", base + ["-r", ".", "-f", "json", "-q", "--exit-zero"], src, cfg["SCAN_TOOL_TIMEOUT"])
    if err:
        return ToolResult("bandit", "error", err)
    try:
        results = json.loads(proc.stdout)["results"]
    except (ValueError, KeyError):
        return ToolResult("bandit", "error", f"Bandit produced no usable output. {_tail(proc.stderr)}", proc.returncode)

    findings = []
    for r in results:
        sev = {"HIGH": "high", "MEDIUM": "medium", "LOW": "low"}.get(str(r.get("issue_severity")).upper(), "low")
        if sev == "high" and str(r.get("issue_confidence")).upper() == "HIGH":
            sev = "critical"
        cwe = f"CWE-{r['issue_cwe']['id']}" if (r.get("issue_cwe") or {}).get("id") else None
        rel, line = norm_path(r.get("filename", "")), r.get("line_number")
        snippet, text = read_context(src, rel, line)
        findings.append(Finding("bandit", r.get("test_id", "bandit"), humanize(r.get("test_name", "Bandit finding")), sev,
                                rel, line, cwe, snippet, r.get("issue_text"), anchor=text or f"L{line}"))
    return ToolResult("bandit", "ok", f"{len(findings)} finding(s)", proc.returncode, proc.stdout[:50000], findings)


# ---------------------------------------------------------------- Gitleaks
def run_gitleaks(src: Path, cfg: dict, inv: dict, out_dir: Path) -> ToolResult:
    exe = shutil.which("gitleaks")
    if not exe:
        return ToolResult("gitleaks", "missing", "Gitleaks is not installed. Download it from github.com/gitleaks/gitleaks/releases and add it to PATH, then restart the backend.")
    report = out_dir / "gitleaks.json"
    args = [exe, "detect", "--source", ".", "--no-git", "--redact", "--report-format", "json",
            "--report-path", str(report), "--exit-code", "0"]
    proc, err = _exec("gitleaks", args, src, cfg["SCAN_TOOL_TIMEOUT"])
    if err:
        return ToolResult("gitleaks", "error", err)
    if proc.returncode != 0:
        return ToolResult("gitleaks", "error", f"Gitleaks failed. {_tail(proc.stderr)}", proc.returncode)

    try:
        leaks = json.loads(report.read_text(encoding="utf-8")) if report.exists() else []
    except ValueError:
        return ToolResult("gitleaks", "error", "Gitleaks wrote an unreadable report.", proc.returncode)

    findings = []
    for r in leaks or []:
        rel = norm_path(r.get("File", ""))
        # Secrets are redacted by Gitleaks and never stored.
        findings.append(Finding("gitleaks", r.get("RuleID", "secret"), r.get("Description") or "Exposed secret", "critical",
                                rel, r.get("StartLine"), "CWE-798", "[secret value redacted]",
                                "A credential or secret appears to be committed in the source code.",
                                anchor=f"L{r.get('StartLine')}"))
    return ToolResult("gitleaks", "ok", f"{len(findings)} finding(s)", proc.returncode, json.dumps(leaks or [])[:50000], findings)


# ---------------------------------------------------------------- OSV Scanner
def run_osv(src: Path, cfg: dict, inv: dict) -> ToolResult:
    if not inv["manifests"]:
        return ToolResult("osv", "skipped", "No dependency manifest or lockfile found (e.g. requirements.txt, package-lock.json, pom.xml).")
    exe = shutil.which("osv-scanner")
    if not exe:
        return ToolResult("osv", "missing", "OSV Scanner is not installed. Download it from github.com/google/osv-scanner/releases and add it to PATH, then restart the backend.")

    # v2 syntax first, then fall back to v1
    proc, err = _exec("osv-scanner", [exe, "scan", "source", "--format", "json", "-r", "."], src, cfg["SCAN_TOOL_TIMEOUT"])
    if not err and proc.returncode > 1 and not proc.stdout.strip().startswith("{"):
        proc, err = _exec("osv-scanner", [exe, "--format", "json", "-r", "."], src, cfg["SCAN_TOOL_TIMEOUT"])
    if err:
        return ToolResult("osv", "error", err)
    try:
        data = json.loads(proc.stdout)
    except ValueError:
        return ToolResult("osv", "error", f"OSV Scanner produced no usable output. {_tail(proc.stderr)}", proc.returncode)

    sev_map = {"CRITICAL": "critical", "HIGH": "high", "MODERATE": "medium", "MEDIUM": "medium", "LOW": "low"}
    findings = []
    for res in data.get("results") or []:
        manifest = norm_path((res.get("source") or {}).get("path", ""))
        for pkg in res.get("packages") or []:
            p = pkg.get("package", {})
            seen = set()
            for v in pkg.get("vulnerabilities") or []:
                ids = {v.get("id"), *(v.get("aliases") or [])}
                if ids & seen:      # same advisory listed under several aliases (GHSA / CVE)
                    continue
                seen |= ids
                db = v.get("database_specific") or {}
                sev = sev_map.get(str(db.get("severity", "")).upper(), "medium")
                name_ver = f"{p.get('name')}@{p.get('version')}"
                summary = v.get("summary") or v.get("id")
                findings.append(Finding("osv", v.get("id", "OSV"), f"{p.get('name')} {p.get('version')}: {summary}"[:250], sev,
                                        manifest, None, first_cwe(db.get("cwe_ids")),
                                        f"{p.get('ecosystem')}: {name_ver}", (v.get("details") or summary or "")[:700],
                                        anchor=name_ver))
    return ToolResult("osv", "ok", f"{len(findings)} finding(s)", proc.returncode, proc.stdout[:50000], findings)
