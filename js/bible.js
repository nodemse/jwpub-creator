// Noms de livres bibliques (français), détection des références et identifiants de versets (NWTR).

export const FRENCH_BOOKS = [
  [1, ['Genèse', 'Gen', 'Gn']], [2, ['Exode', 'Ex']], [3, ['Lévitique', 'Lév', 'Lv']], [4, ['Nombres', 'Nom', 'Nb']],
  [5, ['Deutéronome', 'Deut', 'Dt']], [6, ['Josué', 'Jos']], [7, ['Juges', 'Jug']], [8, ['Ruth', 'Ru']],
  [9, ['1 Samuel', '1 Sam', '1 S']], [10, ['2 Samuel', '2 Sam', '2 S']], [11, ['1 Rois', '1 R']], [12, ['2 Rois', '2 R']],
  [13, ['1 Chroniques', '1 Chr', '1 Ch']], [14, ['2 Chroniques', '2 Chr', '2 Ch']], [15, ['Esdras', 'Esd']], [16, ['Néhémie', 'Néh']],
  [17, ['Esther', 'Est']], [18, ['Job']], [19, ['Psaumes', 'Psaume', 'Ps']], [20, ['Proverbes', 'Prov', 'Pr']],
  [21, ['Ecclésiaste', 'Eccl', 'Ec']], [22, ['Chant de Salomon', 'Chant', 'Ct']], [23, ['Isaïe', 'Is']], [24, ['Jérémie', 'Jér', 'Jr']],
  [25, ['Lamentations', 'Lam']], [26, ['Ézéchiel', 'Ézék', 'Ez']], [27, ['Daniel', 'Dan', 'Dn']], [28, ['Osée', 'Os']],
  [29, ['Joël', 'Joë']], [30, ['Amos', 'Am']], [31, ['Abdias', 'Abd']], [32, ['Jonas', 'Jon']], [33, ['Michée', 'Mic']],
  [34, ['Nahum', 'Nah']], [35, ['Habacuc', 'Hab']], [36, ['Sophonie', 'Soph']], [37, ['Aggée', 'Agg']], [38, ['Zacharie', 'Zach']],
  [39, ['Malachie', 'Mal']], [40, ['Matthieu', 'Mat', 'Mt']], [41, ['Marc', 'Mar', 'Mc']], [42, ['Luc', 'Lc']], [43, ['Jean', 'Jn']],
  [44, ['Actes', 'Ac']], [45, ['Romains', 'Rom', 'Rm']], [46, ['1 Corinthiens', '1 Cor', '1 Co']], [47, ['2 Corinthiens', '2 Cor', '2 Co']],
  [48, ['Galates', 'Gal']], [49, ['Éphésiens', 'Éph']], [50, ['Philippiens', 'Phil']], [51, ['Colossiens', 'Col']],
  [52, ['1 Thessaloniciens', '1 Thess', '1 Th']], [53, ['2 Thessaloniciens', '2 Thess', '2 Th']], [54, ['1 Timothée', '1 Tim', '1 Ti']],
  [55, ['2 Timothée', '2 Tim', '2 Ti']], [56, ['Tite', 'Tit']], [57, ['Philémon', 'Philém']], [58, ['Hébreux', 'Héb']],
  [59, ['Jacques', 'Jacq', 'Jc']], [60, ['1 Pierre', '1 Pi']], [61, ['2 Pierre', '2 Pi']], [62, ['1 Jean', '1 Jn']],
  [63, ['2 Jean', '2 Jn']], [64, ['3 Jean', '3 Jn']], [65, ['Jude']], [66, ['Révélation', 'Rév', 'Ré', 'Apocalypse']],
];

const norm = (s) => s.toLowerCase().replace(/[\s\u00a0\u202f]+/g, ' ').replace(/\.$/, '').trim();
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export class BibleRefParser {
  constructor(books = FRENCH_BOOKS) {
    this.byName = new Map();
    for (const [n, names] of books) for (const x of names) { const k = norm(x); if (k && !this.byName.has(k)) this.byName.set(k, n); }
    const alt = [...this.byName.keys()].sort((a, b) => b.length - a.length).map((n) => esc(n).replace(/ /g, '[\\s\\u00a0\\u202f]+')).join('|');
    const S = '[\\s\\u00a0\\u202f]*';
    this.re = new RegExp(`(?<![\\p{L}\\p{N}])(${alt})\\.?${S}(\\d{1,3})${S}:${S}(\\d{1,3})(?:${S}[-–]${S}(?:(\\d{1,3})${S}:${S})?(\\d{1,3}))?`, 'giu');
  }
  find(text) {
    const out = [];
    for (const m of text.matchAll(this.re)) {
      const book = this.byName.get(norm(m[1])); if (!book) continue;
      const ch = +m[2], v = +m[3]; let ch2 = ch, v2 = v;
      if (m[5] != null) { v2 = +m[5]; if (m[4] != null) ch2 = +m[4]; }
      if (ch2 === ch && v2 < v) continue;
      out.push({ start: m.index, end: m.index + m[0].length, book, chapter: ch, verse: v, chapterEnd: ch2, verseEnd: v2, text: m[0], coords: `${book}:${ch}:${v}-${book}:${ch2}:${v2}` });
    }
    return out;
  }
}

export function parseBibleHref(href) {
  const m = /^jwpub:\/\/b\/[^/]+\/(\d+):(\d+):(\d+)(?:-(\d+):(\d+):(\d+))?$/.exec(href);
  if (!m) return null;
  return { book: +m[1], chapter: +m[2], verse: +m[3], chapterEnd: m[5] ? +m[5] : +m[2], verseEnd: m[6] ? +m[6] : +m[3] };
}

/** Résolution des BibleVerseId d'après une table [[livre, chapitre, premierId, dernierId, suscription?], …] extraite de la Bible. */
export class VerseMap {
  constructor(rows) { this.map = new Map(rows.map((r) => [`${r[0]}:${r[1]}`, r])); }
  get size() { return this.map.size; }
  resolve(book, ch, v, ch2, v2) {
    const a = this.map.get(`${book}:${ch}`), b = this.map.get(`${book}:${ch2}`);
    if (!a || !b) return null;
    const first = (a[4] && v === 1) ? a[2] : (a[4] ? a[2] + v : a[2] + v - 1);
    const last = b[4] ? b[2] + v2 : b[2] + v2 - 1;
    if (first < a[2] || last > b[3] || last < first) return null;
    return { first, last };
  }
}

/** Lit nwtsty_F.jwpub (ou toute Bible .jwpub) et en extrait la table des chapitres. */
export async function verseMapFromBibleJwpub(file, SQL) {
  const top = fflate.unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: (f) => f.name === 'contents' });
  const inner = fflate.unzipSync(top['contents'], { filter: (f) => f.name.endsWith('.db') });
  const dbBytes = Object.values(inner)[0];
  if (!dbBytes) throw new Error('Aucune base .db dans ce fichier.');
  const db = new SQL.Database(dbBytes);
  try {
    const res = db.exec(`SELECT c.BookNumber, c.ChapterNumber, c.FirstVerseId, c.LastVerseId,
      (SELECT CASE WHEN COALESCE(v.Label,'')='' THEN 1 ELSE 0 END FROM BibleVerse v WHERE v.BibleVerseId=c.FirstVerseId) FROM BibleChapter c WHERE c.ChapterNumber > 0 AND c.BookNumber > 0`);
    return res[0].values.map((r) => [r[0], r[1], r[2], r[3], r[4] ? 1 : 0]);
  } finally { db.close(); }
}
