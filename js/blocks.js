// Bibliothèque de blocs : toutes les structures (balises + classes) relevées dans les publications officielles
// (Tour de Garde, cahier Vie et ministère, livres, brochures, lettres, recueils de cantiques…).
// Chaque entrée : { label, hint?, html | run, inline?, tags? }.
//   html   : bloc inséré sous le curseur (ou à l'endroit du glisser-déposer)
//   inline : html inséré dans la ligne, à la position du curseur
//   run    : action particulière (image, lien, tableau…)
import { wtSong, wtBrief, wtReview } from './profiles.js';
import { dialog, field, check, val, chk } from './ui.js';

const ph = (t) => t; // texte d'exemple, à remplacer par l'utilisateur
let uidN = 0; const fieldId = () => `tt${(Date.now() % 100000) + 1000 + uidN++}`;

export function blockCatalog(ctx = {}, ed = () => null) {
  const c = ctx.c || 'coral-500'; const h = c.split('-')[0];
  const B = (label, html, hint = '', extra = {}) => ({ label, html, hint, ...extra });
  const I = (label, html, hint = '') => ({ label, html, hint, inline: true });
  const W = (label, tag, cls, sample, hint = '') => ({ label, hint, run: () => ed()?.wrapSelection(tag, cls, sample) });
  const img = (label, cls, hint) => ({ label, hint, run: () => ed()?.insertImagePlaced(cls) });
  const box = (title, body) => `<div class="boxSupplement du-bgColor--warmGray-50 du-borderStyle-top--solid du-borderWidth--10 du-borderColor--${c}"><aside><div class="boxTtl dc-ttClassStyle--unset du-borderStyle-top--solid du-borderColor--${c} du-borderWidth--2 du-margin-top--6 du-margin-children-vertical--6"><h2><strong>${title}</strong></h2></div><div class="boxContent du-padding-top--0">${body}</div></aside></div>`;

  return [
    // ---- Modèles de livre / brochure : balisage relevé dans « Organisés », « Restez dans l'amour de Dieu » et « Reviens à Jéhovah »
    { id: 'livre', label: 'Livre et brochure', items: [
      B('En-tête de chapitre', `<header>\n<p class="contextTtl"><strong>CHAPITRE 1</strong></p>\n<h1><strong>Titre du chapitre</strong></h1>\n</header>`, 'header + contextTtl + h1'),
      B('Titre de partie (sans sur-titre)', `<header>\n<h1><strong>Titre</strong></h1>\n</header>`, 'header + h1'),
      B('Titre de couverture', `<header>\n<h1 class="coverTtl"><strong>TITRE DU LIVRE</strong></h1>\n</header>`, 'coverTtl'),
      B('Texte d’ouverture (verset du chapitre)', `<div class="openingContent"><p class="sa">« Verset ou phrase d’ouverture » (<a class="b" href="jwpub://b/NWTR/62:5:3-62:5:3">1 JEAN 5:3</a>).</p></div>`, 'openingContent + sa'),
      B('Section : intertitre et paragraphes', `<div class="section"><h2><strong>Intertitre de la section</strong></h2>\n<div class="pGroup"><p class="sb">Premier paragraphe de la section.</p></div></div>`, 'section + h2 + pGroup'),
      B('Questions d’étude du paragraphe', `<p class="qu">1, 2. Question d’étude ?</p>`, 'qu'),
      B('Paragraphe de livre', '<p class="sb">Texte du paragraphe.</p>', 'sb'),
      B('Paragraphe numéroté de livre', '<p class="sb"><strong><sup>2 </sup></strong>Texte du paragraphe.</p>', 'strong + sup'),
      B('Table des matières', `<div class="groupTOC"><p class="sn"><strong>PAGE</strong> <strong>CHAPITRE</strong></p>\n<p class="sm"> 6 1 Titre du premier chapitre</p>\n<p class="sm"> 12 2 Titre du deuxième chapitre</p></div>`, 'groupTOC + sn + sm'),
      B('Lettre : salutation', '<p class="sh">Très cher proclamateur de la bonne nouvelle,</p>', 'sh'),
      B('Lettre : signature', '<p class="sj">Tes frères,</p>', 'sj'),
      B('Mention de droits', `<div class="copyrightInfo"><p class="st">© 2027 Watch Tower Bible and Tract Society of Pennsylvania</p></div>`, 'copyrightInfo'),
    ] },
    { id: 'titres', label: 'Titres', items: [
      B('Titre (H1)', `<h1><strong>Titre</strong></h1>`, 'h1'),
      B('Sur-titre', `<p class="contextTtl"><strong>SUR-TITRE</strong></p>`, 'contextTtl'),
      B('Intertitre (H2)', `<h2><strong>Intertitre</strong></h2>`, 'h2'),
      B('Intertitre centré', `<h2 class="du-textAlign--center"><strong>Intertitre centré</strong></h2>`, 'h2'),
      B('Intertitre avec filet', `<h2 class="headingRuleBottom"><strong>1 INTERTITRE</strong></h2>`, 'headingRuleBottom'),
      B('Sous-titre (H3)', `<h3><strong>Sous-titre</strong></h3>`, 'h3'),
      B('Titre de niveau 4 (H4)', `<h4><strong>Titre de niveau 4</strong></h4>`, 'h4'),
      B('Chiffre ou mot marquant (H5)', `<h5>41 084</h5>`, 'h5'),
    ] },
    { id: 'texte', label: 'Paragraphes et texte', items: [
      B('Paragraphe', '<p>Nouveau paragraphe.</p>', 'p'),
      B('Paragraphe numéroté', '<p><span class="parNum"></span>Paragraphe numéroté.</p>', 'span.parNum'),
      B('Question d’étude', '<p class="qu"><strong>1.</strong> Question d’étude ?</p>', 'p.qu'),
      B('Paragraphe sans marge haute', '<p class="noTopMargin">Texte collé au titre.</p>', 'noTopMargin'),
      B('Texte informatif indenté', '<p class="si">Texte informatif indenté.</p>', 'si'),
      B('Texte court / légende (sc)', '<p class="sc">Texte court.</p>', 'sc'),
      B('Petit texte', '<p class="du-fontSize--baseMinus1">Petit texte.</p>', 'baseMinus1'),
      B('Grand texte', '<p class="du-fontSize--basePlus2">Grand texte.</p>', 'basePlus2'),
      B('Paragraphe centré', '<p class="du-textAlign--center">Texte centré.</p>', 'textAlign--center'),
      B('Paragraphe à droite', '<p class="du-textAlign--right">Texte à droite.</p>', 'textAlign--right'),
      B('Citation (blockquote)', `<blockquote><p class="se">« Citation ou témoignage. »</p></blockquote>`, 'blockquote'),
      B('Citation en exergue (encart)', `<div class="stdPullQuote"><div class="boxContent"><p class="sc">Phrase mise en valeur.</p></div></div>`, 'stdPullQuote'),
      B('Citation en exergue (à droite)', `<div class="stdPullQuote floatEast"><div class="boxContent"><p class="sc">Phrase mise en valeur.</p></div></div>`, 'stdPullQuote floatEast'),
      B('Refrain', `<div class="chorus"><p class="se"><strong>(REFRAIN)</strong></p>\n<p class="sc">Première ligne du refrain.</p>\n<p class="sc">Deuxième ligne du refrain.</p></div>`, 'chorus'),
      B('Paragraphe de clôture / légende de couverture', `<div class="closingContent"><p class="sn"><strong>EN COUVERTURE :</strong></p>\n<p class="sc">Description de la photo de couverture.</p></div>`, 'closingContent'),
      B('Notice (section + groupe de paragraphes)', `<div class="section"><div class="pGroup"><p class="sn"><strong>Notice importante.</strong></p>\n<p class="sn">Deuxième paragraphe de la notice.</p></div></div>`, 'section + pGroup'),
      B('Notes de fin de groupe', `<div class="groupFootnote"><div><p>Texte de la note.</p></div></div>`, 'groupFootnote'),
      B('Ligne vide', '<p><br></p>', 'espace'),
    ] },
    { id: 'listes', label: 'Listes', items: [
      B('Liste à puces', '<ul><li><p>Premier élément</p></li><li><p>Deuxième élément</p></li></ul>', 'ul'),
      B('Liste numérotée', '<ol><li><p>Premier élément</p></li><li><p>Deuxième élément</p></li></ol>', 'ol'),
      B('Liste sans puce', '<ul class="noMarker noIndent"><li><p class="so">Premier élément</p></li><li><p class="so">Deuxième élément</p></li></ul>', 'noMarker noIndent'),
      B('Liste de points « 1) 2) 3) »', `<ol class="source"><li><p class="su"><span class="txtSrcBullet">1)</span> Premier point.</p></li>\n<li><p class="su"><span class="txtSrcBullet">2)</span> Deuxième point.</p></li>\n<li><p class="su"><span class="txtSrcBullet">3)</span> Troisième point.</p></li></ol>`, 'ol.source + txtSrcBullet'),
      B('Liste de questions (3)', '<p class="qu"><strong>1.</strong> Première question ?</p>\n<p class="qu"><strong>2.</strong> Deuxième question ?</p>\n<p class="qu"><strong>3.</strong> Troisième question ?</p>', 'qu'),
      B('Programme (cantique, prière, durées)', `<ul class="noMarker noIndent"><li><p class="so"><strong>Cantique 0</strong> <strong>et prière</strong></p></li>\n<li><p class="so"><strong>Paroles d’introduction</strong> (1 min)</p></li></ul>`, 'so'),
      B('Section avec questions et références', `<div class="grpItems spacingTop"><h2><strong>1 TITRE DE LA SECTION</strong></h2>\n<p class="noTopMargin">Texte d’introduction de la section.</p>\n<p class="se"><strong>Question de la section ?</strong></p>\n<ul><li><p class="sk"><strong>Référence 1 ;</strong> explication.</p></li>\n<li><p class="sk"><strong>Référence 2 ;</strong> explication.</p></li></ul></div>`, 'grpItems'),
      B('Entrée de table des matières', '<p class="sm"> 6 Titre du chapitre</p>', 'sm'),
      B('Renvoi « Voir aussi »', `<p class="sv">(Voir aussi Réunions ; Salle du Royaume)</p>`, 'sv'),
      B('Question avec références', `<p class="sw">Ge 1:1 : Question sur ce verset ? (<em>w08</em> 1/11 22 § 4-6).</p>`, 'sw'),
    ] },
    { id: 'encadres', label: 'Encadrés', items: [
      B('Encadré à filet', `<div class="boxSupplement rule"><aside><div class="boxTtl rule"><div><strong>TITRE DE L’ENCADRÉ</strong></div></div>\n<div class="boxContent"><p class="sc">Texte d’introduction :</p>\n<ul><li><p class="su"><strong>Premier point. </strong>Explication.</p></li>\n<li><p class="su"><strong>Deuxième point. </strong>Explication.</p></li></ul></div></aside></div>`, 'boxSupplement rule'),
      B('Encadré avec texte', `<div class="boxSupplement rule"><aside><div class="boxTtl rule"><div><strong>TITRE DE L’ENCADRÉ</strong></div></div>\n<div class="boxContent"><p class="sc">Texte de l’encadré.</p></div></aside></div>`, 'boxSupplement rule'),
      B('Encadré sans titre', `<div class="boxSupplement du-bgColor--warmGray-50"><aside><div class="boxContent"><p>Texte de l’encadré.</p></div></aside></div>`, 'boxSupplement'),
      B('Bloc avec filet en bas', `<div class="borderSolid--bottom"><p class="sb">Texte suivi d’un filet.</p></div>`, 'borderSolid--bottom'),
      B('Zone de réponse', () => { const id = fieldId(); return `<div class="gen-field" contenteditable="false"><label for="${id}" class="dc-screenReaderText">Ta réponse</label><textarea id="${id}" class="du-color--textSubdued du-fontSize--baseMinus1" name="textarea-${id}"></textarea></div>`; }, 'champ à remplir dans l’app (clic puis Suppr pour l’enlever)'),
    ] },
    { id: 'images', label: 'Images et légendes', items: [
      img('Image pleine largeur, en haut', 'north_center', 'north_center'),
      img('Image pleine largeur, en bas', 'south_center', 'south_center'),
      img('Image à gauche (moitié)', 'west_left half', 'west_left half'),
      img('Image à droite (moitié)', 'east_right half', 'east_right half'),
      img('Image à gauche (quart)', 'west_left quarter', 'west_left quarter'),
      img('Image à droite (quart)', 'east_right quarter', 'east_right quarter'),
      img('Image au centre à gauche', 'north_left', 'north_left'),
      img('Image au centre à droite', 'north_right', 'north_right'),
      img('Image pleine page (sans marges)', 'north_center fullBleed', 'fullBleed'),
      img('Image zoomable', 'south_center zoom', 'zoom'),
      B('Légende d’illustration', '<p class="sc">Légende de l’illustration (voir paragraphe 1).</p>', 'sc'),
      B('Description de l’illustration', `<p class="se"><strong>DESCRIPTION DE L’ILLUSTRATION :</strong></p>\n<p class="sc">Description pour les personnes qui ne voient pas l’image.</p>`, 'se + sc'),
    ] },
    { id: 'mise', label: 'Mise en page', items: [
      B('Filet court', `<hr class="du-width--oneQuarter du-borderColor--coolGray-300 du-borderWidth--2 du-margin-top--0 du-margin-bottom--8">`, 'hr'),
      B('Filet pleine largeur', `<hr class="du-borderColor--coolGray-300 du-borderWidth--1 du-margin-vertical--8">`, 'hr'),
      B('Espace vertical', '<div class="du-margin-top--16"><p>&nbsp;</p></div>', 'margin-top'),
      B('Tableau…', '', 'lignes × colonnes', { run: () => askTable(ed()) }),
    ] },
    { id: 'inline', label: 'Balises dans le texte (sélection)', items: [
      W('Gras', 'strong', '', 'gras'), W('Italique', 'em', '', 'italique'), W('Exposant (n°, 1er…)', 'sup', '', 'o'), W('Indice', 'sub', '', 'i'),
      W('Petite taille', 'span', 'du-fontSize--baseMinus1', 'petit'), W('Taille alternative (chiffres romains)', 'span', 'altsize', 'III', 'altsize'),
      W('Texte gris', 'span', 'du-color--textSubdued', 'texte gris'), W('Texte normal (sans gras)', 'span', 'du-fontWeight--normal', 'normal'),
      I('Numéro de paragraphe', '<span class="parNum"></span>', 'parNum'), I('Marque de page', '<span class="pageNum" aria-hidden="true" data-no="1" data-before-text="1"></span>', 'pageNum : numéro de la page imprimée'),
      I('Puce « 1) »', '<span class="txtSrcBullet">1)</span>&nbsp;', 'txtSrcBullet'),
      { label: 'Espace insécable', hint: 'Ctrl+Maj+Espace', run: () => ed()?.insertChar('\u00a0') },
      { label: 'Trait d’union avec césure', hint: '-​', run: () => ed()?.insertChar('-\u200b') },
      { label: 'Note de bas de page', hint: 'fn', run: () => ed()?.insertFootnote() },
      { label: 'Lien vers un verset…', run: () => ed()?.openLink('b') }, { label: 'Lien vers un document…', run: () => ed()?.openLink('it') },
      { label: 'Lien vers un extrait…', run: () => ed()?.openLink('xt') }, { label: 'Lien vers une vidéo ou un audio…', run: () => ed()?.openLink('video') },
      { label: 'Lien vers une adresse web…', run: () => ed()?.openLink('web') },
    ] },
    // ---- Propres à la Tour de Garde (articles d'étude) : volontairement séparés des blocs généraux
    { id: 'wt', label: 'Tour de Garde (articles d’étude)', items: [
      B('Bandeau coloré de dates', `<div class="dc-bleedToArticleEdge dc-paddingToContentEdge du-bgColor--${c} du-padding-vertical--2"><p class="contextTtl du-color--white"><strong>1er – 7 FÉVRIER 2027</strong></p></div>`, 'bandeau pleine largeur'),
      B('Cantique', wtSong(0, 'Titre du cantique'), 'pubRefs'),
      B('Titre d’article d’étude', `<h1 class="du-color--coolGray-700 du-margin-top--8"><strong>Titre de l’article</strong></h1>`, 'h1 gris froid'),
      B('Texte thème', `<div class="du-color--textSubdued du-margin-vertical--8"><p class="themeScrp"><em>« Texte thème »</em> (Jean 17:17).</p></div>`, 'themeScrp'),
      B('Bloc « En bref »', wtBrief(), 'barre colorée'),
      B('« Que répondrais-tu ? » (3 questions)', wtReview(), 'blockTeach — toujours 3 questions'),
      B('Références / sources', `<div class="du-color--textSubdued du-margin-vertical--8"><p class="pubRefs">Références du texte.</p></div>`, 'pubRefs'),
      B('Intertitre d’étude (centré, gris froid)', `<h2 class="du-color--coolGray-700 du-textAlign--center"><strong>INTERTITRE</strong></h2>`, 'h2'),
      B('Intertitre coloré', `<h2 class="du-color--${h}-700"><strong>Intertitre</strong></h2>`, 'h2 + couleur de l’article'),
      B('Sous-titre coloré', `<h3 class="du-color--${h}-700 du-margin-top--8"><strong>Sous-titre</strong></h3>`, 'h3 + couleur de l’article'),
      B('En-tête de numéro (Édition d’étude)', `<header>\n<h1 class="coverTtl"><strong>Édition d’étude</strong></h1>\n<h2><strong>JANVIER 2027</strong></h2>\n<h2><strong>ARTICLES D’ÉTUDE POUR : 1er – 28 FÉVRIER 2027</strong></h2>\n</header>`, 'coverTtl'),
      B('Titre de rubrique (« Fait vécu »…)', `<p class="featureTtl"><strong>TITRE DE RUBRIQUE</strong></p>`, 'featureTtl'),
      B('Signature de l’auteur', `<p class="byline">PAR PRÉNOM NOM</p>`, 'byline'),
      B('Encadré (couleur de l’article)', box('TITRE DE L’ENCADRÉ', '<p>Texte de l’encadré.</p>'), 'boxSupplement'),
      B('Encadré de réflexion (liste)', `<div class="blockTeach rule"><aside><div class="boxTtl emphasized"><h2><strong>POURQUOI FAUT-\u200bIL :</strong></h2></div>\n<div class="boxContent"><ul><li><p class="sd">premièrement, se nourrir spirituellement ?</p></li>\n<li><p class="sd">deuxièmement, respecter les normes de Jéhovah ?</p></li>\n<li><p class="sd">troisièmement, donner la priorité au culte ?</p></li></ul></div></aside></div>`, 'blockTeach rule'),
      B('Paragraphe d’ouverture d’un article', `<div class="openingContent"><p class="sa">Texte d’ouverture de l’article.</p></div>`, 'openingContent + sa'),
      B('Sommaire d’un numéro', `<div class="groupTOC"><h2><strong>DANS CE NUMÉRO</strong></h2>\n<p class="sn"> 2 <strong>Titre du premier article</strong></p>\n<h3>Article d’étude n<sup>o</sup> 1 : 1er – 7 février 2027</h3>\n<p class="se"> 6 <strong>Titre de l’article d’étude</strong></p></div>`, 'groupTOC'),
      B('Filet court coloré', `<hr class="du-width--oneQuarter du-borderColor--${c} du-borderWidth--2 du-margin-top--0 du-margin-bottom--8">`, 'hr'),
    ] },
  ];
}

/** Insère un tableau : lignes × colonnes, avec ou sans ligne d'en-tête. */
async function askTable(ed) {
  if (!ed) return;
  const r = await dialog(`<h3>Tableau</h3>${field('Lignes', 'tbR', '3', { type: 'number' })}${field('Colonnes', 'tbC', '3', { type: 'number' })}${check('Première ligne = en-tête', 'tbH', true)}`, [['cancel', 'Annuler'], ['ok', 'Insérer', true]]);
  if (r !== 'ok') return;
  const R = Math.min(30, Math.max(1, +val('tbR') || 1)); const C = Math.min(8, Math.max(1, +val('tbC') || 1)); const head = chk('tbH');
  const row = (tag, t) => `<tr>${Array.from({ length: C }, (_, i) => `<${tag}>${t(i)}</${tag}>`).join('')}</tr>`;
  ed.insertHtml(`<table>${head ? `<thead>${row('th', (i) => `Titre ${i + 1}`)}</thead>` : ''}<tbody>${Array.from({ length: head ? R - 1 : R }, () => row('td', () => 'Texte')).join('\n')}</tbody></table>`);
}
