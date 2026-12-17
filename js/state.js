// État partagé de l'application + petit bus d'événements + enregistrement automatique.
import * as store from './store.js';

export const S = {
  SQL: null, meps: null, parser: null, resolveVerse: null,
  project: null, index: 0, media: new Map(), editor: null,
  sel: { image: null, link: null }, mepsError: null,
};
const bus = new EventTarget();
export const emit = (name, detail) => bus.dispatchEvent(new CustomEvent(name, { detail }));
export const on = (name, fn) => bus.addEventListener(name, (e) => fn(e.detail));

export const doc = () => S.project?.docs[S.index];
let timer = null;
export function changed(what = 'project') { clearTimeout(timer); timer = setTimeout(save, 600); setSaveState('dirty'); if (what) emit('changed', what); }
export async function save() { clearTimeout(timer); if (!S.project) return; await store.putProject(S.project); setSaveState('saved'); }
function setSaveState(s) { emit('savestate', s); }

export const uid = () => crypto.randomUUID();
export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
