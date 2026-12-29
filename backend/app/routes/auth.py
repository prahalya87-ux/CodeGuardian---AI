import hashlib
import secrets
import re
import smtplib
import ssl
from datetime import datetime, timedelta
from email.message import EmailMessage

from flask import Blueprint, current_app, g, jsonify, request

from ..db import execute, get_conn, query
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


def _smtp_ready():
    cfg = current_app.config
    has_username = bool(cfg["SMTP_USERNAME"])
    has_password = bool(cfg["SMTP_PASSWORD"])
    return bool(cfg["SMTP_HOST"] and cfg["SMTP_FROM_EMAIL"] and has_username == has_password)


def _send_reset_email(email, reset_url):
    cfg = current_app.config
    message = EmailMessage()
    message["Subject"] = "Reset your CodeGuardian password"
    message["From"] = cfg["SMTP_FROM_EMAIL"]
    message["To"] = email
    message.set_content(
        "We received a request to reset your CodeGuardian password.\n\n"
        f"Use this link within 60 minutes to choose a new password:\n{reset_url}\n\n"
        "If you did not request this, you can ignore this email."
    )

    context = ssl.create_default_context()
    if cfg["SMTP_USE_SSL"]:
        smtp = smtplib.SMTP_SSL(cfg["SMTP_HOST"], cfg["SMTP_PORT"], timeout=15, context=context)
    else:
        smtp = smtplib.SMTP(cfg["SMTP_HOST"], cfg["SMTP_PORT"], timeout=15)
    with smtp:
        smtp.ehlo()
        if not cfg["SMTP_USE_SSL"] and cfg["SMTP_USE_TLS"]:
            smtp.starttls(context=context)
            smtp.ehlo()
        if cfg["SMTP_USERNAME"]:
            smtp.login(cfg["SMTP_USERNAME"], cfg["SMTP_PASSWORD"])
        smtp.send_message(message)


def _consume_reset_token(token_hash, password_hash):
    conn = get_conn()
    started = False
    committed = False
    try:
        conn.begin()
        started = True
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT user_id FROM password_reset_tokens "
                "WHERE token_hash=%s AND used_at IS NULL AND expires_at > UTC_TIMESTAMP() FOR UPDATE",
                (token_hash,),
            )
            token = cursor.fetchone()
            if not token:
                return False

            cursor.execute(
                "UPDATE users SET password_hash=%s WHERE id=%s AND is_active=1",
                (password_hash, token["user_id"]),
            )
            if cursor.rowcount != 1:
                return False

            cursor.execute(
                "UPDATE password_reset_tokens SET used_at=UTC_TIMESTAMP() "
                "WHERE user_id=%s AND used_at IS NULL",
                (token["user_id"],),
            )
        conn.commit()
        committed = True
        return True
    finally:
        if started and not committed:
            conn.rollback()
        conn.close()


@bp.post("/forgot-password")
def forgot_password():
    email = ((request.get_json(silent=True) or {}).get("email") or "").strip().lower()
    if not EMAIL_RE.match(email):
        return jsonify(error="Enter a valid email address"), 400
    if not _smtp_ready():
        return jsonify(error="Password reset email is not configured. Set SMTP settings in backend/.env."), 503

    user = query("SELECT id, email FROM users WHERE email=%s AND is_active=1", (email,), one=True)
    message = "If an active account exists for that email, a password reset link has been sent."
    if not user:
        return jsonify(message=message)

    token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
    expires_at = datetime.utcnow() + timedelta(minutes=60)
    token_id = execute(
        "INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES (%s,%s,%s)",
        (user["id"], token_hash, expires_at),
    )
    reset_url = f"{current_app.config['FRONTEND_URL']}/reset-password#token={token}"
    try:
        _send_reset_email(user["email"], reset_url)
    except (OSError, smtplib.SMTPException) as error:
        current_app.logger.error("Password reset email delivery failed: %s", type(error).__name__)
        execute(
            "UPDATE password_reset_tokens SET used_at=UTC_TIMESTAMP() WHERE id=%s AND user_id=%s",
            (token_id, user["id"]),
        )
        return jsonify(error="Could not send the reset email. Check SMTP settings and try again."), 503
    return jsonify(message=message)


@bp.post("/reset-password")
def reset_password():
    data = request.get_json(silent=True) or {}
    token = (data.get("token") or "").strip()
    password = data.get("password") or ""
    confirmation = data.get("confirm_password") or ""

    errors = {}
    if not token:
        errors["token"] = "This reset link is invalid or expired."
    if len(password) < 8 or not re.search(r"\d", password) or not re.search(r"[A-Za-z]", password):
        errors["password"] = "Use 8+ characters with letters and numbers"
    if password != confirmation:
        errors["confirm_password"] = "Passwords do not match"
    if errors:
        return jsonify(error="Validation failed", fields=errors), 400

    token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
    if not _consume_reset_token(token_hash, hash_password(password)):
        return jsonify(error="This reset link is invalid, expired or already used."), 400
    return jsonify(message="Password changed. You can now log in.")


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
