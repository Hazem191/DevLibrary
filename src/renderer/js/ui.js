// Shared UI helpers: formatting, modals, toasts, small DOM utilities.
import { applyTranslations, getLang } from './locale.js';
export const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Dates follow the interface language: Arabic month names with Latin digits, so they
// stay readable next to the numbers everywhere else.
export function dateLocale() {
  return getLang() === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';
}
export function fmtDate(iso, opts) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return '';
  return d.toLocaleDateString(dateLocale(), opts || { day: '2-digit', month: 'short', year: 'numeric' });
}
export function fmtDateTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return '';
  return d.toLocaleString(dateLocale(), { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
export function relTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const diff = Date.now() - d.getTime();
  const mins = Math.round(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return mins + 'm ago';
  const hours = Math.round(mins / 60);
  if (hours < 24) return hours + 'h ago';
  const days = Math.round(hours / 24);
  if (days < 30) return days + 'd ago';
  return fmtDate(iso);
}
export function daysUntil(dateStr) {
  if (!dateStr) return null;
  const today = new Date().toISOString().slice(0, 10);
  const d = String(dateStr).slice(0, 10);
  return Math.round((new Date(d + 'T00:00:00') - new Date(today + 'T00:00:00')) / 86400000);
}

export const STATUS = {
  not_started: { label: 'Not Started', color: '#7c8595', cls: '' },
  in_progress: { label: 'In Progress', color: '#e0a33e', cls: 'amber' },
  understood: { label: 'Understood', color: '#34b3a0', cls: 'teal' },
  practiced: { label: 'Practiced', color: '#5b8def', cls: 'blue' },
  mastered: { label: 'Mastered', color: '#3fbf7f', cls: 'green' },
  needs_revision: { label: 'Needs Revision', color: '#e5645c', cls: 'red' },
};
export const STATUS_ORDER = ['not_started', 'in_progress', 'understood', 'practiced', 'mastered', 'needs_revision'];

export const nav = { go: () => {}, refresh: () => {} };

// ---------- toasts ----------
export function toast(message, type = '') {
  const root = document.getElementById('toast-root');
  const t = document.createElement('div');
  t.className = 'toast ' + type;
  t.innerHTML = (type === 'ok' ? '<svg><use href="#i-check"/></svg>' : type === 'err' ? '<svg><use href="#i-alert"/></svg>' : '') + '<span>' + esc(message) + '</span>';
  root.appendChild(t);
  applyTranslations(t);
  setTimeout(() => { t.style.opacity = '0'; t.style.transition = 'opacity .2s'; setTimeout(() => t.remove(), 220); }, type === 'err' ? 5200 : 2800);
}

// ---------- modal ----------
let modalCleanup = null;
export function closeModal() {
  const root = document.getElementById('modal-root');
  root.classList.remove('open');
  root.innerHTML = '';
  if (modalCleanup) { modalCleanup(); modalCleanup = null; }
}

export function modal({ title, body, actions = [], wide = false, onMount }) {
  const root = document.getElementById('modal-root');
  root.innerHTML = '';
  const wrap = document.createElement('div');
  wrap.innerHTML = `
    <div class="modal-backdrop"></div>
    <div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">
      <div class="modal-head">${esc(title)}</div>
      <div class="modal-body"></div>
      <div class="modal-foot"></div>
    </div>`;
  const box = wrap.querySelector('.modal');
  const bodyEl = wrap.querySelector('.modal-body');
  const footEl = wrap.querySelector('.modal-foot');
  if (typeof body === 'string') bodyEl.innerHTML = body;
  else if (body) bodyEl.appendChild(body);
  for (const a of actions) {
    const b = document.createElement('button');
    b.className = 'btn ' + (a.kind || '');
    b.textContent = a.label;
    b.addEventListener('click', () => a.onClick && a.onClick({ close: closeModal, bodyEl }));
    if (a.grow) { b.classList.add('spacer'); b.style.flex = '1'; }
    footEl.appendChild(b);
  }
  root.appendChild(wrap);
  root.classList.add('open');
  applyTranslations(root);
  wrap.querySelector('.modal-backdrop').addEventListener('click', closeModal);
  if (onMount) onMount({ bodyEl, close: closeModal });
  const first = box.querySelector('input, textarea, select');
  if (first) setTimeout(() => first.focus(), 30);
  const keyHandler = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); closeModal(); }
    if (e.key === 'Enter' && e.target.tagName === 'INPUT' && !e.shiftKey) {
      const primary = footEl.querySelector('.btn.primary');
      if (primary) { e.preventDefault(); primary.click(); }
    }
  };
  document.addEventListener('keydown', keyHandler, true);
  modalCleanup = () => document.removeEventListener('keydown', keyHandler, true);
  return { close: closeModal, bodyEl };
}

export function prompt(title, fields, okLabel = 'Save') {
  return new Promise((resolve) => {
    const body = document.createElement('div');
    for (const f of fields) {
      const wrap = document.createElement('div');
      wrap.className = 'field';
      const id = 'f_' + f.key;
      const label = document.createElement('label');
      label.setAttribute('for', id);
      label.textContent = f.label;
      wrap.appendChild(label);
      let input;
      if (f.type === 'select') {
        input = document.createElement('select');
        input.className = 'select';
        for (const o of f.options) {
          const opt = document.createElement('option');
          opt.value = o.value;
          opt.textContent = o.label;
          if (String(o.value) === String(f.value)) opt.selected = true;
          input.appendChild(opt);
        }
      } else if (f.type === 'textarea') {
        input = document.createElement('textarea');
        input.className = 'textarea';
        input.value = f.value || '';
      } else {
        input = document.createElement('input');
        input.className = 'input';
        input.type = f.type || 'text';
        input.value = f.value || '';
      }
      input.id = id;
      input.dataset.key = f.key;
      if (f.placeholder) input.placeholder = f.placeholder;
      wrap.appendChild(input);
      if (f.hint) {
        const h = document.createElement('div');
        h.className = 'hint';
        h.textContent = f.hint;
        wrap.appendChild(h);
      }
      body.appendChild(wrap);
    }
    const collect = () => {
      const out = {};
      body.querySelectorAll('[data-key]').forEach((i) => { out[i.dataset.key] = i.value; });
      return out;
    };
    modal({
      title,
      body,
      actions: [
        { label: 'Cancel', kind: 'ghost', onClick: ({ close }) => { close(); resolve(null); } },
        { label: okLabel, kind: 'primary', onClick: ({ close }) => { const v = collect(); close(); resolve(v); } },
      ],
    });
  });
}

export function confirmDialog(title, message, okLabel = 'Delete', danger = true) {
  return new Promise((resolve) => {
    modal({
      title,
      body: `<p style="margin:0 0 6px;color:var(--text-2);font-size:13px;line-height:1.55">${esc(message)}</p>`,
      actions: [
        { label: 'Cancel', kind: 'ghost', onClick: ({ close }) => { close(); resolve(false); } },
        { label: okLabel, kind: danger ? 'primary danger' : 'primary', onClick: ({ close }) => { close(); resolve(true); } },
      ],
    });
  });
}

export function emptyState(icon, title, text, actionLabel, onAction) {
  const div = document.createElement('div');
  div.className = 'empty';
  div.innerHTML = `<div class="ic"><svg><use href="#${icon}"/></svg></div><h3>${esc(title)}</h3><p>${esc(text)}</p>`;
  if (actionLabel) {
    const b = document.createElement('button');
    b.className = 'btn primary';
    b.textContent = actionLabel;
    b.addEventListener('click', onAction);
    div.appendChild(b);
  }
  return div;
}

export function statusChip(status) {
  const s = STATUS[status] || STATUS.not_started;
  return `<span class="chip ${s.cls}"><span class="badge-dot" style="background:${s.color}"></span>${s.label}</span>`;
}

export function debounce(fn, ms) {
  let t = null;
  const wrapped = (...args) => {
    if (t) clearTimeout(t);
    t = setTimeout(() => { t = null; fn(...args); }, ms);
  };
  wrapped.flush = (...args) => { if (t) { clearTimeout(t); t = null; } fn(...args); };
  wrapped.cancel = () => { if (t) { clearTimeout(t); t = null; } };
  return wrapped;
}
