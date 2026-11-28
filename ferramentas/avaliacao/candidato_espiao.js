/* candidato_espiao.js — candidato de teste que confere TUDO o que a bancada lhe entrega.

   Prevê igual ao candidato_base (para a avaliação correr inteira), mas registra em `registro`:
     - o maior `inicio` recebido e a maior folga (run.inicio − corrida.inicio), que tem de ser negativa;
     - runs que não são anteriores à corrida (vazamento), trials sem hora do mesmo dia, o próprio alvo no histórico;
     - ordem das runs (mais recente primeiro), campos fora do combinado, objetos alteráveis;
     - se alguma chamada "volta no tempo" em relação ao que já foi visto em chamadas anteriores
       (o que deixaria um candidato com memória aprender com o futuro).
   Uso em teste: var e = require('./candidato_espiao.js'); e.reiniciar(); avaliar(e, dados); e.limpo() === true.
   Pela linha de comando (node avaliar.js candidato_espiao.js) o veredito sai no stderr ao final. */
'use strict';
var base = require('./candidato_base.js');

var CHAVES_ENTRADA = 'cao,corrida,runs';
var CHAVES_CAO = 'id,nascimento,sexo';
var CHAVES_CORRIDA = 'data,dist,grade,inicio,pistaId,raceId,tipo,trap';
var CONTADORES = ['vazamentos', 'mesmoDiaSemHora', 'alvoNoHistorico', 'foraDeOrdem', 'chavesInesperadas', 'naoCongelados', 'voltasNoTempo'];

function novoRegistro() {
  return {
    chamadas: 0,
    runsRecebidas: 0,
    maiorInicioRecebido: null,     // maior run.inicio visto em qualquer chamada (ms UTC)
    maiorInicioDeCorrida: null,    // maior corrida.inicio pedido até agora
    maiorFolgaMs: null,            // max(run.inicio − corrida.inicio) em todas as chamadas; tem de ser < 0
    vazamentos: 0,                 // runs com inicio >= corrida.inicio (ou sem inicio numérico)
    mesmoDiaSemHora: 0,            // trial '00:00' na mesma data da corrida (ordem real desconhecida)
    alvoNoHistorico: 0,            // run com o raceId da corrida, ou no mesmo instante e pista
    foraDeOrdem: 0,                // runs fora da ordem "mais recente primeiro"
    chavesInesperadas: 0,          // entrada / cao / corrida com campos a mais ou a menos
    naoCongelados: 0,              // objetos que o candidato conseguiria alterar
    voltasNoTempo: 0,              // corrida anterior a algo já visto em chamadas passadas
    porChamada: []                 // { dogId, inicio, pistaId, nRuns, maisRecente (chave da run mais recente recebida) }
  };
}
var registro = novoRegistro();

function chaves(o) { return o && typeof o === 'object' ? Object.keys(o).sort().join(',') : ''; }

function prever(entrada) {
  var reg = registro, c = entrada.corrida, runs = entrada.runs, i, r, folga;
  reg.chamadas++;
  if (chaves(entrada) !== CHAVES_ENTRADA || chaves(entrada.cao) !== CHAVES_CAO || chaves(c) !== CHAVES_CORRIDA || !Array.isArray(runs)) reg.chavesInesperadas++;
  if (!Object.isFrozen(entrada.cao) || !Object.isFrozen(c)) reg.naoCongelados++;
  // memória entre chamadas: a corrida de agora não pode ser anterior a nada do que já passou por aqui
  if (reg.maiorInicioRecebido !== null && !(reg.maiorInicioRecebido < c.inicio)) reg.voltasNoTempo++;
  if (reg.maiorInicioDeCorrida !== null && c.inicio < reg.maiorInicioDeCorrida) reg.voltasNoTempo++;
  var maiorDaChamada = null;
  for (i = 0; i < runs.length; i++) {
    r = runs[i];
    reg.runsRecebidas++;
    if (typeof r.inicio !== 'number' || !(r.inicio < c.inicio)) reg.vazamentos++;
    if (typeof r.inicio === 'number') {
      folga = r.inicio - c.inicio;
      if (reg.maiorFolgaMs === null || folga > reg.maiorFolgaMs) reg.maiorFolgaMs = folga;
      if (maiorDaChamada === null || r.inicio > maiorDaChamada) maiorDaChamada = r.inicio;
    }
    if (r.hora === '00:00' && r.data >= c.data) reg.mesmoDiaSemHora++;
    if ((c.raceId !== null && r.raceId === c.raceId) || (r.inicio === c.inicio && String(r.pistaId) === String(c.pistaId))) reg.alvoNoHistorico++;
    if (i > 0 && runs[i - 1].inicio < r.inicio) reg.foraDeOrdem++;
    if (!Object.isFrozen(r)) reg.naoCongelados++;
  }
  if (maiorDaChamada !== null && (reg.maiorInicioRecebido === null || maiorDaChamada > reg.maiorInicioRecebido)) reg.maiorInicioRecebido = maiorDaChamada;
  if (reg.maiorInicioDeCorrida === null || c.inicio > reg.maiorInicioDeCorrida) reg.maiorInicioDeCorrida = c.inicio;
  reg.porChamada.push({ dogId: entrada.cao.id, inicio: c.inicio, pistaId: c.pistaId, nRuns: runs.length, maisRecente: runs.length ? runs[0].chave : null });
  return base.prever(entrada);
}

/** true quando houve chamadas e nenhuma irregularidade foi vista. */
function limpo() {
  if (!registro.chamadas) return false;
  for (var i = 0; i < CONTADORES.length; i++) if (registro[CONTADORES[i]] !== 0) return false;
  return registro.maiorFolgaMs === null || registro.maiorFolgaMs < 0;
}
function veredito() {
  var r = registro;
  return 'ESPIÃO: ' + r.chamadas + ' chamadas, ' + r.runsRecebidas + ' runs recebidas | maior folga (run − corrida) = ' +
    (r.maiorFolgaMs === null ? 'n/d' : (r.maiorFolgaMs / 60000).toFixed(0) + ' min') +
    ' | ' + CONTADORES.map(function (k) { return k + ' ' + r[k]; }).join(', ') + ' => ' + (limpo() ? 'SEM VAZAMENTO' : 'PROBLEMA');
}

var espiao = {
  nome: 'espiao (prevê como base-mediana5)',
  prever: prever,
  limpo: limpo,
  veredito: veredito,
  reiniciar: function () { registro = novoRegistro(); return registro; }
};
Object.defineProperty(espiao, 'registro', { enumerable: true, get: function () { return registro; } });
module.exports = espiao;

// rodando pela linha de comando da bancada, mostra o veredito no fim (stderr, para não sujar a saída/JSON)
if (require.main && /(^|[\\/])avaliar\.js$/.test(require.main.filename || '')) {
  process.on('exit', function () { console.error(veredito()); });
}
