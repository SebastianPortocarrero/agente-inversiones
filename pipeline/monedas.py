"""
Confirma en qué moneda presenta sus estados financieros cada empresa cubierta.

    python3 -m pipeline.monedas            # fuente definitiva: lo que declara la página de SMV
    python3 -m pipeline.monedas --rapido   # sin navegador: capital del balance vs capital en la BVL

La página de detalle de SMV encabeza cada estado con "( EN MILES DE SOLES )" o
"( EN MILES DE DOLARES )". Las descargas nuevas ya guardan ese dato; este comando lo
completa para los balances que se bajaron antes (una visita por empresa, ~30 segundos).
"""
import json
import os
import sys

from . import config
from .actualizar import en_base, moneda_smv, registrar_unidad
from .agregar import moneda_por_capital
from .importar import cargar_cobertura, regenerar


def main():
    rapido = "--rapido" in sys.argv
    solo = [a.upper() for a in sys.argv[1:] if not a.startswith("--")]
    cobertura = cargar_cobertura()
    cambiados, sin_dato = [], []
    for ticker, meta in sorted(cobertura.items()):
        if solo and ticker not in solo:
            continue
        moneda, escala = moneda_smv(ticker)
        origen = "SMV"
        if not moneda and not rapido:
            os.environ["PATH"] = ":".join(p for p in os.environ.get("PATH", "").split(":")
                                          if p not in ("/usr/local/bin", "/opt/homebrew/bin"))
            from . import smv_fetch
            anio, tri = max(en_base(ticker))
            for intento in range(2):
                try:
                    unidad = smv_fetch.leer_unidad(meta["empresa_smv"], anio, config.TRIMESTRES[tri - 1], meta["tipo"])
                    registrar_unidad(ticker, anio, tri, unidad)
                    break
                except Exception as e:
                    print(f"  · {ticker}: {str(e).splitlines()[0][:90]} (intento {intento + 1})")
            moneda, escala = moneda_smv(ticker)
        if not moneda:
            moneda, motivo = moneda_por_capital(ticker)
            origen = "capital"
        if not moneda:
            sin_dato.append(ticker)
            print(f"{ticker:10s} {meta['moneda']}  (sin confirmar)")
            continue
        aviso = "" if escala in (None, "MILES") else f"  ⚠ SMV declara {escala}: el lector asume miles"
        if moneda != meta["moneda"]:
            print(f"{ticker:10s} {meta['moneda']} → {moneda}  [{origen}]{aviso}")
            meta["moneda"] = moneda
            cambiados.append(ticker)
        else:
            print(f"{ticker:10s} {moneda}  ✓ [{origen}]{aviso}")
    if cambiados:
        with open(config.COBERTURA, "w", encoding="utf-8") as f:
            json.dump(dict(sorted(cobertura.items())), f, ensure_ascii=False, indent=1)
        regenerar(cobertura, cambiados)
    print(f"\nCorregidas: {cambiados or 'ninguna'} | sin confirmar: {sin_dato or 'ninguna'}")


if __name__ == "__main__":
    main()
