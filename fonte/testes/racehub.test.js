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
require('../motor/metodo-analytics.js');
require('../motor/protocolo-aus.js');
require('../motor/protocolo.js');
require('../motor/placar.js');

var G = globalThis.G;
var M = G.motor;
var R = M.racehub;

var falhas = 0, total = 0, filaTestes = [];
function testar(nome, fn) {
  filaTestes.push({ nome: nome, fn: fn });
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

  // Categorias AUS (incluindo GreyhoundAPI FF/SE, classes Y Country < P Provincial < C City, VIC Tier 3 e SA Time-Graded)
  assert.strictEqual(R.normalizarGradeAus('Free For All'), 'FFA');
  assert.strictEqual(R.normalizarGradeAus('FF'), 'FFA');
  assert.strictEqual(R.normalizarGradeAus('FFAY'), 'FFAY');
  assert.strictEqual(R.normalizarGradeAus('FFAC'), 'FFAC');
  assert.strictEqual(R.normalizarGradeAus('SE'), 'SE');
  assert.strictEqual(R.normalizarGradeAus('Grade 5 Heat'), 'G5');
  assert.strictEqual(R.normalizarGradeAus('5C'), 'GC5');
  assert.strictEqual(R.normalizarGradeAus('4P'), 'GP4');
  assert.strictEqual(R.normalizarGradeAus('5Y'), 'GY5');
  assert.strictEqual(R.normalizarGradeAus('MC'), 'MDNC');
  assert.strictEqual(R.normalizarGradeAus('MP'), 'MDNP');
  assert.strictEqual(R.normalizarGradeAus('MY'), 'MDNY');
  assert.strictEqual(R.normalizarGradeAus('Y'), 'CLSY');
  assert.strictEqual(R.normalizarGradeAus('P'), 'CLSP');
  assert.strictEqual(R.normalizarGradeAus('C'), 'CLSC');
  assert.strictEqual(R.normalizarGradeAus('Grade 5 T3'), 'TIER');
  assert.strictEqual(R.normalizarGradeAus('Bottom Up - Grade 5'), 'TIER');
  assert.strictEqual(R.normalizarGradeAus('Mixed 4/5'), 'MX4');
  assert.strictEqual(R.normalizarGradeAus('Tier 3 - Maiden'), 'MDN');
  assert.strictEqual(R.normalizarGradeAus('Restricted Win'), 'RW');
  assert.strictEqual(R.normalizarGradeAus('TG1-4W'), 'TGW1');
  assert.strictEqual(R.normalizarGradeAus('TG5+W'), 'TGW5');

  // Subida e queda na escala AUS + classes Y (Country) < P (Provincial) < C (City/Metropolitano)
  assert.strictEqual(M.grades.comparar('G4', 'G5', 'AUS', 'AUS'), 'desce');
  assert.strictEqual(M.grades.comparar('G5', 'TIER', 'AUS', 'AUS'), 'desce');
  assert.strictEqual(M.grades.comparar('FFA', 'G3', 'AUS', 'AUS'), 'desce');
  assert.strictEqual(M.grades.comparar('MDN', 'RW', 'AUS', 'AUS'), 'sobe');
  assert.strictEqual(M.grades.comparar('RW', 'G5', 'AUS', 'AUS'), 'sobe');
  assert.strictEqual(M.grades.comparar('GY5', 'GP5', 'AUS', 'AUS'), 'sobe', '5Y (Country) -> 5P (Provincial) = subida');
  assert.strictEqual(M.grades.comparar('GP5', 'GC5', 'AUS', 'AUS'), 'sobe', '5P (Provincial) -> 5C (City) = subida');
  assert.strictEqual(M.grades.comparar('GC5', 'G5', 'AUS', 'AUS'), 'desce', '5C (City) -> G5 padrão/provincial = queda');
  assert.strictEqual(M.grades.comparar('GY5', 'G5', 'AUS', 'AUS'), 'sobe', '5Y (Country) -> G5 padrão/provincial = subida');
  assert.strictEqual(M.grades.comparar('CLSY', 'CLSP', 'AUS', 'AUS'), 'sobe', 'Y (Country) -> P (Provincial) = subida');
  assert.strictEqual(M.grades.comparar('CLSP', 'CLSC', 'AUS', 'AUS'), 'sobe', 'P (Provincial) -> C (City) = subida');
  assert.strictEqual(M.grades.comparar('MDNY', 'MDNP', 'AUS', 'AUS'), 'sobe', 'MY -> MP = subida');
  assert.strictEqual(M.grades.comparar('MDNP', 'MDNC', 'AUS', 'AUS'), 'sobe', 'MP -> MC = subida');
  assert.strictEqual(M.grades.comparar('FFAY', 'FFAP', 'AUS', 'AUS'), 'sobe', 'FFAY -> FFAP = subida');
  assert.strictEqual(M.grades.comparar('FFAP', 'FFAC', 'AUS', 'AUS'), 'sobe', 'FFAP -> FFAC = subida');
  assert.strictEqual(M.grades.comparar('TGW1', 'TGW5', 'AUS', 'AUS'), 'sobe');
  assert.strictEqual(M.grades.comparar('TGW5', 'TGW1', 'AUS', 'AUS'), 'desce');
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

testar('3. Protocolo Profissional Austrália: Exemplos 1, 2 e 3 de Traps (Inside/Middle/Outside), 4º em 28.50s vs 1º em 28.50s, Níveis 1–3 e 10 seções', function () {
  var pacote = {
    geradoEm: 1796145600000,
    reunioes: [{
      id: 'wp1', name: 'Wentworth Park', track: 'Wentworth Park', state: 'NSW', country: 'AU', date: '2026-12-02',
      corridas: [{
        raceId: 'rc_pilares', raceNumber: 4, raceName: 'NSW STAKES', distance: 520, raceClass: 'Grade 5', startTime: '2026-12-02T09:00:00.000Z', status: 'OPEN',
        runners: [
          // Exemplo 1: disputa na Trap 3 (Inside), histórico forte nas traps 1 e 2 (Inside) + 4º lugar em 28.50s (mesmo tempo da vitória do #2!)
          { entityId: 'p_ex1', tabNo: 3, boxNumber: 3, name: 'INSIDE ADAPTADO', sex: 'Dog', dob: '2024-02-01',
            formEntries: [
              { date: '2026-11-24T00:00:00.000Z', track: 'Wentworth Park', distance: 520, grade: 'Grade 5', box: 1, finishPosition: 4, raceTime: '28.50', winTime: '28.40', firstSec: '5.48', pir: '334' },
              { date: '2026-11-17T00:00:00.000Z', track: 'Wentworth Park', distance: 520, grade: 'Grade 5', box: 2, finishPosition: 2, raceTime: '28.52', winTime: '28.45', firstSec: '5.49', pir: '222' },
              { date: '2026-11-10T00:00:00.000Z', track: 'Wentworth Park', distance: 520, grade: 'Grade 5', box: 1, finishPosition: 1, raceTime: '28.54', winTime: '28.54', firstSec: '5.47', pir: '111' }
            ] },
          // Galgo B do Exemplo Prático: venceu (1º lugar) em 28.50s (mesmo tempo do 4º lugar de #3!) e tem outro pódio lento em 29.10s
          { entityId: 'p_exB', tabNo: 2, boxNumber: 2, name: 'VENCEDOR MESMO TEMPO', sex: 'Dog', dob: '2024-01-10',
            formEntries: [
              { date: '2026-11-24T00:00:00.000Z', track: 'Wentworth Park', distance: 520, grade: 'Grade 5', box: 2, finishPosition: 1, raceTime: '28.50', winTime: '28.50', firstSec: '5.52', pir: '211' },
              { date: '2026-11-17T00:00:00.000Z', track: 'Wentworth Park', distance: 520, grade: 'Grade 5', box: 4, finishPosition: 3, raceTime: '28.72', winTime: '28.50', firstSec: '5.58', pir: '433' },
              { date: '2026-11-10T00:00:00.000Z', track: 'Wentworth Park', distance: 520, grade: 'Grade 5', box: 5, finishPosition: 4, raceTime: '28.78', winTime: '28.52', firstSec: '5.60', pir: '544' }
            ] },
          // Exemplo 2: disputa na Trap 8 (Outside), mas bons desempenhos concentrados em Inside (1, 2 e 3) e mal por fora
          { entityId: 'p_ex2', tabNo: 8, boxNumber: 8, name: 'DESLOCADO NA OITO', sex: 'Dog', dob: '2023-12-01',
            formEntries: [
              { date: '2026-11-24T00:00:00.000Z', track: 'Wentworth Park', distance: 520, grade: 'Grade 5', box: 1, finishPosition: 2, raceTime: '28.60', winTime: '28.50', firstSec: '5.54', pir: '222' },
              { date: '2026-11-17T00:00:00.000Z', track: 'Wentworth Park', distance: 520, grade: 'Grade 5', box: 2, finishPosition: 1, raceTime: '28.62', winTime: '28.62', firstSec: '5.53', pir: '111' },
              { date: '2026-11-10T00:00:00.000Z', track: 'Wentworth Park', distance: 520, grade: 'Grade 5', box: 3, finishPosition: 2, raceTime: '28.65', winTime: '28.55', firstSec: '5.55', pir: '222' },
              { date: '2026-11-03T00:00:00.000Z', track: 'Wentworth Park', distance: 520, grade: 'Grade 5', box: 7, finishPosition: 6, raceTime: '29.05', winTime: '28.55', firstSec: '5.68', pir: '666' },
              { date: '2026-10-27T00:00:00.000Z', track: 'Wentworth Park', distance: 520, grade: 'Grade 5', box: 6, finishPosition: 7, raceTime: '29.12', winTime: '28.58', firstSec: '5.70', pir: '777' }
            ] },
          // Exemplo 3: disputa na Trap 7 (Outside), resultados consistentes nas traps 6, 7 e 8
          { entityId: 'p_ex3', tabNo: 7, boxNumber: 7, name: 'ESPECIALISTA OUTSIDE', sex: 'Bitch', dob: '2024-03-05',
            formEntries: [
              { date: '2026-11-24T00:00:00.000Z', track: 'Wentworth Park', distance: 520, grade: 'Grade 5', box: 6, finishPosition: 2, raceTime: '28.58', winTime: '28.50', firstSec: '5.50', pir: '222' },
              { date: '2026-11-17T00:00:00.000Z', track: 'Wentworth Park', distance: 520, grade: 'Grade 5', box: 8, finishPosition: 1, raceTime: '28.56', winTime: '28.56', firstSec: '5.49', pir: '111' },
              { date: '2026-11-10T00:00:00.000Z', track: 'Wentworth Park', distance: 520, grade: 'Grade 5', box: 7, finishPosition: 2, raceTime: '28.60', winTime: '28.52', firstSec: '5.51', pir: '222' }
            ] },
          // Nível 2: nunca correu em Wentworth Park, mas tem 515m/520m em outra pista em curva (Gosford 515m)
          { entityId: 'p_nv2', tabNo: 4, boxNumber: 4, name: 'ESTREANTE NIVEL DOIS', sex: 'Dog', dob: '2024-04-01',
            formEntries: [
              { date: '2026-11-22T00:00:00.000Z', track: 'Gosford', distance: 515, grade: 'Grade 5', box: 4, finishPosition: 1, raceTime: '29.45', winTime: '29.45', firstSec: '4.48', pir: '111' },
              { date: '2026-11-15T00:00:00.000Z', track: 'Gosford', distance: 515, grade: 'Grade 5', box: 5, finishPosition: 2, raceTime: '29.52', winTime: '29.44', firstSec: '4.51', pir: '222' }
            ] },
          // Nível 3: só correu em pista reta curta (Richmond Straight 324m)
          { entityId: 'p_nv3', tabNo: 5, boxNumber: 5, name: 'LIMITADO NIVEL TRES', sex: 'Bitch', dob: '2024-06-01',
            formEntries: [
              { date: '2026-11-20T00:00:00.000Z', track: 'Richmond Straight', distance: 324, grade: 'Maiden', box: 5, finishPosition: 1, raceTime: '17.65', winTime: '17.65', firstSec: '7.05', pir: '11' }
            ] }
        ],
        results: []
      }]
    }]
  };

  var b = M.bancoVazio();
  M.mesclar(b, R.normalizarPacote(pacote));
  var cor = b.corridas['au:rc_pilares'];
  var ac = criarAcesso(b);
  var an = M.analisar(cor, ac);
  var pr = M.protocolo(cor, an, ac, { oddsVencedor: { 5: 1.80, 3: 5.50 } }); // Mercado favorece indevidamente #5 (Nível 3!)

  assert.strictEqual(pr.ok, true);
  assert.strictEqual(pr.modo, 'AUS');
  assert.strictEqual(pr.consistencia.ok, true);
  assert.strictEqual(pr.consistencia.itens.length, 11, 'Deve validar todos os 11 itens do Controle de Qualidade');

  var p3 = pr.participantes.filter(function (x) { return x.trap === 3; })[0];
  var p8 = pr.participantes.filter(function (x) { return x.trap === 8; })[0];
  var p7 = pr.participantes.filter(function (x) { return x.trap === 7; })[0];
  var p4 = pr.participantes.filter(function (x) { return x.trap === 4; })[0];
  var p5 = pr.participantes.filter(function (x) { return x.trap === 5; })[0];

  // Exemplos 1, 2 e 3 de adaptação às traps
  assert.strictEqual(p3.traps.adaptacao, 'favoravel', 'Exemplo 1: Trap 3 com histórico forte em 1 e 2 deve ser favorável');
  assert.strictEqual(p8.traps.adaptacao, 'desfavoravel', 'Exemplo 2: Trap 8 com histórico bom só em Inside 1–3 deve ser desfavorável');
  assert.strictEqual(p7.traps.adaptacao, 'favoravel', 'Exemplo 3: Trap 7 com consistência em 6, 7 e 8 deve ser favorável');

  // Exemplo Prático da Seção 2: 4º lugar em 28.50s igualando a vitória de #2 em 28.50s!
  assert.ok(p3.destaqueTempoPosicao && p3.destaqueTempoPosicao.indexOf('4º lugar marcando 28.50 s') >= 0, 'Deve destacar o 4º lugar em 28.50 s frente à vitória em 28.50 s');

  // Hierarquia Nível 1, Nível 2 e Nível 3
  assert.strictEqual(p3.comparabilidade.nivel, 1);
  assert.strictEqual(p4.comparabilidade.nivel, 2);
  assert.strictEqual(p5.comparabilidade.nivel, 3);

  // Independência das odds (Seção 11): #5 com odd 1.80 NÃO vira 1º colocado técnico, e divergência é explicada!
  assert.notStrictEqual(pr.ordemPrevista[0].trap, 5);
  assert.ok(pr.mercado.divergencias.length >= 1);

  // Relatório em texto segue as 10 seções da Seção 14 sem texto quebrado
  assert.ok(!/undefined|NaN|\[object Object\]/.test(pr.textoFormatado));
  ['1. IDENTIFICAÇÃO DA CORRIDA', '2. ANÁLISE INDIVIDUAL', '3. ANÁLISE DAS TRAPS', '4. COMPARAÇÃO DOS TEMPOS E COLOCAÇÕES',
   '5. DINÂMICA PROVÁVEL', '6. TOP 3 PREVISTO', '7. ORDEM COMPLETA', '8. MELHORES AVBs', '9. PRINCIPAIS RISCOS', '10. CONCLUSÃO'].forEach(function (sec) {
    assert.ok(pr.textoFormatado.indexOf(sec) >= 0, 'Faltou seção no relatório AUS: ' + sec);
  });
});

testar('4. Roda o Protocolo Profissional Austrália nas corridas reais capturadas: 100% de consistência, <= 8 ativos e zero reservas em trap 9/10', function () {
  var fs = require('fs');
  var path = require('path');
  var arq = path.resolve(__dirname, '../../dados/aus-recente.json');
  if (!fs.existsSync(arq)) return;
  var bReal = M.bancoVazio();
  M.mesclar(bReal, R.normalizarPacote(JSON.parse(fs.readFileSync(arq, 'utf8'))));
  var acReal = criarAcesso(bReal);
  var ids = Object.keys(bReal.corridas);
  assert.ok(ids.length >= 50, 'Esperava >= 50 corridas no pacote AUS, veio ' + ids.length);
  ids.forEach(function (id) {
    var c = bReal.corridas[id];
    var an = M.analisar(c, acReal);
    if (!an.ok) return;
    var ativos = an.caes.filter(function (x) { return !x.fora; });
    assert.ok(ativos.length <= 8, 'Mais de 8 ativos em ' + id + ': ' + ativos.length);
    assert.ok(ativos.every(function (x) { return x.trap >= 1 && x.trap <= 8; }), 'Reserva ativa em trap 9/10 em ' + id);
    var pr = M.protocolo(c, an, acReal, {});
    assert.strictEqual(pr.ok, true, 'Falha em ' + id);
    assert.strictEqual(pr.modo, 'AUS');
    assert.strictEqual(pr.consistencia.ok, true, 'Inconsistência em ' + id);
    assert.ok(!/undefined|NaN|\[object Object\]/.test(pr.textoFormatado), 'Texto quebrado em ' + id);
  });
});

testar('5. GAL-04: Promoção de reservas AUS para box retirado, formato WA de 6 cães (sem 3 e 6) e reservas excedentes', function () {
  var formMin = [{ date: '2026-11-20', track: 'Mandurah', distance: 400, grade: '5', box: 2, finishPosition: 2, raceTime: '22.55', winTime: '22.40', firstSec: '6.35', pir: '22' }];
  var pac = {
    geradoEm: 1796200000000,
    reunioes: [
      {
        id: 'man1', name: 'Mandurah', track: 'Mandurah', state: 'WA', country: 'AU', date: '2026-12-01',
        corridas: [{
          // Caso A (Mandurah R6): titular do box 8 retirado; reserva #9 (boxNumber=9) promovida para trap 8 e aparece em PLACING com tabNo=9
          raceId: 'man_r6', raceNumber: 6, distance: 400, raceClass: 'Grade 5', startTime: '2026-12-01T13:15:00.000Z', status: 'FINAL',
          runners: [1, 2, 3, 4, 5, 6, 7].map(function (b) {
            return { entityId: 'm' + b, tabNo: b, boxNumber: b, name: 'MAN DOG ' + b, scratched: false, emergency: false, formEntries: formMin };
          }).concat([
            { entityId: 'm8_scr', tabNo: 8, boxNumber: 8, name: 'SOLID AXLE', scratched: true, emergency: false, formEntries: formMin },
            { entityId: 'm9_prom', tabNo: 9, boxNumber: 9, name: 'CERULEAN POPPY', scratched: false, emergency: false, formEntries: formMin }
          ]),
          results: [
            { dividendType: 'PLACING-1', position: 1, tabNo: 9, runnerName: 'CERULEAN POPPY', raceTime: '22.41', startingPrice: 2.80 },
            { dividendType: 'PLACING-2', position: 2, tabNo: 1, runnerName: 'MAN DOG 1', raceTime: '22.50', startingPrice: 4.00 },
            { dividendType: 'PLACING-3', position: 3, tabNo: 2, runnerName: 'MAN DOG 2', raceTime: '22.60', startingPrice: 5.50 },
            { dividendType: 'PLACING-4', position: 4, tabNo: 3, runnerName: 'MAN DOG 3', raceTime: '22.70', startingPrice: 8.00 }
          ]
        }]
      },
      {
        id: 'can1', name: 'Cannington', track: 'Cannington', state: 'WA', country: 'AU', date: '2026-12-02',
        corridas: [{
          // Caso B (Cannington R10 WA): 6 titulares em 1-2-4-5-7-8 (boxes 3 e 6 vagos estruturais, nenhum scratched) + 2 reservas em espera
          raceId: 'can_r10', raceNumber: 10, distance: 520, raceClass: 'Grade 5', startTime: '2026-12-02T14:10:00.000Z', status: 'OPEN',
          runners: [1, 2, 4, 5, 7, 8].map(function (b) {
            return { entityId: 'c' + b, tabNo: b, boxNumber: b, name: 'CAN DOG ' + b, scratched: false, emergency: false, formEntries: formMin };
          }).concat([
            { entityId: 'c9', tabNo: 9, boxNumber: 9, name: 'DISARMED', scratched: false, emergency: false, formEntries: formMin },
            { entityId: 'c10', tabNo: 10, boxNumber: 10, name: 'EXCUSE MY FRENCH', scratched: false, emergency: false, formEntries: formMin }
          ]),
          results: []
        }]
      },
      {
        id: 'tar1', name: 'Taree', track: 'Taree', state: 'NSW', country: 'AU', date: '2026-12-02',
        corridas: [{
          // Caso C (Taree R7): 1 titular retirado no box 6 + 2 reservas não retiradas (#9 entra no box 6; #10 excedente fica naoCorre=true!)
          raceId: 'tar_r7', raceNumber: 7, distance: 300, raceClass: 'Grade 5', startTime: '2026-12-02T05:00:00.000Z', status: 'OPEN',
          runners: [1, 2, 3, 4, 5, 6, 7, 8].map(function (b) {
            return { entityId: 't' + b, tabNo: b, boxNumber: b, name: 'TAR DOG ' + b, scratched: b === 6, emergency: false, formEntries: formMin };
          }).concat([
            { entityId: 't9', tabNo: 9, boxNumber: 9, name: 'PRINCE OF CHARM', scratched: false, emergency: false, formEntries: formMin },
            { entityId: 't10', tabNo: 10, boxNumber: 10, name: 'LITTLE BEAST', scratched: false, emergency: false, formEntries: formMin }
          ]),
          results: []
        }]
      }
    ]
  };

  var b = M.bancoVazio();
  M.mesclar(b, R.normalizarPacote(pac));
  var ac = criarAcesso(b);

  // Mandurah R6: Cerulean Poppy no trap 8, ativa, e resultado mapeia tabNo=9 para trap 8 sem colocá-la em naoCorreram
  var corMan = b.corridas['au:man_r6'];
  var anMan = M.analisar(corMan, ac);
  var atMan = anMan.caes.filter(function (d) { return !d.fora; });
  assert.strictEqual(atMan.length, 8);
  var box8Man = atMan.filter(function (d) { return d.trap === 8; })[0];
  assert.strictEqual(box8Man.nome, 'Cerulean Poppy');
  assert.strictEqual(b.resultados['au:man_r6'].ordem[0].trap, 8);
  assert.strictEqual(b.resultados['au:man_r6'].naoCorreram.some(function (n) { return n.trap === 8; }), false);

  // Cannington R10: exatamente 6 ativos nos boxes 1-2-4-5-7-8; boxes 3 e 6 vagos; reservas 9 e 10 naoCorre=true
  var corCan = b.corridas['au:can_r10'];
  var anCan = M.analisar(corCan, ac);
  var atCan = anCan.caes.filter(function (d) { return !d.fora; });
  assert.strictEqual(atCan.length, 6);
  assert.deepStrictEqual(atCan.map(function (d) { return d.trap; }), [1, 2, 4, 5, 7, 8]);
  assert.strictEqual(corCan.corredores.filter(function (x) { return x.trap === 9; })[0].naoCorre, true);
  assert.strictEqual(corCan.corredores.filter(function (x) { return x.trap === 10; })[0].naoCorre, true);

  // Taree R7: 8 ativos, Prince Of Charm promovido ao box 6 e Little Beast (#10) fora
  var corTar = b.corridas['au:tar_r7'];
  var anTar = M.analisar(corTar, ac);
  var atTar = anTar.caes.filter(function (d) { return !d.fora; });
  assert.strictEqual(atTar.length, 8);
  assert.strictEqual(atTar.filter(function (d) { return d.trap === 6; })[0].nome, 'Prince Of Charm');
  assert.strictEqual(corTar.corredores.filter(function (x) { return x.trap === 10; })[0].naoCorre, true);
});

testar('6. GAL-03 + GAL-13: Ignora odds placeholder <= 1.05, suprime mercado sem reajuste e usa card validado no resultado sem SP', function () {
  var formMin = [{ date: '2026-11-20', track: 'Capalaba', distance: 366, grade: '5', box: 1, finishPosition: 2, raceTime: '19.95', winTime: '19.80', firstSec: '1.90', pir: '22' }];
  var pac = {
    geradoEm: 1796200000000,
    reunioes: [{
      id: 'cap1', name: 'Capalaba', track: 'Capalaba', state: 'QLD', country: 'AU', date: '2026-12-02',
      corridas: [
        {
          // 8 corredores a 1.02 placeholder
          raceId: 'cap_102', raceNumber: 1, distance: 366, raceClass: 'Grade 5', startTime: '2026-12-02T03:00:00.000Z', status: 'OPEN',
          runners: [1, 2, 3, 4, 5, 6, 7, 8].map(function (b) {
            return { entityId: 'p' + b, tabNo: b, boxNumber: b, name: 'PLACEHOLDER ' + b, odds: [{ bookmaker: 'BetFair', winOdds: 1.02 }], formEntries: formMin };
          }),
          results: []
        },
        {
          // Overround < 0.96 por favorito retirado sem reforma (Meadows R7)
          raceId: 'mep_sem_reforma', raceNumber: 7, distance: 366, raceClass: 'Grade 5', startTime: '2026-12-02T04:00:00.000Z', status: 'OPEN',
          runners: [
            { entityId: 'r1', tabNo: 1, boxNumber: 1, name: 'DOG ONE', odds: [{ bookmaker: 'TAB', winOdds: 4.50 }], formEntries: formMin },
            { entityId: 'r2', tabNo: 2, boxNumber: 2, name: 'DOG TWO', odds: [{ bookmaker: 'TAB', winOdds: 6.00 }], formEntries: formMin },
            { entityId: 'r3', tabNo: 3, boxNumber: 3, name: 'DOG THREE', odds: [{ bookmaker: 'TAB', winOdds: 8.00 }], formEntries: formMin },
            { entityId: 'r4', tabNo: 4, boxNumber: 4, name: 'DOG FOUR', odds: [{ bookmaker: 'TAB', winOdds: 10.00 }], formEntries: formMin },
            { entityId: 'r5', tabNo: 5, boxNumber: 5, name: 'DOG FIVE', odds: [{ bookmaker: 'TAB', winOdds: 14.00 }], formEntries: formMin },
            { entityId: 'r6', tabNo: 6, boxNumber: 6, name: 'DOG SIX', odds: [{ bookmaker: 'TAB', winOdds: 21.00 }], formEntries: formMin },
            { entityId: 'r7', tabNo: 7, boxNumber: 7, name: 'FAV SCRATCHED', scratched: true, odds: [{ bookmaker: 'TAB', winOdds: 1.90 }], formEntries: formMin }
          ],
          results: []
        },
        {
          // Bulli R5: linha PLACING do favorito batido (#1 a 2.10) veio faltando no resultado; vencedor #2 a 3.40 NÃO pode virar fav=true!
          raceId: 'bul_r5', raceNumber: 5, distance: 366, raceClass: 'Grade 5', startTime: '2026-12-02T05:00:00.000Z', status: 'FINAL',
          runners: [
            { entityId: 'b1', tabNo: 1, boxNumber: 1, name: 'REAL FAV', odds: [{ bookmaker: 'TAB', winOdds: 2.10 }], formEntries: formMin },
            { entityId: 'b2', tabNo: 2, boxNumber: 2, name: 'SECOND FAV', odds: [{ bookmaker: 'TAB', winOdds: 3.40 }], formEntries: formMin },
            { entityId: 'b3', tabNo: 3, boxNumber: 3, name: 'THIRD', odds: [{ bookmaker: 'TAB', winOdds: 5.50 }], formEntries: formMin },
            { entityId: 'b4', tabNo: 4, boxNumber: 4, name: 'FOURTH', odds: [{ bookmaker: 'TAB', winOdds: 8.00 }], formEntries: formMin },
            { entityId: 'b5', tabNo: 5, boxNumber: 5, name: 'FIFTH', odds: [{ bookmaker: 'TAB', winOdds: 12.00 }], formEntries: formMin }
          ],
          results: [
            { dividendType: 'PLACING-1', position: 1, tabNo: 2, runnerName: 'SECOND FAV', raceTime: '19.82', startingPrice: 3.40 },
            { dividendType: 'PLACING-2', position: 2, tabNo: 3, runnerName: 'THIRD', raceTime: '19.90', startingPrice: 5.50 },
            { dividendType: 'PLACING-3', position: 3, tabNo: 4, runnerName: 'FOURTH', raceTime: '20.00', startingPrice: 8.00 },
            { dividendType: 'PLACING-4', position: 4, tabNo: 5, runnerName: 'FIFTH', raceTime: '20.10', startingPrice: 12.00 }
          ]
        }
      ]
    }]
  };

  var b = M.bancoVazio();
  M.mesclar(b, R.normalizarPacote(pac));
  var ac = criarAcesso(b);

  var c102 = b.corridas['au:cap_102'];
  assert.strictEqual(c102.oddsValidas, false);
  assert.ok(c102.corredores.every(function (cr) { return cr.spPrevDec === null; }), 'Odds 1.02 devem virar null');
  var pr102 = M.protocolo(c102, M.analisar(c102, ac), ac, {});
  assert.strictEqual(pr102.mercado.temOdds, false);
  assert.strictEqual(pr102.mercado.divergencias.length, 0);

  var cMep = b.corridas['au:mep_sem_reforma'];
  assert.strictEqual(cMep.oddsValidas, false);
  var prMep = M.protocolo(cMep, M.analisar(cMep, ac), ac, {});
  assert.strictEqual(prMep.mercado.temOdds, false);
  assert.strictEqual(prMep.mercado.divergencias.length, 0);

  var rBul = b.resultados['au:bul_r5'];
  assert.strictEqual(rBul.ordem[0].fav, false, '2º favorito a 3.40 não pode virar fav quando #1 a 2.10 largou e ficou fora dos placings');
});

testar('7. GA-01 + GAL-05: sincronizar-aus preserva pacote em falha total/parcial e recupera formEntries perdidas no ciclo seguinte', async function () {
  var fs = require('fs');
  var os = require('os');
  var path = require('path');
  var sync = require('../../ferramentas/sincronizar-aus.js');

  var dirTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'galgos-aus-test-'));
  var arqTmp = path.join(dirTmp, 'aus-recente.json');

  try {
    var semente = {
      geradoEm: 1796100000000,
      datas: ['2026-12-01', '2026-12-02'],
      reunioes: [
        {
          id: 'm_dia1', name: 'Sandown', track: 'Sandown', state: 'VIC', country: 'AU', date: '2026-12-01',
          corridas: [{
            raceId: 'r_dia1', raceNumber: 1, distance: 515, raceClass: 'Grade 5', startTime: '2026-12-01T08:00:00.000Z', status: 'FINAL',
            runners: [{ entityId: 'd1', tabNo: 1, boxNumber: 1, name: 'SANDOWN ONE', last10: '121', odds: [], formEntries: [{ date: '2026-11-20', track: 'Sandown', distance: 515, grade: '5', box: 1, finishPosition: 1, raceTime: '29.50', winTime: '29.50' }] }],
            results: [{ dividendType: 'PLACING-1', position: 1, tabNo: 1, runnerName: 'SANDOWN ONE', raceTime: '29.45', startingPrice: 2.40 }],
            _formOk: true, _coreTs: 1796100000000
          }]
        },
        {
          id: 'm_dia2', name: 'Traralgon', track: 'Traralgon', state: 'VIC', country: 'AU', date: '2026-12-02',
          corridas: [{
            // Simulando corrida que antes teve falha de part=form: runners têm last10, formEntries vazio e mesmo se tivesse _formOk=true antigo deve se autocurar!
            raceId: 'r_tra', raceNumber: 11, distance: 395, raceClass: 'Grade 5', startTime: '2026-12-02T23:00:00.000Z', status: 'OPEN',
            runners: [{ entityId: 'dt1', tabNo: 1, boxNumber: 1, name: 'TRARALGON DOG', last10: '3214', odds: [], formEntries: [] }],
            results: [],
            _formOk: true, _coreTs: 1796100000000
          }]
        }
      ]
    };
    var jsonOriginal = JSON.stringify(semente);
    fs.writeFileSync(arqTmp, jsonOriginal);

    // (a) Falha total de rede (HTTP 403 em todas as datas): deve lançar erro != 0 e manter o arquivo intacto (jamais gravar 89 bytes!)
    var falhouTotal = false;
    try {
      await sync.executarSincronizacao({
        destino: arqTmp,
        datas: ['2026-12-01', '2026-12-02'],
        agora: Date.parse('2026-12-02T10:00:00.000Z'),
        pausaMs: 0,
        buscarJson: async function () { throw new Error('HTTP 403'); }
      });
    } catch (e) {
      falhouTotal = (e.codigoSaida || 1) !== 0;
    }
    assert.strictEqual(falhouTotal, true, 'Falha total de rede deve rejeitar com código != 0');
    assert.strictEqual(fs.readFileSync(arqTmp, 'utf8'), jsonOriginal, 'Arquivo anterior deve ficar 100% intacto após falha total');

    // (b) Falha parcial na data 2026-12-01 + recuperação de formEntries de Traralgon no ramo `else if (ant)` (longe da largada, sem `precisaCore`!)
    var resParcial = await sync.executarSincronizacao({
      destino: arqTmp,
      datas: ['2026-12-01', '2026-12-02'],
      agora: Date.parse('2026-12-02T10:00:00.000Z'), // 13h antes da largada -> precisaCore === false!
      pausaMs: 0,
      buscarJson: async function (url) {
        if (url.indexOf('date=2026-12-01') >= 0) throw new Error('HTTP 503');
        if (url.indexOf('date=2026-12-02') >= 0) {
          return {
            meetings: [{
              id: 'm_dia2', name: 'Traralgon', track: 'Traralgon', state: 'VIC', country: 'AU', raceType: 'GREYHOUND', date: '2026-12-02',
              races: [{ id: 'r_tra', raceNumber: 11, distance: 395, raceClass: 'Grade 5', startTime: '2026-12-02T23:00:00.000Z', status: 'OPEN' }]
            }]
          };
        }
        if (url.indexOf('part=form') >= 0) {
          return {
            runners: [{
              tabNo: 1,
              formEntries: [{ date: '2026-11-25', track: 'Traralgon', distance: 395, grade: '5', box: 2, finishPosition: 1, raceTime: '22.15', winTime: '22.15' }]
            }]
          };
        }
        throw new Error('URL inesperada: ' + url);
      }
    });

    assert.deepStrictEqual(resParcial.datasFalharam, ['2026-12-01']);
    var salvo = JSON.parse(fs.readFileSync(arqTmp, 'utf8'));
    assert.strictEqual(salvo.reunioes.length, 2, 'Deve preservar a reunião íntegra de 2026-12-01 e atualizar 2026-12-02');
    var cTra = salvo.reunioes.filter(function (m) { return m.id === 'm_dia2'; })[0].corridas[0];
    assert.strictEqual(cTra.runners[0].formEntries.length, 1, 'Deve gravar formEntries recuperadas mesmo no ramo else if (ant)');
    assert.strictEqual(cTra._formOk, true);
  } finally {
    fs.rmSync(dirTmp, { recursive: true, force: true });
  }
});

testar('8. GAL-02 (6a): Calibração FATOR_SIGMA_SIM_AUS melhora Brier, LogLoss e calibração fora da amostra preservando mu e ordem 1º..8º', function () {
  var fs = require('fs');
  var path = require('path');

  // 1) Fixture determinística de 12 corridas AUS (imune à rotação diária de aus-recente.json às 00:00 AEST)
  var mkForm = function (base, n) {
    var out = [];
    for (var k = 0; k < n; k++) {
      out.push({ date: '2026-11-' + String(25 - k * 4).padStart(2, '0'), track: 'Sandown', distance: 515, grade: '5', box: (k % 8) + 1, finishPosition: k < 2 ? 2 : 4, raceTime: (base + k * 0.04).toFixed(2), winTime: '29.50', firstSec: '5.15', pir: '333' });
    }
    return out;
  };
  // Nos resultados reais de 8 boxes AUS, o acerto nos pares A×B gira em torno de ~61-65% (tráfego na 1ª curva)
  var vencedoresReais = [1, 3, 2, 5, 1, 6, 2, 4, 7, 1, 3, 4];
  var ordensChegada = [
    [1, 4, 2, 7, 3, 8, 5, 6], [3, 1, 6, 2, 8, 4, 7, 5], [2, 5, 1, 7, 3, 8, 4, 6], [5, 2, 1, 8, 4, 3, 6, 7],
    [1, 6, 3, 2, 7, 5, 8, 4], [6, 1, 4, 2, 8, 3, 5, 7], [2, 7, 1, 5, 3, 4, 8, 6], [4, 2, 6, 1, 8, 3, 7, 5],
    [7, 1, 3, 2, 6, 4, 5, 8], [1, 5, 2, 8, 4, 3, 7, 6], [3, 2, 7, 1, 5, 8, 4, 6], [4, 1, 5, 3, 7, 2, 8, 6]
  ];
  var pacSint = {
    geradoEm: 1796200000000,
    reunioes: [{
      id: 'sap_cal', name: 'Sandown', track: 'Sandown', state: 'VIC', country: 'AU', date: '2026-12-02',
      corridas: vencedoresReais.map(function (_, idx) {
        var ord = ordensChegada[idx];
        return {
          raceId: 'cal_r' + (idx + 1), raceNumber: idx + 1, distance: 515, raceClass: 'Grade 5',
          startTime: '2026-12-02T0' + Math.floor(idx / 2 + 1) + ':' + (idx % 2 ? '30' : '00') + ':00.000Z', status: 'FINAL',
          runners: [1, 2, 3, 4, 5, 6, 7, 8].map(function (b) {
            return { entityId: 'cd_' + idx + '_' + b, tabNo: b, boxNumber: b, name: 'CAL DOG ' + b, formEntries: mkForm(29.55 + (b - 1) * 0.11, 4) };
          }),
          results: ord.map(function (tab, pIdx) {
            return { dividendType: 'PLACING-' + (pIdx + 1), position: pIdx + 1, tabNo: tab, runnerName: 'CAL DOG ' + tab, raceTime: (29.55 + pIdx * 0.12).toFixed(2), startingPrice: 3.0 + tab };
          })
        };
      })
    }]
  };

  function medirBanco(b, idsCorridas, idsResultados) {
    var ac = criarAcesso(b);
    function rodarCom(fator) {
      var orig = M.FATOR_SIGMA_SIM_AUS;
      M.FATOR_SIGMA_SIM_AUS = fator;
      try {
        var musPorId = {}, ordProtPorId = {}, listaPlacar = [];
        var brier = 0, logLoss = 0, nPares = 0;
        idsCorridas.forEach(function (id) {
          var c = b.corridas[id];
          var an = M.analisar(c, ac);
          if (!an || !an.ok) return;
          var pr = M.protocolo(c, an, ac, {});
          musPorId[id] = an.caes.map(function (d) { return d.mu; });
          ordProtPorId[id] = pr.ordemPrevista.map(function (o) { return o.trap; });
        });
        idsResultados.forEach(function (id) {
          var c = b.corridas[id], r = b.resultados[id];
          if (!c || !r || !(c.fontes && c.fontes.form)) return;
          var an = M.analisar(c, ac);
          if (!an || !an.ok) return;
          listaPlacar.push({ corrida: c, analise: an, resultado: r });
          var nr = {};
          (r.naoCorreram || []).forEach(function (n) { if (n && n.trap) nr[n.trap] = 1; });
          var pos = {};
          (r.ordem || []).forEach(function (o) { if (o && o.trap && o.pos >= 1 && o.pos <= 8) pos[o.trap] = o.pos; });
          var at = an.caes.filter(function (d) { return !d.fora && !nr[d.trap]; });
          for (var i = 0; i < at.length; i++) {
            for (var j = i + 1; j < at.length; j++) {
              var pa = pos[at[i].trap], pb = pos[at[j].trap];
              var frente = null;
              if (pa && pb && pa !== pb) frente = pa < pb ? 'A' : 'B';
              else if ((r.completo || pa <= 3) && pa && !pb) frente = 'A';
              else if ((r.completo || pb <= 3) && pb && !pa) frente = 'B';
              if (!frente) continue;
              var pAB = an.matriz[at[i].trap][at[j].trap];
              if (pAB === 0.5) continue;
              var pFav = Math.min(1 - 1e-6, Math.max(1e-6, pAB > 0.5 ? pAB : 1 - pAB));
              var y = (pAB > 0.5 ? 'A' : 'B') === frente ? 1 : 0;
              nPares++;
              brier += (pFav - y) * (pFav - y);
              logLoss += -(y * Math.log(pFav) + (1 - y) * Math.log(1 - pFav));
            }
          }
        });
        var pl = M.placar(listaPlacar);
        var ece = 0;
        pl.faixas.forEach(function (fx) {
          if (fx.pares > 0) ece += (fx.pares / pl.pares.de) * Math.abs(fx.esperado / fx.pares - fx.acertos / fx.pares);
        });
        return { musPorId: musPorId, ordProtPorId: ordProtPorId, nPares: nPares, brier: nPares ? brier / nPares : 0, logLoss: nPares ? logLoss / nPares : 0, ece: ece };
      } finally {
        M.FATOR_SIGMA_SIM_AUS = orig;
      }
    }
    return { sem: rodarCom(1.0), cal: rodarCom(M.FATOR_SIGMA_SIM_AUS) };
  }

  var bSint = M.bancoVazio();
  M.mesclar(bSint, R.normalizarPacote(pacSint));
  var mSint = medirBanco(bSint, Object.keys(bSint.corridas).sort(), Object.keys(bSint.resultados).sort());
  assert.deepStrictEqual(mSint.cal.musPorId, mSint.sem.musPorId, 'mu previsto AUS deve permanecer 100% invariante');
  assert.deepStrictEqual(mSint.cal.ordProtPorId, mSint.sem.ordProtPorId, 'Ordem prevista 1º..8º do protocolo AUS deve permanecer 100% invariante');
  assert.ok(mSint.cal.brier < mSint.sem.brier - 0.01, 'Brier deve melhorar na fixture AUS');
  assert.ok(mSint.cal.logLoss < mSint.sem.logLoss - 0.03, 'LogLoss deve melhorar na fixture AUS');
  assert.ok(mSint.cal.ece < mSint.sem.ece * 0.5, 'ECE deve cair substancialmente na fixture AUS');

  // 2) Pacote real atual em dados/aus-recente.json (qualquer janela rolante de datas)
  var arq = path.resolve(__dirname, '../../dados/aus-recente.json');
  if (fs.existsSync(arq)) {
    var bReal = M.bancoVazio();
    M.mesclar(bReal, R.normalizarPacote(JSON.parse(fs.readFileSync(arq, 'utf8'))));
    var idsC = Object.keys(bReal.corridas).sort();
    var idsR = Object.keys(bReal.resultados).filter(function (id) {
      var c = bReal.corridas[id];
      return c && c.fontes && c.fontes.form;
    }).sort();
    var mReal = medirBanco(bReal, idsC, idsR);
    assert.deepStrictEqual(mReal.cal.musPorId, mReal.sem.musPorId, 'mu previsto AUS real deve permanecer 100% invariante');
    assert.deepStrictEqual(mReal.cal.ordProtPorId, mReal.sem.ordProtPorId, 'Ordem prevista 1º..8º real deve permanecer 100% invariante');
    if (idsR.length >= 50) {
      assert.ok(mReal.cal.brier < mReal.sem.brier - 0.004, 'Brier fora da amostra deve melhorar no pacote AUS real: ' + mReal.sem.brier + ' -> ' + mReal.cal.brier);
      assert.ok(mReal.cal.logLoss < mReal.sem.logLoss - 0.015, 'LogLoss fora da amostra deve melhorar no pacote AUS real: ' + mReal.sem.logLoss + ' -> ' + mReal.cal.logLoss);
      assert.ok(mReal.cal.ece < mReal.sem.ece * 0.5, 'ECE fora da amostra deve cair pela metade ou mais: ' + mReal.sem.ece + ' -> ' + mReal.cal.ece);
    }
  }
});

testar('9. Regra definitiva de categorias (UK/IE vs AU Grades, Maiden sem vitórias, FFA elite, escalas especiais e impacto em Classificação/AVBs/Top 3)', function () {
  // 1) UK/IE: menor número = melhor nível competitivo
  assert.strictEqual(M.grades.comparar('A2', 'A1', 'GB', 'GB'), 'sobe');
  assert.strictEqual(M.grades.comparar('A3', 'A2', 'GB', 'GB'), 'sobe');
  assert.strictEqual(M.grades.comparar('A7', 'A6', 'GB', 'GB'), 'sobe');
  assert.strictEqual(M.grades.comparar('A6', 'A7', 'GB', 'GB'), 'desce');
  assert.strictEqual(M.grades.comparar('A7', 'A6', 'IRE', 'IRE'), 'sobe');
  assert.strictEqual(M.grades.comparar('A6', 'A7', 'IRE', 'IRE'), 'desce');

  // 2) Austrália (AU) — Grades convencionais: menor número = melhor nível competitivo
  assert.strictEqual(M.grades.comparar('G7', 'G6', 'AUS', 'AUS'), 'sobe', 'Grade 7 -> Grade 6 = subida de nível');
  assert.strictEqual(M.grades.comparar('G6', 'G5', 'AUS', 'AUS'), 'sobe', 'Grade 6 -> Grade 5 = subida de nível');
  assert.strictEqual(M.grades.comparar('G5', 'G4', 'AUS', 'AUS'), 'sobe', 'Grade 5 -> Grade 4 = subida de nível');
  assert.strictEqual(M.grades.comparar('G2', 'G1', 'AUS', 'AUS'), 'sobe', 'Grade 2 -> Grade 1 = subida de nível');
  assert.strictEqual(M.grades.comparar('G1', 'G5', 'AUS', 'AUS'), 'desce', 'Grade 1 -> Grade 5 = queda de nível');

  // 3) Tratamento especial de Maiden (sem vitórias), FFA (elite acima das grades) e convenções especiais
  var patMdn = M.grades.patamar('MDN', 'AUS');
  var patFfa = M.grades.patamar('FFA', 'AUS');
  var patG1 = M.grades.patamar('G1', 'AUS');
  var patG3 = M.grades.patamar('G3', 'AUS');
  var patG5 = M.grades.patamar('G5', 'AUS');
  var patG7 = M.grades.patamar('G7', 'AUS');
  assert.strictEqual(patMdn.ehMaiden, true, 'Maiden reconhecida como condição sem vitórias');
  assert.strictEqual(patFfa.ehFfa, true, 'FFA reconhecida como categoria de elite acima das grades');
  assert.strictEqual(patG1.codigo, 'elite');
  assert.strictEqual(patG3.codigo, 'avancada');
  assert.strictEqual(patG5.codigo, 'intermediaria');
  assert.strictEqual(patG7.codigo, 'base');
  assert.strictEqual(M.grades.comparar('MDN', 'G7', 'AUS', 'AUS'), 'sobe');
  assert.strictEqual(M.grades.comparar('G1', 'FFA', 'AUS', 'AUS'), 'sobe');
  assert.strictEqual(M.grades.comparar('FFA', 'G1', 'AUS', 'AUS'), 'desce');

  // Classificações especiais consultam sua própria convenção (Time-Graded por vitórias vs Masters/códigos próprios)
  assert.strictEqual(M.grades.comparar('TGW1', 'TGW5', 'AUS', 'AUS'), 'sobe');
  assert.strictEqual(M.grades.comparar('MST', 'G5', 'AUS', 'AUS'), null);
  assert.strictEqual(M.grades.comparar('INV', 'G5', 'AUS', 'AUS'), null);

  // 4) Aplicação direta na análise: dois galgos com tempos/splits/traps equivalentes hoje em Grade 5,
  //    mas Box 1 cai de Grade 2 -> Grade 5 (enfrenta nível inferior) e Box 2 sobe de Grade 7 -> Grade 5 (enfrenta nível superior)
  var runsDeGrade = function (gradeAnt) {
    return [
      { date: '2026-11-24T00:00:00.000Z', track: 'Wentworth Park', distance: 520, grade: gradeAnt, box: 1, finishPosition: 2, raceTime: '29.95', winTime: '29.85', firstSec: '5.50', pir: '222' },
      { date: '2026-11-17T00:00:00.000Z', track: 'Wentworth Park', distance: 520, grade: gradeAnt, box: 2, finishPosition: 2, raceTime: '29.98', winTime: '29.88', firstSec: '5.51', pir: '222' },
      { date: '2026-11-10T00:00:00.000Z', track: 'Wentworth Park', distance: 520, grade: gradeAnt, box: 1, finishPosition: 3, raceTime: '30.00', winTime: '29.90', firstSec: '5.52', pir: '223' }
    ];
  };
  var pacImpacto = {
    geradoEm: 1796145600000,
    reunioes: [{
      id: 'wp_cat', name: 'Wentworth Park', track: 'Wentworth Park', state: 'NSW', country: 'AU', date: '2026-12-02',
      corridas: [{
        raceId: 'rc_cat_impacto', raceNumber: 5, distance: 520, raceClass: 'Grade 5', startTime: '2026-12-02T10:00:00.000Z', status: 'OPEN',
        runners: [
          { entityId: 'c_cai', tabNo: 1, boxNumber: 1, name: 'ELITE DESCENDO', sex: 'Dog', dob: '2024-01-01', formEntries: runsDeGrade('Grade 2') },
          { entityId: 'c_sobe', tabNo: 2, boxNumber: 2, name: 'BASE SUBINDO', sex: 'Dog', dob: '2024-01-01', formEntries: runsDeGrade('Grade 7') },
          { entityId: 'c_out3', tabNo: 3, boxNumber: 3, name: 'RIVAL TRES', sex: 'Dog', dob: '2024-01-01', formEntries: [
            { date: '2026-11-24T00:00:00.000Z', track: 'Wentworth Park', distance: 520, grade: 'Grade 5', box: 3, finishPosition: 5, raceTime: '30.35', winTime: '29.90', firstSec: '5.62', pir: '555' },
            { date: '2026-11-17T00:00:00.000Z', track: 'Wentworth Park', distance: 520, grade: 'Grade 5', box: 3, finishPosition: 5, raceTime: '30.38', winTime: '29.92', firstSec: '5.63', pir: '555' }
          ] },
          { entityId: 'c_out4', tabNo: 4, boxNumber: 4, name: 'RIVAL QUATRO', sex: 'Dog', dob: '2024-01-01', formEntries: [
            { date: '2026-11-24T00:00:00.000Z', track: 'Wentworth Park', distance: 520, grade: 'Grade 5', box: 4, finishPosition: 6, raceTime: '30.45', winTime: '29.90', firstSec: '5.66', pir: '666' },
            { date: '2026-11-17T00:00:00.000Z', track: 'Wentworth Park', distance: 520, grade: 'Grade 5', box: 4, finishPosition: 6, raceTime: '30.48', winTime: '29.92', firstSec: '5.67', pir: '666' }
          ] }
        ],
        results: []
      }]
    }]
  };

  var bImp = M.bancoVazio();
  M.mesclar(bImp, R.normalizarPacote(pacImpacto));
  var corImp = bImp.corridas['au:rc_cat_impacto'];
  var acImp = criarAcesso(bImp);
  var anImp = M.analisar(corImp, acImp);
  var prImp = M.protocolo(corImp, anImp, acImp, {});

  assert.strictEqual(prImp.ordemPrevista[0].trap, 1, 'Quem desce de Grade 2 para Grade 5 deve ficar à frente de quem sobe de Grade 7 para Grade 5');
  assert.strictEqual(prImp.top3[0].trap, 1);
  assert.ok(prImp.analytics, 'Greyhounds Analytics gerado junto ao protocolo');
  var gaPart1 = prImp.analytics.participantes.filter(function (x) { return x.trap === 1; })[0];
  var gaPart2 = prImp.analytics.participantes.filter(function (x) { return x.trap === 2; })[0];
  assert.strictEqual(gaPart1.enfrentaNivelInferior, true);
  assert.strictEqual(gaPart2.enfrentaNivelSuperior, true);
  assert.ok(gaPart1.indiceNivelCategoria > gaPart2.indiceNivelCategoria);
  assert.ok(prImp.analytics.identificacao.regraCategoria.indexOf('FFA > G1 elite > G2–G4 avançadas > G5 intermediária > G6–G7 base > Maiden') >= 0);
});

(async function rodar() {
  for (var i = 0; i < filaTestes.length; i++) {
    total++;
    try {
      await filaTestes[i].fn();
      console.log('  ok  ' + filaTestes[i].nome);
    } catch (e) {
      falhas++;
      console.error('FALHA ' + filaTestes[i].nome + '\n     ' + (e && e.stack || e));
    }
  }
  if (falhas > 0) {
    console.error('\n' + falhas + ' de ' + total + ' testes falharam.');
    process.exitCode = 1;
  } else {
    console.log('\nTodos os ' + total + ' testes passaram.');
  }
})();
