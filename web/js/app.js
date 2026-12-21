// Arranque, enrutador por hash y elementos comunes (buscador, tema, indicador "en vivo").
import { estado, iniciar, buscar, horaLima } from './datos.js';
import { esc, fecha, dinero, pctSigno, claseVar } from './formato.js';
import { inicio } from './vistas/inicio.js';
import { acciones } from './vistas/acciones.js';
import { empresa } from './vistas/empresa.js';
import { comparar } from './vistas/comparar.js';
import { metodologia } from './vistas/metodologia.js';
import { validacion } from './vistas/validacion.js';
import { cerrarPanel } from './panel.js';

const vista = document.getElementById('vista');
let limpiar = null;      // función de limpieza de la vista activa

const RUTAS = [
  [/^\/?$/, 'inicio', inicio],
  [/^\/acciones\/?$/, 'acciones', acciones],
  [/^\/accion\/([^/]+)\/?$/, 'acciones', empresa],
  [/^\/comparar(?:\/(.*))?$/, 'comparar', comparar],
  [/^\/metodologia\/?$/, 'metodologia', metodologia],
  [/^\/validacion\/?$/, 'metodologia', validacion],
];

async function navegar() {
  const [ruta, consulta = ''] = (location.hash.replace(/^#/, '') || '/').split('?');
  const partes = ruta.split('#');           // "#/accion/X#dividendos" → ancla interna
  for (const [re, nombre, fn] of RUTAS) {
    const m = re.exec(partes[0]);
    if (!m) continue;
    document.querySelectorAll('[data-ruta]').forEach((a) => a.classList.toggle('activa', a.dataset.ruta === nombre));
    if (typeof limpiar === 'function') limpiar();
    limpiar = null;
    cerrarPanel();
    try {
      limpiar = await fn(vista, ...m.slice(1).map((x) => (x ? decodeURIComponent(x) : x)), new URLSearchParams(consulta));
    } catch (e) {
      console.error(e);
      vista.innerHTML = `<div class="cargando">No se pudo cargar esta página.<br><span class="mini">${esc(e.message)}</span><br><br><a class="btn" href="#/">Volver al inicio</a></div>`;
    }
    window.scrollTo(0, 0);
    return;
  }
  vista.innerHTML = '<div class="cargando">Página no encontrada. <a href="#/">Volver al inicio</a></div>';
}

// ---------- buscador
const campo = document.getElementById('buscar');
const lista = document.getElementById('sugerencias');
let sel = -1;
function pintarSugerencias() {
  const res = buscar(campo.value);
  sel = res.length ? 0 : -1;
  lista.innerHTML = res.map((f, i) => `
    <a href="#/accion/${encodeURIComponent(f.t)}" role="option" class="${i === 0 ? 'sel' : ''}">
      <span class="tk">${esc(f.t)}</span><span class="em">${esc(f.n || f.e)}</span>
      <span class="num">${dinero(f.p, f.cur)}</span>
    </a>`).join('') || (campo.value.trim() ? '<a role="option" aria-disabled="true"><span class="em">Sin resultados</span></a>' : '');
  lista.classList.toggle('abierta', !!campo.value.trim());
}
campo.addEventListener('input', pintarSugerencias);
campo.addEventListener('focus', pintarSugerencias);
campo.addEventListener('keydown', (e) => {
  const items = [...lista.querySelectorAll('a[href]')];
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    if (!items.length) return;
    sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items.forEach((a, i) => a.classList.toggle('sel', i === sel));
    items[sel].scrollIntoView({ block: 'nearest' });
  } else if (e.key === 'Enter' && items[sel]) {
    location.hash = items[sel].getAttribute('href');
    cerrarBusqueda();
  } else if (e.key === 'Escape') cerrarBusqueda();
});
function cerrarBusqueda() { lista.classList.remove('abierta'); campo.value = ''; campo.blur(); }
lista.addEventListener('click', () => setTimeout(cerrarBusqueda, 0));
document.addEventListener('click', (e) => { if (!e.target.closest('.buscador')) lista.classList.remove('abierta'); });
document.addEventListener('keydown', (e) => {
  if (e.key === '/' && !/input|textarea|select/i.test(document.activeElement.tagName)) { e.preventDefault(); campo.focus(); }
});

// ---------- tema
document.getElementById('tema').addEventListener('click', () => {
  const raiz = document.documentElement;
  const oscuro = raiz.dataset.theme ? raiz.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  raiz.dataset.theme = oscuro ? 'light' : 'dark';
  try { localStorage.setItem('tema', raiz.dataset.theme); } catch (e) { /* sin almacenamiento */ }
});

// ---------- indicador de cotizaciones + valores que se actualizan solos
function pintarVivo() {
  const caja = document.getElementById('envivo');
  const { ok, hora } = estado.vivo;
  caja.classList.toggle('ok', ok);
  const h = horaLima(hora);
  // Antes de la primera operación del día la BVL aún no informa hora: se muestra el último cierre
  const cierre = estado.mercado.reduce((m, f) => (f.f && f.f > m ? f.f : m), '');
  caja.querySelector('span').textContent = ok
    ? (h ? `BVL · último negocio ${h}` : `BVL · cierre del ${fecha(cierre)}`)
    : `Cotizaciones del ${fecha((estado.meta.generado || '').slice(0, 10))}`;
  caja.title = ok
    ? 'Cotizaciones tomadas directamente de la Bolsa de Valores de Lima; se actualizan cada minuto mientras la página está abierta.'
    : 'No se pudo consultar la BVL en este momento: se muestran los precios de la última actualización del sitio.';
  document.querySelectorAll('[data-px]').forEach((n) => {
    const f = estado.porTicker.get(n.dataset.px);
    if (f) n.textContent = dinero(f.p, f.cur);
  });
  document.querySelectorAll('[data-ch]').forEach((n) => {
    const f = estado.porTicker.get(n.dataset.ch);
    if (!f) return;
    n.textContent = f.ch == null ? '—' : pctSigno(f.ch);
    n.className = `num ${claseVar(f.ch)}`;
  });
}
document.addEventListener('precios', pintarVivo);

// ---------- arranque
(async () => {
  try {
    await iniciar();
  } catch (e) {
    vista.innerHTML = `<div class="cargando">No se pudieron cargar los datos del sitio.<br><span class="mini">${esc(e.message)}</span></div>`;
    return;
  }
  const g = estado.meta.generado;
  document.getElementById('pie-fecha').textContent = g
    ? `Datos fundamentales actualizados el ${fecha(g.slice(0, 10))} · ${estado.meta.n_acciones} acciones de ${estado.meta.n_empresas} empresas`
    : '';
  window.addEventListener('hashchange', navegar);
  navegar();
})();
