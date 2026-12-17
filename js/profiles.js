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

/** Période d'une semaine, en majuscules, comme l'en-tête des articles d'étude : « 7-13 DÉCEMBRE 2026 » ou « 28 DÉCEMBRE 2026 – 3 JANVIER 2027 ». */
export function weekRange(a, b, loc = 'fr') {
  const ma = monthName(a.getMonth(), a.getFullYear(), loc), mb = monthName(b.getMonth(), b.getFullYear(), loc);
  const t = a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() ? `${fmtDay(a, loc)}-${fmtDay(b, loc)}\u00a0${ma}\u00a0${a.getFullYear()}`
    : a.getFullYear() === b.getFullYear() ? `${fmtDay(a, loc)}\u00a0${ma} – ${fmtDay(b, loc)}\u00a0${mb}\u00a0${b.getFullYear()}`
    : `${fmtDay(a, loc)}\u00a0${ma}\u00a0${a.getFullYear()} – ${fmtDay(b, loc)}\u00a0${mb}\u00a0${b.getFullYear()}`;
  return t.toUpperCase();
}

// ------------------------------------------------------------------------------------------------ gabarits : Cahier Vie et ministère
const SEC = {
  gem: { icon: 'dc-icon--gem', bg: 'teal-600', fg: 'teal-700', mv: '8', title: 'JOYAUX DE LA PAROLE DE DIEU' },
  wheat: { icon: 'dc-icon--wheat', bg: 'gold-600', fg: 'gold-700', mv: '12', title: 'APPLIQUE-TOI AU MINISTÈRE' },
  sheep: { icon: 'dc-icon--sheep', bg: 'red-600', fg: 'maroon-600', mv: '12', title: 'VIE CHRÉTIENNE' },
};
export const mwbSection = (k) => { const s = SEC[k]; return `<div class="du-fontSize--basePlus2 ${s.icon} dc-icon-layout--top dc-icon-bgColor--${s.bg} dc-icon-color--white dc-icon-margin-inlineEnd--8 dc-icon-padding--5 dc-icon-size--baseMinus1 du-margin-vertical--${s.mv}"><h2 class="du-fontSize--base du-color--${s.fg} du-margin-vertical--0"><strong>${s.title}</strong></h2></div>`; };
const MW = 'du-margin-inlineStart--5 du-margin-inlineStart-desktopOnly--6';
const mwH3 = (k, n, title) => `<h3 class="du-fontSize--base du-color--${SEC[k].fg} du-margin-top--8 du-margin-bottom--0"><strong>${n}. ${e(title)}</strong></h3>`;
/** Partie courte « (4 min) texte » (ministère, lecture de la Bible…). */
export const mwbPart = (k, n, title, min, text) => `${mwH3(k, n, title)}\n<div class="${MW} du-margin-top--1 du-margin-children-vertical--0"><p>(${min} min) ${e(text)}</p></div>`;
/** Partie avec durée à part puis plusieurs paragraphes (discours, besoins de l'assemblée…). */
export const mwbBlock = (k, n, title, min, paras = [], meditation = false) => `${mwH3(k, n, title)}\n<div class="${MW}"><div class="du-margin-top--1 du-margin-children-vertical--0"><p>(${min} min)</p></div>\n${paras.map((t) => `<p>${t}</p>`).join('\n')}${meditation ? `\n<p><span class="du-color--${SEC[k].fg}"><strong>SUJET DE MÉDITATION :</strong></span> Question à méditer.</p>` : ''}</div>`;
/** Liste de questions avec zones de réponse (« Perles spirituelles », « Que diriez-vous ? »). Les champs « Ta réponse » sont ajoutés à la génération. */
export const mwbQuestions = (qs) => `<ul class="du-listStyleType--none du-padding-inlineStart--0">\n${qs.map((q, i) => `<li${i ? ' class="du-margin-top--8"' : ''}><p>${q}</p></li>`).join('\n')}\n</ul>`;
export const mwbPearls = (k, n) => `${mwH3(k, n, 'Perles spirituelles')}\n<div class="${MW}"><div class="du-margin-top--1 du-margin-children-vertical--0"><p>(10 min)</p></div>\n${mwbQuestions(['Texte biblique : Question sur le passage ?', 'Quelles perles spirituelles avez-vous tirées de la lecture de la Bible de cette semaine ?'])}</div>`;
export const mwbDiscuss = (k, n) => `${mwH3(k, n, 'Que diriez-vous ?')}\n<div class="${MW}"><div class="du-margin-top--1 du-margin-children-vertical--0"><p>(5 min). Discussion. TÉMOIGNAGE INFORMEL. Montrer l’illustration, puis demander à l’assistance :</p></div>\n${mwbQuestions(['Première question ?', 'Deuxième question ?'])}</div>`;
export const mwbOpening = () => `<p><strong>Cantique 0</strong> <strong>et prière | Paroles d’introduction</strong> (1 min)</p>`;
export const mwbClosing = () => `<h3 class="du-fontSize--base du-margin-top--8"><strong>Paroles de conclusion</strong> <span class="du-fontWeight--normal">(3 min)</span></h3>\n<p><strong>Cantique 0</strong> <strong>et prière</strong></p>`;
export const mwbWeek = (label, reading) => `<header>\n<h1 class="dc-bleedToArticleEdge dc-paddingToContentEdge du-bgColor--bgSecondary du-fontSize--basePlus2 du-padding-vertical--2"><strong>${e(label.toUpperCase())}</strong></h1>\n<h2 class="du-fontSize--base du-margin-top--2 du-margin-top-desktopOnly--4"><strong>${e(reading.toUpperCase())}</strong></h2>\n</header>
<div class="bodyTxt">
${mwbOpening()}
${mwbSection('gem')}
${mwbBlock('gem', 1, 'Titre du discours', 10, ['Idée principale du discours.'], true)}
${mwbPearls('gem', 2)}
${mwbPart('gem', 3, 'Lecture de la Bible', 4, 'Passage biblique.')}
${mwbSection('wheat')}
${mwbPart('wheat', 4, 'Engage la conversation', 3, 'DE MAISON EN MAISON. Démonstration.')}
${mwbPart('wheat', 5, 'Entretiens l’intérêt', 4, 'TÉMOIGNAGE INFORMEL. Démonstration.')}
${mwbDiscuss('wheat', 6)}
${mwbSection('sheep')}
<p><strong>Cantique 0</strong></p>
${mwbBlock('sheep', 7, 'Besoins de l’assemblée', 15)}
${mwbPart('sheep', 8, 'Étude biblique de l’assemblée', 30, 'Livre, paragraphes.')}
${mwbClosing()}
</div>`;
/** Numéro de la prochaine partie du cahier (compte les titres « N. … » du document ouvert). */
const nextPart = () => { const h = S.editor?.getHtml?.() || ''; return (h.match(/<h3[^>]*><strong>\d+\./g) || []).length + 1; };
const mwbItems = () => [
  { icon: 'list', label: 'Cantique (titre automatique)…', run: () => import('./songs.js').then((m) => m.pickSong()) },
  iconify('Cantique et prière d’introduction', mwbOpening(), 'list'),
  iconify('Joyaux — section', mwbSection('gem'), 'gem'), { icon: 'plus', label: 'Joyaux — discours (sujet de méditation)', html: () => mwbBlock('gem', nextPart(), 'Titre du discours', 10, ['Idée principale du discours.'], true) },
  { icon: 'plus', label: 'Joyaux — perles spirituelles (champs de réponse)', html: () => mwbPearls('gem', nextPart()) }, { icon: 'plus', label: 'Joyaux — lecture de la Bible', html: () => mwbPart('gem', nextPart(), 'Lecture de la Bible', 4, 'Passage biblique.') },
  iconify('Applique-toi — section', mwbSection('wheat'), 'wheat'),
  { icon: 'plus', label: 'Ministère — Engage la conversation (3 min)', html: () => mwbPart('wheat', nextPart(), 'Engage la conversation', 3, 'DE MAISON EN MAISON. Démonstration.') },
  { icon: 'plus', label: 'Ministère — Entretiens l’intérêt (4 min)', html: () => mwbPart('wheat', nextPart(), 'Entretiens l’intérêt', 4, 'TÉMOIGNAGE INFORMEL. Démonstration.') },
  { icon: 'plus', label: 'Ministère — Fais des disciples (5 min)', html: () => mwbPart('wheat', nextPart(), 'Fais des disciples', 5, 'DANS LE MINISTÈRE. Démonstration.') },
  { icon: 'plus', label: 'Ministère — Explique tes croyances (5 min)', html: () => mwbPart('wheat', nextPart(), 'Explique tes croyances', 5, 'Démonstration ou discours.') },
  { icon: 'plus', label: 'Ministère — Discours (5 min)', html: () => mwbPart('wheat', nextPart(), 'Discours', 5, 'Discours.') },
  { icon: 'plus', label: 'Ministère — Que diriez-vous ? (discussion)', html: () => mwbDiscuss('wheat', nextPart()) },
  iconify('Vie chrétienne — section', mwbSection('sheep'), 'sheep'),
  { icon: 'plus', label: 'Vie chrétienne — partie (15 min)', html: () => mwbBlock('sheep', nextPart(), 'Titre de la partie', 15, ['Discussion avec l’assistance.']) },
  { icon: 'plus', label: 'Vie chrétienne — Besoins de l’assemblée (15 min)', html: () => mwbBlock('sheep', nextPart(), 'Besoins de l’assemblée', 15) },
  { icon: 'plus', label: 'Vie chrétienne — Étude biblique de l’assemblée (30 min)', html: () => mwbPart('sheep', nextPart(), 'Étude biblique de l’assemblée', 30, 'Livre, paragraphes.') },
  iconify('Paroles de conclusion + cantique', mwbClosing(), 'list'),
];

// ------------------------------------------------------------------------------------------------ gabarits : Tour de Garde
/** Les 4 couleurs d'article de La Tour de Garde (relevées dans les numéros officiels). */
export const WT_COLORS = [['coral-500', 'Corail'], ['cyan-600', 'Cyan'], ['gold-600', 'Or'], ['indigo-600', 'Indigo']];
/** Toutes les teintes de collector.css (24 teintes × 10 nuances). Les numéros officiels utilisent surtout la nuance 500 ou 600. */
export const WT_HUES = ['coral', 'orange', 'amber', 'gold', 'yellow', 'lime', 'green', 'sage', 'mint', 'jade', 'teal', 'turquoise', 'cyan', 'blue', 'indigo', 'violet', 'purple', 'pink', 'red', 'maroon', 'brown', 'warmGray', 'coolGray', 'gray'];
export const WT_SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900];
// teinte d'accent = tout du-bgColor/du-borderColor sauf le fond gris clair des encadrés (warmGray-50)
const WT_RE = /du-(bgColor|borderColor)--(?!warmGray-50\b)([A-Za-z]+-\d+)/g;
export const wtColorOf = (html) => { const m = /dc-bleedToArticleEdge[^"]*du-bgColor--([A-Za-z]+-\d+)/.exec(html || '') || /du-borderColor--(?!warmGray-50\b)([A-Za-z]+-\d+)/.exec(html || ''); return m ? m[1] : 'coral-500'; };
/** Applique une couleur à tout l'article : bandeau de dates, filets, « En bref », encadrés. Les encadrés or et indigo ont un fond gris clair (comme les numéros officiels). */
export function wtRecolor(html, color) {
  let h = html.replace(WT_RE, (_, k) => `du-${k}--${color}`);
  const tinted = /^(gold|indigo)-[5-9]00$/.test(color);
  h = h.replace(/<div class="boxSupplement([^"]*)"/g, (_, c) => { c = c.replace(' du-bgColor--warmGray-50', ''); return `<div class="boxSupplement${tinted ? ' du-bgColor--warmGray-50' : ''}${c}"`; });
  return h;
}
export const wtSong = (n = 0, t = 'Titre du cantique') => `<div class="du-color--textSubdued du-margin-vertical--8"><p class="pubRefs"><strong>CANTIQUE ${n}</strong> ${e(t)}</p></div>`;
export const wtBrief = (t = 'Résumé de l’article.') => `<div class="du-color--textSubdued du-borderStyle-inlineStart--solid du-borderWidth--2 du-borderColor--coral-500 du-margin-vertical--8 du-margin-children--0 du-padding-inlineStart--4 du-padding-vertical--1"><p class="pubRefs"><strong>EN BREF</strong></p><p class="pubRefs">${t}</p></div>`;
/** Article d'étude : même balisage qu'un article officiel (en-tête daté, cantique, titre, texte thème, « En bref », corps, encadré de révision, cantique final). */
export const wtStudy = (title, dates, theme = 'Texte thème', ref = '<a class="b" href="jwpub://b/NWTR/43:17:17-43:17:17">JEAN 17:17</a>') => `<header>
<div class="dc-bleedToArticleEdge dc-paddingToContentEdge du-bgColor--coral-500 du-padding-vertical--2"><p class="contextTtl du-color--white"><strong>${e(dates)}</strong></p></div>
${wtSong(0, 'Titre du cantique')}
<h1 class="du-color--coolGray-700 du-margin-top--8"><strong>${e(title)}</strong></h1>
</header>
<div class="du-color--textSubdued du-margin-vertical--8"><p class="themeScrp"><em>« ${e(theme)} »</em> (${ref}).</p></div>
${wtBrief()}
<div class="bodyTxt">
<p class="qu"><strong>1.</strong> Première question d’étude ?</p>
<p><span class="parNum"></span>Premier paragraphe d’étude.</p>
</div>
${wtReview()}
${wtSong(0, 'Titre du cantique')}`;
export const wtReview = (qs = ['Première question de révision ?', 'Deuxième question de révision ?', 'Troisième question de révision ?']) => `<div class="blockTeach dc-ttClassStyle--unset"><aside><div class="boxTtl dc-ttClassStyle--unset du-borderStyle-top--solid du-borderColor--coral-500 du-borderWidth--2 du-margin-top--6 du-margin-children-vertical--6"><h2><strong>QUE RÉPONDRAIS-TU ?</strong></h2></div>
<div class="boxContent dc-ttClassStyle--unset"><ul>${qs.map((q) => `<li><p>  ${q}</p>\n</li>`).join('\n')}
</ul>
</div>
</aside></div>`;
export const wtBox = (title = 'Titre de l’encadré', color = 'cyan-600') => `<div class="boxSupplement du-borderStyle-top--solid du-borderWidth--10 du-borderColor--${color}"><aside><div class="boxTtl du-color--coolGray-700"><h2><strong>${e(title)}</strong></h2></div>
<div class="boxContent"><p>Texte de l’encadré.</p>
</div>
</aside></div>`;
export const wtFigure = (file = 'image.jpg', alt = 'Description de l’illustration.', caption = 'Légende de l’illustration (voir paragraphe 1).') => `<div class="du-margin-top--8"><figure><img src="jwpub-media://${file}" data-jw-media="${file}" alt="${e(alt)}"><figcaption class="figcaption"><p>${e(caption)}</p></figcaption></figure></div>
<hr class="du-width--oneQuarter du-borderColor--coral-500 du-borderWidth--2 du-margin-top--0 du-margin-bottom--8">`;
export const wtToc = (entries) => `<header>
<h1 class="featureTtl"><strong>Sommaire</strong></h1>
</header>
<div class="groupTOC"><h2><strong>DANS CE NUMÉRO</strong></h2>
${entries.join('\n')}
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
    /** Titres de la publication comme dans le jwpub officiel : année après deux espaces, titre non daté, propriétés de l'édition, dates des semaines. */
    finalize(meta, o) {
      const loc = locale(); const month0 = o.month ?? 0; const weeks = mondays(meta.year, month0, 1).slice(0, 5); const yr = meta.year;
      const base = meta.title.replace(/\s+\d{4}$/, ''); const short = `La Tour de Garde (étude)  ${yr}`;
      meta.title = `${base}  ${yr}`; meta.shortTitle = short; meta.displayTitle = short; meta.referenceTitle = short; meta.undatedReferenceTitle = 'La Tour de Garde (étude)'; meta.undatedSymbol = 'w';
      meta.issueNumber = month0 + 1;
      if (weeks.length) {
        const ymd = (d) => d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); const a = weeks[0][0], b = weeks[weeks.length - 1][1];
        meta.firstDatedTextDateOffset = ymd(a); meta.lastDatedTextDateOffset = ymd(b);
        const dt = (d) => `${fmtDay(d, loc)}\u00a0${monthName(d.getMonth(), d.getFullYear(), loc)}\u00a0${d.getFullYear()}`;
        meta.issueProperties = { title: `La Tour de Garde, ${monthName(month0, yr, loc)} ${yr}`, undatedTitle: 'La Tour de Garde (édition d’étude)', coverTitle: `Articles d’étude du ${dt(a)} au ${dt(b)}`, symbol: `${meta.symbol}.${String(month0 + 1).padStart(2, '0')}`, undatedSymbol: 'w' };
      }
      return meta;
    },
    skeleton(meta, o) {
      const loc = locale(); const month0 = (o.month ?? 0); const weeks = mondays(meta.year, month0, 1);
      const mName = monthName(month0, meta.year, loc).toUpperCase() + ' ' + meta.year;
      const rngAll = weeks.length ? weekRange(weeks[0][0], weeks[weeks.length - 1][1], loc) : '';
      const cover = doc('Édition d’étude', '39', `<header>\n<h1 class="coverTtl">Édition d’étude</h1>\n<h2><strong>${e(mName)}</strong></h2>\n<h2>ARTICLES D’ÉTUDE POUR : ${e(rngAll)}</h2>\n</header>\n<div class="copyrightInfo"><p class="st">© ${meta.year} Watch Tower Bible and Tract Society of Pennsylvania</p>\n</div>\n<div class="bodyTxt">\n<p class="sn"><strong>Ce document ne peut être vendu. Sa diffusion s’inscrit dans le cadre d’une œuvre mondiale d’enseignement biblique rendue possible par des offrandes volontaires.</strong></p>\n<p class="sn">Sauf indication contraire, les citations de la Bible sont tirées de la version en français moderne <em>La Bible. Traduction du monde nouveau</em>.</p>\n</div>`, { subtitle: mName });
      const arts = weeks.slice(0, 5).map(([a, b], i) => { const rng = weekRange(a, b, loc); return doc(`Article d’étude ${i + 1}`, '40', wtRecolor(wtStudy(`Article d’étude ${i + 1}`, rng), WT_COLORS[i % 4][0]), { contextTitle: rng }); });
      const toc = doc('Sommaire', '68', wtToc(arts.flatMap((d, i) => [`<h3>Article d’étude (${weekLabel(weeks[i][0], weeks[i][1], loc)})</h3>`, `<p class="se"> ${6 * (i + 1)}  <a class="it" data-jw-doc="${d.id}"><strong>${e(d.title)}</strong></a></p>`])), { featureTitle: 'Sommaire' });
      return { docs: [cover, toc, ...arts], menu: [{ id: uid(), title: meta.shortTitle, children: [item(cover.title, cover), item('Sommaire', toc), ...arts.map((d) => item(d.title, d))] }] };
    },
    insert: [iconify('Question d’étude', '<p class="qu"><strong>1.</strong> Question d’étude ?</p>', 'edit'), iconify('Paragraphe numéroté', '<p><span class="parNum"></span>Texte du paragraphe.</p>', 'type'), { icon: 'list', label: 'Cantique (titre automatique)…', run: () => import('./songs.js').then((m) => m.pickSong()) }, iconify('Encadré « Que répondrais-tu ? »', wtReview(), 'box'), iconify('Encadré (information)', wtBox(), 'box'), iconify('Illustration avec légende', wtFigure(), 'image'), iconify('« En bref »', wtBrief(), 'layers'), iconify('Intertitre', '<h2 class="du-color--coolGray-700 du-textAlign--center"><strong>INTERTITRE</strong></h2>', 'type')],
    actions: [{ label: 'Ajouter un article d’étude', run: () => addDocOfKind('40', 'Article d’étude', wtRecolor(wtStudy('Titre de l’article', '… – … 2027'), WT_COLORS[S.project.docs.filter((d) => d.kind === '40').length % 4][0])) }, { label: 'Ajouter un article (histoire, jeunes…)', run: () => addDocOfKind('11', 'Article') }, { label: 'Ajouter un encadré / chronique', run: () => addDocOfKind('10', 'Chronique') }, { label: 'Remplir les semaines du mois', run: fillWeeks }],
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
    insert: mwbItems(),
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

export function boxHtml(title) { return `<div class="boxSupplement du-bgColor--warmGray-50 du-borderStyle-top--solid du-borderWidth--10 du-borderColor--coral-500"><aside><div class="boxTtl dc-ttClassStyle--unset du-borderStyle-top--solid du-borderColor--coral-500 du-borderWidth--2 du-margin-top--6 du-margin-children-vertical--6"><h2><strong>${e(title)}</strong></h2></div><div class="boxContent du-padding-top--0"><p>Texte de l’encadré.</p></div></aside></div>`; }
function chapterHtml(ctx, title) { return `<header>\n${ctx ? `<p class="contextTtl"><strong>${e(ctx)}</strong></p>\n` : ''}<h1><strong>${e(title)}</strong></h1>\n</header>\n<div class="bodyTxt">\n<p><span class="parNum"></span>Écrivez votre texte ici.</p>\n</div>`; }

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
  const studies = S.project.docs.filter((d) => d.kind === '40'); studies.forEach((d, i) => { const w = weeks[i]; if (!w) return; const rng = weekRange(w[0], w[1], loc); d.contextTitle = rng; d.html = d.html.replace(/(<p class="contextTtl du-color--white"><strong>)[^<]*(<\/strong>)/, `$1${rng}$2`); });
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

// ------------------------------------------------------------------------------------------------ autres types de publications (toutes les catégories du catalogue)
const songHtmlDoc = (n, t) => `<header>\n<p class="contextTtl"><strong>CANTIQUE ${n}</strong></p>\n<h1><strong>${e(t)}</strong></h1>\n</header>\n<p class="themeScrp">(<a class="b" href="jwpub://b/NWTR/66:4:11-66:4:11">Révélation 4:11</a>)</p>\n<div class="bodyTxt">\n<ol class="source"><li>\n<p class="sl"><span class="txtSrcBullet">1.</span> Première ligne du couplet,</p>\n<p class="sz">Deuxième ligne.</p>\n<p class="sp">Troisième ligne,</p>\n<p class="sz">Quatrième ligne.</p>\n</li></ol>\n</div>`;
/** Profil générique : couverture, éventuellement page de titre, puis des documents de départ. */
function simple(id, em, label, desc, group, meta, o = {}) {
  const docs = o.docs || [['Premier document', '11', (t) => chapterHtml('', t)]];
  return {
    id, em, label, desc, group, meta: { title: meta.title || label, ...meta }, fields: o.fields || [],
    skeleton(m) {
      const cover = doc('Couverture', '39', `<header>\n<h1 class="coverTtl"><strong>${e(m.title.toUpperCase())}</strong></h1>\n</header>`);
      const first = [cover]; if (o.titlePage !== false) first.push(doc('Page de titre', '18', `<header>\n<p class="contextTtl"><strong>Page de titre</strong></p>\n<h1><strong>${e(m.title)}</strong></h1>\n</header>\n<div class="bodyTxt">\n<p class="si">Page des éditeurs.</p>\n</div>`));
      const rest = docs.map(([t, k, f, x], i) => doc(t, k, f(t, i + 1), x || {}));
      const all = [...first, ...rest];
      return { docs: all, menu: [{ id: uid(), title: m.shortTitle || m.title, children: all.map((d) => item(d.title, d)) }] };
    },
    insert: o.insert || [], actions: o.actions || [{ label: 'Ajouter un document', run: () => addDocOfKind('11', 'Nouveau document') }],
  };
}
const catOf = (type, sym) => ({ publicationType: type, categorySymbol: sym });
PROFILES.push(
  simple('glossary', '📚', 'Glossaire / lexique', 'Définitions classées (catégorie Livre › Glossaire).', 'Livres et brochures', { ...catOf('Glossary', 'gloss'), fileSymbol: 'gloss', symbolBase: 'lex', title: 'Lexique' }, { docs: [['Introduction', '11', (t) => chapterHtml('', t)], ['A', '11', (t) => chapterHtml('LETTRE A', 'A')], ['B', '11', (t) => chapterHtml('LETTRE B', 'B')]] }),
  simple('songbook', '🎵', 'Recueil de cantiques', 'Un cantique = un document (couplets et refrain), comme « Chantons joyeusement ».', 'Livres et brochures', { ...catOf('Book', 'bk'), symbolBase: 'cant', title: 'Recueil de cantiques' }, { docs: [['Cantique 1', '31', (t, i) => songHtmlDoc(i, 'Titre du cantique')], ['Cantique 2', '31', (t, i) => songHtmlDoc(i, 'Titre du cantique')]], actions: [{ label: 'Ajouter un cantique', run: () => addDocOfKind('31', 'Nouveau cantique', songHtmlDoc(0, 'Titre du cantique')) }] }),
  simple('booklet', '📙', 'Livret', 'Petite publication (catégorie Brochure › Livret).', 'Livres et brochures', { ...catOf('Booklet', 'brch'), symbolBase: 'lv', title: 'Mon livret' }, { docs: [['Partie 1', '11', (t) => chapterHtml('PARTIE 1', 'Titre')]] }),
  simple('dailytext', '🌅', 'Texte du jour (« Examinons les Écritures »)', 'Un document par mois ou par semaine.', 'Périodiques', { ...catOf('Brochure', 'brch'), symbolBase: 'es', title: 'Examinons les Écritures chaque jour' }, { docs: [['Janvier', '11', (t) => chapterHtml('', t.toUpperCase())], ['Février', '11', (t) => chapterHtml('', t.toUpperCase())]] }),
  simple('km', '📆', 'Ministère du Royaume', 'Ancien bulletin mensuel de la congrégation.', 'Périodiques', { ...catOf('Kingdom Ministry', 'km'), symbolBase: 'km', title: 'Notre ministère du Royaume', fileSymbol: 'km' }, { docs: [['Article 1', '11', (t) => chapterHtml('', t)]] }),
  simple('program', '🗓️', 'Programme (assemblée…)', 'Programme du matin et de l’après-midi.', 'Programmes et documents', { ...catOf('Program', 'pgm'), symbolBase: 'pgm', title: 'Programme de l’assemblée' }, { titlePage: false, docs: [['Programme du matin', '11', (t) => chapterHtml('SAMEDI', t)], ['Programme de l’après-midi', '11', (t) => chapterHtml('SAMEDI', t)]] }),
  simple('index', '🔎', 'Index', 'Entrées alphabétiques renvoyant à des publications.', 'Programmes et documents', { ...catOf('Index', 'dx'), symbolBase: 'dx', title: 'Index des publications' }, { docs: [['A', '11', (t) => chapterHtml('', t)]] }),
  simple('manual', '📋', 'Manuel / directives', 'Instructions, procédures (catégorie Manuel).', 'Programmes et documents', { ...catOf('Manual/Guidelines', 'manual'), symbolBase: 'S-', title: 'Instructions' }, { docs: [['Introduction', '11', (t) => chapterHtml('', t)]] }),
  simple('packet', '🗂️', 'Dossier d’information', 'Plusieurs documents regroupés.', 'Programmes et documents', { ...catOf('Information Packet', 'manual'), symbolBase: 'dos', title: 'Dossier d’information' }, { docs: [['Document 1', '11', (t) => chapterHtml('', t)]] }),
  simple('form', '📝', 'Formulaire', 'Document court à remplir.', 'Programmes et documents', { ...catOf('Form', 'fm'), symbolBase: 'S-', title: 'Formulaire' }, { titlePage: false, docs: [['Formulaire', '11', (t) => chapterHtml('', t)]] }),
  simple('letter', '✉️', 'Lettre', 'Lettre aux congrégations.', 'Programmes et documents', { ...catOf('Letter', 'lt'), symbolBase: 'lt', title: 'Lettre' }, { titlePage: false, docs: [['Lettre', '11', (t) => chapterHtml('', t)]] }),
  simple('talk', '🎤', 'Plan de discours', 'Plan avec idées principales et textes.', 'Programmes et documents', { ...catOf('Talk', 'talk'), symbolBase: 'S-', title: 'Plan de discours' }, { titlePage: false, docs: [['Plan', '11', (t) => chapterHtml('DISCOURS', t)]] }),
  simple('web', '🌐', 'Article web', 'Un article indépendant.', 'Programmes et documents', { ...catOf('Web', 'web'), symbolBase: 'art', title: 'Article' }, { titlePage: false, docs: [['Article', '11', (t) => chapterHtml('', t)]] }),
);
// regroupement dans la fenêtre « Nouvelle publication »
const GROUPS = { book: 'Livres et brochures', brochure: 'Livres et brochures', tract: 'Livres et brochures', bible: 'Livres et brochures', watchtower: 'Périodiques', awake: 'Périodiques', mwb: 'Périodiques' };
PROFILES.forEach((p) => { p.group = p.group || GROUPS[p.id] || 'Autres'; });
export const PROFILE_GROUPS = ['Livres et brochures', 'Périodiques', 'Programmes et documents', 'Autres'];

export function buildFromProfile(profile, meta, o = {}) {
  if (profile.finalize) meta = profile.finalize(meta, o);
  const sk = profile.skeleton(meta, o);
  return { meta: { ...meta, profile: profile.id }, docs: sk.docs, menu: sk.menu };
}
