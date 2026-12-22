// Gráficos SVG propios (sin librerías): líneas con cursor y barras agrupadas.
// Reglas: un solo eje Y, marcas finas, rejilla tenue, leyenda con 2+ series,
// tooltip con todas las series y vista de tabla equivalente en cada gráfico.
import { esc, vacio } from './formato.js';

const NS = 'http://www.w3.org/2000/svg';
const M = { izq: 50, der: 14, arr: 12, aba: 24 };
export const COLORES = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)'];

function el(nombre, attrs = {}, padre) {
  const e = document.createElementNS(NS, nombre);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (padre) padre.appendChild(e);
  return e;
}

function marcas(min, max, n = 4) {
  if (min === max) { min -= 1; max += 1; }
  const bruto = (max - min) / n;
  const pot = 10 ** Math.floor(Math.log10(bruto));
  const paso = [1, 2, 2.5, 5, 10].map((m) => m * pot).find((p) => p >= bruto) || bruto;
  const ini = Math.floor(min / paso) * paso;
  const out = [];
  // la última marca siempre cubre el máximo: ningún dato se sale del gráfico
  for (let v = ini; ; v += paso) { out.push(+v.toFixed(10)); if (v >= max - paso * 1e-6) break; }
  return out;
}

function globo(lienzo) {
  let g = lienzo.querySelector('.globo');
  if (!g) { g = document.createElement('div'); g.className = 'globo'; lienzo.appendChild(g); }
  return g;
}

function pintarGlobo(g, lienzo, titulo, filas, xPx, yPx) {
  g.replaceChildren();
  const t = document.createElement('div'); t.className = 't'; t.textContent = titulo; g.appendChild(t);
  for (const f of filas) {
    const fila = document.createElement('div'); fila.className = 'f';
    const i = document.createElement('i'); i.style.background = f.color;
    const b = document.createElement('b'); b.textContent = f.valor;
    const s = document.createElement('span'); s.textContent = f.nombre;
    fila.append(i, b, s); g.appendChild(fila);
  }
  g.style.display = 'block';
  const ancho = lienzo.clientWidth, w = g.offsetWidth;
  const izq = xPx + 14 + w > ancho ? xPx - 14 - w : xPx + 14;
  g.style.left = `${Math.max(0, izq)}px`;
  g.style.top = `${Math.max(0, yPx - 10)}px`;
}

function ejeY(svg, ticks, y, ancho, fmt) {
  for (const t of ticks) {
    el('line', { class: t === 0 ? 'base' : 'rej', x1: M.izq, x2: ancho - M.der, y1: y(t), y2: y(t) }, svg);
    el('text', { x: M.izq - 8, y: y(t) + 3.5, 'text-anchor': 'end' }, svg).textContent = fmt(t);
  }
}

function etiquetasX(svg, xs, x, alto, fmtX, ancho) {
  // De derecha a izquierda, dejando un mínimo de separación en PÍXELES: en una acción que
  // se negocia poco las fechas no están repartidas de forma pareja.
  const largo = Math.max(...xs.slice(-3).map((v, k) => String(fmtX(v, xs.length - 3 + k)).length), 4);
  const minimo = Math.max(46, largo * 6.6 + 14);
  let ultimo = Infinity;
  for (let i = xs.length - 1; i >= 0; i--) {
    const px = x(i);
    if (ultimo - px < minimo || px < M.izq - 4) continue;
    const alBorde = px + largo * 3.2 > ancho;                    // la última no se corta en el borde derecho
    el('text', { x: alBorde ? ancho : px, y: alto - 6, 'text-anchor': alBorde ? 'end' : 'middle' }, svg).textContent = fmtX(xs[i], i);
    ultimo = px;
  }
}

/**
 * Líneas. cfg = { xs: [...], series: [{nombre, color, valores}], fmtY, fmtX, alto, area, tiempo, desdeCero, fmtTip }
 * `tiempo: true` espacia los puntos según su fecha (xs son Date); si no, uniformemente.
 */
export function lineas(lienzo, cfg) {
  const dibujar = () => {
    lienzo.querySelector('svg')?.remove();
    const ancho = Math.max(280, lienzo.clientWidth || 600);
    const alto = cfg.alto || 240;
    const svg = el('svg', { viewBox: `0 0 ${ancho} ${alto}`, height: alto, role: 'img', 'aria-label': cfg.titulo || 'Gráfico de líneas' });
    const todos = cfg.series.flatMap((s) => s.valores).filter((v) => !vacio(v));
    if (!todos.length) { lienzo.innerHTML = '<div class="vacio">Sin datos suficientes para graficar</div>'; return; }
    let min = Math.min(...todos), max = Math.max(...todos);
    if (cfg.desdeCero) { min = Math.min(0, min); max = Math.max(0, max); }
    const margen = (max - min) * 0.08 || Math.abs(max) * 0.08 || 1;
    // con datos que nunca son negativos (un precio), el eje no baja de cero
    const piso = min >= 0 ? Math.max(0, min - margen) : min - margen;
    const ticks = marcas(cfg.desdeCero && min === 0 ? 0 : piso, max + margen);
    const y0 = ticks[0], y1 = ticks[ticks.length - 1];
    const y = (v) => M.arr + (alto - M.arr - M.aba) * (1 - (v - y0) / (y1 - y0));
    const n = cfg.xs.length;
    const t0 = cfg.tiempo ? +cfg.xs[0] : 0, t1 = cfg.tiempo ? +cfg.xs[n - 1] : n - 1;
    const x = (i) => {
      const p = cfg.tiempo ? (+cfg.xs[i] - t0) / (t1 - t0 || 1) : (n === 1 ? 0.5 : i / (n - 1));
      return M.izq + (ancho - M.izq - M.der) * p;
    };
    const fmtY = cfg.fmtY || ((v) => v);
    const fmtX = cfg.fmtX || ((v) => v);
    ejeY(svg, ticks, y, ancho, fmtY);
    etiquetasX(svg, cfg.xs, x, alto, fmtX, ancho);

    cfg.series.forEach((s, si) => {
      const color = s.color || COLORES[si];
      let d = '', abierto = false, primero = null, ultimo = null;
      s.valores.forEach((v, i) => {
        if (vacio(v)) { abierto = false; return; }
        d += `${abierto ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
        abierto = true; if (primero === null) primero = i; ultimo = i;
      });
      if (cfg.area && primero !== null) {
        const base = y(Math.max(y0, Math.min(0, y1)));
        el('path', { d: `${d}L${x(ultimo).toFixed(1)},${base}L${x(primero).toFixed(1)},${base}Z`, style: `fill:${color};opacity:.10` }, svg);
      }
      el('path', { d, fill: 'none', style: `stroke:${color};stroke-width:2;stroke-linejoin:round;stroke-linecap:round` }, svg);
      if (ultimo !== null) {
        el('circle', { cx: x(ultimo), cy: y(s.valores[ultimo]), r: 4, style: `fill:${color};stroke:var(--superficie);stroke-width:2` }, svg);
      }
    });

    // cursor: línea vertical + globo con todas las series
    const cruz = el('line', { class: 'cruz', y1: M.arr, y2: alto - M.aba, visibility: 'hidden' }, svg);
    const puntos = cfg.series.map((s, si) => el('circle', { r: 4, visibility: 'hidden', style: `fill:${s.color || COLORES[si]};stroke:var(--superficie);stroke-width:2` }, svg));
    const zona = el('rect', { x: M.izq, y: M.arr, width: ancho - M.izq - M.der, height: alto - M.arr - M.aba, fill: 'transparent' }, svg);
    const g = globo(lienzo);
    const xsPx = cfg.xs.map((_, i) => x(i));
    const mover = (ev) => {
      const r = svg.getBoundingClientRect();
      const px = (ev.clientX - r.left) * (ancho / r.width);
      let i = 0, mejor = Infinity;
      for (let k = 0; k < xsPx.length; k++) { const dd = Math.abs(xsPx[k] - px); if (dd < mejor) { mejor = dd; i = k; } }
      cruz.setAttribute('x1', xsPx[i]); cruz.setAttribute('x2', xsPx[i]); cruz.setAttribute('visibility', 'visible');
      const filas = [];
      cfg.series.forEach((s, si) => {
        const v = s.valores[i];
        if (vacio(v)) { puntos[si].setAttribute('visibility', 'hidden'); return; }
        puntos[si].setAttribute('cx', xsPx[i]); puntos[si].setAttribute('cy', y(v)); puntos[si].setAttribute('visibility', 'visible');
        filas.push({ color: s.color || COLORES[si], valor: (cfg.fmtTip || fmtY)(v), nombre: s.nombre });
      });
      pintarGlobo(g, lienzo, (cfg.fmtXTip || fmtX)(cfg.xs[i], i), filas, xsPx[i] * (r.width / ancho), (ev.clientY - r.top));
    };
    const salir = () => { cruz.setAttribute('visibility', 'hidden'); puntos.forEach((p) => p.setAttribute('visibility', 'hidden')); g.style.display = 'none'; };
    zona.addEventListener('pointermove', mover);
    zona.addEventListener('pointerdown', mover);
    zona.addEventListener('pointerleave', salir);
    lienzo.prepend(svg);
  };
  observar(lienzo, dibujar);
}

/** Barras agrupadas. cfg = { xs: [etiquetas], series: [{nombre, color, valores}], fmtY, alto } */
export function barras(lienzo, cfg) {
  const dibujar = () => {
    lienzo.querySelector('svg')?.remove();
    const ancho = Math.max(280, lienzo.clientWidth || 600);
    const alto = cfg.alto || 240;
    const svg = el('svg', { viewBox: `0 0 ${ancho} ${alto}`, height: alto, role: 'img', 'aria-label': cfg.titulo || 'Gráfico de barras' });
    const todos = cfg.series.flatMap((s) => s.valores).filter((v) => !vacio(v));
    if (!todos.length) { lienzo.innerHTML = '<div class="vacio">Sin datos suficientes para graficar</div>'; return; }
    const min = Math.min(0, ...todos), max = Math.max(0, ...todos);
    const ticks = marcas(min, max * 1.05 || 1);
    const y0 = ticks[0], y1 = ticks[ticks.length - 1];
    const y = (v) => M.arr + (alto - M.arr - M.aba) * (1 - (v - y0) / (y1 - y0));
    const n = cfg.xs.length, k = cfg.series.length;
    const banda = (ancho - M.izq - M.der) / n;
    const grosor = Math.max(3, Math.min(24, (banda * 0.72 - 2 * (k - 1)) / k));
    const grupo = grosor * k + 2 * (k - 1);
    const xc = (i) => M.izq + banda * (i + 0.5);
    const fmtY = cfg.fmtY || ((v) => v);
    ejeY(svg, ticks, y, ancho, fmtY);
    etiquetasX(svg, cfg.xs, xc, alto, cfg.fmtX || ((v) => v), ancho);
    const resaltes = [];
    for (let i = 0; i < n; i++) {
      resaltes.push(el('rect', { x: M.izq + banda * i, y: M.arr, width: banda, height: alto - M.arr - M.aba, style: 'fill:var(--superficie-2)', visibility: 'hidden' }, svg));
    }
    cfg.series.forEach((s, si) => {
      const color = s.color || COLORES[si];
      s.valores.forEach((v, i) => {
        if (vacio(v)) return;
        const x = xc(i) - grupo / 2 + si * (grosor + 2);
        const base = y(0), tope = y(v);
        const h = Math.max(1, Math.abs(tope - base)), rr = Math.min(4, grosor / 2, h);
        // extremo redondeado en el lado del dato, recto en la base
        const d = v >= 0
          ? `M${x},${base}V${tope + rr}Q${x},${tope} ${x + rr},${tope}H${x + grosor - rr}Q${x + grosor},${tope} ${x + grosor},${tope + rr}V${base}Z`
          : `M${x},${base}V${tope - rr}Q${x},${tope} ${x + rr},${tope}H${x + grosor - rr}Q${x + grosor},${tope} ${x + grosor},${tope - rr}V${base}Z`;
        el('path', { d, style: `fill:${color}` }, svg);
      });
    });
    el('line', { class: 'base', x1: M.izq, x2: ancho - M.der, y1: y(0), y2: y(0) }, svg);
    const g = globo(lienzo);
    const zona = el('rect', { x: M.izq, y: M.arr, width: ancho - M.izq - M.der, height: alto - M.arr - M.aba, fill: 'transparent' }, svg);
    const mover = (ev) => {
      const r = svg.getBoundingClientRect();
      const px = (ev.clientX - r.left) * (ancho / r.width);
      const i = Math.max(0, Math.min(n - 1, Math.floor((px - M.izq) / banda)));
      resaltes.forEach((rr, k2) => rr.setAttribute('visibility', k2 === i ? 'visible' : 'hidden'));
      const filas = cfg.series.filter((s) => !vacio(s.valores[i]))
        .map((s) => ({ color: s.color || COLORES[cfg.series.indexOf(s)], valor: (cfg.fmtTip || fmtY)(s.valores[i]), nombre: s.nombre }));
      pintarGlobo(g, lienzo, String(cfg.xs[i]), filas, xc(i) * (r.width / ancho), ev.clientY - r.top);
    };
    zona.addEventListener('pointermove', mover);
    zona.addEventListener('pointerdown', mover);
    zona.addEventListener('pointerleave', () => { resaltes.forEach((rr) => rr.setAttribute('visibility', 'hidden')); g.style.display = 'none'; });
    lienzo.prepend(svg);
  };
  observar(lienzo, dibujar);
}

function observar(lienzo, dibujar) {
  lienzo._ro?.disconnect();
  let ancho = 0;
  const ro = new ResizeObserver(() => {
    const w = lienzo.clientWidth;
    if (w && Math.abs(w - ancho) > 2) { ancho = w; dibujar(); }
  });
  ro.observe(lienzo);
  lienzo._ro = ro;
  if (lienzo.clientWidth) { ancho = lienzo.clientWidth; dibujar(); }
}

/**
 * Gráfico con título, leyenda, gráfico y su vista de tabla equivalente.
 * cfg = { titulo, sub, tipo: 'lineas'|'barras', xs, series, fmtY, fmtTabla, ...opciones del gráfico }
 */
export function grafico(cfg) {
  const caja = document.createElement('div');
  caja.className = 'graf';
  const varias = cfg.series.length > 1;
  caja.innerHTML = `
    <div class="graf-cab">
      <h3>${esc(cfg.titulo)}${cfg.sub ? `<span class="sub">${esc(cfg.sub)}</span>` : ''}</h3>
      <div class="segmento" role="group" aria-label="Vista">
        <button type="button" aria-pressed="true" data-v="g">Gráfico</button>
        <button type="button" aria-pressed="false" data-v="t">Tabla</button>
      </div>
    </div>
    ${varias ? `<div class="leyenda">${cfg.series.map((s, i) => `<span><i class="${cfg.tipo === 'lineas' ? 'linea' : ''}" style="background:${s.color || COLORES[i]}"></i>${esc(s.nombre)}</span>`).join('')}</div>` : ''}
    <div class="lienzo"></div>
    <div class="tabla-cont" hidden></div>`;
  const lienzo = caja.querySelector('.lienzo');
  const tabla = caja.querySelector('.tabla-cont');
  const fmt = cfg.fmtTabla || cfg.fmtTip || cfg.fmtY || ((v) => v);
  const fmtX = cfg.fmtXTip || cfg.fmtX || ((v) => v);
  const pintar = () => (cfg.tipo === 'barras' ? barras : lineas)(lienzo, cfg);
  caja.querySelectorAll('.segmento button').forEach((b) => b.addEventListener('click', () => {
    const t = b.dataset.v === 't';
    caja.querySelectorAll('.segmento button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    lienzo.hidden = t; tabla.hidden = !t;
    if (t && !tabla.firstChild) {
      const orden = cfg.xs.map((_, i) => i).reverse().slice(0, 400);
      tabla.innerHTML = `<table><thead><tr><th>Periodo</th>${cfg.series.map((s) => `<th>${esc(s.nombre)}</th>`).join('')}</tr></thead>
        <tbody>${orden.map((i) => `<tr><td>${esc(fmtX(cfg.xs[i], i))}</td>${cfg.series.map((s) => `<td class="num">${vacio(s.valores[i]) ? 'N/D' : esc(fmt(s.valores[i]))}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
      tabla.style.maxHeight = '300px'; tabla.style.overflowY = 'auto';
    }
  }));
  requestAnimationFrame(pintar);
  caja.repintar = (nuevo) => { Object.assign(cfg, nuevo); tabla.replaceChildren(); pintar(); };
  return caja;
}
