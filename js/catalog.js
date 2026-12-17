// Catalogue : catégories de publications, attributs (sous-catégories) et classes de documents.
export const CATEGORIES = [
 {
  "id": 1,
  "symbols": [
   "bi"
  ],
  "type": "Bible",
  "type2": null,
  "hasYears": false,
  "label": "Bible"
 },
 {
  "id": 2,
  "symbols": [
   "bk",
   "gloss"
  ],
  "type": "Book",
  "type2": "Glossary",
  "hasYears": false,
  "label": "Livre"
 },
 {
  "id": 4,
  "symbols": [
   "brch"
  ],
  "type": "Brochure",
  "type2": "Booklet",
  "hasYears": false,
  "label": "Brochure"
 },
 {
  "id": 10,
  "symbols": [
   "trct"
  ],
  "type": "Tract",
  "type2": null,
  "hasYears": false,
  "label": "Tract"
 },
 {
  "id": 22,
  "symbols": [
   "web"
  ],
  "type": "Web",
  "type2": null,
  "hasYears": false,
  "label": "Article web"
 },
 {
  "id": 14,
  "symbols": [
   "w"
  ],
  "type": "Watchtower",
  "type2": null,
  "hasYears": true,
  "label": "La Tour de Garde"
 },
 {
  "id": 13,
  "symbols": [
   "g"
  ],
  "type": "Awake!",
  "type2": null,
  "hasYears": true,
  "label": "Réveillez-vous !"
 },
 {
  "id": 30,
  "symbols": [
   "mwb"
  ],
  "type": "Meeting Workbook",
  "type2": null,
  "hasYears": true,
  "label": "Cahier de la réunion"
 },
 {
  "id": 7,
  "symbols": [
   "km"
  ],
  "type": "Kingdom Ministry",
  "type2": null,
  "hasYears": true,
  "label": "Ministère du Royaume"
 },
 {
  "id": 31,
  "symbols": [
   "pgm"
  ],
  "type": "Program",
  "type2": null,
  "hasYears": false,
  "label": "Programme"
 },
 {
  "id": 6,
  "symbols": [
   "dx"
  ],
  "type": "Index",
  "type2": null,
  "hasYears": false,
  "label": "Index"
 },
 {
  "id": 0,
  "symbols": [
   "talk"
  ],
  "type": "Talk",
  "type2": null,
  "hasYears": false,
  "label": "Plan de discours"
 },
 {
  "id": 17,
  "symbols": [
   "manual"
  ],
  "type": "Manual/Guidelines",
  "type2": null,
  "hasYears": false,
  "label": "Manuel / directives"
 },
 {
  "id": 3,
  "symbols": [
   "manual"
  ],
  "type": "Information Packet",
  "type2": null,
  "hasYears": false,
  "label": "Dossier d’information"
 },
 {
  "id": 5,
  "symbols": [
   "fm"
  ],
  "type": "Form",
  "type2": null,
  "hasYears": false,
  "label": "Formulaire"
 },
 {
  "id": 8,
  "symbols": [
   "lt"
  ],
  "type": "Letter",
  "type2": null,
  "hasYears": false,
  "label": "Lettre"
 }
];
export const ATTRIBUTES = [
 {
  "key": "assembly_convention",
  "type": "Cast",
  "name": "ASSEMBLÉE RÉGIONALE ET DE CIRCONSCRIPTION"
 },
 {
  "key": "circuit_assembly",
  "type": "Circuit Assembly",
  "name": "ASSEMBLÉE DE CIRCONSCRIPTION"
 },
 {
  "key": "convention",
  "type": "Convention",
  "name": "ASSEMBLÉE RÉGIONALE"
 },
 {
  "key": "drama",
  "type": "Drama",
  "name": "REPRÉSENTATIONS THÉÂTRALES"
 },
 {
  "key": "dramatic_bible_reading",
  "type": "Dramatic Bible Reading",
  "name": "LECTURES BIBLIQUES THÉÂTRALES"
 },
 {
  "key": "envelope",
  "type": "Envelope",
  "name": "ENVELOPPE"
 },
 {
  "key": "examining_the_scriptures",
  "type": "Examining the Scriptures",
  "name": "EXAMINONS LES ÉCRITURES"
 },
 {
  "key": "insert",
  "type": "Insert",
  "name": "ENCART"
 },
 {
  "key": "convention_invitation",
  "type": "Invitation",
  "name": "INVITATIONS À L'ASSEMBLÉE RÉGIONALE"
 },
 {
  "key": "kingdom_news",
  "type": "Kingdom News",
  "name": "NOUVELLES DU ROYAUME"
 },
 {
  "key": "large_print",
  "type": "Large Print",
  "name": "GROS CARACTÈRES"
 },
 {
  "key": "music",
  "type": "Music",
  "name": "MUSIQUE"
 },
 {
  "key": "ost",
  "type": "OST",
  "name": "BANDE ORIGINALE"
 },
 {
  "key": "outline",
  "type": "Outline",
  "name": "PLAN"
 },
 {
  "key": "poster",
  "type": "Poster",
  "name": "AFFICHE"
 },
 {
  "key": "public",
  "type": "Public",
  "name": "ÉDITION PUBLIQUE"
 },
 {
  "key": "reprint",
  "type": "Reprint",
  "name": "RÉIMPRESSION"
 },
 {
  "key": "sad",
  "type": "SAD",
  "name": "ASSEMBLÉE SPÉCIALE"
 },
 {
  "key": "script",
  "type": "Script",
  "name": "SCRIPT"
 },
 {
  "key": "sign_language",
  "type": "Sign Language",
  "name": "LANGUE DES SIGNES"
 },
 {
  "key": "study_simplified",
  "type": "Simplified",
  "name": "ÉDITION D’ÉTUDE (FACILE)"
 },
 {
  "key": "study",
  "type": "Study",
  "name": "ÉDITION D’ÉTUDE"
 },
 {
  "key": "transcript",
  "type": "Transcript",
  "name": "TRANSCRIPTION"
 },
 {
  "key": "vocal_rendition",
  "type": "Vocal Rendition",
  "name": "VERSION CHANTÉE"
 },
 {
  "key": "web",
  "type": "Web",
  "name": "WEB"
 },
 {
  "key": "yearbook",
  "type": "Yearbook",
  "name": "ANNUAIRES ET RAPPORTS DES ANNÉES DE SERVICE"
 },
 {
  "key": "simplified",
  "type": "In-house",
  "name": "VERSION FACILE"
 },
 {
  "key": "study_questions",
  "type": "Study Questions",
  "name": "QUESTIONS D'ÉTUDE"
 },
 {
  "key": "bethel",
  "type": "Bethel",
  "name": "BÉTHEL"
 },
 {
  "key": "circuit_overseer",
  "type": "Circuit Overseer",
  "name": "RESPONSABLE DE CIRCONSCRIPTION"
 },
 {
  "key": "congregation",
  "type": "Congregation",
  "name": "ASSEMBLÉE LOCALE"
 },
 {
  "key": "archive",
  "type": "Archive",
  "name": "PUBLICATIONS PLUS ANCIENNES"
 },
 {
  "key": "congregation_circuit_overseer",
  "type": "A-Form",
  "name": "ASSEMBLÉE LOCALE ET RESPONSABLE DE CIRCONSCRIPTION"
 },
 {
  "key": "ao_form",
  "type": "AO-Form",
  "name": "FORMULAIRE AO"
 },
 {
  "key": "b_form",
  "type": "B-Form",
  "name": "FORMULAIRE B"
 },
 {
  "key": "ca_form",
  "type": "CA-Form",
  "name": "FORMULAIRE CA"
 },
 {
  "key": "cn_form",
  "type": "CN-Form",
  "name": "FORMULAIRE CN"
 },
 {
  "key": "co_form",
  "type": "CO-Form",
  "name": "FORMULAIRE CO"
 },
 {
  "key": "dc_form",
  "type": "DC-Form",
  "name": "FORMULAIRE DC"
 },
 {
  "key": "f_form",
  "type": "F-Form",
  "name": "FORMULAIRE F"
 },
 {
  "key": "invitation",
  "type": "G-Form",
  "name": "INVITATIONS"
 },
 {
  "key": "h_form",
  "type": "H-Form",
  "name": "FORMULAIRE H"
 },
 {
  "key": "m_form",
  "type": "M-Form",
  "name": "FORMULAIRE M"
 },
 {
  "key": "pd_form",
  "type": "PD-Form",
  "name": "FORMULAIRE PD"
 },
 {
  "key": "s_form",
  "type": "S-Form",
  "name": "FORMULAIRE S"
 },
 {
  "key": "t_form",
  "type": "T-Form",
  "name": "FORMULAIRE T"
 },
 {
  "key": "to_form",
  "type": "TO-Form",
  "name": "FORMULAIRE TO"
 },
 {
  "key": "assembly_hall",
  "type": "Assembly Hall",
  "name": "SALLE D’ASSEMBLÉE"
 },
 {
  "key": "design_construction",
  "type": "Design/Construction",
  "name": "DÉVELOPPEMENT-CONSTRUCTION"
 },
 {
  "key": "financial",
  "type": "Financial",
  "name": "COMPTABILITÉ"
 },
 {
  "key": "medical",
  "type": "Medical",
  "name": "MÉDICAL"
 },
 {
  "key": "ministry",
  "type": "Ministry",
  "name": "MINISTÈRE"
 },
 {
  "key": "purchasing",
  "type": "Purchasing",
  "name": "ACHATS"
 },
 {
  "key": "safety",
  "type": "Safety",
  "name": "SÉCURITÉ"
 },
 {
  "key": "schools",
  "type": "Schools",
  "name": "ÉCOLES"
 },
 {
  "key": "writing_translation",
  "type": "Writing/Translation",
  "name": "RÉDACTION / TRADUCTION"
 },
 {
  "key": "meetings",
  "type": "Meetings",
  "name": "RÉUNIONS"
 }
];
export const DOC_CLASSES = [
  ['39', 'Couverture'], ['18', 'Page de titre'], ['68', 'Sommaire'], ['11', 'Article'], ['10', 'Chronique / encadré'],
  ['40', 'Article d’étude'], ['13', 'Livre biblique'], ['79', 'Article de fin'], ['106', 'Semaine (cahier Vie et ministère)'],
];
export const docClassLabel = (c) => (DOC_CLASSES.find((d) => d[0] === String(c)) || [0, `Classe ${c}`])[1];
// Catégories d'images (Multimedia.CategoryType)
export const IMAGE_CATEGORIES = [[8, 'Image de contenu'], [9, 'Vignette carrée'], [15, 'Couverture'], [13, 'Panoramique large'], [14, 'Panoramique haut'], [-1, 'Autre']];
export const categoryFor = (type, symbol) => CATEGORIES.find((c) => c.type === type && c.symbols.includes(symbol)) || CATEGORIES.find((c) => c.type === type) || CATEGORIES[1];
