import importlib.util
import json
import shutil
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

from flask import Blueprint, current_app, g, jsonify, request

from ..db import execute, query
from ..services.scanner.runners import clean_env
from ..utils.auth import login_required
from ..utils.errors import ApiError

bp = Blueprint("settings", __name__, url_prefix="/api/settings")

GROUPS = {
    "scan": ("Scan results", "A scan finishes or fails", ("scan_complete", "scan_failed")),
    "critical": ("Critical findings", "New critical vulnerabilities are detected", ("critical_found",)),
    "deadlines": ("Deadlines", "Remediation deadlines approach or tasks become overdue", ("task_due_soon", "task_overdue")),
    "verification": ("Fix verification", "A submitted fix is verified, fails or is inconclusive", ("fix_verified", "verification_failed", "verification_inconclusive")),
    "debt": ("Security debt", "Security debt increases significantly", ("debt_increase",)),
    "gate": ("Production gate", "A deployment is blocked by the security gate", ("deployment_blocked",)),
    "team": ("Team", "You are added to a project or assigned a task", ("member_added", "task_assigned")),
}


def get_prefs(uid):
    row = query("SELECT notification_prefs FROM users WHERE id=%s", (uid,), one=True)
    raw = row["notification_prefs"] if row else None
    saved = json.loads(raw) if isinstance(raw, (str, bytes)) else (raw or {})
    return {k: bool(saved.get(k, True)) for k in GROUPS}


def disabled_types(uid):
    prefs = get_prefs(uid)
    return [t for k, (_, _, types) in GROUPS.items() if not prefs[k] for t in types]


@bp.get("/notifications")
@login_required
def read_prefs():
    prefs = get_prefs(g.user["id"])
    return jsonify(preferences=[{"key": k, "label": v[0], "description": v[1], "enabled": prefs[k]} for k, v in GROUPS.items()])


@bp.put("/notifications")
@login_required
def write_prefs():
    d = request.get_json(silent=True) or {}
    prefs = get_prefs(g.user["id"])
    for k, v in d.items():
        if k not in GROUPS or not isinstance(v, bool):
            raise ApiError("Invalid notification preference")
        prefs[k] = v
    execute("UPDATE users SET notification_prefs=%s WHERE id=%s", (json.dumps(prefs), g.user["id"]))
    return jsonify(ok=True)


def _version(cmd):
    try:
        p = subprocess.run(cmd, capture_output=True, text=True, timeout=12, env=clean_env(), shell=False)
        out = (p.stdout or p.stderr or "").strip().splitlines()
        return out[0][:60] if out else "installed"
    except Exception:
        return "installed (version unknown)"


@bp.get("/scanners")
@login_required
def scanners():
    cfg = current_app.config
    specs = [
        ("semgrep", "Static analysis (SAST)", [shutil.which("semgrep")], "pip install semgrep (macOS, Linux or WSL)"),
        ("bandit", "Python security", [shutil.which("bandit")] if shutil.which("bandit") else ([sys.executable, "-m", "bandit"] if importlib.util.find_spec("bandit") else [None]), "pip install bandit"),
        ("gitleaks", "Exposed secrets", [shutil.which("gitleaks")], "github.com/gitleaks/gitleaks/releases"),
        ("osv-scanner", "Vulnerable dependencies", [shutil.which("osv-scanner")], "github.com/google/osv-scanner/releases"),
        ("git", "Cloning GitHub repositories", [shutil.which("git")], "Install Git"),
    ]

    def probe(spec):
        name, purpose, cmd, hint = spec
        if not cmd or cmd[0] is None:
            return {"name": name, "purpose": purpose, "installed": False, "version": None, "hint": hint}
        flag = "version" if name == "gitleaks" else "--version"
        return {"name": name, "purpose": purpose, "installed": True, "version": _version(cmd + [flag]), "hint": hint}

    tools = [{"name": "builtin", "purpose": "Fallback static analysis", "installed": True,
              "version": "bundled", "hint": "Included with CodeGuardian"}]
    with ThreadPoolExecutor(max_workers=5) as ex:
        tools.extend(ex.map(probe, specs))
    return jsonify(tools=tools, config={"semgrep_config": cfg["SEMGREP_CONFIG"], "tool_timeout_seconds": cfg["SCAN_TOOL_TIMEOUT"],
                                        "max_zip_mb": cfg["MAX_ZIP_UNCOMPRESSED_BYTES"] // (1024 * 1024), "max_zip_files": cfg["MAX_ZIP_FILES"]},
                   ai={"configured": bool(cfg["ANTHROPIC_API_KEY"]), "model": cfg["ANTHROPIC_MODEL"]})
