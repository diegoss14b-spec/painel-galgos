/* Testes de `G.motor.placar` (seção 8 do CONTRATO.md): conferência manual de contagens em
   resultados completos, parciais (top 3), não-corredores, empates e lista vazia. */
'use strict';

var assert = require('assert');

require('../motor/placar.js');

var G = globalThis.G;

var falhas = 0, total = 0;
function testar(nome, fn) {
  total++;
  try { fn(); console.log('  ok  ' + nome); }
  catch (e) { falhas++; console.error('FALHA ' + nome + '\n     ' + (e && e.stack || e)); }
}

/** Monta uma análise sintética coerente a partir de probabilidades base para os traps informados. */
function criarAnalise(traps, forcaPorTrap, trapsFora) {
  var foraMap = {};
  (trapsFora || []).forEach(function (t) { foraMap[t] = true; });
  var caes = traps.map(function (t) {
    return { trap: t, dogId: 'd' + t, nome: 'Cao ' + t, fora: !!foraMap[t] };
  });
  var ativos = traps.filter(function (t) { return !foraMap[t]; });
  var ranking = ativos.slice().sort(function (a, b) { return forcaPorTrap[b] - forcaPorTrap[a]; });
  var matriz = {};
  ativos.forEach(function (a) {
    matriz[a] = {};
    ativos.forEach(function (b) {
      if (a === b) return;
      var diff = forcaPorTrap[a] - forcaPorTrap[b];
      if (diff === 0) matriz[a][b] = 0.5;
      else matriz[a][b] = Math.round((0.5 + diff) * 1000) / 1000;
    });
  });
  return { ok: true, ranking: ranking, caes: caes, matriz: matriz };
}

console.log('placar.test.js');

testar('1. Lista vazia, nula ou sem análises válidas devolve estrutura zerada sem NaN', function () {
  [null, undefined, [], [{ corrida: {}, analise: { ok: false }, resultado: { ordem: [] } }]].forEach(function (ent) {
    var pl = G.motor.placar(ent);
    assert.strictEqual(pl.corridas, 0);
    assert.deepStrictEqual(pl.vencedor, { acertos: 0, de: 0 });
    assert.deepStrictEqual(pl.top3, { acertos: 0, de: 0 });
    assert.deepStrictEqual(pl.postPick, { acertos: 0, de: 0 });
    assert.deepStrictEqual(pl.favorito, { acertos: 0, de: 0 });
    assert.deepStrictEqual(pl.pares, { acertos: 0, de: 0 });
    assert.strictEqual(pl.faixas.length, 6);
    pl.faixas.forEach(function (fx) {
      assert.strictEqual(fx.pares, 0);
      assert.strictEqual(fx.acertos, 0);
      assert.strictEqual(fx.esperado, 0);
    });
    assert.deepStrictEqual(pl.porCorrida, []);
  });
});

testar('2. Resultado completo com 6 galgos (incluindo 1 que não completou sem pos): 15 pares conferidos à mão', function () {
  // Forças: T1 > T2 > T3 > T4 > T5 > T6
  var analise = criarAnalise([1, 2, 3, 4, 5, 6], { 1: 0.35, 2: 0.25, 3: 0.18, 4: 0.10, 5: 0.04, 6: 0.00 });
  // Chegada real: 1º=T2 (fav=true), 2º=T1, 3º=T3, 4º=T4, 5º=T5, e T6 caiu (sem pos em resultado completo -> atrás de todos)
  var corrida = { id: 'R100', postPick: [2, 1, 3] };
  var resultado = {
    id: 'R100',
    completo: true,
    naoCorreram: [],
    ordem: [
      { trap: 2, pos: 1, sp: '6/4F', spDec: 2.5, fav: true },
      { trap: 1, pos: 2, sp: '2/1', spDec: 3.0, fav: false },
      { trap: 3, pos: 3, sp: '4/1', spDec: 5.0, fav: false },
      { trap: 4, pos: 4, sp: '6/1', spDec: 7.0, fav: false },
      { trap: 5, pos: 5, sp: '10/1', spDec: 11.0, fav: false },
      { trap: 6, pos: null, sp: '12/1', spDec: 13.0, fav: false }
    ]
  };
  var pl = G.motor.placar([{ corrida: corrida, analise: analise, resultado: resultado }]);

  // 1º do modelo era T1: chegou em 2º -> vencedor errou (0/1), top3 acertou (1/1)
  // Post Pick era T2 -> acertou (1/1). Favorito SP venceu -> acertou (1/1).
  assert.strictEqual(pl.corridas, 1);
  assert.deepStrictEqual(pl.vencedor, { acertos: 0, de: 1 });
  assert.deepStrictEqual(pl.top3, { acertos: 1, de: 1 });
  assert.deepStrictEqual(pl.postPick, { acertos: 1, de: 1 });
  assert.deepStrictEqual(pl.favorito, { acertos: 1, de: 1 });

  // Dos 15 pares C(6,2), o único invertido em relação ao modelo é (T1, T2): modelo favorecia T1 (p=0.60), T2 venceu -> 14 acertos de 15!
  assert.deepStrictEqual(pl.pares, { acertos: 14, de: 15 });
  assert.deepStrictEqual(pl.porCorrida[0], {
    raceId: 'R100',
    vencedorPrevisto: 1,
    vencedorReal: 2,
    acertou: false,
    paresCertos: 14,
    paresTotal: 15
  });

  // Soma das faixas deve bater exatamente com pares.de e pares.acertos
  var somaParesFx = pl.faixas.reduce(function (s, f) { return s + f.pares; }, 0);
  var somaAcertosFx = pl.faixas.reduce(function (s, f) { return s + f.acertos; }, 0);
  assert.strictEqual(somaParesFx, 15);
  assert.strictEqual(somaAcertosFx, 14);
});

testar('3. Resultado parcial (apenas top 3): 6 participantes geram exatamente 12 pares avaliáveis (3 entre top 3 + 9 top3×resto)', function () {
  var analise = criarAnalise([1, 2, 3, 4, 5, 6], { 1: 0.30, 2: 0.22, 3: 0.15, 4: 0.10, 5: 0.05, 6: 0.00 });
  // Parcial: só vêm 1º=T1, 2º=T4, 3º=T2. Traps 3, 5 e 6 largaram e chegaram de 4º para trás (ordem entre {3,5,6} desconhecida -> 3 pares ignorados)
  var corrida = { id: 'R200', postPick: [1, 2, 3] };
  var resultado = {
    id: 'R200',
    completo: false,
    naoCorreram: [],
    ordem: [
      { trap: 1, pos: 1, sp: '2/1', spDec: 3.0, fav: false },
      { trap: 4, pos: 2, sp: '5/1', spDec: 6.0, fav: false },
      { trap: 2, pos: 3, sp: '6/4F', spDec: 2.5, fav: true }
    ]
  };
  var pl = G.motor.placar([{ corrida: corrida, analise: analise, resultado: resultado }]);

  assert.deepStrictEqual(pl.vencedor, { acertos: 1, de: 1 });
  assert.deepStrictEqual(pl.top3, { acertos: 1, de: 1 });
  assert.deepStrictEqual(pl.postPick, { acertos: 1, de: 1 });
  assert.deepStrictEqual(pl.favorito, { acertos: 0, de: 1 });

  // Pares entre top 3: (1,2)->1 ok, (1,4)->1 ok, (2,4)->modelo diz 2 mas 4 foi 2º (erro). Total 2/3.
  // Pares top3 × {3,5,6}: T1 vence {3,5,6} -> 3/3 ok; T2 vence {3,5,6} -> 3/3 ok;
  // T4 vs {3,5,6}: modelo diz 3>4 (erro), 4>5 (ok), 4>6 (ok) -> 2/3 ok.
  // Total geral: 2 + 3 + 3 + 2 = 10 acertos em 12 pares!
  assert.deepStrictEqual(pl.pares, { acertos: 10, de: 12 });
});

testar('4. Não-corredor, empate na chegada, p === 0.5 exato e calibração esperado = soma(p)', function () {
  // Traps 1..5 na análise (trap 6 vago/fora). Trap 5 vira NR no resultado.
  // Traps 2 e 3 têm mesma força (p = 0.50 -> par ignorado). Traps 3 e 4 empatam em 2º lugar (pos=2 -> par ignorado).
  var analise = criarAnalise([1, 2, 3, 4, 5, 6], { 1: 0.32, 2: 0.12, 3: 0.12, 4: 0.00, 5: 0.20, 6: 0.00 }, [6]);
  var corrida = { id: 'R300', postPick: [5, 1, 2] }; // postPick[0] é trap 5 (NR) -> não deve contar em postPick.de!
  var resultado = {
    id: 'R300',
    completo: true,
    naoCorreram: [{ trap: 5, dogId: 'd5' }],
    ordem: [
      { trap: 1, pos: 1, sp: '', spDec: null, fav: false }, // sem SP conhecido -> favorito.de = 0
      { trap: 3, pos: 2, empate: true },
      { trap: 4, pos: 2, empate: true },
      { trap: 2, pos: 4 }
    ]
  };
  var pl = G.motor.placar([{ corrida: corrida, analise: analise, resultado: resultado }]);

  assert.strictEqual(pl.corridas, 1);
  assert.deepStrictEqual(pl.postPick, { acertos: 0, de: 0 });
  assert.deepStrictEqual(pl.favorito, { acertos: 0, de: 0 });

  // Participantes efetivos: {1, 2, 3, 4} -> 6 pares possíveis:
  // (1,2): p=0.70, 1 venceu -> acerto (faixa 0.7-0.8, p=0.70)
  // (1,3): p=0.70, 1 venceu -> acerto (faixa 0.7-0.8, p=0.70)
  // (1,4): p=0.82, 1 venceu -> acerto (faixa 0.8-1.0, p=0.82)
  // (2,3): p=0.50 -> ignorado!
  // (2,4): p=0.62, modelo diz 2 mas 4 ficou em 2º e 2 em 4º -> erro! (faixa 0.6-0.65, p=0.62)
  // (3,4): pos 2 === pos 2 (empate) -> ignorado!
  // Restam 4 pares avaliáveis, 3 acertos.
  assert.deepStrictEqual(pl.pares, { acertos: 3, de: 4 });
  assert.strictEqual(pl.faixas[2].pares, 1);     // [0.60, 0.65)
  assert.strictEqual(pl.faixas[2].acertos, 0);
  assert.strictEqual(pl.faixas[2].esperado, 0.62);
  assert.strictEqual(pl.faixas[4].pares, 2);     // [0.70, 0.80)
  assert.strictEqual(pl.faixas[4].acertos, 2);
  assert.strictEqual(pl.faixas[4].esperado, 1.4);
  assert.strictEqual(pl.faixas[5].pares, 1);     // [0.80, 1.00]
  assert.strictEqual(pl.faixas[5].acertos, 1);
  assert.strictEqual(pl.faixas[5].esperado, 0.82);
});

testar('5. Fallback de favorito pelas odds validadas do card quando o resultado vem sem SP (caso Mandurah)', function () {
  var analise = criarAnalise([1, 2, 3, 4, 5, 6], { 1: 0.30, 2: 0.22, 3: 0.16, 4: 0.12, 5: 0.08, 6: 0.02 });
  var corrida = {
    id: 'R400',
    oddsValidas: true,
    corredores: [
      { trap: 1, dogId: 'd1', vago: false, naoCorre: false, spPrevDec: 4.50 },
      { trap: 2, dogId: 'd2', vago: false, naoCorre: false, spPrevDec: 2.20 },
      { trap: 3, dogId: 'd3', vago: false, naoCorre: false, spPrevDec: 6.00 },
      { trap: 4, dogId: 'd4', vago: false, naoCorre: false, spPrevDec: 8.50 },
      { trap: 5, dogId: 'd5', vago: false, naoCorre: false, spPrevDec: 12.00 },
      { trap: 6, dogId: 'd6', vago: false, naoCorre: false, spPrevDec: 15.00 }
    ]
  };
  var resultado = {
    id: 'R400',
    completo: true,
    naoCorreram: [],
    ordem: [
      { trap: 2, pos: 1, sp: null, spDec: null, fav: false },
      { trap: 1, pos: 2, sp: null, spDec: null, fav: false },
      { trap: 3, pos: 3, sp: null, spDec: null, fav: false },
      { trap: 4, pos: 4, sp: null, spDec: null, fav: false }
    ]
  };
  var pl = G.motor.placar([{ corrida: corrida, analise: analise, resultado: resultado }]);
  assert.deepStrictEqual(pl.favorito, { acertos: 1, de: 1 }, 'Deve identificar vitória do favorito #2 pelo card validado');

  // Com odds placeholder (1.02) ou oddsValidas=false, NÃO conta favorito falso
  var corridaInvalida = Object.assign({}, corrida, { oddsValidas: false });
  var plInv = G.motor.placar([{ corrida: corridaInvalida, analise: analise, resultado: resultado }]);
  assert.deepStrictEqual(plInv.favorito, { acertos: 0, de: 0 });
});

if (falhas > 0) {
  console.error('\n' + falhas + ' de ' + total + ' testes falharam.');
  process.exitCode = 1;
} else {
  console.log('\nTodos os ' + total + ' testes passaram.');
}
