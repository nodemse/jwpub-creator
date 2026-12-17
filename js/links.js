// Boîtes de dialogue des liens (verset, document, extrait, vidéo/audio, web) et de l'éditeur d'extraits.
import { S, uid, esc, changed, emit } from './state.js';
import { dialog, val, field, select, area, toast } from './ui.js';
import { FRENCH_BOOKS } from './bible.js';

const books = () => {
  const m = S.meps?.bibleBooks(S.project.meta.mepsLanguageIndex, S.project.meta.bibleVersion);
  return m?.books?.length ? m : { books: FRENCH_BOOKS.map(([n, a]) => [n, a]), cv: ':', range: '-' };
};
const bookName = (n) => books().books.find((b) => b[0] === n)?.[1][0] || `Livre ${n}`;
const bookOptions = () => books().books.map(([n, a]) => [n, `${n}. ${a[0]}`]);
const getv = (id) => document.getElementById(id).value;

/** Ouvre le bon dialogue ; ctx = {text, el}. */
export async function openLink(type, ctx = {}) {
  const ed = S.editor; const el = ctx.el || null;
  const text = ctx.text || '';
  if (type === 'b') return linkBible(ed, text, el);
  if (type === 'it') return linkDoc(ed, text, el);
  if (type === 'xt') return linkExtract(ed, text, el);
  if (type === 'video') return linkVideo(ed, text, el);
  return linkWeb(ed, text, el);
}
export function editLinkElement(info) { return openLink(info.type, { text: info.text, el: info.el }); }

async function linkBible(ed, text, el) {
  const cur = el?.classList.contains('b') ? /^jwpub:\/\/b\/[^/]+\/(\d+):(\d+):(\d+)(?:-(\d+):(\d+):(\d+))?$/.exec(el.getAttribute('href') || '') : null;
  const b0 = cur ? +cur[1] : 43;
  const r = await dialog(`<h3>Lien vers un verset biblique</h3>
    ${select('Livre', 'f_book', bookOptions(), b0)}
    <div class="three">${field('Chapitre', 'f_ch', cur?.[2] || 17, { type: 'number' })}${field('Verset', 'f_v', cur?.[3] || 17, { type: 'number' })}${field('Jusqu’au verset', 'f_v2', cur && (cur[6] !== cur[3] || cur[5] !== cur[2]) ? cur[6] : '', { type: 'number', hint: 'facultatif' })}</div>
    ${field('Texte du lien', 'f_text', el ? el.textContent : text, { hint: 'Laissez vide pour « Jean 17:17 » généré automatiquement.' })}
    <div class="hint" id="bhint"></div>`, undefined, {
    onOpen: () => {
      const upd = () => {
        const rv = S.meps?.resolveVerse(S.project.meta.bibleVersion || 'NWTR'); const b = +getv('f_book'), c = +getv('f_ch'), v = +getv('f_v'), v2 = +getv('f_v2') || v;
        const ids = rv && rv(b, c, v, c, v2);
        document.getElementById('bhint').textContent = !S.meps ? 'Base MEPS non chargée : le lien sera créé sans identifiant de verset.' : ids ? `✔ Verset reconnu (identifiant ${ids.first}${ids.last !== ids.first ? '–' + ids.last : ''}).` : '⚠ Ce verset n’existe pas dans cette Bible.';
      };
      ['f_book', 'f_ch', 'f_v', 'f_v2'].forEach((i) => document.getElementById(i).addEventListener('input', upd)); upd();
    },
    validate: () => (+getv('f_ch') > 0 && +getv('f_v') > 0 ? '' : 'Chapitre et verset requis.'),
  });
  if (r !== 'ok') return;
  const b = +getv('f_book'), c = +getv('f_ch'), v = +getv('f_v'), v2 = +getv('f_v2') || v;
  const { cv, range } = books();
  const label = val('f_text') || `${bookName(b)} ${c}${cv}${v}${v2 !== v ? range + v2 : ''}`;
  ed.applyLink({ el, type: 'b', href: `jwpub://b/${S.project.meta.bibleVersion || 'NWTR'}/${b}:${c}:${v}-${b}:${c}:${v2}`, text: label });
}

async function linkDoc(ed, text, el) {
  const docs = S.project.docs; const cur = el?.getAttribute('data-jw-doc');
  const r = await dialog(`<h3>Lien vers un document de la publication</h3>
    ${select('Document', 'f_doc', docs.map((d, i) => [d.id, `${i + 1}. ${d.title}`]), cur || docs[Math.min(S.index + 1, docs.length - 1)].id)}
    <div class="two">${field('Du paragraphe', 'f_p1', (el?.getAttribute('data-jw-par') || '').split('-')[0], { type: 'number', hint: 'facultatif' })}${field('Au paragraphe', 'f_p2', (el?.getAttribute('data-jw-par') || '').split('-')[1] || '', { type: 'number', hint: 'facultatif' })}</div>
    ${field('Texte du lien', 'f_text', el ? el.textContent : text, { hint: 'Laissez vide pour reprendre le titre du document.' })}`);
  if (r !== 'ok') return;
  const did = getv('f_doc'); const p1 = getv('f_p1'), p2 = getv('f_p2');
  ed.applyLink({ el, type: 'it', doc: did, par: p1 ? p1 + (p2 && p2 !== p1 ? '-' + p2 : '') : '', text: val('f_text') || docs.find((d) => d.id === did)?.title || 'document' });
}

async function linkExtract(ed, text, el) {
  const xs = S.project.extracts;
  if (!xs.length) {
    const r0 = await dialog('<h3>Aucun extrait pour l’instant</h3><p>Créez-en un depuis une publication du catalogue (recommandé) ou à la main.</p>', [['cancel', 'Annuler'], ['new', 'Saisie manuelle'], ['cat', 'Depuis le catalogue', true]]);
    if (r0 === 'cat') { const { openCatalog } = await import('./library.js'); await openCatalog({ tab: 'pubs' }); S.editor.restoreSelection(); return S.project.extracts.length ? linkExtract(ed, text, el) : undefined; }
    if (r0 !== 'new') return;
    const x = await editExtract(null); if (!x) return;
  }
  const cur = el?.getAttribute('data-jw-xt');
  const r = await dialog(`<h3>Lien vers un extrait</h3>${select('Extrait', 'f_x', S.project.extracts.map((x) => [x.id, `${x.location || '(sans référence)'} — ${x.title || ''}`]), cur || S.project.extracts.at(-1).id)}
    ${field('Texte du lien', 'f_text', el ? el.textContent : text, { hint: 'Laissez vide pour la référence de l’extrait.' })}`,
  [['cancel', 'Annuler'], ['cat', 'Depuis le catalogue…'], ['new', 'Nouvel extrait…'], ['ok', 'Insérer', true]]);
  if (r === 'cat') { const { openCatalog } = await import('./library.js'); await openCatalog({ tab: 'pubs' }); S.editor.restoreSelection(); return linkExtract(ed, text, el); }
  if (r === 'new') { const x = await editExtract(null); if (x) { S.editor.restoreSelection(); return linkExtract(ed, text, el); } return; }
  if (r !== 'ok') return;
  const x = S.project.extracts.find((y) => y.id === getv('f_x'));
  ed.applyLink({ el, type: 'xt', xt: x.id, text: val('f_text') || x.location || 'extrait' });
}

async function linkVideo(ed, text, el) {
  if (!el) {
    const r0 = await dialog('<h3>Vidéo ou audio</h3><p>Choisissez dans le catalogue de jw.org (recommandé) ou saisissez les paramètres à la main.</p>', [['cancel', 'Annuler'], ['manual', 'Saisie manuelle'], ['cat', 'Ouvrir le catalogue', true]]);
    if (r0 === 'cat') { const { openCatalog } = await import('./library.js'); return openCatalog({ tab: 'video' }); }
    if (r0 !== 'manual') return;
  }
  const q = el?.getAttribute('data-video') ? new URLSearchParams(el.getAttribute('data-video').split('?')[1]) : null;
  const r = await dialog(`<h3>Lien vidéo ou audio</h3>
    <div class="note">Crée un lien <code>webpubvid://</code> : l’app téléchargera/lira le média de la publication indiquée.</div>
    <div class="two">${field('Symbole de la publication', 'f_pub', q?.get('pub') || '', { placeholder: 'ex. thv' })}${field('Piste (track)', 'f_track', q?.get('track') || '', { type: 'number' })}</div>
    <div class="two">${field('Identifiant de document (docid)', 'f_docid', q?.get('docid') || '', { type: 'number', hint: 'facultatif' })}${field('Numéro d’édition (issue)', 'f_issue', q?.get('issue') || '', { type: 'number', hint: 'facultatif' })}</div>
    <div class="two">${select('Type', 'f_kind', [['v', 'Vidéo'], ['a', 'Audio']], q?.get('fileformat') === 'MP3' ? 'a' : 'v')}${field('Langue (lettre)', 'f_lang', q?.get('langwritten') || S.project.meta.languageSymbol)}</div>
    ${field('Texte du lien', 'f_text', el ? el.textContent : text)}`, undefined, { validate: () => (val('f_pub') || val('f_docid') ? '' : 'Indiquez la publication ou le docid.') });
  if (r !== 'ok') return;
  const p = new URLSearchParams(); if (val('f_pub')) p.set('pub', val('f_pub')); if (val('f_track')) p.set('track', val('f_track')); if (val('f_docid')) p.set('docid', val('f_docid')); if (val('f_issue')) p.set('issue', val('f_issue'));
  p.set('langwritten', val('f_lang') || S.project.meta.languageSymbol); if (getv('f_kind') === 'a') p.set('fileformat', 'MP3');
  ed.applyLink({ el, type: 'video', video: 'webpubvid://?' + p.toString(), text: val('f_text') || 'Vidéo' });
}

async function linkWeb(ed, text, el) {
  const r = await dialog(`<h3>Adresse web</h3>${field('Adresse (URL)', 'f_url', el?.getAttribute('href') || 'https://', { type: 'url' })}${field('Texte du lien', 'f_text', el ? el.textContent : text)}`, undefined, { validate: () => (/^(https?:\/\/|jwpub:\/\/|mailto:)/.test(val('f_url')) ? '' : 'Adresse invalide (https://… attendu).') });
  if (r !== 'ok') return;
  ed.applyLink({ el, type: 'web', href: val('f_url'), text: val('f_text') || val('f_url') });
}

// ------------------------------------------------------------------------------------------------ extraits
const textOf = (h) => (h || '').split(/<\/p>/i).map((s) => s.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim()).filter(Boolean).join('\n\n');
const escT = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Crée (x = null) ou modifie un extrait de la bibliothèque. Renvoie l'extrait ou null. */
export async function editExtract(x, prefill = null) {
  const isNew = !x; const m = S.project.meta;
  x = x ? { ...x } : { ...{ id: uid(), kind: 'pub', location: '', title: '', refSymbol: '', refYear: m.year, refLang: m.mepsLanguageIndex, refTitle: '', refDocId: '', refClass: '', refBegin: '', refEnd: '', book: 43, chapter: 1, verse: 1 }, ...(prefill || {}) };
  const content = x.contentText ?? textOf(x.contentHtml);
  const r = await dialog(`<h3>${isNew ? 'Nouvel extrait' : 'Modifier l’extrait'}</h3>
    ${select('Type', 'x_kind', [['pub', 'Extrait d’une publication'], ['bible', 'Extrait de la Bible']], x.kind)}
    <div id="x_pub">
      <div class="two">${field('Symbole de la publication', 'x_sym', x.refSymbol || '', { placeholder: 'ex. sjj' })}${field('Année', 'x_year', x.refYear || '', { type: 'number' })}</div>
      ${field('Titre complet de la publication', 'x_rtitle', x.refTitle || '')}
      <div class="three">${field('Identifiant du document', 'x_doc', x.refDocId || '', { type: 'number', hint: 'MepsDocumentId' })}${field('Classe', 'x_class', x.refClass || '', { type: 'number', hint: 'facultatif' })}${field('Index MEPS langue', 'x_lang', x.refLang ?? m.mepsLanguageIndex, { type: 'number' })}</div>
      <div class="two">${field('Du paragraphe', 'x_b', x.refBegin || '', { type: 'number', hint: 'facultatif' })}${field('Au paragraphe', 'x_e', x.refEnd || '', { type: 'number', hint: 'facultatif' })}</div>
    </div>
    <div id="x_bible">
      <div class="three">${select('Livre', 'x_book', bookOptions(), x.book || 43)}${field('Chapitre', 'x_ch', x.chapter || 1, { type: 'number' })}${field('Verset', 'x_vs', x.verse || 1, { type: 'number' })}</div>
      <label class="chk"><input type="checkbox" id="x_num" ${x.numberVerses !== false ? 'checked' : ''}><span>Numéroter les versets (un paragraphe = un verset)</span></label>
    </div>
    ${field('Référence affichée', 'x_loc', x.location, { placeholder: 'ex. sjj cant. 46  ou  nwtsty Romains 12:1' })}
    ${field('Titre affiché', 'x_title', x.title, { placeholder: 'ex. Merci, Jéhovah' })}
    ${area('Texte de l’extrait', 'x_content', content, { rows: 7, hint: 'Un paragraphe par ligne vide. Ce texte s’affiche dans la fenêtre contextuelle.' })}`,
  undefined, {
    wide: true,
    onOpen: () => {
      const sync = () => { const b = getv('x_kind') === 'bible'; document.getElementById('x_pub').hidden = b; document.getElementById('x_bible').hidden = !b; };
      document.getElementById('x_kind').addEventListener('change', sync); sync();
      const auto = () => { if (getv('x_kind') === 'bible' && !val('x_loc')) document.getElementById('x_loc').value = `${S.project.meta.bibleVersion === 'NWTR' ? 'nwtsty' : 'nwt'} ${bookName(+getv('x_book'))} ${getv('x_ch')}:${getv('x_vs')}`; };
      ['x_book', 'x_ch', 'x_vs', 'x_kind'].forEach((i) => document.getElementById(i).addEventListener('change', auto));
    },
    validate: () => {
      if (!val('x_loc')) return 'La référence affichée est obligatoire.';
      if (getv('x_kind') === 'pub' && (!val('x_sym') || !val('x_doc'))) return 'Symbole et identifiant de document requis.';
      if (!val('x_content')) return 'Le texte de l’extrait est vide.';
      return '';
    },
  });
  if (r !== 'ok') return null;
  x.kind = getv('x_kind'); x.location = val('x_loc'); x.title = val('x_title'); x.contentText = getv('x_content');
  if (x.kind === 'pub') Object.assign(x, { refSymbol: val('x_sym'), refYear: +val('x_year') || m.year, refTitle: val('x_rtitle') || val('x_sym'), refDocId: +val('x_doc'), refClass: +val('x_class') || '', refLang: +val('x_lang'), refBegin: +val('x_b') || '', refEnd: +val('x_e') || '' });
  else Object.assign(x, { book: +getv('x_book'), chapter: +val('x_ch'), verse: +val('x_vs'), numberVerses: document.getElementById('x_num').checked, refSymbol: m.bibleVersion === 'NWTR' ? 'nwtsty' : 'nwt', refTitle: 'La Bible. Traduction du monde nouveau', refYear: m.year, refLang: m.mepsLanguageIndex });
  const keep = x.contentHtml && x.contentText === textOf(x.contentHtml);
  const paras = x.contentText.split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean);
  const first = x.kind === 'bible' ? x.verse : (x.refBegin || 1); let pid = x.kind === 'bible' ? 1 : (x.refBegin || 1);
  if (!keep) x.contentHtml = paras.map((t, i) => `<p id="p${pid + i}" data-pid="${pid + i}" class="sb">${x.kind === 'bible' && x.numberVerses ? `<strong><sup>${first + i}</sup></strong> ` : ''}${escT(t).replace(/\n/g, '<br>')}</p>`).join('\n');
  if (isNew) S.project.extracts.push(x); else S.project.extracts[S.project.extracts.findIndex((y) => y.id === x.id)] = x;
  changed('extracts'); emit('extracts');
  return x;
}

/** Crée un extrait sans dialogue (utilisé par l'extracteur et le glisser-déposer). */
export function addExtract(prefill) {
  const m = S.project.meta;
  const x = { id: uid(), kind: 'pub', location: '', title: '', refSymbol: '', refYear: m.year, refLang: m.mepsLanguageIndex, refTitle: '', refDocId: '', refClass: '', refBegin: '', refEnd: '', book: 43, chapter: 1, verse: 1, ...prefill };
  x.contentText = textOf(x.contentHtml);
  S.project.extracts.push(x); changed('extracts'); emit('extracts');
  return x;
}
