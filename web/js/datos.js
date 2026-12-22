// Carga de datos del sitio + cotizaciones en vivo directo desde la API pública de la BVL.
import { yieldVigente } from './formato.js';

const BVL = 'https://dataondemand.bvl.com.pe/v1';
const INTERVALO_MS = 60000;

export const estado = {
  mercado: [],          // filas de web/data/mercado.json
  porTicker: new Map(),
  meta: {},
  vivo: { ok: false, hora: null, fuente: 'archivo' },
};
const cacheAccion = new Map();

async function json(url) {
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
}

export async function iniciar() {
  const [mercado, meta] = await Promise.all([json('data/mercado.json'), json('data/meta.json')]);
  estado.mercado = mercado.acciones;
  estado.mercado.forEach((f) => { f.p0 = f.p; });
  estado.meta = meta;
  estado.porTicker = new Map(estado.mercado.map((f) => [f.t, f]));
  refrescarCotizaciones();
  setInterval(() => { if (!document.hidden) refrescarCotizaciones(); }, INTERVALO_MS);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refrescarCotizaciones(); });
}

export async function accion(ticker) {
  if (!cacheAccion.has(ticker)) {
    cacheAccion.set(ticker, json(`data/accion/${encodeURIComponent(ticker)}.json`).catch((e) => {
      cacheAccion.delete(ticker);
      throw e;
    }));
  }
  return cacheAccion.get(ticker);
}

// Múltiplos que dependen del precio: se recalculan cada vez que llega una cotización.
export function recalcular(f) {
  const pos = (v) => typeof v === 'number' && v > 0;
  f.pl = pos(f.lpa) && pos(f.p) ? f.p / f.lpa : null;
  f.pvp = pos(f.vpa) && pos(f.p) ? f.p / f.vpa : null;
  f.dy = pos(f.p) && typeof f.dps === 'number' && yieldVigente(f.p, f.dps, f.f, f.uc) ? f.dps / f.p : null;
  // Capitalización, P/Ventas y EV/EBITDA también siguen al precio (la deuda no cambia con él)
  const b = (f.base ||= { p: f.p0, mc: f.mc, psr: f.psr, ev: f.ev_ebitda, dn: f.dn_ebitda });
  if (!pos(b.p) || !pos(f.p)) return;
  const k = f.p / b.p;
  if (pos(b.mc)) f.mc = b.mc * k;
  if (pos(b.psr)) f.psr = b.psr * k;
  if (pos(b.ev) && typeof b.dn === 'number') f.ev_ebitda = (b.ev - b.dn) * k + b.dn;
}

let enCurso = false;
export async function refrescarCotizaciones() {
  if (enCurso) return;
  enCurso = true;
  try {
    const r = await fetch(`${BVL}/stock-quote/market`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sector: '', today: false, companyCode: '', inputCompany: '' }),
    });
    if (!r.ok) throw new Error(r.status);
    const d = await r.json();
    let ultima = null;
    for (const c of d.content || []) {
      const f = estado.porTicker.get(c.nemonico);
      if (!f) continue;
      const p = c.last ?? c.previous;
      if (!(p > 0)) continue;
      f.p = p;
      f.pa = c.previous ?? f.pa;
      f.ch = c.last != null && c.percentageChange != null ? c.percentageChange / 100 : null;
      f.f = (c.lastDate || c.previousDate || f.f || '').slice(0, 10);
      f.hora = c.lastDate || null;
      recalcular(f);
      if (c.lastDate && (!ultima || c.lastDate > ultima)) ultima = c.lastDate;
    }
    estado.vivo = { ok: true, hora: ultima, fuente: 'BVL' };
  } catch (e) {
    estado.vivo = { ...estado.vivo, ok: false };
  } finally {
    enCurso = false;
    document.dispatchEvent(new CustomEvent('precios'));
  }
}

// La BVL entrega la hora en UTC sin zona; se muestra en hora de Lima (UTC−5).
export function horaLima(iso) {
  if (!iso) return null;
  const d = new Date(iso.endsWith('Z') ? iso : `${iso}Z`);
  if (Number.isNaN(+d)) return null;
  return d.toLocaleString('es-PE', { timeZone: 'America/Lima', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export async function hechosEnVivo(rpj) {
  const hoy = new Date();
  const desde = new Date(hoy.getTime() - 400 * 864e5);
  const iso = (d) => d.toISOString().slice(0, 10);
  const r = await fetch(`${BVL}/corporate-actions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rpjCode: rpj, search: '', startDate: iso(desde), endDate: iso(hoy), page: 1, size: 12 }),
  });
  if (!r.ok) throw new Error(r.status);
  const d = await r.json();
  return (d.content || []).map((h) => {
    const temas = (h.codes || []).map((c) => (c.descCodeHHII || '').trim().replace(/\.$/, ''));
    return {
      fecha: (h.registerDate || '').slice(0, 10),
      titulo: (h.observation || '').trim() || temas[0] || 'Hecho de importancia',
      temas,
      docs: (h.documents || []).slice(0, 3).filter((x) => x.path).map((x) => `https://documents.bvl.com.pe${x.path}`),
    };
  });
}

export function buscar(texto, max = 8) {
  const q = texto.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (!q) return [];
  const norm = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const puntuar = (f) => {
    const t = norm(f.t), n = norm(f.n), e = norm(f.e);
    if (t === q) return 0;
    if (t.startsWith(q)) return 1;
    if (n.startsWith(q) || e.startsWith(q)) return 2;
    if (t.includes(q)) return 3;
    if (n.includes(q) || e.includes(q)) return 4;
    return 9;
  };
  return estado.mercado
    .map((f) => [puntuar(f), f])
    .filter(([s]) => s < 9)
    .sort((a, b) => a[0] - b[0] || (b[1].mc || 0) - (a[1].mc || 0))
    .slice(0, max)
    .map(([, f]) => f);
}
