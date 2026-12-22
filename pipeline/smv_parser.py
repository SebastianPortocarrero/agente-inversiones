"""
Lee el Excel oficial de Estados Financieros que genera la SMV
("ReporteDetalleInformacionFinanciero.xlsx") y devuelve un trimestre normalizado.

El archivo trae TODOS los estados en una sola hoja, separados por una fila título:
ESTADO DE SITUACION FINANCIERA / ESTADO DE RESULTADOS / ESTADO DE CAMBIOS EN EL
PATRIMONIO NETO / ESTADO DE FLUJO DE EFECTIVO / ESTADO DE RESULTADOS INTEGRALES.

Trampas del formato que este parser resuelve leyendo por SECCIÓN (y no por etiqueta
suelta, que era la causa de datos en cero):
  - Muchas etiquetas se repiten: "Inventarios" y "Otros Pasivos Financieros" salen
    en corriente y en no corriente; "Ganancia (Pérdida) Neta del Ejercicio" sale en
    resultados, en patrimonio, en flujo de efectivo y en resultados integrales.
  - Estado de Resultados: columna 2 = trimestre específico (3 meses), columna 4 =
    acumulado del año. Flujo de Efectivo: SOLO acumulado (YTD); el trimestre discreto
    se obtiene después restando el acumulado del trimestre anterior.
  - Los montos vienen en MILES; aquí se convierten a MILLONES.
  - Bancos y financieras usan otra plantilla (Ingreso por Intereses, etc.).
"""
import re
import unicodedata

import openpyxl

MILES_A_MILLONES = 1000.0
PERIODOS = {"1er": 1, "2do": 2, "3er": 3, "4to": 4}


def _norm(s):
    s = unicodedata.normalize("NFKD", str(s)).encode("ascii", "ignore").decode()
    return re.sub(r"\s+", " ", s).strip().lower()


def _num(v):
    if v is None:
        return 0.0
    if isinstance(v, (int, float)):
        return float(v)
    s = str(v).strip().replace(",", "")
    neg = s.startswith("(") and s.endswith(")")
    s = s.strip("()")
    try:
        n = float(s)
    except ValueError:
        return 0.0
    return -n if neg else n


class _Seccion:
    """Filas de un estado, con búsqueda por etiqueta y por subsección."""

    def __init__(self, filas):
        self.filas = [(_norm(f[0]), f) for f in filas]

    def fila(self, etiqueta, despues_de=None, antes_de=None, ultima=False, prefijo=False):
        ini, fin = 0, len(self.filas)
        if despues_de:
            for i, (lab, _) in enumerate(self.filas):
                if lab.startswith(_norm(despues_de)):
                    ini = i + 1
                    break
            else:
                return None
        if antes_de:
            for i in range(ini, len(self.filas)):
                if self.filas[i][0].startswith(_norm(antes_de)):
                    fin = i
                    break
        objetivo = _norm(etiqueta)
        # Coincidencia EXACTA por defecto ("Total Pasivos" no debe caer en "Total Pasivos
        # Corrientes Distintos de..."); el prefijo es opcional, para etiquetas muy largas.
        hallada = None
        for lab, f in self.filas[ini:fin]:
            if lab == objetivo or (prefijo and lab.startswith(objetivo)):
                hallada = f
                if not ultima:
                    break
        return hallada

    def val(self, etiqueta, col=2, escala=True, **kw):
        f = self.fila(etiqueta, **kw)
        if f is None or len(f) <= col:
            return 0.0
        n = _num(f[col])
        return n / MILES_A_MILLONES if escala else n

    def primero(self, etiquetas, col=2, **kw):
        """Primer alias con valor distinto de cero (plantillas industrial / financiera)."""
        for e in etiquetas:
            v = self.val(e, col, **kw)
            if v:
                return v
        return 0.0

    def tiene(self, etiqueta):
        return self.fila(etiqueta) is not None


def _cabecera(filas):
    cab = {}
    for r in filas:
        etiqueta = str(r[0]).strip()
        n = _norm(etiqueta)
        if n.startswith("empresa:"):
            cab["empresa"] = etiqueta.split(":", 1)[1].strip()
        elif n.startswith("ano:"):
            cab["anio"] = int(re.sub(r"\D", "", etiqueta))
        elif n.startswith("periodo:"):
            m = re.search(r"(1er|2do|3er|4to)", etiqueta)
            cab["trimestre"] = PERIODOS.get(m.group(1)) if m else None
        elif n.startswith("fecha y hora de generacion"):
            m = re.search(r"(\d{2})/(\d{2})/(\d{4})", etiqueta)
            if m:   # día en que se descargó el reporte de SMV
                cab["generado"] = f"{m.group(3)}-{m.group(2)}-{m.group(1)}"
    return cab


def leer_cabecera(ruta):
    """Solo empresa / año / trimestre / fecha de descarga (rápido: primeras filas)."""
    wb = openpyxl.load_workbook(ruta, data_only=True, read_only=True)
    ws = wb[wb.sheetnames[0]]
    filas = [r for r in ws.iter_rows(min_row=1, max_row=8, values_only=True) if r and r[0] is not None]
    wb.close()
    return _cabecera(filas)


def leer_excel(ruta):
    """Devuelve dict con cabecera (empresa, año, trimestre) y datos en millones.

    Además de "datos" (el trimestre) trae "acumulado" y "acumulado_previo": las mismas cuentas de
    resultados en lo que va del año y en igual periodo del año anterior (columnas 4 y 5). A veces la
    columna del trimestre viene mal desde la SMV y el acumulado permite detectarlo y corregirlo."""
    wb = openpyxl.load_workbook(ruta, data_only=True, read_only=True)
    ws = wb[wb.sheetnames[0]]
    filas = [r for r in ws.iter_rows(values_only=True) if r and r[0] is not None]
    wb.close()

    r = _leer_filas(filas)
    for nombre, col in (("acumulado", 4), ("acumulado_previo", 5)):
        movidas = [tuple(f[:2]) + (f[col] if len(f) > col else None,) + tuple(f[3:]) for f in filas]
        r[nombre] = {k: v for k, v in _leer_filas(movidas)["datos"].items() if k.endswith("_q")}
    return r


def _leer_filas(filas):
    cab = _cabecera(filas[:8])
    secciones = {}
    actual = None
    for r in filas:
        n = _norm(r[0])
        if n.startswith("estado de situacion financiera"):
            actual = "balance"
        elif n.startswith("estado de resultados integrales"):
            actual = "integrales"
        elif n.startswith("estado de resultados"):
            actual = "resultados"
        elif n.startswith("estado de cambios en el patrimonio"):
            actual = "patrimonio"
        elif n.startswith("estado de flujo de efectivo"):
            actual = "flujo"
        elif n.startswith("firmantes"):
            actual = None
        elif actual:
            secciones.setdefault(actual, []).append(r)

    B = _Seccion(secciones.get("balance", []))
    R = _Seccion(secciones.get("resultados", []))
    F = _Seccion(secciones.get("flujo", []))

    # Bancos, financieras y seguros usan otra plantilla de SMV (plan de cuentas SBS)
    if B.tiene("Cartera de créditos (neto)") or B.tiene("Obligaciones con el público"):
        return {"cabecera": cab, "datos": _redondear(_datos_financiera(B, R, F, "banco"))}
    if B.tiene("Reservas Técnicas por Primas") or R.tiene("Primas de Seguros Netas"):
        return {"cabecera": cab, "datos": _redondear(_datos_financiera(B, R, F, "seguro"))}

    es_financiera = R.tiene("Ingreso por Intereses") and not R.val("Ingresos de Actividades Ordinarias")

    AC = dict(despues_de="Activos Corrientes", antes_de="Activos No Corrientes")
    ANC = dict(despues_de="Activos No Corrientes", antes_de="Pasivos y Patrimonio")
    PC = dict(despues_de="Pasivos Corrientes", antes_de="Pasivos No Corrientes")
    PNC = dict(despues_de="Pasivos No Corrientes", antes_de="Total Pasivos No Corrientes")

    ingresos = R.primero(["Ingresos de Actividades Ordinarias", "Ingreso por Intereses",
                          "Ingresos por Intereses"])
    costo = abs(R.primero(["Costo de Ventas", "Gasto por Intereses", "Gastos por Intereses"]))
    g_ventas = abs(R.val("Gastos de Ventas y Distribución"))
    g_admin = abs(R.val("Gastos de Administración"))
    otros_ing = R.val("Otros Ingresos Operativos")
    otros_gas = abs(R.val("Otros Gastos Operativos"))
    otras_gan = R.val("Otras Ganancias (Pérdidas)")
    ebit_reportado = R.val("Ganancia (Pérdida) Operativa")
    ebit_calc = ingresos - costo - g_ventas - g_admin + otros_ing - otros_gas + otras_gan
    utilidad = R.val("Ganancia (Pérdida) Neta del Ejercicio")
    f_ctrl = R.fila("Propietarios de la Controladora",
                    despues_de="Ganancia (Pérdida) Neta del Ejercicio")
    utilidad_ctrl = (_num(f_ctrl[2]) / MILES_A_MILLONES) if f_ctrl is not None else 0.0

    OP = dict(despues_de="Flujo de Efectivo de Actividades de Operación",
              antes_de="Flujo de Efectivo de Actividades de Inversión")
    INV = dict(despues_de="Flujo de Efectivo de Actividades de Inversión",
               antes_de="Flujo de Efectivo de Actividades de Financiación")
    FIN = dict(despues_de="Flujo de Efectivo de Actividades de Financiación",
               antes_de="Aumento (Disminución) Neto de Efectivo")
    TOT_FLUJO = "Flujos de Efectivo y Equivalente al Efectivo Procedente de"

    # D&A solo existe si la empresa presenta el flujo por método indirecto
    dya = 0.0
    for lab, f in F.filas:
        if "depreciaci" in lab and "amortizaci" in lab:
            dya = abs(_num(f[2])) / MILES_A_MILLONES
            break

    patrimonio = B.val("Total Patrimonio")
    datos = {
        # ---- Estado de situación financiera (foto al cierre del trimestre)
        "caja": B.val("Efectivo y Equivalentes al Efectivo", **AC),
        "cxc": B.val("Cuentas por Cobrar Comerciales y Otras Cuentas por Cobrar", **AC),
        "inventarios": B.val("Inventarios", **AC),
        "activo_corriente": B.val("Total Activos Corrientes"),
        "ppe": B.val("Propiedades, Planta y Equipo", **ANC),
        "intangibles": B.val("Activos Intangibles Distintos de la Plusvalía", **ANC) + B.val("Plusvalía", **ANC),
        "activos_totales": B.primero(["TOTAL ACTIVOS", "TOTAL DE ACTIVOS", "TOTAL PASIVOS Y PATRIMONIO",
                                      "TOTAL PASIVO Y PATRIMONIO"]),
        "deuda_fin_corriente": B.val("Otros Pasivos Financieros", **PC),
        "deuda_fin_no_corriente": B.val("Otros Pasivos Financieros", **PNC),
        "cxp": B.val("Cuentas por Pagar Comerciales y Otras Cuentas por Pagar", **PC),
        "pasivo_corriente": B.val("Total Pasivos Corrientes"),
        "total_pasivos": B.val("Total Pasivos"),
        "capital": B.val("Capital Emitido"),
        "acciones_inversion": B.val("Acciones de Inversión"),
        "acciones_propias": abs(B.val("Acciones Propias en Cartera")),
        "patrimonio_ctrl": B.val("Patrimonio Atribuible a los Propietarios de la Controladora") or patrimonio,
        "minoritarios": B.val("Participaciones no Controladoras"),
        "patrimonio": patrimonio,
        # ---- Estado de resultados (3 meses del trimestre)
        "ingresos_q": ingresos,
        "costo_ventas_q": costo,
        "gastos_ventas_q": g_ventas,
        "gastos_admin_q": g_admin,
        "otros_ing_op_q": otros_ing,
        "otros_gas_op_q": otros_gas,
        "otras_ganancias_q": otras_gan,
        "ebit_q": ebit_reportado if ebit_reportado else ebit_calc,
        "ing_financieros_q": R.val("Ingresos Financieros"),
        "gas_financieros_q": abs(R.val("Gastos Financieros")),
        "dif_cambio_q": R.val("Diferencias de Cambio Neto"),
        "uai_q": R.val("Ganancia (Pérdida) antes de Impuestos"),
        "impuesto_q": R.val("Ingreso (Gasto) por Impuesto"),
        "utilidad_q": utilidad,
        "utilidad_ctrl_q": utilidad_ctrl if f_ctrl is not None else utilidad,
        "eps_q": R.val("Total de Ganancias (Pérdida) Básica por Acción Ordinaria", escala=False),
        "eps_inv_q": R.val("Total de Ganancias (Pérdida) Básica por Acción Inversión", escala=False),
        # ---- Flujo de efectivo (ACUMULADO del año; se discretiza en fundamentos.py)
        "fco_ytd": F.val(TOT_FLUJO, ultima=True, prefijo=True, **OP),
        "capex_ytd": abs(F.val("Compra de Propiedades, Planta y Equipo", **INV))
                     + abs(F.val("Compra de Activos Intangibles", **INV))
                     # Volcan puso sus compras en las filas de venta, con signo negativo
                     or -min(0.0, F.val("Venta de Propiedades, Planta y Equipo", **INV))
                     - min(0.0, F.val("Venta de Activos Intangibles", **INV)),
        "fci_ytd": F.val(TOT_FLUJO, ultima=True, prefijo=True, **INV),
        "fcf_fin_ytd": F.val(TOT_FLUJO, ultima=True, prefijo=True, **FIN),
        "dividendos_pagados_ytd": abs(F.val("Dividendos Pagados", **FIN)),
        "dya_ytd": dya,
        "es_financiera": bool(es_financiera),
    }
    return {"cabecera": cab, "datos": _redondear(datos)}


def _redondear(datos):
    return {k: (round(v, 4) if isinstance(v, float) else v) for k, v in datos.items()}


def _suma(seccion, patron, col=2):
    """Suma TODAS las filas cuya etiqueta normalizada cumple la expresión (p.ej. la cartera de
    créditos aparece en el activo corriente y en el no corriente)."""
    total = 0.0
    for lab, f in seccion.filas:
        if re.search(patron, lab) and len(f) > col:
            total += _num(f[col])
    return total / MILES_A_MILLONES


def _primera(seccion, patron, col=2):
    """Primera fila con valor distinto de cero (el formato detallado repite la etiqueta como
    título de grupo, en cero, antes de la fila con el total)."""
    for lab, f in seccion.filas:
        if re.search(patron, lab) and len(f) > col and _num(f[col]):
            return _num(f[col]) / MILES_A_MILLONES
    return 0.0


def _datos_financiera(B, R, F, tipo):
    """Plantilla SBS de bancos, financieras y aseguradoras.

    Se llenan los MISMOS campos que en una empresa industrial (para que ROE, ROA, P/U,
    P/VL, márgenes y estados financieros funcionen igual) y además los propios del negocio:
      banco   cartera de créditos, cartera atrasada, depósitos, margen financiero,
              provisiones, comisiones, resultado por operaciones financieras (ROF)
      seguro  primas ganadas, siniestros, resultado técnico, resultado de inversiones,
              reservas técnicas, inversiones financieras
    En un banco el interés ES el negocio: no hay "deuda financiera" en el sentido industrial
    y los indicadores de endeudamiento y de EBITDA no aplican (el sitio no los muestra)."""
    # Hay dos formatos SBS: el resumido (estados consolidados) y el detallado (estados
    # individuales: "TOTAL DEL ACTIVO", "CARTERA DE CREDITOS", "DISPONIBLE"...).
    patrimonio = _primera(B, r"^total (del )?patrimonio$")
    NETA = ("Resultado Neto del Ejercicio", "Ganancia (Pérdida) Neta del Ejercicio", "Utilidad (Pérdida) Neta del Ejercicio")
    utilidad = R.primero(list(NETA))
    f_ctrl = None
    for etiqueta in NETA:
        if R.tiene(etiqueta):
            f_ctrl = R.fila("Propietarios de la Controladora", despues_de=etiqueta)
            break
    utilidad_ctrl = (_num(f_ctrl[2]) / MILES_A_MILLONES) if f_ctrl is not None else utilidad

    # flujo de efectivo (acumulado del año)
    fco = _primera(F, r"^(flujos? de )?efectivo.{0,45}actividades de operacion")
    fci = _primera(F, r"^(flujos? de )?efectivo.{0,45}actividades de inversion")
    fcfin = _primera(F, r"^(flujos? de )?efectivo.{0,45}actividades de financiamiento")
    capex = abs(_suma(F, r"^(compra de (inmuebles|activos intangibles|intangibles)|salida por compras? de (intangibles|inmuebles))"))
    dya = abs(_primera(F, r"depreciacion y amortizacion"))

    datos = {
        "caja": _primera(B, r"^disponibles?$") or _primera(B, r"^efectivo y equivalentes? (de|al) efectivo$"),
        "cxc": 0.0, "inventarios": 0.0, "ppe": B.primero(["Inmuebles, mobiliario y equipo (neto)"]),
        "intangibles": _suma(B, r"^activos intangibles") + _suma(B, r"^plusvalia$"),
        "activo_corriente": B.val("Total Activo Corriente"),
        "activos_totales": _primera(B, r"^total (del )?activo$") or _primera(B, r"^total (del )?pasivo y patrimonio$"),
        "deuda_fin_corriente": 0.0, "deuda_fin_no_corriente": 0.0, "cxp": 0.0,
        "pasivo_corriente": B.val("Total Pasivo Corriente"),
        "total_pasivos": _primera(B, r"^total (del )?pasivo$"),
        "capital": B.primero(["Capital social"]),
        "acciones_inversion": B.primero(["Acciones de inversión"]),
        "acciones_propias": 0.0,
        "patrimonio_ctrl": B.val("Patrimonio Atribuible a los Propietarios de la Controladora") or patrimonio,
        "minoritarios": B.val("Participaciones No Controladoras"),
        "patrimonio": patrimonio,
        "uai_q": _primera(R, r"^resultado (del ejercicio |de operacion )?antes de impuesto"),
        "impuesto_q": _primera(R, r"^(gasto|ingreso|\(gasto\)).{0,14}impuesto|^impuesto a las ganancias|^impuesto a la renta"),
        "utilidad_q": utilidad, "utilidad_ctrl_q": utilidad_ctrl,
        "eps_q": R.primero(["Ganancias (Pérdida) Básica por Acción Común", "Utilidad (pérdida) básica por acción"], escala=False),
        "eps_inv_q": R.primero(["Ganancias (Pérdida) Básica por Acción de Inversión"], escala=False),
        "ing_financieros_q": 0.0, "gas_financieros_q": 0.0, "dif_cambio_q": 0.0,
        "gastos_ventas_q": 0.0, "otros_ing_op_q": 0.0, "otros_gas_op_q": 0.0, "otras_ganancias_q": 0.0,
        "ebit_q": R.primero(["RESULTADO DE OPERACIÓN", "RESULTADO DE OPERACIÓN ANTES DE IMPUESTO"]),
        "gastos_admin_q": abs(_primera(R, r"^gastos de administracion")
                              or _suma(R, r"^(gastos de personal|gastos por servicios recibidos de terceros|impuestos y contribuciones)")),
        "fco_ytd": fco, "capex_ytd": capex, "fci_ytd": fci, "fcf_fin_ytd": fcfin,
        "dividendos_pagados_ytd": abs(_primera(F, r"^dividendos pagados")),
        "dya_ytd": dya, "es_financiera": True, "tipo_financiera": tipo,
    }
    if tipo == "banco":
        intereses = _primera(R, r"^(total )?ingresos? por intereses")
        gasto_int = abs(_primera(R, r"^(total )?gastos? por intereses"))
        comisiones = (_primera(R, r"^comisiones")
                      or _primera(R, r"^ingresos por servicios financieros") - abs(_primera(R, r"^gastos por servicios financieros")))
        rof = _primera(R, r"^resultados? por operaciones financieras")
        vigente = _suma(B, r"^cartera de creditos vigentes")
        refinanciada = _suma(B, r"^cartera de creditos (refinanciados|reestructurados)")
        vencida = _suma(B, r"^cartera de creditos vencidos")
        judicial = _suma(B, r"^cartera de creditos en cobranza judicial")
        datos.update({
            # ingresos del negocio bancario: intereses + comisiones netas + ROF
            "ingresos_q": intereses + comisiones + rof,
            "costo_ventas_q": gasto_int,
            "intereses_q": intereses, "gasto_intereses_q": gasto_int,
            "margen_fin_q": intereses - gasto_int,
            "provisiones_q": abs(_primera(R, r"^(\(-\) )?provision(es)? para (creditos|incobrabilidad de creditos)")),
            "comisiones_q": comisiones, "rof_q": rof,
            "creditos": _suma(B, r"^cartera de creditos( \(neto\))?$"),
            "cartera_bruta": vigente + refinanciada + vencida + judicial,
            "cartera_atrasada": vencida + judicial,
            "depositos": _suma(B, r"^obligaciones con el publico") + _suma(B, r"^depositos de empresas del sistema financiero"),
        })
    else:
        primas = _primera(R, r"^primas y aportes ganados netos") or _primera(R, r"^primas ganadas netas")
        siniestros = abs(_primera(R, r"^siniestros (y prestaciones )?incurridos( netos| \(netos\))"))
        inversiones = _primera(R, r"^resultado de inversiones")
        datos.update({
            # ingresos de una aseguradora: primas ganadas + ingresos de inversiones
            "ingresos_q": primas + _primera(R, r"^ingresos de inversiones"),
            "costo_ventas_q": siniestros,
            "primas_q": primas, "siniestros_q": siniestros,
            "res_tecnico_q": _primera(R, r"^resultado tecnico$"),
            "res_inversiones_q": inversiones,
            "reservas_tecnicas": _suma(B, r"^reservas tecnicas por (primas|siniestros)"),
            "inversiones": _suma(B, r"^inversiones financieras"),
        })
    return datos
