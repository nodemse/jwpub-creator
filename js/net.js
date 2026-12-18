// Accès réseau selon la plateforme.
// - Navigateur : jw.org n'autorise pas la lecture des .jwpub par une page web (pas d'en-tête CORS) → repli manuel.
// - Application Windows (Electron) : l'en-tête CORS est ajouté côté application → fetch() fonctionne.
// - Application Android (Capacitor) : le téléchargement est fait par le système, puis relu depuis le cache.
export const cap = () => window.Capacitor?.isNativePlatform?.() ? window.Capacitor : null;
export const isDesktopApp = () => !!window.jwcDesktop;
export const isApp = () => isDesktopApp() || !!cap();

/** Télécharge un fichier et renvoie ses octets. `onProgress(reçu, total)` est facultatif. Lève une erreur si le serveur refuse. */
export async function fetchBytes(url, { onProgress } = {}) {
  const C = cap();
  if (C?.Plugins?.Filesystem) {
    const FS = C.Plugins.Filesystem; const path = `dl/${Date.now()}_${url.split('/').pop().split('?')[0] || 'f'}`;
    const h = onProgress ? await FS.addListener?.('progress', (p) => onProgress(p.bytes, p.contentLength)) : null;
    try {
      const r = await FS.downloadFile({ url, path, directory: 'CACHE', recursive: true, progress: !!onProgress });
      const uri = r.path ? C.convertFileSrc(r.path.startsWith('file:') ? r.path : 'file://' + r.path) : null;
      if (!uri) throw new Error('téléchargement impossible');
      let buf;
      try { const res = await fetch(uri); if (!res.ok) throw new Error(`lecture : ${res.status}`); buf = new Uint8Array(await res.arrayBuffer()); }
      catch { // repli : lecture par le plugin (base64, plus lourd en mémoire)
        const f = await FS.readFile({ path, directory: 'CACHE' }); const bin = atob(f.data); buf = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
      }
      FS.deleteFile?.({ path, directory: 'CACHE' }).catch(() => {});
      return buf;
    } finally { h?.remove?.(); }
  }
  const res = await fetch(url); if (!res.ok) throw new Error(`Téléchargement refusé (${res.status}).`);
  const total = +res.headers.get('content-length') || 0;
  if (!onProgress || !res.body) return new Uint8Array(await res.arrayBuffer());
  const rd = res.body.getReader(); const chunks = []; let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; chunks.push(value); got += value.length; onProgress(got, total); }
  const out = new Uint8Array(got); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; } return out;
}

/** Enregistre un fichier produit par l'application. Android : écrit dans le cache puis ouvre le partage système (Fichiers, Drive, WhatsApp…) ;
 *  ailleurs : téléchargement classique. */
export async function saveBytes(bytes, name, type) {
  const C = cap();
  if (C?.Plugins?.Filesystem) {
    let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    const r = await C.Plugins.Filesystem.writeFile({ path: `export/${name}`, data: btoa(s), directory: 'CACHE', recursive: true });
    if (C.Plugins.Share) { await C.Plugins.Share.share({ title: name, url: r.uri, dialogTitle: 'Enregistrer ou envoyer le fichier' }).catch(() => {}); return { native: true, where: `${name} — choisissez où l’enregistrer` }; }
    return { native: true, where: r.uri };
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes], { type: type || 'application/octet-stream' })); a.download = name;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return { native: false };
}
