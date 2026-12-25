from flask import Blueprint, g, jsonify, request

from ..db import execute, query
from ..utils.access import require_project
from ..utils.audit import audit
from ..utils.auth import login_required
from ..utils.errors import ApiError

bp = Blueprint("members", __name__, url_prefix="/api/projects/<int:pid>/members")


def _list(pid):
    return query("SELECT u.id AS user_id, u.full_name, u.email, pm.role FROM project_members pm JOIN users u ON u.id = pm.user_id "
                 "WHERE pm.project_id=%s ORDER BY FIELD(pm.role,'owner','developer','viewer'), u.full_name", (pid,))


@bp.get("")
@login_required
def list_members(pid):
    require_project(pid, g.user["id"])
    return jsonify(members=_list(pid))


@bp.post("")
@login_required
def add_member(pid):
    require_project(pid, g.user["id"], "owner")
    d = request.get_json(silent=True) or {}
    email, role = (d.get("email") or "").strip().lower(), d.get("role", "developer")
    if role not in ("developer", "viewer"):
        raise ApiError("Role must be developer or viewer", 400, {"role": "Choose developer or viewer"})
    user = query("SELECT id FROM users WHERE email=%s AND is_active=1", (email,), one=True)
    if not user:
        raise ApiError("No account with that email. Ask them to register first.", 404, {"email": "No account with that email"})
    if query("SELECT 1 FROM project_members WHERE project_id=%s AND user_id=%s", (pid, user["id"]), one=True):
        raise ApiError("That person is already on this project.", 409, {"email": "Already a member"})
    execute("INSERT INTO project_members (project_id, user_id, role) VALUES (%s,%s,%s)", (pid, user["id"], role))
    execute("INSERT INTO notifications (user_id, project_id, type, title, body) VALUES (%s,%s,'member_added','Added to a project',%s)",
            (user["id"], pid, f"{g.user['full_name']} added you as {role}."))
    audit(g.user["id"], "member.add", pid, {"user_id": user["id"], "role": role})
    return jsonify(members=_list(pid)), 201


@bp.delete("/<int:uid>")
@login_required
def remove_member(pid, uid):
    require_project(pid, g.user["id"], "owner")
    row = query("SELECT role FROM project_members WHERE project_id=%s AND user_id=%s", (pid, uid), one=True)
    if not row:
        raise ApiError("Member not found", 404)
    if row["role"] == "owner":
        raise ApiError("The project owner cannot be removed.", 400)
    execute("UPDATE remediation_tasks SET assignee_id=NULL WHERE project_id=%s AND assignee_id=%s AND board_status <> 'verified'", (pid, uid))
    execute("DELETE FROM project_members WHERE project_id=%s AND user_id=%s", (pid, uid))
    audit(g.user["id"], "member.remove", pid, {"user_id": uid})
    return jsonify(members=_list(pid))
