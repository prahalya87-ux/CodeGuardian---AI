from ..db import query
from .errors import ApiError

RANK = {"viewer": 1, "developer": 2, "owner": 3}


def require_project(project_id, user_id, min_role="viewer"):
    """Return the project row (with my_role) or raise 404 / 403.

    A user who is not a member gets 404 so project IDs can't be probed.
    """
    row = query(
        """SELECT p.*, pm.role AS my_role
           FROM projects p JOIN project_members pm ON pm.project_id = p.id
           WHERE p.id = %s AND pm.user_id = %s""",
        (project_id, user_id), one=True,
    )
    if not row:
        raise ApiError("Project not found", 404)
    if RANK[row["my_role"]] < RANK[min_role]:
        raise ApiError("You do not have permission to do this", 403)
    return row
