// Construit le .jwpub : base SQLite (schéma officiel) + images + manifest.json, le tout zippé comme une publication JW.
import { SCHEMA } from './schema.js';
import { derivePubKey, encryptContent, digestHex } from './crypto.js';
import { processDocument } from './processor.js';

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
const manifestImageType = (n) => (n.includes('_cvr') ? 'c' : n.includes('_sqr-') ? 't' : n.includes('_lsr-') ? 'lsr' : n.includes('_pnr-') ? 'pnr' : null);

function mepsBase(meta) {
  if (meta.mepsDocumentIdBase) return meta.mepsDocumentIdBase;
  let h = 0; for (const ch of `${meta.symbol}_${meta.year}_${meta.issueTagNumber}`) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return 1200000000 + (h % 8000) * 100000;
}

/**
 * @param meta   {title, shortTitle, symbol, year, mepsLanguageIndex, languageSymbol, issueTagNumber, publicationType, categorySymbol, bibleVersion}
 * @param docs   [{title, tocTitle, contextTitle, kind, html, inToc, tocGroup}]
 * @param media  Map<fileName, {bytes:Uint8Array, mime, width, height, categoryType}>
 * @param opts   {SQL, parser, verseMap}
 */
export async function buildJwpub(meta, docs, media, opts) {
  const { SQL, parser = null, verseMap = null } = opts;
  if (!docs.length) throw new Error('La publication ne contient aucun document.');
  if (!/^[A-Za-z0-9-]+$/.test(meta.symbol)) throw new Error(`Symbole invalide « ${meta.symbol} » : lettres, chiffres et tirets uniquement.`);
  const issueTag = Number(meta.issueTagNumber || 0);
  const key = await derivePubKey(meta.mepsLanguageIndex, meta.symbol, meta.year, issueTag);
  const resolveVerse = verseMap ? (b, c, v, c2, v2) => verseMap.resolve(b, c, v, c2, v2) : null;
  const issues = [];
  const processed = docs.map((d) => {
    const r = processDocument(d.html || '', { media, parser, resolveVerse, bibleVersion: meta.bibleVersion || 'NWTR' }, d.title);
    issues.push(...r.issues);
    return r;
  });
  if (parser && !verseMap) issues.push({ doc: '', msg: 'Bible non chargée : les citations sont enregistrées sans identifiants de versets (les liens fonctionnent quand même dans Everary).' });

  const db = new SQL.Database();
  for (const s of SCHEMA) db.run(s);
  const run = (sql, args = []) => { db.run(sql, args); return db.exec('SELECT last_insert_rowid()')[0].values[0][0]; };
  db.run('BEGIN');
  const dbName = `${meta.symbol}_${meta.languageSymbol}.db`;

  run('INSERT INTO android_metadata (locale) VALUES (?)', ['en_US']);
  run(`INSERT INTO Publication (PublicationId, VersionNumber, Type, Title, TitleRich, RootSymbol, RootYear, RootMepsLanguageIndex, ShortTitle, ShortTitleRich, DisplayTitle, DisplayTitleRich, ReferenceTitle, ReferenceTitleRich, UndatedReferenceTitle, UndatedReferenceTitleRich, Symbol, UndatedSymbol, UniqueSymbol, EnglishSymbol, UniqueEnglishSymbol, IssueTagNumber, IssueNumber, Variation, Year, VolumeNumber, MepsLanguageIndex, PublicationType, PublicationCategorySymbol, BibleVersionForCitations, HasPublicationChapterNumbers, HasPublicationSectionNumbers, FirstDatedTextDateOffset, LastDatedTextDateOffset, MepsBuildNumber)
    VALUES (1, 9, 1, ?, NULL, ?, ?, 0, ?, NULL, ?, NULL, ?, NULL, ?, NULL, ?, ?, ?, ?, ?, ?, 0, '', ?, 0, ?, ?, ?, ?, 0, 0, 19691231, 19691231, ?)`,
  [meta.title, meta.symbol, meta.year, meta.shortTitle, `${meta.shortTitle}  (${meta.symbol})`, meta.shortTitle, meta.shortTitle, meta.symbol, meta.symbol, meta.symbol, meta.symbol, meta.symbol, String(issueTag), meta.year, meta.mepsLanguageIndex, meta.publicationType, meta.categorySymbol, meta.bibleVersion || 'NWTR', meta.mepsBuildNumber || 14563]);
  run('INSERT INTO PublicationCategory (PublicationId, Category) VALUES (1, ?)', [meta.categorySymbol]);
  run('INSERT INTO PublicationYear (PublicationId, Year) VALUES (1, ?)', [meta.year]);
  run('INSERT INTO PublicationView (PublicationViewId, Name, Symbol) VALUES (1, ?, ?)', ['JW App Publication', 'jwpub']);
  run('INSERT INTO PublicationViewSchema (SchemaType, DataType) VALUES (0, ?)', ['name']);

  const viewItem = (parent, title, defaultDoc, group) => {
    const id = run('INSERT INTO PublicationViewItem (PublicationViewId, ParentPublicationViewItemId, Title, TitleRich, SchemaType, ChildTemplateSchemaType, DefaultDocumentId) VALUES (1, ?, ?, NULL, 0, ?, ?)', [parent, title, group ? 0 : null, defaultDoc ?? -1]);
    run('INSERT INTO PublicationViewItemField (PublicationViewItemId, Value, ValueRich, Type) VALUES (?, ?, NULL, ?)', [id, title, 'name']);
    if (!group && defaultDoc != null) run('INSERT INTO PublicationViewItemDocument (PublicationViewItemId, DocumentId) VALUES (?, ?)', [id, defaultDoc]);
    return id;
  };

  const base = mepsBase(meta), mm = new Map(), hyper = new Map();
  let lastGroup = null, lastGroupId = null;
  for (let i = 0; i < docs.length; i++) {
    const d = docs[i], p = processed[i];
    const title = d.title || p.title || `Document ${i + 1}`;
    const blob = await encryptContent(p.html, key);

    let firstFn = null, lastFn = null;
    for (const fn of p.footnotes) {
      const id = run('INSERT INTO Footnote (DocumentId, FootnoteIndex, Type, Content, BibleVerseId, ParagraphOrdinal) VALUES (?, ?, 0, ?, NULL, ?)', [i, fn.index, await encryptContent(fn.html, key), fn.pid]);
      firstFn ??= id; lastFn = id;
    }
    let firstBc = null, lastBc = null; const dh = [];
    for (const c of p.citations) {
      let hid = hyper.get(c.link);
      if (hid == null) { hid = run('INSERT INTO Hyperlink (Link, MajorType, KeySymbol, Track, MepsDocumentId, MepsLanguageIndex, IssueTagNumber, Specialty, Edition) VALUES (?, NULL, NULL, NULL, NULL, ?, 0, NULL, NULL)', [c.link, meta.mepsLanguageIndex]); hyper.set(c.link, hid); }
      const bc = run('INSERT INTO BibleCitation (DocumentId, BlockNumber, ElementNumber, FirstBibleVerseId, LastBibleVerseId, BibleVerseId, ParagraphOrdinal, MarginalClassification, SortPosition, HyperlinkId) VALUES (?, ?, ?, ?, ?, NULL, ?, 0, ?, ?)', [i, c.block, c.element, c.first, c.last, c.pid, c.sort, hid]);
      firstBc ??= bc; lastBc = bc; dh.push([i, hid, c.pid, c.pid, c.sort]);
    }
    for (const h of dh) run('INSERT INTO DocumentHyperlink (DocumentId, HyperlinkId, BeginParagraphOrdinal, EndParagraphOrdinal, SortPosition) VALUES (?, ?, ?, ?, ?)', h);

    run(`INSERT INTO Document (DocumentId, PublicationId, MepsDocumentId, MepsLanguageIndex, Class, Type, SectionNumber, ChapterNumber, Title, TitleRich, TocTitle, TocTitleRich, ContextTitle, ContextTitleRich, FeatureTitle, FeatureTitleRich, Subtitle, SubtitleRich, FeatureSubtitle, FeatureSubtitleRich, Content, FirstFootnoteId, LastFootnoteId, FirstBibleCitationId, LastBibleCitationId, ParagraphCount, HasMediaLinks, HasLinks, FirstPageNumber, LastPageNumber, ContentLength, PreferredPresentation, ContentReworkedDate, HasPronunciationGuide)
      VALUES (?, 1, ?, ?, ?, 0, 0, NULL, ?, NULL, ?, NULL, ?, NULL, NULL, NULL, NULL, NULL, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, NULL, 0)`,
    [i, base + i, meta.mepsLanguageIndex, d.kind, title, d.tocTitle || title, d.contextTitle || null, blob, firstFn, lastFn, firstBc, lastBc, p.paragraphs.length, p.media.length ? 1 : 0, (p.citations.length || p.otherLinks.length) ? 1 : 0, utf8.encode(p.html).length, 'text']);
    run('INSERT INTO TextUnit (TextUnitId, Type, Id) VALUES (?, ?, ?)', [i, 'Document', i]);
    run('INSERT INTO DocumentMetadata (DocumentId, MetadataKey, Value, ValueRich) VALUES (?, ?, ?, NULL)', [i, 'MEPS:Title', title]);
    run('INSERT INTO DocumentMetadata (DocumentId, MetadataKey, Value, ValueRich) VALUES (?, ?, ?, NULL)', [i, 'MEPS:PreferredPresentation', 'text']);
    run('INSERT INTO DocumentMetadata (DocumentId, MetadataKey, Value, ValueRich) VALUES (?, ?, ?, NULL)', [i, 'WEB:URLSegment', slug(title) || `doc-${i}`]);
    for (const pp of p.paragraphs) run('INSERT INTO DocumentParagraph (DocumentId, ParagraphIndex, ParagraphNumberLabel, BeginPosition, EndPosition) VALUES (?, ?, NULL, ?, ?)', [i, pp.pid, pp.begin, pp.end]);
    for (const q of p.questions) run('INSERT INTO Question (DocumentId, QuestionIndex, Content, ParagraphOrdinal, TargetParagraphOrdinal, TargetParagraphNumberLabel) VALUES (?, ?, ?, ?, ?, ?)', [i, q.index, await encryptContent(q.html, key), q.pid, q.target, q.label]);
    for (const u of p.media) {
      let id = mm.get(u.fileName);
      const mf = media.get(u.fileName); if (!mf) continue;
      if (id == null) {
        const sz = imageSize(mf.bytes); const svg = mf.mime === 'image/svg+xml';
        id = run(`INSERT INTO Multimedia (LinkMultimediaId, DataType, MajorType, MinorType, Width, Height, MimeType, Label, LabelRich, Caption, CaptionRich, CaptionContent, CreditLine, CreditLineRich, CreditLineContent, CategoryType, FilePath, KeySymbol, Track, MepsDocumentId, MepsLanguageIndex, IssueTagNumber, SuppressZoom, SizeConstraint, Specialty, Edition)
          VALUES (NULL, 0, ?, ?, ?, ?, ?, ?, NULL, ?, NULL, ?, '', NULL, NULL, ?, ?, NULL, NULL, NULL, ?, 0, 0, NULL, NULL, NULL)`,
        [svg ? 3 : 1, svg ? 4 : 1, svg ? null : (mf.width || sz?.width || null), svg ? null : (mf.height || sz?.height || null), mf.mime, u.alt, u.captionText, u.captionHtml ? await encryptContent(u.captionHtml, key) : null, mf.categoryType ?? 8, u.fileName, u.fileName.includes('_univ_') ? null : meta.mepsLanguageIndex]);
        mm.set(u.fileName, id);
      }
      run('INSERT INTO DocumentMultimedia (DocumentId, MultimediaId, BeginParagraphOrdinal, EndParagraphOrdinal) VALUES (?, ?, ?, ?)', [i, id, u.pid, u.pid]);
    }
    if (d.inToc !== false) {
      let parent = -1;
      if (d.tocGroup) { if (d.tocGroup !== lastGroup) { lastGroupId = viewItem(-1, d.tocGroup, null, true); lastGroup = d.tocGroup; } parent = lastGroupId; } else lastGroup = null;
      viewItem(parent, d.tocTitle || title, i, false);
    }
  }
  // couverture / vignettes du catalogue (lignes Multimedia non liées à un document)
  for (const [name, mf] of media) {
    if (mm.has(name) || !manifestImageType(name)) continue;
    const sz = imageSize(mf.bytes);
    run(`INSERT INTO Multimedia (DataType, MajorType, MinorType, Width, Height, MimeType, Label, Caption, CreditLine, CategoryType, FilePath, MepsLanguageIndex, IssueTagNumber, SuppressZoom) VALUES (0, 1, 1, ?, ?, ?, ?, '', '', ?, ?, ?, 0, 0)`,
      [mf.width || sz?.width || null, mf.height || sz?.height || null, mf.mime, meta.title, mf.categoryType ?? 8, name, name.includes('_univ_') ? null : meta.mepsLanguageIndex]);
  }
  db.run('COMMIT');
  const dbBytes = db.export();
  db.close();

  // -- contents (zip, entrées stockées sans compression comme les publications officielles)
  const used = new Set(processed.flatMap((p) => p.media.map((m) => m.fileName)));
  const contents = { [dbName]: [dbBytes, { level: 0 }] };
  for (const [name, mf] of media) if (used.has(name) || manifestImageType(name)) contents[name] = [mf.bytes, { level: 0 }];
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
  const fileName = `${meta.symbol}_${meta.languageSymbol}.jwpub`;
  const sym = meta.symbol, short = meta.shortTitle;
  const manifest = {
    name: fileName, hash: await digestHex('SHA-256', contentsZip), timestamp: ts, version: 1, expandedSize: expanded, contentFormat: 'z-a', htmlValidated: false,
    mepsPlatformVersion: '2.10', mepsBuildNumber: meta.mepsBuildNumber || 14563,
    publication: {
      fileName: dbName, type: 1, title: meta.title, shortTitle: short, displayTitle: `${short}  (${sym})`, referenceTitle: short, undatedReferenceTitle: short,
      titleRich: meta.title, displayTitleRich: `${short}  (${sym})`, referenceTitleRich: short, undatedReferenceTitleRich: short,
      symbol: sym, uniqueEnglishSymbol: sym, uniqueSymbol: sym, undatedSymbol: sym, englishSymbol: sym, language: meta.mepsLanguageIndex,
      hash: await digestHex('SHA-1', dbBytes), timestamp: ts, minPlatformVersion: 1, schemaVersion: 9, year: meta.year, issueId: issueTag, issueNumber: 0, variation: '',
      publicationType: meta.publicationType, rootSymbol: sym, rootYear: meta.year, rootLanguage: 0, images, categories: [meta.categorySymbol], attributes: [], issueAttributes: [],
      issueProperties: { title: '', undatedTitle: '', coverTitle: '', titleRich: '', undatedTitleRich: '', coverTitleRich: '', symbol: '', undatedSymbol: '' },
    },
  };
  const jwpub = fflate.zipSync({
    'manifest.json': [utf8.encode(JSON.stringify(manifest, null, '\t')), { level: 6 }],
    contents: [contentsZip, { level: 0 }],
  });
  return { jwpub, fileName, manifest, issues, dbBytes };
}
