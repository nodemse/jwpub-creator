// HTML brut de l'éditeur -> HTML « jwpub » + lignes annexes (paragraphes, notes, questions, citations, médias).
import { parseBibleHref } from './bible.js';

const BLOCK_TAGS = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6']);
const LETTERS = (i) => 'abcdefghijklmnopqrstuvwxyz'[(i - 1) % 26].repeat(Math.floor((i - 1) / 26) + 1);
const fix = (s) => s.replaceAll('&nbsp;', '\u00a0');
const utf8 = new TextEncoder();
const escText = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function parseFragment(html) {
  const t = document.createElement('template');
  t.innerHTML = html;
  return t.content;
}
const serialize = (frag) => fix([...frag.childNodes].map((n) => (n.nodeType === 1 ? n.outerHTML : n.nodeType === 3 ? escText(n.data) : '')).join(''));
const closest = (el, sel) => el.closest(sel);

function pidOf(el) {
  const e = el.closest('[data-pid]');
  return e ? +e.getAttribute('data-pid') : 0;
}

/** Applique seulement les liens bibliques (utilisé par le bouton « Liens bibliques »). */
export function autoLinkOnly(rawHtml, parser) {
  const frag = parseFragment(rawHtml);
  autoLinkBible(frag, parser, 'NWTR');
  return serialize(frag);
}

function autoLinkBible(root, parser, version) {
  const walk = (n) => {
    for (const c of [...n.childNodes]) {
      if (c.nodeType === 3) {
        const ms = parser.find(c.data);
        if (!ms.length) continue;
        const parts = []; let last = 0;
        for (const m of ms) {
          if (m.start > last) parts.push(document.createTextNode(c.data.slice(last, m.start)));
          const a = document.createElement('a');
          a.setAttribute('href', `jwpub://b/${version}/${m.coords}`); a.className = 'b'; a.textContent = m.text;
          parts.push(a); last = m.end;
        }
        if (last < c.data.length) parts.push(document.createTextNode(c.data.slice(last)));
        c.replaceWith(...parts);
      } else if (c.nodeType === 1) {
        const t = c.tagName;
        if (t === 'A' || t === 'TEXTAREA' || t === 'SCRIPT' || t === 'STYLE' || c.classList.contains('fn-symbol')) continue;
        walk(c);
      }
    }
  };
  walk(root);
}

export function processDocument(rawHtml, ctx, docTitle = '') {
  const issues = [];
  const { media = new Map(), parser = null, resolveVerse = null, bibleVersion = 'NWTR', docMeps = new Map(), extractsLib = new Map(), langSymbol = 'F', counters = { xt: 0 } } = ctx;
  const frag = parseFragment(rawHtml);

  // -- nettoyage des artefacts de l'éditeur
  frag.querySelectorAll('[data-editor-ui]').forEach((e) => e.remove());
  frag.querySelectorAll('*').forEach((e) => {
    for (const a of ['contenteditable', 'spellcheck', 'draggable', 'tabindex']) e.removeAttribute(a);
    for (const a of [...e.attributes]) if (a.name.startsWith('data-editor')) e.removeAttribute(a.name);
    [...e.classList].filter((c) => c.startsWith('ed-')).forEach((c) => e.classList.remove(c));
    if (e.hasAttribute('class') && !e.classList.length) e.removeAttribute('class');
    if (e.getAttribute('style') === '') e.removeAttribute('style');
  });
  frag.querySelectorAll('textarea').forEach((t) => { t.textContent = ''; });
  const zw = (n) => n.childNodes.forEach((c) => (c.nodeType === 3 ? (c.data = c.data.replace(/(?<!-)\u200b/g, '')) : zw(c)));
  zw(frag);

  // -- images
  frag.querySelectorAll('img').forEach((img) => {
    let src = img.getAttribute('src') || '';
    if (src.startsWith('data:')) { issues.push({ doc: docTitle, msg: 'Image intégrée en base64 ignorée : utilisez le bouton Image.', error: true }); img.remove(); return; }
    if (!src.startsWith('jwpub-media://')) {
      const base = decodeURIComponent(src.split('?')[0].split('#')[0]).split('/').pop();
      src = `jwpub-media://${base}`;
    }
    img.setAttribute('src', src);
    const name = src.slice('jwpub-media://'.length);
    const m = media.get(name);
    if (!m) { issues.push({ doc: docTitle, msg: `Image « ${name} » introuvable dans la publication.`, error: true }); return; }
    if (m.width) img.setAttribute('width', m.width);
    if (m.height) img.setAttribute('height', m.height);
    if (m.label && !img.getAttribute('alt')) img.setAttribute('alt', m.label);
    if (!img.hasAttribute('alt')) img.setAttribute('alt', '');
  });

  // -- notes de bas de page : renumérotation a, b, c… et reconstruction du bloc final
  const oldBlocks = new Map();
  frag.querySelectorAll('div.fn-ref').forEach((b) => oldBlocks.set(b.getAttribute('data-fnid') || '', b));
  const calls = [...frag.querySelectorAll('span.fn[data-fnid]')].filter((e) => !e.classList.contains('tt'));
  const newBlocks = []; let n = 0;
  for (const call of calls) {
    const oldP = oldBlocks.get(call.getAttribute('data-fnid'))?.querySelector('p');
    if (!oldP) { issues.push({ doc: docTitle, msg: 'Appel de note sans texte de note : supprimé.' }); call.remove(); continue; }
    n++;
    call.setAttribute('data-fnid', n);
    call.textContent = LETTERS(n);
    const tt = document.createElement('span');
    tt.id = `footnotesource${n}`; tt.className = 'tt fn'; tt.setAttribute('data-rel-fnid', n);
    call.append(tt);
    const blk = document.createElement('div');
    blk.id = `footnote${n}`; blk.setAttribute('data-fnid', n); blk.className = 'fn-ref';
    const p = document.createElement('p');
    const sym = document.createElement('a'); sym.setAttribute('href', `#footnotesource${n}`); sym.className = 'fn-symbol'; sym.textContent = LETTERS(n);
    p.append(sym, document.createTextNode(' '));
    const body = oldP.cloneNode(true); body.querySelectorAll('a.fn-symbol').forEach((e) => e.remove());
    [...body.childNodes].forEach((c) => p.append(c));
    // retire l'espace de tête hérité
    const f = p.childNodes[2]; if (f && f.nodeType === 3) f.data = f.data.replace(/^\s+/, '');
    blk.append(p); newBlocks.push(blk);
  }
  frag.querySelectorAll('div.groupFootnote, div.fn-ref').forEach((e) => e.remove());
  if (newBlocks.length) {
    const g = document.createElement('div'); g.className = 'groupFootnote'; newBlocks.forEach((b) => g.append(b));
    frag.append(document.createTextNode('\n'), g, document.createTextNode('\n'));
  }

  if (parser) autoLinkBible(frag, parser, bibleVersion);

  // -- champs « Ta réponse » (comme les publications officielles) : après chaque question d'étude et chaque ligne d'un encadré de révision
  const mkGen = () => { const d = document.createElement('div'); d.className = 'gen-field'; d.innerHTML = '\n<label class="dc-screenReaderText">Ta réponse</label>\n<textarea class="du-color--textSubdued du-fontSize--baseMinus1"></textarea>\n'; return d; };
  const needsGen = (el) => !(el.nextElementSibling && el.nextElementSibling.classList.contains('gen-field'));
  frag.querySelectorAll('p.qu').forEach((q) => { if (needsGen(q)) q.after(document.createTextNode('\n'), mkGen()); });
  frag.querySelectorAll('ul.du-listStyleType--none li > p').forEach((q) => { if (needsGen(q)) q.after(document.createTextNode('\n'), mkGen()); });
  frag.querySelectorAll('.blockTeach li > p').forEach((q) => { if (needsGen(q)) q.after(document.createTextNode('\n'), mkGen()); });

  // -- identifiants de paragraphes (p1, p2…) dans l'ordre du document
  let pid = 0; const pidEls = [];
  const walk = (node, under) => {
    for (const c of node.children) {
      const isPid = !under && (BLOCK_TAGS.has(c.tagName) || (c.tagName === 'DIV' && c.classList.contains('gen-field')));
      if (isPid) { pid++; c.id = `p${pid}`; c.setAttribute('data-pid', pid); pidEls.push(c); }
      else if (/^p\d+$/.test(c.id)) { c.removeAttribute('id'); c.removeAttribute('data-pid'); }
      walk(c, under || isPid);
    }
  };
  walk(frag, false);

  // -- paragraphes numérotés et questions d'étude
  let pnum = 0; const numToPid = new Map();
  frag.querySelectorAll('p').forEach((p) => {
    const s = p.querySelector(':scope > span.parNum');
    if (!s) return;
    pnum++;
    s.setAttribute('data-pnum', pnum); s.removeAttribute('style');
    s.innerHTML = pnum === 1 ? '' : `<strong><sup>${pnum}</sup></strong>`;
    const nx = s.nextSibling;
    if (pnum === 1) { if (nx && nx.nodeType === 3) nx.data = nx.data.replace(/^\s+/, ''); }
    else if (nx && nx.nodeType === 3) nx.data = ' ' + nx.data.replace(/^\s+/, ''); else s.after(document.createTextNode(' '));
    numToPid.set(pnum, pidOf(p)); p.removeAttribute('data-rel-pid');
  });
  const questions = []; const rel = new Map(); let qi = 0;
  frag.querySelectorAll('p.qu').forEach((q) => {
    const f0 = q.firstChild; if (f0 && f0.nodeType === 1) q.insertBefore(document.createTextNode(' '), f0); else if (f0 && f0.nodeType === 3 && !/^\s/.test(f0.data)) f0.data = ' ' + f0.data;
    const m = /^\s*(\d+)\s*(?:[-–,]\s*(\d+))?\s*\./.exec(q.textContent);
    if (!m) { issues.push({ doc: docTitle, msg: 'Question sans numéro (« 1. Texte… ») : non reliée à un paragraphe.' }); return; }
    const a = +m[1], b = m[2] ? +m[2] : a, target = numToPid.get(a);
    if (target == null) { issues.push({ doc: docTitle, msg: `La question « ${m[0].trim()} » ne correspond à aucun paragraphe numéroté.` }); return; }
    qi++;
    for (let k = a; k <= b; k++) { const t = numToPid.get(k); if (t != null) { if (!rel.has(t)) rel.set(t, []); rel.get(t).push(pidOf(q)); } }
    questions.push({ index: qi, pid: pidOf(q), target, label: a });
  });
  rel.forEach((v, k) => frag.querySelector(`[data-pid="${k}"]`)?.setAttribute('data-rel-pid', `[${v.join(',')}]`));
  questions.forEach((q) => { q.html = fix(frag.querySelector(`[data-pid="${q.pid}"]`).outerHTML); });

  // -- liens (citations bibliques, extraits de publications, liens internes, vidéos), dans l'ordre du document
  const citations = []; const links = []; const otherLinks = [];
  let block = 0, element = 0, lastPid = -1, plain = 0;
  const offsets = new Map();
  const offs = (node) => node.childNodes.forEach((c) => { if (c.nodeType === 3) plain += c.data.length; else if (c.nodeType === 1) { if (c.tagName === 'A') offsets.set(c, plain); offs(c); } });
  offs(frag);
  const P_HREF = /^jwpub:\/\/p\/([^:/]+):(\d+)(?:\/(?:(\d+)(?:-(\d+))?)?)?$/;
  for (const a of frag.querySelectorAll('a')) {
    let href = a.getAttribute('href') || '';
    const p = pidOf(a), sort = offsets.get(a) ?? 0;
    if (a.classList.contains('b') && href.startsWith('jwpub://b/')) {
      const c = parseBibleHref(href);
      if (!c) { issues.push({ doc: docTitle, msg: `Lien biblique illisible : ${href}` }); continue; }
      if (p !== lastPid) { block++; element = 0; lastPid = p; }
      element++;
      a.setAttribute('data-bid', `${block}-${element}`);
      let first = 0, last = 0;
      if (resolveVerse) {
        const ids = resolveVerse(c.book, c.chapter, c.verse, c.chapterEnd, c.verseEnd);
        if (ids) { first = ids.first; last = ids.last; } else issues.push({ doc: docTitle, msg: `Verset introuvable : « ${a.textContent} ».` });
      }
      const cit = { block, element, pid: p, sort, link: href, first, last };
      citations.push(cit); links.push({ type: 'b', href, pid: p, sort });
    } else if (a.hasAttribute('data-jw-xt') || a.classList.contains('xt')) {
      const lib = extractsLib.get(a.getAttribute('data-jw-xt') || '');
      if (!lib) { issues.push({ doc: docTitle, msg: `Extrait introuvable pour le lien « ${a.textContent.trim()} » : lien conservé sans extrait.` }); a.removeAttribute('data-jw-xt'); a.classList.remove('xt'); a.removeAttribute('data-xtid'); continue; }
      href = `jwpub://${lib.link}`;
      a.setAttribute('href', href); a.className = 'xt'; a.setAttribute('data-xtid', ++counters.xt); a.removeAttribute('data-jw-xt');
      links.push({ type: 'xt', href, pid: p, sort, entry: lib, xtid: counters.xt });
    } else if (a.hasAttribute('data-jw-doc') || a.classList.contains('it')) {
      const target = a.getAttribute('data-jw-doc'), range = a.getAttribute('data-jw-par');
      if (target) {
        const id = docMeps.get(target);
        if (id == null) { issues.push({ doc: docTitle, msg: `Le document ciblé par le lien « ${a.textContent.trim()} » n'existe plus : lien retiré.` }); a.replaceWith(...a.childNodes); continue; }
        href = `jwpub://p/${langSymbol}:${id}/${range || ''}`;
        a.setAttribute('href', href);
      }
      a.className = 'it'; a.removeAttribute('data-jw-doc'); a.removeAttribute('data-jw-par');
      const m = P_HREF.exec(href);
      if (!m) { issues.push({ doc: docTitle, msg: `Lien interne illisible : ${href}` }); continue; }
      links.push({ type: 'it', href, pid: p, sort, lang: m[1], mepsDocId: +m[2], begin: m[3] ? +m[3] : null, end: m[4] ? +m[4] : (m[3] ? +m[3] : null), text: a.textContent.trim() });
    } else if (a.hasAttribute('data-video')) {
      const dv = a.getAttribute('data-video'); const q = new URLSearchParams(dv.slice(dv.indexOf('?') + 1));
      links.push({ type: 'video', href: dv, pid: p, sort, pub: q.get('pub'), track: q.get('track') ? +q.get('track') : null, docid: q.get('docid') ? +q.get('docid') : null, issue: q.get('issue') ? +q.get('issue') : 0, lang: q.get('langwritten'), audio: q.get('fileformat') === 'MP3', text: a.textContent.trim() });
    } else if (href.startsWith('jwpub://') || href.startsWith('http')) otherLinks.push(href);
  }

  // -- encadré de révision : exactement 3 questions (comme les numéros officiels)
  frag.querySelectorAll('.blockTeach').forEach((bt) => { const n = bt.querySelectorAll('li').length; if (n !== 3) issues.push({ doc: docTitle, msg: `L’encadré de révision « Que répondrais-tu ? » doit avoir exactement 3 questions (il en a ${n}).`, error: true }); });
  // -- médias
  frag.querySelectorAll('[data-jw-media]').forEach((x) => x.removeAttribute('data-jw-media'));
  const mediaUses = [...frag.querySelectorAll('img')].map((img) => {
    const fig = img.closest('figure'); const cap = fig?.querySelector('figcaption p');
    // comme les publications officielles : l'illustration est rattachée au paragraphe qui la précède (sinon au premier du document)
    let wrap = fig || img; if (wrap.parentElement && wrap.parentElement.tagName === 'DIV' && wrap.parentElement.firstElementChild === wrap) wrap = wrap.parentElement;
    let prev = wrap.previousElementSibling; while (prev && !prev.getAttribute('data-pid')) prev = prev.previousElementSibling;
    const anchor = prev || frag.querySelector('[data-pid]');
    return { fileName: (img.getAttribute('src') || '').replace('jwpub-media://', ''), alt: img.getAttribute('alt') || '', captionText: cap ? cap.textContent.trim() : '', captionHtml: cap ? fix(cap.outerHTML) : null, pid: anchor ? +anchor.getAttribute('data-pid') : (cap ? pidOf(cap) : null) };
  });

  // -- contenu des notes pour la table Footnote
  const footnotes = [];
  for (const call of frag.querySelectorAll('span.fn[data-fnid]')) {
    if (call.classList.contains('tt')) continue;
    const idx = +call.getAttribute('data-fnid');
    const ref = frag.querySelector(`div.fn-ref[data-fnid="${idx}"]`); if (!ref) continue;
    const clone = ref.cloneNode(true);
    clone.querySelectorAll('a.fn-symbol').forEach((e) => e.remove());
    clone.classList.add('fcc');
    clone.querySelectorAll('p').forEach((p) => { p.innerHTML = p.innerHTML.replace(/^\s+/, ''); });
    footnotes.push({ index: idx, pid: pidOf(call), html: fix(clone.outerHTML) });
  }

  // -- ordre des attributs des liens, comme les publications officielles
  const reorder = (a, order) => { const at = new Map([...a.attributes].map((x) => [x.name, x.value])); [...at.keys()].forEach((k) => a.removeAttribute(k)); order.forEach((k) => { if (at.has(k)) a.setAttribute(k, at.get(k)); at.delete(k); }); at.forEach((v, k) => a.setAttribute(k, v)); };
  frag.querySelectorAll('a').forEach((a) => {
    if (a.classList.contains('b')) reorder(a, ['href', 'data-bid', 'class']);
    else if (a.classList.contains('xt')) reorder(a, ['class', 'data-xtid', 'href']);
    else if (a.classList.contains('it')) reorder(a, ['class', 'href']);
  });
  // -- identifiants des blocs de mise en forme (ttN), des illustrations (fN) et des champs de réponse
  { let tt = 0, fi = 0, ta = 0;
    frag.querySelectorAll('div').forEach((d) => {
      if (d.classList.contains('gen-field')) {
        ta++; const lab = d.querySelector('label'), tx = d.querySelector('textarea'); const a1 = (tt += 2), a2 = (tt += 2);
        if (lab && tx) { lab.id = `tt${a1}`; tx.id = `tt${a2}`; lab.setAttribute('for', tx.id); tx.setAttribute('name', `textarea-${ta}`); }
      } else if (!d.id && d.firstElementChild?.tagName === 'FIGURE') d.id = `f${++fi}`;
      else if (!d.id && /(^|\s)(du|dc)-/.test(d.className) && !/(boxSupplement|boxTtl|boxContent|blockTeach|fn-ref)/.test(d.className)) d.id = `tt${tt += 2}`;
    });
  }

  // -- sérialisation finale + positions d'octets
  const out = serialize(frag);
  const paragraphs = []; let cursor = 0, bytes = 0;
  for (const e of pidEls) {
    const s = fix(e.outerHTML); const i = out.indexOf(s, cursor);
    if (i < 0) { issues.push({ doc: docTitle, msg: `Position du paragraphe ${e.getAttribute('data-pid')} introuvable.`, error: true }); continue; }
    bytes += utf8.encode(out.slice(cursor, i)).length;
    const begin = bytes; bytes += utf8.encode(s).length;
    paragraphs.push({ pid: +e.getAttribute('data-pid'), begin, end: bytes });
    cursor = i + s.length;
  }
  const searchParas = pidEls.map((e) => ({ pid: +e.getAttribute('data-pid'), text: e.textContent }));
  return { html: out, title: (frag.querySelector('h1')?.textContent || '').trim(), paragraphs, footnotes, questions, citations, links, media: mediaUses, otherLinks, searchParas, issues };
}
