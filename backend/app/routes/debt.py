from datetime import datetime

from flask import Blueprint, g, jsonify

from ..db import query
from ..services import debt as D
from ..services.debt_calc import FORMULA, SLA_DAYS, predict
from ..utils.access import require_project
from ..utils.auth import login_required

bp = Blueprint("debt", __name__, url_prefix="/api")
SEVS = ("critical", "high", "medium", "low")


@bp.get("/projects/<int:pid>/debt")
@login_required
def project_debt(pid):
    project = require_project(pid, g.user["id"])
    history = D.project_history(pid)
    out = {"project": {"id": pid, "name": project["name"], "is_demo": project["is_demo"]}, "formula": FORMULA,
           "history": history, "has_data": bool(history)}
    if not history:
        return jsonify(out)

    latest = history[-1]
    prev = history[-2]["debt"] if len(history) > 1 else None
    findings = D.scan_findings_debt(latest["scan_id"])
    unresolved = [f for f in findings if f["status"] in D.UNRESOLVED]
    overdue = D.sla_overdue(findings)

    # findings not fixed-verified, but not observed by the latest scan
    unconfirmed = query("""SELECT COUNT(*) c FROM vulnerabilities v WHERE v.project_id=%s AND v.status <> 'verified_fixed'
                           AND v.id NOT IN (SELECT vulnerability_id FROM scan_findings WHERE scan_id=%s)""",
                        (pid, latest["scan_id"]), one=True)["c"]

    rem = query("SELECT AVG(TIMESTAMPDIFF(HOUR, detected_at, resolved_at)) h, COUNT(*) c FROM vulnerabilities "
                "WHERE project_id=%s AND status='verified_fixed' AND resolved_at IS NOT NULL", (pid,), one=True)

    by_sev = {s: round(sum(f["debt"] for f in findings if f["severity"] == s), 1) for s in SEVS}
    files = {}
    for f in findings:
        e = files.setdefault(f["file_path"], {"file": f["file_path"], "debt": 0.0, "findings": 0})
        e["debt"] = round(e["debt"] + f["debt"], 1); e["findings"] += 1
    hotspots = sorted(files.values(), key=lambda x: -x["debt"])[:8]

    repeated = query("""SELECT CONCAT(v.tool, ':', v.rule_id) pattern, MIN(v.title) title, COUNT(*) occurrences,
                               COUNT(DISTINCT v.file_path) files, SUM(v.recurrence_count) returns
                        FROM vulnerabilities v WHERE v.project_id=%s AND v.status <> 'verified_fixed'
                        GROUP BY v.tool, v.rule_id HAVING COUNT(*) >= 2 OR SUM(v.recurrence_count) > 0
                        ORDER BY returns DESC, occurrences DESC LIMIT 8""", (pid,))

    out.update({
        "current": {"debt": latest["debt"], "previous": prev, "delta": None if prev is None else round(latest["debt"] - prev, 1),
                    "score": latest["score"], "scan_id": latest["scan_id"], "counts": latest["counts"], "by_severity": by_sev},
        "critical_unresolved": [{"id": f["id"], "title": f["title"], "file": f["file_path"], "line": f["line_number"], "age_days": f["age_days"]}
                                for f in sorted(unresolved, key=lambda x: -x["age_days"]) if f["severity"] == "critical"][:10],
        "critical_count": sum(1 for f in unresolved if f["severity"] == "critical"),
        "overdue": [{"id": f["id"], "title": f["title"], "severity": f["severity"], "age_days": (datetime.now() - f["detected_at"]).days,
                     "sla_days": SLA_DAYS[f["severity"]]} for f in overdue][:10],
        "overdue_count": len(overdue),
        "avg_remediation_days": round(float(rem["h"]) / 24, 1) if rem["c"] else None,
        "verified_fixed_count": rem["c"],
        "unconfirmed_count": unconfirmed,
        "hotspots": hotspots,
        "repeated_patterns": repeated,
        "prediction": predict([h["debt"] for h in history]),
    })
    return jsonify(out)


@bp.get("/debt/portfolio")
@login_required
def portfolio():
    rows = query("SELECT p.id, p.name, p.is_demo FROM projects p JOIN project_members pm ON pm.project_id=p.id AND pm.user_id=%s "
                 "ORDER BY p.name", (g.user["id"],))
    out = []
    for p in rows:
        h = D.project_history(p["id"])
        if not h:
            out.append({**p, "scans": 0, "debt": None, "delta": None, "direction": None})
            continue
        prev = h[-2]["debt"] if len(h) > 1 else None
        pred = predict([x["debt"] for x in h])
        direction = pred["direction"] if pred["available"] else None
        out.append({**p, "scans": len(h), "debt": h[-1]["debt"], "delta": None if prev is None else round(h[-1]["debt"] - prev, 1),
                    "direction": direction})
    return jsonify(projects=out)


@bp.get("/projects/<int:pid>/memory")
@login_required
def project_memory(pid):
    require_project(pid, g.user["id"])
    sev_names = list(SEVS)

    patterns = query("""SELECT m.pattern_key, MIN(v.title) title, COUNT(DISTINCT m.vulnerability_id) vulns,
                               SUM(m.event='detected') detected, SUM(m.event='reappeared') reappeared, SUM(m.event='resolved') resolved,
                               COUNT(DISTINCT v.file_path) files, MAX(m.created_at) last_event,
                               MIN(FIELD(v.severity,'critical','high','medium','low')) sev_rank
                        FROM security_memory m JOIN vulnerabilities v ON v.id = m.vulnerability_id
                        WHERE m.project_id=%s GROUP BY m.pattern_key
                        ORDER BY reappeared DESC, vulns DESC, last_event DESC LIMIT 30""", (pid,))
    for p in patterns:
        p["severity"] = sev_names[int(p.pop("sev_rank")) - 1]
        for k in ("detected", "reappeared", "resolved"):
            p[k] = int(p[k] or 0)

    def last_resolution(vid):
        return query("SELECT remediation_note, verified_fix_diff, created_at FROM security_memory WHERE vulnerability_id=%s "
                     "AND event='resolved' ORDER BY created_at DESC, id DESC LIMIT 1", (vid,), one=True)

    def others_open(tool, rule, exclude_id):
        return query("SELECT COUNT(*) c FROM vulnerabilities WHERE project_id=%s AND tool=%s AND rule_id=%s AND id<>%s "
                     "AND status <> 'verified_fixed'", (pid, tool, rule, exclude_id), one=True)["c"]

    recurrences = []
    # A) the very same finding came back after being verified fixed
    for v in query("SELECT * FROM vulnerabilities WHERE project_id=%s AND recurrence_count > 0 ORDER BY detected_at DESC LIMIT 20", (pid,)):
        res = last_resolution(v["id"])
        back = query("SELECT created_at FROM security_memory WHERE vulnerability_id=%s AND event='reappeared' "
                     "ORDER BY created_at DESC LIMIT 1", (v["id"],), one=True)
        n = others_open(v["tool"], v["rule_id"], v["id"])
        why = [f"This exact finding (same rule, file and code) was verified fixed, then detected again in scan #{v['last_scan_id']}."]
        why.append(f"The same rule is open in {n} other location(s), which suggests a repeated pattern or shared code rather than a one-off." if n
                   else "No other open occurrences of this rule exist, so the earlier fix may have been reverted or overwritten (for example by a merge).")
        recurrences.append({"kind": "same_finding", "pattern": f"{v['tool']}:{v['rule_id']}",
                            "current": {"id": v["id"], "title": v["title"], "file": v["file_path"], "line": v["line_number"],
                                        "severity": v["severity"], "status": v["status"], "detected_at": (back or {}).get("created_at")},
                            "previous": {"id": v["id"], "resolved_at": (res or {}).get("created_at"), "note": (res or {}).get("remediation_note"),
                                         "diff": (res or {}).get("verified_fix_diff")},
                            "why": why})

    # B) a similar finding (same rule, different place) appeared after an earlier one was verified fixed
    fixed = query("SELECT * FROM vulnerabilities WHERE project_id=%s AND status='verified_fixed' AND resolved_at IS NOT NULL "
                  "ORDER BY resolved_at DESC", (pid,))
    seen = set()
    for r in fixed:
        key = (r["tool"], r["rule_id"])
        if key in seen:
            continue
        seen.add(key)
        for u in query("SELECT * FROM vulnerabilities WHERE project_id=%s AND tool=%s AND rule_id=%s AND id<>%s AND status <> 'verified_fixed' "
                       "AND detected_at > %s ORDER BY detected_at LIMIT 3", (pid, r["tool"], r["rule_id"], r["id"], r["resolved_at"])):
            res = last_resolution(r["id"])
            recurrences.append({"kind": "same_pattern", "pattern": f"{r['tool']}:{r['rule_id']}",
                                "current": {"id": u["id"], "title": u["title"], "file": u["file_path"], "line": u["line_number"],
                                            "severity": u["severity"], "status": u["status"], "detected_at": u["detected_at"]},
                                "previous": {"id": r["id"], "resolved_at": r["resolved_at"], "note": (res or {}).get("remediation_note"),
                                             "diff": (res or {}).get("verified_fix_diff"), "file": r["file_path"], "title": r["title"]},
                                "why": [f"The same rule was verified fixed in {r['file_path']} but triggered again in {u['file_path']} afterwards.",
                                        "A fix applied in one place did not carry over to similar code, so the underlying habit or shared helper may still be unsafe."]})

    # presence matrix: which patterns appeared in which of the last scans
    scans = query("SELECT id, COALESCE(finished_at, created_at) d FROM scans WHERE project_id=%s AND status IN ('completed','partial') AND purpose='scan' "
                  "ORDER BY id DESC LIMIT 10", (pid,))
    scans.reverse()
    matrix = {"scans": [{"id": s["id"], "date": s["d"]} for s in scans], "rows": []}
    if scans:
        ids = [s["id"] for s in scans]
        marks = ",".join(["%s"] * len(ids))
        cells = query(f"""SELECT sf.scan_id, CONCAT(v.tool, ':', v.rule_id) pattern, COUNT(*) c
                          FROM scan_findings sf JOIN vulnerabilities v ON v.id = sf.vulnerability_id
                          WHERE sf.scan_id IN ({marks}) GROUP BY sf.scan_id, v.tool, v.rule_id""", tuple(ids))
        by = {}
        for c in cells:
            by.setdefault(c["pattern"], {})[c["scan_id"]] = c["c"]
        titles = {p["pattern_key"]: p["title"] for p in patterns}
        order = sorted(by, key=lambda k: (-len(by[k]), -sum(by[k].values())))[:10]
        matrix["rows"] = [{"pattern": k, "title": titles.get(k, k), "counts": [by[k].get(i, 0) for i in ids]} for k in order]

    return jsonify(patterns=patterns, recurrences=recurrences, matrix=matrix)
