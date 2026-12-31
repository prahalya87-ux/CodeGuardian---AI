"""GitHub App API helpers and webhook scan orchestration."""
import hashlib
import hmac
import json
import logging
import os
import re
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path

import jwt

from ..db import execute, query
from .debt import scan_findings_debt
from .gate import evaluate_project
from .scanner.engine import start_scan

log = logging.getLogger(__name__)
API_ROOT = "https://api.github.com"
CHECK_NAME = "CodeGuardian Production Gate"
_SEVERITY_ORDER = {"critical": 0, "high": 1, "medium": 2, "low": 3}


class GitHubAppError(Exception):
    """A GitHub App operation could not be completed."""


def verify_webhook_signature(secret, body, signature):
    if not secret or not signature or not signature.startswith("sha256="):
        return False
    expected = "sha256=" + hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature)


def canonical_repo_url(url):
    value = (url or "").strip().rstrip("/")
    if value.lower().endswith(".git"):
        value = value[:-4]
    return value.lower()


def added_lines(patch):
    """Return new-file line numbers added by a GitHub unified diff."""
    lines = set()
    new_line = None
    for row in (patch or "").splitlines():
        if row.startswith("@@"):
            match = re.match(r"^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@", row)
            new_line = int(match.group(1)) if match else None
        elif new_line is not None and row.startswith("+") and not row.startswith("+++"):
            lines.add(new_line)
            new_line += 1
        elif new_line is not None and row.startswith(" ") and not row.startswith("\\"):
            new_line += 1
        elif new_line is not None and row.startswith("-") and not row.startswith("---"):
            continue
    return lines


def _private_key(app):
    key_path = app.config.get("GITHUB_APP_PRIVATE_KEY_PATH", "")
    if key_path:
        try:
            return Path(key_path).read_text(encoding="utf-8")
        except OSError as exc:
            raise GitHubAppError("Could not read the configured GitHub App private key.") from exc
    return app.config.get("GITHUB_APP_PRIVATE_KEY", "")


def _app_jwt(app):
    app_id = app.config.get("GITHUB_APP_ID")
    key = _private_key(app)
    if not app_id or not key:
        raise GitHubAppError("GitHub App credentials are not configured.")
    now = int(time.time())
    return jwt.encode({"iat": now - 60, "exp": now + 540, "iss": str(app_id)}, key, algorithm="RS256")


def _request(method, path, token, body=None, max_bytes=2 * 1024 * 1024):
    url = API_ROOT + path
    headers = {
        "Accept": "application/vnd.github+json",
        "Authorization": "Bearer " + token,
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "CodeGuardian-AI",
    }
    data = None
    if body is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(body).encode("utf-8")
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as response:
            content = response.read(max_bytes + 1)
            if len(content) > max_bytes:
                raise GitHubAppError("GitHub API response exceeded the configured size limit.")
            if not content:
                return {}
            return json.loads(content.decode("utf-8"))
    except urllib.error.HTTPError as exc:
        details = exc.read(1000).decode("utf-8", "replace")
        raise GitHubAppError(f"GitHub API returned HTTP {exc.code}: {details}") from exc
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        raise GitHubAppError(f"GitHub API request failed: {exc}") from exc


def _installation_token(app, installation_id):
    app_token = _app_jwt(app)
    result = _request("POST", f"/app/installations/{installation_id}/access_tokens", app_token, {})
    token = result.get("token")
    if not token:
        raise GitHubAppError("GitHub did not return an installation access token.")
    return token


def _repo_path(owner, repo, suffix):
    if not re.fullmatch(r"[\w.-]+", owner or "") or not re.fullmatch(r"[\w.-]+", repo or ""):
        raise GitHubAppError("GitHub event contains an invalid repository name.")
    return f"/repos/{urllib.parse.quote(owner, safe='')}/{urllib.parse.quote(repo, safe='')}{suffix}"


def _download_archive(app, token, owner, repo, ref):
    path = _repo_path(owner, repo, "/zipball/" + urllib.parse.quote(ref, safe=""))
    req = urllib.request.Request(API_ROOT + path, headers={
        "Accept": "application/vnd.github+json",
        "Authorization": "Bearer " + token,
        "User-Agent": "CodeGuardian-AI",
    })
    fd, archive_path = tempfile.mkstemp(prefix="cg_github_app_", suffix=".zip")
    max_bytes = app.config["MAX_CONTENT_LENGTH"]
    try:
        with os.fdopen(fd, "wb") as target, urllib.request.urlopen(req, timeout=60) as response:
            total = 0
            while True:
                chunk = response.read(1024 * 1024)
                if not chunk:
                    break
                total += len(chunk)
                if total > max_bytes:
                    raise GitHubAppError("Repository archive exceeds the configured upload-size limit.")
                target.write(chunk)
        with zipfile.ZipFile(archive_path) as archive:
            entries = [item for item in archive.infolist() if not item.is_dir()]
            if not entries:
                raise GitHubAppError("GitHub returned an empty repository archive.")
            total_uncompressed = sum(item.file_size for item in entries)
            if len(entries) > app.config["MAX_ZIP_FILES"]:
                raise GitHubAppError("Repository archive contains too many files.")
            if total_uncompressed > app.config["MAX_ZIP_UNCOMPRESSED_BYTES"]:
                raise GitHubAppError("Repository archive exceeds the configured expanded-size limit.")
        return archive_path
    except (OSError, zipfile.BadZipFile, urllib.error.URLError, TimeoutError) as exc:
        Path(archive_path).unlink(missing_ok=True)
        raise GitHubAppError(f"Could not download the GitHub repository archive: {exc}") from exc
    except Exception:
        Path(archive_path).unlink(missing_ok=True)
        raise


def _archive_root(archive_path):
    with zipfile.ZipFile(archive_path) as archive:
        roots = {
            item.filename.replace("\\", "/").split("/", 1)[0]
            for item in archive.infolist()
            if not item.is_dir() and "/" in item.filename.replace("\\", "/")
        }
    return next(iter(roots)) if len(roots) == 1 else ""


def _escape_markdown(value):
    value = str(value or "")
    return re.sub(r"([\\`*_{}\[\]()#+.!|>~-])", r"\\\1", value)


def _pr_files(token, owner, repo, number):
    files = []
    for page in range(1, 31):
        batch = _request("GET", _repo_path(owner, repo, f"/pulls/{number}/files?per_page=100&page={page}"), token)
        if not isinstance(batch, list):
            raise GitHubAppError("GitHub returned an invalid pull request file list.")
        files.extend(batch)
        if len(batch) < 100:
            return files
    raise GitHubAppError("Pull request changes exceed the 3,000-file integration limit.")


def _post_review(token, owner, repo, number, commit, scan_id, findings, archive_root):
    files = _pr_files(token, owner, repo, number)
    changed = {}
    for item in files:
        filename = item.get("filename")
        if filename and item.get("patch"):
            changed[filename] = added_lines(item["patch"])

    ordered_comments = []
    for finding in findings:
        file_path = finding["file_path"].replace("\\", "/")
        if archive_root and file_path.startswith(archive_root + "/"):
            file_path = file_path[len(archive_root) + 1:]
        line = finding["line_number"]
        if not line or line not in changed.get(file_path, set()):
            continue
        debt = finding["debt"]
        title = _escape_markdown(finding["title"])
        severity = _escape_markdown(finding["severity"].upper())
        description = _escape_markdown((finding.get("scanner_description") or "No additional description.").strip()[:1500])
        body = (f"**{severity}: {title}**\n\n"
                f"Adds **{debt:.1f} security-debt points** using CodeGuardian's current debt formula.\n\n"
                f"{description}\n\n"
                f"<!-- codeguardian:scan-{scan_id}:finding-{finding['id']} -->")
        ordered_comments.append((
            _SEVERITY_ORDER.get(finding["severity"], 3),
            -debt,
            file_path,
            line,
            {"path": file_path, "line": line, "side": "RIGHT", "body": body},
        ))

    ordered_comments.sort(key=lambda row: row[:4])
    total = len(ordered_comments)
    comments = [row[4] for row in ordered_comments[:50]]
    if comments:
        _request("POST", _repo_path(owner, repo, f"/pulls/{number}/reviews"), token, {
            "commit_id": commit,
            "event": "COMMENT",
            "comments": comments,
        })
    return total, min(total, 50)


def _check_output(gate, findings, comments_total=None, comments_posted=None):
    counts = {severity: 0 for severity in _SEVERITY_ORDER}
    for finding in findings:
        counts[finding["severity"]] = counts.get(finding["severity"], 0) + 1
    summary = f"{gate['result']}: {sum(counts.values())} finding(s)."
    text = "\n".join(f"- {key.title()}: {value}" for key, value in counts.items())
    text += "\n\n" + "\n".join(f"- {check['label']}: {check['detail']}" for check in gate["checks"]
                                if check["status"] in ("block", "warn"))
    if comments_total is not None:
        text += f"\n\nInline PR comments posted: {comments_posted}."
        if comments_total > comments_posted:
            text += f" The GitHub review API limit omitted {comments_total - comments_posted} comment(s)."
    return summary[:255], text[:65000]


def _complete_check(token, owner, repo, check_id, gate, findings, comments_total=None, comments_posted=None):
    conclusion = {"PASS": "success", "WARNING": "neutral", "BLOCKED": "failure"}[gate["result"]]
    title, summary = _check_output(gate, findings, comments_total, comments_posted)
    _request("PATCH", _repo_path(owner, repo, f"/check-runs/{check_id}"), token, {
        "status": "completed",
        "conclusion": conclusion,
        "completed_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "output": {"title": title, "summary": summary},
    })


def _run_scan(app, project, owner, repo, installation_id, commit, pull_number, archive_root):
    with app.app_context():
        token, check_id = None, None
        archive_path = None
        try:
            token = _installation_token(app, installation_id)
            check = _request("POST", _repo_path(owner, repo, "/check-runs"), token, {
                "name": CHECK_NAME,
                "head_sha": commit,
                "status": "in_progress",
                "output": {"title": "Scanning repository", "summary": "CodeGuardian is scanning this revision."},
            })
            check_id = check.get("id")
            if not check_id:
                raise GitHubAppError("GitHub did not return a check-run ID.")
            archive_path = _download_archive(app, token, owner, repo, commit)
            archive_root = _archive_root(archive_path)
            scan_id = execute(
                "INSERT INTO scans (project_id, triggered_by, source, status, source_label, current_step) "
                "VALUES (%s,%s,'github','queued',%s,'Queued')",
                (project["id"], project["owner_id"], f"GitHub App: {owner}/{repo}@{commit[:12]}"),
            )
            start_scan(app, scan_id, project["id"], project["owner_id"], "zip", zip_path=archive_path)
            archive_path = None

            deadline = time.monotonic() + max(900, app.config["SCAN_TOOL_TIMEOUT"] * 5)
            while time.monotonic() < deadline:
                scan = query("SELECT status, error_message FROM scans WHERE id=%s", (scan_id,), one=True)
                if scan and scan["status"] in ("completed", "partial", "failed"):
                    break
                time.sleep(3)
            else:
                raise GitHubAppError("Repository scan exceeded its maximum runtime.")

            if scan["status"] == "failed":
                raise GitHubAppError(scan["error_message"] or "Repository scan failed.")

            gate = evaluate_project(project["id"], "github_app", commit[:100], project["owner_id"])
            findings = scan_findings_debt(scan_id)
            comments_total, comments_posted = None, None
            if pull_number is not None:
                comments_total, comments_posted = _post_review(
                    token, owner, repo, pull_number, commit, scan_id, findings, archive_root)
            _complete_check(token, owner, repo, check_id, gate, findings, comments_total, comments_posted)
        except Exception as exc:
            log.exception("GitHub App scan failed for %s/%s at %s", owner, repo, commit)
            if token and check_id:
                try:
                    _request("PATCH", _repo_path(owner, repo, f"/check-runs/{check_id}"), token, {
                        "status": "completed",
                        "conclusion": "failure",
                        "completed_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                        "output": {"title": "CodeGuardian scan failed", "summary": str(exc)[:65000]},
                    })
                except GitHubAppError:
                    log.exception("Could not update failed GitHub check for %s/%s", owner, repo)
        finally:
            if archive_path:
                Path(archive_path).unlink(missing_ok=True)


def dispatch_event(app, payload, event_name):
    repository = payload.get("repository") or {}
    full_name = repository.get("full_name", "")
    if not isinstance(full_name, str) or full_name.count("/") != 1:
        log.warning("Ignoring GitHub webhook with invalid repository identity")
        return False
    owner, repo = full_name.split("/", 1)
    repo_url = canonical_repo_url(f"https://github.com/{owner}/{repo}")
    projects = query("SELECT id, owner_id, repo_url FROM projects WHERE repo_url IS NOT NULL")
    matches = [p for p in projects if canonical_repo_url(p["repo_url"]) == repo_url]
    if not matches:
        log.info("Ignoring GitHub webhook for unlinked repository %s", full_name)
        return False
    if len(matches) > 1:
        log.error("GitHub repository %s is linked to multiple projects; webhook was not processed", full_name)
        return False

    installation = payload.get("installation") or {}
    installation_id = installation.get("id")
    if not isinstance(installation_id, int) or isinstance(installation_id, bool):
        log.warning("Ignoring GitHub webhook without a valid installation ID")
        return False

    pull_number = None
    archive_root = ""
    if event_name == "pull_request":
        pr = payload.get("pull_request") or {}
        commit = ((pr.get("head") or {}).get("sha") or "")
        pull_number = payload.get("number")
        if not isinstance(pull_number, int) or not re.fullmatch(r"[0-9a-f]{40}", commit):
            log.warning("Ignoring GitHub pull request webhook with invalid revision metadata")
            return False
    elif event_name == "push":
        commit = payload.get("after", "")
        if not re.fullmatch(r"[0-9a-f]{40}", commit or "") or set(commit) == {"0"}:
            log.info("Ignoring GitHub push without a concrete commit")
            return False
    else:
        return False

    thread = threading.Thread(
        target=_run_scan,
        args=(app, matches[0], owner, repo, installation_id, commit, pull_number, archive_root),
        daemon=True,
    )
    thread.start()
    return True
