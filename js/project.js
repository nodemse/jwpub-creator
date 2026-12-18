// Gestion du projet courant : création, ouverture, médias, sélection de document, menu.
import { S, emit, changed, save, uid, doc } from './state.js';
import * as store from './store.js';
import { mimeFor, imageSize, legacyMenu } from './builder.js';
import { documentTemplate } from './templates.js';
import { categoryFor } from './catalog.js';

export const defaultMeta = () => ({
  title: 'Ma publication', shortTitle: 'Ma publication', symbol: 'mpub', year: new Date().getFullYear(), mepsLanguageIndex: 3, languageSymbol: 'F',
  issueTagNumber: 0, issueNumber: 0, variation: '', volumeNumber: 0, publicationType: 'Book', categorySymbol: 'bk', attributes: [], bibleVersion: 'NWTR', mepsBuildNumber: 14563,
  hasChapterNumbers: false, hasSectionNumbers: false,
});

/** Complète un projet (anciennes versions) : menu explicite, bibliothèque d'extraits. */
export function ensureProject(p) {
  p.meta = { ...defaultMeta(), ...p.meta };
  p.extracts ||= [];
  if (!p.menu || !p.menu.length) p.menu = legacyMenu(p.docs, p.meta);
  p.docs.forEach((d) => { d.id ||= uid(); });
  return p;
}

// ------------------------------------------------------------------------------------------------ médias
export function mediaUrl(name) {
  const m = S.media.get(name); if (!m) return name;
  return (m.url ??= URL.createObjectURL(new Blob([m.bytes], { type: m.mime })));
}
export const extOf = (f) => { const e = (f.name.split('.').pop() || 'jpg').toLowerCase(); return ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg'].includes(e) ? (e === 'jpeg' ? 'jpg' : e) : 'jpg'; };
export async function addMedia(name, bytes, props = {}) {
  const old = S.media.get(name); if (old?.url) URL.revokeObjectURL(old.url);
  const sz = imageSize(bytes);
  const m = { name, bytes, mime: mimeFor(name), width: sz?.width || null, height: sz?.height || null, categoryType: 8, label: '', caption: '', creditLine: '', suppressZoom: false, sizeConstraint: '', ...(old ? { label: old.label, caption: old.caption, creditLine: old.creditLine, categoryType: old.categoryType, suppressZoom: old.suppressZoom, sizeConstraint: old.sizeConstraint } : {}), ...props };
  S.media.set(name, m);
  await saveMedia(name); emit('media');
  return m;
}
export async function saveMedia(name) {
  const m = S.media.get(name); if (!m || !S.project) return;
  const { url, ...plain } = m; await store.putMedia(S.project.id, plain);
}
export async function removeMedia(name) {
  const m = S.media.get(name); if (m?.url) URL.revokeObjectURL(m.url);
  S.media.delete(name); await store.deleteMedia(S.project.id, name); emit('media');
}
export function nextImageName(ext) { let n = 1, name; do { name = `${S.project.meta.symbol}_univ_cnt_${n++}.${ext}`; } while (S.media.has(name)); return name; }

/** Redimensionne / recadre une image (canvas) : utile pour les vignettes carrées. */
export async function fitImage(file, w, h, type = 'image/jpeg') {
  const bmp = await createImageBitmap(file);
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  const s = Math.max(w / bmp.width, h / bmp.height), dw = bmp.width * s, dh = bmp.height * s;
  g.drawImage(bmp, (w - dw) / 2, (h - dh) / 2, dw, dh);
  const blob = await new Promise((r) => c.toBlob(r, type, 0.9));
  return new Uint8Array(await blob.arrayBuffer());
}

// ------------------------------------------------------------------------------------------------ document courant
/** Typographie française : espace insécable avant : ; ! ? » et après «. */
export const frTypo = (t) => String(t).replace(/ ([:;!?»])/g, '\u00a0$1').replace(/« /g, '«\u00a0');
const plain = (el) => (el ? el.textContent.replace(/[ \t\r\n]+/g, ' ').trim() : '');
/** Titres gérés comme dans les publications officielles : pour un article d'étude (classe 40), Title = TocTitle = le <h1>,
 *  ContextTitle = la période du bandeau. Les articles « 10 » et « 79 » : Title = le <h1>. Un titre modifié à la main n'est plus écrasé. */
export function syncTitles(d, html = d.html) {
  const k = String(d.kind); if (!['40', '10', '79'].includes(k) || !html) return false;
  const root = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html'); const fr = S.project?.meta.mepsLanguageIndex === 3; const T = (t) => (fr ? frTypo(t) : t);
  let changed = false; const set = (key, v) => { if (v && d[key] !== v) { d[key] = v; changed = true; } };
  const h1 = plain(root.querySelector('h1'));
  if (h1 && !d.titleManual) { const old = d.title; set('title', T(h1)); if (!d.tocManual) set('tocTitle', T(h1)); if (changed && old !== d.title) renameMenu(d, old); }
  if (k === '40') set('contextTitle', T(plain(root.querySelector('.contextTtl'))));
  return changed;
}
function renameMenu(d, old) {
  const walk = (a) => a.forEach((i) => { if (i.docId === d.id && (i.title === old || !i.title)) i.title = d.title; if (i.children) walk(i.children); });
  walk(S.project.menu || []);
}
export function flush() { if (S.project && doc()) { const d = doc(); d.html = S.editor.getHtml(); if (syncTitles(d)) queueMicrotask(() => { emit('docmeta'); emit('menu'); }); } }
export function loadDoc() {
  const d = doc(); if (!d) return;
  S.editor.load({ html: d.html, docClass: d.kind, symbol: S.project.meta.symbol, lang: S.project.meta.languageSymbol, dark: document.body.classList.contains('cc-theme--dark'), mediaUrl });
  S.sel.image = null; S.sel.link = null; emit('selection');
}
export function selectDoc(i) {
  if (i === S.index && S.editor) { flush(); }
  else { flush(); S.index = i; }
  loadDoc(); emit('doc'); changed(null);
}
export function newDoc(kind, title, at = null) {
  const d = { id: uid(), title, kind, type: 0, html: documentTemplate(kind, title, S.project.meta.title) };
  const pos = at == null ? S.project.docs.length : at;
  S.project.docs.splice(pos, 0, d);
  // entrée de menu : à la fin du premier onglet
  if (kind !== '18') { const tab = S.project.menu[S.project.menu.length - 1]; if (tab) (tab.children ||= []).push({ id: uid(), title, docId: d.id }); }
  return pos;
}
export function removeDocAt(i) {
  const d = S.project.docs[i]; S.project.docs.splice(i, 1);
  const prune = (nodes) => { for (let k = nodes.length - 1; k >= 0; k--) { const n = nodes[k]; if (n.docId === d.id) nodes.splice(k, 1); else if (n.children) prune(n.children); } };
  prune(S.project.menu);
  if (S.index >= S.project.docs.length) S.index = S.project.docs.length - 1; else if (i < S.index) S.index--;
}
export function docTitle(id) { return S.project.docs.find((d) => d.id === id)?.title || '(document supprimé)'; }

// ------------------------------------------------------------------------------------------------ projets
export async function openProject(p, mediaList) {
  if (S.project) { flush(); await save(); }
  for (const m of S.media.values()) if (m.url) URL.revokeObjectURL(m.url);
  S.media.clear(); ensureProject(p); S.project = p; S.index = 0;
  for (const m of mediaList ?? await store.loadMedia(p.id)) S.media.set(m.name, { ...m });
  localStorage.setItem('jwc.last', p.id);
  loadDoc(); emit('project'); emit('doc'); emit('media');
}
export async function createProject(meta, over = {}) {
  const id = uid(); meta = { ...defaultMeta(), ...meta };
  const docs = over.docs ?? [
    { id: uid(), title: 'Couverture', kind: '39', type: 0, html: documentTemplate('39', '', meta.title) },
    { id: uid(), title: 'Page de titre', kind: '18', type: 0, html: documentTemplate('18', '', meta.title) },
    { id: uid(), title: 'Premier article', kind: '11', type: 0, html: documentTemplate('11', 'Premier article', meta.title) },
  ];
  const menu = over.menu ?? [{ id: uid(), title: meta.title, children: [{ id: uid(), title: 'Couverture', docId: docs[0].id }, { id: uid(), title: 'Premier article', docId: docs[2].id }] }];
  const p = { id, meta, docs, menu, extracts: over.extracts ?? [], updated: Date.now() };
  await store.putProject(p);
  for (const m of over.media ?? []) await store.putMedia(id, m);
  await openProject(p, over.media);
  return p;
}
export { categoryFor };

// ------------------------------------------------------------------------------------------------ vignette de menu et téléchargement d'images
/** Télécharge une image de la publication (fichier tel quel). `fileName` facultatif. */
export function downloadMedia(name, fileName) {
  const m = S.media.get(name); if (!m) return false;
  const a = document.createElement('a'); const url = URL.createObjectURL(new Blob([m.bytes], { type: m.mime }));
  a.href = url; a.download = fileName || (m.name.startsWith('thumb_') ? 'vignette.jpg' : m.name); document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000); return true;
}
/** Vignette carrée (600×600) affichée dans le menu de la publication pour ce document. */
export async function setDocThumb(d, file) {
  const name = `thumb_${d.id}.jpg`;
  await addMedia(name, await fitImage(file, 600, 600), { categoryType: 9, label: d.title || '' });
  d.thumb = name; changed('docmeta'); emit('docmeta'); emit('media');
}
export async function clearDocThumb(d) {
  if (d.thumb) await removeMedia(d.thumb);
  d.thumb = null; changed('docmeta'); emit('docmeta'); emit('media');
}

/** Images de la publication : vignette carrée (120, 270 et 600 px, comme les publications officielles) et image rectangulaire 1200 × 600 (`lsr`). */
export const pubSquareName = (m, n) => `${m.symbol}_univ_sqr-${n}x${n}.jpg`;
export const pubWideName = (m) => `${m.symbol}_univ_lsr-1200x600.jpg`;
export async function setPubSquare(m, file) {
  for (const n of [120, 270, 600]) await addMedia(pubSquareName(m, n), await fitImage(file, n, n), { categoryType: 9, label: m.title });
  changed('meta'); emit('media');
}
export async function setPubWide(m, file) { await addMedia(pubWideName(m), await fitImage(file, 1200, 600), { categoryType: 8, label: m.title }); changed('meta'); emit('media'); }
export async function clearPubImages(m, which) {
  const names = which === 'sqr' ? [120, 270, 600].map((n) => pubSquareName(m, n)) : [pubWideName(m)];
  for (const n of names) if (S.media.has(n)) await removeMedia(n);
  changed('meta'); emit('media');
}
