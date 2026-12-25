import json
import os
import re
import tempfile
import zipfile

from flask import Blueprint, current_app, g, jsonify, request
from werkzeug.utils import secure_filename

from ..db import execute, query
from ..services.scanner.engine import start_scan
from ..utils.access import require_project
from ..utils.audit import audit
from ..utils.auth import login_required
from ..utils.errors import ApiError
from .scans import _ensure_idle

bp = Blueprint("verifications", __name__, url_prefix="/api")

LIST_SQL = """
SELECT f.id, f.task_id, f.vulnerability_id, f.result, f.reason, f.source, f.note, f.new_findings_count, f.still_present,
       f.created_at, f.finished_at, f.rescan_id, v.title, v.severity, v.file_path, v.line_number, p.id AS project_id, p.name AS project_name,
       u.full_name AS submitted_by_name, s.status AS scan_status, s.progress, s.current_step
FROM fix_verifications f
JOIN vulnerabilities v ON v.id = f.vulnerability_id
JOIN projects p ON p.id = v.project_id
JOIN project_members pm ON pm.project_id = p.id AND pm.user_id = %s
LEFT JOIN users u ON u.id = f.submitted_by
LEFT JOIN scans s ON s.id = f.rescan_id
"""


@bp.post("/tasks/<int:tid>/verify")
@login_required
def submit_fix(tid):
    task = query("SELECT * FROM remediation_tasks WHERE id=%s", (tid,), one=True)
    if not task:
        raise ApiError("Task not found", 404)
    project = require_project(task["project_id"], g.user["id"], "developer")
    if task["board_status"] not in ("in_progress", "review"):
        raise ApiError("Move the task to In Progress before submitting a fix.", 409)
    _ensure_idle(task["project_id"])

    source = request.form.get("source", "zip")
    note = (request.form.get("note") or "").strip()[:1000]
    commit = (request.form.get("commit") or "").strip()
    zip_path, label = None, None

    if source == "zip":
        f = request.files.get("file")
        if not f or not f.filename or not f.filename.lower().endswith(".zip"):
            raise ApiError("Upload the updated project as a .zip file.")
        fd, zip_path = tempfile.mkstemp(prefix="cg_fix_", suffix=".zip")
        os.close(fd)
        f.save(zip_path)
        if not zipfile.is_zipfile(zip_path):
            os.remove(zip_path)
            raise ApiError("That file is not a valid ZIP archive.")
        label = secure_filename(f.filename) or "fix.zip"
    elif source == "github":
        if not project["repo_url"]:
            raise ApiError("Add a GitHub repository URL to this project first.")
        if commit and not re.match(r"^[0-9a-fA-F]{40}$", commit):
            raise ApiError("Enter the full 40-character commit SHA, or leave it empty for the latest default branch.", 400, {"commit": "Full 40-character SHA required"})
        label = (project["repo_url"].replace("https://github.com/", "")) + (f"@{commit[:7]}" if commit else "")
    else:
        raise ApiError("Unknown source")

    fv = execute("INSERT INTO fix_verifications (task_id, vulnerability_id, submitted_by, result, source, note) VALUES (%s,%s,%s,'pending',%s,%s)",
                 (tid, task["vulnerability_id"], g.user["id"], source, note or None))
    scan_id = execute("INSERT INTO scans (project_id, triggered_by, source, status, source_label, current_step, purpose) "
                      "VALUES (%s,%s,%s,'queued',%s,'Queued','verification')", (task["project_id"], g.user["id"], source, label))
    execute("UPDATE fix_verifications SET rescan_id=%s WHERE id=%s", (scan_id, fv))
    execute("UPDATE remediation_tasks SET board_status='review' WHERE id=%s", (tid,))
    execute("UPDATE vulnerabilities SET status='awaiting_verification' WHERE id=%s AND status <> 'verified_fixed'", (task["vulnerability_id"],))
    audit(g.user["id"], "fix.submit", task["project_id"], {"task_id": tid, "verification_id": fv, "source": source})

    start_scan(current_app._get_current_object(), scan_id, task["project_id"], g.user["id"], source,
               zip_path=zip_path, repo_url=project["repo_url"] if source == "github" else None,
               verification_id=fv, commit=commit or None)
    return jsonify(verification=query(LIST_SQL + " WHERE f.id=%s", (g.user["id"], fv), one=True)), 202


@bp.get("/verifications")
@login_required
def list_verifications():
    pid = request.args.get("project_id", type=int)
    extra, params = (" AND p.id=%s", (g.user["id"], pid)) if pid else ("", (g.user["id"],))
    rows = query(LIST_SQL + " WHERE 1=1" + extra + " ORDER BY f.id DESC LIMIT 50", params)
    return jsonify(verifications=rows)


@bp.get("/verifications/<int:vid>")
@login_required
def verification_detail(vid):
    row = query(LIST_SQL + " WHERE f.id=%s", (g.user["id"], vid), one=True)
    if not row:
        raise ApiError("Verification not found", 404)
    raw = query("SELECT comparison FROM fix_verifications WHERE id=%s", (vid,), one=True)["comparison"]
    row["comparison"] = json.loads(raw) if isinstance(raw, (str, bytes)) else raw
    return jsonify(verification=row)
