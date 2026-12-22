"""Fabrica las texturas de cuerda del hero: algodón de dos cabos, fibra por fibra, en Blender.

No forma parte de la actualización diaria; solo se corre si se quiere cambiar el material:
    uv venv -p 3.11 v && uv pip install -p v/bin/python bpy==4.5.18 pillow
    v/bin/python herramientas/cuerdas_blender.py <carpeta temporal> web/img

Cada textura guarda: R = luz ya calculada (algodón blanco), G = cabo (0 o 1, para teñir cada uno
de un color), A = silueta. El color lo pone el navegador.
"""
import math, random, sys
from pathlib import Path
import bpy
from mathutils import Vector as V
from PIL import Image

TMP, DEST = Path(sys.argv[1]), Path(sys.argv[2])
PX = 24                       # píxeles por unidad; la cuerda mide 2 unidades de ancho
PASO, L = 5.0, 30.0           # avance de una vuelta y largo de la muestra que se repite
MUESTRAS = 96


def marco(pts):
    """Tangente, normal y binormal por transporte paralelo, y longitud acumulada."""
    T = [(pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized() for i in range(len(pts))]
    n = T[0].orthogonal().normalized() if abs(T[0].y) > .9 else (V((0, -1, 0)) - T[0] * T[0].dot(V((0, -1, 0)))).normalized()
    N, S = [n], [0.0]
    for i in range(1, len(pts)):
        n = (n - T[i] * n.dot(T[i])).normalized(); N.append(n); S.append(S[-1] + (pts[i] - pts[i - 1]).length)
    return T, N, [t.cross(n) for t, n in zip(T, N)], S


def material(nombre, cabo, tono, ident):
    m = bpy.data.materials.new(nombre); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    sal = nt.nodes.new("ShaderNodeOutputMaterial")
    if ident:
        e = nt.nodes.new("ShaderNodeEmission"); e.inputs[0].default_value = (cabo, cabo, cabo, 1); nt.links.new(e.outputs[0], sal.inputs[0])
    else:
        p = nt.nodes.new("ShaderNodeBsdfPrincipled"); p.inputs["Base Color"].default_value = (tono, tono, tono, 1)
        p.inputs["Roughness"].default_value = .85; p.inputs["Sheen Weight"].default_value = .35; p.inputs["Specular IOR Level"].default_value = .25
        nt.links.new(p.outputs[0], sal.inputs[0])
    return m


def curva(splines, radio, mat):
    c = bpy.data.curves.new("c", "CURVE"); c.dimensions = "3D"; c.bevel_depth = radio; c.bevel_resolution = 1; c.use_fill_caps = True
    for pts in splines:
        s = c.splines.new("POLY"); s.points.add(len(pts) - 1); s.points.foreach_set("co", [x for p in pts for x in (*p, 1)])
    c.materials.append(mat); bpy.context.collection.objects.link(bpy.data.objects.new("c", c))


def cuerda(pts, ident, cabos=2, radio=1.0, s0=0.0, periodo=None, pelos=1.6, abre=None, semilla=1, paso=PASO):
    """Tuerce `cabos` cabos de ~46 fibras a lo largo de una línea. `abre(s)` separa las fibras (deshilachado)."""
    az = random.Random(semilla); T, N, B, S = marco(pts); per = periodo or L
    rc = radio * (.52 if cabos == 2 else .43); lejos = radio * (.48 if cabos == 2 else .57); esc = radio
    def eje(i, k):
        a = 2 * math.pi * ((S[i] + s0) / paso + k / cabos); return pts[i] + (N[i] * math.cos(a) + B[i] * math.sin(a)) * lejos
    for k in range(cabos):
        cab = k % 2
        curva([[eje(i, k) for i in range(len(pts))]], rc * .84, material("alma", cab, .5, ident))
        grupos = {}
        for f in range(46):
            fase, r0 = az.random() * 6.283, rc * (.86 + .13 * az.random()); o = [(az.choice((1, 2, 3, 5, 7)), az.random() * 6.283) for _ in range(3)]
            linea = []
            for i in range(len(pts)):
                s = S[i] + s0; q = 6.283 * s / per
                a = fase - 2 * math.pi * s / (per / 3) + .22 * math.sin(o[0][0] * q + o[0][1]) + .12 * math.sin(o[1][0] * 3 * q + o[1][1])
                r = r0 * (1 + .07 * math.sin(o[2][0] * 4 * q + o[2][1])) + (abre(S[i]) * (0.4 + (f % 7) / 5) if abre else 0)
                linea.append(eje(i, k) + (N[i] * math.cos(a) + B[i] * math.sin(a)) * r)
            grupos.setdefault(f % 4, []).append(linea)
        for g, ls in grupos.items():
            curva(ls, .055 * esc, material("fibra", cab, (.62, .74, .82, .9)[g], ident))
    # pelusa: fibras sueltas que rompen la silueta
    sueltas = []
    total = S[-1]
    for _ in range(int(pelos * (periodo or total))):
        base, a0, largo, giro, sube = az.random() * (periodo or total), az.random() * 6.283, .7 + 1.5 * az.random(), az.uniform(-1.4, 1.4), az.uniform(.12, .5)
        for d in ((-periodo, 0, periodo) if periodo else (0,)):
            linea = []
            for j in range(9):
                u = j / 8; s = base + d + u * largo - (s0 if periodo else 0)
                if not 0 <= s <= total: continue
                i = min(range(len(S)), key=lambda x: abs(S[x] - s)) if not periodo else min(len(S) - 1, int(s / total * (len(S) - 1)))
                a = a0 + giro * u; r = esc * (.93 + sube * math.sin(u * 2.4)); linea.append(pts[i] + (N[i] * math.cos(a) + B[i] * math.sin(a)) * r)
            if len(linea) > 3: sueltas.append(linea)
    if sueltas: curva(sueltas, .016 * esc, material("pelo", 0, .85, ident))


def escena(ancho, alto, centro=(0, 0)):
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
    sc.render.engine = "CYCLES"; sc.cycles.samples = MUESTRAS; sc.cycles.use_denoising = False; sc.render.film_transparent = True
    sc.view_settings.view_transform = "Standard"; sc.render.image_settings.color_mode = "RGBA"
    sc.render.resolution_x, sc.render.resolution_y = round(ancho * PX), round(alto * PX)
    cam = bpy.data.cameras.new("cam"); cam.type = "ORTHO"; cam.ortho_scale = max(ancho, alto); o = bpy.data.objects.new("cam", cam)
    o.location = (centro[0], -60, centro[1]); o.rotation_euler = (math.pi / 2, 0, 0); sc.collection.objects.link(o); sc.camera = o
    for rot, e, ang in (((math.radians(52), 0, math.radians(-48)), 4.2, 14), ((math.radians(75), 0, math.radians(75)), .9, 30)):   # luz principal arriba a la izquierda y contraluz tenue
        l = bpy.data.lights.new("l", "SUN"); l.energy = e; l.angle = math.radians(ang); q = bpy.data.objects.new("l", l); q.rotation_euler = rot; sc.collection.objects.link(q)
    w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1); w.node_tree.nodes["Background"].inputs[1].default_value = .16


def hacer(nombre, ancho, alto, construir, centro=(0, 0)):
    capas = []
    for ident in (False, True):
        escena(ancho, alto, centro); construir(ident); f = TMP / f"{nombre}-{int(ident)}.png"
        if ident: bpy.context.scene.cycles.samples = 16; bpy.context.scene.view_settings.view_transform = "Raw"
        bpy.context.scene.render.filepath = str(f.resolve()); bpy.ops.render.render(write_still=True); capas.append(Image.open(f).convert("RGBA"))
    luz, ident = capas; r = luz.convert("RGB").convert("L"); g = ident.getchannel("R")
    im = Image.merge("RGBA", (r, g, Image.new("L", luz.size), luz.getchannel("A"))); im.save(TMP / f"{nombre}.png"); return im


def recta(a, b, n): return [a.lerp(b, i / (n - 1)) for i in range(n)]
def suavizar(p, veces=3):
    for _ in range(veces): p = [p[0]] + [(p[i - 1] + p[i] * 2 + p[i + 1]) / 4 for i in range(1, len(p) - 1)] + [p[-1]]
    return p
def aro(incl, rx, z, giro=0, fases=(0, 6.283), n=70):
    """Vuelta de cuerda alrededor del eje vertical, inclinada `incl` radianes."""
    out = []
    for i in range(n):
        t = fases[0] + (fases[1] - fases[0]) * i / (n - 1); out.append(V((rx * math.cos(t), rx * math.sin(t), z + math.tan(incl) * rx * math.cos(t) + giro * t / 6.283)))
    return out


def tramo(ident, alto): cuerda(recta(V((0, 0, alto)), V((0, 0, -alto)), 160), ident, pelos=.6)
def largo(n):                 # nudo largo: n vueltas apretadas
    def f(ident):
        tramo(ident, n + 4); z = n * .93; pts = []
        for i in range(60 * n + 1):
            t = 6.283 * i / 60 - 1.2; pts.append(V((1.62 * math.cos(t), 1.62 * math.sin(t), z - 1.86 * i / 60 + .1 * math.sin(t * .37))))
        cuerda(pts, ident, radio=.98, s0=1.3, semilla=n)
    return f
def simple(ident):            # nudo simple
    tramo(ident, 6); cuerda(aro(.42, 1.7, .55, -.9, (-.6, 6.6)), ident, semilla=8); cuerda(aro(-.62, 1.55, -.75, .3, (-.3, 6.2)), ident, radio=.95, s0=2, semilla=9)
def ocho(ident):              # nudo en ocho
    tramo(ident, 7); cuerda(aro(.72, 1.75, 1.0, 0, (0, 6.4)), ident, semilla=11); cuerda(aro(-.72, 1.9, -.2, 0, (0, 6.4)), ident, s0=2, semilla=12); cuerda(aro(.3, 1.55, -1.9, 0, (0, 6.4)), ident, radio=.9, s0=1, semilla=13)
def punta(ident):             # remate deshilachado
    cuerda(recta(V((0, 0, 9)), V((0, 0, -.2)), 90), ident, pelos=.6); cuerda(aro(.35, 1.35, 1.2, -.7, (-.6, 6.6)), ident, radio=.85, semilla=21)
    p = suavizar([V((.10 * math.sin(i * .16), 0, .6 - i * .1)) for i in range(48)]); cuerda(p, ident, abre=lambda s: .055 * max(0, s - .4) ** 1.7, pelos=5, semilla=22)
def lazada(ident):            # alondra que abraza el cordón principal
    for x0 in (-1.02, 1.02):
        cuerda([V((x0 + .12 * math.sin(t), -2.75 * math.cos(t), 2.75 * math.sin(t))) for t in [(-2.2 + 4.4 * i / 80) for i in range(81)]], ident, semilla=int(31 + x0))
    cuerda(suavizar([V((-2.0 + 4.0 * i / 50, -2.7 - .9 * math.sin(math.pi * i / 50), -1.9 + .35 * math.sin(math.pi * i / 50))) for i in range(51)]), ident, radio=.9, semilla=33)
    cuerda(recta(V((0, -1.6, -1.4)), V((0, 0, -9)), 80), ident, pelos=.6, semilla=34)


if __name__ == "__main__":
    TMP.mkdir(parents=True, exist_ok=True); DEST.mkdir(parents=True, exist_ok=True)
    pp = lambda a, b, n: recta(V(a), V(b), n)
    hilo = hacer("hilo", 4, L, lambda i: cuerda(pp((0, 0, 40), (0, 0, -20), 720), i, periodo=L), (0, 0))
    hilo.save(DEST / "cuerda.webp", lossless=True)
    # el cordón principal se hace vertical y se gira: así la luz cae siempre de arriba
    cordon = hacer("cordon", L, 7, lambda i: cuerda(pp((-30, 0, 0), (30, 0, 0), 600), i, cabos=4, radio=2.1, periodo=L, paso=10.0, pelos=4))
    cordon.save(DEST / "cordon.webp", lossless=True)
    piezas = [("simple", 6, 6, simple), ("ocho", 6, 9, ocho), *[(f"largo{n}", 6, 2 * n + 3, largo(n)) for n in (2, 3, 4, 5)], ("punta", 6, 9, punta), ("lazada", 6, 9, lazada)]
    centros = {"punta": (0, -.8), "lazada": (0, -.5)}
    ims = [(n, hacer(n, a, h, f, centros.get(n, (0, 0)))) for n, a, h, f in piezas]
    atlas = Image.new("RGBA", (6 * PX * len(ims), 13 * PX))
    for i, (n, im) in enumerate(ims): atlas.paste(im, (i * 6 * PX, 0)); print(n, im.size)
    atlas.save(DEST / "nudos.webp", lossless=True)
