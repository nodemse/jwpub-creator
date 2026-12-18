// Panneau de droite : propriétés du document, de l'image sélectionnée, du lien sélectionné et de la publication.
import { S, on, emit, changed, esc, doc } from './state.js';
import { $, $$, dialog, val, field, select, area, check, toast, pickFile } from './ui.js';
import { icon } from './icons.js';
import { DOC_CLASSES, CATEGORIES, ATTRIBUTES, IMAGE_CATEGORIES, categoryFor } from './catalog.js';
import { mediaUrl, saveMedia, addMedia, removeMedia, extOf, fitImage, loadDoc, flush, docTitle, downloadMedia, setDocThumb, clearDocThumb, setPubSquare, setPubWide, clearPubImages, pubSquareName, pubWideName } from './project.js';
import { WT_HUES, WT_SHADES, wtColorOf, wtRecolor } from './profiles.js';
import { editLinkElement, editExtract } from './links.js';

let tab = 'doc';
const body = () => $('#inspector .insp-body');
export function showInspector(t) { tab = t; refresh(); document.body.classList.add('insp-open'); }

function bind(root, map) {
  for (const [id, fn] of Object.entries(map)) {
    const el = root.querySelector('#' + id); if (!el) continue;
    const ev = el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input';
    el.addEventListener(ev, () => fn(el.type === 'checkbox' ? el.checked : el.value));
  }
}

// ------------------------------------------------------------------------------------------------ Document
function renderDoc(root) {
  const d = doc(); if (!d) return;
  const D = (k) => d[k] ?? '';
  root.innerHTML = `<h4>Titres</h4>
    ${field('Titre du document', 'd_title', D('title'))}
    ${field('Titre dans le menu', 'd_toc', D('tocTitle'), { hint: 'Vide = identique au titre.' })}
    ${field('Sur-titre (contexte)', 'd_ctx', D('contextTitle'), { hint: 'ex. « SEMAINE DU 7 AU 13 DÉCEMBRE ».' })}
    ${field('Titre vedette', 'd_ft', D('featureTitle'))}
    <div class="two">${field('Sous-titre', 'd_sub', D('subtitle'))}${field('Sous-titre vedette', 'd_fsub', D('featureSubtitle'))}</div>
    <h4>Vignette dans le menu</h4>
    <div class="thumbbox">${d.thumb && S.media.get(d.thumb) ? `<img class="preview" style="width:120px;height:120px;object-fit:cover;border-radius:6px" src="${mediaUrl(d.thumb)}" alt="">` : '<div class="note">Aucune image carrée. Elle s’affichera à côté du titre dans le menu de la publication.</div>'}
      <div class="two" style="margin-top:6px"><button class="btn" id="d_thumb">${icon('image', 16)}<span>${d.thumb ? 'Remplacer…' : 'Ajouter une image…'}</span></button>${d.thumb ? `<button class="btn" id="d_thumb_dl">${icon('download', 16)}<span>Télécharger</span></button>` : '<span></span>'}</div>
      ${d.thumb ? `<button class="btn" id="d_thumb_rm" style="width:100%;margin-top:6px;color:var(--danger)">${icon('trash', 16)}<span>Retirer la vignette</span></button>` : ''}
      <div class="note">Image carrée : l’image choisie est recadrée au centre et réduite à 600 × 600 px.</div></div>
    <h4>Classification</h4>
    ${select('Classe du document', 'd_kind', [...DOC_CLASSES, ...(DOC_CLASSES.some((c) => c[0] === String(d.kind)) ? [] : [[d.kind, `Classe ${d.kind}`]])], d.kind)}
    <div class="two">${field('Type', 'd_type', D('type') || 0, { type: 'number' })}${field('Présentation', 'd_pres', d.preferredPresentation || 'text')}</div>
    <div class="two">${field('N° de section', 'd_sec', D('sectionNumber'), { type: 'number' })}${field('N° de chapitre', 'd_chap', D('chapterNumber'), { type: 'number' })}</div>
    <div class="two">${field('Première page', 'd_p1', D('firstPage'), { type: 'number' })}${field('Dernière page', 'd_p2', D('lastPage'), { type: 'number' })}</div>
    ${String(d.kind) === '40' ? `<h4>Couleur de l’article</h4><div id="wtc"></div><div class="note">Change d’un coup le bandeau de dates, les filets, « En bref » et les encadrés. Les numéros officiels utilisent surtout les nuances 500 et 600.</div>` : ''}
    <h4>Identifiant</h4>
    ${field('Identifiant MEPS du document', 'd_meps', D('mepsDocumentId'), { type: 'number', placeholder: 'automatique', hint: 'Sert dans les liens entre publications. Vide = numéro automatique.' })}
    <div class="note">${S.project.docs.length} document(s) · position ${S.index + 1}</div>`;
  $('#d_thumb', root).addEventListener('click', async () => { const f = await pickFile('image/*'); if (!f) return; await setDocThumb(d, f); renderDoc(root); toast('Vignette enregistrée.'); });
  $('#d_thumb_dl', root)?.addEventListener('click', () => downloadMedia(d.thumb, `${(d.title || 'document').replace(/[^\w\-]+/g, '_').slice(0, 40)}_vignette.jpg`));
  $('#d_thumb_rm', root)?.addEventListener('click', async () => { await clearDocThumb(d); renderDoc(root); });
  if ($('#wtc', root)) drawColors($('#wtc', root));
  function drawColors(box) {
    const cur = wtColorOf(d.html);
    box.innerHTML = `<div class="wtc-prev jwac"><div class="du-bgColor--${cur}" style="color:#fff;font-weight:700;font-size:12px;padding:5px 9px">4-10 JANVIER 2027</div>
      <div class="du-borderStyle-inlineStart--solid du-borderWidth--2 du-borderColor--${cur}" style="margin:6px 0;padding:2px 8px;font-size:12px"><b>EN BREF</b> Aperçu de la barre</div>
      <div class="du-borderStyle-top--solid du-borderWidth--10 du-borderColor--${cur}" style="padding:4px 8px;font-size:12px;background:${/^(gold|indigo)-[5-9]00$/.test(cur) ? '#f4f2f0' : 'transparent'}">Encadré d’information</div></div>
      <div class="wtc-cur">Actuelle : <b>${cur}</b></div>
      <div class="wtc-grid jwac">${WT_HUES.map((h) => `<span class="wtc-h">${h}</span>${WT_SHADES.map((n) => `<button type="button" class="wtc-s du-bgColor--${h}-${n}${cur === h + '-' + n ? ' on' : ''}" data-c="${h}-${n}" title="${h}-${n}"></button>`).join('')}`).join('')}</div>`;
    box.querySelectorAll('.wtc-s').forEach((b) => b.addEventListener('click', () => { flush(); d.html = wtRecolor(d.html, b.dataset.c); loadDoc(); changed('docs'); drawColors(box); }));
  }
  const set = (k, num) => (v) => { d[k] = num ? (v === '' ? null : +v) : v; if (!num && v === '') d[k] = null; changed('docmeta'); emit('docmeta'); };
  bind(root, {
    d_title: (v) => { d.title = v; d.titleManual = !!v; changed('docmeta'); }, d_toc: (v) => { d.tocTitle = v || null; d.tocManual = !!v; changed('docmeta'); emit('docmeta'); }, d_ctx: set('contextTitle'), d_ft: set('featureTitle'), d_sub: set('subtitle'), d_fsub: set('featureSubtitle'),
    d_kind: (v) => { flush(); d.kind = v; loadDoc(); changed('docmeta'); },
    d_type: set('type', true), d_pres: (v) => { d.preferredPresentation = v || 'text'; changed(); }, d_sec: set('sectionNumber', true), d_chap: set('chapterNumber', true), d_p1: set('firstPage', true), d_p2: set('lastPage', true), d_meps: set('mepsDocumentId', true),
  });
}

// ------------------------------------------------------------------------------------------------ Image
function renderImage(root) {
  const name = S.sel.image; const m = name && S.media.get(name);
  if (!m) { root.innerHTML = '<div class="empty">Cliquez sur une image du texte, ou choisissez-en une dans l’onglet « Médias ».</div>'; return; }
  const inDoc = !!S.editor.getHtml().includes(`jwpub-media://${name}`);
  root.innerHTML = `<img class="preview" src="${mediaUrl(name)}" alt="">
    <div class="note"><b>${esc(name)}</b><br>${m.width || '?'} × ${m.height || '?'} px · ${(m.bytes.length / 1024).toFixed(0)} Ko · ${esc(m.mime)}</div>
    ${area('Description (texte alternatif)', 'i_label', m.label || '', { rows: 2, hint: 'Lue par les lecteurs d’écran.' })}
    ${inDoc ? area('Légende', 'i_cap', S.editor.getImageCaption(name), { rows: 2 }) : area('Légende', 'i_cap', m.caption || '', { rows: 2 })}
    ${field('Crédit photo / illustration', 'i_credit', m.creditLine || '')}
    <h4>Réglages</h4>
    ${select('Catégorie de l’image', 'i_cat', IMAGE_CATEGORIES, m.categoryType ?? 8)}
    ${field('Contrainte de taille', 'i_size', m.sizeConstraint || '', { placeholder: 'aucune', hint: 'ex. « w »  ou  « t »  (facultatif)' })}
    ${check('Désactiver le zoom au toucher', 'i_zoom', m.suppressZoom)}
    <button class="btn" id="i_dl" style="width:100%;margin-bottom:8px">${icon('download', 16)}<span>Télécharger l’image</span></button>
    <div class="two"><button class="btn" id="i_replace">${icon('replace', 16)}<span>Remplacer</span></button>${inDoc ? `<button class="btn" id="i_remove" style="color:var(--danger)">${icon('trash', 16)}<span>Retirer du texte</span></button>` : `<button class="btn" id="i_insert">${icon('plus', 16)}<span>Insérer au curseur</span></button>`}</div>
    <button class="btn" id="i_delete" style="margin-top:8px;width:100%;color:var(--danger)">${icon('trash', 16)}<span>Supprimer l’image de la publication</span></button>`;
  const upd = (k, post) => (v) => { m[k] = v; saveMedia(name); changed(); post && post(v); };
  bind(root, {
    i_label: upd('label'), i_credit: upd('creditLine'), i_cat: (v) => { m.categoryType = +v; saveMedia(name); changed(); }, i_size: upd('sizeConstraint'), i_zoom: upd('suppressZoom'),
    i_cap: (v) => { m.caption = v; saveMedia(name); if (inDoc) S.editor.setImageCaption(name, v); changed(); },
  });
  $('#i_dl', root).addEventListener('click', () => downloadMedia(name));
  $('#i_replace', root).addEventListener('click', async () => {
    const f = await pickFile('image/*'); if (!f) return;
    await addMedia(name, new Uint8Array(await f.arrayBuffer())); S.editor.refreshImages(); refresh(); toast('Image remplacée.');
  });
  $('#i_remove', root)?.addEventListener('click', () => { S.editor.removeImage(name); refresh(); });
  $('#i_insert', root)?.addEventListener('click', () => { S.editor.focus(); S.editor.insertImage({ fileName: name, width: m.width, height: m.height, alt: m.label || '' }); refresh(); });
  $('#i_delete', root).addEventListener('click', async () => {
    if ((await dialog(`<h3>Supprimer l’image ?</h3><p>« ${esc(name)} » sera retirée de la publication (et du texte).</p>`, [['cancel', 'Annuler'], ['ok', 'Supprimer', true, true]])) !== 'ok') return;
    S.editor.removeImage(name); await removeMedia(name); S.sel.image = null; refresh();
  });
}

// ------------------------------------------------------------------------------------------------ Lien
function renderLink(root) {
  const l = S.sel.link;
  if (!l) { root.innerHTML = '<div class="empty">Placez le curseur dans un lien pour le voir ici.<br><br>Pour créer un lien : bouton <b>Lien</b> de la barre d’outils.</div>'; return; }
  const T = { b: 'Verset biblique', it: 'Document de la publication', xt: 'Extrait', video: 'Vidéo / audio', web: 'Adresse web' };
  let target = '';
  if (l.type === 'b') target = l.href.replace('jwpub://b/', ''); else if (l.type === 'it') target = `${docTitle(l.doc)}${l.par ? ' · §' + l.par : ''}`;
  else if (l.type === 'xt') { const x = S.project.extracts.find((y) => y.id === l.xt); target = x ? `${x.location} — ${x.title}` : '(extrait introuvable)'; }
  else if (l.type === 'video') target = l.video; else target = l.href;
  root.innerHTML = `<span class="badge">${T[l.type]}</span><h4>Texte</h4><div class="note">${esc(l.text)}</div><h4>Cible</h4><div class="note" style="word-break:break-all">${esc(target)}</div>
    <div class="two"><button class="btn" id="l_edit">${icon('edit', 16)}<span>Modifier…</span></button><button class="btn" id="l_rm">${icon('unlink', 16)}<span>Retirer</span></button></div>
    ${l.type === 'xt' ? `<button class="btn" id="l_xt" style="margin-top:8px;width:100%">${icon('quote', 16)}<span>Modifier l’extrait</span></button>` : ''}`;
  $('#l_edit', root).addEventListener('click', () => { S.editor.saveSelection(); editLinkElement(l); });
  $('#l_rm', root).addEventListener('click', () => { S.editor.removeLink(l.el); S.sel.link = null; refresh(); });
  $('#l_xt', root)?.addEventListener('click', async () => { const x = S.project.extracts.find((y) => y.id === l.xt); if (x) { await editExtract(x); refresh(); } });
}

// ------------------------------------------------------------------------------------------------ Publication
const slotName = (m, slot) => (slot === 'cvr' ? `${m.symbol}_${m.languageSymbol}_cvr.jpg` : `${m.symbol}_univ_sqr-120x120.jpg`);
function renderPub(root) {
  const m = S.project.meta; const cat = categoryFor(m.publicationType, m.categorySymbol);
  const lang = S.meps?.language(m.mepsLanguageIndex);
  const cover = S.media.get(slotName(m, 'cvr')), sq = S.media.get(pubSquareName(m, 270)) || S.media.get(slotName(m, 'sqr')), wide = S.media.get(pubWideName(m));
  const catOpts = CATEGORIES.map((c) => [`${c.type}|${c.symbols[0]}`, `${c.label}${c.type2 ? ' / ' + c.type2 : ''} (${c.symbols[0]})`]);
  root.innerHTML = `<h4>Titres</h4>
    ${field('Titre complet', 'p_title', m.title)}${field('Titre court', 'p_short', m.shortTitle)}
    ${field('Titre d’affichage', 'p_disp', m.displayTitle ?? '', { placeholder: `${m.shortTitle}  (${m.symbol})`, hint: 'Vide = automatique.' })}
    <div class="two">${field('Titre de référence', 'p_ref', m.referenceTitle ?? '', { placeholder: m.shortTitle })}${field('Réf. sans date', 'p_uref', m.undatedReferenceTitle ?? '', { placeholder: m.shortTitle })}</div>
    <h4>Identification</h4>
    <div class="two">${field('Symbole', 'p_sym', m.symbol)}${field('Année', 'p_year', m.year, { type: 'number' })}</div>
    <label class="fld"><span>Langue</span><button class="btn" id="p_lang" style="width:100%;justify-content:space-between"><span>${lang ? `${esc(lang.vernacular)} (${esc(lang.english)})` : 'Langue ' + m.mepsLanguageIndex}</span><small>${esc(m.languageSymbol)} · ${m.mepsLanguageIndex}</small></button></label>
    ${select('Catégorie', 'p_cat', catOpts, `${m.publicationType}|${m.categorySymbol}`)}
    <label class="fld"><span>Sous-catégories</span><button class="btn" id="p_attr" style="width:100%;justify-content:space-between"><span>${(m.attributes || []).length ? esc((m.attributes || []).join(', ')) : 'Aucune'}</span>${icon('tag', 15)}</button></label>
    <h4>Édition</h4>
    <div class="two">${field('N° d’édition (issue tag)', 'p_tag', m.issueTagNumber || '', { type: 'number', placeholder: '0', hint: 'ex. 20261000' })}${field('Numéro', 'p_issue', m.issueNumber || '', { type: 'number' })}</div>
    <div class="two">${field('Variation', 'p_var', m.variation || '')}${field('Volume', 'p_vol', m.volumeNumber || '', { type: 'number' })}</div>
    ${cat.hasYears ? `<div class="note">Publication périodique : renseignez aussi les titres de l’édition ci-dessous.</div>` : ''}
    <h4>Propriétés de l’édition (périodiques)</h4>
    ${field('Titre de l’édition', 'ip_title', m.issueProperties?.title || '')}${field('Titre non daté', 'ip_und', m.issueProperties?.undatedTitle || '')}${field('Titre de couverture', 'ip_cov', m.issueProperties?.coverTitle || '')}
    <div class="two">${field('Symbole de l’édition', 'ip_sym', m.issueProperties?.symbol || '')}${field('Symbole non daté', 'ip_usym', m.issueProperties?.undatedSymbol || '')}</div>
    <h4>Bible et numérotation</h4>
    ${select('Version biblique des citations', 'p_bv', [['NWTR', 'NWTR (révisée)'], ['NWT', 'NWT']], m.bibleVersion || 'NWTR')}
    ${check('La publication a des numéros de chapitre', 'p_chn', m.hasChapterNumbers)}${check('La publication a des numéros de section', 'p_sen', m.hasSectionNumbers)}
    <h4>Couverture et images</h4>
    <div class="two"><div>${cover ? `<img class="preview" style="max-height:120px" src="${mediaUrl(cover.name)}" alt="">` : '<div class="note">Pas de couverture</div>'}<button class="btn" id="p_cvr" style="width:100%">${icon('image', 16)}<span>Couverture…</span></button></div>
    <div>${sq ? `<img class="preview" style="max-height:120px" src="${mediaUrl(sq.name)}" alt="">` : '<div class="note">Pas d’image carrée</div>'}<button class="btn" id="p_sqr" style="width:100%">${icon('image', 16)}<span>Image carrée…</span></button>${sq ? `<div class="two" style="margin-top:4px"><button class="btn" id="p_sqr_dl">${icon('download', 14)}<span>Télécharger</span></button><button class="btn" id="p_sqr_rm">${icon('trash', 14)}<span>Retirer</span></button></div>` : ''}</div></div>
    <div style="margin-top:8px">${wide ? `<img class="preview" style="max-height:100px" src="${mediaUrl(wide.name)}" alt="">` : '<div class="note">Pas d’image rectangulaire</div>'}<button class="btn" id="p_wide" style="width:100%">${icon('image', 16)}<span>Image rectangulaire (1200 × 600)…</span></button>${wide ? `<div class="two" style="margin-top:4px"><button class="btn" id="p_wide_dl">${icon('download', 14)}<span>Télécharger</span></button><button class="btn" id="p_wide_rm">${icon('trash', 14)}<span>Retirer</span></button></div>` : ''}</div>
    <div class="note">L’image carrée est enregistrée en 120, 270 et 600 px (vignette de la publication) ; l’image rectangulaire en 1200 × 600 px. Les images sont recadrées au centre.</div>
    <h4>Avancé</h4>
    ${field('Numéro de build MEPS', 'p_build', m.mepsBuildNumber, { type: 'number' })}
    <div class="note">Le fichier généré se nomme <b>${esc(m.symbol)}_${esc(m.languageSymbol)}${m.issueTagNumber ? '_' + String(m.issueTagNumber).slice(0, 6) : ''}.jwpub</b>. Les propriétés de cette page sont enregistrées automatiquement.</div>`;
  const s = (k, num) => (v) => { m[k] = num ? (v === '' ? 0 : +v) : v; changed('meta'); emit('meta'); };
  const ip = (k) => (v) => { m.issueProperties = { ...(m.issueProperties || {}), [k]: v }; changed('meta'); };
  const opt = (k) => (v) => { m[k] = v === '' ? undefined : v; changed('meta'); };
  bind(root, {
    p_title: s('title'), p_short: s('shortTitle'), p_disp: opt('displayTitle'), p_ref: opt('referenceTitle'), p_uref: opt('undatedReferenceTitle'),
    p_sym: (v) => { m.symbol = v.replace(/[^A-Za-z0-9-]/g, ''); changed('meta'); emit('meta'); }, p_year: s('year', true),
    p_cat: (v) => { const [t, sy] = v.split('|'); m.publicationType = t; m.categorySymbol = sy; changed('meta'); renderPub(root); },
    p_tag: s('issueTagNumber', true), p_issue: s('issueNumber', true), p_var: s('variation'), p_vol: s('volumeNumber', true),
    ip_title: ip('title'), ip_und: ip('undatedTitle'), ip_cov: ip('coverTitle'), ip_sym: ip('symbol'), ip_usym: ip('undatedSymbol'),
    p_bv: s('bibleVersion'), p_chn: (v) => { m.hasChapterNumbers = v; changed(); }, p_sen: (v) => { m.hasSectionNumbers = v; changed(); }, p_build: s('mepsBuildNumber', true),
  });
  $('#p_lang', root).addEventListener('click', async () => { if (await pickLanguage(m)) { renderPub(root); emit('meta'); changed('meta'); } });
  $('#p_attr', root).addEventListener('click', async () => { if (await pickAttributes(m)) { renderPub(root); changed('meta'); } });
  $('#p_cvr', root).addEventListener('click', async () => { const f = await pickFile('image/*'); if (!f) return; const name = slotName(m, 'cvr'); await addMedia(name, new Uint8Array(await f.arrayBuffer()), { categoryType: 15, label: m.title }); renderPub(root); });
  $('#p_sqr', root).addEventListener('click', async () => { const f = await pickFile('image/*'); if (!f) return; await setPubSquare(m, f); renderPub(root); toast('Image carrée enregistrée (120, 270, 600 px).'); });
  $('#p_wide', root).addEventListener('click', async () => { const f = await pickFile('image/*'); if (!f) return; await setPubWide(m, f); renderPub(root); toast('Image rectangulaire enregistrée.'); });
  $('#p_sqr_dl', root)?.addEventListener('click', () => downloadMedia(S.media.has(pubSquareName(m, 600)) ? pubSquareName(m, 600) : slotName(m, 'sqr')));
  $('#p_wide_dl', root)?.addEventListener('click', () => downloadMedia(pubWideName(m)));
  $('#p_sqr_rm', root)?.addEventListener('click', async () => { await clearPubImages(m, 'sqr'); if (S.media.has(slotName(m, 'sqr'))) await removeMedia(slotName(m, 'sqr')); renderPub(root); });
  $('#p_wide_rm', root)?.addEventListener('click', async () => { await clearPubImages(m, 'wide'); renderPub(root); });
}

export async function pickLanguage(m) {
  if (!S.meps) { toast('Base MEPS non chargée : saisie manuelle.'); const r = await dialog(`<h3>Langue</h3>${field('Lettre de langue', 'l_sym', m.languageSymbol)}${field('Index MEPS', 'l_id', m.mepsLanguageIndex, { type: 'number' })}`); if (r !== 'ok') return false; m.languageSymbol = val('l_sym'); m.mepsLanguageIndex = +val('l_id'); return true; }
  const langs = S.meps.languages(); let pick = langs.find((l) => l.id === m.mepsLanguageIndex);
  const r = await dialog(`<h3>Langue de la publication</h3><p class="hint">${langs.length} langues (base MEPS d’Everary). La langue sert au chiffrement et aux noms de livres bibliques.</p>${field('Rechercher', 'l_q', '', { placeholder: 'français, english, 日本語…' })}<div class="langlist" id="l_list"></div>`, undefined, {
    onOpen: (d) => {
      const list = d.querySelector('#l_list'), q = d.querySelector('#l_q');
      const draw = () => {
        const t = q.value.trim().toLowerCase(); list.innerHTML = '';
        langs.filter((l) => !t || l.english.toLowerCase().includes(t) || l.vernacular.toLowerCase().includes(t) || l.symbol.toLowerCase() === t || String(l.id) === t).slice(0, 80).forEach((l) => {
          const r = document.createElement('div'); r.className = pick?.id === l.id ? 'sel' : ''; r.innerHTML = `<span>${esc(l.vernacular)} <small>${esc(l.english)}</small></span><small>${esc(l.symbol)} · ${l.id}</small>`;
          r.addEventListener('click', () => { pick = l; draw(); }); list.append(r);
        });
      };
      q.addEventListener('input', draw); draw(); q.focus();
    },
  });
  if (r !== 'ok' || !pick) return false;
  m.mepsLanguageIndex = pick.id; m.languageSymbol = pick.symbol; return true;
}
async function pickAttributes(m) {
  const cur = new Set(m.attributes || []);
  const r = await dialog(`<h3>Sous-catégories (attributs)</h3><p class="hint">Ex. « Study » pour une édition d’étude, « Large Print » pour les gros caractères…</p><div style="max-height:50vh;overflow:auto">${ATTRIBUTES.map((a, i) => `<label class="chk"><input type="checkbox" data-t="${esc(a.type)}" ${cur.has(a.type) ? 'checked' : ''}><span>${esc(a.name)} <small style="color:var(--fg-2)">(${esc(a.type)})</small></span></label>`).join('')}</div>`);
  if (r !== 'ok') return false;
  m.attributes = [...document.querySelectorAll('#dlg input[data-t]:checked')].map((i) => i.dataset.t); return true;
}

// ------------------------------------------------------------------------------------------------ onglets
export function refresh() {
  const tabs = $$('#inspector .insp-tabs button');
  const has = { doc: true, pub: true, image: !!S.sel.image, link: !!S.sel.link };
  if (!has[tab]) tab = 'doc';
  tabs.forEach((b) => { b.classList.toggle('active', b.dataset.it === tab); b.disabled = !has[b.dataset.it]; });
  const root = body(); if (!S.project) return;
  ({ doc: renderDoc, image: renderImage, link: renderLink, pub: renderPub })[tab](root);
}
export function initInspector() {
  $$('#inspector .insp-tabs button').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.it; refresh(); }));
  on('project', () => { tab = 'doc'; refresh(); }); on('doc', refresh); on('meta', () => {}); on('inspector', (t) => showInspector(t));
  let lastImg = null, lastLink = null;
  on('selection', () => {
    if (S.sel.image && S.sel.image !== lastImg) { tab = 'image'; }
    else if (S.sel.link && S.sel.link.el !== lastLink && !S.sel.image) { tab = 'link'; }
    lastImg = S.sel.image; lastLink = S.sel.link?.el || null; refresh();
  });
  on('media', () => { if (tab === 'pub' || tab === 'image') refresh(); });
}
