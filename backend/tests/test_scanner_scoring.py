import tempfile
import unittest
from pathlib import Path

from app.services.scanner.engine import score_from_counts
from app.services.scanner.extract import inventory
from app.services.scanner.runners import run_builtin


class ScannerScoringTests(unittest.TestCase):
    def test_clean_scan_scores_one_hundred(self):
        self.assertEqual(score_from_counts({"critical": 0, "high": 0, "medium": 0, "low": 0}), 100)

    def test_score_reflects_total_severity_weighted_findings(self):
        findings = {"critical": 5, "high": 4, "medium": 4, "low": 0}
        self.assertEqual(score_from_counts(findings), 50)

    def test_score_decreases_as_findings_increase(self):
        few = {"critical": 0, "high": 0, "medium": 2, "low": 0}
        more = {"critical": 2, "high": 3, "medium": 4, "low": 5}
        self.assertGreater(score_from_counts(few), score_from_counts(more))

    def test_many_low_findings_are_not_hidden_by_project_file_count(self):
        few_medium = {"critical": 0, "high": 0, "medium": 3, "low": 0}
        many_low = {"critical": 0, "high": 0, "medium": 0, "low": 182}
        self.assertEqual(score_from_counts(many_low), 35)
        self.assertLess(score_from_counts(many_low), score_from_counts(few_medium))

    def test_fallback_ignores_parameterized_sql_and_safe_subprocess_calls(self):
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp)
            (source / "sample.py").write_text(
                'cursor.execute("SELECT * FROM users WHERE id=%s", (user_id,))\n'
                'subprocess.run(["tool", "arg"], check=True)\n',
                encoding="utf-8",
            )
            result = run_builtin(source, inventory(source))
        self.assertEqual(result.state, "ok")
        self.assertEqual(result.tool, "builtin")
        self.assertEqual(result.findings, [])

    def test_fallback_detects_dynamic_sql_and_shell_execution(self):
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp)
            (source / "sample.py").write_text(
                'cursor.execute(f"SELECT * FROM users WHERE id={user_id}")\n'
                'subprocess.run(command, shell=True)\n',
                encoding="utf-8",
            )
            result = run_builtin(source, inventory(source))
        self.assertEqual(result.tool, "builtin")
        self.assertEqual({finding.rule_id for finding in result.findings},
                         {"builtin.sql_string_format", "builtin.dangerous_shell"})
        self.assertTrue(all(finding.tool == "builtin" for finding in result.findings))


if __name__ == "__main__":
    unittest.main()
