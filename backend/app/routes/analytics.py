from flask import Blueprint, Response, g, jsonify, request

from ..db import query
from ..services import debt as D
from ..services import report as R
from ..utils.access import require_project
from ..utils.auth import login_required
from ..utils.errors import ApiError

bp = Blueprint("analytics", __name__, url_prefix="/api/projects/<int:pid>")


@bp.get("/simulator")
@login_required
def simulator_input(pid):
    """Real unresolved findings from the latest scan, with their measured debt. The simulation itself runs in the browser."""
    require_project(pid, g.user["id"])
    hist = D.project_history(pid)
    if not hist:
        return jsonify(has_data=False)
    latest = hist[-1]
    rows = [f for f in D.scan_findings_debt(latest["scan_id"]) if f["status"] in D.UNRESOLVED]
    return jsonify(has_data=True, scan_id=latest["scan_id"], current_debt=round(sum(f["debt"] for f in rows), 1),
                   findings=[{"id": f["id"], "title": f["title"], "severity": f["severity"], "file": f["file_path"], "debt": f["debt"],
                              "age_days": f["age_days"], "recurrence": f["recurrence_count"]} for f in rows])


@bp.get("/report")
@login_required
def report_json(pid):
    require_project(pid, g.user["id"])
    return jsonify(report=R.build_report(pid))


@bp.get("/report.csv")
@login_required
def report_csv(pid):
    proj = require_project(pid, g.user["id"])
    kind = request.args.get("type", "vulnerabilities")
    if kind not in R.CSV_TYPES:
        raise ApiError("Unknown export type")
    name = "".join(c if c.isalnum() else "-" for c in proj["name"]).strip("-").lower()[:40] or "project"
    return Response(R.to_csv(pid, kind), mimetype="text/csv",
                    headers={"Content-Disposition": f'attachment; filename="{name}-{kind}.csv"'})


@bp.get("/report.pdf")
@login_required
def report_pdf(pid):
    proj = require_project(pid, g.user["id"])
    name = "".join(c if c.isalnum() else "-" for c in proj["name"]).strip("-").lower()[:40] or "project"
    return Response(R.to_pdf(R.build_report(pid)), mimetype="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="{name}-security-report.pdf"'})
