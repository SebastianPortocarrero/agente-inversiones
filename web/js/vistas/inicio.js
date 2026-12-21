import { estado } from '../datos.js';
import { esc, num, pct, pctSigno, veces, dinero, millones, compacto, fecha, claseVar, vacio } from '../formato.js';

const LIQUIDA = 10000;   // S/ negociados por día (promedio 90 días) para entrar a un ranking

function rank(titulo, sub, filas, valor) {
  return `<div class="tarjeta">
    <div class="tit"><h3>${esc(titulo)}</h3><small>${esc(sub)}</small></div>
    <div class="lista-rank">${filas.map((f) => `
      <a href="#/accion/${encodeURIComponent(f.t)}">
        <span><span class="tk">${esc(f.t)}</span><span class="em">${esc(f.n || f.e)}</span></span>
        <span class="v">${valor(f)}</span>
      </a>`).join('') || '<div class="vacio">Sin datos</div>'}</div>
  </div>`;
}

export function inicio(vista) {
  const pintar = () => {
    const m = estado.mercado, meta = estado.meta;
    const liquidas = m.filter((f) => (f.liqd || 0) >= LIQUIDA);
    const top = (arr, clave, n = 6, asc = false) => arr.filter((f) => !vacio(f[clave]))
      .sort((a, b) => (asc ? a[clave] - b[clave] : b[clave] - a[clave])).slice(0, n);
    const conFund = liquidas.filter((f) => f.cob !== 'min');
    const hoy = m.filter((f) => !vacio(f.ch) && f.ch !== 0);
    const vig = meta.vigilancia || {};
    const smv = m.filter((f) => f.cob === 'smv');

    vista.innerHTML = `
      <section class="heroe">
        <h1>Los fundamentos de la Bolsa de Lima, en un solo lugar</h1>
        <p>Precio, dividendos e indicadores de ${meta.n_acciones} acciones de ${meta.n_empresas} empresas peruanas. Los indicadores se calculan desde los estados financieros oficiales que cada empresa presenta a la SMV y se actualizan cuando publica un nuevo balance.</p>
        <div class="indices">
          ${(meta.indices || []).map((i) => `<div class="tarjeta pad indice">
            <div class="nom">${esc(i.nombre)}</div>
            <div class="val num">${num(i.valor, 2)}</div>
            <div class="num ${claseVar(i.var)}" style="font-weight:600;font-size:13.5px">${pctSigno(i.var)} <span class="mini">· ${fecha(i.fecha)}</span></div>
          </div>`).join('')}
        </div>
      </section>

      <section class="seccion">
        <div class="cab"><h2>Rankings</h2><span class="sub">Solo acciones con negociación frecuente (más de S/ ${num(LIQUIDA, 0)} diarios en promedio)</span>
          <a class="der btn" href="#/acciones">Ver todas las acciones</a></div>
        <div class="rejilla g4">
          ${rank('Mayor dividend yield', 'últimos 12 meses', top(liquidas.filter((f) => f.dy > 0 && f.dy < 0.5), 'dy'), (f) => pct(f.dy))}
          ${rank('Menor P/U', 'utilidad positiva', top(conFund.filter((f) => f.pl >= 1), 'pl', 6, true), (f) => veces(f.pl))}
          ${rank('Mayor ROE', 'últimos 12 meses', top(conFund.filter((f) => f.roe < 2), 'roe'), (f) => pct(f.roe, 1))}
          ${rank('Más negociadas', 'promedio diario 90 días', top(m, 'liqd'), (f) => `S/ ${compacto(f.liqd)}`)}
        </div>
      </section>

      <section class="seccion">
        <div class="cab"><h2>Movimiento de la última rueda</h2><span class="sub">Variación frente al cierre anterior</span></div>
        <div class="rejilla g2">
          ${rank('Mayores alzas', '', top(hoy.filter((f) => f.ch > 0), 'ch', 5), (f) => `<span class="sube">${pctSigno(f.ch)}</span>`)}
          ${rank('Mayores bajas', '', top(hoy.filter((f) => f.ch < 0), 'ch', 5, true), (f) => `<span class="baja">${pctSigno(f.ch)}</span>`)}
        </div>
      </section>

      <section class="seccion">
        <div class="cab"><h2>Balances presentados</h2>
          <span class="sub">El sistema vigila los avisos de envío de información financiera a la SMV${vig.revisado ? ` · revisado el ${fecha(vig.revisado.slice(0, 10))}` : ''}</span></div>
        <div class="tarjeta tabla-cont">
          ${(vig.ultimos || []).length ? `<table>
            <thead><tr><th>Empresa</th><th class="izq">Periodo</th><th class="izq">Presentado</th><th class="izq">Estado en Quipu</th><th class="izq">Aviso</th></tr></thead>
            <tbody>${vig.ultimos.slice(0, 10).map((u) => {
              const f = estado.porTicker.get(u.ticker);
              return `<tr>
                <td><a class="tk" href="#/accion/${encodeURIComponent(u.ticker)}">${esc(u.ticker)}</a><span class="sub">${esc(f?.n || '')}</span></td>
                <td class="izq">${esc(u.periodo)}</td><td class="izq num">${fecha(u.fecha)}</td>
                <td class="izq">${u.incorporado
                  ? '<span class="estado ok">✓ Incorporado</span>'
                  : '<span class="estado cerca">◷ Pendiente de incorporar</span>'}</td>
                <td class="izq">${u.doc ? `<a href="${esc(u.doc)}" target="_blank" rel="noopener">Ver documento</a>` : '—'}</td>
              </tr>`; }).join('')}</tbody></table>` : '<div class="vacio">Aún no se ha ejecutado la vigilancia de balances.</div>'}
        </div>
      </section>

      <section class="seccion">
        <div class="cab"><h2>Cobertura completa</h2><span class="sub">Empresas con estados financieros de SMV procesados trimestre a trimestre</span></div>
        <div class="tarjeta tabla-cont"><table>
          <thead><tr><th>Empresa</th><th>Precio</th><th>Hoy</th><th>P/U</th><th>P/VL</th><th>Div. yield</th><th>ROE</th><th>Margen neto</th><th>Capitalización</th><th>Datos a</th></tr></thead>
          <tbody>${smv.map((f) => `<tr>
            <td><a class="tk" href="#/accion/${encodeURIComponent(f.t)}">${esc(f.t)}</a><span class="sub">${esc(f.n)}</span></td>
            <td class="num" data-px="${esc(f.t)}">${dinero(f.p, f.cur)}</td>
            <td class="num ${claseVar(f.ch)}" data-ch="${esc(f.t)}">${f.ch == null ? '—' : pctSigno(f.ch)}</td>
            <td class="num">${veces(f.pl)}</td><td class="num">${veces(f.pvp)}</td><td class="num">${pct(f.dy)}</td>
            <td class="num">${pct(f.roe, 1)}</td><td class="num">${pct(f.m_neto, 1)}</td>
            <td class="num">${millones(f.mc, 'PEN')}</td><td class="num">${esc(f.ttm || '')}</td></tr>`).join('')}</tbody>
        </table></div>
        <p class="mini" style="margin-top:10px">El resto de acciones muestra precio y dividendos de la BVL, y —cuando existe— indicadores de referencia externos claramente marcados. <a href="#/metodologia">Niveles de cobertura</a></p>
      </section>`;
  };
  pintar();
  let primera = true;
  const alLlegarPrecios = () => { if (primera) { primera = false; pintar(); } };   // un repintado con precios en vivo
  document.addEventListener('precios', alLlegarPrecios);
  return () => document.removeEventListener('precios', alLlegarPrecios);
}
