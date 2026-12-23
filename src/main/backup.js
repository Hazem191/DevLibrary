'use strict';
// Backup / restore of the whole local data folder (database + attachments).
const fs = require('fs');
const path = require('path');
const JSZip = require('jszip');
const db = require('./db');

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

async function createZip() {
  db.flush();
  const zip = new JSZip();
  const root = db.dataDir;
  const addDir = (dir, prefix) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'backups') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) addDir(full, prefix + entry.name + '/');
      else if (entry.isFile() && !entry.name.endsWith('.tmp')) zip.file(prefix + entry.name, fs.readFileSync(full));
    }
  };
  addDir(root, '');
  zip.file('devlibrary-backup.json', JSON.stringify({ createdAt: new Date().toISOString(), app: 'DevLibrary', schema: 2 }, null, 2));
  const buf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  return buf;
}

async function writeBackupTo(filePath) {
  const buf = await createZip();
  fs.writeFileSync(filePath, buf);
  return filePath;
}

// Rolling internal backups so a bad save is always recoverable.
function autoBackup() {
  try {
    db.flush();
    const dir = path.join(db.dataDir, 'backups');
    fs.mkdirSync(dir, { recursive: true });
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sqlite')).sort();
    const today = new Date().toISOString().slice(0, 10);
    const hasToday = files.some((f) => f.includes(today.replace(/-/g, '')));
    if (!hasToday && fs.existsSync(db.dbFile)) {
      const dest = path.join(dir, `devlibrary-${stamp()}.sqlite`);
      fs.copyFileSync(db.dbFile, dest);
    }
    const all = fs.readdirSync(dir).filter((f) => f.endsWith('.sqlite')).sort();
    while (all.length > 14) {
      const victim = all.shift();
      try { fs.unlinkSync(path.join(dir, victim)); } catch (e) {}
    }
  } catch (e) {
    // backups are best effort; never block startup
  }
}

function listInternalBackups() {
  const dir = path.join(db.dataDir, 'backups');
  try {
    return fs.readdirSync(dir).filter((f) => f.endsWith('.sqlite')).sort().reverse()
      .map((f) => {
        const st = fs.statSync(path.join(dir, f));
        return { name: f, path: path.join(dir, f), size: st.size, at: st.mtime.toISOString() };
      });
  } catch (e) {
    return [];
  }
}

// Restore from a DevLibrary backup zip (or a raw .sqlite file).
async function restore(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  // keep the current state safe before touching anything
  const safety = path.join(db.dataDir, 'backups', `pre-restore-${stamp()}.sqlite`);
  db.flush();
  if (fs.existsSync(db.dbFile)) fs.copyFileSync(db.dbFile, safety);

  if (ext === '.sqlite' || ext === '.db') {
    const buf = fs.readFileSync(filePath);
    db.replaceWithBuffer(buf);
    return { ok: true, restored: 'database only', safety };
  }
  const zip = await JSZip.loadAsync(fs.readFileSync(filePath));
  const dbEntry = zip.file(/devlibrary\.sqlite$/)[0];
  if (!dbEntry) throw new Error('This zip does not look like a DevLibrary backup (no devlibrary.sqlite inside).');
  const buf = await dbEntry.async('nodebuffer');
  // attachments first, then the database
  const attDir = path.join(db.dataDir, 'attachments');
  fs.mkdirSync(attDir, { recursive: true });
  for (const name of Object.keys(zip.files)) {
    const entry = zip.files[name];
    if (entry.dir) continue;
    if (name.startsWith('attachments/')) {
      const data = await entry.async('nodebuffer');
      fs.writeFileSync(path.join(attDir, path.basename(name)), data);
    }
  }
  db.replaceWithBuffer(buf);
  return { ok: true, restored: 'database + attachments', safety };
}

module.exports = { createZip, writeBackupTo, autoBackup, listInternalBackups, restore, stamp };
