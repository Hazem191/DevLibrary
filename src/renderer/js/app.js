// DevLibrary renderer shell: state, router, tabs, sidebar, panels, shortcuts.
import { esc, toast, modal, prompt, confirmDialog, nav, STATUS, relTime, closeModal } from './ui.js';
import * as dashboardView from './views/dashboard.js';
import * as libraryView from './views/library.js';
import * as topicView from './views/topic.js';
import * as lessonView from './views/lesson.js';
import * as toolsView from './views/tools.js';
import * as guideView from './views/guide.js';
import * as studyView from './views/studylog.js';
import * as timer from './timer.js';
import { applyTranslations, setLang, getLang } from './locale.js';

const api = window.api;

const state = {
  info: null,
  settings: {},
  tree: [],
  stats: null,
  expanded: new Set(),
  route: { name: 'dashboard' },
  history: [],
  histIndex: -1,
  tabs: [],
  activeTab: null,
  rightVisible: true,
  saveState: 'saved',
  lastSavedAt: null,
  currentSave: null,
};

window.__appState = state;

const VIEWS = {
  dashboard: dashboardView.render,
  libraries: libraryView.renderLibraries,
  library: libraryView.renderLibrary,
  category: libraryView.renderCategory,
  topic: topicView.render,
  lesson: lessonView.render,
  'all-topics': toolsView.renderAllTopics,
  favorites: toolsView.renderFavorites,
  search: toolsView.renderSearch,
  snippets: toolsView.renderSnippets,
  revision: toolsView.renderRevision,
  analytics: toolsView.renderAnalytics,
  capture: toolsView.renderCapture,
  export: toolsView.renderExport,
  settings: toolsView.renderSettings,
  guide: guideView.renderGuide,
  study: studyView.render,
  graph: toolsView.renderGraph,
};

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: 'i-grid' },
  { id: 'libraries', label: 'My Libraries', icon: 'i-book' },
  { id: 'all-topics', label: 'All Topics', icon: 'i-list' },
  { id: 'favorites', label: 'Favorites', icon: 'i-star' },
  { id: 'capture', label: 'Quick Capture', icon: 'i-bolt' },
  { id: 'snippets', label: 'Code Snippets', icon: 'i-code' },
  { id: 'revision', label: 'Revision Center', icon: 'i-calendar' },
  { id: 'study', label: 'Study Log', icon: 'i-clock' },
  { id: 'search', label: 'Search', icon: 'i-search' },
  { id: 'analytics', label: 'Learning Analytics', icon: 'i-chart' },
  { id: 'export', label: 'Export Center', icon: 'i-export' },
  { id: 'guide', label: 'Guide', icon: 'i-info' },
];

// ---------------- theme & settings ----------------
function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  const link = document.getElementById('hljs-theme');
  if (link) link.href = theme === 'light' ? 'vendor/hljs-light.css' : 'vendor/hljs-dark.css';
}
function usableMainWidth() {
  const sw = (state.settings.sidebarCollapsed === '1' || state.settings.sidebarCollapsed === 1) ? 0 : Number(state.settings.sidebarWidth || 292);
  const rw = state.rightVisible ? Number(state.settings.rightPanelWidth || 300) : 0;
  return window.innerWidth - sw - rw;
}

function applyLayout() {
  const app = document.getElementById('app');
  app.style.setProperty('--sw', (state.settings.sidebarCollapsed === '1' || state.settings.sidebarCollapsed === 1 ? 0 : Number(state.settings.sidebarWidth || 292)) + 'px');
  app.classList.toggle('sidebar-collapsed', state.settings.sidebarCollapsed === '1' || state.settings.sidebarCollapsed === 1);
  const rw = Number(state.settings.rightPanelWidth || 300);
  app.style.setProperty('--rw', (state.rightVisible ? rw : 0) + 'px');
  app.classList.toggle('right-collapsed', !state.rightVisible);
  // Safety net: if the panels leave no usable workspace, open the sidebar back up.
  if (usableMainWidth() < 420) {
    const collapsed = state.settings.sidebarCollapsed === '1' || state.settings.sidebarCollapsed === 1;
    if (collapsed) {
      state.settings.sidebarCollapsed = '0';
      api.setSettings({ sidebarCollapsed: '0' });
      app.classList.remove('sidebar-collapsed');
      app.style.setProperty('--sw', Number(state.settings.sidebarWidth || 292) + 'px');
    } else if (state.rightVisible) {
      state.rightVisible = false;
      app.classList.add('right-collapsed');
      app.style.setProperty('--rw', '0px');
    }
  }
  document.documentElement.style.setProperty('--editor-fs', (state.settings.editorFontSize || 16) + 'px');
  document.documentElement.style.setProperty('--editor-max', state.settings.editorWidth === 'full' ? '100%' : state.settings.editorWidth === 'narrow' ? '680px' : '800px');
}

// ---------------- save state ----------------
function setSaveState(s, msg) {
  state.saveState = s;
  const el = document.getElementById('save-state');
  if (!el) return;
  el.className = 'save-state ' + (s === 'saving' ? 'saving' : s === 'error' ? 'error' : '');
  el.querySelector('.txt').textContent = msg || (s === 'saving' ? 'Saving…' : s === 'error' ? 'Save failed' : 'All changes saved');
  if (s === 'saved') state.lastSavedAt = new Date();
}

// ---------------- data loading ----------------
async function loadTree() {
  state.tree = await api.tree();
  renderTree();
}
async function loadStats() {
  state.stats = await api.stats();
  renderNav();
  renderTabbar();
}
async function refreshAll() {
  await Promise.all([loadTree(), loadStats()]);
}

// ---------------- sidebar ----------------
function renderNav() {
  const nav = document.getElementById('main-nav');
  nav.innerHTML = '';
  const counts = {
    revision: state.stats ? (state.stats.dueCount || 0) : 0,
    capture: state.stats ? (state.stats.totalCaptures || 0) : 0,
  };
  for (const item of NAV_ITEMS) {
    const b = document.createElement('button');
    b.className = 'nav-item' + (state.route.name === item.id ? ' active' : '');
    b.dataset.nav = item.id;
    b.innerHTML = `<svg><use href="#${item.icon}"/></svg><span>${item.label}</span>` +
      (counts[item.id] ? `<span class="badge-count">${counts[item.id]}</span>` : '');
    b.addEventListener('click', () => go({ name: item.id }));
    nav.appendChild(b);
  }
}

function treeRow({ label, icon, level, id, type, hasChildren, expanded, active, count, statusColor, actions }) {
  const row = document.createElement('div');
  row.className = 'tree-row' + (active ? ' active' : '') + (type === 'lesson' ? ' lvl-lesson' : '');
  row.dataset.id = id;
  row.dataset.type = type;
  row.draggable = type !== 'library' || true;
  row.style.paddingLeft = (6 + level * 0) + 'px';
  const tw = document.createElement('span');
  tw.className = 'tw';
  if (hasChildren) tw.innerHTML = `<svg><use href="#${expanded ? 'i-chevron-down' : 'i-chevron-right'}"/></svg>`;
  else if (statusColor) tw.innerHTML = `<span class="st-dot" style="background:${statusColor}"></span>`;
  row.appendChild(tw);
  if (icon) {
    const ic = document.createElement('span');
    ic.className = 'tw';
    ic.innerHTML = `<svg><use href="#${icon}"/></svg>`;
    row.appendChild(ic);
  }
  const lbl = document.createElement('span');
  lbl.className = 'lbl';
  lbl.textContent = label;
  lbl.title = label;
  row.appendChild(lbl);
  if (count != null && count > 0) {
    const c = document.createElement('span');
    c.className = 'cnt';
    c.textContent = count;
    row.appendChild(c);
  }
  const ra = document.createElement('span');
  ra.className = 'row-actions';
  row.appendChild(ra);
  for (const a of actions || []) {
    const b = document.createElement('button');
    b.className = 'icon-btn';
    b.title = a.title;
    b.innerHTML = `<svg><use href="#${a.icon}"/></svg>`;
    b.addEventListener('click', (e) => { e.stopPropagation(); a.onClick(row); });
    ra.appendChild(b);
  }
  return row;
}

function renderTree() {
  const host = document.getElementById('tree');
  host.innerHTML = '';
  if (!state.tree.length) {
    const hint = document.createElement('div');
    hint.className = 'hint';
    hint.style.padding = '10px 8px';
    hint.textContent = 'No libraries yet. Create one to start organising your notes.';
    host.appendChild(hint);
    return;
  }
  const activeType = state.route.name;
  const activeId = state.route.id;

  const buildLesson = (lesson, depth, parentEl) => {
    const row = treeRow({
      label: lesson.title, level: depth, id: lesson.id, type: 'lesson',
      statusColor: (STATUS[lesson.status] || {}).color || '#7c8595',
      active: activeType === 'lesson' && activeId === lesson.id,
    });
    row.addEventListener('click', () => go({ name: 'lesson', id: lesson.id }));
    row.addEventListener('contextmenu', (e) => { e.preventDefault(); lessonMenu(lesson); });
    parentEl.appendChild(row);
  };

  const buildTopic = (topic, depth, parentEl) => {
    const key = 'topic:' + topic.id;
    const expanded = state.expanded.has(key);
    const row = treeRow({
      label: topic.name, level: depth, id: topic.id, type: 'topic',
      icon: 'i-file', hasChildren: topic.lessons.length > 0, expanded,
      active: activeType === 'topic' && activeId === topic.id,
      count: topic.lessons.length,
      actions: [
        { icon: 'i-plus', title: 'New lesson', onClick: () => newLesson(topic.id) },
      ],
    });
    row.addEventListener('click', () => {
      if (topic.lessons.length) toggleExpanded(key);
      go({ name: 'topic', id: topic.id });
    });
    row.addEventListener('contextmenu', (e) => { e.preventDefault(); topicMenu(topic); });
    makeDraggable(row, { type: 'topic', id: topic.id });
    makeDropTarget(row, { type: 'topic', id: topic.id });
    parentEl.appendChild(row);
    if (expanded && topic.lessons.length) {
      const kids = document.createElement('div');
      kids.className = 'tree-children';
      for (const l of topic.lessons) buildLesson(l, depth + 1, kids);
      parentEl.appendChild(kids);
    }
  };

  const buildCategory = (cat, depth, parentEl) => {
    const key = 'cat:' + cat.id;
    const expanded = state.expanded.has(key);
    const kidsCount = (cat.topics ? cat.topics.length : 0) + (cat.children ? cat.children.length : 0);
    const row = treeRow({
      label: cat.name, level: depth, id: cat.id, type: 'category',
      icon: 'i-folder', hasChildren: kidsCount > 0, expanded,
      active: activeType === 'category' && activeId === cat.id,
      actions: [{ icon: 'i-plus', title: 'New topic', onClick: () => newTopic(cat.library_id, cat.id) }],
    });
    row.addEventListener('click', () => {
      if (kidsCount) toggleExpanded(key);
      go({ name: 'category', id: cat.id });
    });
    row.addEventListener('contextmenu', (e) => { e.preventDefault(); categoryMenu(cat); });
    makeDraggable(row, { type: 'category', id: cat.id });
    makeDropTarget(row, { type: 'category', id: cat.id, libraryId: cat.library_id });
    parentEl.appendChild(row);
    if (expanded) {
      const kids = document.createElement('div');
      kids.className = 'tree-children';
      for (const t of cat.topics || []) buildTopic(t, depth + 1, kids);
      for (const c of cat.children || []) buildCategory(c, depth + 1, kids);
      parentEl.appendChild(kids);
    }
  };

  for (const lib of state.tree) {
    const key = 'lib:' + lib.id;
    const expanded = state.expanded.has(key) || state.tree.length === 1;
    const row = treeRow({
      label: lib.name, level: 0, id: lib.id, type: 'library',
      icon: 'i-book', hasChildren: true, expanded,
      active: activeType === 'library' && activeId === lib.id,
      count: lib.count,
      actions: [{ icon: 'i-plus', title: 'New topic', onClick: () => newTopic(lib.id, null) }],
    });
    row.addEventListener('click', () => { toggleExpanded(key); go({ name: 'library', id: lib.id }); });
    row.addEventListener('contextmenu', (e) => { e.preventDefault(); libraryMenu(lib); });
    makeDropTarget(row, { type: 'library', id: lib.id, libraryId: lib.id });
    host.appendChild(row);
    if (expanded) {
      const kids = document.createElement('div');
      kids.className = 'tree-children';
      for (const c of lib.categories || []) buildCategory(c, 1, kids);
      for (const t of lib.topics || []) buildTopic(t, 1, kids);
      if (!lib.categories.length && !lib.topics.length) {
        const hint = document.createElement('div');
        hint.className = 'hint';
        hint.style.padding = '6px 10px';
        hint.textContent = 'Empty library';
        kids.appendChild(hint);
      }
      host.appendChild(kids);
    }
  }
}

function toggleExpanded(key) {
  if (state.expanded.has(key)) state.expanded.delete(key);
  else state.expanded.add(key);
  renderTree();
}

// ---------------- drag & drop ----------------
let dragPayload = null;
function makeDraggable(el, payload) {
  el.draggable = true;
  el.addEventListener('dragstart', (e) => {
    dragPayload = payload;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', payload.type + ':' + payload.id);
    el.classList.add('drag-ghost');
  });
  el.addEventListener('dragend', () => { el.classList.remove('drag-ghost'); dragPayload = null; });
}
function makeDropTarget(el, target) {
  el.addEventListener('dragover', (e) => {
    if (!dragPayload) return;
    e.preventDefault();
    el.classList.add('drop-target');
  });
  el.addEventListener('dragleave', () => el.classList.remove('drop-target'));
  el.addEventListener('drop', async (e) => {
    e.preventDefault();
    el.classList.remove('drop-target');
    if (!dragPayload) return;
    const src = dragPayload;
    dragPayload = null;
    if (src.type === 'topic' && (target.type === 'category' || target.type === 'library')) {
      await api.moveTopic(src.id, { libraryId: target.libraryId, categoryId: target.type === 'category' ? target.id : null });
      await refreshAll();
      toast('Topic moved', 'ok');
    } else if (src.type === 'category' && (target.type === 'library' || target.type === 'category')) {
      if (src.id === target.id) return;
      await api.moveCategory(src.id, { libraryId: target.libraryId, parentId: target.type === 'category' ? target.id : null });
      await refreshAll();
      toast('Category moved', 'ok');
    }
  });
}

// ---------------- context menus ----------------
function menuFromItems(items) {
  const existing = document.querySelector('.ctx-menu');
  if (existing) existing.remove();
  const m = document.createElement('div');
  m.className = 'ctx-menu';
  Object.assign(m.style, {
    position: 'fixed', zIndex: 300, background: 'var(--panel)', border: '1px solid var(--border-strong)',
    borderRadius: '9px', padding: '5px', boxShadow: 'var(--shadow)', minWidth: '170px',
  });
  for (const it of items) {
    if (it.sep) { const s = document.createElement('div'); s.style.cssText = 'height:1px;background:var(--border);margin:4px 2px'; m.appendChild(s); continue; }
    const b = document.createElement('button');
    b.className = 'btn ghost';
    b.style.cssText = 'width:100%;justify-content:flex-start;padding:6px 9px;font-size:12.7px' + (it.danger ? ';color:var(--red)' : '');
    b.textContent = it.label;
    b.addEventListener('click', async () => { m.remove(); await it.onClick(); });
    m.appendChild(b);
  }
  document.body.appendChild(m);
  const ev = window.event;
  const x = ev && ev.clientX ? ev.clientX : 200;
  const y = ev && ev.clientY ? ev.clientY : 200;
  m.style.left = Math.min(x, window.innerWidth - 200) + 'px';
  m.style.top = Math.min(y, window.innerHeight - m.offsetHeight - 10) + 'px';
  setTimeout(() => {
    const close = (e) => {
      if (!m.contains(e.target)) { m.remove(); document.removeEventListener('mousedown', close); }
    };
    document.addEventListener('mousedown', close);
  }, 0);
}

function libraryMenu(lib) {
  menuFromItems([
    { label: 'Open library', onClick: () => go({ name: 'library', id: lib.id }) },
    { label: 'New topic', onClick: () => newTopic(lib.id, null) },
    { label: 'New category', onClick: () => newCategory(lib.id, null) },
    { sep: true },
    { label: 'Rename…', onClick: async () => { const r = await prompt('Rename library', [{ key: 'name', label: 'Name', value: lib.name }]); if (r) { await api.updateLibrary(lib.id, { name: r.name }); await refreshAll(); rerender(); } } },
    { label: 'Export library…', onClick: () => go({ name: 'export', scope: { type: 'library', id: lib.id } }) },
    { sep: true },
    { label: 'Delete library…', danger: true, onClick: async () => {
      const ok = await confirmDialog('Delete library?', `“${lib.name}” and everything inside it (${lib.count} lessons) will be removed. Export or back up first if you are unsure.`, 'Delete library');
      if (ok) { await api.deleteLibrary(lib.id); await refreshAll(); go({ name: 'dashboard' }); toast('Library deleted'); }
    } },
  ]);
}
function categoryMenu(cat) {
  menuFromItems([
    { label: 'Open category', onClick: () => go({ name: 'category', id: cat.id }) },
    { label: 'New topic', onClick: () => newTopic(cat.library_id, cat.id) },
    { label: 'New subcategory', onClick: () => newCategory(cat.library_id, cat.id) },
    { sep: true },
    { label: 'Rename…', onClick: async () => { const r = await prompt('Rename category', [{ key: 'name', label: 'Name', value: cat.name }]); if (r) { await api.updateCategory(cat.id, { name: r.name }); await refreshAll(); rerender(); } } },
    { label: 'Delete category…', danger: true, onClick: async () => {
      const ok = await confirmDialog('Delete category?', `“${cat.name}” and all topics and lessons inside it will be deleted.`, 'Delete category');
      if (ok) { await api.deleteCategory(cat.id); await refreshAll(); go({ name: 'dashboard' }); toast('Category deleted'); }
    } },
  ]);
}
function topicMenu(topic) {
  menuFromItems([
    { label: 'Open topic', onClick: () => go({ name: 'topic', id: topic.id }) },
    { label: 'New lesson', onClick: () => newLesson(topic.id) },
    { label: topic.favorite ? 'Remove from favorites' : 'Add to favorites', onClick: async () => { await api.updateTopic(topic.id, { favorite: topic.favorite ? 0 : 1 }); await refreshAll(); rerender(); } },
    { label: 'Duplicate topic', onClick: async () => { const t = await api.duplicateTopic(topic.id); await refreshAll(); if (t) go({ name: 'topic', id: t.id }); } },
    { sep: true },
    { label: 'Rename…', onClick: async () => { const r = await prompt('Rename topic', [{ key: 'name', label: 'Name', value: topic.name }]); if (r) { await api.updateTopic(topic.id, { name: r.name }); await refreshAll(); rerender(); } } },
    { label: 'Delete topic…', danger: true, onClick: async () => {
      const ok = await confirmDialog('Delete topic?', `“${topic.name}” and its lessons will be deleted.`, 'Delete topic');
      if (ok) { await api.deleteTopic(topic.id); await refreshAll(); go({ name: 'dashboard' }); toast('Topic deleted'); }
    } },
  ]);
}
function lessonMenu(lesson) {
  menuFromItems([
    { label: 'Open lesson', onClick: () => go({ name: 'lesson', id: lesson.id }) },
    { label: 'Duplicate lesson', onClick: async () => { const l = await api.duplicateLesson(lesson.id); await refreshAll(); if (l) go({ name: 'lesson', id: l.id }); } },
    { sep: true },
    { label: 'Delete lesson…', danger: true, onClick: async () => {
      const ok = await confirmDialog('Delete lesson?', `“${lesson.title}” will be deleted. This cannot be undone (backups excepted).`, 'Delete lesson');
      if (ok) { await api.deleteLesson(lesson.id); await refreshAll(); go({ name: 'topic', id: lesson.topic_id }); toast('Lesson deleted'); }
    } },
  ]);
}

// ---------------- creation helpers ----------------
async function newLibrary() {
  const r = await prompt('New library', [
    { key: 'name', label: 'Library name', value: '', placeholder: 'e.g. C# and .NET' },
    { key: 'description', label: 'Description (optional)', value: '' },
  ], 'Create library');
  if (!r || !r.name.trim()) return;
  const lib = await api.createLibrary({ name: r.name.trim(), description: r.description });
  state.expanded.add('lib:' + lib.id);
  await refreshAll();
  go({ name: 'library', id: lib.id });
}
async function newCategory(libraryId, parentId) {
  const r = await prompt('New category', [{ key: 'name', label: 'Category name', value: '', placeholder: 'e.g. LINQ' }], 'Create');
  if (!r || !r.name.trim()) return;
  const cat = await api.createCategory({ libraryId, parentId, name: r.name.trim() });
  state.expanded.add('cat:' + cat.id);
  await refreshAll();
  go({ name: 'category', id: cat.id });
}
async function newTopic(libraryId, categoryId) {
  const r = await prompt('New topic', [
    { key: 'name', label: 'Topic name', value: '', placeholder: 'e.g. Lambda Expressions' },
    { key: 'tags', label: 'Tags (comma separated)', value: '' },
  ], 'Create');
  if (!r || !r.name.trim()) return;
  const t = await api.createTopic({ libraryId, categoryId, name: r.name.trim(), tags: r.tags || '' });
  await refreshAll();
  go({ name: 'topic', id: t.id });
}
async function newLesson(topicId) {
  const l = await api.createLesson({ topicId, title: 'Untitled lesson' });
  await refreshAll();
  go({ name: 'lesson', id: l.id });
}

// ---------------- router / tabs ----------------
function routeKey(r) { return r.name + (r.id ? ':' + r.id : ''); }

function tabLabel(route) {
  if (route.title) return route.title;
  const names = {
    dashboard: 'Dashboard', libraries: 'My Libraries', 'all-topics': 'All Topics', favorites: 'Favorites',
    capture: 'Quick Capture', snippets: 'Code Snippets', revision: 'Revision Center', search: 'Search',
    analytics: 'Learning Analytics', export: 'Export Center', settings: 'Settings', graph: 'Relationships', guide: 'Guide', study: 'Study Log',
  };
  if (names[route.name]) return names[route.name];
  if (route.id) {
    const found = findNode(route.id);
    if (found && found.label) return found.label;
  }
  return route.name;
}
function findNode(id) {
  const walk = (nodes) => {
    for (const n of nodes) {
      if (n.id === id) return { ...n, label: n.label || n.title || n.name };
      if (n.lessons) { const l = n.lessons.find((x) => x.id === id); if (l) return { ...l, label: l.title }; }
      if (n.topics) { const r = walk(n.topics); if (r) return r; }
      if (n.children) { const r = walk(n.children); if (r) return r; }
    }
    return null;
  };
  for (const lib of state.tree) {
    if (lib.id === id) return { ...lib, label: lib.name };
    const r = walk([...(lib.categories || []), ...(lib.topics || [])]);
    if (r) return r;
  }
  return null;
}

function go(route, { push = true, replaceTab = true } = {}) {
  if (push) {
    state.history = state.history.slice(0, state.histIndex + 1);
    state.history.push(route);
    state.histIndex = state.history.length - 1;
  }
  state.route = route;
  const persistent = ['dashboard', 'libraries', 'all-topics', 'favorites', 'capture', 'snippets', 'revision', 'search', 'analytics', 'export', 'settings', 'graph'];
  if (persistent.includes(route.name)) {
    const key = routeKey(route);
    const existing = state.tabs.findIndex((t) => routeKey(t) === key || (persistent.includes(t.name) && t.name === route.name));
    if (existing >= 0) {
      state.tabs[existing] = route;
      state.activeTab = existing;
    } else {
      state.tabs.push(route);
      state.activeTab = state.tabs.length - 1;
    }
  } else {
    const key = routeKey(route);
    const existing = state.tabs.findIndex((t) => routeKey(t) === key);
    if (existing >= 0) state.activeTab = existing;
    else { state.tabs.push(route); state.activeTab = state.tabs.length - 1; }
  }
  if (state.tabs.length > 12) state.tabs = state.tabs.slice(-12);
  renderAll();
}

function closeTab(i) {
  const wasActive = i === state.activeTab;
  state.tabs.splice(i, 1);
  if (!state.tabs.length) { go({ name: 'dashboard' }, { push: false }); return; }
  if (wasActive) {
    state.activeTab = Math.min(i, state.tabs.length - 1);
    state.route = state.tabs[state.activeTab];
  } else if (i < state.activeTab) state.activeTab--;
  renderAll();
}

function renderTabbar() {
  const bar = document.getElementById('tabbar');
  bar.innerHTML = '';
  state.tabs.forEach((t, i) => {
    const el = document.createElement('div');
    el.className = 'tab' + (i === state.activeTab ? ' active' : '');
    el.innerHTML = `<span class="lbl">${esc(tabLabel(t))}</span><span class="x"><svg><use href="#i-x"/></svg></span>`;
    el.addEventListener('click', (e) => {
      if (e.target.closest('.x')) { closeTab(i); return; }
      state.activeTab = i; state.route = t; renderAll();
    });
    bar.appendChild(el);
  });
}

// ---------------- right panel ----------------
function setRight(content) {
  const rp = document.getElementById('rightpanel');
  rp.innerHTML = '';
  if (content) {
    if (typeof content === 'string') rp.innerHTML = content;
    else rp.appendChild(content);
    state.rightVisible = true;
  } else {
    state.rightVisible = false;
  }
  applyLayout();
}

// ---------------- view context ----------------
function setCurrentSave(fn) { state.currentSave = fn; }

function makeCtx() {
  const view = document.getElementById('view');
  return {
    route: state.route,
    view,
    app: { state, go, refreshAll, loadTree, loadStats, setSaveState, setRight, newLesson, newTopic, newCategory, newLibrary, setCurrentSave, api },
    setCrumbs,
    setActions,
    setRight,
  };
}

function setCrumbs(items) {
  const c = document.getElementById('crumbs');
  c.innerHTML = '';
  items.forEach((it, i) => {
    const last = i === items.length - 1;
    const span = document.createElement('span');
    span.className = 'crumb' + (last ? ' here' : '');
    span.textContent = it.label;
    if (!last && it.route) span.addEventListener('click', () => go(it.route));
    c.appendChild(span);
    if (!last) {
      const sep = document.createElement('span');
      sep.className = 'sep';
      sep.textContent = '/';
      c.appendChild(sep);
    }
  });
}

function setActions(nodes) {
  const host = document.getElementById('topbar-actions');
  host.innerHTML = '';
  for (const n of nodes) {
    if (!n) continue;
    if (n.nodeType) { host.appendChild(n); continue; }
    const b = document.createElement('button');
    b.className = 'btn ' + (n.kind || '');
    if (n.icon) b.innerHTML = `<svg><use href="#${n.icon}"/></svg>`;
    if (n.label) b.insertAdjacentHTML('beforeend', `<span>${esc(n.label)}</span>`);
    if (n.title) b.title = n.title;
    if (n.onClick) b.addEventListener('click', n.onClick);
    host.appendChild(b);
  }
}

function iconBtn(icon, title, onClick) {
  const b = document.createElement('button');
  b.className = 'icon-btn';
  b.title = title;
  b.innerHTML = `<svg><use href="#${icon}"/></svg>`;
  b.addEventListener('click', onClick);
  return b;
}

// ---------------- render ----------------
// A partial re-render (a status change, a tag edit, a delete, a revision) rebuilds one
// piece of the shell from the English source strings. Translate whatever lands in the DOM
// so the interface cannot drift out of Arabic until the next full render or a restart.
let localeObserver = null;
function watchLocale() {
  if (localeObserver) localeObserver.disconnect();
  localeObserver = new MutationObserver((records) => {
    if (getLang() !== 'ar') return;
    for (const rec of records) {
      for (const node of rec.addedNodes) {
        if (node.nodeType === Node.ELEMENT_NODE) applyTranslations(node);
        else if (node.nodeType === Node.TEXT_NODE && node.parentNode) applyTranslations(node.parentNode);
      }
    }
  });
  localeObserver.observe(document.body, { childList: true, subtree: true });
}

async function renderAll() {
  state.currentSave = null;
  setRight(null);
  renderNav();
  renderTree();
  renderTabbar();
  const fn = VIEWS[state.route.name] || dashboardView.render;
  const ctx = makeCtx();
  try {
    await fn(ctx);
  } catch (err) {
    console.error(err);
    ctx.view.innerHTML = `<div class="page"><div class="empty"><h3>Something went wrong</h3><p>${esc(err.message || String(err))}</p></div></div>`;
  }
  // keep the sidebar selection in sync
  renderTree();
  applyTranslations(document.body);
}
function rerender() { renderAll(); }

// ---------------- search palette ----------------
function openPalette(initial = '') {
  const body = document.createElement('div');
  body.innerHTML = `<input class="palette-input" placeholder="Search libraries, topics, lessons, snippets…" value="${esc(initial)}"><div class="palette-results"></div>`;
  const input = body.querySelector('.palette-input');
  const results = body.querySelector('.palette-results');
  let items = [];
  let sel = 0;
  const draw = () => {
    results.innerHTML = '';
    if (!items.length) {
      results.innerHTML = `<div style="padding:14px;color:var(--text-3);font-size:12.5px">${input.value.trim() ? 'No matches' : 'Type to search everything'}</div>`;
      return;
    }
    items.forEach((it, i) => {
      const row = document.createElement('div');
      row.className = 'palette-item' + (i === sel ? ' on' : '');
      row.innerHTML = `<div class="ic"><svg><use href="#${it.type === 'lesson' ? 'i-file' : it.type === 'snippet' ? 'i-code' : it.type === 'topic' ? 'i-list' : it.type === 'capture' ? 'i-bolt' : 'i-folder'}"/></svg></div>
        <div class="tx"><b>${esc(it.title)}</b><span>${esc(it.path || '')}${it.snippet ? ' — ' + esc(it.snippet.slice(0, 90)) : ''}</span></div>`;
      row.addEventListener('click', () => { closeModal(); go(routeForResult(it)); });
      results.appendChild(row);
    });
  };
  const run = async () => {
    const q = input.value.trim();
    if (!q) { items = []; draw(); return; }
    const res = await api.search(q, 30);
    items = res.results;
    sel = 0;
    draw();
  };
  const deb = setTimeout(() => {}, 0);
  let timer = null;
  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 120); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(sel + 1, items.length - 1); draw(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); draw(); }
    else if (e.key === 'Enter') { e.preventDefault(); if (items[sel]) { closeModal(); go(routeForResult(items[sel])); } }
  });
  modal({ title: 'Search', body, wide: false, onMount: () => { input.focus(); input.select(); } });
  if (initial) run();
}

function routeForResult(it) {
  if (it.type === 'lesson') return { name: 'lesson', id: it.id };
  if (it.type === 'topic') return { name: 'topic', id: it.id };
  if (it.type === 'snippet') return { name: 'snippets', focus: it.id };
  if (it.type === 'capture') return { name: 'capture' };
  if (it.type === 'library') return { name: 'library', id: it.id };
  if (it.type === 'category') return { name: 'category', id: it.id };
  return { name: 'dashboard' };
}

// ---------------- shortcuts & resizing ----------------
function bindShortcuts() {
  document.addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); return; }
    if (mod && e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); quickCapture(); return; }
    if (mod && e.key === '\\') { e.preventDefault(); toggleSidebar(); return; }
    if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); if (state.currentSave) state.currentSave(); else toast('Nothing to save'); return; }
    if (e.altKey && e.key === 'ArrowLeft' && state.histIndex > 0) { e.preventDefault(); state.histIndex--; go(state.history[state.histIndex], { push: false }); return; }
    if (e.altKey && e.key === 'ArrowRight' && state.histIndex < state.history.length - 1) { e.preventDefault(); state.histIndex++; go(state.history[state.histIndex], { push: false }); return; }
    if (mod && e.altKey && ['1', '2', '3'].includes(e.key)) {
      const el = document.querySelector('.prose[contenteditable="true"]:focus');
      if (el) { e.preventDefault(); document.execCommand('formatBlock', false, 'h' + e.key); }
    }
  });
}

function toggleSidebar() {
  const collapsed = state.settings.sidebarCollapsed === '1' || state.settings.sidebarCollapsed === 1;
  state.settings.sidebarCollapsed = collapsed ? '0' : '1';
  api.setSettings({ sidebarCollapsed: state.settings.sidebarCollapsed });
  applyLayout();
}

function bindResizers() {
  const app = document.getElementById('app');
  const left = document.getElementById('resizer-left');
  const right = document.getElementById('resizer-right');
  const drag = (el, onMove) => {
    el.addEventListener('mousedown', (e) => {
      e.preventDefault();
      document.body.style.cursor = 'col-resize';
      const move = (ev) => onMove(ev);
      const up = () => {
        document.removeEventListener('mousemove', move);
        document.removeEventListener('mouseup', up);
        document.body.style.cursor = '';
        api.setSettings({ sidebarWidth: state.settings.sidebarWidth, rightPanelWidth: state.settings.rightPanelWidth });
      };
      document.addEventListener('mousemove', move);
      document.addEventListener('mouseup', up);
    });
  };
  drag(left, (ev) => {
    const w = Math.max(210, Math.min(460, ev.clientX));
    state.settings.sidebarWidth = w;
    app.style.setProperty('--sw', w + 'px');
  });
  drag(right, (ev) => {
    const w = Math.max(240, Math.min(520, window.innerWidth - ev.clientX));
    state.settings.rightPanelWidth = w;
    app.style.setProperty('--rw', w + 'px');
  });
}

async function quickCapture() {
  const r = await prompt('Quick capture', [
    { key: 'kind', label: 'Type', type: 'select', value: 'note', options: [
      { value: 'note', label: 'Technical note' }, { value: 'question', label: 'Question' },
      { value: 'snippet', label: 'Code snippet' }, { value: 'idea', label: 'Idea' }, { value: 'reference', label: 'Reference' },
    ] },
    { key: 'title', label: 'Title', value: '', placeholder: 'One line summary' },
    { key: 'body', label: 'Content', type: 'textarea', value: '', placeholder: 'Paste or type anything. You can organise it later.' },
  ], 'Save capture');
  if (!r || (!r.title.trim() && !r.body.trim())) return;
  await api.saveCapture({ kind: r.kind, title: r.title.trim() || 'Untitled capture', body: r.body });
  await loadStats();
  toast('Captured', 'ok');
  if (state.route.name === 'capture') rerender();
}

// ---------------- boot ----------------
async function boot() {
  state.info = await api.info();
  state.settings = state.info.settings || {};
  window.__attachmentsBase = state.info.attachmentsBase;
  // One-time repair: a sidebar collapsed by an older build must not greet the user with an
  // empty window. Open it once, then remember that this version has already done the repair.
  if (state.settings.layoutRepair !== '1.1.1') {
    state.settings.sidebarCollapsed = '0';
    state.settings.layoutRepair = '1.1.1';
    api.setSettings({ sidebarCollapsed: '0', layoutRepair: '1.1.1' });
  }
  setLang(state.settings.lang || 'ar');
  watchLocale();
  try { timer.mount(api, nav); } catch (e) { console.error('[timer] mount failed', e); }
  applyTheme(state.settings.theme || 'dark');
  applyLayout();

  document.getElementById('collapse-sidebar').addEventListener('click', toggleSidebar);
  document.getElementById('search-trigger').addEventListener('click', () => openPalette());
  document.getElementById('new-library').addEventListener('click', newLibrary);
  document.getElementById('quick-capture-btn').addEventListener('click', quickCapture);
  document.getElementById('settings-btn').addEventListener('click', () => go({ name: 'settings' }));

  const themeBtn = iconBtn('i-sun', 'Toggle theme', () => {});
  const applyThemeBtn = () => {
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    themeBtn.innerHTML = `<svg><use href="#${dark ? 'i-sun' : 'i-moon'}"/></svg>`;
    themeBtn.title = dark ? 'Switch to light theme' : 'Switch to dark theme';
  };
  themeBtn.addEventListener('click', () => {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    state.settings.theme = next;
    api.setSettings({ theme: next });
    applyTheme(next);
    applyThemeBtn();
  });
  applyThemeBtn();

  const sidebarBtn = iconBtn('i-list', 'Toggle sidebar', () => toggleSidebar());
  const rightBtn = iconBtn('i-panel', 'Toggle right panel', () => {
    state.rightVisible = !state.rightVisible;
    applyLayout();
    rerender();
  });
  const topRight = document.getElementById('topbar-persist');
  topRight.append(sidebarBtn, themeBtn, rightBtn);

  bindShortcuts();
  bindResizers();
  window.addEventListener('resize', () => applyLayout());

  nav.go = (route) => go(route);
  nav.refresh = () => refreshAll().then(rerender);

  window.__test = { go, state, refreshAll, openPalette, setLang, getLang, applyLocale: () => applyTranslations(document.body) };

  window.ui = {
    toast, modal, prompt, confirm: confirmDialog, closeModal,
    openExternal: (href) => {
      if (/^dl:\/\/lesson\//.test(href)) { go({ name: 'lesson', id: href.replace('dl://lesson/', '') }); return; }
      if (/^https?:/.test(href)) api.openPath(href);
    },
  };

  await refreshAll();
  if (state.info.openError) toast(state.info.openError, 'err');

  // first-run content: if this build ships a starter library, open it so the
  // first thing he sees is day 1, not a collapsed tree.
  const roadmapLibId = state.settings.roadmapLibraryId || '';
  const roadmapLib = roadmapLibId ? state.tree.find((l) => l.id === roadmapLibId) : null;
  if (roadmapLib) {
    state.expanded.add('lib:' + roadmapLib.id);
    const firstCat = (roadmapLib.categories || [])[0];
    if (firstCat) {
      state.expanded.add('cat:' + firstCat.id);
      const firstTopic = (firstCat.topics || [])[0];
      if (firstTopic) state.expanded.add('topic:' + firstTopic.id);
    }
    renderNav();
  } else if (!state.tree.length) {
    // no roadmap and nothing else: create a starter library so the app is never a dead end
    const ar = getLang() === 'ar';
    const lib = await api.createLibrary({
      name: ar ? 'مكتبتي الأولى' : 'My First Library',
      description: ar ? 'قاعدة معرفتك التقنية الشخصية' : 'Your personal technical knowledge base',
      color: '#5b8def',
    });
    const topic = await api.createTopic({
      libraryId: lib.id, categoryId: null,
      name: ar ? 'ابدأ من هنا' : 'Getting started',
      tags: ar ? 'البداية' : 'start here',
    });
    const lesson = await api.createLesson({ topicId: topic.id, title: ar ? 'مرحبًا بك في DevLibrary' : 'Welcome to DevLibrary' });
    const content = ar
      ? `<h2>ما هذا التطبيق</h2><p>مكان واحد لكل ما تتعلمه: دروسك، ملاحظاتك، أكوادك، وتقدّمك. كل شيء على جهازك، ويعمل بدون إنترنت.</p><h3>البنية</h3><ul><li><strong>مكتبة</strong> — مجال كبير مثل «C# و .NET».</li><li><strong>قسم</strong> — مجلد داخل المكتبة، ويتداخل كما تريد.</li><li><strong>موضوع</strong> — مفهوم واحد مثل «LINQ».</li><li><strong>درس</strong> — الملاحظة نفسها، مع أقسام لفهمك وأمثلتك وأسئلة المقابلات.</li></ul><h3>جرّب الآن</h3><ol><li>انسخ شرحًا منسّقًا من ChatGPT والصقه في المحتوى أدناه.</li><li>اضبط «حالة التعلّم» من اللوحة الجانبية.</li><li>افتح <strong>مركز التصدير</strong> لتصنع PDF بشكل كتاب دراسي.</li></ol><div class="callout"><span class="ci">ⓘ</span><div>افتح صفحة <strong>دليل الاستخدام</strong> من القائمة الجانبية لتعرف أفضل طريقة للاستفادة من التطبيق.</div></div>`
      : `<h2>What this app is for</h2><p>One place for everything you learn: lessons, notes, code and progress. Everything stays on this machine and works offline.</p><h3>The structure</h3><ul><li><strong>Library</strong> — a broad subject such as C# and .NET.</li><li><strong>Category</strong> — a folder inside a library, nestable as deep as you like.</li><li><strong>Topic</strong> — one concept, for example LINQ.</li><li><strong>Lesson</strong> — the note itself, with sections for your understanding, examples and interview questions.</li></ul><h3>Try this</h3><ol><li>Copy a formatted explanation from ChatGPT and paste it into the content below.</li><li>Set the learning status from the right panel.</li><li>Open <strong>Export Center</strong> to make a study-book PDF.</li></ol><div class="callout"><span class="ci">ⓘ</span><div>Open the <strong>Guide</strong> page in the sidebar for the best way to use the app.</div></div>`;
    await api.updateLesson(lesson.id, { description: ar ? 'جولة قصيرة في طريقة الاستخدام.' : 'A short tour of how this app is meant to be used.', content });
    state.expanded.add('lib:' + lib.id);
    state.expanded.add('topic:' + topic.id);
    await refreshAll();
  }
  go({ name: 'dashboard' }, { push: false });
}

window.addEventListener('DOMContentLoaded', boot);
window.addEventListener('error', (e) => { console.error(e.error || e.message); });
