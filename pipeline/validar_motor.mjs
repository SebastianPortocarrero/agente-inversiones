// Ejecuta el motor de indicadores DEL SITIO (web/js/indicadores.js) fuera del navegador.
// Lee por la entrada estándar una lista de fichas y devuelve {ticker: {indicador: valor}}.
// Lo usa pipeline/validar_br.py para contrastar el cálculo con Investidor10.
import { calcular } from '../web/js/indicadores.js';

let entrada = '';
process.stdin.setEncoding('utf8');
for await (const bloque of process.stdin) entrada += bloque;

const salida = {};
for (const ficha of JSON.parse(entrada)) {
  const { lista } = calcular(ficha, ficha.snapshot.p);
  salida[ficha.ticker] = Object.fromEntries(lista.map((i) => [i.key, i.valor]));
}
process.stdout.write(JSON.stringify(salida));
