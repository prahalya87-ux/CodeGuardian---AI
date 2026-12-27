USE codeguardian;

UPDATE scans
SET security_score = ROUND(
  100 / (1 + (
    12 * COALESCE(CAST(JSON_UNQUOTE(JSON_EXTRACT(severity_counts, '$.critical')) AS UNSIGNED), 0) +
     7 * COALESCE(CAST(JSON_UNQUOTE(JSON_EXTRACT(severity_counts, '$.high')) AS UNSIGNED), 0) +
     3 * COALESCE(CAST(JSON_UNQUOTE(JSON_EXTRACT(severity_counts, '$.medium')) AS UNSIGNED), 0) +
     1 * COALESCE(CAST(JSON_UNQUOTE(JSON_EXTRACT(severity_counts, '$.low')) AS UNSIGNED), 0)
  ) / (10 * GREATEST(COALESCE(files_scanned, 0), 1)))
)
WHERE severity_counts IS NOT NULL;
