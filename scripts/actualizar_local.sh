#!/bin/bash
# Actualización completa desde tu computadora (necesita Google Chrome instalado):
#   detecta balances nuevos → los descarga de SMV → recalcula → reconstruye el sitio.
# Con --publicar además guarda los cambios y los sube al repositorio (el sitio se publica solo).
set -euo pipefail
cd "$(dirname "$0")/.."

python3 -m pipeline.actualizar --descargar
python3 -m pipeline.verificar
python3 -m pipeline.construir

if [[ "${1:-}" == "--publicar" ]]; then
  git add data web/data
  git diff --cached --quiet || git commit -m "datos: actualización $(date +%F)"
  git push
fi
