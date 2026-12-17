// Lecture de mepsunit.jwdat (la base MEPS d'Everary) : langues, noms de livres bibliques, identifiants de versets.
// Le .jwdat est un zip {manifest.json, contents}. « contents » est chiffré en AES-128-CBC avec une clé dérivée du hash du manifeste
// (XOR avec un générateur pseudo-aléatoire de Marsaglia), puis c'est un zip contenant mepsunit.db.

function marsaglia() {
  let a = 1318765823 >>> 0, b = 3124051975 >>> 0;
  return () => {
    a = ((((a & 0xffff) * 36969) >>> 0) + (a >>> 16)) >>> 0;
    b = ((((b & 0xffff) * 1800) >>> 0) + (b >>> 16)) >>> 0;
    return ((((a << 16) >>> 0) + (b & 0xffff)) >>> 0);
  };
}
function deriveKeyIv(hashHex) {
  const raw = new Uint8Array(32);
  for (let i = 0; i < 32; i++) raw[i] = parseInt(hashHex.substr(i * 2, 2), 16);
  const next = marsaglia(); let word = 0;
  const key = raw.slice(0, 16), iv = raw.slice(16);
  for (const arr of [key, iv]) for (let i = 0; i < 16; i++) { if (i % 4 === 0) word = next(); arr[i] ^= word & 0xff; word >>>= 8; }
  return { key, iv };
}

export async function decryptJwdat(bytes) {
  const top = fflate.unzipSync(bytes);
  const manifest = JSON.parse(new TextDecoder().decode(top['manifest.json']));
  let inner = top['contents'];
  if (manifest.protected) {
    const { key, iv } = deriveKeyIv(manifest.hash);
    const k = await crypto.subtle.importKey('raw', key, { name: 'AES-CBC' }, false, ['decrypt']);
    inner = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-CBC', iv }, k, inner));
  }
  const files = fflate.unzipSync(inner);
  const dbName = Object.keys(files).find((n) => n.endsWith('.db'));
  if (!dbName) throw new Error('mepsunit.db introuvable dans le .jwdat');
  return { db: files[dbName], manifest };
}

const rows = (db, sql, args = []) => { const r = db.exec(sql, args)[0]; return r ? r.values : []; };

export class Meps {
  constructor(db) { this.db = db; this._langs = null; this._books = new Map(); this._ranges = new Map(); this._sup = null; }

  static async load(SQL, url = 'assets/mepsunit.jwdat') {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`mepsunit.jwdat introuvable (${res.status})`);
    const { db } = await decryptJwdat(new Uint8Array(await res.arrayBuffer()));
    return new Meps(new SQL.Database(db));
  }

  /** Toutes les langues : [{id, symbol, english, vernacular, ietf, sign, rtl}] */
  languages() {
    if (this._langs) return this._langs;
    this._langs = rows(this.db, `SELECT l.LanguageId, l.Symbol, l.EnglishName, l.VernacularName, l.PrimaryIetfCode, l.IsSignLanguage, COALESCE(s.IsRTL,0)
      FROM Language l LEFT JOIN Script s ON s.ScriptId = l.ScriptId ORDER BY l.EnglishName`)
      .map((r) => ({ id: r[0], symbol: r[1], english: r[2], vernacular: r[3], ietf: r[4], sign: !!r[5], rtl: !!r[6] }));
    return this._langs;
  }
  language(id) { return this.languages().find((l) => l.id === id) || null; }
  languageBySymbol(sym) { return this.languages().find((l) => l.symbol === sym) || null; }

  bibleInfoId(version = 'NWTR') {
    const r = rows(this.db, 'SELECT BibleInfoId FROM BibleInfo WHERE Name = ?', [version]);
    return r.length ? r[0][0] : 2;
  }

  /** Livres bibliques pour une langue : [[numéro, [noms…]], …] + séparateurs. */
  bibleBooks(langId, version = 'NWTR') {
    const key = `${langId}:${version}`;
    if (this._books.has(key)) return this._books.get(key);
    let info = rows(this.db, 'SELECT BibleCluesInfoId, ChapterVerseSeparator, Separator, RangeSeparator, NonconsecutiveChapterListSeparator FROM BibleCluesInfo WHERE LanguageId = ? AND BibleInfoId = ?', [langId, this.bibleInfoId(version)])[0];
    if (!info) info = rows(this.db, 'SELECT BibleCluesInfoId, ChapterVerseSeparator, Separator, RangeSeparator, NonconsecutiveChapterListSeparator FROM BibleCluesInfo WHERE LanguageId = ? LIMIT 1', [langId])[0];
    let result = { books: [], cv: ':', range: '-', info: null };
    if (info) {
      const bn = rows(this.db, `SELECT BookNumber, StandardBookName, StandardBookAbbreviation, OfficialBookAbbreviation, StandardSingularBookName, StandardSingularBookAbbreviation, OfficialSingularBookAbbreviation, StandardPluralBookName, StandardPluralBookAbbreviation, OfficialPluralBookAbbreviation FROM BibleBookName WHERE BibleCluesInfoId = ? ORDER BY BookNumber`, [info[0]]);
      result = { books: bn.map((r) => [r[0], [...new Set(r.slice(1).filter(Boolean).map((s) => String(s).trim()).filter(Boolean))]]), cv: info[1] || ':', range: info[3] || '-', info };
    }
    this._books.set(key, result);
    return result;
  }
  /** Nom officiel d'un livre dans la langue. */
  bookName(langId, n) { const b = this.bibleBooks(langId).books.find((x) => x[0] === n); return b ? b[1][0] : `Livre ${n}`; }

  _loadSup(info) {
    this._sup ??= new Set();
    if (this._supInfo === info) return;
    this._sup = new Set(rows(this.db, 'SELECT BookNumber, ChapterNumber FROM BibleSuperscriptionLocation WHERE BibleInfoId = ?', [info]).map((r) => `${r[0]}:${r[1]}`));
    this._supInfo = info;
  }
  _range(info, b, c) {
    const k = `${info}:${b}:${c}`;
    if (!this._ranges.has(k)) {
      const r = rows(this.db, 'SELECT FirstBibleVerseId, LastBibleVerseId FROM BibleRange WHERE BibleInfoId = ? AND BookNumber = ? AND ChapterNumber = ?', [info, b, c])[0];
      this._ranges.set(k, r ? [r[0], r[1]] : null);
    }
    return this._ranges.get(k);
  }
  /** Identifiants NWT(R) des versets d'une référence (premier, dernier) ou null si inconnue. */
  resolveVerse(version = 'NWTR') {
    const info = this.bibleInfoId(version); this._loadSup(info);
    return (book, ch, v, ch2, v2) => {
      const a = this._range(info, book, ch), b = this._range(info, book, ch2);
      if (!a || !b) return null;
      const supA = this._sup.has(`${book}:${ch}`), supB = this._sup.has(`${book}:${ch2}`);
      const first = supA ? (v === 1 ? a[0] : a[0] + v) : a[0] + v - 1;
      const last = supB ? b[0] + v2 : b[0] + v2 - 1;
      if (first < a[0] || first > a[1] || last > b[1] || last < first) return null;
      return { first, last };
    };
  }
  /** Nombre de chapitres d'un livre (pour valider les références). */
  chapterCount(book, version = 'NWTR') {
    const r = rows(this.db, 'SELECT MAX(ChapterNumber) FROM BibleRange WHERE BibleInfoId = ? AND BookNumber = ?', [this.bibleInfoId(version), book])[0];
    return r ? r[0] : 0;
  }
}
