// Index de recherche plein texte (tables Word, SearchIndexDocument, SearchTextRangeDocument), au format des publications officielles.
//  - SearchTextRangeDocument : pour chaque document, TOUS les mots dans l'ordre ; position = (n° de paragraphe-1) << 16 | position dans le paragraphe,
//    codée en delta (VLQ) ; longueurs en VLQ.
//  - SearchIndexDocument : pour chaque mot, la liste des documents (delta), le nombre d'occurrences par document et le RANG du mot
//    (son numéro d'ordre dans la liste de mots du document, à partir de 0).
// VLQ : groupes de 7 bits, poids faible en premier ; le dernier octet porte le bit 0x80.

export function vlq(values) {
  const out = [];
  for (const v of values) {
    let t = v;
    while (t >= 0x80) { out.push(t & 0x7f); t = Math.floor(t / 128); }
    out.push(t | 0x80);
  }
  return Uint8Array.from(out);
}
export function unvlq(bytes) {
  const out = []; let v = 0, mul = 1;
  for (const b of bytes) {
    if (b & 0x80) { out.push(v + (b & 0x7f) * mul); v = 0; mul = 1; } else { v += b * mul; mul *= 128; }
  }
  return out;
}

const WORD = /[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*/gu;

/**
 * @param docs [{ textUnitId, paras:[{pid, text}] }]  (textUnitId = DocumentId)
 * @returns { words:[{word, units, counts, ranks}], ranges:[{textUnitId, positions, lengths}] }
 */
export function buildSearchIndex(docs) {
  const map = new Map();
  const ranges = [];
  for (const doc of docs) {
    const positions = [], lengths = []; let prev = 0, ordinal = 0;
    const local = new Map();
    for (const p of doc.paras) {
      for (const m of p.text.matchAll(WORD)) {
        // un mot composé (« a-t-il », « 7-13 ») est indexé en entier, puis chacune de ses parties
        const toks = [[m[0], m.index]];
        if (m[0].includes('-')) { let off = 0; for (const part of m[0].split('-')) { toks.push([part, m.index + off]); off += part.length + 1; } }
        for (const [text, at] of toks) {
          const combined = (((p.pid - 1) & 0xffff) * 65536) + (at & 0xffff);
          positions.push(combined - prev); prev = combined;
          lengths.push(text.length);
          const w = text.toLowerCase();
          let arr = local.get(w); if (!arr) local.set(w, arr = []);
          arr.push(ordinal++);
        }
      }
    }
    ranges.push({ textUnitId: doc.textUnitId, positions: vlq(positions), lengths: vlq(lengths) });
    for (const [w, ranks] of local) {
      let e = map.get(w); if (!e) map.set(w, e = { word: w, units: [], counts: [], ranks: [] });
      e.units.push(doc.textUnitId); e.counts.push(ranks.length); e.ranks.push(...ranks);
    }
  }
  const words = [...map.values()].sort((a, b) => (a.word < b.word ? -1 : a.word > b.word ? 1 : 0));
  return { words, ranges };
}

/** Écrit l'index dans la base. */
export function writeSearchIndex(run, index) {
  for (const w of index.words) {
    const wid = run('INSERT INTO Word (Word, Reading) VALUES (?, NULL)', [w.word]);
    let last = 0; const deltas = w.units.map((u) => { const d = u - last; last = u; return d; });
    run('INSERT INTO SearchIndexDocument (WordId, TextUnitCount, WordOccurrenceCount, TextUnitIndices, PositionalList, PositionalListIndex) VALUES (?, ?, ?, ?, ?, ?)',
      [wid, w.units.length, w.ranks.length, vlq(deltas), vlq(w.ranks), vlq(w.counts)]);
  }
  for (const r of index.ranges) run('INSERT INTO SearchTextRangeDocument (TextUnitId, TextPositions, TextLengths, ScopeParagraphData) VALUES (?, ?, ?, NULL)', [r.textUnitId, r.positions, r.lengths]);
}
