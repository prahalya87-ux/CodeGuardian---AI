import json
import re
from datetime import date, datetime, timedelta

from flask import Blueprint, g, jsonify, request

from ..db import execute, query
from ..services.debt_calc import SLA_DAYS
from ..utils.access import require_project
from ..utils.audit import audit
from ..utils.auth import login_required
from ..utils.errors import ApiError

bp = Blueprint("tasks", __name__, url_prefix="/api")

PRIORITIES = ("low", "medium", "high", "urgent")
MOVABLE = ("open", "in_progress", "review")
PRIORITY_BY_SEV = {"critical": "urgent", "high": "high", "medium": "medium", "low": "low"}

TASK_SQL = """
SELECT t.id, t.project_id, p.name AS project_name, t.vulnerability_id, v.title, v.severity, v.file_path, v.line_number, v.tool,
       t.assignee_id, u.full_name AS assignee_name, t.priority, t.board_status, t.due_date, t.created_at, t.comments,
       (t.due_date IS NOT NULL AND t.due_date < CURDATE() AND t.board_status <> 'verified') AS overdue,
       (SELECT result FROM fix_verifications f WHERE f.task_id = t.id ORDER BY f.id DESC LIMIT 1) AS last_result
FROM remediation_tasks t
JOIN vulnerabilities v ON v.id = t.vulnerability_id
JOIN projects p ON p.id = t.project_id
JOIN project_members pm ON pm.project_id = p.id AND pm.user_id = %s
LEFT JOIN users u ON u.id = t.assignee_id
"""


def _comments(row):
    raw = row.get("comments")
    return json.loads(raw) if isinstance(raw, (str, bytes)) else (raw or [])


def _shape(row, with_comments=False):
    comments = _comments(row)
    row["comment_count"] = len(comments)
    row["overdue"] = bool(row["overdue"])
    if with_comments:
        row["comments"] = comments
    else:
        row.pop("comments", None)
    return row


def _task(tid, uid):
    row = query(TASK_SQL + " WHERE t.id=%s", (uid, tid), one=True)
    if not row:
        raise ApiError("Task not found", 404)
    return row


def _sync_vuln(vid, board):
    v = query("SELECT status, recurrence_count FROM vulnerabilities WHERE id=%s", (vid,), one=True)
    if not v or v["status"] == "verified_fixed":
        return
    new = {"in_progress": "in_progress", "review": "awaiting_verification",
           "open": "reopened" if v["recurrence_count"] > 0 or v["status"] == "reopened" else "open"}[board]
    execute("UPDATE vulnerabilities SET status=%s WHERE id=%s", (new, vid))


def _valid_assignee(pid, assignee_id):
    if assignee_id in (None, ""):
        return None
    row = query("SELECT role FROM project_members WHERE project_id=%s AND user_id=%s", (pid, assignee_id), one=True)
    if not row or row["role"] == "viewer":
        raise ApiError("Assignee must be a developer on this project.", 400, {"assignee_id": "Choose a project developer"})
    return int(assignee_id)


def _valid_date(s):
    if s in (None, ""):
        return None
    if not re.match(r"^\d{4}-\d{2}-\d{2}$", str(s)):
        raise ApiError("Invalid date", 400, {"due_date": "Use YYYY-MM-DD"})
    try:
        return datetime.strptime(s, "%Y-%m-%d").date()
    except ValueError:
        raise ApiError("Invalid date", 400, {"due_date": "Not a real date"})


def _deadline_notifications(uid):
    """Create (once per task) 'due soon' and 'overdue' alerts for tasks assigned to this user."""
    for t in query("SELECT t.id, t.project_id, t.due_date, v.title FROM remediation_tasks t JOIN vulnerabilities v ON v.id=t.vulnerability_id "
                   "WHERE t.assignee_id=%s AND t.board_status <> 'verified' AND t.due_date IS NOT NULL AND t.due_date <= %s",
                   (uid, date.today() + timedelta(days=2))):
        overdue = t["due_date"] < date.today()
        ntype, title = ("task_overdue", "Task overdue") if overdue else ("task_due_soon", "Task due soon")
        marker = f"[task:{t['id']}]"
        if not query("SELECT id FROM notifications WHERE user_id=%s AND type=%s AND body LIKE %s LIMIT 1", (uid, ntype, f"%{marker}")):
            execute("INSERT INTO notifications (user_id, project_id, type, title, body) VALUES (%s,%s,%s,%s,%s)",
                    (uid, t["project_id"], ntype, title, f"“{t['title']}” is due {t['due_date']}. {marker}"))


@bp.get("/tasks")
@login_required
def list_tasks():
    uid = g.user["id"]
    _deadline_notifications(uid)
    where, params = "", [uid]
    a = request.args
    if a.get("project_id", type=int):
        where += " AND t.project_id=%s"; params.append(a.get("project_id", type=int))
    if a.get("assignee") == "me":
        where += " AND t.assignee_id=%s"; params.append(uid)
    elif a.get("assignee_id", type=int):
        where += " AND t.assignee_id=%s"; params.append(a.get("assignee_id", type=int))
    if a.get("severity") in ("critical", "high", "medium", "low"):
        where += " AND v.severity=%s"; params.append(a["severity"])
    rows = query(TASK_SQL + " WHERE 1=1" + where + " ORDER BY FIELD(t.priority,'urgent','high','medium','low'), t.due_date IS NULL, t.due_date, t.id", tuple(params))
    return jsonify(tasks=[_shape(r) for r in rows])


@bp.get("/tasks/<int:tid>")
@login_required
def task_detail(tid):
    t = _task(tid, g.user["id"])
    vers = query("SELECT id, result, reason, source, note, created_at, finished_at, rescan_id FROM fix_verifications WHERE task_id=%s ORDER BY id DESC", (tid,))
    return jsonify(task=_shape(t, True), verifications=vers)


@bp.post("/tasks")
@login_required
def create_task():
    d = request.get_json(silent=True) or {}
    v = query("SELECT id, project_id, severity, status FROM vulnerabilities WHERE id=%s", (d.get("vulnerability_id"),), one=True)
    if not v:
        raise ApiError("Vulnerability not found", 404)
    require_project(v["project_id"], g.user["id"], "developer")
    if v["status"] == "verified_fixed":
        raise ApiError("This vulnerability is already verified fixed.", 409)
    if query("SELECT id FROM remediation_tasks WHERE vulnerability_id=%s AND board_status <> 'verified'", (v["id"],), one=True):
        raise ApiError("This vulnerability already has an active remediation task.", 409)

    assignee = _valid_assignee(v["project_id"], d.get("assignee_id"))
    due = _valid_date(d.get("due_date")) or (date.today() + timedelta(days=SLA_DAYS[v["severity"]]))
    prio = d.get("priority") or PRIORITY_BY_SEV[v["severity"]]
    if prio not in PRIORITIES:
        raise ApiError("Invalid priority", 400, {"priority": "Choose low, medium, high or urgent"})

    tid = execute("INSERT INTO remediation_tasks (project_id, vulnerability_id, assignee_id, created_by, priority, due_date, comments) "
                  "VALUES (%s,%s,%s,%s,%s,%s,%s)", (v["project_id"], v["id"], assignee, g.user["id"], prio, due, json.dumps([])))
    audit(g.user["id"], "task.create", v["project_id"], {"task_id": tid, "vulnerability_id": v["id"]})
    if assignee and assignee != g.user["id"]:
        execute("INSERT INTO notifications (user_id, project_id, type, title, body) VALUES (%s,%s,'task_assigned','Task assigned to you',%s)",
                (assignee, v["project_id"], f"{g.user['full_name']} assigned you a remediation task. [task:{tid}]"))
    return jsonify(task=_shape(_task(tid, g.user["id"]))), 201


@bp.patch("/tasks/<int:tid>")
@login_required
def update_task(tid):
    t = _task(tid, g.user["id"])
    require_project(t["project_id"], g.user["id"], "developer")
    d = request.get_json(silent=True) or {}
    sets, params = [], []

    if "board_status" in d:
        target = d["board_status"]
        if t["board_status"] == "verified":
            raise ApiError("Verified tasks are locked.", 409)
        if target == "verified":
            raise ApiError("A task becomes Verified only when a re-scan confirms the fix. Submit the fix in Fix Verification.", 409)
        if target not in MOVABLE:
            raise ApiError("Invalid status", 400)
        sets.append("board_status=%s"); params.append(target)
    if "assignee_id" in d:
        sets.append("assignee_id=%s"); params.append(_valid_assignee(t["project_id"], d["assignee_id"]))
    if "due_date" in d:
        sets.append("due_date=%s"); params.append(_valid_date(d["due_date"]))
    if "priority" in d:
        if d["priority"] not in PRIORITIES:
            raise ApiError("Invalid priority", 400)
        sets.append("priority=%s"); params.append(d["priority"])
    if not sets:
        raise ApiError("Nothing to update", 400)

    execute(f"UPDATE remediation_tasks SET {', '.join(sets)} WHERE id=%s", (*params, tid))
    if "board_status" in d:
        _sync_vuln(t["vulnerability_id"], d["board_status"])
    new_assignee = d.get("assignee_id")
    if new_assignee and int(new_assignee) not in (g.user["id"], t["assignee_id"]):
        execute("INSERT INTO notifications (user_id, project_id, type, title, body) VALUES (%s,%s,'task_assigned','Task assigned to you',%s)",
                (int(new_assignee), t["project_id"], f"{g.user['full_name']} assigned you “{t['title']}”. [task:{tid}]"))
    audit(g.user["id"], "task.update", t["project_id"], {"task_id": tid, "changes": list(d.keys())})
    return jsonify(task=_shape(_task(tid, g.user["id"]), True))


@bp.post("/tasks/<int:tid>/comments")
@login_required
def add_comment(tid):
    t = _task(tid, g.user["id"])
    require_project(t["project_id"], g.user["id"], "developer")
    text = ((request.get_json(silent=True) or {}).get("text") or "").strip()
    if not 1 <= len(text) <= 1000:
        raise ApiError("Comment must be 1–1000 characters", 400, {"text": "Write between 1 and 1000 characters"})
    comments = _comments(t)
    if len(comments) >= 100:
        raise ApiError("This task has reached the comment limit.", 409)
    comments.append({"user_id": g.user["id"], "name": g.user["full_name"], "text": text, "at": datetime.now().isoformat(timespec="seconds")})
    execute("UPDATE remediation_tasks SET comments=%s WHERE id=%s", (json.dumps(comments), tid))
    return jsonify(comments=comments), 201


@bp.delete("/tasks/<int:tid>")
@login_required
def delete_task(tid):
    t = _task(tid, g.user["id"])
    proj = require_project(t["project_id"], g.user["id"], "developer")
    if t["board_status"] == "verified":
        raise ApiError("Verified tasks are part of the fix history and cannot be deleted.", 409)
    created = query("SELECT created_by FROM remediation_tasks WHERE id=%s", (tid,), one=True)["created_by"]
    if proj["my_role"] != "owner" and created != g.user["id"]:
        raise ApiError("Only the project owner or the task's creator can delete it.", 403)
    execute("DELETE FROM remediation_tasks WHERE id=%s", (tid,))
    _sync_vuln(t["vulnerability_id"], "open")
    audit(g.user["id"], "task.delete", t["project_id"], {"task_id": tid})
    return jsonify(ok=True)
