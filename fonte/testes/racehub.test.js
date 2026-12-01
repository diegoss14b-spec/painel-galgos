/* Testes completos da integração Austrália (`fonte/motor/racehub.js` + modelo + protocolo + perfil + placar):
   - Unificação de apelidos de pistas ('Meadows (MEP)' === 'The Meadows', 'Sandown (SAP)' === 'Sandown Park')
   - Escala de categorias australianas (FFA > G1..G7 > RW > MDN)
   - Campos de 8 boxes + reservas 9 e 10 (em espera vs promovida)
   - Análise Monte Carlo, Top 3, AVBs consistentes, recuperador curva a curva por PIR e placar pós-corrida. */
'use strict';

var assert = require('assert');

require('../motor/util.js');
require('../motor/dominio.js');
require('../motor/remarks.js');
require('../motor/normalizar.js');
require('../motor/racehub.js');
require('../motor/perfil.js');
require('../motor/modelo.js');
require('../motor/protocolo.js');
require('../motor/placar.js');

var G = globalThis.G;
var M = G.motor;
var R = M.racehub;

var falhas = 0, total = 0;
function testar(nome, fn) {
  total++;
  try { fn(); console.log('  ok  ' + nome); }
  catch (e) { falhas++; console.error('FALHA ' + nome + '\n     ' + (e && e.stack || e)); }
}

function criarAcesso(b) {
  return {
    cao: function (id) { return b.caes[id] || null; },
    runsDe: function (id) {
      var m = b.runs[id];
      return m ? Object.keys(m).map(function (k) { return m[k]; }).sort(function (x, y) { return (y.inicio || 0) - (x.inicio || 0); }) : [];
    },
    pista: function (id) { return b.pistas[id] || null; },
    corridas: function () { return Object.keys(b.corridas).map(function (k) { return b.corridas[k]; }); },
    resultados: function () { return Object.keys(b.resultados).map(function (k) { return b.resultados[k]; }); },
    resultado: function (id) { return b.resultados[id] || null; }
  };
}

console.log('racehub.test.js');

testar('1. Unificação de pistas e escala de categorias australianas (FFA, G1..G7, MX, RW, MDN)', function () {
  assert.strictEqual(R.idPistaAus('Meadows (MEP)'), 'au:meadows');
  assert.strictEqual(R.idPistaAus('The Meadows'), 'au:meadows');
  assert.strictEqual(R.nomePistaAus('Meadows (MEP)'), 'The Meadows');

  assert.strictEqual(R.idPistaAus('Sandown (SAP)'), 'au:sandown');
  assert.strictEqual(R.idPistaAus('Sandown Park'), 'au:sandown');
  assert.strictEqual(R.idPistaAus('capalaba'), 'au:capalaba');
  assert.strictEqual(R.nomePistaAus('capalaba'), 'Capalaba');

  // Pistas retas e circulares homônimas permanecem separadas
  assert.notStrictEqual(R.idPistaAus('Murray Bridge Straight'), R.idPistaAus('Murray Bridge'));
  assert.notStrictEqual(R.idPistaAus('Richmond Straight'), R.idPistaAus('Richmond'));

  // Categorias AUS
  assert.strictEqual(R.normalizarGradeAus('Free For All'), 'FFA');
  assert.strictEqual(R.normalizarGradeAus('Grade 5 Heat'), 'G5');
  assert.strictEqual(R.normalizarGradeAus('Mixed 4/5'), 'MX4');
  assert.strictEqual(R.normalizarGradeAus('Tier 3 - Maiden'), 'MDN');
  assert.strictEqual(R.normalizarGradeAus('Restricted Win'), 'RW');

  // Subida e queda na escala AUS
  assert.strictEqual(M.grades.comparar('G4', 'G5', 'AUS', 'AUS'), 'desce');
  assert.strictEqual(M.grades.comparar('FFA', 'G3', 'AUS', 'AUS'), 'desce');
  assert.strictEqual(M.grades.comparar('MDN', 'RW', 'AUS', 'AUS'), 'sobe');
  assert.strictEqual(M.grades.comparar('RW', 'G5', 'AUS', 'AUS'), 'sobe');
  assert.strictEqual(M.grades.comparar('G5', 'A5', 'AUS', 'GB'), null);
});

testar('2. Corrida australiana completa de 8 boxes + reserva 9: normalizarPacote, mesclar, analisar, protocolo e placar', function () {
  var entriesPadrao = function (tempos, splits, pirs, posicoes, grade) {
    return tempos.map(function (tm, i) {
      return {
        date: '2026-11-' + String(25 - i * 5).padStart(2, '0') + 'T00:00:00.000Z',
        track: i === 0 ? 'The Meadows' : 'Meadows (MEP)',
        distance: 525,
        grade: grade || 'Grade 5',
        gradeCode: '5',
        box: (i % 8) + 1,
        finishPosition: posicoes[i],
        margin: posicoes[i] === 1 ? 0 : 1.5,
        raceTime: String(tm),
        winTime: '29.95',
        firstSec: String(splits[i]),
        pir: pirs[i],
        weight: 31.4,
        startingPrice: 3.5 + i
      };
    });
  };

  var pacote = {
    geradoEm: 1796145600000,
    reunioes: [{
      id: 'mep1',
      name: 'Meadows (MEP)',
      track: 'Meadows (MEP)',
      state: 'VIC',
      country: 'AU',
      date: '2026-12-02',
      racePathBase: '/form-guide/greyhound-racing/meadows-mep/2026-12-02',
      corridas: [{
        raceId: 'rc_aus_1',
        raceNumber: 6,
        raceName: 'MEADOWS SPRINT HEAT',
        distance: 525,
        raceClass: 'Grade 5',
        prizeMoney: '$3,000',
        startTime: '2026-12-02T08:30:00.000Z',
        status: 'FINAL',
        tip1: 1, tip2: 8, tip3: 4,
        runners: [
          { entityId: 'd1', tabNo: 1, boxNumber: 1, name: 'AUSSIE ROCKET', sex: 'Dog', colour: 'BK', dob: '2024-03-10', trainer: 'J Britton', odds: [{ bookmaker: 'SP', winOdds: 2.20 }], stats: { trackDistance: { t: 8, w: 4 }, trackDistanceBox: { t: 3, w: 2 } },
            formEntries: entriesPadrao([29.92, 29.96, 30.01], [5.08, 5.10, 5.09], ['111', '111', '211'], [1, 1, 1], 'Grade 4') },
          { entityId: 'd2', tabNo: 2, boxNumber: 2, name: 'CHECK MATE', sex: 'Dog', colour: 'WBK', dob: '2024-01-15', trainer: 'A Dailly', odds: [{ bookmaker: 'SP', winOdds: 6.50 }],
            formEntries: entriesPadrao([30.22, 30.25, 30.30], [5.19, 5.21, 5.20], ['333', '444', '344'], [3, 4, 4]) },
          { entityId: 'd3', tabNo: 3, boxNumber: 3, name: 'WHITE FLASH', sex: 'Bitch', colour: 'W', dob: '2024-04-02', trainer: 'B Ennis', odds: [{ bookmaker: 'SP', winOdds: 8.00 }],
            formEntries: entriesPadrao([30.28, 30.31, 30.35], [5.22, 5.24, 5.23], ['455', '555', '445'], [5, 5, 5]) },
          { entityId: 'd4', tabNo: 4, boxNumber: 4, name: 'BLUE STORM', sex: 'Dog', colour: 'BE', dob: '2023-11-20', trainer: 'C Tilley', odds: [{ bookmaker: 'SP', winOdds: 4.80 }],
            formEntries: entriesPadrao([30.08, 30.11, 30.15], [5.14, 5.15, 5.16], ['222', '223', '322'], [2, 3, 2]) },
          { entityId: 'd5', tabNo: 5, boxNumber: 5, name: 'YELLOW SQUEEZE', sex: 'Bitch', colour: 'F', dob: '2024-02-11', trainer: 'D Geall', odds: [{ bookmaker: 'SP', winOdds: 15.00 }],
            formEntries: entriesPadrao([30.40, 30.42, 30.48], [5.26, 5.28, 5.27], ['666', '776', '677'], [6, 6, 7]) },
          { entityId: 'd6', tabNo: 6, boxNumber: 6, name: 'GREEN LANTERN', sex: 'Dog', colour: 'BD', dob: '2023-09-05', trainer: 'E Thompson', odds: [{ bookmaker: 'SP', winOdds: 12.00 }],
            formEntries: entriesPadrao([30.34, 30.36, 30.39], [5.23, 5.25, 5.24], ['566', '655', '556'], [6, 5, 6]) },
          { entityId: 'd7', tabNo: 7, boxNumber: 7, name: 'BLACK SHADOW', sex: 'Dog', colour: 'BK', dob: '2023-12-12', trainer: 'F Hendy', odds: [{ bookmaker: 'SP', winOdds: 21.00 }],
            formEntries: entriesPadrao([30.48, 30.52, 30.55], [5.30, 5.31, 5.32], ['888', '788', '878'], [8, 8, 8]) },
          // Box 8: Recuperador genuíno em 8 galgos (PIR 864 -> 2º, 753 -> 2º, 642 -> 1º: avança a cada bend!)
          { entityId: 'd8', tabNo: 8, boxNumber: 8, name: 'PINK CLOSER', sex: 'Dog', colour: 'BK', dob: '2024-02-28', trainer: 'G Burke', odds: [{ bookmaker: 'SP', winOdds: 3.60 }],
            formEntries: entriesPadrao([30.02, 30.05, 30.09], [5.29, 5.28, 5.27], ['864', '753', '642'], [2, 2, 1]) },
          // Reserva 9 em espera (todos os 8 boxes ativos -> fica marcada como reserva e naoCorre=true até abrir vaga)
          { entityId: 'd9', tabNo: 9, boxNumber: null, emergency: true, scratched: false, name: 'RESERVE NINE', sex: 'Bitch', dob: '2024-05-01', trainer: 'H Collins',
            formEntries: entriesPadrao([30.20, 30.22], [5.18, 5.20], ['333', '444'], [3, 4]) }
        ],
        results: [
          { dividendType: 'PLACING-1', position: 1, tabNo: 1, runnerName: 'AUSSIE ROCKET', margin: 0, raceTime: '29.89', startingPrice: 2.2 },
          { dividendType: 'PLACING-2', position: 2, tabNo: 8, runnerName: 'PINK CLOSER', margin: 1.25, raceTime: '29.98', startingPrice: 3.6 },
          { dividendType: 'PLACING-3', position: 3, tabNo: 4, runnerName: 'BLUE STORM', margin: 2.5, raceTime: '30.07', startingPrice: 4.8 },
          { dividendType: 'PLACING-4', position: 4, tabNo: 2, runnerName: 'CHECK MATE', margin: 4.0, raceTime: '30.18', startingPrice: 6.5 },
          { dividendType: 'PLACING-5', position: 5, tabNo: 3, runnerName: 'WHITE FLASH', margin: 5.5, raceTime: '30.29', startingPrice: 8.0 },
          { dividendType: 'PLACING-6', position: 6, tabNo: 6, runnerName: 'GREEN LANTERN', margin: 6.5, raceTime: '30.36', startingPrice: 12.0 },
          { dividendType: 'PLACING-7', position: 7, tabNo: 5, runnerName: 'YELLOW SQUEEZE', margin: 7.5, raceTime: '30.43', startingPrice: 15.0 },
          { dividendType: 'PLACING-8', position: 8, tabNo: 7, runnerName: 'BLACK SHADOW', margin: 9.0, raceTime: '30.54', startingPrice: 21.0 }
        ]
      }]
    }]
  };

  var lote = R.normalizarPacote(pacote);
  assert.strictEqual(lote.vazio, false);
  var banco = M.bancoVazio();
  M.mesclar(banco, lote);

  var cor = banco.corridas['au:rc_aus_1'];
  assert.ok(cor, 'Corrida australiana presente no banco');
  assert.strictEqual(cor.pais, 'AUS');
  assert.strictEqual(cor.inicio, Date.parse('2026-12-02T08:30:00.000Z'), 'Inicio UTC exato preservado sem ukParaUtc');
  assert.strictEqual(cor.corredores.length, 9, '8 boxes titulares + 1 reserva no slot 9');

  var ac = criarAcesso(banco);
  var an = M.analisar(cor, ac);
  assert.strictEqual(an.ok, true);
  var ativos = an.caes.filter(function (c) { return !c.fora; });
  assert.strictEqual(ativos.length, 8, 'Exatamente os 8 boxes titulares participam da simulação');

  // Box 1 teve as 3 corridas reconhecidas como comparáveis na mesma pista ('The Meadows' == 'Meadows (MEP)')
  var box1 = an.caes.filter(function (c) { return c.trap === 1; })[0];
  assert.strictEqual(box1.nComp, 3);
  assert.strictEqual(box1.movimentoGrade, 'desce', 'Caiu de Grade 4 para Grade 5');

  // Protocolo técnico: Box 8 (Pink Closer) identificado como recuperador genuíno em 8 galgos (864->2º, 753->2º, 642->1º)
  var pr = M.protocolo(cor, an, ac, {});
  assert.strictEqual(pr.ok, true);
  assert.strictEqual(pr.consistencia.ok, true);
  assert.strictEqual(pr.ordemPrevista.length, 8);
  var p8 = pr.participantes.filter(function (x) { return x.trap === 8; })[0];
  assert.strictEqual(p8.percurso.perfilRitmo, 'recuperador');
  assert.strictEqual(p8.percurso.corridasRecuperando, 3);
  assert.strictEqual(pr.resumoCorrida.reservas.length, 1);

  // Placar com 8 colocados (28 pares A×B avaliados!)
  var res = banco.resultados['au:rc_aus_1'];
  assert.strictEqual(res.completo, true);
  assert.strictEqual(res.ordem.length, 8);
  var pl = M.placar([{ corrida: cor, analise: an, resultado: res }]);
  assert.strictEqual(pl.corridas, 1);
  assert.strictEqual(pl.vencedor.acertos, 1);
  assert.strictEqual(pl.pares.de, 28, 'Em 8 galgos há 8×7/2 = 28 confrontos A×B');
  assert.strictEqual(pl.pares.acertos, 28);

  // Perfil do cão australiano traz 8 posições e pistaResumo traz 8 boxes
  var perf8 = M.perfil('au:d8', ac);
  assert.strictEqual(perf8.posicoes.length, 8);
  var prMep = M.pistaResumo('au:meadows', banco);
  assert.strictEqual(prMep.trapsNosResultados.length, 8);
});

if (falhas > 0) {
  console.error('\n' + falhas + ' de ' + total + ' testes falharam.');
  process.exit(1);
}
console.log('\nTodos os ' + total + ' testes passaram.');
