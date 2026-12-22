// Plegado: las filas marcadas con `extra` se ocultan hasta que se pide verlas. El botón vive fuera de
// lo que se vuelve a dibujar, así que cambiar de periodo o recibir precios no pierde lo elegido.
export function plegable(cont, frase = (n) => `Ver ${n} más`) {
  let pie = cont.nextElementSibling;
  if (!pie?.classList.contains('ver-mas')) {
    pie = document.createElement('div'); pie.className = 'ver-mas';
    pie.innerHTML = '<button type="button" aria-expanded="false"><span></span><svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m2.5 4.5 3.5 3.5 3.5-3.5"/></svg></button>';
    cont.after(pie); cont.classList.add('plegado');
    const b = pie.firstChild; b.setAttribute('aria-controls', cont.id);
    b.addEventListener('click', () => {
      const abrir = cont.classList.contains('plegado'), antes = b.getBoundingClientRect().top;
      cont.classList.toggle('plegado', !abrir); b.setAttribute('aria-expanded', String(abrir)); pie.rotular();
      if (abrir) cont.querySelector('.extra a')?.focus({ preventScroll: true });          // el teclado sigue en lo que acaba de aparecer
      else scrollBy({ top: b.getBoundingClientRect().top - antes, behavior: 'instant' });  // al plegar, el botón no se mueve de su sitio
    });
  }
  pie.rotular = () => {
    const n = cont.querySelectorAll('.extra').length;
    pie.hidden = !n;
    pie.querySelector('span').textContent = cont.classList.contains('plegado') ? frase(n) : 'Ver menos';
  };
  pie.rotular();
}
