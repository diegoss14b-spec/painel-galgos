/* candidato_base.js — referência mínima e exemplo da API de candidato da bancada.

   Um candidato é um módulo Node que exporta { nome, prever(entrada) }.
     entrada.cao     = { id, nascimento ('YYYY-MM-DD'|null), sexo ('D'|'B'|null) }
     entrada.runs    = runs do cão ANTERIORES à corrida (inicio < corrida.inicio), mais recente primeiro,
                       de qualquer pista/distância, trials inclusive — formato "Run" do contrato (seção 2)
     entrada.corrida = { raceId, pistaId, dist, data, inicio, trap, grade, tipo }   (só o que se sabe antes da largada; tipo 'F' plano | 'H' barreiras)
   Devolve { mu, sigma } em segundos (finitos, sigma > 0) ou null quando não há base.
   Os objetos recebidos são congelados: não altere a entrada.

   Regra deste candidato: mu = mediana das até 5 últimas corridas comparáveis
   (mesma pista, distância ±5 m, estado 'correu', não trial, com calc); sigma constante 0.30;
   null se houver menos de 2 comparáveis. */
'use strict';

var TOL_DIST = 5;      // metros
var JANELA = 5;        // últimas comparáveis usadas
var MINIMO = 2;        // menos que isso: sem base
var SIGMA = 0.30;      // segundos

function comparavel(r, corrida) {
  return r.estado === 'correu' && !r.trial && typeof r.calc === 'number' &&
    String(r.pistaId) === String(corrida.pistaId) && typeof r.dist === 'number' && Math.abs(r.dist - corrida.dist) <= TOL_DIST;
}
function mediana(xs) {
  var o = xs.slice().sort(function (a, b) { return a - b; }), m = o.length >> 1;
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
}

function prever(entrada) {
  var tempos = [], i, r;
  for (i = 0; i < entrada.runs.length && tempos.length < JANELA; i++) {
    r = entrada.runs[i];
    if (comparavel(r, entrada.corrida)) tempos.push(r.calc);
  }
  if (tempos.length < MINIMO) return null;
  return { mu: mediana(tempos), sigma: SIGMA };
}

module.exports = { nome: 'base-mediana5', prever: prever };
