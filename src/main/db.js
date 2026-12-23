'use strict';
// SQLite storage via sql.js (WASM). No native compilation on any platform.
const fs = require('fs');
const path = require('path');

let SQL = null;
let db = null;
let dbFile = null;
let dataDir = null;
let persistTimer = null;
let dirty = false;
let closed = false;

const SCHEMA_VERSION = 4;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS libraries (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT DEFAULT '',
  color TEXT DEFAULT '#5b8def', position INTEGER DEFAULT 0, archived INTEGER DEFAULT 0,
  created_at TEXT, updated_at TEXT
);
CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY, library_id TEXT NOT NULL, parent_id TEXT,
  name TEXT NOT NULL, description TEXT DEFAULT '', position INTEGER DEFAULT 0,
  archived INTEGER DEFAULT 0, created_at TEXT, updated_at TEXT
);
CREATE TABLE IF NOT EXISTS topics (
  id TEXT PRIMARY KEY, library_id TEXT NOT NULL, category_id TEXT,
  name TEXT NOT NULL, description TEXT DEFAULT '', tags TEXT DEFAULT '',
  favorite INTEGER DEFAULT 0, position INTEGER DEFAULT 0, archived INTEGER DEFAULT 0,
  created_at TEXT, updated_at TEXT
);
CREATE TABLE IF NOT EXISTS lessons (
  id TEXT PRIMARY KEY, topic_id TEXT NOT NULL, library_id TEXT NOT NULL,
  title TEXT NOT NULL, description TEXT DEFAULT '', status TEXT DEFAULT 'not_started',
  content TEXT DEFAULT '', sections TEXT DEFAULT '{}', tags TEXT DEFAULT '',
  related TEXT DEFAULT '[]', understanding INTEGER DEFAULT 0,
  study_date TEXT, next_revision TEXT, interval_days INTEGER DEFAULT 0,
  revision_count INTEGER DEFAULT 0, position INTEGER DEFAULT 0, archived INTEGER DEFAULT 0,
  created_at TEXT, updated_at TEXT, opened_at TEXT
);
CREATE TABLE IF NOT EXISTS lesson_text (
  lesson_id TEXT PRIMARY KEY, title TEXT DEFAULT '', body TEXT DEFAULT ''
);
CREATE TABLE IF NOT EXISTS revisions (
  id TEXT PRIMARY KEY, lesson_id TEXT NOT NULL, due_at TEXT, completed_at TEXT,
  understanding INTEGER DEFAULT 0, note TEXT DEFAULT '', created_at TEXT
);
CREATE TABLE IF NOT EXISTS snippets (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, language TEXT DEFAULT 'plaintext',
  code TEXT DEFAULT '', description TEXT DEFAULT '', topic_id TEXT,
  tags TEXT DEFAULT '', favorite INTEGER DEFAULT 0,
  created_at TEXT, updated_at TEXT
);
CREATE TABLE IF NOT EXISTS captures (
  id TEXT PRIMARY KEY, kind TEXT DEFAULT 'note', title TEXT DEFAULT '',
  body TEXT DEFAULT '', created_at TEXT, processed INTEGER DEFAULT 0, linked_id TEXT
);
CREATE TABLE IF NOT EXISTS links (
  id TEXT PRIMARY KEY, from_type TEXT, from_id TEXT, to_type TEXT, to_id TEXT
);
CREATE TABLE IF NOT EXISTS activity (
  id TEXT PRIMARY KEY, ts TEXT, kind TEXT, label TEXT, entity_type TEXT, entity_id TEXT
);
CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS study_sessions (
  id TEXT PRIMARY KEY, label TEXT NOT NULL DEFAULT '',
  lesson_id TEXT, topic_id TEXT, library_id TEXT, context TEXT DEFAULT '',
  started_at TEXT, ended_at TEXT, seconds INTEGER DEFAULT 0,
  target_seconds INTEGER DEFAULT 0, paused_seconds INTEGER DEFAULT 0,
  day TEXT, created_at TEXT, manual INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_cat_lib ON categories(library_id, parent_id);
CREATE INDEX IF NOT EXISTS idx_topic_lib ON topics(library_id, category_id);
CREATE INDEX IF NOT EXISTS idx_lesson_topic ON lessons(topic_id);
CREATE INDEX IF NOT EXISTS idx_rev_lesson ON revisions(lesson_id);
`;

function nowIso() {
  return new Date().toISOString();
}

async function init(dir) {
  dataDir = dir;
  fs.mkdirSync(path.join(dataDir, 'attachments'), { recursive: true });
  fs.mkdirSync(path.join(dataDir, 'backups'), { recursive: true });
  dbFile = path.join(dataDir, 'devlibrary.sqlite');

  const initSqlJs = require('sql.js');
  SQL = await initSqlJs({
    locateFile: (f) => path.join(path.dirname(require.resolve('sql.js/dist/sql-wasm.js')), f),
  });

  let existing = null;
  if (fs.existsSync(dbFile)) {
    try {
      existing = fs.readFileSync(dbFile);
    } catch (e) {
      existing = null;
    }
  }
  if (existing && existing.length > 0) {
    try {
      db = new SQL.Database(new Uint8Array(existing));
      db.exec('SELECT count(*) FROM libraries');
    } catch (e) {
      // Corrupt file: keep it aside, start fresh, tell the user.
      const bad = dbFile + '.corrupt-' + Date.now();
      try { fs.copyFileSync(dbFile, bad); } catch (_) {}
      db = new SQL.Database();
      lastOpenError = 'The database file could not be read. A copy was kept at ' + bad;
    }
  } else {
    db = new SQL.Database();
  }
  // Safety net for an app update: keep a copy of the file as it was before this
  // version touches the schema, so an older database can always be restored.
  if (existing && existing.length > 0) {
    let fromVersion = 0;
    try {
      const r = db.exec('PRAGMA user_version');
      fromVersion = r.length ? Number(r[0].values[0][0]) || 0 : 0;
    } catch (e) { fromVersion = 0; }
    if (fromVersion < SCHEMA_VERSION) {
      try {
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        fs.copyFileSync(dbFile, path.join(dataDir, 'backups', 'pre-update-v' + fromVersion + '-' + stamp + '.sqlite'));
      } catch (e) { /* a copy we cannot write must not stop the app from opening */ }
    }
  }
  migrate();
  persistNow();
  return db;
}

let lastOpenError = null;
function getOpenError() { return lastOpenError; }

function migrate() {
  db.run('PRAGMA journal_mode = MEMORY');
  const v = (() => {
    try {
      const r = db.exec('PRAGMA user_version');
      return r.length ? Number(r[0].values[0][0]) || 0 : 0;
    } catch (e) { return 0; }
  })();
  db.run(SCHEMA);
  // 1.4.1: study sessions can be typed in by hand (time studied before the timer
  // existed). Adding a column keeps every existing session exactly as it was.
  // This only ever touches the timer's own table, never the notes tables.
  try {
    const cols = (() => {
      try {
        const r = db.exec('PRAGMA table_info(study_sessions)');
        return r.length ? r[0].values.map((row) => String(row[1])) : [];
      } catch (e) { return []; }
    })();
    if (cols.length && cols.indexOf('manual') === -1) {
      db.run('ALTER TABLE study_sessions ADD COLUMN manual INTEGER NOT NULL DEFAULT 0');
      dirty = true;
    }
  } catch (e) { /* an upgrade we cannot apply must not stop the app from opening */ }
  if (v < SCHEMA_VERSION) {
    db.run('PRAGMA user_version = ' + SCHEMA_VERSION);
    dirty = true;
  }
}

// ---------- query helpers ----------
function all(sql, params = []) {
  const st = db.prepare(sql);
  try {
    if (params && params.length) st.bind(params);
    const out = [];
    while (st.step()) out.push(st.getAsObject());
    return out;
  } finally {
    st.free();
  }
}
function one(sql, params = []) {
  const rows = all(sql, params);
  return rows.length ? rows[0] : null;
}
function run(sql, params = []) {
  db.run(sql, params);
  dirty = true;
  schedulePersist();
}
function exec(sql) {
  db.exec(sql);
  dirty = true;
  schedulePersist();
}

// ---------- persistence ----------
function schedulePersist() {
  if (closed) return;
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    persistNow();
  }, 250);
}

function persistNow() {
  if (!db || !dbFile) return;
  try {
    const data = db.export();
    const tmp = dbFile + '.tmp';
    const fd = fs.openSync(tmp, 'w');
    fs.writeSync(fd, Buffer.from(data));
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fs.renameSync(tmp, dbFile);
    dirty = false;
  } catch (e) {
    lastOpenError = 'Could not save the database: ' + e.message;
  }
}

function flush() {
  if (persistTimer) { clearTimeout(persistTimer); persistTimer = null; }
  persistNow();
}

function close() {
  flush();
  closed = true;
  try { db && db.close(); } catch (e) {}
  db = null;
}

// Replace the whole database (restore path).
function replaceWithBuffer(buf) {
  const test = new SQL.Database(new Uint8Array(buf));
  test.exec('SELECT count(*) FROM libraries');
  test.close();
  flush();
  if (db) { try { db.close(); } catch (e) {} }
  db = new SQL.Database(new Uint8Array(buf));
  migrate();
  persistNow();
}

function info() {
  let size = 0;
  try { size = fs.statSync(dbFile).size; } catch (e) {}
  return { path: dbFile, dataDir, size, schema: SCHEMA_VERSION, dirty, error: lastOpenError };
}

module.exports = {
  init, all, one, run, exec, flush, close, persistNow, schedulePersist,
  replaceWithBuffer, info, nowIso, getOpenError,
  get dataDir() { return dataDir; },
  get dbFile() { return dbFile; },
  get db() { return db; },
};
