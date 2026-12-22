"""
Incorpora Excel oficiales de SMV a la base del proyecto y regenera los JSON de fundamentos.

    python3 -m pipeline.importar --desde ~/stock-analyst-data     # importa SMV_*.xlsx sueltos
    python3 -m pipeline.importar                                  # solo re-parsea data/smv/

Cada archivo se identifica por su PROPIA cabecera (Empresa / Año / Periodo), no por
el nombre del archivo: así un archivo mal nombrado nunca contamina a otra empresa.
"""
import argparse
import glob
import json
import os
import shutil
import unicodedata

from . import config
from .smv_parser import leer_excel


def _clave(s):
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().upper()
    return "".join(c for c in s if c.isalnum())


def cargar_cobertura():
    with open(config.COBERTURA, encoding="utf-8") as f:
        return json.load(f)


def ticker_de_empresa(empresa, cobertura):
    for ticker, meta in cobertura.items():
        if misma_empresa(empresa, meta["empresa_smv"]):
            return ticker
    return None


def misma_empresa(cabecera, razon_social):
    """La cabecera del Excel a veces trae el nombre largo y el corto juntos
    ("UNACEM CORP SOCIEDAD ANONIMA ABIERTA - UNACEM CORP S.A.A.")."""
    a, b = _clave(cabecera), _clave(razon_social)
    return bool(a and b) and (a == b or b in a)


def importar_desde(carpeta, cobertura):
    """Copia a data/smv/{TICKER}/{AAAA}T{N}.xlsx los Excel de SMV hallados en `carpeta`."""
    nuevos = 0
    for ruta in sorted(glob.glob(os.path.join(os.path.expanduser(carpeta), "*.xlsx"))):
        try:
            cab = leer_excel(ruta)["cabecera"]
        except Exception:
            continue
        if not (cab.get("empresa") and cab.get("anio") and cab.get("trimestre")):
            continue
        ticker = ticker_de_empresa(cab["empresa"], cobertura)
        if not ticker:
            continue
        destino = os.path.join(config.SMV_DIR, ticker, f"{cab['anio']}T{cab['trimestre']}.xlsx")
        if os.path.exists(destino):
            continue
        os.makedirs(os.path.dirname(destino), exist_ok=True)
        shutil.copy2(ruta, destino)
        nuevos += 1
    return nuevos


def regenerar(cobertura, tickers=None):
    """Parsea todos los Excel de data/smv/ y escribe data/fundamentos/{TICKER}.json."""
    os.makedirs(config.FUND_DIR, exist_ok=True)
    resumen = {}
    for ticker, meta in sorted(cobertura.items()):
        if tickers and ticker not in tickers:
            continue
        trimestres = []
        for ruta in sorted(glob.glob(os.path.join(config.SMV_DIR, ticker, "*.xlsx"))):
            r = leer_excel(ruta)
            cab = r["cabecera"]
            if not misma_empresa(cab.get("empresa"), meta["empresa_smv"]):
                print(f"  ⚠ {ruta}: el archivo dice '{cab.get('empresa')}', se omite")
                continue
            trimestres.append({"anio": cab["anio"], "trimestre": cab["trimestre"],
                               "label": f"{cab['trimestre']}T{cab['anio']}",
                               "orden": cab["anio"] * 4 + cab["trimestre"] - 1,
                               "datos": r["datos"], "acumulado": r["acumulado"],
                               "acumulado_previo": r["acumulado_previo"]})
        trimestres.sort(key=lambda t: t["orden"])
        salida = {"ticker": ticker, "empresa": meta["empresa_smv"], "tipo_eeff": meta["tipo"],
                  "moneda": meta["moneda"],
                  "unidad": "millones de la moneda de los EEFF (SMV publica en miles)",
                  "fuente": "SMV — Superintendencia del Mercado de Valores (EEFF oficiales)",
                  "trimestres": trimestres}
        with open(os.path.join(config.FUND_DIR, f"{ticker}.json"), "w", encoding="utf-8") as f:
            json.dump(salida, f, ensure_ascii=False, indent=1)
        resumen[ticker] = (len(trimestres), trimestres[0]["label"] if trimestres else "-",
                           trimestres[-1]["label"] if trimestres else "-")
    return resumen


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--desde", help="Carpeta con Excel de SMV a incorporar")
    args = ap.parse_args()
    cobertura = cargar_cobertura()
    if args.desde:
        print(f"Importados {importar_desde(args.desde, cobertura)} archivo(s) nuevos")
    for ticker, (n, desde, hasta) in regenerar(cobertura).items():
        print(f"  {ticker:10s} {n:3d} trimestres  {desde} → {hasta}")


if __name__ == "__main__":
    main()
