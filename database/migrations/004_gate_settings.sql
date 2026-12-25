-- Phase 8: security gate, CI tokens, notification preferences. Run once, after 003.
USE codeguardian;

ALTER TABLE gate_evaluations
  ADD COLUMN source VARCHAR(30) NOT NULL DEFAULT 'manual',
  ADD COLUMN ref VARCHAR(100) NULL,
  ADD COLUMN evaluated_by INT NULL,
  ADD COLUMN checks JSON NULL;

ALTER TABLE users
  ADD COLUMN notification_prefs JSON NULL;

-- Tokens let CI (e.g. GitHub Actions) call the gate. Only a SHA-256 hash is stored.
CREATE TABLE api_tokens (
  id INT AUTO_INCREMENT PRIMARY KEY,
  project_id INT NOT NULL,
  user_id INT NOT NULL,
  name VARCHAR(80) NOT NULL,
  token_prefix VARCHAR(12) NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  last_used_at TIMESTAMP NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_tokens_project (project_id)
) ENGINE=InnoDB;
