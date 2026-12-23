// Paste sanitizer: keeps rich formatting, drops anything that can run or break layout.
const ALLOWED = new Set([
  'P', 'BR', 'HR', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
  'STRONG', 'B', 'EM', 'I', 'U', 'S', 'STRIKE', 'DEL', 'SUP', 'SUB', 'MARK', 'SMALL',
  'CODE', 'PRE', 'KBD', 'SAMP',
  'UL', 'OL', 'LI', 'DL', 'DT', 'DD',
  'BLOCKQUOTE', 'TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'TH', 'TD', 'CAPTION', 'COLGROUP', 'COL',
  'A', 'IMG', 'FIGURE', 'FIGCAPTION', 'SPAN', 'INPUT', 'MATH', 'SECTION', 'ARTICLE', 'MAIN',
  'ANNOTATION', 'SEMANTICS', 'MROW', 'MI', 'MN', 'MO', 'MSUP', 'MSUB', 'MSUBSUP', 'MFRAC', 'MSQRT', 'MROOT', 'MTEXT', 'MSPACE', 'MSTYLE', 'MTABLE', 'MTR', 'MTD', 'MUNDER', 'MOVER', 'MUNDEROVER', 'MFENCED', 'MTABLE', 'MENCLOSE', 'MPADDED', 'MPHANTOM', 'MGLYPH', 'MERror'.toUpperCase(),
]);

const DROP_WITH_CONTENT = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'LINK', 'META', 'NOSCRIPT', 'BUTTON', 'FORM', 'SELECT', 'TEXTAREA', 'SVG', 'CANVAS', 'VIDEO', 'AUDIO', 'TEMPLATE']);
const UNWRAP = new Set(['SPAN', 'FONT', 'LABEL', 'CENTER', 'TT', 'BIG', 'ABBR', 'CITE', 'Q', 'TIME', 'ARTICLE', 'SECTION', 'MAIN', 'FIGURE', 'FIGCAPTION', 'DL', 'DT', 'DD']);

const MATH_TAGS = new Set(['MATH', 'ANNOTATION', 'SEMANTICS', 'MROW', 'MI', 'MN', 'MO', 'MSUP', 'MSUB', 'MSUBSUP', 'MFRAC', 'MSQRT', 'MROOT', 'MTEXT', 'MSPACE', 'MSTYLE', 'MTABLE', 'MTR', 'MTD', 'MUNDER', 'MOVER', 'MUNDEROVER', 'MFENCED', 'MENCLOSE', 'MPADDED', 'MPHANTOM', 'MGLYPH']);

function cleanAttrs(el, tag) {
  const keep = [];
  const attrs = Array.from(el.attributes || []);
  for (const a of attrs) {
    const n = a.name.toLowerCase();
    if (n.startsWith('on') || n === 'id' || n === 'class' || n === 'style' || n.startsWith('data-')) continue;
    if (tag === 'A' && n === 'href') {
      const v = a.value.trim();
      if (/^(https?:|mailto:|tel:|#|\/|dl:)/i.test(v)) keep.push(['href', v]);
      continue;
    }
    if (tag === 'IMG' && (n === 'src' || n === 'alt' || n === 'width' || n === 'height')) {
      const v = a.value.trim();
      if (n === 'src' && !/^(data:image\/|https?:|dl:)/i.test(v)) continue;
      keep.push([n, v]);
      continue;
    }
    if ((tag === 'TD' || tag === 'TH') && (n === 'colspan' || n === 'rowspan')) keep.push([n, a.value]);
    if (tag === 'OL' && n === 'start') keep.push([n, a.value]);
    if (tag === 'LI' && n === 'value') keep.push([n, a.value]);
    if (tag === 'INPUT' && (n === 'type' || n === 'checked')) keep.push([n, a.value]);
    if (n === 'dir' && (a.value === 'rtl' || a.value === 'ltr')) keep.push(['dir', a.value]);
    if (n === 'lang') keep.push(['lang', a.value]);
  }
  for (const a of attrs) el.removeAttribute(a.name);
  for (const [k, v] of keep) el.setAttribute(k, v);
}

function isBlock(el) {
  return /^(P|DIV|H1|H2|H3|H4|H5|H6|UL|OL|LI|PRE|BLOCKQUOTE|TABLE|THEAD|TBODY|TR|TD|TH|HR|SECTION|ARTICLE)$/.test(el.tagName);
}

function cleanNode(node, ctx) {
  const children = Array.from(node.childNodes);
  for (const child of children) {
    if (child.nodeType === Node.TEXT_NODE) {
      // normalise whitespace runs that browsers introduce between tags
      continue;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) {
      child.remove();
      continue;
    }
    const tag = child.tagName.toUpperCase();
    if (DROP_WITH_CONTENT.has(tag)) { child.remove(); continue; }

    // katex duplicate render: keep the mathml copy only
    const cls = (child.getAttribute && child.getAttribute('class')) || '';
    if (/katex-html/i.test(cls) || /katex-mathml/i.test(cls)) {
      if (/katex-html/i.test(cls)) { child.remove(); continue; }
      // unwrap katex-mathml so its <math> survives
      cleanNode(child, ctx);
      while (child.firstChild) node.insertBefore(child.firstChild, child);
      child.remove();
      continue;
    }

    if (MATH_TAGS.has(tag)) {
      // MathML: keep the whole subtree as-is, it cannot execute anything
      continue;
    }

    if (tag === 'DIV') {
      const hasBlock = Array.from(child.children || []).some((c) => isBlock(c));
      if (hasBlock || !child.textContent.trim()) {
        cleanNode(child, ctx);
        while (child.firstChild) node.insertBefore(child.firstChild, child);
        child.remove();
      } else {
        const p = node.ownerDocument.createElement('p');
        while (child.firstChild) p.appendChild(child.firstChild);
        node.replaceChild(p, child);
        cleanNode(p, ctx);
      }
      continue;
    }

    if (UNWRAP.has(tag)) {
      cleanNode(child, ctx);
      while (child.firstChild) node.insertBefore(child.firstChild, child);
      child.remove();
      continue;
    }

    if (tag === 'H5' || tag === 'H6') {
      const h4 = node.ownerDocument.createElement('h4');
      while (child.firstChild) h4.appendChild(child.firstChild);
      node.replaceChild(h4, child);
      cleanNode(h4, ctx);
      continue;
    }

    if (!ALLOWED.has(tag)) {
      // unknown element: keep its text and inline children
      cleanNode(child, ctx);
      while (child.firstChild) node.insertBefore(child.firstChild, child);
      child.remove();
      continue;
    }

    if (tag === 'INPUT') {
      if ((child.getAttribute('type') || '').toLowerCase() !== 'checkbox') { child.remove(); continue; }
      cleanAttrs(child, 'INPUT');
      child.setAttribute('type', 'checkbox');
      if (!child.hasAttribute('checked')) child.removeAttribute('checked');
      continue;
    }

    // code blocks: keep language-* class
    if (tag === 'CODE' || tag === 'PRE') {
      const langMatch = /(?:language|lang)-([a-z0-9+#.-]+)/i.exec(cls) || /(?:language|lang)-([a-z0-9+#.-]+)/i.exec(child.getAttribute('data-language') || '');
      cleanAttrs(child, tag);
      if (tag === 'CODE' && langMatch) child.setAttribute('class', 'language-' + langMatch[1].toLowerCase());
      if (tag === 'PRE') {
        // Code blocks: keep the code text only. Copy buttons, language headers and
        // per-token highlight spans are decoration, and keeping them pollutes the code.
        const inner = child.querySelector('code');
        const innerLang = inner && /(?:language|lang)-([a-z0-9+#.-]+)/i.exec(inner.getAttribute('class') || '');
        const lang = ((langMatch && langMatch[1]) || (innerLang && innerLang[1]) || '').toLowerCase();
        let raw = inner ? inner.textContent : child.textContent;
        if (raw.indexOf('\n') === -1 && inner) {
          // some sources emit one span per line instead of newlines
          const lineSpans = Array.from(inner.querySelectorAll(':scope > span')).filter((sp) => /block|line|row/i.test(sp.getAttribute('class') || ''));
          if (lineSpans.length > 1) raw = lineSpans.map((sp) => sp.textContent).join('\n');
        }
        const codeEl = node.ownerDocument.createElement('code');
        codeEl.textContent = raw.replace(/^\n+/, '').replace(/\s+$/, '');
        if (lang) codeEl.setAttribute('class', 'language-' + lang);
        child.innerHTML = '';
        child.appendChild(codeEl);
        cleanAttrs(child, 'PRE');
        continue;
      }
      cleanNode(child, ctx);
      continue;
    }

    cleanAttrs(child, tag);
    cleanNode(child, ctx);
  }
}

export function sanitizeHtml(input) {
  const src = String(input || '');
  if (!src.trim()) return '';
  const doc = new DOMParser().parseFromString('<div id="__root">' + src + '</div>', 'text/html');
  const root = doc.getElementById('__root');
  if (!root) return '';
  cleanNode(root, {});

  // tidy: unwrap lone <p> inside <li>, drop empty paragraphs at the edges
  root.querySelectorAll('li > p:only-child').forEach((p) => {
    while (p.firstChild) p.parentNode.insertBefore(p.firstChild, p);
    p.remove();
  });
  root.querySelectorAll('li > input[type="checkbox"]').forEach((input) => {
    const li = input.closest('li');
    if (li) {
      li.classList.add('checklist-item');
      if (input.hasAttribute('checked')) li.classList.add('done');
      const span = doc.createElement('span');
      while (input.nextSibling) span.appendChild(input.nextSibling);
      li.appendChild(span);
    }
  });
  const ul = root.querySelector('ul');
  if (ul && root.querySelectorAll('li > input[type="checkbox"]').length && ul.parentElement) {
    const lists = new Set();
    root.querySelectorAll('li > input[type="checkbox"]').forEach((i) => lists.add(i.closest('ul')));
    lists.forEach((l) => l && l.classList.add('checklist'));
  }
  root.querySelectorAll('p').forEach((p) => {
    if (!p.textContent.trim() && !p.querySelector('img,br,input,math')) p.remove();
  });
  // collapse stray whitespace, but never inside code or maths
  const collapse = (node) => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        if (child.nodeValue && /\s{2,}/.test(child.nodeValue)) child.nodeValue = child.nodeValue.replace(/\s{2,}/g, ' ');
      } else if (child.nodeType === Node.ELEMENT_NODE && !/^(PRE|CODE|MATH)$/.test(child.tagName)) {
        collapse(child);
      }
    }
  };
  collapse(root);
  return root.innerHTML.trim();
}

export function textToParagraphs(text) {
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return String(text || '')
    .split(/\n{2,}/)
    .map((block) => {
      const lines = block.split('\n').map(esc).join('<br>');
      return lines.trim() ? '<p>' + lines + '</p>' : '';
    })
    .filter(Boolean)
    .join('');
}

export function looksLikeMarkdown(text) {
  const t = String(text || '');
  if (!t.trim()) return false;
  const signals = [/^#{1,4}\s+\S/m, /```/, /^\s*[-*+]\s+\S/m, /^\s*\d+\.\s+\S/m, /\|\s*[-\w ]+\s*\|/, /\[[^\]]+\]\([^)]+\)/, /^\s*>\s+\S/m, /\*\*[^*]+\*\*/];
  return signals.filter((r) => r.test(t)).length >= 2;
}
