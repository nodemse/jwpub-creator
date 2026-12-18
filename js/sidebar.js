// Panneau de gauche : Documents, Menu (groupes), Médias, Extraits, Recherche.
import { S, on, emit, changed, uid, esc, doc } from './state.js';
import { $, $$, dialog, val, field, select, toast, pickFile, area } from './ui.js';
import { icon } from './icons.js';
import { DOC_CLASSES, docClassLabel } from './catalog.js';
import { selectDoc, newDoc, removeDocAt, flush, loadDoc, mediaUrl, addMedia, extOf, nextImageName, docTitle } from './project.js';
import { editExtract } from './links.js';
import { profileOf, boxHtml, wtColorOf } from './profiles.js';
import { blockCatalog } from './blocks.js';

const pane = (t) => $(`#side .tabpane[data-tab="${t}"]`);
export function showTab(t) {
  $$('#rail button').forEach((b) => b.classList.toggle('active', b.dataset.tab === t));
  $$('#side .tabpane').forEach((p) => p.classList.toggle('active', p.dataset.tab === t));
  if (t === 'search') setTimeout(() => $('#sq')?.focus(), 50);
}

// ------------------------------------------------------------------------------------------------ DOCUMENTS
function inMenu(d) { let f = false; const walk = (n) => n.forEach((x) => { if (x.docId === d.id) f = true; if (x.children) walk(x.children); }); walk(S.project.menu); return f; }
export function renderDocs() {
  const p = pane('docs');
  p.innerHTML = `<div class="pane-head"><h3>Documents <small style="color:var(--fg-2);font-weight:400">(${S.project.docs.length})</small></h3><button class="btn" id="addDoc" data-i="plus">${icon('plus')}<span>Ajouter</span></button></div><div class="pane-body" id="docList"></div>`;
  const ul = $('#docList', p);
  S.project.docs.forEach((d, i) => {
    const r = document.createElement('div'); r.className = 'row' + (i === S.index ? ' active' : '');
    r.innerHTML = `<span class="n">${i + 1}</span><span class="t"><b>${esc(d.title || '(sans titre)')}</b><small>${esc(docClassLabel(d.kind))}${inMenu(d) ? '' : ' · hors menu'}</small></span>${S.project.translation ? `<i class="trdot ${d.trState === 'ok' ? 'ok' : d.trState === 'mt' ? 'mt' : ''}" title="${d.trState === 'ok' ? 'relu' : d.trState === 'mt' ? 'traduit, à relire' : 'à traduire'}"></i>` : ''}
      <span class="acts"><button class="mini" data-a="up" title="Monter">${icon('up', 15)}</button><button class="mini" data-a="down" title="Descendre">${icon('down', 15)}</button><button class="mini" data-a="dup" title="Dupliquer">${icon('copy', 15)}</button><button class="mini" data-a="del" title="Supprimer">${icon('trash', 15)}</button></span>`;
    r.addEventListener('click', (e) => { const a = e.target.closest('button')?.dataset.a; a ? docAction(a, i) : (selectDoc(i), document.body.classList.remove('side-open')); });
    // glisser-déposer : réordonner les documents, ou déposer un document dans l'arbre du menu
    r.draggable = true; r.title = 'Glissez pour réordonner, ou déposez dans l’onglet Menu';
    r.addEventListener('dragstart', (e) => { S.dragDocId = d.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('application/x-jw-docrow', String(i)); e.dataTransfer.setData('text/plain', d.title || ''); r.classList.add('blk-dragging'); });
    r.addEventListener('dragend', () => { S.dragDocId = null; r.classList.remove('blk-dragging'); $$('.row', ul).forEach((x) => x.classList.remove('drop-before', 'drop-after')); });
    r.addEventListener('dragover', (e) => { if (!S.dragDocId) return; e.preventDefault(); const b = r.getBoundingClientRect(); const before = e.clientY < b.top + b.height / 2; r.classList.toggle('drop-before', before); r.classList.toggle('drop-after', !before); });
    r.addEventListener('dragleave', () => r.classList.remove('drop-before', 'drop-after'));
    r.addEventListener('drop', (e) => {
      if (!S.dragDocId) return; e.preventDefault(); const before = r.classList.contains('drop-before'); r.classList.remove('drop-before', 'drop-after'); flush();
      const docs = S.project.docs; const from = docs.findIndex((x) => x.id === S.dragDocId); if (from < 0 || from === i) return; const cur = docs[S.index];
      const [m] = docs.splice(from, 1); let to = docs.indexOf(d); if (!before) to++; docs.splice(to, 0, m); S.index = Math.max(0, docs.indexOf(cur));
      emit('doc'); emit('menu'); changed('docs');
    });
    ul.append(r);
  });
  $('#addDoc', p).addEventListener('click', addDocDialog);
}
async function addDocDialog() {
  flush();
  const r = await dialog(`<h3>Nouveau document</h3>${select('Type de document', 'f_kind', DOC_CLASSES, '11')}${field('Titre', 'f_title', 'Nouveau document')}
    ${select('Position', 'f_pos', [['after', 'Après le document courant'], ['end', 'À la fin']], 'after')}`);
  if (r !== 'ok') return;
  const kind = document.getElementById('f_kind').value, title = val('f_title') || 'Nouveau document';
  const at = document.getElementById('f_pos').value === 'after' ? S.index + 1 : S.project.docs.length;
  S.index = newDoc(kind, title, at); loadDoc(); emit('doc'); emit('menu'); changed('docs');
}
async function docAction(a, i) {
  flush(); const docs = S.project.docs;
  if (a === 'up' && i > 0) { [docs[i - 1], docs[i]] = [docs[i], docs[i - 1]]; if (S.index === i) S.index--; else if (S.index === i - 1) S.index++; }
  if (a === 'down' && i < docs.length - 1) { [docs[i + 1], docs[i]] = [docs[i], docs[i + 1]]; if (S.index === i) S.index++; else if (S.index === i + 1) S.index--; }
  if (a === 'dup') { const c = { ...docs[i], id: uid(), title: docs[i].title + ' (copie)', mepsDocumentId: undefined }; docs.splice(i + 1, 0, c); const tab = S.project.menu.at(-1); tab?.children?.push({ id: uid(), title: c.title, docId: c.id }); }
  if (a === 'del') {
    if (docs.length <= 1) return toast('Une publication doit contenir au moins un document.');
    if ((await dialog(`<h3>Supprimer ce document ?</h3><p>« ${esc(docs[i].title)} » sera supprimé de la publication et du menu.</p>`, [['cancel', 'Annuler'], ['ok', 'Supprimer', true, true]])) !== 'ok') return;
    removeDocAt(i); loadDoc();
  }
  emit('doc'); emit('menu'); changed('docs');
}

// ------------------------------------------------------------------------------------------------ MENU (onglets > groupes > documents)
function findNode(id, nodes = S.project.menu, parent = null) {
  for (let i = 0; i < nodes.length; i++) { const n = nodes[i]; if (n.id === id) return { n, list: nodes, i, parent }; if (n.children) { const r = findNode(id, n.children, n); if (r) return r; } }
  return null;
}
const depthOf = (id) => { let d = 0; let cur = findNode(id); while (cur?.parent) { d++; cur = findNode(cur.parent.id); } return d; };
let dragId = null;
export function renderMenu() {
  const p = pane('menu');
  p.innerHTML = `<div class="pane-head"><h3>Menu de la publication</h3></div>
    <div class="note" style="margin:8px">Le menu est le sommaire affiché dans l’app : <b>onglets</b> › <b>groupes</b> › <b>documents</b>. Glissez les lignes (poignée ⠿) pour les réorganiser ; cliquez une ligne pour voir ses actions.</div>
    <div class="pane-body" id="tree"></div>
    <div class="pane-foot"><button class="sm" id="mTab">${icon('plus', 14)} Onglet</button><button class="sm" id="mGroup">${icon('plus', 14)} Groupe</button><button class="sm" id="mItem">${icon('plus', 14)} Document</button><button class="sm" id="mAuto" title="Ajouter tous les documents qui ne sont pas dans le menu">${icon('wand', 14)} Compléter</button></div>`;
  const tree = $('#tree', p);
  const rowFor = (n, depth) => {
    const kind = depth === 0 ? 'tab' : n.children ? 'group' : 'doc';
    const r = document.createElement('div'); r.className = `tree-row ${kind}`; r.style.marginLeft = depth * 14 + 'px'; r.dataset.id = n.id;
    const act = (a, ic, t) => `<button class="mini" data-a="${a}" title="${t}">${icon(ic, 15)}</button>`;
    r.innerHTML = `<div class="tr-main"><span class="grip">${icon('grip', 14)}</span><span class="kind">${kind === 'tab' ? 'onglet' : kind === 'group' ? 'groupe' : 'doc'}</span><textarea rows="1" aria-label="Titre" spellcheck="false">${esc(n.title)}</textarea></div>
      ${kind === 'doc' ? `<div class="tr-sub">${(() => { const dd = S.project.docs.find((x) => x.id === n.docId); return dd?.thumb && S.media.get(dd.thumb) ? `<img src="${mediaUrl(dd.thumb)}" alt="" title="Vignette du menu" style="width:22px;height:22px;object-fit:cover;border-radius:4px;vertical-align:middle;margin-right:6px">` : ''; })()}${esc(docTitle(n.docId))}</div>` : ''}
      <div class="tr-acts">${kind === 'doc' ? act('go', 'doc', 'Ouvrir ce document') : ''}${act('up', 'up', 'Monter')}${act('down', 'down', 'Descendre')}${act('in', 'indent', 'Mettre dans le groupe précédent')}${act('out', 'outdent', 'Sortir du groupe')}${kind !== 'doc' ? act('addg', 'plus', kind === 'tab' ? 'Ajouter un groupe ici' : 'Ajouter un sous-groupe') : ''}${act('del', 'close', 'Retirer du menu')}</div>`;
    const grip = r.querySelector('.grip'); grip.addEventListener('mousedown', () => { r.draggable = true; }); grip.addEventListener('mouseup', () => { r.draggable = false; });
    const ta = r.querySelector('textarea');
    const fit = () => { ta.style.height = '26px'; ta.style.height = Math.max(26, ta.scrollHeight) + 'px'; };
    requestAnimationFrame(fit);
    ta.addEventListener('input', () => { n.title = ta.value.replace(/\n/g, ' '); fit(); changed('menu'); });
    ta.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ta.blur(); } });
    ta.addEventListener('focus', () => { $$('.tree-row.sel', tree).forEach((x) => x.classList.remove('sel')); r.classList.add('sel'); });
    r.addEventListener('click', (e) => { const a = e.target.closest('button')?.dataset.a; if (a) menuAction(a, n.id); else if (!e.target.closest('textarea')) { $$('.tree-row.sel', tree).forEach((x) => x.classList.remove('sel')); r.classList.add('sel'); } });
    r.addEventListener('dragstart', (e) => { dragId = n.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', n.id); });
    r.addEventListener('dragend', () => { dragId = null; r.draggable = false; $$('.tree-row', tree).forEach((x) => x.classList.remove('drop-in', 'drop-before', 'drop-after')); });
    r.addEventListener('dragover', (e) => {
      if (S.dragDocId) { e.preventDefault(); const b = r.getBoundingClientRect(), y = (e.clientY - b.top) / b.height; r.classList.remove('drop-in', 'drop-before', 'drop-after'); r.classList.add(n.children && y > .25 && y < .75 ? 'drop-in' : y < .5 ? 'drop-before' : 'drop-after'); return; }
      if (!dragId || dragId === n.id) return; e.preventDefault();
      const b = r.getBoundingClientRect(), y = (e.clientY - b.top) / b.height; const canIn = !!n.children;
      r.classList.remove('drop-in', 'drop-before', 'drop-after');
      r.classList.add(canIn && y > .25 && y < .75 ? 'drop-in' : y < .5 ? 'drop-before' : 'drop-after');
    });
    r.addEventListener('dragleave', () => r.classList.remove('drop-in', 'drop-before', 'drop-after'));
    r.addEventListener('drop', (e) => {
      e.preventDefault();
      if (S.dragDocId) { // un document de l'onglet Docs déposé dans le menu
        const dd = S.project.docs.find((x) => x.id === S.dragDocId); const w = r.classList.contains('drop-in') ? 'in' : r.classList.contains('drop-before') ? 'before' : 'after'; S.dragDocId = null; if (!dd) return;
        const node = { id: uid(), title: dd.tocTitle || dd.title, docId: dd.id }; const f = findNode(n.id); if (!f) return;
        if (w === 'in' && n.children) n.children.push(node); else f.list.splice(f.i + (w === 'after' ? 1 : 0), 0, node);
        return menuChanged();
      }
      if (!dragId || dragId === n.id) return;
      const where = r.classList.contains('drop-in') ? 'in' : r.classList.contains('drop-before') ? 'before' : 'after';
      moveNode(dragId, n.id, where);
    });
    return r;
  };
  const walk = (nodes, depth) => nodes.forEach((n) => { tree.append(rowFor(n, depth)); if (n.children) walk(n.children, depth + 1); });
  if (!S.project.menu.length) tree.innerHTML = '<div class="empty">Menu vide. Ajoutez un onglet, puis des groupes et des documents.</div>';
  walk(S.project.menu, 0);
  $('#mTab', p).addEventListener('click', () => { S.project.menu.push({ id: uid(), title: 'Nouvel onglet', children: [] }); menuChanged(); });
  $('#mGroup', p).addEventListener('click', () => { const tab = S.project.menu.at(-1) || (S.project.menu.push({ id: uid(), title: S.project.meta.title, children: [] }), S.project.menu[0]); tab.children.push({ id: uid(), title: 'Nouveau groupe', children: [] }); menuChanged(); });
  $('#mItem', p).addEventListener('click', addMenuItem);
  $('#mAuto', p).addEventListener('click', () => {
    const inM = new Set(); const w = (ns) => ns.forEach((x) => { if (x.docId) inM.add(x.docId); if (x.children) w(x.children); }); w(S.project.menu);
    const missing = S.project.docs.filter((d) => !inM.has(d.id) && d.kind !== '18');
    if (!missing.length) return toast('Tous les documents sont déjà dans le menu.');
    const tab = S.project.menu.at(-1) || (S.project.menu.push({ id: uid(), title: S.project.meta.title, children: [] }), S.project.menu[0]);
    missing.forEach((d) => tab.children.push({ id: uid(), title: d.tocTitle || d.title, docId: d.id })); menuChanged(); toast(`${missing.length} document(s) ajouté(s) au menu.`);
  });
}
const menuChanged = () => { renderMenu(); renderDocs(); changed('menu'); };
function menuAction(a, id) {
  const f = findNode(id); if (!f) return; const { n, list, i } = f;
  if (a === 'go') { const di = S.project.docs.findIndex((d) => d.id === n.docId); if (di >= 0) selectDoc(di); return; }
  if (a === 'del') { list.splice(i, 1); return menuChanged(); }
  if (a === 'addg') { (n.children ||= []).push({ id: uid(), title: 'Nouveau groupe', children: [] }); return menuChanged(); }
  if (a === 'up' && i > 0) { [list[i - 1], list[i]] = [list[i], list[i - 1]]; }
  if (a === 'down' && i < list.length - 1) { [list[i + 1], list[i]] = [list[i], list[i + 1]]; }
  if (a === 'in') { const prev = list[i - 1]; if (prev?.children && depthOf(prev.id) < 2 && (n.children ? depthOf(prev.id) < 1 : true)) { list.splice(i, 1); prev.children.push(n); } else toast('Placez d’abord un groupe juste au-dessus.'); }
  if (a === 'out') { const par = f.parent; if (par) { const g = findNode(par.id); if (g.parent || g.list !== S.project.menu) { list.splice(i, 1); g.list.splice(g.i + 1, 0, n); } else toast('Un onglet ne peut pas sortir.'); } }
  menuChanged();
}
function moveNode(srcId, dstId, where) {
  const s = findNode(srcId), d = findNode(dstId); if (!s || !d) return;
  // pas de déplacement d'un nœud dans ses propres descendants
  const inside = (n, id) => n.children?.some((c) => c.id === id || inside(c, id));
  if (inside(s.n, dstId)) return toast('Impossible de déplacer un élément dans lui-même.');
  s.list.splice(s.i, 1);
  const d2 = findNode(dstId);
  if (where === 'in') (d2.n.children ||= []).push(s.n);
  else d2.list.splice(d2.i + (where === 'after' ? 1 : 0), 0, s.n);
  menuChanged();
}
async function addMenuItem() {
  const opts = S.project.docs.map((d, i) => [d.id, `${i + 1}. ${d.title}`]);
  const groups = []; const walk = (ns, depth) => ns.forEach((n) => { if (n.children) { groups.push([n.id, '— '.repeat(depth) + n.title]); walk(n.children, depth + 1); } }); walk(S.project.menu, 0);
  if (!groups.length) return toast('Créez d’abord un onglet ou un groupe.');
  const r = await dialog(`<h3>Ajouter un document au menu</h3>${select('Document', 'f_doc', opts, doc()?.id)}${select('Dans', 'f_grp', groups, groups.at(-1)[0])}${field('Titre dans le menu (facultatif)', 'f_t', '')}`);
  if (r !== 'ok') return;
  const g = findNode(document.getElementById('f_grp').value).n, did = document.getElementById('f_doc').value;
  g.children.push({ id: uid(), title: val('f_t') || docTitle(did), docId: did }); menuChanged();
}

// ------------------------------------------------------------------------------------------------ MÉDIAS
export function insertMediaInDoc(name) {
  const m = S.media.get(name); if (!m) return;
  S.editor.restoreSelection?.(); S.editor.insertImage({ fileName: name, width: m.width, height: m.height, alt: m.label || '' });
  if (m.caption) S.editor.setImageCaption?.(name, m.caption);
  toast('Image insérée dans le document.'); document.body.classList.remove('side-open');
}
export function selectMedia(name) { S.sel.image = name; emit('selection'); emit('inspector', 'image'); }
export function renderMedia() {
  const p = pane('media');
  const imgs = [...S.media.values()].filter((m) => m.mime.startsWith('image/'));
  p.innerHTML = `<div class="pane-head"><h3>Images <small style="color:var(--fg-2);font-weight:400">(${imgs.length})</small></h3><button class="btn" id="addImg">${icon('plus')}<span>Ajouter</span></button></div><div class="pane-body" id="mlist"></div>
    <div class="pane-foot"><span class="hint" style="font-size:12px;color:var(--fg-2)"><b>+</b> ou double-clic : insère l’image dans le document (au curseur). Vous pouvez aussi la <b>glisser</b> dans le texte. Cliquez une image pour régler description, légende, crédit… (panneau de droite).</span></div>`;
  const ul = $('#mlist', p);
  if (!imgs.length) ul.innerHTML = '<div class="empty">Aucune image. Ajoutez-en ici, ou avec le bouton « Image » de l’éditeur.</div>';
  imgs.sort((a, b) => a.name.localeCompare(b.name)).forEach((m) => {
    const r = document.createElement('div'); r.className = 'row' + (S.sel.image === m.name ? ' active' : ''); r.draggable = true; r.title = 'Glissez dans le document pour l’insérer';
    r.innerHTML = `<img class="thumb" src="${mediaUrl(m.name)}" alt=""><span class="t"><b>${esc(m.label || m.name)}</b><small>${esc(m.name)} · ${m.width || '?'}×${m.height || '?'}</small></span>
      <span class="acts show"><button class="mini" data-a="ins" title="Insérer dans le document à la position du curseur">${icon('plus', 16)}</button><button class="mini" data-a="dl" title="Télécharger l’image">${icon('download', 15)}</button><button class="mini" data-a="del" title="Supprimer l’image">${icon('trash', 15)}</button></span>`;
    r.addEventListener('dragstart', (e) => { e.dataTransfer.setData('application/x-jw-media', m.name); e.dataTransfer.setData('text/plain', m.name); e.dataTransfer.effectAllowed = 'copy'; });
    r.addEventListener('click', async (e) => {
      const a = e.target.closest('button')?.dataset.a;
      if (a === 'ins') return insertMediaInDoc(m.name);
      if (a === 'dl') { const { downloadMedia } = await import('./project.js'); return downloadMedia(m.name); }
      if (a === 'del') { if (confirm(`Supprimer « ${m.name} » ?`)) { const { removeMedia } = await import('./project.js'); await removeMedia(m.name); } return; }
      selectMedia(m.name);
    });
    r.addEventListener('dblclick', () => insertMediaInDoc(m.name)); ul.append(r);
  });
  const ml = S.project.mediaLinks || [];
  const sec = document.createElement('div');
  sec.innerHTML = `<div class="pane-head" style="border-top:1px solid var(--line)"><h3>Vidéos et audios <small style="color:var(--fg-2);font-weight:400">(${ml.length})</small></h3><button class="btn" id="addVid">${icon('plus')}<span>Catalogue</span></button></div>`;
  ml.forEach((x) => {
    const r = document.createElement('div'); r.className = 'row'; r.draggable = true; r.title = 'Glissez dans le document pour insérer le lien';
    r.addEventListener('dragstart', (e) => { e.dataTransfer.setData('application/x-jw-vid', x.id); e.dataTransfer.setData('text/plain', x.title || ''); e.dataTransfer.effectAllowed = 'copy'; });
    r.innerHTML = `${x.thumb ? `<img class="thumb" src="${esc(x.thumb)}" alt="" style="width:56px;height:32px">` : `<span class="thumb" style="width:56px;height:32px;display:grid;place-items:center">${x.audio ? '♪' : '▶'}</span>`}<span class="t"><b>${esc(x.title)}</b><small>${x.audio ? 'Audio' : 'Vidéo'}</small></span>
      <span class="acts show"><button class="mini" data-a="ins" title="Insérer le lien dans le document">${icon('link', 15)}</button>${(x.files || []).length ? '<button class="mini" data-a="dl" title="Télécharger"></button>' : ''}<button class="mini" data-a="del" title="Retirer de la liste">${icon('trash', 15)}</button></span>`;
    r.addEventListener('click', async (e) => {
      const a = e.target.closest('button')?.dataset.a; if (!a) return;
      if (a === 'ins') { S.editor.restoreSelection?.(); S.editor.applyLink({ type: 'video', video: x.href, text: S.editor.selectedText?.() || x.title }); toast('Lien inséré.'); }
      if (a === 'dl') { const { openDownload } = await import('./jwapi.js'); openDownload(x.files[0].url); }
      if (a === 'del') { S.project.mediaLinks = ml.filter((y) => y.id !== x.id); changed('medialinks'); renderMedia(); }
    });
    sec.append(r);
  });
  p.querySelector('.pane-foot').before(sec);
  $('#addVid', p).addEventListener('click', async () => { const { openCatalog } = await import('./library.js'); openCatalog({ tab: 'video' }); });
  $('#addImg', p).addEventListener('click', async () => {
    const files = await pickFile('image/*', true); if (!files.length) return;
    for (const f of files) { const name = nextImageName(extOf(f)); await addMedia(name, new Uint8Array(await f.arrayBuffer())); }
    toast(`${files.length} image(s) ajoutée(s).`);
  });
}

// ------------------------------------------------------------------------------------------------ EXTRAITS
export function renderExtracts() {
  const p = pane('extracts'); const xs = S.project.extracts;
  p.innerHTML = `<div class="pane-head"><h3>Extraits <small style="color:var(--fg-2);font-weight:400">(${xs.length})</small></h3><button class="btn" id="addX">${icon('plus')}<span>Nouveau</span></button><button class="btn" id="catX" title="Choisir dans une publication du catalogue">${icon('globe')}<span>Catalogue</span></button></div>
    <div class="note" style="margin:8px">Un <b>extrait</b> est le texte qui s’affiche quand on touche un renvoi vers une autre publication ou la Bible. Créez-le ici, puis <b>glissez-le</b> dans le texte (ou <b>Lien › Extrait</b>).</div><div class="pane-body" id="xlist"></div>`;
  const ul = $('#xlist', p);
  if (!xs.length) ul.innerHTML = '<div class="empty">Aucun extrait.</div>';
  xs.forEach((x) => {
    const r = document.createElement('div'); r.className = 'row'; r.draggable = true; r.title = 'Glissez dans le document pour insérer un lien vers cet extrait';
    r.addEventListener('dragstart', (e) => { e.dataTransfer.setData('application/x-jw-xt', x.id); e.dataTransfer.setData('text/plain', x.location || ''); e.dataTransfer.effectAllowed = 'copy'; });
    r.innerHTML = `<span class="t"><b>${esc(x.location || '(sans référence)')}</b><small>${esc(x.title || '')} · ${x.kind === 'bible' ? 'Bible' : 'Publication'}</small></span><span class="acts"><button class="mini" data-a="ins" title="Insérer un lien vers cet extrait">${icon('link', 15)}</button><button class="mini" data-a="del" title="Supprimer">${icon('trash', 15)}</button></span>`;
    r.addEventListener('click', async (e) => {
      const a = e.target.closest('button')?.dataset.a;
      if (a === 'del') { S.project.extracts = S.project.extracts.filter((y) => y.id !== x.id); renderExtracts(); return changed('extracts'); }
      if (a === 'ins') { S.editor.restoreSelection(); S.editor.applyLink({ type: 'xt', xt: x.id, text: S.editor.selectedText() || x.location }); return toast('Lien d’extrait inséré.'); }
      await editExtract(x); renderExtracts();
    });
    ul.append(r);
  });
  $('#addX', p).addEventListener('click', async () => { const x = await editExtract(null); if (x) renderExtracts(); });
  $('#catX', p).addEventListener('click', async () => { const { openCatalog } = await import('./library.js'); await openCatalog({ tab: 'pubs' }); renderExtracts(); });
}

// ------------------------------------------------------------------------------------------------ RECHERCHE
const plain = (h) => h.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
export function renderSearch() {
  const p = pane('search'); const prev = $('#sq', p)?.value || '';
  p.innerHTML = `<div class="pane-head"><h3>Rechercher</h3></div><div style="padding:8px"><input id="sq" placeholder="Mot ou expression dans toute la publication…" value="${esc(prev)}" style="width:100%;height:34px;border:1px solid var(--line);border-radius:8px;padding:0 10px;background:var(--bg)"></div><div class="pane-body" id="sres"></div>`;
  const run = () => {
    flush(); const q = $('#sq', p).value.trim().toLowerCase(); const out = $('#sres', p); out.innerHTML = '';
    if (q.length < 2) return;
    let total = 0;
    S.project.docs.forEach((d, i) => {
      const t = plain(d.html); const low = t.toLowerCase(); let c = 0, at = -1, first = -1;
      while ((at = low.indexOf(q, at + 1)) >= 0) { if (first < 0) first = at; c++; }
      const inTitle = (d.title || '').toLowerCase().includes(q); if (!c && !inTitle) return; total += c;
      const r = document.createElement('div'); r.className = 'row';
      const snip = first >= 0 ? esc(t.slice(Math.max(0, first - 30), first)) + '<mark>' + esc(t.slice(first, first + q.length)) + '</mark>' + esc(t.slice(first + q.length, first + q.length + 50)) : '';
      r.innerHTML = `<span class="n">${i + 1}</span><span class="t"><b>${esc(d.title)}</b><small>${c} résultat(s) · ${snip}</small></span>`;
      r.addEventListener('click', () => { selectDoc(i); setTimeout(() => { S.editor.findNext($('#sq').value.trim()); }, 80); document.body.classList.remove('side-open'); }); out.append(r);
    });
    if (!out.children.length) out.innerHTML = '<div class="empty">Aucun résultat.</div>'; else { const h = document.createElement('div'); h.className = 'hint'; h.style.cssText = 'padding:4px 10px;color:var(--fg-2);font-size:12px'; h.textContent = `${total} occurrence(s)`; out.prepend(h); }
  };
  $('#sq', p).addEventListener('input', run); if (prev) run();
}

function initResize() {
  const h = $('#sideResize'); const w = +localStorage.getItem('jwc.sideW') || 0; if (w) document.documentElement.style.setProperty('--side-w', w + 'px');
  h.addEventListener('pointerdown', (e) => {
    e.preventDefault(); h.setPointerCapture(e.pointerId); h.classList.add('drag');
    const move = (ev) => { const x = Math.min(720, Math.max(260, ev.clientX - $('#rail').getBoundingClientRect().right)); document.documentElement.style.setProperty('--side-w', x + 'px'); localStorage.setItem('jwc.sideW', x); };
    const up = () => { h.classList.remove('drag'); h.removeEventListener('pointermove', move); h.removeEventListener('pointerup', up); };
    h.addEventListener('pointermove', move); h.addEventListener('pointerup', up);
  });
}
export function renderStruct() {
  const p = pane('struct'); if (!S.project) return; const prof = profileOf(S.project.meta);
  p.innerHTML = `<div class="pane-head"><h3>${esc(prof.label)}</h3></div><div class="note" style="margin:8px">${esc(prof.desc)}</div><div class="pane-body" id="stbody"></div>`;
  const body = $('#stbody', p);
  if ((prof.actions || []).length) {
    const box = document.createElement('div'); box.style.cssText = 'display:flex;flex-direction:column;gap:6px;padding:4px 2px 10px';
    prof.actions.forEach((a) => { const b = document.createElement('button'); b.className = 'btn'; b.style.justifyContent = 'flex-start'; b.innerHTML = `${icon('plus', 16)}<span style="display:inline">${esc(a.label)}</span>`; b.addEventListener('click', () => { flush(); a.run(); toast('Fait.'); }); box.append(b); });
    body.append(box);
  }
  const m = S.project.meta; const info = document.createElement('div'); info.className = 'note';
  info.innerHTML = `<b>${esc(m.symbol)}</b> · ${m.year}${m.issueTagNumber ? ' · édition ' + String(m.issueTagNumber).slice(0, 6) : ''} · ${S.project.docs.length} document(s)<br>Catégorie : ${esc(m.publicationType)} (${esc(m.categorySymbol)})`; body.append(info);
  if (prof.struct) prof.struct(body, { $, toast });
}
// ------------------------------------------------------------------------------------------------ BLOCS (palette à glisser)
export function renderBlocks() {
  const p = pane('blocks'); if (!S.project) return; const prof = profileOf(S.project.meta); const oldQ = $('#blkQ', p)?.value || '';
  const d = S.project.docs[S.index]; const col = wtColorOf(S.editor?.getHtml?.() || d?.html || '');
  const items = [...(prof.insert || []).map((it) => ({ label: it.label, html: it.html, run: it.run, icon: it.icon })), ];
  const row = (it) => { const r = document.createElement('div'); r.className = 'blk-row'; r.draggable = true; r.title = it.hint || ''; r.innerHTML = `<span class="gr">⠿</span><span class="bl"><b>${esc(it.label)}</b>${it.hint ? `<small>${esc(it.hint)}</small>` : ''}</span>`;
    r.addEventListener('dragstart', (e) => { S.dragBlock = it; e.dataTransfer.effectAllowed = 'copy'; e.dataTransfer.setData('application/x-jw-block', '1'); e.dataTransfer.setData('text/plain', it.label); });
    r.addEventListener('dragend', () => { setTimeout(() => { S.dragBlock = null; }, 50); });
    r.addEventListener('click', () => { if (it.run) return it.run(); const html = typeof it.html === 'function' ? it.html() : it.html; if (it.inline) return S.editor.insertInline(html); S.editor.insertHtml(html); });
    return r; };
  p.innerHTML = `<div class="pane-head"><h3>Blocs</h3></div><div style="padding:0 8px 6px"><input id="blkQ" type="search" placeholder="Rechercher un bloc ou une balise…" aria-label="Rechercher un bloc" style="width:100%"></div><div class="note" style="margin:0 8px 8px">Glissez un bloc dans le document (un trait bleu montre l’endroit), ou cliquez pour l’insérer sous le curseur. Les balises « dans le texte » s’appliquent à la sélection.</div><div class="pane-body" id="blkBody"></div>`;
  const body = $('#blkBody', p); const open = new Set(JSON.parse(localStorage.getItem('jwc.blkOpen') || '["spec","livre","titres","texte"]')); if (prof.id === 'watchtower' && !localStorage.getItem('jwc.blkOpen')) open.add('wt');
  const cats = [...(items.length ? [{ id: 'spec', label: `${prof.label} — éléments spécifiques`, items }] : []), ...blockCatalog({ c: col || 'coral-500' }, () => S.editor)];
  const draw = () => {
    const q = $('#blkQ', p).value.trim().toLowerCase(); body.innerHTML = '';
    for (const cat of cats) {
      const list = cat.items.filter((it) => !q || `${it.label} ${it.hint || ''}`.toLowerCase().includes(q)); if (!list.length) continue;
      const h = document.createElement('div'); h.className = 'blk-h blk-cat'; const isOpen = q || open.has(cat.id); if (isOpen) h.classList.add('open');
      h.innerHTML = `<span>${esc(cat.label)}</span><small>${list.length}</small>`;
      h.addEventListener('click', () => { if (q) return; open.has(cat.id) ? open.delete(cat.id) : open.add(cat.id); localStorage.setItem('jwc.blkOpen', JSON.stringify([...open])); draw(); });
      body.append(h); if (isOpen) list.forEach((it) => body.append(row(it)));
    }
    if (!body.children.length) body.innerHTML = '<div class="empty">Aucun bloc ne correspond.</div>';
  };
  $('#blkQ', p).value = oldQ; $('#blkQ', p).addEventListener('input', draw); draw();
}
export function initSidebar() {
  initResize();
  $$('#rail button').forEach((b) => b.addEventListener('click', async () => { if (b.dataset.tab === 'catalog') { const { openCatalog } = await import('./library.js'); return openCatalog(); } showTab(b.dataset.tab); }));
  const all = () => { renderDocs(); renderBlocks(); renderMenu(); renderMedia(); renderExtracts(); renderSearch(); renderStruct(); };
  const G = (fn) => (...a) => { if (S.project) fn(...a); };
  on('project', G(all)); on('doc', G(() => { renderDocs(); renderBlocks(); })); on('menu', G(renderMenu)); on('media', G(() => { renderMedia(); renderMenu(); })); on('selection', G(() => { if (pane('media').classList.contains('active')) renderMedia(); }));
  on('extracts', G(renderExtracts)); on('medialinks', G(renderMedia));
  on('changed', G((w) => { if (w === 'docmeta') renderDocs(); }));
}
