// Comparador: hasta 4 acciones lado a lado. La selección vive en la URL (#/comparar/A,B,C)
// para poder compartirla.
import { estado, buscar, accion } from '../datos.js';
import { tarjeta } from '../graficos.js';
import { esc, num, pct, pctSigno, veces, dinero, millones, compacto, titulo, fechaDeEntero, fechaCorta, vacio } from '../formato.js';

const MAX = 4;
const FILAS = [
  ['g', 'Mercado'],
  ['Precio', (f) => dinero(f.p, f.cur)],
  ['Variación 12 meses', (f) => (vacio(f.v12) ? 'N/D' : pctSigno(f.v12, 1))],
  ['Capitalización', (f) => millones(f.mc, 'PEN')],
  ['Negociado por día (90 días)', (f) => (f.liqd ? `S/ ${compacto(f.liqd)}` : 'N/D')],
  ['g', 'Valuación'],
  ['P/U', (f) => veces(f.pl), 'pl', 'min'],
  ['P/VL', (f) => veces(f.pvp), 'pvp', 'min'],
  ['Dividend yield', (f) => pct(f.dy), 'dy', 'max'],
  ['EV/EBITDA', (f) => veces(f.ev_ebitda), 'ev_ebitda', 'min'],
  ['P/Ventas', (f) => veces(f.psr), 'psr', 'min'],
  ['g', 'Rentabilidad'],
  ['ROE', (f) => pct(f.roe, 1), 'roe', 'max'],
  ['ROIC', (f) => pct(f.roic, 1), 'roic', 'max'],
  ['Margen bruto', (f) => pct(f.m_bruto, 1), 'm_bruto', 'max'],
  ['Margen operativo', (f) => pct(f.m_ebit, 1), 'm_ebit', 'max'],
  ['Margen neto', (f) => pct(f.m_neto, 1), 'm_neto', 'max'],
  ['g', 'Solidez'],
  ['Deuda neta/EBITDA', (f) => veces(f.dn_ebitda), 'dn_ebitda', 'min'],
  ['Liquidez corriente', (f) => veces(f.liq), 'liq', 'max'],
  ['g', 'Tamaño (12 meses, en soles)'],
  ['Ingresos', (f) => millones(f.ing, 'PEN')],
  ['Utilidad neta', (f) => millones(f.util, 'PEN')],
  ['g', 'Datos'],
  ['Sector', (f) => esc(titulo(f.sec))],
  ['Fuente de los indicadores', (f) => ({ smv: `EEFF SMV a ${esc(f.ttm || '')}`, ref: 'Referencia externa', min: 'Solo precio' }[f.cob])],
];

export function comparar(vista, lista) {
  const sel = (lista || '').split(',').map((t) => t.trim().toUpperCase()).filter((t) => estado.porTicker.has(t)).slice(0, MAX);
  const ir = (arr) => { location.hash = `#/comparar/${arr.map(encodeURIComponent).join(',')}`; };
  const sugeridas = ['FERREYC1', 'ALICORC1', 'CPACASC1', 'UNACEMC1'].filter((t) => estado.porTicker.has(t));

  vista.innerHTML = `
    <h1>Comparar acciones</h1>
    <p class="tenue" style="margin:6px 0 18px">Elige hasta ${MAX} acciones. Compara sobre todo empresas del mismo sector: un mismo múltiplo no significa lo mismo en una minera que en una eléctrica.</p>
    <div class="filtros">
      <div class="chips">${sel.map((t) => `<span class="chip">${esc(t)}<button type="button" data-quitar="${esc(t)}" aria-label="Quitar ${esc(t)}">×</button></span>`).join('')}</div>
      ${sel.length < MAX ? `<div class="buscador" style="margin:0;max-width:300px"><input type="search" id="c-buscar" placeholder="Agregar acción…" autocomplete="off" aria-label="Agregar acción"><div class="sugerencias" id="c-sug"></div></div>` : ''}
      ${!sel.length && sugeridas.length > 1 ? `<a class="btn" href="#/comparar/${sugeridas.join(',')}">Probar con ${sugeridas.slice(0, 3).join(', ')}…</a>` : ''}
    </div>
    <div id="c-cuerpo"></div>`;

  vista.querySelectorAll('[data-quitar]').forEach((b) => b.addEventListener('click', () => ir(sel.filter((t) => t !== b.dataset.quitar))));
  const campo = vista.querySelector('#c-buscar'), sug = vista.querySelector('#c-sug');
  if (campo) {
    const pintarSug = () => {
      const res = buscar(campo.value, 7).filter((f) => !sel.includes(f.t));
      sug.innerHTML = res.map((f) => `<a href="#" data-t="${esc(f.t)}"><span class="tk">${esc(f.t)}</span><span class="em">${esc(f.n || f.e)}</span></a>`).join('');
      sug.classList.toggle('abierta', !!res.length);
      sug.querySelectorAll('a').forEach((x) => x.addEventListener('click', (e) => { e.preventDefault(); ir([...sel, x.dataset.t]); }));
    };
    campo.addEventListener('input', pintarSug);
    campo.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const p = sug.querySelector('a'); if (p) ir([...sel, p.dataset.t]); } });
  }

  const cuerpo = vista.querySelector('#c-cuerpo');
  if (!sel.length) { cuerpo.innerHTML = '<div class="tarjeta pad"><div class="vacio">Agrega acciones para compararlas.</div></div>'; return null; }

  const pintarTabla = () => {
    const fs = sel.map((t) => estado.porTicker.get(t));
    const mejor = (clave, modo) => {
      const vals = fs.map((f) => f[clave]).filter((v) => !vacio(v) && (modo === 'max' || v > 0));
      if (vals.length < 2) return null;
      return modo === 'max' ? Math.max(...vals) : Math.min(...vals);
    };
    return `<div class="tarjeta tabla-cont"><table>
      <thead><tr><th></th>${fs.map((f) => `<th><a href="#/accion/${encodeURIComponent(f.t)}" style="font-size:14px">${esc(f.t)}</a><span class="sub" style="display:block;font-weight:400">${esc(f.n)}</span></th>`).join('')}</tr></thead>
      <tbody>${FILAS.map(([n, fmt, clave, modo]) => {
        if (n === 'g') return `<tr class="grupo"><td colspan="${fs.length + 1}" style="font-weight:700;color:var(--tinta-2);font-size:11.5px;text-transform:uppercase;letter-spacing:.05em;background:var(--superficie-2)">${fmt}</td></tr>`;
        const m = clave ? mejor(clave, modo) : null;
        return `<tr><td>${n}</td>${fs.map((f) => `<td class="num" ${m !== null && f[clave] === m ? 'style="font-weight:700"' : ''}>${fmt(f)}${m !== null && f[clave] === m ? ' <span class="sube" title="Mejor valor del grupo en este indicador">●</span>' : ''}</td>`).join('')}</tr>`;
      }).join('')}</tbody></table></div>
      <p class="mini" style="margin-top:8px"><span class="sube">●</span> marca el valor más favorable de cada fila según la lectura habitual del indicador (múltiplos más bajos, rentabilidades más altas). No es una recomendación.</p>`;
  };

  cuerpo.innerHTML = `<div id="c-graf"></div><div id="c-tabla" style="margin-top:14px">${pintarTabla()}</div>`;

  // Evolución del precio en base 100 (un solo eje para comparar acciones de precios distintos)
  let activo = true;
  Promise.all(sel.map((t) => accion(t).catch(() => null))).then((detalles) => {
    if (!activo) return;
    const desde = +`${new Date().getFullYear() - 3}${String(new Date().getMonth() + 1).padStart(2, '0')}01`;
    const fechas = new Set();
    const mapas = detalles.map((d) => {
      const m = new Map();
      if (d?.hist) d.hist.d.forEach((dia, i) => { if (dia >= desde) { m.set(dia, d.hist.c[i]); fechas.add(dia); } });
      return m;
    });
    const dias = [...fechas].sort((x, y) => x - y);
    if (dias.length < 5) return;
    const series = mapas.map((m, k) => {
      let base = null, ult = null;
      const valores = dias.map((dia) => {
        const v = m.get(dia);
        if (v != null) { ult = v; if (base === null) base = v; }
        return base === null ? null : (ult / base) * 100;      // sin negociación ese día: se mantiene el último cierre
      });
      return { nombre: sel[k], valores };
    });
    vista.querySelector('#c-graf')?.append(tarjeta({ tipo: 'lineas', titulo: 'Precio en base 100', sub: 'Últimos 3 años; cada acción parte de 100 en su primera cotización del periodo (sin dividendos)',
      xs: dias.map(fechaDeEntero), tiempo: true, series, fmtY: (v) => num(v, 0), fmtTip: (v) => num(v, 1), fmtX: (d) => fechaCorta(d), alto: 300 }));
  });

  const alLlegarPrecios = () => { const c = vista.querySelector('#c-tabla'); if (c) c.innerHTML = pintarTabla(); };
  document.addEventListener('precios', alLlegarPrecios);
  return () => { activo = false; document.removeEventListener('precios', alLlegarPrecios); };
}
