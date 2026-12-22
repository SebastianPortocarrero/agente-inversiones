// El hilo guía: baja y sube con la pantalla uniendo las secciones de cada página, y ata un nudo en cada
// título (h1 y h2) por el que pasa; al subir, lo desata. Los nudos se ubican midiendo la página, así que sirven para cualquier vista y
// se reacomodan solos cuando el contenido cambia.
const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;

export function tenderHilo(cont) {
  const guia = document.createElement('div'); guia.className = 'guia'; guia.setAttribute('aria-hidden', 'true'); guia.innerHTML = '<i></i>';
  cont.prepend(guia); cont.classList.add('hilada');
  const hilo = guia.firstChild, nudos = [];
  let y = 0, alto = 0, antes = 0, id = 0, sucio = true;

  const ubicar = () => {
    sucio = false; const arriba = cont.getBoundingClientRect().top; alto = cont.offsetHeight;
    const titulos = [...cont.querySelectorAll('h1, h2')].filter((t) => t.offsetParent);
    while (nudos.length < titulos.length) { const el = document.createElement('b'); guia.append(el); nudos.push({ el, y: 0 }); }
    while (nudos.length > titulos.length) nudos.pop().el.remove();
    titulos.forEach((t, i) => {
      // el nudo acompaña a la primera línea del título
      const r = document.createRange(); r.selectNodeContents(t); const l = r.getClientRects()[0] || t.getBoundingClientRect();
      nudos[i].y = l.top - arriba + l.height / 2; nudos[i].el.style.top = `${nudos[i].y.toFixed(1)}px`;
    });
  };
  const paso = (ahora) => {
    id = 0; if (sucio) ubicar();
    const abajo = scrollY + innerHeight >= document.documentElement.scrollHeight - 4;
    const meta = quieto || abajo ? alto : Math.min(alto, Math.max(0, innerHeight * 0.82 - cont.getBoundingClientRect().top));   // sigue a la pantalla al bajar y al subir
    const dt = Math.min(0.05, (ahora - (antes || ahora)) / 1000); antes = ahora;
    y = quieto ? meta : y + (meta - y) * (1 - Math.exp(-4.5 * dt)); if (Math.abs(meta - y) < 0.4) y = meta;
    hilo.style.transform = `translate3d(0,${(y - alto).toFixed(1)}px,0)`;
    for (const n of nudos) n.el.classList.toggle('atado', n.y < y);
    if (y !== meta) id = requestAnimationFrame(paso); else antes = 0;
  };
  const pedir = () => { if (!id) id = requestAnimationFrame(paso); };
  const medir = () => { sucio = true; pedir(); };
  addEventListener('scroll', pedir, { passive: true });
  const ro = new ResizeObserver(medir); ro.observe(cont);
  const mo = new MutationObserver((cs) => { if (cs.some((c) => !guia.contains(c.target))) medir(); }); mo.observe(cont, { childList: true, subtree: true });
  document.fonts.ready.then(medir);
  return () => { removeEventListener('scroll', pedir); ro.disconnect(); mo.disconnect(); cancelAnimationFrame(id); };
}

/** Barra de hilo: `parte` va de 0 a 1 y siempre se mide desde cero. */
export const hebra = (parte = 0) => `<span class="hebra" aria-hidden="true" style="--largo:${parte.toFixed(4)}"><i></i></span>`;
