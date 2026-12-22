// Gráficos SVG propios (sin librerías): líneas con área suave, etiquetas directas y barras proporcionadas.
// Reglas: un solo eje Y, marcas finas, rejilla discreta, último periodo destacado, leyenda con 2+ series,
// tooltip con todas las series y vista de tabla equivalente en cada gráfico.
import { esc, vacio } from './formato.js';
import { historia } from './mosaico.js';

const NS = 'http://www.w3.org/2000/svg';
export const COLORES = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)'];
let gid = 0;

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

function margenIzq(ticks, fmt) {
  const largo = Math.max(...ticks.map((t) => String(fmt(t)).length), 2);
  return Math.max(36, Math.min(68, Math.ceil(largo * 6.5 + 14)));
}

function ejeY(svg, ticks, y, ancho, m, fmt) {
  for (const t of ticks) {
    const yy = +y(t).toFixed(1);
    el('line', { class: t === 0 ? 'base' : 'rej', x1: m.izq, x2: ancho - m.der, y1: yy, y2: yy }, svg);
    el('text', { class: 'eje-y', x: m.izq - 8, y: yy + 3.5, 'text-anchor': 'end' }, svg).textContent = fmt(t);
  }
}

function etiquetasX(svg, xs, x, alto, fmtX, ancho, m, destacarUltimo = true) {
  // De derecha a izquierda, dejando un mínimo de separación en PÍXELES: en una acción que
  // se negocia poco las fechas no están repartidas de forma pareja.
  const muestra = xs.slice(-3);
  const largo = Math.max(...muestra.map((v, k) => String(fmtX(v, xs.length - muestra.length + k)).length), 4);
  const minimo = Math.max(48, largo * 6.6 + 14);
  const limiteDer = ancho - Math.min(m.der, 10);
  let ultimo = Infinity;
  for (let i = xs.length - 1; i >= 0; i--) {
    const px = x(i);
    if (ultimo - px < minimo || px < m.izq - 6) continue;
    const alBorde = px + largo * 3.3 > limiteDer;
    const esUlt = destacarUltimo && i === xs.length - 1;
    el('text', {
      class: esUlt ? 'eje-x ult' : 'eje-x',
      x: alBorde ? limiteDer : px,
      y: alto - 7,
      'text-anchor': alBorde ? 'end' : 'middle',
    }, svg).textContent = fmtX(xs[i], i);
    ultimo = px;
  }
}

function crearGradiente(defs, color, opTop, opBot = 0) {
  const id = `qg-${++gid}`;
  const lg = el('linearGradient', { id, x1: '0', y1: '0', x2: '0', y2: '1' }, defs);
  el('stop', { offset: '0%', style: `stop-color:${color};stop-opacity:${opTop}` }, lg);
  el('stop', { offset: '100%', style: `stop-color:${color};stop-opacity:${opBot}` }, lg);
  return id;
}

function formatoDirecto(cfg, fmtY) {
  if (cfg.fmtDirect) return cfg.fmtDirect;
  if (!cfg.fmtTip) return fmtY;
  return (v) => {
    const t = String(cfg.fmtTip(v));
    return t.length <= 9 ? t : String(fmtY(v));
  };
}

/**
 * Líneas. cfg = { xs: [...], series: [{nombre, color, valores}], fmtY, fmtX, alto, area, tiempo, desdeCero, fmtTip, fmtDirect }
 * `tiempo: true` espacia los puntos según su fecha (xs son Date); si no, uniformemente.
 */
export function lineas(lienzo, cfg) {
  const dibujar = () => {
    lienzo.querySelector('svg')?.remove();
    const ancho = Math.max(280, lienzo.clientWidth || 600);
    const alto = cfg.alto || 240;
    const todos = cfg.series.flatMap((s) => s.valores).filter((v) => !vacio(v));
    if (!todos.length) { lienzo.innerHTML = '<div class="vacio">Sin datos suficientes para graficar</div>'; return; }

    let min = Math.min(...todos), max = Math.max(...todos);
    if (cfg.desdeCero) { min = Math.min(0, min); max = Math.max(0, max); }
    const margen = (max - min) * 0.08 || Math.abs(max) * 0.08 || 1;
    // con datos que nunca son negativos (un precio), el eje no baja de cero
    const piso = min >= 0 ? Math.max(0, min - margen) : min - margen;
    const ticks = marcas(cfg.desdeCero && min === 0 ? 0 : piso, max + margen, alto < 220 ? 3 : 4);
    const y0 = ticks[0], y1 = ticks[ticks.length - 1];
    const fmtY = cfg.fmtY || ((v) => v);
    const fmtX = cfg.fmtX || ((v) => v);
    const fmtDir = formatoDirecto(cfg, fmtY);

    // calcular último punto válido de cada serie para etiquetas directas a la derecha
    const finales = [];
    cfg.series.forEach((s, si) => {
      let ult = null;
      for (let i = s.valores.length - 1; i >= 0; i--) {
        if (!vacio(s.valores[i])) { ult = i; break; }
      }
      if (ult !== null) {
        finales.push({
          si,
          i: ult,
          v: s.valores[ult],
          color: s.color || COLORES[si],
          texto: String(fmtDir(s.valores[ult])),
        });
      }
    });

    const mostrarDir = cfg.etiquetasDirectas !== false && ancho >= 290 && finales.length > 0 && finales.length <= 4;
    const maxFinLen = mostrarDir ? Math.max(...finales.map((f) => f.texto.length), 3) : 0;
    const m = {
      izq: margenIzq(ticks, fmtY),
      der: mostrarDir ? Math.max(50, Math.min(88, Math.ceil(maxFinLen * 6.9 + (cfg.series.length > 1 ? 24 : 16)))) : 14,
      arr: 16,
      aba: 28,
    };

    const svg = el('svg', { viewBox: `0 0 ${ancho} ${alto}`, height: alto, role: 'img', 'aria-label': cfg.titulo || 'Gráfico de líneas' });
    const defs = el('defs', {}, svg);
    const y = (v) => m.arr + (alto - m.arr - m.aba) * (1 - (v - y0) / (y1 - y0));
    const n = cfg.xs.length;
    const t0 = cfg.tiempo ? +cfg.xs[0] : 0, t1 = cfg.tiempo ? +cfg.xs[n - 1] : n - 1;
    const x = (i) => {
      const p = cfg.tiempo ? (+cfg.xs[i] - t0) / (t1 - t0 || 1) : (n === 1 ? 0.5 : i / (n - 1));
      return m.izq + (ancho - m.izq - m.der) * p;
    };

    ejeY(svg, ticks, y, ancho, m, fmtY);
    etiquetasX(svg, cfg.xs, x, alto, fmtX, ancho, m, true);

    // guía discreta en el último periodo
    if (finales.length) {
      const iUlt = Math.max(...finales.map((f) => f.i));
      const xUlt = +x(iUlt).toFixed(1);
      el('line', { class: 'ult-guia', x1: xUlt, x2: xUlt, y1: m.arr, y2: alto - m.aba }, svg);
    }

    // decidir qué serie lleva área suave: siempre si `cfg.area` o 1 serie; en multi-serie no temporal,
    // un velo muy suave bajo la serie con mayor promedio para dar atmósfera sin enturbiar cruces.
    let serieArea = -1;
    if (cfg.area !== false) {
      if (cfg.area || cfg.series.length === 1) serieArea = 0;
      else if (!cfg.tiempo && cfg.series.length <= 3) {
        let mejorProm = -Infinity;
        cfg.series.forEach((s, si) => {
          const ok = s.valores.filter((v) => !vacio(v));
          if (!ok.length) return;
          const prom = ok.reduce((a, b) => a + b, 0) / ok.length;
          if (prom > mejorProm) { mejorProm = prom; serieArea = si; }
        });
      }
    }

    const baseArea = y(Math.max(y0, Math.min(0, y1)));
    const anchoLinea = cfg.series.length >= 3 ? 2 : 2.25;
    const tramos = cfg.series.map((s) => {
      const segs = [];
      let seg = [];
      s.valores.forEach((v, i) => {
        if (vacio(v)) { if (seg.length) { segs.push(seg); seg = []; } return; }
        seg.push([i, v]);
      });
      if (seg.length) segs.push(seg);
      return segs;
    });

    // áreas suaves primero (detrás de todas las líneas)
    cfg.series.forEach((s, si) => {
      const pintarArea = cfg.area ? true : si === serieArea;
      if (!pintarArea) return;
      const segs = tramos[si];
      if (!segs.length) return;
      const color = s.color || COLORES[si];
      const op = cfg.area ? 0.24 : (cfg.series.length === 1 ? 0.2 : 0.1);
      const id = crearGradiente(defs, color, op, 0);
      for (const seg of segs) {
        if (seg.length < 2) continue;
        const dLinea = seg.map(([i, v], k) => `${k ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
        const xIni = x(seg[0][0]).toFixed(1), xFin = x(seg[seg.length - 1][0]).toFixed(1);
        el('path', { d: `${dLinea}L${xFin},${baseArea.toFixed(1)}L${xIni},${baseArea.toFixed(1)}Z`, fill: `url(#${id})` }, svg);
      }
    });

    // líneas rectas fieles a los datos (sin suavizado que falsee) + vértices en series cortas + halo en el último
    const puntosIntermedios = !cfg.tiempo && n <= 7;
    cfg.series.forEach((s, si) => {
      const color = s.color || COLORES[si];
      const segs = tramos[si];
      let d = '';
      for (const seg of segs) {
        d += seg.map(([i, v], k) => `${k ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
      }
      if (!d) return;
      el('path', { d, fill: 'none', style: `stroke:${color};stroke-width:${anchoLinea};stroke-linejoin:round;stroke-linecap:round` }, svg);
      if (puntosIntermedios) {
        const ult = finales.find((f) => f.si === si)?.i;
        for (const seg of segs) {
          for (const [i, v] of seg) {
            if (i === ult) continue;
            el('circle', { cx: x(i).toFixed(1), cy: y(v).toFixed(1), r: 2.3, style: `fill:${color};stroke:var(--superficie);stroke-width:1.2` }, svg);
          }
        }
      }
    });

    // último punto destacado (halo suave + punto nítido)
    for (const f of finales) {
      const cx = +x(f.i).toFixed(1), cy = +y(f.v).toFixed(1);
      el('circle', { cx, cy, r: 7.5, style: `fill:${f.color};opacity:.16` }, svg);
      el('circle', { cx, cy, r: 3.8, style: `fill:${f.color};stroke:var(--superficie);stroke-width:2` }, svg);
    }

    // etiquetas directas al final de cada línea con separación vertical anti-colisión
    if (mostrarDir) {
      const etqs = finales.map((f) => ({ ...f, rawY: y(f.v), ly: y(f.v) })).sort((a, b) => a.rawY - b.rawY);
      const minGap = 14;
      const topLim = m.arr + 5;
      const botLim = alto - m.aba - 3;
      for (let k = 1; k < etqs.length; k++) {
        if (etqs[k].ly < etqs[k - 1].ly + minGap) etqs[k].ly = etqs[k - 1].ly + minGap;
      }
      if (etqs[etqs.length - 1].ly > botLim) {
        etqs[etqs.length - 1].ly = botLim;
        for (let k = etqs.length - 2; k >= 0; k--) {
          etqs[k].ly = Math.min(etqs[k].ly, etqs[k + 1].ly - minGap);
        }
      }
      for (const e of etqs) e.ly = Math.max(topLim, Math.min(botLim, e.ly));

      const xDer = ancho - m.der;
      const conMarca = cfg.series.length > 1;
      for (const e of etqs) {
        const xFin = x(e.i);
        const xTexto = xDer + (conMarca ? 16 : 9);
        if (Math.abs(e.ly - e.rawY) > 3.5 || xDer - xFin > 8) {
          el('path', {
            d: `M${(xFin + 6).toFixed(1)},${e.rawY.toFixed(1)}L${(xDer + (conMarca ? 6 : 5)).toFixed(1)},${e.ly.toFixed(1)}`,
            fill: 'none',
            style: `stroke:${e.color};stroke-width:1;opacity:.45`,
          }, svg);
        }
        if (conMarca) {
          el('circle', { cx: (xDer + 10).toFixed(1), cy: e.ly.toFixed(1), r: 2.4, style: `fill:${e.color}` }, svg);
        }
        el('text', { class: 'etq-fin', x: xTexto.toFixed(1), y: (e.ly + 3.5).toFixed(1) }, svg).textContent = e.texto;
      }
    }

    // cursor: línea vertical + globo con todas las series
    const cruz = el('line', { class: 'cruz', y1: m.arr, y2: alto - m.aba, visibility: 'hidden' }, svg);
    const puntos = cfg.series.map((s, si) => el('circle', { r: 4.2, visibility: 'hidden', style: `fill:${s.color || COLORES[si]};stroke:var(--superficie);stroke-width:2` }, svg));
    const zona = el('rect', { x: m.izq, y: m.arr, width: ancho - m.izq - m.der, height: alto - m.arr - m.aba, fill: 'transparent' }, svg);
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

/** Barras agrupadas. cfg = { xs: [etiquetas], series: [{nombre, color, valores}], fmtY, fmtDirect, alto } */
export function barras(lienzo, cfg) {
  const dibujar = () => {
    lienzo.querySelector('svg')?.remove();
    const ancho = Math.max(280, lienzo.clientWidth || 600);
    const alto = cfg.alto || 240;
    const todos = cfg.series.flatMap((s) => s.valores).filter((v) => !vacio(v));
    if (!todos.length) { lienzo.innerHTML = '<div class="vacio">Sin datos suficientes para graficar</div>'; return; }

    const min = Math.min(0, ...todos), max = Math.max(0, ...todos);
    const ticks = marcas(min < 0 ? min * 1.08 : 0, max > 0 ? max * 1.12 : 1, alto < 220 ? 3 : 4);
    const y0 = ticks[0], y1 = ticks[ticks.length - 1];
    const fmtY = cfg.fmtY || ((v) => v);
    const fmtDir = cfg.fmtDirect || fmtY;
    const m = { izq: margenIzq(ticks, fmtY), der: 10, arr: 22, aba: 28 };

    const svg = el('svg', { viewBox: `0 0 ${ancho} ${alto}`, height: alto, role: 'img', 'aria-label': cfg.titulo || 'Gráfico de barras' });
    const defs = el('defs', {}, svg);
    const y = (v) => m.arr + (alto - m.arr - m.aba) * (1 - (v - y0) / (y1 - y0));
    const n = cfg.xs.length, k = cfg.series.length;
    const banda = (ancho - m.izq - m.der) / n;
    const gap = k === 1 ? 0 : Math.max(3, Math.min(7, banda * 0.055));
    const grosor = k === 1
      ? Math.max(8, Math.min(38, banda * 0.56))
      : Math.max(4, Math.min(32, (banda * 0.66 - gap * (k - 1)) / k));
    const grupo = grosor * k + gap * (k - 1);
    const xc = (i) => m.izq + banda * (i + 0.5);

    ejeY(svg, ticks, y, ancho, m, fmtY);
    etiquetasX(svg, cfg.xs, xc, alto, cfg.fmtX || ((v) => v), ancho, m, true);

    // franja suave destacando el último periodo, ceñida al grupo de barras
    const wFondo = Math.max(12, Math.min(banda - 4, grupo + Math.max(14, grosor * 0.9)));
    if (n > 1) {
      el('rect', {
        class: 'ult-fondo',
        x: (xc(n - 1) - wFondo / 2).toFixed(1),
        y: (m.arr - 6).toFixed(1),
        width: wFondo.toFixed(1),
        height: (alto - m.arr - m.aba + 6).toFixed(1),
        rx: 7,
      }, svg);
    }

    const resaltes = [];
    for (let i = 0; i < n; i++) {
      resaltes.push(el('rect', {
        class: 'bar-hover',
        x: (xc(i) - wFondo / 2).toFixed(1),
        y: (m.arr - 6).toFixed(1),
        width: wFondo.toFixed(1),
        height: (alto - m.arr - m.aba + 6).toFixed(1),
        rx: 7,
        visibility: 'hidden',
      }, svg));
    }

    // gradientes sutiles para dar cuerpo al último periodo sin brillo artificial
    const gradsUlt = cfg.series.map((s, si) => crearGradiente(defs, s.color || COLORES[si], 1, 0.84));
    const base = y(0);
    const coords = []; // para etiquetas directas sin solapamiento

    cfg.series.forEach((s, si) => {
      const color = s.color || COLORES[si];
      s.valores.forEach((v, i) => {
        if (vacio(v)) return;
        const x = xc(i) - grupo / 2 + si * (grosor + gap);
        const tope = y(v);
        const h = Math.max(v === 0 ? 1 : 2, Math.abs(tope - base));
        const topeReal = v >= 0 ? base - h : base + h;
        const rr = Math.min(5, grosor * 0.38, h * 0.5);
        const esUlt = i === n - 1;
        // extremo redondeado en el lado del dato, recto en la base
        const d = v >= 0
          ? `M${x.toFixed(1)},${base.toFixed(1)}V${(topeReal + rr).toFixed(1)}Q${x.toFixed(1)},${topeReal.toFixed(1)} ${(x + rr).toFixed(1)},${topeReal.toFixed(1)}H${(x + grosor - rr).toFixed(1)}Q${(x + grosor).toFixed(1)},${topeReal.toFixed(1)} ${(x + grosor).toFixed(1)},${(topeReal + rr).toFixed(1)}V${base.toFixed(1)}Z`
          : `M${x.toFixed(1)},${base.toFixed(1)}V${(topeReal - rr).toFixed(1)}Q${x.toFixed(1)},${topeReal.toFixed(1)} ${(x + rr).toFixed(1)},${topeReal.toFixed(1)}H${(x + grosor - rr).toFixed(1)}Q${(x + grosor).toFixed(1)},${topeReal.toFixed(1)} ${(x + grosor).toFixed(1)},${(topeReal - rr).toFixed(1)}V${base.toFixed(1)}Z`;
        el('path', {
          d,
          fill: esUlt ? `url(#${gradsUlt[si]})` : color,
          style: esUlt ? '' : 'opacity:.76',
        }, svg);
        coords.push({ si, i, v, cx: x + grosor / 2, tope: topeReal, esUlt });
      });
    });

    el('line', { class: 'base', x1: m.izq, x2: ancho - m.der, y1: +base.toFixed(1), y2: +base.toFixed(1) }, svg);

    // etiquetas directas donde quepan sin colisión
    if (cfg.etiquetasDirectas !== false && coords.length) {
      const ocupadas = [];
      const intentar = (c) => {
        const txt = String(fmtDir(c.v));
        const w = txt.length * 6.1 + 6;
        const ly = c.v >= 0 ? Math.max(11, c.tope - 5) : Math.min(alto - m.aba - 2, c.tope + 11);
        const x1 = Math.max(m.izq, c.cx - w / 2), x2 = Math.min(ancho - 2, c.cx + w / 2);
        const cx = (x1 + x2) / 2;
        const box = { x1: cx - w / 2 - 2, x2: cx + w / 2 + 2, y1: ly - 10, y2: ly + 2 };
        if (ocupadas.some((o) => !(box.x2 < o.x1 || box.x1 > o.x2 || box.y2 < o.y1 || box.y1 > o.y2))) return;
        ocupadas.push(box);
        el('text', {
          class: c.esUlt ? 'etq-bar ult' : 'etq-bar',
          x: cx.toFixed(1),
          y: ly.toFixed(1),
          'text-anchor': 'middle',
        }, svg).textContent = txt;
      };

      if (k === 1) {
        // 1 serie: priorizar último, luego máximo, luego el resto de derecha a izquierda
        const ult = coords.find((c) => c.esUlt);
        if (ult) intentar(ult);
        const pico = coords.reduce((a, b) => (Math.abs(b.v) > Math.abs(a.v) ? b : a), coords[0]);
        if (pico && pico !== ult) intentar(pico);
        if (banda >= 34) {
          for (let j = coords.length - 1; j >= 0; j--) {
            if (coords[j] !== ult && coords[j] !== pico) intentar(coords[j]);
          }
        }
      } else if (banda >= 42) {
        // varias series: etiquetar el último periodo y la serie principal sin solapar
        const delUltimo = coords.filter((c) => c.esUlt).sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
        for (const c of delUltimo) {
          if (c.si === 0 || grosor >= 10) intentar(c);
        }
        if (banda >= 56) {
          const prim = coords.filter((c) => c.si === 0 && !c.esUlt).reverse();
          for (const c of prim) intentar(c);
        }
      }
    }

    const g = globo(lienzo);
    const zona = el('rect', { x: m.izq, y: m.arr, width: ancho - m.izq - m.der, height: alto - m.arr - m.aba, fill: 'transparent' }, svg);
    const mover = (ev) => {
      const r = svg.getBoundingClientRect();
      const px = (ev.clientX - r.left) * (ancho / r.width);
      const i = Math.max(0, Math.min(n - 1, Math.floor((px - m.izq) / banda)));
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
  const llenarTabla = () => {
    if (tabla.hidden || tabla.firstChild) return;
    const orden = cfg.xs.map((_, i) => i).reverse().slice(0, 400);
    tabla.innerHTML = `<table><thead><tr><th>Periodo</th>${cfg.series.map((s) => `<th>${esc(s.nombre)}</th>`).join('')}</tr></thead>
      <tbody>${orden.map((i) => `<tr><td>${esc(fmtX(cfg.xs[i], i))}</td>${cfg.series.map((s) => `<td class="num">${vacio(s.valores[i]) ? 'N/D' : esc(fmt(s.valores[i]))}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    tabla.style.maxHeight = '300px'; tabla.style.overflowY = 'auto';
  };
  caja.querySelectorAll('.segmento button').forEach((b) => b.addEventListener('click', () => {
    const t = b.dataset.v === 't';
    caja.querySelectorAll('.segmento button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    lienzo.hidden = t; tabla.hidden = !t;
    llenarTabla();
  }));
  requestAnimationFrame(pintar);
  caja.repintar = (nuevo) => { Object.assign(cfg, nuevo); tabla.replaceChildren(); llenarTabla(); pintar(); caja.alCambiar?.(); };
  caja.cfg = cfg;
  return caja;
}

/**
 * Visor: a la izquierda la lista de gráficos, cada uno con su último dato y su mini-vista; a la derecha,
 * el elegido en grande. Todos ocupan la misma celda, así la altura no salta al cambiar de uno a otro.
 */
export function visor(nombre, id, grafs) {
  const caja = document.createElement('div');
  caja.className = 'pano visor'; caja.dataset.n = grafs.length;
  caja.innerHTML = '<div class="visor-lista" role="tablist"></div><div class="visor-escena"></div>';
  const [lista, escena] = caja.children;
  lista.setAttribute('aria-label', nombre);
  const enFila = matchMedia('(max-width: 700px)');
  const orientar = () => lista.setAttribute('aria-orientation', enFila.matches ? 'horizontal' : 'vertical');
  enFila.addEventListener('change', orientar); orientar();
  const botones = grafs.map((g, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'visor-op'; b.id = `${id}-op${i}`; b.setAttribute('role', 'tab'); b.setAttribute('aria-controls', `${id}-g${i}`);
    g.id = `${id}-g${i}`; g.setAttribute('role', 'tabpanel'); g.setAttribute('aria-labelledby', b.id);
    const pintar = () => {
      const { titulo, xs, series, tipo, fmtTip, fmtY } = g.cfg, s = series[0];
      const k = s.valores.findLastIndex((v) => !vacio(v));
      const conVista = s.valores.filter((v) => !vacio(v)).length > 1;   // con un solo dato no hay evolución que dibujar
      b.innerHTML = `<span class="l">${esc(titulo)}</span><span class="v">${k < 0 ? 'N/D' : esc((fmtTip || fmtY)(s.valores[k]))}</span>${!conVista ? '' : historia({ serie: { xs, valores: s.valores }, serieTipo: tipo, serieNombre: s.nombre })}`;
      b.style.setProperty('--serie', s.color || COLORES[0]);
    };
    pintar(); g.alCambiar = pintar;
    b.addEventListener('click', () => elegir(i));
    return b;
  });
  const elegir = (i) => botones.forEach((b, k) => {
    b.setAttribute('aria-selected', String(k === i)); b.tabIndex = k === i ? 0 : -1; grafs[k].classList.toggle('elegido', k === i);
  });
  lista.addEventListener('keydown', (e) => {
    const n = botones.length, i = botones.indexOf(document.activeElement);
    const j = { ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i - 1 + n, ArrowLeft: i - 1 + n, Home: 0, End: n - 1 }[e.key];
    if (i < 0 || j === undefined) return;
    e.preventDefault(); elegir(j % n); botones[j % n].focus();
  });
  lista.append(...botones); escena.append(...grafs); elegir(0);
  return caja;
}
