// Copie les fichiers de l'application web dans un dossier (www) pour l'empaqueter : Windows (Electron) ou Android (Capacitor).
// Usage : node tools/stage_www.js <dossier>
const fs = require('fs'); const path = require('path');
const root = path.resolve(__dirname, '..'); const dest = path.resolve(process.argv[2] || 'www');
const items = ['index.html', 'traduction.html', 'interlinear.html', 'css', 'js', 'vendor', 'assets', 'catalog', 'i18n'];
fs.rmSync(dest, { recursive: true, force: true }); fs.mkdirSync(dest, { recursive: true });
for (const it of items) { const s = path.join(root, it); if (fs.existsSync(s)) fs.cpSync(s, path.join(dest, it), { recursive: true }); }
let n = 0; (function count(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) e.isDirectory() ? count(path.join(d, e.name)) : n++; })(dest);
console.log(`${n} fichiers copiés dans ${dest}`);
