// Petits utilitaires d'interface : dialogues, toasts, sélecteur de fichier, champs de formulaire.
import { esc } from './state.js';
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export function toast(msg, ms = 2600, kind = '') {
  const t = $('#toast'); t.textContent = msg; t.className = 'show ' + kind; clearTimeout(t._t);
  if (ms) t._t = setTimeout(() => { t.className = ''; }, ms);
}
export function download(bytes, name, type = 'application/octet-stream') {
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
