// Page « Interlinéaire » : trois fichiers en entrée, deux .jwpub en sortie.
import { buildDictionaryFr, buildInterlinear, readJwpub, notesRefs, resolveVerses } from './interlinear.js';

const $ = (s) => document.querySelector(s);
const files = {};
const BOOKS = ['Genèse', 'Exode', 'Lévitique', 'Nombres', 'Deutéronome', 'Josué', 'Juges', 'Ruth', '1 Samuel', '2 Samuel', '1 Rois', '2 Rois', '1 Chroniques', '2 Chroniques', 'Esdras', 'Néhémie', 'Esther', 'Job', 'Psaumes', 'Proverbes', 'Ecclésiaste', 'Chant de Salomon', 'Isaïe', 'Jérémie', 'Lamentations', 'Ézékiel', 'Daniel', 'Osée', 'Joël', 'Amos', 'Abdias', 'Jonas', 'Michée', 'Nahum', 'Habacuc', 'Sophonie', 'Aggée', 'Zacharie', 'Malachie', 'Matthieu', 'Marc', 'Luc', 'Jean', 'Actes', 'Romains', '1 Corinthiens', '2 Corinthiens', 'Galates', 'Éphésiens', 'Philippiens', 'Colossiens', '1 Thessaloniciens', '2 Thessaloniciens', '1 Timothée', '2 Timothée', 'Tite', 'Philémon', 'Hébreux', 'Jacques', '1 Pierre', '2 Pierre', '1 Jean', '2 Jean', '3 Jean', 'Jude', 'Révélation'];
let SQL, tr = {}, notes = {}, align = {};

const log = (s, cls) => { const l = $('#log'); l.hidden = false; const d = document.createElement('div'); if (cls) d.className = cls; d.textContent = s; l.append(d); l.scrollTop = l.scrollHeight; };
const wait = () => new Promise((r) => setTimeout(r, 0));

async function loadTranslations() {
  const idx = await (await fetch('i18n/fr/index.json')).json();
  tr = await (await fetch('i18n/fr/strong.json')).json();
  notes = await (await fetch('i18n/fr/notes.json')).json();
  for (const b of idx.align) align[b] = await (await fetch(`i18n/fr/align_${b}.json`)).json();
  const nEntries = Object.keys(tr).length;
  $('#covNote').textContent = `${nEntries} entrées de Strong traduites sur 14 197. Versets avec les numéros de Strong posés sur le texte :`;
  const rows = Object.entries(align).map(([b, g]) => {
    const n = Object.keys(g).length;
    return `<tr><td>${BOOKS[b - 1]}</td><td>${n} versets</td></tr>`;
  });
  $('#cov').innerHTML = rows.join('') || '<tr><td>Aucun livre pour l’instant.</td></tr>';
}

document.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => {
  const f = $('#file'); f.value = ''; f.onchange = async () => {
    const file = f.files[0]; if (!file) return;
    const k = b.dataset.pick, box = $('#s_' + k);
    box.classList.remove('ok'); box.querySelector('.st').textContent = 'Lecture…';
    try {
      SQL = SQL || await initSqlJs({ locateFile: (n) => `vendor/${n}` });
      const bytes = new Uint8Array(await file.arrayBuffer());
      const pub = await readJwpub(SQL, bytes); pub.db.close();
      const sym = pub.manifest.publication.symbol;
      const want = { nwt: 'nwtsty', kjs: 'int', str: 'Str' }[k];
      if (sym !== want) throw new Error(`Attendu : « ${want} », trouvé : « ${sym} ».`);
      files[k] = bytes; box.classList.add('ok');
      box.querySelector('.st').textContent = `${file.name} — ${pub.manifest.publication.title} (${(bytes.length / 1e6).toFixed(1)} Mo)`;
    } catch (e) { delete files[k]; box.querySelector('.st').textContent = 'Erreur : ' + e.message; }
    $('#go').disabled = !(files.nwt && files.kjs && files.str);
  };
  f.click();
}));

$('#go').addEventListener('click', async () => {
  const go = $('#go'); go.disabled = true; $('#res').innerHTML = ''; $('#log').innerHTML = '';
  try {
    SQL = SQL || await initSqlJs({ locateFile: (n) => `vendor/${n}` });
    log('Dictionnaire de Strong…'); await wait();
    const nwt0 = await readJwpub(SQL, files.nwt);
    const verseIds = await resolveVerses(nwt0, notesRefs(notes)); nwt0.db.close();
    const dict = await buildDictionaryFr(SQL, files.str, tr, { onProgress: () => {}, notes, verseIds });
    log(`Str_F : ${dict.stats.translated} entrées en français sur ${dict.stats.entries}.`);
    log('Lecture de la Bible d’étude et de l’interlinéaire…'); await wait();
    const nwt = await readJwpub(SQL, files.nwt), kjs = await readJwpub(SQL, files.kjs);
    let last = 0;
    const res = await buildInterlinear(SQL, nwt, kjs, dict, align, { onProgress: (m) => { if (Date.now() - last > 400) { last = Date.now(); log(m); } } });
    kjs.db.close();
    const s = res.stats;
    log(`nwtstyi : ${s.verses} versets, ${s.words} groupes de mots, ${s.linked} liens vers ${s.extracts} extraits.`);
    for (const i of res.issues) log('! ' + i, 'warn');
    const add = (r) => {
      const a = document.createElement('a'); a.className = 'btn primary'; a.textContent = `Télécharger ${r.fileName} (${(r.jwpub.length / 1e6).toFixed(0)} Mo)`;
      a.href = URL.createObjectURL(new Blob([r.jwpub], { type: 'application/octet-stream' })); a.download = r.fileName; $('#res').append(a);
    };
    add(res); add(dict);
    log('Terminé.');
  } catch (e) { log('Erreur : ' + (e.message || e), 'err'); console.error(e); }
  go.disabled = false;
});

loadTranslations().catch((e) => { $('#covNote').textContent = 'Fichiers de traduction introuvables : ' + e.message; });
