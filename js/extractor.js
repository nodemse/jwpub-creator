// Lecture d'une publication .jwpub téléchargée : choisir un passage (paragraphes ou versets) pour en faire un extrait,
// une citation dans le document, ou un nouveau document.
import { S, esc, uid, changed, emit } from './state.js';
import { $, $$, dialog, toast } from './ui.js';
import * as store from './store.js';
import { derivePubKey, decryptContent } from './crypto.js';
import { editExtract } from './links.js';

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
    for (const r of objs(db, 'SELECT DocumentId, MepsDocumentId, Class, Title, TocTitle, ContextTitle, Content FROM Document ORDER BY DocumentId')) {
      if (!r.Content) continue;
      docs.push({ id: r.DocumentId, mepsId: r.MepsDocumentId, cls: r.Class, title: (r.Title || r.TocTitle || '').replace(/<[^>]+>/g, ''), context: r.ContextTitle || '', html: await decryptContent(r.Content, key) });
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
/** Paragraphes sélectionnés -> HTML d'extrait : <p id="pN" data-pid="N" class="sb">… (liens retirés, texte conservé) */
function toExtractHtml(els) {
  return els.map((el) => {
    const c = el.cloneNode(true); c.querySelectorAll('a').forEach((a) => a.replaceWith(...a.childNodes)); c.querySelectorAll('.fn,sup.fn,.parNum').forEach((x) => x.remove());
    const n = el.getAttribute('data-pid'); return `<p id="p${n}" data-pid="${n}" class="sb">${c.innerHTML.trim()}</p>`;
  }).join('\n');
}

/** Dialogue : parcourir la publication, sélectionner un passage, puis agir. Retourne true si quelque chose a été créé. */
export async function pickFromPublication(pub) {
  const m = pub.meta; let cur = null, a = null, b = null;
  const docList = pub.docs.filter((d) => /data-pid=/.test(d.html));
  const html = `<h3>${esc(m.shortTitle)} <small style="font-weight:400;color:var(--fg-2)">(${esc(m.symbol)} ${m.year})</small></h3>
    <div style="display:grid;grid-template-columns:230px minmax(0,1fr);gap:12px;align-items:start">
      <div><input id="xd_q" placeholder="Filtrer les documents…" style="width:100%;height:32px;border:1px solid var(--line);border-radius:8px;padding:0 8px;margin-bottom:6px;background:var(--bg)"><div class="listbox" id="xd_list" style="max-height:52vh"></div></div>
      <div><div class="reader document jwac showRuby ml-${esc(S.project.meta.languageSymbol)} ms-ROMAN dir-ltr" id="xd_read"><p style="color:#777">Choisissez un document à gauche, puis cliquez un paragraphe (ou deux : début et fin).</p></div>
      <div class="hint" id="xd_sel" style="margin-top:6px">Aucun passage sélectionné.</div></div>
    </div>`;
  const urls = {};
  const render = (d) => {
    cur = d; a = b = null; const r = $('#xd_read'); r.innerHTML = d.html; r.scrollTop = 0; $$('script,style', r).forEach((x) => x.remove());
    $$('img', r).forEach((img) => { const n = (img.getAttribute('src') || '').replace('jwpub-media://', ''); const bytes = pub.media?.[n]; if (bytes) { img.src = (urls[n] ??= URL.createObjectURL(new Blob([bytes], { type: /\.png$/i.test(n) ? 'image/png' : 'image/jpeg' }))); img.style.maxWidth = '100%'; img.style.height = 'auto'; } else img.removeAttribute('src'); });
    sel();
  };
  const paras = () => $$('#xd_read [data-pid]');
  const sel = () => {
    paras().forEach((p) => p.classList.remove('pick'));
    const all = paras(); const lo = a == null ? null : Math.min(a, b ?? a), hi = a == null ? null : Math.max(a, b ?? a);
    const picked = a == null ? [] : all.filter((p) => { const n = +p.getAttribute('data-pid'); return n >= lo && n <= hi; });
    picked.forEach((p) => p.classList.add('pick'));
    $('#xd_sel').textContent = picked.length ? `Paragraphe${picked.length > 1 ? 's' : ''} ${lo}${hi !== lo ? '–' + hi : ''} sélectionné${picked.length > 1 ? 's' : ''} (${plainText(picked.map((p) => p.textContent).join(' ')).length} caractères).` : 'Aucun passage sélectionné.';
    return { picked, lo, hi };
  };
  const res = await dialog(html, [['cancel', 'Fermer'], ['doc', 'Nouveau document…'], ['quote', 'Insérer en citation'], ['ok', 'Créer l’extrait', true]], {
    wide: true,
    onOpen: (d) => {
      const list = $('#xd_list');
      const draw = (q = '') => { list.innerHTML = ''; docList.filter((x) => !q || x.title.toLowerCase().includes(q) || x.context.toLowerCase().includes(q)).forEach((x) => { const e = document.createElement('div'); e.innerHTML = `<span>${esc(x.title || '(sans titre)')}</span><small>${esc(x.context.replace(/<[^>]+>/g, '').slice(0, 24))}</small>`; e.addEventListener('click', () => { $$('div', list).forEach((y) => y.classList.remove('sel')); e.classList.add('sel'); render(x); }); list.append(e); }); };
      draw(); $('#xd_q').addEventListener('input', (e) => draw(e.target.value.toLowerCase()));
      $('#xd_read').addEventListener('click', (e) => {
        const p = e.target.closest('[data-pid]'); if (!p || !cur) return; const n = +p.getAttribute('data-pid');
        if (e.shiftKey && a != null) b = n; else if (a == null || b != null) { a = n; b = null; } else b = n; sel();
      });
    },
    validate: () => (cur && a != null ? '' : 'Sélectionnez d’abord un passage dans un document.'),
  });
  Object.values(urls).forEach((u) => URL.revokeObjectURL(u));
  if (res === 'cancel') return false;
  if (!cur || a == null) return false;
  const { picked, lo, hi } = sel(); if (!picked.length) return false;
  const inner = toExtractHtml(picked);
  if (res === 'quote') {
    S.editor.restoreSelection?.(); const bq = picked.map((p) => `<p>${p.innerHTML.replace(/<a[^>]*>(.*?)<\/a>/g, '$1')}</p>`).join('');
    S.editor.insertHtml?.(`<div class="du-color--textSubdued du-margin-vertical--8 du-borderStyle-inlineStart--solid du-borderWidth--2 du-padding-inlineStart--4">${bq}<p class="pubRefs">— ${esc(m.shortTitle)}, ${esc(cur.title)}</p></div>`); toast('Citation insérée.'); return true;
  }
  if (res === 'doc') {
    const { newDoc, loadDoc, flush } = await import('./project.js'); flush();
    const title = cur.title || 'Nouveau document'; const at = S.index + 1; const i = newDoc('11', title, at); S.index = i;
    S.project.docs[i].html = `<header>\n<p class="contextTtl"><strong>${esc(m.shortTitle.toUpperCase())}</strong></p>\n<h1><strong>${esc(title)}</strong></h1>\n</header>\n<div class="bodyTxt">\n${picked.map((p) => `<p>${p.innerHTML.replace(/<a[^>]*>(.*?)<\/a>/g, '$1')}</p>`).join('\n')}\n</div>`;
    loadDoc(); emit('doc'); emit('menu'); changed('docs'); toast('Document créé à partir du passage.'); return true;
  }
  const loc = `${m.symbol}${m.issueTag ? ' ' + String(m.issueTag).slice(0, 6) : ''} ¶${lo}${hi !== lo ? '-' + hi : ''}`;
  const x = await editExtract(null, { kind: 'pub', location: loc, title: cur.title, refSymbol: m.symbol, refYear: m.year, refLang: m.langIndex, refTitle: m.refTitle, refShortTitle: m.shortTitle, refDocId: cur.mepsId, refClass: cur.cls, refBegin: lo, refEnd: hi, refType: m.type, refPublicationType: m.pubType, refCategory: m.cat, contentHtml: inner });
  return !!x;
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
    validate: () => (/^\d+(-\d+)?$/.test($('#xb_vs').value.trim()) ? '' : 'Indiquez les versets (ex. 3 ou 1-3).'),
  });
  if (res !== 'ok') return false;
  const bk = +$('#xb_book').value, ch = +$('#xb_ch').value; const [v1, v2 = v1] = $('#xb_vs').value.trim().split('-').map(Number);
  const lines = []; for (let v = v1; v <= v2; v++) { const id = rv(bk, ch, v, ch, v)?.first; const rec = pub.bible.verses.get(id); if (rec) lines.push(plainText(rec.html)); }
  if (!lines.length) { toast('Versets introuvables.', 3000, 'error'); return false; }
  const name = books.find(([n]) => n === bk)?.[1][0] || '';
  const x = await editExtract(null, { kind: 'bible', book: bk, chapter: ch, verse: v1, location: `${m.symbol} ${name} ${ch}:${v1}${v2 > v1 ? '-' + v2 : ''}`, title: name, contentText: lines.join('\n\n') });
  return !!x;
}
