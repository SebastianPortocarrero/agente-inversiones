// Fondo del hero: un quipu hecho con datos. Cada cuerda es una empresa con cobertura completa;
// sus nudos marcan en qué lugar del mercado está (más abajo = más alto) en tres medidas.
// Al acercar el cursor la cuerda se mece y muestra el nombre; un clic abre su ficha.
import { estado } from './datos.js';
import { pct, veces, vacio } from './formato.js';

const NUDOS = [['roe', '#97a4ff'], ['dy', '#4fd6a0'], ['pvp', '#ffb86b']];

export function cuerdas(lienzo, clave) {
  const ctx = lienzo.getContext('2d'), padre = lienzo.parentElement;
  const vistas = new Set();
  const todas = estado.mercado.filter((f) => f.cob === 'smv' && !vistas.has(f.e) && vistas.add(f.e));
  const rango = Object.fromEntries(NUDOS.map(([k]) => {
    const v = todas.map((f) => f[k]).filter((x) => !vacio(x)).sort((a, b) => a - b);
    return [k, (x) => v.findIndex((y) => y >= x) / Math.max(1, v.length - 1)];
  }));
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches, textoClave = clave.textContent;
  let W = 0, H = 0, hilos = [], cursor = null, activo = null, cuadro = 0;
  const medir = () => {
    W = padre.clientWidth; H = padre.clientHeight;
    const dpr = Math.min(2, devicePixelRatio || 1);
    lienzo.width = W * dpr; lienzo.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.min(todas.length, Math.floor(W / 24)), paso = W / n;
    hilos = todas.slice(0, n).map((f, i) => ({ f, x: paso * (i + 0.5), largo: H * (0.5 + 0.34 * Math.abs(Math.sin(i * 2.4))), d: 0, v: 0,
      nudos: NUDOS.filter(([k]) => !vacio(f[k])).map(([k, c]) => [0.18 + 0.78 * rango[k](f[k]), c]) }));
    pedir();
  };
  const dibujar = () => {
    cuadro = 0; ctx.clearRect(0, 0, W, H);
    let vivo = false;
    for (const h of hilos) {
      const dist = cursor ? h.x - cursor.x : 999;
      const meta = Math.abs(dist) < 90 ? Math.sign(dist || 1) * (90 - Math.abs(dist)) * 0.28 : 0;
      h.v = (h.v + (meta - h.d) * 0.06) * 0.86; h.d = quieto ? 0 : h.d + h.v;
      if (Math.abs(h.v) > 0.02 || Math.abs(meta - h.d) > 0.1) vivo = !quieto;
      // el centro queda tenue para que el título y el buscador se lean sin competencia
      const lejos = Math.min(1, Math.abs(h.x - W / 2) / Math.min(W / 2, 560));
      const a = h === activo ? 1 : 0.1 + 0.62 * lejos ** 2.2;
      const en = (t) => [h.x + h.d * t * t, h.largo * t];
      ctx.globalAlpha = a * 0.6; ctx.strokeStyle = '#7f89c9'; ctx.lineWidth = h === activo ? 2 : 1.2;
      ctx.beginPath(); ctx.moveTo(h.x, 0); ctx.quadraticCurveTo(h.x, h.largo / 2, ...en(1)); ctx.stroke();
      ctx.globalAlpha = a;
      for (const [t, c] of h.nudos) { ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(...en(t), 3.6, 5, 0, 0, 7); ctx.fill(); }
    }
    ctx.globalAlpha = 1;
    if (vivo) pedir();
  };
  const pedir = () => { if (!cuadro) cuadro = requestAnimationFrame(dibujar); };
  const mover = (e) => {
    const r = lienzo.getBoundingClientRect(); cursor = { x: e.clientX - r.left, y: e.clientY - r.top };
    const libre = e.target === lienzo && e.pointerType === 'mouse';
    activo = libre ? hilos.reduce((m, h) => (Math.abs(h.x - cursor.x) < Math.abs(m.x - cursor.x) ? h : m), hilos[0]) : null;
    lienzo.style.cursor = activo ? 'pointer' : '';
    clave.textContent = activo ? `${activo.f.n} (${activo.f.t}) · ROE ${pct(activo.f.roe, 1)} · Dividend yield ${pct(activo.f.dy)} · P/VL ${veces(activo.f.pvp)}` : textoClave;
    pedir();
  };
  const salir = () => { cursor = activo = null; clave.textContent = textoClave; pedir(); };
  const abrir = () => { if (activo) location.hash = `#/accion/${encodeURIComponent(activo.f.t)}`; };
  padre.addEventListener('pointermove', mover); padre.addEventListener('pointerleave', salir); lienzo.addEventListener('click', abrir);
  const ro = new ResizeObserver(medir); ro.observe(padre);
  return () => { ro.disconnect(); cancelAnimationFrame(cuadro); };
}
