// Jeux de styles de paragraphe, adaptés à chaque type de publication.
// Les classes proviennent des vraies publications (Tour de Garde, cahier Vie et ministère, livre « gwt », etc.)
// et sont toutes définies dans collector.css / DocumentStyle.css.
// Un style = { key, label, tag, cls } ; `special: true` = comportement particulier géré par l'éditeur (p, parnum, qu).

const COLORS = {
  orange: 'Orange', teal: 'Turquoise', gold: 'Or', maroon: 'Bordeaux', red: 'Rouge', cyan: 'Cyan', indigo: 'Indigo', coral: 'Corail',
  blue: 'Bleu', green: 'Vert', purple: 'Violet', brown: 'Brun', gray: 'Gris', coolGray: 'Gris froid', amber: 'Ambre', pink: 'Rose',
};
const st = (key, label, tag, cls = '') => ({ key, label, tag, cls });
const sp = (key, label) => ({ key, label, special: true });

/** Styles communs à tous les types de publication. */
const BASE = [
  sp('p', 'Paragraphe'), sp('parnum', 'Paragraphe numéroté'), sp('qu', 'Question d’étude'),
  st('h1', 'Titre (H1)', 'h1', 'du-color--coolGray-700 du-margin-top--8'),
  st('h2', 'Intertitre centré (H2)', 'h2', 'du-color--coolGray-700 du-textAlign--center'),
  st('h3', 'Sous-intertitre (H3)', 'h3'),
  st('ctx', 'Sur-titre', 'p', 'contextTtl'),
  st('themeScrp', 'Texte thème', 'p', 'themeScrp'),
  st('pubRefs', 'Références / cantique', 'p', 'pubRefs'),
  st('sb', 'Texte de fin', 'p', 'sb'),
  st('si', 'Texte informatif', 'p', 'si'),
];
const MISC = [
  st('small', 'Petit texte', 'p', 'du-fontSize--baseMinus1'),
  st('big', 'Grand texte', 'p', 'du-fontSize--basePlus2'),
  st('center', 'Paragraphe centré', 'p', 'du-textAlign--center'),
  st('right', 'Paragraphe à droite', 'p', 'du-textAlign--right'),
  st('caption', 'Légende d’illustration', 'p', 'se'),
  st('credit', 'Mention / crédit', 'p', 'sn'),
  st('copy', 'Mention de droits', 'p', 'st'),
];
/** Intertitres et sous-titres colorés : une entrée par couleur. */
const colored = (cols) => [
  ...cols.map((c) => st('h2_' + c, 'Intertitre ' + COLORS[c].toLowerCase(), 'h2', `du-color--${c}-700`)),
  ...cols.map((c) => st('h3_' + c, 'Sous-titre ' + COLORS[c].toLowerCase(), 'h3', `du-color--${c}-700 du-margin-top--8`)),
];

const SETS = {
  book: [
    { group: 'Livre', items: [
      st('bk_title', 'Titre de chapitre', 'h1', 'du-fontSize--basePlus5 du-color--warmGray-900'),
      st('bk_ctx', 'Sur-titre de chapitre', 'p', 'contextTtl du-color--orange-800 du-margin-bottom--0'),
      st('bk_h2', 'Intertitre de chapitre', 'h2', 'du-color--orange-700'),
      st('bk_h2r', 'Intertitre avec filet', 'h2', 'du-color--orange-700 du-borderStyle-top--solid du-borderWidth--1 du-borderColor--gray-200 du-padding-top--2'),
      st('bk_h3', 'Sous-titre gris', 'h3', 'du-color--gray-700'),
      st('bk_h3t', 'Sous-titre repère', 'h3', 'du-color--teal-700'),
      st('bk_brief', 'Résumé « En bref »', 'p', 'du-fontSize--baseMinus1 du-margin-vertical--2'),
    ] },
    { group: 'Couleurs', items: colored(['orange', 'teal', 'blue', 'maroon', 'green', 'indigo']) },
  ],
  brochure: [
    { group: 'Brochure', items: [
      st('br_title', 'Titre de leçon', 'h1', 'du-color--blue-700 du-margin-top--8'),
      st('br_ctx', 'Numéro de leçon', 'p', 'contextTtl du-color--blue-700'),
      st('br_h2', 'Intertitre de leçon', 'h2', 'du-color--blue-700'),
      st('br_h3', 'Sous-titre de leçon', 'h3', 'du-color--gray-700'),
      st('br_remember', 'Point à retenir', 'p', 'du-fontSize--base du-color--blue-700'),
    ] },
    { group: 'Couleurs', items: colored(['blue', 'teal', 'green', 'orange', 'purple', 'coral']) },
  ],
  tract: [
    { group: 'Tract', items: [
      st('tr_title', 'Grand titre centré', 'h1', 'du-textAlign--center du-color--coolGray-700 du-margin-top--8'),
      st('tr_q', 'Question en gros', 'h2', 'du-textAlign--center du-color--teal-700'),
      st('tr_h2', 'Intertitre', 'h2', 'du-color--teal-700'),
      st('tr_lead', 'Texte d’accroche', 'p', 'du-fontSize--basePlus2'),
    ] },
    { group: 'Couleurs', items: colored(['teal', 'blue', 'orange', 'green', 'purple', 'coral']) },
  ],
  watchtower: [
    { group: 'Tour de Garde', items: [
      st('w_ctx', 'Sur-titre (cantique, dates)', 'p', 'contextTtl'),
      st('w_title', 'Titre d’article d’étude', 'h1', 'du-color--coolGray-700 du-margin-top--8'),
      st('w_title2', 'Titre d’article (gris foncé)', 'h1', 'du-color--gray-800'),
      st('w_feature', 'Titre « Fait vécu »', 'p', 'featureTtl'),
      st('w_h2', 'Intertitre d’étude', 'h2', 'du-color--coolGray-700 du-textAlign--center'),
      st('w_h2b', 'Intertitre (gris foncé)', 'h2', 'du-color--gray-800'),
      st('w_review', 'Question de révision', 'p', 'qu'),
    ] },
    { group: 'Couleurs d’article', items: colored(['coolGray', 'cyan', 'coral', 'gold', 'indigo', 'teal']) },
  ],
  awake: [
    { group: 'Réveillez-vous !', items: [
      st('a_ctx', 'Rubrique', 'p', 'contextTtl'),
      st('a_title', 'Titre d’article', 'h1', 'du-color--coolGray-700 du-margin-top--8'),
      st('a_h2', 'Intertitre', 'h2', 'du-color--coolGray-700'),
      st('a_lead', 'Chapeau', 'p', 'du-fontSize--basePlus2'),
      st('a_fact', 'Chiffre / fait marquant', 'p', 'du-fontSize--basePlus2 du-color--teal-700'),
    ] },
    { group: 'Couleurs', items: colored(['teal', 'coral', 'orange', 'blue', 'green', 'purple']) },
  ],
  mwb: [
    { group: 'Vie et ministère', items: [
      st('m_read', 'Lecture de la semaine', 'h2', 'du-fontSize--base du-margin-top--2 du-margin-top-desktopOnly--4'),
      st('m_part', 'Partie (sans couleur)', 'h3', 'du-fontSize--base du-margin-top--8'),
      st('m_gem', 'Partie — Joyaux', 'h3', 'du-fontSize--base du-color--teal-700 du-margin-top--8 du-margin-bottom--0'),
      st('m_wheat', 'Partie — Applique-toi au ministère', 'h3', 'du-fontSize--base du-color--gold-700 du-margin-top--8 du-margin-bottom--0'),
      st('m_sheep', 'Partie — Vie chrétienne', 'h3', 'du-fontSize--base du-color--maroon-600 du-margin-top--8 du-margin-bottom--0'),
      st('m_sec_gem', 'Titre de section — Joyaux', 'h2', 'du-fontSize--base du-color--teal-700 du-margin-vertical--0'),
      st('m_sec_wheat', 'Titre de section — Ministère', 'h2', 'du-fontSize--base du-color--gold-700 du-margin-vertical--0'),
      st('m_sec_sheep', 'Titre de section — Vie chrétienne', 'h2', 'du-fontSize--base du-color--maroon-600 du-margin-vertical--0'),
    ] },
  ],
  bible: [
    { group: 'Bible', items: [
      st('b_verse', 'Texte biblique', 'p', 'sb'),
      st('b_h1', 'Titre de livre', 'h1', 'du-color--coolGray-700 du-margin-top--8'),
      st('b_h2', 'Titre de section', 'h2', 'du-color--coolGray-700 du-textAlign--center'),
      st('b_super', 'Superscription', 'p', 'themeScrp'),
    ] },
    { group: 'Couleurs', items: colored(['coolGray', 'gold', 'maroon', 'teal']) },
  ],
};

/** Titres officiels supplémentaires (balises vues dans les publications). */
const HEADINGS = [
  st('h4', 'Titre de niveau 4 (H4)', 'h4'), st('h5', 'Titre de niveau 5 / chiffre (H5)', 'h5'),
  st('h2rule', 'Intertitre avec filet (headingRuleBottom)', 'h2', 'headingRuleBottom'),
  st('cover', 'Titre de couverture (coverTtl)', 'h1', 'coverTtl'), st('featureH1', 'Titre de rubrique (featureTtl)', 'h1', 'featureTtl'),
  st('feature', 'Titre de rubrique en paragraphe (featureTtl)', 'p', 'featureTtl'), st('byline', 'Signature de l’auteur (byline)', 'p', 'byline'),
  st('notop', 'Paragraphe sans marge haute (noTopMargin)', 'p', 'noTopMargin'),
];
/** Les classes de paragraphe « s » de collector.css (sa … sz), avec leur usage dans les publications. */
const OFFICIAL = [
  ['sa', 'ouverture, grand texte indenté'], ['sb', 'texte courant'], ['sc', 'texte court / légende / citation'], ['sd', 'suite d’une phrase (liste de questions)'],
  ['se', 'légende, sous-titre en gras, entrée de sommaire'], ['sf', 'texte gris'], ['sg', 'texte courant (variante)'], ['sh', 'salutation d’une lettre'],
  ['si', 'texte informatif indenté'], ['sj', 'signature d’une lettre'], ['sk', 'référence avec retrait de première ligne'], ['sl', 'retrait suspendu large'],
  ['sm', 'entrée de sommaire avec page'], ['sn', 'ligne de sommaire / légende en gras'], ['so', 'élément de programme'], ['sp', 'retrait suspendu'],
  ['sq', 'texte gris (variante)'], ['sr', 'texte courant (variante)'], ['ss', 'titre moyen en gras'], ['st', 'grand titre gras / mention de droits'],
  ['su', 'élément de liste numérotée'], ['sv', 'renvoi « Voir aussi »'], ['sw', 'question avec références'], ['sx', 'liste à retrait suspendu'],
  ['sy', 'renvoi indenté'], ['sz', 'liste imbriquée'],
].map(([c, d]) => st('o_' + c, `Style « ${c} » — ${d}`, 'p', c));

/** Groupes de styles pour un type de publication : général, spécifique, divers. */
export function styleGroups(profileId) {
  return [...(SETS[profileId] || []), { group: 'Général', items: BASE }, { group: 'Divers', items: MISC }, { group: 'Titres officiels', items: HEADINGS }, { group: 'Tous les styles de paragraphe (sa à sz)', items: OFFICIAL }];
}
