from datetime import datetime

from ..db import execute, query
from .debt_calc import SLA_DAYS, finding_debt

SEVS = ("critical", "high", "medium", "low")
UNRESOLVED = ("open", "in_progress", "awaiting_verification", "reopened")


def scan_findings_debt(scan_id):
    """Per-finding debt for the findings observed in one scan, aged as of the scan's finish time."""
    scan = query("SELECT project_id, finished_at, created_at FROM scans WHERE id=%s", (scan_id,), one=True)
    ref = scan["finished_at"] or scan["created_at"] or datetime.now()
    rows = query("""SELECT v.id, v.title, v.severity, v.tool, v.file_path, v.line_number, v.status, v.detected_at,
                           v.recurrence_count, v.scanner_description
                    FROM scan_findings sf JOIN vulnerabilities v ON v.id = sf.vulnerability_id WHERE sf.scan_id=%s""", (scan_id,))
    for r in rows:
        r["age_days"] = max(0, (ref - r["detected_at"]).days)
        r["debt"] = finding_debt(r["severity"], r["tool"], r["file_path"], r["age_days"], r["recurrence_count"])
    return rows


def record_snapshot(scan_id):
    """Store the debt snapshot for a scan (idempotent)."""
    if query("SELECT id FROM security_debt_history WHERE scan_id=%s", (scan_id,), one=True):
        return
    scan = query("SELECT project_id FROM scans WHERE id=%s", (scan_id,), one=True)
    rows = scan_findings_debt(scan_id)
    c = {s: sum(1 for r in rows if r["severity"] == s) for s in SEVS}
    execute("INSERT INTO security_debt_history (project_id, scan_id, debt_score, open_critical, open_high, open_medium, open_low) "
            "VALUES (%s,%s,%s,%s,%s,%s,%s)",
            (scan["project_id"], scan_id, round(sum(r["debt"] for r in rows), 1), c["critical"], c["high"], c["medium"], c["low"]))


def project_history(pid):
    """Debt per completed scan, oldest first. Scans from before debt tracking existed are filled in on demand."""
    scans = query("SELECT id FROM scans WHERE project_id=%s AND status IN ('completed','partial') AND purpose='scan'", (pid,))
    for s in scans:
        record_snapshot(s["id"])
    rows = query("""SELECT h.scan_id, h.debt_score, h.open_critical, h.open_high, h.open_medium, h.open_low,
                           s.finished_at, s.created_at, s.security_score
                    FROM security_debt_history h JOIN scans s ON s.id = h.scan_id
                    WHERE h.project_id=%s ORDER BY COALESCE(s.finished_at, s.created_at), s.id""", (pid,))
    return [{"scan_id": r["scan_id"], "t": (r["finished_at"] or r["created_at"]).isoformat(), "debt": float(r["debt_score"]),
             "score": r["security_score"],
             "counts": {"critical": r["open_critical"], "high": r["open_high"], "medium": r["open_medium"], "low": r["open_low"]}}
            for r in rows]


def sla_overdue(findings):
    now = datetime.now()
    return [f for f in findings if f["status"] in UNRESOLVED and (now - f["detected_at"]).days > SLA_DAYS[f["severity"]]]


def significant_increase(pid, pct=0.2, min_points=15):
    """(previous, current) when debt rose by >=20% and >=15 points since the previous scan, else None."""
    h = project_history(pid)
    if len(h) < 2:
        return None
    prev, cur = h[-2]["debt"], h[-1]["debt"]
    return (prev, cur) if cur - prev >= min_points and (cur - prev) / max(prev, 1) >= pct else None
