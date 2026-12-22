"""Pone en web/index.html la huella de cada archivo de estilo y de código (js/x.js?v=huella).

Sin esto, un navegador puede mezclar una copia guardada de un archivo con la versión nueva de otro y
la página se queda en «Cargando…». Los `import` entre módulos se redirigen con un import map, así que
el código no lleva versiones escritas a mano.

    python3 -m pipeline.sellar            actualiza index.html (repetirlo sin cambios no lo modifica)
    python3 -m pipeline.sellar --revisar  solo avisa si falta actualizarlo
"""
import hashlib
import json
import re
import sys
from pathlib import Path

WEB = Path(__file__).resolve().parent.parent / "web"


def sellado(web=WEB):
    huella = lambda ruta: f"{ruta}?v={hashlib.sha256((web / ruta).read_bytes()).hexdigest()[:10]}"
    html = (web / "index.html").read_text(encoding="utf-8")
    html = re.sub(r'href="(css/[\w-]+\.css)(?:\?v=\w+)?"', lambda m: f'href="{huella(m[1])}"', html)
    html = re.sub(r'src="(js/app\.js)(?:\?v=\w+)?"', lambda m: f'src="{huella(m[1])}"', html)
    modulos = sorted(p.relative_to(web).as_posix() for p in (web / "js").rglob("*.js") if p.name != "app.js")
    mapa = json.dumps({"imports": {f"./{m}": f"./{huella(m)}" for m in modulos}}, separators=(",", ":"))
    html, n = re.subn(r'<script type="importmap">.*?</script>', lambda _: f'<script type="importmap">{mapa}</script>', html, flags=re.S)
    if n != 1:
        raise SystemExit("web/index.html debe tener un solo <script type=\"importmap\">")
    return html


if __name__ == "__main__":
    nuevo, archivo = sellado(), WEB / "index.html"
    if nuevo == archivo.read_text(encoding="utf-8"):
        print("Huellas al día")
    elif "--revisar" in sys.argv:
        raise SystemExit("Huellas desactualizadas: corre python3 -m pipeline.sellar")
    else:
        archivo.write_text(nuevo, encoding="utf-8"); print("Huellas actualizadas")
