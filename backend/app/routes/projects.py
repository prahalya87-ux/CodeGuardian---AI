import re

from flask import Blueprint, g, jsonify, request

from ..db import execute, get_conn, query
from ..utils.access import require_project
from ..utils.audit import audit
from ..utils.auth import login_required
from ..utils.errors import ApiError

bp = Blueprint("projects", __name__, url_prefix="/api/projects")

ALLOWED_LANGS = ["Python", "JavaScript", "TypeScript", "Java"]
REPO_RE = re.compile(r"^https://github\.com/[\w.-]+/[\w.-]+?(\.git)?/?$")

LIST_SQL = """
SELECT p.id, p.name, p.description, p.repo_url, p.languages, p.is_demo, p.created_at, pm.role AS my_role,
  (SELECT status FROM scans s WHERE s.project_id = p.id ORDER BY s.id DESC LIMIT 1) AS latest_scan_status,
  (SELECT security_score FROM scans s WHERE s.project_id = p.id AND s.status IN ('completed','partial')
     ORDER BY s.id DESC LIMIT 1) AS security_score,
  (SELECT COUNT(*) FROM scans s WHERE s.project_id = p.id) AS scan_count,
  (SELECT COUNT(*) FROM vulnerabilities v WHERE v.project_id = p.id AND v.status <> 'verified_fixed') AS open_vulns
FROM projects p JOIN project_members pm ON pm.project_id = p.id
WHERE pm.user_id = %s {extra}
ORDER BY p.created_at DESC
"""


def serialize(row):
    row["languages"] = [l for l in (row.get("languages") or "").split(",") if l]
    return row


def clean_payload(d):
    fields = {}
    name = (d.get("name") or "").strip()
    desc = (d.get("description") or "").strip()
    repo = (d.get("repo_url") or "").strip()
    langs = d.get("languages") or []

    if not 2 <= len(name) <= 150:
        fields["name"] = "Project name must be 2–150 characters"
    if len(desc) > 1000:
        fields["description"] = "Description must be under 1000 characters"
    if repo and not REPO_RE.match(repo):
        fields["repo_url"] = "Enter a GitHub URL like https://github.com/owner/repo"
    if not isinstance(langs, list) or any(l not in ALLOWED_LANGS for l in langs):
        fields["languages"] = "Choose from: " + ", ".join(ALLOWED_LANGS)
    if fields:
        raise ApiError("Validation failed", 400, fields)
    return name, desc or None, repo or None, ",".join(langs)


@bp.get("")
@login_required
def list_projects():
    rows = query(LIST_SQL.format(extra=""), (g.user["id"],))
    return jsonify(projects=[serialize(r) for r in rows])


@bp.post("")
@login_required
def create_project():
    name, desc, repo, langs = clean_payload(request.get_json(silent=True) or {})
    uid = g.user["id"]

    pid = execute(
        "INSERT INTO projects (owner_id, name, description, repo_url, languages) VALUES (%s,%s,%s,%s,%s)",
        (uid, name, desc, repo, langs),
    )
    execute("INSERT INTO project_members (project_id, user_id, role) VALUES (%s,%s,'owner')", (pid, uid))

    # Default security gate policies (used by the Production Security Gate in a later phase)
    defaults = [
        ("block_critical", 1, 0), ("flag_high", 1, 0), ("block_secrets", 1, 0),
        ("require_recent_scan", 1, 7), ("require_fix_verification", 0, 0),
    ]
    for key, enabled, threshold in defaults:
        execute("INSERT INTO security_policies (project_id, policy_key, enabled, threshold) VALUES (%s,%s,%s,%s)",
                (pid, key, enabled, threshold))

    audit(uid, "project.create", pid, {"name": name})
    row = query(LIST_SQL.format(extra="AND p.id = %s"), (uid, pid), one=True)
    return jsonify(project=serialize(row)), 201


@bp.get("/<int:pid>")
@login_required
def get_project(pid):
    require_project(pid, g.user["id"])
    row = query(LIST_SQL.format(extra="AND p.id = %s"), (g.user["id"], pid), one=True)
    return jsonify(project=serialize(row))


@bp.put("/<int:pid>")
@login_required
def update_project(pid):
    require_project(pid, g.user["id"], "owner")
    name, desc, repo, langs = clean_payload(request.get_json(silent=True) or {})
    execute("UPDATE projects SET name=%s, description=%s, repo_url=%s, languages=%s WHERE id=%s",
            (name, desc, repo, langs, pid))
    audit(g.user["id"], "project.update", pid, {"name": name})
    row = query(LIST_SQL.format(extra="AND p.id = %s"), (g.user["id"], pid), one=True)
    return jsonify(project=serialize(row))


@bp.delete("/<int:pid>")
@login_required
def delete_project(pid):
    proj = require_project(pid, g.user["id"], "owner")
    execute("DELETE FROM projects WHERE id=%s", (pid,))  # children cascade via foreign keys
    audit(g.user["id"], "project.delete", None, {"name": proj["name"]})
    return jsonify(ok=True)
