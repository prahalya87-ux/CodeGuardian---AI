-- Phase 4: scan engine additions. Run once, after schema.sql.
USE codeguardian;

ALTER TABLE scans
  ADD COLUMN progress TINYINT NOT NULL DEFAULT 0,
  ADD COLUMN current_step VARCHAR(80) NULL,
  ADD COLUMN source_label VARCHAR(255) NULL,
  ADD COLUMN severity_counts JSON NULL;

ALTER TABLE scan_results
  ADD COLUMN state ENUM('ok','skipped','missing','error') NOT NULL DEFAULT 'ok',
  ADD COLUMN message VARCHAR(600) NULL;

-- Which vulnerabilities were present in which scan (history for debt, memory and comparisons)
CREATE TABLE scan_findings (
  scan_id INT NOT NULL,
  vulnerability_id INT NOT NULL,
  PRIMARY KEY (scan_id, vulnerability_id),
  FOREIGN KEY (scan_id) REFERENCES scans(id) ON DELETE CASCADE,
  FOREIGN KEY (vulnerability_id) REFERENCES vulnerabilities(id) ON DELETE CASCADE
) ENGINE=InnoDB;
