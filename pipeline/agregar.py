"""
Agrega una empresa a la cobertura completa (EEFF de SMV) y descarga su historia.

    python3 -m pipeline.agregar VOLCABC1 "VOLCAN COMPAÑIA MINERA S.A.A." --moneda USD
    python3 -m pipeline.agregar INRETC1 "INRETAIL PERU CORP." --anios 3

  nemónico       el de la acción principal en la BVL
  razón social   EXACTA como aparece en el portal de SMV (si no coincide, no la encuentra)
  --tipo         auto (por defecto): prueba primero los estados Consolidados y, si la empresa
                 no los presenta (no tiene subsidiarias), usa los Individuales
  --moneda       moneda en que la empresa presenta sus EEFF: PEN, USD o auto (por defecto).
                 "auto" la deduce comparando las ventas de 12 meses leídas de SMV con las
                 que publica la referencia externa: si cuadran 1 a 1 es la misma moneda,
                 si difieren por el tipo de cambio es la otra. Si no cuadra de ninguna
                 forma avisa: suele indicar que SMV devolvió otra empresa.
  --anios        años de historia a descargar (por defecto 5 = 20 trimestres, ~15 minutos)

Después: python3 -m pipeline.verificar && python3 -m pipeline.construir
"""
import argparse
import datetime
import json

from . import bvl, config, fundamentos, tradingview
from .actualizar import descargar, en_base, fin_de
from .importar import cargar_cobertura, regenerar


_EMISORES = None


def _emisores():
    """La lista de emisores de la BVL pesa varios MB: se pide una sola vez por ejecución."""
    global _EMISORES
    if _EMISORES is None:
        _EMISORES = bvl.emisores()
    return _EMISORES


def moneda_por_capital(ticker):
    """(moneda, explicación) comparando el capital del balance con el inscrito en la BVL.
    Si el capital en libros coincide con acciones × valor nominal (en soles), los EEFF están
    en soles; si es ~30% de esa cifra, están en dólares (capital convertido al tipo de cambio
    histórico). No decide cuando la empresa tiene acciones sin listar."""
    base = fundamentos.cargar(ticker)
    if not base or not base["trimestres"]:
        return None, "sin balances"
    d = base["trimestres"][-1]["datos"]
    emisor = next((e for e in _emisores() if ticker in (e.get("stock") or [])), None)
    ficha = bvl.emisor(emisor["companyCode"]) if emisor else None
    import re
    nominal, monedas, listadas = 0.0, set(), []
    for v in (ficha or {}).get("listValue") or []:
        st = (v.get("listStock") or [None])[0]
        if v.get("valueType") == "RV" and st and st.get("nominalValue"):
            nominal += float(st["quantity"]) * float(st["nominalValue"]) / 1e6
            monedas.add("USD" if "US" in (st.get("coin") or "") else "PEN")
            listadas.append(v.get("nemonico") or "")
    if listadas and all(re.search(r"I\d$", n) for n in listadas):
        return None, "solo lista acciones de inversión: el capital inscrito no es comparable"
    capital = (d.get("capital") or 0) + (d.get("acciones_inversion") or 0)
    if not nominal or not capital or len(monedas) != 1:
        return None, "sin capital comparable en la BVL"
    razon, mon_nominal = capital / nominal, monedas.pop()
    if 0.93 <= razon <= 1.07:
        return mon_nominal, f"capital del balance = capital inscrito en la BVL en {mon_nominal} (razón {razon:.2f})"
    if mon_nominal == "PEN" and 0.20 <= razon <= 0.45:
        return "USD", f"capital del balance ≈ capital inscrito en soles convertido a dólares (razón {razon:.2f})"
    return None, f"el capital no permite decidir (razón {razon:.2f}; puede haber acciones sin listar)"


def deducir_moneda(ticker):
    """(moneda, explicación). Orden: lo que declara SMV → capital vs BVL → ventas vs referencia."""
    from .actualizar import moneda_smv
    moneda, escala = moneda_smv(ticker)
    if moneda:
        return moneda, f"SMV declara los EEFF en {escala.lower()} de {'dólares' if moneda == 'USD' else 'soles'}"
    moneda, motivo = moneda_por_capital(ticker)
    if moneda:
        return moneda, motivo
    return moneda_por_ventas(ticker)


def moneda_por_ventas(ticker):
    """(moneda, explicación) contrastando ventas de 12 meses propias vs. la referencia."""
    base = fundamentos.cargar(ticker)
    series = fundamentos.construir(base) if base and base["trimestres"] else None
    if not series or not series["ttm"]:
        return None, "aún no hay 4 trimestres seguidos para contrastar"
    propio = series["ttm"][-1]["ingresos"]
    tv = tradingview.escanear().get(ticker) or {}
    ref, mon_ref = tv.get("total_revenue"), tv.get("fundamental_currency_code")
    fx = bvl.tipo_cambio(bvl.cotizaciones())
    if not (propio and ref and mon_ref in ("PEN", "USD") and fx):
        return None, "la referencia externa no tiene ventas para contrastar"
    razon = propio * 1e6 / ref
    otra = "USD" if mon_ref == "PEN" else "PEN"
    esperado_otra = (1 / fx) if mon_ref == "PEN" else fx
    # Banda ancha a propósito: la referencia publica el último año fiscal, no los 12 meses
    # móviles, y entre soles y dólares hay un factor ~3.5 que no deja lugar a confusión.
    if 0.6 < razon < 1.6:
        return mon_ref, f"ventas SMV ≈ referencia en {mon_ref} (razón {razon:.2f})"
    if 0.6 < razon / esperado_otra < 1.6:
        return otra, f"ventas SMV ≈ referencia convertida a {otra} (razón {razon:.2f}, tipo de cambio {fx})"
    return None, (f"las ventas no cuadran con la referencia en ninguna moneda (razón {razon:.2f}): "
                  "revisa que SMV haya devuelto la empresa correcta y el tipo de EEFF")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("ticker")
    ap.add_argument("empresa")
    ap.add_argument("--tipo", default="auto", choices=["auto", "Consolidada", "Individual"])
    ap.add_argument("--moneda", default="auto", choices=["PEN", "USD", "auto"])
    ap.add_argument("--anios", type=int, default=5)
    args = ap.parse_args()

    ticker = args.ticker.upper()
    cobertura = cargar_cobertura()
    meta = cobertura.get(ticker) or {"empresa_smv": args.empresa,
                                     "tipo": "Consolidada" if args.tipo == "auto" else args.tipo,
                                     "moneda": "PEN" if args.moneda == "auto" else args.moneda}
    hoy = datetime.date.today()
    if ticker not in cobertura and args.tipo == "auto":
        # ¿Presenta estados consolidados? Se prueba con los dos trimestres cerrados más recientes.
        anio, tri = hoy.year, (hoy.month - 1) // 3 + 1
        recientes = []
        while len(recientes) < 2:
            tri -= 1
            if tri == 0:
                anio, tri = anio - 1, 4
            if fin_de(anio, tri) < hoy:
                recientes.append((anio, tri))
        hallado = None
        for tipo in ("Consolidada", "Individual"):
            for anio, tri in recientes:
                print(f"  ? probando EEFF {tipo.lower()} {tri}T{anio}")
                if descargar(ticker, {**meta, "tipo": tipo}, anio, tri, intentos=1):
                    hallado = tipo
                    break
            if hallado:
                break
        if not hallado:
            raise SystemExit(f"SMV no devolvió estados financieros de «{args.empresa}» (ni consolidados ni "
                             "individuales): revisa el nombre tal como aparece en smv.gob.pe.")
        meta["tipo"] = hallado
        print(f"  tipo de EEFF: {hallado}")
    cobertura[ticker] = meta
    with open(config.COBERTURA, "w", encoding="utf-8") as f:
        json.dump(dict(sorted(cobertura.items())), f, ensure_ascii=False, indent=1)

    anio, tri = hoy.year, (hoy.month - 1) // 3 + 1
    periodos = []
    while len(periodos) < args.anios * 4:
        tri -= 1
        if tri == 0:
            anio, tri = anio - 1, 4
        if fin_de(anio, tri) < hoy:
            periodos.append((anio, tri))
    tengo = en_base(ticker)
    bajados = fallidos = 0
    for anio, tri in periodos:
        if (anio, tri) in tengo:
            continue
        print(f"  ↓ {ticker} {tri}T{anio}")
        if descargar(ticker, meta, anio, tri, intentos=2):
            bajados += 1
        else:
            fallidos += 1
            print("    ✗ no disponible (¿aún no publicado, o la razón social no coincide?)")
            if bajados == 0 and not en_base(ticker) and fallidos >= 3:
                raise SystemExit("Tres intentos sin resultado: revisa la razón social exacta en smv.gob.pe "
                                 "y el tipo (Consolidada / Individual).")
    regenerar(cobertura, [ticker])
    if args.moneda == "auto":
        moneda, motivo = deducir_moneda(ticker)
        print(f"  moneda de los EEFF: {moneda or '¿?'} — {motivo}")
        if moneda and moneda != meta["moneda"]:
            meta["moneda"] = moneda
            with open(config.COBERTURA, "w", encoding="utf-8") as f:
                json.dump(dict(sorted(cobertura.items())), f, ensure_ascii=False, indent=1)
        elif not moneda:
            print("  ⚠ no se pudo confirmar la moneda: se deja PEN; corrígela en data/cobertura.json si hace falta")
    for t, (n, desde, hasta) in regenerar(cobertura, [ticker]).items():
        print(f"{t}: {n} trimestres ({desde} → {hasta}). Ahora corre: python3 -m pipeline.verificar && python3 -m pipeline.construir")


if __name__ == "__main__":
    main()
