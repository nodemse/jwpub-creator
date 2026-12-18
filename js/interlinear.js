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
const LEMMA = /<span style="color: #[0-9a-fA-F]+;">([^<]*)<\/span>\s*([^<]*)<\/strong>/;
/** { lemma, tr } d’une entrée : mot hébreu ou grec et sa translittération. */
const lemmaOf = (p) => { const m = p.match(LEMMA); return { lemma: m ? m[1].trim() : '', tr: m ? m[2].trim() : '' }; };
const entryNum = (p) => (p.match(/<span class="du-fontSize--baseMinus1">([HG]\d+)\s/) || [])[1] || null;

/** Sépare un paragraphe d’entrée en { head, tail, close } (tail = définition anglaise). */
export function splitEntry(p) {
  const i = p.indexOf(PRON);
  if (i < 0 || !entryNum(p)) return null;
  const j = p.lastIndexOf('</p>');
  return { head: p.slice(0, i + PRON.length), tail: p.slice(i + PRON.length, j), close: p.slice(j) };
}

/** Remplace les jetons [[H123]] de la traduction par les liens d’origine (« it »). */
export function expandTail(fr, origTail, loc) {
  const anchors = new Map();
  for (const m of origTail.matchAll(IT)) anchors.set(m[1], m[0]);
  const mk = (n) => {
    const e = loc && loc.get(n); if (!e) return n;
    return `<a class="it" href="jwpub://p/E:${e.meps}/${e.pid}-${e.pid}"><strong>${esc(e.tr)}</strong> <span class="du-fontSize--baseMinus1">[${n}]</span></a>`;
  };
  const html = fr.replace(/\[\[([HG]\d+)\]\]/g, (_, n) => anchors.get(n) || mk(n));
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
export async function buildDictionaryFr(SQL, srcBytes, tr, { onProgress = () => {}, notes = {}, verseIds = new Map() } = {}) {
  const src = await readJwpub(SQL, srcBytes);
  const db = src.db, p0 = src.manifest.publication;
  const kNew = await derivePubKey(LANG_F, p0.symbol, p0.year, 0);
  const stats = { entries: 0, translated: 0, missing: [] };
  const index = {}; // H123 -> { meps, pid, html }
  // emplacement de chaque entrée (pour les renvois ajoutés dans les notes explicatives)
  const loc = new Map();
  for (const [mid, blob] of qa(db, 'SELECT MepsDocumentId, Content FROM Document WHERE Content IS NOT NULL')) {
    const h = await decryptContent(blob, src.key);
    for (const m of h.matchAll(/<p id="p\d+"[\s\S]*?<\/p>/g)) {
      const num = entryNum(m[0]); if (!num) continue;
      const lm = lemmaOf(m[0]);
      loc.set(num, { meps: mid, pid: +(m[0].match(/data-pid="(\d+)"/) || [])[1], tr: lm.tr, lemma: lm.lemma });
    }
  }

  const docs = q(db, 'SELECT DocumentId, MepsDocumentId, Title FROM Document WHERE Content IS NOT NULL');
  const mepsOf = new Map(docs.map((d) => [d.DocumentId, d.MepsDocumentId]));
  let n = 0;
  const cstate = new Map(), cites = [], entryRid = new Map();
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
      const pid0 = +(p.match(/data-pid="(\d+)"/) || [])[1];
      let out;
      if (tr[num]) {
        // [[b:livre:chapitre:verset|libellé]] -> lien biblique officiel (<a href data-bid class="b">) + ligne BibleCitation
        const withVerses = (tr[num] + (notes[num] || '')).replace(/\[\[b:(\d+):(\d+):(\d+)(?:-(\d+))?\|([^\]]+)\]\]/g, (_, b, c, v, v2, label) => {
          const f = verseIds.get(`${b}:${c}:${v}`), l = verseIds.get(`${b}:${c}:${v2 || v}`);
          if (!f || !l) return label;
          const st = cstate.get(rid) || cstate.set(rid, { block: 0, last: -1, el: 0 }).get(rid);
          if (st.last !== pid0) { st.block++; st.el = 0; st.last = pid0; }
          st.el++;
          const href = `jwpub://b/NWTR/${b}:${c}:${v}-${b}:${c}:${v2 || v}`;
          cites.push({ rid, block: st.block, element: st.el, pid: pid0, first: f, last: l, href, sort: cites.length + 1 });
          return `<a href="${href}" data-bid="${st.block}-${st.el}" class="b">${esc(label)}</a>`;
        });
        out = e.head + ' ' + expandTail(withVerses, e.tail, loc) + e.close; stats.translated++;
      }
      else { out = p; stats.missing.push(num); }
      out = toF(out);
      const pid = pid0;
      index[num] = { meps, pid, html: out, lemma: (loc.get(num) || {}).lemma || '' };
      entryRid.set(num, rid);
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

  // Les liens ajoutés dans les notes (versets + renvois vers d’autres entrées) doivent être déclarés dans les tables de liens
  db.run("UPDATE Hyperlink SET Link=REPLACE(Link,'p/E:43','p/F:43') WHERE Link LIKE '%p/E:43%'");
  const lastId = () => qa(db, 'SELECT last_insert_rowid()')[0][0];
  const firstBc = new Map(), lastBc = new Map();
  for (const c of cites) {
    db.run('INSERT INTO Hyperlink (Link, MajorType, KeySymbol, Track, MepsDocumentId, MepsLanguageIndex, IssueTagNumber) VALUES (?, NULL, NULL, NULL, NULL, ?, 0)', [c.href, LANG_F]);
    const hid = lastId();
    db.run('INSERT INTO DocumentHyperlink (DocumentId, HyperlinkId, BeginParagraphOrdinal, EndParagraphOrdinal, SortPosition) VALUES (?, ?, ?, ?, ?)', [c.rid, hid, c.pid, c.pid, c.sort]);
    db.run('INSERT INTO BibleCitation (DocumentId, BlockNumber, ElementNumber, FirstBibleVerseId, LastBibleVerseId, BibleVerseId, ParagraphOrdinal, MarginalClassification, SortPosition, HyperlinkId) VALUES (?, ?, ?, ?, ?, NULL, ?, 0, ?, ?)', [c.rid, c.block, c.element, c.first, c.last, c.pid, c.sort, hid]);
    const bc = lastId(); if (!firstBc.has(c.rid)) firstBc.set(c.rid, bc); lastBc.set(c.rid, bc);
  }
  for (const [rid, f] of firstBc) db.run('UPDATE Document SET FirstBibleCitationId=?, LastBibleCitationId=?, HasLinks=1 WHERE DocumentId=?', [f, lastBc.get(rid), rid]);
  stats.citations = cites.length;
  for (const num of Object.keys(notes)) {
    const e = index[num]; if (!e) continue; const rid = entryRid.get(num);
    for (const m of e.html.matchAll(/<a class="it" href="jwpub:\/\/(p\/F:(\d+)\/(\d+)-(\d+))"[^>]*>[\s\S]*?\[([HG]\d+)\]/g)) {
      let il = (qa(db, 'SELECT InternalLinkId FROM InternalLink WHERE Link=?', [m[1]])[0] || [])[0];
      if (!il) {
        const t = loc.get(m[5]) || {};
        db.run('INSERT INTO InternalLink (Link, Caption, CaptionRich, MepsDocumentId, BeginParagraphOrdinal, EndParagraphOrdinal) VALUES (?, ?, ?, ?, ?, ?)', [m[1], `<span class="eloc">Str</span> <span class="etitle">${esc(t.tr || '')}${NBSP}[${m[5]}]</span>`, '', +m[2], +m[3], +m[4]]);
        il = lastId();
      }
      if (qa(db, 'SELECT 1 FROM DocumentInternalLink WHERE DocumentId=? AND InternalLinkId=? AND BeginParagraphOrdinal=?', [rid, il, e.pid]).length) continue;
      db.run('INSERT INTO Hyperlink (Link, MajorType, KeySymbol, Track, MepsDocumentId, MepsLanguageIndex, IssueTagNumber) VALUES (?, NULL, NULL, NULL, NULL, 0, 0)', [m[1]]);
      db.run('INSERT INTO DocumentInternalLink (DocumentId, InternalLinkId, BeginParagraphOrdinal, EndParagraphOrdinal, SortPosition, HyperlinkId) VALUES (?, ?, ?, ?, 1, ?)', [rid, il, e.pid, e.pid, lastId()]);
    }
  }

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
  // catégorie « Index » (et non « Manuel / directives »)
  db.run("UPDATE Publication SET PublicationType='Index', PublicationCategorySymbol='dx'");
  db.run("UPDATE Publication SET Title=?, ShortTitle=?, DisplayTitle=?, ReferenceTitle=?, UndatedReferenceTitle=?", [DICT_FR["Strong's Hebrew and Greek Dictionaries"], DICT_FR["Strong's Hebrew and Greek Dictionaries"], DICT_FR["Strong's Hebrew and Greek Dictionaries"] + '  (Str)', DICT_FR["Strong's Hebrew and Greek Dictionaries"], DICT_FR["Strong's Hebrew and Greek Dictionaries"]]);
  // recherche plein texte : index anglais devenu faux → vidé
  for (const t of ['Word', 'SearchIndexDocument', 'SearchTextRangeDocument', 'TextUnit']) db.run(`DELETE FROM ${t}`);

  const fr = DICT_FR["Strong's Hebrew and Greek Dictionaries"];
  const out = await writeJwpub(src, 'Str_F.jwpub', (p) => {
    p.publicationType = 'Index'; p.categories = ['dx'];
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

/** « 17|0-1:4853 3-5:1697,1698 » -> { n: 17 mots, items: [{ a, b, nums }] } : positions de mots, jamais de texte biblique. */
export function parseSpec(str) {
  const [n, rest] = str.split('|');
  const items = (rest || '').split(' ').filter(Boolean).map((t) => {
    const [r, nums] = t.split(':'); const [a, b] = r.split('-').map(Number);
    return { a, b, nums: nums.split(',') };
  });
  return { n: +n, items };
}

// Balises qui ne font pas partie du texte du verset : numéro de verset, appels de note, renvois marginaux…
const MARKER = /\b(data-vlid|data-fnid|data-mid|data-rel-[a-z]+|data-rel)\b|class="(?:tt|cl|vl|fn|m|tt [a-z]+)\b/;
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };
const decodeUnit = (u) => {
  if (u[0] !== '&' || u.length < 3) return u;
  const n = u.slice(1, -1);
  if (n[0] === '#') return String.fromCodePoint(n[1] === 'x' || n[1] === 'X' ? parseInt(n.slice(2), 16) : parseInt(n.slice(1), 10));
  return ENT[n] ?? u;
};

// collector.css masque ruby>rt sauf pour .pub-int (la KJV) ou .showRuby (furigana/pinyin/yale) ; la classe de la page est
// « pub-<symbole> », donc pour nwtstyi les numéros seraient cachés. Un style en ligne l’emporte sur cette règle.
const RT_SHOW = ' style="display:ruby-text;font-size:.83em;padding:0 4px;"';

/**
 * Pose les numéros de Strong SUR les mots du texte existant : le HTML de la Bible d’origine n’est pas modifié,
 * seuls les passages alignés sont enveloppés dans <ruby>mots  <rt><small><a class="xt" …>1234</a> </small></rt></ruby>
 * (même balisage que l’interlinéaire officiel).
 *  html       : contenu d’un chapitre (ou d’un verset de la table BibleVerse)
 *  pieces     : Map numéro de verset -> { n, items:[{ a, b, nums[] }] } (mots a..b-1 du verset, séparés par des espaces)
 *  linkFor    : (numéro, texte) -> HTML des <a> du <rt>
 *  rtSmall    : true pour le chapitre (<rt><small>…), false pour BibleVerse (<rt>…)
 * Renvoie { html, done:Set<verset>, issues[] }.
 */
export function annotateVerses(html, pieces, linkFor, { rtSmall = true } = {}) {
  const toks = html.match(/<[^>]*>|[^<]+/g) || [];
  // 1) texte de chaque verset : unités (un caractère ou une entité) des nœuds de texte hors marqueurs
  const stack = []; let skip = 0; const verses = new Map(); let cur = null; const issues = []; let frag = 0;
  toks.forEach((t, ti) => {
    if (t[0] === '<') {
      const name = (t.match(/^<\/?([a-zA-Z0-9]+)/) || [])[1]; if (!name) return;
      const closing = t[1] === '/'; const selfClose = /\/>$/.test(t) || /^<(br|img|hr)\b/i.test(t);
      if (name.toLowerCase() !== 'span') return;
      if (!closing) {
        const idm = t.match(/\bid="v(\d+)-(\d+)-(\d+)(?:-\d+)?"/);
        const isVerse = !!idm && /class="v"/.test(t);
        const isMarker = !isVerse && MARKER.test(t);
        stack.push({ verse: isVerse, marker: isMarker || skip > 0 });
        if (isVerse) { cur = +idm[3]; frag++; }
        if (isMarker || skip > 0) skip++;
      } else {
        const top = stack.pop(); if (!top) return;
        if (top.marker || skip > 0) skip--;
        if (top.verse) cur = null;
      }
      void selfClose; return;
    }
    if (cur == null || skip > 0) return;
    if (!verses.has(cur)) verses.set(cur, []);
    verses.get(cur).push({ ti, frag, units: t.match(/&#?\w+;|[\s\S]/g) });
  });
  // 2) aligner les morceaux sur ces unités
  const edits = new Map(); // ti -> [{a,b,html}]
  const done = new Set();
  for (const [v, pcs] of pieces) {
    const nodes = verses.get(v); if (!nodes) { issues.push(`verset ${v} : texte introuvable`); continue; }
    const units = []; // { ch, ti, k }
    nodes.forEach((n, ni) => {
      if (ni > 0 && nodes[ni - 1].frag !== n.frag) units.push({ ch: ' ', ti: -1, k: -1 }); // fragments de verset (paragraphes différents)
      n.units.forEach((u, k) => units.push({ ch: decodeUnit(u), ti: n.ti, k }));
    });
    // mots du verset (séparés par des espaces, comme dans la table des positions)
    const words = []; let ws = -1;
    units.forEach((u, k) => {
      if (/\s/.test(u.ch)) { if (ws >= 0) { words.push([ws, k]); ws = -1; } } else if (ws < 0) ws = k;
    });
    if (ws >= 0) words.push([ws, units.length]);
    if (words.length !== pcs.n || pcs.items.some((it) => it.a < 0 || it.b > words.length || it.a >= it.b)) {
      issues.push(`verset ${v} : ${words.length} mots dans le texte, ${pcs.n} attendus — verset ignoré`); continue;
    }
    const isW = (u) => /[\p{L}\p{N}]/u.test(u.ch);
    const found = pcs.items.map((it) => {
      let first = words[it.a][0], end = words[it.b - 1][1];
      // la ponctuation d’attaque et de fin reste hors du <ruby>
      while (first < end - 1 && !isW(units[first])) first++;
      while (end - 1 > first && !isW(units[end - 1])) end--;
      return { pc: { nums: it.nums, text: units.slice(first, end).map((u) => u.ch).join('') }, first, end };
    });
    done.add(v);
    for (const f of found) {
      // le morceau peut chevaucher un marqueur : le <ruby> est posé sur le plus long fragment contigu
      const parts = []; let p = null;
      for (let u = f.first; u < f.end; u++) {
        const un = units[u]; if (un.ti < 0) { p = null; continue; }
        if (p && p.ti === un.ti && un.k === p.b) p.b = un.k + 1;
        else { p = { ti: un.ti, a: un.k, b: un.k + 1 }; parts.push(p); }
      }
      if (!parts.length) continue;
      parts.sort((x, y) => (y.b - y.a) - (x.b - x.a));
      const best = parts[0];
      const text = f.pc.text;
      (edits.get(best.ti) || edits.set(best.ti, []).get(best.ti)).push({ a: best.a, b: best.b, nums: f.pc.nums, text });
    }
  }
  // 3) réécriture des nœuds de texte touchés
  const nodeUnits = new Map();
  for (const nodes of verses.values()) for (const n of nodes) nodeUnits.set(n.ti, n.units);
  for (const [ti, list] of edits) {
    const us = nodeUnits.get(ti); list.sort((x, y) => x.a - y.a);
    let out = '', pos = 0;
    for (const e of list) {
      out += us.slice(pos, e.a).join('');
      let b = e.b; let sp = '';
      if (us[b] === ' ') { b++; sp = '  '; } // un espace ordinaire suit : il passe dans le mot (comme dans l’interlinéaire officiel)
      const rt = linkFor(e.nums, e.text);
      out += `<ruby>${us.slice(e.a, e.b).join('')}${sp}<rt${RT_SHOW}>${rtSmall ? '<small>' + rt + '</small>' : rt}</rt></ruby>`;
      pos = b;
    }
    out += us.slice(pos).join('');
    toks[ti] = out;
  }
  return { html: toks.join(''), done, issues };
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
 *  align : { "39": { "1:1": "17|0-1:4853 3-5:1697" } } (positions de mots du verset + numéros de Strong ; aucun texte biblique)
 */
export async function buildInterlinear(SQL, nwt, kjs, dict, align, { onProgress = () => {}, symbol = 'nwtstyi' } = {}) {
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
  Object.assign(ref, { RefPublicationId: refId, Title: dictTitle, ShortTitle: dictTitle, DisplayTitle: dictTitle, ReferenceTitle: dictTitle, UndatedReferenceTitle: dictTitle, Symbol: 'Str', UndatedSymbol: 'Str', UniqueSymbol: 'Str', EnglishSymbol: 'Str', UniqueEnglishSymbol: 'Str', RootSymbol: 'Str', RootYear: 1890, Year: 1890, MepsLanguageIndex: LANG_F, RootMepsLanguageIndex: 0, Type: 1, PublicationType: 'Index', PublicationCategorySymbol: 'dx' });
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
    let html = e.html.replace(/<a class="xt"[^>]*><span class="du-fontSize--baseMinus1">🔗<\/span><\/a>/g, '').replace(/<a class="xt"[^>]*>([^<]*)<\/a>/g, '$1').replace(/<a [^>]*class="b"[^>]*>([^<]*)<\/a>/g, '$1');
    html = html.replace(/<tt>\s*<\/tt>/g, '');
    const translit = lemmaOf(e.html).tr;
    const cap = `<span class="eloc">${dictTitle}</span> <span class="etitle">${num} — ${esc(translit)}</span>`;
    insExtract.run([id, `p/F:${e.meps}/${e.pid}-${e.pid}`, cap, '', await encryptContent(html, kNew), refId, e.meps, 13, e.pid, e.pid]);
    extractOf.set(num, id); stats.extracts++;
    return id;
  };

  // chapitres traduits : les numéros sont posés SUR les mots du texte d’origine (rien d’autre ne change)
  const chapters = q(db, 'SELECT BibleChapterId id, BookNumber b, ChapterNumber c FROM BibleChapter ORDER BY BibleChapterId');
  const paraUpd = db.prepare('UPDATE BibleChapterParagraph SET BeginPosition=?, EndPosition=? WHERE BibleChapterId=? AND ParagraphIndex=?');
  const pre = new Set(); // chapitres déjà réécrits avec la nouvelle clé
  const doneVerses = new Set();
  for (const ch of chapters) {
    const al = align[String(ch.b)]; if (!al) continue;
    const keys = Object.keys(al).filter((k) => k.startsWith(ch.c + ':')); if (!keys.length) continue;
    const pref = ch.b < 40 ? 'H' : 'G';
    // contrôle : mêmes numéros que dans l’interlinéaire KJV
    const pieces = new Map();
    for (const key of keys) {
      const v = +key.split(':')[1];
      const pcs = parseSpec(al[key]);
      const mine = pcs.items.flatMap((p) => p.nums).sort().join(',');
      const segs = kjv.get(`${ch.b}:${ch.c}:${v}`);
      if (!segs) { issues.push(`${ch.b}:${key} absent de l’interlinéaire KJV`); continue; }
      const ref2 = segs.flatMap((x) => x.nums).sort().join(',');
      if (mine !== ref2) { issues.push(`${ch.b}:${key} : numéros différents de la KJV — verset ignoré`); continue; }
      pieces.set(v, pcs);
    }
    // extraits de dictionnaire nécessaires à ce chapitre
    const idOf = new Map();
    for (const pcs of pieces.values()) for (const p of pcs.items) for (const n of p.nums) if (!idOf.has(n)) idOf.set(n, await extractFor(pref + n));
    const linkFor = (nums, text) => nums.map((n) => {
      const code = pref + n; const id = idOf.get(n); const e = dict.index[code];
      const hot = n === '3068' || n === '3069' || /Jéhovah/.test(text) ? ' style="color:#f1a100;"' : '';
      stats.linked++;
      // le mot hébreu ou grec de l’entrée (lemme) remplace le numéro ; le lien mène toujours à l’entrée du dictionnaire
      return id && e ? `<a class="xt" data-xtid="${id}"${hot} href="jwpub://p/F:${e.meps}/${e.pid}-${e.pid}">${e.lemma || n}</a> ` : n + ' ';
    }).join('');
    const blob = qa(db, 'SELECT Content FROM BibleChapter WHERE BibleChapterId=?', [ch.id])[0][0];
    const res = await decryptContent(blob, nwt.key).then((h) => annotateVerses(h, pieces, linkFor, { rtSmall: true }));
    for (const m of res.issues) issues.push(`${ch.b}:${ch.c} ${m}`);
    const html = res.html;
    stats.verses += res.done.size;
    // DocumentExtract : un lien d’extrait par paragraphe du livre concerné
    const bookDoc = bookDocs[ch.b - 1];
    for (const m of html.matchAll(/<p\b[^>]*\bdata-pid="(\d+)"[^>]*>[\s\S]*?<\/p>/g)) {
      const seen = new Set();
      for (const x of m[0].matchAll(/data-xtid="(\d+)"/g)) if (!seen.has(x[1])) { seen.add(x[1]); insDocExt.run([bookDoc, +x[1], +m[1], +m[1]]); }
    }
    db.run('UPDATE BibleChapter SET Content=? WHERE BibleChapterId=?', [await encryptContent(html, kNew), ch.id]);
    pre.add(ch.id);
    // export dans BibleVerse : le texte de chaque verset reçoit aussi les numéros
    const rows = qa(db, 'SELECT BibleVerseId, Content FROM BibleVerse WHERE BibleVerseId BETWEEN (SELECT FirstVerseId FROM BibleChapter WHERE BibleChapterId=?) AND (SELECT LastVerseId FROM BibleChapter WHERE BibleChapterId=?) AND Content IS NOT NULL', [ch.id, ch.id]);
    for (const [vid, vb] of rows) {
      const vh = await decryptContent(vb, nwt.key);
      const vm = vh.match(/id="v\d+-\d+-(\d+)"/); const pc = vm && res.done.has(+vm[1]) && pieces.get(+vm[1]); if (!pc) continue;
      const r2 = annotateVerses(vh, new Map([[+vm[1], pc]]), linkFor, { rtSmall: false });
      for (const m of r2.issues) issues.push(`BibleVerse ${vid} ${m}`);
      if (!r2.done.size) continue;
      db.run('UPDATE BibleVerse SET Content=? WHERE BibleVerseId=?', [await encryptContent(r2.html, kNew), vid]);
      doneVerses.add(vid);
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

/** Références « livre:chapitre:verset » citées dans les notes ([[b:…|libellé]]). */
export function notesRefs(notes) {
  const refs = new Set();
  for (const t of Object.values(notes)) for (const m of t.matchAll(/\[\[b:(\d+):(\d+):(\d+)(?:-(\d+))?\|/g)) { refs.add(`${m[1]}:${m[2]}:${m[3]}`); if (m[4]) refs.add(`${m[1]}:${m[2]}:${m[4]}`); }
  return refs;
}

/** BibleVerseId de chaque référence, lu dans la Bible d’étude (nwt, lue avec readJwpub). */
export async function resolveVerses(nwt, refs) {
  const out = new Map();
  for (const ref of refs) {
    const [b, c, v] = ref.split(':').map(Number);
    const ch = q(nwt.db, 'SELECT FirstVerseId f, LastVerseId l FROM BibleChapter WHERE BookNumber=? AND ChapterNumber=?', [b, c])[0]; if (!ch) continue;
    for (const [id, blob] of qa(nwt.db, 'SELECT BibleVerseId, Content FROM BibleVerse WHERE BibleVerseId BETWEEN ? AND ? AND Content IS NOT NULL', [ch.f, ch.l])) {
      if ((await decryptContent(blob, nwt.key)).includes(`id="v${b}-${c}-${v}"`)) { out.set(ref, id); break; }
    }
  }
  return out;
}
