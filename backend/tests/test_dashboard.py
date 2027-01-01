import unittest
from unittest.mock import patch

from flask import Flask, g

from app.routes.dashboard import bp as dashboard_bp, summary


class DashboardTests(unittest.TestCase):
    def test_recent_findings_excludes_verified_fixed_records(self):
        app = Flask(__name__)
        app.register_blueprint(dashboard_bp)
        statements = []

        def fake_query(sql, params=None, one=False):
            statements.append(sql)
            if "COUNT(*) c FROM scans" in sql:
                return {"c": 2}
            if "SELECT id, name FROM projects" in sql:
                return [{"id": 1, "name": "Project"}]
            if "SUM(board_status='verified')" in sql:
                return {"completed": 0, "pending": 0, "overdue": 0, "total": 0}
            return []

        with app.test_request_context("/api/dashboard/summary?project_id=1"):
            g.user = {"id": 5}
            with patch("app.routes.dashboard.require_project"), \
                 patch("app.routes.dashboard.query", side_effect=fake_query), \
                 patch("app.routes.dashboard.D.project_history", return_value=[]):
                result = summary.__wrapped__()

        self.assertEqual(result.get_json()["recent_findings"], [])
        recent_sql = next(sql for sql in statements if "SELECT v.id, v.title" in sql)
        self.assertIn("v.status <> 'verified_fixed'", recent_sql)


if __name__ == "__main__":
    unittest.main()
