// Accès aux données publiques de jw.org (sans identifiant) : catalogue local par langue, liens de téléchargement, vidéos.
// - catalogue : fichiers catalog/<langue>.json.gz générés par tools/build_catalog.py depuis le catalogue officiel (app.jw-cdn.org)
// - liens de fichiers : https://b.jw-cdn.org/apis/pub-media/GETPUBMEDIALINKS (accessible depuis le navigateur)
// - vidéos : https://b.jw-cdn.org/apis/mediator/v1 (accessible depuis le navigateur)
// Les fichiers eux-mêmes (cfp2.jw-cdn.org) ne peuvent pas être lus par le navigateur : on les télécharge avec un lien normal.
const PM = 'https://b.jw-cdn.org/apis/pub-media/GETPUBMEDIALINKS';
const MED = 'https://b.jw-cdn.org/apis/mediator/v1';

export const PUB_TYPES = { 1: 'Bibles', 2: 'Livres', 4: 'Brochures', 6: 'Guides', 7: 'Ministère du Royaume', 10: 'Tracts et invitations', 13: 'Réveillez-vous !', 14: 'La Tour de Garde', 17: 'Instructions', 22: 'Autres', 30: 'Cahiers Vie et ministère', 31: 'Assemblées' };

let indexP, cache = new Map();
export const catalogIndex = () => (indexP ??= fetch('catalog/index.json').then((r) => { if (!r.ok) throw new Error('catalogue introuvable'); return r.json(); }));
/** Publications d'une langue : [{key, issue, title, issueTitle, year, type, symbol}] */
export async function loadCatalog(langId) {
  if (cache.has(langId)) return cache.get(langId);
  // Android (Capacitor) décompresse les .gz à l'empaquetage et retire l'extension : on essaie aussi le .json brut.
  let r = await fetch(`catalog/${langId}.json.gz`); if (!r.ok) r = await fetch(`catalog/${langId}.json`); if (!r.ok) throw new Error(`Pas de catalogue pour cette langue (${langId}).`);
  let b = new Uint8Array(await r.arrayBuffer()); if (b[0] === 0x1f && b[1] === 0x8b) b = fflate.gunzipSync(b);
  const rows = JSON.parse(new TextDecoder().decode(b));
  const list = rows.map(([key, issue, title, issueTitle, year, type, symbol]) => ({ key, issue, title, issueTitle, year, type, symbol }));
  cache.set(langId, list); return list;
}
/** « 20261000 » -> « 202610 » (format attendu par l'API) ; 0 -> aucun. */
export const issueParam = (n) => (Number(n) ? String(n).slice(0, Number(n) % 100 === 0 ? 6 : 8) : '');

async function getJson(url) { const r = await fetch(url); if (!r.ok) throw new Error(`jw.org : erreur ${r.status}`); return r.json(); }
/** Fichiers téléchargeables d'une publication. format : JWPUB | PDF | EPUB | MP3 | MP4 … */
export async function pubFiles({ key, issue, lang, format, booknum, track }) {
  const q = new URLSearchParams({ output: 'json', pub: key, langwritten: lang, fileformat: format });
  if (issue) q.set('issue', issueParam(issue)); if (booknum) q.set('booknum', booknum); if (track) q.set('track', track);
  const r = await fetch(`${PM}?${q}`); if (r.status === 404) return { files: [], name: '' };
  if (!r.ok) throw new Error(`jw.org : erreur ${r.status}`);
  const d = await r.json(); const out = [];
  for (const [l, fm] of Object.entries(d.files || {})) for (const [f, list] of Object.entries(fm)) for (const it of list) out.push({ lang: l, format: f, title: it.title, url: it.file.url, size: it.filesize, label: it.label, duration: it.duration, track: it.track, thumb: it.trackImage?.url || '', markers: it.markers || null });
  return { files: out, name: d.pubName, parent: d.parentPubName, date: d.formattedDate, image: d.pubImage?.url || '' };
}

// ------------------------------------------------------------------------------------------------ vidéos (médiathèque)
export const videoCategories = (lang, key = 'VideoOnDemand') => getJson(`${MED}/categories/${lang}/${key}?detailed=1&clientType=www`).then((d) => d.category);
export const mediaItem = (lang, naturalKey) => getJson(`${MED}/media-items/${lang}/${naturalKey}?clientType=www`).then((d) => d.media?.[0]);
export function bestThumb(images) {
  if (!images) return ''; for (const k of ['wss', 'wsr', 'lss', 'lsr', 'pnr', 'sqr', 'sqs']) { const v = images[k]; if (v) return v.md || v.lg || v.sm || v.xs || ''; } return '';
}
/** Fichiers d'un média de la médiathèque, du plus petit au plus grand. */
export const videoFiles = (m) => (m.files || []).filter((f) => f.mimetype === 'video/mp4' || f.mimetype === 'audio/mpeg').sort((a, b) => a.filesize - b.filesize);
export const fmtSize = (n) => (n > 1e9 ? (n / 1e9).toFixed(1) + ' Go' : n > 1e6 ? (n / 1e6).toFixed(1) + ' Mo' : Math.round((n || 0) / 1e3) + ' Ko');
export const fmtDur = (s) => { s = Math.round(s || 0); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
/** Lien vers un fichier (téléchargement normal du navigateur). */
export function openDownload(url) { if (window.Capacitor?.isNativePlatform?.()) { window.open(url, '_system'); return; } const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; a.download = ''; document.body.append(a); a.click(); a.remove(); }
