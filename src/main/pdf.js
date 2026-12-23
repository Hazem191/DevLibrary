'use strict';
// PDF pipeline: Chromium print path -> heading page detection -> contents page numbers ->
// header/footer stamping. Output is a print-ready A4 document.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');
const { buildDocument } = require('./export');

let pdfjsLib = null;
function getPdfjs() {
  if (!pdfjsLib) pdfjsLib = require('pdfjs-dist/legacy/build/pdf.js');
  return pdfjsLib;
}

const MM = 25.4;

async function renderOnce(createWindow, html, marginMm) {
  const tmp = path.join(os.tmpdir(), 'devlib-print-' + Date.now() + '-' + Math.random().toString(36).slice(2) + '.html');
  fs.writeFileSync(tmp, html, 'utf8');
  const win = createWindow();
  try {
    await win.loadFile(tmp);
    try { await win.webContents.executeJavaScript('document.fonts && document.fonts.ready ? document.fonts.ready.then(()=>true) : true'); } catch (e) {}
    await new Promise((r) => setTimeout(r, 120));
    const m = marginMm / MM;
    const buf = await win.webContents.printToPDF({
      pageSize: 'A4',
      printBackground: true,
      margins: { top: m, bottom: m, left: m, right: m },
      preferCSSPageSize: false,
      generateTaggedPDF: false,
    });
    return Buffer.from(buf);
  } finally {
    try { win.destroy(); } catch (e) {}
    fs.unlink(tmp, () => {});
  }
}

async function pageTexts(buf) {
  const pdfjs = getPdfjs();
  const task = pdfjs.getDocument({ data: new Uint8Array(buf), disableFontFace: true, isEvalSupported: false, useSystemFonts: false });
  const doc = await task.promise;
  const out = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const tc = await page.getTextContent();
    out.push(tc.items.map((it) => (it.str || '')).join(' '));
    page.cleanup();
  }
  try { await doc.destroy(); } catch (e) {}
  return out;
}

function norm(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[\s\u00a0]+/g, '')
    .replace(/[·•\-–—_.,:;!?'"`()\[\]{}<>/\\|*#]/g, '');
}

function mapTocPages(pages, entries) {
  const map = {};
  const normed = pages.map(norm);
  let start = normed.findIndex((t) => t.includes('devlibrarybodystart'));
  start = start >= 0 ? start + 1 : 1; // 1-based first body page
  let cursor = start;
  let lastPage = start;
  for (const e of entries) {
    const target = norm(e.text);
    let found = 0;
    if (target.length >= 2) {
      for (let p = cursor; p <= pages.length; p++) {
        if (normed[p - 1].includes(target)) { found = p; break; }
      }
    }
    if (!found) found = lastPage;
    map[e.id] = found;
    lastPage = found;
    cursor = found;
  }
  return { map, bodyStart: start };
}

function winAnsiSafe(s) {
  return /^[\x20-\x7E\u00A0-\u00FF]*$/.test(String(s || ''));
}

async function stamp(buf, { entries, pageMap, docTitle, template, marginMm, pageNumbers, headerFooter, cover, frontMatter = 0 }) {
  const pdf = await PDFDocument.load(buf, { ignoreEncryption: true });
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const pages = pdf.getPages();
  const total = pages.length;
  if (!pages.length) return Buffer.from(await pdf.save());
  const W = pages[0].getWidth();
  const H = pages[0].getHeight();
  const mPt = (marginMm / MM) * 72;
  const gray = rgb(0.42, 0.45, 0.5);
  const light = rgb(0.62, 0.65, 0.7);
  const title = winAnsiSafe(docTitle) ? docTitle : 'DevLibrary';

  const chapters = entries.filter((e) => e.level === 1).map((e) => ({ text: e.text, page: pageMap[e.id] || 0 }));
  const chapterFor = (p) => {
    let cur = null;
    for (const c of chapters) if (c.page && c.page <= p) cur = c;
    return cur;
  };

  pages.forEach((page, idx) => {
    const p = idx + 1;
    if (cover && p === 1) return;
    if (frontMatter && p <= frontMatter) return;
    if (pageNumbers) {
      const label = template === 'book' ? String(p) : p + ' / ' + total;
      const size = template === 'book' ? 9 : 7.5;
      const w = font.widthOfTextAtSize(label, size);
      page.drawText(label, { x: (W - w) / 2, y: mPt * 0.42, size, font, color: gray });
    }
    if (headerFooter) {
      const y = H - mPt * 0.46;
      const size = 7.2;
      page.drawText(title.length > 60 ? title.slice(0, 57) + '...' : title, { x: mPt, y, size, font, color: light });
      const ch = chapterFor(p);
      if (ch && winAnsiSafe(ch.text)) {
        const label = ch.text.length > 54 ? ch.text.slice(0, 51) + '...' : ch.text;
        const w = font.widthOfTextAtSize(label, size);
        page.drawText(label, { x: W - mPt - w, y, size, font: fontBold, color: gray });
      }
      if (template === 'book' || template === 'standard') {
        page.drawLine({ start: { x: mPt, y: y - 3.2 }, end: { x: W - mPt, y: y - 3.2 }, thickness: 0.4, color: rgb(0.85, 0.87, 0.9) });
      }
    }
  });
  return Buffer.from(await pdf.save());
}

// Full pipeline. Three renders keep the contents page numbers exact:
//   A: body only (no contents page) -> find the page of every heading
//   B: with the contents page -> learn how many pages it occupies
//   C: contents page with the real numbers -> final document, then stamp headers/footers
async function buildPdf(createWindow, { scope, template, options }) {
  const doc0 = buildDocument({ scope, template, options });
  const entries = doc0.toc.filter((e) => e.level === 1 || e.level === 2 || (doc0.opts.tocLessons && e.level === 3));
  const margin = doc0.opts.margin;
  const cover = !!doc0.opts.cover;
  const wantsToc = doc0.opts.includeToc && entries.length > 0;

  let bodyPages = null;
  let map = {};
  if (wantsToc) {
    // pass A: same document without the contents page
    const docA = buildDocument({ scope, template, options: { ...(options || {}), includeToc: false } });
    const bufA = await renderOnce(createWindow, docA.html, margin);
    bodyPages = await pageTexts(bufA);
    map = mapTocPages(bodyPages, entries).map;
  } else {
    const buf0 = await renderOnce(createWindow, doc0.html, margin);
    bodyPages = await pageTexts(buf0);
    const out0 = await stamp(buf0, {
      entries, pageMap: {}, docTitle: doc0.title, template: doc0.template.id,
      marginMm: margin, pageNumbers: doc0.opts.pageNumbers, headerFooter: doc0.opts.headerFooter, cover,
      frontMatter: cover ? 1 : 0,
    });
    return { buffer: out0, pageCount: bodyPages.length, toc: [], html: doc0.html };
  }

  // pass B: contents page present, placeholder numbers (same width as the real ones)
  const docB = buildDocument({ scope, template, options: { ...(options || {}), includeToc: true } });
  const bufB = await renderOnce(createWindow, docB.html, margin);
  const countB = await pdfPageCount(bufB);
  const tocPages = Math.max(0, countB - bodyPages.length);

  const shifted = {};
  for (const [k, v] of Object.entries(map)) shifted[k] = v + tocPages;

  // pass C: final document with real page numbers
  const docC = buildDocument({ scope, template, options: { ...(options || {}), includeToc: true, tocPageNumbers: shifted } });
  let bufC = await renderOnce(createWindow, docC.html, margin);
  let countC = await pdfPageCount(bufC);
  if (countC !== countB) {
    // pagination shifted for some reason: re-measure against the real document and redo once
    const texts = await pageTexts(bufC);
    const remap = mapTocPages(texts.slice(tocPages), entries).map;
    const shifted2 = {};
    for (const [k, v] of Object.entries(remap)) shifted2[k] = v + tocPages;
    const docD = buildDocument({ scope, template, options: { ...(options || {}), includeToc: true, tocPageNumbers: shifted2 } });
    bufC = await renderOnce(createWindow, docD.html, margin);
    countC = await pdfPageCount(bufC);
    Object.assign(shifted, shifted2);
  }

  const stamped = await stamp(bufC, {
    entries, pageMap: shifted, docTitle: docC.title, template: docC.template.id,
    marginMm: margin, pageNumbers: docC.opts.pageNumbers, headerFooter: docC.opts.headerFooter, cover,
    frontMatter: (cover ? 1 : 0) + tocPages,
  });
  const tocWithPages = entries.map((e) => ({ level: e.level, text: e.text, page: shifted[e.id] || null }));
  return { buffer: stamped, pageCount: countC, toc: tocWithPages, html: docC.html };
}

async function pdfPageCount(buf) {
  const pdf = await PDFDocument.load(buf, { ignoreEncryption: true });
  return pdf.getPageCount();
}

module.exports = { buildPdf, pageTexts, mapTocPages, norm };
