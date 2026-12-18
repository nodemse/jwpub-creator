// Petits utilitaires d'interface : dialogues, toasts, sélecteur de fichier, champs de formulaire.
import { esc } from './state.js';
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export function toast(msg, ms = 2600, kind = '') {
  const t = $('#toast'); t.textContent = msg; t.className = 'show ' + kind; clearTimeout(t._t);
  if (ms) t._t = setTimeout(() => { t.className = ''; }, ms);
}
export function download(bytes, name, type = 'application/octet-stream') {
  if (window.Capacitor?.isNativePlatform?.()) { import('./net.js').then((n) => n.saveBytes(bytes, name, type)).then((r) => toast(`Enregistré : ${r.where}`, 7000)).catch((e) => toast('Enregistrement impossible : ' + e.message, 6000, 'error')); return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes], { type })); a.download = name;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
export function pickFile(accept, multiple = false) {
  return new Promise((resolve) => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = accept || ''; i.multiple = multiple; i.style.display = 'none';
    i.onchange = () => { resolve(multiple ? [...i.files] : (i.files[0] || null)); i.remove(); };
    i.oncancel = () => { resolve(multiple ? [] : null); i.remove(); };
    document.body.append(i); i.click();
  });
}

/** Ouvre un dialogue modal. Renvoie l'id du bouton choisi. validate(dlg) -> message d'erreur ou ''. */
export function dialog(html, buttons = [['cancel', 'Annuler'], ['ok', 'OK', true]], { validate, wide, onOpen } = {}) {
  return new Promise((resolve) => {
    const d = $('#dlg');
    d.className = wide ? 'wide' : '';
    d.innerHTML = `<div class="dlg-body">${html}</div><div class="err" id="dlgErr"></div><div class="actions">${buttons.map(([id, label, primary, danger]) => `<button type="button" data-id="${id}" class="${primary ? 'primary' : ''} ${danger ? 'danger' : ''}">${label}</button>`).join('')}</div>`;
    const done = (id) => { d.close(); resolve(id); };
    $$('.actions button', d).forEach((b) => b.addEventListener('click', () => {
      const id = b.dataset.id;
      if (id === 'ok' && validate) { const e = validate(d); if (e) { $('#dlgErr').textContent = e; return; } }
      done(id);
    }));
    d.oncancel = (e) => { e.preventDefault(); done('cancel'); };
    d.showModal(); onOpen && onOpen(d);
  });
}
export const val = (id) => document.getElementById(id).value.trim();
export const chk = (id) => document.getElementById(id).checked;

/** Champs de formulaire : field('Titre', 'id', valeur, {type, hint, list}) */
export const field = (label, id, value = '', o = {}) => `<label class="fld ${o.cls || ''}"><span>${label}</span><input id="${id}" type="${o.type || 'text'}" value="${esc(value)}" ${o.list ? `list="${o.list}"` : ''} ${o.disabled ? 'disabled' : ''} ${o.placeholder ? `placeholder="${esc(o.placeholder)}"` : ''}>${o.hint ? `<small>${o.hint}</small>` : ''}</label>`;
export const area = (label, id, value = '', o = {}) => `<label class="fld ${o.cls || ''}"><span>${label}</span><textarea id="${id}" rows="${o.rows || 3}">${esc(value)}</textarea>${o.hint ? `<small>${o.hint}</small>` : ''}</label>`;
export const select = (label, id, options, value, o = {}) => `<label class="fld ${o.cls || ''}"><span>${label}</span><select id="${id}" ${o.disabled ? 'disabled' : ''}>${options.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(value) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>${o.hint ? `<small>${o.hint}</small>` : ''}</label>`;
export const check = (label, id, value) => `<label class="chk"><input type="checkbox" id="${id}" ${value ? 'checked' : ''}><span>${label}</span></label>`;

/** Panneau ancré à droite, NON modal : l'éditeur reste utilisable (glisser-déposer vers le document).
 *  onAction(id, panel) peut renvoyer false pour laisser le panneau ouvert. Renvoie l'id du bouton qui l'a fermé. */
export function dockPanel(html, buttons, { onOpen, onAction } = {}) {
  return new Promise((resolve) => {
    $('#dock')?.remove();
    const d = document.createElement('aside'); d.id = 'dock';
    d.innerHTML = `<div class="dock-body">${html}</div><div class="err" id="dockErr"></div><div class="actions">${buttons.map(([id, label, primary]) => `<button type="button" data-id="${id}" class="${primary ? 'primary' : ''}">${label}</button>`).join('')}</div>`;
    document.body.append(d);
    const close = (id) => { d.remove(); document.body.classList.remove('dock-open'); resolve(id); };
    $$('.actions button', d).forEach((b) => b.addEventListener('click', async () => {
      const id = b.dataset.id; const r = onAction ? await onAction(id, d) : undefined;
      if (r === false) return; close(id);
    }));
    document.body.classList.add('dock-open'); onOpen && onOpen(d);
  });
}
