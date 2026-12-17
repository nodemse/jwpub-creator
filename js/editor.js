// Éditeur visuel WYSIWYG : le contenu est édité avec les vraies classes d'une publication (collector.css).
// host = { mediaUrl(name), pickImage(): Promise<{fileName,width,height,alt}|null>, linkBible(html): string|Promise<string>, onChange(html) }
export function createEditor({ article, toolbar, scroller, host }) {

let mediaUrl = (n) => n;
let changeTimer = null;
let suspend = false;
let nextTt = 1;

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/* ----------------------------------------------------------------------------------------------- MÉDIAS */
const MEDIA = 'jwpub-media://';
function toEditorHtml(html) {
  return html.replace(/src="jwpub-media:\/\/([^"]+)"/g, (m, name) => `src="${mediaUrl(name)}" data-jw-media="${name}"`)
             .replace(/data-bg-image="jwpub-media:\/\/([^"]+)"/g, (m, name) => `data-bg-image="jwpub-media://${name}"`)
             .replace(/url\('jwpub-media:\/\/([^']+)'\)/g, (m, name) => `url('${mediaUrl(name)}')`);
}
function fromEditorDom(root) {
  root.querySelectorAll('img[data-jw-media]').forEach(i => { i.setAttribute('src', MEDIA + i.getAttribute('data-jw-media')); i.removeAttribute('data-jw-media'); i.classList.remove('ed-selected'); });
  root.querySelectorAll('[style*="background-image"]').forEach(e => {
    const b = e.getAttribute('data-bg-image'); if (b) e.setAttribute('style', `background-image: url('${b}')`);
  });
}

/* --------------------------------------------------------------------------------------------- NORMALISATION */
const LETTERS = i => { const a = 'abcdefghijklmnopqrstuvwxyz'; return a[(i - 1) % 26].repeat(Math.floor((i - 1) / 26) + 1); };

function normalize() {
  suspend = true;
  try {
    // paragraphes numérotés
    let n = 0;
    article.querySelectorAll('p').forEach(p => {
      const s = p.querySelector(':scope > span.parNum');
      if (!s) return;
      n++;
      s.setAttribute('data-pnum', String(n));
      s.setAttribute('contenteditable', 'false');
      s.innerHTML = `<strong>${n}</strong> `;
    });
    // <li> sans <p>
    article.querySelectorAll('li').forEach(li => {
      if (!li.querySelector(':scope > p')) {
        const p = document.createElement('p'); while (li.firstChild) p.appendChild(li.firstChild); li.appendChild(p);
      }
    });
    // zones de réponse non éditables
    article.querySelectorAll('.gen-field').forEach(g => g.setAttribute('contenteditable', 'false'));
    renumberFootnotes();
  } finally { suspend = false; }
}

function renumberFootnotes() {
  const calls = Array.from(article.querySelectorAll('span.fn[data-fnid]')).filter(e => !e.classList.contains('tt'));
  let group = article.querySelector('div.groupFootnote');
  const blocks = new Map();
  article.querySelectorAll('div.fn-ref').forEach(b => blocks.set(b.getAttribute('data-fnid'), b));
  const ordered = [];
  calls.forEach((c, i) => {
    const old = c.getAttribute('data-fnid'); const idx = i + 1;
    let b = blocks.get(old);
    if (!b) {
      b = document.createElement('div'); b.className = 'fn-ref';
      b.innerHTML = '<p><a class="fn-symbol" href="#"></a> </p>';
    }
    blocks.delete(old);
    c.setAttribute('data-fnid', String(idx));
    c.setAttribute('contenteditable', 'false');
    c.innerHTML = LETTERS(idx) + `<span id="footnotesource${idx}" class="tt fn" data-rel-fnid="${idx}"></span>`;
    b.setAttribute('data-fnid', String(idx)); b.id = 'footnote' + idx;
    const sym = b.querySelector('a.fn-symbol'); if (sym) { sym.textContent = LETTERS(idx); sym.setAttribute('href', '#footnotesource' + idx); sym.setAttribute('contenteditable', 'false'); }
    ordered.push(b);
  });
  if (!ordered.length) { if (group) group.remove(); return; }
  if (!group) { group = document.createElement('div'); group.className = 'groupFootnote'; article.appendChild(group); }
  // réordonner seulement si nécessaire (évite de perdre le curseur)
  const current = Array.from(group.children);
  if (current.length !== ordered.length || current.some((c, i) => c !== ordered[i])) {
    const active = document.activeElement;
    group.replaceChildren(...ordered);
    if (active) try { active.focus(); } catch (e) {}
  }
}

/* ----------------------------------------------------------------------------------------------- SÉLECTION */
const topBlockOf = (node) => {
  let el = node && node.nodeType === 3 ? node.parentElement : node;
  while (el && el !== article) { if (/^(P|H[1-6])$/.test(el.tagName)) return el; el = el.parentElement; }
  return null;
};
const currentBlock = () => { const s = getSelection(); return s.rangeCount ? topBlockOf(s.anchorNode) : null; };
const rootBlock = (el) => { while (el && el.parentElement !== article) el = el.parentElement; return el; };

function retag(el, tag, cls) {
  let target = el;
  if (el.tagName.toLowerCase() !== tag) {
    target = document.createElement(tag);
    const sel = getSelection(); const rng = sel.rangeCount ? sel.getRangeAt(0) : null;
    const sc = rng && rng.startContainer === el ? rng.startOffset : null;
    while (el.firstChild) target.appendChild(el.firstChild);
    el.replaceWith(target);
    if (rng && sc !== null) { const r = document.createRange(); r.setStart(target, Math.min(sc, target.childNodes.length)); r.collapse(true); sel.removeAllRanges(); sel.addRange(r); }
  }
  target.removeAttribute('class');
  if (cls) target.className = cls;
  return target;
}
function stripParNum(p) { const s = p.querySelector(':scope > span.parNum'); if (s) s.remove(); }
function stripLeadingLabel(p) { const s = p.querySelector(':scope > strong'); if (s && /^\s*\d+(\s*[-–]\s*\d+)?\.\s*$/.test(s.textContent)) { s.remove(); if (p.firstChild && p.firstChild.nodeType === 3) p.firstChild.textContent = p.firstChild.textContent.replace(/^\s+/, ''); } }

function nextQuestionLabel() {
  let max = 0;
  article.querySelectorAll('p.qu').forEach(q => { const m = q.textContent.match(/^\s*(\d+)(?:\s*[-–]\s*(\d+))?\s*\./); if (m) max = Math.max(max, parseInt(m[2] || m[1], 10)); });
  return max + 1;
}

const STYLES = {
  p:        { label: 'Paragraphe',               apply: p => { p = retag(p, 'p'); stripParNum(p); stripLeadingLabel(p); return p; } },
  parnum:   { label: 'Paragraphe numéroté',      apply: p => { p = retag(p, 'p'); stripLeadingLabel(p); if (!p.querySelector(':scope > span.parNum')) { const s = document.createElement('span'); s.className = 'parNum'; p.insertBefore(s, p.firstChild); } return p; } },
  qu:       { label: 'Question d’étude',         apply: p => { p = retag(p, 'p', 'qu'); stripParNum(p); if (!/^\s*\d+/.test(p.textContent)) { const s = document.createElement('strong'); s.textContent = nextQuestionLabel() + '.'; p.insertBefore(document.createTextNode(' '), p.firstChild); p.insertBefore(s, p.firstChild); } return p; } },
  h1:       { label: 'Titre (H1)',               apply: p => { p = retag(p, 'h1', 'du-color--coolGray-700 du-margin-top--8'); stripParNum(p); return p; } },
  h2:       { label: 'Intertitre (H2)',          apply: p => { p = retag(p, 'h2', 'du-color--coolGray-700 du-textAlign--center'); stripParNum(p); return p; } },
  h3:       { label: 'Sous-intertitre (H3)',     apply: p => { p = retag(p, 'h3'); stripParNum(p); return p; } },
  ctx:      { label: 'Sur-titre',                apply: p => { p = retag(p, 'p', 'contextTtl'); stripParNum(p); return p; } },
  themeScrp:{ label: 'Texte thème',              apply: p => { p = retag(p, 'p', 'themeScrp'); stripParNum(p); return p; } },
  pubRefs:  { label: 'Références / cantique',    apply: p => { p = retag(p, 'p', 'pubRefs'); stripParNum(p); return p; } },
  sb:       { label: 'Texte de fin',             apply: p => { p = retag(p, 'p', 'sb'); stripParNum(p); return p; } },
  si:       { label: 'Texte informatif',         apply: p => { p = retag(p, 'p', 'si'); stripParNum(p); return p; } },
};
function applyStyle(key) {
  const b = currentBlock(); if (!b || !STYLES[key]) return;
  const nb = STYLES[key].apply(b);
  normalize(); placeCaret(nb); changed();
}
function placeCaret(el, atEnd = true) {
  if (!el || !el.isConnected) return;
  const r = document.createRange(); r.selectNodeContents(el); r.collapse(!atEnd);
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
}

/* ----------------------------------------------------------------------------------------------- INSERTIONS */
function insertAfterCurrent(html) {
  const b = currentBlock(); const anchor = b ? rootBlock(b) : article.lastElementChild;
  const tpl = document.createElement('template'); tpl.innerHTML = html.trim();
  const frag = tpl.content; const first = frag.firstElementChild;
  if (anchor && anchor.parentElement === article) anchor.after(frag); else article.appendChild(frag);
  normalize(); changed();
  return first;
}
function focusFirstEditable(el) { const t = el && (el.querySelector('p, h1, h2, h3, figcaption p') || el); placeCaret(t, false); }

const TEMPLATES = {
  h2: () => '<h2 class="du-color--coolGray-700 du-textAlign--center"><strong>INTERTITRE</strong></h2>',
  summary: (c) => `<div class="du-color--textSubdued du-borderStyle-inlineStart--solid du-borderWidth--2 du-borderColor--${c}-500 du-margin-vertical--8 du-margin-children--0 du-padding-inlineStart--4 du-padding-vertical--1"><p class="pubRefs"><strong>EN BREF</strong></p><p class="pubRefs">Résumé de l’article.</p></div>`,
  theme: () => '<div class="du-color--textSubdued du-margin-vertical--8"><p class="themeScrp"><em>« Texte thème »</em> (Jean 17:17).</p></div>',
  box: (c) => `<div class="boxSupplement du-bgColor--warmGray-50 du-borderStyle-top--solid du-borderWidth--10 du-borderColor--${c}-500"><aside><div class="boxTtl dc-ttClassStyle--unset du-borderStyle-top--solid du-borderColor--${c}-500 du-borderWidth--2 du-margin-top--6 du-margin-children-vertical--6"><h2><strong>TITRE DE L’ENCADRÉ</strong></h2></div><div class="boxContent du-padding-top--0"><p>Texte de l’encadré.</p></div></aside></div>`,
  hr: (c) => `<hr class="du-width--oneQuarter du-borderColor--${c}-500 du-borderWidth--2 du-margin-top--0 du-margin-bottom--8">`,
  answer: () => { const id = 'tt' + (1000 + nextTt++); return `<div class="gen-field" contenteditable="false"><label for="${id}" class="dc-screenReaderText">Ta réponse</label><textarea id="${id}" class="du-color--textSubdued du-fontSize--baseMinus1" name="textarea-${nextTt}"></textarea></div>`; },
  list: () => '<ul><li><p>Premier point</p></li><li><p>Deuxième point</p></li></ul>',
};

async function doImage() {
  const r = await host.pickImage();
  if (r && r.fileName) insertImageObj(r);
}
function insertImageObj(r) {
  const src = mediaUrl(r.fileName);
  const html = `<div class="du-margin-top--8"><figure><img src="${esc(src)}" data-jw-media="${esc(r.fileName)}" alt="${esc(r.alt || '')}" width="${r.width || ''}" height="${r.height || ''}"><figcaption class="figcaption"><p>Légende de l’image.</p></figcaption></figure></div>`;
  const el = insertAfterCurrent(html);
  const cap = el && el.querySelector('figcaption p'); if (cap) { const r2 = document.createRange(); r2.selectNodeContents(cap); const s = getSelection(); s.removeAllRanges(); s.addRange(r2); }
}

function doFootnote() {
  const s = getSelection(); if (!s.rangeCount) return;
  if (!article.contains(s.anchorNode) || s.anchorNode.parentElement.closest('.groupFootnote')) return;
  const r = s.getRangeAt(0); r.collapse(false);
  const span = document.createElement('span'); span.className = 'fn'; span.setAttribute('data-fnid', '9999'); span.textContent = 'a';
  r.insertNode(span);
  normalize();
  const idx = span.getAttribute('data-fnid');
  const p = article.querySelector(`div.fn-ref[data-fnid="${idx}"] p`);
  if (p) { const r2 = document.createRange(); r2.selectNodeContents(p); r2.collapse(false); s.removeAllRanges(); s.addRange(r2); p.scrollIntoView({ block: 'center' }); }
  changed();
}

async function linkAll() {
  const html = getHtml();
  const out = await host.linkBible(html);
  if (typeof out === 'string' && out) replaceHtml(out, true);
}

function deleteBlock() {
  const b = currentBlock(); const r = b ? rootBlock(b) : null;
  if (!r || r === article) return;
  const next = r.nextElementSibling || r.previousElementSibling; r.remove(); normalize(); if (next) placeCaret(next, false); changed();
}
function moveBlock(dir) {
  const b = currentBlock(); const r = b ? rootBlock(b) : null; if (!r) return;
  const sib = dir < 0 ? r.previousElementSibling : r.nextElementSibling; if (!sib) return;
  if (dir < 0) sib.before(r); else sib.after(r);
  changed();
}

/* ----------------------------------------------------------------------------------------------- BARRE D'OUTILS */
function buildToolbar() {
  const sel = document.createElement('select');
  sel.title = 'Style du paragraphe';
  sel.innerHTML = '<option value="">Style…</option>' + Object.entries(STYLES).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('');
  sel.addEventListener('change', () => { const v = sel.value; sel.value = ''; if (v) applyStyle(v); article.focus(); });

  const ins = document.createElement('select');
  ins.title = 'Insérer';
  ins.innerHTML = '<option value="">Insérer…</option><option value="h2">Intertitre</option><option value="summary">Bloc « En bref »</option><option value="theme">Verset thème</option><option value="box">Encadré</option><option value="list">Liste à puces</option><option value="answer">Zone de réponse</option><option value="hr">Séparateur</option>';
  ins.addEventListener('change', () => {
    const v = ins.value; ins.value = ''; if (!v) return;
    const el = insertAfterCurrent(TEMPLATES[v]('coral')); focusFirstEditable(el);
  });

  const btn = (label, title, fn, cls) => { const b = document.createElement('button'); b.type = 'button'; b.innerHTML = label; b.title = title; if (cls) b.className = cls; b.addEventListener('mousedown', e => e.preventDefault()); b.addEventListener('touchstart', e => { /* garde la sélection */ }, { passive: true }); b.addEventListener('click', fn); return b; };
  const sep = () => { const s = document.createElement('span'); s.className = 'ed-sep'; return s; };
  const cmd = (c, v) => () => { article.focus(); document.execCommand(c, false, v); normalize(); changed(); };

  toolbar.append(
    btn('↶', 'Annuler', cmd('undo')), btn('↷', 'Rétablir', cmd('redo')), sep(),
    sel, sep(),
    btn('G', 'Gras', cmd('bold'), 'ed-b'), btn('I', 'Italique', cmd('italic'), 'ed-i'), btn('x<sup>2</sup>', 'Exposant', cmd('superscript')), sep(),
    ins,
    btn('🖼 Image', 'Insérer une image', doImage),
    btn('Note', 'Insérer une note de bas de page', doFootnote),
    btn('Liens bibliques', 'Transformer les références (« Jean 17:17 ») en liens', linkAll), sep(),
    btn('▲', 'Monter le bloc', () => moveBlock(-1)), btn('▼', 'Descendre le bloc', () => moveBlock(1)), btn('🗑', 'Supprimer le bloc', deleteBlock),
  );
}

/* ---------------------------------------------------------------------------------------------- API & ÉVÉNEMENTS */
function changed() {
  if (suspend) return;
  clearTimeout(changeTimer);
  changeTimer = setTimeout(() => host.onChange(getHtml()), 500);
}
function getHtml() {
  normalize();
  const clone = article.cloneNode(true);
  fromEditorDom(clone);
  clone.querySelectorAll('[contenteditable]').forEach(e => e.removeAttribute('contenteditable'));
  return clone.innerHTML.replace(/\u200b/g, '').trim();
}
function replaceHtml(html, keepScroll) {
  const y = scroller.scrollTop;
  suspend = true; article.innerHTML = toEditorHtml(html); suspend = false;
  normalize();
  if (keepScroll) scroller.scrollTop = y;
  changed();
}
function load(o) {
  mediaUrl = o.mediaUrl || mediaUrl;
  article.className = `document pub-${o.symbol || 'pub'} docClass-${o.docClass || '11'} jwac showRuby ml-${o.lang || 'F'} ms-ROMAN dir-ltr`;
  setDark(!!o.dark);
  suspend = true; article.innerHTML = toEditorHtml(o.html || '<header><h1><strong>Titre</strong></h1></header><div class="bodyTxt"><p>Texte…</p></div>'); suspend = false;
  normalize();
  scroller.scrollTop = 0;
}
function setDark(d) { document.body.classList.toggle('cc-theme--dark', d); document.body.classList.toggle('cc-theme--light', !d); }

article.addEventListener('input', () => { normalize(); changed(); });
article.addEventListener('click', e => {
  const a = e.target.closest && e.target.closest('a'); if (a) e.preventDefault();
  article.querySelectorAll('img.ed-selected').forEach(i => i.classList.remove('ed-selected'));
  if (e.target.tagName === 'IMG') e.target.classList.add('ed-selected');
});
article.addEventListener('keydown', e => {
  // Entrée dans une note ne doit pas créer de blocs hors du groupe ; Retour arrière ne doit pas supprimer le symbole
  if (e.key === 'Backspace') {
    const s = getSelection(); if (s.isCollapsed && s.anchorNode) {
      const p = topBlockOf(s.anchorNode);
      if (p && p.querySelector(':scope > span.parNum') && s.anchorOffset === 0 && (s.anchorNode === p || s.anchorNode.previousSibling === p.querySelector(':scope > span.parNum'))) {
        e.preventDefault(); stripParNum(p); normalize(); changed();
      }
    }
  }
  if (e.key === 'Enter' && !e.shiftKey) {
    const p = currentBlock();
    // après un paragraphe numéroté / question, la ligne suivante est un paragraphe numéroté / simple
    if (p && p.matches('p.qu') ) { /* défaut : nouvelle question -> on repasse en paragraphe simple */ setTimeout(() => { const n = currentBlock(); if (n && n.matches('p.qu')) { retag(n, 'p'); n.innerHTML = '<br>'; placeCaret(n, false); } }, 0); }
    if (p && p.matches('p') && p.querySelector(':scope > span.parNum')) setTimeout(() => { const n = currentBlock(); if (n && n !== p) { stripParNum(n); const s = document.createElement('span'); s.className = 'parNum'; n.insertBefore(s, n.firstChild); normalize(); } }, 0);
  }
});
document.execCommand('defaultParagraphSeparator', false, 'p');
buildToolbar();

return {
  flush: () => { clearTimeout(changeTimer); host.onChange(getHtml()); },
  load, getHtml, replaceHtml: (h) => replaceHtml(h, true), insertImage: insertImageObj, setDark, applyStyle,
};
}
