// Topic page: lessons inside a topic, reordering, related snippets.
import { esc, fmtDate, relTime, STATUS, statusChip, nav, confirmDialog, prompt, toast, emptyState, daysUntil } from '../ui.js';

function findTopic(id) {
  const walk = (nodes) => {
    for (const n of nodes) {
      if (n.id === id && n.lessons) return n;
      if (n.topics) { const r = walk(n.topics); if (r) return r; }
      if (n.children) { const r = walk(n.children); if (r) return r; }
    }
    return null;
  };
  for (const lib of window.__appState.tree) {
    const r = walk([...(lib.topics || []), ...(lib.categories || [])]);
    if (r) return r;
  }
  return null;
}

export async function render(ctx) {
  const { view, route } = ctx;
  const topic = findTopic(route.id);
  if (!topic) { view.innerHTML = '<div class="page"><div class="empty"><h3>Topic not found</h3></div></div>'; return; }
  const api = ctx.app.api;
  const lessons = topic.lessons || [];
  const snippets = (await api.listSnippets()).filter((s) => s.topic_id === topic.id);
  const done = lessons.filter((l) => l.status === 'mastered' || l.status === 'practiced').length;

  const crumb = [];
  crumb.push({ label: 'My Libraries', route: { name: 'libraries' } });
  const lib = window.__appState.tree.find((l) => l.id === topic.library_id);
  if (lib) crumb.push({ label: lib.name, route: { name: 'library', id: lib.id } });
  const cat = lib ? findCat(lib.categories, topic.category_id) : null;
  if (cat) crumb.push({ label: cat.name, route: { name: 'category', id: cat.id } });
  crumb.push({ label: topic.name });
  ctx.setCrumbs(crumb);

  ctx.setActions([
    { label: topic.favorite ? 'Starred' : 'Star', icon: 'i-star', onClick: async () => {
      await api.updateTopic(topic.id, { favorite: topic.favorite ? 0 : 1 });
      await ctx.app.refreshAll();
      nav.go({ name: 'topic', id: topic.id });
    } },
    { label: 'Export', icon: 'i-export', onClick: () => nav.go({ name: 'export', scope: { type: 'topic', id: topic.id } }) },
    { label: 'New lesson', icon: 'i-plus', kind: 'primary', onClick: () => ctx.app.newLesson(topic.id) },
  ]);

  const page = document.createElement('div');
  page.className = 'page';
  page.innerHTML = `
    <div class="row" style="align-items:flex-start">
      <div style="flex:1;min-width:0">
        <h1 class="page-title">${topic.favorite ? '<svg style="color:var(--amber);width:18px;height:18px"><use href="#i-star"/></svg>' : ''}${esc(topic.name)}</h1>
        <div class="page-sub">${esc(topic.description || 'No description yet')}</div>
        <div class="row" style="gap:6px;margin-top:10px;flex-wrap:wrap">
          ${(topic.tags || '').split(',').map((t) => t.trim()).filter(Boolean).map((t) => `<span class="chip">${esc(t)}</span>`).join('')}
        </div>
      </div>
      <div class="row" style="gap:6px">
        <button class="btn ghost" id="edit-topic">Edit</button>
        <button class="btn ghost" id="dup-topic">Duplicate</button>
        <button class="btn ghost danger" id="del-topic">Delete</button>
      </div>
    </div>

    <div class="grid c3" style="margin-top:18px">
      <div class="stat"><div class="k">Lessons</div><div class="v">${lessons.length}</div></div>
      <div class="stat"><div class="k">Completed</div><div class="v">${done}<small> / ${lessons.length}</small></div><div class="bar green" style="margin-top:10px"><i style="width:${lessons.length ? Math.round((done / lessons.length) * 100) : 0}%"></i></div></div>
      <div class="stat"><div class="k">Snippets</div><div class="v">${snippets.length}</div></div>
    </div>

    <div class="section-title">Lessons<div class="line"></div><span class="hint">drag to reorder</span></div>
    <div class="card pad-sm" id="lessons"></div>

    ${snippets.length ? `<div class="section-title">Code snippets<div class="line"></div></div><div id="snips"></div>` : ''}
  `;
  view.innerHTML = '';
  view.appendChild(page);

  const host = page.querySelector('#lessons');
  if (!lessons.length) {
    host.innerHTML = '';
    host.appendChild(emptyState('i-file', 'No lessons yet', 'A lesson holds the actual note: content, your own understanding, examples, interview questions and weak points.', 'Create the first lesson', () => ctx.app.newLesson(topic.id)));
  } else {
    let dragId = null;
    lessons.forEach((l, idx) => {
      const row = document.createElement('div');
      row.className = 'list-row';
      row.draggable = true;
      row.dataset.id = l.id;
      const due = daysUntil(l.next_revision);
      row.innerHTML = `
        <span class="tw" style="color:var(--text-3);cursor:grab"><svg><use href="#i-drag"/></svg></span>
        <span style="color:var(--text-3);font-size:11.5px;width:22px">${idx + 1}</span>
        <div class="t"><b>${esc(l.title)}</b><span>Updated ${relTime(l.updated_at)}${l.tags ? ' · ' + esc(l.tags) : ''}</span></div>
        ${due != null && due <= 0 ? '<span class="chip amber">revision due</span>' : ''}
        ${statusChip(l.status)}`;
      row.addEventListener('click', () => nav.go({ name: 'lesson', id: l.id }));
      row.addEventListener('dragstart', (e) => { dragId = l.id; e.dataTransfer.effectAllowed = 'move'; row.style.opacity = '0.4'; });
      row.addEventListener('dragend', () => { row.style.opacity = ''; });
      row.addEventListener('dragover', (e) => { e.preventDefault(); row.style.borderTop = '2px solid var(--accent)'; });
      row.addEventListener('dragleave', () => { row.style.borderTop = ''; });
      row.addEventListener('drop', async (e) => {
        e.preventDefault();
        row.style.borderTop = '';
        if (!dragId || dragId === l.id) return;
        const order = lessons.map((x) => x.id).filter((id) => id !== dragId);
        order.splice(idx, 0, dragId);
        for (let i = 0; i < order.length; i++) await api.moveLesson(order[i], { topicId: topic.id, position: i });
        dragId = null;
        await ctx.app.refreshAll();
        nav.go({ name: 'topic', id: topic.id });
      });
      host.appendChild(row);
    });
  }

  if (snippets.length) {
    const sh = page.querySelector('#snips');
    sh.className = 'snip-grid';
    for (const s of snippets) {
      const d = document.createElement('div');
      d.className = 'snip';
      d.innerHTML = `<div class="snip-head"><svg style="color:var(--text-3)"><use href="#i-code"/></svg><b>${esc(s.title)}</b><span class="chip">${esc(s.language)}</span></div>
        <pre>${esc((s.code || '').slice(0, 400))}</pre>`;
      d.addEventListener('click', () => nav.go({ name: 'snippets', focus: s.id }));
      sh.appendChild(d);
    }
  }

  page.querySelector('#edit-topic').addEventListener('click', async () => {
    const r = await prompt('Edit topic', [
      { key: 'name', label: 'Name', value: topic.name },
      { key: 'description', label: 'Description', type: 'textarea', value: topic.description || '' },
      { key: 'tags', label: 'Tags (comma separated)', value: topic.tags || '' },
    ], 'Save');
    if (r) { await api.updateTopic(topic.id, r); await ctx.app.refreshAll(); nav.go({ name: 'topic', id: topic.id }); }
  });
  page.querySelector('#dup-topic').addEventListener('click', async () => {
    const t = await api.duplicateTopic(topic.id);
    await ctx.app.refreshAll();
    if (t) nav.go({ name: 'topic', id: t.id });
  });
  page.querySelector('#del-topic').addEventListener('click', async () => {
    const ok = await confirmDialog('Delete topic?', `“${topic.name}” and its ${lessons.length} lesson(s) will be deleted.`, 'Delete topic');
    if (ok) { await api.deleteTopic(topic.id); await ctx.app.refreshAll(); nav.go({ name: 'library', id: topic.library_id }); toast('Topic deleted'); }
  });

  // right panel
  const rp = document.createElement('div');
  rp.innerHTML = `
    <div class="rp-head">Topic</div>
    <div class="rp-body">
      <div class="rp-block"><div class="k">Progress</div>
        <div class="stack">${Object.keys(STATUS).map((k) => {
          const v = lessons.filter((l) => l.status === k).length;
          return v ? `<i style="width:${(v / (lessons.length || 1)) * 100}%;background:${STATUS[k].color}"></i>` : '';
        }).join('')}</div>
        <div class="legend" style="margin-top:8px">${Object.keys(STATUS).map((k) => {
          const v = lessons.filter((l) => l.status === k).length;
          return v ? `<span><i style="background:${STATUS[k].color}"></i>${STATUS[k].label} ${v}</span>` : '';
        }).join('')}</div>
      </div>
      <div class="rp-block"><div class="k">Lessons</div>
        ${lessons.map((l) => `<div class="rp-item" data-go="${l.id}" style="cursor:pointer"><span class="badge-dot" style="background:${(STATUS[l.status] || {}).color}"></span><span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(l.title)}</span></div>`).join('') || '<div class="hint">No lessons</div>'}
      </div>
      <div class="rp-block"><div class="k">Created</div><div class="rp-item mut">${fmtDate(topic.created_at)}</div></div>
    </div>`;
  rp.querySelectorAll('[data-go]').forEach((el) => el.addEventListener('click', () => nav.go({ name: 'lesson', id: el.dataset.go })));
  ctx.setRight(rp);
}

function findCat(cats, id) {
  if (!id) return null;
  for (const c of cats || []) {
    if (c.id === id) return c;
    const r = findCat(c.children, id);
    if (r) return r;
  }
  return null;
}
