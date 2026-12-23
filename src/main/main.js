'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, clipboard, Menu, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { pathToFileURL } = require('url');

const db = require('./db');
const repo = require('./repo');
const backup = require('./backup');
const exporter = require('./export');
const formats = require('./formats');

let mainWin = null;
let previewWin = null;
const printWindows = new Set();
let dataDir = null;
let lastPreview = null;
let quitting = false;

const isDev = process.argv.includes('--dev');
const testMode = process.argv.find((a) => a.startsWith('--capture'));

function createMainWindow() {
  const settings = safeSettings();
  const bounds = safeJson(settings.windowBounds, null);
  const win = new BrowserWindow({
    width: bounds && bounds.width ? bounds.width : 1440,
    height: bounds && bounds.height ? bounds.height : 920,
    x: bounds && bounds.x,
    y: bounds && bounds.y,
    minWidth: 1040,
    minHeight: 660,
    show: false,
    backgroundColor: settings.theme === 'light' ? '#f6f7f9' : '#12141a',
    autoHideMenuBar: true,
    title: 'DevLibrary',
    icon: path.join(__dirname, '..', 'renderer', 'img', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
    },
  });
  win.webContents.on('console-message', (_e, level, message, line, sourceId) => {
    console.log('[renderer]', level, message, sourceId ? ' @' + sourceId + ':' + line : '');
  });
  win.webContents.on('preload-error', (_e, p, err) => console.log('[preload-error]', p, err && err.message));
  win.webContents.on('did-fail-load', (_e, code, desc, url) => console.log('[did-fail-load]', code, desc, url));
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  win.once('ready-to-show', () => { win.show(); if (isDev) win.webContents.openDevTools({ mode: 'detach' }); });
  win.on('close', () => {
    try {
      const b = win.getBounds();
      repo.setSetting('windowBounds', JSON.stringify(b));
      db.flush();
    } catch (e) {}
  });
  win.on('closed', () => { mainWin = null; });
  return win;
}

function safeSettings() {
  try { return repo.getSettings(); } catch (e) { return { theme: 'dark' }; }
}
function safeJson(v, dflt) {
  try { return v ? JSON.parse(v) : dflt; } catch (e) { return dflt; }
}

function createPrintWindow() {
  const win = new BrowserWindow({
    show: false,
    width: 1240,
    height: 1754,
    webPreferences: { offscreen: false, sandbox: true, contextIsolation: true, backgroundThrottling: false },
  });
  printWindows.add(win);
  win.on('closed', () => printWindows.delete(win));
  return win;
}

// ---------- export helpers ----------
function defaultExportName(scope, ext) {
  const title = exporter.scopeTitle(scope) || 'DevLibrary export';
  return title.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) + '.' + ext;
}
function exportDir(settings) {
  const d = settings.lastExportDir;
  if (d && fs.existsSync(d)) return d;
  try { return app.getPath('downloads'); } catch (e) { return app.getPath('documents'); }
}

async function chooseSavePath(scope, ext) {
  const settings = safeSettings();
  const res = await dialog.showSaveDialog(mainWin, {
    title: 'Export',
    defaultPath: path.join(exportDir(settings), defaultExportName(scope, ext)),
    filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
  });
  if (res.canceled || !res.filePath) return null;
  repo.setSetting('lastExportDir', path.dirname(res.filePath));
  return res.filePath;
}

async function doPdf({ scope, template, options }) {
  const out = await pdfModule().buildPdf(createPrintWindow, { scope, template, options });
  return out;
}
function pdfModule() { return require('./pdf'); }

// ---------- IPC ----------
function registerIpc() {
  const h = (channel, fn) => ipcMain.handle(channel, async (_e, payload) => {
    try {
      return { ok: true, data: await fn(payload || {}) };
    } catch (err) {
      console.error('[ipc] ' + channel + ' failed:', err);
      return { ok: false, error: (err && err.message) || String(err) };
    }
  });

  h('app:info', () => ({
    version: app.getVersion(),
    dataDir: db.dataDir,
    dbPath: db.dbFile,
    platform: process.platform,
    versions: { electron: process.versions.electron, chrome: process.versions.chrome },
    openError: db.getOpenError(),
    settings: repo.getSettings(),
    attachmentsBase: pathToFileURL(path.join(db.dataDir, 'attachments')).href,
    dbInfo: db.info(),
  }));

  h('settings:get', () => repo.getSettings());
  h('settings:set', (p) => repo.setSettings(p));

  h('tree', () => repo.tree());
  h('stats', () => repo.stats());
  h('search', (p) => repo.search(p.query, p.limit || 80));

  h('library:create', (p) => repo.createLibrary(p));
  h('library:update', (p) => repo.updateLibrary(p.id, p.patch || {}));
  h('library:delete', (p) => repo.deleteLibrary(p.id));
  h('category:create', (p) => repo.createCategory(p));
  h('category:update', (p) => repo.updateCategory(p.id, p.patch || {}));
  h('category:delete', (p) => repo.deleteCategory(p.id));
  h('category:move', (p) => repo.moveCategory(p.id, p.target || {}));
  h('topic:create', (p) => repo.createTopic(p));
  h('topic:update', (p) => repo.updateTopic(p.id, p.patch || {}));
  h('topic:delete', (p) => repo.deleteTopic(p.id));
  h('topic:move', (p) => repo.moveTopic(p.id, p.target || {}));
  h('topic:duplicate', (p) => repo.duplicateTopic(p.id));
  h('lessons:list', (p) => repo.listLessons(p.topicId));
  h('lesson:create', (p) => repo.createLesson(p));
  h('lesson:get', (p) => repo.getLesson(p.id));
  h('lesson:update', (p) => repo.updateLesson(p.id, p.patch || {}));
  h('lesson:delete', (p) => repo.deleteLesson(p.id));
  h('lesson:duplicate', (p) => repo.duplicateLesson(p.id));
  h('lesson:move', (p) => repo.moveLesson(p.id, p.target || {}));
  h('lesson:status', (p) => repo.setLessonStatus(p.id, p.status));
  h('lesson:touch', (p) => { repo.touchLesson(p.id); return true; });

  h('snippets:list', () => repo.listSnippets());
  h('snippets:save', (p) => repo.saveSnippet(p));
  h('snippets:delete', (p) => repo.deleteSnippet(p.id));

  h('revision:overview', () => repo.revisionOverview());
  h('revision:complete', (p) => repo.completeRevision(p.lessonId, p));
  h('revision:schedule', (p) => repo.scheduleRevision(p.lessonId, p.date));

  h('captures:list', (p) => repo.listCaptures(p.includeDone));
  h('captures:save', (p) => repo.saveCapture(p));
  h('captures:delete', (p) => repo.deleteCapture(p.id));
  h('captures:processed', (p) => repo.markCaptureProcessed(p.id, p.linkedId));
  h('study:create', (p) => repo.createStudySession(p));
  h('study:list', (p) => repo.listStudySessions(p));
  h('study:delete', (p) => repo.deleteStudySession(p.id));
  h('study:summary', () => repo.studySummary());
  h('study:stages', () => repo.studyStageOptions());


  h('attachments:save', (p) => repo.saveAttachment(p));
  h('markdown:toHtml', (p) => {
    const { marked } = require('marked');
    return marked.parse(String(p.text || ''), { gfm: true, breaks: false });
  });
  h('markdown:fromHtml', (p) => formats.buildMarkdown({ scope: { type: 'lesson', id: p.lessonId }, template: 'standard' }));

  h('export:templates', () => exporter.TEMPLATES);

  h('export:preview', async (p) => {
    const out = await doPdf(p);
    const tmp = path.join(os.tmpdir(), 'devlibrary-preview-' + Date.now() + '.pdf');
    fs.writeFileSync(tmp, out.buffer);
    lastPreview = { path: tmp, scope: p.scope, pageCount: out.pageCount };
    openPreviewWindow(tmp, p);
    return { pageCount: out.pageCount, toc: out.toc, tempPath: tmp };
  });

  h('export:pdf', async (p) => {
    let out;
    if (p.tempPath && fs.existsSync(p.tempPath)) {
      out = { buffer: fs.readFileSync(p.tempPath), pageCount: p.pageCount || 0 };
    } else {
      out = await doPdf(p);
    }
    const target = p.targetPath || (await chooseSavePath(p.scope, 'pdf'));
    if (!target) return { saved: false };
    fs.writeFileSync(target, out.buffer);
    repo.setSetting('lastExportDir', path.dirname(target));
    return { saved: true, path: target, pageCount: out.pageCount };
  });

  h('export:html', async (p) => {
    const html = formats.buildHtmlFile(p);
    const target = await chooseSavePath(p.scope, 'html');
    if (!target) return { saved: false };
    fs.writeFileSync(target, html, 'utf8');
    repo.setSetting('lastExportDir', path.dirname(target));
    return { saved: true, path: target };
  });

  h('export:markdown', async (p) => {
    const md = formats.buildMarkdown(p);
    const target = await chooseSavePath(p.scope, 'md');
    if (!target) return { saved: false };
    fs.writeFileSync(target, md, 'utf8');
    repo.setSetting('lastExportDir', path.dirname(target));
    return { saved: true, path: target };
  });

  h('export:docx', async (p) => {
    const buf = await formats.buildDocx(p);
    const target = await chooseSavePath(p.scope, 'docx');
    if (!target) return { saved: false };
    fs.writeFileSync(target, buf);
    repo.setSetting('lastExportDir', path.dirname(target));
    return { saved: true, path: target };
  });

  h('backup:create', async () => {
    const settings = safeSettings();
    const res = await dialog.showSaveDialog(mainWin, {
      title: 'Save backup',
      defaultPath: path.join(exportDir(settings), 'DevLibrary-backup-' + backup.stamp() + '.zip'),
      filters: [{ name: 'DevLibrary backup', extensions: ['zip'] }],
    });
    if (res.canceled || !res.filePath) return { saved: false };
    await backup.writeBackupTo(res.filePath);
    return { saved: true, path: res.filePath };
  });

  h('backup:restore', async () => {
    const res = await dialog.showOpenDialog(mainWin, {
      title: 'Restore from backup',
      properties: ['openFile'],
      filters: [{ name: 'DevLibrary backup', extensions: ['zip', 'sqlite', 'db'] }],
    });
    if (res.canceled || !res.filePaths.length) return { restored: false };
    const out = await backup.restore(res.filePaths[0]);
    return { restored: true, ...out };
  });

  h('backup:list', () => backup.listInternalBackups());
  h('data:openFolder', async () => { await shell.openPath(db.dataDir); return true; });
  h('shell:open', async (p) => { await shell.openPath(p); return true; });
  h('shell:showItem', async (p) => { shell.showItemInFolder(p); return true; });
  h('clipboard:write', (p) => { clipboard.writeText(String(p.text || '')); return true; });
  h('dialog:savePdfFromPreview', async () => {
    if (!lastPreview) return { saved: false };
    const target = await chooseSavePath(lastPreview.scope, 'pdf');
    if (!target) return { saved: false };
    fs.writeFileSync(target, fs.readFileSync(lastPreview.path));
    return { saved: true, path: target };
  });
  h('preview:close', () => { if (previewWin) previewWin.close(); return true; });
}

function openPreviewWindow(pdfPath, { scope, template, options }) {
  if (previewWin && !previewWin.isDestroyed()) previewWin.close();
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Export preview</title>
<style>
  html,body{margin:0;height:100%;background:#1b1e25;font-family:-apple-system,"Segoe UI",Arial,sans-serif;color:#e6e9ef}
  .bar{height:44px;display:flex;align-items:center;gap:10px;padding:0 12px;background:#22262f;border-bottom:1px solid #2f343f}
  .bar .t{font-size:13px;font-weight:600;margin-right:auto}
  .bar button{background:#3b82f6;border:0;color:#fff;padding:7px 14px;border-radius:6px;font-size:12.5px;cursor:pointer}
  .bar button.ghost{background:#333846;color:#dfe3ea}
  .bar button:hover{filter:brightness(1.1)}
  iframe{border:0;width:100%;height:calc(100% - 44px);background:#2a2e37}
</style></head><body>
<div class="bar"><span class="t">Preview · ${escapeHtml(exporter.scopeTitle(scope))}</span>
<button class="ghost" onclick="window.api.exportPdfFromPreview()">Save PDF…</button>
<button class="ghost" onclick="window.api.closePreview()">Close</button></div>
<iframe src="${pathToFileURL(pdfPath).href}#view=FitH"></iframe>
<script>window.api = window.api || {};</script>
</body></html>`;
  const tmpHtml = path.join(os.tmpdir(), 'devlibrary-preview-' + Date.now() + '.html');
  fs.writeFileSync(tmpHtml, html);
  previewWin = new BrowserWindow({
    width: 1100, height: 980, title: 'Export preview', backgroundColor: '#1b1e25',
    webPreferences: { preload: path.join(__dirname, '..', 'preview-preload.js'), sandbox: true, contextIsolation: true, plugins: true },
  });
  previewWin.setMenuBarVisibility(false);
  previewWin.loadFile(tmpHtml);
}

function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ---------- bootstrap ----------
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => { if (mainWin) { mainWin.show(); mainWin.focus(); } });

  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    dataDir = path.join(app.getPath('userData'), 'data');
    try {
      await db.init(dataDir);
    } catch (e) {
      dialog.showErrorBox('DevLibrary could not start', String(e && e.message ? e.message : e));
      app.quit();
      return;
    }
    // First-run content hook: a build may seed a starter library here. The hook adds
    // a new library only and never edits or removes what is already there. The
    // open-source build ships a no-op (see src/main/roadmap.js).
    try {
      const seeded = require('./roadmap').seed(repo);
      if (seeded && seeded.created) {
        console.log('[roadmap] seeded', JSON.stringify(seeded));
        db.flush();
      }
    } catch (e) {
      console.error('[roadmap] seed failed', e);
    }
    backup.autoBackup();
    registerIpc();
    mainWin = createMainWindow();

    if (testMode) {
      try { require('./selftest').run({ app, mainWin, createPrintWindow, db, repo, backup, exporter, formats, path, fs, os }); } catch (e) { console.error('selftest failed', e); }
    }

    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) mainWin = createMainWindow(); });
  });

  app.on('before-quit', () => { quitting = true; try { db.flush(); } catch (e) {} });
  app.on('window-all-closed', () => { try { db.close(); } catch (e) {} app.quit(); });
  process.on('exit', () => { try { db.flush(); } catch (e) {} });
}
