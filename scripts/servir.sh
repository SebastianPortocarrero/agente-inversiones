#!/bin/bash
# Abre el sitio en tu computadora: http://localhost:8000
cd "$(dirname "$0")/../web" && exec python3 -m http.server "${1:-8000}"
