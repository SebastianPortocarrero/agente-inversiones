// Autocompletado de empresas. Lo comparten el hero y la paleta (⌘K).
import { buscar, estado } from './datos.js';
import { esc, dinero, pctSigno, claseVar } from './formato.js';

export function conectarBuscador({ campo, lista, form, vacioSugiere = false, alElegir, alMarcar }) {
  let sel = 0, res = [];
  const enlaces = () => [...lista.querySelectorAll('a')];
  const marcar = () => enlaces().forEach((a, i) => { a.classList.toggle('sel', i === sel); a.setAttribute('aria-selected', String(i === sel)); if (i === sel) campo.setAttribute('aria-activedescendant', a.id); if (lista.classList.contains('abierta') && campo.value.trim()) alMarcar?.(res, res[sel]?.t); });
  const cerrar = () => { lista.classList.remove('abierta'); campo.setAttribute('aria-expanded', 'false'); alMarcar?.(null); };
  const pintar = () => {
    const q = campo.value.trim();
    res = q ? buscar(q) : vacioSugiere ? [...estado.mercado].sort((a, b) => (b.liqd || 0) - (a.liqd || 0)).slice(0, 6) : [];
    sel = 0;
    lista.innerHTML = res.map((f, i) => `<a id="${lista.id}-${i}" role="option" href="#/accion/${encodeURIComponent(f.t)}">
      <span class="tk">${esc(f.t)}</span><span class="em">${esc(f.n || f.e)}</span><span class="num">${dinero(f.p, f.cur)}</span>
      <span class="num var ${claseVar(f.ch)}">${f.ch == null ? '—' : pctSigno(f.ch)}</span></a>`).join('')
      || (q ? `<div class="nada">Ninguna empresa de la BVL coincide con «${esc(q)}».</div>` : '');
    lista.classList.toggle('abierta', !!lista.innerHTML);
    campo.setAttribute('aria-expanded', String(!!lista.innerHTML));
    if (!q || !res.length) alMarcar?.(null);
    marcar();
  };
  const elegir = (a) => { location.hash = a.getAttribute('href'); campo.value = ''; cerrar(); alElegir?.(); };
  campo.setAttribute('role', 'combobox'); campo.setAttribute('aria-controls', lista.id); campo.setAttribute('aria-autocomplete', 'list'); campo.setAttribute('aria-expanded', 'false');
  campo.addEventListener('input', pintar);
  campo.addEventListener('focus', pintar);
  campo.addEventListener('keydown', (e) => {
    const n = enlaces().length;
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && n) {
      e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + n) % n; marcar(); enlaces()[sel].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Escape') cerrar();
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const a = enlaces()[sel];
    if (campo.value.trim() && a) elegir(a); else { campo.focus(); pintar(); }
  });
  lista.addEventListener('click', (e) => { const a = e.target.closest('a'); if (a && !e.metaKey && !e.ctrlKey) { e.preventDefault(); elegir(a); } });
  lista.addEventListener('pointermove', (e) => { const i = enlaces().indexOf(e.target.closest('a')); if (i >= 0 && i !== sel) { sel = i; marcar(); } });
  form.addEventListener('focusout', (e) => { if (!form.contains(e.relatedTarget)) setTimeout(cerrar, 120); });
  return { pintar, cerrar };
}
