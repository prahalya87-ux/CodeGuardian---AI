import datetime
import hashlib
from functools import wraps

import bcrypt
import jwt
from flask import current_app, g, jsonify, request

from ..db import query


def hash_password(pw: str) -> str:
    return bcrypt.hashpw(pw.encode(), bcrypt.gensalt()).decode()


def check_password(pw: str, hashed: str) -> bool:
    return bcrypt.checkpw(pw.encode(), hashed.encode())


def create_token(user_id: int) -> str:
    hours = current_app.config["JWT_EXPIRY_HOURS"]
    payload = {
        "sub": str(user_id),
        "iat": datetime.datetime.utcnow(),
        "exp": datetime.datetime.utcnow() + datetime.timedelta(hours=hours),
    }
    return jwt.encode(payload, current_app.config["SECRET_KEY"], algorithm="HS256")


def login_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        header = request.headers.get("Authorization", "")
        if not header.startswith("Bearer "):
            return jsonify(error="Missing authentication token"), 401
        try:
            data = jwt.decode(header[7:], current_app.config["SECRET_KEY"], algorithms=["HS256"])
        except jwt.ExpiredSignatureError:
            return jsonify(error="Session expired. Please log in again."), 401
        except jwt.InvalidTokenError:
            return jsonify(error="Invalid token"), 401
        user = query("SELECT id, full_name, email, role FROM users WHERE id=%s AND is_active=1",
                     (int(data["sub"]),), one=True)
        if not user:
            return jsonify(error="User not found"), 401
        g.user = user
        return fn(*args, **kwargs)
    return wrapper


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def token_required(fn):
    """Auth for CI: header X-CodeGuardian-Token. The token is bound to one project and to the user who created it,
    and only works while that user is still a developer or owner of the project."""
    from ..db import execute
    @wraps(fn)
    def wrapper(*args, **kwargs):
        raw = request.headers.get("X-CodeGuardian-Token", "")
        row = query("""SELECT t.id, t.project_id, t.user_id, u.full_name, pm.role
                       FROM api_tokens t JOIN users u ON u.id = t.user_id AND u.is_active = 1
                       LEFT JOIN project_members pm ON pm.project_id = t.project_id AND pm.user_id = t.user_id
                       WHERE t.token_hash=%s""", (hash_token(raw),), one=True) if raw else None
        if not row:
            return jsonify(error="Invalid or missing API token"), 401
        if row["role"] not in ("owner", "developer"):
            return jsonify(error="The token's owner no longer has developer access to this project"), 403
        execute("UPDATE api_tokens SET last_used_at=NOW() WHERE id=%s", (row["id"],))
        g.token = row
        g.user = {"id": row["user_id"], "full_name": row["full_name"]}
        return fn(*args, **kwargs)
    return wrapper
