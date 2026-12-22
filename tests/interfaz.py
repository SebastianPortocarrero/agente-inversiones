"""Prueba de la interfaz: pulsa los botones en un Chrome real y comprueba qué pasa.
   scripts/servir.sh   (en otra terminal)
   python3 tests/interfaz.py [parte] [http://localhost:8000]
   Partes: hero, menus, ficha, movil. Sin parte corre las cuatro a la vez."""
import subprocess, sys, time
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.common.action_chains import ActionChains
from selenium.webdriver.support.ui import WebDriverWait

PARTES = ("hero", "menus", "ficha", "movil")
arg = sys.argv[1:]
PARTE = arg.pop(0) if arg and arg[0] in PARTES else None
if not PARTE:
    if subprocess.run([sys.executable, "-m", "pipeline.sellar", "--revisar"], cwd=__file__.rsplit("/", 2)[0] if "/" in __file__ else "..").returncode: sys.exit(1)
    ps = [subprocess.Popen([sys.executable, __file__, p, *arg]) for p in PARTES]
    sys.exit(max([p.wait() for p in ps]))
BASE = (arg[0] if arg else "http://localhost:8000").rstrip("/") + "/index.html"
o = webdriver.ChromeOptions()
o.add_argument("--headless=new"); o.add_argument("--window-size=1360,900")
o.set_capability("goog:loggingPrefs", {"browser": "ALL"})
d = webdriver.Chrome(options=o)
fallos, n = [], 0
q = lambda s: d.find_element(By.CSS_SELECTOR, s)
qq = lambda s: d.find_elements(By.CSS_SELECTOR, s)
js = d.execute_script
hash_ = lambda: js("return location.hash")


def ok(nombre, cond, seg=5):
    global n
    n += 1
    try:
        WebDriverWait(d, seg, 0.1).until(lambda _: cond())
    except Exception:
        fallos.append(nombre); print("  FALLA", nombre, hash_())


def ir(h, sel="main h1"):
    js("location.hash=arguments[0]", h)
    WebDriverWait(d, 8, 0.1).until(lambda _: hash_() == h and qq(sel))
    time.sleep(0.15)


try:
    d.get(BASE); WebDriverWait(d, 15).until(lambda _: qq(".ranking li a"))
    if PARTE == "hero":
        # hero
        c = q("#heroe-q"); c.send_keys("ferrey")
        ok("autocompletado", lambda: "FERREYC1" in q("#heroe-sug").text)
        ok("la búsqueda enciende su cuerda", lambda: "Ferreycorp" in q(".telon-rotulo").text)
        q(".heroe .primario").click(); ok("botón Buscar", lambda: hash_() == "#/accion/FERREYC1")
        ir("#/", ".ranking li a"); c = q("#heroe-q"); c.send_keys("minsur", Keys.ENTER); ok("Enter busca", lambda: "MINSUR" in hash_())
        ir("#/", ".ranking li a"); c = q("#heroe-q"); c.send_keys("banco", Keys.ARROW_DOWN)
        ok("flecha abajo", lambda: "sel" in qq("#heroe-sug a")[1].get_attribute("class"))
        c.send_keys(Keys.ESCAPE); ok("Escape cierra", lambda: not q("#heroe-sug").is_displayed())
        c.clear(); c.send_keys("zzzz"); ok("sin resultados", lambda: "Ninguna empresa" in q("#heroe-sug").text)
        c.clear(); q(".heroe .primario").click(); ok("Buscar vacío enfoca", lambda: js("return document.activeElement.id") == "heroe-q")
        qq(".buscados a.ficha")[0].click(); ok("chip más negociadas", lambda: hash_().startswith("#/accion/"))
        ir("#/", ".ranking li a"); q(".avanzada").click(); ok("búsqueda avanzada", lambda: hash_() == "#/acciones" and qq("#tabla tbody tr"))
        ir("#/", ".ranking li a")
        x0 = q(".cinta-pista").rect["x"]; time.sleep(0.4); ok("la cinta se mueve", lambda: q(".cinta-pista").rect["x"] != x0)
        ActionChains(d).move_to_element(q(".cinta")).perform(); time.sleep(0.2)
        ok("la cinta se detiene al pasar", lambda: js("return document.querySelector('.cinta-pista').getAnimations()[0].playbackRate") == 0)
        js("document.querySelector('.cinta a').click()"); ok("enlace de la cinta", lambda: hash_().startswith("#/accion/"))
        ir("#/", ".ranking li a")
        r = q(".heroe canvas").rect; ActionChains(d).move_to_element_with_offset(q(".heroe canvas"), int(-r["width"] / 2 + 60), int(-r["height"] / 4)).perform()
        ok("cuerda muestra empresa", lambda: q(".telon-rotulo").is_displayed() and q(".telon-rotulo .n").text)
        ActionChains(d).click().perform(); ok("cuerda abre ficha", lambda: hash_().startswith("#/accion/"))
        # sectores y rankings
        ir("#/", ".ranking li a"); antes = q("#rankings").text; js("document.querySelector('[data-sec]').scrollIntoView({block:'center',behavior:'instant'})"); time.sleep(0.2); qq("[data-sec]")[1].click(); ok("píldora de sector", lambda: q("#rankings").text != antes)
        for i in range(6):
            ir("#/", ".ranking li a"); antes = q("#rankings ol").text; js("document.querySelectorAll('[data-rank]')[arguments[0]].click()", i)
            if i: ok(f"cambia al ranking {i + 1}", lambda: q("#rankings ol").text != antes and qq("[data-rank]")[i].get_attribute("aria-pressed") == "true")
            time.sleep(0.3); js("document.querySelector('.ranking .mas').click()")
            ok(f"ranking completo {i + 1}", lambda: hash_().startswith("#/rankings/") and qq("tbody tr"))
        ok("ranking conserva sector", lambda: "sector=Mineras" in hash_())
    if PARTE == "menus":
        # menús: cada enlace
        ir("#/", ".ranking li a")
        total = len(qq(".hoja a"))
        for i in range(total):
            a = qq(".hoja a")[i]; m = a.find_element(By.XPATH, "../.."); destino = a.get_attribute("href").split("#")[1]
            ActionChains(d).move_to_element(m).perform()
            ok(f"menú abre {i}", a.is_displayed); a.click()
            ok(f"menú → {destino}", lambda: hash_() == "#" + destino and qq("main h1") and "No se pudo" not in q("main").text)
            ActionChains(d).move_to_element(q("main")).perform()
        # menú con teclado
        b = q(".menu > button"); js("arguments[0].focus()", b); time.sleep(0.5); b.send_keys(Keys.ENTER); ok("menú con teclado", lambda: q(".hoja a").is_displayed())
        # paleta
        q("[data-paleta]").click(); ok("lupa abre paleta", lambda: q("#paleta").is_displayed() and qq("#sugerencias a"))
        q("#buscar").send_keys("alicorp", Keys.ENTER); ok("paleta navega", lambda: "ALICOR" in hash_() and not q("#paleta").is_displayed())
        ActionChains(d).key_down(Keys.CONTROL).send_keys("k").key_up(Keys.CONTROL).perform(); ok("Ctrl+K", lambda: q("#paleta").is_displayed())
        q("#buscar").send_keys(Keys.ESCAPE); ok("Esc cierra paleta", lambda: not q("#paleta").is_displayed())
        # tema
        t = js("return document.documentElement.dataset.theme"); q("#tema").click(); ok("tema", lambda: js("return document.documentElement.dataset.theme") != t); q("#tema").click()
    if PARTE == "ficha":
        # ficha
        ir("#/accion/FERREYC1", "#b-fav"); q("#b-fav").click(); ok("favorito", lambda: "En favoritos" in q("#b-fav").text and q("#n-fav").text == "1")
        q("#b-comp").click(); ok("compartir avisa", lambda: qq(".brindis"))
        anclas = [a.get_attribute("data-ancla") for a in qq("[data-ancla]")]
        for a in anclas:
            js("document.querySelector(arguments[0]).click()", f"[data-ancla={a}]"); time.sleep(0.1)
            ok(f"pestaña {a}", lambda: -5 < js("return document.getElementById(arguments[0]).getBoundingClientRect().top", a) < 700)
        js("scrollTo({top:0,behavior:'instant'})")
        for b in qq("#cotizacion .segmento button"):
            js("arguments[0].click()", b); ok("periodo " + b.text, lambda: b.get_attribute("aria-pressed") == "true" and qq("#cot-lienzo svg"))
        js("document.querySelector('.ind').click()"); ok("panel de indicador", lambda: "Fórmula" in q("#panel").get_attribute("textContent"))
        d.switch_to.active_element.send_keys(Keys.ESCAPE); ok("Esc cierra panel", lambda: "abierto" not in q("#panel").get_attribute("class"))
        js("[...document.querySelectorAll('.acciones-ficha a')][0].click()"); ok("comparar", lambda: hash_() == "#/comparar/FERREYC1" and "FERREYC1" in q("main").text)
        q("#c-buscar").send_keys("alicorp", Keys.ENTER); ok("comparar agrega", lambda: "," in hash_() and len(qq("[data-quitar]")) == 2)
        qq("[data-quitar]")[0].click(); ok("comparar quita", lambda: len(qq("[data-quitar]")) == 1)
        # favoritos y cartera
        ir("#/favoritos"); ok("favoritos lista", lambda: "FERREYC1" in q("main").text); q("[data-q]").click(); ok("favoritos quita", lambda: "Aún no tienes" in q("main").text)
        ir("#/cartera", ".form-cartera")
        q("[name=t]").send_keys("ferreyc1"); q("[name=c]").send_keys("100"); q("[name=p]").send_keys("4"); q(".form-cartera .primario").click()
        ok("cartera agrega", lambda: "FERREYC1" in q("#cart").text)
        q("[name=t]").send_keys("NOEXISTE"); q("[name=c]").send_keys("1"); q("[name=p]").send_keys("1"); q(".form-cartera .primario").click(); ok("cartera valida", lambda: "No existe" in q(".brindis").text)
        d.refresh(); ok("cartera persiste", lambda: "FERREYC1" in q("#cart").text, 10); q("#cart .quitar").click(); ok("cartera quita", lambda: "Agrega tu primera" in q("#cart").text)
        ir("#/dividendos"); q("[data-g=pasados]").click(); ok("calendario pasados", lambda: len(qq("tbody tr")) > 5)
        ir("#/acciones", "#tabla"); js("document.querySelector('th[data-k=pl]').click()"); ok("ordenar tabla", lambda: q("th[data-k=pl]").get_attribute("aria-sort") == "ascending")
        ir("#/sistema")
        # hilo guía: un nudo por título y llega hasta el final; ninguna barra se sale de su gráfico
        for h in ("#/accion/CREDITC1", "#/validacion", "#/rankings/roe", "#/cartera", "#/"):
            ir(h); time.sleep(0.4); js("scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'})")
            ok(f"hilo en {h}", lambda: js("const c=document.querySelector('.hilada'),t=[...c.querySelectorAll('h1,h2')].filter(x=>x.offsetParent).length;return document.querySelectorAll('.guia').length===1&&t>0&&c.querySelectorAll('.guia b.atado').length===t"), 6)
        punta = "const g=document.querySelector('.guia');return g.querySelector('i').getBoundingClientRect().bottom"
        for h in ("#/accion/CREDITC1", "#/"):
            ir(h); time.sleep(0.4); js("scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'})"); ok("hilo abajo " + h, lambda: js("return [...document.querySelectorAll('.guia b')].every(b=>b.classList.contains('atado'))"), 6)
            js("scrollTo({top:document.documentElement.scrollHeight*0.4,behavior:'instant'})")
            ok("el hilo sube con la pantalla " + h, lambda: 0 < js(punta) < js("return innerHeight") and js("return document.querySelectorAll('.guia b:not(.atado)').length") > 0, 6)
        # ficha en paños: selector de gráficos (clic y teclado), tabla que sigue al periodo y filas plegadas
        ir("#/accion/ALICORC1", "#res-op1"); js("document.querySelector('#res-graf').scrollIntoView({block:'center',behavior:'instant'})"); time.sleep(0.5); q("#res-op1").click(); ok("selector de gráficos", lambda: "elegido" in q("#res-g1").get_attribute("class") and "elegido" not in q("#res-g0").get_attribute("class"))
        q("#res-op1").send_keys(Keys.ARROW_DOWN); ok("selector con teclado", lambda: q("#res-op2").get_attribute("aria-selected") == "true")
        q("#res-g2 [data-v=t]").click(); ok("gráfico como tabla", lambda: "2025" in q("#res-g2 .tabla-cont").text)
        js("document.querySelector('#per-res [data-p=trimestres]').click()"); ok("la tabla sigue al periodo", lambda: "3T2026" in q("#res-g2 .tabla-cont").text)
        antes = len([f for f in qq("#eeff-tabla tr") if f.is_displayed()]); js("document.querySelector('#eeff-tabla + .ver-mas button').click()"); ok("ver todas las cuentas", lambda: len([f for f in qq("#eeff-tabla tr") if f.is_displayed()]) > antes)
        ir("#/accion/AUSTRAC1", ".ind"); ok("trimestre corregido con el acumulado", lambda: "N/D" in q("[data-key=pl]").text and "-" in q("[data-key=roe]").text)
        ir("#/accion/NUAM", ".ind"); ok("dividendo en otra moneda no da yield falso", lambda: "N/D" in q("[data-key=dy]").text and "CLP" in q("#div-tabla").text and not qq("#div-cont .graf") and "undefined" not in q("main").text)
        ir("#/accion/SCCO", ".ind"); ok("valuación completa con referencia", lambda: len(q(".grupo-ind").find_elements(By.CSS_SELECTOR, ".ind")) >= 12)
        js("document.querySelector('[data-key=p_ebit]').click()"); ok("indicador calculado muestra sus datos", lambda: "Utilidad operativa" in q("#panel dl").get_attribute("textContent")); d.switch_to.active_element.send_keys(Keys.ESCAPE)
        ir("#/accion/CREDITC1", "#res-graf svg"); ok("barras dentro del gráfico", lambda: js("return [...document.querySelectorAll('.lienzo svg')].every(s=>{const a=s.getBoundingClientRect().top;return [...s.querySelectorAll('path')].every(p=>p.getBoundingClientRect().top>=a-1)})"))
    if PARTE == "movil":
        # móvil
        d.set_window_size(500, 850); ir("#/", ".ranking li a"); q("#hamburguesa").click(); ok("hamburguesa", lambda: q("#nav").is_displayed())
        b = qq(".menu > button")[1]; b.click(); a = qq(".menu")[1].find_element(By.CSS_SELECTOR, "a"); ok("acordeón móvil", a.is_displayed); a.click()
        ok("menú móvil navega", lambda: hash_().startswith("#/rankings/") and not q("#nav").is_displayed())
        for h in ("#/", "#/accion/FERREYC1", "#/acciones", "#/cartera", "#/rankings/dividendos", "#/comparar/FERREYC1,ALICORC1"):
            ir(h); ok("sin desborde " + h, lambda: js("return document.documentElement.scrollWidth<=innerWidth"))
    errs = [e["message"][:200] for e in d.get_log("browser") if e["level"] == "SEVERE"]
    ok("consola sin errores", lambda: not errs, 1); [print("   ", e) for e in errs[:5]]
finally:
    d.quit()
print(f"{PARTE}: {n - len(fallos)}/{n} comprobaciones correctas")
sys.exit(1 if fallos else 0)
