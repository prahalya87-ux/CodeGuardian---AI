-- CodeGuardian AI - MySQL schema (Phase 1)
CREATE DATABASE IF NOT EXISTS codeguardian CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE codeguardian;

CREATE TABLE users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(190) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('admin','developer','viewer') NOT NULL DEFAULT 'developer',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE password_reset_tokens (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_password_reset_user (user_id, used_at, expires_at)
) ENGINE=InnoDB;

CREATE TABLE projects (
  id INT AUTO_INCREMENT PRIMARY KEY,
  owner_id INT NOT NULL,
  name VARCHAR(150) NOT NULL,
  description TEXT,
  repo_url VARCHAR(300),
  languages VARCHAR(200),
  is_demo TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_projects_owner (owner_id)
) ENGINE=InnoDB;

CREATE TABLE project_members (
  project_id INT NOT NULL,
  user_id INT NOT NULL,
  role ENUM('owner','developer','viewer') NOT NULL DEFAULT 'developer',
  PRIMARY KEY (project_id, user_id),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE repositories (
  id INT AUTO_INCREMENT PRIMARY KEY,
  project_id INT NOT NULL,
  provider VARCHAR(30) NOT NULL DEFAULT 'github',
  full_name VARCHAR(200) NOT NULL,
  default_branch VARCHAR(100) DEFAULT 'main',
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE scans (
  id INT AUTO_INCREMENT PRIMARY KEY,
  project_id INT NOT NULL,
  triggered_by INT,
  source ENUM('zip','github') NOT NULL,
  status ENUM('queued','running','completed','failed','partial') NOT NULL DEFAULT 'queued',
  files_scanned INT DEFAULT 0,
  total_findings INT DEFAULT 0,
  security_score INT,
  duration_seconds DECIMAL(8,2),
  tools_run VARCHAR(200),
  error_message TEXT,
  started_at TIMESTAMP NULL,
  finished_at TIMESTAMP NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (triggered_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_scans_project (project_id, created_at)
) ENGINE=InnoDB;

CREATE TABLE scan_results (
  id INT AUTO_INCREMENT PRIMARY KEY,
  scan_id INT NOT NULL,
  tool ENUM('semgrep','bandit','gitleaks','osv') NOT NULL,
  executed TINYINT(1) NOT NULL DEFAULT 0,
  exit_code INT,
  raw_output LONGTEXT,
  finding_count INT DEFAULT 0,
  FOREIGN KEY (scan_id) REFERENCES scans(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE vulnerabilities (
  id INT AUTO_INCREMENT PRIMARY KEY,
  project_id INT NOT NULL,
  first_scan_id INT NOT NULL,
  last_scan_id INT NOT NULL,
  fingerprint CHAR(64) NOT NULL,
  title VARCHAR(255) NOT NULL,
  tool VARCHAR(20) NOT NULL,
  rule_id VARCHAR(255),
  cwe VARCHAR(40),
  severity ENUM('critical','high','medium','low') NOT NULL,
  file_path VARCHAR(500),
  line_number INT,
  code_snippet TEXT,
  scanner_description TEXT,
  status ENUM('open','in_progress','awaiting_verification','verified_fixed','reopened') NOT NULL DEFAULT 'open',
  recurrence_count INT NOT NULL DEFAULT 0,
  detected_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  resolved_at TIMESTAMP NULL,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (first_scan_id) REFERENCES scans(id) ON DELETE CASCADE,
  FOREIGN KEY (last_scan_id) REFERENCES scans(id) ON DELETE CASCADE,
  UNIQUE KEY uq_vuln_fingerprint (project_id, fingerprint),
  INDEX idx_vuln_status (project_id, status, severity)
) ENGINE=InnoDB;

CREATE TABLE security_debt_history (
  id INT AUTO_INCREMENT PRIMARY KEY,
  project_id INT NOT NULL,
  scan_id INT NOT NULL,
  debt_score DECIMAL(10,2) NOT NULL,
  open_critical INT DEFAULT 0,
  open_high INT DEFAULT 0,
  open_medium INT DEFAULT 0,
  open_low INT DEFAULT 0,
  recorded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (scan_id) REFERENCES scans(id) ON DELETE CASCADE,
  INDEX idx_debt_project (project_id, recorded_at)
) ENGINE=InnoDB;

CREATE TABLE security_memory (
  id INT AUTO_INCREMENT PRIMARY KEY,
  project_id INT NOT NULL,
  vulnerability_id INT NOT NULL,
  pattern_key VARCHAR(255) NOT NULL,
  event ENUM('detected','resolved','reappeared') NOT NULL,
  remediation_note TEXT,
  verified_fix_diff MEDIUMTEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (vulnerability_id) REFERENCES vulnerabilities(id) ON DELETE CASCADE,
  INDEX idx_memory_pattern (project_id, pattern_key)
) ENGINE=InnoDB;

CREATE TABLE remediation_tasks (
  id INT AUTO_INCREMENT PRIMARY KEY,
  project_id INT NOT NULL,
  vulnerability_id INT NOT NULL,
  assignee_id INT,
  created_by INT,
  priority ENUM('low','medium','high','urgent') NOT NULL DEFAULT 'medium',
  board_status ENUM('open','in_progress','review','verified') NOT NULL DEFAULT 'open',
  due_date DATE,
  comments JSON,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (vulnerability_id) REFERENCES vulnerabilities(id) ON DELETE CASCADE,
  FOREIGN KEY (assignee_id) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE fix_verifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  task_id INT NOT NULL,
  vulnerability_id INT NOT NULL,
  rescan_id INT,
  submitted_by INT,
  still_present TINYINT(1),
  new_findings_count INT DEFAULT 0,
  result ENUM('pending','verified_fixed','failed') NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (task_id) REFERENCES remediation_tasks(id) ON DELETE CASCADE,
  FOREIGN KEY (vulnerability_id) REFERENCES vulnerabilities(id) ON DELETE CASCADE,
  FOREIGN KEY (rescan_id) REFERENCES scans(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE security_policies (
  id INT AUTO_INCREMENT PRIMARY KEY,
  project_id INT NOT NULL,
  policy_key ENUM('block_critical','flag_high','block_secrets','require_recent_scan','require_fix_verification') NOT NULL,
  enabled TINYINT(1) NOT NULL DEFAULT 1,
  threshold INT DEFAULT 0,
  UNIQUE KEY uq_policy (project_id, policy_key),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE gate_evaluations (
  id INT AUTO_INCREMENT PRIMARY KEY,
  project_id INT NOT NULL,
  scan_id INT,
  result ENUM('PASS','WARNING','BLOCKED') NOT NULL,
  violations JSON,
  evaluated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE notifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  project_id INT,
  type VARCHAR(40) NOT NULL,
  title VARCHAR(200) NOT NULL,
  body TEXT,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_notif_user (user_id, is_read)
) ENGINE=InnoDB;

CREATE TABLE audit_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT,
  project_id INT,
  action VARCHAR(80) NOT NULL,
  detail JSON,
  ip_address VARCHAR(45),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_audit_user (user_id, created_at)
) ENGINE=InnoDB;
