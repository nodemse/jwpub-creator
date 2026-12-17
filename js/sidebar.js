// Panneau de gauche : Documents, Menu (groupes), Médias, Extraits, Recherche.
import { S, on, emit, changed, uid, esc, doc } from './state.js';
import { $, $$, dialog, val, field, select, toast, pickFile, area } from './ui.js';
import { icon } from './icons.js';
import { DOC_CLASSES, docClassLabel } from './catalog.js';
import { selectDoc, newDoc, removeDocAt, flush, loadDoc, mediaUrl, addMedia, extOf, nextImageName, docTitle } from './project.js';
import { editExtract } from './links.js';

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
    r.innerHTML = `<span class="n">${i + 1}</span><span class="t"><b>${esc(d.title || '(sans titre)')}</b><small>${esc(docClassLabel(d.kind))}${inMenu(d) ? '' : ' · hors menu'}</small></span>
      <span class="acts"><button class="mini" data-a="up" title="Monter">${icon('up', 15)}</button><button class="mini" data-a="down" title="Descendre">${icon('down', 15)}</button><button class="mini" data-a="dup" title="Dupliquer">${icon('copy', 15)}</button><button class="mini" data-a="del" title="Supprimer">${icon('trash', 15)}</button></span>`;
    r.addEventListener('click', (e) => { const a = e.target.closest('button')?.dataset.a; a ? docAction(a, i) : (selectDoc(i), document.body.classList.remove('side-open')); });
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
    <div class="note" style="margin:8px">Le menu est le sommaire affiché dans l’app : <b>onglets</b> › <b>groupes</b> › <b>documents</b>. Glissez les lignes pour les réorganiser.</div>
    <div class="pane-body" id="tree"></div>
    <div class="pane-foot"><button class="sm" id="mTab">${icon('plus', 14)} Onglet</button><button class="sm" id="mGroup">${icon('plus', 14)} Groupe</button><button class="sm" id="mItem">${icon('plus', 14)} Document</button><button class="sm" id="mAuto" title="Ajouter tous les documents qui ne sont pas dans le menu">${icon('wand', 14)} Compléter</button></div>`;
  const tree = $('#tree', p);
  const rowFor = (n, depth) => {
    const kind = depth === 0 ? 'tab' : n.children ? 'group' : 'doc';
    const r = document.createElement('div'); r.className = `tree-row ${kind}`; r.style.marginLeft = depth * 16 + 'px'; r.draggable = true; r.dataset.id = n.id;
    r.innerHTML = `<span class="grip">${icon('grip', 14)}</span><span class="kind">${kind === 'tab' ? 'onglet' : kind === 'group' ? 'groupe' : 'doc'}</span><input value="${esc(n.title)}" aria-label="Titre">
      ${kind === 'doc' ? `<button class="mini" data-a="go" title="Ouvrir : ${esc(docTitle(n.docId))}">${icon('doc', 15)}</button>` : ''}
      <button class="mini" data-a="up" title="Monter">${icon('up', 15)}</button><button class="mini" data-a="down" title="Descendre">${icon('down', 15)}</button>
      <button class="mini" data-a="in" title="Mettre dans le groupe précédent">${icon('indent', 15)}</button><button class="mini" data-a="out" title="Sortir du groupe">${icon('outdent', 15)}</button>
      <button class="mini" data-a="del" title="Retirer du menu">${icon('close', 14)}</button>`;
    r.querySelector('input').addEventListener('input', (e) => { n.title = e.target.value; changed('menu'); });
    r.addEventListener('click', (e) => { const a = e.target.closest('button')?.dataset.a; if (a) menuAction(a, n.id); });
    r.addEventListener('dragstart', (e) => { dragId = n.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', n.id); });
    r.addEventListener('dragend', () => { dragId = null; $$('.tree-row', tree).forEach((x) => x.classList.remove('drop-in', 'drop-before', 'drop-after')); });
    r.addEventListener('dragover', (e) => {
      if (!dragId || dragId === n.id) return; e.preventDefault();
      const b = r.getBoundingClientRect(), y = (e.clientY - b.top) / b.height; const canIn = !!n.children;
      r.classList.remove('drop-in', 'drop-before', 'drop-after');
      r.classList.add(canIn && y > .25 && y < .75 ? 'drop-in' : y < .5 ? 'drop-before' : 'drop-after');
    });
    r.addEventListener('dragleave', () => r.classList.remove('drop-in', 'drop-before', 'drop-after'));
    r.addEventListener('drop', (e) => {
      e.preventDefault(); if (!dragId || dragId === n.id) return;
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
export function selectMedia(name) { S.sel.image = name; emit('selection'); emit('inspector', 'image'); }
export function renderMedia() {
  const p = pane('media');
  const imgs = [...S.media.values()].filter((m) => m.mime.startsWith('image/'));
  p.innerHTML = `<div class="pane-head"><h3>Images <small style="color:var(--fg-2);font-weight:400">(${imgs.length})</small></h3><button class="btn" id="addImg">${icon('plus')}<span>Ajouter</span></button></div><div class="pane-body" id="mlist"></div>
    <div class="pane-foot"><span class="hint" style="font-size:12px;color:var(--fg-2)">Cliquez une image pour modifier sa description, sa légende, son crédit et ses réglages (panneau de droite). La couverture se règle dans « Publication ».</span></div>`;
  const ul = $('#mlist', p);
  if (!imgs.length) ul.innerHTML = '<div class="empty">Aucune image. Ajoutez-en ici, ou avec le bouton « Image » de l’éditeur.</div>';
  imgs.sort((a, b) => a.name.localeCompare(b.name)).forEach((m) => {
    const r = document.createElement('div'); r.className = 'row' + (S.sel.image === m.name ? ' active' : '');
    r.innerHTML = `<img class="thumb" src="${mediaUrl(m.name)}" alt=""><span class="t"><b>${esc(m.label || m.name)}</b><small>${esc(m.name)} · ${m.width || '?'}×${m.height || '?'}</small></span>`;
    r.addEventListener('click', () => selectMedia(m.name)); ul.append(r);
  });
  $('#addImg', p).addEventListener('click', async () => {
    const files = await pickFile('image/*', true); if (!files.length) return;
    for (const f of files) { const name = nextImageName(extOf(f)); await addMedia(name, new Uint8Array(await f.arrayBuffer())); }
    toast(`${files.length} image(s) ajoutée(s).`);
  });
}

// ------------------------------------------------------------------------------------------------ EXTRAITS
export function renderExtracts() {
  const p = pane('extracts'); const xs = S.project.extracts;
  p.innerHTML = `<div class="pane-head"><h3>Extraits <small style="color:var(--fg-2);font-weight:400">(${xs.length})</small></h3><button class="btn" id="addX">${icon('plus')}<span>Nouveau</span></button></div>
    <div class="note" style="margin:8px">Un <b>extrait</b> est le texte qui s’affiche quand on touche un renvoi vers une autre publication ou la Bible. Créez-le ici, puis utilisez <b>Lien › Extrait</b> dans le texte.</div><div class="pane-body" id="xlist"></div>`;
  const ul = $('#xlist', p);
  if (!xs.length) ul.innerHTML = '<div class="empty">Aucun extrait.</div>';
  xs.forEach((x) => {
    const r = document.createElement('div'); r.className = 'row';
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

export function initSidebar() {
  $$('#rail button').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
  const all = () => { renderDocs(); renderMenu(); renderMedia(); renderExtracts(); renderSearch(); };
  on('project', all); on('doc', () => { renderDocs(); }); on('menu', renderMenu); on('media', renderMedia); on('selection', () => { if (pane('media').classList.contains('active')) renderMedia(); });
  on('extracts', renderExtracts);
  on('changed', (w) => { if (w === 'docmeta') renderDocs(); });
}
