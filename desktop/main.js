// Application Windows : l'application web est servie par un protocole interne (app://jwpub) pour garder la même origine
// (donc la même base locale de projets et de publications) à chaque lancement. Les en-têtes CORS manquants de jw.org sont ajoutés
// côté application : les publications se téléchargent directement.
const { app, BrowserWindow, Menu, protocol, session, shell } = require('electron');
const path = require('path'); const fs = require('fs');

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.wasm': 'application/wasm', '.gz': 'application/gzip', '.jwdat': 'application/octet-stream', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf' };
const WWW = path.join(__dirname, 'www');

function serve(req) {
  let p = decodeURIComponent(new URL(req.url).pathname); if (p === '/' || p === '') p = '/index.html';
  const f = path.normalize(path.join(WWW, p));
  if (!f.startsWith(WWW)) return new Response('interdit', { status: 403 });
  try { return new Response(fs.readFileSync(f), { headers: { 'content-type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream' } }); }
  catch { return new Response('introuvable', { status: 404 }); }
}

function open(page) {
  const w = BrowserWindow.getAllWindows()[0] || createWindow();
  w.loadURL(`app://jwpub/${page}`);
}
function createWindow() {
  const w = new BrowserWindow({ width: 1440, height: 900, minWidth: 900, minHeight: 600, backgroundColor: '#182033', title: 'JWPUB Creator', icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { contextIsolation: true, sandbox: true, preload: path.join(__dirname, 'preload.js') } });
  w.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  w.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://')) { e.preventDefault(); if (/^https?:/i.test(url)) shell.openExternal(url); } });
  w.loadURL('app://jwpub/index.html'); return w;
}

app.whenReady().then(() => {
  protocol.handle('app', serve);
  // jw.org n'envoie pas d'en-tête CORS sur ses fichiers : on l'ajoute pour que fetch() puisse les lire.
  session.defaultSession.webRequest.onHeadersReceived({ urls: ['https://*.jw-cdn.org/*', 'https://*.jw.org/*'] }, (d, cb) => {
    const h = { ...d.responseHeaders }; for (const k of Object.keys(h)) if (k.toLowerCase() === 'access-control-allow-origin') delete h[k];
    h['access-control-allow-origin'] = ['*']; cb({ responseHeaders: h });
  });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Fichier', submenu: [{ label: 'Éditeur complet', click: () => open('index.html') }, { label: 'Traduction seule', click: () => open('traduction.html') }, { type: 'separator' }, { role: 'quit', label: 'Quitter' }] },
    { label: 'Édition', submenu: [{ role: 'undo', label: 'Annuler' }, { role: 'redo', label: 'Rétablir' }, { type: 'separator' }, { role: 'cut', label: 'Couper' }, { role: 'copy', label: 'Copier' }, { role: 'paste', label: 'Coller' }, { role: 'selectAll', label: 'Tout sélectionner' }] },
    { label: 'Affichage', submenu: [{ role: 'reload', label: 'Recharger' }, { role: 'togglefullscreen', label: 'Plein écran' }, { role: 'zoomIn', label: 'Zoom +' }, { role: 'zoomOut', label: 'Zoom −' }, { role: 'resetZoom', label: 'Zoom normal' }, { type: 'separator' }, { role: 'toggleDevTools', label: 'Outils de développement' }] },
  ]));
  createWindow();
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
