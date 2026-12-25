# CodeGuardian AI

Predictive security debt intelligence: scan code, explain findings, measure and predict security debt,
track remediation, verify fixes by re-scan, and gate production deployments.

## Requirements
- Python 3.10+, Node 18+, MySQL 8 (or MariaDB 10.6+)
- Scanners (each optional, a missing one is reported honestly and the scan becomes "partial"):
  Bandit (`pip install bandit`, included in requirements), Semgrep (`pip install semgrep`, macOS/Linux/WSL),
  Gitleaks and OSV Scanner (download the binaries and put them on PATH), Git (for GitHub scans)

## 1. Database
Run these in MySQL Workbench or the CLI, in order:
```
database/schema.sql
database/migrations/002_scan_engine.sql
database/migrations/003_remediation.sql
database/migrations/004_gate_settings.sql
```

## 2. Backend
```
cd backend
python -m venv venv
venv\Scripts\activate          # Windows   (macOS/Linux: source venv/bin/activate)
pip install -r requirements.txt
copy .env.example .env         # macOS/Linux: cp .env.example .env
```
Edit `.env`: set `SECRET_KEY` (long random string) and your MySQL password. Optionally set
`ANTHROPIC_API_KEY` for AI explanations (without it the app shows scanner information only).
```
python run.py                  # http://127.0.0.1:5000/api/health
```

## 3. Frontend
```
cd frontend
npm install
npm run dev                    # http://localhost:5173
```

## 4. Demo data (optional)
Register in the app first, then, in `backend/` with the venv active:
```
python seed_demo.py you@example.com          # add --reset to recreate
```
Creates a project clearly labelled "demo data" with 7 synthetic scans so debt trends, predictions,
Security Memory and the gate have history. No scanner is claimed to have run for these scans.

## Demo script
Select a source folder, upload a ZIP, or add a public GitHub URL to a project and scan it -> Vulnerabilities (open one, Explain with AI) -> Security Debt -> create a task ->
move to In Progress -> submit the fix ZIP in Fix Verification -> Production Gate -> Reports (PDF/CSV).

ZIP and folder uploads are limited to 300 MB, with extracted source limited to 300 MB / 20,000 files by default.
These limits can be adjusted with `MAX_UPLOAD_MB`, `MAX_ZIP_UNCOMPRESSED_MB` and `MAX_ZIP_FILES` in `backend/.env`.

## Security notes
Uploaded code is only read by scanners, never executed. Archives are checked for path traversal, symlinks and
size. Scanners run with a minimal environment (no server secrets). Passwords use bcrypt, sessions use JWT,
CI tokens are stored as SHA-256 hashes, CSV exports neutralise formula injection. For stronger isolation, run
scanners inside a container.
