#!/usr/bin/env python3
"""
CLI analítico de Quipu (BVL / SMV) para consumo desde OpenClaw o terminal.

Lee los JSON generados en web/data/ (sin dependencias externas) y produce salidas
compactas y determinísticas para que el asistente converse con números exactos.

Ejemplos:
  python3 bot/quipu_cli.py actualizar
  python3 bot/quipu_cli.py resumen
  python3 bot/quipu_cli.py oportunidades --estrategia mix
  python3 bot/quipu_cli.py empresa FERREYC1
  python3 bot/quipu_cli.py empresa "cerro verde"
  python3 bot/quipu_cli.py comparar BAP IFS BBVAC1
  python3 bot/quipu_cli.py buscar mineras
  python3 bot/quipu_cli.py glosario roic
"""
import argparse
import concurrent.futures
import datetime
import json
import os
import statistics
import subprocess
import sys
import unicodedata
import urllib.error
import urllib.request

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(RAIZ, "web", "data")
ACCION_DIR = os.path.join(DATA_DIR, "accion")
REMOTE_BASE_DEFAULT = "https://sebastianportocarrero.github.io/agente-inversiones/data"
USAR_REMOTO = False
REMOTE_BASE = REMOTE_BASE_DEFAULT
_CACHE_REMOTO = {}

SECTORES_CICLICOS = {"Mineras", "Agrario"}

GLOSARIO = {
    "p/u": (
        "P/U (Precio / Utilidad por acción, o PER): cuántos años de utilidades actuales "
        "estás pagando por la empresa. En Perú, empresas maduras suelen cotizar entre 7x y 14x. "
        "Cuidado: en mineras cíclicas un P/U de 3x-5x puede ocurrir en el PICO de ganancias (trampa de valor)."
    ),
    "p/vl": (
        "P/VL (Precio / Valor en Libros o P/B): relación entre el precio de mercado y el patrimonio "
        "contable por acción. Menor a 1x significa comprar por debajo del valor contable, pero solo es "
        "oportunidad si la empresa genera rentabilidad decente (ROE) y no destruye capital."
    ),
    "roe": (
        "ROE (Return on Equity): utilidad neta dividida entre patrimonio. Mide cuánto rinde el dinero "
        "de los accionistas. En Perú conviene compararlo contra la tasa libre de riesgo (bonos soberanos ~6-7%); "
        "un ROE sostenido > 15% suele señalar un negocio rentable. Ojo: mucha deuda infla artificialmente el ROE."
    ),
    "roic": (
        "ROIC (Return on Invested Capital): retorno operativo sobre todo el capital invertido (patrimonio + deuda). "
        "Es superior al ROE para empresas no financieras porque no se distorsiona con deuda. "
        "Teoría económica: una empresa crea valor económico solo cuando ROIC > WACC (costo de capital)."
    ),
    "wacc": (
        "WACC (Costo Promedio Ponderado de Capital): es la tasa mínima de retorno que exige el mercado "
        "(accionistas + acreedores) por prestar capital a una empresa dado su riesgo país y sector. "
        "En Perú suele rondar 9%-13% en soles según el riesgo. Si ROIC > WACC, crecer crea riqueza; si no, la destruye."
    ),
    "dy": (
        "Dividend Yield (DY): dividendos pagados en los últimos 12 meses divididos entre el precio actual. "
        "Un DY de 8% parece atractivo frente a depósitos a plazo, pero siempre revisa el Payout y el Flujo de Caja Libre "
        "para confirmar que el dividendo es sostenible y no un pago extraordinario irrepetible."
    ),
    "payout": (
        "Payout Ratio: porcentaje de la utilidad (o del flujo de caja libre) que la empresa reparte en dividendos. "
        "Entre 30% y 75% suele ser saludable. Arriba de 100% implica que repartió más de lo que ganó en el periodo "
        "(usando caja acumulada o deuda) y puede recortarse."
    ),
    "fcl": (
        "FCL (Flujo de Caja Libre = Flujo de Caja Operativo - CAPEX): efectivo real que sobra después de operar "
        "y mantener/expandir los activos fijos. La utilidad contable es una opinión; el FCL es el efectivo real "
        "con el que se pagan dividendos, se reduce deuda o se reinvierte."
    ),
    "ev/ebitda": (
        "EV/EBITDA (Valor Empresa / EBITDA): múltiplo que incluye la deuda neta en el precio (EV = Market Cap + Deuda Neta). "
        "Sirve para comparar empresas con distintos niveles de endeudamiento. NO aplica a bancos ni aseguradoras."
    ),
    "deuda": (
        "Deuda Neta / EBITDA: cuántos años de flujo operativo bruto necesitaría la empresa para pagar su deuda neta "
        "(deuda financiera menos caja). < 1.5x es conservador, 1.5x-3x manejable, > 3.5x requiere vigilar vencimientos y tasas."
    ),
    "liquidez": (
        "Liquidez bursátil en la BVL (liqd): monto promedio negociado por día en soles. En Lima muchas acciones "
        "casi no se negocian; comprar una acción ilíquida te expone a spreads altos (diferencia entre compra y venta) "
        "y dificultad para salir cuando quieras vender. Como regla práctica, prioriza >= S/ 50,000-100,000 diarios."
    ),
    "value trap": (
        "Trampa de valor (Value Trap): acción que 'parece barata' (P/U o P/VL muy bajos) pero el negocio está "
        "en declive estructural, tiene problemas de gobierno corporativo o está en el pico de un ciclo de commodities. "
        "Se evita mirando tendencia de ingresos/márgenes de 5 años, ROIC, deuda y flujo de caja libre."
    ),
    "moat": (
        "Ventaja competitiva sostenible (Moat): barrera económica que protege los retornos de una empresa frente "
        "a competidores (escala logística, red de distribución, marcas líderes, concesiones/regulación, costos mineros bajos). "
        "En los números se refleja como ROIC y márgenes altos y estables durante varios años."
    ),
    "bcrp": (
        "Tasa de referencia del BCRP: precio base del dinero en soles. Cuando sube, encarece créditos y deuda corporativa "
        "(presiona márgenes de empresas endeudadas y hace más atractivos los depósitos frente a acciones). Cuando baja, "
        "abarata financiamiento, estimula inversión/consumo y suele favorecer valuaciones bursátiles."
    ),
    "tipo de cambio": (
        "Tipo de cambio PEN/USD: clave en la BVL. Exportadoras y mineras ganan en USD (un dólar fuerte les mejora "
        "márgenes si sus costos locales están en soles), mientras empresas con ingresos en soles y deuda/insumos en dólares "
        "sufren presión cambiaria. En Quipu siempre revisa la moneda de cotización vs la moneda de los EEFF."
    ),
    "commodities": (
        "Ciclo de commodities (cobre, oro, plata, zinc, estaño): Perú es una economía altamente ligada a metales. "
        "Los precios de los metales son procíclicos y afectan directamente a mineras (Minsur, Cerro Verde, Buenaventura, "
        "Nexa, Volcan) e indirectamente a proveedores de maquinaria (Ferreycorp), bancos y recaudación fiscal."
    ),
    "morosidad": (
        "Morosidad bancaria (Cartera Atrasada / Cartera Bruta): porcentaje de préstamos con retraso de pago. "
        "En bancos y financieras es crucial seguirlo junto con las provisiones: si la economía peruana se desacelera, "
        "sube la morosidad, aumentan las provisiones y cae la utilidad aunque los ingresos por intereses crezcan."
    ),
    "fecha de corte": (
        "Fecha de corte (ex-dividendo): primer día en que la acción cotiza SIN derecho a cobrar el dividendo anunciado. "
        "Para recibir el dividendo debes comprar (o mantener) la acción ANTES de la fecha de corte. Ese día el precio "
        "suele ajustarse teóricamente a la baja por un monto parecido al dividendo."
    ),
}


def norm(texto):
    if not texto:
        return ""
    s = unicodedata.normalize("NFKD", str(texto))
    s = "".join(c for c in s if not unicodedata.combining(c))
    return s.lower().strip()


def leer_json(ruta, defecto=None):
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return defecto


def fmt_num(v, dec=2, sufijo=""):
    if v is None:
        return "N/D"
    return f"{v:,.{dec}f}{sufijo}"


def fmt_pct(v, dec=1, signo=False):
    if v is None:
        return "N/D"
    fmt = f"{{:{'+' if signo else ''}.{dec}f}}%"
    return fmt.format(v * 100)


def fmt_moneda(v, cur="PEN", dec=2):
    if v is None:
        return "N/D"
    simbolo = "US$" if cur == "USD" else "S/"
    return f"{simbolo} {v:,.{dec}f}"


def fmt_soles_corto(v):
    if v is None:
        return "N/D"
    av = abs(v)
    if av >= 1_000_000:
        return f"S/ {v / 1_000_000:.2f}M"
    if av >= 1_000:
        return f"S/ {v / 1_000:.0f}k"
    return f"S/ {v:.0f}"


def nivel_liquidez(liqd):
    if not liqd or liqd < 20_000:
        return "Iliquida"
    if liqd < 100_000:
        return "Baja-Media"
    if liqd < 500_000:
        return "Media"
    return "Alta"


def leer_json_remoto(rel_path, defecto=None):
    if rel_path in _CACHE_REMOTO:
        return _CACHE_REMOTO[rel_path]
    url = f"{REMOTE_BASE.rstrip('/')}/{rel_path.lstrip('/')}"
    req = urllib.request.Request(url, headers={"User-Agent": "quipu-cli/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            _CACHE_REMOTO[rel_path] = data
            return data
    except (urllib.error.URLError, ValueError, TimeoutError):
        return defecto


def leer_dato(rel_path, defecto=None):
    if USAR_REMOTO or not os.path.exists(os.path.join(DATA_DIR, "meta.json")):
        return leer_json_remoto(rel_path, defecto)
    return leer_json(os.path.join(DATA_DIR, rel_path), defecto)


def cargar_mercado():
    meta = leer_dato("meta.json", {})
    mercado = leer_dato("mercado.json", {})
    acciones = mercado.get("acciones", [])
    return meta, acciones


def cargar_ficha(ticker):
    return leer_dato(f"accion/{ticker}.json")


def precargar_fichas(tickers):
    """Descarga en paralelo cuando se consulta en modo remoto."""
    if not (USAR_REMOTO or not os.path.exists(os.path.join(DATA_DIR, "meta.json"))):
        return
    pend = [t for t in tickers if f"accion/{t}.json" not in _CACHE_REMOTO]
    if not pend:
        return
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as ex:
        list(ex.map(lambda t: leer_json_remoto(f"accion/{t}.json"), pend))


def resolver_tickers(consultas, acciones):
    por_ticker = {a["t"].upper(): a for a in acciones}
    resultados = []
    for q in consultas:
        qu = q.strip().upper()
        if qu in por_ticker:
            resultados.append((por_ticker[qu], []))
            continue
        qn = norm(q)
        exactos_nombre = [a for a in acciones if norm(a.get("n")) == qn or norm(a.get("e")) == qn]
        if exactos_nombre:
            exactos_nombre.sort(key=lambda a: (a.get("cob") == "smv", a.get("liqd") or 0), reverse=True)
            resultados.append((exactos_nombre[0], exactos_nombre[1:5]))
            continue
        candidatos = [
            a for a in acciones
            if qn in norm(a.get("t")) or qn in norm(a.get("n")) or qn in norm(a.get("e"))
        ]
        candidatos.sort(key=lambda a: (a.get("cob") == "smv", a.get("liqd") or 0), reverse=True)
        if candidatos:
            resultados.append((candidatos[0], candidatos[1:5]))
        else:
            resultados.append((None, []))
    return resultados


def medianas_sector(acciones, sector, min_liq=20_000):
    pares = [
        a for a in acciones
        if a.get("sec") == sector and a.get("cob") == "smv" and (a.get("liqd") or 0) >= min_liq
    ]
    if len(pares) < 3:
        pares = [a for a in acciones if a.get("sec") == sector and a.get("cob") == "smv"]
    med = {"n": len(pares)}
    for campo in ("pl", "pvp", "dy", "roe", "roic", "m_neto", "m_ebit", "dn_ebitda", "ev_ebitda"):
        vals = [a[campo] for a in pares if a.get(campo) is not None]
        if campo in ("pl", "pvp", "ev_ebitda"):
            vals = [v for v in vals if v > 0]
        med[campo] = statistics.median(vals) if vals else None
    return med


def deduplicar_empresas(acciones):
    """Mantiene una sola clase por empresa (la más líquida)."""
    mejores = {}
    for a in acciones:
        clave = norm(a.get("e") or a.get("n") or a["t"])
        actual = mejores.get(clave)
        if actual is None or (a.get("liqd") or 0) > (actual.get("liqd") or 0):
            mejores[clave] = a
    return list(mejores.values())


def info_ttm_y_banderas(a, ficha):
    banderas = []
    fcl_ttm = None
    payout_util = None
    payout_fcl = None
    moneda_eeff = a.get("cur")
    financiera = False
    tipo_fin = None

    if ficha:
        fund = ficha.get("fund") or {}
        moneda_eeff = fund.get("moneda") or moneda_eeff
        financiera = bool(fund.get("financiera"))
        tipo_fin = fund.get("tipo_financiera")
        ttm_lista = fund.get("ttm") or []
        if ttm_lista:
            ult = ttm_lista[-1]
            fcl_ttm = ult.get("fcl")
            div_pag = ult.get("div_pagados")
            util = ult.get("utilidad_ctrl") or ult.get("utilidad")
            if div_pag is not None and util and util > 0:
                payout_util = div_pag / util
            if div_pag is not None and fcl_ttm and fcl_ttm > 0:
                payout_fcl = div_pag / fcl_ttm
        if ficha.get("pendientes"):
            banderas.append("Balance SMV pendiente de incorporar")

    if a.get("sec") in SECTORES_CICLICOS:
        banderas.append("Cíclica (commodities/agro): múltiplos bajos pueden reflejar pico de ciclo")
    if financiera:
        banderas.append(f"Financiera ({tipo_fin or 'banco/seguro'}): usar P/VL y ROE; no EV/EBITDA")
    if moneda_eeff and a.get("cur") and moneda_eeff != a.get("cur"):
        banderas.append(f"Cotiza en {a['cur']} pero EEFF en {moneda_eeff} (efecto tipo de cambio)")
    if fcl_ttm is not None and fcl_ttm < 0 and not financiera:
        banderas.append("Flujo de caja libre (FCL) TTM negativo")
    if payout_util is not None and payout_util > 0.95:
        banderas.append(f"Payout alto ({payout_util*100:.0f}% de utilidad): vigilar sostenibilidad del dividendo")
    if (a.get("liqd") or 0) < 100_000:
        banderas.append(f"Liquidez {nivel_liquidez(a.get('liqd'))} ({fmt_soles_corto(a.get('liqd'))}/día)")
    if not financiera and a.get("dn_ebitda") is not None and a["dn_ebitda"] > 3.0:
        banderas.append(f"Deuda Neta/EBITDA elevada ({a['dn_ebitda']:.1f}x)")

    return {
        "fcl_ttm": fcl_ttm,
        "payout_util": payout_util,
        "payout_fcl": payout_fcl,
        "moneda_eeff": moneda_eeff,
        "financiera": financiera,
        "tipo_fin": tipo_fin,
        "banderas": banderas,
    }


# ------------------------------------------------------------------ comandos
def cmd_actualizar(args):
    print("Actualizando repositorio Quipu (git pull --ff-only)...")
    res = subprocess.run(
        ["git", "-C", RAIZ, "pull", "--ff-only"],
        capture_output=True,
        text=True,
    )
    if res.returncode == 0:
        print((res.stdout or "Al día.").strip())
    else:
        print(f"Aviso git pull (código {res.returncode}): {(res.stderr or res.stdout).strip()}")

    if args.rapido:
        print("Consultando precios en vivo de la BVL (pipeline.construir --rapido)...")
        r2 = subprocess.run(
            [sys.executable, "-m", "pipeline.construir", "--rapido"],
            cwd=RAIZ,
            capture_output=True,
            text=True,
        )
        if r2.returncode == 0:
            print("Precios actualizados correctamente.")
        else:
            print(f"Aviso --rapido (código {r2.returncode}): {(r2.stderr or r2.stdout).strip()}")

    meta, _ = cargar_mercado()
    print(f"Datos locales generados: {meta.get('generado', 'N/D')} | FX: S/ {meta.get('fx', 'N/D')} por USD")


def cmd_resumen(args):
    meta, acciones = cargar_mercado()
    dividendos = leer_dato("dividendos.json", [])
    hoy = datetime.date.today()

    print("=== RESUMEN BOLSA DE VALORES DE LIMA (QUIPU) ===")
    print(
        f"Datos al: {meta.get('generado', 'N/D')} | Tipo de cambio: S/ {fmt_num(meta.get('fx'), 4)} por USD "
        f"| Cobertura: {meta.get('cobertura', {}).get('smv', 0)} acciones SMV / {meta.get('n_acciones', len(acciones))} totales"
    )

    print("\n-- ÍNDICES BVL --")
    for idx in meta.get("indices", []):
        print(
            f"  • {idx.get('corto', idx.get('nombre'))}: {fmt_num(idx.get('valor'), 2)} "
            f"({fmt_pct(idx.get('var'), 2, signo=True)}) [{idx.get('fecha', '')}]"
        )

    liquidas = [a for a in acciones if (a.get("liqd") or 0) >= args.min_liq and a.get("p")]
    con_var = [a for a in liquidas if a.get("ch") is not None]
    subidas = sorted([a for a in con_var if a["ch"] > 0], key=lambda x: x["ch"], reverse=True)[:5]
    bajadas = sorted([a for a in con_var if a["ch"] < 0], key=lambda x: x["ch"])[:5]
    mas_liq = sorted(liquidas, key=lambda x: x.get("liqd") or 0, reverse=True)[:5]

    print(f"\n-- MAYORES SUBIDAS (liquidez >= {fmt_soles_corto(args.min_liq)}/día) --")
    if subidas:
        for a in subidas:
            print(
                f"  • {a['t']} ({a['n']}): {fmt_moneda(a['p'], a['cur'])} ({fmt_pct(a['ch'], 2, signo=True)}) "
                f"| P/U {fmt_num(a.get('pl'), 1, 'x')} | DY {fmt_pct(a.get('dy'))} | Liq {fmt_soles_corto(a.get('liqd'))}/d"
            )
    else:
        print("  (Sin subidas registradas en acciones líquidas en la última rueda)")

    print(f"\n-- MAYORES BAJADAS (liquidez >= {fmt_soles_corto(args.min_liq)}/día) --")
    if bajadas:
        for a in bajadas:
            print(
                f"  • {a['t']} ({a['n']}): {fmt_moneda(a['p'], a['cur'])} ({fmt_pct(a['ch'], 2, signo=True)}) "
                f"| P/U {fmt_num(a.get('pl'), 1, 'x')} | DY {fmt_pct(a.get('dy'))} | Liq {fmt_soles_corto(a.get('liqd'))}/d"
            )
    else:
        print("  (Sin bajadas registradas en acciones líquidas en la última rueda)")

    print("\n-- MÁS NEGOCIADAS (LIQUIDEZ DIARIA PROMEDIO) --")
    for a in mas_liq:
        print(
            f"  • {a['t']} ({a['n']}): {fmt_soles_corto(a.get('liqd'))}/d | {fmt_moneda(a['p'], a['cur'])} "
            f"({fmt_pct(a.get('ch'), 2, signo=True)} día, {fmt_pct(a.get('vytd'), 1, signo=True)} YTD)"
        )

    # Termómetro de valuación BVL (SMV líquidas)
    smv_liq = deduplicar_empresas([a for a in liquidas if a.get("cob") == "smv"])
    pls = [a["pl"] for a in smv_liq if a.get("pl") and a["pl"] > 0]
    pvps = [a["pvp"] for a in smv_liq if a.get("pvp") and a["pvp"] > 0]
    dys = [a["dy"] for a in smv_liq if a.get("dy") and a["dy"] > 0]
    roes = [a["roe"] for a in smv_liq if a.get("roe") is not None]
    if smv_liq:
        print(f"\n-- TERMÓMETRO DE VALUACIÓN BVL ({len(smv_liq)} empresas SMV líquidas) --")
        print(
            f"  Mediana P/U: {fmt_num(statistics.median(pls) if pls else None, 1)}x | "
            f"Mediana P/VL: {fmt_num(statistics.median(pvps) if pvps else None, 2)}x | "
            f"Mediana DY (pagadoras): {fmt_pct(statistics.median(dys) if dys else None)} | "
            f"Mediana ROE: {fmt_pct(statistics.median(roes) if roes else None)}"
        )

    # Próximos dividendos
    por_ticker = {a["t"]: a for a in acciones}
    limite = hoy + datetime.timedelta(days=args.dias_div)
    prox = []
    for d in dividendos:
        try:
            fc = datetime.date.fromisoformat(d["corte"])
        except (KeyError, ValueError):
            continue
        if hoy <= fc <= limite:
            prox.append((fc, d))
    prox.sort(key=lambda x: x[0])

    print(f"\n-- PRÓXIMOS DIVIDENDOS (fecha de corte entre {hoy.isoformat()} y {limite.isoformat()}) --")
    if prox:
        for fc, d in prox[:10]:
            a = por_ticker.get(d["t"], {})
            nombre = a.get("n", d["t"])
            extra = ""
            if a.get("p") and a.get("cur") == d.get("moneda") and a["p"] > 0:
                extra = f" (~{d['valor']/a['p']*100:.2f}% en este pago)"
            print(
                f"  • {d['t']} ({nombre}): corte {d['corte']}, entrega {d.get('entrega','N/D')} | "
                f"{fmt_moneda(d['valor'], d.get('moneda','PEN'), 4)}{extra}"
            )
    else:
        print("  (No hay fechas de corte registradas en este horizonte)")

    # Últimos balances SMV
    vig = meta.get("vigilancia", {})
    ultimos = vig.get("ultimos", [])[:5]
    pendientes = vig.get("pendientes", {})
    print("\n-- ÚLTIMOS BALANCES SMV INCORPORADOS --")
    for u in ultimos:
        print(f"  • {u['fecha']} | {u['ticker']} ({u['periodo']}): {u['titulo']}")
    if pendientes:
        print(f"  ⚠ Balances pendientes de incorporar: {', '.join(pendientes.keys())}")


def formatear_candidato(a, info, extra=""):
    pos52 = ""
    if a.get("min52") and a.get("max52") and a["max52"] > a["min52"]:
        caida_max = (a["p"] - a["max52"]) / a["max52"]
        pos52 = f" | vs Máx52s: {fmt_pct(caida_max, 1, signo=True)}"
    roic_str = fmt_pct(a.get("roic")) if not info["financiera"] else (info["tipo_fin"] or "fin").capitalize()
    dn_str = fmt_num(a.get("dn_ebitda"), 1, "x") if not info["financiera"] else "N/A(fin)"
    fcl_str = fmt_num(info["fcl_ttm"], 1, f"M {info['moneda_eeff']}") if info["fcl_ttm"] is not None else "N/D"
    linea = (
        f"  • {a['t']} — {a['n']} [{a.get('sec','')}] | {fmt_moneda(a['p'], a['cur'])} "
        f"(12m {fmt_pct(a.get('v12'), 1, signo=True)}{pos52})\n"
        f"    P/U {fmt_num(a.get('pl'), 1)}x | P/VL {fmt_num(a.get('pvp'), 2)}x | DY {fmt_pct(a.get('dy'))} | "
        f"ROE {fmt_pct(a.get('roe'))} | ROIC {roic_str} | DN/EBITDA {dn_str} | FCL TTM {fcl_str} | "
        f"Liq {fmt_soles_corto(a.get('liqd'))}/d"
    )
    if extra:
        linea += f"\n    Detalle: {extra}"
    if info["banderas"]:
        linea += f"\n    ⚠ Ojo: {'; '.join(info['banderas'])}"
    return linea


def cmd_oportunidades(args):
    meta, acciones = cargar_mercado()
    universo = [
        a for a in acciones
        if a.get("cob") == "smv" and a.get("p") and (a.get("liqd") or 0) >= args.min_liq
    ]
    if args.sector:
        sn = norm(args.sector)
        universo = [a for a in universo if sn in norm(a.get("sec"))]
    if args.sin_mineras:
        universo = [a for a in universo if a.get("sec") != "Mineras"]
    universo = deduplicar_empresas(universo)
    precargar_fichas([a["t"] for a in universo])

    enriquecidos = []
    for a in universo:
        ficha = cargar_ficha(a["t"])
        info = info_ttm_y_banderas(a, ficha)
        enriquecidos.append((a, ficha, info))

    def seleccionar_diversificado(cands, top_n, max_mineras=None):
        """Toma top_n evitando que Mineras acapare todo en estrategia mix."""
        if max_mineras is None:
            return cands[:top_n]
        elegidos = []
        mineras = 0
        for item in cands:
            a = item[1]
            if a.get("sec") == "Mineras":
                if mineras >= max_mineras:
                    continue
                mineras += 1
            elegidos.append(item)
            if len(elegidos) >= top_n:
                break
        return elegidos

    print(
        f"=== SCREENER QUIPU BVL (estrategia: {args.estrategia.upper()} | "
        f"liquidez >= {fmt_soles_corto(args.min_liq)}/día | {len(enriquecidos)} empresas SMV evaluadas) ==="
    )
    print(f"Datos al: {meta.get('generado', 'N/D')} | FX: S/ {fmt_num(meta.get('fx'), 4)}")

    def seccion_value(top_n, max_mineras=None):
        cands = []
        for a, _, info in enriquecidos:
            pl, pvp, roe = a.get("pl"), a.get("pvp"), a.get("roe")
            if not (pl and 0 < pl <= 12 and pvp and 0 < pvp <= 2.2 and roe and roe >= 0.10):
                continue
            if not info["financiera"] and a.get("dn_ebitda") is not None and a["dn_ebitda"] > 3.0:
                continue
            score = (12 - pl) * 1.2 + (2.2 - pvp) * 2.5 + roe * 18
            if info["fcl_ttm"] and info["fcl_ttm"] > 0:
                score += 2.0
            if a.get("sec") in SECTORES_CICLICOS:
                score -= 2.5
            cands.append((score, a, info))
        cands.sort(key=lambda x: x[0], reverse=True)
        print("\n-- 1) VALUE (múltiplos bajos + rentabilidad sana) --")
        elegidos = seleccionar_diversificado(cands, top_n, max_mineras)
        if not elegidos:
            print("  (Ninguna empresa cumplió todos los filtros con esta liquidez mínima)")
        for _, a, info in elegidos:
            print(formatear_candidato(a, info))

    def seccion_dividendos(top_n, max_mineras=None):
        cands = []
        for a, _, info in enriquecidos:
            dy, pl = a.get("dy"), a.get("pl")
            if not (dy and dy >= 0.05 and pl and pl > 0 and (a.get("ndiv") or 0) >= 1):
                continue
            payout_u = info["payout_util"]
            score = dy * 100
            if payout_u is not None:
                if payout_u <= 0.85:
                    score += 3.0
                elif payout_u > 1.1:
                    score -= 4.0
            if info["fcl_ttm"] and info["fcl_ttm"] > 0:
                score += 1.5
            extra = (
                f"Pagos 12m: {a.get('ndiv')} (últ. corte {a.get('uc','N/D')})"
                + (f" | Payout/Util: {payout_u*100:.0f}%" if payout_u is not None else "")
                + (f" | Payout/FCL: {info['payout_fcl']*100:.0f}%" if info["payout_fcl"] is not None else "")
            )
            cands.append((score, a, info, extra))
        cands.sort(key=lambda x: x[0], reverse=True)
        print("\n-- 2) DIVIDENDOS (flujo >= 5% anual + chequeo de sostenibilidad) --")
        elegidos = seleccionar_diversificado(cands, top_n, max_mineras)
        if not elegidos:
            print("  (Ninguna empresa cumplió todos los filtros con esta liquidez mínima)")
        for _, a, info, extra in elegidos:
            print(formatear_candidato(a, info, extra))

    def seccion_calidad(top_n, max_mineras=None):
        cands = []
        for a, _, info in enriquecidos:
            roe, pl = a.get("roe"), a.get("pl")
            if not (roe and pl and pl > 0):
                continue
            if info["financiera"]:
                if roe < 0.16 or pl > 16:
                    continue
                score = roe * 40 - pl * 0.4 + (a.get("m_neto") or 0) * 15
            else:
                roic = a.get("roic")
                if not (roic and roic >= 0.12 and roe >= 0.14 and pl <= 20):
                    continue
                if a.get("dn_ebitda") is not None and a["dn_ebitda"] > 2.5:
                    continue
                if info["fcl_ttm"] is not None and info["fcl_ttm"] <= 0:
                    continue
                score = roic * 45 + roe * 20 + (a.get("m_ebit") or 0) * 15 - pl * 0.35
            cands.append((score, a, info))
        cands.sort(key=lambda x: x[0], reverse=True)
        print("\n-- 3) CALIDAD (ROIC/ROE alto, márgenes sólidos y balance sano) --")
        elegidos = seleccionar_diversificado(cands, top_n, max_mineras)
        if not elegidos:
            print("  (Ninguna empresa cumplió todos los filtros con esta liquidez mínima)")
        for _, a, info in elegidos:
            print(formatear_candidato(a, info))

    def seccion_castigadas(top_n, max_mineras=None):
        cands = []
        for a, _, info in enriquecidos:
            max52, min52, p = a.get("max52"), a.get("min52"), a.get("p")
            pl, roe = a.get("pl"), a.get("roe")
            if not (max52 and p and max52 > 0 and pl and pl > 0 and roe and roe >= 0.08):
                continue
            caida = (p - max52) / max52
            if caida > -0.10:
                continue
            extra = f"Rango 52s: {fmt_moneda(min52, a['cur'])} – {fmt_moneda(max52, a['cur'])} (caída {caida*100:.1f}% desde máx)"
            score = (-caida) * 50 + roe * 25 - (pl * 0.5)
            cands.append((score, a, info, extra))
        cands.sort(key=lambda x: x[0], reverse=True)
        print("\n-- 4) CASTIGADAS CON FUNDAMENTOS (caída >= 10% desde máx 52s, pero rentables) --")
        elegidos = seleccionar_diversificado(cands, top_n, max_mineras)
        if not elegidos:
            print("  (No hay empresas rentables y líquidas cayendo >= 10% desde su máximo de 52 semanas)")
        for _, a, info, extra in elegidos:
            print(formatear_candidato(a, info, extra))

    est = args.estrategia
    if est == "mix":
        top_n = min(args.top, 3)
        max_m = None if args.sector else 1
        seccion_value(top_n, max_mineras=max_m)
        seccion_dividendos(top_n, max_mineras=max_m)
        seccion_calidad(top_n, max_mineras=max_m)
        seccion_castigadas(top_n, max_mineras=max_m)
    elif est == "value":
        seccion_value(args.top)
    elif est == "dividendos":
        seccion_dividendos(args.top)
    elif est == "calidad":
        seccion_calidad(args.top)
    elif est == "castigadas":
        seccion_castigadas(args.top)


def cmd_empresa(args):
    meta, acciones = cargar_mercado()
    dividendos_glob = leer_dato("dividendos.json", [])
    (a, otros) = resolver_tickers([args.consulta], acciones)[0]
    if not a:
        print(f"No encontré ninguna acción en la BVL que coincida con '{args.consulta}'. Prueba con `buscar`.")
        sys.exit(1)

    ficha = cargar_ficha(a["t"])
    info = info_ttm_y_banderas(a, ficha)
    sector_ref = "Bancos Y Financieras" if info["tipo_fin"] == "banco" else ("Seguros" if info["tipo_fin"] == "seguro" else a.get("sec"))
    med = medianas_sector(acciones, sector_ref)

    print(f"=== FICHA QUIPU: {a['t']} — {a['n']} ({a.get('e','')}) ===")
    if otros:
        sim = ", ".join(f"{o['t']} ({o['n']})" for o in otros)
        print(f"(Otras coincidencias: {sim})")

    fund = (ficha or {}).get("fund") or {}
    res_p = (ficha or {}).get("resumen_precio") or {}
    mc_str = f"S/ {a['mc']:,.1f}M" if a.get("mc") else "N/D"
    print(
        f"Sector: {a.get('sec','N/D')} | Cobertura: {a.get('cob','N/D').upper()} "
        f"| Cotiza en: {a.get('cur','N/D')} | EEFF en: {info['moneda_eeff'] or 'N/D'} ({fund.get('tipo_eeff','N/D')})"
    )
    print(
        f"Market Cap: {mc_str} | Liquidez diaria: {fmt_soles_corto(a.get('liqd'))}/día ({nivel_liquidez(a.get('liqd'))}) "
        f"| Ruedas 90d: {res_p.get('ruedas90','N/D')} | Días sin negociar: {res_p.get('dias_sin_negociar','N/D')}"
    )
    if ficha and ficha.get("acc_nota"):
        print(f"Nota acciones: {ficha['acc_nota']}")

    # Precio y momentum
    pos52 = "N/D"
    if a.get("min52") and a.get("max52") and a["max52"] > a["min52"]:
        pct_pos = (a["p"] - a["min52"]) / (a["max52"] - a["min52"]) * 100
        pos52 = f"{pct_pos:.0f}% del rango (mín {fmt_moneda(a['min52'], a['cur'])} – máx {fmt_moneda(a['max52'], a['cur'])})"
    print("\n-- PRECIO Y RENDIMIENTO --")
    print(
        f"  Precio: {fmt_moneda(a.get('p'), a.get('cur'))} (fecha {a.get('f','N/D')}) | "
        f"Día: {fmt_pct(a.get('ch'), 2, signo=True)} | 1m: {fmt_pct(a.get('v1m'), 1, signo=True)} | "
        f"YTD: {fmt_pct(a.get('vytd'), 1, signo=True)} | 12m: {fmt_pct(a.get('v12'), 1, signo=True)} | "
        f"5a: {fmt_pct(res_p.get('v5a'), 1, signo=True)}"
    )
    print(f"  Rango 52 semanas: {pos52}")

    # Múltiplos vs sector
    print(f"\n-- INDICADORES FUNDAMENTALES (vs mediana sector {sector_ref or ''} [{med['n']} empresas SMV]) --")
    print(f"  P/U: {fmt_num(a.get('pl'), 2, 'x')} (sector {fmt_num(med['pl'], 1, 'x')}) | P/VL: {fmt_num(a.get('pvp'), 2, 'x')} (sector {fmt_num(med['pvp'], 2, 'x')})")
    print(f"  Dividend Yield: {fmt_pct(a.get('dy'))} (sector {fmt_pct(med['dy'])}) | ROE: {fmt_pct(a.get('roe'))} (sector {fmt_pct(med['roe'])})")
    if not info["financiera"]:
        print(
            f"  ROIC: {fmt_pct(a.get('roic'))} (sector {fmt_pct(med['roic'])}) | "
            f"EV/EBITDA: {fmt_num(a.get('ev_ebitda'), 1)}x (sector {fmt_num(med['ev_ebitda'], 1)}x) | "
            f"PSR: {fmt_num(a.get('psr'), 2)}x"
        )
        print(
            f"  Márgenes — Bruto: {fmt_pct(a.get('m_bruto'))} | EBIT: {fmt_pct(a.get('m_ebit'))} (sector {fmt_pct(med['m_ebit'])}) | "
            f"Neto: {fmt_pct(a.get('m_neto'))} (sector {fmt_pct(med['m_neto'])})"
        )
        print(
            f"  Deuda Neta/EBITDA: {fmt_num(a.get('dn_ebitda'), 2)}x (sector {fmt_num(med['dn_ebitda'], 1)}x) | "
            f"Liquidez corriente: {fmt_num(a.get('liq'), 2)}x | CAGR utilidades: {fmt_pct((ficha or {}).get('snapshot', {}).get('cagr'))}"
        )
    else:
        print(f"  Margen Neto: {fmt_pct(a.get('m_neto'))} | Tipo financiera: {info['tipo_fin'] or 'financiera'}")
        ttm_lista = fund.get("ttm") or []
        if ttm_lista:
            ult = ttm_lista[-1]
            m_eeff = info["moneda_eeff"] or "PEN"
            if info["tipo_fin"] == "banco":
                mor = (ult["cartera_atrasada"] / ult["cartera_bruta"]) if ult.get("cartera_atrasada") is not None and ult.get("cartera_bruta") else None
                cd = (ult["creditos"] / ult["depositos"]) if ult.get("creditos") and ult.get("depositos") else None
                print(
                    f"  [Banca TTM {ult.get('label','')}] Margen Fin: {fmt_num(ult.get('margen_fin'), 1)}M {m_eeff} | "
                    f"Provisiones: {fmt_num(ult.get('provisiones'), 1)}M | Créditos: {fmt_num(ult.get('creditos'), 0)}M | "
                    f"Depósitos: {fmt_num(ult.get('depositos'), 0)}M | Créd/Dep: {fmt_pct(cd)} | Morosidad: {fmt_pct(mor, 2)}"
                )
            elif info["tipo_fin"] == "seguro":
                sin = (ult["siniestros"] / ult["primas"]) if ult.get("siniestros") is not None and ult.get("primas") else None
                print(
                    f"  [Seguros TTM {ult.get('label','')}] Primas: {fmt_num(ult.get('primas'), 1)}M {m_eeff} | "
                    f"Siniestros: {fmt_num(ult.get('siniestros'), 1)}M (Siniestralidad {fmt_pct(sin)}) | "
                    f"Res. Técnico: {fmt_num(ult.get('res_tecnico'), 1)}M | Res. Inversiones: {fmt_num(ult.get('res_inversiones'), 1)}M"
                )

    # Evolución histórica anual + TTM
    anual = fund.get("anual") or []
    ttm_lista = fund.get("ttm") or []
    filas = list(anual[-5:])
    if ttm_lista:
        ult_ttm = dict(ttm_lista[-1])
        ult_ttm["label"] = f"TTM {ult_ttm.get('label', '')}"
        filas.append(ult_ttm)

    if filas:
        m_eeff = info["moneda_eeff"] or "PEN"
        print(f"\n-- EVOLUCIÓN FINANCIERA (millones de {m_eeff}) --")
        print(f"  {'Periodo':<11} {'Ingresos':>10} {'EBIT':>9} {'Utilidad':>9} {'FCL':>9} {'DeudaNeta':>10} {'Patrim':>9} {'ROE':>7}")
        for r in filas:
            util = r.get("utilidad_ctrl") if r.get("utilidad_ctrl") is not None else r.get("utilidad")
            pat = r.get("patrimonio_ctrl") if r.get("patrimonio_ctrl") is not None else r.get("patrimonio")
            roe_r = (util / pat) if (util is not None and pat and pat > 0) else None
            dn_r = None if info["financiera"] else r.get("deuda_neta")
            print(
                f"  {str(r.get('label','')):<11} {fmt_num(r.get('ingresos'),1):>10} {fmt_num(r.get('ebit'),1):>9} "
                f"{fmt_num(util,1):>9} {fmt_num(r.get('fcl'),1):>9} {fmt_num(dn_r,1):>10} "
                f"{fmt_num(pat,1):>9} {fmt_pct(roe_r):>7}"
            )

    # Dividendos
    print("\n-- DIVIDENDOS --")
    print(
        f"  DPS últimos 12m: {fmt_moneda(a.get('dps'), a.get('cur'), 4)} ({a.get('ndiv',0)} pagos, últ. corte {a.get('uc','N/D')}) "
        f"| DY: {fmt_pct(a.get('dy'))}"
    )
    if info["payout_util"] is not None or info["payout_fcl"] is not None:
        print(
            f"  Sostenibilidad (TTM): Dividendos / Utilidad = {fmt_pct(info['payout_util'])} | "
            f"Dividendos / FCL = {fmt_pct(info['payout_fcl'])}"
        )
    hoy = datetime.date.today().isoformat()
    prox_d = [d for d in dividendos_glob if d.get("t") == a["t"] and d.get("corte", "") >= hoy]
    if prox_d:
        for d in prox_d:
            print(f"  ★ Próximo pago anunciado: corte {d['corte']}, entrega {d.get('entrega','N/D')}, {fmt_moneda(d['valor'], d.get('moneda','PEN'), 4)}")
    hist_div = [d for d in (ficha or {}).get("dividendos", []) if d.get("tipo") == "efectivo"][-4:]
    if hist_div:
        resumen_d = ", ".join(f"{d.get('corte','?')}: {fmt_moneda(d.get('valor'), d.get('moneda','PEN'), 4)}" for d in reversed(hist_div))
        print(f"  Últimos pagos en efectivo: {resumen_d}")

    # Hechos de importancia
    hechos = (ficha or {}).get("hechos") or []
    if hechos:
        print("\n-- HECHOS DE IMPORTANCIA RECIENTES --")
        for h in hechos[:5]:
            print(f"  • {h.get('fecha','?')}: {h.get('titulo','')}")

    # Perfil breve
    desc = ((ficha or {}).get("perfil") or {}).get("descripcion")
    if desc:
        recorte = desc.strip().replace("\n", " ")
        if len(recorte) > 260:
            recorte = recorte[:257] + "..."
        print(f"\n-- NEGOCIO --\n  {recorte}")

    # Alertas y verificación
    verif = (ficha or {}).get("verificacion") or []
    if info["banderas"] or verif:
        print("\n-- ALERTAS Y CONTROL DE CALIDAD --")
        for b in info["banderas"]:
            print(f"  ⚠ {b}")
        if verif:
            res_v = ", ".join(f"{v['ind']}: {v['estado']}" for v in verif)
            print(f"  Contraste vs TradingView: {res_v}")


def cmd_comparar(args):
    _, acciones = cargar_mercado()
    resueltos = resolver_tickers(args.consultas, acciones)
    encontradas = []
    for q, (a, _) in zip(args.consultas, resueltos):
        if not a:
            print(f"Aviso: no encontré '{q}'.")
        else:
            encontradas.append((a, info_ttm_y_banderas(a, cargar_ficha(a["t"]))))

    if len(encontradas) < 2:
        print("Necesito al menos 2 empresas válidas para comparar.")
        sys.exit(1)

    print("=== COMPARATIVA QUIPU BVL ===")
    headers = ["Métrica"] + [f"{a['t']} ({a['cur']})" for a, _ in encontradas]
    filas = [
        ["Empresa"] + [a["n"][:20] for a, _ in encontradas],
        ["Sector"] + [(a.get("sec") or "N/D")[:20] for a, _ in encontradas],
        ["Cobertura / EEFF"] + [f"{a.get('cob','?')}/{inf['moneda_eeff'] or '?'}" for a, inf in encontradas],
        ["Precio"] + [fmt_moneda(a.get("p"), a.get("cur")) for a, _ in encontradas],
        ["Var 12m"] + [fmt_pct(a.get("v12"), 1, signo=True) for a, _ in encontradas],
        ["Var YTD"] + [fmt_pct(a.get("vytd"), 1, signo=True) for a, _ in encontradas],
        ["Liquidez/día"] + [fmt_soles_corto(a.get("liqd")) for a, _ in encontradas],
        ["P/U"] + [fmt_num(a.get("pl"), 1, "x") for a, _ in encontradas],
        ["P/VL"] + [fmt_num(a.get("pvp"), 2, "x") for a, _ in encontradas],
        ["Dividend Yield"] + [fmt_pct(a.get("dy")) for a, _ in encontradas],
        ["ROE"] + [fmt_pct(a.get("roe")) for a, _ in encontradas],
        ["ROIC"] + [("N/A(fin)" if inf["financiera"] else fmt_pct(a.get("roic"))) for a, inf in encontradas],
        ["Margen Neto"] + [fmt_pct(a.get("m_neto")) for a, _ in encontradas],
        ["Deuda Neta/EBITDA"] + [("N/A(fin)" if inf["financiera"] else fmt_num(a.get("dn_ebitda"), 1, "x")) for a, inf in encontradas],
        ["FCL TTM"] + [(fmt_num(inf["fcl_ttm"], 1, f"M {inf['moneda_eeff']}") if inf["fcl_ttm"] is not None else "N/D") for _, inf in encontradas],
    ]
    anchos = [max(len(str(row[i])) for row in [headers] + filas) + 2 for i in range(len(headers))]
    print("".join(str(headers[i]).ljust(anchos[i]) for i in range(len(headers))))
    print("-" * sum(anchos))
    for row in filas:
        print("".join(str(row[i]).ljust(anchos[i]) for i in range(len(row))))


def cmd_buscar(args):
    _, acciones = cargar_mercado()
    qn = norm(args.texto)
    matches = [
        a for a in acciones
        if qn in norm(a.get("t")) or qn in norm(a.get("n")) or qn in norm(a.get("e")) or qn in norm(a.get("sec"))
    ]
    matches.sort(key=lambda a: (a.get("cob") == "smv", a.get("liqd") or 0), reverse=True)
    if not matches:
        print(f"Sin coincidencias para '{args.texto}'.")
        return
    print(f"=== BÚSQUEDA '{args.texto}' ({len(matches)} resultados, mostrando top {min(len(matches), args.top)}) ===")
    for a in matches[: args.top]:
        print(
            f"  • {a['t']:<10} | {a['n'][:28]:<28} | {a.get('sec','')[:20]:<20} | {a.get('cob',''):<3} | "
            f"{fmt_moneda(a.get('p'), a.get('cur')):<11} | P/U {fmt_num(a.get('pl'),1):>5}x | "
            f"DY {fmt_pct(a.get('dy')):>5} | Liq {fmt_soles_corto(a.get('liqd'))}/d"
        )


def cmd_glosario(args):
    if not args.termino:
        print("=== GLOSARIO DE ECONOMÍA Y FINANZAS (BVL / QUIPU) ===")
        for k, v in GLOSARIO.items():
            print(f"\n• {k.upper()}: {v}")
        return
    qn = norm(args.termino)
    hits = [(k, v) for k, v in GLOSARIO.items() if qn in norm(k) or qn in norm(v)]
    if not hits:
        print(f"No encontré '{args.termino}' en el glosario. Términos disponibles: {', '.join(sorted(GLOSARIO))}")
        return
    for k, v in hits:
        print(f"• {k.upper()}: {v}")


def main():
    global USAR_REMOTO, REMOTE_BASE
    parser = argparse.ArgumentParser(description="CLI analítico de Quipu (BVL/SMV) para OpenBot o terminal.")
    parser.add_argument(
        "--remoto",
        action="store_true",
        help="Lee los datos directo desde GitHub Pages (siempre al día sin necesidad de git pull).",
    )
    parser.add_argument(
        "--url-datos",
        default=REMOTE_BASE_DEFAULT,
        help=f"URL base de datos remotos (default: {REMOTE_BASE_DEFAULT}).",
    )
    sub = parser.add_subparsers(dest="comando", required=True)

    p_act = sub.add_parser("actualizar", help="Hace git pull para traer últimos datos de GitHub Actions.")
    p_act.add_argument("--rapido", action="store_true", help="Además consulta precios en vivo a la BVL.")
    p_act.set_defaults(func=cmd_actualizar)

    p_res = sub.add_parser("resumen", help="Resumen diario de la BVL (índices, FX, movers, dividendos, balances).")
    p_res.add_argument("--min-liq", type=float, default=50_000, help="Liquidez diaria mínima en soles (default 50000).")
    p_res.add_argument("--dias-div", type=int, default=45, help="Ventana de días para próximos dividendos (default 45).")
    p_res.set_defaults(func=cmd_resumen)

    p_op = sub.add_parser("oportunidades", help="Screener fundamental con filtro de liquidez y cobertura SMV.")
    p_op.add_argument("--estrategia", choices=["mix", "value", "dividendos", "calidad", "castigadas"], default="mix")
    p_op.add_argument("--min-liq", type=float, default=50_000, help="Liquidez diaria mínima en soles (default 50000).")
    p_op.add_argument("--top", type=int, default=5, help="Máximo de empresas por sección (default 5; en mix máx 3).")
    p_op.add_argument("--sector", type=str, default=None, help="Filtrar por sector (ej. mineras, bancos, industriales).")
    p_op.add_argument("--sin-mineras", action="store_true", help="Excluye el sector Mineras del screener.")
    p_op.set_defaults(func=cmd_oportunidades)

    p_emp = sub.add_parser("empresa", help="Ficha analítica completa de una empresa (ticker o nombre).")
    p_emp.add_argument("consulta", help="Ticker (ej. FERREYC1) o nombre (ej. 'cerro verde').")
    p_emp.set_defaults(func=cmd_empresa)

    p_cmp = sub.add_parser("comparar", help="Compara 2 a 5 empresas lado a lado.")
    p_cmp.add_argument("consultas", nargs="+", help="Tickers o nombres de empresas.")
    p_cmp.set_defaults(func=cmd_comparar)

    p_bus = sub.add_parser("buscar", help="Busca acciones por nombre, ticker o sector.")
    p_bus.add_argument("texto", help="Texto a buscar.")
    p_bus.add_argument("--top", type=int, default=15)
    p_bus.set_defaults(func=cmd_buscar)

    p_glo = sub.add_parser("glosario", help="Conceptos clave de finanzas y economía aplicados a la BVL.")
    p_glo.add_argument("termino", nargs="?", default=None)
    p_glo.set_defaults(func=cmd_glosario)

    args = parser.parse_args()
    USAR_REMOTO = bool(args.remoto)
    REMOTE_BASE = args.url_datos
    args.func(args)


if __name__ == "__main__":
    main()
