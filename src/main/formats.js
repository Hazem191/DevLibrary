'use strict';
// Markdown / HTML / DOCX export built from the same document model as the PDF.
const TurndownService = require('turndown');
const { collectLessons, scopeTitle, cleanLessonHtml, esc, fmtDate, statusLabel, TEMPLATES } = require('./export');

function turndown() {
  let gfm = null;
  try { gfm = require('turndown-plugin-gfm'); } catch (e) { gfm = null; }
  const td = new TurndownService({
    headingStyle: 'atx',
    codeBlockStyle: 'fenced',
    bulletListMarker: '-',
    emDelimiter: '*',
  });
  if (gfm && gfm.gfm) td.use(gfm.gfm);
  td.addRule('strikethrough', {
    filter: ['del', 's'],
    replacement: (content) => '~~' + content + '~~',
  });
  return td;
}

function buildMarkdown({ scope, template }) {
  const items = collectLessons(scope);
  const title = scopeTitle(scope);
  const tpl = TEMPLATES[template] || TEMPLATES.standard;
  const td = turndown();
  const lines = [];
  lines.push('# ' + title, '');
  lines.push('> ' + tpl.name + ' · ' + items.length + ' lesson' + (items.length === 1 ? '' : 's') + ' · exported ' + fmtDate(new Date().toISOString()), '');
  let chapter = null, topic = null;
  for (const it of items) {
    const l = it.lesson;
    if (it.chapter !== chapter) {
      chapter = it.chapter;
      lines.push('', '## ' + chapter, '');
      topic = null;
    }
    if (it.topic && it.topic !== topic) {
      topic = it.topic;
      lines.push('', '### ' + topic, '');
    }
    lines.push('', '#### ' + l.title, '');
    const meta = [statusLabel(l.status)];
    if (l.tags) meta.push('tags: ' + l.tags);
    if (l.updated_at) meta.push('updated ' + fmtDate(l.updated_at));
    lines.push('*' + meta.join(' · ') + '*', '');
    if (l.description) lines.push(l.description, '');
    if (l.content && l.content.trim()) lines.push(td.turndown(cleanLessonHtml(l.content)), '');
    const s = l.sections || {};
    const blocks = [
      ['personal', 'Personal Understanding'],
      ['examples', 'Practical Examples'],
      ['code', 'Code Examples'],
      ['interview', 'Interview Questions'],
      ['notes', 'Important Notes'],
      ['weak', 'Weak Points'],
      ['refs', 'References and Resources'],
    ];
    for (const [key, label] of blocks) {
      if (!s[key] || !String(s[key]).trim()) continue;
      lines.push('**' + label + '**', '', td.turndown(cleanLessonHtml(s[key])), '');
    }
    lines.push('---', '');
  }
  return lines.join('\n');
}

function buildHtmlFile({ scope, template, options }) {
  const { buildDocument } = require('./export');
  const doc = buildDocument({ scope, template, options });
  return doc.html;
}

async function buildDocx({ scope, template, options }) {
  const items = collectLessons(scope);
  const title = scopeTitle(scope);
  const tpl = TEMPLATES[template] || TEMPLATES.standard;
  const parts = [];
  parts.push('<h1>' + esc(title) + '</h1>');
  parts.push('<p><em>' + esc(tpl.name) + ' · ' + items.length + ' lesson' + (items.length === 1 ? '' : 's') + ' · exported ' + esc(fmtDate(new Date().toISOString())) + '</em></p>');
  let chapter = null, topic = null;
  for (const it of items) {
    const l = it.lesson;
    if (it.chapter !== chapter) {
      chapter = it.chapter;
      parts.push('<h1>' + esc(chapter) + '</h1>');
      topic = null;
    }
    if (it.topic && it.topic !== topic) {
      topic = it.topic;
      parts.push('<h2>' + esc(topic) + '</h2>');
    }
    parts.push('<h3>' + esc(l.title) + '</h3>');
    parts.push('<p><em>' + esc([statusLabel(l.status), l.tags ? 'tags: ' + l.tags : '', l.updated_at ? 'updated ' + fmtDate(l.updated_at) : ''].filter(Boolean).join(' · ')) + '</em></p>');
    if (l.description) parts.push('<p>' + esc(l.description) + '</p>');
    if (l.content && l.content.trim()) parts.push(cleanLessonHtml(l.content));
    const s = l.sections || {};
    const blocks = [
      ['personal', 'Personal Understanding'],
      ['examples', 'Practical Examples'],
      ['code', 'Code Examples'],
      ['interview', 'Interview Questions'],
      ['notes', 'Important Notes'],
      ['weak', 'Weak Points'],
      ['refs', 'References and Resources'],
    ];
    for (const [key, label] of blocks) {
      if (!s[key] || !String(s[key]).trim()) continue;
      parts.push('<h4>' + esc(label) + '</h4>');
      parts.push(cleanLessonHtml(s[key]));
    }
    parts.push('<p>&nbsp;</p>');
  }
  const html = '<!DOCTYPE html><html><head><meta charset="utf-8"><title>' + esc(title) + '</title></head><body>' + parts.join('\n') + '</body></html>';
  const HTMLtoDOCX = require('html-to-docx');
  const buf = await HTMLtoDOCX(html, null, {
    orientation: 'portrait',
    margins: { top: 1134, right: 1134, bottom: 1134, left: 1134 },
    title,
    font: 'Georgia',
    fontSize: 22,
    table: { row: { cantSplit: true } },
  });
  return Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
}

module.exports = { buildMarkdown, buildHtmlFile, buildDocx };
