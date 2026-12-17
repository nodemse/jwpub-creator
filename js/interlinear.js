// Interlinéaire : fabrique (1) le dictionnaire de Strong en français (Str_F) à partir de Str_E et
// (2) « nwtstyi » = la Bible d’étude TMN (nwtsty_F) + une ligne interlinéaire sous chaque verset traduit,
//     dont chaque mot renvoie à l’extrait du dictionnaire. Tout se passe dans le navigateur (ou Node).
//
// Le texte français vient de fichiers de traduction (i18n/fr/…) : on ne traduit que ce qui est fourni.
import { derivePubKey, encryptContent, decryptContent, digestHex } from './crypto.js';

const utf8 = new TextEncoder();
const unutf8 = new TextDecoder('utf-8');
const NBSP = '\u00a0';
const LANG_F = 3;

// ---------------------------------------------------------------- lecture / écriture d'un .jwpub
export async function readJwpub(SQL, bytes) {
  const outer = fflate.unzipSync(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
  if (!outer['manifest.json'] || !outer.contents) throw new Error('Ce fichier n’est pas un .jwpub (manifest.json ou contents manquant).');
  const manifest = JSON.parse(unutf8.decode(outer['manifest.json']));
  const files = fflate.unzipSync(outer.contents);
  const p = manifest.publication;
  const dbName = p.fileName;
  if (!files[dbName]) throw new Error(`Base ${dbName} introuvable dans le fichier.`);
  const db = new SQL.Database(files[dbName]);
  const key = await derivePubKey(p.language, p.symbol, p.year, p.issueId || 0);
  return { manifest, files, dbName, db, key };
}

async function writeJwpub(pub, newName, mut) {
  // mut(manifest.publication) modifie le manifeste ; on renomme la base et on recalcule les hashs.
  const dbBytes = pub.db.export();
  const dbName = newName.replace(/\.jwpub$/, '.db');
  const files = { ...pub.files };
  delete files[pub.dbName];
  const contents = { [dbName]: [dbBytes, { level: 6 }] }; // la base se compresse bien, les images non
  for (const [n, b] of Object.entries(files)) contents[n] = [b, { level: 0 }];
  const contentsZip = fflate.zipSync(contents);
  const m = JSON.parse(JSON.stringify(pub.manifest));
  const ts = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  m.name = newName; m.timestamp = ts; m.hash = await digestHex('SHA-256', contentsZip);
  m.expandedSize = Object.values(contents).reduce((s, [b]) => s + b.length, 0);
  m.publication.fileName = dbName; m.publication.hash = await digestHex('SHA-1', dbBytes); m.publication.timestamp = ts;
  mut(m.publication);
  const jwpub = fflate.zipSync({
    'manifest.json': [utf8.encode(JSON.stringify(m, null, '\t')), { level: 6 }],
    contents: [contentsZip, { level: 0 }],
  });
  return { jwpub, manifest: m, fileName: newName };
}

// ---------------------------------------------------------------- utilitaires SQL
const q = (db, sql, args) => {
  const st = db.prepare(sql); if (args) st.bind(args);
  const out = []; while (st.step()) out.push(st.getAsObject()); st.free(); return out;
};
const qa = (db, sql, args) => {
  const st = db.prepare(sql); if (args) st.bind(args);
  const out = []; while (st.step()) out.push(st.get()); st.free(); return out;
};

/** Déchiffre puis rechiffre (avec une autre clé) les colonnes données ; `fn(html, rowid)` peut transformer le HTML. */
async function recode(db, table, cols, kOld, kNew, fn) {
  for (const col of cols) {
    const rows = qa(db, `SELECT rowid, "${col}" FROM "${table}" WHERE "${col}" IS NOT NULL`);
    const st = db.prepare(`UPDATE "${table}" SET "${col}"=? WHERE rowid=?`);
    for (const [rid, blob] of rows) {
      let html = await decryptContent(blob, kOld);
      if (fn) html = fn(html, rid, col);
      st.run([await encryptContent(html, kNew), rid]);
    }
    st.free();
  }
}

// ---------------------------------------------------------------- HTML : positions des paragraphes
/** [{pid, begin, end}] : positions en octets UTF-8 de chaque <p data-pid> (même règle que les publications officielles). */
export function paragraphSpans(html) {
  const out = [];
  const re = /<p\b[^>]*\bdata-pid="(\d+)"[^>]*>[\s\S]*?<\/p>/g;
  let m, bytes = 0, last = 0;
  while ((m = re.exec(html))) {
    bytes += utf8.encode(html.slice(last, m.index)).length;
    const len = utf8.encode(m[0]).length;
    out.push({ pid: +m[1], begin: bytes, end: bytes + len });
    bytes += len; last = m.index + m[0].length;
  }
  return out;
}

/** Typographie française : espace insécable avant : ; ! ? » et après «, hors balises. */
export function frTypo(html) {
  return html.split(/(<[^>]*>)/).map((s) => (s.startsWith('<') ? s
    : s.replace(/ +([:;!?»])/g, NBSP + '$1').replace(/«( +)/g, '«' + NBSP))).join('');
}

// ---------------------------------------------------------------- dictionnaire de Strong
const IT = /<a class="it" href="[^"]*"><strong>[^<]*<\/strong>\s*<span class="du-fontSize--baseMinus1">\[([HG]\d+)\]<\/span><\/a>/g;
const PRON = '</em>)</span>';
const entryNum = (p) => (p.match(/<span class="du-fontSize--baseMinus1">([HG]\d+)\s/) || [])[1] || null;

/** Sépare un paragraphe d’entrée en { head, tail, close } (tail = définition anglaise). */
export function splitEntry(p) {
  const i = p.indexOf(PRON);
  if (i < 0 || !entryNum(p)) return null;
  const j = p.lastIndexOf('</p>');
  return { head: p.slice(0, i + PRON.length), tail: p.slice(i + PRON.length, j), close: p.slice(j) };
}

/** Remplace les jetons [[H123]] de la traduction par les liens d’origine (« it »). */
export function expandTail(fr, origTail) {
  const anchors = new Map();
  for (const m of origTail.matchAll(IT)) anchors.set(m[1], m[0]);
  const html = fr.replace(/\[\[([HG]\d+)\]\]/g, (_, n) => anchors.get(n) || n);
  return frTypo(html);
}

const toF = (s) => s.replace(/jwpub:\/\/p\/E:(43\d{6})\//g, 'jwpub://p/F:$1/');

const DICT_FR = {
  'Strong\'s Hebrew and Greek Dictionaries': 'Dictionnaires hébreu et grec de Strong',
  'Hebrew and Chaldee Dictionary': 'Dictionnaire hébreu et chaldéen',
  'Greek Dictionary of the New Testament': 'Dictionnaire grec du Nouveau Testament',
  'Hebrew': 'Hébreu', 'Greek': 'Grec', 'INDEX': 'INDEX',
};
const COVER_FR = {
  'Containing the 8,674 Hebrew root words used in the KJV Bible.': 'Contient les 8 674 mots racines hébreux employés dans la Bible KJV.',
  'Containing the 5,624 Greek root words used in the KJV Bible.': 'Contient les 5 624 mots racines grecs employés dans la Bible KJV.',
  'Note that not every distinct word is assigned a number, but rather only the root words.': 'À noter que chaque mot distinct ne reçoit pas un numéro : seuls les mots racines en reçoivent.',
};

/** Construit Str_F à partir de Str_E (lu avec readJwpub) et du dictionnaire de traductions { H1: "…" }. */
export async function buildDictionaryFr(SQL, srcBytes, tr, { onProgress = () => {} } = {}) {
  const src = await readJwpub(SQL, srcBytes);
  const db = src.db, p0 = src.manifest.publication;
  const kNew = await derivePubKey(LANG_F, p0.symbol, p0.year, 0);
  const stats = { entries: 0, translated: 0, missing: [] };
  const index = {}; // H123 -> { meps, pid, html }

  const docs = q(db, 'SELECT DocumentId, MepsDocumentId, Title FROM Document WHERE Content IS NOT NULL');
  const mepsOf = new Map(docs.map((d) => [d.DocumentId, d.MepsDocumentId]));
  let n = 0;
  await recode(db, 'Document', ['Content'], src.key, kNew, (html, rid) => {
    const meps = mepsOf.get(rid) ?? q(db, 'SELECT MepsDocumentId m FROM Document WHERE rowid=?', [rid])[0].m;
    html = html.replace(/<p id="p\d+"[\s\S]*?<\/p>/g, (p) => {
      const e = splitEntry(p);
      if (!e) {
        // pages de garde : quelques phrases connues
        let t = p; for (const [en, fr] of Object.entries(COVER_FR)) t = t.replace(en, fr);
        for (const [en, fr] of Object.entries(DICT_FR)) t = t.replace(`<strong>${en}</strong>`, `<strong>${fr}</strong>`);
        return t;
      }
      stats.entries++;
      const num = entryNum(p);
      let out;
      if (tr[num]) { out = e.head + ' ' + expandTail(tr[num], e.tail) + e.close; stats.translated++; }
      else { out = p; stats.missing.push(num); }
      out = toF(out);
      const pid = +(p.match(/data-pid="(\d+)"/) || [])[1];
      index[num] = { meps, pid, html: out };
      return out;
    });
    if (++n % 20 === 0) onProgress(`Dictionnaire : document ${n}`);
    return html;
  });

  // positions des paragraphes
  const upd = db.prepare('UPDATE DocumentParagraph SET BeginPosition=?, EndPosition=? WHERE DocumentId=? AND ParagraphIndex=?');
  for (const [did] of qa(db, 'SELECT DocumentId FROM Document WHERE Content IS NOT NULL')) {
    const html = await decryptContent(qa(db, 'SELECT Content FROM Document WHERE DocumentId=?', [did])[0][0], kNew);
    for (const s of paragraphSpans(html)) upd.run([s.begin, s.end, did, s.pid]);
  }
  upd.free();

  // extraits internes (renvois « it ») : le contenu devient la version française de l’entrée
  const byDoc = new Map();
  for (const [num, e] of Object.entries(index)) { if (!byDoc.has(e.meps)) byDoc.set(e.meps, new Map()); byDoc.get(e.meps).set(e.pid, e.html); }
  await recode(db, 'Extract', ['Content'], src.key, kNew, (html, rid) => {
    const r = q(db, 'SELECT RefPublicationId pub, RefMepsDocumentId d, RefBeginParagraphOrdinal b, RefEndParagraphOrdinal e FROM Extract WHERE rowid=?', [rid])[0];
    if (r.pub !== 1) return html;
    const m = byDoc.get(r.d); if (!m) return html;
    const parts = []; for (let i = r.b; i <= r.e; i++) if (m.has(i)) parts.push(m.get(i));
    return parts.length ? parts.join('\n') : html;
  });

  // liens et légendes
  db.run("UPDATE Extract SET Link=replace(Link,'p/E:43','p/F:43') WHERE RefPublicationId=1");
  db.run("UPDATE InternalLink SET Link=replace(Link,'p/E:43','p/F:43')");
  db.run("UPDATE Hyperlink SET Link=replace(Link,'jwpub://p/E:43','jwpub://p/F:43')");
  const LONG = Object.entries(DICT_FR).filter(([en]) => en.length > 8);
  for (const [en, fr] of LONG) {
    for (const [t, c] of [['Document', 'Title'], ['Document', 'TocTitle'], ['Document', 'ContextTitle'], ['PublicationViewItem', 'Title'], ['Extract', 'Caption'], ['RefPublication', 'Title'], ['RefPublication', 'ShortTitle'], ['RefPublication', 'DisplayTitle'], ['RefPublication', 'ReferenceTitle'], ['RefPublication', 'UndatedReferenceTitle']]) {
      try { db.run(`UPDATE "${t}" SET "${c}"=replace("${c}", ?, ?) WHERE "${c}" LIKE ?`, [en, fr, `%${en}%`]); } catch { /* colonne absente */ }
    }
  }
  for (const [en, fr] of Object.entries(DICT_FR).filter(([en]) => en.length <= 8)) db.run('UPDATE PublicationViewItem SET Title=? WHERE Title=?', [fr, en]);
  db.run('UPDATE Document SET MepsLanguageIndex=?', [LANG_F]);
  db.run('UPDATE Publication SET MepsLanguageIndex=?', [LANG_F]);
  db.run("UPDATE Publication SET Title=?, ShortTitle=?, DisplayTitle=?, ReferenceTitle=?, UndatedReferenceTitle=?", [DICT_FR["Strong's Hebrew and Greek Dictionaries"], DICT_FR["Strong's Hebrew and Greek Dictionaries"], DICT_FR["Strong's Hebrew and Greek Dictionaries"] + '  (Str)', DICT_FR["Strong's Hebrew and Greek Dictionaries"], DICT_FR["Strong's Hebrew and Greek Dictionaries"]]);
  // recherche plein texte : index anglais devenu faux → vidé
  for (const t of ['Word', 'SearchIndexDocument', 'SearchTextRangeDocument', 'TextUnit']) db.run(`DELETE FROM ${t}`);

  const fr = DICT_FR["Strong's Hebrew and Greek Dictionaries"];
  const out = await writeJwpub(src, 'Str_F.jwpub', (p) => {
    p.language = LANG_F; p.title = p.shortTitle = p.referenceTitle = p.undatedReferenceTitle = p.titleRich = p.referenceTitleRich = p.undatedReferenceTitleRich = fr;
    p.displayTitle = p.displayTitleRich = fr + '  (Str)';
  });
  db.close();
  return { ...out, stats, index };
}

// ---------------------------------------------------------------- interlinéaire
const BOOK_DOC_CLASS = '1';

/** Lit l’interlinéaire anglais : Map "livre:chapitre:verset" -> [{ en, nums[] }]. */
export async function readKjvSegments(kjs) {
  const out = new Map();
  const rows = qa(kjs.db, 'SELECT Content FROM BibleVerse WHERE Content IS NOT NULL');
  for (const [blob] of rows) {
    const h = await decryptContent(blob, kjs.key);
    const id = h.match(/id="v(\d+)-(\d+)-(\d+)"/); if (!id) continue;
    const segs = [];
    for (const m of h.matchAll(/<ruby>([\s\S]*?)<rt>([\s\S]*?)<\/rt><\/ruby>/g)) {
      segs.push({ en: m[1].replace(/\s+/g, ' ').trim(), nums: [...m[2].matchAll(/data-xtid="\d+"[^>]*>(\d+)</g)].map((x) => x[1]) });
    }
    out.set(`${id[1]}:${id[2]}:${id[3]}`, segs);
  }
  return out;
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Ferme le <span> ouvert à `start` ; renvoie l’index juste après son </span>. */
function spanEnd(html, start) {
  const re = /<\/?span\b[^>]*>/g; re.lastIndex = start; let depth = 0, m;
  while ((m = re.exec(html))) {
    depth += m[0][1] === '/' ? -1 : 1;
    if (depth === 0) return m.index + m[0].length;
  }
  return -1;
}

/** Insère, après le dernier fragment de chaque verset, la ligne interlinéaire fournie par `lineFor(verset)`. */
export function insertInterlinear(html, book, chapter, lineFor) {
  const re = new RegExp(`<span id="v${book}-${chapter}-(\\d+)-(\\d+)"[^>]*>`, 'g');
  const last = new Map(); let m;
  while ((m = re.exec(html))) last.set(+m[1], m.index);
  const inserts = [];
  for (const [v, start] of last) {
    const html1 = lineFor(v); if (!html1) continue;
    const end = spanEnd(html, start); if (end < 0) continue;
    inserts.push([end, `<br/>${html1}<br/>`]);
  }
  inserts.sort((a, b) => b[0] - a[0]);
  for (const [pos, s] of inserts) html = html.slice(0, pos) + s + html.slice(pos);
  return { html, count: inserts.length };
}

const ENC_COLS = {
  BibleBook: ['Profile'], BibleChapter: ['Content', 'PreContent', 'PostContent'], BibleOutlineEntry: ['Content'],
  BibleVerse: ['Content'], Document: ['Content'], Extract: ['Content'], Footnote: ['Content'],
  Multimedia: ['CaptionContent', 'CreditLineContent'], ParagraphCommentary: ['Content'], VerseCommentary: ['Content'],
};

const NEW_TITLE = 'La Bible. Traduction du monde nouveau (édition d’étude et interlinéaire)';

/**
 * Construit nwtstyi_F.jwpub.
 *  nwt, kjs : publications lues avec readJwpub ; dict : résultat de buildDictionaryFr ;
 *  glosses : { "39": { "1:1": ["Déclaration", …] } } (mots français alignés sur ceux de la KJV).
 */
export async function buildInterlinear(SQL, nwt, kjs, dict, glosses, { onProgress = () => {}, symbol = 'nwtstyi' } = {}) {
  const db = nwt.db, p0 = nwt.manifest.publication;
  const kNew = await derivePubKey(LANG_F, symbol, p0.year, 0);
  const issues = []; const stats = { verses: 0, words: 0, linked: 0, extracts: 0, chapters: 0 };

  onProgress('Lecture de l’interlinéaire anglais…');
  const kjv = await readKjvSegments(kjs);

  // documents « livre » : DocumentId par numéro de livre (ordre canonique)
  const bookDocs = q(db, `SELECT DocumentId FROM Document WHERE Class=? AND Type=2 ORDER BY DocumentId`, [BOOK_DOC_CLASS]).map((r) => r.DocumentId);
  // extraits : un par numéro de Strong
  let nextExtract = (qa(db, 'SELECT max(ExtractId) FROM Extract')[0][0] || 0) + 1;
  const refId = (qa(db, 'SELECT max(RefPublicationId) FROM RefPublication')[0][0] || 0) + 1;
  const dictTitle = DICT_FR["Strong's Hebrew and Greek Dictionaries"];
  const ref = q(db, 'SELECT * FROM RefPublication WHERE RefPublicationId=1')[0];
  Object.assign(ref, { RefPublicationId: refId, Title: dictTitle, ShortTitle: dictTitle, DisplayTitle: dictTitle, ReferenceTitle: dictTitle, UndatedReferenceTitle: dictTitle, Symbol: 'Str', UndatedSymbol: 'Str', UniqueSymbol: 'Str', EnglishSymbol: 'Str', UniqueEnglishSymbol: 'Str', RootSymbol: 'Str', RootYear: 1890, Year: 1890, MepsLanguageIndex: LANG_F, RootMepsLanguageIndex: 0, Type: 1 });
  for (const k of Object.keys(ref)) if (/Rich$/.test(k)) ref[k] = null;
  const have = new Set(qa(db, 'PRAGMA table_info(RefPublication)').map((r) => r[1]));
  const cols = Object.keys(ref).filter((k) => have.has(k));
  db.run(`INSERT INTO RefPublication (${cols.map((c) => `"${c}"`).join(',')}) VALUES (${cols.map(() => '?').join(',')})`, cols.map((c) => ref[c]));

  const extractOf = new Map(); // H123 -> ExtractId
  const insExtract = db.prepare('INSERT INTO Extract (ExtractId, Link, Caption, CaptionRich, Content, RefPublicationId, RefMepsDocumentId, RefMepsDocumentClass, RefBeginParagraphOrdinal, RefEndParagraphOrdinal) VALUES (?,?,?,?,?,?,?,?,?,?)');
  const insDocExt = db.prepare('INSERT INTO DocumentExtract (DocumentId, ExtractId, BeginParagraphOrdinal, EndParagraphOrdinal, SortPosition, HyperlinkId) VALUES (?,?,?,?,NULL,NULL)');
  const extractFor = async (num) => {
    if (extractOf.has(num)) return extractOf.get(num);
    const e = dict.index[num]; if (!e) { extractOf.set(num, null); return null; }
    const id = nextExtract++;
    // contenu de l’extrait : l’entrée, sans les renvois vers d’autres publications (non fournies)
    let html = e.html.replace(/<a class="xt"[^>]*><span class="du-fontSize--baseMinus1">🔗<\/span><\/a>/g, '').replace(/<a class="xt"[^>]*>([^<]*)<\/a>/g, '$1');
    html = html.replace(/<tt>\s*<\/tt>/g, '');
    const hm = e.html.match(/<span style="color: #66a333;">[^<]*<\/span>\s*([^<]*)<\/strong>/);
    const translit = hm ? hm[1].trim() : '';
    const cap = `<span class="eloc">${dictTitle}</span> <span class="etitle">${num} — ${esc(translit)}</span>`;
    insExtract.run([id, `p/F:${e.meps}/${e.pid}-${e.pid}`, cap, '', await encryptContent(html, kNew), refId, e.meps, 13, e.pid, e.pid]);
    extractOf.set(num, id); stats.extracts++;
    return id;
  };

  // chapitres traduits
  const chapters = q(db, 'SELECT BibleChapterId id, BookNumber b, ChapterNumber c FROM BibleChapter ORDER BY BibleChapterId');
  const paraUpd = db.prepare('UPDATE BibleChapterParagraph SET BeginPosition=?, EndPosition=? WHERE BibleChapterId=? AND ParagraphIndex=?');
  const pre = new Map(); // chapterId -> html interlinéaire déjà inséré
  const doneVerses = new Set();
  for (const ch of chapters) {
    const gl = glosses[String(ch.b)]; if (!gl) continue;
    const verses = Object.keys(gl).filter((k) => k.startsWith(ch.c + ':')); if (!verses.length) continue;
    const blob = qa(db, 'SELECT Content FROM BibleChapter WHERE BibleChapterId=?', [ch.id])[0][0];
    let html = await decryptContent(blob, nwt.key);
    const lines = new Map(), verseLines = new Map();
    for (const key of verses) {
      const v = +key.split(':')[1];
      const segs = kjv.get(`${ch.b}:${ch.c}:${v}`);
      const fr = gl[key];
      if (!segs) { issues.push(`${ch.b}:${key} absent de l’interlinéaire KJV`); continue; }
      if (segs.length !== fr.length) { issues.push(`${ch.b}:${key} : ${fr.length} groupes français pour ${segs.length} en anglais — verset ignoré`); continue; }
      const pref = ch.b < 40 ? 'H' : 'G';
      // même balisage que l’interlinéaire officiel : <ruby>mot  <rt><small><a …>numéro</a> </small></rt></ruby>
      let line = '', verseLine = '';
      for (let i = 0; i < segs.length; i++) {
        const links = [], linksV = [];
        for (const n of segs[i].nums) {
          const code = pref + n; const id = await extractFor(code); const e = dict.index[code];
          const hot = code === 'H3068' || code === 'H3069' || /Jéhovah/.test(fr[i]) ? ' style="color:#f1a100;"' : '';
          if (id && e) {
            const a = `<a class="xt" data-xtid="${id}"${hot} href="jwpub://p/F:${e.meps}/${e.pid}-${e.pid}">${n}</a> `;
            links.push(a); linksV.push(a); stats.linked++;
          } else { links.push(n + ' '); linksV.push(n + ' '); }
        }
        line += `<ruby>${esc(fr[i])}  <rt><small>${links.join('')}</small></rt></ruby>`;
        verseLine += `<ruby>${esc(fr[i])}  <rt>${linksV.join('')}</rt></ruby>`;
        stats.words++;
      }
      line = `<span class="interlinear">${line}</span>`;
      verseLines.set(v, `<br/><small>${verseLine}</small>`);
      lines.set(v, line); stats.verses++;
    }
    const res = insertInterlinear(html, ch.b, ch.c, (v) => lines.get(v));
    html = res.html;
    // DocumentExtract : un lien d’extrait par paragraphe du livre concerné
    const bookDoc = bookDocs[ch.b - 1];
    const paraOf = new Map(); // verset -> pid du paragraphe qui porte la ligne
    for (const m of html.matchAll(/<p\b[^>]*\bdata-pid="(\d+)"[^>]*>[\s\S]*?<\/p>/g)) {
      const seen = new Set();
      for (const k of m[0].matchAll(/<span class="interlinear">[\s\S]*?<\/span>/g)) {
        for (const x of k[0].matchAll(/data-xtid="(\d+)"/g)) if (!seen.has(x[1])) { seen.add(x[1]); insDocExt.run([bookDoc, +x[1], +m[1], +m[1]]); }
      }
    }
    db.run('UPDATE BibleChapter SET Content=? WHERE BibleChapterId=?', [await encryptContent(html, kNew), ch.id]);
    pre.set(ch.id, true);
    // export dans BibleVerse : chaque verset traduit reçoit aussi sa ligne interlinéaire
    if (verseLines.size) {
      const rows = qa(db, 'SELECT BibleVerseId, Content FROM BibleVerse WHERE BibleVerseId BETWEEN (SELECT FirstVerseId FROM BibleChapter WHERE BibleChapterId=?) AND (SELECT LastVerseId FROM BibleChapter WHERE BibleChapterId=?) AND Content IS NOT NULL', [ch.id, ch.id]);
      for (const [vid, vb] of rows) {
        const vh = await decryptContent(vb, nwt.key);
        const vm = vh.match(/id="v\d+-\d+-(\d+)"/); const vl = vm && verseLines.get(+vm[1]); if (!vl) continue;
        const endSpan = vh.lastIndexOf('</span>') + 7;
        db.run('UPDATE BibleVerse SET Content=? WHERE BibleVerseId=?', [await encryptContent(vh.slice(0, endSpan) + vl + vh.slice(endSpan), kNew), vid]);
        doneVerses.add(vid);
      }
    }
    for (const s of paragraphSpans(html)) paraUpd.run([s.begin, s.end, ch.id, s.pid]);
    stats.chapters++;
    onProgress(`Interlinéaire : livre ${ch.b}, chapitre ${ch.c}`);
  }
  insExtract.free(); insDocExt.free(); paraUpd.free();

  // tout le reste est rechiffré avec la clé de la nouvelle publication
  let t = 0;
  for (const [table, cols2] of Object.entries(ENC_COLS)) {
    onProgress(`Nouvelle clé : ${table}`);
    if (table === 'BibleChapter') {
      // le contenu déjà réécrit l’est avec la nouvelle clé : on ne rechiffre que les autres
      for (const col of cols2) {
        const rows = qa(db, `SELECT BibleChapterId, "${col}" FROM BibleChapter WHERE "${col}" IS NOT NULL`);
        const st = db.prepare(`UPDATE BibleChapter SET "${col}"=? WHERE BibleChapterId=?`);
        for (const [id, b] of rows) {
          if (col === 'Content' && pre.has(id)) continue;
          st.run([await encryptContent(await decryptContent(b, nwt.key), kNew), id]);
        }
        st.free();
      }
    } else if (table === 'BibleVerse') {
      // les versets déjà réécrits (avec interlinéaire) sont déjà à la nouvelle clé
      const rows = qa(db, 'SELECT BibleVerseId, Content FROM BibleVerse WHERE Content IS NOT NULL');
      const st = db.prepare('UPDATE BibleVerse SET Content=? WHERE BibleVerseId=?');
      for (const [id, b] of rows) { if (doneVerses.has(id)) continue; st.run([await encryptContent(await decryptContent(b, nwt.key), kNew), id]); }
      st.free();
    } else if (table === 'Extract') {
      // les extraits nouveaux sont déjà chiffrés avec la nouvelle clé (ExtractId ≥ premier ajout)
      const firstNew = nextExtract - stats.extracts;
      const rows = qa(db, 'SELECT ExtractId, Content FROM Extract WHERE Content IS NOT NULL AND ExtractId<?', [firstNew]);
      const st = db.prepare('UPDATE Extract SET Content=? WHERE ExtractId=?');
      for (const [id, b] of rows) st.run([await encryptContent(await decryptContent(b, nwt.key), kNew), id]);
      st.free();
    } else await recode(db, table, cols2, nwt.key, kNew);
    t++;
  }

  // identité de la publication
  db.run('UPDATE Publication SET Title=?, ShortTitle=?, DisplayTitle=?, ReferenceTitle=?, UndatedReferenceTitle=?, Symbol=?, UndatedSymbol=?, UniqueSymbol=?, EnglishSymbol=?, UniqueEnglishSymbol=?, RootSymbol=?',
    [NEW_TITLE, 'Bible d’étude interlinéaire', 'Bible d’étude interlinéaire', 'Bible d’étude interlinéaire', 'Bible d’étude interlinéaire', symbol, symbol, symbol, symbol, symbol, symbol]);
  const fileName = `${symbol}_F.jwpub`;
  const out = await writeJwpub(nwt, fileName, (p) => {
    p.symbol = p.uniqueSymbol = p.uniqueEnglishSymbol = p.undatedSymbol = p.englishSymbol = p.rootSymbol = symbol;
    p.title = p.titleRich = NEW_TITLE; p.shortTitle = p.referenceTitle = p.undatedReferenceTitle = 'Bible d’étude interlinéaire';
    p.displayTitle = p.displayTitleRich = 'Bible d’étude interlinéaire';
    p.referenceTitleRich = p.undatedReferenceTitleRich = 'Bible d’étude interlinéaire';
  });
  db.close();
  return { ...out, stats, issues };
}
