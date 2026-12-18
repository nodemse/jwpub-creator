// Éditeur visuel WYSIWYG : le contenu est édité avec les vraies classes d'une publication (collector.css).
// host = { mediaUrl(name), pickImage(): Promise<{fileName,width,height,alt}|null>, linkBible(html): string|Promise<string>, onChange(html) }
import { icon } from './icons.js';
import { styleGroups } from './styles.js';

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
// Bloc sous le curseur ; si l'éditeur a perdu le focus (clic dans un panneau latéral), on reprend la dernière position connue.
const currentBlock = () => { const s = getSelection(); const n = s.rangeCount && article.contains(s.anchorNode) ? s.anchorNode : savedRange?.startContainer; return n && article.contains(n) ? topBlockOf(n) : null; };
// bloc « déplaçable » contenant el : enfant direct de l'article ou de son <div class="bodyTxt"> (et non le conteneur entier, sinon on insérerait à la fin)
const rootBlock = (el) => { while (el && el !== article) { const p = el.parentElement; if (p === article || (p && p.parentElement === article && p.classList.contains('bodyTxt'))) return el; el = p; } return null; };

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

// Styles : jeu dynamique, adapté au type de publication (voir styles.js). setStyleSet(profileId) le reconstruit.
const SPECIAL = {
  p:      { apply: p => { p = retag(p, 'p'); stripParNum(p); stripLeadingLabel(p); return p; } },
  parnum: { apply: p => { p = retag(p, 'p'); stripLeadingLabel(p); if (!p.querySelector(':scope > span.parNum')) { const s = document.createElement('span'); s.className = 'parNum'; p.insertBefore(s, p.firstChild); } return p; } },
  qu:     { apply: p => { p = retag(p, 'p', 'qu'); stripParNum(p); if (!/^\s*\d+/.test(p.textContent)) { const s = document.createElement('strong'); s.textContent = nextQuestionLabel() + '.'; p.insertBefore(document.createTextNode(' '), p.firstChild); p.insertBefore(s, p.firstChild); } return p; } },
};
let STYLES = {}; let STYLE_GROUPS = [];
function buildStyles(profileId) {
  STYLE_GROUPS = styleGroups(profileId); STYLES = {};
  for (const g of STYLE_GROUPS) for (const it of g.items) {
    if (STYLES[it.key]) continue;
    STYLES[it.key] = it.special ? { label: it.label, apply: SPECIAL[it.key].apply } : { label: it.label, tag: it.tag, cls: it.cls, apply: p => { p = retag(p, it.tag, it.cls); stripParNum(p); return p; } };
  }
}
function setStyleSet(profileId) { buildStyles(profileId); fillStyleSelect(); }
function fillStyleSelect() {
  if (!styleSel) return;
  const cur = styleSel.value;
  styleSel.innerHTML = '<option value="">Style…</option>' + STYLE_GROUPS.map((g) => `<optgroup label="${g.group}">${g.items.filter((it) => STYLES[it.key]?.label === it.label).map((it) => `<option value="${it.key}">${it.label}</option>`).join('')}</optgroup>`).join('');
  styleSel.value = STYLES[cur] ? cur : '';
}
buildStyles('book');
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
  const b = currentBlock(); const anchor = (b ? rootBlock(b) : null) || (article.querySelector(':scope > .bodyTxt')?.lastElementChild) || article.lastElementChild;
  const tpl = document.createElement('template'); tpl.innerHTML = html.trim();
  const frag = tpl.content; const first = frag.firstElementChild; const kids = [...frag.children];
  if (anchor && anchor !== article) anchor.after(frag); else article.appendChild(frag);
  kids.forEach(ensureAfterField);
  normalize(); changed();
  return first;
}
/* Zone de réponse (« gen-field ») : bloc non éditable. Un paragraphe la suit toujours, pour pouvoir écrire après ; elle se supprime en cliquant dessus puis Suppr / Retour arrière,
   ou avec Retour arrière au début du paragraphe qui la suit, ou Suppr à la fin du paragraphe qui la précède. */
const isField = (el) => !!el && el.nodeType === 1 && el.matches('.gen-field');
function ensureAfterField(el) {
  if (!isField(el)) return null; let nx = el.nextElementSibling;
  if (!nx || isField(nx)) { nx = document.createElement('p'); nx.innerHTML = '<br>'; el.after(nx); }
  return nx;
}
let selField = null;
function selectField(f) { if (selField) selField.classList.remove('ed-field-sel'); selField = f; if (f) f.classList.add('ed-field-sel'); }
function removeField(f) {
  const prev = f.previousElementSibling, nxt = f.nextElementSibling; const target = nxt && !isField(nxt) ? nxt : prev;
  f.remove(); selectField(null); normalize(); if (target && !isField(target)) placeCaret(target, target === prev); changed(); syncState();
}
function focusFirstEditable(el) { article.focus({ preventScroll: true }); if (isField(el)) { const nx = ensureAfterField(el); return placeCaret(nx, false); } const t = el && (el.querySelector('p, h1, h2, h3, figcaption p') || el); placeCaret(t, false); }

const TEMPLATES = {
  h2: () => '<h2><strong>Intertitre</strong></h2>',
  summary: (c) => `<div class="du-color--textSubdued du-borderStyle-inlineStart--solid du-borderWidth--2 du-borderColor--${c}-500 du-margin-vertical--8 du-margin-children--0 du-padding-inlineStart--4 du-padding-vertical--1"><p class="pubRefs"><strong>EN BREF</strong></p><p class="pubRefs">Résumé de l’article.</p></div>`,
  theme: () => '<div class="du-color--textSubdued du-margin-vertical--8"><p class="themeScrp"><em>« Texte thème »</em> (Jean 17:17).</p></div>',
  box: () => '<div class="boxSupplement rule"><aside><div class="boxTtl rule"><div><strong>TITRE DE L’ENCADRÉ</strong></div></div>\n<div class="boxContent"><p class="sc">Texte de l’encadré.</p></div></aside></div>',
  hr: () => '<hr class="du-width--oneQuarter du-borderColor--coolGray-300 du-borderWidth--2 du-margin-top--0 du-margin-bottom--8">',
  answer: () => { const id = 'tt' + (1000 + nextTt++); return `<div class="gen-field" contenteditable="false"><label for="${id}" class="dc-screenReaderText">Ta réponse</label><textarea id="${id}" class="du-color--textSubdued du-fontSize--baseMinus1" name="textarea-${nextTt}"></textarea></div>`; },
  list: () => '<ul><li><p>Premier point</p></li><li><p>Deuxième point</p></li></ul>',
};

async function doImage() {
  const r = await host.pickImage();
  if (r && r.fileName) insertImageObj(r);
}
function insertImageObj(r, cls = '') {
  const src = mediaUrl(r.fileName);
  const html = `<div class="${cls || 'du-margin-top--8'}"><figure><img src="${esc(src)}" data-jw-media="${esc(r.fileName)}" alt="${esc(r.alt || '')}" width="${r.width || ''}" height="${r.height || ''}"${cls ? ` class="${cls}"` : ''}><figcaption class="figcaption"><p>Légende de l’image.</p></figcaption></figure></div>`;
  const el = insertAfterCurrent(html);
  const cap = el && el.querySelector('figcaption p'); if (cap) { const r2 = document.createRange(); r2.selectNodeContents(cap); const s = getSelection(); s.removeAllRanges(); s.addRange(r2); }
}

/** Insère un bloc ; si le bloc sous le curseur satisfait `pred` (ex. un cantique), il est remplacé. */
function insertHtmlReplacing(html, pred) {
  const sel = getSelection(); let r = sel.rangeCount ? sel.anchorNode : null; if (r && r.nodeType === 3) r = r.parentElement;
  while (r && r !== article && !pred(r)) r = r.parentElement;
  if (r && r !== article) { const tpl = document.createElement('template'); tpl.innerHTML = html.trim(); const first = tpl.content.firstElementChild; r.replaceWith(tpl.content); normalize(); changed(); return first; }
  const el = insertAfterCurrent(html); focusFirstEditable(el); return el;
}
function insertBlockHtml(html) { const el = insertAfterCurrent(html); focusFirstEditable(el); renumber(); }
/** Cahier Vie et ministère : les parties « 1. », « 2. »… sont renumérotées dans l'ordre du document après chaque insertion ou déplacement. */
function renumber() { if (!host.renumberParts?.()) return; let n = 0; article.querySelectorAll('h3 > strong').forEach((s) => { const t = s.firstChild; if (t && t.nodeType === 3 && /^\d+\.\s/.test(t.nodeValue)) t.nodeValue = t.nodeValue.replace(/^\d+\./, `${++n}.`); }); }
function insertInline(html) { restoreSelection(); document.execCommand('insertHTML', false, html); normalize(); changed(); syncState(); }

article.addEventListener('mousedown', (e) => {
  const f = e.target.closest && e.target.closest('.gen-field');
  if (f) { e.preventDefault(); article.focus(); selectField(f); getSelection().removeAllRanges(); } else if (selField) selectField(null);
});
article.addEventListener('keydown', (e) => {
  if (selField && selField.isConnected && (e.key === 'Backspace' || e.key === 'Delete')) { e.preventDefault(); return removeField(selField); }
  if (selField && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'Enter' || e.key.length === 1)) { const nx = ensureAfterField(selField); selectField(null); placeCaret(nx, false); if (e.key === 'Enter') e.preventDefault(); return; }
  if (e.key !== 'Backspace' && e.key !== 'Delete') return;
  const s = getSelection(); if (!s.isCollapsed || !s.anchorNode || !article.contains(s.anchorNode)) return;
  const b = currentBlock(); const r = b ? rootBlock(b) : null; if (!r) return; const rg = s.getRangeAt(0);
  if (e.key === 'Backspace' && isField(r.previousElementSibling)) { const pre = document.createRange(); pre.selectNodeContents(r); pre.setEnd(rg.startContainer, rg.startOffset); if (!pre.toString().replace(/\u200b/g, '')) { e.preventDefault(); removeField(r.previousElementSibling); } }
  if (e.key === 'Delete' && isField(r.nextElementSibling)) { const post = document.createRange(); post.selectNodeContents(r); post.setStart(rg.endContainer, rg.endOffset); if (!post.toString().replace(/\u200b/g, '')) { e.preventDefault(); removeField(r.nextElementSibling); } }
}, true);

/* ------------------------------------------------------------------------------- ESPACES INSÉCABLES, TYPOGRAPHIE, SOURCE HTML */
const NBSP = '\u00a0';
let showInv = localStorage.getItem('jwc.inv') === '1', autoNbsp = localStorage.getItem('jwc.autoNbsp') === '1';
/** Insère un caractère spécial (espace insécable, trait d'union insécable, etc.) à la position du curseur. */
function insertChar(ch, restore = true) { if (restore) restoreSelection(); article.focus(); document.execCommand('insertText', false, ch); markOwnNb(); normalize(); changed(); syncState(); }
/** Marque en bleu les espaces insécables (API CSS Custom Highlight : rien n'est ajouté au HTML). */
function refreshInvisibles() {
  if (!window.CSS || !CSS.highlights || typeof Highlight === 'undefined') return;
  if (!showInv) { CSS.highlights.delete('jw-nbsp'); return; }
  const rs = []; const w = document.createTreeWalker(article, NodeFilter.SHOW_TEXT); let n;
  while ((n = w.nextNode())) { const t = n.data; for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); if (c === 0xa0 || c === 0x202f || c === 0x2011) { const r = new Range(); r.setStart(n, i); r.setEnd(n, i + 1); rs.push(r); } } }
  CSS.highlights.set('jw-nbsp', new Highlight(...rs));
}
function setInvisibles(on) { showInv = !!on; localStorage.setItem('jwc.inv', on ? '1' : '0'); refreshInvisibles(); btnRefs.inv && btnRefs.inv.classList.toggle('on', showInv); }
function setAutoNbsp(on) { autoNbsp = !!on; localStorage.setItem('jwc.autoNbsp', on ? '1' : '0'); }
/* Règles de typographie française relevées dans les Tours de Garde et cahiers officiels (zéro exception sur « ? : ; ! » » et « « »).
   Chaque règle trouve UN caractère : une espace à rendre insécable (kind 'nb') ou un trait d'union à faire suivre d'une césure possible (kind 'zw'). */
const UNITS = ['min', 'h', 'ans?', 'années?', 'jours?', 'mois', 'semaines?', 'heures?', 'minutes?', 'secondes?', 'fois', 'siècles?', 'millions?', 'milliards?', 'mille', 'personnes?', 'pages?', 'versets?', 'paragraphes?', 'langues', 'pays', 'frères', 'sœurs', 'proclamateurs', 'enfants', 'kilomètres?', 'km', 'kg', 'cm', 'mm', 'm', '€', '\\$', 'dollars?', 'euros?', 'janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const LABELS = ['cantiques?', 'leçons?', 'chapitres?', 'pages?', 'paragraphes?', 'articles?', 'versets?', 'questions?', 'étapes?', 'figures?', 'illustrations?'];
const BIBLE_NUM = ['Samuel', 'Sam\\.', 'Rois', 'Chroniques', 'Chron\\.', 'Corinthiens', 'Cor\\.', 'Thessaloniciens', 'Thess\\.', 'Timothée', 'Tim\\.', 'Pierre', 'Pi\\.', 'Jean', 'Jn'];
const PRONOUNS = ['t', 'nous', 'ils?', 'elles?', 'tu', 'ce', 'toi', 'moi', 'lui', 'on', 'je', 'leur', 'les?', 'la', 'en', 'y', 'eux', 'vous', 'même', 'mêmes', 'là'];
const rx = (src, f = 'gu') => new RegExp(src, f);
const TYPO_RULES = [
  { kind: 'nb', name: 'avant ? ! : ; »', re: rx(' (?=[:;?!»%])') },
  { kind: 'nb', name: 'après «', re: rx('(?<=«) ') },
  { kind: 'nb', name: '§ et n°', re: rx('(?<=[§°]) (?=\\d)') },
  { kind: 'nb', name: 'n° 42', re: rx('(?<=(?<!\\p{L})n[o°]) (?=\\d)') },
  { kind: 'nb', name: 'nombre + unité (20 jours, 10 min, 5 octobre)', re: rx(`(?<=\\d) (?=(?:${UNITS.join('|')})(?![\\p{L}\\d’'-]))`, 'giu') },
  { kind: 'nb', name: 'heure (10 h 30)', re: rx('(?<=\\d h) (?=\\d)', 'gu') },
  { kind: 'nb', name: 'cantique 12, paragraphe 3…', re: rx(`(?<=(?<!\\p{L})(?:${LABELS.join('|')})) (?=\\d)`, 'giu') },
  { kind: 'nb', name: '1 Corinthiens, 2 Timothée…', re: rx(`(?<=(?<![\\p{L}\\d.])[123]) (?=(?:${BIBLE_NUM.join('|')})(?!\\p{L}))`, 'gu') },
  { kind: 'nb', name: 'a) b) c)', re: rx('(?<=(?<![\\p{L}\\d])[a-d]\\)) (?=\\S)') },
  { kind: 'nb', name: 'milliers (41 084)', re: rx('(?<=(?<![\\d.,])\\d{1,3}) (?=\\d{3}(?!\\d))') },
  { kind: 'zw', name: 'césure après -t-il, -nous, -là…', re: rx(`(?<=[\\p{L}’'])(?<!Réveillez|Rendez)-(?=(?:${PRONOUNS.join('|')})(?![\\p{L}\\d]))`, 'giu') },
];
const TYPO_BLOCK = 'p, h1, h2, h3, h4, h5, h6, li, figcaption, td, th, div';
/** Calcule les corrections d'un bloc de texte : les nœuds texte du bloc sont mis bout à bout, pour que « <strong>10</strong> min » soit vu comme « 10 min ». */
function typoEdits(nodes) {
  let str = ''; const starts = []; for (const n of nodes) { starts.push(str.length); str += n.data; }
  const at = (i) => { let k = starts.length - 1; while (k > 0 && starts[k] > i) k--; return k; };
  const out = [];
  for (const r of TYPO_RULES) { r.re.lastIndex = 0; for (const m of str.matchAll(r.re)) { const k = at(m.index); out.push({ kind: r.kind, name: r.name, g: m.index, node: nodes[k], off: m.index - starts[k] }); } }
  return { edits: out, str, starts, nodes };
}
function typoNodesOf(block) {
  const w = document.createTreeWalker(block, NodeFilter.SHOW_TEXT); const list = []; let n;
  while ((n = w.nextNode())) if (!n.parentElement.closest('textarea, script, style, .fn-symbol, [contenteditable="false"]')) list.push(n);
  return list;
}
/** Applique des corrections (de la fin vers le début) en gardant le curseur à sa place. */
function applyTypoEdits(edits) {
  const s = getSelection(); const cn = s.isCollapsed && s.anchorNode && s.anchorNode.nodeType === 3 ? s.anchorNode : null; let co = cn ? s.anchorOffset : 0; let n = 0, nb = 0, zw = 0;
  for (const e of [...edits].sort((a, b) => b.g - a.g)) {
    if (!e.node.isConnected) continue;
    if (e.kind === 'nb') { if (e.node.data[e.off] !== ' ') continue; e.node.replaceData(e.off, 1, NBSP); nb++; }
    else { if (e.node.data[e.off + 1] === '\u200b') continue; e.node.insertData(e.off + 1, '\u200b'); zw++; if (e.node === cn && e.off + 1 < co) co++; }
    n++;
  }
  if (cn && cn.isConnected) s.collapse(cn, Math.min(co, cn.length));
  return { n, nb, zw };
}
/** Typographie française de tout le document (scope 'doc') ou du bloc sous le curseur (scope 'block'). */
function typoFr(scope = 'doc') {
  let roots; if (scope === 'block') { const b = currentBlock(); roots = [b ? (b.closest(TYPO_BLOCK) || b) : article]; } else roots = [article];
  const all = [];
  for (const root of roots) {
    const groups = new Map();
    for (const t of typoNodesOf(root)) { const b = t.parentElement.closest(TYPO_BLOCK) || article; if (!groups.has(b)) groups.set(b, []); groups.get(b).push(t); }
    for (const nodes of groups.values()) all.push(...typoEdits(nodes).edits);
  }
  const r = applyTypoEdits(all); if (r.n) { normalize(); changed(); refreshInvisibles(); } return r;
}
/** Option « espaces insécables automatiques » : en tapant : ; ? ! » (ou un espace après «), l'espace voisin devient insécable. */
/* Chrome transforme en espace normale une espace insécable placée juste avant le curseur dès qu'on tape la lettre suivante :
   on la mémorise avant la frappe et on la remet après. */
let nbGuard = null, ownNb = null;
/** Remplace un caractère sans déplacer le curseur (replaceData ramène sinon le curseur avant le caractère remplacé). */
function swapChar(n, i, ch) { const s = getSelection(); const keep = s.anchorNode === n && s.isCollapsed ? s.anchorOffset : null; n.replaceData(i, 1, ch); if (keep != null) s.collapse(n, keep); }
/** Retient l'espace insécable que nous venons d'écrire (juste avant le curseur) : seule celle-là est protégée, pas les espaces insécables de fin de ligne que Chrome crée lui-même. */
function markOwnNb() { const s = getSelection(); const n = s.anchorNode; ownNb = n && n.nodeType === 3 && s.anchorOffset > 0 && /[\u00a0\u202f]/.test(n.data[s.anchorOffset - 1]) ? { n, i: s.anchorOffset - 1 } : null; }
article.addEventListener('beforeinput', (e) => {
  nbGuard = null; if (!/^insert/.test(e.inputType)) return;
  const s = getSelection(); const n = s.anchorNode; if (!s.isCollapsed || !n || n.nodeType !== 3) return; const o = s.anchorOffset;
  if (ownNb && ownNb.n === n && ownNb.i === o - 1 && /[\u00a0\u202f]/.test(n.data[o - 1])) nbGuard = { n, i: o - 1, ch: n.data[o - 1] };
});
article.addEventListener('input', (e) => {
  if (nbGuard && nbGuard.n.isConnected && nbGuard.n.data[nbGuard.i] === ' ' && e.inputType === 'insertText' && e.data && e.data !== ' ') swapChar(nbGuard.n, nbGuard.i, nbGuard.ch);
  nbGuard = null; ownNb = null;
  if (showInv) refreshInvisibles();
  if (!autoNbsp || e.inputType !== 'insertText' || !e.data || /[\p{L}\d]/u.test(e.data)) return;
  // une espace ou un signe vient de terminer un mot : on corrige les 60 caractères qui précèdent le curseur
  const s = getSelection(); const cn = s.anchorNode; if (!s.isCollapsed || !cn || cn.nodeType !== 3) return;
  const block = cn.parentElement.closest(TYPO_BLOCK); if (!block) return;
  const { edits, starts, nodes } = typoEdits(typoNodesOf(block)); const k = nodes.indexOf(cn); if (k < 0) return;
  const caret = starts[k] + s.anchorOffset;
  const todo = edits.filter((x) => x.g < caret && x.g >= caret - 60); if (!todo.length) return;
  const typed = todo.find((x) => x.g === caret - 1 && x.kind === 'nb');
  applyTypoEdits(todo); if (typed) { const s2 = getSelection(); ownNb = { n: s2.anchorNode, i: s2.anchorOffset - 1 }; }
});
article.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || !e.shiftKey) return;
  if (e.code === 'Space') { e.preventDefault(); insertChar(NBSP, false); } else if (e.code === 'Minus' || e.code === 'NumpadSubtract') { e.preventDefault(); insertChar('\u2011', false); }
});
/** Enveloppe la sélection dans une balise (ex. <sup>, <span class="altsize">). Sans sélection, insère un texte d'exemple. */
function wrapSelection(tag, cls = '', sample = 'texte') {
  restoreSelection(); article.focus(); const s = getSelection(); if (!s.rangeCount || !article.contains(s.anchorNode)) return false;
  const r = s.getRangeAt(0); const el = document.createElement(tag); if (cls) el.className = cls;
  if (r.collapsed) el.textContent = sample; else el.append(r.extractContents());
  r.insertNode(el); const r2 = document.createRange(); r2.selectNodeContents(el); s.removeAllRanges(); s.addRange(r2); normalize(); changed(); syncState(); return true;
}
const rootOfCurrent = () => { const b = currentBlock(); return b ? rootBlock(b) : null; };
/** HTML du bloc sous le curseur (tel qu'il sera enregistré dans la publication). */
function getBlockHtml() {
  const el = rootOfCurrent(); if (!el) return null; const c = document.createElement('div'); c.append(el.cloneNode(true)); fromEditorDom(c);
  c.querySelectorAll('[contenteditable]').forEach((e) => e.removeAttribute('contenteditable')); c.querySelectorAll('.ed-field-sel').forEach((e) => e.classList.remove('ed-field-sel')); return c.innerHTML.replace(/(?<!-)\u200b/g, '').trim();
}
function setBlockHtml(html) {
  const el = rootOfCurrent(); if (!el) return false; const tpl = document.createElement('template'); tpl.innerHTML = toEditorHtml(html.trim());
  const first = tpl.content.firstElementChild; el.replaceWith(tpl.content); normalize(); renumber(); changed(); if (first) focusFirstEditable(first); return true;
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
  if (selField && selField.isConnected) return removeField(selField);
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

/* ----------------------------------------------------------------------------------------------- LIENS */
let savedRange = null;
document.addEventListener('selectionchange', () => { const s = getSelection(); if (s.rangeCount && article.contains(s.anchorNode)) savedRange = s.getRangeAt(0).cloneRange(); });
function saveSelection() { const s = getSelection(); if (s.rangeCount && article.contains(s.anchorNode)) savedRange = s.getRangeAt(0).cloneRange(); return savedRange; }
function restoreSelection() { if (!savedRange) return false; article.focus(); const s = getSelection(); s.removeAllRanges(); s.addRange(savedRange); return true; }
const selectedText = () => { const s = getSelection(); return s.rangeCount && article.contains(s.anchorNode) ? s.toString() : (savedRange ? savedRange.toString() : ''); };

function anchorAt(node) { let el = node && node.nodeType === 3 ? node.parentElement : node; while (el && el !== article) { if (el.tagName === 'A' && !el.classList.contains('fn-symbol')) return el; el = el.parentElement; } return null; }
function linkInfo(a) {
  if (!a) return null;
  const cls = a.classList.contains('b') ? 'b' : a.classList.contains('xt') ? 'xt' : a.classList.contains('it') ? 'it' : a.hasAttribute('data-video') ? 'video' : 'web';
  return { el: a, type: cls, text: a.textContent, href: a.getAttribute('href') || '', xt: a.getAttribute('data-jw-xt'), doc: a.getAttribute('data-jw-doc'), par: a.getAttribute('data-jw-par') || '', video: a.getAttribute('data-video') || '' };
}
/** Crée ou met à jour un lien. spec = {type:'b'|'it'|'xt'|'video'|'web', text, href, xt, doc, par, video, el?} */
function applyLink(spec) {
  let a = spec.el && article.contains(spec.el) ? spec.el : null;
  if (!a) {
    restoreSelection();
    const s = getSelection(); const r = s.rangeCount ? s.getRangeAt(0) : null;
    if (!r || !article.contains(r.commonAncestorContainer)) return false;
    a = document.createElement('a');
    if (r.collapsed) { a.textContent = spec.text || 'lien'; r.insertNode(a); }
    else { try { r.surroundContents(a); } catch { a.appendChild(r.extractContents()); r.insertNode(a); } }
  } else if (spec.text != null && spec.text !== a.textContent) a.textContent = spec.text;
  for (const at of ['class', 'href', 'data-jw-xt', 'data-jw-doc', 'data-jw-par', 'data-video', 'data-xtid', 'data-bid', 'target']) a.removeAttribute(at);
  if (spec.type === 'b') { a.className = 'b'; a.setAttribute('href', spec.href); }
  else if (spec.type === 'it') { a.className = 'it'; a.setAttribute('href', '#'); a.setAttribute('data-jw-doc', spec.doc); if (spec.par) a.setAttribute('data-jw-par', spec.par); }
  else if (spec.type === 'xt') { a.className = 'xt'; a.setAttribute('href', '#'); a.setAttribute('data-jw-xt', spec.xt); }
  else if (spec.type === 'video') { a.setAttribute('data-video', spec.video); }
  else { a.setAttribute('href', spec.href); }
  // le curseur se place APRÈS le lien (sinon la frappe suivante prolongerait le lien)
  const after = document.createTextNode('\u200b'); a.after(after);
  const r2 = document.createRange(); r2.setStart(after, 1); r2.collapse(true); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r2);
  normalize(); changed(); return a;
}
function removeLink(a) { if (!a || !article.contains(a)) return; a.replaceWith(...a.childNodes); normalize(); changed(); }

/* ---------------------------------------------------------------------------------------------- RECHERCHE / REMPLACEMENT */
function findNext(text, back = false) { if (!text) return false; article.focus(); return window.find(text, false, back, true, false, false, false); }
function replaceCurrent(text, by) {
  const s = getSelection(); if (!s.rangeCount || !article.contains(s.anchorNode)) return false;
  if (s.toString().toLowerCase() !== text.toLowerCase()) return false;
  document.execCommand('insertText', false, by); normalize(); changed(); return true;
}
function replaceAllText(text, by) {
  if (!text) return 0; let n = 0; const re = new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
  const walk = (node) => {
    for (const c of [...node.childNodes]) {
      if (c.nodeType === 3) { const t = c.data.replace(re, () => { n++; return by; }); if (t !== c.data) c.data = t; }
      else if (c.nodeType === 1 && !c.matches('.parNum, .fn-symbol, textarea, script, style')) walk(c);
    }
  };
  walk(article); if (n) { normalize(); changed(); } return n;
}

/* ------------------------------------------------------------------------------------------ ÉTAT DE LA SÉLECTION */
const STYLE_OF = (el) => {
  if (!el) return '';
  const t = el.tagName.toLowerCase();
  let best = '', bn = 0;
  for (const [k, v] of Object.entries(STYLES)) {
    if (v.tag !== t || !v.cls) continue; const toks = v.cls.split(' ');
    if (toks.length > bn && toks.every((c) => el.classList.contains(c))) { best = k; bn = toks.length; }
  }
  if (best) return best;
  if (t === 'h1') return 'h1'; if (t === 'h2') return 'h2'; if (t === 'h3') return 'h3';
  if (t !== 'p') return '';
  if (el.classList.contains('qu')) return 'qu';
  for (const k of ['contextTtl', 'themeScrp', 'pubRefs', 'sb', 'si']) if (el.classList.contains(k)) return { contextTtl: 'ctx' }[k] || k;
  if (el.querySelector(':scope > span.parNum')) return 'parnum';
  return 'p';
};
const STYLE_LABELS = () => Object.fromEntries(Object.entries(STYLES).map(([k, v]) => [k, v.label]));
const btnRefs = {}; let styleSel = null;
function currentState() {
  const s = getSelection();
  if (!s.rangeCount || !article.contains(s.anchorNode)) return null;
  const block = currentBlock(); const a = anchorAt(s.anchorNode);
  const q = (c) => { try { return document.queryCommandState(c); } catch { return false; } };
  const path = []; let el = s.anchorNode.nodeType === 3 ? s.anchorNode.parentElement : s.anchorNode;
  while (el && el !== article) { path.unshift(el); el = el.parentElement; }
  return { bold: q('bold'), italic: q('italic'), sup: q('superscript'), list: !!(s.anchorNode.parentElement && s.anchorNode.parentElement.closest('ul,ol') && article.contains(s.anchorNode)), link: a, style: STYLE_OF(block), block, collapsed: s.isCollapsed, path, fn: !!(block && block.closest('.groupFootnote')), image: s.anchorNode.nodeType === 1 && s.anchorNode.querySelector?.('img.ed-selected') };
}
const NAMES = { STRONG: 'Gras', B: 'Gras', EM: 'Italique', I: 'Italique', SUP: 'Exposant', A: 'Lien', FIGURE: 'Image', FIGCAPTION: 'Légende', LI: 'Puce', UL: 'Liste', OL: 'Liste', HEADER: 'En-tête', ASIDE: 'Encadré' };
function crumb(st) {
  const L = STYLE_LABELS(); const out = [];
  for (const e of st.path) {
    if (e.tagName === 'DIV' && e.classList.contains('groupFootnote')) out.push('Notes');
    else if (NAMES[e.tagName]) out.push(NAMES[e.tagName] + (e.tagName === 'A' ? ` (${{ b: 'verset', xt: 'extrait', it: 'document', }[e.classList.contains('b') ? 'b' : e.classList.contains('xt') ? 'xt' : e.classList.contains('it') ? 'it' : ''] || 'web'})` : ''));
    else if (/^(P|H[1-3])$/.test(e.tagName)) out.push(L[STYLE_OF(e)] || `${e.tagName.toLowerCase()}${e.className ? '.' + e.className.split(' ')[0] : ''}`);
  }
  return out;
}
function syncState() {
  const st = currentState();
  const on = (k, v) => btnRefs[k] && btnRefs[k].classList.toggle('on', !!v);
  if (st) {
    on('bold', st.bold); on('italic', st.italic); on('sup', st.sup); on('list', st.list); on('link', !!st.link);
    if (styleSel) styleSel.value = STYLES[st.style] ? st.style : '';
    host.onState && host.onState({ ...st, crumb: crumb(st), link: linkInfo(st.link), words: article.textContent.trim().split(/\s+/).filter(Boolean).length });
  } else host.onState && host.onState(null);
  if (host.onSelectLink) host.onSelectLink(st && st.link ? linkInfo(st.link) : null);
}

/* ----------------------------------------------------------------------------------------------- BARRE D'OUTILS */
function popupMenu(anchorBtn, items) {
  document.querySelectorAll('.ed-popup').forEach((e) => e.remove());
  saveSelection();
  const m = document.createElement('div'); m.className = 'ed-popup'; m.setAttribute('data-editor-ui', '');
  for (const it of items) {
    if (it === '-') { const hr = document.createElement('div'); hr.className = 'ed-popsep'; m.append(hr); continue; }
    const b = document.createElement('button'); b.type = 'button'; b.innerHTML = `${it.icon ? icon(it.icon, 16) : ''}<span>${it.label}</span>`; if (it.hint) b.title = it.hint;
    b.addEventListener('mousedown', (e) => e.preventDefault());
    b.addEventListener('click', () => { m.remove(); it.run(); });
    m.append(b);
  }
  document.body.append(m);
  const r = anchorBtn.getBoundingClientRect();
  m.style.left = Math.max(6, Math.min(r.left, innerWidth - m.offsetWidth - 6)) + 'px'; m.style.top = (r.bottom + 4) + 'px';
  const close = (e) => { if (!m.contains(e.target)) { m.remove(); document.removeEventListener('mousedown', close, true); } };
  setTimeout(() => document.addEventListener('mousedown', close, true), 0);
}

function buildToolbar() {
  const cmd = (c, v) => () => { article.focus(); document.execCommand(c, false, v); normalize(); changed(); syncState(); };
  const mk = (key, ic, title, fn, label) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'tb'; b.title = title; b.setAttribute('aria-label', title);
    b.innerHTML = icon(ic, 18) + (label ? `<span>${label}</span>` : '');
    b.addEventListener('mousedown', (e) => e.preventDefault());
    b.addEventListener('click', (e) => fn(e, b));
    if (key) btnRefs[key] = b; return b;
  };
  const group = (...els) => { const g = document.createElement('div'); g.className = 'tb-group'; g.append(...els); return g; };

  styleSel = document.createElement('select'); styleSel.className = 'tb-select'; styleSel.title = 'Style du paragraphe';
  fillStyleSelect();
  styleSel.addEventListener('change', () => { const v = styleSel.value; if (v) applyStyle(v); article.focus(); syncState(); });

  const profItems = () => (host.insertItems ? host.insertItems() : []).map((it) => ({ icon: it.icon, label: it.label, run: () => (it.run ? it.run() : it.inline ? insertInline(typeof it.html === 'function' ? it.html() : it.html) : insertBlockHtml(typeof it.html === 'function' ? it.html() : it.html)) }));
  const insertMenu = (e, b) => popupMenu(b, [
    ...(profItems().length ? [...profItems(), '-'] : []),
    { icon: 'type', label: 'Intertitre', run: () => insertTpl('h2') },
    ...(host.isProfile && host.isProfile('watchtower') ? [{ icon: 'quote', label: 'Verset thème', run: () => insertTpl('theme') }, { icon: 'layers', label: 'Bloc « En bref »', run: () => insertTpl('summary') }] : []),
    { icon: 'box', label: 'Encadré', run: () => insertTpl('box') },
    { icon: 'list', label: 'Liste à puces', run: () => insertTpl('list') },
    { icon: 'edit', label: 'Zone de réponse', run: () => insertTpl('answer') },
    { icon: 'hr', label: 'Séparateur', run: () => insertTpl('hr') },
  ]);
  const insertTpl = (v) => { const el = insertAfterCurrent(TEMPLATES[v]('coral')); focusFirstEditable(el); };

  const linkMenu = (e, b) => {
    const cur = anchorAt(getSelection().anchorNode);
    popupMenu(b, [
      { icon: 'book', label: 'Verset biblique…', run: () => host.openLink('b', { text: selectedText(), el: cur }) },
      { icon: 'doc', label: 'Document de la publication…', run: () => host.openLink('it', { text: selectedText(), el: cur }) },
      { icon: 'quote', label: 'Extrait d’une publication…', run: () => host.openLink('xt', { text: selectedText(), el: cur }) },
      { icon: 'video', label: 'Vidéo ou audio…', run: () => host.openLink('video', { text: selectedText(), el: cur }) },
      { icon: 'globe', label: 'Adresse web…', run: () => host.openLink('web', { text: selectedText(), el: cur }) },
      '-',
      { icon: 'wand', label: 'Détecter les versets du document', hint: 'Transforme « Jean 17:17 » en liens', run: linkAll },
      ...(cur ? [{ icon: 'unlink', label: 'Retirer ce lien', run: () => removeLink(cur) }] : []),
    ]);
  };

  const charsMenu = (e, b) => popupMenu(b, [
    { icon: 'nbsp', label: 'Espace insécable', hint: 'Ctrl+Maj+Espace : les deux mots ne seront jamais séparés par un retour à la ligne', run: () => insertChar(NBSP) },
    { icon: 'nbsp', label: 'Espace fine insécable', run: () => insertChar('\u202f') },
    { icon: 'nbsp', label: 'Trait d’union insécable', hint: 'Ctrl+Maj+-', run: () => insertChar('\u2011') },
    { icon: 'nbsp', label: 'Trait d’union avec césure possible', hint: 'Comme dans les publications : « année-​là »', run: () => insertChar('-\u200b') },
    { icon: 'nbsp', label: 'Espace sans chasse (césure possible)', run: () => insertChar('\u200b') },
    '-',
    { icon: 'quote', label: 'Guillemets « … »', run: () => { insertChar('«' + NBSP + NBSP + '»'); const s = getSelection(); s.modify('move', 'backward', 'character'); s.modify('move', 'backward', 'character'); } },
    { icon: 'quote', label: 'Texte omis […]', run: () => insertChar('[…]') },
    { icon: 'quote', label: 'Points de suspension …', run: () => insertChar('…') },
    { icon: 'quote', label: 'Tirets – et —', run: () => insertChar('–') },
    { icon: 'quote', label: 'Symboles § ° n°', run: () => insertChar('§' + NBSP) },
    '-',
    { icon: 'wand', label: 'Typographie française : ce bloc', hint: 'Même règles que les publications officielles', run: () => typoMsg(typoFr('block')) },
    { icon: 'wand', label: 'Typographie française : tout le document', hint: 'Espace insécable avant ? ! : ; » après «, entre un nombre et son unité (20 jours, 10 min, 5 octobre), après cantique / paragraphe / chapitre / n°, entre « 1 » et « Corinthiens », « a) », milliers ; césure après -t-il, -nous, -là…', run: () => typoMsg(typoFr('doc')) },
    { icon: autoNbsp ? 'check' : 'plus', label: (autoNbsp ? 'Désactiver' : 'Activer') + ' les espaces insécables automatiques', hint: 'En tapant : ; ? ! » ou après «', run: () => { setAutoNbsp(!autoNbsp); host.toast && host.toast(autoNbsp ? 'Espaces insécables automatiques activés.' : 'Espaces insécables automatiques désactivés.'); } },
    { icon: showInv ? 'check' : 'eye', label: (showInv ? 'Masquer' : 'Afficher') + ' les espaces insécables', run: () => setInvisibles(!showInv) },
  ]);
  const typoMsg = (r) => host.toast && host.toast(r.n ? `${r.nb} espace(s) insécable(s) et ${r.zw} césure(s) ajoutées.` : 'Rien à corriger : la typographie est déjà conforme.');
  const srcMenu = (e, b) => popupMenu(b, [
    { icon: 'code', label: 'HTML du bloc sous le curseur…', run: () => host.editSource && host.editSource('block') },
    { icon: 'code', label: 'HTML du document entier…', run: () => host.editSource && host.editSource('doc') },
  ]);
  toolbar.append(
    group(mk(null, 'undo', 'Annuler (Ctrl+Z)', cmd('undo')), mk(null, 'redo', 'Rétablir (Ctrl+Y)', cmd('redo'))),
    group(styleSel),
    group(mk('bold', 'bold', 'Gras (Ctrl+B)', cmd('bold')), mk('italic', 'italic', 'Italique (Ctrl+I)', cmd('italic')), mk('sup', 'sup', 'Exposant', cmd('superscript')), mk('list', 'list', 'Liste à puces', cmd('insertUnorderedList'))),
    group(mk('link', 'link', 'Lien : verset, document, extrait, vidéo, web', linkMenu, 'Lien'), mk(null, 'note', 'Note de bas de page', doFootnote, 'Note'), mk(null, 'image', 'Insérer une image', doImage, 'Image'), mk(null, 'plus', 'Insérer un bloc', insertMenu, 'Insérer')),
    group(mk(null, 'nbsp', 'Espaces insécables et caractères spéciaux (Ctrl+Maj+Espace = espace insécable)', charsMenu, 'Espaces'), mk('inv', 'pilcrow', 'Afficher les espaces insécables en bleu', () => setInvisibles(!showInv)), mk(null, 'code', 'Voir et modifier le HTML', srcMenu, 'HTML')),
    group(mk(null, 'search', 'Rechercher / remplacer (Ctrl+F)', () => host.openFind && host.openFind(), '')),
    group(mk(null, 'up', 'Monter le bloc', () => moveBlock(-1)), mk(null, 'down', 'Descendre le bloc', () => moveBlock(1)), mk(null, 'trash', 'Supprimer le bloc', deleteBlock)),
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
  const clone = document.implementation.createHTMLDocument('').importNode(article, true); // document inerte : les <img> ne sont pas chargées
  fromEditorDom(clone);
  clone.querySelectorAll('[contenteditable]').forEach(e => e.removeAttribute('contenteditable'));
  clone.querySelectorAll('.ed-field-sel').forEach((e) => e.classList.remove('ed-field-sel'));
  return clone.innerHTML.replace(/(?<!-)\u200b/g, '').trim();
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
  scroller.scrollTop = 0; refreshInvisibles();
}
function setDark(d) { document.body.classList.toggle('cc-theme--dark', d); document.body.classList.toggle('cc-theme--light', !d); }

article.addEventListener('input', () => { normalize(); changed(); });
article.addEventListener('click', e => {
  const a = e.target.closest && e.target.closest('a'); if (a) e.preventDefault();
  article.querySelectorAll('img.ed-selected').forEach(i => i.classList.remove('ed-selected'));
  if (e.target.tagName === 'IMG') { e.target.classList.add('ed-selected'); host.onSelectImage && host.onSelectImage(e.target.getAttribute('data-jw-media'), e.target); }
  else host.onSelectImage && host.onSelectImage(null);
});
document.addEventListener('selectionchange', () => { if (document.activeElement === article || article.contains(document.activeElement)) syncState(); });
article.addEventListener('keyup', syncState); article.addEventListener('focus', syncState);
article.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); host.openFind && host.openFind(); } });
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
// ---- glisser-déposer de blocs : poignée « ⠿ » pour déplacer un bloc, et dépôt de blocs venant de l'onglet « Blocs »
const grip = document.createElement('div'); grip.className = 'blk-grip'; grip.textContent = '⠿'; grip.draggable = true; grip.hidden = true; grip.title = 'Glisser pour déplacer ce bloc'; document.body.append(grip);
const dropLine = document.createElement('div'); dropLine.className = 'blk-drop'; dropLine.hidden = true; document.body.append(dropLine);
let hoverBlock = null, dragEl = null;
const placeGrip = (el) => { hoverBlock = el; if (!el || !el.isConnected) { grip.hidden = true; return; } const r = el.getBoundingClientRect(); const sr = scroller.getBoundingClientRect(); if (r.bottom < sr.top || r.top > sr.bottom) { grip.hidden = true; return; } grip.style.top = Math.max(sr.top, r.top) + 2 + 'px'; grip.style.left = Math.max(4, r.left - 28) + 'px'; grip.hidden = false; };
// bloc « déplaçable » : enfant direct de l'article, ou de son <div class="bodyTxt"> (les paragraphes d'une publication y sont rangés)
const isSlot = (k) => k.parentElement === article || (k.parentElement?.parentElement === article && k.parentElement.classList.contains('bodyTxt'));
const blockOf = (el) => { while (el && el !== article && !isSlot(el)) el = el.parentElement; return el && el !== article ? el : null; };
const slots = () => [...article.children].flatMap((k) => (k.classList.contains('bodyTxt') ? [...k.children] : [k]));
article.addEventListener('mousemove', (e) => { if (dragEl) return; const b = blockOf(e.target); if (b) placeGrip(b); });
scroller.addEventListener('scroll', () => placeGrip(hoverBlock));
scroller.addEventListener('mouseleave', (e) => { if (e.relatedTarget !== grip) grip.hidden = true; });
grip.addEventListener('mouseleave', (e) => { if (!dragEl && !article.contains(e.relatedTarget)) grip.hidden = true; });
grip.addEventListener('dragstart', (e) => { dragEl = hoverBlock; if (!dragEl) return e.preventDefault(); e.dataTransfer.setData('application/x-jw-move', '1'); e.dataTransfer.setData('text/plain', 'bloc'); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setDragImage(dragEl, 10, 10); } catch {} dragEl.classList.add('blk-dragging'); });
const endDrag = () => { dragEl?.classList.remove('blk-dragging'); dragEl = null; dropLine.hidden = true; };
grip.addEventListener('dragend', endDrag);
const dropPos = (x, y) => {
  const under = blockOf(document.elementFromPoint(x, y)); if (under && under !== dragEl) { const r = under.getBoundingClientRect(); return { ref: under, after: y >= r.top + r.height / 2 }; }
  let last = null; for (const k of slots()) { const r = k.getBoundingClientRect(); if (y < r.top + r.height / 2) return { ref: k, after: false }; last = k; } return { ref: last, after: true };
};
const showLine = (pos) => { if (!pos.ref) return; const r = pos.ref.getBoundingClientRect(); dropLine.style.left = r.left + 'px'; dropLine.style.width = r.width + 'px'; dropLine.style.top = (pos.after ? r.bottom : r.top) - 1 + 'px'; dropLine.hidden = false; };
const isBlockDrag = (e) => { const t = [...(e.dataTransfer?.types || [])]; return t.includes('application/x-jw-move') || t.includes('application/x-jw-block'); };
article.addEventListener('dragover', (e) => { if (!isBlockDrag(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = dragEl ? 'move' : 'copy'; showLine(dropPos(e.clientX, e.clientY)); });
article.addEventListener('dragleave', (e) => { if (!article.contains(e.relatedTarget)) dropLine.hidden = true; });
article.addEventListener('drop', async (e) => {
  if (!isBlockDrag(e)) return; e.preventDefault(); const pos = dropPos(e.clientX, e.clientY); dropLine.hidden = true;
  if (dragEl) { if (pos.ref && pos.ref !== dragEl && !dragEl.contains(pos.ref)) { (pos.after ? pos.ref.after(dragEl) : pos.ref.before(dragEl)); normalize(); renumber(); changed(); placeGrip(dragEl); } endDrag(); return; }
  const it = host.takeDragBlock?.(); if (!it) return;
  if (it.run) { const r = document.caretRangeFromPoint?.(e.clientX, e.clientY); if (r) { const s = getSelection(); s.removeAllRanges(); s.addRange(r); saveSelection(); } return it.run(); }
  const html = typeof it.html === 'function' ? it.html() : it.html; const tpl = document.createElement('template'); tpl.innerHTML = String(html).trim();
  const first = tpl.content.firstElementChild; if (!first) return; const kids = [...tpl.content.children];
  if (!pos.ref) article.append(tpl.content); else if (pos.after) pos.ref.after(tpl.content); else pos.ref.before(tpl.content);
  kids.forEach(ensureAfterField); normalize(); renumber(); changed(); focusFirstEditable(first);
});
document.execCommand('defaultParagraphSeparator', false, 'p');
buildToolbar();

return {
  flush: () => { clearTimeout(changeTimer); host.onChange(getHtml()); },
  load, getHtml, replaceHtml: (h) => replaceHtml(h, true), insertImage: insertImageObj, insertInline, insertHtmlReplacing, insertHtml: (h) => { const el = insertAfterCurrent(h); focusFirstEditable(el); renumber(); }, setDark, applyStyle, setStyleSet,
  saveSelection, restoreSelection, selectedText, applyLink, removeLink, findNext, replaceCurrent, replaceAllText, syncState,
  refreshImages: () => { article.querySelectorAll('img[data-jw-media]').forEach((i) => { i.src = mediaUrl(i.getAttribute('data-jw-media')); }); },
  setImageCaption: (name, text) => { const fig = article.querySelector(`img[data-jw-media="${CSS.escape(name)}"]`)?.closest('figure'); const p = fig?.querySelector('figcaption p'); if (p) { p.textContent = text; changed(); } },
  getImageCaption: (name) => article.querySelector(`img[data-jw-media="${CSS.escape(name)}"]`)?.closest('figure')?.querySelector('figcaption p')?.textContent || '',
  removeImage: (name) => { const img = article.querySelector(`img[data-jw-media="${CSS.escape(name)}"]`); const fig = img && img.closest('figure'); const box = fig ? (fig.parentElement && fig.parentElement.tagName === 'DIV' && fig.parentElement !== article && fig.parentElement.children.length === 1 ? fig.parentElement : fig) : img; if (box) { box.remove(); changed(); } },
  focus: () => article.focus(),
  insertImagePlaced: async (cls) => { const r = await host.pickImage(); if (r && r.fileName) insertImageObj(r, cls); }, insertFootnote: () => { restoreSelection(); doFootnote(); },
  openLink: (t) => { restoreSelection(); host.openLink(t, { text: selectedText(), el: anchorAt(getSelection().anchorNode) }); },
  insertChar, typoFr, wrapSelection, getBlockHtml, setBlockHtml, setInvisibles, setAutoNbsp, refreshInvisibles,
};
}
