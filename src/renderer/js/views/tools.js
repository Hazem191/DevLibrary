// Tools: topics, favorites, search, snippets, revision, analytics, capture, export, settings, relationships.
import { esc, fmtDate, fmtDateTime, relTime, daysUntil, STATUS, STATUS_ORDER, statusChip, emptyState, nav, confirmDialog, prompt, toast } from '../ui.js';

const LANGS = ['plaintext', 'csharp', 'javascript', 'typescript', 'python', 'java', 'cpp', 'c', 'sql', 'bash', 'json', 'xml', 'css', 'go', 'rust', 'php', 'ruby', 'kotlin', 'swift', 'dart'];

function allTopics() {
  const out = [];
  const walk = (nodes, lib, path) => {
    for (const n of nodes || []) {
      if (n.lessons) out.push({ ...n, library: lib, path });
      walk(n.children || n.topics, lib, n.name ? path.concat(n.name) : path);
    }
  };
  for (const lib of window.__appState.tree) {
    for (const t of lib.topics || []) out.push({ ...t, library: lib, path: [lib.name] });
    walk(lib.categories || [], lib, [lib.name]);
  }
  return out;
}
function allLessons() {
  const out = [];
  const walkTopics = (topics, ctxPath) => {
    for (const t of topics || []) {
      for (const l of t.lessons || []) out.push({ ...l, topicName: t.name, path: ctxPath.concat(t.name).join(' › ') });
      walkTopics(t.children, ctxPath);
    }
  };
  for (const lib of window.__appState.tree) {
    walkTopics(lib.topics, [lib.name]);
    const walkCats = (cats, path) => {
      for (const c of cats || []) {
        walkTopics(c.topics, path.concat(c.name));
        walkCats(c.children, path.concat(c.name));
      }
    };
    walkCats(lib.categories, [lib.name]);
  }
  return out;
}

// ---------------- all topics ----------------
export async function renderAllTopics(ctx) {
  const { view } = ctx;
  const topics = allTopics();
  ctx.setCrumbs([{ label: 'All Topics' }]);
  ctx.setActions([{ label: 'New library', icon: 'i-plus', kind: 'primary', onClick: () => ctx.app.newLibrary() }]);

  const page = document.createElement('div');
  page.className = 'page';
  page.innerHTML = `
    <h1 class="page-title">All Topics</h1>
    <div class="page-sub">${topics.length} topics across ${window.__appState.tree.length} libraries</div>
    <div class="row" style="margin:16px 0">
      <input class="input" id="q" placeholder="Filter by name, tag or library…" style="max-width:340px">
      <select class="select" id="sort" style="max-width:190px">
        <option value="recent">Recently updated</option>
        <option value="name">Name</option>
        <option value="lessons">Most lessons</option>
        <option value="progress">Least complete</option>
      </select>
    </div>
    <div class="card pad-sm" id="list"></div>`;
  view.innerHTML = '';
  view.appendChild(page);

  const draw = () => {
    const q = page.querySelector('#q').value.toLowerCase();
    const sort = page.querySelector('#sort').value;
    let items = topics.filter((t) => (t.name + ' ' + (t.tags || '') + ' ' + (t.library ? t.library.name : '') + ' ' + t.path.join(' ')).toLowerCase().includes(q));
    const doneOf = (t) => (t.lessons || []).filter((l) => l.status === 'mastered' || l.status === 'practiced').length;
    if (sort === 'name') items.sort((a, b) => a.name.localeCompare(b.name));
    else if (sort === 'lessons') items.sort((a, b) => (b.lessons || []).length - (a.lessons || []).length);
    else if (sort === 'progress') items.sort((a, b) => (doneOf(a) / ((a.lessons || []).length || 1)) - (doneOf(b) / ((b.lessons || []).length || 1)));
    else items.sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));

    const host = page.querySelector('#list');
    host.innerHTML = items.length ? '' : '<div class="hint" style="padding:10px">No topics match.</div>';
    for (const t of items) {
      const row = document.createElement('div');
      row.className = 'list-row';
      const n = (t.lessons || []).length;
      const done = doneOf(t);
      row.innerHTML = `
        <span style="width:8px;height:8px;border-radius:2px;background:${esc(t.library ? t.library.color : '#5b8def')};flex:none"></span>
        <div class="t"><b>${t.favorite ? '<svg style="width:11px;height:11px;color:var(--amber);vertical-align:-1px"><use href="#i-star"/></svg> ' : ''}${esc(t.name)}</b><span>${esc(t.path.join(' › '))}</span></div>
        <span class="chip">${n} lesson${n === 1 ? '' : 's'}</span>
        <span class="hint" style="width:80px;text-align:right">${done}/${n}</span>`;
      row.addEventListener('click', () => nav.go({ name: 'topic', id: t.id }));
      host.appendChild(row);
    }
  };
  page.querySelector('#q').addEventListener('input', draw);
  page.querySelector('#sort').addEventListener('change', draw);
  draw();
}

export async function renderFavorites(ctx) {
  const { view } = ctx;
  const topics = allTopics().filter((t) => t.favorite);
  ctx.setCrumbs([{ label: 'Favorites' }]);
  ctx.setActions([]);
  const page = document.createElement('div');
  page.className = 'page';
  page.innerHTML = `<h1 class="page-title">Favorites</h1><div class="page-sub">Topics you starred for quick access</div>`;
  view.innerHTML = '';
  view.appendChild(page);
  if (!topics.length) {
    page.appendChild(emptyState('i-star', 'No favorites yet', 'Star a topic from its page or right-click it in the sidebar, and it will show up here.', null, null));
    return;
  }
  const host = document.createElement('div');
  host.className = 'card pad-sm';
  host.style.marginTop = '16px';
  for (const t of topics) {
    const row = document.createElement('div');
    row.className = 'list-row';
    row.innerHTML = `<svg style="color:var(--amber)"><use href="#i-star"/></svg><div class="t"><b>${esc(t.name)}</b><span>${esc(t.path.join(' › '))}</span></div><span class="chip">${(t.lessons || []).length} lessons</span>`;
    row.addEventListener('click', () => nav.go({ name: 'topic', id: t.id }));
    host.appendChild(row);
  }
  page.appendChild(host);
}

// ---------------- search ----------------
export async function renderSearch(ctx) {
  const { view, route } = ctx;
  ctx.setCrumbs([{ label: 'Search' }]);
  ctx.setActions([]);
  const page = document.createElement('div');
  page.className = 'page';
  page.innerHTML = `
    <h1 class="page-title">Search</h1>
    <div class="page-sub">Full text across lessons, topics, snippets and captures. Use Ctrl+K from anywhere.</div>
    <div class="row" style="margin:16px 0">
      <input class="input" id="q" placeholder="Search everything…" style="max-width:520px" value="${esc(route.q || '')}">
    </div>
    <div id="results"></div>`;
  view.innerHTML = '';
  view.appendChild(page);
  const input = page.querySelector('#q');
  const results = page.querySelector('#results');
  const run = async () => {
    const q = input.value.trim();
    if (!q) { results.innerHTML = '<div class="hint">Type to search.</div>'; return; }
    const res = await ctx.app.api.search(q, 100);
    if (!res.results.length) { results.innerHTML = '<div class="empty"><h3>No matches</h3><p>Try fewer or different words.</p></div>'; return; }
    const groups = { lesson: 'Lessons', topic: 'Topics', snippet: 'Snippets', capture: 'Captures', library: 'Libraries', category: 'Categories' };
    results.innerHTML = '';
    for (const [type, label] of Object.entries(groups)) {
      const items = res.results.filter((r) => r.type === type);
      if (!items.length) continue;
      const sec = document.createElement('div');
      sec.innerHTML = `<div class="section-title">${label} (${items.length})<div class="line"></div></div>`;
      const card = document.createElement('div');
      card.className = 'card pad-sm';
      for (const it of items) {
        const row = document.createElement('div');
        row.className = 'list-row';
        row.innerHTML = `<div class="t"><b>${esc(it.title)}</b><span>${esc(it.path || '')}${it.snippet ? ' — ' + esc(it.snippet) : ''}</span></div>`;
        row.addEventListener('click', () => {
          if (type === 'lesson') nav.go({ name: 'lesson', id: it.id });
          else if (type === 'topic') nav.go({ name: 'topic', id: it.id });
          else if (type === 'snippet') nav.go({ name: 'snippets', focus: it.id });
          else if (type === 'capture') nav.go({ name: 'capture' });
          else if (type === 'library') nav.go({ name: 'library', id: it.id });
          else if (type === 'category') nav.go({ name: 'category', id: it.id });
        });
        card.appendChild(row);
      }
      sec.appendChild(card);
      results.appendChild(sec);
    }
  };
  let t = null;
  input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(run, 160); });
  if (route.q) run(); else input.focus();
}

// ---------------- snippets ----------------
export async function renderSnippets(ctx) {
  const { view, route } = ctx;
  const snippets = await ctx.app.api.listSnippets();
  const topics = allTopics();
  ctx.setCrumbs([{ label: 'Code Snippets' }]);
  ctx.setActions([{ label: 'New snippet', icon: 'i-plus', kind: 'primary', onClick: () => editSnippet(null, ctx) }]);

  const page = document.createElement('div');
  page.className = 'page wide';
  page.innerHTML = `
    <h1 class="page-title">Code Snippets</h1>
    <div class="page-sub">${snippets.length} snippets · independent from lessons, searchable, copy with one click</div>
    <div class="row" style="margin:16px 0">
      <input class="input" id="q" placeholder="Filter snippets…" style="max-width:320px">
      <select class="select" id="lang" style="max-width:180px"><option value="">All languages</option>${[...new Set(snippets.map((s) => s.language))].map((l) => `<option>${esc(l)}</option>`).join('')}</select>
    </div>
    <div class="snip-grid" id="grid"></div>`;
  view.innerHTML = '';
  view.appendChild(page);

  const draw = () => {
    const q = page.querySelector('#q').value.toLowerCase();
    const lang = page.querySelector('#lang').value;
    const host = page.querySelector('#grid');
    host.innerHTML = '';
    const items = snippets.filter((s) => (!lang || s.language === lang) && (s.title + ' ' + s.description + ' ' + s.code + ' ' + s.tags).toLowerCase().includes(q));
    if (!items.length) {
      host.innerHTML = '';
      host.appendChild(emptyState('i-code', 'No snippets yet', 'Keep the pieces of code you look up again and again here: LINQ chains, EF configurations, SQL patterns.', 'Create a snippet', () => editSnippet(null, ctx)));
      return;
    }
    for (const s of items) {
      const card = document.createElement('div');
      card.className = 'snip';
      card.dataset.id = s.id;
      card.innerHTML = `
        <div class="snip-head"><svg style="color:var(--text-3)"><use href="#i-code"/></svg><b>${esc(s.title)}</b><span class="chip blue">${esc(s.language)}</span></div>
        <pre>${esc(s.code || '')}</pre>
        <div class="snip-foot">
          <span>${esc(s.tags || '')}</span><span class="spacer" style="flex:1"></span>
          <button class="btn sm ghost" data-copy>Copy</button>
          <button class="btn sm ghost" data-edit>Edit</button>
          <button class="btn sm ghost danger" data-del>Delete</button>
        </div>`;
      card.querySelector('[data-copy]').addEventListener('click', async (e) => { e.stopPropagation(); await ctx.app.api.copyText(s.code || ''); toast('Copied to clipboard', 'ok'); });
      card.querySelector('[data-edit]').addEventListener('click', (e) => { e.stopPropagation(); editSnippet(s, ctx); });
      card.querySelector('[data-del]').addEventListener('click', async (e) => {
        e.stopPropagation();
        if (await confirmDialog('Delete snippet?', `“${s.title}” will be removed.`, 'Delete')) {
          await ctx.app.api.deleteSnippet(s.id); nav.go({ name: 'snippets' }); toast('Snippet deleted');
        }
      });
      host.appendChild(card);
    }
    if (route.focus) {
      const el = host.querySelector('[data-id="' + route.focus + '"]');
      if (el) el.scrollIntoView({ block: 'center' });
    }
  };
  page.querySelector('#q').addEventListener('input', draw);
  page.querySelector('#lang').addEventListener('change', draw);
  draw();
}

function editSnippet(snippet, ctx) {
  const topics = allTopics();
  const body = document.createElement('div');
  body.innerHTML = `
    <div class="field"><label>Title</label><input class="input" id="s-title" value="${esc(snippet ? snippet.title : '')}" placeholder="e.g. Group by multiple keys with LINQ"></div>
    <div class="row" style="gap:10px">
      <div class="field" style="flex:1"><label>Language</label><select class="select" id="s-lang">${LANGS.map((l) => `<option ${snippet && snippet.language === l ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="field" style="flex:1"><label>Tags</label><input class="input" id="s-tags" value="${esc(snippet ? snippet.tags : '')}" placeholder="linq, group"></div>
    </div>
    <div class="field"><label>Code</label><textarea class="textarea" id="s-code" style="min-height:190px;font-family:var(--mono);font-size:12.5px" spellcheck="false">${esc(snippet ? snippet.code : '')}</textarea></div>
    <div class="field"><label>Description</label><textarea class="textarea" id="s-desc" style="min-height:60px">${esc(snippet ? snippet.description : '')}</textarea></div>
    <div class="field"><label>Related topic</label><select class="select" id="s-topic"><option value="">None</option>${topics.map((t) => `<option value="${t.id}" ${snippet && snippet.topic_id === t.id ? 'selected' : ''}>${esc(t.path.join(' › ') + ' › ' + t.name)}</option>`).join('')}</select></div>`;
  window.ui.modal({
    title: snippet ? 'Edit snippet' : 'New snippet',
    body,
    wide: true,
    actions: [
      { label: 'Cancel', kind: 'ghost', onClick: ({ close }) => close() },
      { label: 'Save', kind: 'primary', onClick: async ({ close }) => {
        const payload = {
          id: snippet ? snippet.id : undefined,
          title: body.querySelector('#s-title').value.trim() || 'Untitled snippet',
          language: body.querySelector('#s-lang').value,
          code: body.querySelector('#s-code').value,
          description: body.querySelector('#s-desc').value,
          tags: body.querySelector('#s-tags').value,
          topic_id: body.querySelector('#s-topic').value || null,
        };
        await ctx.app.api.saveSnippet(payload);
        close();
        nav.go({ name: 'snippets' });
        toast('Snippet saved', 'ok');
      } },
    ],
  });
}

// ---------------- revision ----------------
export async function renderRevision(ctx) {
  const { view } = ctx;
  const data = await ctx.app.api.revisionOverview();
  ctx.setCrumbs([{ label: 'Revision Center' }]);
  ctx.setActions([]);
  const page = document.createElement('div');
  page.className = 'page';
  const total = data.overdue.length + data.dueToday.length + data.upcoming.length;
  page.innerHTML = `
    <h1 class="page-title">Revision Center</h1>
    <div class="page-sub">${data.overdue.length} overdue · ${data.dueToday.length} due today · ${data.upcoming.length} upcoming</div>
    <div class="grid c3" style="margin-top:18px">
      <div class="stat"><div class="k">Overdue</div><div class="v" style="color:var(--red)">${data.overdue.length}</div></div>
      <div class="stat"><div class="k">Due today</div><div class="v" style="color:var(--amber)">${data.dueToday.length}</div></div>
      <div class="stat"><div class="k">Scheduled ahead</div><div class="v">${data.upcoming.length}</div><div class="hint" style="margin-top:6px">Intervals: ${data.intervals.join(', ')} days</div></div>
    </div>
    <div class="section-title">Needs attention<div class="line"></div></div>
    <div class="card pad-sm" id="due"></div>
    <div class="section-title">Upcoming<div class="line"></div></div>
    <div class="card pad-sm" id="upcoming"></div>
    <div class="section-title">Revision history<div class="line"></div></div>
    <div class="card pad-sm" id="history"></div>`;
  view.innerHTML = '';
  view.appendChild(page);

  const row = (item) => {
    const r = document.createElement('div');
    r.className = 'list-row';
    const d = daysUntil(item.next_revision);
    r.innerHTML = `
      <span class="badge-dot" style="background:${(STATUS[item.status] || {}).color}"></span>
      <div class="t"><b>${esc(item.title)}</b><span>${esc(item.libName)} · ${esc(item.topicName)}</span></div>
      <span class="chip ${d < 0 ? 'red' : d === 0 ? 'amber' : ''}">${d < 0 ? Math.abs(d) + 'd overdue' : d === 0 ? 'today' : 'in ' + d + 'd'}</span>
      <button class="btn sm" data-go>Open</button>
      <button class="btn sm primary" data-done>Revised</button>`;
    r.querySelector('[data-go]').addEventListener('click', (e) => { e.stopPropagation(); nav.go({ name: 'lesson', id: item.id }); });
    r.querySelector('[data-done]').addEventListener('click', async (e) => {
      e.stopPropagation();
      await ctx.app.api.completeRevision({ lessonId: item.id, understanding: item.understanding || 0, note: '' });
      nav.go({ name: 'revision' });
      toast('Marked revised, next date set', 'ok');
    });
    r.addEventListener('click', () => nav.go({ name: 'lesson', id: item.id }));
    return r;
  };

  const dueHost = page.querySelector('#due');
  const dueItems = [...data.overdue, ...data.dueToday];
  if (!dueItems.length) dueHost.innerHTML = '<div class="hint" style="padding:8px">Nothing due. Good place to be.</div>';
  for (const it of dueItems) dueHost.appendChild(row(it));

  const upHost = page.querySelector('#upcoming');
  if (!data.upcoming.length) upHost.innerHTML = '<div class="hint" style="padding:8px">Nothing scheduled yet. Set a next revision date on a lesson, or mark a lesson mastered to start a schedule.</div>';
  for (const it of data.upcoming.slice(0, 15)) upHost.appendChild(row(it));

  const histHost = page.querySelector('#history');
  if (!data.history.length) histHost.innerHTML = '<div class="hint" style="padding:8px">No revisions recorded yet.</div>';
  for (const h of data.history) {
    const r = document.createElement('div');
    r.className = 'list-row';
    r.innerHTML = `<svg style="color:var(--green)"><use href="#i-check"/></svg><div class="t"><b>${esc(h.lessonTitle)}</b><span>${fmtDateTime(h.completed_at)}${h.note ? ' · ' + esc(h.note) : ''}</span></div><span class="hint">understanding ${h.understanding || '—'}/5</span>`;
    r.addEventListener('click', () => nav.go({ name: 'lesson', id: h.lesson_id }));
    histHost.appendChild(r);
  }
}

// ---------------- analytics ----------------
export async function renderAnalytics(ctx) {
  const { view } = ctx;
  const s = await ctx.app.api.stats();
  ctx.setCrumbs([{ label: 'Learning Analytics' }]);
  ctx.setActions([]);
  const totalAll = Object.values(s.byStatus).reduce((a, b) => a + b, 0);
  const page = document.createElement('div');
  page.className = 'page';
  page.innerHTML = `
    <h1 class="page-title">Learning Analytics</h1>
    <div class="page-sub">Where the knowledge base stands, per library and per category</div>
    <div class="grid c4" style="margin-top:18px">
      <div class="stat"><div class="k">Total lessons</div><div class="v">${totalAll}</div></div>
      <div class="stat"><div class="k">Mastered</div><div class="v">${s.byStatus.mastered || 0}</div></div>
      <div class="stat"><div class="k">Needs revision</div><div class="v" style="color:var(--red)">${s.byStatus.needs_revision || 0}</div></div>
      <div class="stat"><div class="k">Not started</div><div class="v">${s.byStatus.not_started || 0}</div></div>
    </div>
    <div class="section-title">Status distribution<div class="line"></div></div>
    <div class="card"><div class="stack" style="height:14px">
      ${STATUS_ORDER.map((k) => (s.byStatus[k] ? `<i style="width:${(s.byStatus[k] / (totalAll || 1)) * 100}%;background:${STATUS[k].color}"></i>` : '')).join('')}
    </div>
    <div class="legend" style="margin-top:12px">${STATUS_ORDER.map((k) => `<span><i style="background:${STATUS[k].color}"></i>${STATUS[k].label} ${s.byStatus[k] || 0}</span>`).join('')}</div></div>
    <div class="section-title">By library<div class="line"></div></div>
    <div class="card pad-sm" id="libs"></div>
    <div class="section-title">By category<div class="line"></div></div>
    <div class="card pad-sm" id="cats"></div>`;
  view.innerHTML = '';
  view.appendChild(page);

  const libs = page.querySelector('#libs');
  for (const lib of s.perLibrary) {
    const pct = lib.lessons ? Math.round((lib.done / lib.lessons) * 100) : 0;
    const r = document.createElement('div');
    r.className = 'list-row';
    r.innerHTML = `<span class="badge-dot" style="background:${esc(lib.color)}"></span>
      <div class="t"><b>${esc(lib.name)}</b><span>${lib.topics} topics · ${lib.categories} categories</span></div>
      <div class="bar" style="width:200px"><i style="width:${pct}%"></i></div>
      <span class="hint" style="width:120px;text-align:right">${lib.done}/${lib.lessons} · ${pct}%</span>`;
    r.addEventListener('click', () => nav.go({ name: 'library', id: lib.id }));
    libs.appendChild(r);
  }
  const cats = page.querySelector('#cats');
  if (!s.perStatusByCategory.length) cats.innerHTML = '<div class="hint" style="padding:8px">No categories yet.</div>';
  for (const c of s.perStatusByCategory) {
    const pct = c.total ? Math.round(((c.done || 0) / c.total) * 100) : 0;
    const r = document.createElement('div');
    r.className = 'list-row';
    r.innerHTML = `<div class="t"><b>${esc(c.name)}</b><span>${esc(c.libName)}</span></div>
      <div class="bar" style="width:200px"><i style="width:${pct}%"></i></div>
      <span class="hint" style="width:120px;text-align:right">${c.done || 0}/${c.total || 0} · ${pct}%</span>`;
    r.addEventListener('click', () => nav.go({ name: 'category', id: c.id }));
    cats.appendChild(r);
  }
}

// ---------------- quick capture ----------------
export async function renderCapture(ctx) {
  const { view } = ctx;
  const captures = await ctx.app.api.listCaptures(false);
  ctx.setCrumbs([{ label: 'Quick Capture' }]);
  ctx.setActions([]);
  const page = document.createElement('div');
  page.className = 'page';
  page.innerHTML = `
    <h1 class="page-title">Quick Capture</h1>
    <div class="page-sub">Get a thought out of your head now, organise it later. Ctrl+Shift+K from anywhere.</div>
    <div class="card" style="margin-top:16px">
      <div class="row" style="gap:10px;margin-bottom:10px">
        <select class="select" id="kind" style="max-width:200px">
          <option value="note">Technical note</option><option value="question">Question</option>
          <option value="snippet">Code snippet</option><option value="idea">Idea</option><option value="reference">Reference</option>
        </select>
        <input class="input" id="title" placeholder="Title" style="flex:1">
      </div>
      <textarea class="textarea" id="body" placeholder="Paste or type anything…" style="min-height:110px"></textarea>
      <div class="row" style="margin-top:10px"><span class="spacer"></span><button class="btn primary" id="save">Save capture</button></div>
    </div>
    <div class="section-title">Inbox (${captures.length})<div class="line"></div></div>
    <div id="inbox"></div>`;
  view.innerHTML = '';
  view.appendChild(page);

  page.querySelector('#save').addEventListener('click', async () => {
    const title = page.querySelector('#title').value.trim();
    const body = page.querySelector('#body').value.trim();
    if (!title && !body) { toast('Nothing to capture', 'err'); return; }
    await ctx.app.api.saveCapture({ kind: page.querySelector('#kind').value, title: title || 'Untitled capture', body });
    await ctx.app.loadStats();
    nav.go({ name: 'capture' });
    toast('Captured', 'ok');
  });

  const inbox = page.querySelector('#inbox');
  if (!captures.length) {
    inbox.innerHTML = '<div class="empty"><h3>Inbox is empty</h3><p>Captures land here until you file them into a lesson.</p></div>';
  }
  for (const c of captures) {
    const card = document.createElement('div');
    card.className = 'card';
    card.style.marginBottom = '10px';
    card.innerHTML = `
      <div class="row"><span class="chip purple">${esc(c.kind)}</span><b style="flex:1">${esc(c.title)}</b><span class="hint">${relTime(c.created_at)}</span></div>
      <div style="margin:8px 0 10px;font-size:13px;color:var(--text-2);white-space:pre-wrap">${esc((c.body || '').slice(0, 400))}</div>
      <div class="row"><span class="spacer"></span>
        <button class="btn sm" data-file>File into a lesson</button>
        <button class="btn sm ghost" data-snip>Make a snippet</button>
        <button class="btn sm ghost danger" data-del>Delete</button>
      </div>`;
    card.querySelector('[data-del]').addEventListener('click', async () => {
      await ctx.app.api.deleteCapture(c.id); nav.go({ name: 'capture' }); toast('Capture deleted');
    });
    card.querySelector('[data-snip]').addEventListener('click', async () => {
      await ctx.app.api.saveSnippet({ title: c.title, code: c.body, language: 'plaintext', description: '' });
      await ctx.app.api.markCaptureProcessed(c.id, null);
      await ctx.app.loadStats();
      nav.go({ name: 'snippets' });
      toast('Saved as snippet', 'ok');
    });
    card.querySelector('[data-file]').addEventListener('click', async () => {
      const topics = allTopics();
      const body = document.createElement('div');
      body.innerHTML = `<div class="field"><label>Topic</label><select class="select" id="t">${topics.map((t) => `<option value="${t.id}">${esc(t.path.join(' › ') + ' › ' + t.name)}</option>`).join('')}</select></div>
        <div class="field"><label>Lesson title</label><input class="input" id="lt" value="${esc(c.title)}"></div>`;
      window.ui.modal({
        title: 'File capture into a lesson', body,
        actions: [
          { label: 'Cancel', kind: 'ghost', onClick: ({ close }) => close() },
          { label: 'Create lesson', kind: 'primary', onClick: async ({ close }) => {
            const topicId = body.querySelector('#t').value;
            const title = body.querySelector('#lt').value.trim() || c.title;
            const lesson = await ctx.app.api.createLesson({ topicId, title });
            await ctx.app.api.updateLesson(lesson.id, { content: '<p>' + esc(c.body).replace(/\n/g, '<br>') + '</p>' });
            await ctx.app.api.markCaptureProcessed(c.id, lesson.id);
            await ctx.app.refreshAll();
            close();
            nav.go({ name: 'lesson', id: lesson.id });
            toast('Filed into a new lesson', 'ok');
          } },
        ],
      });
    });
    inbox.appendChild(card);
  }
}

// ---------------- export ----------------
const OPTION_DEFAULTS = { fontSize: '', lineHeight: '', margin: '', includeToc: true, includeMeta: true, pageNumbers: true, headerFooter: true, font: '', accent: '' };

export async function renderExport(ctx) {
  const { view, route } = ctx;
  const templates = await ctx.app.api.templates();
  const tplList = Object.values(templates);
  const state = {
    scope: route.scope || { type: 'library', id: (window.__appState.tree[0] || {}).id },
    template: window.__appState.settings.defaultTemplate || 'standard',
    options: {},
    selectedLessons: [],
  };
  if (state.scope && state.scope.type === 'selected') state.scope = { type: 'library', id: (window.__appState.tree[0] || {}).id };

  ctx.setCrumbs([{ label: 'Export Center' }]);
  ctx.setActions([]);

  const page = document.createElement('div');
  page.className = 'page';
  page.innerHTML = `
    <h1 class="page-title">Export Center</h1>
    <div class="page-sub">Print-ready documents from any part of the knowledge base</div>
    <div class="split-2" style="margin-top:18px">
      <div>
        <div class="section-title" style="margin-top:0">1 · What to export<div class="line"></div></div>
        <div class="card">
          <div class="row" style="gap:10px;flex-wrap:wrap">
            <select class="select" id="scope-type" style="max-width:170px">
              <option value="library">Whole library</option>
              <option value="category">Category</option>
              <option value="topic">Topic</option>
              <option value="lesson">Single lesson</option>
              <option value="selected">Selected lessons</option>
            </select>
            <select class="select" id="scope-id" style="flex:1;min-width:200px"></select>
            <button class="btn" id="pick-lessons" style="display:none">Choose lessons…</button>
          </div>
          <div class="hint" id="scope-hint" style="margin-top:8px"></div>
        </div>

        <div class="section-title">2 · Template<div class="line"></div></div>
        <div class="tpl-grid" id="tpl-grid"></div>

        <div class="section-title">3 · Page setup<div class="line"></div></div>
        <div class="card">
          <div class="row" style="gap:14px;flex-wrap:wrap">
            <div class="field" style="margin:0;width:150px"><label>Body font size (pt)</label><input class="input" id="opt-font-size" type="number" step="0.5" placeholder="template"></div>
            <div class="field" style="margin:0;width:150px"><label>Line height</label><input class="input" id="opt-line-height" type="number" step="0.05" placeholder="template"></div>
            <div class="field" style="margin:0;width:150px"><label>Margins (mm)</label><input class="input" id="opt-margin" type="number" step="1" placeholder="template"></div>
            <div class="field" style="margin:0;width:170px"><label>Typeface</label><select class="select" id="opt-font"><option value="">Template default</option><option value="serif">Serif (book)</option><option value="sans">Sans (modern)</option></select></div>
          </div>
          <div class="row" style="gap:16px;margin-top:12px;flex-wrap:wrap">
            <label class="check"><input type="checkbox" id="opt-toc" checked>Table of contents</label>
            <label class="check"><input type="checkbox" id="opt-meta" checked>Lesson metadata</label>
            <label class="check"><input type="checkbox" id="opt-pages" checked>Page numbers</label>
            <label class="check"><input type="checkbox" id="opt-header" checked>Running header</label>
          </div>
        </div>

        <div class="section-title">4 · Generate<div class="line"></div></div>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <button class="btn primary" id="btn-preview"><svg><use href="#i-search"/></svg>Preview &amp; save PDF</button>
          <button class="btn" id="btn-md">Markdown</button>
          <button class="btn" id="btn-html">HTML</button>
          <button class="btn" id="btn-docx">DOCX</button>
        </div>
        <div class="hint" id="gen-hint" style="margin-top:10px">Preview opens the finished PDF in its own window, then you choose where to save it.</div>
      </div>
      <div>
        <div class="section-title" style="margin-top:0">This export<div class="line"></div></div>
        <div class="card" id="summary"></div>
      </div>
    </div>`;
  view.innerHTML = '';
  view.appendChild(page);

  const scopeType = page.querySelector('#scope-type');
  const scopeId = page.querySelector('#scope-id');
  const scopeHint = page.querySelector('#scope-hint');
  const pickBtn = page.querySelector('#pick-lessons');
  scopeType.value = state.scope.type;

  const fillScopeIds = () => {
    const t = scopeType.value;
    scopeId.innerHTML = '';
    if (t === 'library') {
      for (const lib of window.__appState.tree) scopeId.insertAdjacentHTML('beforeend', `<option value="${lib.id}">${esc(lib.name)}</option>`);
    } else if (t === 'category') {
      const walk = (cats, path) => { for (const c of cats || []) { scopeId.insertAdjacentHTML('beforeend', `<option value="${c.id}">${esc(path.concat(c.name).join(' › '))}</option>`); walk(c.children, path.concat(c.name)); } };
      for (const lib of window.__appState.tree) walk(lib.categories, [lib.name]);
    } else if (t === 'topic') {
      for (const topic of allTopics()) scopeId.insertAdjacentHTML('beforeend', `<option value="${topic.id}">${esc(topic.path.concat(topic.name).join(' › '))}</option>`);
    } else if (t === 'lesson') {
      for (const l of allLessons()) scopeId.insertAdjacentHTML('beforeend', `<option value="${l.id}">${esc(l.path + ' › ' + l.title)}</option>`);
    } else {
      scopeId.innerHTML = '<option value="">— choose below —</option>';
    }
    pickBtn.style.display = t === 'selected' ? '' : 'none';
    syncScope();
  };
  const syncScope = () => {
    const t = scopeType.value;
    if (t === 'selected') {
      state.scope = { type: 'selected', ids: state.selectedLessons.map((l) => l.id) };
      scopeHint.textContent = state.selectedLessons.length ? state.selectedLessons.length + ' lessons selected: ' + state.selectedLessons.slice(0, 3).map((l) => l.title).join(', ') + (state.selectedLessons.length > 3 ? '…' : '') : 'No lessons selected yet.';
    } else {
      state.scope = { type: t, id: scopeId.value };
      const opt = scopeId.options[scopeId.selectedIndex];
      scopeHint.textContent = opt ? 'Exporting: ' + opt.textContent : '';
    }
    updateSummary();
  };
  scopeType.addEventListener('change', fillScopeIds);
  scopeId.addEventListener('change', syncScope);
  pickBtn.addEventListener('click', async () => {
    const lessons = allLessons();
    const body = document.createElement('div');
    body.innerHTML = `<input class="input" id="lq" placeholder="Filter…" style="margin-bottom:8px">
      <div id="llist" style="max-height:50vh;overflow:auto"></div>`;
    const { close } = window.ui.modal({ title: 'Select lessons', body, wide: true, actions: [
      { label: 'Cancel', kind: 'ghost', onClick: ({ close }) => close() },
      { label: 'Use selection', kind: 'primary', onClick: ({ close }) => { close(); syncScope(); } },
    ] });
    const list = body.querySelector('#llist');
    const draw = (q = '') => {
      list.innerHTML = '';
      for (const l of lessons.filter((x) => (x.title + x.path).toLowerCase().includes(q.toLowerCase()))) {
        const row = document.createElement('label');
        row.className = 'list-row';
        row.style.cursor = 'pointer';
        row.innerHTML = `<input type="checkbox" ${state.selectedLessons.some((s) => s.id === l.id) ? 'checked' : ''} style="accent-color:var(--accent)"><div class="t"><b>${esc(l.title)}</b><span>${esc(l.path)}</span></div>`;
        row.querySelector('input').addEventListener('change', (e) => {
          if (e.target.checked) { if (!state.selectedLessons.some((s) => s.id === l.id)) state.selectedLessons.push(l); }
          else state.selectedLessons = state.selectedLessons.filter((s) => s.id !== l.id);
        });
        list.appendChild(row);
      }
    };
    body.querySelector('#lq').addEventListener('input', (e) => draw(e.target.value));
    draw();
  });

  // templates
  const tplGrid = page.querySelector('#tpl-grid');
  const drawTemplates = () => {
    tplGrid.innerHTML = '';
    for (const t of tplList) {
      const b = document.createElement('button');
      b.className = 'tpl' + (state.template === t.id ? ' on' : '');
      b.innerHTML = `<span class="tick"><svg><use href="#i-check"/></svg></span><b>${esc(t.name)}</b><span>${esc(t.desc)}</span>`;
      b.addEventListener('click', () => { state.template = t.id; drawTemplates(); updateSummary(); });
      tplGrid.appendChild(b);
    }
  };

  const optEls = {
    fontSize: page.querySelector('#opt-font-size'),
    lineHeight: page.querySelector('#opt-line-height'),
    margin: page.querySelector('#opt-margin'),
    font: page.querySelector('#opt-font'),
    includeToc: page.querySelector('#opt-toc'),
    includeMeta: page.querySelector('#opt-meta'),
    pageNumbers: page.querySelector('#opt-pages'),
    headerFooter: page.querySelector('#opt-header'),
  };
  const collectOptions = () => {
    const o = {};
    if (optEls.fontSize.value) o.fontSize = Number(optEls.fontSize.value);
    if (optEls.lineHeight.value) o.lineHeight = Number(optEls.lineHeight.value);
    if (optEls.margin.value) o.margin = Number(optEls.margin.value);
    if (optEls.font.value) o.font = optEls.font.value;
    o.includeToc = optEls.includeToc.checked;
    o.includeMeta = optEls.includeMeta.checked;
    o.pageNumbers = optEls.pageNumbers.checked;
    o.headerFooter = optEls.headerFooter.checked;
    return o;
  };
  Object.values(optEls).forEach((el) => el.addEventListener('change', updateSummary));

  function updateSummary() {
    const tpl = tplList.find((t) => t.id === state.template) || tplList[0];
    let lessons = 0;
    const scope = state.scope;
    if (scope.type === 'selected') lessons = (scope.ids || []).length;
    else if (scope.type === 'lesson') lessons = 1;
    else if (scope.type === 'topic') { const t = allTopics().find((x) => x.id === scope.id); lessons = t ? (t.lessons || []).length : 0; }
    else if (scope.type === 'library') { const lib = window.__appState.tree.find((l) => l.id === scope.id); lessons = lib ? lib.count : 0; }
    else if (scope.type === 'category') {
      const walk = (cats) => { for (const c of cats || []) { if (c.id === scope.id) { let n = 0; const cnt = (ts) => { for (const t of ts || []) { n += (t.lessons || []).length; cnt(t.children); } }; cnt(c.topics); cnt(c.children); return n; } const r = walk(c.children); if (r != null) return r; } return null; };
      for (const lib of window.__appState.tree) { const r = walk(lib.categories); if (r != null) { lessons = r; break; } }
    }
    const opts = collectOptions();
    page.querySelector('#summary').innerHTML = `
      <div class="rp-item"><span style="flex:1">Template</span><b>${esc(tpl.name)}</b></div>
      <div class="rp-item"><span style="flex:1">Lessons</span><b>${lessons}</b></div>
      <div class="rp-item"><span style="flex:1">Page size</span><b>A4</b></div>
      <div class="rp-item"><span style="flex:1">Font size</span><b>${opts.fontSize || tpl.fontSize} pt</b></div>
      <div class="rp-item"><span style="flex:1">Line height</span><b>${opts.lineHeight || tpl.lineHeight}</b></div>
      <div class="rp-item"><span style="flex:1">Margins</span><b>${opts.margin || tpl.margin} mm</b></div>
      <div class="rp-item"><span style="flex:1">Contents</span><b>${opts.includeToc ? 'yes' : 'no'}</b></div>
      <div class="rp-item"><span style="flex:1">Page numbers</span><b>${opts.pageNumbers ? 'yes' : 'no'}</b></div>
      <div class="rp-item"><span style="flex:1">Running header</span><b>${opts.headerFooter ? 'yes' : 'no'}</b></div>
      <div class="hint" style="margin-top:10px">Arabic content is detected per block and set right-to-left automatically, English stays left-to-right.</div>`;
  }

  page.querySelector('#btn-preview').addEventListener('click', async () => {
    const btn = page.querySelector('#btn-preview');
    btn.disabled = true;
    page.querySelector('#gen-hint').textContent = 'Building the PDF… this takes a few seconds.';
    try {
      const res = await ctx.app.api.previewExport({ scope: state.scope, template: state.template, options: collectOptions() });
      page.querySelector('#gen-hint').textContent = `PDF built: ${res.pageCount} pages, contents page filled in. A preview window has opened; save it from there.`;
      toast('Preview ready', 'ok');
    } catch (err) {
      page.querySelector('#gen-hint').textContent = 'Export failed: ' + err.message;
      toast('Export failed: ' + err.message, 'err');
    } finally {
      btn.disabled = false;
    }
  });
  const runFormat = async (kind, label) => {
    try {
      const res = await ctx.app.api[kind]({ scope: state.scope, template: state.template, options: collectOptions() });
      if (res.saved) { toast(label + ' saved', 'ok'); page.querySelector('#gen-hint').textContent = 'Saved to ' + res.path; }
    } catch (err) {
      toast('Export failed: ' + err.message, 'err');
      page.querySelector('#gen-hint').textContent = 'Export failed: ' + err.message;
    }
  };
  page.querySelector('#btn-md').addEventListener('click', () => runFormat('exportMarkdown', 'Markdown'));
  page.querySelector('#btn-html').addEventListener('click', () => runFormat('exportHtml', 'HTML'));
  page.querySelector('#btn-docx').addEventListener('click', () => runFormat('exportDocx', 'DOCX'));

  drawTemplates();
  fillScopeIds();
  updateSummary();
}

// ---------------- settings ----------------
export async function renderSettings(ctx) {
  const { view } = ctx;
  const info = await ctx.app.api.info();
  const backups = await ctx.app.api.backupList();
  ctx.setCrumbs([{ label: 'Settings' }]);
  ctx.setActions([]);
  const s = window.__appState.settings;
  const page = document.createElement('div');
  page.className = 'page';
  page.innerHTML = `
    <h1 class="page-title">Settings</h1>
    <div class="page-sub">Everything runs offline. Your data stays on this computer.</div>

    <div class="section-title">Appearance<div class="line"></div></div>
    <div class="card">
      <div class="row" style="gap:20px;flex-wrap:wrap">
        <div class="field" style="margin:0;width:170px"><label>Language</label><select class="select" id="set-lang"><option value="ar" ${(window.__appState.settings.lang || 'ar') === 'ar' ? 'selected' : ''}>العربية</option><option value="en" ${window.__appState.settings.lang === 'en' ? 'selected' : ''}>English</option></select></div>
        <div class="field" style="margin:0;width:180px"><label>Theme</label><select class="select" id="set-theme"><option value="dark" ${s.theme === 'dark' ? 'selected' : ''}>Dark</option><option value="light" ${s.theme === 'light' ? 'selected' : ''}>Light</option></select></div>
        <div class="field" style="margin:0;width:180px"><label>Editor font size</label><input class="input" type="number" id="set-fs" value="${esc(s.editorFontSize)}" min="12" max="24"></div>
        <div class="field" style="margin:0;width:200px"><label>Editor width</label><select class="select" id="set-width"><option value="narrow" ${s.editorWidth === 'narrow' ? 'selected' : ''}>Narrow</option><option value="comfortable" ${s.editorWidth === 'comfortable' ? 'selected' : ''}>Comfortable</option><option value="full" ${s.editorWidth === 'full' ? 'selected' : ''}>Full width</option></select></div>
      </div>
    </div>

    <div class="section-title">Learning<div class="line"></div></div>
    <div class="card">
      <div class="field"><label>Revision intervals (days, comma separated)</label><input class="input" id="set-intervals" value="${esc(s.revisionIntervals)}" style="max-width:280px">
        <div class="hint">Used when a lesson is marked mastered or needs revision, and after each completed revision.</div></div>
      <div class="field" style="margin-bottom:0"><label>Default export template</label><select class="select" id="set-tpl" style="max-width:280px">
        ${['compact', 'standard', 'book', 'interview'].map((t) => `<option value="${t}" ${s.defaultTemplate === t ? 'selected' : ''}>${t}</option>`).join('')}
      </select></div>
    </div>

    <div class="section-title">Data<div class="line"></div></div>
    <div class="card">
      <div class="rp-item"><span style="flex:1">Data folder</span><code style="font-size:11.5px">${esc(info.dataDir)}</code></div>
      <div class="rp-item"><span style="flex:1">Database</span><span class="hint">${(info.dbInfo.size / 1024 / 1024).toFixed(2)} MB · schema v${info.dbInfo.schema}</span></div>
      <div class="row" style="gap:8px;margin-top:12px;flex-wrap:wrap">
        <button class="btn" id="open-folder"><svg><use href="#i-folder"/></svg>Open data folder</button>
        <button class="btn primary" id="backup-now"><svg><use href="#i-database"/></svg>Back up everything</button>
        <button class="btn" id="restore"><svg><use href="#i-refresh"/></svg>Restore from backup</button>
      </div>
      <div class="hint" style="margin-top:10px">Backup writes one .zip with the database and every attached image. Restore replaces the current data after keeping a safety copy.</div>
      <div class="section-title" style="margin:16px 0 6px">Automatic database snapshots</div>
      <div id="snapshots" class="hint"></div>
    </div>

    <div class="section-title">Keyboard shortcuts<div class="line"></div></div>
    <div class="card">
      <div class="grid c2">
        ${[['Ctrl K', 'Search everything'], ['Ctrl Shift K', 'Quick capture'], ['Ctrl S', 'Save now'], ['Ctrl B / I / U', 'Bold, italic, underline'], ['Ctrl Alt 1/2/3', 'Heading level'], ['Alt ← / →', 'Back and forward'], ['Ctrl \\\\', 'Collapse sidebar']].map(([k, d]) => `<div class="rp-item"><kbd>${esc(k)}</kbd><span style="flex:1"></span><span class="hint">${esc(d)}</span></div>`).join('')}
      </div>
    </div>

    <div class="section-title">About<div class="line"></div></div>
    <div class="card hint">
      DevLibrary ${esc(info.version)} · Electron ${esc(info.versions.electron)} · Chromium ${esc(info.versions.chrome)}<br>
      Local-first: no account, no cloud, no telemetry. Notes live in a SQLite file you can copy, back up or take elsewhere.
    </div>`;
  view.innerHTML = '';
  view.appendChild(page);

  const snap = page.querySelector('#snapshots');
  snap.innerHTML = backups.length ? backups.slice(0, 8).map((b) => `<div>${esc(b.name)} · ${(b.size / 1024 / 1024).toFixed(2)} MB · ${fmtDate(b.at)}</div>`).join('') : 'No snapshots yet.';

  const save = async (patch) => { await ctx.app.api.setSettings(patch); Object.assign(window.__appState.settings, patch); };
  page.querySelector('#set-lang').addEventListener('change', async (e) => {
    const lang = e.target.value;
    await save({ lang });
    window.__test.setLang(lang);
    ctx.app.go({ name: 'settings' });
    setTimeout(() => window.__test.applyLocale && window.__test.applyLocale(), 30);
  });
  page.querySelector('#set-theme').addEventListener('change', async (e) => {
    await save({ theme: e.target.value });
    document.documentElement.setAttribute('data-theme', e.target.value);
    const link = document.getElementById('hljs-theme');
    if (link) link.href = e.target.value === 'light' ? 'vendor/hljs-light.css' : 'vendor/hljs-dark.css';
  });
  page.querySelector('#set-fs').addEventListener('change', async (e) => {
    await save({ editorFontSize: Number(e.target.value) || 16 });
    document.documentElement.style.setProperty('--editor-fs', (Number(e.target.value) || 16) + 'px');
  });
  page.querySelector('#set-width').addEventListener('change', async (e) => {
    await save({ editorWidth: e.target.value });
    document.documentElement.style.setProperty('--editor-max', e.target.value === 'full' ? '100%' : e.target.value === 'narrow' ? '680px' : '800px');
  });
  page.querySelector('#set-intervals').addEventListener('change', async (e) => { await save({ revisionIntervals: e.target.value }); toast('Intervals saved', 'ok'); });
  page.querySelector('#set-tpl').addEventListener('change', async (e) => { await save({ defaultTemplate: e.target.value }); toast('Default template saved', 'ok'); });
  page.querySelector('#open-folder').addEventListener('click', () => ctx.app.api.openDataFolder());
  page.querySelector('#backup-now').addEventListener('click', async () => {
    const r = await ctx.app.api.backupCreate();
    if (r.saved) toast('Backup written to ' + r.path, 'ok');
  });
  page.querySelector('#restore').addEventListener('click', async () => {
    const ok = await confirmDialog('Restore from backup?', 'The current database is replaced by the backup. A safety copy of the current data is kept in the backups folder.', 'Choose backup…', false);
    if (!ok) return;
    try {
      const r = await ctx.app.api.backupRestore();
      if (r.restored) {
        toast('Restored', 'ok');
        await ctx.app.refreshAll();
        nav.go({ name: 'dashboard' });
      }
    } catch (err) { toast('Restore failed: ' + err.message, 'err'); }
  });
}

// ---------------- relationships ----------------
export async function renderGraph(ctx) {
  const { view } = ctx;
  const lessons = allLessons();
  const topics = allTopics();
  ctx.setCrumbs([{ label: 'Relationships' }]);
  ctx.setActions([]);

  const page = document.createElement('div');
  page.className = 'page';
  page.innerHTML = `
    <h1 class="page-title">Relationship explorer</h1>
    <div class="page-sub">Follow the thread from one concept to the next</div>
    <div class="row" style="margin:16px 0">
      <select class="select" id="pick" style="max-width:520px">
        <option value="">Choose a lesson…</option>
        ${lessons.map((l) => `<option value="${l.id}">${esc(l.path + ' › ' + l.title)}</option>`).join('')}
      </select>
    </div>
    <div id="canvas" class="card" style="min-height:300px;display:grid;place-items:center"></div>`;
  view.innerHTML = '';
  view.appendChild(page);

  const canvas = page.querySelector('#canvas');
  canvas.innerHTML = '<div class="hint">Pick a lesson to see what connects to it.</div>';
  page.querySelector('#pick').addEventListener('change', async (e) => {
    const id = e.target.value;
    if (!id) return;
    const lesson = await ctx.app.api.getLesson(id);
    const topic = topics.find((t) => t.id === lesson.topic_id);
    const related = lesson.related || [];
    const sharedTags = (topic ? (topic.tags || '') : '').split(',').map((t) => t.trim()).filter(Boolean);
    const siblings = topic ? (topic.lessons || []).filter((l) => l.id !== id) : [];
    const neighbours = [];
    for (const t of topics) {
      if (t.id === topic.id) continue;
      const tags = (t.tags || '').split(',').map((x) => x.trim()).filter(Boolean);
      const shared = tags.filter((x) => sharedTags.includes(x));
      if (shared.length) neighbours.push({ topic: t, shared });
    }
    canvas.innerHTML = '';
    canvas.style.display = 'block';
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div style="padding:4px 2px 14px">
        <b style="font-size:16px">${esc(lesson.title)}</b>
        <div class="hint">${esc(lesson.breadcrumb.map((b) => b.name).join(' › '))}</div>
      </div>
      <div class="grid c2">
        <div>
          <div class="k" style="font-size:11px;color:var(--text-3);font-weight:700;text-transform:uppercase;margin-bottom:6px">Linked lessons</div>
          <div id="rel"></div>
          <div class="k" style="font-size:11px;color:var(--text-3);font-weight:700;text-transform:uppercase;margin:16px 0 6px">Same topic</div>
          <div id="sib"></div>
        </div>
        <div>
          <div class="k" style="font-size:11px;color:var(--text-3);font-weight:700;text-transform:uppercase;margin-bottom:6px">Concepts sharing tags</div>
          <div id="tagged"></div>
        </div>
      </div>`;
    canvas.appendChild(wrap);
    const fill = (sel, items, onClick, empty) => {
      const h = wrap.querySelector(sel);
      if (!items.length) { h.innerHTML = `<div class="hint">${esc(empty)}</div>`; return; }
      for (const it of items) {
        const r = document.createElement('div');
        r.className = 'list-row';
        r.innerHTML = `<svg style="color:var(--text-3)"><use href="#i-link"/></svg><div class="t"><b>${esc(it.title || it.name)}</b><span>${esc(it.sub || '')}</span></div>`;
        r.addEventListener('click', () => onClick(it));
        h.appendChild(r);
      }
    };
    fill('#rel', related.map((r) => ({ id: r.id, title: r.title || r.id, sub: 'linked lesson' })), (it) => nav.go({ name: 'lesson', id: it.id }), 'No lessons linked yet. Add them from the lesson right panel.');
    fill('#sib', siblings.map((l) => ({ id: l.id, title: l.title, sub: STATUS[l.status].label })), (it) => nav.go({ name: 'lesson', id: it.id }), 'This lesson is alone in its topic.');
    fill('#tagged', neighbours.map((n) => ({ id: n.topic.id, title: n.topic.name, sub: 'tags: ' + n.shared.join(', ') })), (it) => nav.go({ name: 'topic', id: it.id }), 'No other topics share tags with this one.');
  });
}
