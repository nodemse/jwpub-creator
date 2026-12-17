// Stockage local des projets (IndexedDB) : tout reste sur votre appareil.
const DB = 'jwpub-creator';
let dbp;
function open() {
  return (dbp ??= new Promise((res, rej) => {
    const r = indexedDB.open(DB, 2);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('projects')) d.createObjectStore('projects', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('media')) d.createObjectStore('media', { keyPath: ['pid', 'name'] });
      if (!d.objectStoreNames.contains('pubs')) d.createObjectStore('pubs', { keyPath: 'key' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
}
const tx = async (stores, mode, fn) => {
  const d = await open();
  return new Promise((res, rej) => {
    const t = d.transaction(stores, mode); let out;
    Promise.resolve(fn(t)).then((v) => { out = v; }).catch(rej);
    t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  });
};
const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export const listProjects = () => tx(['projects'], 'readonly', (t) => req(t.objectStore('projects').getAll())).then((l) => l.sort((a, b) => b.updated - a.updated));
export const putProject = (p) => tx(['projects'], 'readwrite', (t) => { p.updated = Date.now(); t.objectStore('projects').put(p); });
export const deleteProject = (id) => tx(['projects', 'media'], 'readwrite', async (t) => {
  t.objectStore('projects').delete(id);
  const m = t.objectStore('media'); const keys = await req(m.getAllKeys());
  keys.filter((k) => k[0] === id).forEach((k) => m.delete(k));
});
export const putMedia = (pid, m) => tx(['media'], 'readwrite', (t) => { t.objectStore('media').put({ pid, ...m }); });
export const deleteMedia = (pid, name) => tx(['media'], 'readwrite', (t) => { t.objectStore('media').delete([pid, name]); });
export const loadMedia = (pid) => tx(['media'], 'readonly', async (t) => (await req(t.objectStore('media').getAll())).filter((m) => m.pid === pid));

// Bibliothèque de publications ouvertes (.jwpub téléchargés) : sert à créer des extraits.
export const putPub = (rec) => tx(['pubs'], 'readwrite', (t) => { t.objectStore('pubs').put(rec); });
export const listPubs = () => tx(['pubs'], 'readonly', (t) => req(t.objectStore('pubs').getAll())).then((l) => l.sort((a, b) => b.added - a.added));
export const getPub = (key) => tx(['pubs'], 'readonly', (t) => req(t.objectStore('pubs').get(key)));
export const deletePub = (key) => tx(['pubs'], 'readwrite', (t) => { t.objectStore('pubs').delete(key); });
