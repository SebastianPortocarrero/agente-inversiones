// Ficha de una acción: precio, indicadores con su explicación, resultados, deuda,
// dividendos, estados financieros, pares del sector, empresa y hechos de importancia.
import { estado, accion, hechosEnVivo, horaLima } from '../datos.js';
import { calcular, formatear, formatoSerie } from '../indicadores.js';
import { grafico, visor, lineas, barras } from '../graficos.js';
import { abrirPanel } from '../panel.js';
import { esFavorito, alternarFavorito, avisar } from '../guardado.js';
import { mosaico } from '../mosaico.js';
import { checklist } from '../checklist.js';
import { plegable } from '../plegado.js';
import {
  esc, num, pct, pctSigno, veces, dinero, millones, mm, compacto, fecha, fechaDeEntero, fechaCorta, claseVar, titulo, vacio, ND, tipoEeff,
} from '../formato.js';

const ICONO_AVISO = '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9 2.2 16.3 15H1.7L9 2.2Z"/><path d="M9 7.2v3.6M9 13v.1"/></svg>';
const ICONO_INFO = '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="9" cy="9" r="7"/><path d="M9 8v4.5M9 5.4v.1"/></svg>';
const RANGOS = [['1M', 31], ['6M', 183], ['1A', 366], ['5A', 1830], ['Máx', 1e6]];

export async function empresa(vista, ticker) {
  vista.innerHTML = '<div class="cargando">Cargando…</div>'; vista.classList.add('ficha');
  let a;
  try { a = await accion(ticker); } catch (e) {
    vista.innerHTML = `<div class="cargando">No encontramos la acción <strong>${esc(ticker)}</strong>.<br><br><a class="btn" href="#/acciones">Ver todas las acciones</a></div>`;
    return null;
  }
  const fila = () => estado.porTicker.get(ticker) || a.snapshot;
  const cur = a.moneda, smv = a.cobertura === 'smv', f = a.fund, me = f?.moneda;
  const pendientes = (estado.meta.vigilancia?.pendientes || {})[ticker] || a.pendientes || [];
  document.title = `${ticker} · ${a.nombre} — Quipu`;

  const anclas = [['cotizacion', 'Cotización'], ['indicadores', 'Indicadores'], ...(smv ? [['checklist', 'Checklist']] : []),
    ...(smv ? [['resultados', 'Resultados'], ['solidez', 'Deuda y rentabilidad']] : []),
    ['dividendos', 'Dividendos'], ...(smv ? [['eeff', 'Estados financieros']] : []),
    ['sector', 'Sector'], ['empresa', 'Empresa'], ['hechos', 'Hechos de importancia']];

  vista.innerHTML = `
    <div class="miga"><a href="#/acciones">Acciones</a> › ${esc(titulo(a.sector))}</div>
    <div class="ficha-cab">
      <div>
        <h1>${esc(a.nombre)} <span class="tenue">${esc(ticker)}</span></h1>
        <div class="meta">
          <span>${esc(a.empresa)}</span><span>·</span><span>${esc(titulo(a.sector))}</span><span>·</span><span>Cotiza en ${cur === 'USD' ? 'dólares' : 'soles'}</span>
          ${smv ? `<span class="etq smv">EEFF SMV a ${esc(f.ttm[f.ttm.length - 1].label)}</span>` : a.cobertura === 'ref' ? '<span class="etq">Indicadores de referencia</span>' : '<span class="etq">Solo precio y dividendos</span>'}
        </div>
        <div class="acciones-ficha"><button type="button" class="pildora" id="b-fav"></button><a class="pildora" href="#/comparar/${encodeURIComponent(ticker)}">Comparar</a><button type="button" class="pildora" id="b-comp">Compartir</button></div>
      </div>
      <div class="precio-grande" id="precio"></div>
    </div>
    <div class="cifras" id="cifras"></div>
    <div id="avisos"></div>
    <nav class="anclas" aria-label="Secciones de la ficha">${anclas.map(([id, n]) => `<a href="#/accion/${encodeURIComponent(ticker)}" data-ancla="${id}">${n}</a>`).join('')}</nav>

    <section class="seccion" id="cotizacion">
      <div class="cab"><h2>Cotización</h2>
        <div class="der segmento" role="group" aria-label="Periodo">${RANGOS.map(([n], i) => `<button type="button" data-r="${i}" aria-pressed="${i === 2}">${n}</button>`).join('')}</div></div>
      <div class="pano cot"><div class="cot-datos" id="cot-sub"></div><div class="celda"><div class="lienzo" id="cot-lienzo"></div></div></div>
      <p class="mini nota">Cierres diarios de la BVL, sin ajustar por dividendos ni por entrega de acciones liberadas.</p>
    </section>

    <section class="seccion" id="indicadores">
      <div class="cab"><h2>Indicadores fundamentales</h2>
        <span class="sub">${smv ? `Calculados con los EEFF ${tipoEeff(f.tipo_eeff)} de SMV (12 meses a ${esc(f.ttm[f.ttm.length - 1].label)}) y el precio vigente. Toca un indicador para ver su fórmula, sus datos y su historia.` : 'Indicadores con datos de TradingView, sin verificar por Quipu. Toca uno para ver de dónde sale.'}</span></div>
      <div id="ind" class="indicadores"></div>
    </section>

    ${smv ? checklist(f, a) : ''}
    ${smv ? `
    <section class="seccion" id="resultados">
      <div class="cab"><h2>Resultados</h2><span class="sub">Millones de ${me === 'USD' ? 'dólares' : 'soles'}</span>
        <div class="der segmento" role="group" aria-label="Periodicidad" id="per-res">
          <button type="button" data-p="anual" aria-pressed="true">Anual</button>
          <button type="button" data-p="ttm" aria-pressed="false">12 meses</button>
          <button type="button" data-p="trimestres" aria-pressed="false">Trimestral</button></div></div>
      <div id="res-graf"></div>
    </section>
    <section class="seccion" id="solidez">
      <div class="cab"><h2>${f.tipo_financiera === 'banco' ? 'Rentabilidad y cartera' : f.tipo_financiera === 'seguro' ? 'Rentabilidad y negocio asegurador' : 'Deuda y rentabilidad'}</h2><span class="sub">Evolución trimestre a trimestre</span></div>
      <div id="sol-graf"></div>
    </section>` : ''}

    <section class="seccion" id="dividendos">
      <div class="cab"><h2>Dividendos</h2><span class="sub">Registro de beneficios de la BVL</span></div>
      <div class="pano par" id="div-cont"></div>
    </section>

    ${smv ? `
    <section class="seccion" id="eeff">
      <div class="cab"><h2>Estados financieros</h2><span class="sub">Millones de ${me === 'USD' ? 'dólares' : 'soles'} · fuente SMV</span>
        <div class="der segmento" role="group" aria-label="Periodicidad" id="per-eeff">
          <button type="button" data-p="trimestres" aria-pressed="true">Trimestral</button>
          <button type="button" data-p="anual" aria-pressed="false">Anual</button>
          <button type="button" data-p="ttm" aria-pressed="false">12 meses</button></div></div>
      <div class="pano"><div class="tabla-cont" id="eeff-tabla" tabindex="0" role="region" aria-label="Estados financieros"></div></div>
    </section>` : ''}

    <section class="seccion" id="sector">
      <div class="cab"><h2>Comparación con su sector</h2><span class="sub">${esc(titulo(a.sector))} · ordenado por capitalización</span></div>
      <div class="pano"><div class="tabla-cont" id="sector-tabla" tabindex="0" role="region" aria-label="Comparación con su sector"></div></div>
    </section>

    <section class="seccion" id="empresa">
      <div class="cab"><h2>Sobre la empresa</h2></div>
      <div class="pano par" id="emp-cont"></div>
    </section>

    <section class="seccion" id="hechos">
      <div class="cab"><h2>Hechos de importancia</h2><span class="sub">Comunicados oficiales de la empresa al mercado</span></div>
      <div id="hechos-cont"><div class="vacio">Consultando la BVL…</div></div>
    </section>

    ${smv ? `
    <section class="seccion" id="verificacion">
      <div class="cab"><h2>Verificación y fuentes</h2><span class="sub">Nuestros cálculos frente a una fuente externa</span></div>
      <div id="verif-cont"></div>
    </section>` : ''}`;

  const bFav = vista.querySelector('#b-fav');
  const pintarFav = () => { const si = esFavorito(ticker); bFav.textContent = si ? '♥ En favoritos' : '♡ Favorito'; bFav.setAttribute('aria-pressed', String(si)); };
  bFav.addEventListener('click', () => { alternarFavorito(ticker); pintarFav(); });
  pintarFav();
  vista.querySelector('#b-comp').addEventListener('click', async () => {
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: document.title, url: location.href });
      else { await navigator.clipboard.writeText(location.href); avisar('Enlace copiado'); }
    } catch (e) { if (e.name !== 'AbortError') avisar('No se pudo copiar: usa la dirección del navegador'); }
  });
  const alDesplazar = () => {
    let actual = null;
    vista.querySelectorAll('[data-ancla]').forEach((l) => { if ((vista.querySelector(`#${l.dataset.ancla}`)?.getBoundingClientRect().top ?? 1e9) < 160) actual = l; });
    vista.querySelectorAll('[data-ancla]').forEach((l) => l.classList.toggle('activa', l === actual));
  };
  window.addEventListener('scroll', alDesplazar, { passive: true });

  vista.querySelectorAll('[data-ancla]').forEach((l) => l.addEventListener('click', (e) => {
    e.preventDefault();
    vista.querySelector(`#${l.dataset.ancla}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }));

  // ------------------------------------------------------------ cabecera, cifras e indicadores (dependen del precio)
  let ind = null, pintado = '';
  vista.querySelector('#ind').addEventListener('click', (e) => {
    const b = e.target.closest('.ind');
    if (b) abrirIndicador(ind.lista.find((i) => i.key === b.dataset.key));
  });
  const pintarPrecio = () => {
    const r = fila(), p = r.p;
    ind = calcular(a, p);
    vista.querySelector('#precio').innerHTML = `
      <div class="p num">${dinero(p, cur)}</div>
      <div class="c num ${claseVar(r.ch)}">${r.ch == null ? 'Sin negociación hoy' : `${pctSigno(r.ch)} en la rueda`}</div>
      <div class="f">${r.hora ? `Último negocio: ${horaLima(r.hora)} (Lima)` : `Última cotización: ${fecha(r.f)}`} · BVL</div>`;
    const por = Object.fromEntries(ind.lista.map((i) => [i.key, i]));
    const rp = a.resumen_precio || {};
    const escala = a.snapshot?.p && p ? p / a.snapshot.p : 1;
    const cifras = [
      ['Variación 12 meses', `<span class="${claseVar(rp.v12)}">${vacio(rp.v12) ? ND : pctSigno(rp.v12, 1)}</span>`, rp.min52 ? `Rango 52 sem.: ${num(rp.min52, 2)} – ${num(rp.max52, 2)}` : ''],
      ['P/U', por.pl ? formatear(por.pl, cur) : ND, 'precio ÷ utilidad por acción'],
      ['P/VL', por.pvp ? formatear(por.pvp, cur) : ND, 'precio ÷ valor en libros'],
      ['Dividend yield', por.dy ? formatear(por.dy, cur) : ND, a.dps12 ? `${dinero(a.dps12, cur, 4)} por acción en 12 meses` : 'sin dividendos en 12 meses'],
      ['Capitalización', millones(a.mc_pen ? a.mc_pen * escala : r.mc, 'PEN'), a.clases?.length > 1 ? `${a.clases.length} clases de acciones` : 'valor de mercado de la empresa'],
    ];
    vista.querySelector('#cifras').innerHTML = cifras.map(([l, v, n]) => `<div class="cifra"><div class="l">${l}</div><div class="v">${v}</div><div class="n">${esc(n)}</div></div>`).join('');
    const caja = vista.querySelector('#ind');
    const html = mosaico(ind.lista, cur);
    if (html === pintado) return;            // el precio no movió nada: se deja como está
    const foco = caja.contains(document.activeElement) ? document.activeElement.dataset.key : null;
    caja.innerHTML = pintado = html;
    if (foco) caja.querySelector(`[data-key="${foco}"]`)?.focus({ preventScroll: true });
  };

  const abrirIndicador = (i) => {
    const cont = document.createElement('div');
    cont.innerHTML = `
      <div class="cat">${esc(i.grupo)}</div>
      <h2 style="margin-top:4px">${esc(i.nombre)}</h2>
      <div class="valor">${formatear(i, cur)}</div>
      ${i.mide ? `<p>${esc(i.mide)}</p>` : ''}
      <h4>Fórmula</h4><div class="formula">${esc(i.formula)}</div>
      ${i.entradas?.length ? `<h4>Datos usados</h4><dl>${i.entradas.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>` : ''}
      ${i.lectura ? `<h4>Cómo leerlo</h4><p>${esc(i.lectura)}</p>` : ''}
      ${i.nota ? `<h4>Nota</h4><p>${esc(i.nota)}</p>` : ''}
      ${i.serie && i.serie.valores.some((v) => !vacio(v)) ? `<h4>${esc(i.serieNombre || 'Historia del indicador')}</h4><div class="lienzo"></div>` : ''}
      <div class="fuente">Fuente: ${esc(i.fuente)}${i.externo ? (i.fuente.startsWith('Calculado') ? '' : ' — dato no calculado por Quipu.') : ''}</div>`;
    abrirPanel(cont);
    const lz = cont.querySelector('.lienzo');
    if (lz) {
      const fmt = formatoSerie(i, cur, me);
      const cfg = { xs: i.serie.xs, series: [{ nombre: i.serieNombre || i.nombre, valores: i.serie.valores }], fmtY: fmt, alto: 200, desdeCero: i.serieTipo === 'barras' };
      (i.serieTipo === 'barras' ? barras : lineas)(lz, cfg);
    }
  };

  // ------------------------------------------------------------ avisos
  const avisos = [];
  const nuevos = pendientes.filter((p) => p.presentado);
  if (smv && nuevos.length) {
    avisos.push(`<div class="aviso">${ICONO_AVISO}<div><strong>Hay un balance más reciente.</strong> La empresa presentó a la SMV ${nuevos.map((p) => `el ${esc(p.periodo)} (${fecha(p.presentado)})`).join(' y ')} y todavía no está incorporado: los indicadores de esta página usan datos a ${esc(f.ttm[f.ttm.length - 1].label)}.${nuevos[0].doc ? ` <a href="${esc(nuevos[0].doc)}" target="_blank" rel="noopener">Ver aviso</a>` : ''}</div></div>`);
  }
  const ejemplo = estado.mercado.find((x) => x.cob === 'smv' && x.sec === a.sector) || estado.mercado.find((x) => x.cob === 'smv');
  const verEjemplo = ejemplo ? ` Así se ve una ficha completa: <a href="#/accion/${encodeURIComponent(ejemplo.t)}">${esc(ejemplo.n)} (${esc(ejemplo.t)})</a>.` : '';
  if (a.cobertura === 'ref') {
    avisos.push(`<div class="aviso">${ICONO_AVISO}<div><strong>Ficha parcial: esta empresa todavía no tiene cobertura completa.</strong> Los indicadores usan datos de TradingView (marcados <span class="etq">ref</span>), sin verificar y sin historia; en acciones de inversión o que reportan en dólares pueden estar equivocados. Precio y dividendos sí son de la BVL. Cuando se incorporan sus estados financieros de SMV la ficha pasa a tener indicadores propios con historia, resultados, deuda, flujo de caja y estados financieros.${verEjemplo}</div></div>`);
  } else if (a.cobertura === 'min') {
    avisos.push(`<div class="aviso">${ICONO_AVISO}<div><strong>Ficha parcial: solo precio y dividendos.</strong> Esta acción todavía no tiene estados financieros incorporados ni una referencia externa, así que no hay indicadores fundamentales.${verEjemplo}</div></div>`);
  }
  const rp0 = a.resumen_precio || {};
  if ((rp0.ruedas90 ?? 99) < 15) {
    avisos.push(`<div class="aviso info">${ICONO_INFO}<div><strong>Acción poco líquida.</strong> Se negoció en ${rp0.ruedas90 || 0} de las últimas ~62 ruedas${rp0.dias_sin_negociar > 5 ? ` y lleva ${rp0.dias_sin_negociar} días sin operaciones` : ''}: el precio mostrado puede ser antiguo y los múltiplos, poco representativos.</div></div>`);
  }
  vista.querySelector('#avisos').innerHTML = avisos.join('');

  // ------------------------------------------------------------ cotización
  const lzCot = vista.querySelector('#cot-lienzo');
  let rango = 2;
  const pintarCotizacion = () => {
    const h = a.hist;
    if (!h?.d?.length) { lzCot.innerHTML = '<div class="vacio">Sin histórico de cotización</div>'; return; }
    const dias = RANGOS[rango][1];
    const ultima = fechaDeEntero(h.d[h.d.length - 1]);
    const desde = +ultima - dias * 864e5;
    const xs = [], vals = [];
    for (let i = 0; i < h.d.length; i++) {
      const d = fechaDeEntero(h.d[i]);
      if (+d >= desde) { xs.push(d); vals.push(h.c[i]); }
    }
    if (xs.length < 2) { lzCot.innerHTML = '<div class="vacio">Muy pocas operaciones en este periodo</div>'; vista.querySelector('#cot-sub').replaceChildren(); return; }
    const v = vals[vals.length - 1] / vals[0] - 1;
    vista.querySelector('#cot-sub').innerHTML = `<div class="dato mayor"><span class="l">En el periodo</span><span class="v ${claseVar(v)}">${pctSigno(v, 1)}</span></div>
      <div class="dato"><span class="l">Ruedas con negociación</span><span class="v">${xs.length}</span></div>
      ${rp0.liqd ? `<div class="dato"><span class="l">Negociado por día (90 días)</span><span class="v">S/ ${compacto(rp0.liqd)}</span></div>` : ''}`;
    lineas(lzCot, { titulo: `Cotización de ${ticker}`, xs, series: [{ nombre: ticker, valores: vals }], tiempo: true, area: true, alto: 280,
      fmtY: (x) => num(x, x < 10 ? 2 : x < 100 ? 1 : 0), fmtTip: (x) => dinero(x, cur), fmtX: (d) => fechaCorta(d) });
  };
  vista.querySelectorAll('#cotizacion .segmento button').forEach((b) => b.addEventListener('click', () => {
    rango = +b.dataset.r;
    vista.querySelectorAll('#cotizacion .segmento button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    pintarCotizacion();
  }));

  // ------------------------------------------------------------ resultados, deuda y rentabilidad (solo SMV)
  if (smv) {
    const M = (v) => millones(v, me);
    const cajaRes = vista.querySelector('#res-graf');
    const seriesDe = (per) => {
      const s = f[per].slice(per === 'anual' ? -8 : -12);
      return { s, xs: s.map((x) => x.label) };
    };
    const { s: s0, xs: xs0 } = seriesDe('anual');
    const gRes = grafico({ tipo: 'barras', titulo: 'Ingresos y utilidades', sub: f.tipo_financiera === 'banco' ? 'Intereses + comisiones + ROF, resultado de operación y utilidad neta' : f.tipo_financiera === 'seguro' ? 'Primas ganadas + ingresos de inversiones, resultado de operación y utilidad neta' : 'Ventas, utilidad operativa y utilidad neta', xs: xs0, fmtY: mm, fmtTip: M, alto: 260,
      series: [{ nombre: 'Ingresos', valores: s0.map((x) => x.ingresos) }, { nombre: 'Utilidad operativa', valores: s0.map((x) => x.ebit) }, { nombre: 'Utilidad neta', valores: s0.map((x) => x.utilidad_ctrl) }] });
    const margenes = (s) => [
      ...(f.financiera ? [] : [{ nombre: 'Margen bruto', valores: s.map((x) => (x.ingresos > 0 && !vacio(x.bruta) ? x.bruta / x.ingresos : null)) }]),
      { nombre: 'Margen operativo', color: 'var(--s2)', valores: s.map((x) => (x.ingresos > 0 ? x.ebit / x.ingresos : null)) },
      { nombre: 'Margen neto', color: 'var(--s3)', valores: s.map((x) => (x.ingresos > 0 ? x.utilidad_ctrl / x.ingresos : null)) }];
    const gMar = grafico({ tipo: 'lineas', titulo: 'Márgenes', sub: 'Porcentaje de las ventas', xs: xs0, series: margenes(s0), fmtY: (v) => pct(v, 0), fmtTip: (v) => pct(v, 1), alto: 260 });
    const gFlujo = grafico({ tipo: 'barras', titulo: 'Flujo de caja', sub: 'Flujo operativo, inversión en activos y flujo libre', xs: xs0, fmtY: mm, fmtTip: M, alto: 260,
      series: [{ nombre: 'Flujo operativo', valores: s0.map((x) => x.fco) }, { nombre: 'Inversión (capex)', color: 'var(--s4)', valores: s0.map((x) => x.capex) }, { nombre: 'Flujo libre', color: 'var(--s3)', valores: s0.map((x) => x.fcl) }] });
    cajaRes.append(visor('Gráficos de resultados', 'res', [gRes, gMar, ...(f.financiera ? [] : [gFlujo])]));
    vista.querySelectorAll('#per-res button').forEach((b) => b.addEventListener('click', () => {
      vista.querySelectorAll('#per-res button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      const { s, xs } = seriesDe(b.dataset.p);
      gRes.repintar({ xs, series: [{ nombre: 'Ingresos', valores: s.map((x) => x.ingresos) }, { nombre: 'Utilidad operativa', valores: s.map((x) => x.ebit) }, { nombre: 'Utilidad neta', valores: s.map((x) => x.utilidad_ctrl) }] });
      gMar.repintar({ xs, series: margenes(s) });
      gFlujo.repintar({ xs, series: [{ nombre: 'Flujo operativo', valores: s.map((x) => x.fco) }, { nombre: 'Inversión (capex)', color: 'var(--s4)', valores: s.map((x) => x.capex) }, { nombre: 'Flujo libre', color: 'var(--s3)', valores: s.map((x) => x.fcl) }] });
    }));

    const q = f.trimestres, t = f.ttm, xq = q.map((x) => x.label), xt = t.map((x) => x.label);
    const d = (x, y) => (vacio(x) || vacio(y) || y <= 0 ? null : x / y);
    const rentab = grafico({ tipo: 'lineas', titulo: 'Rentabilidad', sub: f.financiera ? 'Sobre patrimonio (ROE) y activos (ROA), 12 meses' : 'Sobre patrimonio (ROE), activos (ROA) y capital invertido (ROIC), 12 meses', xs: xt, fmtY: (v) => pct(v, 0), fmtTip: (v) => pct(v, 1), alto: 250,
      series: [{ nombre: 'ROE', valores: t.map((x) => d(x.utilidad_ctrl, x.patrimonio_ctrl)) }, { nombre: 'ROA', valores: t.map((x) => d(x.utilidad, x.activos)) },
        ...(f.financiera ? [] : [{ nombre: 'ROIC', valores: t.map((x) => d(x.ebit + x.impuesto, x.patrimonio_ctrl + x.deuda)) }])] });
    const balance = grafico({ tipo: 'lineas', titulo: 'Estructura del balance', sub: `Millones de ${me === 'USD' ? 'dólares' : 'soles'}`, xs: xq, fmtY: mm, fmtTip: M, alto: 250, desdeCero: true,
      series: [{ nombre: 'Activos', valores: q.map((x) => x.activos) }, { nombre: 'Pasivos', valores: q.map((x) => x.pasivos) }, { nombre: 'Patrimonio', valores: q.map((x) => x.patrimonio) }] });
    const deSolidez = (...g) => vista.querySelector('#sol-graf').append(visor('Gráficos de deuda y rentabilidad', 'sol', g));
    if (f.tipo_financiera === 'banco') {
      deSolidez(rentab,
        grafico({ tipo: 'lineas', titulo: 'Créditos y depósitos', sub: `Millones de ${me === 'USD' ? 'dólares' : 'soles'} al cierre de cada trimestre`, xs: xq, fmtY: mm, fmtTip: M, alto: 250, desdeCero: true,
          series: [{ nombre: 'Cartera de créditos', valores: q.map((x) => x.creditos) }, { nombre: 'Depósitos', valores: q.map((x) => x.depositos) }] }),
        grafico({ tipo: 'lineas', titulo: 'Calidad de la cartera', sub: 'Morosidad (trimestre) y costo de riesgo (12 meses)', xs: xt, fmtY: (v) => pct(v, 1), fmtTip: (v) => pct(v, 2), alto: 250,
          series: [{ nombre: 'Morosidad', valores: t.map((x) => d(x.cartera_atrasada, x.creditos)) }, { nombre: 'Costo de riesgo', valores: t.map((x) => d(x.provisiones, x.creditos)) }] }),
        balance);
    } else if (f.tipo_financiera === 'seguro') {
      deSolidez(rentab,
        grafico({ tipo: 'lineas', titulo: 'Siniestralidad y margen técnico', sub: 'Sobre las primas ganadas, 12 meses', xs: xt, fmtY: (v) => pct(v, 0), fmtTip: (v) => pct(v, 1), alto: 250,
          series: [{ nombre: 'Siniestralidad', valores: t.map((x) => d(x.siniestros, x.primas)) }, { nombre: 'Margen técnico', valores: t.map((x) => d(x.res_tecnico, x.primas)) }] }),
        grafico({ tipo: 'lineas', titulo: 'Inversiones y reservas técnicas', sub: `Millones de ${me === 'USD' ? 'dólares' : 'soles'}`, xs: xq, fmtY: mm, fmtTip: M, alto: 250, desdeCero: true,
          series: [{ nombre: 'Inversiones', valores: q.map((x) => x.inversiones) }, { nombre: 'Reservas técnicas', valores: q.map((x) => x.reservas_tecnicas) }] }),
        balance);
    } else {
      deSolidez(rentab,
        grafico({ tipo: 'lineas', titulo: 'Deuda financiera y caja', sub: `Millones de ${me === 'USD' ? 'dólares' : 'soles'} al cierre de cada trimestre`, xs: xq, fmtY: mm, fmtTip: M, alto: 250, desdeCero: true,
          series: [{ nombre: 'Deuda financiera', valores: q.map((x) => x.deuda) }, { nombre: 'Caja', valores: q.map((x) => x.caja) }] }),
        grafico({ tipo: 'lineas', titulo: 'Deuda neta / utilidad operativa', sub: 'Años de utilidad operativa (12 meses) para pagar la deuda neta', xs: xt, fmtY: (v) => veces(v, 1), fmtTip: (v) => veces(v, 2), alto: 250,
          series: [{ nombre: 'Deuda neta/EBIT', valores: t.map((x) => d(x.deuda_neta, x.ebit)) }] }),
        balance);
    }

    // estados financieros
    const FILAS = [
      ['g', 'Estado de resultados'],
      ['ingresos', 'Ingresos'], ['costo', 'Costo de ventas', -1], ['bruta', 'Utilidad bruta', 1, 1], ['g_ventas', 'Gastos de ventas', -1], ['g_admin', 'Gastos de administración', -1],
      ['ebit', 'Utilidad operativa (EBIT)', 1, 1], ['ebitda', 'EBITDA'], ['ing_fin', 'Ingresos financieros'], ['gas_fin', 'Gastos financieros', -1], ['dif_cambio', 'Diferencia de cambio'],
      ['uai', 'Utilidad antes de impuestos'], ['impuesto', 'Impuesto a la renta'], ['utilidad', 'Utilidad neta', 1, 1], ['utilidad_ctrl', 'Utilidad neta atribuible a la controladora'],
      ['g', 'Balance (al cierre del periodo)'],
      ['caja', 'Caja y equivalentes'], ['cxc', 'Cuentas por cobrar'], ['inventarios', 'Inventarios'], ['act_corr', 'Activo corriente'], ['ppe', 'Propiedades, planta y equipo'],
      ['intangibles', 'Intangibles y plusvalía'], ['activos', 'Activos totales', 1, 1], ['deuda_cp', 'Deuda financiera de corto plazo'], ['deuda', 'Deuda financiera total'],
      ['pas_corr', 'Pasivo corriente'], ['pasivos', 'Pasivos totales', 1, 1], ['minoritarios', 'Participaciones no controladoras'], ['patrimonio', 'Patrimonio', 1, 1],
      ['g', 'Flujo de efectivo'],
      ['fco', 'Flujo de actividades de operación'], ['capex', 'Inversión en activos (capex)', -1], ['fcl', 'Flujo de caja libre', 1, 1], ['div_pagados', 'Dividendos pagados', -1],
    ];
    const FILAS_FIN = f.tipo_financiera === 'banco' ? [
      ['g', 'Estado de resultados'],
      ['intereses', 'Ingresos por intereses'], ['gasto_intereses', 'Gastos por intereses', -1], ['margen_fin', 'Margen financiero bruto', 1, 1],
      ['provisiones', 'Provisiones para créditos', -1], ['comisiones', 'Comisiones netas'], ['rof', 'Resultado por operaciones financieras'],
      ['g_admin', 'Gastos de administración', -1], ['ebit', 'Resultado de operación', 1, 1], ['uai', 'Utilidad antes de impuestos'],
      ['impuesto', 'Impuesto a la renta'], ['utilidad', 'Utilidad neta', 1, 1], ['utilidad_ctrl', 'Utilidad neta atribuible a la controladora'],
      ['g', 'Balance (al cierre del periodo)'],
      ['caja', 'Disponible'], ['creditos', 'Cartera de créditos (neta)', 1, 1], ['cartera_atrasada', 'Cartera atrasada'],
      ['activos', 'Activos totales', 1, 1], ['depositos', 'Depósitos', 1, 1], ['pasivos', 'Pasivos totales', 1, 1],
      ['minoritarios', 'Participaciones no controladoras'], ['patrimonio', 'Patrimonio', 1, 1],
      ['g', 'Flujo de efectivo'], ['fco', 'Flujo de actividades de operación'], ['div_pagados', 'Dividendos pagados', -1],
    ] : [
      ['g', 'Estado de resultados'],
      ['primas', 'Primas ganadas netas'], ['siniestros', 'Siniestros netos', -1], ['res_tecnico', 'Resultado técnico', 1, 1],
      ['res_inversiones', 'Resultado de inversiones'], ['g_admin', 'Gastos de administración', -1], ['ebit', 'Resultado de operación', 1, 1],
      ['impuesto', 'Impuesto a la renta'], ['utilidad', 'Utilidad neta', 1, 1], ['utilidad_ctrl', 'Utilidad neta atribuible a la controladora'],
      ['g', 'Balance (al cierre del periodo)'],
      ['caja', 'Disponible'], ['inversiones', 'Inversiones financieras', 1, 1], ['activos', 'Activos totales', 1, 1],
      ['reservas_tecnicas', 'Reservas técnicas', 1, 1], ['pasivos', 'Pasivos totales', 1, 1], ['patrimonio', 'Patrimonio', 1, 1],
      ['g', 'Flujo de efectivo'], ['fco', 'Flujo de actividades de operación'], ['div_pagados', 'Dividendos pagados', -1],
    ];
    // plegada, la tabla deja la primera línea y los totales de cada estado; el botón muestra todas las cuentas
    const CLAVES = new Set(['ingresos', 'intereses', 'primas', 'fco']);
    const pintarEeff = (per) => {
      const cols = f[per].slice(-12).reverse();
      const filas = (f.financiera ? FILAS_FIN : FILAS).filter(([k]) => k === 'g' || cols.some((c) => !vacio(c[k]) && c[k] !== 0));
      vista.querySelector('#eeff-tabla').innerHTML = `<table class="eeff"><thead><tr><th>${per === 'ttm' ? '12 meses a' : 'Periodo'}</th>${cols.map((c) => `<th>${esc(c.label)}</th>`).join('')}</tr></thead>
        <tbody>${filas.map(([k, n, signo = 1, total]) => (k === 'g'
          ? `<tr class="grupo"><td colspan="${cols.length + 1}">${n}</td></tr>`
          : `<tr class="${total ? 'total' : CLAVES.has(k) ? '' : 'extra'}"><td>${n}</td>${cols.map((c) => `<td class="num ${!vacio(c[k]) && c[k] * signo < 0 ? 'baja' : ''}">${vacio(c[k]) ? ND : mm(c[k] * signo)}</td>`).join('')}</tr>`)).join('')}</tbody></table>`;
      plegable(vista.querySelector('#eeff-tabla'), (n) => `Ver las ${n} cuentas restantes`);
    };
    pintarEeff('trimestres');
    vista.querySelectorAll('#per-eeff button').forEach((b) => b.addEventListener('click', () => {
      vista.querySelectorAll('#per-eeff button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      pintarEeff(b.dataset.p);
    }));

    // verificación
    const EST = { ok: ['ok', '✓ Coincide'], cerca: ['cerca', '≈ Cercano'], difiere: ['difiere', '✕ Difiere'], nd: ['nd', '— Sin referencia'] };
    vista.querySelector('#verif-cont').innerHTML = `
      <div class="pano par verif"><div class="tabla-cont"><table>
        <thead><tr><th>Indicador</th><th>Quipu (SMV + BVL)</th><th>TradingView</th><th>Diferencia</th><th class="izq">Resultado</th></tr></thead>
        <tbody>${(a.verificacion || []).map((v) => `<tr><td>${esc(v.ind)}</td>
          <td class="num">${v.ind === 'Dividend Yield' ? pct(v.propio) : veces(v.propio)}</td><td class="num">${v.ind === 'Dividend Yield' ? pct(v.ref) : veces(v.ref)}</td>
          <td class="num">${vacio(v.dif) ? ND : pct(v.dif, 1)}</td><td class="izq"><span class="estado ${EST[v.estado][0]}">${EST[v.estado][1]}</span></td></tr>`).join('')}</tbody></table></div>
      <div class="celda"><dl class="dl2">
        <dt>Estados financieros</dt><dd>SMV, ${tipoEeff(f.tipo_eeff)}, ${f.trimestres.length} trimestres (${esc(f.trimestres[0].label)} a ${esc(f.trimestres[f.trimestres.length - 1].label)}), en ${me === 'USD' ? 'dólares' : 'soles'}</dd>
        <dt>Precio y dividendos</dt><dd>Bolsa de Valores de Lima</dd>
        <dt>Acciones consideradas</dt><dd>${num(a.acc_eq / 1e6, 1)} millones${a.clases?.length > 1 ? ' (todas las clases, ponderadas por valor nominal)' : ''}${a.acc_nota ? ` — ${esc(a.acc_nota)}` : ''}</dd>
        ${cur !== me ? `<dt>Tipo de cambio</dt><dd>S/ ${num(a.fx, 3)} por dólar (implícito en la negociación de la BVL)</dd>` : ''}</dl></div></div>
      <p class="mini nota">Coincide: diferencia de hasta 3% · Cercano: hasta 10%. Las diferencias suelen deberse a que la referencia ya incluye un trimestre más reciente, a la fecha del precio o al número de acciones considerado. Comparación hecha el ${fecha(a.generado)}.</p>`;
  }

  // ------------------------------------------------------------ dividendos
  const cajaDiv = vista.querySelector('#div-cont');
  const efectivo = (a.dividendos || []).filter((x) => x.tipo === 'efectivo');
  // solo se convierte entre soles y dólares; un pago en otra moneda va a la tabla, no al gráfico
  const aCot = (x) => (x.moneda === cur ? x.valor : (a.fx && ['PEN', 'USD'].includes(x.moneda) ? (x.moneda === 'USD' ? x.valor * a.fx : x.valor / a.fx) : null));
  if (!(a.dividendos || []).length) {
    cajaDiv.innerHTML = '<div class="celda"><div class="vacio">La BVL no registra dividendos para esta acción.</div></div>';
  } else {
    const porAnio = new Map();
    for (const x of efectivo) {
      const an = +(x.corte || x.acuerdo || '').slice(0, 4);
      const v = aCot(x);
      if (an && !vacio(v)) porAnio.set(an, (porAnio.get(an) || 0) + v);
    }
    const anios = [...porAnio.keys()].sort().slice(-12);
    if (anios.length) {
      cajaDiv.append(grafico({ tipo: 'barras', titulo: 'Dividendos en efectivo por acción', sub: `Por año de la fecha de corte, en ${cur === 'USD' ? 'dólares' : 'soles'}`, xs: anios.map(String),
        series: [{ nombre: 'Dividendo por acción', valores: anios.map((y) => porAnio.get(y)) }], fmtY: (v) => num(v, v < 1 ? 2 : 1), fmtTip: (v) => dinero(v, cur, 4), alto: 250 }));
    }
    const lista = [...a.dividendos].reverse().slice(0, 14);
    const tabla = document.createElement('div');
    tabla.className = 'tabla-cont';
    tabla.id = 'div-tabla';
    tabla.innerHTML = `<table><thead><tr><th>Fecha de corte</th><th class="izq">Tipo</th><th>Por acción</th><th>Acuerdo</th><th>Entrega</th></tr></thead>
      <tbody>${lista.map((x, i) => `<tr${i >= 6 ? ' class="extra"' : ''}><td class="num">${fecha(x.corte)}</td><td class="izq">${x.tipo === 'efectivo' ? 'Efectivo' : x.tipo === 'acciones' ? 'Acciones liberadas' : 'Otro'}</td>
        <td class="num">${x.tipo === 'acciones' ? `${num(x.valor, 2)}%` : dinero(x.valor, x.moneda, 4)}</td><td class="num">${fecha(x.acuerdo)}</td><td class="num">${fecha(x.entrega)}</td></tr>`).join('')}</tbody></table>`;
    const lado = document.createElement('div'); lado.className = 'lado'; lado.append(tabla); cajaDiv.append(lado);
    plegable(tabla);
  }

  // ------------------------------------------------------------ sector
  const pintarSector = () => {
    const pares = estado.mercado.filter((x) => x.sec === a.sector && (x.cob !== 'min' || x.t === ticker)).sort((x, y) => (y.mc || 0) - (x.mc || 0)).slice(0, 12);
    if (!pares.some((x) => x.t === ticker)) pares.push(fila());
    vista.querySelector('#sector-tabla').innerHTML = `<table><thead><tr><th>Acción</th><th>Precio</th><th>P/U</th><th>P/VL</th><th>Div. yield</th><th>ROE</th><th>Margen neto</th><th>Capitalización</th></tr></thead>
      <tbody>${pares.map((x, i) => `<tr class="${x.t === ticker ? 'propia' : i >= 5 ? 'extra' : ''}">
        <td><a class="tk" href="#/accion/${encodeURIComponent(x.t)}">${esc(x.t)}</a><span class="sub">${esc(x.n)}</span></td>
        <td class="num">${dinero(x.p, x.cur)}</td><td class="num">${veces(x.pl)}</td><td class="num">${veces(x.pvp)}</td><td class="num">${pct(x.dy)}</td>
        <td class="num">${pct(x.roe, 1)}</td><td class="num">${pct(x.m_neto, 1)}</td><td class="num">${millones(x.mc, 'PEN')}</td></tr>`).join('')}</tbody></table>`;
    plegable(vista.querySelector('#sector-tabla'), (n) => `Ver ${n} ${n === 1 ? 'acción' : 'acciones'} más`);
  };

  // ------------------------------------------------------------ empresa
  const pf = a.perfil || {};
  const web = pf.web ? (pf.web.startsWith('http') ? pf.web : `https://${pf.web}`) : null;
  vista.querySelector('#emp-cont').innerHTML = `
    <div class="celda">
      ${pf.descripcion ? `<p>${esc(pf.descripcion)}</p>` : ''}
      <dl class="dl2">
        <dt>Razón social</dt><dd>${esc(a.empresa)}</dd>
        <dt>Sector BVL</dt><dd>${esc(titulo(a.sector))}</dd>
        ${pf.fundacion ? `<dt>Fundación</dt><dd>${esc(pf.fundacion)}</dd>` : ''}
        ${a.isin ? `<dt>ISIN</dt><dd>${esc(a.isin)}</dd>` : ''}
        ${web ? `<dt>Sitio web</dt><dd><a href="${esc(web)}" target="_blank" rel="noopener">${esc(pf.web.replace(/^https?:\/\//, ''))}</a></dd>` : ''}
        ${pf.direccion ? `<dt>Dirección</dt><dd>${esc(pf.direccion)}</dd>` : ''}
        ${(pf.gerencia || []).slice(0, 1).map((g) => `<dt>${esc(titulo(g.cargo))}</dt><dd>${esc(g.nombre)}</dd>`).join('')}
        ${pf.indices?.length ? `<dt>Índices</dt><dd>${pf.indices.map(esc).join(' · ')}</dd>` : ''}
      </dl>
    </div>
    ${(a.clases || []).length || (pf.directorio || []).length ? `<div class="lado">
      ${(a.clases || []).length ? `<div class="tabla-cont"><h3>Clases de acciones</h3><table>
        <thead><tr><th>Nemónico</th><th>En circulación</th><th>Valor nominal</th><th>Último precio</th></tr></thead>
        <tbody>${a.clases.map((c) => `<tr><td>${estado.porTicker.has(c.nemonico) ? `<a class="tk" href="#/accion/${encodeURIComponent(c.nemonico)}">${esc(c.nemonico)}</a>` : esc(c.nemonico)}</td>
          <td class="num">${vacio(c.acciones) ? ND : num(c.acciones, 0)}</td><td class="num">${vacio(c.nominal) ? ND : num(c.nominal, 2)}</td><td class="num">${dinero(c.precio, c.moneda)}</td></tr>`).join('')}</tbody></table></div>` : ''}
      ${(pf.directorio || []).length ? `<div class="tabla-cont" id="dir-tabla"><h3>Directorio</h3><table>
        <tbody>${pf.directorio.slice(0, 12).map((p, i) => `<tr${i >= 8 ? ' class="extra"' : ''}><td>${esc(p.nombre)}</td><td class="izq tenue">${esc(titulo(p.cargo))}</td></tr>`).join('')}</tbody></table></div>` : ''}
    </div>` : ''}`;
  const dir = vista.querySelector('#dir-tabla'); if (dir) plegable(dir, (n) => `Ver ${n} más del directorio`);

  // ------------------------------------------------------------ hechos de importancia
  const pintarHechos = (lista, enVivo) => {
    vista.querySelector('#hechos-cont').innerHTML = lista.length ? `<div class="pano"><ul class="hechos" id="hechos-lista">${lista.slice(0, 12).map((h, i) => `
      <li${i >= 4 ? ' class="extra"' : ''}><span class="fecha">${fecha(h.fecha)}</span><span><strong>${esc(h.titulo)}</strong>
        ${h.temas?.length && h.temas[0] !== h.titulo ? `<span class="mini" style="display:block">${h.temas.map(esc).join(' · ')}</span>` : ''}
        ${(h.docs || []).map((u, i) => `<a class="mini" href="${esc(u)}" target="_blank" rel="noopener" style="margin-right:10px">Documento ${i + 1}</a>`).join('')}</span></li>`).join('')}</ul></div>
      <p class="mini nota">${enVivo ? 'Consultado ahora en la BVL.' : `Lista guardada el ${fecha(a.generado)}.`}</p>`
      : '<div class="pano"><div class="vacio">Sin hechos de importancia en los últimos 12 meses.</div></div>';
    const ul = vista.querySelector('#hechos-lista'); if (ul) plegable(ul, (n) => `Ver ${n} ${n === 1 ? 'hecho' : 'hechos'} más`);
  };
  let vivo = true;
  if (a.rpj) {
    hechosEnVivo(a.rpj).then((l) => { if (vivo) pintarHechos(l, true); }).catch(() => { if (vivo) pintarHechos(a.hechos || [], false); });
  } else pintarHechos(a.hechos || [], false);

  pintarPrecio();
  pintarCotizacion();
  pintarSector();
  const alLlegarPrecios = () => { pintarPrecio(); pintarSector(); };
  document.addEventListener('precios', alLlegarPrecios);
  return () => { vivo = false; window.removeEventListener('scroll', alDesplazar); document.removeEventListener('precios', alLlegarPrecios); document.title = 'Quipu — Fundamentos de la Bolsa de Lima'; };
}
