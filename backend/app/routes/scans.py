import json
import os
import re
import tempfile
import zipfile

from flask import Blueprint, current_app, g, jsonify, request
from werkzeug.utils import secure_filename

from ..db import execute, query
from ..services.scanner.extract import SKIP_DIRS
from ..services.scanner.engine import start_scan
from ..utils.access import require_project
from ..utils.audit import audit
from ..utils.auth import login_required
from ..utils.errors import ApiError

bp = Blueprint("scans", __name__, url_prefix="/api")

SCAN_COLS = """s.id, s.project_id, s.source, s.source_label, s.status, s.progress, s.current_step, s.files_scanned,
  s.total_findings, s.security_score, s.duration_seconds, s.severity_counts, s.tools_run, s.error_message,
  s.created_at, s.finished_at, s.purpose"""


def _shape(row):
    if row and isinstance(row.get("severity_counts"), (str, bytes)):
        row["severity_counts"] = json.loads(row["severity_counts"])
    return row


def _ensure_idle(pid):
    if query("SELECT id FROM scans WHERE project_id=%s AND status IN ('queued','running') LIMIT 1", (pid,), one=True):
        raise ApiError("A scan is already running for this project. Wait for it to finish.", 409)


def _new_scan(pid, uid, source, label):
    return execute("INSERT INTO scans (project_id, triggered_by, source, status, source_label, current_step) "
                   "VALUES (%s,%s,%s,'queued',%s,'Queued')", (pid, uid, source, label))


@bp.post("/projects/<int:pid>/scans")
@login_required
def upload_scan(pid):
    require_project(pid, g.user["id"], "developer")
    _ensure_idle(pid)
    f = request.files.get("file")
    if not f or not f.filename:
        raise ApiError("Choose a .zip file to upload.")
    if not f.filename.lower().endswith(".zip"):
        raise ApiError("Only .zip archives are supported.")

    fd, tmp = tempfile.mkstemp(prefix="cg_upload_", suffix=".zip")
    os.close(fd)
    f.save(tmp)
    if not zipfile.is_zipfile(tmp):
        os.remove(tmp)
        raise ApiError("That file is not a valid ZIP archive.")

    label = secure_filename(f.filename) or "upload.zip"
    sid = _new_scan(pid, g.user["id"], "zip", label)
    audit(g.user["id"], "scan.start", pid, {"scan_id": sid, "source": "zip", "file": label})
    start_scan(current_app._get_current_object(), sid, pid, g.user["id"], "zip", zip_path=tmp)
    return jsonify(scan=_shape(query(f"SELECT {SCAN_COLS} FROM scans s WHERE s.id=%s", (sid,), one=True))), 202


@bp.post("/projects/<int:pid>/scans/folder")
@login_required
def folder_scan(pid):
    require_project(pid, g.user["id"], "developer")
    _ensure_idle(pid)

    files = request.files.getlist("files")
    try:
        paths = json.loads(request.form.get("paths", ""))
    except ValueError:
        raise ApiError("Folder upload paths are missing or invalid.")
    if not isinstance(paths, list) or len(paths) != len(files) or not files:
        raise ApiError("Choose a folder containing files.")

    ignored = {name.lower() for name in SKIP_DIRS}
    entries = []
    seen = set()
    for file, path in zip(files, paths):
        if not isinstance(path, str):
            raise ApiError("Folder upload contains an invalid file path.")
        name = path.replace("\\", "/")
        parts = name.split("/")
        if (not name or "\x00" in name or name.startswith("/") or re.match(r"^[A-Za-z]:", name)
                or any(part in ("", ".", "..") for part in parts)):
            raise ApiError("Folder upload contains an unsafe file path.")
        if any(part.lower() in ignored for part in parts):
            continue
        key = name.casefold()
        if key in seen:
            raise ApiError("Folder upload contains duplicate file paths.")
        seen.add(key)
        entries.append((file, name))

    if not entries:
        raise ApiError("The selected folder has no files that can be scanned.")
    if len(entries) > current_app.config["MAX_ZIP_FILES"]:
        raise ApiError(f"Folder contains too many files (limit {current_app.config['MAX_ZIP_FILES']}).")

    fd, tmp = tempfile.mkstemp(prefix="cg_folder_", suffix=".zip")
    os.close(fd)
    queued = False
    try:
        total = 0
        with zipfile.ZipFile(tmp, "w", compression=zipfile.ZIP_DEFLATED) as archive:
            for file, name in entries:
                info = zipfile.ZipInfo(name)
                info.compress_type = zipfile.ZIP_DEFLATED
                with archive.open(info, "w") as member:
                    while True:
                        chunk = file.stream.read(65536)
                        if not chunk:
                            break
                        total += len(chunk)
                        if total > current_app.config["MAX_ZIP_UNCOMPRESSED_BYTES"]:
                            limit = current_app.config["MAX_ZIP_UNCOMPRESSED_BYTES"] // (1024 * 1024)
                            raise ApiError(f"Folder expands to more than {limit} MB.")
                        member.write(chunk)

        root = entries[0][1].split("/", 1)[0]
        label = f"Folder: {secure_filename(root) or 'source'}"[:255]
        sid = _new_scan(pid, g.user["id"], "zip", label)
        audit(g.user["id"], "scan.start", pid, {"scan_id": sid, "source": "folder", "folder": label})
        start_scan(current_app._get_current_object(), sid, pid, g.user["id"], "zip", zip_path=tmp)
        queued = True
        return jsonify(scan=_shape(query(f"SELECT {SCAN_COLS} FROM scans s WHERE s.id=%s", (sid,), one=True))), 202
    finally:
        if not queued and os.path.exists(tmp):
            os.remove(tmp)


@bp.post("/projects/<int:pid>/scans/github")
@login_required
def github_scan(pid):
    project = require_project(pid, g.user["id"], "developer")
    if not project["repo_url"]:
        raise ApiError("Add a GitHub repository URL to this project first (use Edit).")
    _ensure_idle(pid)
    sid = _new_scan(pid, g.user["id"], "github", project["repo_url"].replace("https://github.com/", ""))
    audit(g.user["id"], "scan.start", pid, {"scan_id": sid, "source": "github"})
    start_scan(current_app._get_current_object(), sid, pid, g.user["id"], "github", repo_url=project["repo_url"])
    return jsonify(scan=_shape(query(f"SELECT {SCAN_COLS} FROM scans s WHERE s.id=%s", (sid,), one=True))), 202


@bp.get("/projects/<int:pid>/scans")
@login_required
def project_scans(pid):
    require_project(pid, g.user["id"])
    rows = query(f"SELECT {SCAN_COLS} FROM scans s WHERE s.project_id=%s ORDER BY s.id DESC LIMIT 50", (pid,))
    return jsonify(scans=[_shape(r) for r in rows])


@bp.get("/scans")
@login_required
def all_scans():
    pid = request.args.get("project_id", type=int)
    extra, params = ("AND s.project_id=%s", (g.user["id"], pid)) if pid else ("", (g.user["id"],))
    rows = query(f"""SELECT {SCAN_COLS}, p.name AS project_name FROM scans s
                     JOIN projects p ON p.id = s.project_id
                     JOIN project_members pm ON pm.project_id = p.id AND pm.user_id=%s
                     WHERE 1=1 {extra} ORDER BY s.id DESC LIMIT 100""", params)
    return jsonify(scans=[_shape(r) for r in rows])


@bp.get("/scans/<int:sid>")
@login_required
def scan_detail(sid):
    row = query(f"SELECT {SCAN_COLS}, p.name AS project_name FROM scans s JOIN projects p ON p.id=s.project_id WHERE s.id=%s",
                (sid,), one=True)
    if not row:
        raise ApiError("Scan not found", 404)
    require_project(row["project_id"], g.user["id"])

    tools = query("SELECT tool, state, message, exit_code, finding_count FROM scan_results WHERE scan_id=%s ORDER BY id", (sid,))
    findings = query("""SELECT v.id, v.title, v.tool, v.rule_id, v.cwe, v.severity, v.file_path, v.line_number, v.code_snippet,
                               v.scanner_description, v.status, v.recurrence_count
                        FROM scan_findings sf JOIN vulnerabilities v ON v.id = sf.vulnerability_id
                        WHERE sf.scan_id=%s
                        ORDER BY FIELD(v.severity,'critical','high','medium','low'), v.file_path, v.line_number LIMIT 500""", (sid,))
    return jsonify(scan=_shape(row), tools=tools, findings=findings)
