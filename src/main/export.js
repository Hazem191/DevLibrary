'use strict';
// Export engine: builds a print-ready document from the knowledge base.
// PDF rendering (Chromium print path) lives in pdf.js; this module owns document structure,
// templates, typography and the print stylesheet.
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const hljs = require('highlight.js');
const repo = require('./repo');

const TEMPLATES = {
  compact: {
    id: 'compact', name: 'Compact Notes', desc: 'Dense, tight notes for fast reading and small page counts.',
    font: 'sans', fontSize: 9.2, lineHeight: 1.4, margin: 14, accent: '#1f5fd0',
    cover: false, chapterBreak: false, toc: true, rule: false, meta: true, tocLessons: false,
  },
  standard: {
    id: 'standard', name: 'Standard Notes', desc: 'Comfortable everyday notes with a light cover and contents page.',
    font: 'sans', fontSize: 10.5, lineHeight: 1.55, margin: 18, accent: '#2f6feb',
    cover: true, chapterBreak: true, toc: true, rule: true, meta: true, tocLessons: false,
  },
  book: {
    id: 'book', name: 'Professional Study Book', desc: 'Serif book typography, numbered chapters, full contents and running heads.',
    font: 'serif', fontSize: 10.5, lineHeight: 1.62, margin: 20, accent: '#1d3f6e',
    cover: true, chapterBreak: true, toc: true, rule: true, meta: true, tocLessons: true, numbering: true,
  },
  interview: {
    id: 'interview', name: 'Interview Revision Guide', desc: 'Question-and-answer layout built from each lesson interview notes.',
    font: 'sans', fontSize: 10, lineHeight: 1.5, margin: 16, accent: '#0f766e',
    cover: true, chapterBreak: true, toc: true, rule: true, meta: false, tocLessons: true, qa: true,
  },
};

const FONT_STACKS = {
  sans: `-apple-system, "Segoe UI", "Helvetica Neue", Arial, "Noto Sans Arabic", sans-serif`,
  serif: `Georgia, "Iowan Old Style", "Times New Roman", "Noto Naskh Arabic", "Amiri", serif`,
  mono: `ui-monospace, "Cascadia Mono", "SF Mono", Consolas, "Liberation Mono", monospace`,
};

const PRINT_HL_CSS = `
.hljs{color:#1f2328}
.hljs-comment,.hljs-quote{color:#6a737d;font-style:italic}
.hljs-keyword,.hljs-selector-tag,.hljs-literal,.hljs-type{color:#a626a4}
.hljs-string,.hljs-doctag,.hljs-regexp,.hljs-addition{color:#22863a}
.hljs-number,.hljs-symbol,.hljs-bullet{color:#b76b01}
.hljs-title,.hljs-title.function_,.hljs-section,.hljs-name{color:#1d4ed8}
.hljs-title.class_,.hljs-class .hljs-title{color:#0e7490}
.hljs-attr,.hljs-attribute,.hljs-variable,.hljs-template-variable,.hljs-selector-id,.hljs-selector-class{color:#0550ae}
.hljs-built_in,.hljs-builtin-name{color:#8250df}
.hljs-meta{color:#8250df}
.hljs-deletion{color:#b31d28;background:#ffeef0}
.hljs-emphasis{font-style:italic}
.hljs-strong{font-weight:700}
`;

function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return '';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}
function statusLabel(s) {
  return repo.STATUS_LABEL[s] || 'Not Started';
}

// Sanitize stored lesson HTML for a print document and highlight code blocks.
function cleanLessonHtml(html, dataDir) {
  let out = String(html || '');
  if (!out.trim()) return '';
  out = out
    .replace(/<\s*(script|style|iframe|object|embed|link|meta)[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/<\s*(script|style|iframe|object|embed|link|meta)\b[^>]*\/?\s*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*"[^"]*"/gi, '')
    .replace(/\son[a-z]+\s*=\s*'[^']*'/gi, '')
    .replace(/\son[a-z]+\s*=\s*[^\s>]+/gi, '')
    .replace(/javascript:/gi, '');
  // attachments -> absolute file URLs so the print window can load them
  out = out.replace(/dl:\/\/att\/([^"'\s)>]+)/g, (m, name) => {
    try { return pathToFileURL(repo.attachmentPath(name)).href; } catch (e) { return m; }
  });
  // highlight code blocks
  out = out.replace(/<pre(\s[^>]*)?>([\s\S]*?)<\/pre>/gi, (m, attrs, inner) => {
    const codeMatch = /<code([^>]*)>([\s\S]*?)<\/code>/i.exec(inner);
    const langMatch = /(?:language|lang)-([a-z0-9+#-]+)/i.exec((codeMatch && codeMatch[1]) || attrs || '');
    const rawCode = decodeEntities((codeMatch ? codeMatch[2] : inner).replace(/<br\s*\/?>/gi, '\n'));
    let lang = langMatch ? langMatch[1].toLowerCase() : '';
    let highlighted = null;
    try {
      if (lang && hljs.getLanguage(lang)) highlighted = hljs.highlight(rawCode, { language: lang, ignoreIllegals: true }).value;
      else if (lang === 'text' || lang === 'plaintext' || !lang) highlighted = null;
      else highlighted = hljs.highlightAuto(rawCode).value;
    } catch (e) { highlighted = null; }
    const cls = 'hljs' + (lang ? ' language-' + lang : '');
    const body = highlighted != null ? highlighted : esc(rawCode);
    return `<pre class="code-block"><code class="${cls}">${body}</code></pre>`;
  });
  // tables: wrap so they cannot break badly across pages
  out = out.replace(/<table(\s[^>]*)?>/gi, '<table class="tbl"$1>');
  return out;
}
function decodeEntities(s) {
  return repo.decodeEntities(String(s || '').replace(/<[^>]+>/g, ''));
}

// ---------- scope resolution ----------
function collectLessons(scope) {
  const out = [];
  const pushLesson = (lessonId, chapterTitle, topicTitle, chapterMeta) => {
    const l = repo.getLesson(lessonId);
    if (l) out.push({ lesson: l, chapter: chapterTitle, topic: topicTitle, chapterMeta });
  };
  if (scope.type === 'lesson') {
    pushLesson(scope.id, 'Lesson', '', {});
    return out;
  }
  if (scope.type === 'topic') {
    const t = repo.getAll('topics').find((x) => x.id === scope.id);
    if (!t) return out;
    for (const l of repo.listLessons(t.id)) pushLesson(l.id, t.name, t.name, {});
    return out;
  }
  if (scope.type === 'selected' && Array.isArray(scope.ids)) {
    for (const id of scope.ids) {
      const l = repo.getLesson(id);
      if (l) out.push({ lesson: l, chapter: l.topicName || 'Lessons', topic: l.topicName, chapterMeta: {} });
    }
    return out;
  }
  // library / category: walk the hierarchy
  const tree = repo.tree();
  const libs = scope.type === 'library' ? tree.filter((l) => l.id === scope.id) : tree;
  for (const lib of libs) {
    const walkCats = (cats, parentTitle) => {
      for (const c of cats) {
        const chapterTitle = parentTitle ? parentTitle + ' › ' + c.name : c.name;
        for (const t of c.topics) {
          for (const l of t.lessons) pushLesson(l.id, chapterTitle, t.name, { library: lib.name });
        }
        walkCats(c.children || [], chapterTitle);
      }
    };
    if (scope.type === 'category') {
      // find this category inside the tree
      const find = (cats, parentTitle) => {
        for (const c of cats) {
          const title = parentTitle ? parentTitle + ' › ' + c.name : c.name;
          if (c.id === scope.id) {
            for (const t of c.topics) for (const l of t.lessons) pushLesson(l.id, title, t.name, { library: lib.name });
            walkCats(c.children || [], title);
            return true;
          }
          if (find(c.children || [], title)) return true;
        }
        return false;
      };
      find(lib.categories, '');
    } else {
      for (const t of lib.topics) for (const l of t.lessons) pushLesson(l.id, lib.name, t.name, { library: lib.name });
      walkCats(lib.categories, '');
    }
  }
  return out;
}

function scopeTitle(scope) {
  if (scope.type === 'lesson') { const l = repo.getLesson(scope.id); return l ? l.title : 'Lesson'; }
  if (scope.type === 'topic') { const t = repo.getAll('topics').find((x) => x.id === scope.id); return t ? t.name : 'Topic'; }
  if (scope.type === 'library') { const l = repo.getAll('libraries').find((x) => x.id === scope.id); return l ? l.name : 'Library'; }
  if (scope.type === 'category') { const c = repo.getAll('categories').find((x) => x.id === scope.id); return c ? c.name : 'Category'; }
  if (scope.type === 'selected') return 'Selected lessons';
  return 'DevLibrary export';
}

// ---------- document build ----------
function buildDocument({ scope, template: templateId, options: userOptions }) {
  const tpl = TEMPLATES[templateId] || TEMPLATES.standard;
  const opts = {
    fontSize: tpl.fontSize, lineHeight: tpl.lineHeight, margin: tpl.margin, accent: tpl.accent,
    font: tpl.font, includeToc: tpl.toc, includeMeta: tpl.meta, pageNumbers: true, headerFooter: true,
    tocLessons: !!tpl.tocLessons, cover: tpl.cover, chapterBreak: tpl.chapterBreak, numbering: !!tpl.numbering,
    ...(userOptions || {}),
  };
  const items = collectLessons(scope);
  const title = scopeTitle(scope);
  const toc = [];
  const body = [];
  let hid = 0;
  let chapterNo = 0;
  let topicNo = 0;
  let lessonNo = 0;

  const head = (level, text, cls) => {
    hid += 1;
    const id = 'h' + hid;
    toc.push({ level, text, id, cls: cls || '' });
    return `<h${level} id="${id}" class="${cls || ''}">${esc(text)}</h${level}>`;
  };

  const renderSections = (lesson, lvlBase) => {
    const s = lesson.sections || {};
    const blocks = [
      ['personal', 'Personal Understanding'],
      ['examples', 'Practical Examples'],
      ['code', 'Code Examples'],
      ['interview', 'Interview Questions'],
      ['notes', 'Important Notes'],
      ['weak', 'Weak Points'],
      ['refs', 'References and Resources'],
    ];
    let out = '';
    for (const [key, label] of blocks) {
      const html = cleanLessonHtml(s[key], null);
      if (!html.trim()) continue;
      out += `<div class="section"><div class="section-label">${esc(label)}</div>${html}</div>`;
    }
    return out;
  };

  const metaLine = (lesson) => {
    if (!opts.includeMeta) return '';
    const bits = [];
    bits.push(`<span class="badge st-${lesson.status}">${esc(statusLabel(lesson.status))}</span>`);
    if (lesson.tags) for (const tag of String(lesson.tags).split(',').map((x) => x.trim()).filter(Boolean).slice(0, 8)) bits.push(`<span class="tag">${esc(tag)}</span>`);
    if (lesson.understanding) bits.push(`<span class="mut">Understanding ${lesson.understanding}/5</span>`);
    if (lesson.updated_at) bits.push(`<span class="mut">Updated ${esc(fmtDate(lesson.updated_at))}</span>`);
    return `<div class="lesson-meta">${bits.join('<span class="sep">·</span>')}</div>`;
  };

  if (tpl.qa) {
    // Interview Revision Guide: question-and-answer cards grouped by topic
    let curChapter = null;
    let curTopic = null;
    for (const it of items) {
      const l = it.lesson;
      if (it.chapter !== curChapter) {
        if (curChapter !== null && opts.chapterBreak) body.push('<div class="chapter-break"></div>');
        curChapter = it.chapter;
        chapterNo += 1;
        topicNo = 0; lessonNo = 0;
        body.push(`<section class="chapter">${head(1, `${chapterNo}. ${curChapter}`, 'chapter-title')}`);
        curTopic = null;
      }
      if (it.topic && it.topic !== curTopic) {
        curTopic = it.topic;
        topicNo += 1; lessonNo = 0;
        body.push(head(2, `${chapterNo}.${topicNo} ${curTopic}`, 'topic-title'));
      }
      lessonNo += 1;
      const num = `${chapterNo}.${topicNo}.${lessonNo}`;
      const s = l.sections || {};
      const questionsHtml = cleanLessonHtml(s.interview, null);
      const notesHtml = cleanLessonHtml(s.notes, null);
      const weakHtml = cleanLessonHtml(s.weak, null);
      const codeHtml = cleanLessonHtml(s.code, null);
      body.push(`<div class="qa-card">`);
      body.push(head(3, `${num} ${l.title}`, 'lesson-title'));
      if (questionsHtml.trim()) {
        body.push(`<div class="section">${questionsHtml}</div>`);
      } else {
        body.push(`<div class="section muted-note">No interview questions recorded for this lesson yet.</div>`);
      }
      if (notesHtml.trim()) body.push(`<div class="section"><div class="section-label">Key points</div>${notesHtml}</div>`);
      if (codeHtml.trim()) body.push(`<div class="section"><div class="section-label">Code to recall</div>${codeHtml}</div>`);
      if (weakHtml.trim()) body.push(`<div class="section warn"><div class="section-label">Watch out</div>${weakHtml}</div>`);
      body.push('</div>');
    }
    if (curChapter !== null) body.push('</section>');
  } else {
    let curChapter = null;
    let curTopic = null;
    for (const it of items) {
      const l = it.lesson;
      if (it.chapter !== curChapter) {
        if (curChapter !== null && opts.chapterBreak) body.push('<div class="chapter-break"></div>');
        curChapter = it.chapter;
        chapterNo += 1; topicNo = 0; lessonNo = 0;
        body.push(`<section class="chapter">`);
        body.push(head(1, opts.numbering ? `${chapterNo}. ${curChapter}` : curChapter, 'chapter-title'));
        curTopic = null;
      }
      if (it.topic && it.topic !== curTopic) {
        curTopic = it.topic;
        topicNo += 1; lessonNo = 0;
        body.push(head(2, opts.numbering ? `${chapterNo}.${topicNo} ${curTopic}` : curTopic, 'topic-title'));
      }
      lessonNo += 1;
      const num = opts.numbering ? `${chapterNo}.${topicNo}.${lessonNo}` : '';
      body.push(`<article class="lesson">`);
      body.push(`<div class="lesson-head">${head(3, (num ? num + ' ' : '') + l.title, 'lesson-title')}${metaLine(l)}</div>`);
      if (l.description) body.push(`<p class="lesson-desc">${esc(l.description)}</p>`);
      const mainHtml = cleanLessonHtml(l.content, null);
      if (mainHtml.trim()) body.push(`<div class="lesson-body">${mainHtml}</div>`);
      body.push(renderSections(l));
      body.push(`</article>`);
    }
    if (curChapter !== null) body.push('</section>');
  }

  const lessonCount = items.length;
  const cover = opts.cover
    ? `<section class="cover">
        <div class="cover-mark">DevLibrary</div>
        <div class="cover-rule"></div>
        <h1 class="cover-title">${esc(title)}</h1>
        <div class="cover-sub">${esc(tpl.name)}</div>
        <div class="cover-meta">
          <div>${lessonCount} lesson${lessonCount === 1 ? '' : 's'}</div>
          <div>${esc(new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' }))}</div>
        </div>
        <div class="cover-foot">Generated from the personal knowledge base</div>
      </section>`
    : `<section class="plain-head"><h1 class="doc-title">${esc(title)}</h1><div class="doc-sub">${esc(tpl.name)} · ${lessonCount} lesson${lessonCount === 1 ? '' : 's'} · ${esc(fmtDate(new Date().toISOString()))}</div></section>`;

  const tocHtml = opts.includeToc && toc.length
    ? `<section class="toc-page"><h1 class="toc-title">Contents</h1><div class="toc">` +
      toc.filter((e) => e.level === 1 || e.level === 2 || (opts.tocLessons && e.level === 3))
        .map((e) => `<div class="toc-row lvl${e.level}"><span class="toc-text">${esc(e.text)}</span><span class="toc-dots"></span><span class="toc-page-no">${(opts.tocPageNumbers && opts.tocPageNumbers[e.id]) || '0'}</span></div>`)
        .join('') +
      `</div></section>`
    : '';

  const css = buildCss(opts, tpl);
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${css}</style></head>
<body>
<div id="doc" data-tpl="${tpl.id}">
${cover}
${tocHtml}
<div class="body-start">DevLibraryBodyStart</div>
${body.join('\n')}
</div>
<script>
(function(){
  var AR=/[\\u0600-\\u06FF\\u0750-\\u077F\\uFB50-\\uFDFF\\uFE70-\\uFEFF]/;
  var LAT=/[A-Za-z]/;
  var blocks=document.querySelectorAll('#doc p, #doc li, #doc h1, #doc h2, #doc h3, #doc h4, #doc td, #doc th, #doc blockquote, #doc .callout, #doc .section-label');
  for(var i=0;i<blocks.length;i++){
    var el=blocks[i], txt=el.textContent||'';
    if(!AR.test(txt)) continue;
    var ar=(txt.match(/[\\u0600-\\u06FF]/g)||[]).length, lat=(txt.match(/[A-Za-z]/g)||[]).length;
    if(ar>=lat){ el.setAttribute('dir','rtl'); el.classList.add('rtl'); el.setAttribute('lang','ar'); }
    else { el.setAttribute('dir','auto'); }
  }
  var pres=document.querySelectorAll('#doc pre');
  for(var j=0;j<pres.length;j++){ pres[j].setAttribute('dir','ltr'); }
})();
</script>
</body></html>`;
  return { html, toc, opts, template: tpl, title, lessonCount, css };
}

function buildCss(opts, tpl) {
  const fam = FONT_STACKS[opts.font] || FONT_STACKS.sans;
  const m = opts.margin;
  return `
@page { size: A4; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: #fff; }
body {
  font-family: ${fam};
  font-size: ${opts.fontSize}pt;
  line-height: ${opts.lineHeight};
  color: #16181d;
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
}
#doc { padding: 0; }
p { margin: 0 0 0.55em; orphans: 3; widows: 3; }
ul, ol { margin: 0 0 0.6em; padding-inline-start: 1.35em; }
li { margin: 0 0 0.22em; }
li > p { margin-bottom: 0.25em; }
h1, h2, h3, h4, h5 { font-family: ${fam}; break-after: avoid; page-break-after: avoid; }
.section > *:first-child { margin-top: 0; }
a { color: ${opts.accent}; text-decoration: none; border-bottom: 0.5pt solid rgba(0,0,0,0.18); }
strong, b { font-weight: 700; }
code { font-family: ${FONT_STACKS.mono}; font-size: 0.88em; background: #f2f4f7; border: 0.5pt solid #e2e6ec; border-radius: 2pt; padding: 0 0.22em; }
img { max-width: 100%; height: auto; }
hr { border: none; border-top: 0.75pt solid #d9dee6; margin: 1em 0; }

/* ---------- cover ---------- */
.cover { height: ${297 - 2 * m - 2}mm; display: flex; flex-direction: column; justify-content: center; padding-top: 12mm; break-after: page; page-break-after: always; padding: 0 6mm; }
.cover-mark { font-size: 9pt; letter-spacing: 0.28em; text-transform: uppercase; color: ${opts.accent}; font-weight: 700; }
.cover-rule { width: 28mm; height: 2.2pt; background: ${opts.accent}; margin: 6mm 0 10mm; }
.cover-title { font-size: ${opts.fontSize * 2.9}pt; line-height: 1.14; margin: 0 0 6mm; font-weight: ${opts.font === 'serif' ? '600' : '700'}; letter-spacing: -0.01em; break-after: auto; }
.cover-sub { font-size: ${opts.fontSize * 1.25}pt; color: #5a6472; margin-bottom: 14mm; }
.cover-meta { font-size: 9.5pt; color: #5a6472; display: flex; gap: 8mm; }
.cover-foot { margin-top: auto; font-size: 8pt; color: #98a1ad; letter-spacing: 0.06em; }

.body-start { font-size: 0.6pt; line-height: 0.6pt; height: 1pt; color: #ffffff; overflow: hidden; }
.plain-head { margin: 0 0 8mm; padding-bottom: 4mm; border-bottom: 2pt solid ${opts.accent}; }
.doc-title { font-size: ${opts.fontSize * 2.1}pt; margin: 0 0 2mm; }
.doc-sub { font-size: 9pt; color: #5a6472; }

/* ---------- table of contents ---------- */
.toc-page { break-after: page; page-break-after: always; }
.toc-title { font-size: ${opts.fontSize * 1.7}pt; margin: 0 0 8mm; padding-bottom: 3mm; border-bottom: 1.5pt solid ${opts.accent}; }
.toc { font-size: ${opts.fontSize * 0.95}pt; }
.toc-row { display: flex; align-items: baseline; gap: 0; margin: 0 0 0.34em; }
.toc-row.lvl1 { font-weight: 700; margin-top: 0.7em; }
.toc-row.lvl2 { padding-inline-start: 6mm; }
.toc-row.lvl3 { padding-inline-start: 12mm; font-size: 0.94em; color: #3d4450; }
.toc-text { }
.toc-dots { flex: 1 1 auto; border-bottom: 0.6pt dotted #b9c0ca; margin: 0 2mm; transform: translateY(-0.28em); }
.toc-page-no { min-width: 3ch; text-align: right; font-variant-numeric: tabular-nums; color: #3d4450; }

/* ---------- chapters ---------- */
.chapter-break { break-before: page; page-break-before: always; }
.chapter { }
h1.chapter-title {
  font-size: ${opts.fontSize * 2.1}pt; line-height: 1.2; margin: 0 0 5mm; padding-bottom: 2.5mm;
  border-bottom: 1.6pt solid ${opts.accent}; color: #10131a; break-before: auto;
}
h2.topic-title { font-size: ${opts.fontSize * 1.42}pt; margin: 7mm 0 3mm; color: ${opts.accent}; }
h3.lesson-title { font-size: ${opts.fontSize * 1.13}pt; margin: 5.5mm 0 1.5mm; color: #10131a; }
/* headings that come from the note itself sit below the lesson title */
.lesson-body h1, .section h1, .qa-card h1 { font-size: ${opts.fontSize * 1.2}pt; margin: 1.15em 0 0.3em; }
.lesson-body h2, .section h2, .qa-card h2 { font-size: ${opts.fontSize * 1.09}pt; margin: 1.1em 0 0.28em; color: #1c2027; }
.lesson-body h3, .section h3, .qa-card h3 { font-size: ${opts.fontSize * 1.0}pt; font-weight: 700; margin: 1em 0 0.24em; }
.lesson-body h4, .section h4 { font-size: ${opts.fontSize * 0.96}pt; font-weight: 700; margin: 0.9em 0 0.2em; color: #3d4450; }
.lesson-body > h2:first-child, .section > h2:first-child { margin-top: 0.35em; }
.lesson { }
.lesson-head { break-after: avoid; page-break-after: avoid; break-inside: avoid; }
.lesson-desc { color: #4b5462; font-style: italic; margin: 0 0 3mm; }
.lesson-meta { font-size: 7.8pt; color: #6b7480; margin: 0 0 2.5mm; letter-spacing: 0.01em; break-after: avoid; }
.lesson-meta .sep { margin: 0 1.6mm; color: #c2c8d0; }
.badge { display: inline-block; padding: 0.1em 0.45em; border-radius: 2pt; background: #eef2f8; color: #2c3e57; font-weight: 600; }
.badge.st-mastered { background: #e2f3e8; color: #1c6b3c; }
.badge.st-practiced { background: #e6f0fd; color: #1c4f9c; }
.badge.st-needs_revision { background: #fdeceb; color: #9b2c23; }
.badge.st-in_progress { background: #fff4e0; color: #8a5a08; }
.badge.st-understood { background: #e9f5f0; color: #16695a; }
.tag { color: #4b5462; }

.section { margin: 3.5mm 0 0; break-inside: auto; }
.section-label { break-after: avoid; page-break-after: avoid; font-size: 7.6pt; letter-spacing: 0.14em; text-transform: uppercase; color: ${opts.accent}; font-weight: 700; margin: 0 0 1.2mm; border-bottom: 0.5pt solid #e4e8ee; padding-bottom: 0.8mm; }
.section.warn .section-label { color: #9b2c23; border-color: #f2d9d6; }
.muted-note { color: #8a929e; font-style: italic; font-size: 9pt; }

/* ---------- code ---------- */
pre.code-block {
  font-family: ${FONT_STACKS.mono}; font-size: ${Math.max(7.4, opts.fontSize - 1.9)}pt; line-height: 1.45;
  background: #f7f8fa; border: 0.6pt solid #e2e6ec; border-inline-start: 2.4pt solid ${opts.accent};
  border-radius: 2pt; padding: 2.6mm 3mm; margin: 0 0 0.7em; white-space: pre-wrap; word-break: break-word;
  break-inside: avoid; page-break-inside: avoid; overflow-wrap: anywhere; tab-size: 2;
}
pre.code-block code { background: none; border: none; padding: 0; font-size: inherit; }
${PRINT_HL_CSS}

/* ---------- tables ---------- */
table.tbl { width: 100%; border-collapse: collapse; font-size: ${Math.max(7.6, opts.fontSize - 1.4)}pt; margin: 0 0 0.8em; break-inside: avoid; page-break-inside: avoid; }
table.tbl th, table.tbl td { border: 0.5pt solid #d3d9e2; padding: 1.4mm 2mm; text-align: start; vertical-align: top; }
table.tbl th { background: #eef2f8; font-weight: 700; }
table.tbl tr:nth-child(even) td { background: #fafbfd; }

blockquote { margin: 0 0 0.8em; padding: 1mm 0 1mm 3.5mm; border-inline-start: 2pt solid #cfd6e0; color: #3d4450; font-style: italic; }
.callout, div[data-callout] { background: #fffaf0; border: 0.6pt solid #f0dfbd; border-inline-start: 2.4pt solid #d9a13b; border-radius: 2pt; padding: 2.2mm 3mm; margin: 0 0 0.8em; break-inside: avoid; }

/* ---------- rtl ---------- */
.rtl { direction: rtl; text-align: right; font-family: ${opts.font === 'serif' ? `"Noto Naskh Arabic", "Amiri", Georgia, "Segoe UI", serif` : `"Segoe UI", "Noto Sans Arabic", Tahoma, Arial, sans-serif`}; }
.rtl code, .rtl pre { direction: ltr; text-align: left; }

/* ---------- qa cards ---------- */
.qa-card { break-inside: auto; margin: 0 0 4mm; padding: 0 0 3mm; border-bottom: 0.5pt dotted #dbe1e9; }

/* ---------- screen preview ---------- */
@media screen {
  body { background: #eceff3; padding: 24px 0; }
  #doc { width: 210mm; min-height: 297mm; margin: 0 auto 24px; background: #fff; padding: ${m}mm; box-shadow: 0 8px 30px rgba(15,23,42,0.16); }
}
`;
}

module.exports = { TEMPLATES, buildDocument, collectLessons, scopeTitle, cleanLessonHtml, esc, fmtDate, statusLabel, PRINT_HL_CSS, FONT_STACKS };
