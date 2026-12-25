import json

from flask import request

from ..db import execute


def audit(user_id, action, project_id=None, detail=None):
    execute(
        "INSERT INTO audit_logs (user_id, project_id, action, detail, ip_address) VALUES (%s,%s,%s,%s,%s)",
        (user_id, project_id, action, json.dumps(detail or {}), request.remote_addr),
    )
