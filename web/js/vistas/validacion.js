// Validación del motor de indicadores contra Investidor10 (empresas brasileñas).
// Los datos los genera `python3 -m pipeline.validar_br`.
import { esc, num, pct, fecha, vacio } from '../formato.js';

const EST = { ok: ['ok', '✓ Coincide'], cerca: ['cerca', '≈ Cercano'], difiere: ['difiere', '✕ Difiere'], nd: ['nd', '— Sin dato'], def: ['nd', '≠ Definición propia'] };
const NOMBRES = {
  pl: 'P/U', pvp: 'P/VL', psr: 'P/Ventas', ev_ebitda: 'EV/EBITDA', ev_ebit: 'EV/EBIT', p_ebit: 'P/EBIT', p_activos: 'P/Activos',
  lpa: 'Utilidad por acción', vpa: 'Valor en libros por acción', dy: 'Dividend yield', payout: 'Payout', m_bruto: 'Margen bruto',
  m_ebitda: 'Margen EBITDA', m_ebit: 'Margen EBIT', m_neto: 'Margen neto', rot_activos: 'Rotación de activos', roe: 'ROE', roa: 'ROA',
  roic: 'ROIC', liq: 'Liquidez corriente', dn_ebitda: 'Deuda neta/EBITDA', dn_ebit: 'Deuda neta/EBIT', db_pat: 'Deuda bruta/Patrimonio',
  p_ebitda: 'P/EBITDA', p_capgiro: 'P/Capital de trabajo', p_acn: 'P/Activo corriente neto', roce: 'ROCE',
  pat_act: 'Patrimonio/Activos', pas_act: 'Pasivos/Activos', cagr_ing: 'CAGR ingresos 5 años', cagr_util: 'CAGR utilidad 5 años',
};

export async function validacion(vista) {
  vista.innerHTML = '<div class="cargando">Cargando…</div>';
  let v;
  try {
    const r = await fetch('data/validacion.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error(r.status);
    v = await r.json();
  } catch (e) {
    vista.innerHTML = '<div class="cargando">Todavía no se ha ejecutado la validación.<br><span class="mini">Se genera con <code>python3 -m pipeline.validar_br</code></span></div>';
    return null;
  }
  const t = v.total, comp = v.comparables || 1;
  const fmt = (f, x) => (vacio(x) ? 'N/D' : f.pct ? pct(x) : num(x, 2));
  // Indicadores en los que las diferencias se repiten en casi todas las empresas
  const porInd = new Map();
  for (const e of v.empresas) for (const f of e.filas) {
    const a = porInd.get(f.clave) || { ok: 0, otros: 0 };
    if (f.estado === 'def') continue;
    if (f.estado === 'ok') a.ok += 1; else if (f.estado !== 'nd') a.otros += 1;
    porInd.set(f.clave, a);
  }
  const perfectos = [...porInd].filter(([, a]) => a.otros === 0 && a.ok > 0).length;
  const conDatos = [...porInd].filter(([, a]) => a.ok + a.otros > 0).length;

  vista.innerHTML = `
  <div class="miga"><a href="#/metodologia">Metodología</a> › Validación</div>
  <h1>¿Calcula Quipu igual que Investidor10?</h1>
  <p class="tenue" style="margin:8px 0 0;max-width:820px">Investidor10 no cubre el mercado peruano, así que la comparación se hace con empresas que sí cubre. Tomamos los estados financieros oficiales de ${v.empresas.length} empresas brasileñas en la CVM (el regulador de Brasil), el precio y los dividendos de su bolsa, los pasamos por <strong>el mismo código que calcula las fichas peruanas</strong> y comparamos cada indicador con el que publica Investidor10.</p>

  <div class="cifras">
    <div class="tarjeta cifra"><div class="l">Indicadores que coinciden</div><div class="v">${t.ok} de ${comp}</div><div class="n">${pct(t.ok / comp, 0)} · diferencia de hasta 2%</div></div>
    <div class="tarjeta cifra"><div class="l">Cercanos</div><div class="v">${t.cerca}</div><div class="n">diferencia de 2% a 6%</div></div>
    <div class="tarjeta cifra"><div class="l">Difieren</div><div class="v">${t.difiere}</div><div class="n">más de 6% · explicados abajo</div></div>
    <div class="tarjeta cifra"><div class="l">Indicadores sin ninguna diferencia</div><div class="v">${perfectos} de ${conDatos}</div><div class="n">en todas las empresas probadas</div></div>
  </div>

  <section class="seccion">
    <div class="cab"><h2>Resumen por empresa</h2><span class="sub">12 meses al último trimestre publicado · comparación del ${fecha((v.generado || '').slice(0, 10))}</span></div>
    <div class="tarjeta tabla-cont"><table>
      <thead><tr><th>Empresa</th><th>Periodo</th><th>Precio usado</th><th>Precio en Investidor10</th><th>Coinciden</th><th>Cercanos</th><th>Difieren</th><th class="izq">Indicadores que no coinciden</th></tr></thead>
      <tbody>${v.empresas.map((e) => `<tr>
        <td><a class="tk" href="#/validacion" data-ir="${esc(e.ticker)}">${esc(e.ticker)}</a><span class="sub">${esc(e.empresa)}</span></td>
        <td class="num">${esc(e.periodo)}</td><td class="num">R$ ${num(e.precio_quipu, 2)}</td><td class="num">R$ ${num(e.precio_i10, 2)}</td>
        <td class="num">${e.resumen.ok}</td><td class="num">${e.resumen.cerca}</td><td class="num">${e.resumen.difiere}</td>
        <td class="izq">${e.filas.filter((f) => f.estado === 'cerca' || f.estado === 'difiere').map((f) => esc(NOMBRES[f.clave] || f.clave)).join(', ') || '—'}</td></tr>`).join('')}</tbody>
    </table></div>
  </section>

  <section class="seccion prosa" style="max-width:860px">
    <h2 style="margin-top:0">Qué explica las diferencias</h2>
    <ul>
      <li><strong>P/Activo corriente neto.</strong> Aquí Quipu usa a propósito otra definición y por eso no se cuenta: Investidor10 resta al activo corriente el «passivo total» del balance, que incluye el patrimonio; Quipu resta solo los pasivos, que es el criterio original de Graham.</li>
      <li><strong>Payout.</strong> Quipu divide los dividendos de los últimos 12 meses entre la utilidad de los últimos 12 meses. Investidor10 no publica su fórmula y sus valores corresponden a otro periodo; el dividend yield, en cambio, coincide.</li>
      <li><strong>ROIC.</strong> Coincide salvo en empresas con resultados financieros muy grandes frente a su utilidad operativa (Suzano), donde el impuesto del periodo distorsiona el cálculo.</li>
      <li><strong>Precio.</strong> Cuando el precio usado difiere unos centavos del que mostraba Investidor10 al momento de la consulta, todos los múltiplos de precio se mueven en la misma proporción.</li>
    </ul>
    <h2>Qué se ajustó en Quipu gracias a esta prueba</h2>
    <ul>
      <li>El ROIC pasó a calcularse después de impuestos sobre patrimonio más deuda financiera.</li>
      <li>Los ratios de estructura usan el patrimonio atribuible a la controladora.</li>
      <li>Los múltiplos «P/…» usan el precio de la acción por las acciones equivalentes; el valor de empresa (EV) suma cada clase de acciones a su propio precio.</li>
      <li>El crecimiento de utilidades usa la utilidad neta consolidada.</li>
      <li>Se confirmó la regla del dividend yield: dividendos con fecha de corte en los últimos 12 meses.</li>
    </ul>
  </section>

  ${v.empresas.map((e) => `
  <section class="seccion" id="val-${esc(e.ticker)}">
    <div class="cab"><h2>${esc(e.ticker)} · ${esc(e.empresa)}</h2>
      <span class="sub">${e.resumen.ok} coinciden · ${e.resumen.cerca} cercanos · ${e.resumen.difiere} difieren</span>
      <a class="der btn" href="${esc(e.url_i10)}" target="_blank" rel="noopener">Ver en Investidor10</a></div>
    <div class="tarjeta tabla-cont"><table>
      <thead><tr><th>Indicador</th><th class="izq">Nombre en Investidor10</th><th>Quipu</th><th>Investidor10</th><th>Diferencia</th><th class="izq">Resultado</th></tr></thead>
      <tbody>${e.filas.map((f) => `<tr><td>${esc(NOMBRES[f.clave] || f.clave)}</td><td class="izq tenue">${esc(f.nombre_i10)}</td>
        <td class="num">${fmt(f, f.quipu)}</td><td class="num">${fmt(f, f.i10)}</td><td class="num">${vacio(f.dif) ? '—' : pct(f.dif, 1)}</td>
        <td class="izq"><span class="estado ${EST[f.estado][0]}">${EST[f.estado][1]}</span></td></tr>`).join('')}</tbody>
    </table></div>
    <p class="mini" style="margin-top:8px">Estados financieros: CVM · acciones: ${esc(e.fuente_acciones || 'CVM')} · precio: ${esc(e.precio_fuente || '')} (${fecha(e.precio_fecha)})${(e.notas || []).length ? ` · ${e.notas.map(esc).join(' ')}` : ''}</p>
  </section>`).join('')}`;

  vista.querySelectorAll('[data-ir]').forEach((a) => a.addEventListener('click', (ev) => {
    ev.preventDefault();
    vista.querySelector(`#val-${a.dataset.ir}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }));
  return null;
}
