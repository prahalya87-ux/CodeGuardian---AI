import json

from flask import Blueprint, current_app, jsonify, request

from ..services.github_app import dispatch_event, verify_webhook_signature

bp = Blueprint("github", __name__, url_prefix="/api")
MAX_WEBHOOK_BYTES = 5 * 1024 * 1024


@bp.post("/github/webhook")
def webhook():
    secret = current_app.config.get("GITHUB_WEBHOOK_SECRET", "")
    if not (secret and current_app.config.get("GITHUB_APP_ID")
            and (current_app.config.get("GITHUB_APP_PRIVATE_KEY_PATH")
                 or current_app.config.get("GITHUB_APP_PRIVATE_KEY"))):
        return jsonify(error="GitHub App webhook is not configured"), 503
    if request.content_length and request.content_length > MAX_WEBHOOK_BYTES:
        return jsonify(error="GitHub webhook payload is too large"), 413

    raw_body = request.stream.read(MAX_WEBHOOK_BYTES + 1)
    if len(raw_body) > MAX_WEBHOOK_BYTES:
        return jsonify(error="GitHub webhook payload is too large"), 413
    if not verify_webhook_signature(secret, raw_body, request.headers.get("X-Hub-Signature-256", "")):
        return jsonify(error="Invalid GitHub webhook signature"), 401

    try:
        payload = json.loads(raw_body)
    except (UnicodeDecodeError, json.JSONDecodeError):
        return jsonify(error="Invalid GitHub webhook JSON"), 400
    if not isinstance(payload, dict):
        return jsonify(error="Invalid GitHub webhook payload"), 400

    event_name = request.headers.get("X-GitHub-Event", "")
    action = payload.get("action")
    if event_name == "pull_request" and action not in ("opened", "reopened", "synchronize", "ready_for_review"):
        return jsonify(ignored=True), 202
    if event_name not in ("push", "pull_request"):
        return jsonify(ignored=True), 202

    accepted = dispatch_event(current_app._get_current_object(), payload, event_name)
    return jsonify(accepted=accepted), 202
