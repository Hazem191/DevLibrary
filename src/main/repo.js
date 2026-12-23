'use strict';
// Domain / application layer. All knowledge-base logic lives here, independent of the UI.
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const db = require('./db');

const uid = () => crypto.randomUUID();
const now = () => new Date().toISOString();

const STATUSES = ['not_started', 'in_progress', 'understood', 'practiced', 'mastered', 'needs_revision'];
const STATUS_LABEL = {
  not_started: 'Not Started',
  in_progress: 'In Progress',
  understood: 'Understood',
  practiced: 'Practiced',
  mastered: 'Mastered',
  needs_revision: 'Needs Revision',
};

const DEFAULT_SETTINGS = {
  theme: 'dark',
  editorFontSize: 16,
  editorWidth: 'comfortable',
  autosaveMs: 700,
  revisionIntervals: '1,3,7,16,35',
  defaultTemplate: 'standard',
  exportDefaults: JSON.stringify({
    template: 'standard',
    paper: 'A4',
    fontSize: 10.5,
    lineHeight: 1.55,
    margin: 18,
    includeToc: true,
    includeMeta: true,
    pageNumbers: true,
    headerFooter: true,
    accent: '#2f6feb',
    font: 'serif',
  }),
  sidebarWidth: 288,
  rightPanel: 1,
  sidebarCollapsed: 0,
  lastExportDir: '',
  recentScope: 'all',
};

function act(kind, label, entityType, entityId) {
  db.run('INSERT INTO activity (id, ts, kind, label, entity_type, entity_id) VALUES (?,?,?,?,?,?)',
    [uid(), now(), kind, label || '', entityType || '', entityId || '']);
  // keep the log bounded
  db.run('DELETE FROM activity WHERE id IN (SELECT id FROM activity ORDER BY ts DESC LIMIT -1 OFFSET 400)');
}

// ---------- settings ----------
function getSettings() {
  const rows = db.all('SELECT k, v FROM settings');
  const out = { ...DEFAULT_SETTINGS };
  for (const r of rows) out[r.k] = r.v;
  return out;
}
function setSetting(k, v) {
  db.run('INSERT INTO settings (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', [k, String(v)]);
}
function setSettings(obj) {
  for (const [k, v] of Object.entries(obj || {})) setSetting(k, v);
  return getSettings();
}
function revisionIntervals() {
  const raw = getSettings().revisionIntervals || '1,3,7,16,35';
  const arr = raw.split(',').map((s) => parseInt(s.trim(), 10)).filter((n) => Number.isFinite(n) && n > 0);
  return arr.length ? arr : [1, 3, 7, 16, 35];
}

// ---------- text helpers ----------
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", mdash: '—', ndash: '–', hellip: '…', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”' };
function decodeEntities(s) {
  return String(s || '').replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (m, g) => {
    if (g[0] === '#') {
      const code = g[1] === 'x' || g[1] === 'X' ? parseInt(g.slice(2), 16) : parseInt(g.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[g] !== undefined ? ENTITIES[g] : m;
  });
}
function htmlToText(html) {
  return decodeEntities(
    String(html || '')
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<\/(p|div|li|h[1-6]|tr|pre|blockquote)>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(td|th)>/gi, ' | ')
      .replace(/<[^>]+>/g, ' ')
  ).replace(/[ \t\u00a0]+/g, ' ').replace(/\n{2,}/g, '\n').trim();
}

function sectionsToText(sections) {
  if (!sections) return '';
  try {
    const s = typeof sections === 'string' ? JSON.parse(sections) : sections;
    return Object.values(s || {}).map((v) => htmlToText(v)).filter(Boolean).join('\n');
  } catch (e) { return ''; }
}

// ---------- libraries ----------
function listLibraries(includeArchived = false) {
  return db.all('SELECT * FROM libraries ' + (includeArchived ? '' : 'WHERE archived=0') + ' ORDER BY position, created_at');
}
function createLibrary({ name, description = '', color = '#5b8def' }) {
  const id = uid();
  const pos = (db.one('SELECT COALESCE(MAX(position),0)+1 AS p FROM libraries') || { p: 1 }).p;
  const t = now();
  db.run('INSERT INTO libraries (id,name,description,color,position,archived,created_at,updated_at) VALUES (?,?,?,?,?,0,?,?)',
    [id, name || 'Untitled library', description, color, pos, t, t]);
  act('create', 'Library created: ' + (name || 'Untitled library'), 'library', id);
  return db.one('SELECT * FROM libraries WHERE id=?', [id]);
}
function updateLibrary(id, patch) {
  const cur = db.one('SELECT * FROM libraries WHERE id=?', [id]);
  if (!cur) return null;
  db.run('UPDATE libraries SET name=?, description=?, color=?, archived=?, updated_at=? WHERE id=?',
    [patch.name ?? cur.name, patch.description ?? cur.description, patch.color ?? cur.color,
      patch.archived ?? cur.archived, now(), id]);
  return db.one('SELECT * FROM libraries WHERE id=?', [id]);
}
function deleteLibrary(id) {
  const lib = db.one('SELECT * FROM libraries WHERE id=?', [id]);
  if (!lib) return { ok: false };
  const lessonIds = db.all('SELECT id FROM lessons WHERE library_id=?', [id]).map((r) => r.id);
  for (const lid of lessonIds) {
    db.run('DELETE FROM revisions WHERE lesson_id=?', [lid]);
    db.run('DELETE FROM lesson_text WHERE lesson_id=?', [lid]);
  }
  db.run('DELETE FROM lessons WHERE library_id=?', [id]);
  db.run('DELETE FROM topics WHERE library_id=?', [id]);
  db.run('DELETE FROM categories WHERE library_id=?', [id]);
  db.run('DELETE FROM libraries WHERE id=?', [id]);
  act('delete', 'Library deleted: ' + lib.name, 'library', id);
  return { ok: true };
}

// ---------- categories ----------
function createCategory({ libraryId, parentId = null, name, description = '' }) {
  const id = uid();
  const pos = (db.one('SELECT COALESCE(MAX(position),0)+1 AS p FROM categories WHERE library_id=?', [libraryId]) || { p: 1 }).p;
  const t = now();
  db.run('INSERT INTO categories (id,library_id,parent_id,name,description,position,archived,created_at,updated_at) VALUES (?,?,?,?,?,?,0,?,?)',
    [id, libraryId, parentId, name || 'New category', description, pos, t, t]);
  act('create', 'Category created: ' + (name || 'New category'), 'category', id);
  return db.one('SELECT * FROM categories WHERE id=?', [id]);
}
function updateCategory(id, patch) {
  const cur = db.one('SELECT * FROM categories WHERE id=?', [id]);
  if (!cur) return null;
  db.run('UPDATE categories SET name=?, description=?, archived=? WHERE id=?',
    [patch.name ?? cur.name, patch.description ?? cur.description, patch.archived ?? cur.archived, id]);
  return db.one('SELECT * FROM categories WHERE id=?', [id]);
}
function deleteCategory(id) {
  const cat = db.one('SELECT * FROM categories WHERE id=?', [id]);
  if (!cat) return { ok: false };
  // children categories, their topics and lessons are removed too
  const stack = [id];
  const cats = [];
  while (stack.length) {
    const cur = stack.pop();
    cats.push(cur);
    for (const c of db.all('SELECT id FROM categories WHERE parent_id=?', [cur])) stack.push(c.id);
  }
  for (const c of cats) {
    for (const t of db.all('SELECT id FROM topics WHERE category_id=?', [c])) deleteTopic(t.id);
    db.run('DELETE FROM categories WHERE id=?', [c]);
  }
  act('delete', 'Category deleted: ' + cat.name, 'category', id);
  return { ok: true };
}
function moveCategory(id, { libraryId, parentId = null, position }) {
  const cur = db.one('SELECT * FROM categories WHERE id=?', [id]);
  if (!cur) return null;
  db.run('UPDATE categories SET library_id=?, parent_id=?, position=? WHERE id=?',
    [libraryId || cur.library_id, parentId, position ?? cur.position, id]);
  // keep topics' library_id in sync when moving between libraries
  if (libraryId && libraryId !== cur.library_id) {
    db.run('UPDATE topics SET library_id=? WHERE category_id=?', [libraryId, id]);
    db.run('UPDATE lessons SET library_id=? WHERE topic_id IN (SELECT id FROM topics WHERE category_id=?)', [libraryId, id]);
  }
  return db.one('SELECT * FROM categories WHERE id=?', [id]);
}

// ---------- topics ----------
function createTopic({ libraryId, categoryId = null, name, description = '', tags = '' }) {
  const id = uid();
  const pos = (db.one('SELECT COALESCE(MAX(position),0)+1 AS p FROM topics WHERE library_id=?', [libraryId]) || { p: 1 }).p;
  const t = now();
  db.run('INSERT INTO topics (id,library_id,category_id,name,description,tags,favorite,position,archived,created_at,updated_at) VALUES (?,?,?,?,?,?,0,?,0,?,?)',
    [id, libraryId, categoryId, name || 'New topic', description, tags, pos, t, t]);
  act('create', 'Topic created: ' + (name || 'New topic'), 'topic', id);
  return db.one('SELECT * FROM topics WHERE id=?', [id]);
}
function updateTopic(id, patch) {
  const cur = db.one('SELECT * FROM topics WHERE id=?', [id]);
  if (!cur) return null;
  db.run('UPDATE topics SET name=?, description=?, tags=?, favorite=?, archived=? WHERE id=?',
    [patch.name ?? cur.name, patch.description ?? cur.description, patch.tags ?? cur.tags,
      patch.favorite ?? cur.favorite, patch.archived ?? cur.archived, id]);
  return db.one('SELECT * FROM topics WHERE id=?', [id]);
}
function moveTopic(id, { libraryId, categoryId = null, position }) {
  const cur = db.one('SELECT * FROM topics WHERE id=?', [id]);
  if (!cur) return null;
  const lib = libraryId || cur.library_id;
  db.run('UPDATE topics SET library_id=?, category_id=?, position=? WHERE id=?',
    [lib, categoryId, position ?? cur.position, id]);
  db.run('UPDATE lessons SET library_id=? WHERE topic_id=?', [lib, id]);
  return db.one('SELECT * FROM topics WHERE id=?', [id]);
}
function deleteTopic(id) {
  const t = db.one('SELECT * FROM topics WHERE id=?', [id]);
  if (!t) return { ok: false };
  for (const l of db.all('SELECT id FROM lessons WHERE topic_id=?', [id])) {
    db.run('DELETE FROM revisions WHERE lesson_id=?', [l.id]);
    db.run('DELETE FROM lesson_text WHERE lesson_id=?', [l.id]);
  }
  db.run('DELETE FROM lessons WHERE topic_id=?', [id]);
  db.run('DELETE FROM topics WHERE id=?', [id]);
  db.run('UPDATE snippets SET topic_id=NULL WHERE topic_id=?', [id]);
  act('delete', 'Topic deleted: ' + t.name, 'topic', id);
  return { ok: true };
}
function duplicateTopic(id) {
  const t = db.one('SELECT * FROM topics WHERE id=?', [id]);
  if (!t) return null;
  const nid = uid();
  const pos = (db.one('SELECT COALESCE(MAX(position),0)+1 AS p FROM topics WHERE library_id=?', [t.library_id]) || { p: 1 }).p;
  const ts = now();
  db.run('INSERT INTO topics (id,library_id,category_id,name,description,tags,favorite,position,archived,created_at,updated_at) VALUES (?,?,?,?,?,?,0,?,0,?,?)',
    [nid, t.library_id, t.category_id, t.name + ' (copy)', t.description, t.tags, pos, ts, ts]);
  for (const l of db.all('SELECT * FROM lessons WHERE topic_id=? AND archived=0 ORDER BY position', [id])) {
    const row = { ...l, id: uid(), topic_id: nid, title: l.title, position: l.position };
    db.run(`INSERT INTO lessons (id,topic_id,library_id,title,description,status,content,sections,tags,related,understanding,study_date,next_revision,interval_days,revision_count,position,archived,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,?,?)`,
      [row.id, nid, l.library_id, l.title, l.description, l.status, l.content, l.sections, l.tags, l.related,
        l.understanding, l.study_date, null, l.interval_days, 0, l.position, ts, ts]);
    indexLesson(row.id);
  }
  act('duplicate', 'Topic duplicated: ' + t.name, 'topic', nid);
  return db.one('SELECT * FROM topics WHERE id=?', [nid]);
}

// ---------- lessons ----------
function indexLesson(id) {
  const l = db.one('SELECT * FROM lessons WHERE id=?', [id]);
  if (!l) return;
  const body = htmlToText(l.content) + '\n' + sectionsToText(l.sections) + '\n' + htmlToText(l.description);
  db.run('INSERT INTO lesson_text (lesson_id,title,body) VALUES (?,?,?) ON CONFLICT(lesson_id) DO UPDATE SET title=excluded.title, body=excluded.body',
    [id, l.title, body]);
}
function listLessons(topicId) {
  return db.all('SELECT id,topic_id,title,status,understanding,position,updated_at,next_revision,tags FROM lessons WHERE topic_id=? AND archived=0 ORDER BY position, created_at', [topicId]);
}
function getLesson(id) {
  const l = db.one('SELECT * FROM lessons WHERE id=?', [id]);
  if (!l) return null;
  l.sections = safeJson(l.sections, {});
  l.related = safeJson(l.related, []);
  const topic = db.one('SELECT * FROM topics WHERE id=?', [l.topic_id]);
  const lib = db.one('SELECT * FROM libraries WHERE id=?', [l.library_id]);
  l.breadcrumb = buildBreadcrumb(l);
  l.topicName = topic ? topic.name : '';
  l.libraryName = lib ? lib.name : '';
  l.revisions = db.all('SELECT * FROM revisions WHERE lesson_id=? ORDER BY created_at DESC', [id]);
  return l;
}
function safeJson(v, dflt) {
  if (v == null || v === '') return dflt;
  if (typeof v === 'object') return v;
  try { return JSON.parse(v); } catch (e) { return dflt; }
}
function createLesson({ topicId, title, template = 'blank' }) {
  const t = db.one('SELECT * FROM topics WHERE id=?', [topicId]);
  if (!t) return null;
  const id = uid();
  const pos = (db.one('SELECT COALESCE(MAX(position),0)+1 AS p FROM lessons WHERE topic_id=?', [topicId]) || { p: 1 }).p;
  const ts = now();
  const sections = {};
  db.run(`INSERT INTO lessons (id,topic_id,library_id,title,description,status,content,sections,tags,related,understanding,position,archived,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,0,?,?)`,
    [id, topicId, t.library_id, title || 'Untitled lesson', '', 'not_started', '', JSON.stringify(sections), '', '[]', 0, pos, ts, ts]);
  indexLesson(id);
  act('create', 'Lesson created: ' + (title || 'Untitled lesson'), 'lesson', id);
  return getLesson(id);
}
function updateLesson(id, patch) {
  const cur = db.one('SELECT * FROM lessons WHERE id=?', [id]);
  if (!cur) return null;
  const sections = patch.sections !== undefined ? JSON.stringify(patch.sections) : cur.sections;
  const related = patch.related !== undefined ? JSON.stringify(patch.related) : cur.related;
  db.run(`UPDATE lessons SET title=?, description=?, status=?, content=?, sections=?, tags=?, related=?,
      understanding=?, study_date=?, next_revision=?, interval_days=?, updated_at=? WHERE id=?`,
    [patch.title ?? cur.title, patch.description ?? cur.description, patch.status ?? cur.status,
      patch.content ?? cur.content, sections, patch.tags ?? cur.tags, related,
      patch.understanding ?? cur.understanding, patch.study_date ?? cur.study_date,
      patch.next_revision !== undefined ? patch.next_revision : cur.next_revision,
      patch.interval_days ?? cur.interval_days, now(), id]);
  indexLesson(id);
  return { id, updated_at: now() };
}
function setLessonStatus(id, status) {
  if (!STATUSES.includes(status)) return null;
  const cur = db.one('SELECT * FROM lessons WHERE id=?', [id]);
  if (!cur) return null;
  const patch = { status };
  // Scheduling only ever follows an explicit status change by the user. Never auto-master.
  if (status === 'mastered' || status === 'needs_revision') {
    const intervals = revisionIntervals();
    const days = intervals[Math.min(cur.revision_count || 0, intervals.length - 1)];
    patch.next_revision = addDays(days);
  }
  db.run('UPDATE lessons SET status=?, next_revision=?, updated_at=? WHERE id=?',
    [status, patch.next_revision ?? cur.next_revision, now(), id]);
  act('status', 'Lesson marked ' + STATUS_LABEL[status] + ': ' + cur.title, 'lesson', id);
  return db.one('SELECT * FROM lessons WHERE id=?', [id]);
}
function addDays(n, from) {
  const d = from ? new Date(from) : new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString();
}
function deleteLesson(id) {
  const l = db.one('SELECT * FROM lessons WHERE id=?', [id]);
  if (!l) return { ok: false };
  db.run('DELETE FROM revisions WHERE lesson_id=?', [id]);
  db.run('DELETE FROM lesson_text WHERE lesson_id=?', [id]);
  db.run('DELETE FROM lessons WHERE id=?', [id]);
  act('delete', 'Lesson deleted: ' + l.title, 'lesson', id);
  return { ok: true };
}
function duplicateLesson(id) {
  const l = db.one('SELECT * FROM lessons WHERE id=?', [id]);
  if (!l) return null;
  const nid = uid();
  const pos = (db.one('SELECT COALESCE(MAX(position),0)+1 AS p FROM lessons WHERE topic_id=?', [l.topic_id]) || { p: 1 }).p;
  const ts = now();
  db.run(`INSERT INTO lessons (id,topic_id,library_id,title,description,status,content,sections,tags,related,understanding,position,archived,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,0,?,?)`,
    [nid, l.topic_id, l.library_id, l.title + ' (copy)', l.description, l.status, l.content, l.sections, l.tags, l.related, l.understanding, pos, ts, ts]);
  indexLesson(nid);
  act('duplicate', 'Lesson duplicated: ' + l.title, 'lesson', nid);
  return getLesson(nid);
}
function moveLesson(id, { topicId, position }) {
  const cur = db.one('SELECT * FROM lessons WHERE id=?', [id]);
  if (!cur) return null;
  let libId = cur.library_id;
  if (topicId && topicId !== cur.topic_id) {
    const t = db.one('SELECT * FROM topics WHERE id=?', [topicId]);
    if (t) libId = t.library_id;
  }
  db.run('UPDATE lessons SET topic_id=?, library_id=?, position=? WHERE id=?',
    [topicId || cur.topic_id, libId, position ?? cur.position, id]);
  return db.one('SELECT * FROM lessons WHERE id=?', [id]);
}
function touchLesson(id) {
  db.run('UPDATE lessons SET opened_at=? WHERE id=?', [now(), id]);
}

// ---------- breadcrumbs & tree ----------
function buildBreadcrumb(lessonOrTopic) {
  const out = [];
  const libId = lessonOrTopic.library_id;
  const lib = libId ? db.one('SELECT * FROM libraries WHERE id=?', [libId]) : null;
  if (lib) out.push({ type: 'library', id: lib.id, name: lib.name });
  let catId = lessonOrTopic.category_id || null;
  if (lessonOrTopic.topic_id) {
    const t = db.one('SELECT * FROM topics WHERE id=?', [lessonOrTopic.topic_id]);
    catId = t ? t.category_id : catId;
  }
  const chain = [];
  let guard = 0;
  while (catId && guard++ < 50) {
    const c = db.one('SELECT * FROM categories WHERE id=?', [catId]);
    if (!c) break;
    chain.unshift({ type: 'category', id: c.id, name: c.name });
    catId = c.parent_id;
  }
  out.push(...chain);
  if (lessonOrTopic.topic_id) {
    const t = db.one('SELECT * FROM topics WHERE id=?', [lessonOrTopic.topic_id]);
    if (t) out.push({ type: 'topic', id: t.id, name: t.name });
  }
  return out;
}

function tree() {
  const libs = listLibraries(true);
  const cats = db.all('SELECT * FROM categories ORDER BY position, created_at');
  const topics = db.all('SELECT * FROM topics ORDER BY position, created_at');
  const lessons = db.all('SELECT id,topic_id,title,status,position,updated_at,next_revision FROM lessons WHERE archived=0 ORDER BY position, created_at');
  const byLib = new Map();
  for (const l of libs) byLib.set(l.id, { ...l, categories: [], topics: [], count: 0 });
  const catMap = new Map();
  for (const c of cats) {
    const node = { ...c, children: [], topics: [] };
    catMap.set(c.id, node);
    const lib = byLib.get(c.library_id);
    if (!lib) continue;
    if (c.parent_id && catMap.has(c.parent_id)) catMap.get(c.parent_id).children.push(node);
    else lib.categories.push(node);
  }
  const lessonMap = new Map();
  for (const les of lessons) {
    if (!lessonMap.has(les.topic_id)) lessonMap.set(les.topic_id, []);
    lessonMap.get(les.topic_id).push(les);
  }
  for (const t of topics) {
    const node = { ...t, lessons: lessonMap.get(t.id) || [] };
    const lib = byLib.get(t.library_id);
    if (!lib) continue;
    if (t.category_id && catMap.has(t.category_id)) catMap.get(t.category_id).topics.push(node);
    else lib.topics.push(node);
  }
  for (const lib of byLib.values()) {
    const count = (nodes) => nodes.reduce((a, t) => a + (t.lessons ? t.lessons.length : 0) + (t.topics ? count(t.topics) : 0) + (t.children ? count(t.children) : 0), 0);
    lib.count = count(lib.topics) + count(lib.categories);
  }
  return [...byLib.values()];
}

// ---------- stats ----------
function stats() {
  const c = (sql) => (db.one(sql) || {}).n || 0;
  const totalLibraries = c('SELECT COUNT(*) n FROM libraries WHERE archived=0');
  const totalCategories = c('SELECT COUNT(*) n FROM categories WHERE archived=0');
  const totalTopics = c('SELECT COUNT(*) n FROM topics WHERE archived=0');
  const totalLessons = c('SELECT COUNT(*) n FROM lessons WHERE archived=0');
  const byStatus = {};
  for (const s of STATUSES) byStatus[s] = 0;
  for (const r of db.all('SELECT status, COUNT(*) n FROM lessons WHERE archived=0 GROUP BY status')) byStatus[r.status] = r.n;
  const today = new Date().toISOString().slice(0, 10);
  const due = db.all("SELECT id,title,next_revision FROM lessons WHERE archived=0 AND next_revision IS NOT NULL AND substr(next_revision,1,10) <= ?", [today]);
  const totalSnippets = c('SELECT COUNT(*) n FROM snippets');
  const totalCaptures = c('SELECT COUNT(*) n FROM captures WHERE processed=0');
  const perLibrary = db.all(`SELECT l.id, l.name, l.color,
      (SELECT COUNT(*) FROM lessons le WHERE le.library_id=l.id AND le.archived=0) lessons,
      (SELECT COUNT(*) FROM lessons le WHERE le.library_id=l.id AND le.archived=0 AND le.status IN ('mastered','practiced')) done,
      (SELECT COUNT(*) FROM topics t WHERE t.library_id=l.id AND t.archived=0) topics,
      (SELECT COUNT(*) FROM categories c2 WHERE c2.library_id=l.id AND c2.archived=0) categories
    FROM libraries l WHERE l.archived=0 ORDER BY l.position`);
  const perStatusByCategory = db.all(`SELECT c.id, c.name, l.name libName,
      COUNT(le.id) total,
      SUM(CASE WHEN le.status IN ('mastered','practiced') THEN 1 ELSE 0 END) done
    FROM categories c JOIN libraries l ON l.id=c.library_id
    LEFT JOIN topics t ON t.category_id=c.id LEFT JOIN lessons le ON le.topic_id=t.id AND le.archived=0
    GROUP BY c.id ORDER BY total DESC LIMIT 12`);
  const recent = db.all('SELECT * FROM activity ORDER BY ts DESC LIMIT 12');
  const favorites = db.all('SELECT * FROM topics WHERE favorite=1 AND archived=0 ORDER BY updated_at DESC LIMIT 8');
  const recentLessons = db.all('SELECT id,title,opened_at,updated_at,status FROM lessons WHERE opened_at IS NOT NULL AND archived=0 ORDER BY opened_at DESC LIMIT 8');
  return {
    totalLibraries, totalCategories, totalTopics, totalLessons, totalSnippets, totalCaptures,
    byStatus, dueCount: due.length, due: due.slice(0, 10), perLibrary, perStatusByCategory,
    recent, favorites, recentLessons,
  };
}

// ---------- search ----------
function search(query, limit = 60) {
  const q = String(query || '').trim();
  if (!q) return { query: q, results: [] };
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
  const results = [];

  const scoreText = (title, body, tags) => {
    const T = (title || '').toLowerCase();
    const B = (body || '').toLowerCase();
    const G = (tags || '').toLowerCase();
    let score = 0;
    for (const term of terms) {
      let hit = 0;
      if (T.includes(term)) { score += 12; hit++; }
      if (G.includes(term)) { score += 6; hit++; }
      const occ = B.split(term).length - 1;
      if (occ > 0) { score += 3 + Math.min(occ, 8); hit++; }
      if (!hit) return 0;
    }
    if (T === q.toLowerCase()) score += 25;
    return score;
  };
  const snippetFor = (body, title) => {
    const B = body || '';
    const lower = B.toLowerCase();
    let idx = -1;
    for (const term of terms) {
      const i = lower.indexOf(term);
      if (i >= 0 && (idx < 0 || i < idx)) idx = i;
    }
    if (idx < 0) return (B.slice(0, 160) + (B.length > 160 ? '…' : '')).trim();
    const start = Math.max(0, idx - 70);
    const end = Math.min(B.length, idx + 130);
    return (start > 0 ? '…' : '') + B.slice(start, end).replace(/\s+/g, ' ').trim() + (end < B.length ? '…' : '');
  };

  // lessons (index table joined for titles and paths)
  const lessonRows = db.all(`SELECT le.id, le.title, le.tags, le.status, le.topic_id, le.updated_at,
      lt.body, t.name topicName, t.category_id, l.name libName
    FROM lessons le JOIN lesson_text lt ON lt.lesson_id=le.id
    JOIN topics t ON t.id=le.topic_id JOIN libraries l ON l.id=le.library_id
    WHERE le.archived=0`);
  for (const r of lessonRows) {
    const s = scoreText(r.title, r.body, r.tags);
    if (s > 0) {
      const crumb = buildBreadcrumb({ library_id: null, topic_id: r.topic_id }).map((c) => c.name).join(' › ');
      results.push({ type: 'lesson', id: r.id, title: r.title, path: crumb, snippet: snippetFor(r.body, r.title), score: s, status: r.status, topicId: r.topic_id });
    }
  }
  // topics
  for (const t of db.all('SELECT t.*, l.name libName FROM topics t JOIN libraries l ON l.id=t.library_id WHERE t.archived=0')) {
    const s = scoreText(t.name, (t.description || '') + ' ' + (t.tags || ''), t.tags);
    if (s > 0) {
      const crumb = buildBreadcrumb({ library_id: t.library_id, topic_id: t.id, category_id: t.category_id }).map((c) => c.name).join(' › ');
      results.push({ type: 'topic', id: t.id, title: t.name, path: crumb, snippet: snippetFor(t.description || '', t.name), score: s });
    }
  }
  // snippets
  for (const sn of db.all('SELECT * FROM snippets')) {
    const s = scoreText(sn.title, (sn.code || '') + ' ' + (sn.description || ''), sn.tags);
    if (s > 0) results.push({ type: 'snippet', id: sn.id, title: sn.title, path: 'Code Snippets' + (sn.language ? ' › ' + sn.language : ''), snippet: snippetFor(sn.description || sn.code, sn.title), score: s });
  }
  // quick captures
  for (const cp of db.all('SELECT * FROM captures')) {
    const s = scoreText(cp.title, cp.body, '');
    if (s > 0) results.push({ type: 'capture', id: cp.id, title: cp.title || 'Quick capture', path: 'Quick Capture', snippet: snippetFor(cp.body, cp.title), score: s });
  }
  // libraries & categories by name
  for (const l of db.all('SELECT * FROM libraries WHERE archived=0')) {
    const s = scoreText(l.name, l.description || '', '');
    if (s > 0) results.push({ type: 'library', id: l.id, title: l.name, path: 'Library', snippet: snippetFor(l.description || '', l.name), score: s });
  }
  for (const c of db.all('SELECT * FROM categories WHERE archived=0')) {
    const s = scoreText(c.name, c.description || '', '');
    if (s > 0) results.push({ type: 'category', id: c.id, title: c.name, path: 'Category', snippet: snippetFor(c.description || '', c.name), score: s });
  }
  results.sort((a, b) => b.score - a.score);
  return { query: q, results: results.slice(0, limit), total: results.length };
}

// ---------- snippets ----------
function listSnippets() {
  return db.all(`SELECT s.*, t.name topicName FROM snippets s LEFT JOIN topics t ON t.id=s.topic_id ORDER BY s.favorite DESC, s.updated_at DESC`);
}
function saveSnippet(payload) {
  if (payload.id) {
    const cur = db.one('SELECT * FROM snippets WHERE id=?', [payload.id]);
    if (!cur) return null;
    db.run('UPDATE snippets SET title=?, language=?, code=?, description=?, topic_id=?, tags=?, favorite=?, updated_at=? WHERE id=?',
      [payload.title ?? cur.title, payload.language ?? cur.language, payload.code ?? cur.code,
        payload.description ?? cur.description, payload.topic_id ?? cur.topic_id, payload.tags ?? cur.tags,
        payload.favorite ?? cur.favorite, now(), payload.id]);
    act('update', 'Snippet updated: ' + (payload.title || cur.title), 'snippet', payload.id);
    return db.one('SELECT * FROM snippets WHERE id=?', [payload.id]);
  }
  const id = uid();
  const ts = now();
  db.run('INSERT INTO snippets (id,title,language,code,description,topic_id,tags,favorite,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
    [id, payload.title || 'Untitled snippet', payload.language || 'plaintext', payload.code || '',
      payload.description || '', payload.topic_id || null, payload.tags || '', payload.favorite || 0, ts, ts]);
  act('create', 'Snippet created: ' + (payload.title || 'Untitled snippet'), 'snippet', id);
  return db.one('SELECT * FROM snippets WHERE id=?', [id]);
}
function deleteSnippet(id) {
  const s = db.one('SELECT * FROM snippets WHERE id=?', [id]);
  db.run('DELETE FROM snippets WHERE id=?', [id]);
  if (s) act('delete', 'Snippet deleted: ' + s.title, 'snippet', id);
  return { ok: true };
}

// ---------- revisions ----------
function revisionOverview() {
  const today = new Date().toISOString().slice(0, 10);
  const rows = db.all(`SELECT le.id, le.title, le.status, le.next_revision, le.interval_days, le.revision_count,
      le.understanding, t.name topicName, l.name libName
    FROM lessons le JOIN topics t ON t.id=le.topic_id JOIN libraries l ON l.id=le.library_id
    WHERE le.archived=0 AND le.next_revision IS NOT NULL
    ORDER BY le.next_revision ASC`);
  const overdue = [], dueToday = [], upcoming = [];
  for (const r of rows) {
    const d = (r.next_revision || '').slice(0, 10);
    if (!d) continue;
    const days = Math.round((new Date(d + 'T00:00:00') - new Date(today + 'T00:00:00')) / 86400000);
    const item = { ...r, days };
    if (days < 0) overdue.push(item);
    else if (days === 0) dueToday.push(item);
    else upcoming.push(item);
  }
  const history = db.all(`SELECT r.*, le.title lessonTitle FROM revisions r JOIN lessons le ON le.id=r.lesson_id
    WHERE r.completed_at IS NOT NULL ORDER BY r.completed_at DESC LIMIT 40`);
  return { overdue, dueToday, upcoming: upcoming.slice(0, 40), history, intervals: revisionIntervals() };
}
function completeRevision(lessonId, { understanding = 0, note = '' }) {
  const l = db.one('SELECT * FROM lessons WHERE id=?', [lessonId]);
  if (!l) return null;
  const intervals = revisionIntervals();
  const count = (l.revision_count || 0) + 1;
  const days = intervals[Math.min(count - 1, intervals.length - 1)];
  const ts = now();
  db.run('INSERT INTO revisions (id,lesson_id,due_at,completed_at,understanding,note,created_at) VALUES (?,?,?,?,?,?,?)',
    [uid(), lessonId, l.next_revision || null, ts, understanding, note, ts]);
  db.run('UPDATE lessons SET revision_count=?, interval_days=?, next_revision=?, understanding=?, updated_at=? WHERE id=?',
    [count, days, addDays(days), understanding || l.understanding, ts, lessonId]);
  act('revise', 'Revision completed: ' + l.title, 'lesson', lessonId);
  return db.one('SELECT * FROM lessons WHERE id=?', [lessonId]);
}
function scheduleRevision(lessonId, dateStr) {
  db.run('UPDATE lessons SET next_revision=?, updated_at=? WHERE id=?', [dateStr || null, now(), lessonId]);
  return db.one('SELECT * FROM lessons WHERE id=?', [lessonId]);
}

// ---------- study timer ----------
function dayKey(iso) {
  const d = iso ? new Date(iso) : new Date();
  const p2 = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
}
function createStudySession(payload) {
  const id = uid();
  const ts = now();
  const seconds = Math.max(0, Math.round(Number(payload.seconds) || 0));
  const endedAt = payload.endedAt || ts;
  const row = {
    id,
    label: (payload.label || '').trim() || 'جلسة دراسة',
    lesson_id: payload.lessonId || null,
    topic_id: payload.topicId || null,
    library_id: payload.libraryId || null,
    context: payload.context || '',
    started_at: payload.startedAt || ts,
    ended_at: endedAt,
    seconds,
    target_seconds: Math.max(0, Math.round(Number(payload.targetSeconds) || 0)),
    paused_seconds: Math.max(0, Math.round(Number(payload.pausedSeconds) || 0)),
    day: payload.day || dayKey(endedAt),
    created_at: ts,
    manual: payload.manual ? 1 : 0,
  };
  db.run(`INSERT INTO study_sessions (id,label,lesson_id,topic_id,library_id,context,started_at,ended_at,seconds,target_seconds,paused_seconds,day,created_at,manual)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [row.id, row.label, row.lesson_id, row.topic_id, row.library_id, row.context, row.started_at, row.ended_at,
      row.seconds, row.target_seconds, row.paused_seconds, row.day, row.created_at, row.manual]);
  act('study', 'Study session: ' + row.label, 'study', id);
  return row;
}
// Everything the "add a session by hand" form can offer as a stage: the stages he
// has already logged, and every lesson in his notes, so time studied before the
// timer existed can be attached to the thing he actually studied.
function studyStageOptions() {
  const used = db.all(`SELECT label, context, COUNT(*) AS n, MAX(ended_at) AS last
    FROM study_sessions WHERE label <> '' GROUP BY label, context ORDER BY last DESC`);
  const lessons = db.all(`SELECT l.id AS lesson_id, l.title AS label, t.id AS topic_id, t.name AS topic,
      lib.id AS library_id, lib.name AS library
    FROM lessons l JOIN topics t ON t.id = l.topic_id JOIN libraries lib ON lib.id = l.library_id
    ORDER BY lib.position, t.position, l.position`);
  return { used, lessons };
}
function listStudySessions({ limit = 200 } = {}) {
  return db.all('SELECT * FROM study_sessions ORDER BY ended_at DESC LIMIT ?', [Math.max(1, Math.min(2000, limit))]);
}
function deleteStudySession(id) {
  const row = db.one('SELECT * FROM study_sessions WHERE id=?', [id]);
  db.run('DELETE FROM study_sessions WHERE id=?', [id]);
  if (row) act('delete', 'Study session deleted: ' + row.label, 'study', id);
  return { ok: true };
}
function studySummary() {
  const rows = db.all('SELECT * FROM study_sessions ORDER BY ended_at DESC');
  const today = dayKey();
  const days = new Map();
  const stages = new Map();
  let total = 0;
  let todaySeconds = 0;
  let weekSeconds = 0;
  const weekAgo = new Date();
  weekAgo.setDate(weekAgo.getDate() - 6);
  const weekStart = dayKey(weekAgo.toISOString());
  for (const r of rows) {
    const secs = Number(r.seconds) || 0;
    total += secs;
    if (r.day === today) todaySeconds += secs;
    if (r.day >= weekStart) weekSeconds += secs;
    const d = days.get(r.day) || { day: r.day, seconds: 0, sessions: 0 };
    d.seconds += secs; d.sessions += 1;
    days.set(r.day, d);
    const key = (r.label || '') + '|' + (r.lesson_id || '');
    const st = stages.get(key) || { label: r.label, lesson_id: r.lesson_id, context: r.context, seconds: 0, sessions: 0, last: r.ended_at };
    st.seconds += secs; st.sessions += 1;
    if ((r.ended_at || '') > (st.last || '')) st.last = r.ended_at;
    stages.set(key, st);
  }
  return {
    today, todaySeconds, weekSeconds, totalSeconds: total, sessionCount: rows.length,
    days: [...days.values()].sort((a, b) => (a.day < b.day ? 1 : -1)),
    stages: [...stages.values()].sort((a, b) => b.seconds - a.seconds),
    recent: rows.slice(0, 60),
  };
}

// ---------- captures ----------
function listCaptures(includeDone = false) {
  return db.all('SELECT * FROM captures ' + (includeDone ? '' : 'WHERE processed=0') + ' ORDER BY created_at DESC');
}
function saveCapture({ id, kind = 'note', title = '', body = '' }) {
  if (id) {
    db.run('UPDATE captures SET kind=?, title=?, body=? WHERE id=?', [kind, title, body, id]);
    return db.one('SELECT * FROM captures WHERE id=?', [id]);
  }
  const nid = uid();
  db.run('INSERT INTO captures (id,kind,title,body,created_at,processed,linked_id) VALUES (?,?,?,?,?,0,NULL)',
    [nid, kind, title, body, now()]);
  act('capture', 'Quick capture: ' + (title || kind), 'capture', nid);
  return db.one('SELECT * FROM captures WHERE id=?', [nid]);
}
function deleteCapture(id) {
  db.run('DELETE FROM captures WHERE id=?', [id]);
  return { ok: true };
}
function markCaptureProcessed(id, linkedId) {
  db.run('UPDATE captures SET processed=1, linked_id=? WHERE id=?', [linkedId || null, id]);
  return { ok: true };
}

// ---------- attachments ----------
function saveAttachment({ dataUrl, filename }) {
  const m = /^data:([^;]+);base64,(.*)$/s.exec(dataUrl || '');
  if (!m) throw new Error('Unsupported image data');
  const mime = m[1];
  const ext = ({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg' })[mime] || 'bin';
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 12 * 1024 * 1024) throw new Error('Image is larger than 12 MB');
  const name = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 16) + '.' + ext;
  const dest = path.join(db.dataDir, 'attachments', name);
  if (!fs.existsSync(dest)) fs.writeFileSync(dest, buf);
  return { ref: 'dl://att/' + name, filename: filename || name, size: buf.length };
}
function attachmentPath(name) {
  const clean = path.basename(String(name || ''));
  return path.join(db.dataDir, 'attachments', clean);
}

// ---------- relationships ----------
function relatedFor(type, id) {
  const out = db.all('SELECT * FROM links WHERE (from_type=? AND from_id=?) OR (to_type=? AND to_id=?)', [type, id, type, id]);
  const items = [];
  for (const l of out) {
    const other = l.from_type === type && l.from_id === id ? { type: l.to_type, id: l.to_id } : { type: l.from_type, id: l.from_id };
    if (other.type === 'lesson') {
      const row = db.one('SELECT id,title FROM lessons WHERE id=?', [other.id]);
      if (row) items.push({ ...other, title: row.title });
    } else if (other.type === 'topic') {
      const row = db.one('SELECT id,name FROM topics WHERE id=?', [other.id]);
      if (row) items.push({ ...other, title: row.name });
    }
  }
  return items;
}

function getAll(kind) {
  const table = { topics: 'topics', libraries: 'libraries', categories: 'categories', lessons: 'lessons' }[kind];
  if (!table) return [];
  return db.all('SELECT * FROM ' + table);
}

module.exports = {
  getAll,
  STATUSES, STATUS_LABEL, DEFAULT_SETTINGS,
  uid, now, getSettings, setSetting, setSettings, revisionIntervals,
  htmlToText, decodeEntities, sectionsToText,
  listLibraries, createLibrary, updateLibrary, deleteLibrary,
  createCategory, updateCategory, deleteCategory, moveCategory,
  createTopic, updateTopic, deleteTopic, moveTopic, duplicateTopic,
  listLessons, getLesson, createLesson, updateLesson, deleteLesson, duplicateLesson, moveLesson, touchLesson,
  setLessonStatus, indexLesson, buildBreadcrumb, tree, stats, search,
  listSnippets, saveSnippet, deleteSnippet,
  revisionOverview, completeRevision, scheduleRevision,
  createStudySession, listStudySessions, deleteStudySession, studySummary, studyStageOptions,
  listCaptures, saveCapture, deleteCapture, markCaptureProcessed,
  saveAttachment, attachmentPath, relatedFor,
};
