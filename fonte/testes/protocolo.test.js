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
require('../motor/perfil.js');
require('../motor/modelo.js');
require('../motor/comparacao-uk.js');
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

testar('8. Histórico completo da página individual como fonte principal (> 6 corridas, estatísticas individuais e Card+Dog sem aba Form)', function () {
  var bC = M.bancoVazio();
  bC.pistas['4'] = { id: '4', nome: 'Monmore', abrev: 'Monmr', pais: 'GB' };
  var ini = Date.UTC(2026, 10, 28, 20, 0, 0);

  // Galgo 1: Página individual completa com 16 corridas (últimas 4 foram sprints 264m sem split; corridas 5..16 são 12 provas fortes em 480m com splits, curvas e vitórias em A3!)
  bC.caes.dog1 = { id: 'dog1', nome: 'Carreira Completa', sexo: 'D', nascimento: '2023-09-01', completo: true };
  bC.runs.dog1 = {};
  for (var s = 0; s < 4; s++) {
    var tsS = ini - (s + 1) * 6 * 86400000;
    var dtS = new Date(tsS).toISOString().slice(0, 10);
    var chS = dtS + ' 14:00|4';
    bC.runs.dog1[chS] = {
      chave: chS, data: dtS, hora: '14:00', inicio: tsS, pistaId: '4', pista: 'Monmore', dist: 264,
      estado: 'correu', trap: 1, split: null, curvas: '2-1-', pos: 1, calc: 15.58 + s * 0.02,
      obs: 'EP,Rls,Ld2', grade: 'D2', trial: false, tipo: 'F', going: 10, peso: 31.8, fav: true, tempoVenc: 15.58, fonte: 'dog'
    };
  }
  for (var m = 0; m < 12; m++) {
    var tsM = ini - (m + 6) * 7 * 86400000;
    var dtM = new Date(tsM).toISOString().slice(0, 10);
    var chM = dtM + ' 15:00|4';
    bC.runs.dog1[chM] = {
      chave: chM, data: dtM, hora: '15:00', inicio: tsM, pistaId: '4', pista: 'Monmore', dist: 480,
      estado: 'correu', trap: 1, split: 4.41 + (m % 3) * 0.02, curvas: m % 3 === 0 ? '1111' : '2222', pos: m % 3 === 0 ? 1 : 2,
      calc: 28.78 + (m % 4) * 0.03, obs: 'QAw,Rls,ALd', grade: m < 4 ? 'A3' : 'A5',
      trial: false, tipo: 'F', going: m < 6 ? 15 : 0, peso: 31.9, fav: m < 4, tempoVenc: 28.76, fonte: 'dog'
    };
  }

  // Galgo 2: Apenas resumo complementar da aba Form (5 corridas em 480m, completo: false)
  bC.caes.dog2 = { id: 'dog2', nome: 'Apenas Form', sexo: 'B', nascimento: '2024-03-01', completo: false };
  bC.runs.dog2 = {};
  for (var f = 0; f < 5; f++) {
    var tsF = ini - (f + 1) * 7 * 86400000;
    var dtF = new Date(tsF).toISOString().slice(0, 10);
    var chF = dtF + ' 16:00|4';
    bC.runs.dog2[chF] = {
      chave: chF, data: dtF, hora: '16:00', inicio: tsF, pistaId: '4', pista: 'Monmore', dist: 480,
      estado: 'correu', trap: 2, split: 4.53, curvas: '3333', pos: 3, calc: 29.08 + f * 0.02,
      obs: 'Mid', grade: 'A5', trial: false, tipo: 'F', going: 0, peso: 27.4, fav: false, tempoVenc: 28.92, fonte: 'form'
    };
  }

  // Corrida capturada pela página principal (Card) + página individual do Galgo 1 (fontes.form = 0!)
  var corCardDog = {
    id: 'CARDDOG1', pistaId: '4', pista: 'Monmore', pais: 'GB', data: '2026-11-28', hora: '20:00', inicio: ini,
    numero: 9, distancia: 480, grade: 'A5', tipo: 'F',
    fontes: { lista: 1, card: 1, form: 0, stats: 0 },
    corredores: [
      { trap: 1, dogId: 'dog1', nome: 'Carreira Completa', vago: false, naoCorre: false, semente: 'R' },
      { trap: 2, dogId: 'dog2', nome: 'Apenas Form', vago: false, naoCorre: false, semente: 'M' }
    ]
  };
  var acC = criarAcesso(bC);
  var anC = M.analisar(corCardDog, acC);
  assert.strictEqual(anC.ok, true, 'Corrida com Card + histórico da página individual deve analisar mesmo com fontes.form = 0');

  var prC = M.protocolo(corCardDog, anC, acC, { parSelecionado: { a: 1, b: 2 } });
  assert.strictEqual(prC.ok, true);
  assert.strictEqual(prC.consistencia.ok, true);
  assert.strictEqual(prC.resumoCorrida.fonteHistorico.completos, 1);
  assert.strictEqual(prC.resumoCorrida.fonteHistorico.totalAtivos, 2);
  assert.strictEqual(prC.resumoCorrida.fonteHistorico.modo, 'parcial_paginas_individuais');
  assert.ok(prC.resumoCorrida.incertezas.some(function (u0) { return u0.indexOf('#2 Apenas Form') >= 0; }),
    'Deve alertar quando um participante ainda usa apenas a aba Form complementar');

  var p1 = prC.participantes.filter(function (x) { return x.trap === 1; })[0];
  assert.strictEqual(p1.estatisticasIndividuais.fichaCompleta, true);
  assert.strictEqual(p1.carreira.geral.c, 16);
  assert.strictEqual(p1.carreira.naPistaDistancia.c, 12, 'Deve enxergar todas as 12 corridas em 480m anteriores aos 4 sprints recentes');
  assert.strictEqual(p1.carreira.outrasDistancias.maisCurtas.c, 4);
  assert.strictEqual(p1.carreira.naCategoria.emSuperiores.c, 4);
  assert.strictEqual(p1.percurso.perfilRitmo, 'ponteiro firme', 'Deve recuperar o perfil de curvas das 12 corridas em 480m da carreira');
  assert.ok(prC.textoFormatado.indexOf('3B. HISTÓRICO COMPLETO E ESTATÍSTICAS INDIVIDUAIS') >= 0);
  assert.ok(!/undefined|NaN|\[object Object\]/.test(prC.textoFormatado));

  // compararTemposUk consulta todas as 12 comparáveis da carreira (sem truncar em 6) e mantém simetria A <-> B
  var ab = M.compararTemposUk(corCardDog, anC, acC, 1, 2);
  var ba = M.compararTemposUk(corCardDog, anC, acC, 2, 1);
  assert.strictEqual(ab.a.nComp, 12);
  assert.strictEqual(ab.a.fichaCompleta, true);
  assert.strictEqual(ab.b.fichaCompleta, false);
  assert.strictEqual(ab.conclusao.veredito, 'Vantagem do Galgo A');
  assert.strictEqual(ba.conclusao.veredito, 'Vantagem do Galgo B');
});

if (falhas > 0) {
  console.error('\n' + falhas + ' de ' + total + ' testes falharam.');
  process.exitCode = 1;
} else {
  console.log('\nTodos os ' + total + ' testes passaram.');
}
