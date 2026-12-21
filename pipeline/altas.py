"""
Traslado de altas entre máquinas (lo usa el flujo "Agregar empresas" de GitHub, que
descarga cada empresa en un servidor distinto y luego las reúne para publicar).

    python3 -m pipeline.altas exportar TICKER CARPETA     # empaqueta lo descargado de una empresa
    python3 -m pipeline.altas incorporar CARPETA          # reúne todos los paquetes hallados

Al incorporar se comprueba cada empresa: si algún balance no cuadra (activos ≠ pasivos +
patrimonio) esa empresa se deja fuera y las demás siguen su curso.
"""
import glob
import json
import os
import shutil
import sys

from . import config
from .importar import cargar_cobertura, regenerar
from .smv_parser import leer_excel


def exportar(ticker, destino):
    cobertura = cargar_cobertura()
    if ticker not in cobertura:
        sys.exit(f"{ticker} no está en data/cobertura.json")
    origen = os.path.join(config.SMV_DIR, ticker)
    if not glob.glob(os.path.join(origen, "*.xlsx")):
        sys.exit(f"{ticker}: no hay estados financieros descargados")
    os.makedirs(destino, exist_ok=True)
    shutil.copytree(origen, os.path.join(destino, "smv"), dirs_exist_ok=True)
    with open(os.path.join(destino, "alta.json"), "w", encoding="utf-8") as f:
        json.dump({"ticker": ticker, **cobertura[ticker]}, f, ensure_ascii=False)
    print(f"{ticker}: {len(os.listdir(os.path.join(destino, 'smv')))} archivos empaquetados")


def cuadra(carpeta):
    """True si todos los balances del paquete cumplen activos = pasivos + patrimonio."""
    for ruta in sorted(glob.glob(os.path.join(carpeta, "*.xlsx"))):
        d = leer_excel(ruta)["datos"]
        activos = d["activos_totales"]
        if not activos or abs(activos - d["total_pasivos"] - d["patrimonio"]) > 0.005 * activos:
            return False, os.path.basename(ruta)
    return True, None


def incorporar(carpeta):
    cobertura = cargar_cobertura()
    nuevas, fuera = [], []
    for ficha in sorted(glob.glob(os.path.join(carpeta, "**", "alta.json"), recursive=True)):
        with open(ficha, encoding="utf-8") as f:
            alta = json.load(f)
        ticker = alta.pop("ticker")
        paquete = os.path.join(os.path.dirname(ficha), "smv")
        ok, malo = cuadra(paquete)
        if not ok:
            fuera.append(f"{ticker} (no cuadra {malo})")
            continue
        shutil.copytree(paquete, os.path.join(config.SMV_DIR, ticker), dirs_exist_ok=True)
        cobertura[ticker] = alta
        nuevas.append(ticker)
    with open(config.COBERTURA, "w", encoding="utf-8") as f:
        json.dump(dict(sorted(cobertura.items())), f, ensure_ascii=False, indent=1)
    for t, (n, desde, hasta) in regenerar(cobertura, nuevas).items():
        print(f"  {t}: {n} trimestres ({desde} → {hasta})")
    print(f"Incorporadas: {nuevas or 'ninguna'}" + (f" | descartadas: {fuera}" if fuera else ""))
    salida = os.environ.get("GITHUB_OUTPUT")
    if salida:
        with open(salida, "a") as f:
            f.write(f"incorporadas={' '.join(nuevas)}\n")
    if not nuevas:
        sys.exit("No se incorporó ninguna empresa.")


if __name__ == "__main__":
    if len(sys.argv) == 4 and sys.argv[1] == "exportar":
        exportar(sys.argv[2].upper(), sys.argv[3])
    elif len(sys.argv) == 3 and sys.argv[1] == "incorporar":
        incorporar(sys.argv[2])
    else:
        sys.exit(__doc__)
