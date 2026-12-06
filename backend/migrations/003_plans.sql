-- 003_plans.sql (BE-3) — profil va rejalar. SQLite va MySQL 8 da ishlaydigan oddiy DDL.
-- plans.program_id katalogga FK EMAS (katalog qayta import qilinishi mumkin).
-- Vazifalar/holatlar saqlanmaydi: ular dastur + profil bo'yicha har safar qayta hisoblanadi;
-- saqlanadigan narsa faqat foydalanuvchi belgilari, shaxsiy muddatlar, goal va userSubmitted.

CREATE TABLE IF NOT EXISTS profiles (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  grade TEXT NULL,
  school_record TEXT NULL,
  photo TEXT NULL,
  certificate TEXT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS plans (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_key VARCHAR(255) NOT NULL,
  institution_id VARCHAR(100) NOT NULL,
  program_id VARCHAR(190) NOT NULL,
  cycle VARCHAR(20) NOT NULL,
  goal TEXT NULL,
  user_submitted_at TEXT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, plan_key)
);

CREATE TABLE IF NOT EXISTS plan_marks (
  user_id INTEGER NOT NULL,
  plan_key VARCHAR(255) NOT NULL,
  task_id VARCHAR(100) NOT NULL,
  checked INTEGER NOT NULL DEFAULT 1,
  checked_at TEXT NULL,
  personal_deadline TEXT NULL,
  PRIMARY KEY (user_id, plan_key, task_id),
  FOREIGN KEY (user_id, plan_key) REFERENCES plans(user_id, plan_key) ON DELETE CASCADE
);
