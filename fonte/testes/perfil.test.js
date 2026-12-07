/* Testes de `G.motor.perfil` e `G.motor.pistaResumo` (seções 7 e 7b do CONTRATO.md). */
'use strict';

var fs = require('fs');
var path = require('path');
var assert = require('assert');

require('../motor/util.js');
require('../motor/dominio.js');
require('../motor/remarks.js');
require('../motor/normalizar.js');
require('../motor/perfil.js');

var G = globalThis.G;
var M = G.motor;

var falhas = 0, total = 0;
function testar(nome, fn) {
  total++;
  try { fn(); console.log('  ok  ' + nome); }
  catch (e) { falhas++; console.error('FALHA ' + nome + '\n     ' + (e && e.stack || e)); }
}

function carregarBanco() {
  var dir = path.resolve(__dirname, '../../amostras/capturas');
  var arqs = fs.readdirSync(dir).filter(function (f) { return /\.json$/.test(f); }).sort();
  var banco = M.bancoVazio();
  var ts = 1795824000000;
  arqs.forEach(function (f, i) {
    var e = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    var lote = M.normalizar({ rota: e.rota, params: e.params || {}, corpo: e.corpo, ts: ts + i * 60000 });
    if (!lote.vazio) M.mesclar(banco, lote);
  });
  return banco;
}

function semNaN(obj, caminho) {
  if (obj === null || typeof obj === 'boolean' || typeof obj === 'string') return;
  assert.notStrictEqual(obj, undefined, 'undefined em ' + caminho);
  if (typeof obj === 'number') {
    assert.ok(isFinite(obj) && !isNaN(obj), 'número inválido em ' + caminho + ': ' + obj);
    return;
  }
  if (Array.isArray(obj)) {
    for (var i = 0; i < obj.length; i++) semNaN(obj[i], caminho + '[' + i + ']');
    return;
  }
  if (typeof obj === 'object') {
    Object.keys(obj).forEach(function (k) { semNaN(obj[k], caminho + '.' + k); });
  }
}

function criarAcesso(banco, agoraMs) {
  var listaCorridas = Object.keys(banco.corridas).map(function (k) { return banco.corridas[k]; });
  return {
    cao: function (id) { return Object.prototype.hasOwnProperty.call(banco.caes, id) ? banco.caes[id] : null; },
    runsDe: function (id) {
      var m = Object.prototype.hasOwnProperty.call(banco.runs, id) ? banco.runs[id] : null;
      return m ? Object.keys(m).map(function (k) { return m[k]; }) : [];
    },
    pista: function (id) { return Object.prototype.hasOwnProperty.call(banco.pistas, id) ? banco.pistas[id] : null; },
    corridas: function () { return listaCorridas; },
    agora: agoraMs
  };
}

console.log('perfil.test.js');
var banco = carregarBanco();
var agoraRef = Date.UTC(2026, 10, 28, 7, 0, 0); // 2026-11-28 07:00 UTC (antes das corridas do dia 28)
var acesso = criarAcesso(banco, agoraRef);

testar('1. G.motor.perfil roda em todos os cães das capturas sem exceção, sem NaN e sem mutar banco.runs', function () {
  var ids = Object.keys(banco.caes);
  assert.ok(ids.length >= 90, 'esperava >= 90 cães, veio ' + ids.length);

  ids.forEach(function (id) {
    var p = G.motor.perfil(id, acesso);
    assert.ok(p && typeof p === 'object', 'perfil nulo para cão ' + id);
    semNaN(p, 'perfil(' + id + ')');
    assert.strictEqual(p.cao.id, id);

    // Ordem decrescente de inicio e sem mutar banco.runs
    for (var i = 0; i < p.runs.length; i++) {
      assert.ok(p.runs[i].leitura && typeof p.runs[i].leitura === 'object', 'falta leitura no run');
      if (i > 0) assert.ok((p.runs[i - 1].inicio || 0) >= (p.runs[i].inicio || 0), 'runs fora de ordem em ' + id);
      var orig = banco.runs[id] && banco.runs[id][p.runs[i].chave];
      if (orig) assert.strictEqual(orig.leitura, undefined, 'mutou banco.runs em ' + id);
    }

    // Invariantes de resumo, porPistaDist, porDistancia, porIdade e pesos
    assert.strictEqual(p.posicoes.length, 6);
    assert.strictEqual(p.posicoes[0] + p.posicoes[1] + p.posicoes[2], p.resumo.top3);
    var somaPD = p.porPistaDist.reduce(function (s, x) { return s + x.n; }, 0);
    assert.strictEqual(somaPD, p.resumo.corridas);
    for (var j = 1; j < p.porPistaDist.length; j++) {
      assert.ok(p.porPistaDist[j - 1].n >= p.porPistaDist[j].n, 'porPistaDist fora de ordem');
    }

    var ordDist = ['sprint', 'padrão', 'longa', 'maratona'];
    for (var d = 1; d < p.porDistancia.length; d++) {
      assert.ok(ordDist.indexOf(p.porDistancia[d - 1].classe) < ordDist.indexOf(p.porDistancia[d].classe));
    }
    var ordIdade = ['filhote', 'jovem', 'auge', 'veterano'];
    for (var fi = 1; fi < p.porIdade.length; fi++) {
      assert.ok(ordIdade.indexOf(p.porIdade[fi - 1].faixa) < ordIdade.indexOf(p.porIdade[fi].faixa));
    }
    for (var pw = 1; pw < p.pesos.length; pw++) {
      assert.ok(p.pesos[pw - 1].data <= p.pesos[pw].data, 'pesos fora de ordem cronológica');
    }
  });
});

testar('2. Os 11 cães com ficha completa batem 44/44 (pista, trap, grade, trap+grade) com stats.porCao do site', function () {
  var completos = Object.keys(banco.caes).filter(function (id) { return banco.caes[id].completo === true; });
  assert.strictEqual(completos.length, 11, 'esperava 11 fichas completas');

  var comparacoes = 0;
  ['2237169', '2237170'].forEach(function (raceId) {
    var corrida = banco.corridas[raceId];
    assert.ok(corrida && corrida.stats && corrida.stats.porCao, 'falta stats na corrida ' + raceId);
    corrida.corredores.forEach(function (cor) {
      if (cor.vago || !cor.dogId) return;
      var cao = banco.caes[cor.dogId];
      assert.strictEqual(cao.completo, true, 'esperava ficha completa para ' + cor.dogId);

      var p = G.motor.perfil(cor.dogId, acesso);
      var st = corrida.stats.porCao[cor.trap];
      assert.ok(st, 'falta stats.porCao no trap ' + cor.trap);

      var oficiaisNaPista = p.runs.filter(function (r) {
        return r.trial === false && (r.estado === 'correu' || r.estado === 'semtempo') && String(r.pistaId) === String(corrida.pistaId);
      });
      var m1 = {
        c: oficiaisNaPista.length,
        v: oficiaisNaPista.filter(function (r) { return r.pos === 1; }).length
      };
      var noTrap = oficiaisNaPista.filter(function (r) { return r.trap === cor.trap; });
      var m2 = { c: noTrap.length, v: noTrap.filter(function (r) { return r.pos === 1; }).length };
      var noGrade = oficiaisNaPista.filter(function (r) { return r.grade === corrida.grade; });
      var m3 = { c: noGrade.length, v: noGrade.filter(function (r) { return r.pos === 1; }).length };
      var noTrapGrade = oficiaisNaPista.filter(function (r) { return r.trap === cor.trap && r.grade === corrida.grade; });
      var m4 = { c: noTrapGrade.length, v: noTrapGrade.filter(function (r) { return r.pos === 1; }).length };

      assert.deepStrictEqual(m1, st.pista, 'M1 divergente para ' + cao.nome);
      assert.deepStrictEqual(m2, st.trap, 'M2 divergente para ' + cao.nome);
      assert.deepStrictEqual(m3, st.grade, 'M3 divergente para ' + cao.nome);
      assert.deepStrictEqual(m4, st.trapGrade, 'M4 divergente para ' + cao.nome);
      comparacoes += 4;

      // Próxima corrida do cão em 2026-11-28 07:00 deve apontar para esta corrida
      assert.ok(p.proximaCorrida, 'esperava proximaCorrida para ' + cao.nome);
      assert.strictEqual(p.proximaCorrida.corrida.id, raceId);
      assert.strictEqual(p.proximaCorrida.trap, cor.trap);
    });
  });
  assert.strictEqual(comparacoes, 44);
});

testar('3. Casos de borda de perfil: cão inexistente, chaves de protótipo, cão sem runs e calcMedioRel', function () {
  assert.strictEqual(G.motor.perfil('inexistente', acesso), null);
  assert.strictEqual(G.motor.perfil(null, acesso), null);
  assert.strictEqual(G.motor.perfil('', acesso), null);
  assert.strictEqual(G.motor.perfil('__proto__', acesso), null);
  assert.strictEqual(G.motor.perfil('constructor', acesso), null);
  assert.strictEqual(G.motor.perfil('toString', acesso), null);

  var caoZero = { id: '900001', nome: 'Galgo Novo', sexo: 'M', nascimento: '2024-06-01', completo: false };
  var pZero = G.motor.perfil('900001', {
    cao: function (id) { return id === '900001' ? caoZero : null; },
    runsDe: function () { return []; },
    pista: function () { return null; },
    corridas: function () { return []; },
    agora: agoraRef
  });
  assert.ok(pZero);
  assert.strictEqual(pZero.resumo.corridas, 0);
  assert.strictEqual(pZero.resumo.vitorias, 0);
  assert.strictEqual(pZero.resumo.pVit, 0);
  assert.strictEqual(pZero.resumo.pTop3, 0);
  assert.deepStrictEqual(pZero.posicoes, [0, 0, 0, 0, 0, 0]);
  assert.deepStrictEqual(pZero.porPistaDist, []);
  assert.strictEqual(pZero.estilo, null);
  assert.strictEqual(pZero.proximaCorrida, null);

  // Conferência manual de calcMedioRel: grupo com >= 3 corridas entra; grupo com 2 corridas fica fora
  var caoSint = { id: '900002', nome: 'Galgo Rel', sexo: 'F', nascimento: '2023-05-01', completo: true };
  var runsSint = [
    { chave: 'r1', inicio: 5000, data: '2026-11-20', pistaId: '4', pista: 'Monmore', dist: 480, grade: 'A5', trap: 1, pos: 1, calc: 28.80, split: 4.42, peso: 28.2, obs: 'QAw,Rls,ALd', trial: false, estado: 'correu' },
    { chave: 'r2', inicio: 4000, data: '2026-11-10', pistaId: '4', pista: 'Monmore', dist: 480, grade: 'A5', trap: 1, pos: 2, calc: 29.00, split: 4.48, peso: 28.0, obs: 'Rls', trial: false, estado: 'correu' },
    { chave: 'r3', inicio: 3000, data: '2026-11-01', pistaId: '4', pista: 'Monmore', dist: 480, grade: 'A6', trap: 2, pos: 4, calc: 29.30, split: 4.55, peso: 27.9, obs: 'SAw,Rls,Crd1', trial: false, estado: 'correu' },
    // Outra distância com apenas 2 corridas: não deve entrar em calcMedioRel
    { chave: 'r4', inicio: 2000, data: '2026-10-15', pistaId: '4', pista: 'Monmore', dist: 264, grade: 'D2', trap: 6, pos: 1, calc: 15.60, split: null, peso: 27.8, obs: 'Mid', trial: false, estado: 'correu' },
    { chave: 'r5', inicio: 1000, data: '2026-10-01', pistaId: '4', pista: 'Monmore', dist: 264, grade: 'D2', trap: 6, pos: 3, calc: 15.90, split: null, peso: 27.8, obs: 'Mid', trial: false, estado: 'correu' }
  ];
  var pSint = G.motor.perfil('900002', {
    cao: function () { return caoSint; },
    runsDe: function () { return runsSint; },
    pista: function () { return { id: '4', nome: 'Monmore', pais: 'GB' }; },
    corridas: function () { return []; },
    agora: agoraRef
  });
  // Mediana em Monmore 480 = 29.00; no trap 1 os calcs são 28.80 (-0.20) e 29.00 (0.00) -> média -0.10
  // No trap 6 só há Monmore 264 (n=2 < 3) -> calcMedioRel deve ser null!
  var t1 = pSint.porTrap.filter(function (x) { return x.trap === 1; })[0];
  var t2 = pSint.porTrap.filter(function (x) { return x.trap === 2; })[0];
  var t6 = pSint.porTrap.filter(function (x) { return x.trap === 6; })[0];
  assert.strictEqual(t1.calcMedioRel, -0.1);
  assert.strictEqual(t2.calcMedioRel, 0.3);
  assert.strictEqual(t6.calcMedioRel, null);
  assert.strictEqual(pSint.estilo, 'rails');
  assert.strictEqual(pSint.largada.splitMed, 4.48);
  assert.strictEqual(pSint.largada.rapidas, 1);
  assert.strictEqual(pSint.largada.lentas, 1);
  assert.strictEqual(pSint.problemas.porTipo.Crd, 1);
});

testar('4. G.motor.pistaResumo para todas as pistas do banco e conferência de Monmore e Shelbourne Park', function () {
  var idsPistas = Object.keys(banco.pistas);
  assert.ok(idsPistas.length >= 25, 'esperava >= 25 pistas no banco');
  idsPistas.forEach(function (pid) {
    var r = G.motor.pistaResumo(pid, banco, agoraRef);
    assert.ok(r && r.pista, 'pistaResumo nulo para ' + pid);
    semNaN(r, 'pistaResumo(' + pid + ')');
    r.temposPorGrade.forEach(function (tg) {
      assert.ok(tg.n >= 3, 'temposPorGrade com n < 3 em ' + pid);
    });
  });

  var mon = G.motor.pistaResumo('4', banco, agoraRef);
  assert.strictEqual(mon.pista.nome, 'Monmore');
  assert.deepStrictEqual(mon.trapsRecentes[1], { v: 16, c: 72 });
  assert.deepStrictEqual(mon.trapsRecentes[6], { v: 10, c: 72 });
  assert.ok(mon.temposPorGrade.length >= 5, 'Monmore deve ter tempos por categoria nos runs');
  assert.ok(mon.proximas.length > 0, 'Monmore deve ter próximas corridas em 28/11');

  var shel = G.motor.pistaResumo('21', banco, agoraRef);
  assert.strictEqual(shel.pista.nome, 'Shelbourne Park');
  assert.deepStrictEqual(shel.trapsRecentes[1], { v: 10, c: 42 });
  assert.ok(shel.resultados > 0, 'Shelbourne tem resultados capturados');
  assert.strictEqual(shel.trapsNosResultados.length, 6);

  assert.strictEqual(G.motor.pistaResumo('inexistente_999', banco, agoraRef), null);
  assert.strictEqual(G.motor.pistaResumo('__proto__', banco, agoraRef), null);
  assert.strictEqual(G.motor.pistaResumo('constructor', banco, agoraRef), null);
  assert.strictEqual(G.motor.pistaResumo(null, banco, agoraRef), null);
});

testar('5. G.motor.perfilPista classifica pistas reais sem NaN e distingue boa p/ favoritos, equilibrada, variância e amostra curta', function () {
  Object.keys(banco.pistas).forEach(function (pid) {
    var pf = G.motor.perfilPista(pid, banco);
    assert.ok(pf && typeof pf === 'object', 'perfilPista nulo em ' + pid);
    semNaN(pf, 'perfilPista(' + pid + ')');
  });
  assert.strictEqual(G.motor.perfilPista('__proto__', banco), null);
  assert.strictEqual(G.motor.perfilPista(null, banco), null);

  function montarBancoSintetico(vitoriasFav, totalCorridas) {
    var b = { pistas: { '99': { id: '99', nome: 'Teste Oval', pais: 'GB' } }, corridas: {}, resultados: {}, runs: {} };
    for (var i = 1; i <= totalCorridas; i++) {
      var favVence = i <= vitoriasFav;
      b.resultados['r' + i] = {
        id: 'r' + i, pistaId: '99', data: '2026-11-28', hora: (10 + Math.floor(i / 6)) + ':' + ('0' + (i % 60)).slice(-2), completo: true,
        ordem: [
          { trap: 1, pos: favVence ? 1 : 4, spDec: 2.10 },
          { trap: 2, pos: favVence ? 2 : 1, spDec: 4.50 },
          { trap: 3, pos: 3, spDec: 5.00 },
          { trap: 4, pos: favVence ? 4 : 2, spDec: 6.00 }
        ]
      };
    }
    return b;
  }

  assert.strictEqual(G.motor.perfilPista('99', montarBancoSintetico(3, 5)).codigo, 'amostra_curta');
  assert.strictEqual(G.motor.perfilPista('99', montarBancoSintetico(5, 10)).codigo, 'favoritos');
  assert.strictEqual(G.motor.perfilPista('99', montarBancoSintetico(3, 10)).codigo, 'equilibrada');
  assert.strictEqual(G.motor.perfilPista('99', montarBancoSintetico(1, 10)).codigo, 'variancia');
});

testar('6. G.motor.perfilPista aplica corte temporal estrito (< antesDe) em replays sem vazar resultados futuros', function () {
  var b = { pistas: { '99': { id: '99', nome: 'Replay Oval', pais: 'GB' } }, corridas: {}, resultados: {}, runs: {} };
  // 8 corridas passadas (10:00..11:10) em que o favorito venceu (8/8 = 100% -> "favoritos")
  // + 12 corridas futuras (18:00..19:50) em que o favorito perdeu todas (8/20 = 40% se vazasse, ou 0/12 se invertido)
  for (var i = 1; i <= 20; i++) {
    var ehPassada = i <= 8;
    var favVence = !ehPassada ? false : (i === 1); // nas 8 passadas: só 1 vitória em 8 (12.5% -> "variancia"); nas 12 futuras: 12 vitórias!
    if (!ehPassada) favVence = true;
    var iniMs = ehPassada ? (1000000 + i * 60000) : (9000000 + i * 60000);
    b.resultados['r' + i] = {
      id: 'r' + i, pistaId: '99', data: '2026-11-28', inicio: iniMs, completo: true,
      ordem: [
        { trap: 1, pos: favVence ? 1 : 4, spDec: 2.00 },
        { trap: 2, pos: favVence ? 2 : 1, spDec: 4.50 },
        { trap: 3, pos: 3, spDec: 5.50 },
        { trap: 4, pos: favVence ? 4 : 2, spDec: 7.00 }
      ]
    };
  }
  // Sem corte: 13/20 = 65% -> 'favoritos'
  var semCorte = G.motor.perfilPista('99', b);
  assert.strictEqual(semCorte.codigo, 'favoritos');
  assert.strictEqual(semCorte.nFav, 20);

  // Com corte no instante 2000000 (antes das 12 futuras): apenas 1/8 = 12.5% -> 'variancia'!
  var comCorte = G.motor.perfilPista('99', b, 2000000);
  assert.strictEqual(comCorte.nFav, 8);
  assert.strictEqual(comCorte.codigo, 'variancia');
});

testar('7. G.motor.resumoCarreiraCorrida extrai histórico completo (> 6 corridas), estatísticas individuais e porCondicao sem vazar futuro', function () {
  var corReal = banco.corridas['2237169']; // Monmore 480m com os 6 galgos tendo página individual completa (/dog/blocks.sd)
  assert.ok(corReal);
  var nCarreirasLongas = 0;
  corReal.corredores.forEach(function (cr) {
    var cao = banco.caes[cr.dogId];
    var runs = Object.keys(banco.runs[cr.dogId] || {}).map(function (k) { return banco.runs[cr.dogId][k]; });
    var statsCao = corReal.stats && corReal.stats.porCao ? corReal.stats.porCao[cr.trap] : null;
    var res = G.motor.resumoCarreiraCorrida(corReal, cao, runs, cr.trap, statsCao);
    semNaN(res, 'resumoCarreira(' + cr.dogId + ')');
    assert.strictEqual(res.fichaCompleta, true);
    assert.strictEqual(res.fontePrincipal, 'pagina_individual');
    assert.ok(res.nRegistros >= 4 && (res.geral.c + res.geral.trials) === res.nRegistros);
    if (res.nRegistros > 20) nCarreirasLongas++;
  });
  assert.ok(nCarreirasLongas >= 4, 'Deve haver ao menos 4 galgos com > 20 corridas na carreira em 2237169');

  // Caso sintético com 18 corridas na carreira: condições de going (rápida/normal/lenta), classes superiores, outras distâncias e tráfego recente
  var iniAlvo = Date.UTC(2026, 10, 28, 18, 0, 0);
  var corAlvo = { id: 'CAR18', pistaId: '4', pista: 'Monmore', pais: 'GB', data: '2026-11-28', inicio: iniAlvo, distancia: 480, grade: 'A5', tipo: 'F' };
  var caoCompleto = { id: 'd18', nome: 'Veterano Carreira', sexo: 'D', completo: true };
  var runs18 = [];
  // 3 recentes em 480m com tráfego pesado (29.25 s, Blk1)
  for (var i = 0; i < 3; i++) {
    runs18.push({
      chave: 'rec' + i, data: '2026-11-1' + i, hora: '15:00', inicio: iniAlvo - (i + 1) * 5 * 86400000,
      pistaId: '4', pista: 'Monmore', dist: 480, grade: 'A5', trap: 2, pos: 4, calc: 29.24 + i * 0.02,
      split: 4.54, going: -20, peso: 32.0, fav: false, obs: 'SAw,Blk1', trial: false, estado: 'correu', tipo: 'F', fonte: 'dog'
    });
  }
  // 10 corridas anteriores em 480m muito fortes (28.76..28.84 s), vencendo em A3/A4 em pista rápida (+20) e no Trap 2
  for (var j = 0; j < 10; j++) {
    runs18.push({
      chave: 'ant' + j, data: '2026-09-' + ('0' + (j + 1)).slice(-2), hora: '15:00', inicio: iniAlvo - (j + 6) * 7 * 86400000,
      pistaId: '4', pista: 'Monmore', dist: 480, grade: j < 4 ? 'A3' : 'A5', trap: 2, pos: j % 2 === 0 ? 1 : 2,
      calc: 28.76 + (j % 4) * 0.02, split: 4.39, going: j < 6 ? 20 : 0, peso: 32.2, fav: j < 3, obs: 'QAw,ALd',
      trial: false, estado: 'correu', tipo: 'F', fonte: 'dog'
    });
  }
  // 3 corridas em distância mais longa (630m S2)
  for (var k = 0; k < 3; k++) {
    runs18.push({
      chave: 'lng' + k, data: '2026-06-0' + (k + 1), hora: '16:00', inicio: iniAlvo - (k + 20) * 7 * 86400000,
      pistaId: '4', pista: 'Monmore', dist: 630, grade: 'S2', trap: 4, pos: k === 0 ? 1 : 3,
      calc: 38.40 + k * 0.10, split: 12.80, going: 0, peso: 32.1, fav: false, obs: 'Mid,RnOn',
      trial: false, estado: 'correu', tipo: 'F', fonte: 'dog'
    });
  }
  // 1 corrida FUTURA (após iniAlvo): deve ser estritamente ignorada!
  runs18.push({
    chave: 'fut1', data: '2026-11-29', hora: '15:00', inicio: iniAlvo + 86400000,
    pistaId: '4', pista: 'Monmore', dist: 480, grade: 'A1', trap: 2, pos: 1, calc: 28.10,
    split: 4.20, going: 0, trial: false, estado: 'correu', tipo: 'F', fonte: 'dog'
  });

  var rc = G.motor.resumoCarreiraCorrida(corAlvo, caoCompleto, runs18, 2, null);
  semNaN(rc, 'resumoCarreira sintético');
  assert.strictEqual(rc.fichaCompleta, true);
  assert.strictEqual(rc.fontePrincipal, 'pagina_individual');
  assert.strictEqual(rc.geral.c, 16, 'Deve contar as 16 oficiais anteriores e excluir a futura');
  assert.strictEqual(rc.naPista.c, 16);
  assert.strictEqual(rc.naPistaDistancia.c, 13, 'Deve usar todas as 13 corridas em 480m sem truncar em 6');
  assert.strictEqual(rc.naPistaDistancia.melhorCalc, 28.76);
  assert.strictEqual(rc.noTrap.cPista, 13);
  assert.strictEqual(rc.naCategoria.melhorCategoriaVencida, 'A3');
  assert.strictEqual(rc.naCategoria.emSuperiores.c, 4);
  assert.strictEqual(rc.outrasDistancias.maisLongas.c, 3);
  assert.strictEqual(rc.outrasDistancias.maisLongas.maxDist, 630);
  assert.strictEqual(rc.condicoes.rapida.c, 6);
  assert.strictEqual(rc.condicoes.lenta.c, 3);
  assert.strictEqual(rc.condicoes.melhorCondicao, 'rapida');
  assert.strictEqual(rc.evolucao.tipo, 'abaixo_do_padrao_com_trafego');

  // Sem inicio e sem data na corrida: zero runs assumidas
  var rcSemData = G.motor.resumoCarreiraCorrida({ id: 'X', pistaId: '4', distancia: 480 }, caoCompleto, runs18, 2, null);
  assert.strictEqual(rcSemData.geral.c, 0);
});

if (falhas > 0) {
  console.error('\n' + falhas + ' de ' + total + ' testes falharam.');
  process.exitCode = 1;
} else {
  console.log('\nTodos os ' + total + ' testes passaram.');
}
