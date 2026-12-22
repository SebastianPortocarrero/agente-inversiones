// Formato de números, monedas y fechas (convención peruana: 1,234.56).
export const ND = 'N/D';
const SIMBOLO = { PEN: 'S/', USD: 'US$', BRL: 'R$' };
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'];

const vacio = (v) => v === null || v === undefined || Number.isNaN(v) || !Number.isFinite(v);

export function num(v, dec = 2) {
  if (vacio(v)) return ND;
  return v.toLocaleString('es-PE', { minimumFractionDigits: dec, maximumFractionDigits: dec });
}
export function pct(v, dec = 2) {
  return vacio(v) ? ND : `${num(v * 100, dec)}%`;
}
export function pctSigno(v, dec = 2) {
  if (vacio(v)) return ND;
  return `${v > 0 ? '+' : v < 0 ? '−' : ''}${num(Math.abs(v) * 100, dec)}%`;
}
export function veces(v, dec = 2) {
  return vacio(v) ? ND : `${num(v, dec)}x`;
}
export function dinero(v, cur = 'PEN', dec) {
  if (vacio(v)) return ND;
  const d = dec ?? (Math.abs(v) < 1 ? 3 : 2);
  return `${SIMBOLO[cur] || cur} ${num(v, d)}`;
}
// Montos que ya vienen en millones → "S/ 7,798 M" o "S/ 36.8 mil M"
export function millones(v, cur = 'PEN') {
  if (vacio(v)) return ND;
  const s = SIMBOLO[cur] || cur;
  const a = Math.abs(v);
  if (a >= 1000) return `${s} ${num(v / 1000, a >= 100000 ? 0 : 1)} mil M`;
  return `${s} ${num(v, a >= 100 ? 0 : 1)} M`;
}
// Para ejes y tablas: millones sin símbolo
export function mm(v) {
  if (vacio(v)) return ND;
  const a = Math.abs(v);
  if (a < 0.005) return '0';
  return num(v, a >= 100 ? 0 : a >= 10 ? 1 : 2);
}
export function compacto(v) {
  if (vacio(v)) return ND;
  const a = Math.abs(v);
  if (a >= 1e9) return `${num(v / 1e9, 1)} mil M`;
  if (a >= 1e6) return `${num(v / 1e6, 1)} M`;
  if (a >= 1e3) return `${num(v / 1e3, 0)} mil`;
  return num(v, 0);
}
export function fecha(iso) {
  if (!iso) return ND;
  const [a, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  return `${d} ${MESES[m - 1]} ${a}`;
}
export function fechaDeEntero(n) {       // 20261218 → Date (UTC)
  const s = String(n);
  return new Date(Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8)));
}
export function fechaCorta(d) {          // Date → "18 dic 26"
  return `${d.getUTCDate()} ${MESES[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}`;
}
export function claseVar(v) {
  return vacio(v) || v === 0 ? '' : v > 0 ? 'sube' : 'baja';
}
export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
export function titulo(s) {             // "BANCOS Y FINANCIERAS" → "Bancos y financieras"
  const t = String(s || '').toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
}
export function tipoEeff(t) {          // "Consolidada" → "consolidados"
  return /indiv/i.test(t || '') ? 'individuales' : 'consolidados';
}
export { vacio };

// ¿El precio sirve para medir el dividend yield? No, si es más de un año anterior al último corte, o
// anterior a un pago enorme: saldrían yields de 80% o 200%. Misma regla que en pipeline/construir.py.
export function yieldVigente(p, dps, fecha, uc) {
  if (!dps || !p || !uc) return true;
  if (!fecha) return false;
  const dias = (Date.parse(uc) - Date.parse(fecha.slice(0, 10))) / 864e5;
  return dias <= 0 || (dias <= 365 && dps / p <= 0.25);
}
