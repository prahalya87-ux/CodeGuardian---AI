import json

from flask import Blueprint, current_app, g, jsonify, request

from ..db import execute, query
from ..services.ai import AiUnavailable, generate_explanation
from ..utils.access import require_project
from ..utils.audit import audit
from ..utils.auth import login_required
from ..utils.errors import ApiError

bp = Blueprint("vulnerabilities", __name__, url_prefix="/api/vulnerabilities")

SEVERITIES = ("critical", "high", "medium", "low")
STATUSES = ("open", "in_progress", "awaiting_verification", "verified_fixed", "reopened")
TOOLS = ("semgrep", "bandit", "gitleaks", "osv", "builtin")
FROM = ("FROM vulnerabilities v JOIN projects p ON p.id = v.project_id "
        "JOIN project_members pm ON pm.project_id = p.id AND pm.user_id = %s")


def _filters(skip_severity=False):
    where, params = [], []
    a = request.args
    if a.get("project_id", type=int):
        where.append("v.project_id = %s"); params.append(a.get("project_id", type=int))
    if not skip_severity and a.get("severity") in SEVERITIES:
        where.append("v.severity = %s"); params.append(a["severity"])
    if a.get("status") in STATUSES:
        where.append("v.status = %s"); params.append(a["status"])
    if a.get("tool") in TOOLS:
        where.append("v.tool = %s"); params.append(a["tool"])
    q = (a.get("q") or "").strip()[:100]
    if q:
        like = "%" + q.replace("%", r"\%").replace("_", r"\_") + "%"
        where.append("(v.title LIKE %s OR v.file_path LIKE %s OR v.rule_id LIKE %s OR v.cwe LIKE %s)")
        params += [like] * 4
    return (" AND " + " AND ".join(where)) if where else "", params


@bp.get("")
@login_required
def list_vulns():
    uid = g.user["id"]
    page = max(1, request.args.get("page", 1, type=int))
    size = 25
    clause, params = _filters()
    total = query(f"SELECT COUNT(*) c {FROM} WHERE 1=1{clause}", (uid, *params), one=True)["c"]
    rows = query(
        f"""SELECT v.id, v.project_id, p.name AS project_name, v.title, v.tool, v.rule_id, v.cwe, v.severity, v.file_path,
                   v.line_number, v.status, v.recurrence_count, v.detected_at, v.first_scan_id, v.last_scan_id,
                   (v.ai_explanation IS NOT NULL) AS has_ai
            {FROM} WHERE 1=1{clause}
            ORDER BY FIELD(v.severity,'critical','high','medium','low'), v.id DESC LIMIT %s OFFSET %s""",
        (uid, *params, size, (page - 1) * size))

    c2, p2 = _filters(skip_severity=True)
    cnt = {s: 0 for s in SEVERITIES}
    for r in query(f"SELECT v.severity, COUNT(*) c {FROM} WHERE 1=1{c2} GROUP BY v.severity", (uid, *p2)):
        cnt[r["severity"]] = r["c"]
    return jsonify(vulnerabilities=rows, total=total, page=page, page_size=size, counts=cnt)


def _load(vid):
    v = query("SELECT * FROM vulnerabilities WHERE id=%s", (vid,), one=True)
    if not v:
        raise ApiError("Vulnerability not found", 404)
    project = require_project(v["project_id"], g.user["id"])
    return v, project


def _ai(v):
    raw = v.get("ai_explanation")
    return json.loads(raw) if isinstance(raw, (str, bytes)) else raw


@bp.get("/<int:vid>")
@login_required
def detail(vid):
    v, project = _load(vid)
    history = query("SELECT event, remediation_note, created_at FROM security_memory WHERE vulnerability_id=%s "
                    "ORDER BY created_at DESC, id DESC LIMIT 20", (vid,))
    v["ai_explanation"] = _ai(v)
    v["project_name"] = project["name"]
    v["history"] = history
    v["ai_available"] = bool(current_app.config["ANTHROPIC_API_KEY"])
    v["task"] = query("""SELECT t.id, t.board_status, t.due_date, t.priority, u.full_name AS assignee_name
                         FROM remediation_tasks t LEFT JOIN users u ON u.id = t.assignee_id
                         WHERE t.vulnerability_id=%s ORDER BY t.id DESC LIMIT 1""", (vid,), one=True)
    v.pop("fingerprint", None)
    return jsonify(vulnerability=v)


@bp.post("/<int:vid>/explain")
@login_required
def explain(vid):
    v, _ = _load(vid)
    existing = _ai(v)
    regenerate = bool((request.get_json(silent=True) or {}).get("regenerate"))
    if existing and not regenerate:
        return jsonify(source="ai", explanation=existing)

    try:
        result = generate_explanation(v, current_app.config["ANTHROPIC_API_KEY"], current_app.config["ANTHROPIC_MODEL"])
    except AiUnavailable as e:
        # Scanner data stays authoritative; the client shows it as the fallback.
        return jsonify(source="scanner", explanation=None, notice=str(e)), 200

    execute("UPDATE vulnerabilities SET ai_explanation=%s WHERE id=%s", (json.dumps(result), vid))
    audit(g.user["id"], "vulnerability.explain", v["project_id"], {"vulnerability_id": vid})
    return jsonify(source="ai", explanation=result)
