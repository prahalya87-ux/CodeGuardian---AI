# CodeGuardian AI

CodeGuardian AI is a predictive security-debt platform for reviewing source code, tracking vulnerabilities,
estimating remediation debt, verifying fixes, and evaluating production gates.

## Features
- ZIP archive, local-folder, and public GitHub repository scans
- Semgrep, Bandit, Gitleaks, OSV Scanner, and the dependency-free CodeGuardian built-in scanner
- Vulnerability detail, severity scoring, security score trends, and scanner status
- Security debt forecasts and remediation history
- Remediation task board and fix verification by re-scan
- Production gate rules and PDF/CSV reports
- Project members and role-based access
- JWT authentication, audit logs, notifications, and CI token support

## Technology stack
- Frontend: React 18, TypeScript, Vite, Tailwind CSS, Recharts
- Backend: Python 3.10+, Flask, PyMySQL, JWT, bcrypt
- Database: MySQL 8 or MariaDB 10.6+

## Prerequisites
- Python 3.10 or newer
- Node.js 18 or newer with npm
- MySQL 8 or MariaDB 10.6+
- Git for public GitHub repository scans

Optional scanner executables:
- Bandit: included in `backend/requirements.txt`
- Semgrep: `pip install semgrep`
- Gitleaks: download from the Gitleaks releases page and add the executable to `PATH`
- OSV Scanner: download from the OSV-Scanner releases page and add the executable to `PATH`

If Semgrep is missing, CodeGuardian runs its built-in source scan instead. It is reported as `builtin`, not Semgrep.
Scans are marked partial when optional scanners are missing or fail; scanner execution details identify which
tools ran. The security score is `100 / (1 + weighted findings / 100)`, where critical/high/medium/low findings
have weights 12/7/3/1. It reflects collected findings, not a guarantee that the source is secure. Apply
`006_weighted_risk_scores.sql` to recalculate scores already stored in the database using this formula.

## Windows setup

### 1. Install and initialise MySQL
Create the schema and migrations in this order, using MySQL Workbench or a MySQL client:

```sql
SOURCE C:/.../database/schema.sql;
SOURCE C:/.../database/migrations/002_scan_engine.sql;
SOURCE C:/.../database/migrations/003_remediation.sql;
SOURCE C:/.../database/migrations/004_gate_settings.sql;
SOURCE C:/.../database/migrations/005_normalized_scan_scores.sql;
SOURCE C:/.../database/migrations/006_weighted_risk_scores.sql;
SOURCE C:/.../database/migrations/007_builtin_scanner_tool.sql;
SOURCE C:/.../database/migrations/008_password_reset_tokens.sql;
```

Replace `C:/...` with the absolute path to this repository.

### 2. Configure the backend
```powershell
cd backend
py -m venv venv
.\venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Edit `backend/.env` and set at least:
- `SECRET_KEY`: a long random secret
- `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`
- `CORS_ORIGINS`: normally `http://localhost:5173`

Optional settings:
- `SEMGREP_CONFIG`: defaults to `auto`
- `SCAN_TOOL_TIMEOUT_SECONDS`: defaults to `240`
- `MAX_UPLOAD_MB`: defaults to `300`
- `MAX_ZIP_UNCOMPRESSED_MB`: defaults to `300`
- `MAX_ZIP_FILES`: defaults to `20000`
- `GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY_PATH`, and `GITHUB_WEBHOOK_SECRET`: required for the GitHub App integration below
- `FRONTEND_URL`: public frontend address used in password reset links
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM_EMAIL`,
  `SMTP_USE_TLS`, and `SMTP_USE_SSL`: settings for sending password reset emails

Importing backend modules does not need `SECRET_KEY`. Starting the Flask app with `create_app()` does; it raises a
clear error if the key is missing or is still the example placeholder.

Finding details use scanner descriptions and source context. No paid AI API key is needed.

Start the backend:
```powershell
python run.py
```

The API health endpoint is `http://127.0.0.1:5000/api/health`.

### 3. Install optional scanners (recommended)

- **Semgrep:** `py -m pip install semgrep`
- **Gitleaks:** download `gitleaks_<version>_windows_x64.zip` from
  [Gitleaks releases](https://github.com/gitleaks/gitleaks/releases), unzip it, and copy `gitleaks.exe`
  to a folder in `PATH` (for example, the active Python `Scripts` folder).
- **OSV Scanner:** download `osv-scanner_<version>_windows_amd64.exe` from
  [OSV Scanner releases](https://github.com/google/osv-scanner/releases), rename it to `osv-scanner.exe`,
  and copy it to a folder in `PATH`.
- Check the installations with:

```powershell
semgrep --version
gitleaks version
osv-scanner --version
```

After installing a tool, restart the backend, then open **Integrations > Security scanners** to confirm
the tool shows as available.

### 4. Start the frontend
```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api` requests to the Flask backend on port 5000.

## macOS/Linux setup
### 1. Install and initialise MySQL
From the repository root, run these commands in order. Enter your MySQL password when prompted:
```bash
mysql -u root -p < database/schema.sql
mysql -u root -p < database/migrations/002_scan_engine.sql
mysql -u root -p < database/migrations/003_remediation.sql
mysql -u root -p < database/migrations/004_gate_settings.sql
mysql -u root -p < database/migrations/005_normalized_scan_scores.sql
mysql -u root -p < database/migrations/006_weighted_risk_scores.sql
mysql -u root -p < database/migrations/007_builtin_scanner_tool.sql
mysql -u root -p < database/migrations/008_password_reset_tokens.sql
```

### 2. Configure and start the backend
```bash
cd backend
python3 -m venv venv
source venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
cp .env.example .env
# Edit .env and set SECRET_KEY and the MySQL DB_* values.
python run.py
```

### 3. Start the frontend in another terminal
```bash
cd frontend
npm install
npm run dev
```

## Running a scan
1. Register or log in.
2. Open **Projects** and create or edit a project.
3. Open the project.
4. Use **Choose ZIP**, **Select folder**, or **Scan repository**.
5. The scan appears in history immediately and updates while it runs.
6. Open a scan to see its status, findings, and which tools executed.

Repository scans require a public `https://github.com/owner/repository` URL.

## GitHub App: scan pushes and pull requests

The GitHub App integration scans each push and opened, reopened, ready-for-review, or synchronized pull request
for a repository linked to a CodeGuardian project. For pull requests, findings on added diff lines become inline
review comments and include the finding's security-debt points. Each revision also gets a
**CodeGuardian Production Gate** check: PASS is successful, WARNING is neutral, and BLOCKED or a failed scan
fails the check. Configure the repository's ruleset or branch protection to require that check to keep blocked
changes from merging. Warnings are visible but do not block a merge.

1. Register a GitHub App in GitHub **Developer settings**. Set its webhook URL to
   `https://<your-backend-host>/api/github/webhook`, generate a webhook secret, and subscribe to **Push** and
   **Pull request** events.
2. Grant these minimum repository permissions:
   - **Contents: Read-only** (download source archives)
   - **Checks: Read and write** (publish the Production Gate check)
   - **Pull requests: Read and write** (read changed files and publish inline review comments)
   - **Metadata: Read-only** (GitHub's required repository metadata permission)
3. Generate and securely store the App's private key. Set the App ID, private-key path, and webhook secret in
   `backend/.env`, then restart the backend:

   ```dotenv
   GITHUB_APP_ID=123456
   GITHUB_APP_PRIVATE_KEY_PATH=C:\secure\github-app-private-key.pem
   GITHUB_WEBHOOK_SECRET=your-generated-webhook-secret
   ```

   Keep the private key and webhook secret out of source control. The backend creates short-lived installation
   tokens; it does not persist them.
4. Install the App on the GitHub account or organization and grant it access to the repositories to scan. In
   CodeGuardian, create or edit a project and set its repository URL to the matching
   `https://github.com/owner/repository`.

The webhook endpoint validates GitHub's SHA-256 signature and ignores repositories not linked to exactly one
CodeGuardian project. Repository archives are subject to the same configured size and file-count limits as
uploads. GitHub allows at most 50 inline comments per review; the check summary reports when that limit omits
additional comments. Pushes publish checks; inline review comments are available for pull-request events.

## Folder and upload limits
The default ZIP and folder limits are:
- Upload size: 300 MB
- Expanded source size: 300 MB
- Maximum files: 20,000
- A 16 MB form-memory allowance for folder selection

Node modules, virtual environments, Git metadata, and cache directories are excluded.

## Demo data
Register in the app, then run:
```bash
cd backend
python seed_demo.py you@example.com
```

Use `--reset` to recreate the demo project:
```bash
python seed_demo.py you@example.com --reset
```

The demo project is labelled as synthetic and is intended for testing dashboards, debt history,
Security Memory, and the production gate.

## Password reset
Forgot Password sends a single-use reset link by email. The link expires after 60 minutes and opens a page
where the user enters and confirms a new password. No OTP or paid API is used; email is sent through your
configured SMTP account. For a free Gmail setup, enable Google 2-Step Verification and create an App Password.
Put the Gmail address in `SMTP_USERNAME` and `SMTP_FROM_EMAIL`, the App Password in `SMTP_PASSWORD`, and use
`SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`, and `SMTP_USE_TLS=true`. Do not use or share your regular Gmail
password. Set `FRONTEND_URL` to the address users open in their browser. Restart the backend after changing SMTP
settings. Until SMTP is configured, the page will report that reset email is unavailable and will not
claim a link was sent.

## API overview
- `GET /api/health` — service health
- `POST /api/auth/forgot-password` — requests a password reset email (SMTP must be configured)
- `POST /api/auth/reset-password` — changes the password with a valid reset token and confirmation
- `POST /api/projects/<id>/scans` — upload a ZIP
- `POST /api/projects/<id>/scans/folder` — upload selected folder files
- `POST /api/projects/<id>/scans/github` — scan a public GitHub repository
- `GET /api/projects/<id>/scans` — project scan history
- `GET /api/scans/<id>` — scan details, tool status, and findings

All project and scan routes require authentication and project membership.
`POST /api/github/webhook` is the unauthenticated GitHub App webhook endpoint; it requires a valid GitHub
signature and configured App credentials.

## Troubleshooting
- **Cannot reach the server**: confirm Flask is running on port 5000 and Vite on port 5173.
- **Database connection failure**: verify MySQL is running and `DB_*` values in `backend/.env`.
- **Scan stays queued**: restart the backend; queued/running scans are recovered as failed on startup.
- **Repository scan fails**: use a public HTTPS GitHub URL and confirm Git is installed.
- **External scanner missing**: scans are marked `partial` until missing tools are installed and recognized
  after a backend restart. The scan detail page lists which tools ran.
- **Upload rejected**: ZIP must be valid and within the configured size/file limits.

## Security notes
Uploaded code is only read by scanners and is never imported or executed. ZIP paths are checked for
path traversal, symlinks are skipped, and archive sizes are limited. External scanners receive a
sanitized environment. Passwords use bcrypt, sessions use JWT, CI tokens are SHA-256 hashed, and CSV
exports neutralize formula injection. For stronger isolation, run scanner workers inside a container.
