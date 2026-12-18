// Fabrique Str_F.jwpub et nwtstyi_F.jwpub en ligne de commande (même code que l’app).
// Usage : node tools/build_interlinear.mjs <nwtsty_F.jwpub> <KJS-interlinear.jwpub> <Str_E.jwpub> <dossier de sortie>
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
globalThis.fflate = require(path.join(root, 'vendor/fflate.js'));
const initSqlJs = require(path.join(root, 'vendor/sql-wasm.js'));
const SQL = await initSqlJs({ locateFile: (f) => path.join(root, 'vendor', f) });
const { buildDictionaryFr, buildInterlinear, readJwpub, notesRefs, resolveVerses } = await import(path.join(root, 'js/interlinear.js'));

const [nwtPath, kjsPath, strPath, outDir] = process.argv.slice(2);
if (!outDir) { console.error('Usage : node tools/build_interlinear.mjs nwtsty_F.jwpub KJS.jwpub Str_E.jwpub sortie/'); process.exit(1); }
fs.mkdirSync(outDir, { recursive: true });
const tr = JSON.parse(fs.readFileSync(path.join(root, 'i18n/fr/strong.json'), 'utf8'));
const notes = JSON.parse(fs.readFileSync(path.join(root, 'i18n/fr/notes.json'), 'utf8'));
const align = {};
for (const f of fs.readdirSync(path.join(root, 'i18n/fr'))) {
  const m = f.match(/^align_(\d+)\.json$/); if (m) align[m[1]] = JSON.parse(fs.readFileSync(path.join(root, 'i18n/fr', f), 'utf8'));
}
const log = (s) => console.log(s);
log('Dictionnaire…');
const nwt = await readJwpub(SQL, fs.readFileSync(nwtPath));
const verseIds = await resolveVerses(nwt, notesRefs(notes));
log(`  versets cités dans les notes : ${verseIds.size}/${notesRefs(notes).size}`);
const dict = await buildDictionaryFr(SQL, fs.readFileSync(strPath), tr, { onProgress: () => {}, notes, verseIds });
fs.writeFileSync(path.join(outDir, dict.fileName), dict.jwpub);
log(`  ${dict.fileName} : ${dict.stats.translated}/${dict.stats.entries} entrées traduites`);
log('Bible interlinéaire…');
const kjs = await readJwpub(SQL, fs.readFileSync(kjsPath));
const res = await buildInterlinear(SQL, nwt, kjs, dict, align, { onProgress: () => {} });
fs.writeFileSync(path.join(outDir, res.fileName), res.jwpub);
log(`  ${res.fileName} : ${JSON.stringify(res.stats)}`);
for (const i of res.issues) log('  ! ' + i);
