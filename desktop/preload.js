// Signale à la page qu'elle tourne dans l'application Windows (téléchargements directs, sans passer par le navigateur).
const { contextBridge } = require('electron');
contextBridge.exposeInMainWorld('jwcDesktop', { platform: process.platform });
