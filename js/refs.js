// Références d'une traduction : les extraits de publications et de Bible sont repris dans la langue cible, à partir des
// publications officielles de cette langue (déposées dans la bibliothèque). À défaut, le texte est traduit automatiquement
// et l'extrait est signalé « à remplacer ».
import { S, esc, changed, emit } from './state.js';
import { $, $$, dialog, toast } from './ui.js';
import * as store from './store.js';
import { loadStoredPub, openPubFile, buildPassage } from './extractor.js';

const plain = (h) => (h || '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
const norm = (s) => String(s || '').toLowerCase().replace(/[\s\u00a0\u202f]+/g, ' ').trim();
const trOf = () => S.project?.translation || null;

/** Publications de la bibliothèque dans la langue cible : [{key, meta}] */
export async function libraryFor(langId) { return (await store.listPubs()).filter((r) => r.meta?.langIndex === langId); }

/** Ce qui existe déjà pour chaque extrait : 'ok' (publication officielle trouvée) ou 'missing'. */
export async function referenceStatus() {
  const t = trOf(); if (!t) return [];
  const lib = await libraryFor(t.to.id); const cache = new Map();
  const load = async (rec) => { if (!cache.has(rec.key)) cache.set(rec.key, await loadStoredPub(rec.key)); return cache.get(rec.key); };
  const out = [];
  for (const x of S.project.extracts || []) {
    let found = null;
    if (x.kind === 'bible') {
      for (const rec of lib.filter((r) => /^nwt/i.test(r.meta.symbol))) { const p = await load(rec); if (p?.bible) { found = { rec, pub: p }; break; } }
    } else {
      const bySym = lib.filter((r) => norm(r.meta.symbol) === norm(x.refSymbol)).sort((a, b) => Math.abs(a.meta.year - x.refYear) - Math.abs(b.meta.year - x.refYear));
      for (const rec of [...bySym, ...lib.filter((r) => !bySym.includes(r))]) { const p = await load(rec); const d = p?.docs.find((y) => y.mepsId === x.refDocId); if (d) { found = { rec, pub: p, doc: d }; break; } }
    }
    out.push({ x, found });
  }
  return out;
}

/** Télécharge dans la langue cible les publications dont les extraits ont besoin (Bible d'étude, cantiques, livres…).
 *  Ne traite que les publications sans numéro (pas les périodiques). Renvoie {fetched, failed:[symboles]}. */
export async function autoFetchReferences() {
  const t = trOf(); if (!t) return { fetched: 0, failed: [] };
  const api = await import('./jwapi.js'); const { downloadToLibrary } = await import('./library.js');
  const langSym = S.meps?.language(t.to.id)?.symbol || t.to.symbol; const cat = await api.loadCatalog(t.to.id);
  const wanted = new Set(); for (const { x, found } of await referenceStatus()) if (!found) wanted.add(x.kind === 'bible' ? 'nwtsty' : String(x.refSymbol || '').toLowerCase());
  let fetched = 0; const failed = [];
  for (const sym of wanted) {
    const p = cat.find((c) => c.key.toLowerCase() === sym && !c.issue); if (!p) { failed.push(sym); continue; }
    const f = (await api.pubFiles({ key: p.key, issue: 0, lang: langSym, format: 'JWPUB' }).catch(() => ({ files: [] }))).files[0];
    if (!f) { failed.push(sym); continue; }
    (await downloadToLibrary(f.url, p.title)) ? fetched++ : failed.push(sym);
  }
  return { fetched, failed };
}

/** Remplace les extraits par leur version dans la langue cible. `mt` = fonction de traduction automatique d'un HTML (repli). */
export async function localizeReferences({ mt } = {}) {
  const t = trOf(); if (!t) return { ok: 0, auto: 0 };
  const rv = S.meps?.resolveVerse?.('NWTR'); const toId = t.to.id;
  const books = S.meps?.bibleBooks?.(toId, 'NWTR') || { books: [], cv: ':', range: '-' };
  const status = await referenceStatus(); let ok = 0, auto = 0;
  for (const { x, found } of status) {
    x.src ??= { location: x.location, title: x.title, contentHtml: x.contentHtml, refLang: x.refLang, refSymbol: x.refSymbol, refTitle: x.refTitle, refYear: x.refYear };
    x.srcLocation ??= x.location;
    if (x.kind === 'bible') {
      const bk = books.books.find(([n]) => n === +x.book); const name = bk ? bk[1][0] : x.title;
      const n = Math.max(1, (x.src.contentHtml?.match(/<p\b/g) || []).length || 1); const v1 = +x.verse || 1, v2 = v1 + n - 1;
      const sym = found?.rec.meta.symbol || x.refSymbol;
      x.location = `${sym} ${name} ${x.chapter}${books.cv}${v1}${n > 1 ? books.range + v2 : ''}`; x.title = name; x.refLang = toId; x.refSymbol = sym;
      if (found && rv) {
        const lines = [];
        for (let v = v1; v <= v2; v++) { const id = rv(+x.book, +x.chapter, v, +x.chapter, v)?.first; const rec = found.pub.bible.verses.get(id); if (rec) lines.push(plain(rec.html)); }
        if (lines.length) {
          x.refTitle = found.pub.meta.refTitle || found.pub.meta.title; x.refYear = found.pub.meta.year;
          x.contentHtml = lines.map((s, i) => `<p id="p${i + 1}" data-pid="${i + 1}" class="sb">${x.numberVerses !== false ? `<strong><sup>${v1 + i}</sup></strong> ` : ''}${s.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</p>`).join('\n');
          x.contentText = lines.join('\n\n'); x.auto = false; ok++; continue;
        }
      }
      if (mt && x.contentHtml) { x.contentHtml = await mt(x.src.contentHtml); x.contentText = plain(x.contentHtml); x.auto = true; auto++; }
    } else {
      x.refLang = toId;
      if (found?.doc) {
        const m = found.pub.meta; const root = document.createElement('div'); root.innerHTML = found.doc.html;
        const lo = +x.refBegin || null, hi = +x.refEnd || lo;
        const picked = lo ? [...root.querySelectorAll('[data-pid]')].filter((p) => { const k = +p.getAttribute('data-pid'); return k >= lo && k <= hi; }) : [];
        const ps = buildPassage(root, picked, lo || '', hi || '', m, found.doc);
        Object.assign(x, { refSymbol: m.symbol, refYear: m.year, refTitle: m.refTitle || m.title, refShortTitle: m.shortTitle, title: found.doc.title || x.title, location: ps.loc, contentHtml: ps.html, contentText: plain(ps.html).replace(/\s+/g, ' '), auto: false });
        ok++;
      } else if (mt && x.contentHtml) {
        x.contentHtml = await mt(x.src.contentHtml); x.contentText = plain(x.contentHtml); x.auto = true; auto++;
      }
    }
  }
  changed('extracts'); emit('extracts'); return { ok, auto };
}

/** Boîte « Références et extraits » : état par extrait, dépôt des publications de la langue cible, mise à jour. */
export async function referencesDialog({ auto = false } = {}) {
  const t = trOf(); if (!t) return toast('Ouvrez d’abord une traduction.', 3000, 'error');
  if (auto) { try { const r = await autoFetchReferences(); if (r.fetched) toast(`${r.fetched} publication(s) téléchargée(s) dans la langue cible.`, 4000); } catch (e) { console.warn(e); } }
  const to = S.meps?.language(t.to.id)?.vernacular || t.to.symbol;
  const render = async (d) => {
    const st = await referenceStatus(); const lib = await libraryFor(t.to.id);
    $('#r_body', d).innerHTML = `<p class="hint">Les extraits (versets, cantiques, passages d’autres publications) doivent venir des publications officielles en <b>${esc(to)}</b>. Déposez-les ci-dessous ; sans elles, le texte est traduit automatiquement et signalé « à remplacer ».</p>
      <div class="w-drop" id="r_drop" style="border:1.5px dashed var(--line);border-radius:8px;padding:16px;text-align:center;cursor:pointer;margin:8px 0"><b>Déposer des .jwpub en ${esc(to)}</b> <span style="color:var(--fg-2)">— Bible d’étude (nwtsty), recueil de cantiques, publications citées…</span></div>
      <div class="hint">Bibliothèque en ${esc(to)} : ${lib.length ? lib.map((r) => esc(r.meta.symbol)).join(', ') : 'vide'}.</div>
      <div class="listbox" style="max-height:34vh;margin-top:8px">${st.length ? st.map(({ x, found }) => `<div style="cursor:default"><span>${esc(x.location)}<small style="display:block;color:var(--fg-2)">${x.kind === 'bible' ? 'Verset(s)' : 'Publication'} · ${esc(x.title || '')}</small></span><span style="color:${found ? 'var(--ok)' : x.auto ? '#c98a1b' : 'var(--fg-2)'}">${found ? 'officiel disponible' : x.auto ? 'traduit (à remplacer)' : 'publication manquante'}</span></div>`).join('') : '<div style="cursor:default"><span>Aucun extrait dans cette publication.</span></div>'}</div>`;
    const dz = $('#r_drop', d); const add = async (files) => { for (const f of files) { try { await openPubFile(f); } catch (e) { toast(`${f.name} : ${e.message}`, 5000, 'error'); } } render(d); };
    dz.addEventListener('click', async () => { const { pickFile } = await import('./ui.js'); const fs = await pickFile('.jwpub', true); if (fs?.length) add([...fs]); });
    dz.addEventListener('dragover', (e) => e.preventDefault()); dz.addEventListener('drop', (e) => { e.preventDefault(); add([...e.dataTransfer.files].filter((f) => /\.jwpub$/i.test(f.name))); });
  };
  const r = dialog(`<h3>Références et extraits</h3><div id="r_body"></div>`, [['auto', 'Télécharger les publications manquantes'], ['cat', 'Catalogue en ' + to], ['cancel', 'Fermer'], ['ok', 'Mettre à jour les extraits', true]], { wide: true, onOpen: render });
  const id = await r;
  if (id === 'auto') { toast('Téléchargement des publications…', 0); try { const r = await autoFetchReferences(); toast(r.fetched ? `${r.fetched} téléchargée(s)${r.failed.length ? ', introuvables : ' + r.failed.join(', ') : ''}.` : (r.failed.length ? 'Introuvables : ' + r.failed.join(', ') : 'Rien à télécharger.'), 6000); } catch (e) { toast('Téléchargement impossible : ' + e.message, 6000, 'error'); } return referencesDialog(); }
  if (id === 'cat') { const { openCatalog } = await import('./library.js'); await openCatalog(); return referencesDialog(); }
  if (id !== 'ok') return;
  const { translateHtml, makeCtx } = await import('./translate.js'); const ctx = makeCtx(t.from.id, t.to.id);
  toast('Mise à jour des extraits…', 0);
  try {
    const res = await localizeReferences({ mt: async (h) => (await translateHtml(h, ctx)).html });
    toast(`${res.ok} extrait(s) repris des publications officielles${res.auto ? `, ${res.auto} traduit(s) automatiquement (à remplacer)` : ''}.`, 6000);
    const { loadDoc } = await import('./project.js'); loadDoc();
  } catch (e) { console.error(e); toast('Mise à jour impossible : ' + e.message, 6000, 'error'); }
}
