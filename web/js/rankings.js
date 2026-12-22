// Definición única de los rankings: la usan el inicio, los menús y la página de rankings.
import { estado } from './datos.js';
import { pct, veces, millones, compacto, pctSigno, vacio } from './formato.js';

const LIQUIDA = 10000;   // S/ negociados por día (promedio de 90 días): evita precios antiguos
const liquida = (f) => (f.liqd || 0) >= LIQUIDA;

export const RANKINGS = [
  { id: 'capitalizacion', titulo: 'Mayor capitalización', nota: 'Valor de mercado de la empresa, en soles.', clave: 'mc', fmt: (f) => millones(f.mc, 'PEN'), unica: true },
  { id: 'dividendos', titulo: 'Mayor dividend yield', nota: 'Dividendos en efectivo de 12 meses entre el precio. Un valor muy alto puede venir de un pago extraordinario.', clave: 'dy', fmt: (f) => pct(f.dy), si: (f) => liquida(f) && f.dy > 0 && f.dy < 0.5 },
  { id: 'ingresos', titulo: 'Mayores ingresos', nota: 'Ventas de los últimos 12 meses, en soles.', clave: 'ing', fmt: (f) => millones(f.ing, 'PEN'), unica: true },
  { id: 'pu', titulo: 'Menor P/U', nota: 'Años de utilidad que se pagan al comprar. Solo empresas con utilidad.', clave: 'pl', asc: true, fmt: (f) => veces(f.pl), si: (f) => liquida(f) && f.pl >= 1 },
  { id: 'roe', titulo: 'Mayor ROE', nota: 'Utilidad de 12 meses entre el patrimonio.', clave: 'roe', fmt: (f) => pct(f.roe, 1), si: (f) => liquida(f) && f.roe < 2, unica: true },
  { id: 'negociadas', titulo: 'Más negociadas', nota: 'Monto promedio por rueda en los últimos 90 días.', clave: 'liqd', fmt: (f) => `S/ ${compacto(f.liqd)}` },
  { id: 'alzas', titulo: 'Mayores alzas', nota: 'Variación en la última rueda.', clave: 'ch', fmt: (f) => pctSigno(f.ch), si: (f) => f.ch > 0 },
  { id: 'bajas', titulo: 'Mayores bajas', nota: 'Variación en la última rueda.', clave: 'ch', asc: true, fmt: (f) => pctSigno(f.ch), si: (f) => f.ch < 0 },
];
export const SECTORES = [['', 'Todas'], ['Mineras', 'Mineras'], ['Bancos Y Financieras', 'Bancos'], ['Industriales', 'Industriales'], ['Servicios Públicos', 'Servicios públicos'], ['Agrario', 'Agrarias'], ['Seguros', 'Seguros'], ['Diversas', 'Diversas']];

export function ordenar(r, sector = '', n = 5) {
  const vistas = new Set();
  return estado.mercado
    .filter((f) => (!sector || f.sec === sector) && !vacio(f[r.clave]) && (!r.si || r.si(f)))
    .sort((a, b) => (r.asc ? a[r.clave] - b[r.clave] : b[r.clave] - a[r.clave]) || (b.liqd || 0) - (a.liqd || 0))
    // datos de la EMPRESA (ingresos, ROE…): una sola fila aunque tenga varias clases de acciones
    .filter((f) => !r.unica || (!vistas.has(f.e) && vistas.add(f.e)))
    .slice(0, n);
}
