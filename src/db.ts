import Database from "better-sqlite3";
import type { Database as DatabaseType } from "better-sqlite3";
import path from "path";
import fs from "fs";

const DB_DIR = path.resolve(__dirname, "..", "data");
const DB_PATH = path.join(DB_DIR, "skilltrain.db");

if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}

const db: DatabaseType = new Database(DB_PATH);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

export function initDb(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ability_directions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      description TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS courses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      direction_id INTEGER NOT NULL,
      target_grades TEXT NOT NULL,
      delivery_mode TEXT NOT NULL CHECK(delivery_mode IN ('online', 'offline')),
      enrollment_limit INTEGER DEFAULT NULL,
      description TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (direction_id) REFERENCES ability_directions(id)
    );

    CREATE TABLE IF NOT EXISTS course_batches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      batch_name TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      instructor TEXT NOT NULL,
      enrollment_limit INTEGER NOT NULL DEFAULT 50,
      actual_attendance INTEGER,
      status TEXT NOT NULL DEFAULT 'preparing' CHECK(status IN ('preparing', 'enrolling', 'full', 'in_progress', 'completed')),
      created_at TEXT DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (course_id) REFERENCES courses(id)
    );

    CREATE TABLE IF NOT EXISTS enrollments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      batch_id INTEGER NOT NULL,
      student_name TEXT NOT NULL,
      student_id TEXT NOT NULL,
      enrolled_at TEXT DEFAULT (datetime('now', 'localtime')),
      status TEXT NOT NULL DEFAULT 'enrolled' CHECK(status IN ('enrolled', 'dropped')),
      FOREIGN KEY (batch_id) REFERENCES course_batches(id),
      UNIQUE(batch_id, student_id)
    );

    CREATE TABLE IF NOT EXISTS completion_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      enrollment_id INTEGER NOT NULL UNIQUE,
      completed_at TEXT,
      has_certificate INTEGER NOT NULL DEFAULT 0,
      graduation_destination TEXT CHECK(graduation_destination IN ('further_study', 'employment', 'pending')),
      FOREIGN KEY (enrollment_id) REFERENCES enrollments(id)
    );

    CREATE TABLE IF NOT EXISTS course_reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      enrollment_id INTEGER NOT NULL UNIQUE,
      batch_id INTEGER NOT NULL,
      course_id INTEGER NOT NULL,
      student_id TEXT NOT NULL,
      student_name TEXT NOT NULL,
      teaching_quality INTEGER NOT NULL CHECK(teaching_quality BETWEEN 1 AND 5),
      content_practicality INTEGER NOT NULL CHECK(content_practicality BETWEEN 1 AND 5),
      gain_level INTEGER NOT NULL CHECK(gain_level BETWEEN 1 AND 5),
      overall_score REAL NOT NULL,
      comment TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (enrollment_id) REFERENCES enrollments(id),
      FOREIGN KEY (batch_id) REFERENCES course_batches(id),
      FOREIGN KEY (course_id) REFERENCES courses(id)
    );

    CREATE INDEX IF NOT EXISTS idx_courses_direction ON courses(direction_id);
    CREATE INDEX IF NOT EXISTS idx_batches_course ON course_batches(course_id);
    CREATE INDEX IF NOT EXISTS idx_enrollments_batch ON enrollments(batch_id);
    CREATE INDEX IF NOT EXISTS idx_reviews_batch ON course_reviews(batch_id);
    CREATE INDEX IF NOT EXISTS idx_reviews_course ON course_reviews(course_id);
    CREATE INDEX IF NOT EXISTS idx_reviews_student ON course_reviews(student_id);
  `);

  const colCheck = db.prepare("PRAGMA table_info(courses)").all() as any[];
  if (!colCheck.some((c) => c.name === "enrollment_limit")) {
    db.exec(
      "ALTER TABLE courses ADD COLUMN enrollment_limit INTEGER DEFAULT NULL",
    );
  }
}

export default db;
