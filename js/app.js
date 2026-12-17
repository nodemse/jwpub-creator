import { buildJwpub, mimeFor, imageSize } from './builder.js';
import { BibleRefParser, VerseMap, verseMapFromBibleJwpub } from './bible.js';
import { autoLinkOnly } from './processor.js';
import { documentTemplate, KINDS, kindLabel } from './templates.js';
import { createEditor } from './editor.js';
import { importJwpub, exportProjectZip, importProjectZip } from './importer.js';
import * as store from './store.js';

const $ = (s) => document.querySelector(s);
const parser = new BibleRefParser();
let SQL = null;
let project = null;                 // {id, meta, docs, updated}
const media = new Map();            // name -> {name, bytes, mime, width, height, categoryType, url}
let index = 0;
let verseMap = null;
let saveTimer = null;

const defaultMeta = () => ({ title: 'Ma publication', shortTitle: 'Ma publication', symbol: 'mpub', year: new Date().getFullYear(), mepsLanguageIndex: 3, languageSymbol: 'F', issueTagNumber: 0, publicationType: 'Book', categorySymbol: 'bk', bibleVersion: 'NWTR', mepsBuildNumber: 14563 });
const TYPES = { Livre: ['Book', 'bk'], Brochure: ['Brochure', 'br'], 'Tract / dépliant': ['Tract', 'tr'], Autre: ['Book', 'bk'] };

// ------------------------------------------------------------------------------------------------ utilitaires
function toast(msg, ms = 2600) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('show'), ms); }
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function download(bytes, name, type = 'application/octet-stream') {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes], { type })); a.download = name;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
/** Ouvre une boîte de dialogue ; renvoie l'identifiant du bouton cliqué ('ok' / 'cancel' / …) */
function dialog(html, buttons = [['cancel', 'Annuler'], ['ok', 'OK', true]], validate) {
  return new Promise((resolve) => {
    const d = $('#dlg');
    d.innerHTML = `${html}<div class="err" id="dlgErr"></div><div class="actions">${buttons.map(([id, label, primary]) => `<button type="button" data-id="${id}" class="${primary ? 'primary' : ''}">${label}</button>`).join('')}</div>`;
    const done = (id) => { d.close(); resolve(id); };
    d.querySelectorAll('.actions button').forEach((b) => b.addEventListener('click', () => {
      const id = b.dataset.id;
      if (id === 'ok' && validate) { const e = validate(d); if (e) { $('#dlgErr').textContent = e; return; } }
      done(id);
    }));
    d.oncancel = (e) => { e.preventDefault(); done('cancel'); };
    d.showModal();
  });
}
const val = (id) => document.getElementById(id).value.trim();

// ------------------------------------------------------------------------------------------------ médias
function mediaUrl(name) {
  const m = media.get(name); if (!m) return name;
  return (m.url ??= URL.createObjectURL(new Blob([m.bytes], { type: m.mime })));
}
async function addMedia(name, bytes, categoryType = 8) {
  const old = media.get(name); if (old?.url) URL.revokeObjectURL(old.url);
  const sz = imageSize(bytes);
  const m = { name, bytes, mime: mimeFor(name), width: sz?.width || null, height: sz?.height || null, categoryType };
  media.set(name, m);
  const { url, ...plain } = m; await store.putMedia(project.id, plain);
  return m;
}
const extOf = (f) => { const e = (f.name.split('.').pop() || 'jpg').toLowerCase(); return ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg'].includes(e) ? (e === 'jpeg' ? 'jpg' : e) : 'jpg'; };
function pickFile(input) {
  return new Promise((resolve) => {
    input.value = '';
    input.onchange = () => resolve(input.files[0] || null);
    input.oncancel = () => resolve(null);
    input.click();
  });
}

// ------------------------------------------------------------------------------------------------ éditeur
const editor = createEditor({
  article: $('#ed-article'), toolbar: $('#ed-toolbar'), scroller: $('#ed-scroll'),
  host: {
    onChange: (html) => { if (project) { project.docs[index].html = html; scheduleSave(); } },
    linkBible: (html) => autoLinkOnly(html, parser),
    async pickImage() {
      const f = await pickFile($('#fileImage')); if (!f) return null;
      const ext = extOf(f); let n = 1, name;
      do { name = `${project.meta.symbol}_univ_cnt_${n++}.${ext}`; } while (media.has(name));
      const m = await addMedia(name, new Uint8Array(await f.arrayBuffer()));
      return { fileName: name, width: m.width, height: m.height, alt: '' };
    },
    mediaUrl,
  },
});
const loadDoc = () => {
  const d = project.docs[index];
  editor.load({ html: d.html, docClass: d.kind, symbol: project.meta.symbol, lang: project.meta.languageSymbol, dark: document.body.classList.contains('cc-theme--dark'), mediaUrl });
};
function flushEditor() { if (project) project.docs[index].html = editor.getHtml(); }
function scheduleSave() { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 700); }
async function saveNow() { clearTimeout(saveTimer); if (!project) return; await store.putProject(project); }

// ------------------------------------------------------------------------------------------------ liste des documents
function renderDocs() {
  $('#projName').textContent = project.meta.title;
  const ul = $('#docList'); ul.innerHTML = '';
  project.docs.forEach((d, i) => {
    const li = document.createElement('li'); li.className = i === index ? 'active' : '';
    li.innerHTML = `<span class="n">${i + 1}</span><span class="t"><b>${esc(d.title || '(sans titre)')}</b><small>${esc(kindLabel(d.kind))}${d.inToc === false ? ' · hors sommaire' : ''}${d.tocGroup ? ' · ' + esc(d.tocGroup) : ''}</small></span>
      <span class="acts"><button title="Monter" data-a="up">▲</button><button title="Descendre" data-a="down">▼</button><button title="Propriétés" data-a="edit">✎</button><button title="Supprimer" data-a="del">🗑</button></span>`;
    li.addEventListener('click', (e) => { const a = e.target.closest('button')?.dataset.a; a ? docAction(a, i) : selectDoc(i); });
    ul.append(li);
  });
}
function selectDoc(i) { flushEditor(); index = i; document.body.classList.remove('panel-open'); renderDocs(); loadDoc(); scheduleSave(); }
async function docAction(a, i) {
  flushEditor();
  const docs = project.docs;
  if (a === 'up' && i > 0) { [docs[i - 1], docs[i]] = [docs[i], docs[i - 1]]; if (index === i) index--; else if (index === i - 1) index++; }
  if (a === 'down' && i < docs.length - 1) { [docs[i + 1], docs[i]] = [docs[i], docs[i + 1]]; if (index === i) index++; else if (index === i + 1) index--; }
  if (a === 'del') {
    if (docs.length <= 1) return toast('Une publication doit contenir au moins un document.');
    if ((await dialog(`<h3>Supprimer ce document ?</h3><p>« ${esc(docs[i].title)} » sera supprimé.</p>`, [['cancel', 'Annuler'], ['ok', 'Supprimer', true]])) !== 'ok') return;
    docs.splice(i, 1); if (index >= docs.length) index = docs.length - 1; else if (i < index) index--; else if (i === index) index = Math.min(index, docs.length - 1);
    renderDocs(); loadDoc(); return scheduleSave();
  }
  if (a === 'edit') await editDocProps(docs[i]);
  renderDocs(); if (a === 'edit') scheduleSave(); else { scheduleSave(); }
}
async function editDocProps(d) {
  const kinds = Object.entries(KINDS).map(([k, v]) => `<option value="${k}" ${k === d.kind ? 'selected' : ''}>${v.label}</option>`).join('');
  const r = await dialog(`<h3>Propriétés du document</h3>
    <label>Titre</label><input id="f_title" value="${esc(d.title)}">
    <label>Titre dans le sommaire (facultatif)</label><input id="f_toc" value="${esc(d.tocTitle || '')}">
    <label>Sur-titre (facultatif)</label><input id="f_ctx" value="${esc(d.contextTitle || '')}">
    <label>Regroupement du sommaire (facultatif)</label><input id="f_group" value="${esc(d.tocGroup || '')}"><div class="hint">Les documents qui se suivent avec le même nom sont groupés.</div>
    <label>Type</label><select id="f_kind">${kinds}</select>
    <label><input type="checkbox" id="f_intoc" ${d.inToc !== false ? 'checked' : ''} style="width:auto;height:auto"> Afficher dans le sommaire</label>`);
  if (r !== 'ok') return;
  d.title = val('f_title') || d.title; d.tocTitle = val('f_toc') || null; d.contextTitle = val('f_ctx') || null; d.tocGroup = val('f_group') || null;
  d.kind = document.getElementById('f_kind').value; d.inToc = document.getElementById('f_intoc').checked;
}
$('#btnAddDoc').addEventListener('click', async () => {
  flushEditor();
  const kinds = Object.entries(KINDS).map(([k, v]) => `<option value="${k}" ${k === '11' ? 'selected' : ''}>${v.label}</option>`).join('');
  const r = await dialog(`<h3>Nouveau document</h3><label>Type</label><select id="f_kind">${kinds}</select><label>Titre</label><input id="f_title" value="Nouveau document">`);
  if (r !== 'ok') return;
  const kind = document.getElementById('f_kind').value, title = val('f_title') || 'Nouveau document';
  project.docs.push({ id: crypto.randomUUID(), title, kind, html: documentTemplate(kind, title, project.meta.title), inToc: kind !== '18', tocGroup: null });
  index = project.docs.length - 1; renderDocs(); loadDoc(); scheduleSave();
});

// ------------------------------------------------------------------------------------------------ projets
async function openProject(p, mediaList) {
  flushEditor(); await saveNow();
  for (const m of media.values()) if (m.url) URL.revokeObjectURL(m.url);
  media.clear(); project = p; index = 0;
  for (const m of mediaList ?? await store.loadMedia(p.id)) media.set(m.name, { ...m });
  localStorage.setItem('jwc.last', p.id);
  renderDocs(); loadDoc();
}
async function createProject(meta, docsOverride, mediaList) {
  const id = crypto.randomUUID();
  const docs = docsOverride ?? [
    { id: crypto.randomUUID(), title: 'Couverture', kind: '39', html: documentTemplate('39', '', meta.title), inToc: true, tocGroup: null },
    { id: crypto.randomUUID(), title: 'Page de titre', kind: '18', html: documentTemplate('18', '', meta.title), inToc: false, tocGroup: null },
    { id: crypto.randomUUID(), title: 'Premier article', kind: '11', html: documentTemplate('11', 'Premier article', meta.title), inToc: true, tocGroup: null },
  ];
  const p = { id, meta, docs, updated: Date.now() };
  await store.putProject(p);
  for (const m of mediaList ?? []) await store.putMedia(id, m);
  await openProject(p, mediaList);
}
async function metaDialog(meta, isNew) {
  const type = Object.entries(TYPES).find(([, v]) => v[0] === meta.publicationType && v[1] === meta.categorySymbol)?.[0] || 'Livre';
  const lock = isNew ? '' : 'disabled';
  const r = await dialog(`<h3>${isNew ? 'Nouvelle publication' : 'Propriétés de la publication'}</h3>
    <label>Titre complet</label><input id="m_title" value="${esc(meta.title)}">
    <label>Titre court</label><input id="m_short" value="${esc(meta.shortTitle)}">
    <div class="row"><div><label>Symbole</label><input id="m_sym" value="${esc(meta.symbol)}" ${lock}></div><div><label>Année</label><input id="m_year" type="number" value="${meta.year}" ${lock}></div></div>
    <div class="row"><div><label>Langue (lettre)</label><input id="m_lang" value="${esc(meta.languageSymbol)}" ${lock} list="langs"></div><div><label>Index MEPS</label><input id="m_idx" type="number" value="${meta.mepsLanguageIndex}" ${lock}></div></div>
    <datalist id="langs"><option value="E">0 anglais</option><option value="S">1 espagnol</option><option value="G">2 allemand</option><option value="F">3 français</option><option value="I">4 italien</option></datalist>
    <div class="hint">⚠️ Symbole, année et langue servent à <b>chiffrer</b> le contenu${isNew ? ' : ils ne pourront plus être changés ensuite' : ' : non modifiables'}. Français = F / 3.</div>
    <label>Type</label><select id="m_type">${Object.keys(TYPES).map((k) => `<option ${k === type ? 'selected' : ''}>${k}</option>`).join('')}</select>`,
  undefined, () => {
    if (!val('m_title')) return 'Le titre est obligatoire.';
    if (!/^[A-Za-z0-9-]+$/.test(val('m_sym'))) return 'Symbole invalide (lettres, chiffres, tirets).';
    const y = +val('m_year'); if (!(y >= 1900 && y <= 2200)) return 'Année invalide.';
    if (!val('m_lang') || val('m_idx') === '') return 'Langue invalide.';
    return '';
  });
  if (r !== 'ok') return null;
  const [pt, cat] = TYPES[val('m_type')];
  return { ...meta, title: val('m_title'), shortTitle: val('m_short') || val('m_title'), symbol: isNew ? val('m_sym') : meta.symbol, year: isNew ? +val('m_year') : meta.year, languageSymbol: isNew ? val('m_lang') : meta.languageSymbol, mepsLanguageIndex: isNew ? +val('m_idx') : meta.mepsLanguageIndex, publicationType: pt, categorySymbol: cat };
}
$('#btnNew').addEventListener('click', async () => { const m = await metaDialog(defaultMeta(), true); if (m) await createProject(m); });
$('#btnProps').addEventListener('click', async () => { flushEditor(); const m = await metaDialog(project.meta, false); if (m) { project.meta = m; renderDocs(); scheduleSave(); } });
$('#btnProjects').addEventListener('click', async () => {
  flushEditor(); await saveNow();
  const list = await store.listProjects();
  const html = `<h3>Mes projets (enregistrés sur cet appareil)</h3><ul class="plist">${list.map((p) => `<li><span><b>${esc(p.meta.title)}</b><br><small>${esc(p.meta.symbol)}_${esc(p.meta.languageSymbol)} · ${p.docs.length} doc.</small></span><button data-open="${p.id}">Ouvrir</button><button data-del="${p.id}">🗑</button></li>`).join('')}</ul>`;
  const d = $('#dlg'); setTimeout(() => d.querySelectorAll('[data-open],[data-del]').forEach((b) => b.addEventListener('click', async () => {
    if (b.dataset.open) { d.close(); await openProject(list.find((p) => p.id === b.dataset.open)); }
    else if (project.id === b.dataset.del) toast('Impossible de supprimer le projet ouvert.');
    else { await store.deleteProject(b.dataset.del); b.closest('li').remove(); }
  })), 0);
  await dialog(html, [['cancel', 'Fermer']]);
});
$('#btnOpen').addEventListener('click', async () => {
  const f = await pickFile($('#fileOpen')); if (!f) return;
  try {
    toast('Ouverture…', 8000);
    const bytes = new Uint8Array(await f.arrayBuffer());
    let r = /\.jwpub$/i.test(f.name) ? await importJwpub(f, SQL) : importProjectZip(bytes);
    if (!r) throw new Error('Fichier non reconnu (attendu : .jwpub ou sauvegarde de projet).');
    await createProject(r.meta, r.docs, r.media);
    toast(`« ${r.meta.title} » ouvert : ${r.docs.length} document(s).`);
  } catch (e) { console.error(e); toast('Ouverture impossible : ' + e.message, 6000); }
});
$('#btnBackup').addEventListener('click', () => {
  flushEditor();
  download(exportProjectZip(project, [...media.values()]), `${project.meta.symbol}_projet.zip`, 'application/zip');
});
$('#btnCover').addEventListener('click', async () => {
  const f = await pickFile($('#fileCover')); if (!f) return;
  const name = `${project.meta.symbol}_${project.meta.languageSymbol}_cvr.${extOf(f)}`;
  await addMedia(name, new Uint8Array(await f.arrayBuffer()), 15); toast('Image de couverture enregistrée.');
});

// ------------------------------------------------------------------------------------------------ Bible (identifiants de versets)
async function loadVerseMapFromStorage() {
  try { const j = JSON.parse(localStorage.getItem('jwc.versemap') || 'null'); if (j) verseMap = new VerseMap(j); } catch { /* ignoré */ }
}
$('#btnBible').addEventListener('click', async () => {
  const r = await dialog(`<h3>Bible (facultatif)</h3><p>Pour enregistrer les <b>identifiants de versets</b> des citations, chargez une Bible .jwpub (ex. <code>nwtsty_F.jwpub</code>, téléchargeable sur jw.org). Elle est lue <b>sur votre appareil</b>, jamais envoyée.</p>
    <p>État : <b>${verseMap ? verseMap.size + ' chapitres chargés' : 'non chargée'}</b>. Sans Bible, les liens « Jean 17:17 » fonctionnent quand même dans Everary.</p>`,
  [['cancel', 'Fermer'], ['load', 'Choisir le fichier…', true]]);
  if (r !== 'load') return;
  const f = await pickFile($('#fileBible')); if (!f) return;
  try {
    toast('Lecture de la Bible (quelques secondes)…', 20000);
    const rows = await verseMapFromBibleJwpub(f, SQL);
    verseMap = new VerseMap(rows); localStorage.setItem('jwc.versemap', JSON.stringify(rows));
    toast(`Bible chargée : ${rows.length} chapitres.`);
  } catch (e) { console.error(e); toast('Bible illisible : ' + e.message, 6000); }
});

// ------------------------------------------------------------------------------------------------ génération
$('#btnGenerate').addEventListener('click', async () => {
  flushEditor(); await saveNow();
  toast('Génération…', 20000);
  try {
    const r = await buildJwpub(project.meta, project.docs, media, { SQL, parser, verseMap });
    const bad = r.issues.some((i) => i.error);
    download(r.jwpub, r.fileName);
    await dialog(`<h3>${bad ? 'Généré avec des erreurs' : 'Publication générée ✔'}</h3>
      <p><b>${esc(r.fileName)}</b> · ${(r.jwpub.length / 1024).toFixed(0)} Ko — le téléchargement a démarré. Importez-le dans Everary avec « Importer une publication ».</p>
      ${r.issues.length ? `<b>Remarques :</b><ul class="issues">${r.issues.map((i) => `<li class="${i.error ? 'error' : ''}">${i.doc ? '[' + esc(i.doc) + '] ' : ''}${esc(i.msg)}</li>`).join('')}</ul>` : ''}`,
    [['again', 'Télécharger à nouveau'], ['ok', 'Fermer', true]]).then((id) => id === 'again' && download(r.jwpub, r.fileName));
    document.getElementById('toast').classList.remove('show');
  } catch (e) { console.error(e); toast('Échec : ' + e.message, 8000); }
});

// ------------------------------------------------------------------------------------------------ thème / panneau
$('#btnTheme').addEventListener('click', () => {
  const dark = !document.body.classList.contains('cc-theme--dark');
  document.body.classList.toggle('cc-theme--dark', dark); document.body.classList.toggle('cc-theme--light', !dark);
  localStorage.setItem('jwc.dark', dark ? '1' : '0'); editor.setDark(dark);
});
$('#btnPanel').addEventListener('click', () => document.body.classList.toggle('panel-open'));
window.addEventListener('beforeunload', () => { try { flushEditor(); store.putProject(project); } catch { /* fin de page */ } });

// ------------------------------------------------------------------------------------------------ démarrage
(async function boot() {
  if (localStorage.getItem('jwc.dark') === '1') { document.body.classList.add('cc-theme--dark'); document.body.classList.remove('cc-theme--light'); }
  await loadVerseMapFromStorage();
  SQL = await initSqlJs({ locateFile: (f) => `vendor/${f}` });
  const list = await store.listProjects();
  const last = list.find((p) => p.id === localStorage.getItem('jwc.last')) || list[0];
  if (last) await openProject(last);
  else await createProject({ ...defaultMeta(), title: 'Ma première publication', shortTitle: 'Ma première publication' });
  window.__app = { get project() { return project; }, media, get SQL() { return SQL; }, editor, buildJwpub, parser, importJwpub, createProject, openProject }; // pour les tests
})();
