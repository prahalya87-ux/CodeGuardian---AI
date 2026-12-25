"""Fix verification: a fix only counts when a real re-scan confirms it.

Possible outcomes
  verified_fixed  the right scanner ran, the affected file was present, and the finding is no longer detected
  failed          the same finding is still detected
  inconclusive    the re-check could not be performed (scanner did not run, or the file was not in the submission)
"""
import json

from ..db import execute, query


def matches(orig: dict, f) -> bool:
    """Is scan finding `f` the original vulnerability? Exact fingerprint, or the same rule in the same file
    near the same place (so editing the flagged line slightly cannot hide a still-present issue)."""
    if f.fingerprint == orig["fingerprint"]:
        return True
    if (f.tool, f.rule_id, f.file_path) != (orig["tool"], orig["rule_id"], orig["file_path"]):
        return False
    if orig["line_number"] and f.line:
        return abs(orig["line_number"] - f.line) <= 10
    return True


def decide(orig: dict, tool_state: str, file_present: bool, raw_findings: list):
    """Pure decision logic. Returns (result, reason, still_matching_findings)."""
    if tool_state != "ok":
        return ("inconclusive", f"{orig['tool']} did not run successfully during this verification ({tool_state}), "
                                "so the finding could not be re-checked.", [])
    if not file_present:
        return ("inconclusive", f"The affected file '{orig['file_path']}' is not in the submitted code. Submit the full project "
                                "(or a repository commit) so the fix can be checked in context.", [])
    hits = [f for f in raw_findings if matches(orig, f)]
    if hits:
        where = f"{hits[0].file_path}:{hits[0].line}" if hits[0].line else hits[0].file_path
        return "failed", f"The same vulnerability is still detected at {where}.", hits
    return "verified_fixed", "The re-scan ran the relevant scanner and no longer detects the original finding.", []


def capture_pre_state(project_id, findings):
    """Taken before findings are saved, so 'new' really means never seen before in this project."""
    known = {r["fingerprint"] for r in query("SELECT fingerprint FROM vulnerabilities WHERE project_id=%s", (project_id,))}
    before = {r["file_path"]: r["c"] for r in query(
        "SELECT file_path, COUNT(*) c FROM vulnerabilities WHERE project_id=%s AND status <> 'verified_fixed' GROUP BY file_path",
        (project_id,))}
    return {"new": [f for f in findings if f.fingerprint not in known], "before_by_file": before}


def _notify(user_ids, project_id, ntype, title, body):
    for uid in {u for u in user_ids if u}:
        execute("INSERT INTO notifications (user_id, project_id, type, title, body) VALUES (%s,%s,%s,%s,%s)",
                (uid, project_id, ntype, title, body[:500]))


def _people(fv):
    task = query("SELECT assignee_id FROM remediation_tasks WHERE id=%s", (fv["task_id"],), one=True) or {}
    return [fv["submitted_by"], task.get("assignee_id")]


def evaluate(verification_id, scan_id, project_id, user_id, results, raw_findings, findings, pre, src):
    fv = query("SELECT * FROM fix_verifications WHERE id=%s", (verification_id,), one=True)
    orig = query("SELECT * FROM vulnerabilities WHERE id=%s", (fv["vulnerability_id"],), one=True)

    tool = next((r for r in results if r.tool == orig["tool"]), None)
    tool_state = tool.state if tool else "missing"
    p = (src / orig["file_path"]).resolve()
    file_present = src.resolve() in p.parents and p.is_file()

    result, reason, hits = decide(orig, tool_state, file_present, raw_findings)
    in_file_after = sum(1 for f in findings if f.file_path == orig["file_path"])
    scan = query("SELECT total_findings, security_score FROM scans WHERE id=%s", (scan_id,), one=True)

    comparison = {
        "tool": orig["tool"], "tool_state": tool_state, "tool_message": tool.message if tool else "Tool was not part of this scan.",
        "file_present": file_present,
        "original": {"id": orig["id"], "title": orig["title"], "severity": orig["severity"], "file": orig["file_path"],
                     "line": orig["line_number"], "rule": orig["rule_id"], "snippet": orig["code_snippet"]},
        "still_present": None if result == "inconclusive" else bool(hits),
        "remaining": [{"title": h.title, "line": h.line, "severity": h.severity} for h in hits][:5],
        "file_findings_before": pre["before_by_file"].get(orig["file_path"], 0), "file_findings_after": in_file_after,
        "new_count": len(pre["new"]),
        "new_findings": [{"title": f.title, "severity": f.severity, "file": f.file_path, "line": f.line, "tool": f.tool} for f in pre["new"][:20]],
        "scan": {"id": scan_id, "total_findings": scan["total_findings"], "score": scan["security_score"]},
    }

    execute("UPDATE fix_verifications SET result=%s, reason=%s, still_present=%s, new_findings_count=%s, comparison=%s, "
            "rescan_id=%s, finished_at=NOW() WHERE id=%s",
            (result, reason, None if result == "inconclusive" else int(bool(hits)), len(pre["new"]),
             json.dumps(comparison), scan_id, verification_id))

    pattern = f"{orig['tool']}:{orig['rule_id']}"[:255]
    who = _people(fv)
    if result == "verified_fixed":
        execute("UPDATE vulnerabilities SET status='verified_fixed', resolved_at=NOW() WHERE id=%s", (orig["id"],))
        execute("UPDATE remediation_tasks SET board_status='verified' WHERE id=%s", (fv["task_id"],))
        note = fv["note"] or f"Verified by re-scan #{scan_id}: the original finding is no longer detected."
        execute("INSERT INTO security_memory (project_id, vulnerability_id, pattern_key, event, remediation_note) "
                "VALUES (%s,%s,%s,'resolved',%s)", (project_id, orig["id"], pattern, note))
        extra = f" {len(pre['new'])} new issue(s) were detected in the submitted code." if pre["new"] else ""
        _notify(who, project_id, "fix_verified", "Fix verified", f"“{orig['title']}” is verified fixed.{extra}")
    elif result == "failed":
        execute("UPDATE vulnerabilities SET status='reopened' WHERE id=%s", (orig["id"],))
        execute("UPDATE remediation_tasks SET board_status='in_progress' WHERE id=%s", (fv["task_id"],))
        _notify(who, project_id, "verification_failed", "Fix verification failed", f"“{orig['title']}”: {reason}")
    else:
        _notify(who, project_id, "verification_inconclusive", "Fix could not be verified", reason)


def mark_inconclusive(verification_id, project_id, message):
    fv = query("SELECT * FROM fix_verifications WHERE id=%s", (verification_id,), one=True)
    if not fv or fv["result"] != "pending":
        return
    execute("UPDATE fix_verifications SET result='inconclusive', reason=%s, finished_at=NOW() WHERE id=%s",
            (message[:600], verification_id))
    _notify(_people(fv), project_id, "verification_inconclusive", "Fix could not be verified", message)
