# CodeGuardian AI

CodeGuardian AI is a predictive security-debt platform for source code review. It scans code for vulnerabilities, tracks findings from discovery to fix verification, estimates remediation debt over time, and evaluates production gates before changes are released.

It is built for small teams that want a clear view of security risk without needing a paid AI API key. Finding details come from scanner output and source context.

---

## Features

### Scanning

- Scan a **ZIP archive**, a **local folder**, or a **public GitHub repository**.
- Supported scanners:
  - **Semgrep** (if installed)
  - **Bandit** (included in backend requirements)
  - **Gitleaks** (if installed)
  - **OSV Scanner** (if installed)
  - **CodeGuardian built-in scanner** (dependency-free fallback)
- If Semgrep is missing, the built-in scanner runs and is reported as `builtin`, not Semgrep.
- Scans are marked `partial` when optional scanners are missing or fail. Scan details show which tools ran.
- Scanner execution is limited by configured timeouts and upload limits. Node modules, virtual environments, Git metadata, and cache directories are excluded.

### Security score and security debt

- Vulnerability detail with severity, scanner description, and source context.
- Security score trends across scans.
- Security score formula:

```text
score = 100 / (1 + weighted findings / 100)
```

Weights are: critical 12, high 7, medium 3, low 1. The score reflects collected findings; it is not a guarantee that code is secure.

- Security debt forecasts, debt history, and a **Risk Simulator**.
- **Security Memory** for past decisions and findings.
- Apply `database/migrations/006_weighted_risk_scores.sql` to recalculate scores already stored in the database.

### Remediation and verification

- Remediation task board with assignees, deadlines, comments, and status tracking.
- Fix verification by re-scan.
- Notifications for deadlines, assignments, and changes.

### Production gates

- Project-level gate rules and policy editor.
- A **CodeGuardian Production Gate** result for scans and GitHub revisions:
  - `PASS` → check is successful
  - `WARNING` → neutral
  - `BLOCKED` or failed scan → check fails
- Warnings are visible but do not block a merge. Configure branch protection or a ruleset to require the check.

### Reports and team access

- PDF and CSV reports.
- Project members with role-based access.
- JWT authentication, password reset through SMTP, audit logs, notifications, and CI tokens.
- GitHub App integration for push and pull-request scanning:
  - scans linked repositories on push and on opened, reopened, ready-for-review, or synchronized pull requests
  - adds inline review comments on added diff lines for pull requests
  - publishes the Production Gate check for each revision
  - validates webhook signatures and ignores repositories not linked to exactly one project

### Application pages

- Landing and documentation pages
- Login, register, forgot password, reset password
- App shell with Overview, Projects, Scans, Vulnerabilities, Debt Intelligence, Security Memory, Tasks, Fix Verification, Risk Simulator, Gate, Reports, Integrations, and Settings

---

## Tech stack

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, Recharts
- **Backend:** Python 3.10+, Flask, PyMySQL, JWT, bcrypt
- **Database:** MySQL 8 or MariaDB 10.6+
- **Scanning:** Bandit, optional Semgrep, Gitleaks, and OSV Scanner, plus built-in scanner
- **Git:** needed for public GitHub repository scans

---

## Project structure

```
CodeGuardian---AI/
├── backend/
│   ├── run.py                 Flask entry point
│   ├── seed_demo.py           Demo project seeder
│   ├── requirements.txt
│   ├── .env.example
│   └── app/
│       ├── config.py
│       ├── db.py
│       ├── routes/            auth, projects, scans, vulnerabilities, debt,
│       │                      gate, tasks, verifications, analytics,
│       │                      dashboard, members, notifications, settings, github
│       ├── services/          scanner engine, debt calculation, gate rules,
│       │                      verification, GitHub App, reports
│       └── utils/             access, audit, auth helpers
├── database/
│   ├── schema.sql
│   └── migrations/            002 through 008 SQL migrations
├── frontend/
│   ├── src/
│   │   ├── pages/             Landing, Docs, Login, Register, password reset,
│   │   │                      and app pages (Overview, Projects, Scans, etc.)
│   │   ├── components/        App shell, panels, modals, UI pieces
│   │   ├── context/           Auth, preferences, project context
│   │   └── lib/               API helpers, charts, types, downloads
│   └── package.json
└── README.md
```

---

## Prerequisites

- Python 3.10 or newer
- Node.js 18 or newer with npm
- MySQL 8 or MariaDB 10.6+
- Git for public GitHub repository scans

Optional scanner executables:

| Scanner | How to get it |
|---|---|
| Bandit | Included in `backend/requirements.txt` |
| Semgrep | `pip install semgrep` |
| Gitleaks | Download from the Gitleaks releases page and add the executable to `PATH` |
| OSV Scanner | Download from the OSV Scanner releases page and add the executable to `PATH` |

After installing a tool, restart the backend, then open **Integrations → Security scanners** to confirm that it shows as available.

---

## Getting started

### 1. Create and initialise the database

Create a MySQL database named `codeguardian` (or your chosen name). From the repository root, run the schema and migrations in order.

macOS / Linux:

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

Windows (MySQL Workbench or client):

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

### 2. Configure and start the backend

macOS / Linux:

```bash
cd backend
python3 -m venv venv
source venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
cp .env.example .env
python run.py
```

Windows PowerShell:

```powershell
cd backend
py -m venv venv
.\venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
Copy-Item .env.example .env
python run.py
```

Edit `backend/.env` and set at least:

- `SECRET_KEY`: a long random secret
- `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`
- `CORS_ORIGINS`: normally `http://localhost:5173`

The API health endpoint is **http://127.0.0.1:5000/api/health**.

Importing backend modules does not need `SECRET_KEY`. Starting the Flask app with `create_app()` does. It raises a clear error if the key is missing or still uses the example placeholder.

Optional settings:

- `SEMGREP_CONFIG`: defaults to `auto`
- `SCAN_TOOL_TIMEOUT_SECONDS`: defaults to `240`
- `MAX_UPLOAD_MB`: defaults to `300`
- `MAX_ZIP_UNCOMPRESSED_MB`: defaults to `300`
- `MAX_ZIP_FILES`: defaults to `20000`
- `GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY_PATH`, `GITHUB_WEBHOOK_SECRET`: for the GitHub App integration
- `FRONTEND_URL`: public frontend address used in password reset links
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM_EMAIL`, `SMTP_USE_TLS`, `SMTP_USE_SSL`: for password reset emails

### 3. Start the frontend

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open **http://localhost:5173**. Vite forwards `/api` requests to the Flask backend on port 5000.

### 4. Run your first scan

1. Register or log in.
2. Open **Projects** and create or edit a project.
3. Open the project.
4. Use **Choose ZIP**, **Select folder**, or **Scan repository**.
5. The scan appears in history immediately and updates while it runs.
6. Open the scan to see its status, findings, and which tools executed.

Repository scans require a public `https://github.com/owner/repository` URL.

---

## GitHub App integration

The GitHub App scans pushes and pull requests for a repository linked to a CodeGuardian project. For pull requests, findings on added diff lines become inline review comments and include the finding's security-debt points.

1. Register a GitHub App in GitHub **Developer settings**.
2. Set its webhook URL to `https://<your-backend-host>/api/github/webhook`, generate a webhook secret, and subscribe to the required push and pull-request events.
3. Give the App these repository permissions:
   - **Contents: Read-only** (download source archives)
   - **Checks: Read and write** (publish the Production Gate check)
   - **Pull requests: Read and write** (read changed files and publish inline comments)
   - **Metadata: Read-only** (required by GitHub)
4. Generate and store the App private key. Set the App ID, private-key path, and webhook secret in `backend/.env`, then restart:

```dotenv
GITHUB_APP_ID=123456
GITHUB_APP_PRIVATE_KEY_PATH=C:\secure\github-app-private-key.pem
GITHUB_WEBHOOK_SECRET=your-generated-webhook-secret
```

Keep the private key and webhook secret out of source control. The backend creates short-lived installation tokens and does not persist them.

5. Install the App on the GitHub account or organization and grant access to the repositories to scan. In CodeGuardian, set the matching project's repository URL to `https://github.com/owner/repository`.

The webhook endpoint validates GitHub's SHA-256 signature and ignores repositories not linked to exactly one project. Archives use the same size and file-count limits as uploads. GitHub allows at most 50 inline comments per review; the check summary reports when that limit omits additional comments.

---

## Upload and folder limits

Defaults:

- Upload size: 300 MB
- Expanded source size: 300 MB
- Maximum files: 20,000
- A 16 MB form-memory allowance for folder selection

---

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

The demo project is labelled as synthetic and is intended for testing dashboards, debt history, Security Memory, and the production gate.

---

## Password reset

Forgot Password sends a single-use reset link by email. The link expires after 60 minutes and opens a page where the user enters and confirms a new password. No OTP or paid API is used; email goes through your configured SMTP account.

For a free Gmail setup, enable Google 2-Step Verification and create an App Password. Put the Gmail address in `SMTP_USERNAME` and `SMTP_FROM_EMAIL`, the App Password in `SMTP_PASSWORD`, and use:

```dotenv
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USE_TLS=true
```

Do not use or share your regular Gmail password. Set `FRONTEND_URL` to the address users open in the browser. Restart the backend after changing SMTP settings. Until SMTP is configured, the page reports that reset email is unavailable and does not claim a link was sent.

---

## API overview

- `GET /api/health` — service health
- `POST /api/auth/forgot-password` — request a password reset email
- `POST /api/auth/reset-password` — change the password with a valid reset token
- `POST /api/projects/<id>/scans` — upload a ZIP
- `POST /api/projects/<id>/scans/folder` — upload selected folder files
- `POST /api/projects/<id>/scans/github` — scan a public GitHub repository
- `GET /api/projects/<id>/scans` — project scan history
- `GET /api/scans/<id>` — scan details, tool status, and findings
- CI and gate routes use project CI tokens; see the frontend Docs page and backend routes for details.

All project and scan routes require authentication and project membership. `POST /api/github/webhook` is the GitHub App webhook endpoint. It requires a valid GitHub signature and configured App credentials.

---

## Troubleshooting

| Problem | What to check |
|---|---|
| Cannot reach the server | Confirm Flask is running on port 5000 and Vite on port 5173 |
| Database connection failure | Verify MySQL is running and the `DB_*` values in `backend/.env` are correct |
| Scan stays queued | Restart the backend. Queued or running scans are recovered as failed on startup |
| Repository scan fails | Use a public HTTPS GitHub URL and confirm Git is installed |
| External scanner missing | Scans are marked `partial` until missing tools are installed and recognized after a backend restart. The scan detail page lists which tools ran |
| Upload rejected | The ZIP must be valid and within the configured size and file limits |
| Password reset email not sent | Configure SMTP settings and restart the backend |

---

## Security notes

- Uploaded code is only read by scanners and is never imported or executed.
- ZIP paths are checked for path traversal, symlinks are skipped, and archive sizes are limited.
- External scanners receive a sanitized environment.
- Passwords use bcrypt, sessions use JWT, CI tokens are SHA-256 hashed, and CSV exports neutralize formula injection.
- For stronger isolation, run scanner workers inside a container.
