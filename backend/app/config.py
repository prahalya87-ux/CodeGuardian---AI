import os
from dotenv import load_dotenv

load_dotenv()


class Config:
    SECRET_KEY = os.environ["SECRET_KEY"]
    JWT_EXPIRY_HOURS = int(os.getenv("JWT_EXPIRY_HOURS", "12"))
    DB_HOST = os.getenv("DB_HOST", "localhost")
    DB_PORT = int(os.getenv("DB_PORT", "3306"))
    DB_USER = os.getenv("DB_USER", "root")
    DB_PASSWORD = os.getenv("DB_PASSWORD", "")
    DB_NAME = os.getenv("DB_NAME", "codeguardian")
    CORS_ORIGINS = os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",")
    MAX_UPLOAD_MB = int(os.getenv("MAX_UPLOAD_MB", "300"))
    MAX_CONTENT_LENGTH = MAX_UPLOAD_MB * 1024 * 1024

    # Scanner settings
    SEMGREP_CONFIG = os.getenv("SEMGREP_CONFIG", "auto")
    SCAN_TOOL_TIMEOUT = int(os.getenv("SCAN_TOOL_TIMEOUT_SECONDS", "240"))
    MAX_ZIP_FILES = int(os.getenv("MAX_ZIP_FILES", "20000"))
    MAX_ZIP_UNCOMPRESSED_BYTES = int(os.getenv("MAX_ZIP_UNCOMPRESSED_MB", "300")) * 1024 * 1024
    MAX_FORM_MEMORY_SIZE = 16 * 1024 * 1024
    MAX_FORM_PARTS = MAX_ZIP_FILES + 16

    # AI explanation engine (optional; the app falls back to scanner data without a key)
    ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY", "")
    ANTHROPIC_MODEL = os.getenv("ANTHROPIC_MODEL", "claude-sonnet-5-5")
