// Insertion d'un cantique : numéro → titre automatique → lien (extrait) vers le cantique, comme dans les publications officielles.
// Aucun téléchargement n'est nécessaire : le titre et l'identifiant du cantique sont intégrés (français). Si le recueil « sjj »
// a été ouvert dans l'app, l'extrait contient en plus le texte complet du cantique.
import { isApp } from './net.js';
import { S, esc, changed, emit } from './state.js';
import { $, dialog, toast, pickFile } from './ui.js';
import * as api from './jwapi.js';
import { openPubFile } from './extractor.js';
import * as store from './store.js';
import { SONGS_F, SJJ_META } from './songs_F.js';
import { readPub, wholeExtract } from './extractor.js';
import { addExtract } from './links.js';

const clean = (t) => String(t || '').replace(/^«\s*|\s*»$/g, '').replace(/\u00a0/g, ' ').trim();
let cache = null;

/** Recueil de cantiques (sjj) éventuellement déjà ouvert dans l'app. */
async function findSjj() {
  try {
    const lang = S.project.meta.mepsLanguageIndex; const all = await store.listPubs();
    const rec = all.find((r) => r.meta.symbol === 'sjj' && r.meta.langIndex === lang) || all.find((r) => r.meta.symbol === 'sjj');
    if (!rec) return null; if (cache?.key === rec.key) return cache.pub;
    const pub = await readPub(rec.bytes, S.SQL); cache = { key: rec.key, pub }; return pub;
  } catch { return null; }
}
const numOf = (d) => { const m = /(\d+)/.exec(d.context || ''); return m ? +m[1] : null; };

function lookup(pub, n) {
  if (pub) { const d = pub.docs.find((x) => String(x.cls) === '31' && numOf(x) === n); if (d) return { title: clean(d.title), mepsId: d.mepsId, doc: d }; }
  if (S.project.meta.mepsLanguageIndex === 3) { const s = SONGS_F.find((x) => x[0] === n); if (s) return { title: s[2], mepsId: s[1], doc: null }; }
  return null;
}

/** Complète avec le texte complet les extraits de cantiques créés sans le recueil. */
export function upgradeSongExtracts(pub) {
  let n = 0;
  for (const x of S.project.extracts.filter((y) => y.minimal && y.refSymbol === 'sjj')) { const d = pub.docs.find((z) => String(z.mepsId) === String(x.refDocId)); if (d) { wholeExtract(pub, d); n++; } }
  return n;
}

/** Extrait du cantique (réutilisé s'il existe déjà). */
export function songExtract(n, title, mepsId, pub = null, doc = null) {
  if (pub && doc) return wholeExtract(pub, doc);
  const old = S.project.extracts.find((x) => x.kind === 'pub' && x.refSymbol === 'sjj' && String(x.refDocId) === String(mepsId));
  if (old) return old;
  const M = SJJ_META;
  return addExtract({ kind: 'pub', location: `sjj cant. ${n}`, title, refSymbol: 'sjj', refYear: M.year, refLang: S.project.meta.mepsLanguageIndex, refTitle: M.refTitle, refShortTitle: M.shortTitle, refDocId: mepsId, refClass: 31, refBegin: '', refEnd: '', refType: M.type, refPublicationType: M.pubType, refCategory: M.cat,
    minimal: true, contentHtml: `<header>\n<p class="contextTtl"><strong>CANTIQUE ${n}</strong></p>\n<h1><strong>${esc(title)}</strong></h1>\n</header>` });
}

export const songHtml = (n, title, xtId) => `<div class="du-color--textSubdued du-margin-vertical--8"><p class="pubRefs">${xtId ? `<a class="xt" data-jw-xt="${xtId}"><strong>CANTIQUE ${n}</strong></a>` : `<strong>CANTIQUE ${n}</strong>`} ${esc(title)}</p></div>`;
const mwbLink = (n, xtId) => (xtId ? `<a class="xt" data-jw-xt="${xtId}"><strong>Cantique ${n}</strong></a>` : `<strong>Cantique ${n}</strong>`);

/** Boîte « Cantique » : on tape le numéro, le titre arrive tout seul. */
export async function pickSong() {
  S.editor.saveSelection?.();
  let pub = await findSjj();
  if (pub) upgradeSongExtracts(pub);
  let chosen = null;
  const r = await dialog(`<h3>Insérer un cantique</h3>
    <label class="fld"><span>Numéro du cantique</span><input id="sg_n" type="number" min="1" max="${SONGS_F.length}" style="width:100%;height:36px;border:1px solid var(--line);border-radius:8px;padding:0 10px;background:var(--bg);color:var(--fg)"></label>
    <label class="fld"><span>Titre</span><input id="sg_t" style="width:100%;height:36px;border:1px solid var(--line);border-radius:8px;padding:0 10px;background:var(--bg);color:var(--fg)" placeholder="rempli automatiquement"></label>
    <div class="hint" id="sg_h"></div>
    <div class="hint" id="sg_s"></div>
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px"><button type="button" class="btn" id="sg_dl">Télécharger le recueil (sjj)</button><button type="button" class="btn" id="sg_imp">Importer le fichier .jwpub…</button></div>`, [['cancel', 'Annuler'], ['ok', 'Insérer', true]], {
    validate: () => (!(+$('#sg_n').value) || !$('#sg_t').value.trim() ? 'Entrez le numéro (et le titre si le cantique est inconnu).' : ''),
    onOpen: () => {
      $('#sg_n').focus();
      const st = () => { $('#sg_s').textContent = pub ? 'Recueil de cantiques importé : les extraits contiendront le texte complet.' : 'Recueil de cantiques non importé : les extraits ne contiennent que le titre. Téléchargez le recueil puis importez-le pour avoir le texte.'; }; st();
      const autoSjj = async () => { try { const r = await api.pubFiles({ key: 'sjj', lang: S.project.meta.languageSymbol || 'F', format: 'JWPUB' }); const f = r.files[0]; if (!f) return toast('Recueil introuvable pour cette langue.'); const { downloadToLibrary } = await import('./library.js'); const p = await downloadToLibrary(f.url, 'le recueil de cantiques'); if (!p) return; pub = p; cache = null; const n = upgradeSongExtracts(p); st(); toast(`Recueil téléchargé${n ? ` — ${n} extrait(s) complété(s)` : ''}.`); } catch (e) { toast(e.message); } };
      if (isApp()) { $('#sg_imp').hidden = true; $('#sg_dl').textContent = 'Télécharger le recueil (sjj)'; if (!pub) autoSjj(); }
      $('#sg_dl').addEventListener('click', () => autoSjj());
      $('#sg_imp').addEventListener('click', async () => { const f = await pickFile('.jwpub'); if (!f) return; try { const p = await openPubFile(f); if (p.meta.symbol !== 'sjj') return toast('Ce fichier n’est pas le recueil de cantiques (sjj).'); pub = p; cache = null; const n = upgradeSongExtracts(p); st(); toast(`Recueil importé${n ? ` — ${n} extrait(s) complété(s)` : ''}.`); } catch (e) { toast(e.message); } });
      $('#sg_n').addEventListener('input', () => { const n = +$('#sg_n').value; chosen = n ? lookup(pub, n) : null; $('#sg_t').value = chosen ? chosen.title : ''; $('#sg_h').textContent = !n ? '' : chosen ? 'Le cantique sera relié à son extrait.' : 'Cantique inconnu : le titre sera inséré sans lien.'; });
    },
  });
  if (r !== 'ok') return;
  const n = +$('#sg_n').value || 0, title = $('#sg_t').value.trim() || chosen?.title || '';
  const info = chosen || lookup(pub, n); let xt = null;
  if (info) xt = songExtract(n, title, info.mepsId, pub, info.doc).id;
  placeSong(n, title, xt);
  toast(xt ? `Cantique ${n} inséré avec son lien.` : `Cantique ${n} inséré.`);
}

/** Cantique « en ligne » des cahiers (« Cantique 83 et prière | … ») : on ne remplace que le début de la ligne ; sinon bloc de la Tour de Garde. */
function placeSong(n, title, xt) {
  S.editor.restoreSelection?.();
  const art = document.querySelector('#ed-article'); const sel = getSelection(); let el = sel.rangeCount ? sel.anchorNode : null; if (el && el.nodeType === 3) el = el.parentElement;
  const p = el && art.contains(el) ? el.closest('p') : null;
  if (p && !p.classList.contains('pubRefs') && /^\s*cantique\s*\d*/i.test(p.textContent) && p.closest('.bodyTxt')) {
    const first = p.firstElementChild; const tpl = document.createElement('template'); tpl.innerHTML = mwbLink(n, xt);
    if (first && (first.matches('a.xt') || first.tagName === 'STRONG')) first.replaceWith(tpl.content); else p.prepend(tpl.content);
    art.dispatchEvent(new Event('input', { bubbles: true })); return;
  }
  const mwb = S.project.meta.publicationType === 'Meeting Workbook';
  if (mwb) { S.editor.insertHtml(`<p>${mwbLink(n, xt)}</p>`); return; }
  S.editor.insertHtmlReplacing(songHtml(n, title, xt), (e) => /^CANTIQUE/i.test((e.textContent || '').trim()) && !!e.querySelector('.pubRefs'));
}
