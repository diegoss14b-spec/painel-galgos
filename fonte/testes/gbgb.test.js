/* Testes do conversor oficial de resultados da GBGB (`fonte/motor/gbgb.js`). */
'use strict';

var assert = require('assert');
var fs = require('fs');
var path = require('path');

require('../motor/util.js');
require('../motor/dominio.js');
require('../motor/remarks.js');
require('../motor/normalizar.js');
require('../motor/gbgb.js');
require('../motor/placar.js');

var G = globalThis.G;
var M = G.motor;

var falhas = 0, total = 0, filaTestes = [];
function testar(nome, fn) {
  filaTestes.push({ nome: nome, fn: fn });
}

console.log('gbgb.test.js');

testar('1. extrairReunioesLista agrupa corridas distintas por meetingId', function () {
  var lista = M.gbgb.extrairReunioesLista({
    items: [
      { meetingId: 455500, trackName: 'Central Park', raceDate: '27/11/2026', raceId: 1260884 },
      { meetingId: 455500, trackName: 'Central Park', raceDate: '27/11/2026', raceId: 1260884 },
      { meetingId: 455500, trackName: 'Central Park', raceDate: '27/11/2026', raceId: 1260885 },
      { meetingId: 455483, trackName: 'Romford', raceDate: '27/11/2026', raceId: 1260804 }
    ]
  });
  assert.strictEqual(lista.length, 2);
  var cp = lista.filter(function (x) { return x.meetingId === '455500'; })[0];
  assert.strictEqual(cp.corridas, 2);
  assert.strictEqual(cp.data, '2026-11-27');
});

testar('2. converterReuniao casa corrida e galgos existentes do Racing Post e promove resultado parcial para completo', function () {
  var dir = path.resolve(__dirname, '../../amostras/capturas');
  var banco = M.bancoVazio();
  fs.readdirSync(dir).filter(function (f) { return /\.json$/.test(f); }).sort().forEach(function (f, i) {
    var e = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    var lote = M.normalizar({ rota: e.rota, params: e.params || {}, corpo: e.corpo, ts: 1795824000000 + i * 1000 });
    if (!lote.vazio) M.mesclar(banco, lote);
  });

  // Antes da GBGB: Central Park 2236882 (11:27, Corrida 2) tem resultado parcial (só top 3, completo === false)
  assert.strictEqual(banco.resultados['2236882'].completo, false);
  assert.strictEqual(banco.resultados['2236882'].ordem.length, 3);
  var idVencRP = banco.resultados['2236882'].ordem[0].dogId;
  var trapVencRP = banco.resultados['2236882'].ordem[0].trap;
  var nomeVencRP = banco.resultados['2236882'].ordem[0].nome;

  // Payload de Central Park 11:27 na GBGB (com 5 corredores que completaram + 1 não-corredor no trap 5)
  var payloadGbgb = [{
    meetingDate: '27/11/2026',
    meetingId: 455500,
    trackName: 'Central Park',
    races: [{
      raceTime: '11:27:00',
      raceDate: '27/11/2026',
      raceId: 1260885,
      raceTitle: 'Central Park Standard',
      raceNumber: '2',
      raceType: 'Flat',
      raceHandicap: false,
      raceClass: 'A1',
      raceDistance: 491,
      racePrizes: '1st £165 | Others £55',
      raceGoing: '-20',
      raceForecast: '(3-1) £7.10',
      raceTricast: '(3-1-6) £21.40',
      traps: [
        { trapNumber: String(trapVencRP), dogId: 669078, dogName: nomeVencRP, dogSire: 'Droopys Sydney', dogDam: 'Queen Joni', dogBorn: 'Jun-2024', dogColour: 'bk', dogSex: 'd', trainerName: 'B D O\'sullivan', SP: '2/1F', resultPosition: 1, resultBtnDistance: '', resultSectionalTime: '03.12', resultComment: 'QAw,ALd', resultRunTime: '29.85', resultDogWeight: '32.4', resultAdjustedTime: '29.65' },
        { trapNumber: String(trapVencRP === 1 ? 2 : 1), dogId: 667331, dogName: 'Scilly Paris', dogBorn: 'May-2024', dogColour: 'bk', dogSex: 'b', trainerName: 'A Trainer', SP: '9/4', resultPosition: 2, resultBtnDistance: '1 1/2', resultComment: 'Rls,EP', resultRunTime: '29.97', resultDogWeight: '27.0', resultAdjustedTime: '29.77' },
        { trapNumber: '4', dogId: 667332, dogName: 'Ballymac Demo', dogBorn: 'Nov-2023', dogColour: 'bd', dogSex: 'd', trainerName: 'B Trainer', SP: '5/1', resultPosition: 3, resultBtnDistance: '2', resultComment: 'Mid,Crd1', resultRunTime: '30.12', resultDogWeight: '31.2', resultAdjustedTime: '29.92' },
        { trapNumber: '6', dogId: 667333, dogName: 'Swift Quarto', dogBorn: 'Aug-2023', dogColour: 'bk', dogSex: 'd', trainerName: 'C Trainer', SP: '6/1', resultPosition: 4, resultBtnDistance: '3', resultComment: 'W,Blk1', resultRunTime: '30.25', resultDogWeight: '30.8', resultAdjustedTime: '30.05' },
        { trapNumber: '5', dogId: 641892, dogName: 'Footfield Josie', dogBorn: 'Sep-2022', dogColour: 'bk', dogSex: 'b', trainerName: 'J Luckhurst' }
      ]
    }]
  }];

  var lote = M.gbgb.converterReuniao(payloadGbgb, banco);
  assert.strictEqual(lote.vazio, false);
  assert.strictEqual(lote.resultados.length, 1);
  assert.strictEqual(lote.resultados[0].id, '2236882', 'Deve reutilizar o raceId do Racing Post');
  assert.strictEqual(lote.resultados[0].pistaId, '70', 'Deve reutilizar o pistaId 70 de Central Park');

  M.mesclar(banco, lote);
  var resAtualizado = banco.resultados['2236882'];
  assert.strictEqual(resAtualizado.completo, true, 'Resultado deve subir para completo=true');
  assert.ok(resAtualizado.ordem.length >= 4);
  assert.strictEqual(resAtualizado.naoCorreram.length, 1);
  assert.strictEqual(resAtualizado.naoCorreram[0].trap, 5);
  assert.strictEqual(resAtualizado.going, -20);
  assert.strictEqual(resAtualizado.ordem[0].dogId, idVencRP, 'Deve preservar o dogId original do vencedor');
  assert.strictEqual(resAtualizado.ordem[0].calc, 29.65);
  assert.ok(banco.runs[idVencRP], 'Deve gravar o run completo no histórico do vencedor');
});

testar('3. Corrida da GBGB sem card prévio ganha prefixo gbgb: sem colidir com IDs numéricos', function () {
  var banco = M.bancoVazio();
  var lote = M.gbgb.converterReuniao([{
    meetingDate: '28/11/2026',
    meetingId: 499999,
    trackName: 'Oxford',
    races: [{
      raceTime: '19:11:00',
      raceDate: '28/11/2026',
      raceId: 987654,
      raceNumber: '1',
      raceType: 'Flat',
      raceClass: 'A2',
      raceDistance: 450,
      raceGoing: '0',
      traps: [
        { trapNumber: '1', dogId: 111, dogName: 'Oxford Flyer', SP: '2/1F', resultPosition: 1, resultRunTime: '27.40', resultAdjustedTime: '27.40', resultComment: 'QAw,ALd' },
        { trapNumber: '2', dogId: 222, dogName: 'Oxford Chaser', SP: '3/1', resultPosition: 2, resultRunTime: '27.58', resultAdjustedTime: '27.58', resultComment: 'Mid' }
      ]
    }]
  }], banco);

  M.mesclar(banco, lote);
  assert.ok(banco.resultados['gbgb:987654']);
  assert.ok(banco.corridas['gbgb:987654']);
  assert.ok(banco.pistas['gbgb:oxford']);
});

testar('4. GAL-12: calcBruto sem resultAdjustedTime + paginação GBGB (> 200 itens) + tolerância a falha parcial de reunião', async function () {
  var bBruto = M.bancoVazio();
  var loteBruto = M.gbgb.converterReuniao([{
    meetingDate: '28/11/2026', meetingId: 500001, trackName: 'Romford',
    races: [{
      raceTime: '20:01:00', raceDate: '28/11/2026', raceId: 990001, raceNumber: '1', raceType: 'Flat', raceClass: 'A3', raceDistance: 400, raceGoing: '-30',
      traps: [
        { trapNumber: '1', dogId: 301, dogName: 'Raw Time Dog', SP: '2/1F', resultPosition: 1, resultRunTime: '24.60', resultAdjustedTime: null, resultComment: 'ALd' },
        { trapNumber: '2', dogId: 302, dogName: 'Adj Time Dog', SP: '3/1', resultPosition: 2, resultRunTime: '24.75', resultAdjustedTime: '24.45', resultComment: 'Mid' }
      ]
    }]
  }], bBruto);
  assert.strictEqual(loteBruto.runs[0].run.calcBruto, true, 'Sem resultAdjustedTime deve marcar calcBruto=true');
  assert.strictEqual(loteBruto.runs[1].run.calcBruto, false, 'Com resultAdjustedTime deve marcar calcBruto=false');

  // Testa gbgb-sync.js: 250 itens em 2 páginas (meta.pageCount = 2) + 3 reuniões onde a 2ª falha com HTTP 500
  G.atualizar = function () {};
  var mesclados = [];
  G.banco = {
    dados: M.bancoVazio(),
    mesclarLote: function (lote) {
      mesclados.push(lote);
      M.mesclar(G.banco.dados, lote);
      return { resultados: lote.resultados.length };
    }
  };
  require('../ui/gbgb-sync.js');
  G.gbgb._limparMemoria();

  var urlsChamadas = [];
  var itensPag1 = [];
  for (var i = 1; i <= 200; i++) {
    itensPag1.push({ meetingId: i <= 100 ? 7001 : 7002, trackName: i <= 100 ? 'Monmore' : 'Hove', raceDate: '29/11/2026', raceId: 80000 + i });
  }
  var itensPag2 = [];
  for (var j = 201; j <= 250; j++) {
    itensPag2.push({ meetingId: 7003, trackName: 'Towcester', raceDate: '29/11/2026', raceId: 80000 + j });
  }

  function mockFetch(url) {
    urlsChamadas.push(url);
    if (url.indexOf('page=1&') >= 0) {
      return Promise.resolve({ ok: true, json: function () { return Promise.resolve({ meta: { pageCount: 2, count: 250 }, items: itensPag1 }); } });
    }
    if (url.indexOf('page=2&') >= 0) {
      return Promise.resolve({ ok: true, json: function () { return Promise.resolve({ meta: { pageCount: 2, count: 250 }, items: itensPag2 }); } });
    }
    if (url.indexOf('/meeting/7002') >= 0) {
      return Promise.resolve({ ok: false, status: 500, json: function () { return Promise.resolve({}); } });
    }
    var mid = url.indexOf('/meeting/7001') >= 0 ? 7001 : 7003;
    var tName = mid === 7001 ? 'Monmore' : 'Towcester';
    return Promise.resolve({
      ok: true,
      json: function () {
        return Promise.resolve([{
          meetingDate: '29/11/2026', meetingId: mid, trackName: tName,
          races: [{
            raceTime: '19:00:00', raceDate: '29/11/2026', raceId: mid * 10, raceNumber: '1', raceType: 'Flat', raceClass: 'A4', raceDistance: 480, raceGoing: '0',
            traps: [{ trapNumber: '1', dogId: mid * 100 + 1, dogName: tName + ' Winner', SP: '2/1F', resultPosition: 1, resultRunTime: '28.90', resultAdjustedTime: '28.90' }]
          }]
        }]);
      }
    });
  }

  await G.gbgb.sincronizar({ data: '2026-11-29', silencioso: true, fetch: mockFetch });
  assert.ok(urlsChamadas.some(function (u) { return u.indexOf('page=1&') >= 0; }), 'Deve consultar página 1');
  assert.ok(urlsChamadas.some(function (u) { return u.indexOf('page=2&') >= 0; }), 'Deve consultar página 2 via meta.pageCount');
  assert.strictEqual(mesclados.length, 2, 'Falha na reunião 7002 não pode impedir o processamento das reuniões 7001 e 7003');
  assert.ok(G.banco.dados.resultados['gbgb:70010']);
  assert.ok(G.banco.dados.resultados['gbgb:70030']);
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
