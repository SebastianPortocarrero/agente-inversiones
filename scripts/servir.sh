#!/bin/bash
# Abre el sitio en tu computadora: http://localhost:8000
# Actualiza las huellas de los archivos y pide al navegador que no use copias viejas.
cd "$(dirname "$0")/.." && python3 -m pipeline.sellar && cd web && exec python3 - "${1:-8000}" <<'PY'
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

class Sitio(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-cache"); super().end_headers()

print(f"Quipu en http://localhost:{sys.argv[1]}  (Ctrl+C para cerrar)", flush=True)
try:
    ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), Sitio).serve_forever()
except KeyboardInterrupt:
    pass
PY
