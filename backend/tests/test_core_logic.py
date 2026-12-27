import unittest
from unittest.mock import patch

import pymysql
from flask import Flask

from app import create_app
from app.config import Config
from app.routes.auth import bp as auth_bp
from app.routes.vulnerabilities import bp as vulnerabilities_bp
from app.services.debt_calc import finding_debt, predict
from app.services.gate import evaluate_policies, gather_facts
from app.services.scanner.models import Finding
from app.services.scanner.normalize import dedupe, fingerprint
from app.services.verification import decide


class ConfigTests(unittest.TestCase):
    def test_create_app_rejects_missing_secret_key_clearly(self):
        with patch.object(Config, "SECRET_KEY", None):
            with self.assertRaisesRegex(RuntimeError, r"SECRET_KEY.*backend/\.env\.example"):
                create_app()

    def test_create_app_rejects_example_secret_key(self):
        with patch.object(Config, "SECRET_KEY", "change-me-to-a-long-random-string"):
            with self.assertRaisesRegex(RuntimeError, "placeholder"):
                create_app()

    def test_database_authentication_failure_has_actionable_response(self):
        with patch.object(Config, "SECRET_KEY", "test"), \
             patch("app.services.scanner.engine.recover_stuck_scans"):
            app = create_app()
        with patch("app.routes.auth.query", side_effect=pymysql.err.OperationalError(1045, "denied")):
            response = app.test_client().post(
                "/api/auth/login",
                json={"email": "user@example.com", "password": "password"},
            )
        self.assertEqual(response.status_code, 503)
        self.assertIn("MySQL rejected DB_USER/DB_PASSWORD", response.get_json()["error"])


class AuthRouteTests(unittest.TestCase):
    def test_forgot_password_reports_unavailable(self):
        app = Flask(__name__)
        app.register_blueprint(auth_bp)
        response = app.test_client().post("/api/auth/forgot-password", json={"email": "dev@example.com"})
        self.assertEqual(response.status_code, 501)
        self.assertEqual(response.get_json()["error"], "Password reset is not available in this build.")

    def test_paid_explanation_endpoint_is_removed(self):
        app = Flask(__name__)
        app.register_blueprint(vulnerabilities_bp)
        response = app.test_client().post("/api/vulnerabilities/1/explain")
        self.assertEqual(response.status_code, 404)


class DebtCalculationTests(unittest.TestCase):
    def test_gitleaks_alone_gets_secret_exposure_multiplier(self):
        self.assertEqual(finding_debt("high", "gitleaks", "src/app.py", 0, 0), 30.0)
        self.assertEqual(finding_debt("high", "builtin", "src/app.py", 0, 0), 20.0)

    def test_predict_requires_history_and_projects_linear_trend(self):
        self.assertFalse(predict([10, 20, 30])["available"])
        result = predict([10, 20, 30, 40], horizon=1)
        self.assertTrue(result["available"])
        self.assertEqual(result["direction"], "deteriorating")
        self.assertEqual(result["points"][0]["projected"], 50.0)


class GateTests(unittest.TestCase):
    def test_evaluate_policies_blocks_secrets_and_obeys_thresholds(self):
        policies = {
            "block_critical": {"enabled": True, "threshold": 0},
            "flag_high": {"enabled": True, "threshold": 1},
            "block_secrets": {"enabled": True, "threshold": 0},
            "require_recent_scan": {"enabled": False, "threshold": 7},
            "require_fix_verification": {"enabled": False, "threshold": 0},
        }
        facts = {
            "critical": [{"id": 1}],
            "high": [{"id": 2}, {"id": 3}],
            "secrets": [{"id": 4}],
            "awaiting": [],
            "scan": None,
        }
        result, checks = evaluate_policies(policies, facts)
        self.assertEqual(result, "BLOCKED")
        self.assertEqual({c["policy"]: c["status"] for c in checks}["block_critical"], "block")
        self.assertEqual({c["policy"]: c["status"] for c in checks}["flag_high"], "warn")
        self.assertEqual({c["policy"]: c["status"] for c in checks}["block_secrets"], "block")

    def test_only_gitleaks_findings_are_classed_as_exposed_secrets(self):
        findings = [
            {"id": 1, "title": "Built-in match", "severity": "critical", "tool": "builtin",
             "file_path": "src/settings.py", "line_number": 1, "status": "open"},
            {"id": 2, "title": "Secret", "severity": "critical", "tool": "gitleaks",
             "file_path": "src/settings.py", "line_number": 2, "status": "open"},
        ]
        with patch("app.services.gate.query", side_effect=[findings, None]):
            facts = gather_facts(1)
        self.assertEqual([item["id"] for item in facts["secrets"]], [2])


class FindingNormalizationTests(unittest.TestCase):
    def test_fingerprint_survives_line_shifts_but_changes_with_rule(self):
        finding = Finding("builtin", "builtin.rule", "Issue", "medium", "src/a.py", 10, "CWE-79", anchor="target = input")
        shifted = Finding("builtin", "builtin.rule", "Issue", "medium", "src/a.py", 20, "CWE-79", anchor=" target   = input ")
        other_rule = Finding("builtin", "builtin.other", "Issue", "medium", "src/a.py", 10, "CWE-79", anchor="target = input")
        self.assertEqual(fingerprint(finding), fingerprint(shifted))
        self.assertNotEqual(fingerprint(finding), fingerprint(other_rule))

    def test_dedupe_keeps_the_more_severe_cross_tool_finding(self):
        medium = Finding("semgrep", "rule-a", "Issue", "medium", "src/a.py", 10, "CWE-79", anchor="unsafe")
        critical = Finding("builtin", "builtin.rule-b", "Issue", "critical", "src/a.py", 10, "CWE-79", anchor="unsafe")
        results = dedupe([medium, critical, medium])
        self.assertEqual(len(results), 1)
        self.assertEqual(results[0].severity, "critical")
        self.assertEqual(results[0].tool, "builtin")


class VerificationTests(unittest.TestCase):
    def test_decide_handles_builtin_tool_match_and_missing_scanner(self):
        finding = Finding("builtin", "builtin.rule", "Issue", "high", "src/a.py", 10, anchor="unsafe call")
        finding.fingerprint = fingerprint(finding)
        original = {
            "tool": "builtin",
            "rule_id": finding.rule_id,
            "file_path": finding.file_path,
            "line_number": finding.line,
            "fingerprint": finding.fingerprint,
        }
        self.assertEqual(decide(original, "ok", True, [finding])[0], "failed")
        self.assertEqual(decide(original, "ok", True, [])[0], "verified_fixed")
        self.assertEqual(decide(original, "missing", True, [])[0], "inconclusive")


if __name__ == "__main__":
    unittest.main()
