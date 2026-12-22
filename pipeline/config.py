"""Rutas y constantes compartidas del pipeline."""
import os

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(RAIZ, "data")
SMV_DIR = os.path.join(DATA, "smv")                  # Excel oficiales de SMV: smv/{TICKER}/{AAAA}T{N}.xlsx
FUND_DIR = os.path.join(DATA, "fundamentos")         # trimestres ya parseados: fundamentos/{TICKER}.json
CACHE_DIR = os.path.join(DATA, "cache")              # respuestas crudas de BVL (no se versiona)
COBERTURA = os.path.join(DATA, "cobertura.json")     # empresas con EEFF de SMV incorporados
CORRECCIONES = os.path.join(DATA, "correcciones.json")   # datos verificados a mano, con su respaldo
ESTADO = os.path.join(DATA, "estado.json")           # bitácora de la última actualización
WEB_DATA = os.path.join(RAIZ, "web", "data")         # JSON que consume el sitio

TRIMESTRES = ["TRIMESTRE I", "TRIMESTRE II", "TRIMESTRE III", "TRIMESTRE IV"]
FIN_TRIMESTRE = {1: (3, 31), 2: (6, 30), 3: (9, 30), 4: (12, 31)}

# Sectores de la BVL que no son empresas operativas (se excluyen del universo)
SECTORES_EXCLUIDOS = {"FI", "ET"}

HISTORIA_DESDE = "2016-01-01"
