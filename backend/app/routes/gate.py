import json
import os
import secrets
import tempfile
import zipfile

from flask import Blueprint, current_app, g, jsonify, request

from ..db import execute, query
from ..services.gate import ORDER, POLICIES, evaluate_project, load_policies
from ..services.scanner.engine import start_scan
from ..utils.access import require_project
from ..utils.audit import audit
from ..utils.auth import hash_token, login_required, token_required
from ..utils.errors import ApiError
from .scans import SCAN_COLS, _ensure_idle, _new_scan, _shape

bp = Blueprint("gate", __name__, url_prefix="/api")


def _history(pid):
    rows = query("SELECT g.id, g.result, g.source, g.ref, g.scan_id, g.evaluated_at, g.checks, u.full_name AS by_name "
                 "FROM gate_evaluations g LEFT JOIN users u ON u.id = g.evaluated_by WHERE g.project_id=%s ORDER BY g.id DESC LIMIT 20", (pid,))
    for r in rows:
        r["checks"] = json.loads(r["checks"]) if isinstance(r["checks"], (str, bytes)) else r["checks"]
    return rows


@bp.get("/projects/<int:pid>/gate")
@login_required
def gate_state(pid):
    proj = require_project(pid, g.user["id"])
    policies = load_policies(pid)
    return jsonify(
        current=evaluate_project(pid, store=False),  # live preview, not recorded
        policies=[{"key": k, "label": POLICIES[k]["label"], "threshold": POLICIES[k]["threshold"],  # threshold = unit label
                   "enabled": policies.get(k, {}).get("enabled", False), "threshold_value": policies.get(k, {}).get("threshold", 0)} for k in ORDER],
        history=_history(pid), can_edit=proj["my_role"] == "owner", is_demo=bool(proj["is_demo"]))


@bp.put("/projects/<int:pid>/gate/policies")
@login_required
def save_policies(pid):
    require_project(pid, g.user["id"], "owner")
    data = request.get_json(silent=True) or {}
    for key, val in data.items():
        if key not in POLICIES:
            raise ApiError(f"Unknown policy: {key}")
        enabled, threshold = bool(val.get("enabled")), val.get("threshold", 0)
        if not isinstance(threshold, int) or not 0 <= threshold <= 3650:
            raise ApiError("Threshold must be a whole number between 0 and 3650", 400, {key: "Enter a whole number"})
        execute("INSERT INTO security_policies (project_id, policy_key, enabled, threshold) VALUES (%s,%s,%s,%s) "
                "ON DUPLICATE KEY UPDATE enabled=VALUES(enabled), threshold=VALUES(threshold)", (pid, key, int(enabled), threshold))
    audit(g.user["id"], "gate.policies", pid, {"policies": list(data.keys())})
    return jsonify(ok=True)


@bp.post("/projects/<int:pid>/gate/evaluate")
@login_required
def evaluate(pid):
    require_project(pid, g.user["id"], "developer")
    out = evaluate_project(pid, "manual", None, g.user["id"])
    audit(g.user["id"], "gate.evaluate", pid, {"result": out["result"]})
    return jsonify(**out)


# ---------------------------------------------------------------- API tokens (for CI)
@bp.get("/projects/<int:pid>/tokens")
@login_required
def list_tokens(pid):
    require_project(pid, g.user["id"], "owner")
    return jsonify(tokens=query("SELECT id, name, token_prefix, last_used_at, created_at FROM api_tokens WHERE project_id=%s ORDER BY id DESC", (pid,)))


@bp.post("/projects/<int:pid>/tokens")
@login_required
def create_token(pid):
    require_project(pid, g.user["id"], "owner")
    name = ((request.get_json(silent=True) or {}).get("name") or "").strip()
    if not 2 <= len(name) <= 80:
        raise ApiError("Name must be 2–80 characters", 400, {"name": "Enter a name (2–80 characters)"})
    token = "cgt_" + secrets.token_urlsafe(32)
    execute("INSERT INTO api_tokens (project_id, user_id, name, token_prefix, token_hash) VALUES (%s,%s,%s,%s,%s)",
            (pid, g.user["id"], name, token[:8], hash_token(token)))
    audit(g.user["id"], "token.create", pid, {"name": name})
    return jsonify(token=token, note="Copy this now. It is stored only as a hash and cannot be shown again."), 201


@bp.delete("/projects/<int:pid>/tokens/<int:tid>")
@login_required
def revoke_token(pid, tid):
    require_project(pid, g.user["id"], "owner")
    execute("DELETE FROM api_tokens WHERE id=%s AND project_id=%s", (tid, pid))
    audit(g.user["id"], "token.revoke", pid, {"token_id": tid})
    return jsonify(ok=True)


# ---------------------------------------------------------------- CI endpoints (token auth)
@bp.post("/gate/scan")
@token_required
def ci_scan():
    pid = g.token["project_id"]
    _ensure_idle(pid)
    f = request.files.get("file")
    if not f or not f.filename.lower().endswith(".zip"):
        raise ApiError("Send the source as a .zip file in the 'file' field.")
    fd, tmp = tempfile.mkstemp(prefix="cg_ci_", suffix=".zip")
    os.close(fd)
    f.save(tmp)
    if not zipfile.is_zipfile(tmp):
        os.remove(tmp)
        raise ApiError("That file is not a valid ZIP archive.")
    sid = _new_scan(pid, g.user["id"], "zip", "CI upload")
    audit(g.user["id"], "scan.start", pid, {"scan_id": sid, "source": "ci"})
    start_scan(current_app._get_current_object(), sid, pid, g.user["id"], "zip", zip_path=tmp)
    return jsonify(scan_id=sid), 202


@bp.get("/gate/scan/<int:sid>")
@token_required
def ci_scan_status(sid):
    row = query(f"SELECT {SCAN_COLS} FROM scans s WHERE s.id=%s AND s.project_id=%s", (sid, g.token["project_id"]), one=True)
    if not row:
        raise ApiError("Scan not found", 404)
    return jsonify(**_shape(row))


@bp.post("/gate/evaluate")
@token_required
def ci_evaluate():
    ref = ((request.get_json(silent=True) or {}).get("ref") or "")[:100]
    out = evaluate_project(g.token["project_id"], "github_actions", ref, g.user["id"])
    return jsonify(result=out["result"], scan_id=out["scan_id"], evaluation_id=out["id"],
                   violations=[{"policy": c["policy"], "status": c["status"], "detail": c["detail"]} for c in out["checks"] if c["status"] in ("block", "warn")])
