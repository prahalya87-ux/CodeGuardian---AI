USE codeguardian;

ALTER TABLE scan_results
  MODIFY tool ENUM('semgrep','bandit','gitleaks','osv','builtin') NOT NULL;
