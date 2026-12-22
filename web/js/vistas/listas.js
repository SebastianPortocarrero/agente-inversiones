// Páginas de rankings, favoritos, cartera, calendario de dividendos y sistema de diseño.
import { estado } from '../datos.js';
import { RANKINGS, SECTORES, ordenar } from '../rankings.js';
import { favoritos, alternarFavorito, cartera, guardarCartera, avisar } from '../guardado.js';
import { esc, num, pct, pctSigno, veces, dinero, millones, fecha, claseVar, titulo, vacio } from '../formato.js';

const url = (t) => `#/accion/${encodeURIComponent(t)}`;
const celda = (f) => `<a class="tk" href="${url(f.t)}">${esc(f.t)}</a><span class="sub">${esc(f.n || f.e)}</span>`;
const escuchar = (eventos, fn) => { eventos.forEach((e) => document.addEventListener(e, fn)); return () => eventos.forEach((e) => document.removeEventListener(e, fn)); };

export function rankings(vista, id, params) {
  const r = RANKINGS.find((x) => x.id === id) || RANKINGS[0];
  const sector = params.get('sector') || '';
  const enlace = (rid, s) => `#/rankings/${rid}${s ? `?sector=${encodeURIComponent(s)}` : ''}`;
  const pintar = () => {
    const filas = ordenar(r, sector, 50);
    vista.innerHTML = `<h1>${r.titulo}</h1><p class="tenue" style="margin:6px 0 20px">${r.nota}</p>
      <nav class="pildoras" aria-label="Ranking">${RANKINGS.map((x) => `<a class="pildora ${x === r ? 'activa' : ''}" href="${enlace(x.id, sector)}" ${x === r ? 'aria-current="page"' : ''}>${x.titulo}</a>`).join('')}</nav>
      <div class="filtros" style="margin:18px 0 14px"><label>Sector <select id="r-sec">${SECTORES.map(([v, n]) => `<option value="${esc(v)}" ${v === sector ? 'selected' : ''}>${n}</option>`).join('')}</select></label><span class="mini">${filas.length} acciones</span></div>
      <div class="tarjeta tabla-cont"><table><thead><tr><th>Acción</th><th>${r.titulo.replace(/^(Mayor(es)?|Menor|Más) /, '').replace(/^./, (c) => c.toUpperCase())}</th><th>Precio</th><th>Hoy</th><th class="izq">Sector</th></tr></thead>
      <tbody>${filas.map((f, i) => `<tr><td><span class="tenue num" style="display:inline-block;width:30px">${i + 1}</span><span style="display:inline-block;vertical-align:top">${celda(f)}</span></td><td class="num" style="font-weight:650">${r.fmt(f)}</td>
        <td class="num">${dinero(f.p, f.cur)}</td><td class="num ${claseVar(f.ch)}">${f.ch == null ? '—' : pctSigno(f.ch)}</td><td class="izq">${esc(titulo(f.sec))}</td></tr>`).join('') || '<tr><td colspan="5" class="vacio">Ninguna acción cumple este criterio en el sector.</td></tr>'}</tbody></table></div>`;
    vista.querySelector('#r-sec').addEventListener('change', (e) => { location.hash = enlace(r.id, e.target.value); });
  };
  pintar();
  return escuchar(['precios'], () => { if (document.activeElement?.id !== 'r-sec') pintar(); });
}

export function vistaFavoritos(vista) {
  const pintar = () => {
    const fs = favoritos().map((t) => estado.porTicker.get(t)).filter(Boolean);
    vista.innerHTML = `<h1>Favoritos</h1><p class="tenue" style="margin:6px 0 20px">Se guardan solo en este navegador.</p>
      ${fs.length ? `<div class="tarjeta tabla-cont"><table><thead><tr><th>Acción</th><th>Precio</th><th>Hoy</th><th>12 meses</th><th>P/U</th><th>P/VL</th><th>Div. yield</th><th>ROE</th><th></th></tr></thead>
      <tbody>${fs.map((f) => `<tr><td>${celda(f)}</td><td class="num">${dinero(f.p, f.cur)}</td><td class="num ${claseVar(f.ch)}">${f.ch == null ? '—' : pctSigno(f.ch)}</td><td class="num ${claseVar(f.v12)}">${vacio(f.v12) ? '—' : pctSigno(f.v12, 1)}</td>
        <td class="num">${veces(f.pl)}</td><td class="num">${veces(f.pvp)}</td><td class="num">${pct(f.dy)}</td><td class="num">${pct(f.roe, 1)}</td><td><button type="button" class="quitar" data-q="${esc(f.t)}">Quitar</button></td></tr>`).join('')}</tbody></table></div>
        ${fs.length > 1 ? `<p style="margin-top:16px"><a class="pildora" href="#/comparar/${fs.slice(0, 4).map((f) => encodeURIComponent(f.t)).join(',')}">Comparar ${fs.length > 4 ? 'las 4 primeras' : 'estas acciones'}</a></p>` : ''}`
      : '<div class="tarjeta pad"><div class="vacio">Aún no tienes favoritos. Abre una empresa y pulsa «Favorito».<br><br><a class="pildora" href="#/acciones">Ver todas las acciones</a></div></div>'}`;
    vista.querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', () => alternarFavorito(b.dataset.q)));
  };
  pintar();
  return escuchar(['precios', 'guardado'], pintar);
}

export function vistaCartera(vista) {
  const fx = estado.meta.fx, aSoles = (v, cur) => (cur === 'USD' ? v * fx : v);
  vista.innerHTML = `<h1>Mi cartera</h1><p class="tenue" style="margin:6px 0 20px">Se guarda solo en este navegador y no se envía a ningún servidor. Totales en soles, a S/ ${num(fx, 3)} por dólar.</p>
    <form class="tarjeta pad form-cartera"><label>Acción<input name="t" list="todas" required autocomplete="off" placeholder="FERREYC1"></label><datalist id="todas">${estado.mercado.map((f) => `<option value="${esc(f.t)}">${esc(f.n)}</option>`).join('')}</datalist>
      <label>Cantidad<input name="c" type="number" min="0.0001" step="any" required inputmode="decimal"></label><label>Precio de compra<input name="p" type="number" min="0.0001" step="any" required inputmode="decimal"></label>
      <button class="primario" type="submit">Agregar</button></form><div id="cart"></div>`;
  const caja = vista.querySelector('#cart');
  const pintar = () => {
    const pos = cartera().map((x, i) => ({ ...x, i, f: estado.porTicker.get(x.t) })).filter((x) => x.f);
    if (!pos.length) { caja.innerHTML = '<div class="vacio">Agrega tu primera acción para ver su valor y ganancia.</div>'; return; }
    const val = (x) => aSoles(x.c * x.f.p, x.f.cur), cos = (x) => aSoles(x.c * x.p, x.f.cur), s = (fn) => pos.reduce((a, x) => a + fn(x), 0);
    const V = s(val), C = s(cos), D = s((x) => aSoles(x.c * (x.f.dps || 0), x.f.cur));
    caja.innerHTML = `<div class="cifras"><div class="tarjeta cifra"><div class="l">Valor actual</div><div class="v">${dinero(V)}</div></div>
      <div class="tarjeta cifra"><div class="l">Ganancia o pérdida</div><div class="v ${claseVar(V - C)}">${dinero(V - C)}</div><div class="n">${pctSigno(V / C - 1)} sobre lo invertido</div></div>
      <div class="tarjeta cifra"><div class="l">Dividendos de 12 meses</div><div class="v">${dinero(D)}</div><div class="n">según lo pagado, no es proyección</div></div></div>
      <div class="tarjeta tabla-cont" style="margin-top:16px"><table><thead><tr><th>Acción</th><th>Cantidad</th><th>Compra</th><th>Precio</th><th>Valor (S/)</th><th>Resultado</th><th>Peso</th><th></th></tr></thead><tbody>${pos.map((x) => `<tr><td>${celda(x.f)}</td><td class="num">${num(x.c, x.c % 1 ? 2 : 0)}</td><td class="num">${dinero(x.p, x.f.cur)}</td><td class="num">${dinero(x.f.p, x.f.cur)}</td>
        <td class="num">${num(val(x), 2)}</td><td class="num ${claseVar(x.f.p - x.p)}">${pctSigno(x.f.p / x.p - 1)}</td><td class="num">${pct(val(x) / V, 1)}</td><td><button type="button" class="quitar" data-i="${x.i}">Quitar</button></td></tr>`).join('')}</tbody></table></div>`;
    caja.querySelectorAll('[data-i]').forEach((b) => b.addEventListener('click', () => guardarCartera(cartera().filter((_, i) => i !== +b.dataset.i))));
  };
  vista.querySelector('form').addEventListener('submit', (e) => {
    e.preventDefault();
    const d = new FormData(e.target), t = d.get('t').trim().toUpperCase();
    if (!estado.porTicker.has(t)) { avisar(`No existe la acción ${t} en la BVL`); return; }
    if (guardarCartera([...cartera(), { t, c: +d.get('c'), p: +d.get('p') }])) { e.target.reset(); e.target.t.focus(); } else avisar('Tu navegador no permite guardar datos');
  });
  pintar();
  return escuchar(['precios', 'guardado'], pintar);
}

let cacheDiv;
export async function calendario(vista) {
  cacheDiv ||= await fetch('data/dividendos.json', { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error('No hay calendario de dividendos'); return r.json(); });
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' });
  const grupos = { proximos: cacheDiv.filter((d) => d.corte >= hoy || d.entrega >= hoy).sort((a, b) => a.corte.localeCompare(b.corte)), pasados: cacheDiv.filter((d) => d.corte < hoy).sort((a, b) => b.corte.localeCompare(a.corte)) };
  vista.innerHTML = `<h1>Calendario de dividendos</h1><p class="tenue" style="margin:6px 0 20px">La fecha de corte define quién cobra: si ya pasó, comprar ahora no da derecho a ese dividendo. Fuente: BVL.</p>
    <div class="pildoras" role="group" aria-label="Periodo"><button type="button" class="pildora" data-g="proximos" aria-pressed="true">Por pagarse <span class="conteo">${grupos.proximos.length}</span></button><button type="button" class="pildora" data-g="pasados" aria-pressed="false">Últimos 12 meses <span class="conteo">${grupos.pasados.length}</span></button></div>
    <div class="tarjeta tabla-cont" style="margin-top:16px"><table><thead><tr><th>Acción</th><th>Fecha de corte</th><th>Entrega</th><th>Por acción</th><th>Sobre el precio</th></tr></thead><tbody></tbody></table></div>`;
  const pintar = (g) => { vista.querySelector('tbody').innerHTML = grupos[g].map((d) => { const f = estado.porTicker.get(d.t);
    return `<tr><td>${f ? celda(f) : esc(d.t)}</td><td class="num">${fecha(d.corte)}${g === 'proximos' ? `<span class="sub" style="max-width:none">${d.corte > hoy ? 'corte pendiente' : d.corte === hoy ? 'corte hoy' : 'corte cerrado'}</span>` : ''}</td><td class="num">${fecha(d.entrega)}</td><td class="num">${dinero(d.valor, d.moneda, 4)}</td><td class="num">${f && f.cur === d.moneda ? pct(d.valor / f.p) : '—'}</td></tr>`; }).join('') || '<tr><td colspan="5" class="vacio">La BVL no registra dividendos por pagarse en este momento.</td></tr>'; };
  vista.querySelectorAll('[data-g]').forEach((b) => b.addEventListener('click', () => { vista.querySelectorAll('[data-g]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); pintar(b.dataset.g); }));
  pintar('proximos');
  return null;
}

export function sistema(vista) {
  const col = ['plano', 'superficie', 'superficie-2', 'tinta', 'tinta-2', 'borde', 'acento', 'acento-suave', 'heroe', 'heroe-2', 'sube', 'baja', 'alerta'];
  vista.innerHTML = `<h1>Sistema de diseño</h1><p class="tenue" style="margin:6px 0 24px">Todo el sitio se arma con estos valores, definidos en css/tokens.css.</p>
    <h2>Colores</h2><div class="ind-grid" style="margin:14px 0 32px">${col.map((c) => `<div><div class="muestra" style="background:var(--${c})"></div><code>--${c}</code></div>`).join('')}</div>
    <h2>Tipografía</h2><div style="margin:14px 0 32px;display:grid;gap:8px">${['heroe', 'xl', 'lg', 'md', 'sm', 'xs'].map((t) => `<div style="font-size:var(--t-${t});line-height:1.25">Ferreycorp S/ 4.17 <code class="mini">--t-${t}</code></div>`).join('')}</div>
    <h2>Controles</h2><div style="margin:14px 0;display:flex;flex-wrap:wrap;gap:10px;align-items:center"><button type="button" class="primario">Acción principal</button><button type="button" class="pildora">Píldora</button><button type="button" class="pildora" aria-pressed="true">Píldora activa</button><span class="etq smv">EEFF SMV</span></div>`;
  return null;
}
