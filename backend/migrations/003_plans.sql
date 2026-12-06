-- 003_plans.sql (BE-3) · profil, rejalar, reja belgilari. docs/06_BACKEND_CONTRACT.md §5.
-- SQLite va MySQL 8 uchun umumiy SQL. Kalit ustunlari VARCHAR: MySQL TEXT ustunini uzunliksiz PRIMARY KEY qila olmaydi.
-- plans.program_id katalogga FK emas (katalog qayta import qilinishi mumkin).

CREATE TABLE profiles (
  user_id INTEGER NOT NULL PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  grade VARCHAR(16) NULL,
  school_record VARCHAR(8) NULL,
  photo VARCHAR(8) NULL,
  certificate VARCHAR(8) NULL,
  updated_at VARCHAR(32) NOT NULL
);

CREATE TABLE plans (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_key VARCHAR(191) NOT NULL,
  institution_id VARCHAR(64) NOT NULL,
  program_id VARCHAR(128) NOT NULL,
  cycle VARCHAR(16) NOT NULL,
  goal TEXT NULL,
  user_submitted_at VARCHAR(32) NULL,
  created_at VARCHAR(32) NOT NULL,
  updated_at VARCHAR(32) NOT NULL,
  PRIMARY KEY (user_id, plan_key)
);

CREATE TABLE plan_marks (
  user_id INTEGER NOT NULL,
  plan_key VARCHAR(191) NOT NULL,
  task_id VARCHAR(64) NOT NULL,
  checked INTEGER NOT NULL DEFAULT 1,
  checked_at VARCHAR(32) NULL,
  personal_deadline VARCHAR(10) NULL,
  PRIMARY KEY (user_id, plan_key, task_id),
  FOREIGN KEY (user_id, plan_key) REFERENCES plans(user_id, plan_key) ON DELETE CASCADE
);
