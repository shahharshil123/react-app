import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'data');
fs.mkdirSync(dir, { recursive: true });

const db = new Database(path.join(dir, 'app.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// NOTE: the Azure PAT is intentionally never stored.
db.exec(`
CREATE TABLE IF NOT EXISTS projects (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  type        TEXT NOT NULL CHECK (type IN ('new','existing')),
  repo_url    TEXT,
  summary     TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sources (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id  INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL,            -- upload | azure-repo | link
  name        TEXT NOT NULL,
  size        INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS tasks (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id   INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title        TEXT NOT NULL,
  details      TEXT,
  category     TEXT,
  priority     TEXT,
  estimate_hrs REAL,
  source       TEXT,
  done         INTEGER NOT NULL DEFAULT 0,
  planned_date TEXT,                    -- YYYY-MM-DD the user picked it for
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_tasks_project ON tasks(project_id);
`);

const cols = db.prepare('PRAGMA table_info(tasks)').all().map((c) => c.name);
if (!cols.includes('meta')) db.exec('ALTER TABLE tasks ADD COLUMN meta TEXT');

if (!cols.includes('kind')) db.exec("ALTER TABLE tasks ADD COLUMN kind TEXT NOT NULL DEFAULT 'task'");

if (!cols.includes('ado_id')) db.exec('ALTER TABLE tasks ADD COLUMN ado_id INTEGER');
if (!cols.includes('ado_state')) db.exec('ALTER TABLE tasks ADD COLUMN ado_state TEXT');

const scols = db.prepare('PRAGMA table_info(sources)').all().map((c) => c.name);
for (const [c, t] of [['skill', 'TEXT'], ['status', 'TEXT'], ['note', 'TEXT']]) if (!scols.includes(c)) db.exec(`ALTER TABLE sources ADD COLUMN ${c} ${t}`);

export default db;
