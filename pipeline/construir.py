"""
Construye los JSON que consume el sitio (web/data/).

    python3 -m pipeline.construir             # completo: fichas, dividendos, históricos, fundamentos
    python3 -m pipeline.construir --rapido    # solo cotizaciones (para correr cada pocos minutos)

Fuentes y qué aporta cada una:
  BVL  (oficial)   precio, histórico, acciones por clase y valor nominal, dividendos,
                   ficha de la empresa, hechos de importancia
  SMV  (oficial)   estados financieros trimestrales → todos los indicadores propios
  TradingView      referencia para verificar nuestros cálculos y cobertura básica de
                   las empresas cuyos EEFF de SMV aún no se incorporaron

Niveles de cobertura por acción:
  smv  EEFF oficiales de SMV procesados: indicadores propios + series históricas
  ref  sin EEFF propios todavía: indicadores de referencia (TradingView) + precio/dividendos BVL
  min  solo precio y dividendos de la BVL
"""
import argparse
import datetime
import json
import os
import re
import sys
from concurrent.futures import ThreadPoolExecutor

from . import bvl, config, fundamentos, tradingview

HOY = datetime.date.today()
MONEDAS = {"S/": "PEN", "S/.": "PEN", "US$": "USD", "US $": "USD", "$": "USD"}


def moneda(c):
    return MONEDAS.get((c or "").strip(), "PEN")


def num(v):
    try:
        return float(v) if v not in (None, "") else None
    except (TypeError, ValueError):
        return None


def r(v, n=4):
    return None if v is None else round(v, n)


def div(a, b):
    return None if a is None or b is None or not b else a / b


def convertir(monto, de, a, fx):
    """Convierte entre PEN y USD con el tipo de cambio implícito del día. Otra moneda: None."""
    if monto is None or de == a:
        return monto
    if not fx or {de, a} != {"PEN", "USD"}:
        return None
    return monto * fx if (de, a) == ("USD", "PEN") else monto / fx


def correcciones():
    return leer_json(config.CORRECCIONES, {}) or {}


def leer_json(ruta, defecto=None):
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return defecto


def escribir_json(ruta, obj):
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    tmp = ruta + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, ruta)


def nombre_corto(razon):
    """'FERREYCORP S.A.A.' → 'Ferreycorp' (para títulos; la razón social se conserva aparte)."""
    s = re.sub(r"\b(S\.?A\.?A\.?|S\.?A\.?C\.?|S\.?A\.?|LTD\.?|INC\.?|S\.?R\.?L\.?|CORP\.?)\s*$", "",
               razon.strip(), flags=re.I).strip(" .,-")
    minus = {"de", "del", "la", "las", "los", "y", "e", "el", "en"}
    partes = []
    for i, p in enumerate(s.split()):
        b = p.lower()
        partes.append(b if (b in minus and i) else (p if len(p) <= 3 and p.isupper() and "." not in p and i
                                                     else b.capitalize()))
    return " ".join(partes) or razon


# ------------------------------------------------------------------ histórico
def actualizar_historia(nemonico, previa):
    """Histórico compacto {d:[AAAAMMDD], c:[cierre], m:[monto negociado en soles]}.
    Incremental: solo pide a la BVL desde la última fecha guardada (menos 10 días)."""
    previa = previa or {"d": [], "c": [], "m": []}
    desde = config.HISTORIA_DESDE
    if previa["d"]:
        ult = str(previa["d"][-1])
        desde = (datetime.date(int(ult[:4]), int(ult[4:6]), int(ult[6:])) - datetime.timedelta(days=10)).isoformat()
    try:
        filas = bvl.historia(nemonico, desde)
    except RuntimeError:
        return previa
    mapa = {d: (c, m) for d, c, m in zip(previa["d"], previa["c"], previa["m"])}
    for f in filas:
        cierre = num(f.get("close"))
        if not cierre or cierre <= 0:        # día sin negociación
            continue
        d = int(f["date"].replace("-", ""))
        mapa[d] = (round(cierre, 4), int(num(f.get("solAmountNegotiated")) or 0))
    dias = sorted(mapa)
    return {"d": dias, "c": [mapa[d][0] for d in dias], "m": [mapa[d][1] for d in dias]}


def resumen_historia(h):
    """Variaciones y liquidez a partir del histórico."""
    if not h or not h["d"]:
        return {}
    def fecha(n):
        s = str(n)
        return datetime.date(int(s[:4]), int(s[4:6]), int(s[6:]))
    ultimo = h["c"][-1]
    out = {}
    def cierre_hace(dias):
        limite = int((HOY - datetime.timedelta(days=dias)).strftime("%Y%m%d"))
        prev = [c for d, c in zip(h["d"], h["c"]) if d <= limite]
        return prev[-1] if prev else None
    for clave, dias in (("v1m", 30), ("v12", 365), ("v5a", 365 * 5)):
        base = cierre_hace(dias)
        out[clave] = r(ultimo / base - 1) if base else None
    inicio_anio = int(f"{HOY.year - 1}1231")
    prev = [c for d, c in zip(h["d"], h["c"]) if d <= inicio_anio]
    out["vytd"] = r(ultimo / prev[-1] - 1) if prev else None
    lim52 = int((HOY - datetime.timedelta(days=365)).strftime("%Y%m%d"))
    ult52 = [c for d, c in zip(h["d"], h["c"]) if d >= lim52]
    if ult52:
        out["max52"], out["min52"] = max(ult52), min(ult52)
    lim90 = int((HOY - datetime.timedelta(days=90)).strftime("%Y%m%d"))
    montos = [m for d, m in zip(h["d"], h["m"]) if d >= lim90]
    out["liqd"] = int(sum(montos) / 62) if montos else 0     # ~62 ruedas en 90 días
    out["ruedas90"] = len(montos)
    out["dias_sin_negociar"] = (HOY - fecha(h["d"][-1])).days
    return out


# ------------------------------------------------------------------ ficha BVL
def dividendos_de(valor):
    out = []
    arreglos = [c for c in correcciones().get("beneficios", []) if c["nemonico"] == valor.get("nemonico")]
    for b in valor.get("listBenefit") or []:
        v = num(b.get("benefitValue"))
        if v is None:
            continue
        tipo = {"DE": "efectivo", "AL": "acciones"}.get(b.get("benefitType"), "otro")
        out.append({"tipo": tipo, "valor": r(v, 6), "moneda": moneda(b.get("coin")),
                    "acuerdo": b.get("dateAgreement"), "corte": b.get("dateCut"),
                    "registro": b.get("dateRegistry"), "entrega": b.get("dateDelivery")})
    for d in out:
        for c in arreglos:
            if c.get("corte", (d.get("corte") or "")[:10]) == (d.get("corte") or "")[:10] and c.get("si_moneda", d["moneda"]) == d["moneda"]:
                d.update({k: c[k] for k in ("tipo", "moneda") if k in c})
    out.sort(key=lambda d: d.get("corte") or d.get("acuerdo") or "")
    return out


def clases_de(ficha, nemonicos, cots):
    """Clases de acciones del emisor con cantidad en circulación, valor nominal y precio."""
    clases = []
    for v in ficha.get("listValue") or []:
        nem = v.get("nemonico")
        if v.get("valueType") != "RV" or nem not in nemonicos:
            continue
        st = (v.get("listStock") or [None])[0]
        ult = (v.get("listLastValue") or [None])[0] or {}
        cot = cots.get(nem) or {}
        precio = num(cot.get("last")) or num(cot.get("previous")) or num(ult.get("last")) or num(ult.get("close"))
        clases.append({"nemonico": nem, "isin": v.get("isin"),
                       "acciones": num(st.get("quantity")) if st else None,
                       "nominal": num(st.get("nominalValue")) if st else None,
                       "precio": precio,
                       "moneda": moneda(cot.get("currency") or ult.get("coin") or (st or {}).get("coin")),
                       "moneda_nominal": moneda((st or {}).get("coin"))})
    return clases


def capitalizacion(clases, fx):
    """Market cap de la EMPRESA en millones de soles: suma de cada clase × su precio.
    Una serie sin cotización propia (p.ej. BACKUAC2) toma el precio de su serie hermana
    (BACKUAC1); si no hay, el precio por sol de valor nominal del resto de clases."""
    con_datos = [dict(c, nominal=c["nominal"] or 1.0) for c in clases if c["acciones"]]   # sin valor nominal: pesan igual
    if not con_datos:
        return None
    por_nominal = [(convertir(c["precio"], c["moneda"], "PEN", fx) / c["nominal"], c["acciones"] * c["nominal"])
                   for c in con_datos if c["precio"] and convertir(c["precio"], c["moneda"], "PEN", fx)]
    if not por_nominal:
        return None
    precio_por_nominal = sum(p * w for p, w in por_nominal) / sum(w for _, w in por_nominal)
    total = 0.0
    for c in con_datos:
        p = convertir(c["precio"], c["moneda"], "PEN", fx) if c["precio"] else None
        if p is None:
            hermana = next((h for h in con_datos if h["precio"] and h["nemonico"][:-1] == c["nemonico"][:-1]), None)
            p = (convertir(hermana["precio"], hermana["moneda"], "PEN", fx) * c["nominal"] / hermana["nominal"]
                 if hermana else precio_por_nominal * c["nominal"])
        total += p * c["acciones"]
    return total / 1e6


def acciones_equivalentes(clases, nemonico):
    """Total de acciones de la empresa expresado en unidades de la clase `nemonico`,
    ponderando por valor nominal. Es la base correcta para utilidad y patrimonio POR
    ACCIÓN cuando hay clases con nominal distinto (comunes de S/10 y de inversión de
    S/1 en Backus): cada clase participa en proporción a su valor nominal — coincide
    con la utilidad por acción que la propia empresa reporta a SMV.
    Si la empresa no tiene valor nominal (InRetail), todas las acciones pesan igual."""
    con_acciones = [c for c in clases if c["acciones"]]
    propia = next((c for c in con_acciones if c["nemonico"] == nemonico), None)
    if not propia:
        return None
    if not all(c["nominal"] for c in con_acciones):
        return sum(c["acciones"] for c in con_acciones)
    return sum(c["acciones"] * c["nominal"] for c in con_acciones) / propia["nominal"]


def factor_no_listadas(clases, base):
    """Empresas que solo inscriben en la BVL sus acciones de INVERSIÓN (Minsur, Southern
    Perú): las acciones comunes existen pero no cotizan, así que la bolsa muestra solo una
    parte del capital. El factor lleva lo listado al total de la empresa.

    Fuente preferida: la utilidad por acción de inversión que la PROPIA empresa reporta a
    SMV (utilidad de 12 meses ÷ esa utilidad por acción = acciones equivalentes). Recoge
    la participación real de las acciones de inversión, que no siempre es la proporción
    contable (en Southern Perú está fijada en 17.3%). Si la empresa no la reporta, se usa
    el balance: (capital emitido + acciones de inversión) ÷ acciones de inversión."""
    listadas = [c for c in clases if c["acciones"]]
    if not base or not base["trimestres"] or not listadas:
        return 1.0
    d = base["trimestres"][-1]["datos"]
    capital, inversion = d.get("capital") or 0, d.get("acciones_inversion") or 0
    if not all(re.search(r"I\d$", c["nemonico"]) for c in listadas):
        # Caso general: la empresa lista acciones comunes pero no todas sus clases (empresas
        # del Estado como Hidrandina o SEAL, o series que no cotizan). Si los EEFF están en
        # soles y el valor nominal también, el capital del balance dice cuánto falta.
        nominal = sum(c["acciones"] * (c["nominal"] or 0) for c in listadas) / 1e6
        if (base.get("moneda") == "PEN" and nominal > 0 and capital > 0
                and all(c.get("moneda_nominal") == "PEN" and c["nominal"] for c in listadas)):
            razon = (capital + inversion) / nominal
            if razon > 1.05:
                return razon
        return 1.0
    por_balance = (capital + inversion) / inversion if capital > 0 and inversion > 0 else 1.0
    ultimos = base["trimestres"][-4:]
    seguidos = len(ultimos) == 4 and ultimos[-1]["orden"] - ultimos[0]["orden"] == 3
    utilidad = sum(t["datos"].get("utilidad_ctrl_q") or 0 for t in ultimos)
    upa_inv = sum(t["datos"].get("eps_inv_q") or 0 for t in ultimos)
    mismo_nominal = len({c["nominal"] for c in listadas}) == 1
    if seguidos and mismo_nominal and utilidad > 0 and upa_inv > 0:
        por_upa = (utilidad / upa_inv) * 1e6 / sum(c["acciones"] for c in listadas)
        if por_balance == 1.0 or 0.5 < por_upa / por_balance < 2:      # coherente con el balance
            return por_upa
    return por_balance


def en_circulacion(base, inscritas, acciones_ref):
    """Acciones en circulación cuando la empresa (o sus subsidiarias) tiene acciones propias
    en tesorería: la BVL informa las INSCRITAS, que las incluyen (Credicorp: 94.4 M inscritas,
    79.4 M en circulación). Se corrige solo si dos fuentes independientes coinciden entre sí
    (±3% en el año, o ±1% en al menos dos trimestres: algunas empresas reportan en ciertos
    trimestres una UPA que incluye a los minoritarios) y se apartan de lo inscrito: la utilidad
    por acción que la propia empresa reporta a SMV (utilidad ÷ UPA) y las acciones en
    circulación de la referencia externa."""
    ultimos = base["trimestres"][-4:]
    if not acciones_ref or len(ultimos) < 4 or ultimos[-1]["orden"] - ultimos[0]["orden"] != 3:
        return None
    utilidad = sum(t["datos"].get("utilidad_ctrl_q") or 0 for t in ultimos)
    upa = sum(t["datos"].get("eps_q") or 0 for t in ultimos)
    if utilidad <= 0 or upa <= 0:
        return None
    implicitas = utilidad / upa * 1e6
    trimestres = sum(1 for t in ultimos if (t["datos"].get("eps_q") or 0) > 0
                     and abs((t["datos"].get("utilidad_ctrl_q") or 0) / t["datos"]["eps_q"] * 1e6 / acciones_ref - 1) <= 0.01)
    if (abs(implicitas / acciones_ref - 1) <= 0.03 or trimestres >= 2) and abs(acciones_ref / inscritas - 1) > 0.05 and acciones_ref < inscritas:
        return acciones_ref
    return None


def clase_del_adr(nem, clases, fx):
    """Un ADR de una empresa peruana (BVN) no tiene acciones propias inscritas: representa a una
    acción que sí lo está. Se reconoce porque vale lo mismo (±5%) y entonces equivale 1 a 1."""
    adr = next((c for c in clases if c["nemonico"] == nem), None)
    if not adr or adr["acciones"] or not adr["precio"]:
        return None
    p = convertir(adr["precio"], adr["moneda"], "PEN", fx)
    for c in sorted((c for c in clases if c["acciones"] and c["precio"]), key=lambda c: -c["acciones"]):
        otro = convertir(c["precio"], c["moneda"], "PEN", fx)
        if p and otro and abs(p / otro - 1) <= 0.05:
            return c["nemonico"]
    return None


def dps_12m(dividendos, cur, fx):
    """Dividendos en efectivo por acción con fecha de corte en los últimos 12 meses."""
    desde = (HOY - datetime.timedelta(days=365)).isoformat()
    total, n = 0.0, 0
    for d in dividendos:
        if d["tipo"] != "efectivo" or not d.get("corte"):
            continue
        if desde < d["corte"] <= HOY.isoformat():
            v = convertir(d["valor"], d["moneda"], cur, fx)
            if v is None:
                return None, 0        # pago en una moneda sin tipo de cambio: N/D, no cero
            total += v
            n += 1
    return (total if n else 0.0), n


def hechos_de(rpj):
    desde = (HOY - datetime.timedelta(days=400)).isoformat()
    out = []
    try:
        filas = bvl.hechos(rpj, desde, tamano=25)
    except RuntimeError:
        return out
    for h in filas:
        codigos = [c.get("descCodeHHII", "").strip().rstrip(".") for c in h.get("codes") or []]
        out.append({"fecha": (h.get("registerDate") or "")[:10],
                    "titulo": (h.get("observation") or "").strip() or (codigos[0] if codigos else "Hecho de importancia"),
                    "codigos": [c.get("codeHHII") for c in h.get("codes") or []],
                    "temas": codigos,
                    "docs": [bvl.DOCS + d["path"] for d in (h.get("documents") or [])[:3] if d.get("path")]})
    return out


# ------------------------------------------------------------------ referencia TradingView
def referencia_tv(tv, fx):
    if not tv:
        return None
    pct = lambda k: div(tv.get(k), 100)
    mon_f = tv.get("fundamental_currency_code") or "PEN"
    # La referencia trae valores absurdos en algunos fideicomisos y valores con moneda
    # mezclada (P/U de 0.08 o 600): fuera de un rango plausible se descartan.
    en_rango = lambda v, lo, hi: v if (v is not None and lo <= v <= hi) else None
    return {
        "pl": en_rango(tv.get("price_earnings_ttm"), 0.5, 300),
        "pvp": en_rango(tv.get("price_book_fq"), 0.05, 100),
        "dy": pct("dividends_yield_current"), "psr": tv.get("price_sales_current"),
        "ev_ebitda": tv.get("enterprise_value_ebitda_ttm"),
        # ROE y ROA con la definición de Quipu (patrimonio y activos de cierre; TradingView usa promedios)
        "roe": div(tv.get("price_book_fq"), tv.get("price_earnings_ttm")) or div(tv.get("net_income_ttm"), tv.get("total_equity_fq")),
        "roa": div(tv.get("net_income_ttm"), tv.get("total_assets")),
        "roic": pct("return_on_invested_capital"),
        "m_bruto": pct("gross_margin"), "m_ebit": pct("operating_margin"), "m_neto": pct("net_margin"),
        "liq": tv.get("current_ratio"), "deuda_pat": tv.get("debt_to_equity"),
        "dn_ebitda": div(tv.get("net_debt"), tv.get("ebitda")) if (tv.get("ebitda") or 0) > 0 else None,
        "moneda_fund": mon_f,
        "ingresos": div(tv.get("total_revenue_ttm"), 1e6), "utilidad": div(tv.get("net_income_ttm"), 1e6),
        "ebitda": div(tv.get("ebitda"), 1e6), "activos": div(tv.get("total_assets"), 1e6),
        "patrimonio": div(tv.get("total_equity_fq"), 1e6), "deuda_neta": div(tv.get("net_debt"), 1e6),
        # Montos para los múltiplos que TradingView no publica; todos en la moneda de "moneda_fund"
        "mc": div(tv.get("market_cap_basic"), 1e6), "ebit": div(tv.get("ebit_ttm"), 1e6),
        "act_corr": div(tv.get("total_current_assets_fq"), 1e6), "cap_giro": div(tv.get("working_capital_fq"), 1e6),
        "pasivos": div(tv.get("total_liabilities_fq"), 1e6), "deuda": div(tv.get("total_debt"), 1e6),
        "caja": div(tv.get("cash_n_short_term_invest_fq"), 1e6),
        "fcl": div(tv.get("free_cash_flow_ttm"), 1e6), "fco": div(tv.get("cash_f_operating_activities_ttm"), 1e6),
        "acida": tv.get("quick_ratio_fq"),
        "cagr_ing": pct("total_revenue_cagr_5y"), "cagr_util": pct("net_income_cagr_5y"),
        "acciones": tv.get("total_shares_outstanding_fundamental"),
        "free_float": pct("float_shares_percent_current"),
        "sector": tv.get("sector"), "industria": tv.get("industry"),
        "precio": tv.get("close"),
    }


def verificar(propio, ref):
    """Compara nuestros múltiplos (EEFF SMV + precio BVL) contra TradingView."""
    filas = []
    for clave, nombre in (("pl", "P/U"), ("pvp", "P/VL"), ("dy", "Dividend Yield")):
        a, b = propio.get(clave), (ref or {}).get(clave)
        if a is None or not b:
            filas.append({"ind": nombre, "propio": r(a), "ref": r(b), "dif": None, "estado": "nd"})
            continue
        dif = abs(a - b) / abs(b)
        filas.append({"ind": nombre, "propio": r(a), "ref": r(b), "dif": r(dif),
                      "estado": "ok" if dif <= 0.03 else ("cerca" if dif <= 0.10 else "difiere")})
    return filas


# ------------------------------------------------------------------ armado
def fila_precio(cot):
    ult = num(cot.get("last"))
    prev = num(cot.get("previous"))
    return {"p": ult or prev, "pa": prev, "ch": r(div(num(cot.get("percentageChange")), 100)) if ult else None,
            "f": (cot.get("lastDate") or cot.get("previousDate") or "")[:10] or None,
            "monto_hoy": num(cot.get("negotiatedNationalAmount")) if ult else 0}


def yield_vigente(p, dps, fecha, uc):
    """¿El precio sirve para medir el dividend yield? No, si la acción no se negocia desde hace más
    de un año antes del último corte, o si el precio es anterior a un pago enorme (saldrían yields
    de 80% o 200%). La misma regla está en web/js/formato.js."""
    if not dps or not p or not uc:
        return True
    if not fecha:
        return False
    dias = (datetime.date.fromisoformat(uc[:10]) - datetime.date.fromisoformat(fecha[:10])).days
    return dias <= 0 or (dias <= 365 and dps / p <= 0.25)


def multiplos(p, lpa, vpa, dps, vigente=True):
    return {"pl": r(div(p, lpa)) if lpa and lpa > 0 else None,
            "pvp": r(div(p, vpa)) if vpa and vpa > 0 else None,
            "dy": r(div(dps, p)) if dps is not None and vigente else None}


def construir_completo(args):
    cobertura = leer_json(config.COBERTURA, {})
    estado = leer_json(config.ESTADO, {})
    arreglo = {"acciones_circulacion": {}, "sin_referencia": {}, "sin_morosidad": {}, **correcciones()}
    print("BVL: cotizaciones y emisores…")
    cots = {c["nemonico"]: c for c in bvl.cotizaciones()}
    fx = bvl.tipo_cambio(cots.values()) or (leer_json(os.path.join(config.WEB_DATA, "meta.json"), {}) or {}).get("fx")
    emisores = [e for e in bvl.emisores()
                if e.get("stock") and e.get("sectorCode") not in config.SECTORES_EXCLUIDOS]
    tv = {}
    if not args.sin_tradingview:
        try:
            tv = tradingview.escanear()
            print(f"TradingView: {len(tv)} valores de referencia")
        except Exception as e:  # la referencia es opcional
            print(f"  ⚠ TradingView no disponible ({e}); se sigue sin referencia")

    trabajos = []
    for e in emisores:
        nems = [n for n in e["stock"] if n in cots and (not args.tickers or n in args.tickers)]
        if nems:
            trabajos.append((e, nems))
    print(f"Universo: {len(trabajos)} emisores, {sum(len(n) for _, n in trabajos)} acciones con cotización")

    def procesar(trabajo):
        e, nems = trabajo
        try:
            ficha = bvl.emisor(e["companyCode"]) or {}
        except RuntimeError as err:
            print(f"  ⚠ ficha {e['companyName']}: {err}")
            ficha = {}
        clases = clases_de(ficha, set(e["stock"]), cots)
        # Los EEFF son de la EMPRESA: todas sus clases de acciones (comunes, de inversión,
        # series A/B) comparten la cobertura SMV, cada una con su propia base por acción.
        ticker_base = next((t for t in e["stock"] if t in cobertura), None)
        base = fundamentos.cargar(ticker_base) if ticker_base else None
        verificadas = arreglo["acciones_circulacion"].get(ticker_base) if base else None
        if verificadas and verificadas.get("hasta") and base["trimestres"][-1]["label"] != verificadas["hasta"]:
            verificadas = None                 # solo valía para ese balance
        factor = 1.0 if verificadas else factor_no_listadas(clases, base)
        mc_pen = capitalizacion(clases, fx)
        if mc_pen is not None:
            mc_pen *= factor     # las comunes no listadas se valoran en proporción a su nominal
        # Acciones propias en tesorería: se descuentan de toda la empresa (por acción y capitalización)
        listadas = sorted((c for c in clases if c["acciones"]), key=lambda c: -c["acciones"])
        circulacion = None
        if base and listadas and factor == 1.0 and sum(c["acciones"] for c in listadas[1:]) < 0.01 * listadas[0]["acciones"]:
            circulacion = en_circulacion(base, listadas[0]["acciones"],
                                         (tv.get(listadas[0]["nemonico"]) or {}).get("total_shares_outstanding_fundamental"))
        en_calle = circulacion / listadas[0]["acciones"] if circulacion else 1.0
        if verificadas:
            inscritas = acciones_equivalentes(clases, ticker_base)
            en_calle = verificadas["millones"] * 1e6 / inscritas if inscritas else 1.0
        if mc_pen is not None:
            mc_pen *= 1.0 if verificadas and verificadas.get("hasta") else en_calle   # las nuevas ya cotizan
        por_valor = {v.get("nemonico"): v for v in ficha.get("listValue") or []}
        perfil = {
            "descripcion": (ficha.get("esActDescription") or "").strip(),
            "web": (ficha.get("website") or "").strip().lower(),
            "direccion": (ficha.get("companyAddress") or "").strip(),
            "fundacion": ficha.get("dateFundation"),
            "directorio": [{"nombre": p.get("personDescription"), "cargo": p.get("description")}
                           for p in ficha.get("listDirectory") or []],
            "gerencia": [{"nombre": p.get("personDescription"), "cargo": p.get("description")}
                         for p in ficha.get("listManager") or []],
            "indices": [i.get("indexName") for i in ficha.get("listIndexComposition") or []],
        }
        rpj = ficha.get("rpjCode")
        salidas = []
        for nem in nems:
            cot = cots[nem]
            cur = moneda(cot.get("currency"))
            previo = leer_json(os.path.join(config.WEB_DATA, "accion", f"{nem}.json"), {}) or {}
            hist = actualizar_historia(nem, previo.get("hist"))
            res_h = resumen_historia(hist)
            precio = fila_precio(cot)
            if not precio["p"] and hist["c"]:
                precio["p"] = hist["c"][-1]
            divs = dividendos_de(por_valor.get(nem) or {})
            dps, n_div = dps_12m(divs, cur, fx)
            comun = clase_del_adr(nem, clases, fx) if base else None
            acc_eq = acciones_equivalentes(clases, comun or nem)
            if acc_eq:
                acc_eq *= factor * en_calle
            acc_tesoreria = bool(acc_eq and (circulacion or verificadas))
            ref = None if nem in arreglo["sin_referencia"] else referencia_tv(tv.get(nem), fx)
            uc = max((d["corte"][:10] for d in divs if d["tipo"] == "efectivo" and d.get("corte")
                      and d["corte"][:10] <= HOY.isoformat()), default=None)
            vigente = yield_vigente(precio["p"], dps, precio["f"], uc)
            mc_nem = mc_pen
            if not base and ref and ref["mc"] and ref["pvp"] and ref["patrimonio"] and abs(ref["mc"] / ref["patrimonio"] / ref["pvp"] - 1) <= 0.2:
                mc_nem = ref["mc"]      # la BVL cuenta también las acciones en tesorería (Southern Copper)

            fila = {"t": nem, "n": (cot.get("shortName") or "").strip() or nombre_corto(e["companyName"]),
                    "e": e["companyName"].strip(), "sec": e.get("sectorDescription", "").strip(),
                    "cur": cur, **{k: precio[k] for k in ("p", "pa", "ch", "f")},
                    "mc": r(mc_nem, 1), "dps": r(dps, 6), "ndiv": n_div, "uc": uc,
                    **{k: res_h.get(k) for k in ("v1m", "v12", "vytd", "liqd", "max52", "min52")}}
            detalle = {"ticker": nem, "empresa": e["companyName"].strip(), "nombre": fila["n"],
                       "sector": fila["sec"], "moneda": cur, "rpj": rpj, "codigo_bvl": e["companyCode"],
                       "isin": (por_valor.get(nem) or {}).get("isin"),
                       "perfil": perfil, "clases": clases, "acc_eq": acc_eq, "mc_pen": r(mc_nem, 2),
                       "acc_tesoreria": acc_tesoreria,
                       "acc_nota": (f"Acciones en circulación: {verificadas['fuente']}." if verificadas else None) or ("Se usan las acciones en circulación (sin las que la empresa o sus subsidiarias "
                                    "tienen en tesorería), según la utilidad por acción que reporta a SMV."
                                    if acc_tesoreria else None) or ("No todas las acciones de la empresa cotizan en la BVL; las que no cotizan "
                                    "se incorporan con los datos del balance de SMV "
                                    f"(factor {factor:.2f})." if factor != 1.0 else None),
                       "precio": precio, "resumen_precio": res_h, "hist": hist, "dividendos": divs,
                       "dps12": r(dps, 6), "ref": ref, "fx": fx, "generado": HOY.isoformat()}

            series = fundamentos.construir(base) if base and base["trimestres"] else None
            if series and ticker_base in arreglo["sin_morosidad"]:
                for x in series["trimestres"] + series["ttm"] + series["anual"]:
                    x["cartera_atrasada"] = None
            if series and series["ttm"] and acc_eq and fila["p"]:    # hacen falta 4 trimestres seguidos
                ib = fundamentos.indicadores_base(series)
                mon_e = series["moneda"]
                t = series["ttm"][-1]
                acc_m = acc_eq / 1e6
                lpa = convertir(div(t["utilidad_ctrl"], acc_m), mon_e, cur, fx)
                vpa = convertir(div(t["patrimonio_ctrl"], acc_m), mon_e, cur, fx)
                mc_e = convertir(mc_pen, "PEN", mon_e, fx)        # market cap en moneda de los EEFF
                ev = (mc_e + t["deuda_neta"]) if mc_e is not None else None
                # EBITDA: propio si SMV desglosa D&A; si no, el de la referencia (misma moneda)
                ebitda = t["ebitda"]
                if ebitda is None and ref and ref.get("ebitda"):
                    if ref.get("moneda_fund") == mon_e:
                        ref["ebitda_eeff"] = ref["ebitda"]
                    elif t["activos"] and ref.get("activos"):
                        # La referencia lo da convertido. Los activos del mismo balance dicen a qué
                        # tipo de cambio; si ese cambio no es creíble (±5%), no se usa.
                        cambio = t["activos"] / ref["activos"]
                        if abs(cambio / convertir(1, ref["moneda_fund"], mon_e, fx) - 1) <= 0.05:
                            ref["ebitda_eeff"] = ref["ebitda"] * cambio
                    ebitda = ref.get("ebitda_eeff")
                fila.update({"cob": "smv", "lpa": r(lpa, 5), "vpa": r(vpa, 5), "ttm": ib["ttm_hasta"],
                             "roe": r(ib["roe"]), "roic": r(ib["roic"]), "m_neto": r(ib["m_neto"]),
                             "m_ebit": r(ib["m_ebit"]), "m_bruto": r(ib["m_bruto"]),
                             "dn_ebitda": r(div(t["deuda_neta"], ebitda)) if ebitda and ebitda > 0 else None,
                             "dn_ebit": r(ib["dn_ebit"]),
                             "liq": r(ib["liq"]), "cagr": r(ib["cagr_ing"]),
                             "ev_ebit": r(div(ev, t["ebit"])) if ev and t["ebit"] and t["ebit"] > 0 else None,
                             "ev_ebitda": r(div(ev, ebitda)) if ev and ebitda and ebitda > 0 else None,
                             # P/Ventas por acción (precio × acciones equivalentes), como P/U y P/VL
                             "psr": r(div(convertir(fila["p"] * acc_m, cur, mon_e, fx), t["ingresos"])),
                             "ing": r(convertir(t["ingresos"], mon_e, "PEN", fx), 1),
                             "util": r(convertir(t["utilidad_ctrl"], mon_e, "PEN", fx), 1)})
                if series["financiera"]:
                    # bancos y aseguradoras: sin deuda financiera, EBITDA ni capital de trabajo
                    fila.update({k: None for k in ("roic", "m_bruto", "dn_ebitda", "dn_ebit", "liq", "ev_ebit", "ev_ebitda")})
                fila.update(multiplos(fila["p"], lpa, vpa, dps, vigente))
                detalle.update({"cobertura": "smv", "fund": series,
                                "verificacion": verificar(fila, ref),
                                "hechos": hechos_de(rpj) if rpj else [],
                                "ticker_base": ticker_base,
                                "pendientes": (estado.get("pendientes") or {}).get(ticker_base, [])})
            elif ref and (ref.get("pl") or ref.get("pvp") or ref.get("roe") is not None):
                p_tv = ref.get("precio") or fila["p"]
                # Capitalización al precio de la BVL: la de TradingView a veces es de otro día o de otra bolsa
                propia = convertir((ref["acciones"] or 0) * fila["p"] / 1e6, cur, "PEN", fx)
                if ref["mc"] and propia and ref["moneda_fund"] == "PEN" and abs(propia / ref["mc"] - 1) <= 0.1:
                    ref["mc"] = propia
                    fila["mc"], detalle["mc_pen"] = r(propia, 1), r(propia, 2)
                    ref["precio_mc"] = fila["p"]
                lpa = div(p_tv, ref["pl"]) if ref.get("pl") else None
                vpa = div(p_tv, ref["pvp"]) if ref.get("pvp") else None
                fila.update({"cob": "ref", "lpa": r(lpa, 5), "vpa": r(vpa, 5),
                             "roe": r(ref.get("roe")), "roic": r(ref.get("roic")),
                             "m_neto": r(ref.get("m_neto")), "m_ebit": r(ref.get("m_ebit")),
                             "m_bruto": r(ref.get("m_bruto")), "dn_ebitda": r(ref.get("dn_ebitda")),
                             "liq": r(ref.get("liq")), "ev_ebitda": r(ref.get("ev_ebitda")),
                             "psr": r(ref.get("psr")),
                             "ing": r(convertir(ref.get("ingresos"), ref["moneda_fund"], "PEN", fx), 1),
                             "util": r(convertir(ref.get("utilidad"), ref["moneda_fund"], "PEN", fx), 1)})
                fila.update(multiplos(fila["p"], lpa, vpa, dps, vigente))
                if fila["mc"] is None and tv.get(nem, {}).get("market_cap_basic"):
                    fila["mc"] = r(tv[nem]["market_cap_basic"] / 1e6, 1)
                detalle["cobertura"] = "ref"
            else:
                fila.update({"cob": "min"})
                fila.update(multiplos(fila["p"], None, None, dps, vigente))
                detalle["cobertura"] = "min"
            detalle["snapshot"] = fila
            salidas.append((fila, detalle))
        return salidas

    filas = []
    with ThreadPoolExecutor(max_workers=4) as pool:
        for i, salidas in enumerate(pool.map(procesar, trabajos), 1):
            for fila, detalle in salidas:
                if not fila["p"]:
                    continue
                filas.append(fila)
                escribir_json(os.path.join(config.WEB_DATA, "accion", f"{fila['t']}.json"), detalle)
            if i % 25 == 0:
                print(f"  {i}/{len(trabajos)} emisores")

    if args.tickers:          # corrida parcial: conservar el resto del mercado
        previo = leer_json(os.path.join(config.WEB_DATA, "mercado.json"), {}) or {}
        nuevos = {f["t"] for f in filas}
        filas += [f for f in previo.get("acciones", []) if f["t"] not in nuevos]
    filas.sort(key=lambda f: -(f.get("mc") or 0))
    escribir_json(os.path.join(config.WEB_DATA, "mercado.json"), {"acciones": filas})
    escribir_calendario({f["t"] for f in filas})
    escribir_meta(filas, fx, estado, cobertura)
    cob = {k: sum(1 for f in filas if f["cob"] == k) for k in ("smv", "ref", "min")}
    print(f"Listo: {len(filas)} acciones → web/data  (SMV {cob['smv']}, referencia {cob['ref']}, solo precio {cob['min']})")


def escribir_calendario(tickers):
    """web/data/dividendos.json: dividendos en efectivo con corte en los últimos 12 meses o futuro."""
    desde = (HOY - datetime.timedelta(days=365)).isoformat()
    out = []
    for t in sorted(tickers):
        d = leer_json(os.path.join(config.WEB_DATA, "accion", f"{t}.json"), {}) or {}
        for x in d.get("dividendos") or []:
            corte = (x.get("corte") or "")[:10]
            if x["tipo"] == "efectivo" and corte > desde:
                out.append({"t": t, "corte": corte, "entrega": (x.get("entrega") or "")[:10],
                            "valor": x["valor"], "moneda": x["moneda"]})
    escribir_json(os.path.join(config.WEB_DATA, "dividendos.json"), out)


def escribir_meta(filas, fx, estado, cobertura):
    try:
        indices = [{"nombre": i.get("name"), "corto": i.get("shortName"), "valor": num(i.get("value")),
                    "var": r(div(num(i.get("variation")), 100)), "fecha": (i.get("date") or "")[:10]}
                   for i in bvl.indices()]
    except RuntimeError:
        indices = (leer_json(os.path.join(config.WEB_DATA, "meta.json"), {}) or {}).get("indices", [])
    escribir_json(os.path.join(config.WEB_DATA, "meta.json"), {
        "generado": datetime.datetime.now().astimezone().isoformat(timespec="seconds"),
        "fx": fx, "indices": indices,
        "n_acciones": len(filas), "n_empresas": len({f["e"] for f in filas}),
        "cobertura": {k: sum(1 for f in filas if f["cob"] == k) for k in ("smv", "ref", "min")},
        "smv": {t: next((f.get("ttm") for f in filas if f["t"] == t), None) for t in cobertura},
        "vigilancia": {"revisado": estado.get("revisado"), "pendientes": estado.get("pendientes") or {},
                       "ultimos": estado.get("ultimos") or []},
    })


def construir_rapido(args):
    """Solo refresca precios en mercado.json (sin tocar fichas ni históricos)."""
    ruta = os.path.join(config.WEB_DATA, "mercado.json")
    mercado = leer_json(ruta)
    if not mercado:
        sys.exit("No existe web/data/mercado.json — corre primero la construcción completa.")
    cots = {c["nemonico"]: c for c in bvl.cotizaciones()}
    meta = leer_json(os.path.join(config.WEB_DATA, "meta.json"), {}) or {}
    fx = bvl.tipo_cambio(cots.values()) or meta.get("fx")
    n = 0
    for f in mercado["acciones"]:
        cot = cots.get(f["t"])
        if not cot:
            continue
        precio = fila_precio(cot)
        if not precio["p"]:
            continue
        f.update({k: precio[k] for k in ("p", "pa", "ch", "f")})
        f.update(multiplos(f["p"], f.get("lpa"), f.get("vpa"), f.get("dps")))
        n += 1
    escribir_json(ruta, mercado)
    escribir_meta(mercado["acciones"], fx, leer_json(config.ESTADO, {}), leer_json(config.COBERTURA, {}))
    print(f"Precios actualizados: {n} acciones")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--rapido", action="store_true", help="solo cotizaciones")
    ap.add_argument("--tickers", nargs="*", help="limitar a estos nemónicos (depuración)")
    ap.add_argument("--sin-tradingview", action="store_true", help="no usar la referencia externa")
    args = ap.parse_args()
    (construir_rapido if args.rapido else construir_completo)(args)


if __name__ == "__main__":
    main()
