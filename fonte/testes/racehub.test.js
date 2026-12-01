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
require('../motor/protocolo-aus.js');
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

testar('4. Roda o Protocolo Profissional Austrália nas 249 corridas reais capturadas: 100% de consistência e zero falhas', function () {
  var fs = require('fs');
  var path = require('path');
  var arq = path.resolve(__dirname, '../../dados/aus-recente.json');
  if (!fs.existsSync(arq)) return;
  var bReal = M.bancoVazio();
  M.mesclar(bReal, R.normalizarPacote(JSON.parse(fs.readFileSync(arq, 'utf8'))));
  var acReal = criarAcesso(bReal);
  var ids = Object.keys(bReal.corridas);
  assert.ok(ids.length >= 200);
  ids.forEach(function (id) {
    var c = bReal.corridas[id];
    var an = M.analisar(c, acReal);
    if (!an.ok) return;
    var pr = M.protocolo(c, an, acReal, {});
    assert.strictEqual(pr.ok, true, 'Falha em ' + id);
    assert.strictEqual(pr.modo, 'AUS');
    assert.strictEqual(pr.consistencia.ok, true, 'Inconsistência em ' + id);
    assert.ok(!/undefined|NaN|\[object Object\]/.test(pr.textoFormatado), 'Texto quebrado em ' + id);
  });
});

if (falhas > 0) {
  console.error('\n' + falhas + ' de ' + total + ' testes falharam.');
  process.exit(1);
}
console.log('\nTodos os ' + total + ' testes passaram.');
