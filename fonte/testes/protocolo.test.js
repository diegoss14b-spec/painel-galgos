/* Testes do protocolo técnico completo (`fonte/motor/protocolo.js`):
   consistência Top 3 × Ordem Prevista × AVBs, leitura ficha × mercado sem submissão à odd,
   conflito de traçado entre vizinhos, leitura de curvas/resistência, reservas, códigos desconhecidos e pós-corrida. */
'use strict';

var assert = require('assert');
var fs = require('fs');
var path = require('path');

require('../motor/util.js');
require('../motor/dominio.js');
require('../motor/remarks.js');
require('../motor/normalizar.js');
require('../motor/modelo.js');
require('../motor/protocolo.js');

var G = globalThis.G;
var M = G.motor;

var falhas = 0, total = 0;
function testar(nome, fn) {
  total++;
  try { fn(); console.log('  ok  ' + nome); }
  catch (e) { falhas++; console.error('FALHA ' + nome + '\n     ' + (e && e.stack || e)); }
}

function carregarBancoReal() {
  var dir = path.resolve(__dirname, '../../amostras/capturas');
  var b = M.bancoVazio();
  fs.readdirSync(dir).filter(function (f) { return /\.json$/.test(f); }).sort().forEach(function (f, i) {
    var e = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    var l = M.normalizar({ rota: e.rota, params: e.params || {}, corpo: e.corpo, ts: 1795824000000 + i * 60000 });
    if (!l.vazio) M.mesclar(b, l);
  });
  return b;
}

function criarAcesso(b, resultadosExtras) {
  return {
    cao: function (id) { return b.caes[id] || null; },
    runsDe: function (id) {
      var m = b.runs[id];
      return m ? Object.keys(m).map(function (k) { return m[k]; }).sort(function (x, y) { return (y.inicio || 0) - (x.inicio || 0); }) : [];
    },
    pista: function (id) { return b.pistas[id] || null; },
    resultado: function (id) { return (resultadosExtras && resultadosExtras[id]) || b.resultados[id] || null; }
  };
}

console.log('protocolo.test.js');
var banco = carregarBancoReal();
var acessoReal = criarAcesso(banco);

testar('1. Roda nas 17 corridas reais com Form: 100% de consistência Top 3 × Ordem × AVBs e relatório limpo', function () {
  var comForm = Object.keys(banco.corridas).map(function (id) { return banco.corridas[id]; })
    .filter(function (c) { return c.fontes && c.fontes.form; });
  assert.strictEqual(comForm.length, 17);

  comForm.forEach(function (cor) {
    var an = M.analisar(cor, acessoReal);
    assert.ok(an.ok);
    var prot = M.protocolo(cor, an, acessoReal, {});
    assert.strictEqual(prot.ok, true, 'protocolo falhou na corrida ' + cor.id);
    assert.strictEqual(prot.consistencia.ok, true, 'inconsistência em ' + cor.id);

    // Top 3 deve coincidir com os 3 primeiros da ordem completa prevista
    assert.strictEqual(prot.top3.length, Math.min(3, prot.ordemPrevista.length));
    prot.top3.forEach(function (t, i) {
      assert.strictEqual(t.trap, prot.ordemPrevista[i].trap, 'Top 3 diverge da ordem prevista em ' + cor.id);
    });

    // Todo AVB recomendado deve ter A à frente de B na ordem completa prevista (zero contradição transitiva)
    prot.todosAvbs.forEach(function (av) {
      assert.ok(av.a.posPrevista < av.b.posPrevista, 'AVB fora da ordem prevista em ' + cor.id);
      if (av.pA < 0.56) assert.strictEqual(av.recomendado, false, 'Não deve forçar recomendação com pA < 56%');
    });

    assert.ok(!/undefined|NaN|\[object Object\]/.test(prot.textoFormatado), 'Texto quebrado em ' + cor.id);
    assert.ok(prot.textoFormatado.indexOf('1. RESUMO TÉCNICO') >= 0);
    assert.ok(prot.textoFormatado.indexOf('6. CHECAGEM DE CONSISTÊNCIA') >= 0);
  });
});

testar('2. Regra de independência das odds: mercado contrário gera explicação de divergência sem mudar a escolha técnica', function () {
  var cor = banco.corridas['2237169']; // Monmore Corrida 1 (1º técnico é #4 Yama Romeo, 6º é #1 Freyas Fancy)
  var an = M.analisar(cor, acessoReal);
  var protSemOdd = M.protocolo(cor, an, acessoReal, {});
  var primeiroSemOdd = protSemOdd.ordemPrevista[0].trap;
  var ultimoSemOdd = protSemOdd.ordemPrevista[protSemOdd.ordemPrevista.length - 1].trap;

  // Força odds invertidas: coloca o último da ficha a 1.45 (favoritaço) e o 1º técnico a 9.00
  var oddsInvertidas = {};
  oddsInvertidas[ultimoSemOdd] = 1.45;
  oddsInvertidas[primeiroSemOdd] = 9.00;

  var protComOdd = M.protocolo(cor, an, acessoReal, {
    oddsVencedor: oddsInvertidas,
    parSelecionado: { a: primeiroSemOdd, b: ultimoSemOdd, oddA: 2.30, oddB: 1.55 }
  });

  // A escolha técnica NÃO muda só porque a odd do outro é menor!
  assert.strictEqual(protComOdd.ordemPrevista[0].trap, primeiroSemOdd);
  assert.strictEqual(protComOdd.top3[0].trap, primeiroSemOdd);
  assert.strictEqual(protComOdd.mercado.favoritoMercado.trap, ultimoSemOdd);
  assert.ok(protComOdd.mercado.divergencias.length >= 1, 'Deve explicar a divergência ficha × mercado');
  assert.ok(protComOdd.parSelecionado && protComOdd.parSelecionado.leituraMercadoPar.indexOf('divergindo da ficha') >= 0);
});

testar('3. Dinâmica de vizinhos (cruzamento wide×rails), curvas/resistência, código desconhecido, macho×fêmea e reserva', function () {
  var bSint = M.bancoVazio();
  bSint.pistas['4'] = { id: '4', nome: 'Monmore', abrev: 'Monmr', pais: 'GB' };
  var iniCorrida = Date.UTC(2026, 10, 28, 15, 0, 0);

  // T1: ponteiro que cansa (fêmea, curvas 1125, split 4.52)
  // T2: wide/aberto (macho, split 4.38, curvas 1111, sustenta) -> cruza com T3 (rails, split 4.40)!
  // T3: rails/dentro (fêmea, split 4.40, curvas 2222)
  // T4: recuperador forte (macho, curvas 6541, RanOn, remark desconhecido ZZZ9)
  var defs = [
    { trap: 1, id: 's1', nome: 'Ponteira Cansa', sexo: 'B', sem: 'R', runs: [
      { calc: 29.40, split: 4.52, curvas: '1125', pos: 5, obs: 'QAw,Rls,Wknd' },
      { calc: 29.38, split: 4.50, curvas: '1135', pos: 5, obs: 'QAw,Rls,Tiring' },
      { calc: 29.42, split: 4.54, curvas: '1234', pos: 4, obs: 'EP,Rls' }
    ] },
    { trap: 2, id: 's2', nome: 'Macho Firme Wide', sexo: 'D', sem: 'W', runs: [
      { calc: 28.95, split: 4.36, curvas: '1111', pos: 1, obs: 'QAw,W,ALd' },
      { calc: 29.00, split: 4.38, curvas: '1111', pos: 1, obs: 'QAw,W,ALd' },
      { calc: 29.02, split: 4.39, curvas: '2112', pos: 2, obs: 'EP,W' }
    ] },
    { trap: 3, id: 's3', nome: 'Vizinha Rails', sexo: 'B', sem: 'R', runs: [
      { calc: 29.20, split: 4.45, curvas: '2222', pos: 2, obs: 'EP,Rls' },
      { calc: 29.22, split: 4.46, curvas: '2223', pos: 3, obs: 'EP,Rls' },
      { calc: 29.25, split: 4.47, curvas: '3223', pos: 3, obs: 'Rls' }
    ] },
    { trap: 4, id: 's4', nome: 'Closer Forte', sexo: 'D', sem: 'M', reserva: true, runs: [
      { calc: 29.10, split: 4.62, curvas: '6541', pos: 1, obs: 'SAw,Mid,RanOn,ZZZ9' },
      { calc: 29.12, split: 4.60, curvas: '5432', pos: 2, obs: 'SAw,Mid,FinWell' },
      { calc: 29.15, split: 4.61, curvas: '6532', pos: 2, obs: 'SAw,Mid,RanOn' }
    ] }
  ];

  var corredores = defs.map(function (d) {
    bSint.caes[d.id] = { id: d.id, nome: d.nome, sexo: d.sexo, nascimento: '2024-01-15', completo: true };
    bSint.runs[d.id] = {};
    d.runs.forEach(function (r, idx) {
      var ini = iniCorrida - (idx + 1) * 7 * 86400000;
      var dt = new Date(ini).toISOString().slice(0, 10);
      var ch = dt + ' 14:00|4';
      bSint.runs[d.id][ch] = {
        chave: ch, data: dt, hora: '14:00', inicio: ini, pistaId: '4', pista: 'Monmore', dist: 480,
        estado: 'correu', trap: d.trap, split: r.split, curvas: r.curvas, pos: r.pos, calc: r.calc,
        obs: r.obs, grade: 'A5', trial: false, tipo: 'F', going: 0, tempoVenc: 28.95
      };
    });
    return { trap: d.trap, dogId: d.id, nome: d.nome, vago: false, reserva: !!d.reserva, naoCorre: false, semente: d.sem };
  });

  var corSint = {
    id: 'SINT1', pistaId: '4', pista: 'Monmore', pais: 'GB', data: '2026-11-28', hora: '15:00',
    inicio: iniCorrida, numero: 5, grade: 'A5', distancia: 480, tipo: 'F', corredores: corredores,
    fontes: { lista: 1, card: 1, form: 1, stats: 0 }
  };
  bSint.corridas.SINT1 = corSint;

  var acSint = criarAcesso(bSint, {
    SINT1: {
      id: 'SINT1', completo: true, naoCorreram: [],
      ordem: [
        { pos: 1, trap: 4, dogId: 's4', nome: 'Closer Forte', calc: 29.05, obsAbrev: 'SAw,RanOn' },
        { pos: 2, trap: 3, dogId: 's3', nome: 'Vizinha Rails', calc: 29.20, obsAbrev: 'Rls' },
        { pos: 4, trap: 2, dogId: 's2', nome: 'Macho Firme Wide', calc: 29.55, obsAbrev: 'Blk1,W' },
        { pos: 5, trap: 1, dogId: 's1', nome: 'Ponteira Cansa', calc: 29.70, obsAbrev: 'QAw,Wknd' }
      ]
    }
  });

  var anSint = M.analisar(corSint, acSint);
  var pr = M.protocolo(corSint, anSint, acSint, {});

  assert.strictEqual(pr.ok, true);
  assert.strictEqual(pr.consistencia.ok, true);

  // Conflito de cruzamento entre T2 (wide) e T3 (rails) detectado
  assert.ok(pr.dinamica.conflitos.some(function (c) { return c.tipo === 'cruzamento' && c.traps[0] === 2 && c.traps[1] === 3; }),
    'Deve detectar cruzamento entre Trap 2 (wide) e Trap 3 (rails)');

  // Perfis de curvas/resistência identificados corretamente
  var p1 = pr.participantes.filter(function (x) { return x.trap === 1; })[0];
  var p2 = pr.participantes.filter(function (x) { return x.trap === 2; })[0];
  var p4 = pr.participantes.filter(function (x) { return x.trap === 4; })[0];
  assert.strictEqual(p1.percurso.perfilRitmo, 'ponteiro que perde força');
  assert.strictEqual(p2.percurso.perfilRitmo, 'ponteiro firme');
  assert.strictEqual(p4.percurso.perfilRitmo, 'recuperador forte');

  // Código desconhecido ZZZ9 reportado sem inventar significado
  assert.ok(p4.remarks.desconhecidos.indexOf('ZZZ9') >= 0);

  // Reserva identificada explicitamente
  assert.strictEqual(pr.resumoCorrida.reservas.length, 1);
  assert.strictEqual(pr.resumoCorrida.reservas[0].trap, 4);

  // Nota macho × fêmea presente em T2 (macho split 4.38 firme) × T3 (fêmea split 4.46)
  var avb23 = pr.todosAvbs.filter(function (x) { return (x.a.trap === 2 && x.b.trap === 3) || (x.a.trap === 3 && x.b.trap === 2); })[0];
  assert.ok(avb23 && avb23.notaSexo && avb23.notaSexo.indexOf('macho × fêmea') >= 0);

  // Pós-corrida aponta que o 1º previsto (T2) sofreu tráfego real (Blk1)
  assert.ok(pr.posCorrida);
  assert.ok(pr.posCorrida.ponderadoDiferente.some(function (x) { return x.indexOf('Blk1') >= 0; }));
});

if (falhas > 0) {
  console.error('\n' + falhas + ' de ' + total + ' testes falharam.');
  process.exit(1);
}
console.log('\nTodos os ' + total + ' testes passaram.');
