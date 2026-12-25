-- Phase 7: remediation tasks and fix verification. Run once, after 002.
USE codeguardian;

ALTER TABLE scans
  ADD COLUMN purpose ENUM('scan','verification') NOT NULL DEFAULT 'scan';

ALTER TABLE fix_verifications
  MODIFY COLUMN result ENUM('pending','verified_fixed','failed','inconclusive') NOT NULL DEFAULT 'pending',
  ADD COLUMN source ENUM('zip','github') NULL,
  ADD COLUMN note TEXT NULL,
  ADD COLUMN reason VARCHAR(600) NULL,
  ADD COLUMN comparison JSON NULL,
  ADD COLUMN finished_at TIMESTAMP NULL;

ALTER TABLE remediation_tasks
  ADD COLUMN updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
