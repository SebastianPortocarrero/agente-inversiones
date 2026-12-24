# Tarea programada en OpenBot (Servidor remoto): Resumen matutino BVL

- **Nombre:** `Resumen matutino BVL`
- **Frecuencia:** Lunes a viernes · **08:15 AM** hora Lima *(si tu servidor está en UTC: 13:15 UTC)*
- **Prompt de la tarea:**

```text
Prepara mi reporte matutino antes de que abra la Bolsa de Valores de Lima (BVL).

1. Asegúrate de tener el CLI actualizado y ejecuta:
   [ -f ~/quipu/quipu_cli.py ] || (mkdir -p ~/quipu && curl -fsSL https://raw.githubusercontent.com/SebastianPortocarrero/agente-inversiones/main/bot/quipu_cli.py -o ~/quipu/quipu_cli.py)
   python3 ~/quipu/quipu_cli.py --remoto resumen
   python3 ~/quipu/quipu_cli.py --remoto oportunidades --estrategia mix

2. Preséntame un briefing claro, directo y fácil de leer con:
   - **Pulso BVL y Dólar:** cierre previo de los índices (PE General, PE SELECT), tipo de cambio PEN/USD y mayores movimientos del día en acciones líquidas.
   - **Radar mix de 3 oportunidades interesantes:** elige un mix variado (no solo mineras) entre value, dividendos, calidad y castigadas con fundamentos; traduce cada métrica a español sencillo e indica liquidez y riesgos principales.
   - **Agenda clave:** próximos dividendos con fecha de corte cercana y balances SMV recién publicados.
   - **Mini-cápsula de economía (4 líneas):** explica 1 concepto de teoría económica o finanzas corporativas usando una de las empresas del reporte de hoy como ejemplo real.

Cierra preguntándome si quiero profundizar en alguna de esas empresas o comparar dos del sector.
```
