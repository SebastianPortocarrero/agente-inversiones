import { estado } from '../datos.js';
import { esc, fecha, num } from '../formato.js';

export function metodologia(vista) {
  const m = estado.meta, c = m.cobertura || {};
  const smv = Object.entries(m.smv || {}).filter(([, v]) => v);
  vista.innerHTML = `
  <article class="prosa">
    <h1>Metodología y fuentes</h1>
    <p class="tenue" style="margin-top:8px">Qué muestra Quipu, de dónde sale cada dato y cómo se mantiene al día.</p>

    <h2>De dónde salen los datos</h2>
    <ul>
      <li><strong>Estados financieros: SMV.</strong> Se usa el reporte oficial que cada empresa presenta a la Superintendencia del Mercado de Valores (balance, resultados y flujo de efectivo de cada trimestre). El archivo original se conserva para poder auditar cualquier cifra.</li>
      <li><strong>Precio, histórico, dividendos, acciones en circulación y hechos de importancia: BVL.</strong> Se consultan en la misma fuente pública que alimenta el sitio de la Bolsa de Valores de Lima. Mientras tienes la página abierta, el precio se vuelve a pedir cada minuto.</li>
      <li><strong>Referencia externa: TradingView.</strong> Sirve para dos cosas, siempre señalada con la marca <span class="etq">ref</span>: contrastar nuestros cálculos y dar una primera lectura de las empresas cuyos estados financieros todavía no procesamos.</li>
    </ul>

    <h2>Niveles de cobertura</h2>
    <ul>
      <li><span class="etq smv">EEFF SMV</span> — ${c.smv ?? 0} acciones. Todos los indicadores son cálculo propio a partir de los estados financieros, con su fórmula, los datos usados y su historia.</li>
      <li><span class="etq">Referencia</span> — ${c.ref ?? 0} acciones. Precio y dividendos de la BVL; el resto de indicadores viene de la referencia externa y no ha sido verificado.</li>
      <li><span class="etq">Solo precio</span> — ${c.min ?? 0} acciones. Precio y dividendos de la BVL.</li>
    </ul>
    ${smv.length ? `<p>Con cobertura completa hoy: ${smv.map(([t, v]) => `<a href="#/accion/${encodeURIComponent(t)}">${esc(t)}</a> (a ${esc(v)})`).join(', ')}.</p>` : ''}

    <h2>Cómo se calculan los indicadores</h2>
    <ul>
      <li><strong>12 meses móviles.</strong> Ventas, utilidades y flujos son la suma de los últimos cuatro trimestres publicados; el balance es la foto del trimestre más reciente. Si falta un trimestre intermedio, esa ventana no se calcula.</li>
      <li><strong>Utilidad y patrimonio atribuibles a la controladora</strong> para todo lo que es “por acción” (P/U, P/VL, ROE), sin la parte de los socios minoritarios.</li>
      <li><strong>Empresas con varias clases de acciones.</strong> Las acciones comunes y de inversión se ponderan por su valor nominal, igual que en la utilidad por acción que la propia empresa reporta. La capitalización suma cada clase a su propio precio.</li>
      <li><strong>Deuda financiera</strong> es la suma de “otros pasivos financieros” corrientes y no corrientes; la deuda neta le resta la caja.</li>
      <li><strong>ROIC</strong> es la utilidad operativa menos el impuesto a la renta del periodo, dividida entre el patrimonio más la deuda financiera (la definición que reproduce los valores de Investidor10).</li>
      <li><strong>Múltiplos de precio.</strong> P/Ventas, P/EBIT y P/Activos usan el precio de la acción por las acciones equivalentes; el valor de empresa (EV) parte del valor de mercado real, sumando cada clase a su precio.</li>
      <li><strong>EBITDA.</strong> Muchas empresas presentan su flujo de efectivo por el método directo y el reporte de SMV no desglosa depreciación y amortización. En esos casos el EBITDA propio queda como no disponible y, si existe, se muestra el de la referencia externa con su marca.</li>
      <li><strong>Dividend yield</strong> usa los dividendos en efectivo cuya fecha de corte cayó en los últimos 12 meses, según el registro de beneficios de la BVL.</li>
      <li><strong>Monedas.</strong> Si una empresa reporta en dólares y cotiza en soles (o al revés) se convierte con el tipo de cambio implícito en la negociación del día en la BVL${m.fx ? ` (hoy S/ ${num(m.fx, 3)} por dólar)` : ''}.</li>
      <li><strong>Nada se estima.</strong> Cuando falta un dato, el indicador aparece como N/D y su panel explica la razón.</li>
    </ul>

    <h2>Validación contra Investidor10</h2>
    <p>El mismo código que calcula las fichas peruanas se probó con empresas brasileñas —usando solo datos oficiales de su regulador y de su bolsa— y se comparó indicador por indicador con Investidor10. <a href="#/validacion">Ver el resultado de la validación</a>.</p>

    <h2>Cómo se actualiza</h2>
    <ul>
      <li><strong>Precios:</strong> al abrir la página y luego cada minuto, directo desde la BVL.</li>
      <li><strong>Dividendos, históricos y fichas:</strong> en cada reconstrucción diaria del sitio.</li>
      <li><strong>Balances nuevos:</strong> cuando una empresa envía su información financiera se publica un hecho de importancia. El sistema revisa esos avisos, descarga el nuevo estado financiero de SMV y recalcula los indicadores. Si la empresa rectifica un balance ya incorporado, se vuelve a descargar. Mientras un balance ya presentado no esté incorporado, la ficha lo advierte.</li>
    </ul>
    <p class="mini">Última reconstrucción: ${m.generado ? fecha(m.generado.slice(0, 10)) : 'N/D'}${m.vigilancia?.revisado ? ` · última revisión de balances: ${fecha(m.vigilancia.revisado.slice(0, 10))}` : ''}.</p>

    <h2>Limitaciones que conviene conocer</h2>
    <ul>
      <li>Las cotizaciones son las que la BVL publica en su web; no son un servicio de tiempo real con garantía.</li>
      <li>Muchas acciones de la BVL se negocian poco: su último precio puede tener días o semanas, y sus múltiplos pierden significado. La ficha lo indica.</li>
      <li>El histórico de precios no está ajustado por dividendos ni por entregas de acciones liberadas.</li>
      <li>Bancos, financieras y aseguradoras presentan sus estados con el plan de cuentas de la SBS. Para ellos no se muestran los indicadores de EBITDA, deuda financiera ni capital de trabajo (los intereses y las reservas son su negocio) y se agregan los propios: margen financiero, morosidad, costo de riesgo, eficiencia y créditos/depósitos en bancos; siniestralidad, margen técnico y rendimiento de inversiones en seguros. Sus «ingresos» son intereses + comisiones + resultado por operaciones financieras (bancos) o primas ganadas + ingresos de inversiones (seguros).</li>
      <li>El número de acciones es el inscrito en la BVL y no descuenta las acciones que la propia empresa mantiene en tesorería; cuando son muchas, la utilidad por acción queda algo subestimada (la sección de verificación de cada ficha lo deja ver).</li>
      <li>El precio de Graham y el precio techo de Bazin son reglas prácticas de referencia, no valoraciones.</li>
    </ul>

    <h2>Aviso</h2>
    <p>Quipu es un proyecto independiente, sin relación con la BVL, la SMV ni TradingView. La información es referencial, puede contener errores o retrasos y no constituye una recomendación de inversión. Antes de decidir, revisa los documentos oficiales de cada empresa.</p>
  </article>`;
  return null;
}
