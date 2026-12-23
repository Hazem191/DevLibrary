// Study timer: always visible in the top bar. Counts up, can be paused, and إنهاء records
// what actually elapsed against the note he had open (or a label he types).
import { t } from './locale.js';
import { toast, prompt, modal, esc } from './ui.js';

const KEY = 'studyTimer';
const TARGETS = [15, 25, 45, 60, 90];

let api = null;
let state = {
  running: false,
  baseMs: 0,          // elapsed before the current run
  startedAt: 0,       // epoch ms when the current run began
  targetSec: 0,
  label: '',
  lessonId: null,
  topicId: null,
  libraryId: null,
  context: '',
  beatAt: 0,          // last heartbeat, so a closed app cannot invent hours
  pausedMs: 0,        // total paused time in this session
};
let els = {};
let ticker = null;

const p2 = (n) => String(n).padStart(2, '0');

function fmtClock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h ? `${h}:${p2(m)}:${p2(sec)}` : `${p2(m)}:${p2(sec)}`;
}

export function fmtDuration(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  if (h && m) return `${h} ${t('h')} ${m} ${t('m')}`;
  if (h) return `${h} ${t('h')}`;
  if (m) return `${m} ${t('m')}`;
  return `${s} ${t('s')}`;
}

function elapsedMs() {
  return state.baseMs + (state.running ? Date.now() - state.startedAt : 0);
}

function persist() {
  try {
    api.setSettings({ [KEY]: JSON.stringify(state) });
  } catch (e) { /* the timer must never break the app */ }
}

function idle() {
  state.running = false;
  state.baseMs = 0;
  state.startedAt = 0;
  state.targetSec = 0;
  state.label = '';
  state.lessonId = null;
  state.topicId = null;
  state.libraryId = null;
  state.context = '';
  state.beatAt = 0;
  state.pausedMs = 0;
}

// ---- what he has open right now, from the app's own tree ----
function findNode(id) {
  const tree = (window.__appState && window.__appState.tree) || [];
  const walk = (nodes, trail) => {
    for (const n of nodes) {
      if (n.id === id) return { node: n, trail };
      if (n.lessons) {
        const l = n.lessons.find((x) => x.id === id);
        if (l) return { node: { ...l, _lesson: true }, trail };
      }
      if (n.topics) {
        const r = walk(n.topics, [...trail, n.name]);
        if (r) return r;
      }
      if (n.children) {
        const r = walk(n.children, [...trail, n.name]);
        if (r) return r;
      }
    }
    return null;
  };
  for (const lib of tree) {
    if (lib.id === id) return { node: lib, trail: [] };
    const r = walk([...(lib.categories || []), ...(lib.topics || [])], [lib.name]);
    if (r) return r;
  }
  return null;
}

function currentContext() {
  const route = (window.__appState && window.__appState.route) || { name: 'dashboard' };
  const found = route.id ? findNode(route.id) : null;
  if (found && found.node) {
    const n = found.node;
    const isLesson = !!n._lesson;
    const title = n.title || n.name || '';
    const trail = [...(found.trail || [])];
    const context = [...trail, title].filter(Boolean).join(' › ');
    return {
      label: title,
      lessonId: isLesson ? n.id : null,
      topicId: isLesson ? n.topic_id : (route.name === 'topic' ? n.id : (n.topic_id || null)),
      libraryId: n.library_id || null,
      context,
    };
  }
  const names = { dashboard: 'Dashboard', libraries: 'My Libraries', 'all-topics': 'All Topics', favorites: 'Favorites', revision: 'Revision Center', snippets: 'Code Snippets', capture: 'Quick Capture', search: 'Search', analytics: 'Learning Analytics', export: 'Export Center', settings: 'Settings', guide: 'Guide', study: 'Study Log' };
  const label = names[route.name] ? t(names[route.name]) : t('Study session');
  return { label, lessonId: null, topicId: null, libraryId: null, context: label };
}

// ---- rendering ----
function render() {
  if (!els.root) return;
  const ms = elapsedMs();
  els.elapsed.textContent = fmtClock(ms);
  els.root.classList.toggle('is-running', state.running);
  els.root.classList.toggle('is-idle', !state.running && ms === 0);
  els.root.classList.toggle('is-paused', !state.running && ms > 0);

  const target = Number(state.targetSec) || 0;
  if (target) {
    const left = target * 1000 - ms;
    els.target.textContent = `${t('Target')} ${Math.round(target / 60)} ${t('m')}`;
    els.target.hidden = false;
    if (left >= 0) {
      els.remain.textContent = `${t('left')} ${fmtClock(left)}`;
      els.remain.classList.remove('over');
    } else {
      els.remain.textContent = `+${fmtClock(-left)}`;
      els.remain.classList.add('over');
    }
    els.remain.hidden = false;
  } else {
    els.target.textContent = '⏱ ' + t('Target');
    els.target.hidden = false;
    els.remain.hidden = true;
  }

  const running = state.running;
  els.play.innerHTML = `<svg><use href="#${running ? 'i-pause' : 'i-play'}"/></svg>`;
  els.play.title = running ? t('Pause') : (ms > 0 ? t('Resume') : t('Start'));
  els.play.setAttribute('aria-label', els.play.title);
  els.finish.hidden = ms === 0;
  els.label.textContent = state.label || t('What are you working on?');
  els.label.title = state.context || state.label || '';
  els.label.hidden = !state.label;
}

function startTicker() {
  if (ticker) return;
  ticker = setInterval(() => {
    render();
    if (state.running && Date.now() - state.beatAt > 60000) {
      state.beatAt = Date.now();
      persist();
    }
  }, 1000);
}

// ---- actions ----
function begin() {
  const ctx = currentContext();
  state.running = true;
  state.baseMs = 0;
  state.startedAt = Date.now();
  state.beatAt = Date.now();
  state.label = ctx.label;
  state.lessonId = ctx.lessonId;
  state.topicId = ctx.topicId;
  state.libraryId = ctx.libraryId;
  state.context = ctx.context;
  persist();
  render();
  toast(t('Timer started') + (ctx.label ? ': ' + ctx.label : ''), 'ok');
}

function toggle() {
  if (state.running) {
    state.baseMs += Date.now() - state.startedAt;
    state.pausedFrom = Date.now();
    state.running = false;
    persist();
    render();
    return;
  }
  if (state.baseMs > 0) {
    if (state.pausedFrom) { state.pausedMs = (state.pausedMs || 0) + (Date.now() - state.pausedFrom); state.pausedFrom = 0; }
    state.running = true;
    state.startedAt = Date.now();
    state.beatAt = Date.now();
    state.pausedMs += 0;
    persist();
    render();
    return;
  }
  begin();
}

function setTarget() {
  const body = document.createElement('div');
  body.innerHTML = `
    <div class="field"><label>${esc(t('Target in minutes'))}</label>
      <input class="input" id="tg-min" type="number" min="1" max="600" value="${Math.round((state.targetSec || 2700) / 60)}"></div>
    <div class="row" style="gap:6px;flex-wrap:wrap;margin-top:4px">
      ${TARGETS.map((m) => `<button class="btn sm" data-min="${m}">${m} ${esc(t('m'))}</button>`).join('')}
      <button class="btn sm ghost" data-min="0">${esc(t('No target'))}</button>
    </div>
    <div class="hint" style="margin-top:10px">${esc(t('The target only guides you. إنهاء at any moment saves what you actually studied.'))}</div>`;
  modal({
      title: t('Study target'),
      body,
      actions: [
        { label: 'Cancel', kind: 'ghost', onClick: ({ close }) => close() },
        { label: 'Save', kind: 'primary', onClick: ({ close }) => {
          const v = Number(body.querySelector('#tg-min').value) || 0;
          state.targetSec = Math.max(0, Math.min(600, v)) * 60;
          persist();
          render();
          close();
        } },
      ],
      onMount: () => {
        body.querySelectorAll('[data-min]').forEach((b) => b.addEventListener('click', () => {
          body.querySelector('#tg-min').value = b.dataset.min === '0' ? '' : b.dataset.min;
        }));
      },
    });
}

async function finish() {
  const ms = elapsedMs();
  if (ms < 1000) { toast(t('Nothing to save yet')); return; }
  const seconds = Math.round(ms / 1000);
  const ctx = state.label ? {
    label: state.label, lessonId: state.lessonId, topicId: state.topicId,
    libraryId: state.libraryId, context: state.context,
  } : currentContext();

  const res = await prompt(
    t('Finish session'),
    [{
      key: 'label',
      label: t('Stage label'),
      value: ctx.label || '',
      hint: `${t('Studied')}: ${fmtDuration(seconds)}${state.targetSec ? ' · ' + t('Target') + ': ' + Math.round(state.targetSec / 60) + ' ' + t('m') : ''}`,
    }],
    t('Save session'),
  );
  if (!res) return;

  const startedIso = new Date(Date.now() - ms).toISOString();
  const pausedSeconds = Math.max(0, Math.round((Number(state.pausedMs) || 0) / 1000));
  try {
    await api.createStudySession({
      label: (res.label || '').trim() || ctx.label,
      lessonId: ctx.lessonId,
      topicId: ctx.topicId,
      libraryId: ctx.libraryId,
      context: ctx.context,
      startedAt: startedIso,
      endedAt: new Date().toISOString(),
      seconds,
      targetSeconds: state.targetSec || 0,
      pausedSeconds: pausedSeconds > 0 ? pausedSeconds : 0,
    });
    toast(`${t('Session saved')}: ${fmtDuration(seconds)}`, 'ok');
  } catch (e) {
    toast(String(e.message || e), 'err');
    return;
  }
  idle();
  persist();
  render();
  if (window.__nav && window.__nav.refresh) window.__nav.refresh();
}

function mount(apiRef, navRef) {
  api = apiRef;
  window.__nav = navRef || window.__nav;
  const host = document.getElementById('topbar-persist');
  if (!host) return;

  const root = document.createElement('div');
  root.className = 'study-timer';
  root.id = 'study-timer';
  root.innerHTML = `
    <button class="st-target" id="st-target-btn" title="${esc(t('Set a target'))}"></button>
    <div class="st-main">
      <span class="st-label" id="st-label"></span>
      <span class="st-clock"><span class="st-elapsed" id="st-elapsed">00:00</span><span class="st-remain" id="st-remain" hidden></span></span>
    </div>
    <button class="icon-btn sm st-play" id="st-play" title="${esc(t('Start'))}"><svg><use href="#i-play"/></svg></button>
    <button class="btn sm st-finish" id="st-finish" hidden>${esc(t('Finish'))}</button>`;
  host.insertBefore(root, host.firstChild);

  els = {
    root,
    elapsed: root.querySelector('#st-elapsed'),
    remain: root.querySelector('#st-remain'),
    target: root.querySelector('#st-target-btn'),
    play: root.querySelector('#st-play'),
    finish: root.querySelector('#st-finish'),
    label: root.querySelector('#st-label'),
  };

  root.querySelector('#st-play').addEventListener('click', toggle);
  root.querySelector('#st-finish').addEventListener('click', finish);
  root.querySelector('#st-target-btn').addEventListener('click', setTarget);

  // restore a session that was running when the app closed
  const raw = (window.__appState && window.__appState.settings && window.__appState.settings[KEY]) || '';
  if (raw) {
    try {
      const saved = JSON.parse(raw);
      Object.assign(state, saved);
      if (state.running) {
        const beat = Number(state.beatAt) || Number(state.startedAt) || Date.now();
        const stale = Date.now() - beat > 90000;
        state.baseMs = (Number(state.baseMs) || 0) + Math.max(0, beat - (Number(state.startedAt) || beat));
        state.startedAt = 0;
        state.running = false;
        if (stale) toast(t('A study session was still running. It is paused; press play to continue or إنهاء to save it.'));
      }
    } catch (e) { idle(); }
  }
  render();
  startTicker();

  document.addEventListener('langchange', () => {
    els.target.title = t('Set a target');
    render();
  });
  // the label follows what he has open, until a session starts
  window.__refreshTimerLabel = () => { if (!state.running && !state.baseMs) render(); };
}

export { mount, finish, toggle, state };
