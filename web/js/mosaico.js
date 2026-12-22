// Mosaico de indicadores: en cada grupo, uno o dos principales en grande y el resto en cajas chicas.
import { formatear, GRUPOS } from './indicadores.js';
import { esc, vacio } from './formato.js';

// Candidatos a caja grande, por orden. Gana el primero que tenga historia; si ninguno la tiene
// (empresas de referencia), el primero con valor. Así un banco y una minera usan la misma regla.
const PRINCIPALES = {
  'Valuación': ['pl', 'pvp', 'dy'],
  Rentabilidad: ['roe', 'm_neto', 'roa'],
  Banca: ['morosidad', 'nim'],
  Seguros: ['siniestralidad', 'margen_tecnico'],
  Endeudamiento: ['dn_ebitda', 'dn_pat', 'cobertura', 'apalancamiento', 'pas_act'],
  Liquidez: ['liq'],
  'Por acción': ['lpa', 'dpa'],
};
const IGUALES = new Set(['Crecimiento', 'Precio de referencia']);   // pares sin jerarquía entre sí

const conHistoria = (i) => (i.serie?.valores.filter((v) => !vacio(v)).length || 0) > 2;

function elegir(grupo, items, plano) {
  if (IGUALES.has(grupo) && items.length === 2) return items;
  const cand = (PRINCIPALES[grupo] || []).map((k) => items.find((i) => i.key === k)).filter((i) => i && i.valor !== null);
  const orden = [...cand.filter(conHistoria), ...cand.filter((i) => !conHistoria(i)), ...items];
  return [...new Set(orden)].slice(0, items.length >= 8 || plano ? 2 : 1);
}

/** Reparte n cajas en filas parejas de hasta `max`: 7 de 3 en 3 → 3, 2, 2. Todas las filas quedan llenas. */
function repartir(n, max, minFilas = 1) {
  const filas = Math.min(n, Math.max(Math.ceil(n / max), minFilas));
  const out = [];
  for (let f = 0; f < filas; f++) {
    const c = Math.floor(n / filas) + (f < n % filas ? 1 : 0);
    for (let k = 0; k < c; k++) out.push({ ancho: 60 / c, fin: k === c - 1 });
  }
  return out;
}

/** Medidas de cada caja para 2, 3 y 4 por fila: clases y variables que usa el CSS. */
export function medidas(n, minFilas) {
  const r = { 2: repartir(n, 2), 3: repartir(n, 3, minFilas), 4: repartir(n, 4, minFilas) };
  return Array.from({ length: n }, (_, i) => ({
    clase: `${r[2][i].fin ? ' fin-fila fin2' : ''}${r[3][i].fin ? ' fin3' : ''}${r[4][i].fin ? ' fin4' : ''}`,
    estilo: `--m2:${r[2][i].ancho};--m3:${r[3][i].ancho};--m4:${r[4][i].ancho}`,
  }));
}

export function historia(i) {
  const { xs, valores } = i.serie, n = valores.length, W = 100, H = 34;
  const ok = valores.map((v, k) => [k, v]).filter(([, v]) => !vacio(v));
  const barras = i.serieTipo === 'barras';
  const vs = ok.map(([, v]) => v), min = Math.min(...vs, ...(barras ? [0] : [])), max = Math.max(...vs, ...(barras ? [0] : []));
  const y = (v) => +(max === min ? H / 2 : 2 + (H - 4) * (1 - (v - min) / (max - min))).toFixed(2);
  let d;
  if (barras) {
    const paso = W / n;
    d = ok.map(([k, v]) => `<rect x="${(k * paso).toFixed(2)}" width="${(paso * 0.72).toFixed(2)}" y="${Math.min(y(v), y(0))}" height="${Math.max(Math.abs(y(v) - y(0)), 0.5).toFixed(2)}" fill="currentColor"/>`).join('');
  } else {
    const x = (k) => +((k / (n - 1)) * W).toFixed(2);
    // donde falta un trimestre la línea se corta: no se inventa el tramo
    const linea = ok.map(([k, v], j) => `${j && ok[j - 1][0] === k - 1 ? 'L' : 'M'}${x(k)} ${y(v)}`).join('');
    const [ku, vu] = ok[ok.length - 1];
    d = `<path d="${linea}" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
      <path d="M${x(ku)} ${y(vu)}h.001" stroke="currentColor" stroke-width="7" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`;
  }
  const tramo = `${xs[ok[0][0]]} a ${xs[ok[ok.length - 1][0]]}`;
  return `<span class="historia"><svg${barras ? ` class="barras" style="--n:${n}"` : ''} viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${d}</svg><span class="tramo">${esc(i.serieNombre ? `${i.serieNombre}, ${tramo}` : tramo)}</span></span>`;
}

const ICONO = '<svg class="graf-ico" width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1.5 1.5v11h11"/><path d="m4 8.5 2.5-3 2 1.8L12 3.5"/></svg>';

const caja = (i, cur, m, grande) => `<button type="button" class="ind${grande ? ' principal' : ''}${m.clase}" data-key="${i.key}" style="${m.estilo}">
  <span class="l"><span>${esc(i.nombre).replaceAll('/', '/<wbr>')}${i.externo ? ' <span class="ext" title="Dato de una fuente externa">ref</span>' : ''}</span>${!grande && conHistoria(i) ? ICONO : ''}</span>
  <span class="v ${i.valor === null ? 'nd' : ''}">${formatear(i, cur)}</span>${grande && conHistoria(i) ? historia(i) : ''}
</button>`;

export function mosaico(lista, cur) {
  const grupos = GRUPOS.map((g) => ({ g, items: lista.filter((i) => i.grupo === g) })).filter((x) => x.items.length);
  const chicos = grupos.filter((x) => x.items.length < 4), mg = medidas(chicos.length);
  return `<div class="ind-rejilla">${grupos.map(({ g, items }) => {
    // sin ninguna historia que dibujar, los principales van en una fila arriba y no en una columna medio vacía
    const plano = items.length >= 4 && !items.some(conHistoria);
    const grandes = elegir(g, items, plano), resto = items.filter((i) => !grandes.includes(i));
    const m = mg[chicos.findIndex((x) => x.g === g)];
    const a = medidas(grandes.length), b = medidas(resto.length, plano ? 1 : grandes.length + 1);
    return `<div class="grupo-ind ${m ? `chico${m.clase}` : plano ? 'ancho plano' : 'ancho'}${m && grandes.length === 2 ? ' iguales' : ''}"${m ? ` style="${m.estilo}"` : ''}><h3>${g}</h3><div class="pano">
      <div class="pano-principal">${grandes.map((i, k) => caja(i, cur, a[k], true)).join('')}</div>
      ${resto.length ? `<div class="pano-resto">${resto.map((i, k) => caja(i, cur, b[k])).join('')}</div>` : ''}</div></div>`;
  }).join('')}</div>`;
}
