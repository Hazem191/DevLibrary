// Libraries, categories and the tree pages.
import { esc, fmtDate, relTime, STATUS, statusChip, emptyState, nav, confirmDialog, prompt, toast } from '../ui.js';

function findLibrary(id) {
  return (window.__appState.tree || []).find((l) => l.id === id);
}
function findCategory(lib, id) {
  const walk = (cats) => {
    for (const c of cats || []) {
      if (c.id === id) return c;
      const r = walk(c.children);
      if (r) return r;
    }
    return null;
  };
  return walk(lib.categories);
}
function countLessons(topicList) {
  return (topicList || []).reduce((a, t) => a + (t.lessons ? t.lessons.length : 0), 0);
}
function statusMix(topics) {
  const counts = {};
  const all = [];
  const collect = (list) => { for (const t of list || []) { for (const l of t.lessons || []) all.push(l); collect(t.children); } };
  collect(topics);
  for (const l of all) counts[l.status] = (counts[l.status] || 0) + 1;
  return { counts, total: all.length };
}

function topicCard(topic, app) {
  const card = document.createElement('div');
  card.className = 'card hoverable';
  const mix = statusMix([topic]);
  const lessons = topic.lessons || [];
  const done = lessons.filter((l) => l.status === 'mastered' || l.status === 'practiced').length;
  card.innerHTML = `
    <div class="row" style="align-items:flex-start">
      <div style="flex:1;min-width:0">
        <div class="row" style="gap:7px">
          ${topic.favorite ? '<svg style="color:var(--amber);width:13px;height:13px"><use href="#i-star"/></svg>' : ''}
          <b style="font-size:14px">${esc(topic.name)}</b>
        </div>
        <div class="hint" style="margin-top:3px;overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical">${esc(topic.description || 'No description')}</div>
      </div>
      <span class="chip">${lessons.length} lesson${lessons.length === 1 ? '' : 's'}</span>
    </div>
    ${mix.total ? `<div class="stack" style="margin-top:12px">${Object.keys(STATUS).map((k) => {
      const v = mix.counts[k] || 0;
      return v ? `<i style="width:${(v / mix.total) * 100}%;background:${STATUS[k].color}"></i>` : '';
    }).join('')}</div>` : ''}
    <div class="row" style="margin-top:10px;gap:6px;flex-wrap:wrap">
      ${(topic.tags || '').split(',').map((t) => t.trim()).filter(Boolean).slice(0, 3).map((t) => `<span class="chip">${esc(t)}</span>`).join('')}
      <span class="spacer"></span>
      <span class="hint">${done}/${lessons.length} done</span>
    </div>`;
  card.addEventListener('click', () => nav.go({ name: 'topic', id: topic.id }));
  return card;
}

export async function renderLibraries(ctx) {
  const { view } = ctx;
  const tree = ctx.app.state.tree;
  ctx.setCrumbs([{ label: 'My Libraries' }]);
  ctx.setActions([{ label: 'New library', icon: 'i-plus', kind: 'primary', onClick: () => ctx.app.newLibrary() }]);

  const page = document.createElement('div');
  page.className = 'page';
  page.innerHTML = `<h1 class="page-title">My Libraries</h1><div class="page-sub">Top level of your knowledge base. Each library holds categories, topics and lessons.</div>`;
  view.innerHTML = '';
  view.appendChild(page);

  if (!tree.length) {
    page.appendChild(emptyState('i-book', 'No libraries yet', 'A library is a broad subject such as C# and .NET, or Databases. Create one and add topics inside it.', 'Create your first library', () => ctx.app.newLibrary()));
    return;
  }
  const grid = document.createElement('div');
  grid.className = 'grid auto';
  grid.style.marginTop = '18px';
  for (const lib of tree) {
    const card = document.createElement('div');
    card.className = 'card hoverable';
    const allLessons = allLessonsOf(lib);
    const lessonCount = allLessons.length;
    const done = allLessons.filter((l) => l.status === 'mastered' || l.status === 'practiced').length;
    const pct = lessonCount ? Math.round((done / lessonCount) * 100) : 0;
    card.innerHTML = `
      <div class="row">
        <span style="width:10px;height:10px;border-radius:3px;background:${esc(lib.color)}"></span>
        <b style="font-size:14.5px;flex:1">${esc(lib.name)}</b>
      </div>
      <div class="hint" style="margin:6px 0 14px;min-height:32px">${esc(lib.description || 'No description')}</div>
      <div class="bar"><i style="width:${pct}%"></i></div>
      <div class="row hint" style="margin-top:8px">
        <span>${lib.categories.length} categories · ${countTopics(lib)} topics</span>
        <span class="spacer"></span>
        <span>${lessonCount} lessons</span>
      </div>`;
    card.addEventListener('click', () => nav.go({ name: 'library', id: lib.id }));
    grid.appendChild(card);
  }
  page.appendChild(grid);
}

function allLessonsOf(node) {
  const out = [];
  for (const t of node.topics || []) out.push(...(t.lessons || []));
  for (const c of node.children || node.categories || []) out.push(...allLessonsOf(c));
  return out;
}

function countTopics(node) {
  let n = (node.topics || []).length;
  for (const c of node.children || node.categories || []) n += countTopics(c);
  return n;
}

export async function renderLibrary(ctx) {
  const { view, route } = ctx;
  const lib = findLibrary(route.id);
  if (!lib) { view.innerHTML = '<div class="page"><div class="empty"><h3>Library not found</h3></div></div>'; return; }
  ctx.setCrumbs([{ label: 'My Libraries', route: { name: 'libraries' } }, { label: lib.name }]);
  ctx.setActions([
    { label: 'New category', icon: 'i-folder', onClick: () => ctx.app.newCategory(lib.id, null) },
    { label: 'New topic', icon: 'i-plus', onClick: () => ctx.app.newTopic(lib.id, null) },
    { label: 'Export', icon: 'i-export', kind: 'primary', onClick: () => nav.go({ name: 'export', scope: { type: 'library', id: lib.id } }) },
  ]);

  const allLessons = allLessonsOf(lib);
  const done = allLessons.filter((l) => l.status === 'mastered' || l.status === 'practiced').length;

  const page = document.createElement('div');
  page.className = 'page';
  page.innerHTML = `
    <div class="row" style="align-items:flex-start">
      <div style="flex:1">
        <h1 class="page-title"><span style="width:12px;height:12px;border-radius:3px;background:${esc(lib.color)};display:inline-block"></span>${esc(lib.name)}</h1>
        <div class="page-sub">${esc(lib.description || 'No description')}</div>
      </div>
      <div class="row" style="gap:6px">
        <button class="btn ghost" id="edit-lib">Rename</button>
        <button class="btn ghost danger" id="del-lib">Delete</button>
      </div>
    </div>
    <div class="grid c4" style="margin-top:18px">
      <div class="stat"><div class="k">Categories</div><div class="v">${lib.categories.length}</div></div>
      <div class="stat"><div class="k">Topics</div><div class="v">${countTopics(lib)}</div></div>
      <div class="stat"><div class="k">Lessons</div><div class="v">${allLessons.length}</div></div>
      <div class="stat"><div class="k">Completed</div><div class="v">${done}<small> / ${allLessons.length}</small></div><div class="bar green" style="margin-top:10px"><i style="width:${allLessons.length ? Math.round((done / allLessons.length) * 100) : 0}%"></i></div></div>
    </div>
    <div class="section-title">Categories<div class="line"></div><button class="btn sm" id="add-cat">Add category</button></div>
    <div id="cats"></div>
    <div class="section-title">Topics without a category<div class="line"></div></div>
    <div id="topics" class="grid auto"></div>
  `;
  view.innerHTML = '';
  view.appendChild(page);

  page.querySelector('#edit-lib').addEventListener('click', async () => {
    const r = await prompt('Edit library', [
      { key: 'name', label: 'Name', value: lib.name },
      { key: 'description', label: 'Description', type: 'textarea', value: lib.description || '' },
      { key: 'color', label: 'Colour', value: lib.color || '#5b8def', hint: 'Any CSS colour, e.g. #5b8def' },
    ], 'Save');
    if (r) { await ctx.app.api.updateLibrary(lib.id, r); await ctx.app.refreshAll(); ctx.app.go({ name: 'library', id: lib.id }); }
  });
  page.querySelector('#del-lib').addEventListener('click', async () => {
    const ok = await confirmDialog('Delete library?', `“${lib.name}” and everything inside it will be deleted.`, 'Delete library');
    if (ok) { await ctx.app.api.deleteLibrary(lib.id); await ctx.app.refreshAll(); nav.go({ name: 'libraries' }); toast('Library deleted'); }
  });
  page.querySelector('#add-cat').addEventListener('click', () => ctx.app.newCategory(lib.id, null));

  const catsHost = page.querySelector('#cats');
  if (!lib.categories.length) catsHost.innerHTML = '<div class="hint">No categories yet. Categories group topics and can nest as deep as you need.</div>';
  for (const cat of lib.categories) catsHost.appendChild(categoryBlock(cat, ctx, lib.id, 0));

  const topicsHost = page.querySelector('#topics');
  if (!lib.topics.length) topicsHost.innerHTML = '<div class="hint">Every topic belongs to a category, or sits directly in the library like these do.</div>';
  for (const t of lib.topics) topicsHost.appendChild(topicCard(t, ctx.app));
}

function categoryBlock(cat, ctx, libraryId, depth) {
  const wrap = document.createElement('div');
  wrap.className = 'card pad-sm';
  wrap.style.marginBottom = '10px';
  const topics = cat.topics || [];
  const kids = cat.children || [];
  const lessons = countLessons(topics);
  wrap.innerHTML = `
    <div class="row">
      <svg style="color:var(--text-3)"><use href="#i-folder"/></svg>
      <b style="font-size:13.5px">${esc(cat.name)}</b>
      <span class="chip">${topics.length} topics</span>
      <span class="chip">${lessons} lessons</span>
      <span class="spacer"></span>
      <button class="btn sm ghost" data-add>Add topic</button>
      <button class="btn sm ghost" data-sub>Subcategory</button>
    </div>
    <div class="hint" style="margin-top:4px">${esc(cat.description || '')}</div>
    <div data-body style="margin-top:10px"></div>`;
  const body = wrap.querySelector('[data-body]');
  if (!topics.length && !kids.length) body.innerHTML = '<div class="hint">Empty category.</div>';
  const grid = document.createElement('div');
  grid.className = 'grid auto';
  for (const t of topics) grid.appendChild(topicCard(t, ctx.app));
  if (topics.length) body.appendChild(grid);
  for (const k of kids) body.appendChild(categoryBlock(k, ctx, libraryId, depth + 1));
  wrap.querySelector('[data-add]').addEventListener('click', () => ctx.app.newTopic(libraryId, cat.id));
  wrap.querySelector('[data-sub]').addEventListener('click', () => ctx.app.newCategory(libraryId, cat.id));
  const title = wrap.querySelector('b');
  title.style.cursor = 'pointer';
  title.addEventListener('click', () => nav.go({ name: 'category', id: cat.id }));
  return wrap;
}

export async function renderCategory(ctx) {
  const { view, route } = ctx;
  const tree = ctx.app.state.tree;
  let lib = null, cat = null;
  for (const l of tree) {
    const c = findCategory(l, route.id);
    if (c) { lib = l; cat = c; break; }
  }
  if (!cat) { view.innerHTML = '<div class="page"><div class="empty"><h3>Category not found</h3></div></div>'; return; }
  ctx.setCrumbs([
    { label: 'My Libraries', route: { name: 'libraries' } },
    { label: lib.name, route: { name: 'library', id: lib.id } },
    { label: cat.name },
  ]);
  ctx.setActions([
    { label: 'New topic', icon: 'i-plus', kind: 'primary', onClick: () => ctx.app.newTopic(lib.id, cat.id) },
    { label: 'Export', icon: 'i-export', onClick: () => nav.go({ name: 'export', scope: { type: 'category', id: cat.id } }) },
  ]);

  const allLessons = allLessonsOf(cat);
  const page = document.createElement('div');
  page.className = 'page';
  page.innerHTML = `
    <div class="row" style="align-items:flex-start">
      <div style="flex:1">
        <h1 class="page-title"><svg style="color:var(--text-3);width:20px;height:20px"><use href="#i-folder"/></svg>${esc(cat.name)}</h1>
        <div class="page-sub">${esc(cat.description || 'Category')} · ${allLessons.length} lessons</div>
      </div>
      <div class="row" style="gap:6px">
        <button class="btn ghost" id="edit-cat">Rename</button>
        <button class="btn ghost danger" id="del-cat">Delete</button>
      </div>
    </div>
    <div class="section-title">Topics<div class="line"></div></div>
    <div id="topics" class="grid auto"></div>
    <div id="subcats"></div>`;
  view.innerHTML = '';
  view.appendChild(page);

  const host = page.querySelector('#topics');
  if (!(cat.topics || []).length) host.innerHTML = '<div class="hint">No topics in this category yet.</div>';
  for (const t of cat.topics || []) host.appendChild(topicCard(t, ctx.app));
  const sub = page.querySelector('#subcats');
  for (const k of cat.children || []) sub.appendChild(categoryBlock(k, ctx, lib.id, 1));

  page.querySelector('#edit-cat').addEventListener('click', async () => {
    const r = await prompt('Edit category', [
      { key: 'name', label: 'Name', value: cat.name },
      { key: 'description', label: 'Description', type: 'textarea', value: cat.description || '' },
    ], 'Save');
    if (r) { await ctx.app.api.updateCategory(cat.id, r); await ctx.app.refreshAll(); ctx.app.go({ name: 'category', id: cat.id }); }
  });
  page.querySelector('#del-cat').addEventListener('click', async () => {
    const ok = await confirmDialog('Delete category?', `“${cat.name}” plus its topics and lessons will be deleted.`, 'Delete category');
    if (ok) { await ctx.app.api.deleteCategory(cat.id); await ctx.app.refreshAll(); nav.go({ name: 'library', id: lib.id }); toast('Category deleted'); }
  });
}
