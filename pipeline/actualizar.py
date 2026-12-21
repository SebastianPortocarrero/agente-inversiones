"""
Vigila si las empresas cubiertas presentaron un balance nuevo y lo incorpora.

    python3 -m pipeline.actualizar                 # solo detecta (rápido, sin navegador)
    python3 -m pipeline.actualizar --descargar     # detecta + descarga de SMV + recalcula
    python3 -m pipeline.actualizar --descargar --tickers FERREYC1

Cómo se entera de que hay un balance nuevo: cada vez que una empresa envía sus EEFF a
la SMV se publica un hecho de importancia ("Envío de Información Financiera", código
E05) que la BVL expone en su API pública. Ese aviso es el disparador; el balance en sí
se descarga del portal de SMV con un navegador automatizado (su firewall bloquea las
descargas directas) y se guarda el Excel oficial en data/smv/ como respaldo auditable.
"""
import argparse
import datetime
import json
import os
import re
import shutil
import tempfile
import time

from . import bvl, config
from .importar import cargar_cobertura, misma_empresa, regenerar
from .smv_parser import leer_cabecera, leer_excel

MESES = {"ene": 1, "feb": 2, "mar": 3, "abr": 4, "may": 5, "jun": 6, "jul": 7, "ago": 8,
         "set": 9, "sep": 9, "oct": 10, "nov": 11, "dic": 12}


def fin_de(anio, tri):
    m, d = config.FIN_TRIMESTRE[tri]
    return datetime.date(anio, m, d)


def siguiente(anio, tri):
    return (anio, tri + 1) if tri < 4 else (anio + 1, 1)


def en_base(ticker):
    """{(año, trimestre): fecha en que se descargó ese Excel de SMV}."""
    carpeta = os.path.join(config.SMV_DIR, ticker)
    out = {}
    for f in os.listdir(carpeta) if os.path.isdir(carpeta) else []:
        m = re.match(r"(\d{4})T([1-4])\.xlsx$", f)
        if m:
            out[(int(m.group(1)), int(m.group(2)))] = leer_cabecera(os.path.join(carpeta, f)).get("generado")
    return out


def faltantes(ticker, hoy):
    """(huecos dentro de la base, trimestres posteriores al último ya cerrados)."""
    tengo = sorted(en_base(ticker))
    if not tengo:
        return [], []
    huecos, q = [], tengo[0]
    while q < tengo[-1]:
        if q not in tengo:
            huecos.append(q)
        q = siguiente(*q)
    nuevos, q = [], siguiente(*tengo[-1])
    while fin_de(*q) < hoy:
        nuevos.append(q)
        q = siguiente(*q)
    return huecos, nuevos


def periodo_de_hecho(h):
    """Trimestre al que corresponde un aviso de envío de información financiera."""
    textos = [h.get("sessionDate") or "", h.get("observation") or ""]
    m = re.search(r"(\d{2})/(\d{2})/(\d{4})", textos[0])
    if m:
        dia, mes, anio = int(m.group(1)), int(m.group(2)), int(m.group(3))
    else:
        m = re.search(r"(\d{1,2})[-\s]+(?:de\s+)?([A-Za-zé]{3})[a-z]*\.?[-\s]+(?:de\s+)?(\d{4})", textos[1])
        if not m or m.group(2).lower()[:3] not in MESES:
            return None
        dia, mes, anio = int(m.group(1)), MESES[m.group(2).lower()[:3]], int(m.group(3))
    for tri, (mm, dd) in config.FIN_TRIMESTRE.items():
        if (mes, dia) == (mm, dd):
            return anio, tri
    return None


def rpj_de(ticker, emisores):
    e = next((x for x in emisores if ticker in (x.get("stock") or [])), None)
    if not e:
        return None
    for m in e.get("memory") or []:
        if m.get("rpjCode"):
            return m["rpjCode"]
    ficha = bvl.emisor(e["companyCode"]) or {}
    return ficha.get("rpjCode")


def avisos_de_eeff(rpj, desde, tipo):
    """Hechos de importancia E05 (presentación de información financiera) con su periodo.
    Se ignoran los avisos del otro tipo de EEFF (individual vs. consolidado)."""
    otro = "individual" if tipo == "Consolidada" else "consolidad"
    out = []
    for h in bvl.hechos(rpj, desde.isoformat(), tamano=60):
        codigos = [c.get("codeHHII") for c in h.get("codes") or []]
        if "E05" not in codigos or otro in (h.get("observation") or "").lower():
            continue
        periodo = periodo_de_hecho(h)
        if not periodo:
            continue
        docs = [bvl.DOCS + d["path"] for d in (h.get("documents") or [])[:1] if d.get("path")]
        out.append({"periodo": periodo, "fecha": (h.get("registerDate") or "")[:10],
                    "titulo": (h.get("observation") or "").strip(), "doc": docs[0] if docs else None})
    return out


def _ruta_unidades(ticker):
    return os.path.join(config.SMV_DIR, ticker, "unidad.json")


def registrar_unidad(ticker, anio, tri, unidad):
    """Guarda la unidad que SMV declara para ese balance ("MILES DE DOLARES")."""
    if not unidad:
        return
    ruta = _ruta_unidades(ticker)
    datos = {}
    if os.path.exists(ruta):
        with open(ruta, encoding="utf-8") as f:
            datos = json.load(f)
    datos[f"{anio}T{tri}"] = unidad
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    with open(ruta, "w", encoding="utf-8") as f:
        json.dump(dict(sorted(datos.items())), f, ensure_ascii=False, indent=1)


def moneda_smv(ticker):
    """(moneda, escala) según lo que SMV declaró en el balance más reciente; None si no se registró."""
    ruta = _ruta_unidades(ticker)
    if not os.path.exists(ruta):
        return None, None
    with open(ruta, encoding="utf-8") as f:
        datos = json.load(f)
    if not datos:
        return None, None
    unidad = datos[max(datos)]
    return ("USD" if "DOLARES" in unidad else "PEN"), unidad.split()[0]


def descargar(ticker, meta, anio, tri, intentos=3):
    """Baja de SMV el Excel oficial del trimestre y lo guarda en data/smv/{TICKER}/."""
    # Un chromedriver antiguo en el PATH (p.ej. de Homebrew) no coincide con el Chrome
    # instalado; sin él, Selenium Manager descarga el controlador correcto.
    os.environ["PATH"] = ":".join(p for p in os.environ.get("PATH", "").split(":")
                                  if p not in ("/usr/local/bin", "/opt/homebrew/bin"))
    from . import smv_fetch  # importa selenium solo cuando hace falta
    destino = os.path.join(config.SMV_DIR, ticker, f"{anio}T{tri}.xlsx")
    for intento in range(1, intentos + 1):
        tmp = tempfile.mkdtemp(prefix="smv_")
        try:
            _, xlsx = smv_fetch.fetch(meta["empresa_smv"], anio, config.TRIMESTRES[tri - 1],
                                      False, tmp, meta["tipo"])
            if xlsx and os.path.exists(xlsx):
                cab = leer_excel(xlsx)["cabecera"]
                if (not misma_empresa(cab.get("empresa"), meta["empresa_smv"])
                        or (cab.get("anio"), cab.get("trimestre")) != (anio, tri)):
                    print(f"    ✗ el archivo descargado es de {cab} — se descarta")
                    return False
                os.makedirs(os.path.dirname(destino), exist_ok=True)
                shutil.move(xlsx, destino)
                registrar_unidad(ticker, anio, tri, smv_fetch.ULTIMA_UNIDAD)
                return True
            print(f"    · {tri}T{anio}: SMV no devolvió el Excel (intento {intento})")
        except Exception as e:  # chromedriver falla de forma intermitente: reintentar
            msg = str(e).splitlines()[0][:140] if str(e) else type(e).__name__
            print(f"    · {tri}T{anio}: {msg} (intento {intento})")
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
        time.sleep(8)
    return False


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--descargar", action="store_true", help="descargar de SMV lo que falte")
    ap.add_argument("--forzar", action="store_true",
                    help="intentar la descarga aunque no haya aviso de presentación en la BVL")
    ap.add_argument("--tickers", nargs="*")
    args = ap.parse_args()

    hoy = datetime.date.today()
    cobertura = cargar_cobertura()
    emisores = bvl.emisores()
    pendientes, ultimos, tocados = {}, [], []

    for ticker, meta in sorted(cobertura.items()):
        if args.tickers and ticker not in args.tickers:
            continue
        huecos, nuevos = faltantes(ticker, hoy)
        base = en_base(ticker)
        rpj = rpj_de(ticker, emisores)
        avisos = avisos_de_eeff(rpj, hoy - datetime.timedelta(days=300), meta["tipo"]) if rpj else []
        avisado = {}
        for a in avisos:
            avisado.setdefault(a["periodo"], a)   # el más reciente de cada periodo
        for periodo, a in sorted(avisado.items(), reverse=True)[:4]:
            ultimos.append({"ticker": ticker, "periodo": f"{periodo[1]}T{periodo[0]}", "fecha": a["fecha"],
                            "titulo": a["titulo"], "doc": a["doc"],
                            "incorporado": bool(base.get(periodo)) and a["fecha"] <= base[periodo]})

        # Si ya hay aviso de un trimestre posterior, los anteriores también están publicados
        tope = max(avisado) if avisado else None
        publicado = lambda q: q in avisado or (tope is not None and q <= tope)
        # Rectificaciones: un aviso posterior a la fecha en que bajamos ese trimestre
        rectificados = [q for q, a in avisado.items() if base.get(q) and a["fecha"] > base[q]]
        por_bajar = list(huecos) + rectificados + [q for q in nuevos if publicado(q) or args.forzar]
        sin_aviso = [q for q in nuevos if not publicado(q)]
        print(f"{ticker}: base hasta {max(base)[1]}T{max(base)[0]} | huecos {len(huecos)} | "
              f"presentados sin incorporar {[f'{t}T{a}' for a, t in nuevos if publicado((a, t))]}"
              + (f" | rectificados {[f'{t}T{a}' for a, t in rectificados]}" if rectificados else "")
              + (f" | aún sin aviso {[f'{t}T{a}' for a, t in sin_aviso]}" if sin_aviso else ""))

        quedan = []
        for anio, tri in por_bajar:
            ok = False
            if args.descargar:
                print(f"  ↓ {ticker} {tri}T{anio} ({meta['tipo']})")
                ok = descargar(ticker, meta, anio, tri)
                print(f"    {'✓ incorporado' if ok else '✗ no disponible'}")
                if ok and ticker not in tocados:
                    tocados.append(ticker)
            if not ok:
                a = avisado.get((anio, tri), {})
                quedan.append({"periodo": f"{tri}T{anio}", "presentado": a.get("fecha"), "doc": a.get("doc")})
        if quedan:
            pendientes[ticker] = quedan

    for ticker in tocados:
        moneda, _ = moneda_smv(ticker)
        if moneda and moneda != cobertura[ticker]["moneda"]:
            print(f"  {ticker}: SMV declara EEFF en {moneda} (estaba {cobertura[ticker]['moneda']}) — corregido")
            cobertura[ticker]["moneda"] = moneda
            with open(config.COBERTURA, "w", encoding="utf-8") as f:
                json.dump(dict(sorted(cobertura.items())), f, ensure_ascii=False, indent=1)
    if tocados:
        for ticker, (n, desde, hasta) in regenerar(cobertura, tocados).items():
            print(f"  {ticker}: {n} trimestres ({desde} → {hasta})")
        base_ahora = {t: en_base(t) for t in tocados}
        for u in ultimos:
            if u["ticker"] in base_ahora:
                tri, anio = u["periodo"].split("T")
                bajado = base_ahora[u["ticker"]].get((int(anio), int(tri)))
                u["incorporado"] = bool(bajado) and u["fecha"] <= bajado

    ultimos.sort(key=lambda u: u["fecha"], reverse=True)
    previo = {}
    if os.path.exists(config.ESTADO):
        with open(config.ESTADO, encoding="utf-8") as f:
            previo = json.load(f)
    if args.tickers:      # corrida parcial: conservar lo demás
        pendientes = {**{k: v for k, v in (previo.get("pendientes") or {}).items() if k not in args.tickers},
                      **pendientes}
        ultimos = sorted(ultimos + [u for u in previo.get("ultimos") or [] if u["ticker"] not in args.tickers],
                         key=lambda u: u["fecha"], reverse=True)
    estado = {"revisado": datetime.datetime.now().astimezone().isoformat(timespec="seconds"),
              "pendientes": pendientes, "ultimos": ultimos[:24]}
    with open(config.ESTADO, "w", encoding="utf-8") as f:
        json.dump(estado, f, ensure_ascii=False, indent=1)
    n_pend = sum(len(v) for v in pendientes.values())
    print(f"\nActualizados: {tocados or 'ninguno'} | pendientes: {n_pend}")
    # Para GitHub Actions: avisa si hay que reconstruir el sitio
    salida = os.environ.get("GITHUB_OUTPUT")
    if salida:
        with open(salida, "a") as f:
            f.write(f"actualizados={len(tocados)}\npendientes={n_pend}\n")


if __name__ == "__main__":
    main()
