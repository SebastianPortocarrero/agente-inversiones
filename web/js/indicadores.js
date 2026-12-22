// Cálculo de los indicadores fundamentales de una acción.
// Con cobertura SMV todo sale de los EEFF oficiales + precio BVL; cada indicador lleva
// su fórmula, los datos de entrada usados y su serie histórica. Nada se estima: si falta
// un dato el indicador queda en N/D con la razón.
import { num, pct, veces, dinero, millones, vacio, tipoEeff, yieldVigente } from './formato.js';

const div = (a, b) => (vacio(a) || vacio(b) || b === 0 ? null : a / b);
const pos = (v) => (!vacio(v) && v > 0 ? v : null);

export const GRUPOS = ['Valuación', 'Rentabilidad', 'Banca', 'Seguros', 'Endeudamiento', 'Liquidez', 'Por acción', 'Crecimiento', 'Precio de referencia'];

const TEXTOS = {
  pl: ['Cuántos años de la utilidad actual se pagan al comprar la acción.', 'Menos de 10: bajo (conviene entender por qué) · 10 a 18: razonable · más de 18: exigente. Compárese siempre con empresas del mismo sector.'],
  pvp: ['Cuánto se paga por cada sol de patrimonio contable.', 'Menos de 1.5 es la referencia clásica de Graham; valores altos son normales en negocios con mucha marca o poco capital.'],
  psr: ['Cuánto se paga por cada sol de ventas anuales.', 'Menos de 1: bajo · 1 a 3: habitual · más de 3: exigente.'],
  ev_ebitda: ['Valor total de la empresa (acciones + deuda neta) frente a su generación operativa de caja.', 'Menos de 8: bajo · 8 a 12: razonable · más de 12: exigente (depende del sector).'],
  ev_ebit: ['Valor total de la empresa frente a su utilidad operativa.', 'Sirve para comparar empresas con distinto nivel de deuda.'],
  p_ebit: ['Capitalización frente a la utilidad operativa.', 'Se lee junto con EV/EBIT: si difieren mucho, la deuda pesa.'],
  p_activos: ['Capitalización frente al total de activos.', 'Referencia de cuánto valora el mercado la base de activos.'],
  nim: ['Margen financiero (intereses ganados menos intereses pagados) sobre los activos totales.', 'Mide cuánto rinde el balance del banco. En la banca peruana suele estar entre 4% y 7%.'],
  morosidad: ['Créditos vencidos o en cobranza judicial frente al total de la cartera.', 'Más bajo es mejor. En la banca peruana suele estar entre 2% y 5%; las microfinancieras tienen niveles más altos.'],
  costo_riesgo: ['Provisiones por créditos incobrables de 12 meses frente a la cartera.', 'Cuánto de la cartera se da por perdido cada año. Más de 3% indica una cartera riesgosa o un ciclo malo.'],
  eficiencia: ['Gastos de administración frente a los ingresos operativos (margen financiero + comisiones + ROF).', 'Más bajo es mejor: menos de 40% es muy eficiente; más de 55%, costoso.'],
  cred_dep: ['Cartera de créditos frente a los depósitos del público.', 'Cerca de 100% o menos: el banco presta con sus depósitos. Muy por encima depende de fondeo más caro.'],
  apalancamiento: ['Activos totales frente al patrimonio.', 'En un banco es normal que esté entre 8x y 12x; más alto, menos colchón ante pérdidas.'],
  siniestralidad: ['Siniestros pagados (neto de reaseguro) frente a las primas ganadas.', 'Más bajo es mejor. Entre 55% y 70% es habitual; sobre 80% el negocio de seguros apenas deja margen.'],
  rend_inversiones: ['Resultado de las inversiones de 12 meses sobre la cartera de inversiones.', 'Una aseguradora gana también invirtiendo las primas antes de pagar siniestros.'],
  margen_tecnico: ['Resultado técnico (primas menos siniestros, comisiones y gastos técnicos) sobre las primas ganadas.', 'Positivo: el negocio de asegurar gana por sí solo, antes de inversiones.'],
  p_ebitda: ['Precio de la acción frente a la generación operativa de caja por acción.', 'Como el P/U, pero antes de intereses, impuestos, depreciación y amortización.'],
  p_capgiro: ['Cuánto se paga por cada sol de capital de trabajo (activo corriente menos pasivo corriente).', 'Negativo significa que el pasivo corriente supera al activo corriente: el indicador pierde lectura.'],
  p_acn: ['Cuánto se paga por cada sol de activo corriente que queda después de restar TODOS los pasivos (criterio de Graham).', 'Casi siempre es negativo; un valor positivo y bajo es poco común y señala una empresa valorada por debajo de sus activos líquidos netos.'],
  roce: ['Retorno operativo sobre el capital empleado: activos totales menos pasivo corriente.', 'Más de 15%: alto. Se compara con el costo de financiarse a largo plazo.'],
  p_fcl: ['Cuántos años de flujo de caja libre actual se pagan.', 'Menos de 20 suele considerarse razonable; un flujo libre negativo deja el indicador sin lectura.'],
  dy: ['Dividendos en efectivo de los últimos 12 meses frente al precio actual.', 'Compárese con la tasa de un depósito o bono soberano local. Un rendimiento muy alto puede deberse a un dividendo extraordinario.'],
  payout: ['Qué parte de la utilidad se repartió como dividendo.', 'Más de 100% significa que se repartió más de lo ganado en el periodo (reservas o utilidad deprimida).'],
  roe: ['Cuánto gana la empresa por cada sol de patrimonio de sus accionistas.', 'Más de 20%: excelente · 12 a 20%: bueno · 8 a 12%: aceptable · menos de 8%: débil.'],
  roa: ['Qué tan eficiente es la empresa generando utilidad con todos sus activos.', 'Más de 10%: excelente · 5 a 10%: bueno. Es naturalmente bajo en bancos y negocios intensivos en capital.'],
  roic: ['Retorno operativo, después de impuestos, sobre todo el capital invertido (propio y de terceros).', 'Debería superar el costo de capital de la empresa. Más de 15%: excelente · 10 a 15%: bueno.'],
  m_bruto: ['Qué queda de cada venta después del costo directo.', 'Varía mucho por sector: lo relevante es su tendencia y la comparación con pares.'],
  m_ebit: ['Utilidad operativa por cada sol vendido.', 'Mide la rentabilidad del negocio antes de intereses e impuestos.'],
  m_ebitda: ['Generación operativa de caja por cada sol vendido.', 'Más de 20%: sólido · 10 a 20%: aceptable.'],
  m_neto: ['Qué parte de cada venta termina como utilidad para los accionistas.', 'Más de 15%: alto · 5 a 15%: medio · menos de 5%: bajo.'],
  rot_activos: ['Cuántos soles de ventas genera cada sol de activos.', 'Más alto es más eficiente; depende del modelo de negocio.'],
  dn_pat: ['Deuda financiera neta de caja frente al patrimonio.', 'Menos de 1: holgado · 1 a 2: moderado · más de 2: apalancamiento alto. Negativo: tiene más caja que deuda.'],
  dn_ebitda: ['Años de EBITDA necesarios para pagar la deuda neta.', 'Menos de 2: saludable · 2 a 3: manejable · más de 3: alerta.'],
  dn_ebit: ['Años de utilidad operativa necesarios para pagar la deuda neta.', 'Versión más estricta que Deuda neta/EBITDA.'],
  db_pat: ['Deuda financiera total frente al patrimonio.', 'No descuenta la caja.'],
  pas_act: ['Qué parte de los activos se financia con pasivos.', 'Sobre 0.6 indica dependencia alta de terceros.'],
  pat_act: ['Qué parte de los activos se financia con capital propio.', 'Más de 0.4: holgado · 0.2 a 0.4: moderado.'],
  cobertura: ['Cuántas veces la utilidad operativa cubre los gastos financieros.', 'Menos de 2 es zona de alerta.'],
  liq: ['Capacidad de pagar las obligaciones de corto plazo con activos de corto plazo.', 'Más de 1.5: cómodo · 1.0 a 1.5: ajustado · menos de 1.0: alerta.'],
  acida: ['Como la liquidez corriente, pero sin contar inventarios.', 'Más de 1: cómodo.'],
  lpa: ['Utilidad neta de 12 meses que corresponde a cada acción.', 'Importa su tendencia: debería crecer en el tiempo.'],
  vpa: ['Patrimonio contable que corresponde a cada acción.', 'Base del P/VL y del precio de Graham.'],
  dpa: ['Dividendos en efectivo por acción con fecha de corte en los últimos 12 meses.', 'Fuente: registro de beneficios de la BVL.'],
  cagr_ing: ['Crecimiento anual compuesto de las ventas.', 'Más de 10%: alto · 3 a 10%: moderado · menos de 3%: estancado.'],
  cagr_util: ['Crecimiento anual compuesto de la utilidad neta.', 'Solo se calcula si la utilidad inicial y final son positivas.'],
  graham: ['Referencia de valor según Benjamin Graham: equivale a exigir P/U × P/VL ≤ 22.5.', 'Es una heurística, no una recomendación; solo aplica con utilidad y patrimonio positivos.'],
  bazin: ['Precio máximo para que el dividendo actual rinda al menos 6% (método de Décio Bazin).', 'Depende de que el dividendo sea sostenible. No es una recomendación.'],
};

/** Convierte un monto en millones de la moneda de los EEFF a la moneda de cotización. */
function conv(v, de, a, fx) {
  if (vacio(v) || de === a) return v;
  if (!fx) return null;
  return de === 'USD' ? v * fx : v / fx;
}

/** Cierre en la fecha de fin de un trimestre ("3T2025") según el histórico de la BVL. */
function precioAlCierre(hist, label) {
  const m = /^(\d)T(\d{4})$/.exec(label);
  if (!m || !hist?.d?.length) return null;
  const fin = { 1: '0331', 2: '0630', 3: '0930', 4: '1231' }[m[1]];
  const limite = +`${m[2]}${fin}`;
  let lo = 0, hi = hist.d.length - 1, idx = -1;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (hist.d[mid] <= limite) { idx = mid; lo = mid + 1; } else hi = mid - 1; }
  if (idx < 0 || limite - hist.d[idx] > 300) return null;   // sin negociación cercana al cierre
  return hist.c[idx];
}

// Indicadores que no describen a un banco, una aseguradora o un fondo
const NO_APLICA = new Set(['ev_ebitda', 'ev_ebit', 'p_ebit', 'p_ebitda', 'p_capgiro', 'p_acn', 'p_fcl', 'roic', 'roce',
  'm_ebitda', 'rot_activos', 'dn_pat', 'dn_ebitda', 'dn_ebit', 'db_pat', 'cobertura', 'liq', 'acida']);

const dyVigente = ({ snapshot: s = {}, dps12 }) => yieldVigente(s.p, dps12, s.f, s.uc);

export function calcular(a, precio) {
  return a.cobertura === 'smv' ? conSmv(a, precio) : conReferencia(a, precio);
}

function conSmv(a, p) {
  const f = a.fund, cur = a.moneda, me = f.moneda, fx = a.fx;
  const t = f.ttm[f.ttm.length - 1];
  const accM = a.acc_eq / 1e6;                              // millones de acciones equivalentes
  const porAccion = (v) => conv(div(v, accM), me, cur, fx); // por acción, en moneda de cotización
  const lpa = porAccion(t.utilidad_ctrl), vpa = porAccion(t.patrimonio_ctrl);
  // La capitalización acompaña al precio en vivo: se escala desde el cierre con que se generó
  const escala = a.snapshot?.p && p ? p / a.snapshot.p : 1;
  // Dos capitalizaciones, como Investidor10:
  //  · mcEmpresa: valor de mercado real de la EMPRESA (cada clase a su propio precio) → EV
  //  · mc: precio de ESTA acción × acciones equivalentes → múltiplos "P/…", coherentes con
  //    el P/U y el P/VL, que son por acción. Con una sola clase de acciones son iguales.
  const mcEmpresa = conv(a.mc_pen * escala, a.mc_moneda || 'PEN', me, fx);   // millones, moneda de los EEFF
  const mc = conv(vacio(p) ? null : p * accM, cur, me, fx);
  const ev = vacio(mcEmpresa) ? null : mcEmpresa + t.deuda_neta;
  const dps = a.dps12;
  let ebitda = t.ebitda, ebitdaExt = false;
  if (vacio(ebitda) && a.ref?.ebitda_eeff) { ebitda = a.ref.ebitda_eeff; ebitdaExt = true; }
  const M = (v) => millones(v, me);
  const hasta = t.label;
  const serieTTM = (fn) => ({ xs: f.ttm.map((x) => x.label), valores: f.ttm.map(fn) });
  const serieQ = (fn) => ({ xs: f.trimestres.map((x) => x.label), valores: f.trimestres.map(fn) });
  const conPrecio = (fn) => ({ xs: f.ttm.map((x) => x.label), valores: f.ttm.map((x) => { const px = precioAlCierre(a.hist, x.label); return vacio(px) ? null : fn(x, px); }) });
  const notaEbitda = ebitdaExt
    ? 'EBITDA tomado de TradingView (fuente externa): esta empresa presenta su flujo de efectivo por el método directo y SMV no desglosa depreciación y amortización.'
    : (vacio(ebitda) ? 'N/D: la empresa presenta su flujo de efectivo por el método directo y los EEFF de SMV no desglosan depreciación y amortización.' : 'EBITDA = utilidad operativa + depreciación y amortización del flujo de efectivo de SMV.');
  const financiera = f.financiera;
  const I = [];
  const add = (key, grupo, nombre, valor, fmt, formula, entradas, serie, extra = {}) => I.push({
    key, grupo, nombre, valor: vacio(valor) ? null : valor, fmt, formula, entradas, serie,
    mide: TEXTOS[key]?.[0], lectura: TEXTOS[key]?.[1], fuente: `EEFF ${tipoEeff(f.tipo_eeff)} de SMV · 12 meses a ${hasta} · precio BVL`, ...extra,
  });
  const histNota = 'Histórico: precio de cierre de cada trimestre ÷ dato de 12 meses a esa fecha, con el número de acciones actual.';

  // ---- Valuación
  add('pl', 'Valuación', 'P/U', pos(lpa) ? div(p, lpa) : null, 'x', 'Precio ÷ Utilidad por acción (12 meses)',
    [['Precio', dinero(p, cur)], ['Utilidad por acción', dinero(lpa, cur, 3)]],
    conPrecio((x, px) => { const l = porAccion(x.utilidad_ctrl); return pos(l) ? px / l : null; }), { nota: pos(lpa) ? histNota : 'N/D: la utilidad de 12 meses es negativa.' });
  add('pvp', 'Valuación', 'P/VL', pos(vpa) ? div(p, vpa) : null, 'x', 'Precio ÷ Valor en libros por acción',
    [['Precio', dinero(p, cur)], ['Valor en libros por acción', dinero(vpa, cur, 3)]],
    conPrecio((x, px) => { const v = porAccion(x.patrimonio_ctrl); return pos(v) ? px / v : null; }), { nota: histNota });
  add('dy', 'Valuación', 'Dividend Yield', dyVigente(a) ? div(dps, p) : null, '%', 'Dividendos por acción (12 meses) ÷ Precio',
    [['Dividendos 12 meses', dinero(dps, cur, 4)], ['Precio', dinero(p, cur)]], null, { fuente: 'Registro de beneficios BVL · precio BVL', nota: dyVigente(a) ? '' : 'N/D: la acción no se negocia desde hace mucho, así que su precio no sirve para medirlo.' });
  add('payout', 'Valuación', 'Payout', pos(lpa) ? div(dps, lpa) : null, '%', 'Dividendos por acción ÷ Utilidad por acción',
    [['Dividendos 12 meses', dinero(dps, cur, 4)], ['Utilidad por acción', dinero(lpa, cur, 3)]], null);
  add('psr', 'Valuación', 'P/Ventas', div(mc, pos(t.ingresos)), 'x', 'Precio × acciones ÷ Ingresos (12 meses)',
    [['Precio × acciones', M(mc)], ['Ingresos', M(t.ingresos)]], null);
  add('ev_ebitda', 'Valuación', 'EV/EBITDA', div(ev, pos(ebitda)), 'x', '(Capitalización + Deuda neta) ÷ EBITDA',
    [['Valor empresa (EV)', M(ev)], ['EBITDA', M(ebitda)]], null, { nota: notaEbitda, externo: ebitdaExt });
  add('ev_ebit', 'Valuación', 'EV/EBIT', div(ev, pos(t.ebit)), 'x', '(Capitalización + Deuda neta) ÷ Utilidad operativa',
    [['Valor empresa (EV)', M(ev)], ['Utilidad operativa', M(t.ebit)]], null);
  add('p_ebit', 'Valuación', 'P/EBIT', div(mc, pos(t.ebit)), 'x', 'Precio × acciones ÷ Utilidad operativa',
    [['Precio × acciones', M(mc)], ['Utilidad operativa', M(t.ebit)]], null);
  add('p_ebitda', 'Valuación', 'P/EBITDA', div(mc, pos(ebitda)), 'x', 'Precio × acciones ÷ EBITDA (12 meses)',
    [['Precio × acciones', M(mc)], ['EBITDA', M(ebitda)]], null, { nota: notaEbitda, externo: ebitdaExt });
  add('p_activos', 'Valuación', 'P/Activos', div(mc, t.activos), 'x', 'Precio × acciones ÷ Activos totales',
    [['Precio × acciones', M(mc)], ['Activos', M(t.activos)]], null);
  if (!financiera) {
    const capGiro = t.act_corr - t.pas_corr, acn = t.act_corr - t.pasivos;
    add('p_capgiro', 'Valuación', 'P/Capital de trabajo', capGiro ? div(mc, capGiro) : null, 'x', 'Precio × acciones ÷ (Activo corriente − Pasivo corriente)',
      [['Precio × acciones', M(mc)], ['Activo corriente', M(t.act_corr)], ['Pasivo corriente', M(t.pas_corr)]], serieQ((x) => x.act_corr - x.pas_corr),
      { serieFmt: 'M', serieNombre: 'Capital de trabajo', nota: capGiro < 0 ? 'Negativo: el pasivo corriente supera al activo corriente.' : '' });
    add('p_acn', 'Valuación', 'P/Activo corriente neto', acn ? div(mc, acn) : null, 'x', 'Precio × acciones ÷ (Activo corriente − Pasivos totales)',
      [['Precio × acciones', M(mc)], ['Activo corriente', M(t.act_corr)], ['Pasivos totales', M(t.pasivos)]], null,
      { nota: acn < 0 ? 'Negativo: los pasivos totales superan al activo corriente (lo habitual).' : '' });
  }
  add('p_fcl', 'Valuación', 'P/Flujo libre', div(mc, pos(t.fcl)), 'x', 'Precio × acciones ÷ (Flujo operativo − Inversión en activos)',
    [['Precio × acciones', M(mc)], ['Flujo de caja libre', M(t.fcl)], ['Flujo operativo', M(t.fco)], ['Inversión (capex)', M(t.capex)]],
    serieTTM((x) => x.fcl), { serieFmt: 'M', serieNombre: 'Flujo de caja libre (12 meses)', nota: vacio(t.fcl) ? 'N/D: falta un trimestre para discretizar el flujo acumulado.' : (t.fcl <= 0 ? 'N/D: el flujo de caja libre de 12 meses es negativo.' : '') });

  // ---- Rentabilidad
  add('roe', 'Rentabilidad', 'ROE', div(t.utilidad_ctrl, pos(t.patrimonio_ctrl)), '%', 'Utilidad neta (12 meses) ÷ Patrimonio',
    [['Utilidad neta', M(t.utilidad_ctrl)], ['Patrimonio', M(t.patrimonio_ctrl)]], serieTTM((x) => div(x.utilidad_ctrl, pos(x.patrimonio_ctrl))), { nota: 'Utilidad y patrimonio atribuibles a la controladora.' });
  add('roa', 'Rentabilidad', 'ROA', div(t.utilidad, t.activos), '%', 'Utilidad neta (12 meses) ÷ Activos totales',
    [['Utilidad neta', M(t.utilidad)], ['Activos', M(t.activos)]], serieTTM((x) => div(x.utilidad, x.activos)));
  // ROIC como Investidor10: utilidad operativa después del impuesto efectivamente cargado,
  // sobre el capital que financia el negocio (patrimonio de la controladora + deuda financiera).
  const nopat = (x) => (vacio(x.ebit) || vacio(x.impuesto) ? null : x.ebit + x.impuesto);   // el impuesto viene con signo negativo
  const capital = (x) => x.patrimonio_ctrl + x.deuda;
  add('roic', 'Rentabilidad', 'ROIC', div(nopat(t), pos(capital(t))), '%', '(Utilidad operativa − Impuesto a la renta) ÷ (Patrimonio + Deuda financiera)',
    [['Utilidad operativa', M(t.ebit)], ['Impuesto a la renta', M(t.impuesto)], ['Patrimonio', M(t.patrimonio_ctrl)], ['Deuda financiera', M(t.deuda)]],
    serieTTM((x) => div(nopat(x), pos(capital(x)))), { nota: 'Después de impuestos; patrimonio atribuible a la controladora.' });
  const empleado = (x) => x.activos - x.pas_corr;
  add('roce', 'Rentabilidad', 'ROCE', div(t.ebit, pos(empleado(t))), '%', 'Utilidad operativa ÷ (Activos totales − Pasivo corriente)',
    [['Utilidad operativa', M(t.ebit)], ['Activos', M(t.activos)], ['Pasivo corriente', M(t.pas_corr)]], serieTTM((x) => div(x.ebit, pos(empleado(x)))));
  if (!financiera) {
    add('m_bruto', 'Rentabilidad', 'Margen bruto', div(t.bruta, pos(t.ingresos)), '%', '(Ingresos − Costo de ventas) ÷ Ingresos',
      [['Utilidad bruta', M(t.bruta)], ['Ingresos', M(t.ingresos)]], serieTTM((x) => div(x.bruta, pos(x.ingresos))));
  }
  add('m_ebit', 'Rentabilidad', 'Margen EBIT', div(t.ebit, pos(t.ingresos)), '%', 'Utilidad operativa ÷ Ingresos',
    [['Utilidad operativa', M(t.ebit)], ['Ingresos', M(t.ingresos)]], serieTTM((x) => div(x.ebit, pos(x.ingresos))));
  add('m_ebitda', 'Rentabilidad', 'Margen EBITDA', div(ebitda, pos(t.ingresos)), '%', 'EBITDA ÷ Ingresos',
    [['EBITDA', M(ebitda)], ['Ingresos', M(t.ingresos)]], ebitdaExt ? null : serieTTM((x) => div(x.ebitda, pos(x.ingresos))), { nota: notaEbitda, externo: ebitdaExt });
  add('m_neto', 'Rentabilidad', 'Margen neto', div(t.utilidad_ctrl, pos(t.ingresos)), '%', 'Utilidad neta ÷ Ingresos',
    [['Utilidad neta', M(t.utilidad_ctrl)], ['Ingresos', M(t.ingresos)]], serieTTM((x) => div(x.utilidad_ctrl, pos(x.ingresos))));
  add('rot_activos', 'Rentabilidad', 'Rotación de activos', div(t.ingresos, t.activos), 'x', 'Ingresos (12 meses) ÷ Activos totales',
    [['Ingresos', M(t.ingresos)], ['Activos', M(t.activos)]], serieTTM((x) => div(x.ingresos, x.activos)));

  // ---- Endeudamiento
  add('dn_pat', 'Endeudamiento', 'Deuda neta/Patrimonio', div(t.deuda_neta, pos(t.patrimonio_ctrl)), 'x', '(Deuda financiera − Caja) ÷ Patrimonio',
    [['Deuda financiera', M(t.deuda)], ['Caja', M(t.caja)], ['Patrimonio', M(t.patrimonio_ctrl)]], serieQ((x) => div(x.deuda_neta, pos(x.patrimonio_ctrl))));
  add('dn_ebitda', 'Endeudamiento', 'Deuda neta/EBITDA', div(t.deuda_neta, pos(ebitda)), 'x', 'Deuda neta ÷ EBITDA (12 meses)',
    [['Deuda neta', M(t.deuda_neta)], ['EBITDA', M(ebitda)]], ebitdaExt ? null : serieTTM((x) => div(x.deuda_neta, pos(x.ebitda))), { nota: notaEbitda, externo: ebitdaExt });
  add('dn_ebit', 'Endeudamiento', 'Deuda neta/EBIT', div(t.deuda_neta, pos(t.ebit)), 'x', 'Deuda neta ÷ Utilidad operativa (12 meses)',
    [['Deuda neta', M(t.deuda_neta)], ['Utilidad operativa', M(t.ebit)]], serieTTM((x) => div(x.deuda_neta, pos(x.ebit))));
  add('db_pat', 'Endeudamiento', 'Deuda bruta/Patrimonio', div(t.deuda, pos(t.patrimonio_ctrl)), 'x', 'Deuda financiera ÷ Patrimonio',
    [['Deuda financiera', M(t.deuda)], ['Patrimonio', M(t.patrimonio_ctrl)]], serieQ((x) => div(x.deuda, pos(x.patrimonio_ctrl))));
  add('pas_act', 'Endeudamiento', 'Pasivos/Activos', div(t.pasivos, t.activos), 'r', 'Pasivos totales ÷ Activos totales',
    [['Pasivos', M(t.pasivos)], ['Activos', M(t.activos)]], serieQ((x) => div(x.pasivos, x.activos)));
  add('pat_act', 'Endeudamiento', 'Patrimonio/Activos', div(t.patrimonio_ctrl, t.activos), 'r', 'Patrimonio ÷ Activos totales',
    [['Patrimonio', M(t.patrimonio_ctrl)], ['Activos', M(t.activos)]], serieQ((x) => div(x.patrimonio_ctrl, x.activos)));
  add('cobertura', 'Endeudamiento', 'Cobertura de intereses', div(t.ebit, pos(t.gas_fin)), 'x', 'Utilidad operativa ÷ Gastos financieros',
    [['Utilidad operativa', M(t.ebit)], ['Gastos financieros', M(t.gas_fin)]], serieTTM((x) => div(x.ebit, pos(x.gas_fin))));

  // ---- Liquidez
  if (!financiera) {
    add('liq', 'Liquidez', 'Liquidez corriente', div(t.act_corr, pos(t.pas_corr)), 'x', 'Activo corriente ÷ Pasivo corriente',
      [['Activo corriente', M(t.act_corr)], ['Pasivo corriente', M(t.pas_corr)]], serieQ((x) => div(x.act_corr, pos(x.pas_corr))));
    add('acida', 'Liquidez', 'Prueba ácida', div(t.act_corr - t.inventarios, pos(t.pas_corr)), 'x', '(Activo corriente − Inventarios) ÷ Pasivo corriente',
      [['Activo corriente', M(t.act_corr)], ['Inventarios', M(t.inventarios)], ['Pasivo corriente', M(t.pas_corr)]], serieQ((x) => div(x.act_corr - x.inventarios, pos(x.pas_corr))));
  }

  // ---- Por acción
  const accTxt = `${num(accM, 1)} M`;
  add('lpa', 'Por acción', 'Utilidad por acción', lpa, '$', 'Utilidad neta (12 meses) ÷ Acciones',
    [['Utilidad neta', M(t.utilidad_ctrl)], ['Acciones equivalentes', accTxt]], serieTTM((x) => porAccion(x.utilidad_ctrl)),
    { nota: a.clases?.length > 1 ? 'Empresa con varias clases de acciones: se ponderan por su valor nominal, como en la utilidad por acción que la empresa reporta a SMV.' : '' });
  add('vpa', 'Por acción', 'Valor en libros por acción', vpa, '$', 'Patrimonio ÷ Acciones',
    [['Patrimonio', M(t.patrimonio_ctrl)], ['Acciones equivalentes', accTxt]], serieQ((x) => porAccion(x.patrimonio_ctrl)));
  add('dpa', 'Por acción', 'Dividendos por acción', dps, '$4', 'Suma de dividendos en efectivo con fecha de corte en los últimos 12 meses', [], null, { fuente: 'Registro de beneficios BVL' });

  // ---- Crecimiento
  const an = f.anual;
  const cagr = (k) => {
    if (an.length < 3) return [null, 0];
    const n = an[an.length - 1].anio - an[0].anio, a0 = an[0][k], a1 = an[an.length - 1][k];
    return [pos(a0) && pos(a1) ? (a1 / a0) ** (1 / n) - 1 : null, n];
  };
  const [cIng, nA] = cagr('ingresos');
  const [cUtil] = cagr('utilidad');
  const rango = an.length ? `${an[0].anio} → ${an[an.length - 1].anio}` : '';
  add('cagr_ing', 'Crecimiento', `CAGR ingresos${nA ? ` (${nA} años)` : ''}`, cIng, '%', '(Ingresos año final ÷ año inicial)^(1/años) − 1',
    an.length >= 3 ? [[`Ingresos ${an[0].anio}`, M(an[0].ingresos)], [`Ingresos ${an[an.length - 1].anio}`, M(an[an.length - 1].ingresos)]] : [],
    { xs: an.map((x) => x.label), valores: an.map((x) => x.ingresos) }, { serieFmt: 'M', serieNombre: 'Ingresos anuales', serieTipo: 'barras', nota: an.length < 3 ? 'N/D: se necesitan al menos 3 años completos.' : rango });
  add('cagr_util', 'Crecimiento', `CAGR utilidad${nA ? ` (${nA} años)` : ''}`, cUtil, '%', '(Utilidad año final ÷ año inicial)^(1/años) − 1',
    an.length >= 3 ? [[`Utilidad ${an[0].anio}`, M(an[0].utilidad)], [`Utilidad ${an[an.length - 1].anio}`, M(an[an.length - 1].utilidad)]] : [],
    { xs: an.map((x) => x.label), valores: an.map((x) => x.utilidad) }, { serieFmt: 'M', serieNombre: 'Utilidad neta anual', serieTipo: 'barras', nota: rango });

  // ---- Precio de referencia
  const graham = pos(lpa) && pos(vpa) ? Math.sqrt(22.5 * lpa * vpa) : null;
  add('graham', 'Precio de referencia', 'Precio Graham', graham, '$', '√(22.5 × Utilidad por acción × Valor en libros por acción)',
    [['Utilidad por acción', dinero(lpa, cur, 3)], ['Valor en libros por acción', dinero(vpa, cur, 3)], ['Precio actual', dinero(p, cur)]], null,
    { nota: graham ? `El precio actual está ${pct(Math.abs(p / graham - 1), 1)} ${p > graham ? 'por encima' : 'por debajo'} de esta referencia.` : 'N/D: requiere utilidad y patrimonio positivos.' });
  const bazin = pos(dps) ? dps / 0.06 : null;
  add('bazin', 'Precio de referencia', 'Precio techo Bazin', bazin, '$', 'Dividendos por acción (12 meses) ÷ 6%',
    [['Dividendos 12 meses', dinero(dps, cur, 4)], ['Precio actual', dinero(p, cur)]], null,
    { nota: bazin ? `El precio actual está ${pct(Math.abs(p / bazin - 1), 1)} ${p > bazin ? 'por encima' : 'por debajo'} de esta referencia.` : 'N/D: sin dividendos en efectivo en los últimos 12 meses.', fuente: 'Registro de beneficios BVL' });

  if (financiera) {
    // Bancos y aseguradoras: los indicadores de EBITDA, deuda financiera y capital de trabajo
    // no aplican (los intereses y las reservas SON su negocio). Se agregan los propios del sector.
    for (let k = I.length - 1; k >= 0; k--) if (NO_APLICA.has(I[k].key)) I.splice(k, 1);
    const mEbit = I.find((i) => i.key === 'm_ebit');
    if (mEbit) mEbit.nombre = 'Margen operativo';
    const fin = (key, grupo, nombre, valor, fmt, formula, entradas, serie) => add(key, grupo, nombre, valor, fmt, formula, entradas, serie);
    if (f.tipo_financiera === 'banco') {
      const ingOp = (x) => (vacio(x.margen_fin) ? null : x.margen_fin + (x.comisiones || 0) + (x.rof || 0));
      fin('nim', 'Banca', 'Margen financiero / Activos', div(t.margen_fin, t.activos), '%', 'Margen financiero (12 meses) ÷ Activos totales',
        [['Margen financiero', M(t.margen_fin)], ['Activos', M(t.activos)]], serieTTM((x) => div(x.margen_fin, x.activos)));
      fin('morosidad', 'Banca', 'Morosidad', div(t.cartera_atrasada, pos(t.creditos)), '%', '(Créditos vencidos + en cobranza judicial) ÷ Cartera de créditos neta de provisiones',
        [['Cartera atrasada', M(t.cartera_atrasada)], ['Cartera de créditos', M(t.creditos)]], serieQ((x) => div(x.cartera_atrasada, pos(x.creditos))));
      fin('costo_riesgo', 'Banca', 'Costo de riesgo', div(t.provisiones, pos(t.creditos)), '%', 'Provisiones por créditos (12 meses) ÷ Cartera de créditos neta de provisiones',
        [['Provisiones', M(t.provisiones)], ['Cartera de créditos', M(t.creditos)]], serieTTM((x) => div(x.provisiones, pos(x.creditos))));
      fin('eficiencia', 'Banca', 'Ratio de eficiencia', div(t.g_admin, pos(ingOp(t))), '%', 'Gastos de administración ÷ (Margen financiero + Comisiones + ROF)',
        [['Gastos de administración', M(t.g_admin)], ['Margen financiero', M(t.margen_fin)], ['Comisiones', M(t.comisiones)], ['ROF', M(t.rof)]],
        serieTTM((x) => div(x.g_admin, pos(ingOp(x)))));
      fin('cred_dep', 'Banca', 'Créditos / Depósitos', div(t.creditos, pos(t.depositos)), '%', 'Cartera de créditos ÷ Depósitos',
        [['Cartera de créditos', M(t.creditos)], ['Depósitos', M(t.depositos)]], serieQ((x) => div(x.creditos, pos(x.depositos))));
    } else if (f.tipo_financiera === 'seguro') {
      fin('siniestralidad', 'Seguros', 'Siniestralidad', div(t.siniestros, pos(t.primas)), '%', 'Siniestros netos ÷ Primas ganadas netas',
        [['Siniestros', M(t.siniestros)], ['Primas ganadas', M(t.primas)]], serieTTM((x) => div(x.siniestros, pos(x.primas))));
      fin('margen_tecnico', 'Seguros', 'Margen técnico', div(t.res_tecnico, pos(t.primas)), '%', 'Resultado técnico ÷ Primas ganadas netas',
        [['Resultado técnico', M(t.res_tecnico)], ['Primas ganadas', M(t.primas)]], serieTTM((x) => div(x.res_tecnico, pos(x.primas))));
      fin('rend_inversiones', 'Seguros', 'Rendimiento de inversiones', div(t.res_inversiones, pos(t.inversiones)), '%', 'Resultado de inversiones (12 meses) ÷ Inversiones financieras',
        [['Resultado de inversiones', M(t.res_inversiones)], ['Inversiones', M(t.inversiones)]], serieTTM((x) => div(x.res_inversiones, pos(x.inversiones))));
    }
    fin('apalancamiento', 'Endeudamiento', 'Activos / Patrimonio', div(t.activos, pos(t.patrimonio)), 'x', 'Activos totales ÷ Patrimonio',
      [['Activos', M(t.activos)], ['Patrimonio', M(t.patrimonio)]], serieQ((x) => div(x.activos, pos(x.patrimonio))));
  }
  return { lista: I, base: { lpa, vpa, mc, mcEmpresa, ev, ebitda, ebitdaExt, t, accM, dps } };
}

function conReferencia(a, p) {
  const r = a.ref || {}, cur = a.moneda, s = a.snapshot || {};
  const I = [];
  const F = 'TradingView (referencia externa) · precio BVL';
  const add = (key, grupo, nombre, valor, fmt, formula, extra = {}) => (r.sector === 'Finance' && NO_APLICA.has(key)) || I.push({
    key, grupo, nombre, valor: vacio(valor) ? null : valor, fmt, formula, entradas: [], serie: null,
    mide: TEXTOS[key]?.[0], lectura: TEXTOS[key]?.[1], fuente: F, externo: true, ...extra,
  });
  const dps = a.dps12;
  // Lo que TradingView no publica se calcula con sus propios montos (todos en r.moneda_fund).
  // La capitalización sigue al precio en vivo, igual que en las fichas con EEFF de SMV.
  const M = (v) => millones(v, r.moneda_fund);
  const mc = vacio(r.mc) ? null : r.mc * (p && (r.precio_mc || r.precio) ? p / (r.precio_mc || r.precio) : 1);
  const ev = vacio(mc) || vacio(r.deuda_neta) ? null : mc + r.deuda_neta;
  const acn = vacio(r.act_corr) || vacio(r.pasivos) ? null : r.act_corr - r.pasivos;
  const operativa = r.sector !== 'Finance';
  // Control: los montos deben reproducir el P/VL que la propia fuente publica. En algunos fideicomisos
  // mezcla monedas y no cuadra; ahí no se calcula nada con ellos.
  const pvlMontos = div(mc, pos(r.patrimonio));
  const cuadra = pos(r.pvp) && pos(pvlMontos) && Math.abs(pvlMontos / r.pvp - 1) <= 0.2;
  const calc = (key, grupo, nombre, valor, fmt, formula, entradas, extra) => {
    if (cuadra && (operativa || !NO_APLICA.has(key))) add(key, grupo, nombre, valor, fmt, formula, { entradas, fuente: 'Calculado por Quipu con montos de TradingView (sin verificar) · precio BVL', ...extra });
  };
  const MC = ['Capitalización', M(mc)], negativo = (v, txt) => (v < 0 ? { nota: `Negativo: ${txt}` } : {});
  if (a.cobertura === 'ref') {
    add('pl', 'Valuación', 'P/U', pos(s.lpa) ? div(p, s.lpa) : null, 'x', 'Precio ÷ Utilidad por acción (12 meses)');
    add('pvp', 'Valuación', 'P/VL', pos(s.vpa) ? div(p, s.vpa) : null, 'x', 'Precio ÷ Valor en libros por acción');
  }
  add('dy', 'Valuación', 'Dividend Yield', dyVigente(a) ? div(dps, p) : null, '%', 'Dividendos por acción (12 meses) ÷ Precio', { externo: false, fuente: 'Registro de beneficios BVL · precio BVL', entradas: [['Dividendos 12 meses', dinero(dps, cur, 4)], ['Precio', dinero(p, cur)]] });
  if (a.cobertura === 'ref') {
    add('payout', 'Valuación', 'Payout', pos(s.lpa) ? div(dps, s.lpa) : null, '%', 'Dividendos por acción ÷ Utilidad por acción');
    add('psr', 'Valuación', 'P/Ventas', r.psr, 'x', 'Capitalización ÷ Ingresos');
    add('ev_ebitda', 'Valuación', 'EV/EBITDA', r.ev_ebitda, 'x', '(Capitalización + Deuda neta) ÷ EBITDA');
    calc('ev_ebit', 'Valuación', 'EV/EBIT', div(ev, pos(r.ebit)), 'x', '(Capitalización + Deuda neta) ÷ Utilidad operativa', [['Valor empresa (EV)', M(ev)], ['Utilidad operativa', M(r.ebit)]]);
    calc('p_ebit', 'Valuación', 'P/EBIT', div(mc, pos(r.ebit)), 'x', 'Capitalización ÷ Utilidad operativa', [MC, ['Utilidad operativa', M(r.ebit)]]);
    calc('p_ebitda', 'Valuación', 'P/EBITDA', div(mc, pos(r.ebitda)), 'x', 'Capitalización ÷ EBITDA (12 meses)', [MC, ['EBITDA', M(r.ebitda)]]);
    calc('p_activos', 'Valuación', 'P/Activos', div(mc, pos(r.activos)), 'x', 'Capitalización ÷ Activos totales', [MC, ['Activos', M(r.activos)]]);
    calc('p_capgiro', 'Valuación', 'P/Capital de trabajo', div(mc, r.cap_giro), 'x', 'Capitalización ÷ (Activo corriente − Pasivo corriente)', [MC, ['Capital de trabajo', M(r.cap_giro)]], negativo(r.cap_giro, 'el pasivo corriente supera al activo corriente.'));
    calc('p_acn', 'Valuación', 'P/Activo corriente neto', div(mc, acn), 'x', 'Capitalización ÷ (Activo corriente − Pasivos totales)', [MC, ['Activo corriente', M(r.act_corr)], ['Pasivos totales', M(r.pasivos)]], negativo(acn, 'los pasivos totales superan al activo corriente (lo habitual).'));
    calc('p_fcl', 'Valuación', 'P/Flujo libre', div(mc, pos(r.fcl)), 'x', 'Capitalización ÷ (Flujo operativo − Inversión en activos)', [MC, ['Flujo de caja libre', M(r.fcl)], ['Flujo operativo', M(r.fco)]]);
    add('roe', 'Rentabilidad', 'ROE', r.roe, '%', 'Utilidad neta ÷ Patrimonio');
    add('roa', 'Rentabilidad', 'ROA', r.roa, '%', 'Utilidad neta ÷ Activos');
    add('roic', 'Rentabilidad', 'ROIC', r.roic, '%', 'Utilidad neta ÷ (Patrimonio + Deuda), según TradingView', { nota: 'TradingView lo calcula distinto que Quipu: no conviene compararlo con el ROIC de las empresas con balance de la SMV.' });
    const empleado = vacio(r.act_corr) || vacio(r.cap_giro) ? null : r.activos - (r.act_corr - r.cap_giro);
    calc('roce', 'Rentabilidad', 'ROCE', div(r.ebit, pos(empleado)), '%', 'Utilidad operativa ÷ (Activos totales − Pasivo corriente)', [['Utilidad operativa', M(r.ebit)], ['Activos − Pasivo corriente', M(empleado)]]);
    add('m_bruto', 'Rentabilidad', 'Margen bruto', r.m_bruto >= r.m_ebit ? r.m_bruto : null, '%', 'Utilidad bruta ÷ Ingresos');
    add('m_ebit', 'Rentabilidad', 'Margen operativo', r.m_ebit, '%', 'Utilidad operativa ÷ Ingresos');
    add('m_neto', 'Rentabilidad', 'Margen neto', r.m_neto, '%', 'Utilidad neta ÷ Ingresos');
    calc('m_ebitda', 'Rentabilidad', 'Margen EBITDA', div(r.ebitda, pos(r.ingresos)), '%', 'EBITDA ÷ Ingresos', [['EBITDA', M(r.ebitda)], ['Ingresos', M(r.ingresos)]]);
    calc('rot_activos', 'Rentabilidad', 'Rotación de activos', pos(div(r.ingresos, pos(r.activos))), 'x', 'Ingresos (12 meses) ÷ Activos totales', [['Ingresos', M(r.ingresos)], ['Activos', M(r.activos)]]);
    calc('dn_pat', 'Endeudamiento', 'Deuda neta/Patrimonio', div(r.deuda_neta, pos(r.patrimonio)), 'x', '(Deuda financiera − Caja) ÷ Patrimonio', [['Deuda financiera', M(r.deuda)], ['Caja', M(r.caja)], ['Patrimonio', M(r.patrimonio)]]);
    add('dn_ebitda', 'Endeudamiento', 'Deuda neta/EBITDA', r.dn_ebitda, 'x', 'Deuda neta ÷ EBITDA');
    add('db_pat', 'Endeudamiento', 'Deuda/Patrimonio', r.deuda_pat, 'x', 'Deuda financiera ÷ Patrimonio');
    calc('dn_ebit', 'Endeudamiento', 'Deuda neta/EBIT', div(r.deuda_neta, pos(r.ebit)), 'x', 'Deuda neta ÷ Utilidad operativa (12 meses)', [['Deuda neta', M(r.deuda_neta)], ['Utilidad operativa', M(r.ebit)]]);
    calc('pas_act', 'Endeudamiento', 'Pasivos/Activos', div(r.pasivos, pos(r.activos)), 'r', 'Pasivos totales ÷ Activos totales', [['Pasivos', M(r.pasivos)], ['Activos', M(r.activos)]]);
    calc('pat_act', 'Endeudamiento', 'Patrimonio/Activos', div(r.patrimonio, pos(r.activos)), 'r', 'Patrimonio ÷ Activos totales', [['Patrimonio', M(r.patrimonio)], ['Activos', M(r.activos)]]);
    add('liq', 'Liquidez', 'Liquidez corriente', r.liq, 'x', 'Activo corriente ÷ Pasivo corriente');
    if (operativa) add('acida', 'Liquidez', 'Prueba ácida', r.acida, 'x', '(Activo corriente − Inventarios) ÷ Pasivo corriente');
    add('lpa', 'Por acción', 'Utilidad por acción', s.lpa, '$', 'Precio ÷ P/U publicado');
    add('vpa', 'Por acción', 'Valor en libros por acción', s.vpa, '$', 'Precio ÷ P/VL publicado');
  }
  add('dpa', 'Por acción', 'Dividendos por acción', dps, '$4', 'Suma de dividendos en efectivo con fecha de corte en los últimos 12 meses', { externo: false, fuente: 'Registro de beneficios BVL' });
  if (a.cobertura === 'ref') {
    add('cagr_ing', 'Crecimiento', 'CAGR ingresos (5 años)', r.cagr_ing, '%', '(Ingresos año final ÷ año inicial)^(1/años) − 1');
    add('cagr_util', 'Crecimiento', 'CAGR utilidad (5 años)', r.cagr_util, '%', '(Utilidad año final ÷ año inicial)^(1/años) − 1');
    const graham = pos(s.lpa) && pos(s.vpa) ? Math.sqrt(22.5 * s.lpa * s.vpa) : null;
    add('graham', 'Precio de referencia', 'Precio Graham', graham, '$', '√(22.5 × Utilidad por acción × Valor en libros por acción)');
  }
  const bazin = pos(dps) ? dps / 0.06 : null;
  add('bazin', 'Precio de referencia', 'Precio techo Bazin', bazin, '$', 'Dividendos por acción (12 meses) ÷ 6%', { externo: false, fuente: 'Registro de beneficios BVL' });
  // Un indicador externo sin valor no aporta nada: no se muestra
  return { lista: I.filter((i) => i.valor !== null || !i.externo), base: { lpa: s.lpa, vpa: s.vpa, dps } };
}

export function formatear(i, cur) {
  const v = i.valor;
  if (vacio(v)) return 'N/D';
  switch (i.fmt) {
    case '%': return pct(v);
    case 'x': return veces(v);
    case 'r': return num(v, 2);
    case '$': return dinero(v, cur);
    case '$4': return dinero(v, cur, 4);
    default: return num(v);
  }
}

export function formatoSerie(i, cur, monedaEeff) {
  if (i.serieFmt === 'M') return (v) => millones(v, monedaEeff);
  switch (i.fmt) {
    case '%': return (v) => pct(v, 1);
    case 'x': return (v) => veces(v, 2);
    case '$': case '$4': return (v) => dinero(v, cur);
    default: return (v) => num(v, 2);
  }
}
