// Catalogue : publications, vidéos et audios de jw.org. Télécharger, insérer un lien, ou extraire un passage.
import { S, esc, uid, changed, emit } from './state.js';
import { $, $$, dialog, toast, pickFile } from './ui.js';
import * as api from './jwapi.js';
import * as store from './store.js';
import { openPubFile, loadStoredPub, pickFromPublication, pickFromBible, pubKey } from './extractor.js';
import { fetchBytes, isApp } from './net.js';

const st = { tab: 'pubs', lang: null, type: '', q: '', vq: '', path: [], cat: null, aq: '', aSel: null, selPub: null, files: null, vsel: null, pick: false, shown: 120 };
const closeDlg = () => $('#dlg .actions button[data-id="cancel"]')?.click();
const langId = () => st.lang ?? S.project?.meta.mepsLanguageIndex ?? 3;
const langSym = () => S.meps?.language(langId())?.symbol || S.project?.meta.languageSymbol || 'F';

/** Lien webpubvid:// d'un média : pub/track/docid déduits de la clé naturelle de la médiathèque. */
export function mediaParams(naturalKey, lang, audio) {
  const p = new URLSearchParams(); let m;
  if ((m = /^pub-(.+?)_[A-Z-]+_(\d+)_(VIDEO|AUDIO)$/.exec(naturalKey))) { p.set('pub', m[1]); p.set('track', m[2]); }
  else if ((m = /^docid-(\d+)_[A-Z-]+_(\d+)_(VIDEO|AUDIO)$/.exec(naturalKey))) { p.set('docid', m[1]); p.set('track', m[2]); }
  else p.set('lank', naturalKey);
  p.set('langwritten', lang); if (audio) p.set('fileformat', 'MP3'); return 'webpubvid://?' + p.toString();
}
export function addMediaLink(item) {
  const list = (S.project.mediaLinks ||= []); if (list.some((x) => x.href === item.href)) return;
  list.push({ id: uid(), ...item }); changed('medialinks'); emit('medialinks');
}
function insertLink(item) {
  S.editor.restoreSelection?.(); S.editor.applyLink({ type: 'video', video: item.href, text: S.editor.selectedText?.() || item.title });
  addMediaLink(item); toast(`Lien ${item.audio ? 'audio' : 'vidéo'} inséré.`);
}

// ------------------------------------------------------------------------------------------------ onglet Publications
async function pubsTab(root) {
  const idx = await api.catalogIndex();
  const langs = (S.meps?.languages() || [{ id: 3, symbol: 'F', vernacular: 'Français', english: 'French' }]).filter((l) => idx.languages[l.id]);
  const opts = langs.map((l) => `<option value="${l.id}" ${l.id === langId() ? 'selected' : ''}>${esc(l.vernacular)} (${esc(l.symbol)})</option>`).join('');
  root.innerHTML = `<div class="two" style="grid-template-columns:1.2fr 1fr 1.6fr"><label class="fld"><span>Langue</span><select id="c_lang">${opts}</select></label>
    <label class="fld"><span>Type</span><select id="c_type"><option value="">Tous</option>${Object.entries(api.PUB_TYPES).map(([k, v]) => `<option value="${k}" ${String(st.type) === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <label class="fld"><span>Rechercher</span><input id="c_q" value="${esc(st.q)}" placeholder="titre, symbole, année…"></label></div>
    <div class="hint">Catalogue officiel du ${esc(idx.generated)} — <span id="c_count"></span></div>
    <div class="listbox" id="c_list"></div><div id="c_detail" class="note" style="margin-top:8px">Sélectionnez une publication.</div>`;
  let all = [];
  const draw = () => {
    const q = st.q.toLowerCase(); const rows = all.filter((p) => (!st.type || String(p.type) === String(st.type)) && (!q || `${p.title} ${p.issueTitle} ${p.key} ${p.symbol} ${p.year}`.toLowerCase().includes(q)));
    $('#c_count').textContent = `${rows.length} publication(s)`; const L = $('#c_list'); L.innerHTML = '';
    rows.slice(0, st.shown).forEach((p) => { const e = document.createElement('div'); if (st.selPub && st.selPub.symbol === p.symbol && st.selPub.issue === p.issue) e.className = 'sel'; e.innerHTML = `<span>${esc(p.issueTitle || p.title)}</span><small>${esc(p.key)} · ${p.year}</small>`; e.addEventListener('click', () => { st.selPub = p; $$('div', L).forEach((x) => x.classList.remove('sel')); e.classList.add('sel'); detail(); }); L.append(e); });
    if (rows.length > st.shown) { const more = document.createElement('div'); more.innerHTML = `<span>Afficher plus… (${rows.length - st.shown})</span>`; more.addEventListener('click', () => { st.shown += 200; draw(); }); L.append(more); }
  };
  const load = async () => { $('#c_list').innerHTML = '<div><span>Chargement…</span></div>'; try { all = await api.loadCatalog(langId()); draw(); } catch (e) { $('#c_list').innerHTML = `<div><span>${esc(e.message)}</span></div>`; } };
  $('#c_lang').addEventListener('change', (e) => { st.lang = +e.target.value; st.selPub = null; st.shown = 120; load(); });
  $('#c_type').addEventListener('change', (e) => { st.type = e.target.value; st.shown = 120; draw(); });
  $('#c_q').addEventListener('input', (e) => { st.q = e.target.value; st.shown = 120; draw(); });
  const detail = async () => {
    const p = st.selPub; const D = $('#c_detail'); if (!p) return;
    D.innerHTML = `<b>${esc(p.title)}</b><br><small>${esc(p.issueTitle)} · ${esc(p.key)}${p.issue ? ' · édition ' + p.issue : ''} · ${p.year}</small><div id="c_files" style="margin-top:8px">Recherche des fichiers…</div>`;
    const base = { key: p.key, issue: p.issue, lang: langSym() };
    try {
      const fmts = ['JWPUB', 'PDF', 'EPUB', 'MP3', 'MP4']; const res = await Promise.all(fmts.map((f) => api.pubFiles({ ...base, format: f }).catch(() => ({ files: [] }))));
      if (st.selPub !== p) return;
      const files = res.flatMap((r) => r.files); st.files = files; const F = $('#c_files'); if (!F) return;
      const jw = files.filter((f) => f.format === 'JWPUB')[0];
      F.innerHTML = `<div class="vcard" style="border:0;padding:0">${res[0].image ? `<img src="${esc(res[0].image)}" alt="" style="height:70px;width:auto">` : ''}<div class="t">
        <div class="btns">${jw ? (isApp()
          ? `<button class="sm primary" data-a="extract" title="Télécharge la publication si besoin, puis choisissez le passage à extraire">Extraire un passage</button><button class="sm" data-a="edit">Modifier dans l’éditeur</button><button class="sm" data-a="trans">Traduire…</button><button class="sm" data-a="addlib" title="Télécharger et garder dans la bibliothèque">Ajouter à ma bibliothèque</button>`
          : `<button class="sm" data-a="dl" data-i="${files.indexOf(jw)}">Télécharger .jwpub (${api.fmtSize(jw.size)})</button><button class="sm" data-a="open">Ouvrir un .jwpub téléchargé…</button><button class="sm" data-a="addlib" title="Télécharger et ajouter à la bibliothèque d’extraits">Ajouter à ma bibliothèque</button><button class="sm" data-a="edit" title="Importer cette publication dans l’éditeur pour la modifier">Modifier dans l’éditeur</button><button class="sm" data-a="trans" title="Importer puis traduire dans une autre langue">Traduire…</button>`) : '<small>Pas de .jwpub pour cette publication.</small>'}</div>
        ${files.filter((f) => f.format !== 'JWPUB').slice(0, 8).map((f) => `<button class="sm" data-a="dl" data-i="${files.indexOf(f)}">Télécharger ${f.format}${f.title && f.title !== 'Standard' ? ' · ' + esc(f.title.slice(0, 22)) : ''} (${api.fmtSize(f.size)})</button>`).join('')}</div>
        <div class="hint" style="margin-top:6px">${isApp() ? 'Tout se télécharge et s’ouvre ici automatiquement : rien à importer.' : '1. Téléchargez le .jwpub. 2. « Ouvrir un .jwpub téléchargé » le lit ici (rien n’est envoyé). 3. Sélectionnez un passage pour en faire un extrait, une citation ou un document. (Les applications Windows et Android font tout automatiquement.)'}</div></div></div>
        <div id="c_lib"></div>`;
      const key = (await store.listPubs()).filter((r) => r.meta.symbol === (p.symbol || p.key) || r.meta.symbol === p.key);
      if (key.length) $('#c_lib').innerHTML = `<div class="hint">Déjà ouvertes : ${key.map((r) => `<button class="sm" data-a="lib" data-k="${esc(r.key)}">${esc(r.title.slice(0, 40))}</button>`).join(' ')}</div>`;
    } catch (e) { const F = $('#c_files'); if (F) F.textContent = e.message; }
  };
  $('#c_detail').addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.a === 'dl') {
      const f = st.files[+b.dataset.i]; const name = f.url.split('/').pop().split('?')[0];
      if (window.Capacitor?.isNativePlatform?.() && f.size < 150e6) { try { const { download } = await import('./ui.js'); download(await fetchBytes(f.url, { onProgress: progressToast }), name); } catch (err) { toast('Téléchargement impossible : ' + err.message, 6000, 'error'); } }
      else { api.openDownload(f.url); toast('Téléchargement lancé.'); }
    }
    if (b.dataset.a === 'extract') {
      const p = st.selPub; const jw = (st.files || []).find((f) => f.format === 'JWPUB'); if (!jw) return;
      const have = (await store.listPubs()).find((r) => r.meta.symbol === (p.symbol || p.key) && Number(r.meta.issueTag || 0) === Number(p.issue || 0) && r.meta.langIndex === langId());
      let key = have?.key; if (!key) { const pub = await downloadToLibrary(jw.url, p.title); if (!pub) return; key = pubKey(pub.meta); }
      st.next = { type: 'extract', key }; closeDlg(); return;
    }
    if (b.dataset.a === 'open') { const f = await pickFile('.jwpub'); if (f) st.next = { type: 'extract', file: f }; closeDlg(); }
    if (b.dataset.a === 'lib') { st.next = { type: 'extract', key: b.dataset.k }; closeDlg(); }
    if (b.dataset.a === 'addlib') { const jw = (st.files || []).find((f) => f.format === 'JWPUB'); if (jw) { await downloadToLibrary(jw.url, st.selPub?.title); detail(); } return; }
    if (b.dataset.a === 'edit' || b.dataset.a === 'trans') { const jw = (st.files || []).find((f) => f.format === 'JWPUB'); if (!jw) return toast('Pas de .jwpub pour cette publication.', 4000, 'error'); st.next = { type: 'edit', url: jw.url, translate: b.dataset.a === 'trans', title: st.selPub?.title }; closeDlg(); }
  });
  await load(); if (st.selPub) detail();
}

// ------------------------------------------------------------------------------------------------ onglet Vidéos
async function videosTab(root) {
  root.innerHTML = `<div class="two" style="grid-template-columns:1fr 1.4fr"><label class="fld"><span>Langue</span><select id="v_lang">${(S.meps?.languages() || []).filter((l) => ['F', 'E', 'S', 'T', 'X', 'D', 'I', 'M', 'O', 'P', 'R', 'U', 'J', 'KO', 'CHS'].includes(l.symbol) || l.symbol === langSym()).map((l) => `<option value="${esc(l.symbol)}" ${l.symbol === langSym() ? 'selected' : ''}>${esc(l.vernacular)} (${esc(l.symbol)})</option>`).join('') || `<option>${langSym()}</option>`}</select></label>
    <label class="fld"><span>Filtrer</span><input id="v_q" value="${esc(st.vq)}" placeholder="titre de la vidéo…"></label></div>
    <div class="hint" id="v_crumb"></div><div id="v_list"></div>`;
  const lang = () => $('#v_lang').value;
  const key = () => st.path.at(-1)?.key || 'VideoOnDemand';
  const crumb = () => { $('#v_crumb').innerHTML = `<a href="#" data-p="-1">Médiathèque</a>${st.path.map((c, i) => ` › <a href="#" data-p="${i}">${esc(c.name)}</a>`).join('')}`; };
  const draw = () => {
    const q = st.vq.toLowerCase(); const c = st.cat; const L = $('#v_list'); if (!c) return; L.innerHTML = '';
    const subs = (c.subcategories || []).filter((s) => !q || s.name.toLowerCase().includes(q));
    if (subs.length) { const w = document.createElement('div'); w.className = 'bible-grid'; w.style.gridTemplateColumns = 'repeat(auto-fill,minmax(150px,1fr))'; subs.forEach((s) => { const b = document.createElement('button'); b.textContent = s.name; b.addEventListener('click', () => { st.path.push({ key: s.key, name: s.name }); go(); }); w.append(b); }); L.append(w); }
    const media = (c.media || []).filter((m) => !q || m.title.toLowerCase().includes(q));
    media.slice(0, 80).forEach((m) => {
      const files = api.videoFiles(m); const audio = m.type === 'audio'; const e = document.createElement('div'); e.className = 'vcard'; if (st.vsel === m.naturalKey) e.classList.add('sel');
      e.innerHTML = `<img src="${esc(api.bestThumb(m.images))}" alt="" loading="lazy"><div class="t"><b>${esc(m.title)}</b><small>${api.fmtDur(m.duration)} · ${esc(m.naturalKey)}</small>
        <div class="btns"><button class="sm" data-a="ins">${S.project ? 'Insérer le lien' : '—'}</button><button class="sm" data-a="add" title="Ajoute ce média à la liste de la publication">+ Médias</button>
        ${files.map((f) => `<button class="sm" data-a="dl" data-u="${esc(f.progressiveDownloadURL)}" title="${api.fmtSize(f.filesize)}">Télécharger ${esc(f.label || f.mimetype)}</button>`).join('')}</div></div>`;
      e.addEventListener('click', (ev) => {
        const b = ev.target.closest('button'); if (!b) return; const href = mediaParams(m.naturalKey, lang(), audio);
        const item = { title: m.title, href, audio, kind: audio ? 'audio' : 'video', thumb: api.bestThumb(m.images), key: m.naturalKey, files: files.map((f) => ({ label: f.label, url: f.progressiveDownloadURL, size: f.filesize })) };
        if (b.dataset.a === 'dl') { api.openDownload(b.dataset.u); toast('Téléchargement lancé.'); }
        if (b.dataset.a === 'ins') { insertLink(item); closeDlg(); }
        if (b.dataset.a === 'add') { addMediaLink(item); toast('Ajouté à la liste des médias de la publication.'); }
      }); L.append(e);
    });
    if (!subs.length && !media.length) L.innerHTML = '<div class="empty">Rien dans cette catégorie.</div>';
    if (media.length > 80) { const h = document.createElement('div'); h.className = 'hint'; h.textContent = `${media.length - 80} autres : affinez avec le filtre.`; L.append(h); }
  };
  const go = async () => { crumb(); $('#v_list').innerHTML = '<div class="empty">Chargement…</div>'; try { st.cat = await api.videoCategories(lang(), key()); draw(); } catch (e) { $('#v_list').innerHTML = `<div class="empty">${esc(e.message)}</div>`; } };
  $('#v_crumb').addEventListener('click', (e) => { const a = e.target.closest('a'); if (!a) return; e.preventDefault(); st.path = st.path.slice(0, +a.dataset.p + 1); go(); });
  $('#v_lang').addEventListener('change', () => { st.path = []; go(); }); $('#v_q').addEventListener('input', (e) => { st.vq = e.target.value; draw(); });
  go();
}

// ------------------------------------------------------------------------------------------------ onglet Audios
async function audioTab(root) {
  const books = S.meps?.bibleBooks?.(langId(), 'NWTR')?.books || [];
  root.innerHTML = `<div class="seg"><button data-m="bible" class="${st.am !== 'pub' ? 'active' : ''}">Bible audio</button><button data-m="pub" class="${st.am === 'pub' ? 'active' : ''}">Audio d’une publication</button></div><div id="a_body" style="padding-top:10px"></div><div id="a_res"></div>`;
  const res = (r, title) => { const R = $('#a_res'); R.innerHTML = r.files.length ? '' : '<div class="empty">Aucun fichier audio/vidéo trouvé.</div>';
    r.files.forEach((f) => { const e = document.createElement('div'); e.className = 'vcard'; const audio = f.format === 'MP3'; const href = (() => { const p = new URLSearchParams({ pub: f.pubKey, langwritten: f.lang }); if (f.issue) p.set('issue', f.issue); if (f.booknum) p.set('booknum', f.booknum); if (f.track) p.set('track', f.track); if (audio) p.set('fileformat', 'MP3'); return 'webpubvid://?' + p; })();
      e.innerHTML = `<div class="t"><b>${esc(f.title)}</b><small>${esc(r.name || title)} · ${f.format} · ${api.fmtSize(f.size)}${f.duration ? ' · ' + api.fmtDur(f.duration) : ''}</small><div class="btns"><button class="sm" data-a="ins">Insérer le lien</button><button class="sm" data-a="add">+ Médias</button><button class="sm" data-a="dl">Télécharger Télécharger</button></div></div>`;
      e.addEventListener('click', (ev) => { const b = ev.target.closest('button'); if (!b) return; const item = { title: `${r.name || title} — ${f.title}`, href, audio, kind: audio ? 'audio' : 'video', thumb: '', key: href, files: [{ label: f.format, url: f.url, size: f.size }] };
        if (b.dataset.a === 'dl') { api.openDownload(f.url); toast('Téléchargement lancé.'); } if (b.dataset.a === 'ins') { insertLink(item); closeDlg(); } if (b.dataset.a === 'add') { addMediaLink(item); toast('Ajouté aux médias.'); } }); R.append(e); }); };
  const body = () => {
    const B = $('#a_body');
    if (st.am !== 'pub') {
      B.innerHTML = `<div class="three"><label class="fld"><span>Livre</span><select id="a_book">${books.map(([n, nm]) => `<option value="${n}">${esc(nm[0])}</option>`).join('')}</select></label><label class="fld"><span>Chapitre</span><input id="a_ch" type="number" min="1" value="1"></label><label class="fld"><span>&nbsp;</span><button class="btn" id="a_go">Chercher</button></label></div>`;
      $('#a_go').addEventListener('click', async () => { $('#a_res').innerHTML = '<div class="empty">Recherche…</div>'; try { const bn = +$('#a_book').value, ch = +$('#a_ch').value; const r = await api.pubFiles({ key: 'nwt', lang: langSym(), format: 'MP3', booknum: bn, track: ch }); r.files.forEach((f) => { f.pubKey = 'nwt'; f.booknum = bn; f.track = ch; }); res(r, 'Bible'); } catch (e) { $('#a_res').innerHTML = `<div class="empty">${esc(e.message)}</div>`; } });
    } else {
      B.innerHTML = `<label class="fld"><span>Publication (symbole, ex. sjjm, S-34, lffi, w)</span><div style="display:flex;gap:6px"><input id="a_sym" value="${esc(st.aq)}" placeholder="symbole"><input id="a_issue" placeholder="n° d'édition (ex. 202610)" style="max-width:190px"><button class="btn" id="a_go">Chercher</button></div><small>Astuce : trouvez le symbole dans l’onglet Publications.</small></label>`;
      $('#a_go').addEventListener('click', async () => { st.aq = $('#a_sym').value.trim(); if (!st.aq) return; $('#a_res').innerHTML = '<div class="empty">Recherche…</div>'; try { const issue = $('#a_issue').value.trim(); const out = { files: [], name: '' }; for (const fm of ['MP3', 'MP4']) { const r = await api.pubFiles({ key: st.aq, issue: issue ? issue + (issue.length === 6 ? '00' : '') : '', lang: langSym(), format: fm }); r.files.forEach((f) => { f.pubKey = st.aq; f.issue = issue; }); out.files.push(...r.files); out.name = out.name || r.name; } res(out, st.aq); } catch (e) { $('#a_res').innerHTML = `<div class="empty">${esc(e.message)}</div>`; } });
    }
  };
  $$('.seg button', root).forEach((b) => b.addEventListener('click', () => { st.am = b.dataset.m; $$('.seg button', root).forEach((x) => x.classList.toggle('active', x === b)); $('#a_res').innerHTML = ''; body(); }));
  body();
}

// ------------------------------------------------------------------------------------------------ dialogue principal
export async function openCatalog({ tab } = {}) {
  if (tab) st.tab = tab;
  for (;;) {
    st.next = null;
    const tabs = [['pubs', 'Publications'], ['video', 'Vidéos'], ['audio', 'Audio']];
    const p = dialog(`<h3>Catalogue jw.org</h3><div class="tabsbar" id="c_tabs">${tabs.map(([k, v]) => `<button data-t="${k}" class="${st.tab === k ? 'active' : ''}">${v}</button>`).join('')}</div><div id="c_body"></div>`, [['cancel', 'Fermer', true]], {
      wide: true,
      onOpen: () => {
        const show = () => { $$('#c_tabs button').forEach((b) => b.classList.toggle('active', b.dataset.t === st.tab)); const R = $('#c_body'); (st.tab === 'pubs' ? pubsTab : st.tab === 'video' ? videosTab : audioTab)(R).catch((e) => { R.innerHTML = `<div class="empty">${esc(e.message)}</div>`; }); };
        $$('#c_tabs button').forEach((b) => b.addEventListener('click', () => { st.tab = b.dataset.t; show(); })); show();
      },
    });
    await p;
    const n = st.next; if (!n) return;
    if (n.type === 'edit') { await editFromCatalog(n); return; }
    try {
      toast('Lecture de la publication…', 0);
      const pub = n.file ? await openPubFile(n.file) : await loadStoredPub(n.key); toast('Publication ouverte.');
      if (!pub) throw new Error('Publication introuvable.');
      let ok = false;
      if (pub.bible && !pub.docs.some((d) => /data-pid=/.test(d.html))) ok = await pickFromBible(pub);
      else if (pub.bible) {
        const r = await dialog('<h3>Cette Bible contient aussi des documents</h3><p>Que voulez-vous extraire ?</p>', [['cancel', 'Annuler'], ['pub', 'Un passage de document'], ['bible', 'Des versets', true]]);
        if (r === 'bible') ok = await pickFromBible(pub); else if (r === 'pub') ok = await pickFromPublication(pub);
      } else ok = await pickFromPublication(pub);
      if (ok) return;
    } catch (e) { console.error(e); toast('Impossible de lire ce fichier : ' + e.message, 6000, 'error'); }
  }
}

/** Importe une publication du catalogue dans l'éditeur (modification ou traduction). Le serveur des .jwpub n'autorise pas la lecture
 *  directe depuis une page web : on essaie, sinon on lance le téléchargement et on attend le fichier (sélection ou glisser-déposer). */
async function editFromCatalog(n) {
  let file = null;
  try { toast('Téléchargement…', 0); file = new File([await fetchBytes(n.url, { onProgress: progressToast })], n.url.split('/').pop().split('?')[0] || 'pub.jwpub'); } catch { /* navigateur : CORS, repli ci-dessous */ }
  if (!file) {
    api.openDownload(n.url);
    const r = await dialog(`<h3>${esc(n.title || 'Publication')}</h3><p>Le navigateur ne peut pas lire ce fichier directement : le téléchargement du .jwpub vient de démarrer. Quand il est terminé, choisissez-le ici (ou déposez-le dans le cadre).</p>
      <div id="e_drop" style="border:2px dashed var(--line);border-radius:10px;padding:26px;text-align:center;color:var(--fg-2)">Déposez le .jwpub ici</div>`,
    [['cancel', 'Annuler'], ['pick', 'Choisir le fichier téléchargé…', true]], {
      onOpen: (d) => {
        const z = $('#e_drop', d);
        z.addEventListener('dragover', (e) => { e.preventDefault(); z.style.borderColor = '#4a6da7'; });
        z.addEventListener('dragleave', () => { z.style.borderColor = ''; });
        z.addEventListener('drop', (e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) { file = f; d.querySelector('[data-id="cancel"]').click(); } });
      },
    });
    if (!file && r === 'pick') file = await pickFile('.jwpub');
  }
  if (!file) return;
  try {
    toast('Importation…', 0);
    const { importJwpub } = await import('./importer.js'); const { createProject } = await import('./project.js');
    const r = await importJwpub(file, S.SQL, S.meps);
    await createProject(r.meta, { docs: r.docs, menu: r.menu, extracts: r.extracts, media: r.media }); emit('meta');
    toast(`« ${r.meta.title} » ouvert : ${r.docs.length} document(s).`);
    if (n.translate) { const { openTranslateDialog } = await import('./translate.js'); await openTranslateDialog(); }
  } catch (e) { console.error(e); toast('Importation impossible : ' + e.message, 6000, 'error'); }
}

const progressToast = (got, total) => toast(`Téléchargement… ${(got / 1e6).toFixed(1)}${total ? ' / ' + (total / 1e6).toFixed(1) : ''} Mo`, 0);
/** Télécharge un .jwpub et l'ajoute à la bibliothèque locale (sert aux extraits). Renvoie la publication ou null (navigateur : repli manuel). */
export async function downloadToLibrary(url, title = '') {
  try {
    toast(`Téléchargement de ${title || 'la publication'}…`, 0);
    const bytes = await fetchBytes(url, { onProgress: progressToast });
    const pub = await openPubFile(bytes, url.split('/').pop().split('?')[0]); toast(`« ${pub.meta.shortTitle || pub.meta.title} » ajoutée à la bibliothèque.`); return pub;
  } catch (e) {
    console.warn(e); if (isApp()) toast('Téléchargement impossible : ' + e.message, 6000, 'error');
    else { api.openDownload(url); toast('Ce navigateur ne peut pas lire ce fichier : il est téléchargé, ouvrez-le ensuite avec « Ouvrir un .jwpub téléchargé ». L’application Windows ou Android le fait automatiquement.', 9000); }
    return null;
  }
}
