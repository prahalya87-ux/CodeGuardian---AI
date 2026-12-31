import datetime
import decimal

import pymysql
from flask import Flask, jsonify
from flask_cors import CORS

from .config import Config
from .utils.errors import ApiError


def _json_default(o):
    if isinstance(o, (datetime.datetime, datetime.date)):
        return o.isoformat()
    if isinstance(o, decimal.Decimal):
        return float(o)
    raise TypeError(f"Not JSON serializable: {type(o)}")


def create_app():
    secret_key = Config.SECRET_KEY
    if not secret_key or secret_key.strip() == "change-me-to-a-long-random-string":
        raise RuntimeError("SECRET_KEY is missing or still the example placeholder. "
                           "Copy backend/.env.example to backend/.env and set SECRET_KEY.")

    app = Flask(__name__)
    app.config.from_object(Config)
    app.json.default = _json_default
    CORS(app, origins=app.config["CORS_ORIGINS"])

    from .routes import auth, dashboard, notifications, projects, scans, vulnerabilities, debt, members, tasks, verifications, gate, analytics, settings, github
    for module in (auth, projects, dashboard, notifications, scans, vulnerabilities, debt, members, tasks, verifications, gate, analytics, settings, github):
        app.register_blueprint(module.bp)

    try:  # mark scans orphaned by a restart as failed
        from .services.scanner.engine import recover_stuck_scans
        with app.app_context():
            recover_stuck_scans()
    except Exception as e:
        app.logger.warning("Could not recover stuck scans (run database/migrations/002_scan_engine.sql?): %s", e)

    @app.get("/api/health")
    def health():
        return jsonify(status="ok")

    @app.errorhandler(ApiError)
    def handle_api_error(e):
        body = {"error": e.message}
        if e.fields:
            body["fields"] = e.fields
        return jsonify(body), e.status

    @app.errorhandler(413)
    def too_large(_):
        return jsonify(error=f"Upload too large (max {app.config['MAX_UPLOAD_MB']} MB)"), 413

    @app.errorhandler(404)
    def not_found(_):
        return jsonify(error="Not found"), 404

    @app.errorhandler(500)
    def server_error(_):
        return jsonify(error="Internal server error"), 500

    @app.errorhandler(pymysql.MySQLError)
    def database_error(error):
        if isinstance(error, pymysql.err.OperationalError) and error.args and error.args[0] == 1045:
            app.logger.error("MySQL rejected the configured DB_USER/DB_PASSWORD credentials")
            return jsonify(error="MySQL rejected DB_USER/DB_PASSWORD. Verify them in backend/.env."), 503
        app.logger.error("Database operation failed")
        return jsonify(error="Database unavailable. Check MySQL settings and credentials."), 503

    return app
