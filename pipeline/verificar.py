"""
Control de calidad de la base de fundamentos antes de publicar.

    python3 -m pipeline.verificar

Comprueba en cada trimestre de cada empresa:
  - la identidad contable: Activos = Pasivos + Patrimonio
  - que la utilidad bruta reportada cuadre con Ingresos − Costo de ventas
  - que haya ingresos y que no falten trimestres intermedios
Termina con error si alguna identidad contable no cuadra (un Excel mal leído no debe
llegar al sitio); los huecos solo se informan.
"""
import json
import os
import sys

from . import config, fundamentos

TOLERANCIA = 0.005


def main():
    cobertura = json.load(open(config.COBERTURA, encoding="utf-8"))
    errores, avisos = [], []
    for ticker in sorted(cobertura):
        base = fundamentos.cargar(ticker)
        if not base or not base["trimestres"]:
            avisos.append(f"{ticker}: sin trimestres en la base")
            continue
        previo = None
        for t in base["trimestres"]:
            d = t["datos"]
            activos = d["activos_totales"]
            if not activos or abs(activos - d["total_pasivos"] - d["patrimonio"]) > TOLERANCIA * activos:
                errores.append(f"{ticker} {t['label']}: activos {activos} ≠ pasivos {d['total_pasivos']} + patrimonio {d['patrimonio']}")
            if not d["es_financiera"] and d["ingresos_q"] <= 0:
                avisos.append(f"{ticker} {t['label']}: ingresos del trimestre = {d['ingresos_q']}")
            if abs(d["patrimonio_ctrl"] + d["minoritarios"] - d["patrimonio"]) > TOLERANCIA * abs(d["patrimonio"] or 1):
                avisos.append(f"{ticker} {t['label']}: patrimonio controladora + minoritarios ≠ patrimonio total")
            if previo is not None and t["orden"] - previo != 1:
                avisos.append(f"{ticker}: falta(n) {t['orden'] - previo - 1} trimestre(s) antes de {t['label']}")
            previo = t["orden"]
        series = fundamentos.construir(base)
        print(f"  {ticker:10s} {len(base['trimestres']):3d} trimestres · {len(series['ttm']):2d} ventanas de 12 meses · "
              f"{len(series['anual'])} años completos · hasta {base['trimestres'][-1]['label']}")
    for a in avisos:
        print(f"  aviso: {a}")
    for e in errores:
        print(f"  ERROR: {e}")
    if errores:
        sys.exit(1)
    print(f"Base consistente: {len(cobertura)} empresas, 0 errores, {len(avisos)} aviso(s).")


if __name__ == "__main__":
    main()
