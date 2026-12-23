// Lesson editor: rich content, structured sections, learning metadata, autosave.
import { esc, fmtDate, fmtDateTime, relTime, STATUS, STATUS_ORDER, statusChip, nav, confirmDialog, prompt, toast, daysUntil } from '../ui.js';
import { Editor, buildToolbar } from '../editor.js';
import { t } from '../locale.js';

const SECTIONS = [
  { key: 'personal', label: 'Personal Understanding', hint: 'Explain it in your own words', ph: 'Write what this means to you, in your own words…' },
  { key: 'examples', label: 'Practical Examples', hint: 'Concrete cases you have seen', ph: 'Real examples, scenarios, snippets of usage…' },
  { key: 'code', label: 'Code Examples', hint: 'Runnable code', ph: 'Paste or write code here…' },
  { key: 'interview', label: 'Interview Questions', hint: 'Questions you expect', ph: 'Q: …\nA: …' },
  { key: 'notes', label: 'Important Notes', hint: 'Things not to forget', ph: 'Gotchas, rules of thumb, caveats…' },
  { key: 'weak', label: 'Weak Points', hint: 'Where you are still unsure', ph: 'What you keep forgetting or confusing…' },
  { key: 'refs', label: 'References and Resources', hint: 'Links and sources', ph: 'Docs, articles, videos…' },
];

const LESSON_TEMPLATES = {
  concept: {
    label: 'Concept (e.g. a language feature)',
    content: '<h2>Definition</h2><p></p><h2>Why it exists</h2><p></p><h2>How it works</h2><p></p><h2>Syntax</h2><pre><code class="language-csharp"></code></pre><h2>Common mistakes</h2><ul><li></li></ul>',
    sections: {
      personal: '<p>In my own words: </p>',
      interview: '<p><strong>Q:</strong> What is it and when would you use it?<br><strong>A:</strong> </p>',
      weak: '<p></p>',
    },
  },
  algorithm: {
    label: 'Algorithm / data structure',
    content: '<h2>Problem it solves</h2><p></p><h2>Idea</h2><ol><li></li></ol><h2>Complexity</h2><table><thead><tr><th>Case</th><th>Time</th><th>Space</th></tr></thead><tbody><tr><td>Best</td><td></td><td></td></tr><tr><td>Average</td><td></td><td></td></tr><tr><td>Worst</td><td></td><td></td></tr></tbody></table><h2>Implementation</h2><pre><code class="language-csharp"></code></pre>',
    sections: { personal: '<p>Intuition: </p>', examples: '<p></p>' },
  },
  practical: {
    label: 'Practical lab / hands-on',
    content: '<h2>Goal</h2><p></p><h2>Steps</h2><ol><li></li></ol><h2>Commands</h2><pre><code class="language-bash"></code></pre><h2>Result</h2><p></p>',
    sections: { weak: '<p>Where I got stuck: </p>', notes: '<p></p>' },
  },
  interview: {
    label: 'Interview preparation',
    content: '<h2>Short answer</h2><p></p><h2>Key points to mention</h2><ul><li></li></ul>',
    sections: {
      interview: '<p><strong>Q:</strong> <br><strong>A:</strong> </p><p><strong>Q:</strong> <br><strong>A:</strong> </p>',
      notes: '<p></p>',
    },
  },
};

export async function render(ctx) {
  const { view, route } = ctx;
  const api = ctx.app.api;
  const lesson = await api.getLesson(route.id);
  if (!lesson) { view.innerHTML = '<div class="page"><div class="empty"><h3>Lesson not found</h3></div></div>'; return; }
  await api.touchLesson(lesson.id);

  const crumbs = (lesson.breadcrumb || []).map((c) => ({
    label: c.name,
    route: c.type === 'library' ? { name: 'library', id: c.id } : c.type === 'category' ? { name: 'category', id: c.id } : { name: 'topic', id: c.id },
  }));
  crumbs.push({ label: lesson.title });
  ctx.setCrumbs(crumbs);

  ctx.setActions([
    { label: 'Templates', icon: 'i-list', onClick: () => openTemplates() },
    { label: 'Markdown', icon: 'i-code', title: 'Export this lesson as Markdown', onClick: async () => {
      const r = await api.exportMarkdown({ scope: { type: 'lesson', id: lesson.id }, template: 'standard' });
      if (r.saved) toast('Saved ' + r.path, 'ok');
    } },
    { label: 'Export PDF', icon: 'i-export', kind: 'primary', onClick: () => nav.go({ name: 'export', scope: { type: 'lesson', id: lesson.id } }) },
  ]);

  const page = document.createElement('div');
  page.className = 'editor-wrap';
  page.innerHTML = `
    <div class="editor-top">
      <input class="lesson-title-input" id="title" value="${esc(lesson.title)}" placeholder="Lesson title" spellcheck="true">
      <textarea class="lesson-desc-input" id="desc" rows="1" placeholder="One line description (optional)">${esc(lesson.description || '')}</textarea>
    </div>
    <div class="editor-scroll">
      <div id="toolbar-host"></div>
      <div id="main-editor"></div>
      <div id="sections"></div>
    </div>`;
  view.innerHTML = '';
  view.appendChild(page);

  const titleEl = page.querySelector('#title');
  const descEl = page.querySelector('#desc');
  const mainEl = page.querySelector('#main-editor');

  const state = {
    title: lesson.title,
    description: lesson.description || '',
    content: lesson.content || '',
    sections: { ...(lesson.sections || {}) },
    dirty: false,
  };

  const autosave = debounceSave(async () => {
    ctx.app.setSaveState('saving');
    try {
      await api.updateLesson(lesson.id, {
        title: state.title || 'Untitled lesson',
        description: state.description,
        content: state.content,
        sections: state.sections,
      });
      ctx.app.setSaveState('saved');
      ctx.app.loadTree();
      refreshTreeLabel();
    } catch (err) {
      ctx.app.setSaveState('error', 'Save failed: ' + err.message);
      toast('Could not save: ' + err.message, 'err');
    }
  }, 700);

  const markDirty = () => { ctx.app.setSaveState('saving', 'Saving…'); autosave(); };
  ctx.app.setCurrentSave(() => { autosave.flush(); });

  const editor = new Editor({
    el: mainEl,
    placeholder: 'Start writing, or paste formatted content from ChatGPT…',
    onChange: () => { state.content = editor.getHtml(); markDirty(); },
    onStats: ({ headings }) => updateToc(headings),
  });
  editor.setHtml(lesson.content || '');
  page.querySelector('#toolbar-host').appendChild(buildToolbar(editor));

  titleEl.addEventListener('input', () => { state.title = titleEl.value; markDirty(); refreshTreeLabel(); });
  descEl.addEventListener('input', () => { state.description = descEl.value; markDirty(); autosize(); });
  const autosize = () => { descEl.style.height = 'auto'; descEl.style.height = descEl.scrollHeight + 'px'; };
  autosize();

  function refreshTreeLabel() {
    const tab = document.querySelectorAll('#tabbar .tab') || [];
    // tab label refresh happens on next render; sidebar title refresh is cheap:
    document.querySelectorAll('#tree .tree-row').forEach((row) => {
      if (row.dataset.id === lesson.id) {
        const lbl = row.querySelector('.lbl');
        if (lbl) lbl.textContent = state.title || 'Untitled lesson';
      }
    });
  }

  // ---------- sections ----------
  const secHost = page.querySelector('#sections');
  const sectionEditors = {};
  const sectionState = {};

  for (const s of SECTIONS) {
    const has = !!(state.sections[s.key] && String(state.sections[s.key]).trim());
    const wrap = document.createElement('div');
    wrap.style.marginTop = '22px';
    const head = document.createElement('div');
    head.className = 'sec-heading';
    head.innerHTML = `<span class="sb" data-chev><svg><use href="#${has ? 'i-chevron-down' : 'i-chevron-right'}"/></svg></span><span>${s.label}</span><span class="hint" style="text-transform:none;letter-spacing:0;font-weight:400">${s.hint}</span>`;
    head.style.cursor = 'pointer';
    const bodyWrap = document.createElement('div');
    bodyWrap.style.display = has ? 'block' : 'none';
    const body = document.createElement('div');
    bodyWrap.appendChild(body);
    wrap.appendChild(head);
    wrap.appendChild(bodyWrap);
    secHost.appendChild(wrap);

    const ensureEditor = () => {
      if (sectionEditors[s.key]) return sectionEditors[s.key];
      const ed = new Editor({
        el: body,
        placeholder: s.ph,
        onChange: () => { sectionState[s.key] = ed.getHtml(); state.sections[s.key] = sectionState[s.key]; markDirty(); },
      });
      ed.setHtml(state.sections[s.key] || '');
      sectionEditors[s.key] = ed;
      return ed;
    };
    if (has) ensureEditor();

    head.addEventListener('click', (e) => {
      if (e.target.closest('a')) return;
      const open = bodyWrap.style.display !== 'none';
      bodyWrap.style.display = open ? 'none' : 'block';
      head.querySelector('[data-chev]').innerHTML = `<svg><use href="#${open ? 'i-chevron-right' : 'i-chevron-down'}"/></svg>`;
      if (!open) { const ed = ensureEditor(); ed.scheduleHighlight(50); }
    });
  }

  function openTemplates() {
    const body = document.createElement('div');
    body.innerHTML = '<p class="hint" style="margin:0 0 10px">Templates fill <b>empty</b> parts of this lesson with a structure you can type into. Anything you have already written is left alone.</p>' +
      Object.entries(LESSON_TEMPLATES).map(([k, t]) => `<button class="btn" style="width:100%;justify-content:flex-start;margin-bottom:8px" data-tpl="${k}">${esc(t.label)}</button>`).join('');
    const { close } = window.ui.modal({ title: 'Lesson templates', body });
    body.querySelectorAll('[data-tpl]').forEach((b) => b.addEventListener('click', async () => {
      const t = LESSON_TEMPLATES[b.dataset.tpl];
      close();
      if (!state.content || !state.content.replace(/<[^>]+>/g, '').trim()) {
        editor.setHtml(t.content);
        state.content = editor.getHtml();
      }
      for (const [k, html] of Object.entries(t.sections || {})) {
        if (!state.sections[k] || !String(state.sections[k]).replace(/<[^>]+>/g, '').trim()) {
          state.sections[k] = html;
          if (sectionEditors[k]) sectionEditors[k].setHtml(html);
        }
      }
      markDirty();
      autosave.flush();
      toast('Template applied', 'ok');
      ctx.app.go({ name: 'lesson', id: lesson.id });
    }));
  }

  // ---------- right panel ----------
  function updateToc(headings) {
    const host = document.querySelector('#rp-toc');
    if (!host) return;
    host.innerHTML = headings.length
      ? headings.map((h) => `<a class="toc-link h${h.level}" data-hid="${h.id}">${esc(h.text)}</a>`).join('')
      : '<div class="hint">Add headings to see a contents list.</div>';
    host.querySelectorAll('[data-hid]').forEach((a) => a.addEventListener('click', () => {
      const el = mainEl.querySelector('[data-hid="' + a.dataset.hid + '"]');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }));
  }

  async function buildRightPanel() {
    const fresh = await api.getLesson(lesson.id);
    const rp = document.createElement('div');
    const due = daysUntil(fresh.next_revision);
    rp.innerHTML = `
      <div class="rp-head">Lesson<span class="spacer" style="flex:1"></span><button class="icon-btn sm" id="rp-close" title="Hide panel"><svg><use href="#i-x"/></svg></button></div>
      <div class="rp-body">
        <div class="rp-block">
          <div class="k">Learning status</div>
          <div class="status-grid">
            ${STATUS_ORDER.map((k) => `<button class="status-opt ${fresh.status === k ? 'on' : ''}" data-status="${k}"><span class="d" style="background:${STATUS[k].color}"></span>${STATUS[k].label}</button>`).join('')}
          </div>
          <div class="hint" style="margin-top:6px">Status is never set automatically.</div>
        </div>
        <div class="rp-block">
          <div class="k">Understanding</div>
          <div class="row" style="gap:4px">
            ${[1, 2, 3, 4, 5].map((n) => `<button class="btn sm ${fresh.understanding >= n ? 'primary' : ''}" data-und="${n}" style="padding:3px 8px">${n}</button>`).join('')}
            <button class="btn sm ghost" data-und="0">clear</button>
          </div>
        </div>
        <div class="rp-block">
          <div class="k">Tags</div>
          <input class="input" id="rp-tags" value="${esc(fresh.tags || '')}" placeholder="csharp, linq, async">
        </div>
        <div class="rp-block">
          <div class="k">Revision</div>
          <div class="rp-item"><span style="flex:1">Next revision</span><span class="mut">${fresh.next_revision ? fmtDate(fresh.next_revision) + (due != null ? ` (${due === 0 ? 'today' : due < 0 ? Math.abs(due) + 'd overdue' : 'in ' + due + 'd'})` : '') : 'not scheduled'}</span></div>
          <div class="row" style="gap:6px;margin-top:6px">
            <input type="date" class="input" id="rp-date" value="${fresh.next_revision ? String(fresh.next_revision).slice(0, 10) : ''}" style="flex:1">
            <button class="btn sm" id="rp-schedule">Set</button>
          </div>
          <button class="btn sm ghost" id="rp-complete" style="margin-top:6px;width:100%">Mark revised today</button>
        </div>
        <div class="rp-block">
          <div class="k">Contents</div>
          <div id="rp-toc"></div>
        </div>
        <div class="rp-block">
          <div class="k">Related</div>
          <div id="rp-related">${(fresh.related || []).map((r) => `<div class="rp-item"><svg style="width:13px;height:13px;color:var(--text-3)"><use href="#i-link"/></svg><span data-rel="${r.id}" style="cursor:pointer;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(r.title || r.id)}</span><span class="x" data-unrel="${r.id}" style="cursor:pointer;color:var(--text-3)">×</span></div>`).join('') || '<div class="hint">No related lessons yet.</div>'}</div>
          <button class="btn sm ghost" id="rp-addrel" style="margin-top:4px;width:100%">Link a lesson</button>
        </div>
        <div class="rp-block">
          <div class="k">Details</div>
          <div class="rp-item"><span style="flex:1">Created</span><span class="mut">${fmtDate(fresh.created_at)}</span></div>
          <div class="rp-item"><span style="flex:1">Modified</span><span class="mut">${relTime(fresh.updated_at)}</span></div>
          <div class="rp-item"><span style="flex:1">Revisions done</span><span class="mut">${fresh.revision_count || 0}</span></div>
          <div class="rp-item"><span style="flex:1">Words</span><span class="mut" id="rp-words">—</span></div>
        </div>
        <div class="rp-block">
          <div class="k">Danger</div>
          <button class="btn sm ghost danger" id="rp-delete" style="width:100%">Delete lesson</button>
        </div>
      </div>`;
    ctx.setRight(rp);

    rp.querySelector('#rp-close').addEventListener('click', () => { ctx.app.state.rightVisible = false; document.getElementById('app').classList.add('right-collapsed'); ctx.setRight(null); });
    rp.querySelectorAll('[data-status]').forEach((b) => b.addEventListener('click', async () => {
      await api.setStatus(lesson.id, b.dataset.status);
      await ctx.app.refreshAll();
      buildRightPanel();
      toast(t('Status') + ': ' + t(STATUS[b.dataset.status].label), 'ok');
    }));
    rp.querySelectorAll('[data-und]').forEach((b) => b.addEventListener('click', async () => {
      await api.updateLesson(lesson.id, { understanding: Number(b.dataset.und) });
      buildRightPanel();
    }));
    const tagsEl = rp.querySelector('#rp-tags');
    tagsEl.addEventListener('change', async () => { await api.updateLesson(lesson.id, { tags: tagsEl.value }); ctx.app.loadTree(); toast('Tags saved', 'ok'); });
    rp.querySelector('#rp-schedule').addEventListener('click', async () => {
      const v = rp.querySelector('#rp-date').value;
      await api.scheduleRevision(lesson.id, v ? new Date(v + 'T09:00:00').toISOString() : null);
      buildRightPanel(); ctx.app.loadStats();
      toast(v ? 'Revision scheduled' : 'Revision cleared', 'ok');
    });
    rp.querySelector('#rp-complete').addEventListener('click', async () => {
      const r = await prompt('Revision completed', [
        { key: 'understanding', label: 'Understanding now (1-5)', value: String(fresh.understanding || 3), type: 'number' },
        { key: 'note', label: 'Revision note', type: 'textarea', value: '' },
      ], 'Record revision');
      if (!r) return;
      await api.completeRevision({ lessonId: lesson.id, understanding: Number(r.understanding) || 0, note: r.note || '' });
      await ctx.app.refreshAll();
      buildRightPanel();
      toast('Revision recorded, next date scheduled', 'ok');
    });
    rp.querySelectorAll('[data-rel]').forEach((el) => el.addEventListener('click', () => nav.go({ name: 'lesson', id: el.dataset.rel })));
    rp.querySelectorAll('[data-unrel]').forEach((el) => el.addEventListener('click', async () => {
      const related = (fresh.related || []).filter((x) => x.id !== el.dataset.unrel);
      await api.updateLesson(lesson.id, { related });
      buildRightPanel();
    }));
    rp.querySelector('#rp-addrel').addEventListener('click', async () => {
      const all = [];
      const collect = (topics, topicName) => { for (const t of topics || []) { for (const l of t.lessons || []) if (l.id !== lesson.id) all.push({ id: l.id, title: l.title, topic: topicName || t.name }); collect(t.children, t.name); } };
      for (const lib of window.__appState.tree) { collect(lib.topics); for (const c of lib.categories) collect([c], c.name); }
      const body = document.createElement('div');
      body.innerHTML = `<input class="input" id="rel-q" placeholder="Filter lessons…" style="margin-bottom:10px"><div id="rel-list" style="max-height:50vh;overflow:auto"></div>`;
      const { close } = window.ui.modal({ title: 'Link a related lesson', body });
      const list = body.querySelector('#rel-list');
      const draw = (q = '') => {
        const items = all.filter((l) => (l.title + ' ' + l.topic).toLowerCase().includes(q.toLowerCase())).slice(0, 60);
        list.innerHTML = items.map((l) => `<div class="list-row" data-id="${l.id}" data-title="${esc(l.title)}"><div class="t"><b>${esc(l.title)}</b><span>${esc(l.topic || '')}</span></div></div>`).join('') || '<div class="hint" style="padding:8px">No matches</div>';
        list.querySelectorAll('[data-id]').forEach((row) => row.addEventListener('click', async () => {
          const related = [...(fresh.related || []), { type: 'lesson', id: row.dataset.id, title: row.dataset.title }];
          await api.updateLesson(lesson.id, { related });
          close();
          buildRightPanel();
          toast('Linked', 'ok');
        }));
      };
      body.querySelector('#rel-q').addEventListener('input', (e) => draw(e.target.value));
      draw();
    });
    rp.querySelector('#rp-delete').addEventListener('click', async () => {
      const ok = await confirmDialog('Delete lesson?', `“${fresh.title}” will be deleted.`, 'Delete lesson');
      if (ok) { await api.deleteLesson(lesson.id); await ctx.app.refreshAll(); nav.go({ name: 'topic', id: lesson.topic_id }); toast('Lesson deleted'); }
    });

    const words = (mainEl.innerText || '').trim().split(/\s+/).filter(Boolean).length;
    const w = rp.querySelector('#rp-words');
    if (w) w.textContent = String(words);
    updateToc(editor.getHeadings());
  }

  await buildRightPanel();

  // caret goes to the title when the lesson is empty, otherwise to the end of the body
  if (!lesson.content) titleEl.focus();
}

function debounceSave(fn, ms) {
  let t = null;
  const wrapped = (...args) => {
    if (t) clearTimeout(t);
    t = setTimeout(() => { t = null; fn(...args); }, ms);
  };
  wrapped.flush = (...args) => { if (t) { clearTimeout(t); t = null; } fn(...args); };
  return wrapped;
}
