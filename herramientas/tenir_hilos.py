"""Tiñe el algodón de web/img para usarlo en la página (hilo guía y barras de los rankings).

    v/bin/python herramientas/tenir_hilos.py web/img      (mismo entorno que cuerdas_blender.py)
"""
import sys
from pathlib import Path
from PIL import Image, ImageOps

D = Path(sys.argv[1])
lineal = lambda h: [(int(h[i:i + 2], 16) / 255) ** 2.2 for i in (1, 3, 5)]


def tenir(im, a, b, escala, brillo=1.5):
    a, b = lineal(a), lineal(b); im = im.convert("RGBA"); r, g, _, al = im.split(); canales = []
    for c in range(3):
        px = [round(255 * min(1, (x := (l / 255) ** 2.2 * brillo * (a[c] + (b[c] - a[c]) * m / 255)) / (1 + .25 * x)) ** (1 / 2.2)) for l, m in zip(r.getdata(), g.getdata())]
        k = Image.new("L", im.size); k.putdata(px); canales.append(k)
    s = Image.merge("RGBA", (*canales, al)).convert("RGBa"); return s.resize((round(im.width * escala), round(im.height * escala)), Image.LANCZOS).convert("RGBA")


acostar = lambda im: ImageOps.mirror(im).rotate(90, expand=True)     # la luz sigue viniendo de arriba
hilo, nudos = Image.open(D / "cuerda.webp"), Image.open(D / "nudos.webp")
celda = lambda col, y0, y1: nudos.crop((col * 144, y0, (col + 1) * 144, y1))
GUIA, BARRA = ("#c98f3c", "#96633a"), ("#4256b8", "#5a6dcc")
for nombre, im, tinte, esc in (
    ("guia", hilo, GUIA, .5), ("guia-nudo", celda(3, 0, 216), GUIA, .5), ("guia-marca", celda(0, 0, 144), BARRA, .5), ("guia-punta", celda(6, 40, 216), GUIA, .5),
    ("barra", acostar(hilo), BARRA, 1 / 3), ("barra-punta", acostar(celda(6, 40, 216)), BARRA, 1 / 3)):
    s = tenir(im, *tinte, esc); s.save(D / f"hilo-{nombre}.webp", quality=90, method=6); print(nombre, s.size, (D / f"hilo-{nombre}.webp").stat().st_size)
