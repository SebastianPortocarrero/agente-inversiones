#!/usr/bin/env python3
"""
Automatiza la descarga de Estados Financieros oficiales desde el portal SMV (Peru)
usando Selenium + Chrome real, porque el WAF de smv.gob.pe bloquea peticiones
HTTP directas (curl / fetch sin navegador) — verificado: incluso Selenium headless
contra el PDF directo da 403, pero contra el flujo de búsqueda .aspx normal SÍ carga.

MÉTODO PRIMARIO: descarga el Excel oficial que genera la propia SMV (botón verde
"Excel" en la pantalla de detalle). Verificado dato por dato contra el scrape de
la tabla HTML: coincide exacto (TOTAL DE ACTIVOS, Total Patrimonio, etc.) — es la
fuente más confiable porque es el archivo que SMV genera, no una interpretación
de HTML.

Flujo replicado (verificado manualmente y con Selenium):
  Frm_InformacionFinancieraPorPeriodo -> selecciona año/trimestre -> Buscar
  -> click en la fila de la empresa (item-grid, contiene la razón social)
  -> click en la fila "Estados Financieros" (no las de "Notas a los...")
  -> pantalla de detalle con tabs (Estado de Situación Financiera, Estado de
     Resultados, Estado de Cambios en el Patrimonio Neto, Estado de Flujo de
     Efectivo, Estado de Resultados Integrales, Firmantes) y botones PDF/Excel
     arriba a la derecha (id="Ipdf" / id="Iexcel", ambos <a> con __doPostBack).
  -> click en Excel -> descarga "ReporteDetalleInformacionFinanciero.xlsx"
     (incluye TODAS las pestañas/estados en una sola hoja, con encabezado
     "Empresa: X" / "Año: Y" / "Periodo: Z" que sirve para confirmar identidad).

MÉTODO DE RESPALDO: si la descarga del Excel falla, hace scrape de las tablas
HTML de cada tab (función fetch_html_tables) y arma un markdown equivalente.
Las tablas de SMV vienen anidadas (tabla > tabla > tabla real) — quedarse con
las tablas "hoja" (sin <table> dentro) evita capturar 3 copias duplicadas.

Requiere: pip3 install --user selenium openpyxl
Requiere: Google Chrome instalado en /Applications/Google Chrome.app
(usa Selenium Manager; si hay un chromedriver viejo fijo en PATH que no
corresponde a la versión de Chrome instalada, correr con PATH restringido:
PATH="/usr/bin:/bin:/usr/sbin:/sbin" python3 smv_fetch.py ...)

Uso:
    python3 smv_fetch.py --empresa "CREDICORP LTD" --anio 2026 --trimestre "TRIMESTRE I" \
        --outdir ~/stock-analyst-data

    python3 smv_fetch.py --empresa "CREDICORP LTD" --anual --anio 2025 --outdir ~/stock-analyst-data

Salida: descarga el .xlsx oficial en --outdir y además imprime/guarda un .md
con el contenido tabulado (vía openpyxl, leyendo el xlsx descargado) para que
la skill lo use directamente como fuente de datos para calcular indicadores.
"""
import argparse
import glob
import os
import time

from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import Select, WebDriverWait

SEARCH_URL = "https://www.smv.gob.pe/SIMV/Frm_InformacionFinancieraPorPeriodo?data=16BF4C8EF499F678B5AE402C1CFE8FC16710365A6C"

TAB_NAMES = [
    "Estado de Situacion Financiera",
    "Estado de Resultados",
    "Estado de Cambios en el Patrimonio Neto",
    "Estado de Flujo de Efectivo",
    "Estado de Resultados Integrales",
]


def make_driver(download_dir):
    opts = Options()
    opts.add_argument("--headless=new")
    opts.add_argument("--no-sandbox")
    opts.add_argument("--disable-gpu")
    opts.add_argument("--window-size=1400,1400")
    opts.add_argument(
        "user-agent=Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
    )
    opts.add_experimental_option(
        "prefs",
        {"download.default_directory": download_dir, "download.prompt_for_download": False,
         "plugins.always_open_pdf_externally": True},
    )
    driver = webdriver.Chrome(options=opts)
    driver.execute_cdp_cmd("Page.setDownloadBehavior", {"behavior": "allow", "downloadPath": download_dir})
    return driver


def _sin_tildes(texto):
    return texto.translate(str.maketrans("ÁÉÍÓÚÜáéíóúü", "AEIOUUaeiouu"))


def _boton_detalle(fila):
    """Botón 'ver detalle' de una fila del portal. SMV lo ha publicado como enlace
    (<a>) y, desde el segundo semestre de 2026, como <input type="image"> en la
    lista de documentos: se aceptan ambos para no romperse con el próximo cambio."""
    botones = fila.find_elements(By.XPATH, ".//a | .//input[@type='image']")
    if not botones:
        raise RuntimeError("La fila no tiene botón de detalle (¿cambió el portal de SMV?)")
    return botones[0]


def navigate_to_detalle(driver, empresa, anio, trimestre, anual, tipo, documento="Estados Financieros"):
    wait = WebDriverWait(driver, 25)
    driver.get(SEARCH_URL)
    wait.until(EC.presence_of_element_located((By.ID, "MainContent_cboAnio")))

    if tipo == "Consolidada":
        driver.find_element(By.ID, "MainContent_cboTipo_1").click()
    elif tipo == "Todos":
        driver.find_element(By.ID, "MainContent_cboTipo_2").click()
    # Individual es el default (MainContent_cboTipo_0), no hace falta click

    if anual:
        driver.find_element(By.ID, "MainContent_rbAnual").click()
    Select(driver.find_element(By.ID, "MainContent_cboAnio")).select_by_visible_text(str(anio))
    if not anual and trimestre:
        Select(driver.find_element(By.ID, "MainContent_cboTrimestre")).select_by_visible_text(trimestre)
    time.sleep(1)
    driver.find_element(By.ID, "MainContent_cbBuscar").click()
    time.sleep(6)

    # Comparación sin tildes ni diéresis en ambos lados: la razón social puede venir
    # como "COMPAÑÍA MINERA…" en SMV y escribirse "COMPAÑIA MINERA…" al pedirla.
    empresa_upper = _sin_tildes(empresa.upper())
    row = driver.find_element(
        By.XPATH,
        f"//tr[@class='item-grid'][td[contains(translate(.,'abcdefghijklmnopqrstuvwxyzñáéíóúüÁÉÍÓÚÜ','ABCDEFGHIJKLMNOPQRSTUVWXYZÑAEIOUUAEIOUU'),\"{empresa_upper}\")]]",
    )
    link = _boton_detalle(row)
    driver.execute_script("arguments[0].scrollIntoView();arguments[0].click();", link)
    time.sleep(7)

    rows2 = driver.find_elements(By.XPATH, "//tr[@class='item-grid']")
    target = None
    for r in rows2:
        tds = r.find_elements(By.TAG_NAME, "td")
        if len(tds) >= 2 and (tds[1].text.strip() == documento or
                              (documento != "Estados Financieros" and
                               tds[1].text.strip().upper().startswith(documento.upper()))):
            target = r
            break
    if target is None:
        raise RuntimeError(
            f"No se encontró la fila '{documento}' para esta empresa/periodo. "
            "Verifica el nombre exacto de la razón social y que exista presentación para ese trimestre/año."
        )

    link2 = _boton_detalle(target)
    driver.execute_script("arguments[0].scrollIntoView();arguments[0].click();", link2)
    time.sleep(7)

    if len(driver.window_handles) > 1:
        driver.switch_to.window(driver.window_handles[-1])
    time.sleep(2)

    if empresa_upper not in _sin_tildes(driver.page_source.upper()):
        raise RuntimeError(f"No se confirmó '{empresa}' en la página de detalle — posible empresa equivocada.")


def download_excel(driver, download_dir, empresa, anio, trimestre, timeout=20):
    # SMV siempre genera el archivo con el mismo nombre (ReporteDetalleInformacionFinanciero.xlsx),
    # así que si ya existe de una corrida anterior lo borramos antes de descargar para poder
    # detectar la descarga nueva por mtime (no por presencia/ausencia del archivo).
    default_path = os.path.join(download_dir, "ReporteDetalleInformacionFinanciero.xlsx")
    if os.path.exists(default_path):
        os.remove(default_path)

    excel_link = driver.find_element(By.ID, "Iexcel").find_element(By.XPATH, "..")
    driver.execute_script("arguments[0].click();", excel_link)

    deadline = time.time() + timeout
    while time.time() < deadline:
        if os.path.exists(default_path) and not os.path.exists(default_path + ".crdownload"):
            break
        time.sleep(1)
    else:
        return None

    slug = "".join(c if c.isalnum() else "_" for c in empresa)[:40]
    final_path = os.path.join(download_dir, f"SMV_{slug}_{anio}_{trimestre.replace(' ', '')}.xlsx")
    os.replace(default_path, final_path)
    return final_path


def fetch_notas(empresa, anio, trimestre, anual, outdir, tipo, timeout=40):
    """Descarga el PDF de 'Notas a los Estados Financieros' — ahí vive la D&A
    (Δ depreciación acumulada en la nota de PP&E + amortización del periodo en
    la nota de intangibles), que el Excel de EEFF no trae.

    A diferencia de la fila 'Estados Financieros', el clic en la fila 'Notas'
    NO abre página de detalle: dispara la descarga del PDF adjunto directamente
    (verificado con ALICORP 1T2026). Por eso aquí solo se espera el archivo."""
    os.makedirs(outdir, exist_ok=True)
    before = set(glob.glob(os.path.join(outdir, "*.pdf")))
    driver = make_driver(outdir)
    try:
        try:
            navigate_to_detalle(driver, empresa, anio, trimestre, anual, tipo, documento="Notas")
        except RuntimeError:
            # el check de identidad de la página de detalle no aplica: la descarga
            # ya se disparó con el clic y la página no cambia
            pass
        deadline = time.time() + timeout
        while time.time() < deadline:
            nuevos = [f for f in set(glob.glob(os.path.join(outdir, "*.pdf"))) - before
                      if not os.path.exists(f + ".crdownload")]
            if nuevos:
                slug = "".join(c if c.isalnum() else "_" for c in empresa)[:40]
                final = os.path.join(
                    outdir, f"SMV_{slug}_{anio}_{trimestre.replace(' ', '')}_NOTAS.pdf")
                os.replace(nuevos[0], final)
                return final
            time.sleep(1)
        return None
    finally:
        driver.quit()


def table_to_markdown(table_el):
    rows = table_el.find_elements(By.TAG_NAME, "tr")
    out = []
    for r in rows:
        cells = r.find_elements(By.TAG_NAME, "td") or r.find_elements(By.TAG_NAME, "th")
        if not cells:
            continue
        vals = [c.text.strip().replace("\n", " ") for c in cells]
        if not any(vals):
            continue
        out.append("| " + " | ".join(vals) + " |")
    if not out:
        return ""
    header = out[0]
    sep = "|" + "---|" * (header.count("|") - 1)
    return "\n".join([header, sep] + out[1:])


def fetch_html_tables(driver):
    md_sections = []
    for tab_name in TAB_NAMES:
        try:
            tab_link = driver.find_element(By.XPATH, f"//*[contains(text(),'{tab_name.upper()}')]")
            driver.execute_script("arguments[0].click();", tab_link)
            time.sleep(2)
        except Exception:
            pass

        tables = driver.find_elements(By.TAG_NAME, "table")
        leaf_tables = [t for t in tables if len(t.find_elements(By.TAG_NAME, "table")) == 0 and len(t.text) > 50]
        best = max(leaf_tables, key=lambda t: len(t.text), default=None)
        md_sections.append(f"\n## {tab_name}\n")
        md_sections.append(table_to_markdown(best) if best is not None else "(sin datos detectados en esta pestaña)")
    return "\n".join(md_sections)


def excel_to_markdown(xlsx_path):
    import openpyxl

    wb = openpyxl.load_workbook(xlsx_path, data_only=True)
    out = [f"# {os.path.basename(xlsx_path)}\n"]
    for sheet_name in wb.sheetnames:
        ws = wb[sheet_name]
        out.append(f"\n## Hoja: {sheet_name}\n")
        for row in ws.iter_rows(values_only=True):
            vals = [str(v) for v in row if v is not None]
            if vals:
                out.append("| " + " | ".join(vals) + " |")
    return "\n".join(out)


ULTIMA_UNIDAD = None   # p.ej. "MILES DE DOLARES": lo que declara SMV en el último detalle abierto


def unidad_de_pagina(driver):
    """La página de detalle de SMV encabeza cada estado con "( EN MILES DE SOLES )" o
    "( EN MILES DE DOLARES )". Es la fuente definitiva de la moneda y la escala de los EEFF."""
    import re
    texto = _sin_tildes(re.sub(r"<[^>]+>", " ", driver.page_source).upper())
    m = re.search(r"\(\s*EN\s+((?:MILES|MILLONES)\s+DE\s+)?(NUEVOS\s+SOLES|SOLES|DOLARES[A-Z ]*?)\s*\)", texto)
    if not m:
        return None
    escala = (m.group(1) or "").split()[0] if m.group(1) else "UNIDADES"
    return f"{escala} DE {'DOLARES' if m.group(2).startswith('DOLARES') else 'SOLES'}"


def leer_unidad(empresa, anio, trimestre, tipo="Individual"):
    """Solo abre el detalle y devuelve la unidad declarada (sin descargar el Excel)."""
    import tempfile
    driver = make_driver(tempfile.mkdtemp(prefix="smv_"))
    try:
        navigate_to_detalle(driver, empresa, anio, trimestre, False, tipo)
        return unidad_de_pagina(driver)
    finally:
        driver.quit()


def fetch(empresa, anio, trimestre, anual, outdir, tipo="Individual"):
    os.makedirs(outdir, exist_ok=True)
    driver = make_driver(outdir)
    try:
        navigate_to_detalle(driver, empresa, anio, trimestre, anual, tipo)
        global ULTIMA_UNIDAD
        ULTIMA_UNIDAD = unidad_de_pagina(driver)

        xlsx_path = None
        try:
            xlsx_path = download_excel(driver, outdir, empresa, anio, trimestre or "ANUAL")
        except Exception as e:
            print(f"[aviso] Descarga de Excel falló ({e}), uso respaldo HTML.")

        if xlsx_path:
            md = excel_to_markdown(xlsx_path)
            return md, xlsx_path
        else:
            md = fetch_html_tables(driver)
            return f"# Estados Financieros SMV — {empresa} ({anio} {trimestre or 'ANUAL'}) [respaldo HTML, sin Excel]\n" + md, None
    finally:
        driver.quit()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--empresa", required=True, help='Razón social, ej: "CREDICORP LTD"')
    ap.add_argument("--anio", required=True, type=int)
    ap.add_argument("--trimestre", default="TRIMESTRE I", help="TRIMESTRE I/II/III/IV (ignorado si --anual)")
    ap.add_argument("--anual", action="store_true")
    ap.add_argument("--tipo", default="Individual", choices=["Individual", "Consolidada", "Todos"],
                     help="Individual (default, holding/matriz sola) o Consolidada (incluye subsidiarias — usar para empresas operativas con holding intermedia, ej. FERREYCORP)")
    ap.add_argument("--outdir", default=os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "cache", "smv_descargas"))
    ap.add_argument("--notas", action="store_true",
                    help="Descargar el PDF de 'Notas a los EEFF' (contiene D&A) en vez del Excel")
    args = ap.parse_args()

    if args.notas:
        pdf = fetch_notas(args.empresa, args.anio, args.trimestre, args.anual, args.outdir, args.tipo)
        if pdf:
            print(f"PDF de Notas descargado en: {pdf}")
        else:
            print("No se pudo descargar el PDF de Notas.")
        return

    md, xlsx_path = fetch(args.empresa, args.anio, args.trimestre, args.anual, args.outdir, args.tipo)

    md_path = os.path.join(args.outdir, f"{args.empresa.replace(' ', '_')}_{args.anio}_smv.md")
    with open(md_path, "w", encoding="utf-8") as f:
        f.write(md)

    print(f"Markdown guardado en: {md_path}")
    if xlsx_path:
        print(f"Excel oficial descargado en: {xlsx_path}")
    else:
        print("No se pudo descargar el Excel oficial; se usó respaldo de scrape HTML.")


if __name__ == "__main__":
    main()
