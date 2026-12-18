// Traduction d'une publication : traduction automatique bloc par bloc, balises conservées, références bibliques
// réécrites avec les noms de livres de la langue cible (base MEPS), source affichée à côté de l'éditeur.
import { S, esc, uid, doc, changed, emit, on } from './state.js';
import { $, $$, dialog, toast } from './ui.js';
import { BibleRefParser, parserForLanguage } from './bible.js';

// ------------------------------------------------------------------------------------------------ réglages
const KEY = 'jwc.tr';
export const settings = () => ({ engine: 'google', claudeKey: '', claudeModel: 'claude-sonnet-5-5', ...JSON.parse(localStorage.getItem(KEY) || '{}') });
export const saveSettings = (s) => localStorage.setItem(KEY, JSON.stringify(s));

// ------------------------------------------------------------------------------------------------ langues
/** Code de langue pour le moteur : la balise IETF de la base MEPS (zh → zh-CN / zh-TW). */
export function engineCode(lang) {
  const t = String(lang.ietf || lang.symbol || 'en');
  if (/^zh/i.test(t)) return /hant|tw|hk|mo/i.test(t) ? 'zh-TW' : 'zh-CN';
  if (/^nb|^nn/i.test(t)) return 'no';
  return t.split('-')[0].toLowerCase();
}
const L = (id) => S.meps?.language(id) || { id, symbol: id === 3 ? 'F' : 'E', ietf: id === 3 ? 'fr' : 'en', vernacular: '', english: '' };

// ------------------------------------------------------------------------------------------------ moteurs
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cache = new Map();
/** Google Traduction (point d'accès public, sans clé). */
async function gtx(text, from, to) {
  const k = `g|${from}|${to}|${text}`; if (cache.has(k)) return cache.get(k);
  const chunks = []; let rest = text;
  while (rest.length > 1800) { let i = Math.max(rest.lastIndexOf('. ', 1800), rest.lastIndexOf(' ', 1800)); if (i < 200) i = 1800; chunks.push(rest.slice(0, i + 1)); rest = rest.slice(i + 1); }
  chunks.push(rest);
  let out = '';
  for (const c of chunks) {
    if (!/\S/.test(c)) { out += c; continue; }
    const u = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${from}&tl=${to}&dt=t&q=${encodeURIComponent(c)}`;
    let err;
    for (let a = 0; a < 3; a++) {
      try { const r = await fetch(u); if (!r.ok) throw new Error(`Google Traduction : ${r.status}`); const j = await r.json(); out += (j[0] || []).map((x) => x[0]).join(''); err = null; break; }
      catch (e) { err = e; await sleep(400 * (a + 1)); }
    }
    if (err) throw err;
  }
  cache.set(k, out); return out;
}
/** Claude (clé API de l'utilisateur, conservée dans ce navigateur) : traduit un lot de paragraphes en une requête. */
async function claudeBatch(texts, from, to, set, fromName, toName) {
  const system = `Tu traduis des publications des Témoins de Jéhovah du ${fromName} vers le ${toName}, avec la terminologie officielle de jw.org dans la langue cible (Jéhovah, Royaume, Traduction du monde nouveau, assemblée, congrégation, Salle du Royaume…). Chaque élément du tableau JSON est un paragraphe contenant des jetons de balisage {{1}}…{{/1}} et {{2/}} : conserve-les tous, exactement une fois, à l'emplacement correspondant du texte traduit, sans les traduire. Ne change ni les chiffres de références ni les noms propres. Réponds uniquement par un tableau JSON de chaînes, de la même longueur que l'entrée.`;
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': set.claudeKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
    body: JSON.stringify({ model: set.claudeModel, max_tokens: 8000, system, messages: [{ role: 'user', content: JSON.stringify(texts) }] }),
  });
  if (!r.ok) { let m = ''; try { m = (await r.json()).error?.message; } catch { /* ignore */ } throw new Error(`Claude : ${r.status} ${m || ''}`); }
  const j = await r.json(); const t = (j.content || []).map((c) => c.text || '').join('');
  const a = t.indexOf('['), b = t.lastIndexOf(']'); const arr = JSON.parse(t.slice(a, b + 1));
  if (!Array.isArray(arr) || arr.length !== texts.length) throw new Error('Claude : réponse de longueur inattendue.');
  return arr.map(String);
}

// ------------------------------------------------------------------------------------------------ jetons de balisage
const ATOMIC = (el) => /^(BR|IMG|SVG|HR|INPUT|TEXTAREA)$/i.test(el.tagName) || el.matches('a.b, a.xt, a[href^="jwpub://p/"], span.parNum, span.fn, .gen-field, span.pageNum') || !el.textContent.trim();
const LEAF = 'p,h1,h2,h3,h4,h5,h6,figcaption,td,th,dt,dd,li,caption';
/** Blocs de texte « feuilles » d'un fragment : ceux qui ne contiennent pas d'autre bloc de texte. */
export function leafBlocks(root) {
  return [...root.querySelectorAll(LEAF)].filter((e) => !e.querySelector(LEAF) && !e.closest('.gen-field') && /\p{L}/u.test(e.textContent));
}
function tokenize(el) {
  const map = []; let n = 0;
  const walk = (node) => {
    let s = '';
    for (const c of node.childNodes) {
      if (c.nodeType === 3) s += c.nodeValue;
      else if (c.nodeType === 1) {
        const id = ++n;
        if (ATOMIC(c)) { map[id] = { el: c, atomic: true }; s += `{{${id}/}}`; }
        else { map[id] = { el: c }; s += `{{${id}}}${walk(c)}{{/${id}}}`; }
      }
    }
    return s;
  };
  const text = walk(el); return { text, map, count: n };
}
const clean = (s) => s.replace(/[\u00a0\u202f]/g, ' ').replace(/\u200b/g, '').replace(/\u2011/g, '-');
const TOK = /\{\{\s*(\/?)\s*(\d+)\s*(\/?)\s*\}\}/g;
const tokens = (s) => [...s.matchAll(TOK)].map((m) => `${m[1] ? '/' : ''}${m[2]}${m[3] ? '/' : ''}`).sort().join(',');
/** Remet la sortie du moteur dans la forme d'origine (espaces autour des jetons). */
function normalizeOut(out, src) {
  const keepAfter = new Set([...src.matchAll(/\{\{(\d+)\}\}\s/g)].map((m) => m[1])), keepBefore = new Set([...src.matchAll(/\s\{\{\/(\d+)\}\}/g)].map((m) => m[1]));
  out = out.replace(TOK, (m, a, id, b) => `{{${a}${id}${b}}}`);
  out = out.replace(/\{\{(\d+)\}\}[ \t]+/g, (m, id) => (keepAfter.has(id) ? m : `{{${id}}}`)).replace(/[ \t]+\{\{\/(\d+)\}\}/g, (m, id) => (keepBefore.has(id) ? m : `{{/${id}}}`));
  return out;
}
/** Reconstruit les enfants de `el` depuis le texte traduit ; null si les jetons ne correspondent pas. */
function rebuild(el, out, map, ctx) {
  const frag = document.createDocumentFragment(); const stack = [frag]; const open = [];
  let last = 0;
  const add = (node) => stack[stack.length - 1].append(node);
  for (const m of out.matchAll(TOK)) {
    if (m.index > last) add(document.createTextNode(out.slice(last, m.index))); last = m.index + m[0].length;
    const id = +m[2], info = map[id]; if (!info) return false;
    if (m[3]) add(relabel(info.el.cloneNode(true), ctx));
    else if (m[1]) { if (open.pop() !== id) return false; stack.pop(); }
    else { const c = info.el.cloneNode(false); add(c); stack.push(c); open.push(id); }
  }
  if (last < out.length) add(document.createTextNode(out.slice(last)));
  if (open.length) return false;
  el.replaceChildren(frag); return true;
}

// ------------------------------------------------------------------------------------------------ références bibliques (MEPS)
const bookCache = new Map();
function bookRows(langId) {
  if (bookCache.has(langId)) return bookCache.get(langId);
  const db = S.meps?.db; const m = new Map();
  if (db) {
    const info = S.meps.bibleInfoId(S.project?.meta.bibleVersion || 'NWTR');
    let q = db.exec('SELECT b.BookNumber, b.StandardBookName, b.StandardBookAbbreviation, b.OfficialBookAbbreviation FROM BibleBookName b JOIN BibleCluesInfo c ON c.BibleCluesInfoId = b.BibleCluesInfoId WHERE c.LanguageId = ? AND c.BibleInfoId = ? ORDER BY b.BookNumber', [langId, info]);
    if (!q[0]) q = db.exec('SELECT b.BookNumber, b.StandardBookName, b.StandardBookAbbreviation, b.OfficialBookAbbreviation FROM BibleBookName b JOIN BibleCluesInfo c ON c.BibleCluesInfoId = b.BibleCluesInfoId WHERE c.LanguageId = ? ORDER BY b.BookNumber', [langId]);
    for (const r of q[0]?.values || []) if (!m.has(r[0])) m.set(r[0], r.slice(1).map((x) => (x ? String(x).trim() : '')));
  }
  bookCache.set(langId, m); return m;
}
const norm = (s) => s.toLowerCase().replace(/[\s\u00a0\u202f]+/g, ' ').replace(/\.$/, '').trim();
/** Réécrit le libellé d'un lien biblique avec les noms de livres et séparateurs de la langue cible. */
function relabelBible(a, ctx) {
  try {
    const text = a.textContent; const hit = ctx.srcParser.find(text)[0]; if (!hit) return;
    const mm = /^(.*?[^\d\s\u00a0\u202f.])\.?[\s\u00a0\u202f]*(\d{1,3}[\s\S]*)$/u.exec(text); if (!mm) return;
    const token = mm[1], rest = mm[2];
    const src = bookRows(ctx.from.id).get(hit.book), dst = bookRows(ctx.to.id).get(hit.book); if (!dst) return;
    let col = src ? src.findIndex((x) => x && norm(x) === norm(token)) : -1; if (col < 0) col = /\.$/.test(text.slice(0, text.indexOf(rest))) || token.length <= 4 ? 1 : 0;
    let name = dst[col] || dst[0] || dst[1]; if (token === token.toUpperCase() && token.length > 1) name = name.toUpperCase();
    const sc = S.meps.bibleBooks(ctx.from.id), tc = S.meps.bibleBooks(ctx.to.id);
    let r = rest; if (sc.cv !== tc.cv) r = r.split(sc.cv).join('\u0001').split('\u0001').join(tc.cv);
    if (sc.range !== tc.range) r = r.split(sc.range).join(tc.range);
    const label = `${name}\u00a0${r}`; const target = a.querySelector('*') && a.lastElementChild?.childNodes.length === 1 ? a.lastElementChild : a;
    target === a ? a.replaceChildren(document.createTextNode(label)) : (a.textContent = '', a.append(document.createTextNode(label)));
  } catch (e) { console.warn('relabel', e); }
}
function relabel(el, ctx) {
  if (el.matches?.('a.b')) relabelBible(el, ctx);
  if (el.matches?.('a[href^="jwpub://p/"]')) el.setAttribute('href', el.getAttribute('href').replace(/^(jwpub:\/\/p\/)[A-Z-]+:/i, `$1${ctx.to.symbol}:`));
  return el;
}

// ------------------------------------------------------------------------------------------------ traduction d'un fragment
export function makeCtx(fromId, toId) {
  const from = L(fromId), to = L(toId);
  let srcParser; try { srcParser = parserForLanguage(S.meps, fromId, S.project?.meta.bibleVersion || 'NWTR'); } catch { srcParser = new BibleRefParser(); }
  const xt = new Map(); for (const x of S.project?.extracts || []) if (x.srcLocation && x.srcLocation !== x.location) xt.set(x.id, { old: x.srcLocation, nw: x.location });
  return { from, to, srcParser, set: settings(), xt };
}
/** Traduit un tableau de chaînes à jetons avec le moteur choisi. */
async function engineTranslate(list, ctx, signal) {
  const f = engineCode(ctx.from), t = engineCode(ctx.to);
  if (ctx.set.engine === 'claude') {
    if (!ctx.set.claudeKey) throw new Error('Clé API Claude manquante (Réglages de traduction).');
    const out = []; const size = 20;
    for (let i = 0; i < list.length; i += size) { if (signal?.aborted) throw new Error('annulé'); out.push(...await claudeBatch(list.slice(i, i + size), f, t, ctx.set, ctx.from.english || f, ctx.to.english || t)); }
    return out;
  }
  const out = new Array(list.length); let next = 0;
  const worker = async () => { for (;;) { const i = next++; if (i >= list.length) return; if (signal?.aborted) throw new Error('annulé'); out[i] = await gtx(list[i], f, t); } };
  await Promise.all(Array.from({ length: 4 }, worker)); return out;
}
/** Traduit les blocs d'un élément racine (modifié sur place). Retourne le nombre de blocs traduits. */
export async function translateBlocks(blocks, ctx, { signal, onProgress } = {}) {
  const items = blocks.map((el) => ({ el, ...tokenize(el) })).filter((x) => /\p{L}/u.test(x.text.replace(TOK, '')));
  if (!items.length) return 0;
  const srcTexts = items.map((x) => clean(x.text));
  let outs; let done = 0;
  const step = (n = 1) => { done += n; onProgress?.(done, items.length); };
  if (ctx.set.engine === 'claude') { outs = await engineTranslate(srcTexts, ctx, signal); step(items.length); }
  else {
    outs = new Array(items.length); let next = 0;
    const w = async () => { for (;;) { const i = next++; if (i >= items.length) return; if (signal?.aborted) throw new Error('annulé'); outs[i] = await gtx(srcTexts[i], engineCode(ctx.from), engineCode(ctx.to)); step(); } };
    await Promise.all(Array.from({ length: 4 }, w));
  }
  const bad = [];
  items.forEach((x, i) => {
    const out = normalizeOut(String(outs[i] ?? ''), srcTexts[i]);
    if (tokens(out) === tokens(srcTexts[i]) && rebuild(x.el, out, x.map, ctx)) return;
    bad.push(x);
  });
  // jetons abîmés par le moteur : on garde la structure d'origine et on traduit chaque morceau de texte séparément
  if (bad.length) {
    const nodes = [];
    for (const x of bad) { const w = document.createTreeWalker(x.el, NodeFilter.SHOW_TEXT); while (w.nextNode()) { const n = w.currentNode; if (/\p{L}/u.test(n.nodeValue) && !n.parentElement.closest('a.b, span.parNum, span.fn, .gen-field')) nodes.push(n); } }
    const res = await engineTranslate(nodes.map((n) => clean(n.nodeValue.trim())), ctx, signal);
    nodes.forEach((n, i) => { const lead = /^\s*/.exec(n.nodeValue)[0], trail = /\s*$/.exec(n.nodeValue)[0]; n.nodeValue = lead + String(res[i] ?? '').trim() + trail; });
    bad.forEach((x) => x.el.querySelectorAll('a.b').forEach((a) => relabelBible(a, ctx)));
  }
  const fallbacks = bad.length;
  ctx.fallbacks = (ctx.fallbacks || 0) + fallbacks;
  return items.length;
}
/** Libellé des liens d'extraits : la nouvelle référence (ex. « sjj cant. 36 » → « sjj song 36 ») quand il reprenait l'ancienne. */
function xtLabels(root, ctx) {
  root.querySelectorAll('a[data-jw-xt]').forEach((a) => { const m = ctx.xt?.get(a.getAttribute('data-jw-xt')); if (m && norm(a.textContent) === norm(m.old)) a.textContent = m.nw; });
}
/** Traduit un document HTML complet (chaîne → chaîne). Les liens bibliques et de publications sont réécrits partout. */
export async function translateHtml(html, ctx, opts = {}) {
  const root = new DOMParser().parseFromString(`<div id="r">${html}</div>`, 'text/html').getElementById('r');
  ctx.root = root;
  const n = await translateBlocks(leafBlocks(root), ctx, opts);
  root.querySelectorAll('a.b, a[href^="jwpub://p/"]').forEach((a) => relabel(a, ctx));
  xtLabels(root, ctx);
  return { html: root.innerHTML, count: n };
}
/** Traduit de courtes chaînes (titres, menu). */
export async function translateStrings(list, ctx, signal) {
  const idx = list.map((s, i) => (/\p{L}/u.test(s || '') ? i : -1)).filter((i) => i >= 0);
  const out = [...list]; if (!idx.length) return out;
  const r = await engineTranslate(idx.map((i) => clean(list[i])), ctx, signal); idx.forEach((i, k) => { out[i] = r[k]; }); return out;
}

// ------------------------------------------------------------------------------------------------ création d'une traduction
const stripPid = ({ url, pid, ...m }) => m;
/** Clone le projet courant dans une autre langue ; les textes sont traduits ensuite, document par document. */
export async function createTranslation(toId, { translateTitles = true } = {}) {
  const { createProject, flush } = await import('./project.js');
  flush(); const p = S.project; const fromId = p.meta.mepsLanguageIndex; const to = L(toId), from = L(fromId);
  const docs = p.docs.map((d) => ({ ...structuredClone(d), id: d.id, src: d.html, trState: 'none', srcTitle: d.title }));
  const menu = structuredClone(p.menu); const extracts = structuredClone(p.extracts || []);
  const meta = { ...structuredClone(p.meta), mepsLanguageIndex: toId, languageSymbol: to.symbol };
  const tr = { from: { id: fromId, symbol: from.symbol }, to: { id: toId, symbol: to.symbol }, srcTitle: p.meta.title, srcMeta: { title: p.meta.title, shortTitle: p.meta.shortTitle } };
  const media = [...S.media.values()].map(stripPid);
  if (translateTitles) {
    toast('Traduction des titres…', 0);
    try {
      const ctx = makeCtx(fromId, toId); const strs = [meta.title, meta.shortTitle]; const refs = [];
      docs.forEach((d) => { strs.push(d.title); refs.push([d, 'title']); if (d.tocTitle) { strs.push(d.tocTitle); refs.push([d, 'tocTitle']); } if (d.contextTitle) { strs.push(d.contextTitle); refs.push([d, 'contextTitle']); } });
      const walk = (a) => a.forEach((n) => { if (n.title) { strs.push(n.title); refs.push([n, 'title']); } if (n.children) walk(n.children); }); walk(menu);
      const out = await translateStrings(strs, ctx);
      meta.title = out[0] || meta.title; meta.shortTitle = out[1] || meta.title; refs.forEach(([o, k], i) => { o[k] = out[2 + i] || o[k]; });
    } catch (e) { console.warn(e); toast('Titres non traduits : ' + e.message, 5000, 'error'); }
  }
  const proj = await createProject(meta, { docs, menu, extracts, media });
  proj.translation = tr; changed('project'); emit('project'); emit('doc');
  toast('Traduction créée : ouvrez un document puis « Traduire ce document ».', 5000);
  if ((proj.extracts || []).length) { const { referencesDialog } = await import('./refs.js'); const { isApp } = await import('./net.js'); await referencesDialog({ auto: isApp() }); }
  return proj;
}

// ------------------------------------------------------------------------------------------------ interface : volet source
const slots = (a) => [...a.children].flatMap((k) => (k.classList.contains('bodyTxt') ? [...k.children] : [k]));
const mediaFix = (html) => html.replace(/src="jwpub-media:\/\/([^"]+)"/g, (m, n) => { const x = S.media.get(n); return `src="${x ? (x.url ??= URL.createObjectURL(new Blob([x.bytes], { type: x.mime }))) : n}"`; })
  .replace(/url\('jwpub-media:\/\/([^']+)'\)/g, (m, n) => { const x = S.media.get(n); return `url('${x ? (x.url ??= URL.createObjectURL(new Blob([x.bytes], { type: x.mime }))) : n}')`; });
let abort = null, busy = false;
const trOf = () => S.project?.translation || null;

function bar() {
  const b = $('#tr-bar'); const t = trOf(); if (!b) return;
  b.hidden = !t; document.body.classList.toggle('tr-mode', !!t); const sp = $('#src-scroll'); if (sp) sp.hidden = !t || b.dataset.hideSrc === '1';
  if (!t) return;
  const d = doc();
  const st = d?.trState === 'ok' ? 'relu' : d?.trState === 'mt' ? 'traduit (à relire)' : 'à traduire';
  $('#tr-info', b).innerHTML = `<b>${esc(L(t.from.id).vernacular || t.from.symbol)} → ${esc(L(t.to.id).vernacular || t.to.symbol)}</b> · document ${st}`;
  $('#tr-prog', b).hidden = !busy;
}
function paintSource() {
  const t = trOf(); const art = $('#src-article'); if (!art) return;
  const d = doc(); if (!t || !d) { art.innerHTML = ''; return; }
  art.className = `document pub-${S.project.meta.symbol} docClass-${d.kind || '11'} jwac showRuby ml-${t.from.symbol} ms-ROMAN dir-ltr`;
  art.innerHTML = mediaFix(d.src ?? d.html); art.setAttribute('contenteditable', 'false');
  art.querySelectorAll('a').forEach((a) => a.addEventListener('click', (e) => e.preventDefault()));
}
let curSlot = -1;
function syncCaret() {
  const t = trOf(); if (!t) return; const ed = $('#ed-article'); const sel = getSelection(); if (!sel.anchorNode || !ed.contains(sel.anchorNode)) return;
  const mine = slots(ed); let n = sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement; while (n && !mine.includes(n)) n = n.parentElement;
  const k = n ? mine.indexOf(n) : -1; if (k === curSlot) return; curSlot = k;
  const sa = $('#src-article'); sa.querySelectorAll('.tr-cur').forEach((e) => e.classList.remove('tr-cur'));
  const s = slots(sa)[k]; if (!s) return; s.classList.add('tr-cur');
  const sc = $('#src-scroll'); const r = s.getBoundingClientRect(), cr = sc.getBoundingClientRect();
  if (r.top < cr.top + 30 || r.bottom > cr.bottom - 30) sc.scrollTop += r.top - cr.top - cr.height / 3;
}
function progress(done, total) { const p = $('#tr-prog'); if (p) { p.hidden = false; p.max = total; p.value = done; } }

/** Traduit le document ouvert (ou un seul bloc) et le charge dans l'éditeur. */
export async function translateCurrent({ block = null } = {}) {
  const { flush, loadDoc } = await import('./project.js');
  const t = trOf(), d = doc(); if (!t || !d || busy) return;
  if (!block && d.trState === 'ok') { const r = await dialog('<h3>Remplacer la version relue ?</h3><p>Ce document est marqué « relu ». Une nouvelle traduction automatique remplacera votre texte.</p>', [['cancel', 'Annuler'], ['ok', 'Retraduire', true, true]]); if (r !== 'ok') return; }
  else if (!block && d.trState === 'mt' && d.html !== d.mtHtml) { const r = await dialog('<h3>Remplacer vos modifications ?</h3><p>Vous avez modifié cette traduction. Une nouvelle traduction automatique les écrasera.</p>', [['cancel', 'Annuler'], ['ok', 'Retraduire', true, true]]); if (r !== 'ok') return; }
  flush(); busy = true; abort = new AbortController(); bar();
  try {
    const ctx = makeCtx(t.from.id, t.to.id); ctx.fallbacks = 0;
    if (block == null) {
      toast('Traduction du document…', 0);
      const r = await translateHtml(d.src ?? d.html, ctx, { signal: abort.signal, onProgress: progress });
      d.html = r.html; d.mtHtml = r.html; d.trState = 'mt'; d.src ??= d.html;
      const { syncTitles } = await import('./project.js'); d.titleManual = false; syncTitles(d);
      loadDoc(); if (t.to.symbol === 'F' || t.to.id === 3) setTimeout(() => S.editor.typoFr?.('doc'), 50);
      toast(`${r.count} bloc(s) traduit(s)${ctx.fallbacks ? ` — ${ctx.fallbacks} à vérifier (balises simplifiées)` : ''}.`, 5000);
    } else {
      const srcRoot = new DOMParser().parseFromString(`<div id="r">${d.src}</div>`, 'text/html').getElementById('r'); const sl = slots(srcRoot)[block]; if (!sl) throw new Error('bloc source introuvable');
      ctx.root = srcRoot; const targets = sl.matches(LEAF) ? [sl] : leafBlocks(sl);
      await translateBlocks(targets, ctx, { signal: abort.signal });
      sl.querySelectorAll('a.b, a[href^="jwpub://p/"]').forEach((a) => relabel(a, ctx));
      const cur = new DOMParser().parseFromString(`<div id="r">${S.editor.getHtml()}</div>`, 'text/html').getElementById('r'); const ts = slots(cur);
      if (ts[block]) ts[block].replaceWith(sl); else (cur.querySelector('.bodyTxt') || cur).append(sl);
      S.editor.replaceHtml(cur.innerHTML, true); toast('Bloc traduit.');
    }
    changed('docs'); emit('doc');
  } catch (e) { console.error(e); toast(e.message === 'annulé' ? 'Traduction annulée.' : 'Traduction impossible : ' + e.message, 6000, e.message === 'annulé' ? '' : 'error'); }
  finally { busy = false; abort = null; bar(); const p = $('#tr-prog'); if (p) p.hidden = true; }
}
/** Traduit tous les documents non encore traduits (ou tous). */
export async function translateAll() {
  const { selectDoc } = await import('./project.js'); const t = trOf(); if (!t || busy) return;
  const todo = S.project.docs.map((d, i) => [d, i]).filter(([d]) => d.trState !== 'ok' && d.trState !== 'mt');
  if (!todo.length) return toast('Tous les documents sont déjà traduits.');
  const r = await dialog(`<h3>Traduire ${todo.length} document(s) ?</h3><p>Les textes sont envoyés au moteur choisi (${settings().engine === 'claude' ? 'Claude' : 'Google Traduction'}). Les documents déjà traduits ne sont pas touchés.</p>`, [['cancel', 'Annuler'], ['ok', 'Traduire', true]]);
  if (r !== 'ok') return;
  const first = S.index;
  for (const [d, i] of todo) { selectDoc(i); await translateCurrent(); if (d.trState !== 'mt') break; }
  selectDoc(first);
}
async function markReviewed() { const d = doc(); if (!d) return; const { flush } = await import('./project.js'); flush(); d.trState = d.trState === 'ok' ? 'mt' : 'ok'; changed('docs'); emit('doc'); bar(); }
async function restoreSource() {
  const d = doc(); if (!d) return; const r = await dialog('<h3>Revenir à la source ?</h3><p>Le texte de ce document redevient identique à la version d’origine.</p>', [['cancel', 'Annuler'], ['ok', 'Restaurer', true, true]]);
  if (r !== 'ok') return; const { loadDoc } = await import('./project.js'); d.html = d.src; d.trState = 'none'; delete d.mtHtml; loadDoc(); changed('docs'); emit('doc');
}

// ------------------------------------------------------------------------------------------------ boîtes de dialogue
export async function settingsDialog() {
  const s = settings();
  const r = await dialog(`<h3>Moteur de traduction</h3>
    <label class="fld"><span>Moteur</span><select id="t_eng"><option value="google" ${s.engine === 'google' ? 'selected' : ''}>Google Traduction (gratuit, sans clé)</option><option value="claude" ${s.engine === 'claude' ? 'selected' : ''}>Claude (votre clé API — meilleur style et terminologie)</option></select></label>
    <div id="t_cl" ${s.engine === 'claude' ? '' : 'hidden'}><label class="fld"><span>Clé API Anthropic</span><input id="t_key" type="password" value="${esc(s.claudeKey)}" placeholder="sk-ant-…" autocomplete="off"></label>
    <label class="fld"><span>Modèle</span><input id="t_mod" value="${esc(s.claudeModel)}"></label></div>
    <p class="hint">La clé reste dans ce navigateur (stockage local) et n’est envoyée qu’à api.anthropic.com. Avec Google Traduction, les textes de la publication sont envoyés à Google ; aucune clé n’est nécessaire. Dans tous les cas, c’est une traduction automatique : relisez chaque paragraphe.</p>`,
  [['cancel', 'Annuler'], ['ok', 'Enregistrer', true]], { onOpen: (d) => $('#t_eng', d).addEventListener('change', (e) => { $('#t_cl', d).hidden = e.target.value !== 'claude'; }) });
  if (r === 'ok') { saveSettings({ ...s, engine: $('#t_eng').value, claudeKey: $('#t_key').value.trim(), claudeModel: $('#t_mod').value.trim() || s.claudeModel }); toast('Réglages de traduction enregistrés.'); return true; }
  return false;
}
/** Boîte « Traduire cette publication » : recherche dans toutes les langues MEPS. */
export async function openTranslateDialog() {
  if (!S.project) return;
  if (trOf()) { return settingsDialog(); }
  const langs = (S.meps?.languages() || []).filter((l) => !l.sign && l.id !== S.project.meta.mepsLanguageIndex);
  if (!langs.length) return toast('La base MEPS n’est pas chargée.', 4000, 'error');
  let pick = null;
  const r = await dialog(`<h3>Traduire « ${esc(S.project.meta.title)} »</h3>
    <p class="hint">Une copie de la publication est créée dans la langue choisie ; la version d’origine reste intacte. Chaque document est ensuite traduit automatiquement, vous n’avez plus qu’à corriger les paragraphes, la source restant affichée à côté.</p>
    <label class="fld"><span>Langue cible (${langs.length} langues MEPS)</span><input id="t_q" placeholder="Rechercher : anglais, English, es, portugais…" autocomplete="off"></label>
    <div class="listbox" id="t_list" style="max-height:230px"></div><div class="hint" id="t_sel">Aucune langue choisie.</div>
    <label class="fld"><span>Moteur</span><select id="t_eng"><option value="google">Google Traduction (gratuit)</option><option value="claude">Claude (clé API)</option></select></label>`,
  [['cancel', 'Annuler'], ['ok', 'Créer la traduction', true]], {
    wide: true, validate: () => (pick != null ? '' : 'Choisissez une langue.'),
    onOpen: (d) => {
      $('#t_eng', d).value = settings().engine;
      const draw = () => {
        const q = norm($('#t_q', d).value); const rows = langs.filter((l) => !q || norm(`${l.english} ${l.vernacular} ${l.symbol} ${l.ietf}`).includes(q)).slice(0, 80);
        $('#t_list', d).innerHTML = rows.map((l) => `<div data-id="${l.id}" class="${pick === l.id ? 'sel' : ''}"><span>${esc(l.vernacular)} <small>— ${esc(l.english)} · ${esc(l.symbol)} · ${esc(l.ietf || '')}</small></span></div>`).join('') || '<div><span>Aucune langue.</span></div>';
      };
      $('#t_q', d).addEventListener('input', draw); draw();
      $('#t_list', d).addEventListener('click', (e) => { const x = e.target.closest('[data-id]'); if (!x) return; pick = +x.dataset.id; $('#t_sel', d).textContent = `Langue cible : ${L(pick).vernacular} (${L(pick).symbol})`; draw(); });
    },
  });
  if (r !== 'ok' || pick == null) return;
  const eng = $('#t_eng')?.value; if (eng) saveSettings({ ...settings(), engine: eng });
  if (eng === 'claude' && !settings().claudeKey && !(await settingsDialog())) return;
  await createTranslation(pick);
}

// ------------------------------------------------------------------------------------------------ volet latéral
export function renderPane() {
  const p = $('#side [data-tab="translate"]'); if (!p) return;
  const t = trOf();
  if (!S.project) { p.innerHTML = ''; return; }
  if (!t) {
    p.innerHTML = `<div class="pane-head"><h3>Traduction</h3></div><div class="pane-body" style="padding:10px"><p class="hint">Crée une copie de cette publication dans une autre langue (toutes les langues MEPS), la traduit automatiquement bloc par bloc et affiche la version d’origine à côté de l’éditeur : il ne reste qu’à corriger.</p>
      <p class="hint">Les balises (gras, italique, notes, images) sont conservées. Les références bibliques reprennent les noms de livres de la langue cible, d’après la base MEPS.</p>
      <button class="btn primary" id="trStart">Traduire cette publication…</button> <button class="btn" id="trSet">Moteur…</button></div>`;
    $('#trStart', p).addEventListener('click', openTranslateDialog); $('#trSet', p).addEventListener('click', settingsDialog); return;
  }
  const rows = S.project.docs.map((d, i) => `<div class="row ${i === S.index ? 'active' : ''}" data-i="${i}"><span class="n">${i + 1}</span><span class="t"><b>${esc(d.title || '(sans titre)')}</b><small>${d.trState === 'ok' ? 'relu' : d.trState === 'mt' ? 'traduit — à relire' : 'à traduire'}</small></span><i class="trdot ${d.trState === 'ok' ? 'ok' : d.trState === 'mt' ? 'mt' : ''}"></i></div>`).join('');
  const n = S.project.docs.filter((d) => d.trState === 'ok').length;
  p.innerHTML = `<div class="pane-head"><h3>Traduction <small style="color:var(--fg-2);font-weight:400">${n}/${S.project.docs.length} relus</small></h3></div>
    <div class="pane-body"><div style="padding:8px 10px"><button class="btn primary" id="trAll">Tout traduire</button> <button class="btn" id="trRef">Références…</button> <button class="btn" id="trSet">Moteur…</button></div>${rows}</div>`;
  $('#trAll', p).addEventListener('click', translateAll); $('#trSet', p).addEventListener('click', settingsDialog);
  $('#trRef', p).addEventListener('click', async () => (await import('./refs.js')).referencesDialog());
  $$('.row', p).forEach((r) => r.addEventListener('click', async () => { const { selectDoc } = await import('./project.js'); selectDoc(+r.dataset.i); }));
}

// ------------------------------------------------------------------------------------------------ page « Traduction » : écran d'accueil
const isAppNow = () => !!(window.jwcDesktop || window.Capacitor?.isNativePlatform?.());
export const isTranslateMode = () => document.body.dataset.mode === 'translate';
/** Importe un .jwpub comme nouveau projet, puis propose directement la langue cible. */
export async function importForTranslation(file) {
  const { importJwpub } = await import('./importer.js'); const { createProject } = await import('./project.js');
  try {
    toast('Lecture de la publication…', 0);
    const r = await importJwpub(file, S.SQL, S.meps);
    if (!r) throw new Error('Fichier non reconnu (attendu : .jwpub).');
    await createProject(r.meta, { docs: r.docs, menu: r.menu, extracts: r.extracts, media: r.media }); emit('meta');
    toast(`« ${r.meta.title} » : ${r.docs.length} document(s).`);
  } catch (e) { console.error(e); toast('Ouverture impossible : ' + e.message, 6000, 'error'); return false; }
  await openTranslateDialog(); return true;
}
async function renderWelcome() {
  const w = $('#welcome'); if (!w) return;
  const t = trOf(); w.hidden = !!t; if (t) return;
  const store = await import('./store.js');
  const list = (await store.listProjects()).filter((p) => p.translation);
  const cur = S.project && !S.project.translation ? S.project : null;
  const done = (p) => `${p.docs.filter((d) => d.trState === 'ok').length}/${p.docs.length} relus`;
  const lang = (id, sym) => S.meps?.language(id)?.vernacular || sym;
  w.innerHTML = `<div class="w-card"><h1>Traduire une publication</h1>
    <p class="w-sub">Ouvrez un fichier .jwpub, choisissez la langue cible : chaque document est traduit automatiquement, puis vous corrigez paragraphe par paragraphe avec la version d’origine à côté. Le fichier traduit se génère en un clic.</p>
    <div class="w-drop" id="w_drop"><b>Déposez un fichier .jwpub ici</b><span>ou cliquez pour le choisir sur votre appareil${isAppNow() ? ' — ou prenez-le directement dans le catalogue ci-dessous : il se télécharge tout seul' : ''}</span></div>
    <div class="w-act"><button class="btn primary" id="w_cat">Choisir dans le catalogue jw.org</button>${cur ? `<button class="btn" id="w_cur">Traduire « ${esc(cur.meta.title.slice(0, 42))} »</button>` : ''}</div>
    ${list.length ? `<h2>Traductions en cours</h2><div class="w-list">${list.map((p) => `<div class="w-item" data-id="${p.id}"><div><b>${esc(p.meta.title)}</b><small>${esc(lang(p.translation.from.id, p.translation.from.symbol))} → ${esc(lang(p.translation.to.id, p.translation.to.symbol))}</small></div><span class="w-pill">${done(p)}</span></div>`).join('')}</div>` : ''}
    <h2>Déroulement</h2><div class="w-steps"><div><b>1. Ouvrir</b>Un .jwpub téléchargé depuis jw.org, ou une publication de votre catalogue.</div><div><b>2. Traduire</b>Traduction automatique bloc par bloc, balises et références bibliques conservées.</div><div><b>3. Relire</b>Source à gauche, texte à corriger à droite, état de relecture par document.</div></div></div>`;
  const pick = async () => { const { pickFile } = await import('./ui.js'); const f = await pickFile('.jwpub'); if (f) importForTranslation(f); };
  const dz = $('#w_drop', w); dz.addEventListener('click', pick);
  dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('over'); }); dz.addEventListener('dragleave', () => dz.classList.remove('over'));
  dz.addEventListener('drop', (e) => { e.preventDefault(); dz.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) importForTranslation(f); });
  $('#w_cat', w).addEventListener('click', async () => { const { openCatalog } = await import('./library.js'); openCatalog(); });
  $('#w_cur', w)?.addEventListener('click', openTranslateDialog);
  $$('.w-item', w).forEach((e) => e.addEventListener('click', async () => { const { openProject } = await import('./project.js'); await openProject(list.find((p) => p.id === e.dataset.id)); emit('meta'); }));
}

// ------------------------------------------------------------------------------------------------ montage
export function initTranslate() {
  if (isTranslateMode()) { on('project', renderWelcome); on('doc', renderWelcome); on('meta', renderWelcome); renderWelcome(); }
  on('project', renderPane); on('doc', renderPane);
  const b = $('#tr-bar'); if (!b) return;
  b.addEventListener('click', (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
    if (a === 'doc') translateCurrent(); else if (a === 'all') translateAll(); else if (a === 'refs') import('./refs.js').then((m) => m.referencesDialog()); else if (a === 'ok') markReviewed(); else if (a === 'restore') restoreSource();
    else if (a === 'set') settingsDialog(); else if (a === 'stop') abort?.abort(); else if (a === 'src') { b.dataset.hideSrc = b.dataset.hideSrc === '1' ? '0' : '1'; bar(); }
  });
  const sc = $('#src-scroll'); const btn = $('#src-btn'); let hov = -1;
  sc.addEventListener('mousemove', (e) => {
    if (e.target === btn) return;
    const sa = $('#src-article'); const all = slots(sa); const t = e.target.closest?.('#src-article > *, .bodyTxt > *'); let k = -1;
    if (t) { let n = t; while (n && !all.includes(n)) n = n.parentElement; k = n ? all.indexOf(n) : -1; }
    if (k < 0 || !all[k]) { btn.hidden = true; return; } hov = k; const r = all[k].getBoundingClientRect(), cr = sc.getBoundingClientRect();
    btn.hidden = false; btn.style.top = Math.max(r.top, cr.top) - cr.top + sc.scrollTop + 2 + 'px'; btn.style.right = '6px';
  });
  sc.addEventListener('mouseleave', (e) => { if (e.relatedTarget !== btn) btn.hidden = true; });
  btn.addEventListener('click', () => { btn.hidden = true; if (hov >= 0) translateCurrent({ block: hov }); });
  // la fenêtre source suit le curseur et le défilement de l'éditeur
  document.addEventListener('selectionchange', syncCaret);
  on('doc', () => { paintSource(); bar(); curSlot = -1; }); on('project', () => { paintSource(); bar(); });
  on('changed', () => { if (trOf()) bar(); });
  window.__tr = { translateHtml, makeCtx, tokenize, translateStrings, createTranslation, translateCurrent, settings };
}
