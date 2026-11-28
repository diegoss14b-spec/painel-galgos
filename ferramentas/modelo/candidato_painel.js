/* candidato_painel.js — adaptador que carrega o motor real do painel e avalia G.motor._prever na bancada.
   Não usa informação futura: repassa apenas o que a bancada entrega em `entrada`. */
'use strict';
var path = require('path');

var RAIZ = path.resolve(__dirname, '..', '..');
require(path.join(RAIZ, 'fonte', 'motor', 'util.js'));
require(path.join(RAIZ, 'fonte', 'motor', 'dominio.js'));
require(path.join(RAIZ, 'fonte', 'motor', 'remarks.js'));
require(path.join(RAIZ, 'fonte', 'motor', 'modelo.js'));

var G = globalThis.G;

// Pistas irlandesas conhecidas das capturas (mesmo mapa documental, sem acessar dados futuros de corridas)
var PISTAS_IRE = { '21': 1, '40': 1, '41': 1, '42': 1, '45': 1, '49': 1, '50': 1, '51': 1, '53': 1, '55': 1, '56': 1, '57': 1, '58': 1, '59': 1 };
function paisDePista(pistaId) {
  return PISTAS_IRE[String(pistaId)] ? 'IRE' : 'GB';
}

function prever(entrada) {
  var c = entrada.corrida;
  var r = G.motor._prever(entrada.cao, entrada.runs, {
    raceId: c.raceId,
    pistaId: c.pistaId,
    dist: c.dist,
    tipo: c.tipo || 'F',
    grade: c.grade || null,
    data: c.data,
    inicio: c.inicio,
    trap: c.trap,
    pais: paisDePista(c.pistaId),
    paisDaPista: paisDePista
  });
  if (!r || typeof r.mu !== 'number' || !isFinite(r.mu)) return null;
  return { mu: r.mu, sigma: r.sigma };
}

module.exports = { nome: 'painel-v1', prever: prever };
