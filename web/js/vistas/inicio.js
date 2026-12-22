// Inicio: hero con buscador, cinta de cotizaciones, rankings, índices y balances presentados.
import { estado } from '../datos.js';
import { conectarBuscador } from '../buscador.js';
import { cuerdas } from '../cuerdas.js';
import { RANKINGS, SECTORES, ordenar } from '../rankings.js';
import { esc, num, pctSigno, dinero, fecha, claseVar } from '../formato.js';

const url = (t) => `#/accion/${encodeURIComponent(t)}`;
const PORTADA = ['capitalizacion', 'dividendos', 'ingresos', 'pu', 'roe', 'negociadas'];
const FILAS = 8;
let sector = '', elegido = PORTADA[0];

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

    <div class="cont hilada">
      <div class="guia" aria-hidden="true"><i></i></div>
      <section aria-labelledby="t-rank">
        <div class="cab-rank"><h2 id="t-rank">Rankings de empresas</h2>
          <div class="pildoras" role="group" aria-label="Sector">${SECTORES.slice(0, 5).map(([v, n]) => `<button type="button" class="pildora" data-sec="${esc(v)}" aria-pressed="${v === sector}">${n}</button>`).join('')}</div></div>
        <div class="ranking" id="rankings">
          <div class="ranking-menu" role="group" aria-label="Ranking"><span class="marca-hilo" aria-hidden="true"></span>${PORTADA.map((id) => `<button type="button" data-rank="${id}" aria-pressed="${id === elegido}">${RANKINGS.find((x) => x.id === id).titulo}</button>`).join('')}</div>
          <div class="ranking-lista"><ol>${Array.from({ length: FILAS }, (_, i) => `<li><a><span class="pos">${i + 1}</span><span class="quien"><span class="tk"></span><span class="em"></span></span><span class="hebra" aria-hidden="true"><i></i></span><span class="v"></span></a></li>`).join('')}</ol>
            <p class="vacio" hidden>Sin empresas con este dato en el sector</p><a class="mas">Ver ranking completo</a></div>
        </div>
      </section>

      <section aria-labelledby="t-ind">
        <div class="cab-rank"><h2 id="t-ind">Índices del mercado</h2></div>
        <div class="indices">${(meta.indices || []).map((i) => `<div class="indice"><div class="nom">${esc(i.nombre)}</div><div class="val">${num(i.valor, 2)}</div>
          <div class="num ${claseVar(i.var)}" style="font-weight:600">${pctSigno(i.var)} <span class="mini">${fecha(i.fecha)}</span></div></div>`).join('')}</div>
      </section>

      ${ultimos.length ? `<section aria-labelledby="t-bal">
        <div class="cab-rank"><h2 id="t-bal">Últimos balances presentados</h2></div>
        <div class="tabla-cont"><table><thead><tr><th>Empresa</th><th class="izq">Periodo</th><th class="izq">Presentado</th><th class="izq">Estado</th><th class="izq">Aviso</th></tr></thead>
          <tbody>${ultimos.map((u) => `<tr><td><a class="tk" href="${url(u.ticker)}">${esc(estado.porTicker.get(u.ticker)?.n || u.ticker)}</a><span class="sub">${esc(u.ticker)}</span></td>
            <td class="izq">${esc(u.periodo)}</td><td class="izq num">${fecha(u.fecha)}</td><td class="izq">${u.incorporado ? '<span class="estado ok">✓ Incorporado</span>' : '<span class="estado cerca">◷ Pendiente</span>'}</td>
            <td class="izq">${u.doc ? `<a href="${esc(u.doc)}" target="_blank" rel="noopener">Ver documento</a>` : '—'}</td></tr>`).join('')}</tbody></table></div></section>` : ''}
    </div>`;

  // Las filas no se vuelven a crear: el texto se funde y cada hebra se estira de su largo anterior al nuevo.
  const caja = vista.querySelector('#rankings'), filasDom = [...caja.querySelectorAll('li')], marca = caja.querySelector('.marca-hilo');
  let espera = 0;
  const textos = () => {
    const r = RANKINGS.find((x) => x.id === elegido), filas = ordenar(r, sector, FILAS);
    filasDom.forEach((li, i) => {
      const f = filas[i]; li.hidden = !f; if (!f) return;
      li.firstChild.href = url(f.t); li.querySelector('.tk').textContent = f.n || f.e; li.querySelector('.em').textContent = f.t; li.querySelector('.v').textContent = r.fmt(f);
    });
    caja.querySelector('.vacio').hidden = filas.length > 0;
    caja.querySelector('.mas').href = `#/rankings/${elegido}${sector ? `?sector=${encodeURIComponent(sector)}` : ''}`;
  };
  const hebras = () => {
    const r = RANKINGS.find((x) => x.id === elegido), v = ordenar(r, sector, FILAS).map((f) => Math.abs(f[r.clave])), tope = Math.max(...v);
    filasDom.forEach((li, i) => li.style.setProperty('--largo', v[i] ? (v[i] / tope).toFixed(4) : 0));   // desde cero: el largo es proporcional al valor
  };
  const marcar = () => { const b = caja.querySelector(`[data-rank="${elegido}"]`); marca.style.transform = `translateY(${b.offsetTop + b.offsetHeight / 2}px)`; };
  const cambiar = () => {
    vista.querySelectorAll('[data-sec]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.sec === sector)));
    caja.querySelectorAll('[data-rank]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.rank === elegido)));
    marcar(); hebras(); caja.classList.add('cambiando'); clearTimeout(espera);
    espera = setTimeout(() => { textos(); caja.classList.remove('cambiando'); }, 180);
  };
  const alLlegarPrecios = () => { if (!caja.classList.contains('cambiando')) { textos(); hebras(); } };
  vista.querySelectorAll('[data-sec]').forEach((b) => b.addEventListener('click', () => { sector = b.dataset.sec; cambiar(); }));
  caja.querySelectorAll('[data-rank]').forEach((b) => b.addEventListener('click', () => { elegido = b.dataset.rank; cambiar(); b.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); }));
  textos(); marcar();
  const alVerse = new IntersectionObserver(([x]) => { if (x.isIntersecting) { hebras(); alVerse.disconnect(); } }, { threshold: 0.15 }); alVerse.observe(caja);
  const soltarGuia = bajarGuia(vista.querySelector('.hilada')), alMedir = new ResizeObserver(marcar); alMedir.observe(caja);
  const telon = cuerdas(vista.querySelector('.heroe canvas'), vista.querySelector('.telon-rotulo'));
  conectarBuscador({ campo: vista.querySelector('#heroe-q'), lista: vista.querySelector('#heroe-sug'), form: vista.querySelector('.heroe form'), alMarcar: (r, t) => telon.buscar(r, t) });
  const frenar = frenarCinta(vista.querySelector('.cinta'));
  document.addEventListener('precios', alLlegarPrecios);
  return () => { telon.soltar(); frenar(); soltarGuia(); alVerse.disconnect(); alMedir.disconnect(); clearTimeout(espera); document.removeEventListener('precios', alLlegarPrecios); };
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

/** El hilo que baja del quipu y une las secciones: desciende con la lectura y ata un nudo en cada título. */
function bajarGuia(cont) {
  const hilo = cont.querySelector('.guia i'), titulos = [...cont.querySelectorAll('h2')];
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let y = 0, antes = 0, id = 0;
  const paso = (ahora) => {
    id = 0; const caja = cont.getBoundingClientRect(), alto = cont.offsetHeight;
    const abajo = scrollY + innerHeight >= document.documentElement.scrollHeight - 4;
    const meta = Math.max(y, abajo || quieto ? alto : Math.min(alto, innerHeight * 0.82 - caja.top));   // nunca vuelve a subir
    const dt = Math.min(0.05, (ahora - (antes || ahora)) / 1000); antes = ahora;
    y = quieto ? meta : y + (meta - y) * (1 - Math.exp(-4.5 * dt)); if (meta - y < 0.4) y = meta;
    hilo.style.transform = `translate3d(0,${(y - alto).toFixed(1)}px,0)`;
    titulos.forEach((t) => { if (t.getBoundingClientRect().top - caja.top + 24 < y) t.classList.add('atado'); });
    if (y < meta) id = requestAnimationFrame(paso); else antes = 0;
  };
  const pedir = () => { if (!id) id = requestAnimationFrame(paso); };
  addEventListener('scroll', pedir, { passive: true }); const ro = new ResizeObserver(pedir); ro.observe(cont);
  return () => { removeEventListener('scroll', pedir); ro.disconnect(); cancelAnimationFrame(id); };
}
