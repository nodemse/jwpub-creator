// Chiffrement des contenus d'une publication JW : HTML -> UTF-8 -> zlib -> AES-128-CBC (PKCS7).
// Clé/IV = SHA-256("{langue}_{symbole}_{année}[_{numéro}]") XOR constante. Voir JWPUB_FORMAT.md.
const XOR_KEY = Uint8Array.from([
  0x11, 0xcb, 0xb5, 0x58, 0x7e, 0x32, 0x84, 0x6d, 0x4c, 0x26, 0x79, 0x0c, 0x63, 0x3d, 0xa2, 0x89,
  0xf6, 0x6f, 0xe5, 0x84, 0x2a, 0x3a, 0x58, 0x5c, 0xe1, 0xbc, 0x3a, 0x29, 0x4a, 0xf5, 0xad, 0xa7,
]);
const enc = new TextEncoder();
const dec = new TextDecoder('utf-8');
const subtle = globalThis.crypto.subtle;

export const publicationCard = (lang, symbol, year, issueTag) =>
  Number(issueTag) === 0 ? `${lang}_${symbol}_${year}` : `${lang}_${symbol}_${year}_${issueTag}`;

export async function derivePubKey(lang, symbol, year, issueTag = 0) {
  const sha = new Uint8Array(await subtle.digest('SHA-256', enc.encode(publicationCard(lang, symbol, year, issueTag))));
  const h = sha.map((b, i) => b ^ XOR_KEY[i]);
  const mk = (usage) => subtle.importKey('raw', h.slice(0, 16), { name: 'AES-CBC' }, false, usage);
  return { iv: h.slice(16, 32), keyEnc: await mk(['encrypt']), keyDec: await mk(['decrypt']) };
}

/** HTML -> blob chiffré. ⚠️ compresser D'ABORD, chiffrer ENSUITE. */
export async function encryptContent(html, k) {
  const z = fflate.zlibSync(enc.encode(html), { level: 6 });
  return new Uint8Array(await subtle.encrypt({ name: 'AES-CBC', iv: k.iv }, k.keyEnc, z));
}

/** Blob chiffré -> HTML. */
export async function decryptContent(blob, k) {
  const z = new Uint8Array(await subtle.decrypt({ name: 'AES-CBC', iv: k.iv }, k.keyDec, blob));
  return dec.decode(fflate.unzlibSync(z));
}

export async function digestHex(algo, bytes) {
  return [...new Uint8Array(await subtle.digest(algo, bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
}
