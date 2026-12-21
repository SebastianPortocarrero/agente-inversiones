"""
Cliente de la API pública que usa el propio sitio de la Bolsa de Valores de Lima
(dataondemand.bvl.com.pe). No requiere autenticación y responde con CORS abierto,
por eso el sitio web también la consulta directo desde el navegador para el precio.

Qué da:
  cotizaciones()      última cotización de todos los valores (precio, variación, montos)
  emisores()          lista de emisores con su sector y sus nemónicos
  emisor(codigo)      ficha: descripción, directorio, acciones en circulación por clase,
                      valor nominal y TODOS los beneficios (dividendos) históricos
  historia(nemonico)  cotización diaria histórica
  hechos(rpj)         hechos de importancia (incluye el aviso de "Envío de Información
                      Financiera", que es la señal de que una empresa subió su balance)
  indices()           índices del mercado
"""
import datetime
import json
import time
import urllib.error
import urllib.parse
import urllib.request

BASE = "https://dataondemand.bvl.com.pe/v1"
DOCS = "https://documents.bvl.com.pe"
CABECERAS = {
    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
                  "(KHTML, like Gecko) Chrome/126.0 Safari/537.36",
    "Content-Type": "application/json",
    "Origin": "https://www.bvl.com.pe",
    "Referer": "https://www.bvl.com.pe/",
}
PAUSA = 0.25  # segundos entre llamadas: uso moderado de un servicio público


def _llamar(ruta, cuerpo=None, intentos=3):
    url = f"{BASE}{ruta}"
    datos = json.dumps(cuerpo).encode() if cuerpo is not None else None
    ultimo = None
    for i in range(intentos):
        try:
            req = urllib.request.Request(url, data=datos, headers=CABECERAS)
            with urllib.request.urlopen(req, timeout=45) as r:
                texto = r.read().decode("utf-8")
            time.sleep(PAUSA)
            return json.loads(texto) if texto.strip() else None
        except urllib.error.HTTPError as e:
            if e.code in (400, 404):
                return None
            ultimo = e
        except Exception as e:  # red inestable: reintentar
            ultimo = e
        time.sleep(1.5 * (i + 1))
    raise RuntimeError(f"BVL no respondió {ruta}: {ultimo}")


def cotizaciones():
    d = _llamar("/stock-quote/market", {"sector": "", "today": False, "companyCode": "", "inputCompany": ""})
    return (d or {}).get("content", [])


def emisores():
    return _llamar("/issuers/search", {"firstLetter": "", "sectorCode": "", "companyName": ""}) or []


def emisor(codigo):
    return _llamar(f"/issuers/{codigo}")


def historia(nemonico, desde, hasta=None):
    hasta = hasta or datetime.date.today().isoformat()
    q = urllib.parse.urlencode({"startDate": desde, "endDate": hasta})
    return _llamar(f"/issuers/stock/{urllib.parse.quote(nemonico, safe='')}?{q}") or []


def hechos(rpj, desde, hasta=None, tamano=40):
    hasta = hasta or datetime.date.today().isoformat()
    d = _llamar("/corporate-actions", {"rpjCode": rpj, "search": "", "startDate": desde,
                                      "endDate": hasta, "page": 1, "size": tamano})
    return (d or {}).get("content", [])


def indices():
    d = _llamar("/indices")
    return (d or {}).get("content", [])


def tipo_cambio(cots):
    """Soles por dólar implícito en las operaciones del día: la BVL publica el monto
    negociado en la moneda del valor y en soles; su cociente es el tipo de cambio."""
    razones = []
    for c in cots:
        if c.get("currency") == "US$" and c.get("negotiatedAmount") and c.get("negotiatedNationalAmount"):
            r = c["negotiatedNationalAmount"] / c["negotiatedAmount"]
            if 2.5 < r < 5.5 and c["negotiatedAmount"] > 5000:
                razones.append(r)
    if not razones:
        return None
    razones.sort()
    return round(razones[len(razones) // 2], 4)
