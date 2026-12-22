// Telón de cuerdas del hero. Cada cuerda es una empresa; el telón se abre alrededor del cursor o el
// dedo y la cuerda más cercana muestra su nombre. Al buscar, se encienden las que coinciden.
//
// Por qué se mueve suave: cada cuerda es una cadena de 14 puntos simulada a paso fijo (120 Hz) y
// dibujada con interpolación, y NADA cambia de golpe: cursor, brillo, largo y etiqueta se acercan a
// su valor con la misma función exponencial, independiente de los cuadros por segundo.
import { estado } from './datos.js';
import { dinero, pctSigno, claseVar } from './formato.js';

const N = 14, PASO = 1 / 120;
const hacia = (a, b, vel, dt) => a + (b - a) * (1 - Math.exp(-vel * dt));
const suave = (t) => { const x = Math.min(1, Math.max(0, t)); return 1 - (1 - x) ** 4; };

export function cuerdas(lienzo, etiqueta) {
  const ctx = lienzo.getContext('2d'), hero = lienzo.parentElement;
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const vistas = new Set();
  const empresas = [...estado.mercado].sort((a, b) => (b.liqd || 0) - (a.liqd || 0)).filter((f) => !vistas.has(f.e) && vistas.add(f.e));
  const texto = hero.querySelector('.heroe-int');
  let zona = { x0: 0, x1: 0, y: 0 };                              // lo que ocupan título y buscador
  let W = 0, H = 0, hilos = [], buscadas = null, activo = null, elegida = null;
  let cuadro = 0, antes = 0, resto = 0, reloj = 0, visible = true;
  const mano = { x: 0, y: 0, mx: 0, my: 0, fuerza: 0, meta: 0 };   // posición suavizada y su destino
  const rotulo = { x: 0, y: 0, a: 0, t: null };

  const medir = () => {
    const w = hero.clientWidth, h = hero.clientHeight;
    if (w === W && h === H) return;
    W = w; H = h;
    const dpr = Math.min(2, devicePixelRatio || 1);
    lienzo.width = W * dpr; lienzo.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // se mide el texto, no su caja: el h1 ocupa todo el ancho aunque sus letras no
    const b = hero.getBoundingClientRect(), cajas = ['h1', 'form', '.buscados'].map((q) => { const g = document.createRange(); g.selectNodeContents(texto.querySelector(q)); return g.getBoundingClientRect(); });
    zona = { x0: Math.min(...cajas.map((c) => c.left)) - b.left - 20, x1: Math.max(...cajas.map((c) => c.right)) - b.left + 20, y: texto.offsetTop + parseFloat(getComputedStyle(texto).paddingTop) };
    const n = Math.min(empresas.length, Math.round(W / (W < 700 ? 14 : 17)));
    hilos = Array.from({ length: n }, (_, i) => {
      const u = ((i + 0.5) / n) * 2 - 1;                              // −1 … 1 a lo ancho
      const azar = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
      // telón: corto al centro (deja libre el texto) y largo a los lados
      const arco = W < 700 ? 0.13 + 0.1 * Math.abs(u) ** 2 : 0.13 + 0.68 * Math.abs(u) ** 1.7;
      // sobre el texto ninguna baja hasta tocarlo; fuera de él crecen poco a poco, sin escalón
      const x = W * (i + 0.5) / n, fuera = Math.max(0, zona.x0 - x, x - zona.x1);
      const largo = Math.min(H * (arco + 0.12 * azar), Math.max(56, zona.y - 84) - 34 * azar + fuera * 2.2);
      return { f: empresas[(i * 37) % n], x, largo, azar, cerca: 0.45 + 0.55 * ((i * 7) % 5) / 4,
        d: new Float32Array(N), v: new Float32Array(N), p: new Float32Array(N), luz: 0, extra: 0, retraso: Math.abs(u) * 0.45 + azar * 0.25,
        nudos: [0.42 + 0.2 * azar, 0.74 + 0.16 * ((azar * 7) % 1)] };
    });
    // que no se repita ninguna empresa aunque n comparta divisores con 37
    const libres = empresas.slice(0, n), usadas = new Set();
    hilos.forEach((h) => { if (usadas.has(h.f.t)) h.f = null; else usadas.add(h.f.t); });
    hilos.forEach((h) => { if (!h.f) { h.f = libres.find((f) => !usadas.has(f.t)); usadas.add(h.f.t); } });
    dibujar(1); pedir();
  };

  // ---- física: vecino con vecino, un poco de aire y la mano que aparta
  const simular = () => {
    reloj += PASO;
    const R = W < 700 ? 48 : 84;
    for (const h of hilos) {
      h.p.set(h.d);
      for (let k = 1; k < N; k++) {
        const s = k / (N - 1), y = h.largo * s;
        const arriba = h.d[k - 1], abajo = k < N - 1 ? h.d[k + 1] : h.d[k];
        let a = (arriba + abajo - 2 * h.d[k]) * 520 - h.d[k] * 9 - h.v[k] * 5.2;
        a += (Math.sin(reloj * 0.55 + h.x * 0.006 + s * 1.4) + 0.5 * Math.sin(reloj * 0.9 + h.azar * 6)) * 26 * s;
        if (mano.fuerza > 0.004) {
          const dx = h.x + h.d[k] - mano.x, dy = (y - mano.y) * 0.62, q = (dx * dx + dy * dy) / (R * R);
          if (q < 5) a += Math.tanh(dx / 26) * Math.exp(-q) * (W < 700 ? 900 : 1350) * mano.fuerza * (h === activo ? 0.12 : 1);
        }
        h.v[k] += a * PASO; h.d[k] += h.v[k] * PASO;
      }
    }
  };

  const dibujar = (mezcla) => {
    ctx.clearRect(0, 0, W, H); ctx.lineCap = 'round';
    for (const h of hilos) {
      const abre = quieto ? 1 : suave((reloj - h.retraso) / 1.5);
      const L = (h.largo + h.extra) * abre; if (L < 2) continue;
      const px = (k) => h.x + h.p[k] + (h.d[k] - h.p[k]) * mezcla, py = (k) => L * k / (N - 1);
      const base = 0.16 + 0.3 * h.cerca, a = base + (1 - base) * h.luz;
      ctx.strokeStyle = h.luz > 0.01 ? `rgba(${127 + 128 * h.luz},${137 + 76 * h.luz},${201 - 44 * h.luz},${a})` : `rgba(127,137,201,${a})`;
      ctx.lineWidth = 0.8 + 0.7 * h.cerca + 0.9 * h.luz;
      ctx.beginPath(); ctx.moveTo(h.x, 0);
      for (let k = 1; k < N - 1; k++) ctx.quadraticCurveTo(px(k), py(k), (px(k) + px(k + 1)) / 2, (py(k) + py(k + 1)) / 2);
      ctx.lineTo(px(N - 1), py(N - 1)); ctx.stroke();
      ctx.fillStyle = h.luz > 0.01 ? `rgba(${151 + 104 * h.luz},${164 + 49 * h.luz},${255 - 98 * h.luz},${Math.min(1, a + 0.22)})` : `rgba(151,164,255,${a + 0.22})`;
      for (const s of [...h.nudos, 1]) {
        const q = s * (N - 1), k = Math.min(N - 2, Math.floor(q)), r = q - k, g = 1 + 0.5 * h.luz;
        ctx.beginPath(); ctx.ellipse(px(k) + (px(k + 1) - px(k)) * r, py(k) + (py(k + 1) - py(k)) * r, (1.5 + 1.3 * h.cerca) * g, (2.3 + 2 * h.cerca) * g, 0, 0, 7); ctx.fill();
      }
    }
    // etiqueta: sigue el extremo de su cuerda y se funde al cambiar de empresa
    const h = rotulo.h;
    if (h) {
      const ancho = etiqueta.offsetWidth, x = Math.min(W - ancho - 12, Math.max(12, rotulo.x - ancho / 2));
      etiqueta.style.transform = `translate3d(${x.toFixed(1)}px,${rotulo.y.toFixed(1)}px,0)`;
    }
    etiqueta.style.opacity = rotulo.a.toFixed(3);
    etiqueta.style.visibility = rotulo.a < 0.02 ? 'hidden' : 'visible';
  };

  const escribir = (h) => {
    rotulo.h = h; const f = h.f;
    etiqueta.href = `#/accion/${encodeURIComponent(f.t)}`;
    etiqueta.replaceChildren();
    for (const [c, t] of [['n', f.n || f.e], ['p', dinero(f.p, f.cur)], [`v ${claseVar(f.ch)}`, f.ch == null ? '' : pctSigno(f.ch)]]) { const s = document.createElement('span'); s.className = c; s.textContent = t; etiqueta.append(s); }
  };

  // dónde va la etiqueta (su centro): bajo la punta, sin invadir nunca el título ni el buscador
  const lugar = (h) => {
    const m = etiqueta.offsetWidth / 2, punta = h.x + h.d[N - 1], y = h.largo + h.extra + 16;
    let x = Math.min(W - m - 12, Math.max(m + 12, punta));
    if (y > zona.y - 34) {
      if (h.x < zona.x0) x = Math.max(m + 12, Math.min(x, zona.x0 - m));
      else if (h.x > zona.x1) x = Math.min(W - m - 12, Math.max(x, zona.x1 + m));
      if (x + m > zona.x0 + 1 && x - m < zona.x1 - 1) return { x, y: zona.y - 34 };
    }
    return { x, y };
  };

  const paso = (ahora) => {
    cuadro = 0; if (!visible) return;
    const dt = Math.min(0.05, (ahora - (antes || ahora)) / 1000); antes = ahora;
    mano.x = hacia(mano.x, mano.mx, 11, dt); mano.y = hacia(mano.y, mano.my, 11, dt); mano.fuerza = hacia(mano.fuerza, mano.meta, 5, dt);
    for (resto += dt; resto >= PASO; resto -= PASO) simular();
    const foco = elegida ? hilos.find((h) => h.f.t === elegida) : activo;
    for (const h of hilos) {
      const meta = h === foco ? 1 : buscadas ? (buscadas.has(h.f.t) ? 0.55 : 0) : 0;
      h.luz = hacia(h.luz, meta, meta > h.luz ? 9 : 4.5, dt); h.extra = hacia(h.extra, h === foco ? 26 : buscadas?.has(h.f.t) ? 14 : 0, 5, dt);
    }
    // la etiqueta se apaga antes de cambiar de texto y vuelve a aparecer ya en su sitio
    if (foco !== rotulo.h && rotulo.a > 0.04) rotulo.a = hacia(rotulo.a, 0, 22, dt);
    else {
      if (foco && foco !== rotulo.h) { escribir(foco); Object.assign(rotulo, lugar(foco)); }
      rotulo.a = hacia(rotulo.a, foco ? 1 : 0, 12, dt);
      if (foco) { const l = lugar(foco); rotulo.x = hacia(rotulo.x, l.x, 14, dt); rotulo.y = hacia(rotulo.y, l.y, 14, dt); }
    }
    dibujar(resto / PASO); pedir();
  };
  const pedir = () => { if (!cuadro && visible && !quieto) cuadro = requestAnimationFrame(paso); };
  const congelar = () => { if (!quieto) return;                 // sin animación: el cambio se pinta una vez
    const foco = elegida ? hilos.find((h) => h.f.t === elegida) : activo;
    hilos.forEach((h) => { h.luz = h === foco ? 1 : buscadas?.has(h.f.t) ? 0.55 : 0; });
    if (foco) { escribir(foco); Object.assign(rotulo, lugar(foco)); } rotulo.a = foco ? 1 : 0; dibujar(1); };

  const mover = (e) => {
    const r = lienzo.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    if (e.target.closest?.('.telon-rotulo')) return;             // sobre la etiqueta: se queda quieta para poder pulsarla
    if (mano.meta === 0 && mano.fuerza < 0.05) { mano.x = x; mano.y = y; }
    mano.mx = x; mano.my = y; mano.meta = 1;
    const libre = e.target === lienzo || e.pointerType !== 'mouse';
    let mejor = null, dist = 1e9;
    if (libre) for (const h of hilos) {
      if (y > h.largo + 70) continue;
      const d = Math.abs(h.x - x) - (h === activo ? 7 : 0);      // un margen a favor de la actual evita el parpadeo
      if (d < dist) { dist = d; mejor = h; }
    }
    activo = dist < 34 ? mejor : null;
    lienzo.style.cursor = activo ? 'pointer' : '';
    hero.classList.toggle('explorado', !!activo || hero.classList.contains('explorado'));
    pedir(); congelar();
  };
  const salir = (e) => { mano.meta = 0; if (e.pointerType === 'mouse') activo = null; congelar(); };
  let toque = null;
  const bajar = (e) => { toque = { x: e.clientX, y: e.clientY, tipo: e.pointerType, t: activo?.f.t }; mover(e); };
  const pulsar = (e) => {
    const igual = toque && Math.hypot(e.clientX - toque.x, e.clientY - toque.y) < 8;
    // ratón: un clic abre. Dedo: el primer toque muestra la empresa y el segundo (o su etiqueta) la abre.
    if (igual && activo && (toque.tipo === 'mouse' || toque.t === activo.f.t)) location.hash = `#/accion/${encodeURIComponent(activo.f.t)}`;
  };
  hero.addEventListener('pointermove', mover); hero.addEventListener('pointerleave', salir); hero.addEventListener('pointercancel', salir);
  lienzo.addEventListener('pointerdown', bajar); lienzo.addEventListener('click', pulsar);
  const ro = new ResizeObserver(medir); ro.observe(hero);
  if (document.fonts.status !== 'loaded') document.fonts.ready.then(() => { W = 0; medir(); });   // el ancho del título cambia con su fuente
  const io = new IntersectionObserver(([x]) => { visible = x.isIntersecting; antes = 0; pedir(); }); io.observe(hero);

  return {
    /** Resultados de la búsqueda: sus cuerdas se encienden. `t` es la opción marcada en la lista. */
    buscar(resultados, t) {
      buscadas = resultados?.length ? new Set(resultados.map((f) => f.t)) : null; elegida = t || null;
      // una empresa sin cuerda visible (o en otra clase de acción) ocupa una de los lados
      resultados?.forEach((f, i) => { if (!hilos.some((h) => h.f.t === f.t)) { const c = hilos.filter((h) => !buscadas.has(h.f.t)); const h = c[(i * 29 + 5) % Math.max(1, Math.round(c.length * 0.22))]; if (h) h.f = f; } });
      // la empresa marcada se muestra en una cuerda lateral, donde se ve completa junto al texto
      const h = hilos.find((x) => x.f.t === elegida);
      if (h && h.x > zona.x0 - 60 && h.x < zona.x1 + 60) {
        const lado = hilos.filter((x) => !buscadas.has(x.f.t) && (W < 700 || x.x < zona.x0 - 60 || x.x > zona.x1 + 60)).sort((a, b) => Math.abs(a.x - h.x) - Math.abs(b.x - h.x))[4];
        if (lado && W >= 700) [h.f, lado.f] = [lado.f, h.f];
      }
      pedir(); congelar();
    },
    soltar() { ro.disconnect(); io.disconnect(); visible = false; cancelAnimationFrame(cuadro); },
  };
}
