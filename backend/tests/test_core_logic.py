import unittest
from unittest.mock import MagicMock, patch

import pymysql
from flask import Flask

from app import create_app
from app.config import Config
from app.routes.auth import _consume_reset_token, _send_reset_email, bp as auth_bp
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
    def test_forgot_password_requires_smtp_configuration(self):
        app = Flask(__name__)
        app.config.update(
            SMTP_HOST="",
            SMTP_USERNAME="",
            SMTP_PASSWORD="",
            SMTP_FROM_EMAIL="",
        )
        app.register_blueprint(auth_bp)
        response = app.test_client().post("/api/auth/forgot-password", json={"email": "dev@example.com"})
        self.assertEqual(response.status_code, 503)
        self.assertIn("SMTP settings", response.get_json()["error"])

    def test_forgot_password_sends_a_token_link_without_revealing_account(self):
        app = Flask(__name__)
        app.config.update(
            SMTP_HOST="smtp.example.com",
            SMTP_PORT=587,
            SMTP_USERNAME="sender@example.com",
            SMTP_PASSWORD="app-password",
            SMTP_FROM_EMAIL="sender@example.com",
            SMTP_USE_TLS=True,
            SMTP_USE_SSL=False,
            FRONTEND_URL="http://localhost:5173",
        )
        app.register_blueprint(auth_bp)
        with patch("app.routes.auth.query", return_value={"id": 7, "email": "dev@example.com"}), \
             patch("app.routes.auth.execute", return_value=42), \
             patch("app.routes.auth._send_reset_email") as send_email:
            response = app.test_client().post("/api/auth/forgot-password", json={"email": "DEV@example.com"})

        self.assertEqual(response.status_code, 200)
        self.assertIn("If an active account exists", response.get_json()["message"])
        send_email.assert_called_once()
        self.assertEqual(send_email.call_args.args[0], "dev@example.com")
        self.assertIn("/reset-password#token=", send_email.call_args.args[1])
        self.assertNotIn("token", response.get_data(as_text=True))

    def test_unknown_account_gets_same_reset_response_without_sending_email(self):
        app = Flask(__name__)
        app.config.update(
            SMTP_HOST="smtp.example.com",
            SMTP_PORT=587,
            SMTP_USERNAME="sender@example.com",
            SMTP_PASSWORD="app-password",
            SMTP_FROM_EMAIL="sender@example.com",
            SMTP_USE_TLS=True,
            SMTP_USE_SSL=False,
            FRONTEND_URL="http://localhost:5173",
        )
        app.register_blueprint(auth_bp)
        with patch("app.routes.auth.query", return_value=None), \
             patch("app.routes.auth._send_reset_email") as send_email:
            response = app.test_client().post("/api/auth/forgot-password", json={"email": "unknown@example.com"})
        self.assertEqual(response.status_code, 200)
        self.assertIn("If an active account exists", response.get_json()["message"])
        send_email.assert_not_called()

    def test_reset_password_requires_matching_valid_passwords(self):
        app = Flask(__name__)
        app.register_blueprint(auth_bp)
        response = app.test_client().post("/api/auth/reset-password", json={
            "token": "reset-token",
            "password": "password123",
            "confirm_password": "different123",
        })
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.get_json()["fields"]["confirm_password"], "Passwords do not match")

    def test_reset_password_updates_account_for_valid_token(self):
        app = Flask(__name__)
        app.register_blueprint(auth_bp)
        with patch("app.routes.auth._consume_reset_token", return_value=True) as consume, \
             patch("app.routes.auth.hash_password", return_value="hashed-password"):
            response = app.test_client().post("/api/auth/reset-password", json={
                "token": "reset-token",
                "password": "newpass123",
                "confirm_password": "newpass123",
            })
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["message"], "Password changed. You can now log in.")
        consume.assert_called_once()

    def test_reset_email_uses_tls_and_contains_the_reset_link(self):
        app = Flask(__name__)
        app.config.update(
            SMTP_HOST="smtp.example.com",
            SMTP_PORT=587,
            SMTP_USERNAME="sender@example.com",
            SMTP_PASSWORD="app-password",
            SMTP_FROM_EMAIL="sender@example.com",
            SMTP_USE_TLS=True,
            SMTP_USE_SSL=False,
        )
        smtp = MagicMock()
        smtp.__enter__.return_value = smtp
        with app.app_context(), patch("app.routes.auth.smtplib.SMTP", return_value=smtp) as smtp_factory:
            _send_reset_email("dev@example.com", "http://localhost:5173/reset-password#token=sample")
        smtp_factory.assert_called_once_with("smtp.example.com", 587, timeout=15)
        smtp.starttls.assert_called_once()
        smtp.login.assert_called_once_with("sender@example.com", "app-password")
        message = smtp.send_message.call_args.args[0]
        self.assertEqual(message["To"], "dev@example.com")
        self.assertIn("reset-password#token=sample", message.get_content())

    def test_reset_token_consumption_is_transactional_and_one_time(self):
        conn = MagicMock()
        cursor = MagicMock()
        cursor.__enter__.return_value = cursor
        cursor.fetchone.return_value = {"user_id": 7}
        cursor.rowcount = 1
        conn.cursor.return_value = cursor
        with patch("app.routes.auth.get_conn", return_value=conn):
            self.assertTrue(_consume_reset_token("token-hash", "password-hash"))
        conn.begin.assert_called_once()
        conn.commit.assert_called_once()
        conn.rollback.assert_not_called()
        self.assertEqual(cursor.execute.call_count, 3)

    def test_invalid_reset_token_rolls_back_without_changing_password(self):
        conn = MagicMock()
        cursor = MagicMock()
        cursor.__enter__.return_value = cursor
        cursor.fetchone.return_value = None
        conn.cursor.return_value = cursor
        with patch("app.routes.auth.get_conn", return_value=conn):
            self.assertFalse(_consume_reset_token("expired-token-hash", "password-hash"))
        conn.rollback.assert_called_once()
        conn.commit.assert_not_called()
        self.assertEqual(cursor.execute.call_count, 1)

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
