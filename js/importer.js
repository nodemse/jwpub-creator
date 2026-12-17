// Ouvre un .jwpub existant pour le modifier (ou ouvre une sauvegarde de projet .zip).
import { derivePubKey, decryptContent } from './crypto.js';
import { mimeFor, imageSize } from './builder.js';

const utf8 = new TextDecoder();

export async function importJwpub(file, SQL) {
  const buf = new Uint8Array(await file.arrayBuffer());
  const top = fflate.unzipSync(buf);
  if (!top['manifest.json'] || !top['contents']) throw new Error('Ce fichier n’est pas une publication .jwpub (manifest.json ou contents manquant).');
  const manifest = JSON.parse(utf8.decode(top['manifest.json']));
  const inner = fflate.unzipSync(top['contents']);
  const dbName = Object.keys(inner).find((n) => n.endsWith('.db'));
  if (!dbName) throw new Error('Aucune base de données dans cette publication.');
  const db = new SQL.Database(inner[dbName]);
  try {
    const p = db.exec('SELECT Title, ShortTitle, Symbol, Year, MepsLanguageIndex, IssueTagNumber, PublicationType, PublicationCategorySymbol, BibleVersionForCitations, MepsBuildNumber FROM Publication')[0].values[0];
    const langSym = (manifest.name || '').replace(/\.jwpub$/i, '').split('_').slice(1).join('_') || 'F';
    const meta = { title: p[0], shortTitle: p[1] || p[0], symbol: p[2], year: p[3], mepsLanguageIndex: p[4], languageSymbol: langSym, issueTagNumber: Number(p[5]) || 0, publicationType: p[6] || 'Book', categorySymbol: p[7] || 'bk', bibleVersion: p[8] || 'NWTR', mepsBuildNumber: p[9] || 14563 };
    const key = await derivePubKey(meta.mepsLanguageIndex, meta.symbol, meta.year, meta.issueTagNumber);

    // table des matières : DocumentId -> regroupement
    const items = db.exec('SELECT PublicationViewItemId, ParentPublicationViewItemId, Title, DefaultDocumentId FROM PublicationViewItem ORDER BY PublicationViewItemId')[0]?.values || [];
    const byId = new Map(items.map((r) => [r[0], r]));
    const tocInfo = new Map();
    for (const r of items) if (r[3] >= 0) { const par = byId.get(r[1]); tocInfo.set(r[3], { title: r[2], group: par && r[1] !== -1 ? par[2] : null }); }

    const rows = db.exec('SELECT DocumentId, Class, Title, TocTitle, ContextTitle, Content FROM Document ORDER BY DocumentId')[0].values;
    const docs = [];
    for (const r of rows) {
      const html = r[5] ? await decryptContent(r[5], key) : '';
      const ti = tocInfo.get(r[0]);
      docs.push({ id: crypto.randomUUID(), title: r[2] || '', tocTitle: r[3] && r[3] !== r[2] ? r[3] : (ti && ti.title !== r[2] ? ti.title : null), contextTitle: r[4] || null, kind: String(r[1]), html, inToc: !!ti, tocGroup: ti?.group || null });
    }
    const cats = new Map((db.exec('SELECT FilePath, CategoryType FROM Multimedia')[0]?.values || []).map((r) => [r[0], r[1]]));
    const media = [];
    for (const [name, bytes] of Object.entries(inner)) {
      if (name.endsWith('.db')) continue;
      const sz = imageSize(bytes);
      media.push({ name, bytes, mime: mimeFor(name), width: sz?.width || null, height: sz?.height || null, categoryType: cats.get(name) ?? 8 });
    }
    return { meta, docs, media };
  } finally { db.close(); }
}

/** Sauvegarde d'un projet : zip {project.json, images/*}. */
export function exportProjectZip(project, media) {
  const files = { 'project.json': [new TextEncoder().encode(JSON.stringify({ format: 'jwpub-creator-project', version: 1, meta: project.meta, docs: project.docs })), { level: 6 }] };
  for (const m of media) files[`images/${m.name}`] = [m.bytes, { level: 0 }];
  return fflate.zipSync(files);
}
export function importProjectZip(bytes) {
  const z = fflate.unzipSync(bytes);
  if (!z['project.json']) return null;
  const j = JSON.parse(utf8.decode(z['project.json']));
  if (j.format !== 'jwpub-creator-project') return null;
  const media = Object.entries(z).filter(([n]) => n.startsWith('images/')).map(([n, b]) => {
    const name = n.slice(7); const sz = imageSize(b);
    return { name, bytes: b, mime: mimeFor(name), width: sz?.width || null, height: sz?.height || null, categoryType: name.includes('_cvr') ? 15 : name.includes('_sqr') ? 9 : 8 };
  });
  return { meta: j.meta, docs: j.docs, media };
}
