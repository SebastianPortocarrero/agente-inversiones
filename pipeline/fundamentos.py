"""
De los trimestres oficiales de SMV a las series que usa el sitio:

  trimestres   cada trimestre con sus flujos de 3 meses (el flujo de efectivo de SMV
               viene acumulado en el año y aquí se convierte a trimestre discreto)
  ttm          12 meses móviles: suma de 4 trimestres CONTIGUOS para resultados y
               flujos, foto del último trimestre para el balance
  anual        años con sus 4 trimestres completos

Todo en millones de la moneda de los EEFF. Un dato que no se puede calcular queda en
None (el sitio lo muestra como N/D); nunca se estima.
"""
import json
import os

from . import config

FLUJOS_YTD = {"fco_ytd": "fco", "capex_ytd": "capex", "dividendos_pagados_ytd": "div_pagados",
              "dya_ytd": "dya"}
RESULTADOS = {"ingresos_q": "ingresos", "costo_ventas_q": "costo", "gastos_ventas_q": "g_ventas",
              "gastos_admin_q": "g_admin", "ebit_q": "ebit", "ing_financieros_q": "ing_fin",
              "gas_financieros_q": "gas_fin", "dif_cambio_q": "dif_cambio", "uai_q": "uai",
              "impuesto_q": "impuesto", "utilidad_q": "utilidad", "utilidad_ctrl_q": "utilidad_ctrl"}
BALANCE = {"activos_totales": "activos", "activo_corriente": "act_corr", "caja": "caja", "cxc": "cxc",
           "inventarios": "inventarios", "ppe": "ppe", "intangibles": "intangibles",
           "total_pasivos": "pasivos", "pasivo_corriente": "pas_corr", "cxp": "cxp",
           "patrimonio": "patrimonio", "patrimonio_ctrl": "patrimonio_ctrl",
           "minoritarios": "minoritarios", "capital": "capital",
           "acciones_inversion": "acciones_inversion"}
# Campos propios de bancos y aseguradoras (None en empresas industriales)
FIN_FLUJOS = {"intereses_q": "intereses", "gasto_intereses_q": "gasto_intereses", "margen_fin_q": "margen_fin",
              "provisiones_q": "provisiones", "comisiones_q": "comisiones", "rof_q": "rof",
              "primas_q": "primas", "siniestros_q": "siniestros", "res_tecnico_q": "res_tecnico",
              "res_inversiones_q": "res_inversiones"}
FIN_BALANCE = {"creditos": "creditos", "cartera_bruta": "cartera_bruta", "cartera_atrasada": "cartera_atrasada",
               "depositos": "depositos", "reservas_tecnicas": "reservas_tecnicas", "inversiones": "inversiones"}
SUMABLES = list(RESULTADOS.values()) + ["bruta", "fco", "capex", "fcl", "div_pagados", "dya", "ebitda"] \
    + list(FIN_FLUJOS.values())


def cargar(ticker):
    ruta = os.path.join(config.FUND_DIR, f"{ticker}.json")
    if not os.path.exists(ruta):
        return None
    with open(ruta, encoding="utf-8") as f:
        return json.load(f)


def _r(v, n=3):
    return None if v is None else round(v, n)


def construir(base):
    """base = contenido de data/fundamentos/{TICKER}.json → dict con trimestres/ttm/anual."""
    crudos = sorted(base["trimestres"], key=lambda t: t["orden"])
    por_orden = {t["orden"]: t for t in crudos}
    reporta_dya = any(t["datos"].get("dya_ytd") for t in crudos)

    trimestres = []
    for t in crudos:
        d = t["datos"]
        q = {"label": t["label"], "anio": t["anio"], "tri": t["trimestre"], "orden": t["orden"]}
        for k, alias in RESULTADOS.items():
            q[alias] = d.get(k, 0.0)
        for k, alias in BALANCE.items():
            q[alias] = d.get(k, 0.0)
        for k, alias in {**FIN_FLUJOS, **FIN_BALANCE}.items():
            q[alias] = d.get(k)
        q["bruta"] = q["ingresos"] - q["costo"]
        q["deuda"] = d.get("deuda_fin_corriente", 0.0) + d.get("deuda_fin_no_corriente", 0.0)
        q["deuda_cp"] = d.get("deuda_fin_corriente", 0.0)
        q["deuda_neta"] = q["deuda"] - q["caja"]
        q["financiera"] = bool(d.get("es_financiera"))
        # Flujo de efectivo: SMV lo publica acumulado en el año → trimestre discreto
        previo = por_orden.get(t["orden"] - 1) if t["trimestre"] > 1 else None
        for k, alias in FLUJOS_YTD.items():
            if t["trimestre"] == 1:
                q[alias] = d.get(k, 0.0)
            elif previo is not None:
                q[alias] = d.get(k, 0.0) - previo["datos"].get(k, 0.0)
            else:
                q[alias] = None   # falta el trimestre anterior: no se puede discretizar
        if not reporta_dya:
            q["dya"] = None       # flujo por método directo: SMV no desglosa D&A
        q["fcl"] = (q["fco"] - q["capex"]) if q["fco"] is not None and q["capex"] is not None else None
        q["ebitda"] = (q["ebit"] + q["dya"]) if q["dya"] is not None else None
        trimestres.append(q)

    def sumar(ventana, campo):
        vals = [w.get(campo) for w in ventana]
        return None if any(v is None for v in vals) else sum(vals)

    foto = [k for k in list(BALANCE.values()) + ["deuda", "deuda_cp", "deuda_neta"] + list(FIN_BALANCE.values())]

    ttm = []
    for i in range(3, len(trimestres)):
        ventana = trimestres[i - 3:i + 1]
        if ventana[-1]["orden"] - ventana[0]["orden"] != 3:
            continue  # hay un hueco: esa ventana no es de 12 meses reales
        ultimo = ventana[-1]
        p = {"label": ultimo["label"], "orden": ultimo["orden"]}
        for campo in SUMABLES:
            p[campo] = sumar(ventana, campo)
        for campo in foto:
            p[campo] = ultimo[campo]
        ttm.append(p)

    anual = []
    anios = sorted({t["anio"] for t in trimestres})
    for anio in anios:
        ventana = [t for t in trimestres if t["anio"] == anio]
        if len(ventana) != 4:
            continue
        cierre = ventana[-1]
        a = {"label": str(anio), "anio": anio}
        for campo in SUMABLES:
            a[campo] = sumar(ventana, campo)
        for campo in foto:
            a[campo] = cierre[campo]
        anual.append(a)

    limpiar = lambda filas: [{k: (_r(v) if isinstance(v, float) else v) for k, v in f.items()}
                             for f in filas]
    ultimo = crudos[-1]["datos"] if crudos else {}
    return {"moneda": base["moneda"], "tipo_eeff": base["tipo_eeff"],
            "financiera": bool(trimestres and trimestres[-1]["financiera"]),
            "tipo_financiera": ultimo.get("tipo_financiera"),
            "reporta_dya": reporta_dya,
            "trimestres": limpiar(trimestres), "ttm": limpiar(ttm), "anual": limpiar(anual)}


def div(a, b):
    if a is None or b is None or not b:
        return None
    return a / b


def indicadores_base(series):
    """Indicadores que NO dependen del precio, calculados sobre el último TTM.
    Los múltiplos de precio (P/U, P/VL, DY...) se calculan con el precio vigente."""
    if not series["ttm"]:
        return None
    t = series["ttm"][-1]
    anual = series["anual"]
    cagr = cagr_util = None
    anos = 0
    if len(anual) >= 3:
        anos = anual[-1]["anio"] - anual[0]["anio"]
        if anual[0]["ingresos"] and anual[0]["ingresos"] > 0 and anual[-1]["ingresos"] > 0:
            cagr = (anual[-1]["ingresos"] / anual[0]["ingresos"]) ** (1 / anos) - 1
        u0, u1 = anual[0]["utilidad"], anual[-1]["utilidad"]
        if u0 and u0 > 0 and u1 and u1 > 0:
            cagr_util = (u1 / u0) ** (1 / anos) - 1
    # ROIC después de impuestos sobre patrimonio (controladora) + deuda financiera,
    # la misma definición que Investidor10 (ver pipeline/validar_br.py)
    capital_invertido = t["patrimonio_ctrl"] + t["deuda"]
    nopat = t["ebit"] + t["impuesto"]
    return {
        "ttm_hasta": t["label"],
        "ingresos": t["ingresos"], "utilidad": t["utilidad_ctrl"], "ebit": t["ebit"],
        "ebitda": t["ebitda"], "fcl": t["fcl"],
        "patrimonio": t["patrimonio_ctrl"], "activos": t["activos"],
        "deuda_neta": t["deuda_neta"], "deuda": t["deuda"],
        "m_bruto": div(t["bruta"], t["ingresos"]),
        "m_ebit": div(t["ebit"], t["ingresos"]),
        "m_ebitda": div(t["ebitda"], t["ingresos"]),
        "m_neto": div(t["utilidad_ctrl"], t["ingresos"]),
        "roe": div(t["utilidad_ctrl"], t["patrimonio_ctrl"]),
        "roa": div(t["utilidad"], t["activos"]),
        "roic": div(nopat, capital_invertido) if capital_invertido > 0 else None,
        "dn_ebitda": div(t["deuda_neta"], t["ebitda"]),
        "dn_ebit": div(t["deuda_neta"], t["ebit"]),
        "dn_pat": div(t["deuda_neta"], t["patrimonio_ctrl"]),
        "pas_act": div(t["pasivos"], t["activos"]),
        "liq": div(t["act_corr"], t["pas_corr"]),
        "cagr_ing": cagr, "cagr_util": cagr_util, "cagr_anos": anos,
    }
