import { PROFILES, PROFILE_GROUPS, profileOf, buildFromProfile, wtColorOf, wtRecolor } from './profiles.js';
import { buildJwpub } from './builder.js';
import { BibleRefParser, parserForLanguage } from './bible.js';
import { autoLinkOnly } from './processor.js';
import { KINDS } from './templates.js';
import { createEditor } from './editor.js';
import { importJwpub, exportProjectZip, importProjectZip } from './importer.js';
import { Meps } from './meps.js';
import * as store from './store.js';
import { S, on, emit, changed, save, esc, doc } from './state.js';
import { $, $$, dialog, val, field, select, toast, download, pickFile } from './ui.js';
import { icon } from './icons.js';
import { CATEGORIES } from './catalog.js';
import { createProject, openProject, defaultMeta, flush, loadDoc, mediaUrl, addMedia, extOf, nextImageName } from './project.js';
import { initSidebar, showTab } from './sidebar.js';
import { initInspector, showInspector, pickLanguage } from './inspector.js';
import { openLink } from './links.js';
import { initTranslate } from './translate.js';

// ------------------------------------------------------------------------------------------------ icônes déclaratives
$$('[data-icon]').forEach((e) => { e.insertAdjacentHTML('afterbegin', icon(e.dataset.icon, +e.dataset.size || 18)); });

// ------------------------------------------------------------------------------------------------ éditeur
const sameLink = (a, b) => (a?.el || null) === (b?.el || null);
S.editor = createEditor({
  article: $('#ed-article'), toolbar: $('#ed-toolbar'), scroller: $('#ed-scroll'),
  host: {
    onChange: (html) => { if (S.project && doc()) { doc().html = html; changed(null); } },
    linkBible: (html) => autoLinkOnly(html, S.parser || new BibleRefParser()),
    async pickImage() {
      const f = await pickFile('image/*'); if (!f) return null;
      const name = nextImageName(extOf(f));
      const m = await addMedia(name, new Uint8Array(await f.arrayBuffer()));
      return { fileName: name, width: m.width, height: m.height, alt: '' };
    },
    mediaUrl,
    onState(st) {
      const crumb = $('#crumb'), stats = $('#stats');
      if (!st) { crumb.textContent = '—'; return; }
      const flags = [st.bold && 'Gras', st.italic && 'Italique', st.sup && 'Exposant', st.list && 'Liste'].filter(Boolean);
      const have = new Set(st.crumb); crumb.innerHTML = [...st.crumb.map((c) => esc(c)), ...flags.filter((f) => !have.has(f)).map((f) => `<b>${f}</b>`)].join(' › ') || '—';
      stats.textContent = `${st.words} mot(s)`;
    },
    onSelectImage(name) { if ((S.sel.image || null) !== (name || null)) { S.sel.image = name || null; if (name) S.sel.link = null; emit('selection'); } },
    onSelectLink(info) { if (!sameLink(S.sel.link, info)) { S.sel.link = info; emit('selection'); } },
    openLink: (type, ctx) => openLink(type, ctx),
    renumberParts: () => String(S.project?.docs[S.index]?.kind) === '106',
    takeDragBlock: () => { const b = S.dragBlock; S.dragBlock = null; return b; },
    insertItems: () => { const items = S.project ? profileOf(S.project.meta).insert || [] : []; const d = S.project?.docs[S.index]; if (!d || String(d.kind) !== '40') return items; const c = wtColorOf(S.editor?.getHtml?.() || d.html); return items.map((i) => (i.html ? { ...i, html: wtRecolor(i.html, c) } : i)); },
    openFind: () => toggleFind(true),
    toast,
    isProfile: (id) => !!S.project && profileOf(S.project.meta).id === id,
    async editSource(scope) {
      const html = scope === 'doc' ? S.editor.getHtml() : S.editor.getBlockHtml();
      if (html == null) return toast('Placez d’abord le curseur dans un bloc.');
      const fmt = html.replace(/>\s*(?=<(?:\/?(?:div|section|header|aside|figure|figcaption|ul|ol|li|p|h[1-6]|blockquote|table|tr|hr)\b))/g, '>\n');
      const r = await dialog(`<h3>${scope === 'doc' ? 'HTML du document' : 'HTML du bloc'}</h3><div class="note">C’est le code qui sera écrit dans la publication. Les espaces insécables apparaissent sous la forme « &amp;nbsp; ». Modifiez-le librement : classes, balises, attributs.</div><textarea id="srcTa" spellcheck="false" style="width:100%;height:46vh;font:12.5px/1.45 ui-monospace,Menlo,Consolas,monospace;white-space:pre;tab-size:2">${esc(fmt.replace(/\u00a0/g, '&nbsp;'))}</textarea>`, [['cancel', 'Annuler'], ['ok', 'Appliquer', true]], { wide: true });
      if (r !== 'ok') return;
      const v = document.getElementById('srcTa').value.replace(/&nbsp;/g, '\u00a0').replace(/>\n+\s*</g, '><');
      if (scope === 'doc') S.editor.replaceHtml(v); else S.editor.setBlockHtml(v);
      toast('HTML appliqué.');
    },
  },
});

// ------------------------------------------------------------------------------------------------ recherche dans le document
function toggleFind(show) {
  const f = $('#findbar'); f.hidden = show === false ? true : (show === true ? false : !f.hidden);
  if (!f.hidden) { const t = S.editor.selectedText(); if (t && t.length < 60) $('#findText').value = t; $('#findText').focus(); $('#findText').select(); }
}
$('#findNext').addEventListener('click', () => S.editor.findNext($('#findText').value));
$('#findPrev').addEventListener('click', () => S.editor.findNext($('#findText').value, true));
$('#findText').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); S.editor.findNext($('#findText').value, e.shiftKey); } if (e.key === 'Escape') toggleFind(false); });
$('#replOne').addEventListener('click', () => { if (!S.editor.replaceCurrent($('#findText').value, $('#replText').value)) S.editor.findNext($('#findText').value); else S.editor.findNext($('#findText').value); });
$('#replAll').addEventListener('click', () => { const n = S.editor.replaceAllText($('#findText').value, $('#replText').value); toast(`${n} remplacement(s).`); });
$('#findClose').addEventListener('click', () => toggleFind(false));

// ------------------------------------------------------------------------------------------------ barre du haut
function updateChip() {
  const m = S.project?.meta; if (!m) return;
  $('#projName').textContent = m.title; $('#projSym').textContent = `${m.symbol}_${m.languageSymbol}`;
  document.title = `${m.title} — JWPUB Creator`;
}
on('project', updateChip); on('project', () => S.project && S.editor.setStyleSet?.(profileOf(S.project.meta).id)); on('meta', () => { updateChip(); setupBible(); });
on('savestate', (s) => { const e = $('#saveState'); e.className = 'savestate ' + (s === 'dirty' ? 'dirty' : ''); e.title = s === 'dirty' ? 'Enregistrement…' : 'Enregistré sur cet appareil'; });
$('#projChip').addEventListener('click', () => showInspector('pub'));
$('#btnSide').addEventListener('click', () => document.body.classList.toggle('side-open'));
$('#btnInsp').addEventListener('click', () => document.body.classList.toggle('insp-open'));
$('#scrim').addEventListener('click', () => document.body.classList.remove('side-open', 'insp-open'));
$('#btnTheme').addEventListener('click', () => {
  const dark = !document.body.classList.contains('cc-theme--dark');
  document.body.classList.toggle('cc-theme--dark', dark); document.body.classList.toggle('cc-theme--light', !dark);
  localStorage.setItem('jwc.dark', dark ? '1' : '0'); S.editor.setDark(dark);
  $('#btnTheme').innerHTML = icon(dark ? 'sun' : 'moon');
});

// ------------------------------------------------------------------------------------------------ MEPS / Bible
function setupBible() {
  const m = S.project?.meta; if (!m) return;
  if (S.meps) { S.parser = parserForLanguage(S.meps, m.mepsLanguageIndex, m.bibleVersion || 'NWTR'); S.resolveVerse = S.meps.resolveVerse(m.bibleVersion || 'NWTR'); }
  else { S.parser = new BibleRefParser(); S.resolveVerse = null; }
}

// ------------------------------------------------------------------------------------------------ projets
const popularLangs = [3, 0, 1, 2, 4, 5];
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
async function newProjectDialog() {
  const langs = S.meps?.languages() || [{ id: 3, symbol: 'F', english: 'French', vernacular: 'Français' }];
  const opt = (l) => `<option value="${l.id}" ${l.id === 3 ? 'selected' : ''}>${esc(l.vernacular)} — ${esc(l.english)} (${esc(l.symbol)})</option>`;
  const yy = (y) => String(y).slice(2);
  let prof = PROFILES[0]; const now = new Date(); const nextMonth = (now.getMonth() + 1) % 12;
  const fieldsHtml = () => {
    const f = prof.fields || []; const y = now.getFullYear() + (nextMonth < now.getMonth() ? 1 : 0);
    return `${field('Titre complet', 'n_title', prof.meta.title || 'Ma publication')}${field('Titre court', 'n_short', '', { placeholder: 'identique au titre' })}
      <div class="two">${field('Symbole', 'n_sym', prof.meta.symbolBase ? prof.meta.symbolBase + yy(y) : 'mpub', { hint: 'lettres, chiffres, tirets' })}${field('Année', 'n_year', y, { type: 'number' })}</div>
      ${f.includes('month') ? select('Mois du numéro', 'n_month', MONTHS.map((m, i) => [i + 1, m]), nextMonth + 1) : ''}
      ${f.includes('month2') ? select('Période (deux mois)', 'n_month', [1, 3, 5, 7, 9, 11].map((m) => [m, `${MONTHS[m - 1]}–${MONTHS[m]}`]), [1, 3, 5, 7, 9, 11].includes(nextMonth + 1) ? nextMonth + 1 : 1) : ''}
      ${f.includes('bibleVersion') ? select('Version pour les citations', 'n_bv', [['NWTR', 'Traduction du monde nouveau (révisée)'], ['NWT', 'Traduction du monde nouveau (1984)']], 'NWTR') : ''}
      <label class="fld"><span>Langue</span><select id="n_lang">${popularLangs.map((id) => langs.find((l) => l.id === id)).filter(Boolean).map(opt).join('')}<option disabled>──────────</option>${langs.map(opt).join('')}</select></label>`;
  };
  const r = await dialog(`<h3>Nouvelle publication</h3><div id="n_prof" class="profile-groups">${PROFILE_GROUPS.map((g) => { const ps = PROFILES.filter((q) => q.group === g); return ps.length ? `<div class="pg-title">${esc(g)}</div><div class="profile-grid">${ps.map((p) => `<div class="pcard ${p === prof ? 'sel' : ''}" data-p="${p.id}"><b>${esc(p.label)}</b><small>${esc(p.desc)}</small></div>`).join('')}</div>` : ''; }).join('')}</div><div id="n_fields">${fieldsHtml()}</div>
    <p class="hint">Le type choisit la structure de départ, les blocs « Insérer » et l’onglet « Structure ». Tout reste modifiable ensuite.</p>`, undefined, {
    wide: true,
    onOpen: (d) => {
      $$('.pcard', d).forEach((c) => c.addEventListener('click', () => { prof = PROFILES.find((p) => p.id === c.dataset.p); $$('.pcard', d).forEach((x) => x.classList.toggle('sel', x === c)); $('#n_fields').innerHTML = fieldsHtml(); }));
    },
    validate: () => (!val('n_title') ? 'Le titre est obligatoire.' : !/^[A-Za-z0-9-]+$/.test(val('n_sym')) ? 'Symbole invalide.' : !(+val('n_year') >= 1900) ? 'Année invalide.' : ''),
  });
  if (r !== 'ok') return;
  const lang = langs.find((l) => l.id === +document.getElementById('n_lang').value);
  const month = document.getElementById('n_month') ? +document.getElementById('n_month').value : null;
  const { symbolBase, ...pm } = prof.meta;
  const meta = { ...defaultMeta(), ...pm, title: val('n_title'), shortTitle: val('n_short') || val('n_title'), symbol: val('n_sym'), year: +val('n_year'), mepsLanguageIndex: lang.id, languageSymbol: lang.symbol, profile: prof.id };
  if (month) meta.issueTagNumber = meta.year * 10000 + month * 100;
  if (document.getElementById('n_bv')) meta.bibleVersion = document.getElementById('n_bv').value;
  const built = buildFromProfile(prof, meta, { month: month ? month - 1 : 0 });
  await createProject(built.meta, { docs: built.docs, menu: built.menu }); setupBible();
}
$('#btnNew').addEventListener('click', newProjectDialog);

async function openFile() {
  const f = await pickFile('.jwpub,.zip'); if (!f) return;
  try {
    toast('Ouverture…', 0);
    const bytes = new Uint8Array(await f.arrayBuffer());
    const r = /\.jwpub$/i.test(f.name) ? await importJwpub(f, S.SQL, S.meps) : importProjectZip(bytes);
    if (!r) throw new Error('Fichier non reconnu (attendu : .jwpub ou sauvegarde de projet .zip).');
    await createProject(r.meta, { docs: r.docs, menu: r.menu, extracts: r.extracts, media: r.media });
    setupBible(); toast(`« ${r.meta.title} » ouvert : ${r.docs.length} document(s).`);
    if (document.body.dataset.mode === 'translate') { const { openTranslateDialog } = await import('./translate.js'); await openTranslateDialog(); }
  } catch (e) { console.error(e); toast('Ouverture impossible : ' + e.message, 6000, 'error'); }
}
$('#btnOpen').addEventListener('click', openFile);

$('#btnProjects').addEventListener('click', async () => {
  flush(); await save();
  const list = await store.listProjects();
  const html = `<h3>Mes projets <small style="font-weight:400;color:var(--fg-2)">(enregistrés sur cet appareil)</small></h3><ul class="plist">${list.map((p) => `<li><span><b>${esc(p.meta.title)}</b><br><small>${esc(p.meta.symbol)}_${esc(p.meta.languageSymbol)} · ${p.docs.length} doc.</small></span><button class="sm" data-open="${p.id}">Ouvrir</button><button class="sm danger" data-del="${p.id}">Supprimer</button></li>`).join('')}</ul>`;
  const d = $('#dlg');
  const p = dialog(html, [['open', 'Ouvrir un fichier…'], ['backup', 'Sauvegarder le projet (.zip)'], ['cancel', 'Fermer', true]], {
    onOpen: () => $$('[data-open],[data-del]', d).forEach((b) => b.addEventListener('click', async () => {
      if (b.dataset.open) { d.close(); await openProject(list.find((x) => x.id === b.dataset.open)); setupBible(); }
      else if (S.project.id === b.dataset.del) toast('Impossible de supprimer le projet ouvert.');
      else { await store.deleteProject(b.dataset.del); b.closest('li').remove(); }
    })),
  });
  const id = await p;
  if (id === 'open') openFile();
  if (id === 'backup') { flush(); download(exportProjectZip(S.project, [...S.media.values()]), `${S.project.meta.symbol}_projet.zip`, 'application/zip'); }
});

// ------------------------------------------------------------------------------------------------ génération
$('#btnGenerate').addEventListener('click', async () => {
  flush(); await save();
  toast('Génération…', 0);
  try {
    const t0 = performance.now();
    const r = await buildJwpub({ meta: S.project.meta, docs: S.project.docs, menu: S.project.menu, extracts: S.project.extracts }, S.media, { SQL: S.SQL, parser: S.parser, resolveVerse: S.resolveVerse });
    const bad = r.issues.some((i) => i.error);
    download(r.jwpub, r.fileName); toast('', 1);
    await dialog(`<h3>${bad ? 'Généré avec des erreurs' : 'Publication générée'}</h3>
      <p><b>${esc(r.fileName)}</b> · ${(r.jwpub.length / 1024).toFixed(0)} Ko · ${((performance.now() - t0) / 1000).toFixed(1)} s<br>${r.stats.words} mots indexés pour la recherche · ${r.stats.extracts} extrait(s).</p>
      <p class="hint">Le téléchargement a démarré. Importez le fichier dans Everary avec « Importer une publication ».</p>
      ${r.issues.length ? `<b>Remarques :</b><ul class="issues">${r.issues.map((i) => `<li class="${i.error ? 'error' : ''}">${i.doc ? '[' + esc(i.doc) + '] ' : ''}${esc(i.msg)}</li>`).join('')}</ul>` : ''}`,
    [['again', 'Télécharger à nouveau'], ['ok', 'Fermer', true]]).then((id) => id === 'again' && download(r.jwpub, r.fileName));
  } catch (e) { console.error(e); toast('Échec : ' + e.message, 8000, 'error'); }
});

document.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); flush(); save().then(() => toast('Enregistré.', 1200)); } });
window.addEventListener('beforeunload', () => { try { flush(); store.putProject(S.project); } catch { /* fin de page */ } });

// ------------------------------------------------------------------------------------------------ démarrage
initSidebar(); initInspector(); initTranslate();
(async function boot() {
  if (localStorage.getItem('jwc.dark') === '1') { document.body.classList.add('cc-theme--dark'); document.body.classList.remove('cc-theme--light'); $('#btnTheme').innerHTML = icon('sun'); }
  S.SQL = await initSqlJs({ locateFile: (f) => `vendor/${f}` });
  const list = await store.listProjects();
  const last = list.find((p) => p.id === localStorage.getItem('jwc.last')) || list[0];
  const trMode = document.body.dataset.mode === 'translate';
  if (trMode) { const lastTr = list.find((p) => p.id === localStorage.getItem('jwc.last') && p.translation); if (lastTr) await openProject(lastTr); showTab('translate'); }
  else if (last) await openProject(last); else await createProject({ ...defaultMeta(), title: 'Ma première publication', shortTitle: 'Ma première publication' });
  setupBible();
  window.__app = { S, buildJwpub, importJwpub, createProject, openProject, save, flush, addMedia, loadDoc }; // pour les tests
  // base MEPS (langues, livres bibliques, versets) : chargée en arrière-plan
  try { S.meps = await Meps.load(S.SQL); setupBible(); emit('meta'); emit('doc'); console.info('MEPS chargée :', S.meps.languages().length, 'langues'); }
  catch (e) { S.mepsError = e.message; console.warn('MEPS indisponible', e); toast('Base MEPS indisponible : ' + e.message, 5000, 'error'); }
})();

// ---- Glisser-déposer d'images dans le document (depuis le panneau Médias ou depuis le bureau)
{
  const art = document.getElementById('ed-article');
  const placeCaretAt = (x, y) => {
    const r = document.caretRangeFromPoint ? document.caretRangeFromPoint(x, y) : null; if (!r) return;
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  };
  // clic sur « Cantique 0 » (ou double-clic sur un cantique) : ouvre le sélecteur de cantique
  const songP = (el) => { const p = el?.closest?.('p'); return p && art.contains(p) && /^\s*cantique\s*\d+/i.test(p.textContent) ? p : null; };
  art.addEventListener('click', (e) => { const p = songP(e.target); const st = e.target.closest?.('strong, a.xt'); if (!p || !st || !p.contains(st) || !/^\s*cantique\s*\d+/i.test(st.textContent)) return; if (/^\s*cantique\s*0\s*$/i.test(st.textContent) || e.detail >= 2) import('./songs.js').then((m) => m.pickSong()); });
  const KINDS = ['application/x-jw-media', 'application/x-jw-xt', 'application/x-jw-vid', 'application/x-jw-pass', 'Files'];
  art.addEventListener('dragover', (e) => { const t = [...(e.dataTransfer?.types || [])]; if (KINDS.some((k) => t.includes(k))) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; art.classList.add('extractDrop'); } });
  ['dragleave', 'dragend'].forEach((n) => art.addEventListener(n, () => art.classList.remove('extractDrop')));
  art.addEventListener('drop', async (e) => {
    art.classList.remove('extractDrop');
    const types = [...(e.dataTransfer?.types || [])];
    const xtId = e.dataTransfer.getData('application/x-jw-xt'), vidId = e.dataTransfer.getData('application/x-jw-vid');
    if (xtId || vidId || types.includes('application/x-jw-pass')) {
      e.preventDefault(); placeCaretAt(e.clientX, e.clientY); S.editor.saveSelection();
      if (types.includes('application/x-jw-pass')) {
        const x = S.dragPass?.(); if (!x) return;
        S.editor.restoreSelection?.(); S.editor.applyLink({ type: 'xt', xt: x.id, text: S.editor.selectedText?.() || x.location }); return toast('Extrait créé et lien inséré.');
      }
      if (xtId) { const x = S.project.extracts.find((y) => y.id === xtId); if (!x) return; S.editor.restoreSelection?.(); S.editor.applyLink({ type: 'xt', xt: x.id, text: S.editor.selectedText?.() || x.location }); return toast('Lien d’extrait inséré.'); }
      const v = (S.project.mediaLinks || []).find((y) => y.id === vidId); if (!v) return;
      S.editor.restoreSelection?.(); S.editor.applyLink({ type: 'video', video: v.href, text: S.editor.selectedText?.() || v.title }); return toast('Lien vidéo / audio inséré.');
    }
    const name = e.dataTransfer.getData('application/x-jw-media'); const files = [...(e.dataTransfer.files || [])].filter((f) => f.type.startsWith('image/'));
    if (!name && !files.length) return; e.preventDefault(); placeCaretAt(e.clientX, e.clientY); S.editor.saveSelection();
    const { insertMediaInDoc } = await import('./sidebar.js');
    if (name) return insertMediaInDoc(name);
    const { addMedia, nextImageName, extOf } = await import('./project.js');
    for (const f of files) { const n = nextImageName(extOf(f)); await addMedia(n, new Uint8Array(await f.arrayBuffer())); insertMediaInDoc(n); }
  });
}
