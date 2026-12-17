// Insertion d'un cantique : on choisit le numéro, le titre se remplit tout seul, et (si le recueil « sjj » est ouvert dans
// l'app) le cantique devient un vrai extrait cliquable, comme dans les publications officielles.
import { S, esc } from './state.js';
import { $, dialog, toast, pickFile } from './ui.js';
import * as store from './store.js';
import { SONGS_F } from './songs_F.js';
import { readPub, openPubFile, wholeExtract } from './extractor.js';

const clean = (t) => String(t || '').replace(/^«\s*|\s*»$/g, '').replace(/\u00a0/g, ' ').trim();
let cache = null; // { key, pub }

/** Recueil de cantiques (sjj) déjà ouvert dans l'app, dans la langue de la publication. */
async function findSjj() {
  const lang = S.project.meta.mepsLanguageIndex;
  const rec = (await store.listPubs()).find((r) => r.meta.symbol === 'sjj' && r.meta.langIndex === lang) || (await store.listPubs()).find((r) => r.meta.symbol === 'sjj');
  if (!rec) return null;
  if (cache?.key === rec.key) return cache.pub;
  const pub = await readPub(rec.bytes, S.SQL); cache = { key: rec.key, pub }; return pub;
}
const numOf = (d) => { const m = /(\d+)/.exec(d.context || ''); return m ? +m[1] : null; };

/** Titre d'un cantique (numéro) : depuis le recueil ouvert, sinon depuis la liste française intégrée. */
function titleOf(pub, n) {
  if (pub) { const d = pub.docs.find((x) => String(x.cls) === '31' && numOf(x) === n); if (d) return { title: clean(d.title), doc: d }; }
  if (S.project.meta.mepsLanguageIndex === 3) { const s = SONGS_F.find((x) => x[0] === n); if (s) return { title: s[2], doc: null }; }
  return null;
}
export const songHtml = (n, title, xtId) => `<div class="du-color--textSubdued du-margin-vertical--8"><p class="pubRefs">${xtId ? `<a class="xt" data-jw-xt="${xtId}"><strong>CANTIQUE ${n}</strong></a>` : `<strong>CANTIQUE ${n}</strong>`} ${esc(title)}</p></div>`;

/** Boîte de dialogue « Cantique » ; insère (ou remplace le cantique sous le curseur). */
export async function pickSong() {
  S.editor.saveSelection?.(); // position du curseur avant d'ouvrir la boîte
  let pub = await findSjj();
  const body = () => `<h3>Insérer un cantique</h3>
    <label>Numéro du cantique<input id="sg_n" type="number" min="1" max="${SONGS_F.length}" value="" style="width:100%;height:36px;border:1px solid var(--line);border-radius:8px;padding:0 10px;background:var(--bg);color:var(--fg)"></label>
    <div id="sg_t" style="margin:10px 0;min-height:22px;font-weight:600"></div>
    <label class="chk"><input type="checkbox" id="sg_x" checked> Lien vers le cantique (extrait du recueil)</label>
    <div class="hint" id="sg_h"></div>
    <button type="button" id="sg_open" class="ghost" style="margin-top:6px">Ouvrir le recueil de cantiques (sjj .jwpub)…</button>`;
  let chosen = null;
  const r = await dialog(body(), [['cancel', 'Annuler'], ['ok', 'Insérer', true]], {
    validate: () => (!chosen ? 'Entrez un numéro de cantique connu.' : ''),
    onOpen: () => {
      const hint = () => { $('#sg_h').textContent = pub ? 'Recueil de cantiques détecté : le lien sera créé.' : 'Sans le recueil (fichier sjj_F.jwpub), le titre est inséré en texte, sans lien. Ouvrez-le pour créer l’extrait.'; $('#sg_x').disabled = !pub; if (!pub) $('#sg_x').checked = false; };
      const upd = () => { const n = +$('#sg_n').value; chosen = n ? titleOf(pub, n) : null; if (chosen) chosen.n = n; $('#sg_t').textContent = chosen ? `CANTIQUE ${n} — ${chosen.title}` : (n ? 'Cantique inconnu.' : ''); };
      hint(); $('#sg_n').addEventListener('input', upd); $('#sg_n').focus();
      $('#sg_open').addEventListener('click', async () => { const f = await pickFile('.jwpub'); if (!f) return; try { const p = await openPubFile(f); if (p.meta.symbol !== 'sjj') return toast('Ce fichier n’est pas le recueil de cantiques (sjj).'); pub = p; cache = null; hint(); upd(); toast('Recueil de cantiques ouvert.'); } catch (e) { toast(e.message); } });
    },
  });
  if (r !== 'ok' || !chosen) return;
  let xt = null;
  if (pub && $('#sg_x')?.checked !== false) { const d = chosen.doc || pub.docs.find((x) => String(x.cls) === '31' && numOf(x) === chosen.n); if (d) xt = wholeExtract(pub, d).id; }
  S.editor.restoreSelection?.();
  S.editor.insertHtmlReplacing(songHtml(chosen.n, chosen.title, xt), (el) => /^CANTIQUE/i.test((el.textContent || '').trim()) && !!el.querySelector('.pubRefs'));
  toast(xt ? `Cantique ${chosen.n} inséré avec son extrait.` : `Cantique ${chosen.n} inséré.`);
}
