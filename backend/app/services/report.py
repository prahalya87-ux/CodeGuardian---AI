"""Report data (JSON), CSV and PDF exports. Everything comes from stored project data."""
import csv
import io
from datetime import datetime

from ..db import query
from . import debt as D
from .debt_calc import predict

CSV_TYPES = {
    "vulnerabilities": ("SELECT id, title, severity, status, tool, rule_id, cwe, file_path, line_number, recurrence_count, detected_at, resolved_at "
                        "FROM vulnerabilities WHERE project_id=%s ORDER BY FIELD(severity,'critical','high','medium','low'), id", None),
    "tasks": ("SELECT t.id, v.title, v.severity, t.board_status, t.priority, u.full_name AS assignee, t.due_date, t.created_at "
              "FROM remediation_tasks t JOIN vulnerabilities v ON v.id=t.vulnerability_id LEFT JOIN users u ON u.id=t.assignee_id "
              "WHERE t.project_id=%s ORDER BY t.id", None),
    "debt_history": (None, "debt"),
    "gate_history": ("SELECT id, result, source, ref, scan_id, evaluated_at FROM gate_evaluations WHERE project_id=%s ORDER BY id DESC", None),
}


def _safe(v):
    """Neutralise spreadsheet formula injection (cells starting with = + - @)."""
    if v is None:
        return ""
    s = str(v)
    return "'" + s if s[:1] in ("=", "+", "-", "@") else s


def to_csv(pid, kind):
    sql, special = CSV_TYPES[kind]
    rows = ([{"scan_id": h["scan_id"], "date": h["t"], "debt": h["debt"], "score": h["score"], **{f"open_{k}": v for k, v in h["counts"].items()}}
             for h in D.project_history(pid)] if special == "debt" else query(sql, (pid,)))
    out = io.StringIO()
    if rows:
        w = csv.writer(out)
        w.writerow(rows[0].keys())
        for r in rows:
            w.writerow([_safe(v) for v in r.values()])
    else:
        out.write("no data\n")
    return out.getvalue()


def build_report(pid):
    p = query("SELECT id, name, description, languages, is_demo, created_at FROM projects WHERE id=%s", (pid,), one=True)
    history = D.project_history(pid)
    sev = {s: 0 for s in ("critical", "high", "medium", "low")}
    for r in query("SELECT severity, COUNT(*) c FROM vulnerabilities WHERE project_id=%s AND status <> 'verified_fixed' GROUP BY severity", (pid,)):
        sev[r["severity"]] = r["c"]
    by_status = {r["status"]: r["c"] for r in query("SELECT status, COUNT(*) c FROM vulnerabilities WHERE project_id=%s GROUP BY status", (pid,))}

    t = query("SELECT COUNT(*) total, SUM(board_status='verified') done, SUM(board_status<>'verified') pending, "
              "SUM(board_status<>'verified' AND due_date < CURDATE()) overdue FROM remediation_tasks WHERE project_id=%s", (pid,), one=True)
    fix = query("SELECT AVG(TIMESTAMPDIFF(HOUR, detected_at, resolved_at)) h, COUNT(*) c FROM vulnerabilities "
                "WHERE project_id=%s AND status='verified_fixed' AND resolved_at IS NOT NULL", (pid,), one=True)
    ver = query("SELECT COUNT(*) total, SUM(result='verified_fixed') ok, SUM(result='failed') failed, SUM(result='inconclusive') inc "
                "FROM fix_verifications f JOIN vulnerabilities v ON v.id=f.vulnerability_id WHERE v.project_id=%s AND f.result <> 'pending'", (pid,), one=True)

    devs = query("""SELECT COALESCE(u.full_name,'Unassigned') name, SUM(t.board_status='open') open_c, SUM(t.board_status='in_progress') in_progress,
                           SUM(t.board_status='review') review, SUM(t.board_status='verified') verified,
                           SUM(t.board_status<>'verified' AND t.due_date < CURDATE()) overdue
                    FROM remediation_tasks t LEFT JOIN users u ON u.id=t.assignee_id WHERE t.project_id=%s GROUP BY t.assignee_id, u.full_name""", (pid,))
    repeated = query("""SELECT CONCAT(tool, ':', rule_id) pattern, MIN(title) title, COUNT(*) occurrences, SUM(recurrence_count) returns
                        FROM vulnerabilities WHERE project_id=%s AND status <> 'verified_fixed' GROUP BY tool, rule_id
                        HAVING COUNT(*) >= 2 OR SUM(recurrence_count) > 0 ORDER BY returns DESC, occurrences DESC LIMIT 8""", (pid,))
    gates = query("SELECT result, source, ref, evaluated_at, violations FROM gate_evaluations WHERE project_id=%s ORDER BY id DESC LIMIT 10", (pid,))
    top = query("SELECT title, severity, status, file_path, line_number FROM vulnerabilities WHERE project_id=%s AND status <> 'verified_fixed' "
                "ORDER BY FIELD(severity,'critical','high','medium','low'), detected_at LIMIT 15", (pid,))
    pred = predict([h["debt"] for h in history])

    return {
        "project": {"id": p["id"], "name": p["name"], "description": p["description"], "is_demo": bool(p["is_demo"])},
        "generated_at": datetime.now().isoformat(timespec="seconds"),
        "posture": {"score": history[-1]["score"] if history else None, "debt": history[-1]["debt"] if history else None,
                    "scans": len(history), "direction": pred.get("direction") if pred["available"] else None},
        "severity": sev, "by_status": by_status, "debt_history": history,
        "remediation": {"tasks_total": int(t["total"] or 0), "completed": int(t["done"] or 0), "pending": int(t["pending"] or 0),
                        "overdue": int(t["overdue"] or 0), "avg_fix_days": round(float(fix["h"]) / 24, 1) if fix["c"] else None,
                        "verified_fixes": fix["c"],
                        "verification_runs": int(ver["total"] or 0), "verified_ok": int(ver["ok"] or 0), "verification_failed": int(ver["failed"] or 0)},
        "developers": [{k: (int(v) if k != "name" and v is not None else v) for k, v in d.items()} for d in devs],
        "recurring": [{**r, "returns": int(r["returns"] or 0)} for r in repeated],
        "gate_history": [{"result": g["result"], "source": g["source"], "ref": g["ref"], "at": g["evaluated_at"].isoformat(),
                          "issues": len(__import__("json").loads(g["violations"])) if isinstance(g["violations"], (str, bytes)) else 0} for g in gates],
        "top_findings": top,
    }


def to_pdf(r) -> bytes:
    from reportlab.graphics.charts.lineplots import LinePlot
    from reportlab.graphics.shapes import Drawing
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
    from reportlab.lib.units import mm
    from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm, topMargin=16 * mm, bottomMargin=16 * mm,
                            title=f"Security report - {r['project']['name']}")
    ss = getSampleStyleSheet()
    h1 = ParagraphStyle("h1", parent=ss["Title"], fontSize=20, textColor=colors.HexColor("#111827"), alignment=0)
    h2 = ParagraphStyle("h2", parent=ss["Heading2"], fontSize=12, textColor=colors.HexColor("#5B21B6"), spaceBefore=12, spaceAfter=4)
    body = ParagraphStyle("b", parent=ss["BodyText"], fontSize=9, leading=12)
    small = ParagraphStyle("s", parent=body, fontSize=8, textColor=colors.HexColor("#64748B"))
    esc = lambda s: (str(s) if s is not None else "").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")

    def table(rows, widths=None, header=True):
        t = Table(rows, colWidths=widths, repeatRows=1 if header else 0, hAlign="LEFT")
        st = [("FONTSIZE", (0, 0), (-1, -1), 8), ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#CBD5E1")),
              ("VALIGN", (0, 0), (-1, -1), "TOP"), ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")])]
        if header:
            st += [("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#EDE9FE")), ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold")]
        t.setStyle(TableStyle(st))
        return t

    el = [Paragraph(f"Security Posture Report", h1), Paragraph(f"<b>{esc(r['project']['name'])}</b> &nbsp;·&nbsp; generated {esc(r['generated_at'])}", body)]
    if r["project"]["is_demo"]:
        el.append(Paragraph("<font color='#B45309'><b>DEMO DATA: this project contains synthetic data, not real scan results.</b></font>", body))

    po, rem = r["posture"], r["remediation"]
    el += [Paragraph("1. Overall security posture", h2),
           table([["Security score", "Security debt", "Scans", "Trend estimate"],
                  [po["score"] if po["score"] is not None else "n/a", po["debt"] if po["debt"] is not None else "n/a", po["scans"], po["direction"] or "not enough history"]]),
           Paragraph("Score = 100 / (1 + weighted findings / 100), with critical/high/medium/low weights of 12/7/3/1. Debt is age, exposure and recurrence weighted. The trend is an estimate, not a guarantee.", small)]

    el += [Paragraph("2. Vulnerability distribution (unresolved)", h2),
           table([["Critical", "High", "Medium", "Low"], [r["severity"][k] for k in ("critical", "high", "medium", "low")]])]

    h = r["debt_history"]
    el.append(Paragraph("3. Security debt trend", h2))
    if len(h) >= 2:
        d = Drawing(170 * mm, 55 * mm)
        lp = LinePlot(); lp.x, lp.y, lp.width, lp.height = 28, 14, 440, 120
        lp.data = [[(i, x["debt"]) for i, x in enumerate(h)]]
        lp.lines[0].strokeColor = colors.HexColor("#8B5CF6"); lp.lines[0].strokeWidth = 2
        lp.xValueAxis.valueMin, lp.xValueAxis.valueMax = 0, len(h) - 1
        lp.yValueAxis.valueMin = 0  # honest baseline
        lp.xValueAxis.labelTextFormat = lambda v: f"#{h[int(round(v))]['scan_id']}" if 0 <= int(round(v)) < len(h) and abs(v - round(v)) < 1e-6 else ""
        lp.xValueAxis.valueSteps = list(range(len(h)))
        lp.xValueAxis.labels.fontSize = lp.yValueAxis.labels.fontSize = 7
        d.add(lp); el.append(d)
    else:
        el.append(Paragraph("At least two completed scans are needed for a trend.", body))
    if h:
        el.append(table([["Scan", "Date", "Debt", "Score"]] + [[f"#{x['scan_id']}", x["t"][:10], x["debt"], x["score"]] for x in h[-8:]]))

    el.append(Paragraph("4. Recurring issues", h2))
    el.append(table([["Pattern", "Open", "Returned after fix"]] + [[Paragraph(esc(x["title"]) + f"<br/><font size=7 color='#64748B'>{esc(x['pattern'])}</font>", body), x["occurrences"], x["returns"]] for x in r["recurring"]])
              if r["recurring"] else Paragraph("No repeated or returning patterns.", body))

    el.append(Paragraph("5. Remediation performance", h2))
    el.append(table([["Tasks", "Completed", "Pending", "Overdue", "Avg. time to verified fix", "Fix checks passed"],
                     [rem["tasks_total"], rem["completed"], rem["pending"], rem["overdue"], f"{rem['avg_fix_days']} days" if rem["avg_fix_days"] is not None else "n/a",
                      f"{rem['verified_ok']}/{rem['verification_runs']}"]]))

    el.append(Paragraph("6. Developer task status", h2))
    el.append(table([["Developer", "Open", "In progress", "Review", "Verified", "Overdue"]] + [[d["name"], d["open_c"], d["in_progress"], d["review"], d["verified"], d["overdue"]] for d in r["developers"]])
              if r["developers"] else Paragraph("No remediation tasks yet.", body))

    el.append(Paragraph("7. Production gate history", h2))
    el.append(table([["Date", "Result", "Source", "Ref", "Issues"]] + [[g["at"][:16].replace("T", " "), g["result"], g["source"], g["ref"] or "", g["issues"]] for g in r["gate_history"]])
              if r["gate_history"] else Paragraph("The gate has not been evaluated yet.", body))

    el.append(Paragraph("8. Top unresolved findings", h2))
    el.append(table([["Severity", "Finding", "Location", "Status"]] + [[f["severity"], Paragraph(esc(f["title"]), body), f"{f['file_path']}{':' + str(f['line_number']) if f['line_number'] else ''}", f["status"]] for f in r["top_findings"]],
                    widths=[50, 210, 150, 70]) if r["top_findings"] else Paragraph("No unresolved findings.", body))
    el += [Spacer(1, 8), Paragraph("Generated by CodeGuardian AI. Findings come from Semgrep, Bandit, Gitleaks, OSV Scanner or the built-in scanner; only tools marked executed in each scan contributed.", small)]
    doc.build(el)
    return buf.getvalue()
