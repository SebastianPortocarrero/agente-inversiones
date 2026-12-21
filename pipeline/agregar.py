"""
Agrega una empresa a la cobertura completa (EEFF de SMV) y descarga su historia.

    python3 -m pipeline.agregar VOLCABC1 "VOLCAN COMPAÑIA MINERA S.A.A." --moneda USD
    python3 -m pipeline.agregar INRETC1 "INRETAIL PERU CORP." --anios 3

  nemónico       el de la acción principal en la BVL
  razón social   EXACTA como aparece en el portal de SMV (si no coincide, no la encuentra)
  --tipo         Consolidada (por defecto) o Individual si no tiene subsidiarias
  --moneda       moneda en que la empresa presenta sus EEFF: PEN (por defecto) o USD
  --anios        años de historia a descargar (por defecto 5 = 20 trimestres, ~15 minutos)

Después: python3 -m pipeline.verificar && python3 -m pipeline.construir
"""
import argparse
import datetime
import json

from . import config
from .actualizar import descargar, en_base, fin_de
from .importar import cargar_cobertura, regenerar


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("ticker")
    ap.add_argument("empresa")
    ap.add_argument("--tipo", default="Consolidada", choices=["Consolidada", "Individual"])
    ap.add_argument("--moneda", default="PEN", choices=["PEN", "USD"])
    ap.add_argument("--anios", type=int, default=5)
    args = ap.parse_args()

    ticker = args.ticker.upper()
    cobertura = cargar_cobertura()
    meta = cobertura.get(ticker) or {"empresa_smv": args.empresa, "tipo": args.tipo, "moneda": args.moneda}
    cobertura[ticker] = meta
    with open(config.COBERTURA, "w", encoding="utf-8") as f:
        json.dump(dict(sorted(cobertura.items())), f, ensure_ascii=False, indent=1)

    hoy = datetime.date.today()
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
            if bajados == 0 and fallidos >= 3:
                raise SystemExit("Tres intentos sin resultado: revisa la razón social exacta en smv.gob.pe "
                                 "y el tipo (Consolidada / Individual).")
    for t, (n, desde, hasta) in regenerar(cobertura, [ticker]).items():
        print(f"{t}: {n} trimestres ({desde} → {hasta}). Ahora corre: python3 -m pipeline.verificar && python3 -m pipeline.construir")


if __name__ == "__main__":
    main()
