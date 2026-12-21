// Panel lateral con el detalle de un indicador (fórmula, datos usados, histórico).
const panel = document.getElementById('panel');
const fondo = document.getElementById('panel-fondo');
let devolverFoco = null;

export function abrirPanel(contenido) {
  devolverFoco = document.activeElement;
  panel.replaceChildren(contenido);
  const x = document.createElement('button');
  x.className = 'cerrar'; x.type = 'button'; x.setAttribute('aria-label', 'Cerrar'); x.textContent = '×';
  x.addEventListener('click', cerrarPanel);
  panel.prepend(x);
  panel.classList.add('abierto'); fondo.classList.add('abierto');
  panel.scrollTop = 0; x.focus();
}

export function cerrarPanel() {
  if (!panel.classList.contains('abierto')) return;
  panel.classList.remove('abierto'); fondo.classList.remove('abierto');
  devolverFoco?.focus?.();
}

fondo.addEventListener('click', cerrarPanel);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrarPanel(); });
