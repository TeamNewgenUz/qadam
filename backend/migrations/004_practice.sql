-- 004_practice.sql (AI) · results of practice tests (built-in and AI-generated). docs/07_AI_CONTRACT.md §1.
-- Plain SQL for SQLite and MySQL 8 (VARCHAR keys).

CREATE TABLE practice_results (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  test_id VARCHAR(64) NOT NULL,
  taken_at VARCHAR(40) NOT NULL,
  percent INTEGER NOT NULL,
  payload TEXT NOT NULL,
  created_at VARCHAR(32) NOT NULL,
  PRIMARY KEY (user_id, test_id, taken_at)
);
