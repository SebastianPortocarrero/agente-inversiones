// Checklist de la ficha: reglas fijas sobre los datos oficiales. Informa, no recomienda.
import { esc, pct, veces, vacio } from './formato.js';
import { medidas } from './mosaico.js';

export function checklist(f, a) {
  const t = f.ttm[f.ttm.length - 1], q = f.trimestres, an = f.anual, r = (x, y) => (vacio(x) || vacio(y) || y <= 0 ? null : x / y);
  const roe = r(t.utilidad_ctrl, t.patrimonio_ctrl), cobertura = r(t.ebit, t.gas_fin), liq = r(t.act_corr, t.pas_corr), deuda = r(t.deuda_neta, t.patrimonio_ctrl), mora = r(t.cartera_atrasada, t.creditos);
  const perdidas = q.filter((x) => x.utilidad_ctrl < 0).length;
  const items = [
    [perdidas === 0, 'Sin pérdidas trimestrales', perdidas ? `${perdidas} de ${q.length} trimestres con pérdida` : `${q.length} trimestres con utilidad`],
    [vacio(roe) ? null : roe > 0.1, 'ROE mayor a 10%', pct(roe, 1)],
    [an.length < 3 ? null : an[an.length - 1].ingresos > an[0].ingresos, 'Ingresos mayores que al inicio del periodo', an.length < 3 ? 'Menos de 3 años de historia' : `${an[0].label} a ${an[an.length - 1].label}`],
    [a.dps12 > 0, 'Pagó dividendos en los últimos 12 meses', a.dps12 > 0 ? 'Según la BVL' : 'La BVL no registra pagos'],
    ...(f.tipo_financiera === 'banco' ? [[vacio(mora) ? null : mora < 0.04, 'Morosidad menor a 4%', pct(mora)]] : []),
    ...(f.financiera ? [] : [
      [vacio(deuda) ? null : deuda < 1, 'Deuda neta menor que el patrimonio', veces(deuda)],
      [vacio(cobertura) ? null : cobertura > 3, 'La utilidad operativa cubre 3 veces los intereses', veces(cobertura, 1)],
      [vacio(liq) ? null : liq > 1, 'Liquidez corriente mayor a 1', veces(liq)]]),
    [(a.resumen_precio?.ruedas90 ?? 0) >= 40, 'Se negocia con frecuencia', `${a.resumen_precio?.ruedas90 ?? 0} de unas 62 ruedas en 90 días`],
  ];
  const v = items.filter(([ok]) => ok !== null), n = v.filter(([ok]) => ok).length, m = medidas(items.length);
  return `<section class="seccion" id="checklist"><div class="cab"><h2>Checklist</h2><span class="sub">Son reglas generales, no una recomendación.</span></div>
    <div class="pano tira"><div class="tira-total"><span class="l">Cumple</span><span class="v">${n} <small>de ${v.length}</small></span>${cuerdas(items)}</div>
    <ul class="checklist">${items.map(([ok, nombre, d], i) => `<li class="${m[i].clase}" style="${m[i].estilo}">${marca(ok)}<span>${esc(nombre)}<small>${esc(d)}</small></span></li>`).join('')}</ul></div></section>`;
}

const marca = (ok) => `<svg class="m ${ok === null ? 'tenue' : ok ? 'sube' : 'baja'}" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="${ok === null ? 'Sin dato' : ok ? 'Cumple' : 'No cumple'}"><path d="${ok === null ? 'M4 8h8' : ok ? 'm2.5 8.5 3.5 3.5 7.5-8' : 'm3.5 3.5 9 9m0-9-9 9'}"/></svg>`;

/** Un quipu pequeño: una cuerda por regla, en el mismo orden, con nudo en las que se cumplen. */
function cuerdas(items) {
  const paso = 15, w = paso * (items.length - 1) + 8;
  return `<svg class="cuerdas" width="${w}" height="38" viewBox="0 0 ${w} 38" fill="none" stroke="currentColor" stroke-linecap="round" aria-hidden="true"><path d="M1 2h${w - 2}" stroke-width="2.5"/>${items.map(([ok], i) => {
    const x = 4 + i * paso;
    return `<path d="M${x} 2v${ok ? 34 : 24}" stroke-width="1.5"${ok ? '' : ' opacity=".5"'}/>${ok ? `<circle cx="${x}" cy="21" r="4" fill="currentColor" stroke="none"/>` : ''}`;
  }).join('')}</svg>`;
}
