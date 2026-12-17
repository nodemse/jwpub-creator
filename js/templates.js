export const KINDS = {
  '39': { label: 'Couverture' },
  '18': { label: 'Page de titre' },
  '68': { label: 'Sommaire' },
  '11': { label: 'Article' },
  '10': { label: 'Chronique / encadré' },
  '40': { label: 'Article d’étude' },
};
export const kindLabel = (c) => KINDS[c]?.label || `Classe ${c}`;
const e = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** HTML de départ d'un nouveau document (vraies classes de la publication, rendues par collector.css). */
export function documentTemplate(kind, title = 'Titre du document', pubTitle = 'Titre de la publication') {
  switch (kind) {
    case '39': return `<header>\n<h1 class="coverTtl"><strong>${e(pubTitle.toUpperCase())}</strong></h1>\n</header>`;
    case '18': return `<header>\n<p class="contextTtl"><strong>Page de titre</strong></p>\n<h1><strong>${e(pubTitle)}</strong></h1>\n</header>\n<div class="bodyTxt">\n<p class="si">Texte de la page des éditeurs.</p>\n</div>`;
    case '68': return `<header>\n<h1><strong>${e(title)}</strong></h1>\n</header>\n<div class="bodyTxt">\n<p>Sommaire…</p>\n</div>`;
    case '40': return `<header>\n<div class="dc-bleedToArticleEdge dc-paddingToContentEdge du-bgColor--coral-500 du-padding-vertical--2"><p class="contextTtl du-color--white"><strong>SEMAINE DU … AU …</strong></p></div>\n<h1 class="du-color--coolGray-700 du-margin-top--8"><strong>${e(title)}</strong></h1>\n</header>\n<div class="du-color--textSubdued du-margin-vertical--8"><p class="themeScrp"><em>« Texte thème »</em> (Jean 17:17).</p></div>\n<div class="bodyTxt">\n<p class="qu"><strong>1.</strong> Première question d’étude ?</p>\n<p><span class="parNum"></span>Premier paragraphe d’étude.</p>\n</div>`;
    default: return `<header>\n<p class="contextTtl"><strong>SUR-TITRE</strong></p>\n<h1><strong>${e(title)}</strong></h1>\n</header>\n<div class="bodyTxt">\n<p>Écrivez votre texte ici.</p>\n</div>`;
  }
}
