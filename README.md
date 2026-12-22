<img src="assets/icon.svg" width="64" height="64" alt="">

# Quipu — fundamentos de la Bolsa de Lima

Un sitio al estilo de Investidor10, pero para el mercado peruano: precio, dividendos,
indicadores fundamentales con su fórmula, estados financieros, comparador y hechos de
importancia de las empresas que cotizan en la BVL. La información del mercado peruano
está repartida entre varias fuentes; este proyecto las reúne y las mantiene al día.

> «Quipu» es un nombre de trabajo. Para cambiarlo basta con editar `web/index.html`.

## Qué hace

| | |
|---|---|
| **Inicio** | Índices, rankings (dividend yield, P/U, ROE, liquidez), movimiento de la rueda y balances recién presentados |
| **Acciones** | Listado de todo el mercado, ordenable y filtrable por sector, cobertura y liquidez |
| **Ficha de empresa** | Cotización histórica, 38 indicadores (los 31 de Investidor10 y 7 más; bancos y aseguradoras tienen los de su sector) (cada uno con fórmula, datos usados, historia y cómo leerlo), resultados, márgenes, flujo de caja, deuda, dividendos, estados financieros trimestrales/anuales, pares del sector, directorio y hechos de importancia |
| **Comparar** | Hasta 4 acciones lado a lado, con precio en base 100 |
| **Metodología** | Fuentes, fórmulas, niveles de cobertura y limitaciones |

El precio se consulta **en vivo desde la BVL** cada minuto mientras la página está
abierta, y los múltiplos (P/U, P/VL, dividend yield…) se recalculan al instante.

## De dónde salen los datos

| Fuente | Qué aporta | Cómo se obtiene |
|---|---|---|
| **SMV** (oficial) | Estados financieros trimestrales | Excel oficial del portal, descargado con un navegador automatizado (el firewall de SMV bloquea descargas directas). Se guarda en `data/smv/` como respaldo auditable |
| **BVL** (oficial) | Precio, histórico, dividendos, acciones por clase y valor nominal, ficha, hechos de importancia | API pública que usa el sitio de la BVL (`dataondemand.bvl.com.pe`) |
| **TradingView** (referencia) | Contraste de nuestros cálculos y cobertura básica de empresas sin EEFF procesados | Scanner público, siempre marcado como `ref` |

Niveles de cobertura de cada acción:

- **EEFF SMV** — indicadores propios desde estados financieros oficiales, con historia.
  Hoy 73 empresas (93 acciones contando sus clases): las peruanas no financieras que se
  negocian, más bancos (BCP, BBVA, Interbank, Scotiabank, Mibanco, Pichincha, Alfin),
  financieras (Confianza, Proempresa, Caja Los Andes), aseguradoras (Rímac, Pacífico,
  La Positiva, Mapfre, Qualitas, Vivir) y los holdings Credicorp e IFS.
- **Referencia** — precio y dividendos de la BVL + indicadores externos sin verificar.
- **Solo precio** — precio y dividendos de la BVL.

## Validación contra Investidor10

Investidor10 no cubre Perú, así que el motor de cálculo se prueba con empresas que sí
cubre. `python3 -m pipeline.validar_br` toma los estados financieros de 8 empresas
brasileñas de la CVM (el regulador de Brasil), sus acciones y dividendos de la bolsa
B3 y el precio de mercado; los pasa por **el mismo código que calcula las fichas
peruanas** (`web/js/indicadores.js`, ejecutado con Node) y compara cada indicador con
el que publica Investidor10. Resultado al 21-dic-2026: **229 de 239 indicadores
coinciden (96%)**; 28 de los 30 indicadores comparables coinciden en todas las
empresas. Las diferencias restantes son el payout (Investidor10 usa otro periodo) y
el ROIC de Suzano. El detalle está en la página *Validación* del sitio.

De esa prueba salieron las definiciones que hoy usa Quipu para ROIC, los ratios de
estructura, los múltiplos «P/…» y el crecimiento de utilidades.

## Cómo se actualiza solo

1. Cuando una empresa envía sus estados financieros a la SMV se publica un hecho de
   importancia (código E05). `pipeline.actualizar` lee esos avisos en la BVL.
2. Si hay un trimestre nuevo —o una rectificación de uno ya incorporado— lo descarga de
   SMV, verifica que el archivo sea de esa empresa y periodo, y recalcula.
3. `pipeline.verificar` comprueba que cada balance cuadre (activos = pasivos + patrimonio).
4. `pipeline.construir` regenera los datos del sitio.

El flujo `.github/workflows/actualizar.yml` hace todo eso cada día hábil tras el cierre
de la bolsa y publica el sitio en GitHub Pages. Mientras un balance presentado no esté
incorporado, la ficha de la empresa lo advierte.

## Uso

```bash
pip3 install -r requirements.txt          # openpyxl y selenium (solo para SMV)

scripts/servir.sh                         # abre el sitio en http://localhost:8000

python3 -m pipeline.actualizar            # ¿hay balances nuevos? (solo detecta)
python3 -m pipeline.actualizar --descargar   # …y los incorpora (necesita Google Chrome)
python3 -m pipeline.verificar             # control de calidad de la base
python3 -m pipeline.construir             # regenera web/data (≈3 min)
python3 -m pipeline.construir --rapido    # solo precios
python3 -m pipeline.validar_br            # contrasta el motor con Investidor10 (necesita Node)

scripts/actualizar_local.sh --publicar    # todo lo anterior + commit y push
```

### Agregar empresas desde la web de GitHub (sin terminal)

Pestaña *Actions* → «Agregar empresas» → *Run workflow*, y escribir la lista con el
formato `NEMONICO=NOMBRE EN SMV`, separadas por punto y coma:

```
SIDERC1=EMPRESA SIDER; CASAGRC1=CASA GRANDE
```

Cada empresa se descarga en un servidor aparte (hasta 6 a la vez, unos 20 minutos cada
una); al terminar el sitio se publica solo con las que pasaron el control de calidad.

### Agregar una empresa desde la terminal

```bash
python3 -m pipeline.agregar SIDERC1 "SIDERURGICA DEL PERU"
python3 -m pipeline.verificar && python3 -m pipeline.construir
```

El segundo dato es el nombre de la empresa (o una parte inequívoca) tal como aparece
en el portal de SMV. Descarga 5 años de trimestres (≈15 minutos) y deduce sola si la
empresa reporta en soles o en dólares. Todas las clases de acciones de la empresa
(comunes, de inversión, series A/B) quedan cubiertas con una sola alta. También se pueden incorporar Excel ya descargados:
`python3 -m pipeline.importar --desde CARPETA`.

## Publicarlo para que otros lo usen

El sitio es estático (carpeta `web/`), así que sirve en cualquier hosting gratuito.
Con GitHub Pages:

1. Subir este repositorio a GitHub.
2. En *Settings → Pages*, elegir **GitHub Actions** como fuente.
3. Ejecutar una vez el flujo «Actualizar datos y publicar» (pestaña *Actions*).

Si el portal de SMV rechaza las descargas desde los servidores de GitHub, el sitio se
publica igual y el balance queda marcado como pendiente; en ese caso se corre
`scripts/actualizar_local.sh --publicar` desde una computadora personal.

## Estructura

```
pipeline/
  bvl.py            cliente de la API pública de la BVL
  tradingview.py    referencia externa
  smv_fetch.py      descarga del Excel oficial de SMV (Selenium)
  smv_parser.py     lectura del Excel de SMV por secciones
  fundamentos.py    trimestres → 12 meses móviles y años; indicadores base
  actualizar.py     vigilancia de balances nuevos y rectificados
  agregar.py        alta de una empresa nueva
  importar.py       incorpora Excel de SMV sueltos y regenera los JSON
  verificar.py      control de calidad
  monedas.py        confirma la moneda de los EEFF de cada empresa (la declara la página de SMV)
  altas.py          empaqueta y reúne empresas descargadas en servidores distintos
  validar_br.py     validación contra Investidor10 con empresas brasileñas (CVM + B3)
  validar_motor.mjs ejecuta el motor de indicadores del sitio fuera del navegador
  construir.py      genera web/data
data/
  cobertura.json    empresas con EEFF de SMV (razón social, tipo, moneda)
  correcciones.json datos que una fuente publica mal, verificados a mano y con su respaldo (acciones en circulación, dividendos)
  smv/              Excel oficiales de SMV, por empresa y trimestre
  fundamentos/      trimestres ya leídos (JSON)
  estado.json       resultado de la última vigilancia
web/                sitio estático (HTML + CSS + JS sin dependencias)
  data/             datos generados: mercado.json, meta.json, accion/{NEMONICO}.json
```

## Diseño e interfaz

- `web/css/tokens.css`: colores, tipografía, espacios y radios. Cambiar un valor ahí cambia todo el sitio.
- `web/css/componentes.css`: cabecera, hero, buscador, cinta, rankings. Muestra en `#/sistema`.
- `python3 tests/interfaz.py`: pulsa los botones en Chrome y comprueba el resultado (con `scripts/servir.sh` abierto).
- `web/js/cuerdas.js` (movimiento e interacción) y `web/js/hilado.js` (dibujo en WebGL): el quipu del hero. El algodón y los nudos de `web/img/*.webp` se fabrican con `herramientas/cuerdas_blender.py`; `tenir_hilos.py` saca de ahí los hilos teñidos de la página. No hace falta correrlos para actualizar datos. Todo el movimiento del sitio usa las curvas de `tokens.css`.
- Diseño: los valores viven en `web/css/tokens.css` y se ven en `#/sistema`. El contenido va abierto, sin cajas; `web/js/hilo.js` pone en cada página el hilo guía y ofrece `hebra()`, la barra de hilo.
- Tras cambiar algo en `web/js` o `web/css`: `python3 -m pipeline.sellar` (lo hacen solos `scripts/servir.sh` y la publicación). Evita que un navegador mezcle archivos viejos y nuevos.
- Favoritos y cartera se guardan solo en el navegador de cada persona.

## Limitaciones conocidas

- Las cotizaciones son las que la BVL publica en su web: sirven para seguir el mercado,
  no son un servicio de tiempo real con garantía.
- La API de la BVL y el scanner de TradingView no son servicios con contrato: pueden
  cambiar sin aviso. Para operar el sitio de forma comercial conviene licenciar los datos.
- El número de acciones es el inscrito en la BVL, salvo donde se comprobó que hay acciones en tesorería o sin inscribir
  (`data/correcciones.json`). `pipeline.verificar` avisa si dejan de coincidir con la utilidad por acción de la SMV.
- Si la columna del trimestre de un Excel de SMV no cuadra con el acumulado del año, se usa el acumulado
  (`pipeline.verificar` lista esos casos).
- El histórico de precios no está ajustado por dividendos ni por acciones liberadas.
- Las AFP (Profuturo) usan otra plantilla de SMV que el lector aún no reconoce.
- El EBITDA propio solo existe cuando la empresa presenta el flujo de efectivo por el
  método indirecto; si no, se muestra el de la referencia externa, marcado.

## Aviso

Proyecto independiente, sin relación con la BVL, la SMV ni TradingView. La información
es referencial y no constituye una recomendación de inversión.
