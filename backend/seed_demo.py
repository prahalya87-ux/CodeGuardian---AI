"""Create a clearly-labelled DEMO project with synthetic scan history for presentations.

    python seed_demo.py you@example.com            # create
    python seed_demo.py you@example.com --reset    # delete the old demo project first

Everything it writes is synthetic: the project is flagged is_demo, scans are labelled
"DEMO DATA (synthetic)", and every scanner is recorded as NOT executed. No real scan is claimed.
"""
import hashlib
import json
import sys
from datetime import datetime, timedelta

from app import create_app
from app.db import execute, query
from app.services.debt import record_snapshot
from app.services.scanner.engine import score_from_counts

NAME = "Demo: Vulnerable Shop (demo data)"
DAYS_AGO = [75, 62, 49, 36, 24, 12, 3]  # 7 scans, oldest first
N = len(DAYS_AGO)

# tool, rule, title, severity, file, line, cwe, code, description, first scan, absent-from scan (fixed), reappears at, fix note
F = [
    ("semgrep", "python.django.sql-injection", "SQL injection via string concatenation", "critical", "api/auth/login.py", 42, "CWE-89",
     'query = "SELECT * FROM users WHERE name = \'" + name + "\'"', "User input is concatenated into an SQL query.", 0, None, None, None),
    ("gitleaks", "aws-access-token", "AWS access key exposed", "critical", "config/settings.py", 12, "CWE-798",
     "[secret value redacted]", "A credential appears to be committed in the source code.", 0, 3, 5,
     "Moved the key to an environment variable and rotated it (demo note)."),
    ("bandit", "B605", "Shell command built from input", "high", "utils/backup.py", 18, "CWE-78",
     'os.system("tar czf backup.tgz " + path)', "Starting a process with a shell and user-controlled input.", 1, None, None, None),
    ("semgrep", "javascript.xss.innerhtml", "Unsanitised HTML written to the page", "high", "web/views/profile.js", 77, "CWE-79",
     "el.innerHTML = user.bio", "Untrusted data is assigned to innerHTML.", 2, None, None, None),
    ("bandit", "B324", "Weak hash function (MD5)", "medium", "utils/hash.py", 9, "CWE-327",
     "h = hashlib.md5(data).hexdigest()", "MD5 is not collision resistant.", 0, 4, None,
     "Switched to hashlib.sha256 (demo note)."),
    ("bandit", "B324", "Weak hash function (MD5)", "medium", "api/token.py", 21, "CWE-327",
     "sig = hashlib.md5(payload).hexdigest()", "MD5 is not collision resistant.", 5, None, None, None),
    ("osv", "DEMO-OSV-001", "flask 0.12: known vulnerable dependency (demo)", "high", "requirements.txt", None, "CWE-400",
     "PyPI: flask@0.12", "Synthetic dependency finding for demonstration.", 0, None, None, None),
    ("semgrep", "javascript.express.path-traversal", "Path traversal in file download", "high", "api/files.js", 31, "CWE-22",
     "res.sendFile(base + req.query.name)", "User input is used to build a file path.", 3, None, None, None),
    ("semgrep", "javascript.express.insecure-cookie", "Session cookie without Secure flag", "medium", "web/session.js", 15, "CWE-614",
     "res.cookie('sid', id)", "Cookie is sent over unencrypted connections.", 0, None, None, None),
    ("bandit", "B105", "Hardcoded password string", "low", "tests/test_auth.py", 5, "CWE-259",
     'PASSWORD = "hunter2"', "A password appears in source code (test fixture).", 0, None, None, None),
    ("bandit", "B101", "Use of assert for validation", "low", "utils/validate.py", 14, "CWE-703",
     "assert user.is_admin", "Asserts are removed when Python runs with -O.", 0, 5, None,
     "Replaced assert with explicit validation (demo note)."),
    ("semgrep", "javascript.express.open-redirect", "Open redirect", "medium", "api/redirect.js", 22, "CWE-601",
     "res.redirect(req.query.next)", "Redirect target comes from user input.", 4, None, None, None),
    ("semgrep", "python.requests.ssrf", "Server-side request forgery", "high", "api/fetch.py", 50, "CWE-918",
     "requests.get(request.args['url'])", "Server fetches a user-supplied URL.", 5, None, None, None),
    ("semgrep", "javascript.express.missing-csrf", "Missing CSRF protection", "medium", "web/forms.js", 33, "CWE-352",
     "app.post('/update', handler)", "State-changing route without CSRF token.", 1, None, None, None),
]


def present(f, i):
    first, gone, back = f[9], f[10], f[11]
    if i < first:
        return False
    if gone is not None and i >= gone:
        return back is not None and i >= back
    return True


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    email, reset = sys.argv[1].lower(), "--reset" in sys.argv
    app = create_app()
    with app.app_context():
        user = query("SELECT id FROM users WHERE email=%s", (email,), one=True)
        if not user:
            sys.exit(f"No user with email {email}. Register in the app first.")
        uid = user["id"]
        old = query("SELECT id FROM projects WHERE owner_id=%s AND name=%s", (uid, NAME), one=True)
        if old and not reset:
            sys.exit("Demo project already exists. Use --reset to recreate it.")
        if old:
            execute("DELETE FROM projects WHERE id=%s", (old["id"],))

        now = datetime.now()
        pid = execute("INSERT INTO projects (owner_id, name, description, repo_url, languages, is_demo) VALUES (%s,%s,%s,NULL,%s,1)",
                      (uid, NAME, "SYNTHETIC DEMO DATA. Not produced by a real scan. Used to demonstrate debt, memory and predictions.",
                       "Python,JavaScript"))
        execute("INSERT INTO project_members (project_id, user_id, role) VALUES (%s,%s,'owner')", (pid, uid))
        for key, en, th in [("block_critical", 1, 0), ("flag_high", 1, 0), ("block_secrets", 1, 0), ("require_recent_scan", 1, 7), ("require_fix_verification", 0, 0)]:
            execute("INSERT INTO security_policies (project_id, policy_key, enabled, threshold) VALUES (%s,%s,%s,%s)", (pid, key, en, th))

        dates = [now - timedelta(days=d) for d in DAYS_AGO]
        scan_ids = []
        for i, dt in enumerate(dates):
            counts = {s: 0 for s in ("critical", "high", "medium", "low")}
            for f in F:
                if present(f, i):
                    counts[f[3]] += 1
            sid = execute(
                """INSERT INTO scans (project_id, triggered_by, source, status, files_scanned, total_findings, security_score, duration_seconds,
                   tools_run, started_at, finished_at, created_at, progress, current_step, source_label, severity_counts)
                   VALUES (%s,%s,'zip','completed',%s,%s,%s,%s,NULL,%s,%s,%s,100,'Complete (demo data)','DEMO DATA (synthetic)',%s)""",
                (pid, uid, 48 + i * 3, sum(counts.values()), score_from_counts(counts), round(20 + i * 1.5, 1), dates[i], dates[i], dates[i], json.dumps(counts)))
            for tool in ("semgrep", "bandit", "gitleaks", "osv", "builtin"):
                n = sum(1 for f in F if f[0] == tool and present(f, i))
                execute("INSERT INTO scan_results (scan_id, tool, executed, finding_count, state, message) VALUES (%s,%s,0,%s,'skipped',%s)",
                        (sid, tool, n, "Synthetic demo data. No scanner was run."))
            scan_ids.append(sid)

        for f in F:
            tool, rule, title, sev, path, line, cwe, code, desc, first, gone, back, note = f
            pattern = f"{tool}:{rule}"
            fp = hashlib.sha256(f"demo|{pattern}|{path}".encode()).hexdigest()
            last_present = present(f, N - 1)
            returned = back is not None
            status = "reopened" if (returned and last_present) else "open" if last_present else "verified_fixed"
            resolved_at = None if last_present else dates[gone]
            vid = execute(
                """INSERT INTO vulnerabilities (project_id, first_scan_id, last_scan_id, fingerprint, title, tool, rule_id, cwe, severity,
                   file_path, line_number, code_snippet, scanner_description, status, recurrence_count, detected_at, resolved_at)
                   VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
                (pid, scan_ids[first], scan_ids[max(i for i in range(N) if present(f, i))], fp, title, tool, rule, cwe, sev, path, line,
                 f">{line:>4} | {code}" if line else code, desc + " (demo data)", status, 1 if returned else 0, dates[first], resolved_at))
            execute("INSERT INTO security_memory (project_id, vulnerability_id, pattern_key, event, created_at) VALUES (%s,%s,%s,'detected',%s)",
                    (pid, vid, pattern, dates[first]))
            if gone is not None:
                execute("INSERT INTO security_memory (project_id, vulnerability_id, pattern_key, event, remediation_note, created_at) "
                        "VALUES (%s,%s,%s,'resolved',%s,%s)", (pid, vid, pattern, note, dates[gone]))
            if returned:
                execute("INSERT INTO security_memory (project_id, vulnerability_id, pattern_key, event, created_at) VALUES (%s,%s,%s,'reappeared',%s)",
                        (pid, vid, pattern, dates[back]))
            for i in range(N):
                if present(f, i):
                    execute("INSERT IGNORE INTO scan_findings (scan_id, vulnerability_id) VALUES (%s,%s)", (scan_ids[i], vid))

        for sid in scan_ids:
            record_snapshot(sid)
        print(f"Created '{NAME}' with {N} synthetic scans. Open it in the app (Projects).")


if __name__ == "__main__":
    main()
