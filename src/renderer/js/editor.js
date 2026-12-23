// Rich text editor: contenteditable with a formatting toolbar, real paste handling,
// code highlighting and checklist/table/callout blocks.
import { sanitizeHtml, textToParagraphs } from './sanitize.js';

const LANGS = ['plaintext', 'csharp', 'javascript', 'typescript', 'python', 'java', 'cpp', 'c', 'sql', 'bash', 'json', 'xml', 'css', 'go', 'rust', 'php', 'ruby', 'kotlin', 'swift', 'dart'];
const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function hl() {
  return window.hljs || null;
}

export function highlightPre(pre, lang) {
  const code = pre.querySelector('code');
  if (!code) return;
  const h = hl();
  const raw = code.dataset.raw != null ? code.dataset.raw : code.textContent;
  code.dataset.raw = raw;
  const l = lang || (/(?:language)-([a-z0-9+#.-]+)/i.exec(code.className) || [])[1] || '';
  let html = null;
  try {
    if (h) {
      if (l && l !== 'plaintext' && h.getLanguage(l)) html = h.highlight(raw, { language: l, ignoreIllegals: true }).value;
      else if (l && l !== 'plaintext') html = h.highlightAuto(raw).value;
    }
  } catch (e) { html = null; }
  code.innerHTML = html != null ? html : esc(raw);
  code.classList.add('hljs');
  if (l) { code.classList.add('language-' + l); }
  let badge = pre.querySelector('.code-lang');
  if (!badge) {
    badge = document.createElement('span');
    badge.className = 'code-lang';
    badge.contentEditable = 'false';
    pre.insertBefore(badge, pre.firstChild);
  }
  badge.textContent = l || 'code';
}

export class Editor {
  constructor({ el, placeholder = 'Start writing…', onChange = () => {}, compact = false, onStats = null }) {
    this.el = el;
    this.onChange = onChange;
    this.onStats = onStats;
    this.compact = compact;
    this.el.classList.add('prose');
    this.el.setAttribute('contenteditable', 'true');
    this.el.setAttribute('spellcheck', 'true');
    if (placeholder) this.el.setAttribute('data-placeholder', placeholder);
    this.lastPaste = null;
    this.bind();
    this.hlTimer = null;
  }

  bind() {
    this.el.addEventListener('paste', (e) => this.handlePaste(e));
    this.el.addEventListener('input', () => {
      this.onChange();
      this.scheduleHighlight();
      this.emitStats();
    });
    this.el.addEventListener('keydown', (e) => this.handleKey(e));
    this.el.addEventListener('drop', (e) => this.handleDrop(e));
    this.el.addEventListener('blur', () => this.stripHighlightArtifacts());
    this.el.addEventListener('click', (e) => {
      const a = e.target.closest && e.target.closest('a');
      if (a && a.getAttribute('href') && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        window.ui && window.ui.openExternal && window.ui.openExternal(a.getAttribute('href'));
      }
    });
  }

  emitStats() {
    if (!this.onStats) return;
    const text = this.el.innerText || '';
    const words = text.trim() ? text.trim().split(/\s+/).length : 0;
    this.onStats({ words, chars: text.length, headings: this.getHeadings() });
  }

  handleKey(e) {
    // Tab inside a code block inserts two spaces instead of moving focus
    if (e.key === 'Tab') {
      const pre = this.currentBlock('PRE');
      if (pre) {
        e.preventDefault();
        document.execCommand('insertText', false, '  ');
      }
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      const pre = this.currentBlock('PRE');
      if (pre) return; // let the browser add a newline inside code
      // exit a code block or callout on triple enter
      const block = this.currentBlock();
      if (block && block.tagName === 'PRE') { e.preventDefault(); }
    }
  }

  currentBlock(tag) {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return null;
    let node = sel.getRangeAt(0).startContainer;
    if (node.nodeType === 3) node = node.parentNode;
    while (node && node !== this.el) {
      if (tag) { if (node.tagName === tag) return node; }
      else if (/^(PRE|BLOCKQUOTE|P|LI|H1|H2|H3|H4)$/.test(node.tagName)) return node;
      node = node.parentNode;
    }
    return null;
  }

  // ---------- paste ----------
  async handlePaste(e) {
    const dt = e.clipboardData;
    if (!dt) return;
    e.preventDefault();
    e.stopPropagation();

    const imageItem = Array.from(dt.items || []).find((i) => i.kind === 'file' && i.type.startsWith('image/'));
    if (imageItem) {
      const file = imageItem.getAsFile();
      if (file) { await this.insertImageFile(file); return; }
    }

    const html = dt.getData('text/html');
    const text = dt.getData('text/plain') || '';
    let mode = 'plain';
    let out = '';
    if (html && html.trim()) {
      try {
        out = sanitizeHtml(html);
        mode = 'rich';
      } catch (err) {
        out = '';
      }
      if (!out.trim()) {
        out = textToParagraphs(text);
        mode = 'plain';
        window.ui && window.ui.toast('That paste could not keep its formatting, so the text was inserted plain.', 'err');
      }
    } else if (text) {
      out = textToParagraphs(text);
    }
    if (!out) return;
    this.insertHtml(out);
    this.lastPaste = mode === 'rich' ? this.describePaste(out) : null;
    this.onChange(true);
    this.scheduleHighlight(60);
    this.emitStats();
  }

  describePaste(html) {
    const d = document.createElement('div');
    d.innerHTML = html;
    const count = (sel) => d.querySelectorAll(sel).length;
    const bits = [];
    const h = count('h1,h2,h3,h4');
    const li = count('li');
    const rows = count('tr');
    const pre = count('pre');
    const tbl = count('table');
    const links = count('a');
    const bold = count('strong,b,em,i,u');
    if (h) bits.push(h + ' heading' + (h > 1 ? 's' : ''));
    if (tbl) bits.push(tbl + ' table' + (tbl > 1 ? 's' : ''));
    if (rows) bits.push(rows + ' rows');
    if (li) bits.push(li + ' list item' + (li > 1 ? 's' : ''));
    if (pre) bits.push(pre + ' code block' + (pre > 1 ? 's' : ''));
    if (links) bits.push(links + ' link' + (links > 1 ? 's' : ''));
    if (bold) bits.push('inline formatting');
    return bits.join(' · ');
  }

  async insertImageFile(file) {
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const saved = await window.api.saveAttachment({ dataUrl: reader.result, filename: file.name });
        this.insertHtml(`<p><img src="${saved.ref}" alt="${esc(file.name)}"></p>`);
        this.onChange(true);
      } catch (err) {
        window.ui && window.ui.toast('Image could not be saved: ' + err.message, 'err');
      }
    };
    reader.readAsDataURL(file);
  }

  async handleDrop(e) {
    const files = Array.from((e.dataTransfer && e.dataTransfer.files) || []).filter((f) => f.type.startsWith('image/'));
    if (!files.length) return;
    e.preventDefault();
    for (const f of files) await this.insertImageFile(f);
  }

  // ---------- insertion helpers ----------
  insertHtml(html) {
    this.el.focus();
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount || !this.el.contains(sel.anchorNode)) {
      const range = document.createRange();
      range.selectNodeContents(this.el);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
    }
    document.execCommand('insertHTML', false, html);
  }

  insertText(text) {
    document.execCommand('insertText', false, text);
  }

  exec(cmd, value = null) {
    this.el.focus();
    document.execCommand(cmd, false, value);
    this.onChange();
    this.scheduleHighlight();
  }

  formatBlock(tag) {
    const cur = this.currentBlock();
    if (cur && cur.tagName === tag.toUpperCase()) tag = 'p';
    document.execCommand('formatBlock', false, tag);
    this.onChange();
  }

  insertCodeBlock(lang = 'plaintext') {
    const sel = window.getSelection();
    const text = sel && sel.rangeCount ? sel.toString() : '';
    const html = `<pre><code class="language-${esc(lang)}">${esc(text)}</code></pre><p><br></p>`;
    this.insertHtml(html);
    const pres = this.el.querySelectorAll('pre');
    const last = pres[pres.length - 1];
    if (last) {
      highlightPre(last, lang);
      const code = last.querySelector('code');
      if (code) {
        const range = document.createRange();
        range.selectNodeContents(code);
        range.collapse(false);
        sel.removeAllRanges();
        sel.addRange(range);
      }
    }
    this.onChange(true);
  }

  setBlockLanguage(lang) {
    const pre = this.currentBlock('PRE');
    if (!pre) { window.ui && window.ui.toast('Put the cursor inside a code block first.', 'err'); return; }
    const code = pre.querySelector('code');
    if (!code) return;
    code.className = 'language-' + lang;
    highlightPre(pre, lang);
    this.onChange(true);
  }

  insertTable(rows = 3, cols = 3) {
    let html = '<table><thead><tr>';
    for (let c = 0; c < cols; c++) html += `<th>Column ${c + 1}</th>`;
    html += '</tr></thead><tbody>';
    for (let r = 0; r < rows - 1; r++) {
      html += '<tr>';
      for (let c = 0; c < cols; c++) html += '<td>&nbsp;</td>';
      html += '</tr>';
    }
    html += '</tbody></table><p><br></p>';
    this.insertHtml(html);
    this.onChange(true);
  }

  insertChecklist() {
    this.insertHtml('<ul class="checklist"><li><input type="checkbox"> <span>First item</span></li><li><input type="checkbox"> <span>Second item</span></li></ul>');
    this.onChange(true);
  }

  insertCallout(variant = '') {
    this.insertHtml(`<div class="callout ${variant}"><span class="ci">ⓘ</span><div contenteditable="true">Key point goes here.</div></div><p><br></p>`);
    this.onChange(true);
  }

  insertLink(url) {
    if (!url) return;
    const sel = window.getSelection();
    const text = sel && sel.rangeCount ? sel.toString() : '';
    if (text) document.execCommand('createLink', false, url);
    else this.insertHtml(`<a href="${esc(url)}">${esc(url)}</a>`);
    this.onChange(true);
  }

  insertInlineCode() {
    const sel = window.getSelection();
    const text = sel && sel.rangeCount ? sel.toString() : '';
    this.insertHtml('<code>' + esc(text || 'code') + '</code>');
    this.onChange(true);
  }

  insertInternalLink(lesson) {
    this.insertHtml(`<a href="dl://lesson/${lesson.id}" class="internal">${esc(lesson.title)}</a>`);
    this.onChange(true);
  }

  // ---------- highlight ----------
  scheduleHighlight(delay = 450) {
    if (this.hlTimer) clearTimeout(this.hlTimer);
    this.hlTimer = setTimeout(() => this.highlightAll(), delay);
  }

  highlightAll() {
    const sel = window.getSelection();
    const anchor = sel && sel.anchorNode ? (sel.anchorNode.nodeType === 3 ? sel.anchorNode.parentNode : sel.anchorNode) : null;
    this.el.querySelectorAll('pre').forEach((pre) => {
      if (anchor && pre.contains(anchor)) return; // don't rewrite the block being typed in
      highlightPre(pre);
    });
  }

  stripHighlightArtifacts() {
    // nothing destructive here; kept for clarity of intent
  }

  getHeadings() {
    return Array.from(this.el.querySelectorAll('h1,h2,h3,h4')).map((h) => ({
      level: Number(h.tagName[1]),
      text: h.textContent.trim(),
      id: h.dataset.hid || (h.dataset.hid = 'h' + Math.random().toString(36).slice(2, 8)),
    }));
  }

  getHtml() {
    const clone = this.el.cloneNode(true);
    clone.querySelectorAll('.code-lang').forEach((n) => n.remove());
    clone.querySelectorAll('pre > code').forEach((code) => {
      if (code.dataset && code.dataset.raw != null) {
        code.textContent = code.dataset.raw;
        delete code.dataset.raw;
      }
      code.removeAttribute('class');
      const pre = code.parentElement;
      const lang = pre && pre.dataset && pre.dataset.lang;
      if (lang) code.setAttribute('class', 'language-' + lang);
    });
    // preserve the language on the code element itself
    this.el.querySelectorAll('pre > code').forEach((code) => {
      const m = /language-([a-z0-9+#.-]+)/i.exec(code.className);
      if (m) {
        const target = clone.querySelectorAll('pre > code')[Array.from(this.el.querySelectorAll('pre > code')).indexOf(code)];
        if (target) target.setAttribute('class', 'language-' + m[1]);
      }
    });
    clone.querySelectorAll('[contenteditable]').forEach((n) => n.removeAttribute('contenteditable'));
    clone.querySelectorAll('img').forEach((img) => {
      if (img.getAttribute('src') && img.getAttribute('src').startsWith('file:')) {
        const m = /attachments[\\/]([^\\/]+)$/.exec(img.getAttribute('src'));
        if (m) img.setAttribute('src', 'dl://att/' + m[1]);
      }
    });
    return clone.innerHTML;
  }

  setHtml(html) {
    this.el.innerHTML = this.prepareForDisplay(html);
    this.scheduleHighlight(30);
    this.emitStats();
  }

  prepareForDisplay(html) {
    const base = window.__attachmentsBase || '';
    let out = String(html || '');
    out = out.replace(/dl:\/\/att\/([^"'\s)>]+)/g, (m, name) => base ? base.replace(/\/$/, '') + '/' + name : m);
    return out;
  }

  focus() { this.el.focus(); }
}

export function buildToolbar(editor, { compact = false } = {}) {
  const bar = document.createElement('div');
  bar.className = 'toolbar';
  const mk = (html, title, fn, cls = '') => {
    const b = document.createElement('button');
    b.className = 'tb ' + cls;
    b.type = 'button';
    b.title = title;
    b.innerHTML = html;
    b.addEventListener('mousedown', (e) => e.preventDefault());
    b.addEventListener('click', fn);
    return b;
  };
  const sep = () => { const s = document.createElement('div'); s.className = 'tsep'; return s; };

  bar.append(
    mk('H1', 'Heading 1 (Ctrl+Alt+1)', () => editor.formatBlock('h1')),
    mk('H2', 'Heading 2 (Ctrl+Alt+2)', () => editor.formatBlock('h2')),
    mk('H3', 'Heading 3 (Ctrl+Alt+3)', () => editor.formatBlock('h3')),
    sep(),
    mk('<b>B</b>', 'Bold (Ctrl+B)', () => editor.exec('bold')),
    mk('<i>I</i>', 'Italic (Ctrl+I)', () => editor.exec('italic')),
    mk('<u>U</u>', 'Underline (Ctrl+U)', () => editor.exec('underline')),
    mk('<s>S</s>', 'Strikethrough', () => editor.exec('strikeThrough')),
    sep(),
    mk('<svg><use href="#i-ul"/></svg>', 'Bulleted list', () => editor.exec('insertUnorderedList')),
    mk('<svg><use href="#i-ol"/></svg>', 'Numbered list', () => editor.exec('insertOrderedList')),
    mk('<svg><use href="#i-checkbox"/></svg>', 'Checklist', () => editor.insertChecklist()),
    sep(),
    mk('<svg><use href="#i-quote"/></svg>', 'Blockquote', () => editor.formatBlock('blockquote')),
    mk('<svg><use href="#i-info"/></svg>', 'Callout', () => editor.insertCallout()),
    mk('<svg><use href="#i-table"/></svg>', 'Insert table', async () => {
      const res = await window.ui.prompt('Insert table', [{ key: 'rows', label: 'Rows', value: '3', type: 'number' }, { key: 'cols', label: 'Columns', value: '3', type: 'number' }], 'Insert');
      if (res) editor.insertTable(Math.max(1, Number(res.rows) || 3), Math.max(1, Number(res.cols) || 3));
    }),
    sep(),
    mk('<svg><use href="#i-code"/></svg>', 'Inline code', () => editor.insertInlineCode()),
    mk('{ }', 'Code block', () => editor.insertCodeBlock(langSel.value || 'plaintext')),
    mk('<svg><use href="#i-link"/></svg>', 'Link', async () => {
      const url = await window.ui.prompt('Add link', [{ key: 'url', label: 'URL', value: 'https://', type: 'text' }], 'Add link');
      if (url && url.url) editor.insertLink(url.url);
    }),
    mk('<svg><use href="#i-image"/></svg>', 'Insert image', async () => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.onchange = async () => { if (input.files[0]) await editor.insertImageFile(input.files[0]); };
      input.click();
    }),
    mk('<svg><use href="#i-divider"/></svg>', 'Divider', () => editor.exec('insertHorizontalRule')),
    mk('<svg><use href="#i-x"/></svg>', 'Clear formatting', () => editor.exec('removeFormat'))
  );

  const langSel = document.createElement('select');
  langSel.className = 'select';
  langSel.style.width = '118px';
  langSel.style.height = '26px';
  langSel.style.fontSize = '11.5px';
  langSel.style.padding = '0 24px 0 8px';
  langSel.title = 'Code language';
  for (const l of LANGS) {
    const o = document.createElement('option');
    o.value = l;
    o.textContent = l;
    langSel.appendChild(o);
  }
  langSel.addEventListener('mousedown', (e) => e.stopPropagation());
  langSel.addEventListener('change', () => editor.setBlockLanguage(langSel.value));
  if (!compact) bar.appendChild(sep());
  bar.appendChild(langSel);

  return bar;
}
