// Study log: what each stage took, per day, with totals.
import { esc, fmtDate, fmtDateTime, toast, confirmDialog, emptyState, nav, dateLocale, modal } from '../ui.js';
import { t } from '../locale.js';
import { fmtDuration } from '../timer.js';

function dayLabel(day) {
  const d = new Date(day + 'T00:00:00');
  if (isNaN(d)) return day;
  return d.toLocaleDateString(dateLocale(), { weekday: 'short', day: '2-digit', month: 'short' });
}

function timeOf(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return '';
  return d.toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit' });
}

function todayKey() {
  const d = new Date();
  const p2 = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
}

// Time studied before the timer existed: he names the stage, says how long, picks
// the day. It is stored as an ordinary session with a hand-added mark, so every
// total, stage and day figure counts it exactly like a timed one.
async function addSession(ctx) {
  const api = ctx.app.api;
  let opts = { used: [], lessons: [] };
  try { opts = await api.studyStageOptions(); } catch (e) { opts = { used: [], lessons: [] }; }
  const used = opts.used || [];
  const lessons = opts.lessons || [];
  const byLabel = new Map();
  for (const l of lessons) if (!byLabel.has(l.label)) byLabel.set(l.label, l);
  const usedByLabel = new Map();
  for (const u of used) if (!usedByLabel.has(u.label)) usedByLabel.set(u.label, u);

  const body = document.createElement('div');
  body.innerHTML = `
    <div class="field"><label for="as-stage">${esc(t('Stage'))}</label>
      <input class="input" id="as-stage" list="as-stage-list" autocomplete="off" placeholder="${esc(t('Pick one of your lessons or type a stage name'))}">
      <datalist id="as-stage-list">
        ${used.map((u) => `<option value="${esc(u.label)}">${esc(u.context || '')}</option>`).join('')}
        ${lessons.map((l) => `<option value="${esc(l.label)}">${esc(l.library + ' › ' + l.topic)}</option>`).join('')}
      </datalist>
      <div class="hint" id="as-stage-hint">${esc(t('Start typing to pick from your lessons and the stages you have already logged.'))}</div>
    </div>
    <div class="field"><label for="as-date">${esc(t('Day'))}</label>
      <input class="input" id="as-date" type="date" value="${todayKey()}" max="${todayKey()}"></div>
    <div class="field"><label>${esc(t('How long did you study?'))}</label>
      <div class="row" style="gap:8px;align-items:center">
        <input class="input" id="as-hours" type="number" min="0" max="24" value="1" style="width:82px">
        <span class="hint">${esc(t('hours'))}</span>
        <input class="input" id="as-minutes" type="number" min="0" max="59" value="0" style="width:82px">
        <span class="hint">${esc(t('minutes'))}</span>
      </div></div>
    <div class="hint">${esc(t('It is saved as a session you finished, marked as added by hand, and counts in every total.'))}</div>`;

  const hint = body.querySelector('#as-stage-hint');
  const stageInput = body.querySelector('#as-stage');
  const showHint = () => {
    const v = stageInput.value.trim();
    const lesson = byLabel.get(v);
    const past = usedByLabel.get(v);
    if (lesson) hint.textContent = lesson.library + ' › ' + lesson.topic;
    else if (past) hint.textContent = past.context || '';
    else hint.textContent = t('Start typing to pick from your lessons and the stages you have already logged.');
  };
  stageInput.addEventListener('input', showHint);

  modal({
    title: t('Add a session'),
    body,
    actions: [
      { label: 'Cancel', kind: 'ghost', onClick: ({ close }) => close() },
      { label: t('Save session'), kind: 'primary', onClick: async ({ close }) => {
        const label = stageInput.value.trim();
        const day = body.querySelector('#as-date').value || todayKey();
        const hours = Math.max(0, Math.min(24, Number(body.querySelector('#as-hours').value) || 0));
        const mins = Math.max(0, Math.min(59, Number(body.querySelector('#as-minutes').value) || 0));
        const seconds = Math.round((hours * 60 + mins) * 60);
        if (!seconds) { toast(t('Enter how long you studied')); return; }
        const lesson = byLabel.get(label);
        const past = usedByLabel.get(label);
        const endedAt = new Date(day + 'T12:00:00');
        const startedAt = new Date(endedAt.getTime() - seconds * 1000);
        try {
          await api.createStudySession({
            label: label || t('Study session'),
            lessonId: lesson ? lesson.lesson_id : null,
            topicId: lesson ? lesson.topic_id : null,
            libraryId: lesson ? lesson.library_id : null,
            context: lesson ? (lesson.library + ' › ' + lesson.topic) : (past ? (past.context || '') : ''),
            startedAt: startedAt.toISOString(),
            endedAt: endedAt.toISOString(),
            seconds,
            day,
            manual: 1,
          });
        } catch (e) {
          toast(String(e && e.message ? e.message : e));
          return;
        }
        close();
        toast(t('Session added'));
        nav.go({ name: 'study' });
      } },
    ],
  });
}

export async function render(ctx) {
  const { view } = ctx;
  const api = ctx.app.api;
  ctx.setCrumbs([{ label: t('Study Log') }]);
  ctx.setActions([]);
  const s = await api.studySummary();

  const page = document.createElement('div');
  page.className = 'page';
  page.innerHTML = `
    <div class="row" style="align-items:flex-start">
      <div style="flex:1;min-width:0">
        <h1 class="page-title">${esc(t('Study Log'))}</h1>
        <div class="page-sub">${esc(t('Every session you finished, by stage and by day.'))}</div>
      </div>
      <div class="row" style="gap:6px">
        <button class="btn sm" id="sl-add">${esc(t('Add a session'))}</button>
        <button class="btn sm" id="sl-start">${esc(t('Start the timer'))}</button>
      </div>
    </div>

    <div class="grid c4" style="margin-top:18px">
      <div class="stat"><div class="k">${esc(t('Today'))}</div><div class="v">${esc(fmtDuration(s.todaySeconds))}</div></div>
      <div class="stat"><div class="k">${esc(t('Last 7 days'))}</div><div class="v">${esc(fmtDuration(s.weekSeconds))}</div></div>
      <div class="stat"><div class="k">${esc(t('Total'))}</div><div class="v">${esc(fmtDuration(s.totalSeconds))}</div></div>
      <div class="stat"><div class="k">${esc(t('Sessions'))}</div><div class="v">${s.sessionCount}</div></div>
    </div>

    <div class="section-title">${esc(t('By stage'))}<div class="line"></div></div>
    <div id="sl-stages"></div>

    <div class="section-title">${esc(t('By day'))}<div class="line"></div></div>
    <div id="sl-days"></div>

    <div class="section-title">${esc(t('Recent sessions'))}<div class="line"></div></div>
    <div id="sl-recent"></div>`;

  view.innerHTML = '';
  view.appendChild(page);

  page.querySelector('#sl-add').addEventListener('click', () => addSession(ctx));

  page.querySelector('#sl-start').addEventListener('click', () => {
    const btn = document.querySelector('#st-play');
    if (btn) btn.click();
    toast(t('The timer is in the top bar, always in sight.'));
  });

  const stagesHost = page.querySelector('#sl-stages');
  if (!s.stages.length) {
    stagesHost.appendChild(emptyState('i-clock', t('No sessions yet'), t('Start the timer in the top bar, study, then press إنهاء. Or add a session you studied before by hand.'), null, null));
  } else {
    const table = document.createElement('table');
    table.className = 'table';
    table.innerHTML = `<thead><tr><th>${esc(t('Stage'))}</th><th>${esc(t('Sessions'))}</th><th>${esc(t('Time'))}</th><th>${esc(t('Last'))}</th></tr></thead><tbody>
      ${s.stages.map((st) => `<tr>
        <td>${esc(st.label || '—')}${st.context ? `<div class="hint" style="margin-top:2px">${esc(st.context)}</div>` : ''}</td>
        <td>${st.sessions}</td>
        <td>${esc(fmtDuration(st.seconds))}</td>
        <td class="mut">${esc(fmtDate(st.last))}</td>
      </tr>`).join('')}
    </tbody>`;
    stagesHost.appendChild(table);
  }

  const daysHost = page.querySelector('#sl-days');
  if (s.days.length) {
    const table = document.createElement('table');
    table.className = 'table';
    table.innerHTML = `<thead><tr><th>${esc(t('Day'))}</th><th>${esc(t('Sessions'))}</th><th>${esc(t('Time'))}</th></tr></thead><tbody>
      ${s.days.slice(0, 30).map((d) => `<tr><td>${esc(dayLabel(d.day))}</td><td>${d.sessions}</td><td>${esc(fmtDuration(d.seconds))}</td></tr>`).join('')}
    </tbody>`;
    daysHost.appendChild(table);
  } else {
    daysHost.innerHTML = `<div class="hint">${esc(t('Nothing recorded yet.'))}</div>`;
  }

  const recentHost = page.querySelector('#sl-recent');
  if (s.recent.length) {
    const card = document.createElement('div');
    card.className = 'card pad-sm';
    for (const r of s.recent) {
      const row = document.createElement('div');
      row.className = 'row sl-row';
      row.innerHTML = `
        <span class="badge-dot" style="background:#3fbf7f"></span>
        <div style="flex:1;min-width:0">
          <div style="font-weight:600;font-size:13.5px">${esc(r.label || '—')}</div>
          <div class="hint">${esc(r.manual ? dayLabel(r.day) : fmtDateTime(r.ended_at))}${r.context && r.context !== r.label ? ' · ' + esc(r.context) : ''}</div>
        </div>
        ${r.manual ? `<span class="chip manual">${esc(t('by hand'))}</span>` : ''}
        <span class="chip">${esc(fmtDuration(r.seconds))}</span>
        <button class="icon-btn sm" data-del="${esc(r.id)}" title="${esc(t('Delete'))}"><svg><use href="#i-trash"/></svg></button>`;
      card.appendChild(row);
    }
    recentHost.appendChild(card);
    card.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
      const ok = await confirmDialog(t('Delete session?'), t('This only removes the recorded time, not any note.'), t('Delete'));
      if (!ok) return;
      await api.deleteStudySession(b.dataset.del);
      toast(t('Session deleted'));
      nav.go({ name: 'study' });
    }));
  } else {
    recentHost.innerHTML = `<div class="hint">${esc(t('Nothing recorded yet.'))}</div>`;
  }
}
