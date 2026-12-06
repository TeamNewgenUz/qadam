-- 001_core.sql (BE-1) · users, rate_limits, schema_migrations. docs/06_BACKEND_CONTRACT.md §5.
-- Plain SQL for SQLite and MySQL 8. Key columns are VARCHAR because MySQL cannot index TEXT without a length.

CREATE TABLE IF NOT EXISTS schema_migrations (
  version VARCHAR(191) NOT NULL PRIMARY KEY,
  applied_at VARCHAR(32) NOT NULL
);

CREATE TABLE users (
  id INTEGER NOT NULL PRIMARY KEY,
  email VARCHAR(191) NOT NULL UNIQUE,
  name VARCHAR(100) NULL,
  password_hash VARCHAR(255) NOT NULL,
  created_at VARCHAR(32) NOT NULL,
  last_login_at VARCHAR(32) NULL
);

CREATE TABLE rate_limits (
  `key` VARCHAR(191) NOT NULL PRIMARY KEY,
  hits INTEGER NOT NULL,
  window_start INTEGER NOT NULL
);
