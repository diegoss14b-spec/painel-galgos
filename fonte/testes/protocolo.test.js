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
require('../motor/comparacao-uk.js');
require('../motor/protocolo-hp.js');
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
  assert.strictEqual(p4.percurso.perfilRitmo, 'recuperador');
  assert.strictEqual(p4.percurso.corridasRecuperando, 3);
  assert.ok(p4.percurso.leitura.indexOf('avançou ao menos 1 posição a cada curva em 3 de 3') >= 0);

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

testar('4. Regra estrita de recuperador: só classifica quem avança ao menos 1 posição a CADA curva/bend', function () {
  // Caso real: Monmore Corrida 1 (2237169) — #3 Bombay Lucky tem 480m com curvas 6333->4, 6554->3 (estagna nas curvas, NÃO avança a cada bend)
  var corReal = banco.corridas['2237169'];
  var anReal = M.analisar(corReal, acessoReal);
  var prReal = M.protocolo(corReal, anReal, acessoReal, {});
  var bombay = prReal.participantes.filter(function (x) { return x.trap === 3; })[0];
  assert.strictEqual(bombay.percurso.corridasRecuperando, 0, 'Bombay Lucky não avançou a cada curva em 480m');
  assert.notStrictEqual(bombay.percurso.perfilRitmo, 'recuperador', 'Bombay Lucky não deve ser classificado como recuperador');

  // Casos sintéticos em 4 curvas (480m): estagnado vs salto inicial vs cede na reta vs recuperador genuíno curva a curva
  var b4 = M.bancoVazio();
  b4.pistas['4'] = { id: '4', nome: 'Monmore', abrev: 'Monmr', pais: 'GB' };
  var ini = Date.UTC(2026, 10, 28, 16, 0, 0);
  var defs4 = [
    // T1: ganha posições no total (6->3, 5->2), mas repete posição entre curvas (6544->3, 5544->2, 6333->3) -> NÃO é recuperador
    { trap: 1, id: 'c1', nome: 'Estagna Curva', runs: [
      { calc: 29.10, split: 4.58, curvas: '6544', pos: 3, obs: 'SAw,Mid,RnOn' },
      { calc: 29.12, split: 4.60, curvas: '5544', pos: 2, obs: 'SAw,Mid,RnOn' },
      { calc: 29.15, split: 4.59, curvas: '6333', pos: 3, obs: 'SAw,Mid' }
    ] },
    // T2: salta logo para a ponta (5111->1, 3111->1, 4111->1) -> NÃO é recuperador curva a curva
    { trap: 2, id: 'c2', nome: 'Salto Cedo', runs: [
      { calc: 29.05, split: 4.45, curvas: '5111', pos: 1, obs: 'EP,Mid,Ld2' },
      { calc: 29.08, split: 4.44, curvas: '3111', pos: 1, obs: 'EP,Mid,Ld2' },
      { calc: 29.10, split: 4.46, curvas: '4111', pos: 1, obs: 'EP,Mid,Ld2' }
    ] },
    // T3: avança nas curvas mas devolve na reta final (6543->5, 5432->4, 6543->4) -> NÃO é recuperador
    { trap: 3, id: 'c3', nome: 'Cede Na Reta', runs: [
      { calc: 29.35, split: 4.62, curvas: '6543', pos: 5, obs: 'SAw,Wknd' },
      { calc: 29.32, split: 4.60, curvas: '5432', pos: 4, obs: 'SAw,Tiring' },
      { calc: 29.38, split: 4.61, curvas: '6543', pos: 4, obs: 'SAw' }
    ] },
    // T4: avança pelo menos 1 posição em CADA curva sem ceder na chegada (6543->2, 5432->1, 4321->1) -> É recuperador!
    { trap: 4, id: 'c4', nome: 'Recuperador CurvaACurva', runs: [
      { calc: 29.02, split: 4.64, curvas: '6543', pos: 2, obs: 'SAw,Mid,RnOn' },
      { calc: 29.00, split: 4.62, curvas: '5432', pos: 1, obs: 'SAw,Mid,LdRnIn' },
      { calc: 29.04, split: 4.59, curvas: '4321', pos: 1, obs: 'Mid,FnWll' }
    ] }
  ];

  var corrs4 = defs4.map(function (d) {
    b4.caes[d.id] = { id: d.id, nome: d.nome, sexo: 'D', nascimento: '2024-02-01', completo: true };
    b4.runs[d.id] = {};
    d.runs.forEach(function (r, idx) {
      var t = ini - (idx + 1) * 7 * 86400000;
      var dt = new Date(t).toISOString().slice(0, 10);
      var ch = dt + ' 15:00|4';
      b4.runs[d.id][ch] = {
        chave: ch, data: dt, hora: '15:00', inicio: t, pistaId: '4', pista: 'Monmore', dist: 480,
        estado: 'correu', trap: d.trap, split: r.split, curvas: r.curvas, pos: r.pos, calc: r.calc,
        obs: r.obs, grade: 'A6', trial: false, tipo: 'F', going: 0, tempoVenc: 28.98
      };
    });
    return { trap: d.trap, dogId: d.id, nome: d.nome, vago: false, reserva: false, naoCorre: false, semente: 'M' };
  });
  var corrida4 = {
    id: 'REC4', pistaId: '4', pista: 'Monmore', pais: 'GB', data: '2026-11-28', hora: '16:00',
    inicio: ini, numero: 6, grade: 'A6', distancia: 480, tipo: 'F', corredores: corrs4,
    fontes: { lista: 1, card: 1, form: 1, stats: 0 }
  };
  b4.corridas.REC4 = corrida4;
  var ac4 = criarAcesso(b4);
  var pr4 = M.protocolo(corrida4, M.analisar(corrida4, ac4), ac4, {});

  var r1 = pr4.participantes.filter(function (x) { return x.trap === 1; })[0];
  var r2 = pr4.participantes.filter(function (x) { return x.trap === 2; })[0];
  var r3 = pr4.participantes.filter(function (x) { return x.trap === 3; })[0];
  var r4 = pr4.participantes.filter(function (x) { return x.trap === 4; })[0];

  assert.strictEqual(r1.percurso.corridasRecuperando, 0);
  assert.notStrictEqual(r1.percurso.perfilRitmo, 'recuperador');
  assert.strictEqual(r2.percurso.corridasRecuperando, 0);
  assert.notStrictEqual(r2.percurso.perfilRitmo, 'recuperador');
  assert.strictEqual(r3.percurso.corridasRecuperando, 0);
  assert.notStrictEqual(r3.percurso.perfilRitmo, 'recuperador');
  assert.strictEqual(r4.percurso.corridasRecuperando, 3);
  assert.strictEqual(r4.percurso.perfilRitmo, 'recuperador');

  // Caso em sprint de 2 curvas (264m): 5-4-->4 não basta (só 1 pos.); 5-4-->3, 4-3-->2 e 3-1-->1 avançam a cada etapa
  var b2 = M.bancoVazio();
  b2.pistas['4'] = { id: '4', nome: 'Monmore', abrev: 'Monmr', pais: 'GB' };
  var defs2 = [
    { trap: 1, id: 'sp1', nome: 'Sprint Quase', runs: [
      { calc: 15.85, curvas: '5-4-', pos: 4, obs: 'SAw' },
      { calc: 15.88, curvas: '6-5-', pos: 5, obs: 'SAw' },
      { calc: 15.82, curvas: '4-3-', pos: 3, obs: 'Mid' }
    ] },
    { trap: 2, id: 'sp2', nome: 'Sprint Recuperador', runs: [
      { calc: 15.65, curvas: '5-4-', pos: 3, obs: 'SAw,RnOn' },
      { calc: 15.62, curvas: '4-3-', pos: 2, obs: 'Mid,FnWll' },
      { calc: 15.60, curvas: '3-1-', pos: 1, obs: 'EP,Ld2' }
    ] }
  ];
  var corrs2 = defs2.map(function (d) {
    b2.caes[d.id] = { id: d.id, nome: d.nome, sexo: 'D', nascimento: '2024-02-01', completo: true };
    b2.runs[d.id] = {};
    d.runs.forEach(function (r, idx) {
      var t = ini - (idx + 1) * 7 * 86400000;
      var dt = new Date(t).toISOString().slice(0, 10);
      var ch = dt + ' 15:30|4';
      b2.runs[d.id][ch] = {
        chave: ch, data: dt, hora: '15:30', inicio: t, pistaId: '4', pista: 'Monmore', dist: 264,
        estado: 'correu', trap: d.trap, split: null, curvas: r.curvas, pos: r.pos, calc: r.calc,
        obs: r.obs, grade: 'D2', trial: false, tipo: 'F', going: 0, tempoVenc: 15.58
      };
    });
    return { trap: d.trap, dogId: d.id, nome: d.nome, vago: false, reserva: false, naoCorre: false, semente: 'M' };
  });
  var corrida2 = {
    id: 'REC2', pistaId: '4', pista: 'Monmore', pais: 'GB', data: '2026-11-28', hora: '16:30',
    inicio: ini, numero: 7, grade: 'D2', distancia: 264, tipo: 'F', corredores: corrs2,
    fontes: { lista: 1, card: 1, form: 1, stats: 0 }
  };
  b2.corridas.REC2 = corrida2;
  var ac2 = criarAcesso(b2);
  var pr2 = M.protocolo(corrida2, M.analisar(corrida2, ac2), ac2, {});
  var s1 = pr2.participantes.filter(function (x) { return x.trap === 1; })[0];
  var s2 = pr2.participantes.filter(function (x) { return x.trap === 2; })[0];
  assert.strictEqual(s1.percurso.corridasRecuperando, 0);
  assert.notStrictEqual(s1.percurso.perfilRitmo, 'recuperador');
  assert.strictEqual(s2.percurso.corridasRecuperando, 3);
  assert.strictEqual(s2.percurso.perfilRitmo, 'recuperador');
});

testar('5. Protocolo UK Galgo A × Galgo B: 4º em 28.50 s supera 1º em 28.50 s e pico isolado não vence histórico consistente', function () {
  var bUk = M.bancoVazio();
  bUk.pistas['4'] = { id: '4', nome: 'Monmore', abrev: 'Monmr', pais: 'GB' };
  var ini = Date.UTC(2026, 10, 28, 18, 0, 0);

  // T1 (Galgo A): 4º em 28.50 s em bateria forte (venc 28.22 s, Crd1), mantendo 28.50–28.52 s
  // T2 (Galgo B): 1º em 28.50 s limpo na frente (venc 28.50 s), mantendo 28.50–28.53 s
  // T3 (Pico Isolado): 1 corrida maluca em 28.40 s, mas habitual 29.20–29.24 s
  // T4 (Consistente): histórico sólido 28.88–28.92 s sempre
  var defs = [
    { trap: 1, id: 'u1', nome: 'Quarto Forte', runs: [
      { calc: 28.50, split: 4.52, curvas: '5444', pos: 4, obs: 'SAw,Crd1,RnOn', grade: 'A4', venc: 28.22 },
      { calc: 28.51, split: 4.50, curvas: '4444', pos: 4, obs: 'Mid,Crd1', grade: 'A4', venc: 28.25 },
      { calc: 28.52, split: 4.51, curvas: '4333', pos: 3, obs: 'Mid', grade: 'A4', venc: 28.28 }
    ] },
    { trap: 2, id: 'u2', nome: 'Vencedor MesmoRelogio', runs: [
      { calc: 28.50, split: 4.46, curvas: '1111', pos: 1, obs: 'QAw,ALd', grade: 'A5', venc: 28.50 },
      { calc: 28.53, split: 4.47, curvas: '1112', pos: 2, obs: 'QAw,Ld-NrLn', grade: 'A5', venc: 28.49 },
      { calc: 28.54, split: 4.48, curvas: '1122', pos: 2, obs: 'EP', grade: 'A5', venc: 28.48 }
    ] },
    { trap: 3, id: 'u3', nome: 'Pico Isolado', runs: [
      { calc: 29.22, split: 4.58, curvas: '5555', pos: 5, obs: 'ClrRn', grade: 'A5', venc: 28.80 },
      { calc: 28.40, split: 4.38, curvas: '1111', pos: 1, obs: 'QAw,ALd', grade: 'A5', venc: 28.40 },
      { calc: 29.20, split: 4.57, curvas: '4444', pos: 4, obs: 'ClrRn', grade: 'A5', venc: 28.82 },
      { calc: 29.24, split: 4.60, curvas: '5555', pos: 5, obs: 'ClrRn', grade: 'A5', venc: 28.85 }
    ] },
    { trap: 4, id: 'u4', nome: 'Historico Consistente', runs: [
      { calc: 28.90, split: 4.49, curvas: '2222', pos: 2, obs: 'EP,Mid', grade: 'A5', venc: 28.80 },
      { calc: 28.88, split: 4.48, curvas: '2221', pos: 1, obs: 'EP,Ld4', grade: 'A5', venc: 28.88 },
      { calc: 28.92, split: 4.50, curvas: '3222', pos: 2, obs: 'Mid', grade: 'A5', venc: 28.82 },
      { calc: 28.90, split: 4.49, curvas: '2222', pos: 2, obs: 'Mid', grade: 'A5', venc: 28.84 }
    ] }
  ];

  var corrs = defs.map(function (d) {
    bUk.caes[d.id] = { id: d.id, nome: d.nome, sexo: 'D', nascimento: '2024-01-10', completo: true };
    bUk.runs[d.id] = {};
    d.runs.forEach(function (r, idx) {
      var t = ini - (idx + 1) * 7 * 86400000;
      var dt = new Date(t).toISOString().slice(0, 10);
      var ch = dt + ' 15:00|4';
      bUk.runs[d.id][ch] = {
        chave: ch, data: dt, hora: '15:00', inicio: t, pistaId: '4', pista: 'Monmore', dist: 480,
        estado: 'correu', trap: d.trap, split: r.split, curvas: r.curvas, pos: r.pos, calc: r.calc,
        obs: r.obs, grade: r.grade, trial: false, tipo: 'F', going: 0, tempoVenc: r.venc
      };
    });
    return { trap: d.trap, dogId: d.id, nome: d.nome, vago: false, reserva: false, naoCorre: false, semente: 'M' };
  });

  var corridaUk = {
    id: 'UKCOMP1', pistaId: '4', pista: 'Monmore', pais: 'GB', data: '2026-11-28', hora: '18:00',
    inicio: ini, numero: 8, grade: 'A5', distancia: 480, tipo: 'F', corredores: corrs,
    fontes: { lista: 1, card: 1, form: 1, stats: 0 }
  };
  bUk.corridas.UKCOMP1 = corridaUk;
  var acUk = criarAcesso(bUk);
  var anUk = M.analisar(corridaUk, acUk);

  // Caso 1: 4º em 28.50 s (T1) vs 1º em 28.50 s (T2)
  var comp12 = M.compararTemposUk(corridaUk, anUk, acUk, 1, 2);
  assert.strictEqual(comp12.ok, true);
  assert.strictEqual(comp12.respostas.relacaoTempoColocacao.vencedor, 'A', '4º em 28.50 s deve vencer relação tempo × colocação sobre 1º em 28.50 s');
  assert.strictEqual(comp12.respostas.maiorPotencial.vencedor, 'A');
  assert.strictEqual(comp12.conclusao.veredito, 'Vantagem do Galgo A');
  assert.ok(comp12.temposColocacoes.inversoes.some(function (x) { return x.favorece === 'A'; }));

  // Caso 2: Pico isolado (T3: melhor 28.40 s, habitual 29.21 s) vs Histórico consistente (T4: habitual 28.90 s)
  var comp34 = M.compararTemposUk(corridaUk, anUk, acUk, 3, 4);
  assert.strictEqual(comp34.a.picoIsolado, true, 'Deve detectar pico isolado no T3');
  assert.strictEqual(comp34.b.picoIsolado, false);
  assert.strictEqual(comp34.respostas.melhoresTempos.vencedor, 'B', 'Histórico habitual 28.90 s deve superar pico isolado cercado de 29.22 s');
  assert.strictEqual(comp34.respostas.maiorConsistencia.vencedor, 'B');
  assert.strictEqual(comp34.conclusao.veredito, 'Vantagem do Galgo B');

  // Exclusividade UK: Austrália (AUS) e Irlanda (IRE) não usam este protocolo
  var corridaAus = Object.assign({}, corridaUk, { pais: 'AUS' });
  assert.strictEqual(M.compararTemposUk(corridaAus, anUk, acUk, 1, 2).ok, false);
  var corridaIre = Object.assign({}, corridaUk, { pais: 'IRE' });
  assert.strictEqual(M.compararTemposUk(corridaIre, anUk, acUk, 1, 2).ok, false);
});

testar('6. Todos os 180 pares das 15 corridas UK reais: simetria exata ao inverter Galgo A ↔ Galgo B e zero texto quebrado', function () {
  var corridasGb = Object.keys(banco.corridas).map(function (id) { return banco.corridas[id]; })
    .filter(function (c) { return c.pais === 'GB' && c.fontes && c.fontes.form; });
  assert.strictEqual(corridasGb.length, 15);
  var espelho = function (v) { return v === 'A' ? 'B' : v === 'B' ? 'A' : v; };
  var nPares = 0;

  corridasGb.forEach(function (cor) {
    var an = M.analisar(cor, acessoReal);
    var at = an.caes.filter(function (d) { return !d.fora; });
    for (var i = 0; i < at.length; i++) {
      for (var j = i + 1; j < at.length; j++) {
        var ab = M.compararTemposUk(cor, an, acessoReal, at[i].trap, at[j].trap);
        var ba = M.compararTemposUk(cor, an, acessoReal, at[j].trap, at[i].trap);
        nPares++;
        assert.strictEqual(ab.ok, true);
        assert.strictEqual(ba.ok, true);
        assert.strictEqual(ab.conclusao.preferido, espelho(ba.conclusao.preferido), 'Quebra de simetria no veredito em ' + cor.id);
        assert.strictEqual(ab.conclusao.confianca, ba.conclusao.confianca, 'Quebra de simetria na confiança em ' + cor.id);
        assert.strictEqual(ab.respostas.melhoresTempos.vencedor, espelho(ba.respostas.melhoresTempos.vencedor));
        assert.strictEqual(ab.respostas.relacaoTempoColocacao.vencedor, espelho(ba.respostas.relacaoTempoColocacao.vencedor));
        assert.strictEqual(ab.respostas.maiorConsistencia.vencedor, espelho(ba.respostas.maiorConsistencia.vencedor));
        assert.strictEqual(ab.respostas.maiorPotencial.vencedor, espelho(ba.respostas.maiorPotencial.vencedor));
        assert.ok(['Vantagem do Galgo A', 'Vantagem do Galgo B', 'Confronto equilibrado'].indexOf(ab.conclusao.veredito) >= 0);
        assert.ok(['alta', 'moderada', 'baixa'].indexOf(ab.conclusao.confianca) >= 0);
        assert.ok(!/undefined|NaN|Infinity|\[object Object\]/.test(ab.textoFormatado), 'Texto inválido em ' + cor.id);
        assert.ok(!/\b(vai ganhar|vai vencer|certeza|garantid[oa]|aposta segura)\b/i.test(ab.textoFormatado), 'Promessa indevida em ' + cor.id);
      }
    }
  });
  assert.strictEqual(nPares, 180);
});

testar('7. Protocolo UK (compararTemposUk): exclui trials 00:00 do mesmo dia e recusa histórico quando faltam data e início', function () {
  var bT = M.bancoVazio();
  bT.pistas['4'] = { id: '4', nome: 'Monmore', abrev: 'Monmr', pais: 'GB' };
  var iniAlvo = Date.UTC(2026, 10, 28, 19, 30, 0);
  bT.caes.tA = { id: 'tA', nome: 'Galgo Trial Hoje', sexo: 'D', nascimento: '2024-02-01', completo: true };
  bT.caes.tB = { id: 'tB', nome: 'Galgo Limpo', sexo: 'D', nascimento: '2024-02-01', completo: true };
  // Sem corrida oficial em tA: antes da correção, o trial 00:00 do mesmo dia (27.99 s) entrava em trialsPD como apoio!
  bT.runs.tA = {
    '2026-11-28 00:00|4': {
      chave: '2026-11-28 00:00|4', data: '2026-11-28', hora: '00:00', inicio: Date.UTC(2026, 10, 28, 0, 0, 0),
      pistaId: '4', pista: 'Monmore', dist: 480, estado: 'correu', trap: 1, calc: 27.99, trial: true, tipo: 'F', going: 0, tempoVenc: 27.99
    }
  };
  bT.runs.tB = {
    '2026-11-21 15:00|4': {
      chave: '2026-11-21 15:00|4', data: '2026-11-21', hora: '15:00', inicio: Date.UTC(2026, 10, 21, 15, 0, 0),
      pistaId: '4', pista: 'Monmore', dist: 480, estado: 'correu', trap: 2, calc: 28.95, pos: 2, trial: false, tipo: 'F', going: 0, tempoVenc: 28.85
    }
  };
  var corT = {
    id: 'UKTRIAL', pistaId: '4', pista: 'Monmore', pais: 'GB', data: '2026-11-28', hora: '19:30', inicio: iniAlvo,
    distancia: 480, grade: 'A5', tipo: 'F', fontes: { form: 1 },
    corredores: [
      { trap: 1, dogId: 'tA', nome: 'Galgo Trial Hoje', vago: false },
      { trap: 2, dogId: 'tB', nome: 'Galgo Limpo', vago: false }
    ]
  };
  var acT = criarAcesso(bT);
  var anT = M.analisar(corT, acT);
  var compT = M.compararTemposUk(corT, anT, acT, 1, 2);
  assert.strictEqual(compT.ok, true);
  assert.strictEqual(compT.a.nComp, 0);
  assert.strictEqual(compT.a.tempoHabitual, null, 'Trial 00:00 do mesmo dia (27.99 s) não pode vazar para compararTemposUk');
  assert.ok(compT.textoFormatado.indexOf('27.99') < 0, 'Tempo do trial do mesmo dia não pode aparecer no parecer');

  // Sem inicio e sem data: nenhuma run pode ser assumida como anterior
  var corSemTempo = Object.assign({}, corT, { inicio: null, data: null });
  var compSem = M.compararTemposUk(corSemTempo, anT, acT, 1, 2);
  assert.strictEqual(compSem.a.nComp, 0);
  assert.strictEqual(compSem.b.nComp, 0);
  assert.strictEqual(compSem.b.melhor, null);
});

// 11. Protocolo HP (Handicap — UK e Irlanda): bloqueio interno, categoria × distância efetiva, 10 seções e não forçar Top 3
testar('Protocolo HP (UK e Irlanda): detecta bloqueio interno, compensa categoria por distância, valida 10 seções e exclui AUS', function () {
  var bHp = M.bancoVazio();
  bHp.pistas['16'] = { id: '16', nome: 'Sheffield', pais: 'GB' };
  bHp.pistas['59'] = { id: '59', nome: 'Shelbourne Park', pais: 'IRE' };
  bHp.pistas['au:albion'] = { id: 'au:albion', nome: 'Albion Park', pais: 'AUS' };

  var iniHp = Date.UTC(2026, 11, 18, 19, 18, 0);
  function mkRuns(dogKey, lista) {
    var obj = {};
    lista.forEach(function (it, idx) {
      var dt = '2026-12-' + String(14 - idx * 3).padStart(2, '0');
      var ch = dt + ' 18:00|16';
      obj[ch] = {
        chave: ch, data: dt, hora: '18:00', inicio: Date.UTC(2026, 11, 14 - idx * 3, 18, 0, 0),
        pistaId: '16', pista: 'Sheffield', dist: it.dist || 500, estado: 'correu',
        trap: it.trap, split: it.split, curvas: it.curvas, pos: it.pos,
        calc: it.calc, tempoVenc: it.tv || (it.calc - 0.15), going: 0,
        grade: it.grade, obs: it.obs, trial: false, tipo: 'F'
      };
    });
    bHp.runs[dogKey] = obj;
  }

  // T1: A8 com +16m (percorre 484m), Largador/Mantenedor pela cerca interna em pista limpa
  bHp.caes.hp1 = { id: 'hp1', nome: 'Front Railer', sexo: 'B', nascimento: '2023-06-01', completo: true };
  mkRuns('hp1', [
    { trap: 1, grade: 'A8', calc: 30.82, split: 4.34, curvas: '1112', pos: 2, obs: 'Rls,QAw,Ld-RnIn' },
    { trap: 1, grade: 'HP', calc: 30.88, split: 4.36, curvas: '1111', pos: 1, obs: '(R15) ALd,Rls' },
    { trap: 2, grade: 'A8', calc: 30.85, split: 4.35, curvas: '1122', pos: 2, obs: 'Rls,EP,StydOn' }
  ]);

  // T2: A7 com +11m (percorre 489m), Perdedor de posições pelo meio
  bHp.caes.hp2 = { id: 'hp2', nome: 'Early Fader', sexo: 'D', nascimento: '2023-03-01', completo: true };
  mkRuns('hp2', [
    { trap: 2, grade: 'A7', calc: 30.72, split: 4.38, curvas: '1245', pos: 5, obs: 'Mid,EP,Fdd' },
    { trap: 2, grade: 'A7', calc: 30.78, split: 4.40, curvas: '2246', pos: 6, obs: 'Mid,Wknd' },
    { trap: 3, grade: 'A7', calc: 30.75, split: 4.39, curvas: '1235', pos: 5, obs: 'Mid,Fdd' }
  ]);

  // T4: A5 com +6m (percorre 494m), procura dentro (Rls) — fecha a porta interna para quem vem de trás!
  bHp.caes.hp4 = { id: 'hp4', nome: 'Inside Blocker', sexo: 'D', nascimento: '2023-09-01', completo: true };
  mkRuns('hp4', [
    { trap: 3, grade: 'A5', calc: 30.28, split: 4.44, curvas: '2234', pos: 4, obs: 'Rls,EvCh' },
    { trap: 4, grade: 'A5', calc: 30.32, split: 4.46, curvas: '3334', pos: 4, obs: 'ToRls,Rls' },
    { trap: 3, grade: 'A5', calc: 30.30, split: 4.45, curvas: '2333', pos: 3, obs: 'Rls,ClrRn' }
  ]);

  // T5: A3 com +2m (percorre 498m), único Corredor de fora (W) — escapa do funil interno!
  bHp.caes.hp5 = { id: 'hp5', nome: 'Wide Sweeper', sexo: 'D', nascimento: '2024-01-01', completo: true };
  mkRuns('hp5', [
    { trap: 5, grade: 'A3', calc: 29.88, split: 4.42, curvas: '4321', pos: 1, obs: 'W,RnOn' },
    { trap: 6, grade: 'A3', calc: 29.92, split: 4.44, curvas: '5432', pos: 2, obs: 'W,FnWll' },
    { trap: 5, grade: 'A3', calc: 29.90, split: 4.41, curvas: '4322', pos: 2, obs: 'W,ClrRn' }
  ]);

  // T6: A2 no Scratch (0m, percorre 500m), Recuperador (REC) mas procura dentro (Rls) — fica bloqueado atrás de #4 e #1!
  bHp.caes.hp6 = { id: 'hp6', nome: 'Rail Closer', sexo: 'D', nascimento: '2023-11-01', completo: true };
  mkRuns('hp6', [
    { trap: 2, grade: 'A2', calc: 29.74, split: 4.52, curvas: '6532', pos: 1, obs: 'SAw,Rls,RnOn' },
    { trap: 1, grade: 'HP', calc: 29.78, split: 4.50, curvas: '6542', pos: 2, obs: '(Scr) Rls,FnWll' },
    { trap: 2, grade: 'A2', calc: 29.76, split: 4.51, curvas: '5431', pos: 1, obs: 'Rls,LdNrLn' }
  ]);

  var corHp = {
    id: 'HP_UK_1', pistaId: '16', pista: 'Sheffield', pais: 'GB', data: '2026-12-18', hora: '19:18', inicio: iniHp,
    numero: 7, distancia: 500, grade: 'HP', tipo: 'F', handicap: true, fontes: { card: 1, form: 1 },
    corredores: [
      { trap: 1, dogId: 'hp1', nome: 'Front Railer', vago: false, handicapM: 16 },
      { trap: 2, dogId: 'hp2', nome: 'Early Fader', vago: false, handicapM: 11 },
      { trap: 3, dogId: null, nome: null, vago: true, handicapM: null },
      { trap: 4, dogId: 'hp4', nome: 'Inside Blocker', vago: false, handicapM: 6 },
      { trap: 5, dogId: 'hp5', nome: 'Wide Sweeper', vago: false, handicapM: 2, semente: 'W' },
      { trap: 6, dogId: 'hp6', nome: 'Rail Closer', vago: false, handicapM: 0 }
    ]
  };

  assert.strictEqual(M.ehCorridaHp(corHp), true);
  assert.strictEqual(M.ehCorridaHp(Object.assign({}, corHp, { pais: 'IRE', pistaId: '59' })), true);
  assert.strictEqual(M.ehCorridaHp(Object.assign({}, corHp, { pais: 'AUS', pistaId: 'au:albion' })), false);

  var acHp = criarAcesso(bHp);
  var anHp = M.analisar(corHp, acHp);
  assert.strictEqual(anHp.ok, true);
  var prHp = M.protocolo(corHp, anHp, acHp, {});
  assert.ok(prHp && prHp.protocoloHp && prHp.protocoloHp.ok, 'protocoloHp deve ser gerado em corrida HP UK');
  var hp = prHp.protocoloHp;

  assert.strictEqual(hp.temMarcasConhecidas, true);
  var f1 = hp.tabelaComparativa.find(function (x) { return x.trap === 1; });
  var f2 = hp.tabelaComparativa.find(function (x) { return x.trap === 2; });
  var f5 = hp.tabelaComparativa.find(function (x) { return x.trap === 5; });
  var f6 = hp.tabelaComparativa.find(function (x) { return x.trap === 6; });

  assert.strictEqual(f1.distEfetiva, 484);
  assert.strictEqual(f6.distEfetiva, 500);
  assert.strictEqual(f1.categoriaCodigo, 'A8');
  assert.strictEqual(f6.categoriaCodigo, 'A2');
  assert.strictEqual(f2.perfilCodigo, 'PERDEDOR_POSICOES');
  assert.strictEqual(f6.perfilCodigo, 'RECUPERADOR');
  assert.strictEqual(f6.tendenciaCodigo, 'dentro');
  assert.strictEqual(f5.tendenciaCodigo, 'fora');

  // Detecta exatamente o bloqueio interno do galgo 6 atrás do galgo 4/1 que também procuram dentro!
  var blk6 = hp.dinamicaEnroscos.enroscos.find(function (e) { return e.tipo === 'bloqueio_interno' && e.traps[0] === 6; });
  assert.ok(blk6, 'Deve detectar risco de bloqueio interno para o Trap 6 Recuperador por dentro');
  assert.ok(blk6.traps.indexOf(4) >= 0, 'Deve identificar o Trap 4 interno à frente como bloqueador');

  // Detecta espaço livre por fora para o Trap 5
  assert.ok(hp.dinamicaEnroscos.espacoLivre.some(function (s) { return s.indexOf('#5 Wide Sweeper') >= 0; }));

  // Galgo 1 (A8 com +16m) tem chance real de Top 3 acima do perdedor #2
  assert.ok(f1.pTop3 > f2.pTop3, 'Front Railer (R16m) deve superar Early Fader (Perdedor de posições)');

  // Verifica as 10 seções obrigatórias na ordem exata e ausência de textos corrompidos
  var secoes = [
    '1. RESUMO TÉCNICO DA CORRIDA',
    '2. TABELA COMPARATIVA DOS GALGOS',
    '3. ANÁLISE DA DINÂMICA E POSSÍVEIS ENROSCOS',
    '4. ANÁLISE DE CATEGORIA E DISTÂNCIA',
    '5. CAPACIDADE DE RECUPERAÇÃO E ULTRAPASSAGEM',
    '6. SIMULAÇÃO DA CORRIDA',
    '7. CLASSIFICAÇÃO PREVISTA',
    '8. MELHORES AVBs (HEAD-TO-HEAD)',
    '9. TOP 3 — SELEÇÕES FINAIS',
    '10. PRINCIPAIS RISCOS E POSSÍVEIS SURPRESAS'
  ];
  var posAnt = -1;
  secoes.forEach(function (sec) {
    var idx = hp.textoFormatado.indexOf(sec);
    assert.ok(idx > posAnt, 'Seção fora de ordem ou ausente: ' + sec);
    posAnt = idx;
  });
  assert.ok(!/undefined|NaN|\[object Object\]|\+-\d/.test(hp.textoFormatado), 'Texto HP limpo e sem +- ou NaN');
  assert.ok(!/undefined|NaN/.test(JSON.stringify(hp)));

  // Corrida HP ainda sem marcas publicadas: não inventa metros nem força 3 seleções no Top 3
  var corSemMarcas = Object.assign({}, corHp, {
    id: 'HP_SEM_MARCAS',
    corredores: corHp.corredores.map(function (cr) { return Object.assign({}, cr, { handicapM: null }); })
  });
  var anSemM = M.analisar(corSemMarcas, acHp);
  var prSemM = M.protocolo(corSemMarcas, anSemM, acHp, {});
  assert.strictEqual(prSemM.protocoloHp.temMarcasConhecidas, false);
  assert.strictEqual(prSemM.protocoloHp.top3.selecoes.length, 0);
  assert.ok(prSemM.protocoloHp.top3.notaNaoForcado && prSemM.protocoloHp.top3.notaNaoForcado.length > 15);
});

if (falhas > 0) {
  console.error('\n' + falhas + ' de ' + total + ' testes falharam.');
  process.exitCode = 1;
} else {
  console.log('\nTodos os ' + total + ' testes passaram.');
}
