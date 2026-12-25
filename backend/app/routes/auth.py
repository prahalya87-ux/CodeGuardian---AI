import re

from flask import Blueprint, g, jsonify, request

from ..db import execute, query
from ..utils.auth import check_password, create_token, hash_password, login_required

bp = Blueprint("auth", __name__, url_prefix="/api/auth")
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def audit(user_id, action, detail=None):
    import json
    execute("INSERT INTO audit_logs (user_id, action, detail, ip_address) VALUES (%s,%s,%s,%s)",
            (user_id, action, json.dumps(detail or {}), request.remote_addr))


@bp.post("/register")
def register():
    d = request.get_json(silent=True) or {}
    name = (d.get("full_name") or "").strip()
    email = (d.get("email") or "").strip().lower()
    pw = d.get("password") or ""

    errors = {}
    if len(name) < 2:
        errors["full_name"] = "Enter your full name"
    if not EMAIL_RE.match(email):
        errors["email"] = "Enter a valid email address"
    if len(pw) < 8 or not re.search(r"\d", pw) or not re.search(r"[A-Za-z]", pw):
        errors["password"] = "Use 8+ characters with letters and numbers"
    if errors:
        return jsonify(error="Validation failed", fields=errors), 400

    if query("SELECT id FROM users WHERE email=%s", (email,), one=True):
        return jsonify(error="Validation failed", fields={"email": "Email already registered"}), 409

    uid = execute("INSERT INTO users (full_name, email, password_hash) VALUES (%s,%s,%s)",
                  (name, email, hash_password(pw)))
    audit(uid, "user.register")
    return jsonify(token=create_token(uid),
                   user={"id": uid, "full_name": name, "email": email, "role": "developer"}), 201


@bp.post("/login")
def login():
    d = request.get_json(silent=True) or {}
    email = (d.get("email") or "").strip().lower()
    pw = d.get("password") or ""
    user = query("SELECT * FROM users WHERE email=%s AND is_active=1", (email,), one=True)
    # Same message for both failures so accounts can't be enumerated
    if not user or not check_password(pw, user["password_hash"]):
        return jsonify(error="Incorrect email or password"), 401
    audit(user["id"], "user.login")
    return jsonify(token=create_token(user["id"]),
                   user={k: user[k] for k in ("id", "full_name", "email", "role")})


@bp.get("/me")
@login_required
def me():
    return jsonify(user=g.user)


@bp.post("/forgot-password")
def forgot_password():
    # Always return the same response; email delivery is wired up in a later phase.
    return jsonify(message="If that email exists, reset instructions will be sent.")


@bp.patch("/profile")
@login_required
def update_profile():
    name = ((request.get_json(silent=True) or {}).get("full_name") or "").strip()
    if not 2 <= len(name) <= 120:
        return jsonify(error="Validation failed", fields={"full_name": "Enter your full name (2–120 characters)"}), 400
    execute("UPDATE users SET full_name=%s WHERE id=%s", (name, g.user["id"]))
    audit(g.user["id"], "user.profile")
    return jsonify(user={**g.user, "full_name": name})


@bp.post("/password")
@login_required
def change_password():
    d = request.get_json(silent=True) or {}
    current, new = d.get("current_password") or "", d.get("new_password") or ""
    row = query("SELECT password_hash FROM users WHERE id=%s", (g.user["id"],), one=True)
    if not check_password(current, row["password_hash"]):
        return jsonify(error="Validation failed", fields={"current_password": "Current password is incorrect"}), 400
    if len(new) < 8 or not re.search(r"\d", new) or not re.search(r"[A-Za-z]", new):
        return jsonify(error="Validation failed", fields={"new_password": "Use 8+ characters with letters and numbers"}), 400
    execute("UPDATE users SET password_hash=%s WHERE id=%s", (hash_password(new), g.user["id"]))
    audit(g.user["id"], "user.password")
    return jsonify(ok=True)
