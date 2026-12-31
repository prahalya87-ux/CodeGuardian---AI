import hashlib
import hmac
import json
import unittest
from unittest.mock import patch

from flask import Flask

from app.routes.github import bp as github_bp
from app.services.github_app import (
    _complete_check,
    _post_review,
    added_lines,
    canonical_repo_url,
    verify_webhook_signature,
)


class GitHubAppTests(unittest.TestCase):
    def test_webhook_signature_requires_valid_sha256_hmac(self):
        body = b'{"action":"opened"}'
        digest = hmac.new(b"webhook-secret", body, hashlib.sha256).hexdigest()

        self.assertTrue(verify_webhook_signature("webhook-secret", body, "sha256=" + digest))
        self.assertFalse(verify_webhook_signature("wrong-secret", body, "sha256=" + digest))
        self.assertFalse(verify_webhook_signature("webhook-secret", body, "sha1=" + digest))

    def test_added_lines_tracks_only_new_side_of_each_hunk(self):
        patch = (
            "@@ -1,3 +1,4 @@\n"
            " unchanged\n"
            "-removed\n"
            "+added one\n"
            "+added two\n"
            "@@ -10 +11,2 @@\n"
            "+added three\n"
            " context\n"
        )

        self.assertEqual(added_lines(patch), {2, 3, 11})

    def test_repository_url_normalization_matches_git_suffix_and_case(self):
        self.assertEqual(
            canonical_repo_url(" HTTPS://GitHub.com/Owner/Project.git/ "),
            "https://github.com/owner/project",
        )

    def test_review_comments_only_added_lines_and_include_debt(self):
        findings = [
            {
                "id": 7,
                "file_path": "repo-abc123/src/app.py",
                "line_number": 2,
                "title": "Unsafe operation",
                "severity": "high",
                "debt": 25.0,
                "scanner_description": "Review this call.",
            },
            {
                "id": 8,
                "file_path": "repo-abc123/src/app.py",
                "line_number": 1,
                "title": "Existing line",
                "severity": "low",
                "debt": 2.0,
                "scanner_description": "",
            },
        ]
        diff_patch = "@@ -1,2 +1,2 @@\n context\n+new line\n"

        with patch("app.services.github_app._pr_files", return_value=[
            {"filename": "src/app.py", "patch": diff_patch}
        ]), patch("app.services.github_app._request") as api_request:
            total, posted = _post_review(
                "token", "owner", "repo", 3, "a" * 40, 12, findings, "repo-abc123",
            )

        self.assertEqual((total, posted), (1, 1))
        review_body = api_request.call_args.args[3]
        self.assertEqual(review_body["comments"][0]["line"], 2)
        self.assertIn("25.0 security-debt points", review_body["comments"][0]["body"])

    def test_production_gate_result_maps_to_github_check_conclusion(self):
        for result, conclusion in (("PASS", "success"), ("WARNING", "neutral"), ("BLOCKED", "failure")):
            with self.subTest(result=result), patch("app.services.github_app._request") as api_request:
                _complete_check("token", "owner", "repo", 42, {"result": result, "checks": []}, [])

            update = api_request.call_args.args[3]
            self.assertEqual(update["conclusion"], conclusion)
            self.assertEqual(update["output"]["title"], f"{result}: 0 finding(s).")

    def test_signed_webhook_dispatches_supported_events(self):
        app = Flask(__name__)
        app.config.update(
            GITHUB_APP_ID="123",
            GITHUB_APP_PRIVATE_KEY_PATH="private.pem",
            GITHUB_WEBHOOK_SECRET="webhook-secret",
        )
        app.register_blueprint(github_bp)
        body = json.dumps({"action": "opened", "repository": {"full_name": "owner/repo"}}).encode()
        signature = "sha256=" + hmac.new(b"webhook-secret", body, hashlib.sha256).hexdigest()

        with patch("app.routes.github.dispatch_event", return_value=True) as dispatch:
            response = app.test_client().post(
                "/api/github/webhook",
                data=body,
                content_type="application/json",
                headers={"X-Hub-Signature-256": signature, "X-GitHub-Event": "pull_request"},
            )

        self.assertEqual(response.status_code, 202)
        self.assertTrue(response.get_json()["accepted"])
        dispatch.assert_called_once()

    def test_invalid_webhook_signature_is_rejected(self):
        app = Flask(__name__)
        app.config.update(
            GITHUB_APP_ID="123",
            GITHUB_APP_PRIVATE_KEY_PATH="private.pem",
            GITHUB_WEBHOOK_SECRET="webhook-secret",
        )
        app.register_blueprint(github_bp)

        response = app.test_client().post(
            "/api/github/webhook",
            data=b"{}",
            content_type="application/json",
            headers={"X-Hub-Signature-256": "sha256=invalid", "X-GitHub-Event": "push"},
        )

        self.assertEqual(response.status_code, 401)


if __name__ == "__main__":
    unittest.main()
