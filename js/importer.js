// Ouvre un .jwpub existant pour le modifier (ou ouvre une sauvegarde de projet .zip).
import { derivePubKey, decryptContent } from './crypto.js';
import { mimeFor, imageSize } from './builder.js';

const utf8 = new TextDecoder();

const rowsOf = (db, sql) => { const r = db.exec(sql)[0]; return r ? r.values : []; };
const objs = (db, sql) => { const r = db.exec(sql)[0]; return r ? r.values.map((v) => Object.fromEntries(r.columns.map((c, i) => [c, v[i]]))) : []; };
const uid = () => crypto.randomUUID();
/** Les .jwpub ne contiennent pas tous les mêmes tables/colonnes (anciennes publications, autres versions du schéma) : on lit ce qui existe. */
const safe = (fn, dflt) => { try { return fn(); } catch { return dflt; } };
const colsOf = (db, table) => safe(() => rowsOf(db, `PRAGMA table_info(${table})`).map((r) => r[1]), []);


/** Ouvre un .jwpub : renvoie un projet complet {meta, docs, menu, extracts, media} que l'on peut modifier puis régénérer. */
export async function importJwpub(file, SQL, meps = null) {
  const buf = new Uint8Array(await file.arrayBuffer());
  const top = fflate.unzipSync(buf);
  if (!top['manifest.json'] || !top['contents']) throw new Error('Ce fichier n’est pas une publication .jwpub (manifest.json ou contents manquant).');
  const manifest = JSON.parse(utf8.decode(top['manifest.json']));
  const inner = fflate.unzipSync(top['contents']);
  const dbName = Object.keys(inner).find((n) => n.endsWith('.db'));
  if (!dbName) throw new Error('Aucune base de données dans cette publication.');
  const db = new SQL.Database(inner[dbName]);
  try {
    const P = objs(db, 'SELECT * FROM Publication')[0];
    const mp = manifest.publication || {};
    const langSym = meps?.language(P.MepsLanguageIndex)?.symbol || (manifest.name || '').replace(/\.jwpub$/i, '').split('_')[1] || 'F';
    const attrs = safe(() => rowsOf(db, 'SELECT Attribute FROM PublicationAttribute').map((r) => r[0]), []);
    const ipr = safe(() => objs(db, 'SELECT * FROM PublicationIssueProperty')[0], undefined);
    const meta = {
      title: P.Title, shortTitle: P.ShortTitle || P.Title, displayTitle: P.DisplayTitle, referenceTitle: P.ReferenceTitle, undatedReferenceTitle: P.UndatedReferenceTitle,
      symbol: P.Symbol, undatedSymbol: P.UndatedSymbol, uniqueSymbol: P.UniqueSymbol, englishSymbol: P.EnglishSymbol, uniqueEnglishSymbol: P.UniqueEnglishSymbol,
      year: P.Year, mepsLanguageIndex: P.MepsLanguageIndex, languageSymbol: langSym, issueTagNumber: Number(P.IssueTagNumber) || 0, issueNumber: P.IssueNumber || 0, variation: P.Variation || '', volumeNumber: P.VolumeNumber || 0,
      publicationType: P.PublicationType || 'Book', categorySymbol: P.PublicationCategorySymbol || 'bk', attributes: attrs, bibleVersion: P.BibleVersionForCitations || 'NWTR', mepsBuildNumber: P.MepsBuildNumber || 14563,
      hasChapterNumbers: !!P.HasPublicationChapterNumbers, hasSectionNumbers: !!P.HasPublicationSectionNumbers,
      issueProperties: ipr ? { title: ipr.Title, undatedTitle: ipr.UndatedTitle, coverTitle: ipr.CoverTitle, symbol: ipr.Symbol, undatedSymbol: ipr.UndatedSymbol } : null,
    };
    const key = await derivePubKey(meta.mepsLanguageIndex, meta.symbol, meta.year, meta.issueTagNumber);

    // documents
    const dr = objs(db, 'SELECT * FROM Document ORDER BY DocumentId');
    const docs = []; const idByDocumentId = new Map(), idByMeps = new Map();
    for (const r of dr) {
      const d = { id: uid(), title: r.Title || '', tocTitle: r.TocTitle && r.TocTitle !== r.Title ? r.TocTitle : null, contextTitle: r.ContextTitle, featureTitle: r.FeatureTitle, subtitle: r.Subtitle, featureSubtitle: r.FeatureSubtitle,
        kind: String(r.Class), type: r.Type || 0, sectionNumber: r.SectionNumber ?? 0, chapterNumber: r.ChapterNumber, firstPage: r.FirstPageNumber, lastPage: r.LastPageNumber, mepsDocumentId: r.MepsDocumentId,
        preferredPresentation: r.PreferredPresentation, html: r.Content ? await decryptContent(r.Content, key) : '' };
      docs.push(d); idByDocumentId.set(r.DocumentId, d.id); idByMeps.set(r.MepsDocumentId, d.id);
    }

    // extraits : bibliothèque + lien data-jw-xt sur chaque ancre
    const extracts = []; const xtById = new Map();
    const refCols = colsOf(db, 'RefPublication');
    const refSel = [['Symbol', 'RSym'], ['Year', 'RYear'], ['MepsLanguageIndex', 'RLang'], ['Title', 'RTitle'], ['ShortTitle', 'RShort'], ['Type', 'RType'], ['PublicationType', 'RPType'], ['PublicationCategorySymbol', 'RCat']]
      .map(([c, a]) => (refCols.includes(c) ? `p.${c} AS ${a}` : `NULL AS ${a}`)).join(', ');
    const extractRows = safe(() => objs(db, `SELECT e.*, ${refSel} FROM Extract e LEFT JOIN RefPublication p ON p.RefPublicationId = e.RefPublicationId ORDER BY e.ExtractId`), []);
    for (const x of extractRows) {
      const cap = x.Caption || '';
      const loc = /class="eloc">(.*?)<\/span>/s.exec(cap)?.[1] || '', tit = /class="etitle">(.*?)<\/span>/s.exec(cap)?.[1] || '';
      const bible = (x.Link || '').startsWith('c/');
      const bm = bible ? /^c\/[^:/]+:(\d+)\/(\d+):(\d+)/.exec(x.Link) : null;
      const e = { id: uid(), kind: bible ? 'bible' : 'pub', location: loc.replace(/<[^>]+>/g, ''), title: tit.replace(/<[^>]+>/g, ''), contentHtml: x.Content ? await decryptContent(x.Content, key) : '',
        refSymbol: x.RSym, refYear: x.RYear, refLang: x.RLang, refTitle: x.RTitle, refShortTitle: x.RShort, refType: x.RType, refPublicationType: x.RPType, refCategory: x.RCat,
        refDocId: x.RefMepsDocumentId, refClass: x.RefMepsDocumentClass, refBegin: bible ? null : x.RefBeginParagraphOrdinal, refEnd: bible ? null : x.RefEndParagraphOrdinal };
      if (bm) { e.book = +bm[1] - 1001070104; e.chapter = +bm[2]; e.verse = +bm[3]; }
      extracts.push(e); xtById.set(x.ExtractId, e.id);
    }
    // liens dans les documents : extraits -> bibliothèque ; liens internes -> document de la publication
    for (const d of docs) {
      if (!d.html.includes('class="xt"') && !d.html.includes('class="it"')) continue;
      d.html = d.html.replace(/<a ([^>]*)>/g, (m, attrs) => {
        let a = attrs;
        const xt = /class="xt"/.test(a) && /data-xtid="(\d+)"/.exec(a);
        if (xt && xtById.has(+xt[1])) return `<a ${a.replace(/ ?data-xtid="\d+"/, '')} data-jw-xt="${xtById.get(+xt[1])}">`;
        const it = /class="it"/.test(a) && /href="jwpub:\/\/p\/[^:/]+:(\d+)(?:\/([\d-]*))?"/.exec(a);
        if (it && idByMeps.has(+it[1])) return `<a ${a.replace(/ ?href="[^"]*"/, '')} href="#" data-jw-doc="${idByMeps.get(+it[1])}"${it[2] ? ` data-jw-par="${it[2]}"` : ''}>`;
        return m;
      });
    }

    // menu : PublicationViewItem -> arbre
    const items = safe(() => objs(db, 'SELECT i.PublicationViewItemId AS id, i.ParentPublicationViewItemId AS parent, i.Title AS title, i.DefaultDocumentId AS def FROM PublicationViewItem i ORDER BY i.PublicationViewItemId'), []);
    const kids = new Map(); for (const it of items) { if (!kids.has(it.parent)) kids.set(it.parent, []); kids.get(it.parent).push(it); }
    const build = (it) => {
      const ch = kids.get(it.id);
      if (ch?.length) return { id: uid(), title: it.title, children: ch.map(build).filter(Boolean) };
      const did = idByDocumentId.get(it.def); return did ? { id: uid(), title: it.title, docId: did } : null;
    };
    const menu = (kids.get(-1) || []).map((it) => { const n = build(it); return n && n.children ? n : n ? { id: uid(), title: it.title, children: [n] } : null; }).filter(Boolean);

    // médias (fichiers + propriétés)
    const mrows = new Map(safe(() => objs(db, 'SELECT * FROM Multimedia WHERE FilePath IS NOT NULL'), []).map((r) => [r.FilePath, r])); // « * » : SuppressZoom, SizeConstraint… n’existent pas dans toutes les versions
    const media = [];
    for (const [name, bytes] of Object.entries(inner)) {
      if (name.endsWith('.db')) continue;
      const sz = imageSize(bytes), r = mrows.get(name);
      media.push({ name, bytes, mime: mimeFor(name), width: sz?.width || null, height: sz?.height || null, categoryType: r?.CategoryType ?? 8, label: r?.Label ?? '', caption: r?.Caption ?? '', creditLine: r?.CreditLine ?? '', suppressZoom: !!r?.SuppressZoom, sizeConstraint: r?.SizeConstraint ?? '' });
    }
    // vignettes de menu : « {MepsDocumentId}_univ_sqr.jpg » -> propriété `thumb` du document
    for (const d of docs) {
      const mi = d.mepsDocumentId ? media.findIndex((m) => m.name === `${d.mepsDocumentId}_univ_sqr.jpg`) : -1;
      if (mi >= 0) { media[mi].name = `thumb_${d.id}.jpg`; media[mi].categoryType = 9; d.thumb = media[mi].name; }
    }
    return { meta, docs, menu, extracts, media };
  } finally { db.close(); }
}

/** Sauvegarde d'un projet : zip {project.json, images/*}. */
export function exportProjectZip(project, media) {
  const mediaMeta = media.map(({ bytes, url, ...m }) => m);
  const files = { 'project.json': [new TextEncoder().encode(JSON.stringify({ format: 'jwpub-creator-project', version: 2, meta: project.meta, docs: project.docs, menu: project.menu || null, extracts: project.extracts || [], mediaMeta })), { level: 6 }] };
  for (const m of media) files[`images/${m.name}`] = [m.bytes, { level: 0 }];
  return fflate.zipSync(files);
}
export function importProjectZip(bytes) {
  const z = fflate.unzipSync(bytes);
  if (!z['project.json']) return null;
  const j = JSON.parse(utf8.decode(z['project.json']));
  if (j.format !== 'jwpub-creator-project') return null;
  const props = new Map((j.mediaMeta || []).map((m) => [m.name, m]));
  const media = Object.entries(z).filter(([n]) => n.startsWith('images/')).map(([n, b]) => {
    const name = n.slice(7); const sz = imageSize(b);
    return { name, bytes: b, mime: mimeFor(name), width: sz?.width || null, height: sz?.height || null, categoryType: name.includes('_cvr') ? 15 : name.includes('_sqr') ? 9 : 8, ...(props.get(name) || {}) };
  });
  return { meta: j.meta, docs: j.docs, menu: j.menu || null, extracts: j.extracts || [], media };
}
