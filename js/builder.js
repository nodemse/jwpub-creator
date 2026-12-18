// Construit le .jwpub : base SQLite (schéma officiel) + images + manifest.json, le tout zippé comme une publication JW.
import { SCHEMA, BIBLE_SCHEMA } from './schema.js';
import { derivePubKey, encryptContent, digestHex } from './crypto.js';
import { processDocument } from './processor.js';
import { buildSearchIndex, writeSearchIndex } from './indexer.js';
import { categoryFor } from './catalog.js';
import { syncTitles } from './project.js';

const utf8 = new TextEncoder();
const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

export function imageSize(b) {
  if (b.length < 24) return null;
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b[0] === 0x89 && b[1] === 0x50) return { width: d.getUint32(16), height: d.getUint32(20) };
  if (b[0] === 0x47 && b[1] === 0x49) return { width: d.getUint16(6, true), height: d.getUint16(8, true) };
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m === 0xff) { i++; continue; }
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
      const len = (b[i + 2] << 8) | b[i + 3];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { height: (b[i + 5] << 8) | b[i + 6], width: (b[i + 7] << 8) | b[i + 8] };
      i += 2 + len;
    }
    return null;
  }
  if (b[0] === 0x52 && b[8] === 0x57) { // WebP
    const f = String.fromCharCode(...b.slice(12, 16));
    if (f === 'VP8X') return { width: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), height: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)) };
    if (f === 'VP8L') { const v = d.getUint32(21, true); return { width: (v & 0x3fff) + 1, height: ((v >> 14) & 0x3fff) + 1 }; }
    if (f === 'VP8 ') return { width: d.getUint16(26, true) & 0x3fff, height: d.getUint16(28, true) & 0x3fff };
  }
  return null;
}
export const mimeFor = (n) => ({ jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' }[n.toLowerCase().split('.').pop()] || 'application/octet-stream');
const manifestImageType = (n) => (n.includes('_cvr') ? 'c' : n.includes('_sqr') ? 't' : n.includes('_lsr') ? 'lsr' : n.includes('_pnr') ? 'pnr' : null);

function mepsBase(meta) {
  if (meta.mepsDocumentIdBase) return meta.mepsDocumentIdBase;
  let h = 0; for (const ch of `${meta.symbol}_${meta.year}_${meta.issueTagNumber}`) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return 1200000000 + (h % 8000) * 100000;
}


const e = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const nz = (v) => (v === '' || v === undefined ? null : v);
const rich = (v) => (v === '' || v == null ? null : `<strong>${String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</strong>`); // forme « riche » comme les publications officielles

/** Lien interne d'un extrait : pub -> p/F:docId/  |  bible -> c/F:docIdLivre/chapitre:verset */
export function extractLink(x, langSymbol) {
  if (x.kind === 'bible') return `c/${langSymbol}:${1001070104 + Number(x.book)}/${x.chapter}:${x.verse}`;
  return `p/${langSymbol}:${x.refDocId}/${x.refBegin ? x.refBegin + (x.refEnd && x.refEnd !== x.refBegin ? '-' + x.refEnd : '') : ''}`;
}

const defaultsMeta = (m) => {
  const sym = m.symbol, short = m.shortTitle || m.title;
  return {
    issueTagNumber: 0, issueNumber: 0, variation: '', volumeNumber: 0, bibleVersion: 'NWTR', mepsBuildNumber: 14563, attributes: [], publicationType: 'Book', categorySymbol: 'bk',
    referenceTitle: short, undatedReferenceTitle: short, displayTitle: `${short}  (${sym})`, undatedSymbol: sym, uniqueSymbol: sym, englishSymbol: sym, uniqueEnglishSymbol: sym,
    hasChapterNumbers: false, hasSectionNumbers: false, ...m,
  };
};

/**
 * @param project {meta, docs, menu?, extracts?}
 *   meta   : propriétés de la publication (voir defaultsMeta)
 *   docs   : [{id, title, tocTitle, contextTitle, featureTitle, subtitle, featureSubtitle, kind, type, sectionNumber, chapterNumber, firstPage, lastPage, mepsDocumentId, html}]
 *   menu   : [{title, children:[{title, docId} | {title, children:[…]}]}]   (onglets > groupes > documents)
 *   extracts : bibliothèque d'extraits {id, kind:'pub'|'bible', …}
 * @param media Map<fileName, {bytes, mime, width, height, categoryType, label, caption, creditLine, suppressZoom, sizeConstraint}>
 * @param opts  {SQL, parser, resolveVerse}
 */
export async function buildJwpub(project, media, opts) {
  const { SQL, parser = null, resolveVerse = null } = opts;
  const meta = defaultsMeta(project.meta); let docs = project.docs; let projMenu = project.menu;
  if (!docs.length) throw new Error('La publication ne contient aucun document.');
  if (!/^[A-Za-z0-9-]+$/.test(meta.symbol)) throw new Error(`Symbole invalide « ${meta.symbol} » : lettres, chiffres et tirets uniquement.`);
  const issueTag = Number(meta.issueTagNumber || 0);
  const key = await derivePubKey(meta.mepsLanguageIndex, meta.symbol, meta.year, issueTag);
  const issues = [];
  // Bible : l'éditeur manipule un document par chapitre, mais le fichier officiel a UN document par livre (Type 2)
  // dont les chapitres sont dans BibleChapter (c'est ce que lit l'application).
  if (meta.publicationType === 'Bible' && docs.some((d) => d.bible)) {
    const books = new Map(), out = [], bookDocOf = new Map();
    for (const d of docs) {
      if (!d.bible) { out.push(d); continue; }
      const n = d.bible.book; let b = books.get(n);
      if (!b) { b = { id: 'bk' + n, title: d.bible.bookName || d.title.replace(/\s+\d+$/, ''), tocTitle: null, kind: '1', type: 2, sectionNumber: n <= 39 ? 1 : 2, chapterNumber: n, mepsDocumentId: 1001070104 + n, html: '', _chapters: [] }; books.set(n, b); out.push(b); }
      b._chapters.push(d); bookDocOf.set(d.id, b);
    }
    const conv = (nodes) => nodes.map((nd) => {
      if (!nd.children) return bookDocOf.has(nd.docId) ? { ...nd, docId: bookDocOf.get(nd.docId).id } : nd;
      if (nd.children.length && nd.children.every((k) => !k.children && bookDocOf.has(k.docId))) return { ...nd, children: undefined, docId: bookDocOf.get(nd.children[0].docId).id };
      return { ...nd, children: conv(nd.children) };
    });
    docs = out; projMenu = conv(project.menu || []);
  }

  // identifiants MEPS des documents (modifiables, sinon séquentiels)
  const base = mepsBase(meta);
  const mepsIds = docs.map((d, i) => (Number(d.mepsDocumentId) > 0 ? Number(d.mepsDocumentId) : base + i));
  if (new Set(mepsIds).size !== mepsIds.length) throw new Error('Deux documents ont le même identifiant MEPS : corrigez-le dans leurs propriétés.');
  const docMeps = new Map(docs.map((d, i) => [d.id, mepsIds[i]]));
  const extractsLib = new Map((project.extracts || []).map((x) => [x.id, { ...x, link: extractLink(x, meta.languageSymbol) }]));

  const counters = { xt: 0 };
  const processed = docs.map((d) => {
    const r = processDocument(d.html || '', { media, parser, resolveVerse, bibleVersion: meta.bibleVersion, docMeps, extractsLib, langSymbol: meta.languageSymbol, counters }, d.title);
    issues.push(...r.issues);
    return r;
  });
  if (parser && !resolveVerse) issues.push({ doc: '', msg: 'Base MEPS non chargée : les citations sont enregistrées sans identifiants de versets.' });

  const db = new SQL.Database();
  for (const s of SCHEMA) db.run(s);
  if (meta.publicationType === 'Bible') for (const s of BIBLE_SCHEMA) db.run(s);
  const run = (sql, args = []) => { db.run(sql, args); return db.exec('SELECT last_insert_rowid()')[0].values[0][0]; };
  db.run('BEGIN');
  const dbName = `${meta.symbol}_${meta.languageSymbol}.db`;
  const cat = categoryFor(meta.publicationType, meta.categorySymbol);
  const pubType = meta.publicationType === 'Bible' ? 5 : meta.publicationType === 'Watchtower' ? 3 : 1;
  const PUB_COLS = 'VersionNumber, Type, Title, TitleRich, RootSymbol, RootYear, RootMepsLanguageIndex, ShortTitle, ShortTitleRich, DisplayTitle, DisplayTitleRich, ReferenceTitle, ReferenceTitleRich, UndatedReferenceTitle, UndatedReferenceTitleRich, Symbol, UndatedSymbol, UniqueSymbol, EnglishSymbol, UniqueEnglishSymbol, IssueTagNumber, IssueNumber, Variation, Year, VolumeNumber, MepsLanguageIndex, PublicationType, PublicationCategorySymbol, BibleVersionForCitations, HasPublicationChapterNumbers, HasPublicationSectionNumbers, FirstDatedTextDateOffset, LastDatedTextDateOffset, MepsBuildNumber';

  run('INSERT INTO android_metadata (locale) VALUES (?)', ['en_US']);
  run(`INSERT INTO Publication (PublicationId, ${PUB_COLS}) VALUES (1, 9, ?, ?, NULL, ?, ?, 0, ?, NULL, ?, NULL, ?, NULL, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  [pubType, meta.title, meta.symbol, meta.year, meta.shortTitle || meta.title, meta.displayTitle, meta.referenceTitle, meta.undatedReferenceTitle,
    meta.symbol, meta.undatedSymbol, meta.uniqueSymbol, meta.englishSymbol, meta.uniqueEnglishSymbol, String(issueTag), meta.issueNumber, meta.variation, meta.year, meta.volumeNumber,
    meta.mepsLanguageIndex, meta.publicationType, meta.categorySymbol, meta.bibleVersion, meta.hasChapterNumbers ? 1 : 0, meta.hasSectionNumbers ? 1 : 0, meta.firstDatedTextDateOffset ?? null, meta.lastDatedTextDateOffset ?? null, meta.mepsBuildNumber]);
  run('INSERT INTO PublicationCategory (PublicationId, Category) VALUES (1, ?)', [meta.categorySymbol]);
  for (const a of meta.attributes || []) { run('INSERT INTO PublicationAttribute (PublicationId, Attribute) VALUES (1, ?)', [a]); run('INSERT INTO PublicationIssueAttribute (PublicationId, Attribute) VALUES (1, ?)', [a]); }
  run('INSERT INTO PublicationYear (PublicationId, Year) VALUES (1, ?)', [meta.year]);
  const ip = meta.issueProperties;
  if (ip && (ip.title || ip.coverTitle || ip.undatedTitle)) run('INSERT INTO PublicationIssueProperty (PublicationId, Title, TitleRich, UndatedTitle, UndatedTitleRich, CoverTitle, CoverTitleRich, Symbol, UndatedSymbol) VALUES (1, ?, NULL, ?, NULL, ?, NULL, ?, ?)', [ip.title || '', ip.undatedTitle || '', ip.coverTitle || '', ip.symbol || '', ip.undatedSymbol || '']);

  // ---------------------------------------------------------------------------------------------------- documents
  const mm = new Map(), refPubs = new Map();
  const refPubId = (x) => {
    const k = `${x.refSymbol}|${x.refYear}|${x.refLang}`;
    if (refPubs.has(k)) return refPubs.get(k);
    const sym = x.refSymbol || 'ref', t = x.refTitle || sym, sh = x.refShortTitle || t;
    const id = run(`INSERT INTO RefPublication (${PUB_COLS}) VALUES (9, ?, ?, NULL, ?, ?, 0, ?, NULL, ?, NULL, ?, NULL, ?, NULL, ?, ?, ?, ?, ?, '0', 0, '', ?, 0, ?, ?, ?, ?, 1, 0, NULL, NULL, ?)`,
      [x.kind === 'bible' ? 5 : (x.refType || 1), t, sym, x.refYear || meta.year, sh, `${sh}  (${sym})`, sh, sh, sym, sym, sym, sym, sym, x.refYear || meta.year, x.refLang ?? meta.mepsLanguageIndex, x.refPublicationType || (x.kind === 'bible' ? 'Bible' : 'Book'), x.refCategory || (x.kind === 'bible' ? 'bi' : 'bk'), meta.bibleVersion, meta.mepsBuildNumber]);
    refPubs.set(k, id); return id;
  };
  const docItems = []; // pour le menu
  for (let i = 0; i < docs.length; i++) {
    const d = docs[i], p = processed[i];
    syncTitles(d, d.html);
    const title = d.title || p.title || `Document ${i + 1}`;
    const blob = d.type === 2 ? null : await encryptContent(p.html, key);

    let firstFn = null, lastFn = null;
    for (const fn of p.footnotes) {
      const id = run('INSERT INTO Footnote (DocumentId, FootnoteIndex, Type, Content, BibleVerseId, ParagraphOrdinal) VALUES (?, ?, 0, ?, NULL, ?)', [i, fn.index, await encryptContent(fn.html, key), fn.pid]);
      firstFn ??= id; lastFn = id;
    }
    // un Hyperlink par lien, dans l'ordre du document ; puis les tables spécialisées
    let firstBc = null, lastBc = null;
    for (const l of p.links) {
      if (l.type === 'video') continue;
      const hid = run('INSERT INTO Hyperlink (Link, MajorType, KeySymbol, Track, MepsDocumentId, MepsLanguageIndex, IssueTagNumber, Specialty, Edition) VALUES (?, NULL, NULL, NULL, NULL, ?, 0, NULL, NULL)', [l.href, meta.mepsLanguageIndex]);
      run('INSERT INTO DocumentHyperlink (DocumentId, HyperlinkId, BeginParagraphOrdinal, EndParagraphOrdinal, SortPosition) VALUES (?, ?, ?, ?, ?)', [i, hid, l.pid, l.pid, l.sort]);
      if (l.type === 'b') {
        const c = p.citations.find((x) => x.link === l.href && x.pid === l.pid && x.sort === l.sort);
        const bc = run('INSERT INTO BibleCitation (DocumentId, BlockNumber, ElementNumber, FirstBibleVerseId, LastBibleVerseId, BibleVerseId, ParagraphOrdinal, MarginalClassification, SortPosition, HyperlinkId) VALUES (?, ?, ?, ?, ?, NULL, ?, 0, ?, ?)', [i, c.block, c.element, c.first, c.last, c.pid, c.sort, hid]);
        firstBc ??= bc; lastBc = bc;
      } else if (l.type === 'xt') {
        const x = l.entry;
        const ex = run('INSERT INTO Extract (Link, Caption, CaptionRich, Content, RefPublicationId, RefMepsDocumentId, RefMepsDocumentClass, RefBeginParagraphOrdinal, RefEndParagraphOrdinal) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?)',
          [x.link, `<span class="eloc">${e(x.location || '')}</span> <span class="etitle">${e(x.title || '')}</span>`, await encryptContent(x.contentHtml || '', key), refPubId(x),
            x.kind === 'bible' ? 1001070104 + Number(x.book) : Number(x.refDocId) || null, x.kind === 'bible' ? 1 : (Number(x.refClass) || null), x.kind === 'bible' ? Number(x.chapter) : nz(x.refBegin ?? null), x.kind === 'bible' ? Number(x.chapter) : nz(x.refEnd ?? null)]);
        if (ex !== l.xtid) issues.push({ doc: title, msg: `Numérotation des extraits décalée (${ex} ≠ ${l.xtid}).`, error: true });
        run('INSERT INTO DocumentExtract (DocumentId, ExtractId, BeginParagraphOrdinal, EndParagraphOrdinal, SortPosition, HyperlinkId) VALUES (?, ?, ?, ?, ?, ?)', [i, ex, l.pid, l.pid, l.sort, hid]);
      } else if (l.type === 'it') {
        const target = docs[mepsIds.indexOf(l.mepsDocId)];
        const cap = `<span class="eloc">${e(meta.shortTitle || meta.title)}</span> <span class="etitle">${e(target ? (target.title || '') : l.text)}</span>`;
        const il = run('INSERT INTO InternalLink (Link, Caption, CaptionRich, MepsDocumentId, BeginParagraphOrdinal, EndParagraphOrdinal) VALUES (?, ?, ?, ?, ?, ?)', [l.href.replace('jwpub://', ''), cap, '', l.mepsDocId, l.begin, l.end]);
        run('INSERT INTO DocumentInternalLink (DocumentId, InternalLinkId, BeginParagraphOrdinal, EndParagraphOrdinal, SortPosition, HyperlinkId) VALUES (?, ?, ?, ?, ?, ?)', [i, il, l.pid, l.pid, l.sort, hid]);
      }
    }

    run(`INSERT INTO Document (DocumentId, PublicationId, MepsDocumentId, MepsLanguageIndex, Class, Type, SectionNumber, ChapterNumber, Title, TitleRich, TocTitle, TocTitleRich, ContextTitle, ContextTitleRich, FeatureTitle, FeatureTitleRich, Subtitle, SubtitleRich, FeatureSubtitle, FeatureSubtitleRich, Content, FirstFootnoteId, LastFootnoteId, FirstBibleCitationId, LastBibleCitationId, ParagraphCount, HasMediaLinks, HasLinks, FirstPageNumber, LastPageNumber, ContentLength, PreferredPresentation, ContentReworkedDate, HasPronunciationGuide)
      VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?, NULL, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 0)`,
    [i, mepsIds[i], meta.mepsLanguageIndex, d.kind, Number(d.type) || 0, d.sectionNumber ?? 0, nz(d.chapterNumber ?? null), title, d.tocTitle || title, nz(d.contextTitle), rich(d.contextTitle), nz(d.featureTitle), rich(d.featureTitle), nz(d.subtitle), rich(d.subtitle), nz(d.featureSubtitle), rich(d.featureSubtitle),
      blob, firstFn, lastFn, firstBc, lastBc, p.paragraphs.length, (p.media.length || p.links.some((l) => l.type === 'video')) ? 1 : 0, p.links.length ? 1 : 0, nz(d.firstPage ?? null), nz(d.lastPage ?? null), utf8.encode(p.html).length, d.preferredPresentation || 'text']);
    run('INSERT INTO TextUnit (TextUnitId, Type, Id) VALUES (?, ?, ?)', [i, 'Document', i]);
    run('INSERT INTO DocumentMetadata (DocumentId, MetadataKey, Value, ValueRich) VALUES (?, ?, ?, NULL)', [i, 'MEPS:Title', title]);
    run('INSERT INTO DocumentMetadata (DocumentId, MetadataKey, Value, ValueRich) VALUES (?, ?, ?, NULL)', [i, 'MEPS:PreferredPresentation', d.preferredPresentation || 'text']);
    run('INSERT INTO DocumentMetadata (DocumentId, MetadataKey, Value, ValueRich) VALUES (?, ?, ?, NULL)', [i, 'WEB:URLSegment', slug(title) || `doc-${i}`]);
    for (const pp of p.paragraphs) run('INSERT INTO DocumentParagraph (DocumentId, ParagraphIndex, ParagraphNumberLabel, BeginPosition, EndPosition) VALUES (?, ?, NULL, ?, ?)', [i, pp.pid, pp.begin, pp.end]);
    for (const q of p.questions) run('INSERT INTO Question (DocumentId, QuestionIndex, Content, ParagraphOrdinal, TargetParagraphOrdinal, TargetParagraphNumberLabel) VALUES (?, ?, ?, ?, ?, ?)', [i, q.index, await encryptContent(q.html, key), q.pid, q.target, q.label]);

    // images
    for (const u of p.media) {
      const mf = media.get(u.fileName); if (!mf) continue;
      let id = mm.get(u.fileName);
      if (id == null) {
        const sz = imageSize(mf.bytes); const svg = mf.mime === 'image/svg+xml';
        const capText = mf.caption ?? u.captionText;
        id = run(`INSERT INTO Multimedia (LinkMultimediaId, DataType, MajorType, MinorType, Width, Height, MimeType, Label, LabelRich, Caption, CaptionRich, CaptionContent, CreditLine, CreditLineRich, CreditLineContent, CategoryType, FilePath, KeySymbol, Track, MepsDocumentId, MepsLanguageIndex, IssueTagNumber, SuppressZoom, SizeConstraint, Specialty, Edition)
          VALUES (NULL, 0, ?, ?, ?, ?, ?, ?, NULL, ?, NULL, ?, ?, NULL, NULL, ?, ?, NULL, NULL, NULL, ?, 0, ?, ?, NULL, NULL)`,
        [svg ? 3 : 1, svg ? 4 : 1, svg ? null : (mf.width || sz?.width || null), svg ? null : (mf.height || sz?.height || null), mf.mime, mf.label ?? u.alt, capText,
          u.captionHtml ? await encryptContent(u.captionHtml, key) : null, mf.creditLine ?? '', mf.categoryType ?? 8, u.fileName, u.fileName.includes('_univ_') ? null : meta.mepsLanguageIndex, mf.suppressZoom ? 1 : 0, nz(mf.sizeConstraint)]);
        mm.set(u.fileName, id);
      }
      run('INSERT INTO DocumentMultimedia (DocumentId, MultimediaId, BeginParagraphOrdinal, EndParagraphOrdinal) VALUES (?, ?, ?, ?)', [i, id, u.pid, u.pid]);
    }
    // liens vidéo / audio
    for (const l of p.links.filter((x) => x.type === 'video')) {
      const id = run(`INSERT INTO Multimedia (LinkMultimediaId, DataType, MajorType, MinorType, Width, Height, MimeType, Label, LabelRich, Caption, CaptionRich, CaptionContent, CreditLine, CreditLineRich, CreditLineContent, CategoryType, FilePath, KeySymbol, Track, MepsDocumentId, MepsLanguageIndex, IssueTagNumber, SuppressZoom, SizeConstraint, Specialty, Edition)
        VALUES (NULL, 3, 2, 3, NULL, NULL, NULL, ?, NULL, '', NULL, NULL, '', NULL, NULL, -1, NULL, ?, ?, ?, ?, ?, 0, NULL, NULL, NULL)`,
      [l.text, l.pub, l.track, l.docid, meta.mepsLanguageIndex, l.issue || 0]);
      run('INSERT INTO DocumentMultimedia (DocumentId, MultimediaId, BeginParagraphOrdinal, EndParagraphOrdinal) VALUES (?, ?, ?, ?)', [i, id, l.pid, l.pid]);
    }
    docItems.push({ doc: d, index: i, title });
  }

  // ---------------------------------------------------------------------------------------------------- Bible (BibleBook / BibleChapter / BibleVerse)
  if (meta.publicationType === 'Bible') {
    if (!resolveVerse) issues.push({ doc: '', msg: 'Base MEPS non chargée : les tables Bible ne peuvent pas être générées.', error: true });
    else {
      run('INSERT INTO BiblePublication (BiblePublicationId, BibleVersion) VALUES (1, ?)', [meta.bibleVersion || 'NWTR']);
      const dp = new DOMParser(); const enc = new TextEncoder();
      const bookDocs = docItems.filter((di) => di.doc._chapters).sort((x, y) => x.doc.chapterNumber - y.doc.chapterNumber);
      for (const bi of bookDocs) {
        const n = bi.doc.chapterNumber; let bFirst = null, bLast = null;
        for (const ch of bi.doc._chapters.sort((x, y) => x.bible.chapter - y.bible.chapter)) {
          const chapter = ch.bible.chapter;
          const r = processDocument(ch.html || '', { media, parser, resolveVerse, bibleVersion: meta.bibleVersion, docMeps, extractsLib, langSymbol: meta.languageSymbol, counters }, ch.title); issues.push(...r.issues);
          const dom = dp.parseFromString(`<body>${r.html}</body>`, 'text/html'); const verses = new Map();
          for (const sp of dom.querySelectorAll('span.v')) {
            const m = /^v(\d+)-(\d+)-(\d+)/.exec(sp.id); if (!m) continue; const v = +m[3];
            const c = sp.cloneNode(true); c.querySelectorAll('.vl,.cl,.fn,.m,.tt').forEach((x) => x.remove());
            const par = sp.closest('[data-pid]'); const pid = par ? +par.getAttribute('data-pid') : null;
            const cur = verses.get(v) || { text: '', b: pid, e: pid }; cur.text += c.textContent.replace(/\u200b/g, '').replace(/\s+/g, ' ').trim() + ' '; cur.e = pid ?? cur.e; verses.set(v, cur);
          }
          let first = null, last = null, bp = null, ep = null;
          for (const [v, o] of [...verses].sort((x, y) => x[0] - y[0])) {
            const rv = resolveVerse(n, chapter, v, chapter, v); if (!rv) { issues.push({ doc: ch.title, msg: `Verset ${chapter}:${v} inconnu de la base MEPS.` }); continue; }
            const id = rv.first; first ??= id; last = id; if (o.b != null) { bp = bp == null ? o.b : Math.min(bp, o.b); ep = ep == null ? o.e : Math.max(ep, o.e); }
            const label = v === 1 ? `<span class="cl">${chapter}</span>` : `<span class="vl">${v}</span>`;
            run('INSERT OR REPLACE INTO BibleVerse (BibleVerseId, Label, Content, AdjustmentInfo, BeginParagraphOrdinal, EndParagraphOrdinal) VALUES (?, ?, ?, NULL, ?, ?)',
              [id, label, await encryptContent(`<span id="v${n}-${chapter}-${v}" class="v">${e(o.text.trim())}</span>`, key), o.b, o.e]);
          }
          const header = dom.querySelector('header'); const bodyEl = dom.querySelector('.bodyTxt') || dom.body; const bodyHtml = bodyEl.innerHTML.trim();
          const cid = run('INSERT INTO BibleChapter (BookNumber, ChapterNumber, Content, PreContent, PostContent, FirstVerseId, LastVerseId, FirstFootnoteId, LastFootnoteId, FirstBibleCitationId, LastBibleCitationId, FirstParagraphOrdinal, LastParagraphOrdinal) VALUES (?, ?, ?, ?, NULL, ?, ?, NULL, NULL, NULL, NULL, ?, ?)',
            [n, chapter, await encryptContent(bodyHtml, key), header ? await encryptContent(header.outerHTML, key) : null, first, last, bp, ep]);
          // positions (octets) de chaque paragraphe dans le contenu du chapitre
          const re = /<(p|h[1-6])\b[^>]*\bdata-pid="(\d+)"[^>]*>[\s\S]*?<\/\1>/g; let mm2;
          while ((mm2 = re.exec(bodyHtml))) { const begin = enc.encode(bodyHtml.slice(0, mm2.index)).length; run('INSERT INTO BibleChapterParagraph (BibleChapterId, ParagraphIndex, BeginPosition, EndPosition) VALUES (?, ?, ?, ?)', [cid, +mm2[2], begin, begin + enc.encode(mm2[0]).length]); }
          if (first != null) { bFirst = bFirst == null ? first : Math.min(bFirst, first); bLast = bLast == null ? last : Math.max(bLast, last); }
        }
        run('INSERT INTO BibleBook (BibleBookId, BookDocumentId, IntroDocumentId, OverviewDocumentId, OutlineDocumentId, Profile, BookDisplayTitle, BookDisplayTitleRich, ChapterDisplayTitle, ChapterDisplayTitleRich, PublicationId, FirstVerseId, LastVerseId, HasCommentary) VALUES (?, ?, NULL, NULL, NULL, ?, ?, NULL, ?, NULL, 1, ?, ?, 0)',
          [n, bi.index, await encryptContent('<p></p>', key), bi.doc.title, bi.doc.title, bFirst, bLast]);
      }
      if (!bookDocs.length) issues.push({ doc: '', msg: 'Aucun livre biblique : utilisez l’onglet « Structure » pour créer les livres et chapitres.' });
    }
  }

  // ---------------------------------------------------------------------------------------------------- menu
  run('INSERT INTO PublicationView (PublicationViewId, Name, Symbol) VALUES (1, ?, ?)', ['JW App Publication', 'jwpub']);
  run('INSERT INTO PublicationViewSchema (SchemaType, DataType) VALUES (0, ?)', ['name']);
  const viewItem = (parent, title, defaultDoc, group) => {
    const id = run('INSERT INTO PublicationViewItem (PublicationViewId, ParentPublicationViewItemId, Title, TitleRich, SchemaType, ChildTemplateSchemaType, DefaultDocumentId) VALUES (1, ?, ?, NULL, 0, ?, ?)', [parent, title, group ? 0 : null, defaultDoc ?? -1]);
    run('INSERT INTO PublicationViewItemField (PublicationViewItemId, Value, ValueRich, Type) VALUES (?, ?, NULL, ?)', [id, title, 'name']);
    if (!group && defaultDoc != null && defaultDoc >= 0) run('INSERT INTO PublicationViewItemDocument (PublicationViewItemId, DocumentId) VALUES (?, ?)', [id, defaultDoc]);
    return id;
  };
  const menu = projMenu && projMenu.length ? projMenu : legacyMenu(docs, meta);
  const idxById = new Map(docs.map((d, i) => [d.id, i]));
  const walk = (nodes, parent) => {
    for (const n of nodes) {
      if (n.children) { const gid = viewItem(parent, n.title || '', null, true); walk(n.children, gid); }
      else { const di = idxById.get(n.docId); if (di == null) { issues.push({ doc: '', msg: `Le menu contient une entrée « ${n.title} » dont le document n'existe plus : ignorée.` }); continue; } viewItem(parent, n.title || docItems[di].title, di, false); }
    }
  };
  walk(menu, -1);

  // couverture / vignettes (lignes Multimedia rattachées au document dont l'identifiant MEPS commence le nom du fichier, comme l'officiel)
  for (const [name, mf] of media) {
    if (mm.has(name) || !manifestImageType(name)) continue;
    if (/-\d+x\d+\.[a-z]+$/i.test(name)) continue; // variantes de taille (-120x120…) : fichiers seulement
    const sz = imageSize(mf.bytes); const cat = name.includes('_cvr') ? 15 : name.includes('_sqr') ? 9 : (mf.categoryType ?? 8);
    const id = run(`INSERT INTO Multimedia (DataType, MajorType, MinorType, Width, Height, MimeType, Label, Caption, CreditLine, CategoryType, FilePath, MepsLanguageIndex, IssueTagNumber, SuppressZoom) VALUES (0, 1, 1, ?, ?, ?, ?, '', '', ?, ?, ?, 0, 0)`,
      [mf.width || sz?.width || null, mf.height || sz?.height || null, mf.mime, mf.label || meta.title, cat, name, name.includes('_univ_') ? null : meta.mepsLanguageIndex]);
    const lead = /^(\d+)_/.exec(name); const di = lead ? mepsIds.indexOf(+lead[1]) : -1;
    if (di >= 0) run('INSERT INTO DocumentMultimedia (DocumentId, MultimediaId, BeginParagraphOrdinal, EndParagraphOrdinal) VALUES (?, ?, ?, ?)', [di, id, cat === 15 ? 1 : null, cat === 15 ? 1 : null]);
  }

  // vignettes carrées des documents (image du menu) : Multimedia de catégorie 9 « {MepsDocumentId}_univ_sqr.jpg » rattachée au document, comme l'officiel
  const extraFiles = {};
  docs.forEach((d, di) => {
    const mf = d.thumb && media.get(d.thumb); if (!mf) return;
    const fname = `${mepsIds[di]}_univ_sqr.jpg`; const sz = imageSize(mf.bytes);
    const id = run(`INSERT INTO Multimedia (DataType, MajorType, MinorType, Width, Height, MimeType, Label, Caption, CreditLine, CategoryType, FilePath, MepsLanguageIndex, IssueTagNumber, SuppressZoom) VALUES (0, 1, 1, ?, ?, ?, ?, '', '', 9, ?, NULL, 0, 0)`,
      [mf.width || sz?.width || null, mf.height || sz?.height || null, mf.mime, mf.label || d.title || meta.title, fname]);
    run('INSERT INTO DocumentMultimedia (DocumentId, MultimediaId, BeginParagraphOrdinal, EndParagraphOrdinal) VALUES (?, ?, NULL, NULL)', [di, id]);
    extraFiles[fname] = mf.bytes;
  });

  // ---------------------------------------------------------------------------------------------------- index de recherche
  const sIndex = buildSearchIndex(processed.map((p, i) => ({ textUnitId: i, paras: p.searchParas })));
  writeSearchIndex(run, sIndex);

  db.run('COMMIT');
  const dbBytes = db.export();
  db.close();

  // -- contents (zip, entrées stockées sans compression comme les publications officielles)
  const used = new Set(processed.flatMap((p) => p.media.map((m) => m.fileName)));
  const contents = { [dbName]: [dbBytes, { level: 0 }] };
  for (const [name, mf] of media) if (used.has(name) || manifestImageType(name)) contents[name] = [mf.bytes, { level: 0 }];
  for (const [name, bytes] of Object.entries(extraFiles)) contents[name] = [bytes, { level: 0 }];
  const contentsZip = fflate.zipSync(contents);
  const expanded = Object.values(contents).reduce((s, [b]) => s + b.length, 0);

  const ts = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const images = [];
  for (const [name, mf] of media) {
    const t = manifestImageType(name); if (!t) continue;
    const sz = imageSize(mf.bytes);
    const w = mf.width || sz?.width || 0, h = mf.height || sz?.height || 0;
    images.push({ signature: `${await digestHex('SHA-1', mf.bytes)}:${w}:${h}`, fileName: name, type: t, attribute: 'r', width: w, height: h });
  }
  const fileName = `${meta.fileSymbol || meta.symbol}_${meta.languageSymbol}${issueTag ? '_' + issueTag : ''}.jwpub`.replace(/_(\d{4})(\d{2})\d{2}\.jwpub$/, '_$1$2.jwpub');
  const sym = meta.symbol, short = meta.shortTitle || meta.title;
  const manifest = {
    name: fileName, hash: await digestHex('SHA-256', contentsZip), timestamp: ts, version: 1, expandedSize: expanded, contentFormat: 'z-a', htmlValidated: false,
    mepsPlatformVersion: 2.1, mepsBuildNumber: meta.mepsBuildNumber,
    publication: {
      fileName: dbName, type: pubType, title: meta.title, shortTitle: short, displayTitle: meta.displayTitle, referenceTitle: meta.referenceTitle, undatedReferenceTitle: meta.undatedReferenceTitle,
      titleRich: meta.title, displayTitleRich: meta.displayTitle, referenceTitleRich: meta.referenceTitle, undatedReferenceTitleRich: meta.undatedReferenceTitle,
      symbol: sym, uniqueEnglishSymbol: meta.uniqueEnglishSymbol, uniqueSymbol: meta.uniqueSymbol, undatedSymbol: meta.undatedSymbol, englishSymbol: meta.englishSymbol, language: meta.mepsLanguageIndex,
      hash: await digestHex('SHA-1', dbBytes), timestamp: ts, minPlatformVersion: 1, schemaVersion: 9, year: meta.year, issueId: issueTag, issueNumber: meta.issueNumber, variation: meta.variation,
      publicationType: meta.publicationType, rootSymbol: sym, rootYear: meta.year, rootLanguage: 0, images, categories: [meta.categorySymbol], attributes: [...(meta.attributes || [])], issueAttributes: [...(meta.attributes || [])],
      issueProperties: { title: ip?.title || '', undatedTitle: ip?.undatedTitle || '', coverTitle: ip?.coverTitle || '', titleRich: ip?.title || '', undatedTitleRich: ip?.undatedTitle || '', coverTitleRich: ip?.coverTitle || '', symbol: ip?.symbol || '', undatedSymbol: ip?.undatedSymbol || '' },
    },
  };
  const jwpub = fflate.zipSync({
    'manifest.json': [utf8.encode(JSON.stringify(manifest, null, '\t')), { level: 6 }],
    contents: [contentsZip, { level: 0 }],
  });
  return { jwpub, fileName, manifest, issues, dbBytes, stats: { words: sIndex.words.length, extracts: counters.xt } };
}

/** Menu déduit des anciennes propriétés (inToc / tocGroup) quand le projet n'a pas de menu explicite. */
export function legacyMenu(docs, meta) {
  const root = { id: 'tab0', title: meta.title, children: [] };
  let lastGroup = null, group = null;
  for (const d of docs) {
    if (d.inToc === false) continue;
    const item = { id: 'm' + d.id, title: d.tocTitle || d.title, docId: d.id };
    if (d.tocGroup) { if (d.tocGroup !== lastGroup) { group = { id: 'g' + d.id, title: d.tocGroup, children: [] }; root.children.push(group); lastGroup = d.tocGroup; } group.children.push(item); } else { lastGroup = null; root.children.push(item); }
  }
  return [root];
}
