// Favoritos y cartera: se guardan solo en el navegador de cada persona (sin cuentas).
const leer = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
const escribir = (k, v) => {
  try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { return false; }
  document.dispatchEvent(new CustomEvent('guardado'));
  return true;
};
export const favoritos = () => leer('favoritos', []);
export const esFavorito = (t) => favoritos().includes(t);
export function alternarFavorito(t) {
  const f = favoritos(), estaba = f.includes(t);
  if (!escribir('favoritos', estaba ? f.filter((x) => x !== t) : [...f, t])) { avisar('Tu navegador no permite guardar datos'); return; }
  avisar(estaba ? `${t} se quitó de favoritos` : `${t} se agregó a favoritos`);
}
export const cartera = () => leer('cartera', []);
export const guardarCartera = (c) => escribir('cartera', c);

let reloj;
export function avisar(texto) {
  document.querySelector('.brindis')?.remove();
  const d = document.createElement('div');
  d.className = 'brindis'; d.setAttribute('role', 'status'); d.textContent = texto;
  document.body.appendChild(d);
  clearTimeout(reloj); reloj = setTimeout(() => d.remove(), 2600);
}
