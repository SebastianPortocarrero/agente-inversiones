// Listado y filtro de todas las acciones (screener).
import { estado } from '../datos.js';
import { esc, pct, pctSigno, veces, dinero, millones, compacto, claseVar, titulo, vacio } from '../formato.js';

const COLS = [
  ['t', 'Acción', null],
  ['p', 'Precio', (f) => dinero(f.p, f.cur)],
  ['ch', 'Hoy', (f) => (f.ch == null ? '—' : pctSigno(f.ch)), (f) => claseVar(f.ch)],
  ['v12', '12 meses', (f) => (vacio(f.v12) ? '—' : pctSigno(f.v12, 1)), (f) => claseVar(f.v12)],
  ['pl', 'P/U', (f) => veces(f.pl)],
  ['pvp', 'P/VL', (f) => veces(f.pvp)],
  ['dy', 'Div. yield', (f) => pct(f.dy)],
  ['roe', 'ROE', (f) => pct(f.roe, 1)],
  ['m_neto', 'Margen neto', (f) => pct(f.m_neto, 1)],
  ['dn_ebitda', 'Deuda neta/EBITDA', (f) => veces(f.dn_ebitda)],
  ['mc', 'Capitalización', (f) => millones(f.mc, 'PEN')],
  ['liqd', 'Negociado/día', (f) => (f.liqd ? `S/ ${compacto(f.liqd)}` : '—')],
];
const ETQ = { smv: ['smv', 'EEFF SMV'], ref: ['', 'Referencia'], min: ['', 'Solo precio'] };

// El filtro se conserva al volver desde una ficha
const filtro = { q: '', sector: '', cob: '', liquidas: true, orden: 'mc', asc: false };

export function acciones(vista, params) {
  filtro.sector = params.get('sector') || '';       // el sector vive en la URL: se comparte y funciona con «atrás»

  const sectores = [...new Set(estado.mercado.map((f) => f.sec).filter(Boolean))].sort();
  vista.innerHTML = `
    <h1>Acciones de la Bolsa de Lima</h1>
    <p class="tenue" style="margin:6px 0 18px">Ordena por cualquier columna. Los múltiplos se recalculan con la última cotización.</p>
    <div class="filtros">
      <input type="search" id="f-q" placeholder="Filtrar por nombre o nemónico" value="${esc(filtro.q)}" aria-label="Filtrar por nombre o nemónico">
      <select id="f-sector" aria-label="Sector"><option value="">Todos los sectores</option>
        ${sectores.map((s) => `<option value="${esc(s)}" ${s === filtro.sector ? 'selected' : ''}>${esc(titulo(s))}</option>`).join('')}</select>
      <select id="f-cob" aria-label="Cobertura">
        <option value="">Toda la cobertura</option>
        <option value="smv" ${filtro.cob === 'smv' ? 'selected' : ''}>Con EEFF de SMV</option>
        <option value="fund" ${filtro.cob === 'fund' ? 'selected' : ''}>Con indicadores</option>
      </select>
      <label><input type="checkbox" id="f-liq" ${filtro.liquidas ? 'checked' : ''}> Solo con negociación reciente</label>
      <span class="mini" id="f-n" style="margin-left:auto"></span>
    </div>
    <div class="tarjeta tabla-cont" style="max-height:74vh;overflow-y:auto">
      <table id="tabla">
        <thead><tr>${COLS.map(([k, n]) => `<th class="orden" data-k="${k}" tabindex="0" role="columnheader">${esc(n)}</th>`).join('')}</tr></thead>
        <tbody></tbody>
      </table>
    </div>
    <p class="mini" style="margin-top:10px"><span class="etq smv">EEFF SMV</span> indicadores propios desde estados financieros oficiales · <span class="etq">Referencia</span> indicadores de una fuente externa (TradingView) · <span class="etq">Solo precio</span> precio y dividendos de la BVL.</p>`;

  const cuerpo = vista.querySelector('tbody');
  const pintar = () => {
    const q = filtro.q.trim().toLowerCase();
    let filas = estado.mercado.filter((f) => (!q || f.t.toLowerCase().includes(q) || (f.n || '').toLowerCase().includes(q) || f.e.toLowerCase().includes(q))
      && (!filtro.sector || f.sec === filtro.sector)
      && (!filtro.cob || (filtro.cob === 'smv' ? f.cob === 'smv' : f.cob !== 'min'))
      && (!filtro.liquidas || (f.liqd || 0) > 0));
    const k = filtro.orden;
    filas = filas.sort((a, b) => {
      const x = a[k], y = b[k];
      if (vacio(x) && vacio(y)) return 0;
      if (vacio(x) || x === '') return 1;
      if (vacio(y) || y === '') return -1;
      const c = typeof x === 'string' ? x.localeCompare(y) : x - y;
      return filtro.asc ? c : -c;
    });
    vista.querySelector('#f-n').textContent = `${filas.length} acciones`;
    vista.querySelectorAll('th.orden').forEach((th) => {
      if (th.dataset.k === k) th.setAttribute('aria-sort', filtro.asc ? 'ascending' : 'descending'); else th.removeAttribute('aria-sort');
    });
    cuerpo.innerHTML = filas.map((f) => `<tr>
      <td><a class="tk" href="#/accion/${encodeURIComponent(f.t)}">${esc(f.t)}</a> <span class="etq ${ETQ[f.cob][0]}">${ETQ[f.cob][1]}</span>
        <span class="sub">${esc(f.n || f.e)} · ${esc(titulo(f.sec))}</span></td>
      ${COLS.slice(1).map(([, , fmt, cls]) => `<td class="num ${cls ? cls(f) : ''}">${fmt(f)}</td>`).join('')}</tr>`).join('')
      || `<tr><td colspan="${COLS.length}" class="vacio">Ninguna acción cumple el filtro.</td></tr>`;
  };

  const ordenar = (th) => {
    const k = th.dataset.k;
    if (filtro.orden === k) filtro.asc = !filtro.asc; else { filtro.orden = k; filtro.asc = k === 't' || k === 'pl' || k === 'pvp' || k === 'dn_ebitda'; }
    pintar();
  };
  vista.querySelectorAll('th.orden').forEach((th) => {
    th.addEventListener('click', () => ordenar(th));
    th.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ordenar(th); } });
  });
  vista.querySelector('#f-q').addEventListener('input', (e) => { filtro.q = e.target.value; pintar(); });
  vista.querySelector('#f-sector').addEventListener('change', (e) => { filtro.sector = e.target.value; history.replaceState(null, '', `#/acciones${filtro.sector ? `?sector=${encodeURIComponent(filtro.sector)}` : ''}`); pintar(); });
  vista.querySelector('#f-cob').addEventListener('change', (e) => { filtro.cob = e.target.value; pintar(); });
  vista.querySelector('#f-liq').addEventListener('change', (e) => { filtro.liquidas = e.target.checked; pintar(); });
  pintar();
  document.addEventListener('precios', pintar);
  return () => document.removeEventListener('precios', pintar);
}
