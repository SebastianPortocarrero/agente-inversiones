// Inicio: hero con buscador, cinta de cotizaciones, rankings, índices y balances presentados.
import { estado } from '../datos.js';
import { conectarBuscador } from '../buscador.js';
import { cuerdas } from '../cuerdas.js';
import { RANKINGS, SECTORES, ordenar } from '../rankings.js';
import { esc, num, pctSigno, dinero, fecha, claseVar } from '../formato.js';

const url = (t) => `#/accion/${encodeURIComponent(t)}`;
const PORTADA = ['capitalizacion', 'dividendos', 'ingresos', 'pu', 'roe', 'negociadas'];
let sector = '';

export function inicio(vista) {
  const { meta } = estado;
  const activas = [...estado.mercado].sort((a, b) => (b.liqd || 0) - (a.liqd || 0));
  const itemCinta = (f, oculto) => `<a href="${url(f.t)}" ${oculto ? 'tabindex="-1"' : ''}><span>${esc(f.t)}</span><span data-px="${esc(f.t)}">${dinero(f.p, f.cur)}</span><span data-ch="${esc(f.t)}" class="num ${claseVar(f.ch)}">${f.ch == null ? '—' : pctSigno(f.ch)}</span></a>`;
  const cinta = activas.slice(0, 16);
  const ultimos = (meta.vigilancia?.ultimos || []).slice(0, 8);

  vista.innerHTML = `
    <section class="heroe">
      <canvas aria-hidden="true"></canvas>
      <a class="telon-rotulo" tabindex="-1" aria-hidden="true"></a>
      <div class="heroe-int">
        <h1>Todas las empresas de la Bolsa de Lima</h1>
        <form role="search">
          <div class="campo">
            <input id="heroe-q" type="search" placeholder="Empresa o nemónico" autocomplete="off" aria-label="Buscar empresa o nemónico">
            <button class="primario" type="submit" aria-label="Buscar"><span>Buscar</span><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="8.5" cy="8.5" r="5.5"/><path d="m13 13 4.5 4.5"/></svg></button>
          </div>
          <div class="sugerencias" id="heroe-sug" role="listbox" aria-label="Empresas"></div>
        </form>
        <div class="buscados"><span>Más negociadas:</span>${activas.slice(0, 5).map((f) => `<a class="ficha" href="${url(f.t)}">${esc(f.n || f.t)}</a>`).join('')}
          <a class="avanzada" href="#/acciones">Búsqueda avanzada</a></div>
      </div>
      <div class="heroe-clave">Pasa la mano por las cuerdas: cada una es una empresa</div>
    </section>
    <nav class="cinta" aria-label="Cotizaciones de las acciones más negociadas"><div class="cinta-pista">
      ${cinta.map((f) => itemCinta(f)).join('')}<div aria-hidden="true" style="display:flex">${cinta.map((f) => itemCinta(f, true)).join('')}</div></div></nav>

    <div class="cont">
      <section aria-labelledby="t-rank">
        <div class="cab-rank"><h2 id="t-rank">Rankings de empresas</h2>
          <div class="pildoras" role="group" aria-label="Sector">${SECTORES.slice(0, 5).map(([v, n]) => `<button type="button" class="pildora" data-sec="${esc(v)}" aria-pressed="${v === sector}">${n}</button>`).join('')}</div></div>
        <div class="rejilla g3" id="rankings"></div>
      </section>

      <section aria-labelledby="t-ind">
        <div class="cab-rank"><h2 id="t-ind">Índices del mercado</h2></div>
        <div class="indices" style="margin-top:0">${(meta.indices || []).map((i) => `<div class="tarjeta pad indice"><div class="nom">${esc(i.nombre)}</div><div class="val">${num(i.valor, 2)}</div>
          <div class="num ${claseVar(i.var)}" style="font-weight:600">${pctSigno(i.var)} <span class="mini">${fecha(i.fecha)}</span></div></div>`).join('')}</div>
      </section>

      ${ultimos.length ? `<section aria-labelledby="t-bal">
        <div class="cab-rank"><h2 id="t-bal">Últimos balances presentados</h2></div>
        <div class="tarjeta tabla-cont"><table><thead><tr><th>Empresa</th><th class="izq">Periodo</th><th class="izq">Presentado</th><th class="izq">Estado</th><th class="izq">Aviso</th></tr></thead>
          <tbody>${ultimos.map((u) => `<tr><td><a class="tk" href="${url(u.ticker)}">${esc(estado.porTicker.get(u.ticker)?.n || u.ticker)}</a><span class="sub">${esc(u.ticker)}</span></td>
            <td class="izq">${esc(u.periodo)}</td><td class="izq num">${fecha(u.fecha)}</td><td class="izq">${u.incorporado ? '<span class="estado ok">✓ Incorporado</span>' : '<span class="estado cerca">◷ Pendiente</span>'}</td>
            <td class="izq">${u.doc ? `<a href="${esc(u.doc)}" target="_blank" rel="noopener">Ver documento</a>` : '—'}</td></tr>`).join('')}</tbody></table></div></section>` : ''}
    </div>`;

  const pintarRankings = () => {
    vista.querySelector('#rankings').innerHTML = PORTADA.map((id) => {
      const r = RANKINGS.find((x) => x.id === id), filas = ordenar(r, sector);
      return `<article class="ranking"><h3>${r.titulo}</h3><ol>${filas.map((f, i) => `<li><a href="${url(f.t)}"><span class="pos">${i + 1}</span>
        <span style="min-width:0"><span class="tk">${esc(f.t)}</span><span class="em">${esc(f.n || f.e)}</span></span><span class="v">${r.fmt(f)}</span></a></li>`).join('') || '<li class="vacio">Sin empresas con este dato en el sector</li>'}</ol>
        <a class="mas" href="#/rankings/${id}${sector ? `?sector=${encodeURIComponent(sector)}` : ''}">Ver ranking completo</a></article>`;
    }).join('');
  };
  vista.querySelectorAll('[data-sec]').forEach((b) => b.addEventListener('click', () => {
    sector = b.dataset.sec;
    vista.querySelectorAll('[data-sec]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    pintarRankings();
  }));
  pintarRankings();
  const telon = cuerdas(vista.querySelector('.heroe canvas'), vista.querySelector('.telon-rotulo'));
  conectarBuscador({ campo: vista.querySelector('#heroe-q'), lista: vista.querySelector('#heroe-sug'), form: vista.querySelector('.heroe form'), alMarcar: (r, t) => telon.buscar(r, t) });
  const frenar = frenarCinta(vista.querySelector('.cinta'));
  document.addEventListener('precios', pintarRankings);
  return () => { telon.soltar(); frenar(); document.removeEventListener('precios', pintarRankings); };
}

/** La cinta no se detiene en seco: desacelera al pasar el cursor y vuelve a tomar velocidad. */
function frenarCinta(cinta) {
  const anim = cinta.querySelector('.cinta-pista').getAnimations()[0];
  let v = 1, meta = 1, id = 0;
  const paso = () => { v += (meta - v) * 0.07; if (Math.abs(meta - v) < 0.004) v = meta; anim.playbackRate = v; id = v === meta ? 0 : requestAnimationFrame(paso); };
  const ir = (m) => () => { meta = m; if (anim && !id) id = requestAnimationFrame(paso); };
  cinta.addEventListener('pointerenter', ir(0)); cinta.addEventListener('pointerleave', ir(1)); cinta.addEventListener('focusin', ir(0)); cinta.addEventListener('focusout', ir(1));
  return () => cancelAnimationFrame(id);
}
