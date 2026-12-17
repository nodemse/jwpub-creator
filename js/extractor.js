// Lecture d'une publication .jwpub téléchargée : choisir un passage (paragraphes ou versets) pour en faire un extrait,
// une citation dans le document, ou un nouveau document.
import { S, esc, uid, changed, emit } from './state.js';
import { $, $$, dialog, dockPanel, toast } from './ui.js';
import * as store from './store.js';
import { derivePubKey, decryptContent } from './crypto.js';
import { editExtract, addExtract } from './links.js';

const utf8 = new TextDecoder();
const objs = (db, sql, p = []) => { const st = db.prepare(sql); const out = []; st.bind(p); while (st.step()) out.push(st.getAsObject()); st.free(); return out; };

/** Ouvre le .jwpub (octets) : métadonnées + documents (HTML déchiffré). */
export async function readPub(bytes, SQL) {
  const top = fflate.unzipSync(bytes);
  if (!top['manifest.json'] || !top['contents']) throw new Error('Ce fichier n’est pas un .jwpub.');
  const inner = fflate.unzipSync(top['contents']); const dbName = Object.keys(inner).find((n) => n.endsWith('.db'));
  if (!dbName) throw new Error('Base de données absente.');
  const db = new SQL.Database(inner[dbName]);
  try {
    const P = objs(db, 'SELECT * FROM Publication')[0];
    const meta = { symbol: P.Symbol, year: P.Year, issueTag: Number(P.IssueTagNumber) || 0, langIndex: P.MepsLanguageIndex, title: P.Title, shortTitle: P.ShortTitle || P.Title, refTitle: P.ReferenceTitle || P.Title, pubType: P.PublicationType, cat: P.PublicationCategorySymbol, type: P.Type };
    const key = await derivePubKey(meta.langIndex, meta.symbol, meta.year, meta.issueTag);
    const docs = [];
    for (const r of objs(db, 'SELECT DocumentId, MepsDocumentId, Class, Title, TocTitle, ContextTitle, FirstPageNumber, LastPageNumber, Content FROM Document ORDER BY DocumentId')) {
      if (!r.Content) continue;
      docs.push({ id: r.DocumentId, mepsId: r.MepsDocumentId, cls: r.Class, title: (r.Title || r.TocTitle || '').replace(/<[^>]+>/g, ''), context: r.ContextTitle || '', first: r.FirstPageNumber || null, last: r.LastPageNumber || null, html: await decryptContent(r.Content, key) });
    }
    // Bible : versets (si la publication en contient)
    let bible = null;
    if (objs(db, "SELECT name FROM sqlite_master WHERE name='BibleVerse'").length && objs(db, 'SELECT COUNT(*) n FROM BibleVerse')[0].n > 0) {
      bible = { verses: new Map() };
      for (const v of objs(db, 'SELECT BibleVerseId, Label, Content FROM BibleVerse WHERE Content IS NOT NULL')) {
        try { bible.verses.set(v.BibleVerseId, { label: v.Label || '', html: await decryptContent(v.Content, key) }); } catch { /* verset illisible */ }
      }
    }
    const media = Object.fromEntries(Object.entries(inner).filter(([n]) => !n.endsWith('.db')));
    return { meta, docs, bible, media };
  } finally { db.close(); }
}

export const pubKey = (m) => `${m.symbol}_${m.langIndex}_${m.year}_${m.issueTag}`;
export async function openPubFile(fileOrBytes, name) {
  const bytes = fileOrBytes instanceof Uint8Array ? fileOrBytes : new Uint8Array(await fileOrBytes.arrayBuffer());
  const pub = await readPub(bytes, S.SQL);
  await store.putPub({ key: pubKey(pub.meta), name: name || fileOrBytes.name || pub.meta.symbol, bytes, title: pub.meta.title, meta: pub.meta, added: Date.now() });
  return pub;
}
export async function loadStoredPub(key) { const rec = await store.getPub(key); return rec ? readPub(rec.bytes, S.SQL) : null; }

const plainText = (h) => h.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();

/** Nettoie un nœud copié d'une publication : retire scripts, images (non transportables), repères de page et attributs internes.
 *  Les liens (versets, documents, extraits) et les appels de notes sont CONSERVÉS. */
function cleanNode(c) {
  c.querySelectorAll('script,style,figure,img,.pageNum,.gen-field').forEach((x) => x.remove());
  [c, ...c.querySelectorAll('*')].forEach((x) => { x.removeAttribute?.('draggable'); if (x.classList?.contains('pick')) { x.classList.remove('pick'); if (!x.getAttribute('class')) x.removeAttribute('class'); } });
  c.querySelectorAll('[data-rel-pid],[data-rel-fnid]').forEach((x) => { x.removeAttribute('data-rel-pid'); x.removeAttribute('data-rel-fnid'); });
  return c;
}
/** Notes de bas de page citées dans `scope`, à placer sous l'extrait. */
function footnotesFor(root, scope) {
  const ids = [...new Set([...scope.querySelectorAll('span.fn[data-fnid]')].map((x) => x.getAttribute('data-fnid')))];
  const divs = ids.map((id) => root.querySelector(`div.fn-ref[data-fnid="${id}"]`)).filter(Boolean);
  return divs.length ? `<div class="groupFootnote">${divs.map((d) => cleanNode(d.cloneNode(true)).outerHTML).join('\n')}</div>` : '';
}
/** Référence affichée d'un document entier, comme les publications : « sjj cant. 46 », « yp2 p. 289-296 »… */
function wholeLoc(m, doc) {
  const sym = `${m.symbol}${m.issueTag ? ' ' + String(m.issueTag).slice(0, 6) : ''}`;
  const song = /CANTIQUE\s+(\d+)/i.exec(doc.context || '') || (String(doc.cls) === '31' && /(\d+)/.exec(doc.context || ''));
  if (song) return `${sym} cant. ${song[1]}`;
  if (doc.first) return `${sym} p. ${doc.first}${doc.last && doc.last !== doc.first ? '-' + doc.last : ''}`;
  return `${sym} — ${doc.title}`.slice(0, 80);
}
/** Passage choisi -> { html, loc, lo, hi, whole }. Aucun paragraphe sélectionné = document entier. */
/** Extrait « document entier » d'un document d'une publication ouverte (ex. un cantique). Réutilise l'extrait s'il existe déjà. */
export function wholeExtract(pub, doc) {
  const m = pub.meta;
  const old = S.project.extracts.find((x) => x.kind === 'pub' && x.refSymbol === m.symbol && String(x.refDocId) === String(doc.mepsId) && !x.refBegin);
  const root = document.createElement('div'); root.innerHTML = doc.html;
  const ps = buildPassage(root, [], null, null, m, doc);
  if (old) { if (old.minimal) { old.contentHtml = ps.html; old.contentText = ps.html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(); old.refBegin = ps.lo; old.refEnd = ps.hi; delete old.minimal; changed('extracts'); emit('extracts'); } return old; }
  return addExtract({ kind: 'pub', location: ps.loc, title: doc.title, refSymbol: m.symbol, refYear: m.year, refLang: m.langIndex, refTitle: m.refTitle, refShortTitle: m.shortTitle, refDocId: doc.mepsId, refClass: doc.cls, refBegin: ps.lo, refEnd: ps.hi, refType: m.type, refPublicationType: m.pubType, refCategory: m.cat, contentHtml: ps.html });
}
export function buildPassage(root, picked, lo, hi, m, doc) {
  if (!picked.length) {
    const c = cleanNode(root.cloneNode(true)); c.querySelectorAll('.groupFootnote').forEach((x) => x.remove());
    const fn = footnotesFor(root, root);
    return { html: c.innerHTML.trim() + (fn ? '\n' + fn : ''), lo: '', hi: '', whole: true, loc: wholeLoc(m, doc) };
  }
  const holder = document.createElement('div'); picked.forEach((el) => holder.append(cleanNode(el.cloneNode(true))));
  const fn = footnotesFor(root, holder);
  return { html: holder.innerHTML.trim() + (fn ? '\n' + fn : ''), lo, hi, whole: false, loc: `${m.symbol}${m.issueTag ? ' ' + String(m.issueTag).slice(0, 6) : ''} ¶${lo}${hi !== lo ? '-' + hi : ''}` };
}

/** Panneau ancré : parcourir une publication, sélectionner un passage (ou rien = tout le document), puis le glisser dans le
 *  document, le citer, en faire un nouveau document ou créer l'extrait. Renvoie true si quelque chose a été créé. */
export async function pickFromPublication(pub) {
  const m = pub.meta; let cur = null, a = null, b = null, made = false;
  const docList = pub.docs.filter((d) => /data-pid=/.test(d.html));
  const html = `<h3>${esc(m.shortTitle)} <small style="font-weight:400;color:var(--fg-2)">(${esc(m.symbol)} ${m.year})</small></h3>
    <input id="xd_q" placeholder="Filtrer les documents…" style="width:100%;height:32px;border:1px solid var(--line);border-radius:8px;padding:0 8px;background:var(--bg);color:var(--fg)">
    <div class="listbox" id="xd_list"></div>
    <div class="reader document jwac showRuby ml-${esc(S.project.meta.languageSymbol)} ms-ROMAN dir-ltr" id="xd_read"><p style="color:#777">Choisissez un document, puis cliquez un paragraphe (deux clics : début et fin). <b>Sans sélection, c’est tout le document</b> qui est extrait.</p></div>
    <div class="hint" id="xd_sel">Aucun document choisi.</div>
    <div class="grip off" id="xd_grip" draggable="false" title="Glissez ce bouton (ou les paragraphes en surbrillance) dans le document"><b>⠿</b> Glisser dans le document</div>`;
  const urls = {};
  const root = () => $('#xd_read');
  const paras = () => $$('#xd_read [data-pid]');
  const current = () => {
    const all = paras(); const lo = a == null ? null : Math.min(a, b ?? a), hi = a == null ? null : Math.max(a, b ?? a);
    const picked = a == null ? [] : all.filter((p) => { const n = +p.getAttribute('data-pid'); return n >= lo && n <= hi; });
    return { picked, lo, hi };
  };
  const sel = () => {
    paras().forEach((p) => { p.classList.remove('pick'); p.draggable = false; });
    const { picked, lo, hi } = current(); picked.forEach((p) => { p.classList.add('pick'); p.draggable = true; });
    $('#xd_sel').textContent = !cur ? 'Aucun document choisi.' : picked.length ? `Paragraphe${picked.length > 1 ? 's' : ''} ${lo}${hi !== lo ? '–' + hi : ''} sélectionné${picked.length > 1 ? 's' : ''}.` : 'Aucun paragraphe sélectionné : le document entier sera extrait.';
    const g = $('#xd_grip'); g.classList.toggle('off', !cur); g.draggable = !!cur;
  };
  const render = (d) => {
    cur = d; a = b = null; const r = root(); r.innerHTML = d.html; r.scrollTop = 0; $$('script,style', r).forEach((x) => x.remove());
    $$('img', r).forEach((img) => { const n = (img.getAttribute('src') || '').replace('jwpub-media://', ''); const bytes = pub.media?.[n]; if (bytes) { img.src = (urls[n] ??= URL.createObjectURL(new Blob([bytes], { type: /\.png$/i.test(n) ? 'image/png' : 'image/jpeg' }))); img.style.maxWidth = '100%'; img.style.height = 'auto'; } else img.removeAttribute('src'); });
    sel();
  };
  const passage = () => { const { picked, lo, hi } = current(); return buildPassage(root(), picked, lo, hi, m, cur); };
  const prefillOf = (ps) => ({ kind: 'pub', location: ps.loc, title: cur.title, refSymbol: m.symbol, refYear: m.year, refLang: m.langIndex, refTitle: m.refTitle, refShortTitle: m.shortTitle, refDocId: cur.mepsId, refClass: cur.cls, refBegin: ps.lo, refEnd: ps.hi, refType: m.type, refPublicationType: m.pubType, refCategory: m.cat, contentHtml: ps.html });
  const makeExtract = () => { const x = addExtract(prefillOf(passage())); made = true; return x; };
  // Pour le glisser-déposer vers l'éditeur : crée l'extrait au moment du dépôt.
  S.dragPass = () => (cur ? makeExtract() : null);
  const startDrag = (e) => { if (!cur) return e.preventDefault(); e.dataTransfer.setData('application/x-jw-pass', '1'); e.dataTransfer.setData('text/plain', passage().loc); e.dataTransfer.effectAllowed = 'copy'; };

  await dockPanel(html, [['cancel', 'Fermer'], ['doc', 'Nouveau document'], ['quote', 'Citation'], ['ok', 'Créer l’extrait'], ['link', 'Créer + insérer le lien', true]], {
    onOpen: () => {
      const list = $('#xd_list');
      const draw = (q = '') => { list.innerHTML = ''; docList.filter((x) => !q || x.title.toLowerCase().includes(q) || x.context.toLowerCase().includes(q)).forEach((x) => { const e = document.createElement('div'); e.innerHTML = `<span>${esc(x.title || '(sans titre)')}</span><small>${esc(x.context.replace(/<[^>]+>/g, '').slice(0, 24))}</small>`; e.addEventListener('click', () => { $$('div', list).forEach((y) => y.classList.remove('sel')); e.classList.add('sel'); render(x); }); list.append(e); }); };
      draw(); $('#xd_q').addEventListener('input', (e) => draw(e.target.value.toLowerCase()));
      $('#xd_read').addEventListener('click', (e) => {
        const p = e.target.closest('[data-pid]'); if (!p || !cur) return; const n = +p.getAttribute('data-pid');
        if (e.shiftKey && a != null) b = n; else if (a == null || b != null) { a = n; b = null; } else b = n; sel();
      });
      $('#xd_read').addEventListener('dragstart', (e) => { if (e.target.closest?.('[data-pid].pick')) startDrag(e); });
      $('#xd_grip').addEventListener('dragstart', startDrag);
    },
    onAction: async (id) => {
      if (id === 'cancel') return true;
      const err = (t) => { $('#dockErr').textContent = t; return false; };
      if (!cur) return err('Choisissez d’abord un document dans la liste.');
      $('#dockErr').textContent = '';
      const ps = passage();
      if (id === 'ok' || id === 'link') {
        const x = makeExtract();
        if (id === 'link') { S.editor.restoreSelection?.(); S.editor.applyLink({ type: 'xt', xt: x.id, text: S.editor.selectedText?.() || x.location }); }
        toast(id === 'link' ? 'Extrait créé et lien inséré.' : `Extrait « ${x.location} » créé — glissez-le depuis l’onglet Extraits.`); return false;
      }
      const picked = current().picked;
      const body = (ps.whole ? [root()] : picked).map((el) => cleanNode(el.cloneNode(true)));
      const fn = ps.whole ? '' : footnotesFor(root(), (() => { const h = document.createElement('div'); picked.forEach((p) => h.append(p.cloneNode(true))); return h; })());
      if (id === 'quote') {
        S.editor.restoreSelection?.();
        const bq = ps.whole ? body[0].innerHTML : body.map((p) => `<p>${p.innerHTML}</p>`).join('');
        S.editor.insertHtml?.(`<div class="du-color--textSubdued du-margin-vertical--8 du-borderStyle-inlineStart--solid du-borderWidth--2 du-padding-inlineStart--4">${bq}${fn}<p class="pubRefs">— ${esc(m.shortTitle)}, ${esc(cur.title)}</p></div>`); toast('Citation insérée.'); return false;
      }
      if (id === 'doc') {
        const { newDoc, loadDoc, flush } = await import('./project.js'); flush();
        const title = cur.title || 'Nouveau document'; const at = S.index + 1; const i = newDoc('11', title, at); S.index = i;
        S.project.docs[i].html = ps.whole ? ps.html : `<header>\n<p class="contextTtl"><strong>${esc(m.shortTitle.toUpperCase())}</strong></p>\n<h1><strong>${esc(title)}</strong></h1>\n</header>\n<div class="bodyTxt">\n${body.map((p) => p.outerHTML).join('\n')}\n</div>${fn}`;
        loadDoc(); emit('doc'); emit('menu'); changed('docs'); made = true; toast('Document créé à partir du passage.'); return false;
      }
      return false;
    },
  });
  S.dragPass = null; Object.values(urls).forEach((u) => URL.revokeObjectURL(u));
  return made;
}

/** Bible : choisir livre/chapitre/versets dans une Bible .jwpub téléchargée -> extrait biblique. */
export async function pickFromBible(pub) {
  const m = pub.meta; const books = S.meps?.bibleBooks?.(m.langIndex, 'NWTR')?.books || S.meps?.bibleBooks?.(S.project.meta.mepsLanguageIndex, 'NWTR')?.books || [];
  const rv = S.meps?.resolveVerse?.('NWTR'); if (!rv || !books.length) { toast('Base MEPS non chargée.', 4000, 'error'); return false; }
  const html = `<h3>${esc(m.shortTitle)} — extrait biblique</h3>
    <div class="three"><label class="fld"><span>Livre</span><select id="xb_book">${books.map(([n, names]) => `<option value="${n}">${esc(names[0])}</option>`).join('')}</select></label>
    <label class="fld"><span>Chapitre</span><select id="xb_ch"></select></label><label class="fld"><span>Versets</span><input id="xb_vs" placeholder="ex. 1-3"></label></div>
    <div class="reader" id="xb_read"></div>`;
  let text = '';
  const res = await dialog(html, [['cancel', 'Fermer'], ['ok', 'Créer l’extrait', true]], { wide: true,
    onOpen: () => {
      const draw = () => {
        const bk = +$('#xb_book').value, ch = +$('#xb_ch').value; const n = S.meps.chapterCount?.(bk, 'NWTR') || 150; const sel = $('#xb_ch');
        if (!sel.options.length || +sel.dataset.book !== bk) { sel.innerHTML = Array.from({ length: n }, (_, i) => `<option>${i + 1}</option>`).join(''); sel.dataset.book = bk; }
        const c = +$('#xb_ch').value || ch || 1; let rows = ''; text = '';
        for (let v = 1; v <= 176; v++) { const id = rv(bk, c, v, c, v)?.first; if (!id) break; const rec = pub.bible.verses.get(id); if (!rec) { if (v > 1) break; else continue; } rows += `<p data-pid="${v}"><strong>${v}</strong> ${rec.html.replace(/<(?!\/?(em|i|strong|b)\b)[^>]+>/g, '')}</p>`; }
        $('#xb_read').innerHTML = rows || '<p style="color:#777">Aucun verset trouvé.</p>';
      };
      $('#xb_book').addEventListener('change', () => { $('#xb_ch').innerHTML = ''; draw(); }); $('#xb_ch').addEventListener('change', draw); draw();
    },
    validate: () => (!$('#xb_vs').value.trim() || /^\d+(-\d+)?$/.test($('#xb_vs').value.trim()) ? '' : 'Versets : ex. 3 ou 1-3 (vide = tout le chapitre).'),
  });
  if (res !== 'ok') return false;
  const bk = +$('#xb_book').value, ch = +$('#xb_ch').value; const vsTxt = $('#xb_vs').value.trim(); const [v1, v2 = v1] = vsTxt ? vsTxt.split('-').map(Number) : [1, 176];
  const lines = []; let last = v1; for (let v = v1; v <= v2; v++) { const id = rv(bk, ch, v, ch, v)?.first; const rec = pub.bible.verses.get(id); if (!rec) { if (!vsTxt && v > 1) break; continue; } lines.push(plainText(rec.html)); last = v; }
  if (!lines.length) { toast('Versets introuvables.', 3000, 'error'); return false; }
  const name = books.find(([n]) => n === bk)?.[1][0] || '';
  const x = await editExtract(null, { kind: 'bible', book: bk, chapter: ch, verse: v1, location: `${m.symbol} ${name} ${ch}${vsTxt ? ':' + v1 + (v2 > v1 ? '-' + v2 : '') : ''}`, title: name, contentText: lines.join('\n\n') });
  return !!x;
}
