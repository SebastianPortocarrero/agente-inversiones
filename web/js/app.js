// Arranque, enrutador por hash y elementos comunes (buscador, tema, indicador "en vivo").
import { estado, iniciar, horaLima } from './datos.js';
import { esc, fecha, dinero, pctSigno, claseVar } from './formato.js';
import { inicio } from './vistas/inicio.js';
import { acciones } from './vistas/acciones.js';
import { empresa } from './vistas/empresa.js';
import { comparar } from './vistas/comparar.js';
import { metodologia } from './vistas/metodologia.js';
import { validacion } from './vistas/validacion.js';
import { rankings, vistaFavoritos, vistaCartera, calendario, sistema } from './vistas/listas.js';
import { conectarBuscador } from './buscador.js';
import { favoritos } from './guardado.js';
import { cerrarPanel } from './panel.js';
import { tenderHilo } from './hilo.js';

const vista = document.getElementById('vista');
let soltar = null;       // y la del hilo guía
let limpiar = null;      // función de limpieza de la vista activa

const RUTAS = [
  [/^\/?$/, 'inicio', inicio],
  [/^\/acciones\/?$/, 'acciones', acciones],
  [/^\/accion\/([^/]+)\/?$/, 'acciones', empresa],
  [/^\/comparar(?:\/(.*))?$/, 'herramientas', comparar],
  [/^\/rankings(?:\/([^/]+))?\/?$/, 'rankings', rankings],
  [/^\/favoritos\/?$/, 'favoritos', vistaFavoritos],
  [/^\/cartera\/?$/, 'cartera', vistaCartera],
  [/^\/dividendos\/?$/, 'herramientas', calendario],
  [/^\/sistema\/?$/, 'metodologia', sistema],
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
    limpiar = null; soltar?.(); soltar = null;
    cerrarPanel(); cerrarMenus(); abrirNav(false);
    document.body.dataset.vista = nombre;
    // Cada página pinta en su propio contenedor: si la persona cambia de página mientras una
    // ficha carga, la que llega tarde escribe en un contenedor ya retirado y no pisa a la nueva.
    // El inicio tiene su propio hilo, que nace del quipu; en las demás lo pone este enrutador.
    const marco = document.createElement('div'), caja = document.createElement('div');
    marco.append(caja); vista.replaceChildren(marco);
    if (nombre !== 'inicio') { caja.className = 'pagina'; soltar = tenderHilo(marco); }
    window.scrollTo(0, 0);
    try {
      const fin = await fn(caja, ...m.slice(1).map((x) => (x ? decodeURIComponent(x) : x)), new URLSearchParams(consulta));
      if (caja.isConnected) limpiar = fin; else if (typeof fin === 'function') fin();
    } catch (e) {
      console.error(e);
      caja.innerHTML = `<div class="cargando">No se pudo cargar esta página.<br><span class="mini">${esc(e.message)}</span><br><br><a class="btn" href="#/">Volver al inicio</a></div>`;
    }
    return;
  }
  vista.innerHTML = '<div class="cargando">Página no encontrada. <a href="#/">Volver al inicio</a></div>';
}

// ---------- menús de la cabecera (escritorio: al pasar o con clic; móvil: acordeón)
const nav = document.getElementById('nav'), hamburguesa = document.getElementById('hamburguesa');
const menus = [...nav.querySelectorAll('.menu')];
const ponerMenu = (m, si) => { m.classList.toggle('abierto', si); m.firstElementChild.setAttribute('aria-expanded', String(si)); };
function cerrarMenus(salvo) { menus.forEach((m) => { if (m !== salvo) ponerMenu(m, false); }); }
function abrirNav(si) { nav.classList.toggle('abierta', si); hamburguesa.setAttribute('aria-expanded', String(si)); document.body.style.overflow = si ? 'hidden' : ''; }
menus.forEach((m) => {
  let porCursor = 0;
  m.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && !nav.classList.contains('abierta')) { cerrarMenus(m); ponerMenu(m, true); porCursor = Date.now(); } });
  m.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !nav.classList.contains('abierta')) ponerMenu(m, false); });
  m.firstElementChild.addEventListener('click', () => {
    if (Date.now() - porCursor < 350) return;       // el mismo gesto ya lo abrió al entrar
    cerrarMenus(m); ponerMenu(m, !m.classList.contains('abierto'));
  });
  m.addEventListener('focusout', (e) => { if (!m.contains(e.relatedTarget) && !nav.classList.contains('abierta')) ponerMenu(m, false); });
});
hamburguesa.addEventListener('click', () => abrirNav(!nav.classList.contains('abierta')));
nav.addEventListener('click', (e) => { if (e.target.closest('a')) { cerrarMenus(); abrirNav(false); } });

// ---------- paleta de búsqueda (lupa, ⌘K, Ctrl+K o /)
const paleta = document.getElementById('paleta'), campo = document.getElementById('buscar');
const buscador = conectarBuscador({ campo, lista: document.getElementById('sugerencias'), form: paleta.querySelector('form'), vacioSugiere: true, alElegir: () => paleta.close() });
const abrirPaleta = () => { if (!paleta.open) { cerrarPanel(); paleta.showModal(); campo.value = ''; buscador.pintar(); campo.focus(); } };
document.querySelectorAll('[data-paleta]').forEach((b) => b.addEventListener('click', abrirPaleta));
paleta.addEventListener('click', (e) => { if (e.target === paleta) paleta.close(); });
document.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); abrirPaleta(); }
  else if (e.key === '/' && !/input|textarea|select/i.test(document.activeElement.tagName)) { e.preventDefault(); abrirPaleta(); }
  else if (e.key === 'Escape') { cerrarMenus(); abrirNav(false); }
});

const contarFavoritos = () => { const n = favoritos().length, c = document.getElementById('n-fav'); c.textContent = n; c.hidden = !n; };
document.addEventListener('guardado', contarFavoritos); contarFavoritos();

// ---------- tema
document.getElementById('tema').addEventListener('click', () => {
  const raiz = document.documentElement;
  const oscuro = raiz.dataset.theme === 'dark';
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
