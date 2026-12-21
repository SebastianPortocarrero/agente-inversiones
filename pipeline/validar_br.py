"""
Valida el motor de indicadores de Quipu contra Investidor10 usando empresas brasileñas.

    python3 -m pipeline.validar_br                       # empresas por defecto
    python3 -m pipeline.validar_br WEGE3 VALE3 PETR4     # las que se indiquen (deben estar en EMPRESAS)

Idea: Investidor10 no cubre Perú, así que no se puede comparar una empresa peruana
directamente. Pero sí se puede comprobar que NUESTRO cálculo, alimentado solo con datos
primarios, reproduce lo que Investidor10 publica para empresas que sí cubre:

  1. Estados financieros: datos abiertos de la CVM (el regulador brasileño, equivalente
     a la SMV): informes trimestrales (ITR) y anuales (DFP), cuentas estandarizadas.
  2. Precio y dividendos: Yahoo Finance.  Acciones: composición del capital en la CVM.
  3. Con eso se arma el mismo formato que usa una ficha de Quipu y se ejecuta el MISMO
     código del sitio (web/js/indicadores.js) con Node.
  4. Se descarga la página de Investidor10 de cada acción y se compara indicador por indicador.

Salida: tabla por consola y web/data/validacion.json (la muestra la página Validación).
"""
import csv
import datetime
import io
import json
import os
import re
import subprocess
import sys
import time
import unicodedata
import urllib.request
import zipfile

from . import config

CVM = "https://dados.cvm.gov.br/dados/CIA_ABERTA/DOC"
CACHE = os.path.join(config.CACHE_DIR, "cvm")
UA = {"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
                    "(KHTML, like Gecko) Chrome/126.0 Safari/537.36",
      "Accept-Language": "pt-BR,pt;q=0.9"}

# nemónico B3 → (nombre exacto de la compañía en la CVM, clases con cotización propia)
EMPRESAS = {
    "WEGE3": ("WEG S.A.", None),
    "VALE3": ("VALE S.A.", None),
    "PETR4": ("PETROLEO BRASILEIRO S.A. PETROBRAS", {"ON": "PETR3", "PN": "PETR4"}),
    "ABEV3": ("AMBEV S.A.", None),
    "SUZB3": ("SUZANO S.A.", None),
    "RADL3": ("RAIA DROGASIL S.A.", None),
    "EGIE3": ("ENGIE BRASIL ENERGIA S.A.", None),
    "GRND3": ("GRENDENE S.A.", None),
}
POR_DEFECTO = list(EMPRESAS)

# indicador de Quipu → (nombre en Investidor10, si Investidor10 lo publica en porcentaje)
EQUIVALENCIAS = [
    ("pl", "P/L", False), ("pvp", "P/VP", False), ("psr", "P/Receita (PSR)", False),
    ("ev_ebitda", "EV/Ebitda", False), ("ev_ebit", "EV/Ebit", False), ("p_ebit", "P/Ebit", False),
    ("p_activos", "P/Ativo", False), ("p_ebitda", "P/Ebitda", False), ("p_capgiro", "P/Cap.Giro", False),
    ("p_acn", "P/Ativo Circ. Liq.", False), ("lpa", "LPA", False), ("vpa", "VPA", False),
    ("dy", "Dividend Yield", True), ("payout", "Payout", True),
    ("m_bruto", "Margem Bruta", True), ("m_ebitda", "Margem Ebtida", True), ("m_ebit", "Margem Ebit", True),
    ("m_neto", "Margem Líquida", True), ("rot_activos", "Giro Ativos", False),
    ("roe", "ROE", True), ("roa", "ROA", True), ("roic", "ROIC", True), ("roce", "ROCE", True),
    ("liq", "Liquidez Corrente", False), ("dn_ebitda", "Dívida Líquida / Ebitda", False),
    ("dn_ebit", "Dívida Líquida / Ebit", False), ("db_pat", "Dívida Bruta / Patrimônio", False),
    ("pat_act", "Patrimônio / Ativos", False), ("pas_act", "Passivos / Ativos", False),
    ("cagr_ing", "CAGR Receitas 5 anos", True), ("cagr_util", "CAGR Lucros 5 anos", True),
]


def bajar(url, destino, max_horas=24):
    os.makedirs(os.path.dirname(destino), exist_ok=True)
    if os.path.exists(destino) and time.time() - os.path.getmtime(destino) < max_horas * 3600:
        return destino
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=300) as r, open(destino + ".tmp", "wb") as f:
        while True:
            bloque = r.read(1 << 20)
            if not bloque:
                break
            f.write(bloque)
    os.replace(destino + ".tmp", destino)
    return destino


def zip_cvm(tipo, anio):
    nombre = f"{tipo.lower()}_cia_aberta_{anio}.zip"
    # los años ya cerrados no cambian: se guardan una semana
    return bajar(f"{CVM}/{tipo}/DADOS/{nombre}", os.path.join(CACHE, nombre),
                 max_horas=24 if anio >= datetime.date.today().year - 1 else 24 * 7)


def leer_cuentas(ruta_zip, tipo, anio, companias):
    """{compañía: {estado: [filas]}} solo de las compañías pedidas, última versión de cada entrega."""
    out = {c: {} for c in companias}
    with zipfile.ZipFile(ruta_zip) as z:
        for estado in ("BPA", "BPP", "DRE", "DFC_MI", "DFC_MD"):
            nombre = f"{tipo.lower()}_cia_aberta_{estado}_con_{anio}.csv"
            if nombre not in z.namelist():
                continue
            with z.open(nombre) as f:
                for r in csv.DictReader(io.TextIOWrapper(f, encoding="latin-1"), delimiter=";"):
                    if r["DENOM_CIA"] in out:
                        out[r["DENOM_CIA"]].setdefault(estado, []).append(r)
        capital = f"{tipo.lower()}_cia_aberta_composicao_capital_{anio}.csv"
        if capital in z.namelist():
            with z.open(capital) as f:
                for r in csv.DictReader(io.TextIOWrapper(f, encoding="latin-1"), delimiter=";"):
                    if r["DENOM_CIA"] in out:
                        out[r["DENOM_CIA"]].setdefault("capital", []).append(r)
    for c in out:   # quedarse con la versión más reciente de cada fecha de referencia
        for estado, filas in out[c].items():
            ultima = {}
            for r in filas:
                ultima[r["DT_REFER"]] = max(ultima.get(r["DT_REFER"], 0), int(r["VERSAO"]))
            out[c][estado] = [r for r in filas if int(r["VERSAO"]) == ultima[r["DT_REFER"]]]
    return out


def _norm(s):
    return unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()


class Estados:
    """Acceso por código de cuenta a una entrega (fecha de referencia + ejercicio)."""

    def __init__(self, filas, refer, orden="ÚLTIMO", inicio=None):
        self.filas = [r for r in filas if r["DT_REFER"] == refer and r["ORDEM_EXERC"] == orden
                      and (inicio is None or r.get("DT_INI_EXERC") in (None, "", inicio))]

    def v(self, codigo):
        for r in self.filas:
            if r["CD_CONTA"] == codigo:
                escala = 1000.0 if r["ESCALA_MOEDA"].upper().startswith("MIL") else 1e6
                return float(r["VL_CONTA"]) / escala      # a millones
        return 0.0

    def buscar(self, prefijo, patron):
        """Suma de las cuentas hoja bajo `prefijo` cuya descripción cumple el patrón."""
        total, hallado = 0.0, False
        codigos = {r["CD_CONTA"] for r in self.filas}
        for r in self.filas:
            c = r["CD_CONTA"]
            if c.startswith(prefijo) and re.search(patron, _norm(r["DS_CONTA"])) \
                    and not any(o != c and o.startswith(c + ".") for o in codigos):
                escala = 1000.0 if r["ESCALA_MOEDA"].upper().startswith("MIL") else 1e6
                total += float(r["VL_CONTA"]) / escala
                hallado = True
        return total if hallado else None


def flujos(E):
    """Cuentas de resultado y de flujo de un periodo (E combina DRE y DFC)."""
    dya = E["dfc"].buscar("6.01", r"deprecia|amortiza|exaust") if E["dfc"] else None
    capex = E["dfc"].buscar("6.02", r"imobiliz|intang") if E["dfc"] else None
    d = E["dre"]
    return {
        "ingresos": d.v("3.01"), "costo": -d.v("3.02"), "bruta": d.v("3.03"), "ebit": d.v("3.05"),
        "gas_fin": -d.v("3.06.02"), "ing_fin": d.v("3.06.01"), "uai": d.v("3.07"), "impuesto": d.v("3.08"),
        "utilidad": d.v("3.11"), "utilidad_ctrl": d.v("3.11.01") or d.v("3.11"),
        "fco": E["dfc"].v("6.01") if E["dfc"] else None,
        "capex": -capex if capex is not None else None, "dya": dya,
    }


def combinar(anual, acum, acum_previo):
    """12 meses = año fiscal anterior + acumulado del año − acumulado del año pasado."""
    out = {}
    for k in anual:
        vals = (anual[k], acum[k], acum_previo[k])
        out[k] = None if any(v is None for v in vals) else vals[0] + vals[1] - vals[2]
    return out


def precio(ticker):
    """Último cierre en B3. Fuente: scanner de TradingView; Yahoo Finance como respaldo."""
    try:
        cuerpo = json.dumps({"symbols": {"tickers": [f"BMFBOVESPA:{ticker}"]}, "columns": ["close"]}).encode()
        req = urllib.request.Request("https://scanner.tradingview.com/brazil/scan", data=cuerpo,
                                     headers={**UA, "Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=40) as r:
            d = json.loads(r.read().decode())
        return {"precio": d["data"][0]["d"][0], "fuente": "TradingView", "fecha": datetime.date.today().isoformat()}
    except Exception:
        url = f"https://query1.finance.yahoo.com/v8/finance/chart/{ticker}.SA?range=5d&interval=1d"
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=40) as r:
            m = json.loads(r.read().decode())["chart"]["result"][0]["meta"]
        return {"precio": m["regularMarketPrice"], "fuente": "Yahoo Finance",
                "fecha": datetime.date.fromtimestamp(m["regularMarketTime"]).isoformat()}


def _b3(servicio, parametros):
    import base64
    b = base64.b64encode(json.dumps(parametros).encode()).decode()
    url = f"https://sistemaswebb3-listados.b3.com.br/listedCompaniesProxy/CompanyCall/{servicio}/{b}"
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=40) as r:
        return json.loads(r.read().decode())


def _num_br(txt):
    return float(str(txt).replace(".", "").replace(",", "."))


def suplemento_b3(ticker):
    """Datos oficiales de la bolsa brasileña (B3) para el emisor: acciones por clase y
    proventos en efectivo (dividendos y JCP). El dividendo de 12 meses suma los que
    tienen "data com" (último día con derecho) en los últimos 365 días: la misma regla
    que Quipu aplica en Perú con la fecha de corte de la BVL."""
    d = _b3("GetListedSupplementCompany", {"issuingCompany": ticker[:4], "language": "pt-br"})
    x = d[0] if isinstance(d, list) else d
    clase_isin = {"3": "ACNOR", "4": "ACNPR"}.get(ticker[4:], "ACNOR")
    hoy = datetime.date.today()
    total, n = 0.0, 0
    for c in x.get("cashDividends") or []:
        if clase_isin not in (c.get("assetIssued") or ""):
            continue
        try:
            dia, mes, anio = (int(v) for v in c["lastDatePrior"].split("/"))
            dias = (hoy - datetime.date(anio, mes, dia)).days
        except Exception:
            continue
        if 0 <= dias <= 365:
            total += _num_br(c["rate"])
            n += 1
    return {"dps12": round(total, 6), "n_div": n,
            "acciones": _num_br(x["totalNumberShares"]) if x.get("totalNumberShares") else None,
            "ON": _num_br(x.get("numberCommonShares") or 0), "PN": _num_br(x.get("numberPreferredShares") or 0)}


def investidor10(ticker):
    url = f"https://investidor10.com.br/acoes/{ticker.lower()}/"
    copia = os.path.join(config.CACHE_DIR, "investidor10", f"{ticker}.html")
    if os.path.exists(copia) and time.time() - os.path.getmtime(copia) < 6 * 3600:
        s = open(copia, encoding="utf-8").read()      # una consulta por acción cada 6 horas como mucho
    else:
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
            s = r.read().decode("utf-8", "ignore")
        os.makedirs(os.path.dirname(copia), exist_ok=True)
        with open(copia, "w", encoding="utf-8") as f:
            f.write(s)
        time.sleep(1.5)
    ind = {}
    for nombre, valor in re.findall(r'data-indicator="([^"]+)"\s+data-current-value="([^"]*)"', s):
        try:
            ind.setdefault(nombre, float(valor))
        except ValueError:
            pass
    m = re.search(r'class="_card cotacao".*?<span class="value">\s*R\$\s*([\d.,]+)', s, re.S)
    precio = float(m.group(1).replace(".", "").replace(",", ".")) if m else None
    return {"indicadores": ind, "precio": precio, "url": url}


def armar_ficha(ticker, cia, itr, dfp, anuales, anio, clases=None, itr_previo=None):
    """Arma, con datos de la CVM, el mismo objeto que usa una ficha de Quipu."""
    refs = sorted({r["DT_REFER"] for r in itr.get("BPA", [])})
    if not refs:
        raise RuntimeError("sin informes trimestrales en la CVM para este año")
    refer = refs[-1]
    dfc_itr = itr.get("DFC_MI") or itr.get("DFC_MD") or []
    dfc_dfp = dfp.get("DFC_MI") or dfp.get("DFC_MD") or []
    acum = flujos({"dre": Estados(itr["DRE"], refer, "ÚLTIMO", f"{anio}-01-01"),
                   "dfc": Estados(dfc_itr, refer, "ÚLTIMO", f"{anio}-01-01") if dfc_itr else None})
    # Acumulado del año pasado al mismo corte. Se prefiere el informe ORIGINAL de ese
    # trimestre: así el 4.º trimestre (año − acumulado) queda en la misma clasificación
    # contable que el informe anual, aunque después la empresa haya reexpresado cifras.
    # Es equivalente a sumar 4 trimestres tal como cada uno fue publicado (método de Quipu).
    refer_prev = f"{anio - 1}{refer[4:]}"
    dre_prev = (itr_previo or {}).get("DRE", [])
    if Estados(dre_prev, refer_prev, "ÚLTIMO", f"{anio - 1}-01-01").filas:
        dfc_prev = itr_previo.get("DFC_MI") or itr_previo.get("DFC_MD") or []
        previo = flujos({"dre": Estados(dre_prev, refer_prev, "ÚLTIMO", f"{anio - 1}-01-01"),
                         "dfc": Estados(dfc_prev, refer_prev, "ÚLTIMO", f"{anio - 1}-01-01") if dfc_prev else None})
    else:
        previo = flujos({"dre": Estados(itr["DRE"], refer, "PENÚLTIMO", f"{anio - 1}-01-01"),
                         "dfc": Estados(dfc_itr, refer, "PENÚLTIMO", f"{anio - 1}-01-01") if dfc_itr else None})
    cierre = f"{anio - 1}-12-31"
    anual = flujos({"dre": Estados(dfp["DRE"], cierre), "dfc": Estados(dfc_dfp, cierre) if dfc_dfp else None})
    t = combinar(anual, acum, previo)

    A, P = Estados(itr["BPA"], refer), Estados(itr["BPP"], refer)
    patrimonio = P.v("2.03")
    minoritarios = P.v("2.03.09")
    deuda = P.v("2.01.04") + P.v("2.02.01")
    caja = A.v("1.01.01") + A.v("1.01.02")
    tri = (int(refer[5:7]) + 2) // 3
    t.update({
        "label": f"{tri}T{anio}", "orden": anio * 4 + tri - 1,
        "activos": A.v("1"), "act_corr": A.v("1.01"), "caja": caja, "inventarios": A.v("1.01.04"),
        "pasivos": A.v("1") - patrimonio, "pas_corr": P.v("2.01"),
        "patrimonio": patrimonio, "patrimonio_ctrl": patrimonio - minoritarios, "minoritarios": minoritarios,
        "deuda": deuda, "deuda_cp": P.v("2.01.04"), "deuda_neta": deuda - caja,
        "fcl": (t["fco"] - t["capex"]) if t.get("fco") is not None and t.get("capex") is not None else None,
        "ebitda": (t["ebit"] + t["dya"]) if t.get("dya") is not None else None,
    })

    capital = [r for r in itr.get("capital", []) if r["DT_REFER"] == refer] or itr.get("capital", [])
    cap = capital[-1] if capital else {}
    acciones = float(cap.get("QT_ACAO_TOTAL_CAP_INTEGR") or 0) or None
    por_clase = {"ON": float(cap.get("QT_ACAO_ORDIN_CAP_INTEGR") or 0), "PN": float(cap.get("QT_ACAO_PREF_CAP_INTEGR") or 0)}
    tesoreria = float(cap.get("QT_ACAO_TOTAL_TESOURO") or 0)

    px = precio(ticker)
    notas = []
    try:
        b3 = suplemento_b3(ticker)
    except Exception:
        b3 = None
    if b3 and b3["acciones"]:
        acciones, por_clase = b3["acciones"], {"ON": b3["ON"], "PN": b3["PN"]}
        fuente_acciones = "B3"
    else:
        fuente_acciones = "CVM"
        # Algunas compañías declaran su capital a la CVM en MILES de acciones y el archivo no
        # lo indica. Se detecta porque precio × acciones quedaría en menos del 2% del patrimonio.
        if acciones and px["precio"] * acciones / 1e6 < 0.02 * t["patrimonio_ctrl"]:
            acciones, tesoreria = acciones * 1000, tesoreria * 1000
            por_clase = {k: v * 1000 for k, v in por_clase.items()}
            notas.append("La CVM publica el capital de esta empresa en miles de acciones (se multiplicó por 1000).")
    # Valor de mercado de la empresa: cada clase a su propio precio (como en Quipu para Perú)
    mc = px["precio"] * acciones / 1e6 if acciones else None
    if clases and acciones:
        mc = sum(precio(tk)["precio"] * por_clase[c] for c, tk in clases.items()) / 1e6
        notas.append("Dos clases de acciones: el valor de la empresa suma cada clase a su propio precio.")
    div = b3
    return {
        "ticker": ticker, "empresa": cia, "nombre": cia, "moneda": "BRL", "cobertura": "smv", "fx": None,
        "acc_eq": acciones, "acciones_tesoreria": tesoreria, "mc_pen": mc, "mc_moneda": "BRL",
        "dps12": div["dps12"] if div else None, "n_div": div["n_div"] if div else 0,
        "snapshot": {"p": px["precio"]}, "precio_fecha": px["fecha"], "precio_fuente": px["fuente"],
        "clases": [], "hist": None, "ref": None, "notas": notas, "fuente_acciones": fuente_acciones,
        "fund": {"moneda": "BRL", "tipo_eeff": "Consolidada", "financiera": False,
                 "trimestres": [t], "ttm": [t], "anual": anuales},
        "balance_al": refer,
    }


def serie_anual(cia, dfps, desde):
    """Ingresos y utilidad por año fiscal (para los CAGR). Se prefiere la cifra del informe
    del propio año (la originalmente publicada) antes que la reexpresada como comparativo."""
    por_anio = {}
    for orden in ("ÚLTIMO", "PENÚLTIMO"):
        for anio_archivo, datos in dfps.items():
            anio = anio_archivo if orden == "ÚLTIMO" else anio_archivo - 1
            e = Estados(datos.get(cia, {}).get("DRE", []), f"{anio_archivo}-12-31", orden)
            if e.filas and anio >= desde and anio not in por_anio:
                por_anio[anio] = {"anio": anio, "label": str(anio), "ingresos": e.v("3.01"),
                                  "utilidad": e.v("3.11"), "utilidad_ctrl": e.v("3.11.01") or e.v("3.11")}
    return [por_anio[a] for a in sorted(por_anio)]


# Indicadores en los que Quipu usa A PROPÓSITO otra definición que Investidor10 (se
# muestran en la comparación, pero no cuentan como acierto ni como error).
DEFINICION_PROPIA = {
    "p_acn": ("Investidor10 resta al activo corriente el «passivo total» de la cuenta 2 del balance, que "
              "incluye el patrimonio; Quipu resta solo los pasivos, que es el criterio original de Graham."),
}


def comparar(propios, ref):
    filas = []
    for clave, nombre, es_pct in EQUIVALENCIAS:
        nuestro = propios.get(clave)
        suyo = ref.get(nombre)
        if suyo is not None and es_pct:
            suyo = suyo / 100
        fila = {"clave": clave, "nombre_i10": nombre, "quipu": nuestro, "i10": suyo, "pct": es_pct}
        if nuestro is None or suyo is None:
            fila["estado"] = "nd"
        else:
            # Investidor10 redondea a 2 decimales: se tolera medio centésimo además del 2%
            holgura = 0.00006 if es_pct else 0.006
            dif = abs(nuestro - suyo)
            rel = dif / abs(suyo) if suyo else (0 if dif <= holgura else 1)
            fila["dif"] = round(rel, 4)
            fila["estado"] = "ok" if (rel <= 0.02 or dif <= holgura) else ("cerca" if rel <= 0.06 else "difiere")
            if clave in DEFINICION_PROPIA and fila["estado"] != "ok":
                fila["estado"] = "def"
        filas.append(fila)
    return filas


def main():
    tickers = [t.upper() for t in sys.argv[1:]] or POR_DEFECTO
    desconocidos = [t for t in tickers if t not in EMPRESAS]
    if desconocidos:
        sys.exit(f"No están en la lista EMPRESAS de validar_br.py: {desconocidos}")
    hoy = datetime.date.today()
    anio = hoy.year
    companias = {EMPRESAS[t][0] for t in tickers}

    print("CVM: descargando informes (ITR del año, DFP de años anteriores)…")
    itr = leer_cuentas(zip_cvm("ITR", anio), "ITR", anio, companias)
    if not any(itr[c].get("BPA") for c in companias):      # enero-abril: aún no hay ITR del año
        anio -= 1
        itr = leer_cuentas(zip_cvm("ITR", anio), "ITR", anio, companias)
    itr_previo = leer_cuentas(zip_cvm("ITR", anio - 1), "ITR", anio - 1, companias)
    # años fiscales para el crecimiento a 5 años: el último cerrado y el de 5 años antes
    dfps = {a: leer_cuentas(zip_cvm("DFP", a), "DFP", a, companias) for a in (anio - 1, anio - 3, anio - 6)}

    fichas, resultado = [], []
    for t in tickers:
        cia, clases = EMPRESAS[t]
        try:
            ficha = armar_ficha(t, cia, itr[cia], dfps[anio - 1][cia], serie_anual(cia, dfps, anio - 6), anio,
                                clases, itr_previo[cia])
        except Exception as e:
            print(f"  ✗ {t}: {e}")
            continue
        fichas.append(ficha)

    # Mismo código que usa el sitio: web/js/indicadores.js, ejecutado con Node
    motor = os.path.join(os.path.dirname(os.path.abspath(__file__)), "validar_motor.mjs")
    r = subprocess.run(["node", motor], input=json.dumps(fichas), capture_output=True, text=True)
    if r.returncode != 0:
        sys.exit(f"El motor de indicadores falló:\n{r.stderr}")
    calculados = json.loads(r.stdout)

    for ficha in fichas:
        t = ficha["ticker"]
        try:
            ref = investidor10(t)
        except Exception as e:
            print(f"  ✗ {t}: no se pudo leer Investidor10 ({e})")
            continue
        filas = comparar(calculados[t], ref["indicadores"])
        n = {k: sum(1 for f in filas if f["estado"] == k) for k in ("ok", "cerca", "difiere", "nd", "def")}
        tt = ficha["fund"]["ttm"][-1]
        resultado.append({
            "ticker": t, "empresa": ficha["empresa"], "url_i10": ref["url"],
            "precio_quipu": ficha["snapshot"]["p"], "precio_fecha": ficha["precio_fecha"],
            "precio_fuente": ficha["precio_fuente"], "precio_i10": ref["precio"],
            "periodo": tt["label"], "resumen": n, "filas": filas, "notas": ficha["notas"],
            "fuente_acciones": ficha["fuente_acciones"],
            "datos": {"acciones": ficha["acc_eq"], "tesoreria": ficha["acciones_tesoreria"],
                      "ingresos": tt["ingresos"], "utilidad": tt["utilidad_ctrl"], "ebit": tt["ebit"],
                      "ebitda": tt["ebitda"], "patrimonio": tt["patrimonio_ctrl"], "deuda_neta": tt["deuda_neta"]},
        })
        print(f"\n{t} — {ficha['empresa']} · 12 meses a {tt['label']} · precio {ficha['snapshot']['p']} "
              f"(Investidor10: {ref['precio']})")
        print(f"  {'Indicador':28s} {'Quipu':>10s} {'Investidor10':>13s} {'dif':>7s}")
        for f in filas:
            fmt = (lambda v: "N/D" if v is None else (f"{v * 100:.2f}%" if f["pct"] else f"{v:.2f}"))
            marca = {"ok": "✓", "cerca": "≈", "difiere": "✕", "nd": "·", "def": "≠ definición propia"}[f["estado"]]
            print(f"  {f['nombre_i10']:28s} {fmt(f['quipu']):>10s} {fmt(f['i10']):>13s} "
                  f"{(str(round(f['dif'] * 100, 1)) + '%') if 'dif' in f else '':>7s} {marca}")
        print(f"  → coinciden {n['ok']} · cercanos {n['cerca']} · difieren {n['difiere']} · sin dato {n['nd']}")

    tot = {k: sum(r["resumen"][k] for r in resultado) for k in ("ok", "cerca", "difiere", "nd", "def")}
    comparables = tot["ok"] + tot["cerca"] + tot["difiere"]
    salida = {"generado": datetime.datetime.now().astimezone().isoformat(timespec="seconds"),
              "total": tot, "comparables": comparables, "empresas": resultado,
              "tolerancias": {"ok": 0.02, "cerca": 0.06}, "definicion_propia": DEFINICION_PROPIA}
    os.makedirs(config.WEB_DATA, exist_ok=True)
    with open(os.path.join(config.WEB_DATA, "validacion.json"), "w", encoding="utf-8") as f:
        json.dump(salida, f, ensure_ascii=False, separators=(",", ":"))
    if comparables:
        print(f"\nTOTAL: {tot['ok']}/{comparables} indicadores coinciden ({tot['ok'] / comparables:.0%}), "
              f"{tot['cerca']} cercanos, {tot['difiere']} difieren → web/data/validacion.json")


if __name__ == "__main__":
    main()
