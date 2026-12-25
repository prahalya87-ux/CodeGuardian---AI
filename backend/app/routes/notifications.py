from flask import Blueprint, g, jsonify

from ..db import execute, query
from ..utils.auth import login_required
from .settings import disabled_types

bp = Blueprint("notifications", __name__, url_prefix="/api/notifications")


@bp.get("")
@login_required
def list_notifications():
    off = disabled_types(g.user["id"])
    skip = f" AND type NOT IN ({','.join(['%s'] * len(off))})" if off else ""
    rows = query("SELECT id, project_id, type, title, body, is_read, created_at FROM notifications "
                 f"WHERE user_id=%s{skip} ORDER BY created_at DESC LIMIT 20", (g.user["id"], *off))
    unread = query(f"SELECT COUNT(*) c FROM notifications WHERE user_id=%s AND is_read=0{skip}",
                   (g.user["id"], *off), one=True)["c"]
    return jsonify(notifications=rows, unread=unread)


@bp.post("/read-all")
@login_required
def read_all():
    execute("UPDATE notifications SET is_read=1 WHERE user_id=%s", (g.user["id"],))
    return jsonify(ok=True)


@bp.post("/<int:nid>/read")
@login_required
def read_one(nid):
    execute("UPDATE notifications SET is_read=1 WHERE id=%s AND user_id=%s", (nid, g.user["id"]))
    return jsonify(ok=True)
