"""Production security gate: evaluates the project's configured policies against its real, stored findings."""
import json
from datetime import datetime

from ..db import execute, query

POLICIES = {
    "block_critical": {"label": "Block on unresolved critical vulnerabilities", "threshold": "Allowed critical findings", "level": "block"},
    "flag_high": {"label": "Flag unresolved high-severity findings", "threshold": "Allowed high findings", "level": "warn"},
    "block_secrets": {"label": "Block when exposed secrets are detected", "threshold": None, "level": "block"},
    "require_recent_scan": {"label": "Require a recent completed scan", "threshold": "Maximum scan age (days)", "level": "block"},
    "require_fix_verification": {"label": "Require verification of submitted fixes", "threshold": None, "level": "block"},
}
ORDER = list(POLICIES)


def evaluate_policies(policies: dict, facts: dict):
    """Pure decision logic. Returns (result, checks). Unresolved = not verified fixed."""
    checks = []

    def add(key, status, detail, items=None):
        checks.append({"policy": key, "label": POLICIES[key]["label"], "status": status, "detail": detail, "items": (items or [])[:20]})

    for key in ORDER:
        p = policies.get(key)
        if not p or not p["enabled"]:
            add(key, "disabled", "Policy is turned off.")
            continue
        t = p["threshold"] or 0
        level = POLICIES[key]["level"]

        if key == "block_critical":
            n = len(facts["critical"])
            add(key, level if n > t else "pass", f"{n} unresolved critical finding(s); {t} allowed." if n > t else f"{n} unresolved critical finding(s), within the {t} allowed.", facts["critical"])
        elif key == "flag_high":
            n = len(facts["high"])
            add(key, level if n > t else "pass", f"{n} unresolved high-severity finding(s); {t} allowed." if n > t else f"{n} unresolved high finding(s), within the {t} allowed.", facts["high"])
        elif key == "block_secrets":
            n = len(facts["secrets"])
            add(key, level if n else "pass", f"{n} exposed secret(s) unresolved." if n else "No unresolved secrets.", facts["secrets"])
        elif key == "require_recent_scan":
            s = facts["scan"]
            if not s:
                add(key, "block", "No completed scan exists for this project.")
            elif s["age_days"] > t:
                add(key, "block", f"The latest scan (#{s['id']}) is {s['age_days']} day(s) old; the maximum is {t}.")
            elif s["status"] == "partial":
                add(key, "warn", f"Scan #{s['id']} is recent but partial: some scanners did not run.")
            else:
                add(key, "pass", f"Scan #{s['id']} completed {s['age_days']} day(s) ago.")
        elif key == "require_fix_verification":
            n = len(facts["awaiting"])
            add(key, level if n else "pass", f"{n} fix(es) submitted but not yet verified." if n else "No fixes are waiting for verification.", facts["awaiting"])

    if facts["scan"] is None and not any(c["policy"] == "require_recent_scan" and c["status"] != "disabled" for c in checks):
        checks.append({"policy": "no_data", "label": "Scan data", "status": "warn", "items": [],
                       "detail": "No completed scan exists, so this result is not meaningful. Run a scan first."})

    statuses = {c["status"] for c in checks}
    result = "BLOCKED" if "block" in statuses else "WARNING" if "warn" in statuses else "PASS"
    return result, checks


def _items(rows):
    return [{"id": r["id"], "title": r["title"], "file": r["file_path"], "line": r["line_number"]} for r in rows]


def gather_facts(pid):
    unresolved = query("SELECT id, title, severity, tool, file_path, line_number, status FROM vulnerabilities "
                       "WHERE project_id=%s AND status <> 'verified_fixed'", (pid,))
    scan = query("SELECT id, status, COALESCE(finished_at, created_at) at FROM scans WHERE project_id=%s AND purpose='scan' "
                 "AND status IN ('completed','partial') ORDER BY id DESC LIMIT 1", (pid,), one=True)
    return {
        "critical": _items([r for r in unresolved if r["severity"] == "critical"]),
        "high": _items([r for r in unresolved if r["severity"] == "high"]),
        "secrets": _items([r for r in unresolved if r["tool"] == "gitleaks"]),
        "awaiting": _items([r for r in unresolved if r["status"] == "awaiting_verification"]),
        "scan": {"id": scan["id"], "status": scan["status"], "age_days": max(0, (datetime.now() - scan["at"]).days)} if scan else None,
    }


def load_policies(pid):
    rows = query("SELECT policy_key, enabled, threshold FROM security_policies WHERE project_id=%s", (pid,))
    return {r["policy_key"]: {"enabled": bool(r["enabled"]), "threshold": r["threshold"]} for r in rows}


def evaluate_project(pid, source="manual", ref=None, user_id=None, store=True):
    facts = gather_facts(pid)
    result, checks = evaluate_policies(load_policies(pid), facts)
    out = {"result": result, "checks": checks, "scan_id": facts["scan"]["id"] if facts["scan"] else None}
    if store:
        violations = [c for c in checks if c["status"] in ("block", "warn")]
        out["id"] = execute("INSERT INTO gate_evaluations (project_id, scan_id, result, violations, source, ref, evaluated_by, checks) "
                            "VALUES (%s,%s,%s,%s,%s,%s,%s,%s)",
                            (pid, out["scan_id"], result, json.dumps(violations), source, (ref or "")[:100] or None, user_id, json.dumps(checks)))
        if result == "BLOCKED":
            owner = query("SELECT owner_id FROM projects WHERE id=%s", (pid,), one=True)["owner_id"]
            blocking = [c["label"] for c in checks if c["status"] == "block"]
            for uid in {owner, user_id} - {None}:
                execute("INSERT INTO notifications (user_id, project_id, type, title, body) VALUES (%s,%s,'deployment_blocked','Production deployment blocked',%s)",
                        (uid, pid, "Blocked by: " + "; ".join(blocking)))
    return out
