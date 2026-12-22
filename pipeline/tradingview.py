"""
Scanner público de TradingView para la bolsa de Lima (sin autenticación, datos con
20 minutos de retraso). Se usa para DOS cosas, siempre etiquetado como fuente externa:

  1. Referencia de verificación: nuestros P/U, P/VL y DY calculados desde los EEFF de
     SMV se comparan contra los que publica TradingView (tolerancia ±3%).
  2. Cobertura básica de las empresas cuyos EEFF de SMV todavía no se incorporaron.

No es una API oficial: si se va a operar el sitio de forma comercial conviene
reemplazarla por un proveedor con licencia. Se puede apagar con --sin-tradingview.
"""
import json
import urllib.request

URL = "https://scanner.tradingview.com/peru/scan"
COLUMNAS = [
    "name", "description", "close", "change", "currency", "market_cap_basic", "sector", "industry",
    "price_earnings_ttm", "price_book_fq", "dividends_yield_current", "price_sales_current",
    "enterprise_value_ebitda_ttm", "return_on_equity", "return_on_assets",
    "return_on_invested_capital", "net_margin", "gross_margin", "operating_margin",
    "ebitda", "net_debt", "total_debt", "total_revenue_ttm", "net_income_ttm", "total_assets",
    "ebit_ttm", "total_current_assets_fq", "working_capital_fq", "total_liabilities_fq",
    "cash_n_short_term_invest_fq", "free_cash_flow_ttm", "cash_f_operating_activities_ttm",
    "quick_ratio_fq", "return_on_capital_employed_fq", "total_revenue_cagr_5y", "net_income_cagr_5y",
    "total_equity_fq", "current_ratio", "debt_to_equity", "earnings_per_share_basic_ttm",
    "total_shares_outstanding_fundamental", "fundamental_currency_code",
    "average_volume_90d_calc", "float_shares_percent_current",
    "price_52_week_high", "price_52_week_low", "Perf.Y", "Perf.YTD", "type", "logoid",
]


def escanear():
    """Devuelve {nemónico: fila} con todas las acciones de la BVL que TradingView lista."""
    cuerpo = {"columns": COLUMNAS, "filter": [{"left": "type", "operation": "in_range",
                                               "right": ["stock", "dr"]}],
              "range": [0, 600]}
    req = urllib.request.Request(URL, data=json.dumps(cuerpo).encode(),
                                 headers={"User-Agent": "Mozilla/5.0", "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=45) as r:
        d = json.loads(r.read().decode())
    out = {}
    for item in d.get("data", []):
        fila = dict(zip(COLUMNAS, item["d"]))
        out[fila["name"]] = fila
    return out
