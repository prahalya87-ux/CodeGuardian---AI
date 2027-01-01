from datetime import date

from flask import Blueprint, g, jsonify, request

from ..db import query
from ..services import debt as D
from ..services.debt_calc import predict
from ..utils.access import require_project
from ..utils.auth import login_required

bp = Blueprint("dashboard", __name__, url_prefix="/api/dashboard")
SEVS = ("critical", "high", "medium", "low")


@bp.get("/summary")
@login_required
def summary():
    """Everything on the Overview page, computed from stored scans, findings and history. Empty until scans exist."""
    uid = g.user["id"]
    project_id = request.args.get("project_id", type=int)
    if project_id:
        require_project(project_id, uid)
        pids = [project_id]
    else:
        pids = [r["id"] for r in query("SELECT project_id id FROM project_members WHERE user_id=%s", (uid,))]

    base = {"projects": len(pids), "scans": 0, "open_total": 0, "severity": {s: 0 for s in SEVS}, "security_score": None,
            "debt": {"current": None, "delta": None}, "debt_trend": [], "recent_findings": [],
            "remediation": {"completed": 0, "pending": 0, "overdue": 0, "total": 0}, "activity": [], "deteriorating": []}
    if not pids:
        return jsonify(base)
    marks = ",".join(["%s"] * len(pids))
    P = tuple(pids)

    base["scans"] = query(f"SELECT COUNT(*) c FROM scans WHERE project_id IN ({marks})", P, one=True)["c"]
    for r in query(f"SELECT severity, COUNT(*) c FROM vulnerabilities WHERE project_id IN ({marks}) AND status <> 'verified_fixed' "
                   f"GROUP BY severity", P):
        base["severity"][r["severity"]] = r["c"]
    base["open_total"] = sum(base["severity"].values())

    # score + debt from per-project history
    hist = {pid: D.project_history(pid) for pid in pids}
    scores = [h[-1]["score"] for h in hist.values() if h and h[-1]["score"] is not None]
    base["security_score"] = round(sum(scores) / len(scores)) if scores else None

    events = sorted(((x["t"], pid, x["debt"]) for pid, h in hist.items() for x in h))
    latest, series = {}, []
    for t, pid, debt in events:
        latest[pid] = debt
        series.append({"t": t, "debt": round(sum(latest.values()), 1)})
    base["debt_trend"] = series[-30:]
    if series:
        cur = series[-1]["debt"]
        base["debt"] = {"current": cur, "delta": round(cur - series[-2]["debt"], 1) if len(series) > 1 else None}

    names = {r["id"]: r["name"] for r in query(f"SELECT id, name FROM projects WHERE id IN ({marks})", P)}
    for pid, h in hist.items():
        if len(h) < 2:
            continue
        pred = predict([x["debt"] for x in h])
        rise = (h[-1]["debt"] - h[-2]["debt"]) / max(h[-2]["debt"], 1)
        if rise > 0.10 or (pred["available"] and pred["direction"] == "deteriorating"):
            base["deteriorating"].append({"project_id": pid, "name": names.get(pid), "change_pct": round(rise * 100)})

    base["recent_findings"] = query(f"""SELECT v.id, v.title, v.severity, v.status, v.detected_at, p.name AS project_name,
            (SELECT u.full_name FROM remediation_tasks t JOIN users u ON u.id = t.assignee_id
             WHERE t.vulnerability_id = v.id ORDER BY t.id DESC LIMIT 1) AS assignee
        FROM vulnerabilities v JOIN projects p ON p.id = v.project_id
        WHERE v.project_id IN ({marks}) AND v.status <> 'verified_fixed'
        ORDER BY v.detected_at DESC, v.id DESC LIMIT 8""", P)

    t = query(f"""SELECT SUM(board_status='verified') completed, SUM(board_status<>'verified') pending,
                         SUM(board_status<>'verified' AND due_date < %s) overdue, COUNT(*) total
                  FROM remediation_tasks WHERE project_id IN ({marks})""", (date.today(), *P), one=True)
    base["remediation"] = {k: int(t[k] or 0) for k in ("completed", "pending", "overdue", "total")}

    act = []
    for s in query(f"SELECT id, project_id, status, total_findings, COALESCE(finished_at, created_at) at FROM scans "
                   f"WHERE project_id IN ({marks}) AND status IN ('completed','partial','failed') ORDER BY id DESC LIMIT 10", P):
        title = f"Scan #{s['id']} {'failed' if s['status'] == 'failed' else 'completed'}"
        detail = "No results produced" if s["status"] == "failed" else f"{s['total_findings']} finding(s) recorded"
        act.append({"type": "scan", "title": title, "detail": detail, "at": s["at"], "project_name": names.get(s["project_id"]),
                    "link": f"/app/scans/{s['id']}"})
    for m in query(f"""SELECT m.event, m.created_at, v.id, v.title, v.project_id FROM security_memory m
                       JOIN vulnerabilities v ON v.id = m.vulnerability_id
                       WHERE m.project_id IN ({marks}) AND m.event IN ('resolved','reappeared')
                       ORDER BY m.created_at DESC LIMIT 10""", P):
        fixed = m["event"] == "resolved"
        act.append({"type": "fix" if fixed else "reappeared", "title": "Fix verified" if fixed else "Vulnerability reappeared",
                    "detail": m["title"], "at": m["created_at"], "project_name": names.get(m["project_id"]),
                    "link": f"/app/vulnerabilities?open={m['id']}"})
    act.sort(key=lambda a: a["at"], reverse=True)
    base["activity"] = act[:12]
    return jsonify(base)
