// Dashboard: knowledge base at a glance.
import { esc, fmtDate, relTime, STATUS, statusChip, emptyState, nav } from '../ui.js';

export async function render(ctx) {
  const { view } = ctx;
  const s = await ctx.app.api.stats();
  const total = s.totalLessons || 0;
  const done = (s.byStatus.mastered || 0) + (s.byStatus.practiced || 0);
  const pct = total ? Math.round((done / total) * 100) : 0;

  ctx.setCrumbs([{ label: 'Dashboard' }]);
  ctx.setActions([
    { label: 'Quick capture', icon: 'i-bolt', kind: '', onClick: () => nav.go({ name: 'capture' }) },
    { label: 'New library', icon: 'i-plus', kind: 'primary', onClick: () => ctx.app.newLibrary() },
  ]);

  const page = document.createElement('div');
  page.className = 'page';
  page.innerHTML = `
    <div class="row" style="align-items:flex-start">
      <div>
        <h1 class="page-title">Knowledge base</h1>
        <div class="page-sub">${s.totalLibraries} libraries · ${s.totalCategories} categories · ${s.totalTopics} topics · ${total} lessons</div>
      </div>
    </div>

    <div class="grid c4" style="margin-top:20px">
      <div class="stat">
        <div class="k">Lessons</div>
        <div class="v">${total}</div>
        <div class="bar"><i style="width:${pct}%"></i></div>
        <div class="hint" style="margin-top:6px">${done} mastered or practised (${pct}%)</div>
      </div>
      <div class="stat">
        <div class="k">Due for revision</div>
        <div class="v" style="color:${s.dueCount ? 'var(--amber)' : 'inherit'}">${s.dueCount}</div>
        <div class="hint" style="margin-top:6px">${s.dueCount ? 'Including overdue items' : 'Nothing scheduled today'}</div>
      </div>
      <div class="stat">
        <div class="k">Code snippets</div>
        <div class="v">${s.totalSnippets}</div>
        <div class="hint" style="margin-top:6px">Reusable code fragments</div>
      </div>
      <div class="stat">
        <div class="k">Inbox</div>
        <div class="v">${s.totalCaptures}</div>
        <div class="hint" style="margin-top:6px">Quick captures waiting to be filed</div>
      </div>
    </div>

    <div class="section-title">Learning progress by library<div class="line"></div></div>
    <div class="card" id="lib-progress"></div>

    <div class="split-2" style="margin-top:26px">
      <div>
        <div class="section-title" style="margin-top:0">Continue where you left off<div class="line"></div></div>
        <div class="card pad-sm" id="recent-lessons"></div>
        <div class="section-title">Recent activity<div class="line"></div></div>
        <div class="card pad-sm" id="activity"></div>
      </div>
      <div>
        <div class="section-title" style="margin-top:0">Due for revision<div class="line"></div></div>
        <div class="card pad-sm" id="due"></div>
        <div class="section-title">Favorite topics<div class="line"></div></div>
        <div class="card pad-sm" id="favorites"></div>
        <div class="section-title">Status breakdown<div class="line"></div></div>
        <div class="card pad-sm" id="statuses"></div>
      </div>
    </div>
  `;
  view.innerHTML = '';
  view.appendChild(page);

  // libraries progress
  const lp = page.querySelector('#lib-progress');
  if (!s.perLibrary.length) lp.innerHTML = '<div class="hint">No libraries yet.</div>';
  for (const lib of s.perLibrary) {
    const p = lib.lessons ? Math.round((lib.done / lib.lessons) * 100) : 0;
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;align-items:center;gap:14px;padding:9px 2px;cursor:pointer';
    row.innerHTML = `
      <span style="width:9px;height:9px;border-radius:3px;background:${esc(lib.color || '#5b8def')};flex:none"></span>
      <div style="width:190px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px">${esc(lib.name)}</div>
      <div class="bar" style="flex:1"><i style="width:${p}%"></i></div>
      <div style="font-size:11.5px;color:var(--text-3);width:120px;text-align:right">${lib.done}/${lib.lessons} lessons · ${p}%</div>
      <div style="font-size:11.5px;color:var(--text-3);width:88px;text-align:right">${lib.topics} topics</div>`;
    row.addEventListener('click', () => nav.go({ name: 'library', id: lib.id }));
    lp.appendChild(row);
  }

  const fillList = (host, items, renderItem, empty) => {
    host.innerHTML = '';
    if (!items.length) { host.innerHTML = `<div class="hint" style="padding:6px">${esc(empty)}</div>`; return; }
    for (const it of items) host.appendChild(renderItem(it));
  };
  const listRow = (title, sub, onClick, right) => {
    const r = document.createElement('div');
    r.className = 'list-row';
    r.innerHTML = `<div class="t"><b>${esc(title)}</b><span>${esc(sub)}</span></div>${right || ''}`;
    if (onClick) r.addEventListener('click', onClick);
    return r;
  };

  fillList(page.querySelector('#recent-lessons'), s.recentLessons, (l) =>
    listRow(l.title, 'Opened ' + relTime(l.opened_at), () => nav.go({ name: 'lesson', id: l.id }), statusChip(l.status)),
    'No lessons opened yet. Pick one from the sidebar.');

  fillList(page.querySelector('#activity'), s.recent, (a) =>
    listRow(a.label, relTime(a.ts)), 'Nothing recorded yet.');

  fillList(page.querySelector('#due'), s.due, (l) =>
    listRow(l.title, 'Due ' + fmtDate(l.next_revision), () => nav.go({ name: 'lesson', id: l.id }), '<span class="chip amber">due</span>'),
    'Nothing due. Schedule revisions from a lesson.');

  fillList(page.querySelector('#favorites'), s.favorites, (t) =>
    listRow(t.name, (t.tags || 'favorite topic'), () => nav.go({ name: 'topic', id: t.id }), '<svg style="color:var(--amber)"><use href="#i-star"/></svg>'),
    'Star a topic to pin it here.');

  const st = page.querySelector('#statuses');
  st.innerHTML = '';
  const totalAll = Object.values(s.byStatus).reduce((a, b) => a + b, 0) || 1;
  const stack = document.createElement('div');
  stack.className = 'stack';
  for (const key of Object.keys(STATUS)) {
    const v = s.byStatus[key] || 0;
    if (!v) continue;
    const i = document.createElement('i');
    i.style.width = (v / totalAll) * 100 + '%';
    i.style.background = STATUS[key].color;
    i.title = STATUS[key].label + ': ' + v;
    stack.appendChild(i);
  }
  st.appendChild(stack);
  const legend = document.createElement('div');
  legend.className = 'legend';
  legend.style.marginTop = '10px';
  legend.innerHTML = Object.keys(STATUS).map((k) =>
    `<span><i style="background:${STATUS[k].color}"></i>${STATUS[k].label} ${s.byStatus[k] || 0}</span>`).join('');
  st.appendChild(legend);
}
