// Types de publication : chacun a sa structure de départ, ses blocs « Insérer », ses actions de plan et ses réglages.
// Les gabarits HTML reprennent les vraies classes des publications (Tour de Garde, Cahier Vie et ministère, Bible…).
import { S, uid, esc, changed, emit } from './state.js';

const e = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const doc = (title, kind, html, extra = {}) => ({ id: uid(), title, kind, type: 0, html, ...extra });
const item = (title, d) => ({ id: uid(), title, docId: d.id });
const group = (title, children = []) => ({ id: uid(), title, children });

// ------------------------------------------------------------------------------------------------ dates
const locale = () => S.meps?.language(S.project?.meta.mepsLanguageIndex)?.ietf || 'fr';
function monthName(m, y, loc) { try { return new Intl.DateTimeFormat(loc, { month: 'long' }).format(new Date(y, m, 1)); } catch { return String(m + 1); } }
const fmtDay = (d, loc, first) => (loc.startsWith('fr') && d.getDate() === 1 ? '1er' : String(d.getDate()));
/** Lundis d'une période : [[lundi, dimanche], …] couvrant les mois indiqués. */
export function mondays(year, month0, nMonths) {
  const end = new Date(year, month0 + nMonths, 1); const out = []; const d = new Date(year, month0, 1);
  d.setDate(d.getDate() + ((8 - d.getDay()) % 7)); // premier lundi
  for (; d < end; d.setDate(d.getDate() + 7)) { const a = new Date(d), b = new Date(d); b.setDate(b.getDate() + 6); out.push([a, b]); }
  return out;
}
export function weekLabel(a, b, loc = 'fr') {
  const ma = monthName(a.getMonth(), a.getFullYear(), loc), mb = monthName(b.getMonth(), b.getFullYear(), loc);
  return a.getMonth() === b.getMonth() ? `${fmtDay(a, loc)}-${fmtDay(b, loc)}\u00a0${ma}` : `${fmtDay(a, loc)}\u00a0${ma}-${fmtDay(b, loc)}\u00a0${mb}`;
}

// ------------------------------------------------------------------------------------------------ gabarits : Cahier Vie et ministère
const SEC = {
  gem: { icon: 'dc-icon--gem', bg: 'teal-600', fg: 'teal-700', mv: '8', title: 'JOYAUX DE LA PAROLE DE DIEU' },
  wheat: { icon: 'dc-icon--wheat', bg: 'gold-600', fg: 'gold-700', mv: '12', title: 'APPLIQUE-TOI AU MINISTÈRE' },
  sheep: { icon: 'dc-icon--sheep', bg: 'red-600', fg: 'maroon-600', mv: '12', title: 'VIE CHRÉTIENNE' },
};
export const mwbSection = (k) => { const s = SEC[k]; return `<div class="du-fontSize--basePlus2 ${s.icon} dc-icon-layout--top dc-icon-bgColor--${s.bg} dc-icon-color--white dc-icon-margin-inlineEnd--8 dc-icon-padding--5 dc-icon-size--baseMinus1 du-margin-vertical--${s.mv}"><h2 class="du-fontSize--base du-color--${s.fg} du-margin-vertical--0"><strong>${s.title}</strong></h2></div>`; };
export const mwbPart = (k, n, title, min, text) => `<h3 class="du-fontSize--base du-color--${SEC[k].fg} du-margin-top--8 du-margin-bottom--0"><strong>${n}. ${e(title)}</strong></h3>\n<div class="du-margin-inlineStart--5 du-margin-inlineStart-desktopOnly--6 du-margin-top--1 du-margin-children-vertical--0"><p>(${min} min) ${e(text)}</p></div>`;
export const mwbWeek = (label, reading) => `<header>\n<h1 class="dc-bleedToArticleEdge dc-paddingToContentEdge du-bgColor--bgSecondary du-fontSize--basePlus2 du-padding-vertical--2"><strong>${e(label.toUpperCase())}</strong></h1>\n<h2 class="du-fontSize--base du-margin-top--2 du-margin-top-desktopOnly--4"><strong>${e(reading.toUpperCase())}</strong></h2>\n</header>
<div class="bodyTxt">
<p><strong>Cantique 0 et prière | Paroles d’introduction</strong> (1 min)</p>
${mwbSection('gem')}
${mwbPart('gem', 1, 'Titre du discours', 10, 'Idée principale du discours.')}
${mwbPart('gem', 2, 'Perles spirituelles', 10, 'Perles spirituelles de la lecture de la semaine.')}
${mwbPart('gem', 3, 'Lecture de la Bible', 4, 'Passage biblique.')}
${mwbSection('wheat')}
${mwbPart('wheat', 4, 'Engage la conversation', 3, 'Démonstration.')}
${mwbPart('wheat', 5, 'Entretiens l’intérêt', 4, 'Démonstration.')}
${mwbPart('wheat', 6, 'Fais des disciples', 5, 'Démonstration ou discours.')}
${mwbSection('sheep')}
<p><strong>Cantique 0</strong></p>
${mwbPart('sheep', 7, 'Besoins locaux', 15, 'Discussion avec l’auditoire.')}
${mwbPart('sheep', 8, 'Étude biblique de l’assemblée', 30, 'Livre, chapitre, paragraphes.')}
<h3 class="du-fontSize--base du-margin-top--8"><strong>Paroles de conclusion</strong> <span class="du-fontWeight--normal">(3 min)</span></h3>
<p><strong>Cantique 0 et prière</strong></p>
</div>`;

// ------------------------------------------------------------------------------------------------ gabarits : Tour de Garde
export const wtStudy = (title, week, theme = 'Texte thème') => `<header>
<div class="dc-bleedToArticleEdge dc-paddingToContentEdge du-bgColor--coral-500 du-padding-vertical--2"><p class="contextTtl du-color--white"><strong>${e(week)}</strong></p></div>
<p class="contextTtl"><strong>ÉTUDE 1</strong></p>
<h1 class="du-color--coolGray-700 du-margin-top--8"><strong>${e(title)}</strong></h1>
</header>
<div class="du-color--textSubdued du-margin-vertical--8"><p class="themeScrp"><strong>CANTIQUE 0</strong> …</p><p class="themeScrp"><em>« ${e(theme)} »</em> (Jean 17:17).</p></div>
<div class="bodyTxt">
<p class="qu"><strong>1.</strong> Première question d’étude ?</p>
<p><span class="parNum"></span>Premier paragraphe d’étude.</p>
</div>`;

// ------------------------------------------------------------------------------------------------ gabarits : Bible
export const bibleChapterHtml = (bookNum, bookName, ch, nVerses) => {
  const head = ch === 1 ? `<header>\n<h1><strong>${e(bookName.toUpperCase())}</strong></h1>\n</header>` : `<header>\n<h2><strong>${e(bookName)} ${ch}</strong></h2>\n</header>`;
  const verses = Array.from({ length: nVerses }, (_, i) => { const v = i + 1; const lab = v === 1 ? `<span class="cl"><strong>${ch}</strong> </span>` : `<span class="vl">${v} </span>`; return `<p class="sb"><span id="v${bookNum}-${ch}-${v}-1" class="v">${lab}\u200b</span></p>`; }).join('\n');
  return `${head}\n<div class="bodyTxt">\n${verses}\n</div>`;
};

// ------------------------------------------------------------------------------------------------ profils
const COMMON_INSERT = []; // les blocs génériques restent dans le menu « Insérer »
const iconify = (label, html, icon = 'plus') => ({ icon, label, html });

export const PROFILES = [
  {
    id: 'book', em: '📘', label: 'Livre', desc: 'Chapitres, parties, encadrés, questions de révision.',
    meta: { publicationType: 'Book', categorySymbol: 'bk', hasChapterNumbers: true }, fields: [],
    skeleton(meta) {
      const cover = doc('Couverture', '39', `<header>\n<h1 class="coverTtl"><strong>${e(meta.title.toUpperCase())}</strong></h1>\n</header>`), title = doc('Page de titre', '18', `<header>\n<p class="contextTtl"><strong>Page de titre</strong></p>\n<h1><strong>${e(meta.title)}</strong></h1>\n</header>\n<div class="bodyTxt">\n<p class="si">Texte de la page des éditeurs.</p>\n</div>`);
      const toc = doc('Table des matières', '68', `<header>\n<h1><strong>TABLE DES MATIÈRES</strong></h1>\n</header>\n<div class="bodyTxt">\n<p>…</p>\n</div>`);
      const c1 = doc('Chapitre 1', '11', chapterHtml('CHAPITRE 1', 'Titre du chapitre'), { chapterNumber: 1 });
      return { docs: [cover, title, toc, c1], menu: [{ id: uid(), title: meta.title, children: [item('Couverture', cover), item('Table des matières', toc), group('Partie 1', [item('Chapitre 1', c1)])] }] };
    },
    insert: [iconify('Question de révision', '<p class="qu"><strong>1.</strong> Question de révision ?</p>', 'edit'), iconify('Encadré « Réfléchis »', boxHtml('RÉFLÉCHIS'), 'box')],
    actions: [{ label: 'Ajouter un chapitre', run: () => addChapter('11', 'Chapitre') }, { label: 'Ajouter une partie (groupe)', run: () => addGroup('Nouvelle partie') }, { label: 'Ajouter un article de fin', run: () => addDocOfKind('79', 'Article de fin') }],
  },
  {
    id: 'brochure', em: '📗', label: 'Brochure', desc: 'Leçons numérotées avec questions et encadrés « À retenir ».',
    meta: { publicationType: 'Brochure', categorySymbol: 'brch' }, fields: [],
    skeleton(meta) {
      const cover = doc('Couverture', '39', `<header>\n<h1 class="coverTtl"><strong>${e(meta.title.toUpperCase())}</strong></h1>\n</header>`);
      const l1 = doc('Leçon 1', '11', chapterHtml('LEÇON 1', 'Titre de la leçon'));
      return { docs: [cover, l1], menu: [{ id: uid(), title: meta.title, children: [item('Couverture', cover), item('Leçon 1', l1)] }] };
    },
    insert: [iconify('Encadré « À retenir »', boxHtml('À RETENIR'), 'box'), iconify('Question de la leçon', '<p class="qu"><strong>1.</strong> Question ?</p>', 'edit')],
    actions: [{ label: 'Ajouter une leçon', run: () => addChapter('11', 'Leçon') }],
  },
  {
    id: 'tract', em: '📄', label: 'Tract / invitation', desc: 'Un seul document court.',
    meta: { publicationType: 'Tract', categorySymbol: 'trct' }, fields: [],
    skeleton(meta) { const d = doc(meta.title, '11', `<header>\n<h1><strong>${e(meta.title)}</strong></h1>\n</header>\n<div class="bodyTxt">\n<p>Texte du tract.</p>\n</div>`); return { docs: [d], menu: [{ id: uid(), title: meta.title, children: [item(meta.title, d)] }] }; },
    insert: [], actions: [],
  },
  {
    id: 'watchtower', em: '🗼', label: 'La Tour de Garde', desc: 'Numéro mensuel : couverture, sommaire, articles d’étude par semaine, articles de vie.',
    meta: { publicationType: 'Watchtower', categorySymbol: 'w', fileSymbol: 'w', symbolBase: 'w', title: 'La Tour de Garde annonce le Royaume de Jéhovah (étude)' }, fields: ['month'],
    skeleton(meta, o) {
      const loc = locale(); const month0 = (o.month ?? 0); const weeks = mondays(meta.year, month0, 1);
      const cover = doc('Couverture', '39', `<header>\n<h1 class="coverTtl"><strong>${e(meta.shortTitle.toUpperCase())}</strong></h1>\n<p class="coverSubtitle">${e(monthName(month0, meta.year, loc).toUpperCase() + ' ' + meta.year)}</p>\n</header>`);
      const toc = doc('Sommaire', '68', `<header>\n<h1><strong>SOMMAIRE</strong></h1>\n</header>\n<div class="bodyTxt">\n<p>…</p>\n</div>`);
      const arts = weeks.slice(0, 5).map(([a, b], i) => doc(`Article d’étude ${i + 1}`, '40', wtStudy(`Article d’étude ${i + 1}`, `SEMAINE DU ${weekLabel(a, b, loc).toUpperCase()}`).replace('ÉTUDE 1', `ÉTUDE ${i + 1}`)));
      return { docs: [cover, toc, ...arts], menu: [{ id: uid(), title: meta.shortTitle, children: [item('Couverture', cover), item('Sommaire', toc), ...arts.map((d) => item(d.title, d))] }] };
    },
    insert: [iconify('Question d’étude', '<p class="qu"><strong>1.</strong> Question d’étude ?</p>', 'edit'), iconify('Paragraphe numéroté', '<p><span class="parNum"></span>Texte du paragraphe.</p>', 'type'), iconify('Cantique', '<p class="themeScrp"><strong>CANTIQUE 0</strong> …</p>', 'list'), iconify('Encadré de révision', boxHtml('RÉVISION'), 'box'), iconify('« Peux-tu expliquer… ? »', '<div class="du-color--textSubdued du-margin-vertical--8"><p class="pubRefs"><strong>PEUX-TU EXPLIQUER… ?</strong></p><ul><li><p>Question ?</p></li></ul></div>', 'layers')],
    actions: [{ label: 'Ajouter un article d’étude', run: () => addDocOfKind('40', 'Article d’étude', wtStudy('Titre de l’article', 'SEMAINE DU … AU …')) }, { label: 'Ajouter un article (histoire, jeunes…)', run: () => addDocOfKind('11', 'Article') }, { label: 'Ajouter un encadré / chronique', run: () => addDocOfKind('10', 'Chronique') }, { label: 'Remplir les semaines du mois', run: fillWeeks }],
  },
  {
    id: 'mwb', em: '📅', label: 'Cahier Vie et ministère', desc: 'Une semaine = un document avec les trois sections (Joyaux, Applique-toi, Vie chrétienne).',
    meta: { publicationType: 'Meeting Workbook', categorySymbol: 'mwb', fileSymbol: 'mwb', symbolBase: 'mwb', title: 'Cahier pour la réunion Vie chrétienne et ministère' }, fields: ['month2'],
    skeleton(meta, o) {
      const loc = locale(); const month0 = o.month ?? 0; const weeks = mondays(meta.year, month0, 2);
      const cover = doc('Couverture', '39', `<header>\n<h1 class="coverTtl"><strong>${e(meta.shortTitle.toUpperCase())}</strong></h1>\n</header>`);
      const ds = weeks.map(([a, b]) => { const l = weekLabel(a, b, loc); return doc(l, '106', mwbWeek(l, 'Lecture biblique de la semaine'), { tocTitle: l }); });
      return { docs: [cover, ...ds], menu: [{ id: uid(), title: meta.shortTitle, children: [item('Couverture', cover), ...ds.map((d) => item(d.title, d))] }] };
    },
    insert: [{ icon: 'gem', label: 'Section « Joyaux de la Parole de Dieu »', html: mwbSection('gem') }, { icon: 'wheat', label: 'Section « Applique-toi au ministère »', html: mwbSection('wheat') }, { icon: 'sheep', label: 'Section « Vie chrétienne »', html: mwbSection('sheep') },
      iconify('Partie « Joyaux » (n°, titre, durée)', mwbPart('gem', 1, 'Titre', 10, 'Texte.'), 'plus'), iconify('Partie « Ministère »', mwbPart('wheat', 4, 'Titre', 4, 'Démonstration.'), 'plus'), iconify('Partie « Vie chrétienne »', mwbPart('sheep', 7, 'Titre', 15, 'Discussion.'), 'plus'),
      iconify('Cantique et prière', '<p><strong>Cantique 0 et prière</strong></p>', 'list')],
    actions: [{ label: 'Ajouter une semaine', run: () => addDocOfKind('106', 'Semaine', mwbWeek('JJ-JJ MOIS', 'LECTURE BIBLIQUE')) }, { label: 'Générer les semaines de la période', run: genWeeks }],
  },
  {
    id: 'awake', em: '📰', label: 'Réveillez-vous !', desc: 'Numéro avec couverture et articles.',
    meta: { publicationType: 'Awake!', categorySymbol: 'g', fileSymbol: 'g', symbolBase: 'g', title: 'Réveillez-vous !' }, fields: ['month'],
    skeleton(meta, o) {
      const cover = doc('Couverture', '39', `<header>\n<h1 class="coverTtl"><strong>${e(meta.shortTitle.toUpperCase())}</strong></h1>\n</header>`);
      const toc = doc('Sommaire', '68', `<header>\n<h1><strong>SOMMAIRE</strong></h1>\n</header>\n<div class="bodyTxt">\n<p>…</p>\n</div>`);
      const a1 = doc('Article de couverture', '11', `<header>\n<p class="contextTtl"><strong>DOSSIER</strong></p>\n<h1><strong>Titre</strong></h1>\n</header>\n<div class="bodyTxt">\n<p>Texte.</p>\n</div>`);
      return { docs: [cover, toc, a1], menu: [{ id: uid(), title: meta.shortTitle, children: [item('Couverture', cover), item('Sommaire', toc), item('Article de couverture', a1)] }] };
    },
    insert: [iconify('Intertitre', '<h2 class="du-color--coolGray-700"><strong>INTERTITRE</strong></h2>', 'type')],
    actions: [{ label: 'Ajouter un article', run: () => addDocOfKind('11', 'Article') }, { label: 'Ajouter un encadré', run: () => addDocOfKind('10', 'Encadré') }],
  },
  {
    id: 'bible', em: '📖', label: 'Bible', desc: 'Livres, chapitres et versets numérotés ; identifiants de versets MEPS ; tables Bible générées.',
    meta: { publicationType: 'Bible', categorySymbol: 'bi', hasChapterNumbers: true }, fields: ['bibleVersion'],
    skeleton(meta) {
      const cover = doc('Couverture', '39', `<header>\n<h1 class="coverTtl"><strong>${e(meta.title.toUpperCase())}</strong></h1>\n</header>`);
      const title = doc('Page de titre', '18', `<header>\n<p class="contextTtl"><strong>Page de titre</strong></p>\n<h1><strong>${e(meta.title)}</strong></h1>\n</header>\n<div class="bodyTxt">\n<p class="si">Page des éditeurs.</p>\n</div>`);
      return { docs: [cover, title], menu: [{ id: uid(), title: meta.title, children: [item('Couverture', cover), group('Écritures hébraïques'), group('Écritures grecques')] }] };
    },
    insert: [{ icon: 'verse', label: 'Verset suivant (numéroté automatiquement)', inline: true, html: () => nextVerseHtml() }, iconify('Nouveau paragraphe de versets', '<p class="sb"><span class="v">\u200b</span></p>', 'type'), iconify('Titre de section', '<h3 class="du-color--coolGray-700"><strong>Titre de section</strong></h3>', 'type')],
    actions: [],
    struct: bibleStruct,
  },
];
export const profileById = (id) => PROFILES.find((p) => p.id === id);
export const profileOf = (meta) => profileById(meta?.profile) || PROFILES.find((p) => p.meta.publicationType === meta?.publicationType) || PROFILES[0];

function boxHtml(title) { return `<div class="boxSupplement du-bgColor--warmGray-50 du-borderStyle-top--solid du-borderWidth--10 du-borderColor--coral-500"><aside><div class="boxTtl dc-ttClassStyle--unset du-borderStyle-top--solid du-borderColor--coral-500 du-borderWidth--2 du-margin-top--6 du-margin-children-vertical--6"><h2><strong>${e(title)}</strong></h2></div><div class="boxContent du-padding-top--0"><p>Texte de l’encadré.</p></div></aside></div>`; }
function chapterHtml(ctx, title) { return `<header>\n<p class="contextTtl"><strong>${e(ctx)}</strong></p>\n<h1><strong>${e(title)}</strong></h1>\n</header>\n<div class="bodyTxt">\n<p><span class="parNum"></span>Écrivez votre texte ici.</p>\n</div>`; }

/** Prochain numéro de verset du document courant. */
function nextVerseHtml() {
  const art = document.getElementById('ed-article'); const d = S.project.docs[S.index]; const b = d?.bible;
  const nums = [...art.querySelectorAll('.v')].map((s) => +(s.querySelector('.vl,.cl')?.textContent.match(/\d+/)?.[0] || 0)); const v = (nums.length ? Math.max(...nums) : 0) + 1;
  return `<span id="v${b?.book || 0}-${b?.chapter || 1}-${v}-1" class="v"><span class="vl">${v} </span>\u200b</span> `;
}

// ------------------------------------------------------------------------------------------------ actions de plan (génériques)
const tab = () => S.project.menu.at(-1) || (S.project.menu.push({ id: uid(), title: S.project.meta.title, children: [] }), S.project.menu.at(-1));
const refresh = () => { emit('doc'); emit('menu'); changed('docs'); };
function addDocOfKind(kind, label, html = null) {
  const m = S.project.meta, n = S.project.docs.filter((d) => d.kind === kind).length + 1; const title = `${label} ${n}`;
  const d = doc(title, kind, html || `<header>\n<p class="contextTtl"><strong>SUR-TITRE</strong></p>\n<h1><strong>${e(title)}</strong></h1>\n</header>\n<div class="bodyTxt">\n<p>Écrivez votre texte ici.</p>\n</div>`);
  S.project.docs.push(d); tab().children.push(item(title, d)); refresh(); return d;
}
function addChapter(kind, label) {
  const n = S.project.docs.filter((d) => d.chapterNumber).length + 1; const title = `${label} ${n}`;
  const d = doc(title, kind, chapterHtml(title.toUpperCase(), 'Titre'), { chapterNumber: n }); S.project.docs.push(d);
  const t = tab(); const last = [...t.children].reverse().find((c) => c.children); (last || t).children.push(item(title, d)); refresh();
}
function addGroup(title) { tab().children.push(group(title)); refresh(); }
function fillWeeks() {
  const m = S.project.meta; const month0 = Math.max(0, +String(m.issueTagNumber).slice(4, 6) - 1); const weeks = mondays(m.year, month0, 1); const loc = locale();
  const studies = S.project.docs.filter((d) => d.kind === '40'); studies.forEach((d, i) => { const w = weeks[i]; if (!w) return; d.html = d.html.replace(/(<p class="contextTtl du-color--white"><strong>)[^<]*(<\/strong>)/, `$1SEMAINE DU ${weekLabel(w[0], w[1], loc).toUpperCase()}$2`); });
  refresh(); import('./project.js').then((p) => p.loadDoc());
}
function genWeeks() {
  const m = S.project.meta; const month0 = Math.max(0, +String(m.issueTagNumber).slice(4, 6) - 1); const loc = locale();
  const t = tab(); mondays(m.year, month0, 2).forEach(([a, b]) => { const l = weekLabel(a, b, loc); if (S.project.docs.some((d) => d.title === l)) return; const d = doc(l, '106', mwbWeek(l, 'Lecture biblique de la semaine'), { tocTitle: l }); S.project.docs.push(d); t.children.push(item(l, d)); });
  refresh();
}
function addDocAfter() {}

// ------------------------------------------------------------------------------------------------ plan « Bible » : grille des 66 livres
async function bibleStruct(pane, helpers) {
  const { $, toast } = helpers; const m = S.project.meta; const books = S.meps?.bibleBooks(m.mepsLanguageIndex, m.bibleVersion)?.books || [];
  const have = new Set(S.project.docs.filter((d) => d.bible).map((d) => d.bible.book));
  pane.innerHTML += `<div class="note" style="margin:8px">Cliquez un livre pour créer ses <b>chapitres</b> (un document par chapitre, avec les versets numérotés selon la base MEPS). Les livres déjà créés sont en bleu ; cliquez-les pour ouvrir le premier chapitre.</div>
    <div class="bible-grid" id="bgrid">${books.map(([n, names]) => `<button data-b="${n}" class="${have.has(n) ? 'have' : ''}" title="${e(names[0])}">${e(names[1] || names[0])}</button>`).join('')}</div>
    <div class="pane-foot"><button class="sm" id="bAll">Créer tous les livres (66)</button></div>`;
  const rv = S.meps.resolveVerse(m.bibleVersion);
  const make = (n) => {
    if (S.project.docs.some((d) => d.bible?.book === n)) return false;
    const name = books.find(([b]) => b === n)?.[1][0] || `Livre ${n}`; const nCh = S.meps.chapterCount(n, m.bibleVersion); const g = group(name);
    for (let c = 1; c <= nCh; c++) {
      let nV = 0; while (rv(n, c, nV + 1, c, nV + 1)) nV++;
      const d = doc(`${name} ${c}`, '13', bibleChapterHtml(n, name, c, nV || 1), { chapterNumber: c, bible: { book: n, chapter: c, bookName: name } });
      S.project.docs.push(d); g.children.push(item(`${name} ${c}`, d));
    }
    const t = tab(); const host = t.children.find((x) => x.children && x.title === (n <= 39 ? 'Écritures hébraïques' : 'Écritures grecques')) || t;
    host.children.push(g); return true;
  };
  $('#bgrid', pane).addEventListener('click', (ev) => {
    const b = ev.target.closest('button'); if (!b) return; const n = +b.dataset.b;
    if (b.classList.contains('have')) { const i = S.project.docs.findIndex((d) => d.bible?.book === n); import('./project.js').then((p) => p.selectDoc(i)); return; }
    make(n); b.classList.add('have'); refresh(); toast('Livre créé.');
  });
  $('#bAll', pane).addEventListener('click', () => { let k = 0; books.forEach(([n]) => { if (make(n)) k++; }); refresh(); $$all(pane).forEach((b) => b.classList.add('have')); toast(`${k} livre(s) créé(s).`); });
}
const $$all = (p) => [...p.querySelectorAll('#bgrid button')];

// ------------------------------------------------------------------------------------------------ création d'un projet depuis un profil
export function buildFromProfile(profile, meta, o = {}) {
  const sk = profile.skeleton(meta, o);
  return { meta: { ...meta, profile: profile.id }, docs: sk.docs, menu: sk.menu };
}
