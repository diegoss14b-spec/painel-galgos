#!/usr/bin/env node
/* teste_bancada.js — testes da própria bancada (não de um modelo).
   Uso: node teste_bancada.js        (sai com código != 0 se algum teste falhar)

   (a) espião: nenhuma run com inicio >= corrida.inicio chega ao candidato; chamadas em ordem cronológica;
   (b) oráculo alimentado por fora com o valor real: MAE 0 e acerto 100% (as métricas estão ligadas certo);
   (c) candidato constante: acerto 50% e Brier 0.25;
   (d) determinismo: duas execuções idênticas dão o mesmo JSON.
   Além disso: contas feitas à mão num conjunto sintético, formato de dados.json, robustez a candidatos ruins,
   dobras, histórico limitado, comparação pareada e linha de comando.
   Seção 10 (revisão): recontagem do candidato_base por código independente, IC por corridas (e não por pares),
   travas contra a mesma corrida em duas chaves e contra encontros incoerentes, sigmas absurdos, getters, fronteiras. */
'use strict';
var fs = require('fs');
var path = require('path');
var cp = require('child_process');
var B = require('./avaliar.js');
var C = require('./construir_dados.js');
var base = require('./candidato_base.js');
var espiao = require('./candidato_espiao.js');

var AQUI = __dirname;
var ARQ_DADOS = path.join(AQUI, 'dados.json');
var CAP = path.resolve(AQUI, '..', '..', 'amostras', 'capturas');
var UTIL_DO_PROJETO = process.env.PAINEL_UTIL ||
  '/Users/diego14b/Library/Application Support/Claude/scratch-workspaces/84f53b54-ea4c-4263-a58b-9103dc53c4ba/b113444c-4b54-49ab-8ba8-5bbba2716d86/scratch-2026-11-27-761c43/fonte/motor/util.js';

// ---------- mini-arcabouço ----------
var total = 0, falhas = 0;
function teste(nome, fn) {
  total++;
  try {
    var nota = fn();
    console.log('ok     ' + nome + (nota ? '\n         -> ' + nota : ''));
  } catch (e) {
    falhas++;
    console.log('FALHA  ' + nome + '\n         ' + (e && e.stack ? e.stack.split('\n').slice(0, 4).join('\n         ') : e));
  }
}
function verdade(c, msg) { if (!c) throw new Error(msg || 'condição falsa'); }
function igual(a, b, msg) { if (a !== b) throw new Error((msg || 'valores diferentes') + ': obtido ' + JSON.stringify(a) + ', esperado ' + JSON.stringify(b)); }
function perto(a, b, tol, msg) {
  if (typeof a !== 'number' || !(Math.abs(a - b) <= tol)) throw new Error((msg || 'fora da tolerância') + ': obtido ' + a + ', esperado ' + b + ' ± ' + tol);
}
function mesmoTexto(a, b, msg) {
  if (a === b) return;
  var i = 0;
  while (i < a.length && i < b.length && a.charAt(i) === b.charAt(i)) i++;
  throw new Error((msg || 'textos diferentes') + ' (1ª diferença na posição ' + i + '): …' + a.slice(Math.max(0, i - 40), i + 40) + '… × …' + b.slice(Math.max(0, i - 40), i + 40) + '…');
}
function lanca(fn, trecho, msg) {
  try { fn(); } catch (e) { if (!trecho || String(e.message).indexOf(trecho) >= 0) return; throw new Error((msg || 'exceção inesperada') + ': ' + e.message); }
  throw new Error((msg || 'deveria ter lançado exceção') + (trecho ? ' contendo "' + trecho + '"' : ''));
}
function rodar(args) {
  return cp.spawnSync(process.execPath, [path.join(AQUI, 'avaliar.js')].concat(args), { cwd: AQUI, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}
function iso(ms) { return new Date(ms).toISOString().slice(0, 16).replace('T', ' ') + 'Z'; }

/** Carrega (só leitura, uma vez) os módulos do motor do projeto que existirem; devolve o G deles ou null. Serve só para conferências opcionais. */
var cacheMotor;
function motorDoProjeto() {
  if (cacheMotor !== undefined) return cacheMotor;
  cacheMotor = null;
  var dir = path.dirname(UTIL_DO_PROJETO);
  try {
    ['util.js', 'remarks.js', 'dominio.js', 'normalizar.js'].forEach(function (a) { if (fs.existsSync(path.join(dir, a))) require(path.join(dir, a)); });
    cacheMotor = globalThis.G || null;
  } catch (e) { cacheMotor = globalThis.G || null; }
  return cacheMotor;
}

/** Φ independente da bancada: integração de Simpson da densidade normal. */
function phiSimpson(z) {
  var n = 4000, a = Math.abs(z), h = a / n, i;
  function dens(x) { return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI); }
  var s = dens(0) + dens(a);
  for (i = 1; i < n; i++) s += dens(i * h) * (i % 2 ? 4 : 2);
  return z >= 0 ? 0.5 + s * h / 3 : 0.5 - s * h / 3;
}

var dados = B.carregarDados(ARQ_DADOS);
var cru = JSON.parse(fs.readFileSync(ARQ_DADOS, 'utf8'));
var CAMPOS_RUN = ['chave', 'raceId', 'data', 'hora', 'inicio', 'pistaId', 'pista', 'dist', 'estado', 'trap', 'split', 'curvas', 'pos', 'empate', 'posTxt',
  'corpos', 'byTxt', 'outro', 'tempoVenc', 'going', 'peso', 'sp', 'spDec', 'fav', 'grade', 'calc', 'obs', 'trial', 'tipo', 'titulo', 'fonte'];

// contagens independentes (não usam planejar/anteriores da bancada)
function alvosEsperados(d) {
  var n = 0;
  d.ids.forEach(function (id) {
    var runs = d.caes[id].runs;
    runs.forEach(function (r) {
      if (r.estado !== 'correu' || r.trial || r.calc === null) return;
      if (runs.filter(function (x) { return x.inicio < r.inicio; }).length >= 2) n++;
    });
  });
  return n;
}
function paresEsperados(d) {
  var n = 0;
  d.encontros.forEach(function (e) {
    var P = e.participantes, i, j;
    for (i = 0; i < P.length; i++) for (j = i + 1; j < P.length; j++) if (P[i].pos !== null && P[j].pos !== null && P[i].pos !== P[j].pos) n++;
  });
  return n;
}

// ---------- conjunto sintético com contas feitas à mão ----------
function R(data, hora, calc, pos, extra) {
  var r = { chave: data + ' ' + hora + '|9', raceId: null, data: data, hora: hora, inicio: C.ukParaUtc(data, hora), pistaId: '9', pista: 'Teste', dist: 480,
    estado: 'correu', trap: 1, split: null, curvas: '', pos: pos, empate: false, posTxt: null, corpos: null, byTxt: null, outro: null, tempoVenc: null, going: 0,
    peso: null, sp: '', spDec: null, fav: false, grade: 'A1', calc: calc, obs: null, trial: false, tipo: 'F', titulo: null, fonte: 'dog' };
  Object.keys(extra || {}).forEach(function (k) { r[k] = extra[k]; });
  return r;
}
function P(dogId, trap, pos, calc, spDec, empate) { return { dogId: dogId, trap: trap, pos: pos, empate: !!empate, calc: calc, spDec: spDec }; }
function E(raceId, data, parts) { return { raceId: raceId, data: data, inicio: C.ukParaUtc(data, '12:00'), pistaId: '9', dist: 480, grade: 'A1', participantes: parts }; }
function criarMini() {
  return { geradoEm: null, caes: {
    '1': { id: '1', nome: 'X', nascimento: '2024-01-01', sexo: 'D', completo: true, runs: [      // de propósito do mais antigo ao mais novo: a bancada reordena
      R('2026-01-01', '12:00', 30.00, 1, { raceId: 'A1' }), R('2026-01-08', '12:00', 30.20, 2, { raceId: 'A2' }),
      R('2026-01-15', '12:00', 30.10, 1, { raceId: 'E1', spDec: 2 }), R('2026-01-22', '12:00', 29.90, 2, { raceId: 'E2', spDec: 3 }),
      R('2026-01-29', '12:00', 30.00, 2, { raceId: 'E3', empate: true })] },
    '2': { id: '2', nome: 'Y', nascimento: '2024-02-01', sexo: 'B', completo: false, runs: [
      R('2026-01-02', '12:00', 30.50, 3, { raceId: 'B1' }), R('2026-01-09', '12:00', 30.30, 3, { raceId: 'B2' }),
      R('2026-01-15', '12:00', 30.40, 2, { raceId: 'E1', spDec: 3, trap: 2 }), R('2026-01-22', '12:00', 29.85, 1, { raceId: 'E2', spDec: 2.5, trap: 2 }),
      R('2026-01-29', '12:00', 30.00, 2, { raceId: 'E3', empate: true, trap: 2 })] },
    '3': { id: '3', nome: 'Z', nascimento: null, sexo: null, completo: false, runs: [
      R('2026-01-10', '12:00', 31.00, 4, { raceId: 'C1' }), R('2026-01-22', '12:00', 30.60, 3, { raceId: 'E2', spDec: 5, trap: 3 }),
      R('2026-01-29', '12:00', null, null, { raceId: 'E3', estado: 'nr', trap: 3 })] }
  }, encontros: [
    E('E1', '2026-01-15', [P('1', 1, 1, 30.10, 2), P('2', 2, 2, 30.40, 3)]),
    E('E2', '2026-01-22', [P('1', 1, 2, 29.90, 3), P('2', 2, 1, 29.85, 2.5), P('3', 3, 3, 30.60, 5)]),
    E('E3', '2026-01-29', [P('1', 1, 2, 30.00, null, true), P('2', 2, 2, 30.00, null, true), P('3', 3, null, null, null)])
  ] };
}
/** Candidato com respostas fixas por cão + raceId (para conferir contas com sigmas diferentes e pares indecisos). */
var FIXO = { '1|E1': { mu: 30.0, sigma: 0.3 }, '2|E1': { mu: 30.0, sigma: 0.3 }, '1|E2': { mu: 30.0, sigma: 0.2 }, '2|E2': { mu: 30.3, sigma: 0.4 }, '3|E2': { mu: 30.3, sigma: 0.1 } };
var fixo = { nome: 'fixo', prever: function (e) { return FIXO[e.cao.id + '|' + e.corrida.raceId] || null; } };

/** Oráculo: alimentado POR FORA com o resultado real de cada cão × corrida. */
function criarOraculo(d, sinal, desvio, sigma) {
  var real = {};
  d.ids.forEach(function (id) { d.caes[id].runs.forEach(function (r) { real[id + '|' + r.inicio + '|' + r.pistaId] = r; }); });
  return { nome: 'oraculo', prever: function (e) {
    var r = real[e.cao.id + '|' + e.corrida.inicio + '|' + e.corrida.pistaId];
    if (!r) return null;
    var tempo = r.calc !== null ? r.calc : 1000 + (r.pos || 9);          // sem tempo (queda): chegou atrás de quem tem tempo
    return { mu: sinal * tempo + desvio, sigma: sigma };
  } };
}
var constante = { nome: 'constante', prever: function () { return { mu: 30, sigma: 0.3 }; } };

// =====================================================================================================
console.log('== 1. matemática');
teste('phi: valores conhecidos, simetria, caudas e integração independente', function () {
  perto(B.phi(0), 0.5, 1e-15);
  perto(B.phi(1), 0.8413447460685429, 1e-14);
  perto(B.phi(-1), 0.15865525393145707, 1e-14);
  perto(B.phi(1.959963984540054), 0.975, 1e-13);
  perto(B.phi(-3), 0.0013498980316300946, 1e-16);
  perto(B.phi(-6) / 9.865876450376946e-10, 1, 1e-10, 'cauda em -6 (erro relativo)');
  perto(B.phi(-10) / 7.619853024160527e-24, 1, 1e-10, 'cauda em -10 (erro relativo)');
  igual(B.phi(Infinity), 1); igual(B.phi(-Infinity), 0); verdade(isNaN(B.phi(NaN)));
  var z, ant = 0, pior = 0;
  for (z = -8; z <= 8.0001; z += 0.0625) {
    var p = B.phi(z);
    verdade(p >= ant, 'phi não é crescente em ' + z); ant = p;
    perto(p + B.phi(-z), 1, 1e-15, 'simetria em ' + z);
    pior = Math.max(pior, Math.abs(p - phiSimpson(z)));
  }
  verdade(pior < 1e-12, 'difere da integração de Simpson: ' + pior);
  return 'maior diferença para a integração numérica em [-8, 8]: ' + pior.toExponential(1);
});
teste('quantil, gerador e bootstrap determinísticos', function () {
  igual(B.quantil([1, 2, 3, 4, 5], 0.5), 3); perto(B.quantil([1, 2], 0.05), 1.05, 1e-12); igual(B.quantil([7], 0.95), 7); igual(B.quantil([], 0.5), null);
  var a = B.aleatorio(123), b = B.aleatorio(123), c = B.aleatorio(124), i, iguais = 0;
  for (i = 0; i < 100; i++) { var x = a(); igual(x, b()); verdade(x >= 0 && x < 1); if (x === c()) iguais++; }
  verdade(iguais < 5, 'sementes diferentes deveriam dar sequências diferentes');
  var cong = [], n = 0, s = 0;
  for (i = 0; i < 40; i++) { cong.push([1 + i % 4, (i * 7) % (2 + i % 4)]); n += cong[i][0]; s += cong[i][1]; }     // 40 "corridas" com 1 a 4 pares
  function taxa(v) { return [v[1] / v[0]]; }
  var i1 = B.bootstrap(cong, taxa, 1, 500, 42), i2 = B.bootstrap(cong, taxa, 1, 500, 42), i3 = B.bootstrap(cong, taxa, 1, 500, 43);
  igual(JSON.stringify(i1), JSON.stringify(i2));
  verdade(JSON.stringify(i1) !== JSON.stringify(i3), 'semente diferente deveria mudar o intervalo');
  verdade(i1[0][0] < s / n && s / n < i1[0][1], 'IC deveria conter a estimativa pontual ' + (s / n));
  verdade(i1[0][1] - i1[0][0] > 0.05 && i1[0][1] - i1[0][0] < 0.5, 'largura do IC implausível: ' + JSON.stringify(i1));
  igual(JSON.stringify(B.bootstrap([[5, 5]], taxa, 1, 50, 1)), '[[1,1]]');
  igual(JSON.stringify(B.bootstrap([], taxa, 1, 50, 1)), '[null]');
  // bootstrap por cão: 4 cães, pares (0,1) (0,1) (2,3) (0,2); valores 1/0
  var ia = [0, 0, 2, 0], ib = [1, 1, 3, 2], v = [1, 1, 0, 0];
  var c1 = B.bootstrapPorCao(ia, ib, 4, [v, [1, 1, 1, 1]], 400, 9), c2 = B.bootstrapPorCao(ia, ib, 4, [v, [1, 1, 1, 1]], 400, 9);
  igual(JSON.stringify(c1), JSON.stringify(c2)); igual(JSON.stringify(c1[1]), '[1,1]', 'vetor constante tem IC degenerado');
  verdade(c1[0][0] >= 0 && c1[0][1] <= 1 && c1[0][0] < c1[0][1], 'IC por cão implausível: ' + JSON.stringify(c1[0]));
  igual(JSON.stringify(B.bootstrapPorCao([], [], 0, [[]], 10, 1)), '[null]');
});
teste('grupoDoCao: estável, dentro da faixa e independente dos outros cães', function () {
  var cont = [0, 0, 0, 0, 0];
  dados.ids.forEach(function (id) {
    var g = B.grupoDoCao(id, 5);
    verdade(g === Math.floor(g) && g >= 0 && g < 5); igual(g, B.grupoDoCao(String(id), 5)); igual(g, B.grupoDoCao(Number(id), 5));
    cont[g]++;
  });
  verdade(Math.min.apply(null, cont) >= 5, 'grupos desbalanceados demais: ' + cont.join(','));
  return 'cães por grupo (K=5): ' + cont.join(', ');
});
teste('classes de distância', function () {
  igual(B.classeDistancia(264), 'sprint'); igual(B.classeDistancia(329), 'sprint'); igual(B.classeDistancia(330), 'padrão'); igual(B.classeDistancia(480), 'padrão');
  igual(B.classeDistancia(570), 'padrão'); igual(B.classeDistancia(571), 'longa'); igual(B.classeDistancia(684), 'longa'); igual(B.classeDistancia(780), 'longa');
  igual(B.classeDistancia(781), 'maratona'); igual(B.classeDistancia(null), null); igual(B.classeDistancia(0), null);
  var Gp = motorDoProjeto(), n = 0;                       // se o motor do projeto estiver disponível, a classe tem de ser a mesma (regra GB) em todas as distâncias vistas
  if (!Gp || !Gp.motor || typeof Gp.motor.distancia !== 'function') return 'conferência com G.motor.distancia PULADA (motor do projeto indisponível)';
  dados.ids.forEach(function (id) { dados.caes[id].runs.forEach(function (r) { igual(B.classeDistancia(r.dist), Gp.motor.distancia(r.dist).classe, 'classe de ' + r.dist + ' m'); n++; }); });
  return n + ' runs com a mesma classe de G.motor.distancia';
});

// =====================================================================================================
console.log('== 2. dados.json e normalização');
teste('normalizador: horário do Reino Unido -> UTC (inverno, verão, viradas, trial 00:00)', function () {
  igual(C.ukParaUtc('2026-11-21', '11:01'), Date.UTC(2026, 10, 21, 11, 1));
  igual(C.ukParaUtc('2026-07-01', '12:00'), Date.UTC(2026, 6, 1, 11, 0));
  igual(C.ukParaUtc('2026-07-01', '00:00'), Date.UTC(2026, 5, 30, 23, 0));
  igual(C.ukParaUtc('2026-03-28', '12:00'), Date.UTC(2026, 2, 28, 12, 0));
  igual(C.ukParaUtc('2026-03-29', '12:00'), Date.UTC(2026, 2, 29, 11, 0));
  igual(C.ukParaUtc('2026-10-24', '12:00'), Date.UTC(2026, 9, 24, 11, 0));
  igual(C.ukParaUtc('2026-10-25', '12:00'), Date.UTC(2026, 9, 25, 12, 0));
  igual(C.ukParaUtc('26-10-25', '12:00'), null); igual(C.ukParaUtc('2026-10-25', 'meio-dia'), null);
});
teste('normalizador: distância batida, odds, posição, going, datas', function () {
  igual(JSON.stringify(C.distanciaBatida('11&frac12')), JSON.stringify({ txt: '11½', corpos: 11.5 }));
  igual(JSON.stringify(C.distanciaBatida('&frac34;')), JSON.stringify({ txt: '¾', corpos: 0.75 }));
  igual(JSON.stringify(C.distanciaBatida('11 1/4')), JSON.stringify({ txt: '11¼', corpos: 11.25 }));
  igual(C.distanciaBatida('shd').corpos, 0.125); igual(C.distanciaBatida('hd').corpos, 0.25); igual(C.distanciaBatida('nk').corpos, 0.375);
  igual(C.distanciaBatida('6').corpos, 6); igual(C.distanciaBatida('dist').corpos, null); igual(C.distanciaBatida('dist').txt, 'dist');
  igual(C.distanciaBatida(null).txt, null); igual(C.distanciaBatida('').corpos, null);
  igual(JSON.stringify(C.odds('15/8F')), JSON.stringify({ sp: '15/8F', dec: 2.875, fav: true }));
  igual(JSON.stringify(C.odds('EvsF')), JSON.stringify({ sp: 'EvsF', dec: 2, fav: true }));
  igual(JSON.stringify(C.odds('2/1J')), JSON.stringify({ sp: '2/1J', dec: 3, fav: true }));
  perto(C.odds('100/30').dec, 13 / 3, 1e-12); igual(C.odds('10/3').dec, C.odds('100/30').dec, 'a mesma odd escrita de dois jeitos'); igual(C.odds('11/1').fav, false); igual(C.odds('').dec, null); igual(C.odds('').sp, '');
  igual(JSON.stringify(C.posicao('=3rd')), JSON.stringify({ pos: 3, empate: true, posTxt: '=3rd' }));
  igual(JSON.stringify(C.posicao('1st')), JSON.stringify({ pos: 1, empate: false, posTxt: '1st' }));
  igual(C.posicao('NR').pos, null); igual(C.posicao(null).posTxt, null);
  igual(C.going('N'), 0); igual(C.going('+10'), 10); igual(C.going(-20), -20); igual(C.going('-40'), -40); igual(C.going(''), null);
  igual(C.dataCurta('20May25'), '2025-05-20'); igual(C.dataCurta('2Oct24'), '2024-10-02'); igual(C.dataCurta('xx'), null);
});
teste('normalizador: linhas reais dos dois blocos (corrida, trial solo, NR, sem tempo)', function () {
  var corrida = C.deForm({ bndPos: '2123', by: '11&frac12', calcRTimes: '30.68', closeUpCmnt: 'Rls,Ld1-1/2,Crd3/4&4', distanceTitle: '480m', goingType: '-40', gradeCde: 'A10', oddsDesc: '18/1',
    otherDTxt: 'Oreillys Ralph', otherDogId: 600313, outcomeDesc: '5th', rOutcomeId: '5', raceId: 2235861, raceTime: '2026-11-21 11:01', raceTitle: null, sectionalTime: '4.65',
    shortTracName: 'Monmr', trackId: '4', trap: '2', trialFlag: 'NT', typeCde: 'F', weight: '27.6', winnersTimeS: '30.16' });
  igual(Object.keys(corrida).join(), CAMPOS_RUN.join(), 'campos do Run (contrato, seção 2)');
  igual(corrida.chave, '2026-11-21 11:01|4'); igual(corrida.raceId, '2235861'); igual(corrida.estado, 'correu'); igual(corrida.pos, 5); igual(corrida.calc, 30.68);
  igual(corrida.going, -40); igual(corrida.corpos, 11.5); igual(corrida.byTxt, '11½'); igual(corrida.spDec, 19); igual(corrida.trial, false); igual(corrida.dist, 480);
  igual(corrida.obs, 'Rls,Ld1-1/2,Crd3/4&4'); igual(corrida.fonte, 'form'); igual(corrida.inicio, Date.UTC(2026, 10, 21, 11, 1));
  var solo = C.deDog({ rInstId: '2233075', raceTime: '2026-11-04 00:00', distMetre: '264', rTypeFlag: 'F', trialFlag: 'T1', trapNum: '4', secTimeS: '', bndPos: '', rOutcomeDesc: '', rOutcomeId: '',
    rpDistDesc: '', otherDTxt: 'Solo', trackShortName: 'Monmr', trackId: '4', winnersTimeS: '16.54', goingType: -5, oddsDesc: '', rGradeCde: '', calcRTimeS: '16.49', closeUpCmnt: 'Mid-Rls',
    dWeightKgs: '32.2', raceTitle: 'Reserves', by: '', otherDogId: '' });
  igual(solo.estado, 'solo'); igual(solo.raceId, null, 'em trial o id é da sessão: null'); igual(solo.trial, true); igual(solo.grade, 'T'); igual(solo.calc, 16.49); igual(solo.pos, null);
  igual(solo.going, -5); igual(solo.outro, 'Solo'); igual(solo.sp, ''); igual(solo.spDec, null); igual(solo.split, null); igual(solo.hora, '00:00');
  var nr = C.deForm({ bndPos: '', by: null, calcRTimes: '0.00', closeUpCmnt: 'Lame', distanceTitle: '480m', goingType: '+40', gradeCde: 'A10', oddsDesc: '', otherDTxt: null, outcomeDesc: 'NR',
    rOutcomeId: '18', raceId: 2229274, raceTime: '2026-10-15 21:23', sectionalTime: '', shortTracName: 'Monmr', trackId: '4', trap: '5', trialFlag: 'NT', typeCde: 'F', weight: '0.0', winnersTimeS: '28.81' });
  igual(nr.estado, 'nr'); igual(nr.calc, null); igual(nr.peso, null); igual(nr.pos, null); igual(nr.posTxt, 'NR'); igual(nr.going, 40);
  igual(nr.inicio, Date.UTC(2026, 9, 15, 20, 23), '21:23 no horário de verão = 20:23 UTC');
  var queda = C.deDog({ rInstId: '2000001', raceTime: '2025-05-05 14:00', distMetre: '480', trialFlag: 'NT', trapNum: '3', rOutcomeDesc: '6th', rpDistDesc: 'dist', otherDTxt: 'Outro', trackShortName: 'Monmr',
    trackId: '4', winnersTimeS: '29.50', goingType: 'N', oddsDesc: '5/2C', rGradeCde: 'A5', calcRTimeS: '0.00', closeUpCmnt: 'Blk&Fell1', dWeightKgs: '30.1' });
  igual(queda.estado, 'semtempo'); igual(queda.calc, null); igual(queda.pos, 6); igual(queda.corpos, null); igual(queda.byTxt, 'dist'); igual(queda.fav, true); igual(queda.going, 0);
  igual(C.deForm({ raceTime: 'ontem', trackId: '4' }), null, 'linha sem data válida é descartada');
});
teste('dados.json: formato do contrato e invariantes', function () {
  igual(Object.keys(cru).join(), 'geradoEm,caes,encontros'); igual(cru.geradoEm, null);
  var ESTADOS = { correu: 1, solo: 1, nr: 1, semtempo: 1 }, nRuns = 0, completos = 0;
  Object.keys(cru.caes).forEach(function (id) {
    var c = cru.caes[id], chaves = {}, datas = {};
    igual(Object.keys(c).join(), 'id,nome,nascimento,sexo,completo,runs'); igual(c.id, id);
    verdade(c.nascimento === null || /^\d{4}-\d{2}-\d{2}$/.test(c.nascimento)); verdade(c.sexo === null || c.sexo === 'D' || c.sexo === 'B'); igual(typeof c.completo, 'boolean');
    if (c.completo) completos++;
    c.runs.forEach(function (r, i) {
      nRuns++;
      igual(Object.keys(r).join(), CAMPOS_RUN.join(), 'campos do run ' + id + ' ' + r.chave);
      igual(r.chave, r.data + ' ' + r.hora + '|' + r.pistaId); verdade(!chaves[r.chave], 'chave repetida'); chaves[r.chave] = true;
      verdade(!datas[r.data], 'dois runs do mesmo cão na mesma data: ' + id + ' ' + r.data); datas[r.data] = true;
      igual(r.inicio, C.ukParaUtc(r.data, r.hora)); verdade(ESTADOS[r.estado] === 1, 'estado ' + r.estado);
      if (i > 0) verdade(c.runs[i - 1].inicio > r.inicio, 'runs fora de ordem (mais recente primeiro)');
      verdade(r.calc === null || (typeof r.calc === 'number' && r.calc > 10 && r.calc < 60), 'calc fora da faixa: ' + r.calc);
      verdade(typeof r.dist === 'number' && r.dist >= 200 && r.dist <= 1100); verdade(typeof r.going === 'number'); verdade(r.trap >= 1 && r.trap <= 6);
      igual(typeof r.pistaId, 'string'); igual(typeof r.trial, 'boolean'); igual(typeof r.empate, 'boolean'); igual(typeof r.fav, 'boolean');
      verdade(r.obs === null || (typeof r.obs === 'string' && r.obs !== ''), 'obs é texto ou null'); igual(typeof r.sp, 'string'); igual(typeof r.curvas, 'string');
      verdade(r.fonte === 'dog' || r.fonte === 'form'); verdade(r.tipo === 'F' || r.tipo === 'H');
      if (r.trial) { igual(r.raceId, null); igual(r.hora, '00:00'); igual(r.spDec, null); verdade(/^T\d?$/.test(r.grade), 'grade de trial: ' + r.grade); }
      else { verdade(typeof r.raceId === 'string' && /^\d+$/.test(r.raceId)); verdade(r.hora !== '00:00'); }
      if (r.estado === 'correu') verdade(r.calc !== null && r.pos !== null);
      if (r.estado === 'semtempo') verdade(r.calc === null && r.pos !== null);
      if (r.estado === 'nr') verdade(r.calc === null && r.pos === null && !r.trial);
      if (r.estado === 'solo') verdade(r.trial && r.pos === null);
      verdade((r.sp === '') === (r.spDec === null), 'sp sem decimal ou vice-versa');
      if (r.pos === 1 && r.estado === 'correu' && r.tempoVenc !== null) perto(r.calc, r.tempoVenc + r.going / 100, 0.0051, 'vencedor: calc = tempo do vencedor + going');
      if (!c.completo) igual(r.fonte, 'form');
    });
  });
  var nPart = 0;
  cru.encontros.forEach(function (e, i) {
    igual(Object.keys(e).join(), 'raceId,data,inicio,pistaId,dist,grade,participantes'); verdade(e.participantes.length >= 2);
    if (i > 0) verdade(cru.encontros[i - 1].inicio <= e.inicio, 'encontros fora de ordem');
    var traps = {}, caes = {};
    e.participantes.forEach(function (p) {
      nPart++;
      igual(Object.keys(p).join(), 'dogId,trap,pos,empate,calc,spDec');
      var r = cru.caes[p.dogId].runs.filter(function (x) { return x.raceId === e.raceId; });
      igual(r.length, 1, 'run do participante'); r = r[0];
      igual(r.trial, false); igual(r.data, e.data); igual(r.inicio, e.inicio); igual(r.pistaId, e.pistaId); igual(r.dist, e.dist); igual(r.grade, e.grade);
      igual(r.trap, p.trap); igual(r.pos, p.pos); igual(r.empate, p.empate); igual(r.calc, p.calc); igual(r.spDec, p.spDec);
      verdade(r.estado === 'correu' || r.estado === 'semtempo'); verdade(!traps[p.trap] && !caes[p.dogId]); traps[p.trap] = caes[p.dogId] = true;
    });
  });
  // todo raceId de corrida compartilhado por 2+ cães que correram tem de estar nos encontros
  var porId = {};
  Object.keys(cru.caes).forEach(function (id) { cru.caes[id].runs.forEach(function (r) { if (!r.trial && (r.estado === 'correu' || r.estado === 'semtempo')) porId[r.raceId] = (porId[r.raceId] || 0) + 1; }); });
  igual(Object.keys(porId).filter(function (k) { return porId[k] >= 2; }).length, cru.encontros.length, 'encontros = raceIds compartilhados');
  return Object.keys(cru.caes).length + ' cães (' + completos + ' completos), ' + nRuns + ' runs, ' + cru.encontros.length + ' encontros, ' + nPart + ' participações, ' + paresEsperados(dados) + ' pares';
});
teste('dados.json é reproduzível: reconstruir das capturas dá exatamente o mesmo arquivo', function () {
  if (!fs.existsSync(CAP)) return 'PULADO: capturas não encontradas em ' + CAP;
  mesmoTexto(C.serializar(C.construir(CAP).dados), fs.readFileSync(ARQ_DADOS, 'utf8'), 'dados.json difere da reconstrução');
  mesmoTexto(C.serializar(C.construir(CAP).dados), C.serializar(C.construir(CAP).dados));
});
teste('runs conferem com a base montada à parte pelos analistas (analise/calibracao/runs.json)', function () {
  var arq = path.resolve(AQUI, '..', '..', 'analise', 'calibracao', 'runs.json'), outra;
  if (!fs.existsSync(arq)) return 'PULADO: ' + arq + ' não existe';
  try { outra = JSON.parse(fs.readFileSync(arq, 'utf8')); } catch (e) { return 'PULADO: runs.json ilegível'; }
  if (!outra || !Array.isArray(outra.runs) || !outra.runs.length || outra.runs[0].race_time === undefined || outra.runs[0].calc === undefined) return 'PULADO: formato de runs.json mudou';
  var meus = {}, n = 0;
  Object.keys(cru.caes).forEach(function (id) { cru.caes[id].runs.forEach(function (r) { meus[id + '|' + r.data + ' ' + r.hora + '|' + r.pistaId] = r; }); });
  igual(outra.runs.length, Object.keys(meus).length, 'nº de runs deduplicados');
  outra.runs.forEach(function (x) {
    var k = x.dog_id + '|' + x.race_time + '|' + x.track_id, r = meus[k];
    verdade(!!r, 'run ausente em dados.json: ' + k);
    igual(r.calc, x.calc, 'calc ' + k); igual(r.pos, x.pos, 'pos ' + k); igual(r.dist, x.dist, 'dist ' + k); igual(r.trap, x.trap, 'trap ' + k);
    igual(r.going, x.going, 'going ' + k); igual(r.trial, x.trial, 'trial ' + k); igual(r.split, x.split, 'split ' + k); igual(r.tempoVenc, x.win_time, 'tempoVenc ' + k);
    igual(r.peso, x.weight, 'peso ' + k); igual(r.empate, x.dead_heat, 'empate ' + k);
    if (x.sp_dec === null) igual(r.spDec, null, 'spDec ' + k); else perto(r.spDec, x.sp_dec + 1, 1e-3, 'spDec ' + k);       // lá: odds fracionárias (lucro por unidade)
    igual(cru.caes[x.dog_id].nascimento, x.dob, 'nascimento'); igual(cru.caes[x.dog_id].sexo, x.sex, 'sexo'); igual(cru.caes[x.dog_id].completo, x.full_history, 'completo');
    n++;
  });
  return n + ' runs idênticos em calc, posição, distância, trap, going, trial, seccional, tempo do vencedor, peso, empate e SP';
});
teste('runs iguais aos do normalizador do projeto (G.motor.normalizar + mesclar), campo a campo', function () {
  var G = motorDoProjeto();
  if (!fs.existsSync(CAP)) return 'PULADO: capturas não encontradas';
  if (!G || !G.motor || typeof G.motor.normalizar !== 'function' || typeof G.motor.mesclar !== 'function' || typeof G.motor.bancoVazio !== 'function') return 'PULADO: G.motor.normalizar/mesclar do projeto indisponíveis';
  var banco = G.motor.bancoVazio();
  try {
    fs.readdirSync(CAP).filter(function (a) { return /\.json$/i.test(a); }).sort().forEach(function (a, i) {
      var o = JSON.parse(fs.readFileSync(path.join(CAP, a), 'utf8'));
      var lote = G.motor.normalizar({ rota: o.rota, params: o.params, corpo: o.corpo, ts: 1000 + i });
      if (lote && !lote.vazio) G.motor.mesclar(banco, lote);
    });
  } catch (e2) { return 'PULADO: o normalizador do projeto falhou (' + e2.message + ')'; }
  var ESSENCIAIS = ['raceId', 'data', 'hora', 'inicio', 'pistaId', 'dist', 'estado', 'trap', 'pos', 'empate', 'going', 'spDec', 'calc', 'trial'];
  var n = 0, outras = {};
  Object.keys(cru.caes).forEach(function (id) {
    var deles = (banco.runs && banco.runs[id]) || {};
    cru.caes[id].runs.forEach(function (r) {
      var x = deles[r.chave];
      verdade(!!x, 'run ' + id + ' ' + r.chave + ' não existe no banco do projeto');
      ESSENCIAIS.forEach(function (k) { igual(r[k], x[k], k + ' de ' + id + ' ' + r.chave); });
      CAMPOS_RUN.forEach(function (k) { if (ESSENCIAIS.indexOf(k) < 0 && r[k] !== x[k]) outras[k] = (outras[k] || 0) + 1; });
      n++;
    });
  });
  var lista = Object.keys(outras).map(function (k) { return k + ' ' + outras[k]; });
  return n + ' runs com os ' + ESSENCIAIS.length + ' campos essenciais idênticos; outros campos diferentes: ' + (lista.length ? lista.join(', ') : 'nenhum');
});
teste('inicio (ms UTC) igual ao G.util.ukParaUtc do projeto em todos os runs', function () {
  var Gp = motorDoProjeto(), u = Gp && Gp.util;
  if (!u || typeof u.ukParaUtc !== 'function') return 'PULADO: G.util.ukParaUtc do projeto indisponível';
  var n = 0;
  dados.ids.forEach(function (id) { dados.caes[id].runs.forEach(function (r) { igual(r.inicio, u.ukParaUtc(r.data, r.hora), 'inicio de ' + id + ' ' + r.chave); n++; }); });
  return n + ' runs conferidos';
});

// =====================================================================================================
console.log('== 3. (a) espião: nada do futuro chega ao candidato');
teste('espião nos dados reais: sem vazamento, entrada no formato combinado, ordem cronológica', function () {
  espiao.reiniciar();
  var res = B.avaliar(espiao, dados, {}), reg = espiao.registro;
  verdade(espiao.limpo(), espiao.veredito());
  igual(reg.chamadas, res.chamadas.chamadas); verdade(reg.chamadas > 0 && reg.runsRecebidas > 0);
  verdade(reg.maiorFolgaMs < 0, 'maior folga deveria ser negativa: ' + reg.maiorFolgaMs);
  verdade(reg.maiorInicioRecebido < reg.maiorInicioDeCorrida);
  // conferência independente: cada chamada recebeu EXATAMENTE as runs anteriores do cão (nem a mais, nem a menos)
  var vistos = {}, anterior = -Infinity;
  reg.porChamada.forEach(function (c) {
    var runs = dados.caes[c.dogId].runs.filter(function (r) { return r.inicio < c.inicio; });
    igual(c.nRuns, runs.length, 'nº de runs entregues para o cão ' + c.dogId + ' em ' + iso(c.inicio));
    igual(c.maisRecente, runs.length ? runs[0].chave : null);
    verdade(c.inicio >= anterior, 'chamadas fora da ordem cronológica'); anterior = c.inicio;
    var k = c.dogId + '|' + c.inicio + '|' + c.pistaId;
    verdade(!vistos[k], 'o mesmo cão × corrida foi pedido duas vezes'); vistos[k] = true;
  });
  // nº de chamadas = alvos de T1 ∪ participantes dos encontros
  var esperado = {};
  dados.ids.forEach(function (id) {
    var runs = dados.caes[id].runs;
    runs.forEach(function (r) {
      if (r.estado === 'correu' && !r.trial && r.calc !== null && runs.filter(function (x) { return x.inicio < r.inicio; }).length >= 2) esperado[id + '|' + r.inicio + '|' + r.pistaId] = true;
    });
  });
  dados.encontros.forEach(function (e) { e.participantes.forEach(function (p) { esperado[p.dogId + '|' + e.inicio + '|' + e.pistaId] = true; }); });
  igual(Object.keys(esperado).sort().join(), Object.keys(vistos).sort().join(), 'conjunto de cão × corrida pedido ao candidato');
  igual(res.t1.todos.alvos, alvosEsperados(dados)); igual(res.t2.paresPossiveis, paresEsperados(dados));
  return reg.chamadas + ' chamadas, ' + reg.runsRecebidas + ' runs entregues; maior inicio recebido ' + iso(reg.maiorInicioRecebido) + ' < maior corrida ' + iso(reg.maiorInicioDeCorrida) +
    '; maior folga run − corrida = ' + (reg.maiorFolgaMs / 3600000).toFixed(1) + ' h';
});
teste('controle negativo: o espião acusa um vazamento plantado e a bancada se recusa a entregá-lo', function () {
  var plano = B.planejar(dados, {});
  var p = plano.alvos.filter(function (x) { return x.cao.completo && x.hist.length >= 3 && x.cao.runs[0].inicio > x.run.inicio; })[0];
  verdade(!!p, 'não achei um alvo com run posterior para plantar o vazamento');
  var cao = p.cao, alvo = p.run, futuro = cao.runs[0];
  verdade(futuro.inicio > alvo.inicio);
  var boa = B.montarEntrada(p);
  espiao.reiniciar(); espiao.prever(boa); verdade(espiao.limpo(), 'entrada correta deveria passar limpa');
  // (1) entrada adulterada à mão: o espião tem de acusar
  espiao.reiniciar();
  espiao.prever({ cao: boa.cao, corrida: boa.corrida, runs: [futuro].concat(boa.runs) });
  igual(espiao.registro.vazamentos, 1); verdade(!espiao.limpo()); verdade(espiao.registro.maiorFolgaMs > 0);
  espiao.reiniciar();
  espiao.prever({ cao: boa.cao, corrida: boa.corrida, runs: [alvo].concat(boa.runs) });
  verdade(espiao.registro.vazamentos === 1 && espiao.registro.alvoNoHistorico === 1, 'o próprio alvo no histórico deveria ser acusado');
  espiao.reiniciar();
  espiao.prever({ cao: boa.cao, corrida: boa.corrida, runs: boa.runs.slice().reverse() });
  verdade(espiao.registro.foraDeOrdem > 0, 'ordem invertida deveria ser acusada');
  igual(Object.keys(boa.corrida).join(), 'raceId,pistaId,dist,data,inicio,trap,grade,tipo', 'campos de entrada.corrida'); igual(boa.corrida.tipo, 'F');
  igual(Object.keys(boa.cao).join(), 'id,nascimento,sexo'); igual(Object.keys(boa).join(), 'cao,runs,corrida');
  function copiaDaCorrida(extra) {
    var o = { raceId: boa.corrida.raceId, pistaId: boa.corrida.pistaId, dist: boa.corrida.dist, data: boa.corrida.data, inicio: boa.corrida.inicio, trap: boa.corrida.trap, grade: boa.corrida.grade, tipo: boa.corrida.tipo };
    Object.keys(extra || {}).forEach(function (k) { o[k] = extra[k]; });
    return o;
  }
  espiao.reiniciar();
  espiao.prever({ cao: boa.cao, corrida: Object.freeze(copiaDaCorrida()), runs: boa.runs });
  verdade(espiao.limpo(), 'cópia fiel da corrida deveria passar limpa (senão o teste abaixo passaria pelo motivo errado)');
  espiao.reiniciar();
  espiao.prever({ cao: boa.cao, corrida: Object.freeze(copiaDaCorrida({ calc: alvo.calc })), runs: boa.runs });
  verdade(espiao.registro.chavesInesperadas === 1 && espiao.registro.naoCongelados === 0, 'campo extra (resultado) em corrida deveria ser acusado');
  espiao.reiniciar();
  espiao.prever({ cao: boa.cao, corrida: copiaDaCorrida(), runs: boa.runs });
  verdade(espiao.registro.chavesInesperadas === 0 && espiao.registro.naoCongelados === 1, 'corrida não congelada deveria ser acusada');
  espiao.reiniciar();
  espiao.prever(B.montarEntrada(plano.pedidos[plano.pedidos.length - 1])); espiao.prever(boa);
  verdade(espiao.registro.voltasNoTempo > 0, 'chamada que volta no tempo deveria ser acusada');
  // (2) trava da própria bancada: histórico com run do futuro não sai
  lanca(function () { B.montarEntrada({ k: 'x', cao: cao, run: alvo, hist: [futuro].concat(p.hist) }); }, 'vazamento bloqueado');
  lanca(function () { B.montarEntrada({ k: 'x', cao: cao, run: alvo, hist: [alvo] }); }, 'vazamento bloqueado');
  espiao.reiniciar();
});
teste('trial sem hora (00:00) no mesmo dia da corrida fica fora do histórico', function () {
  var d = B.prepararDados({ caes: { '7': { id: '7', nome: 'W', nascimento: null, sexo: null, completo: true, runs: [
    R('2026-02-01', '12:00', 30.0, 1, { raceId: 'W1' }), R('2026-02-05', '12:00', 30.1, 2, { raceId: 'W2' }),
    R('2026-02-10', '00:00', 29.9, 1, { trial: true, grade: 'T3' }), R('2026-02-10', '15:00', 30.2, 3, { raceId: 'W4' }), R('2026-02-20', '12:00', 30.0, 1, { raceId: 'W5' })] } }, encontros: [] });
  espiao.reiniciar();
  var res = B.avaliar(espiao, d, {});
  verdade(espiao.limpo(), espiao.veredito());
  igual(JSON.stringify(espiao.registro.porChamada.map(function (c) { return c.nRuns; })), '[2,4]', 'runs entregues em 10/02 (sem o trial do dia) e em 20/02 (com ele)');
  igual(espiao.registro.porChamada[0].maisRecente, '2026-02-05 12:00|9'); igual(espiao.registro.porChamada[1].maisRecente, '2026-02-10 15:00|9');
  igual(res.amostra.trialsDoMesmoDiaExcluidos, 1); igual(res.t1.todos.alvos, 2);
  igual(B.resumoAmostra(dados).trialsDoMesmoDiaExcluidos, 0, 'nos dados reais nenhum cão tem trial e corrida no mesmo dia');
  espiao.reiniciar();
});
teste('--historico N: o candidato recebe no máximo as N runs mais recentes (e nada do futuro)', function () {
  espiao.reiniciar();
  var res = B.avaliar(espiao, dados, { historico: 5 }), reg = espiao.registro, maior = 0;
  verdade(espiao.limpo(), espiao.veredito());
  reg.porChamada.forEach(function (c) {
    var runs = dados.caes[c.dogId].runs.filter(function (r) { return r.inicio < c.inicio; });
    igual(c.nRuns, Math.min(5, runs.length)); igual(c.maisRecente, runs.length ? runs[0].chave : null);
    maior = Math.max(maior, c.nRuns);
  });
  igual(maior, 5); igual(res.t1.todos.alvos, alvosEsperados(dados), 'o conjunto de alvos não muda com --historico'); igual(res.bancada.historicoLimitadoA, 5);
  espiao.reiniciar();
});

// =====================================================================================================
console.log('== 4. (b) oráculo: as métricas estão ligadas ao resultado certo');
teste('oráculo (mu = tempo real, sigma minúsculo): MAE 0, cobertura 100%, acerto 100%, Brier 0', function () {
  var res = B.avaliar(criarOraculo(dados, 1, 0, 1e-6), dados, {}), t = res.t1.todos, b = res.t2.todos;
  igual(t.cobertura, 1); igual(t.previstos, t.alvos); igual(t.mae, 0); igual(t.rmse, 0); igual(t.vies, 0); igual(t.zMedia, 0); igual(t.zDp, 0); igual(t.fracZ1, 1); igual(t.fracZ2, 1);
  igual(res.t1.icMae90[0], 0); igual(res.t1.icMae90[1], 0);
  ['sprint', 'padrão', 'longa'].forEach(function (c) { igual(res.t1.porDistancia[c].mae, 0); verdade(res.t1.porDistancia[c].alvos > 0); });
  igual(res.t1.porFicha.completa.mae, 0); igual(res.t1.porFicha.soCard.mae, 0);
  igual(res.t1.porFicha.completa.alvos + res.t1.porFicha.soCard.alvos, t.alvos);
  igual(res.t1.porDistancia.sprint.alvos + res.t1.porDistancia['padrão'].alvos + res.t1.porDistancia.longa.alvos + res.t1.porDistancia.maratona.alvos, t.alvos);
  igual(res.t1.nucleo.alvos + res.t1.foraDoNucleo.alvos, t.alvos);
  var pc = res.t1.porComparaveis;
  igual(pc.map(function (x) { return x.comparaveis; }).join(), '0-1,2,3-4,5+');
  igual(pc[0].alvos + pc[1].alvos + pc[2].alvos + pc[3].alvos, t.alvos); igual(pc[0].alvos, res.t1.foraDoNucleo.alvos); igual(pc[3].mae, 0);
  igual(b.pares, b.paresPossiveis); igual(b.pares, paresEsperados(dados)); igual(b.cobertura, 1);
  igual(b.candidato.acerto, 1); igual(b.candidato.indecisos, 0); igual(b.candidato.brier, 0); igual(b.candidato.logLoss, 0);
  igual(JSON.stringify(b.candidato.icAcerto90), '[1,1]');
  igual(b.calibracao[5].n, b.pares); igual(b.calibracao[5].acerto, 1); igual(b.calibracao[5].pMedio, 1);
  igual(res.t2.nucleo.candidato.acerto, 1); igual(res.t2.nucleo.cobertura, 1);
  perto(b.referencias.r4.difAcerto, 0.5, 1e-15);
  return t.alvos + ' alvos com MAE ' + t.mae + '; ' + b.pares + ' pares em ' + b.corridas + ' corridas com acerto ' + (100 * b.candidato.acerto) + '%';
});
teste('anti-oráculo (ordem invertida): acerto 0%, Brier 1', function () {
  var b = B.avaliar(criarOraculo(dados, -1, 0, 1e-6), dados, {}).t2.todos;
  igual(b.candidato.acerto, 0); igual(b.candidato.brier, 1); perto(b.candidato.logLoss, -Math.log(B.DEF.epsLog), 1e-9); igual(b.calibracao[5].acerto, 0);
});
teste('oráculo deslocado (mu = real + 0.40, sigma 0.25): viés = real − mu = −0.40, z = −1.6', function () {
  var res = B.avaliar(criarOraculo(dados, 1, 0.4, 0.25), dados, {}), t = res.t1.todos;
  perto(t.mae, 0.4, 1e-9); perto(t.rmse, 0.4, 1e-9); perto(t.vies, -0.4, 1e-9); perto(t.zMedia, -1.6, 1e-9); perto(t.zDp, 0, 1e-9);
  igual(t.fracZ1, 0); igual(t.fracZ2, 1); perto(t.sigmaMedio, 0.25, 1e-12);
  perto(t.logVer, -0.5 * Math.log(2 * Math.PI) - Math.log(0.25) - 0.5 * 1.6 * 1.6, 1e-9);
  igual(res.t2.todos.candidato.acerto, 1, 'deslocar todos os cães por igual não muda a ordem');
  verdade(res.t2.todos.candidato.brier > 0 && res.t2.todos.candidato.brier < 0.25);
});

// =====================================================================================================
console.log('== 5. (c) candidato constante');
teste('constante (mu = 30, sigma = 0.3 para todos): acerto 50%, Brier 0.25, log-loss ln 2', function () {
  var res = B.avaliar(constante, dados, {}), b = res.t2.todos;
  igual(b.pares, b.paresPossiveis); igual(b.candidato.acerto, 0.5); igual(b.candidato.indecisos, b.pares); igual(b.candidato.brier, 0.25); perto(b.candidato.logLoss, Math.LN2, 1e-12);
  igual(b.calibracao[0].n, b.pares); igual(b.calibracao[0].acerto, 0.5); igual(b.calibracao[0].pMedio, 0.5);
  igual(JSON.stringify(b.candidato.icAcerto90), '[0.5,0.5]'); igual(res.t1.todos.cobertura, 1);
  perto(b.referencias.r4.difAcerto, 0, 1e-15); igual(b.referencias.r4.brier, 0.25);
  return b.pares + ' pares, todos indecisos (p = 0.5): acerto ' + (100 * b.candidato.acerto) + '%, Brier ' + b.candidato.brier;
});

// =====================================================================================================
console.log('== 6. contas feitas à mão num conjunto sintético (3 cães, 3 encontros)');
teste('T1 do candidato_base no sintético', function () {
  var res = B.avaliar(base, B.prepararDados(criarMini()), {}), t = res.t1.todos;
  var erros = [0, -0.2, -0.05, 0, -0.55, -0.35], s = 0.3, n = erros.length, sa = 0, sq = 0, se = 0, sz = 0, sl = 0, n1 = 0, n2 = 0;
  erros.forEach(function (e) { var z = e / s; sa += Math.abs(e); sq += e * e; se += e; sz += z; sl += -0.5 * Math.log(2 * Math.PI) - Math.log(s) - 0.5 * z * z; if (Math.abs(z) <= 1) n1++; if (Math.abs(z) <= 2) n2++; });
  var zm = sz / n, dq = 0;
  erros.forEach(function (e) { dq += (e / s - zm) * (e / s - zm); });
  igual(t.alvos, 6); igual(t.previstos, 6); igual(t.cobertura, 1);
  perto(t.mae, sa / n, 1e-12); perto(t.mae, 1.15 / 6, 1e-12); perto(t.rmse, Math.sqrt(sq / n), 1e-12); perto(t.vies, se / n, 1e-12); perto(t.vies, -1.15 / 6, 1e-12);
  perto(t.zMedia, zm, 1e-12); perto(t.zDp, Math.sqrt(dq / (n - 1)), 1e-12); igual(t.fracZ1, n1 / n); igual(t.fracZ1, 4 / 6); igual(t.fracZ2, 1); perto(t.logVer, sl / n, 1e-12); perto(t.sigmaMedio, 0.3, 1e-15);
  igual(res.t1.porFicha.completa.alvos, 3); igual(res.t1.porFicha.soCard.alvos, 3); perto(res.t1.porFicha.completa.mae, 0.25 / 3, 1e-12); perto(res.t1.porFicha.soCard.mae, 0.9 / 3, 1e-12);
  igual(res.t1.caesComPrevisao, 2); perto(res.t1.maeMedioPorCao, (0.25 / 3 + 0.9 / 3) / 2, 1e-12);
  igual(res.t1.porComparaveis[1].alvos, 2); igual(res.t1.porComparaveis[2].alvos, 4); igual(res.t1.porComparaveis[0].alvos, 0); perto(res.t1.porComparaveis[1].mae, 0, 1e-12);
  igual(res.t1.porDistancia['padrão'].alvos, 6); igual(res.t1.porDistancia.sprint.alvos, 0); igual(res.t1.porDistancia.sprint.mae, null);
  igual(res.chamadas.chamadas, 7, '6 alvos + Z no encontro E2'); igual(res.chamadas.nulos, 1); igual(res.chamadas.previsoes, 6);
});
teste('T2 do candidato_base no sintético: p, acerto, Brier, log-loss, referências, calibração, pares pulados', function () {
  var res = B.avaliar(base, B.prepararDados(criarMini()), {}), t2 = res.t2, b = t2.todos;
  var p = phiSimpson(0.3 / Math.sqrt(0.18));
  perto(p, 0.7602499389, 1e-9);
  igual(t2.paresPossiveis, 4); igual(JSON.stringify(t2.paresPulados), JSON.stringify({ empate: 1, semPosicao: 2, semRun: 0 })); igual(t2.corridasComPar, 2);
  igual(b.pares, 2); igual(b.corridas, 2); igual(b.cobertura, 0.5);
  igual(b.candidato.acerto, 0.5); igual(b.candidato.indecisos, 0);
  perto(b.candidato.brier, ((p - 1) * (p - 1) + p * p) / 2, 1e-12); perto(b.candidato.logLoss, (-Math.log(p) - Math.log(1 - p)) / 2, 1e-12);
  igual(b.referencias.r1.acerto, 0.5); igual(b.referencias.r1.decididos, 2); igual(b.referencias.r2.acerto, 0.5); igual(b.referencias.r3.acerto, 1); igual(b.referencias.r3.acertoDecididos, 1);
  perto(b.referencias.r3.brier, (0.4 * 0.4 + (2.5 / 5.5) * (2.5 / 5.5)) / 2, 1e-12);
  perto(b.referencias.r1.difAcerto, 0, 1e-15); perto(b.referencias.r3.difAcerto, -0.5, 1e-15); perto(b.referencias.r4.difAcerto, 0, 1e-15);
  igual(JSON.stringify(b.calibracao.map(function (x) { return x.n; })), '[0,0,0,0,2,0]'); igual(b.calibracao[4].acerto, 0.5); perto(b.calibracao[4].pMedio, p, 1e-12); igual(b.calibracao[0].acerto, null);
  igual(t2.nucleo.paresPossiveis, 2); igual(t2.nucleo.pares, 2); igual(t2.nucleo.cobertura, 1); igual(t2.nucleo.candidato.acerto, 0.5);
  igual(b.caes, 2); igual(b.duplasDistintas, 1); igual(b.maiorRepeticaoDeDupla, 2); igual(b.maiorParticipacao, 1);
  igual(JSON.stringify(b.porTipoDePar.misto), JSON.stringify({ pares: 2, acerto: 0.5, brier: b.candidato.brier })); igual(b.porTipoDePar.ambosSoCard.pares, 0); igual(b.porTipoDePar.ambosFichaCompleta.acerto, null);
  igual(JSON.stringify(b.candidato.icAcertoPorCao90), '[0.5,0.5]', 'uma única dupla: qualquer reamostra de cães dá o mesmo acerto');
  verdade(b.candidato.icAcerto90[0] >= 0 && b.candidato.icAcerto90[1] <= 1 && b.candidato.icAcerto90[0] <= 0.5 && b.candidato.icAcerto90[1] >= 0.5);
});
teste('candidato de respostas fixas no sintético: sigmas diferentes, pares indecisos (meio acerto), fora do núcleo', function () {
  var res = B.avaliar(fixo, B.prepararDados(criarMini()), {}), b = res.t2.todos, t = res.t1.todos;
  var pXY = phiSimpson(0.3 / Math.sqrt(0.2 * 0.2 + 0.4 * 0.4)), pXZ = phiSimpson(0.3 / Math.sqrt(0.2 * 0.2 + 0.1 * 0.1));
  igual(b.pares, 4); igual(b.cobertura, 1); igual(b.candidato.indecisos, 2);
  igual(b.candidato.acerto, 0.5, '(0.5 + 0 + 1 + 0.5) / 4');
  perto(b.candidato.brier, (0.25 + pXY * pXY + (1 - pXZ) * (1 - pXZ) + 0.25) / 4, 1e-12);
  perto(b.candidato.logLoss, (Math.LN2 - Math.log(1 - pXY) - Math.log(pXZ) + Math.LN2) / 4, 1e-12);
  igual(JSON.stringify(b.calibracao.map(function (x) { return x.n; })), '[2,0,0,0,1,1]');
  igual(b.calibracao[0].acerto, 0.5); igual(b.calibracao[0].pMedio, 0.5); igual(b.calibracao[4].acerto, 0); perto(b.calibracao[4].pMedio, pXY, 1e-12); igual(b.calibracao[5].acerto, 1); perto(b.calibracao[5].pMedio, pXZ, 1e-12);
  igual(b.referencias.r1.acerto, 0.75); igual(b.referencias.r1.decididos, 4); igual(b.referencias.r2.acerto, 0.75); igual(b.referencias.r3.acerto, 1);
  perto(b.referencias.r1.difAcerto, -0.25, 1e-15);
  igual(res.t2.nucleo.pares, 2, 'Z só tinha 1 comparável: os pares com Z ficam fora do núcleo'); igual(res.t2.nucleo.paresPossiveis, 2);
  igual(b.caes, 3); igual(b.duplasDistintas, 3); igual(b.maiorRepeticaoDeDupla, 2); igual(b.maiorParticipacao, 0.75);
  igual(b.porTipoDePar.misto.pares, 3); igual(b.porTipoDePar.misto.acerto, 0.5); igual(b.porTipoDePar.ambosSoCard.pares, 1); igual(b.porTipoDePar.ambosSoCard.acerto, 0.5); igual(b.porTipoDePar.ambosFichaCompleta.pares, 0);
  verdade(b.candidato.icAcertoPorCao90[0] >= 0 && b.candidato.icAcertoPorCao90[1] <= 1);
  // T1: 6 alvos, 4 previstos (X e Y em E1 e E2)
  var e = [0.10, 0.40, -0.10, -0.45], sg = [0.3, 0.3, 0.2, 0.4], sl = 0, i;
  for (i = 0; i < 4; i++) sl += -0.5 * Math.log(2 * Math.PI) - Math.log(sg[i]) - 0.5 * (e[i] / sg[i]) * (e[i] / sg[i]);
  igual(t.alvos, 6); igual(t.previstos, 4); perto(t.cobertura, 4 / 6, 1e-15); perto(t.mae, 1.05 / 4, 1e-12); perto(t.vies, -0.05 / 4, 1e-12);
  perto(t.zMedia, (0.1 / 0.3 + 0.4 / 0.3 - 0.5 - 1.125) / 4, 1e-12); igual(t.fracZ1, 0.5); igual(t.fracZ2, 1); perto(t.logVer, sl / 4, 1e-12); perto(t.sigmaMedio, 0.3, 1e-12);
});
teste('referência sem dado fica indecisa (meio acerto) e é contada à parte', function () {
  var m = criarMini();
  m.encontros[0].participantes[1].spDec = null; m.caes['2'].runs[2].spDec = null;          // E1: Y sem SP (no run e na cópia do encontro) -> r3 indeciso nesse par
  igual(m.caes['2'].runs[2].raceId, 'E1');
  m.caes['2'].runs[0].pistaId = '8'; m.caes['2'].runs[0].chave = '2026-01-02 12:00|8';     // Y perde uma comparável antes de E1
  var b = B.avaliar(fixo, B.prepararDados(m), {}).t2.todos;
  igual(b.referencias.r3.decididos, 3); igual(b.referencias.r3.acerto, (0.5 + 3) / 4); igual(b.referencias.r3.acertoDecididos, 1);
  igual(b.referencias.r1.decididos, 4, 'Y ainda tem 1 comparável antes de E1');
  m.caes['2'].runs[1].dist = 500;                           // agora Y não tem nenhuma comparável (±5 m) antes de E1
  b = B.avaliar(fixo, B.prepararDados(m), {}).t2.todos;
  igual(b.referencias.r1.decididos, 3); igual(b.referencias.r2.decididos, 3);
});

// =====================================================================================================
console.log('== 7. robustez a candidatos defeituosos');
teste('saídas inválidas e exceções são contadas e tratadas como "sem previsão"', function () {
  var i = 0, esperadas = { inv: 0, err: 0 };
  var ruim = { nome: 'ruim', prever: function (e) {
    var k = i++ % 10;
    if (k === 6) { esperadas.err++; throw new Error('quebrei de propósito'); }
    if (k === 8) return null;
    if (k === 9) return base.prever(e);
    esperadas.inv++;
    return [{ mu: NaN, sigma: 0.3 }, { mu: 30, sigma: 0 }, { mu: 30, sigma: -1 }, 'trinta', undefined, { mu: '30', sigma: 0.3 }, null, { mu: 30, sigma: Infinity }][k];
  } };
  var res = B.avaliar(ruim, dados, {}), ch = res.chamadas;
  igual(ch.chamadas, i); igual(ch.invalidas, esperadas.inv); igual(ch.erros, esperadas.err); igual(ch.chamadas, ch.previsoes + ch.nulos + ch.invalidas + ch.erros);
  igual(ch.exemplosDeErro.length, 6, 'até 3 exemplos de cada tipo');
  verdade(ch.exemplosDeErro.join(' ').indexOf('quebrei de propósito') >= 0 && ch.exemplosDeErro.join(' ').indexOf('saída inválida') >= 0);
  verdade(res.t1.todos.previstos <= Math.ceil(i / 10) && res.t1.todos.cobertura < 0.11, 'só 1 em cada 10 chamadas podia virar previsão');
  verdade(isFinite(res.t1.todos.mae));
  lanca(function () { B.avaliar({ nome: 'sem prever' }, dados, {}); }, 'candidato inválido');
  return ch.chamadas + ' chamadas: ' + ch.previsoes + ' previsões, ' + ch.nulos + ' null, ' + ch.invalidas + ' inválidas, ' + ch.erros + ' exceções';
});
teste('um candidato não consegue alterar os dados (objetos congelados, cópias por chamada)', function () {
  var antes = JSON.stringify(dados), ref = JSON.stringify(B.avaliar(base, dados, {}).t1), tentativas = 0, bloqueadas = 0;
  function tentar(fn) { tentativas++; try { fn(); } catch (e) { bloqueadas++; } }
  var vandalo = { nome: 'vandalo', prever: function (e) {
    var s = base.prever(e);
    if (e.runs.length) { tentar(function () { e.runs[0].calc = 1; }); tentar(function () { delete e.runs[0].inicio; }); tentar(function () { e.runs[0].novo = 1; }); }
    tentar(function () { e.corrida.inicio = 0; }); tentar(function () { e.cao.id = 'zzz'; });
    e.runs.length = 0; e.runs.push({ inicio: 9e15, calc: 1 });          // a lista é uma cópia só desta chamada: pode estragar à vontade
    return s;
  } };
  var rv = B.avaliar(vandalo, dados, {});
  igual(bloqueadas, tentativas, 'todas as tentativas de alterar objetos compartilhados deveriam falhar');
  igual(JSON.stringify(dados), antes, 'dados alterados pelo candidato');
  igual(JSON.stringify(rv.t1), ref); igual(JSON.stringify(B.avaliar(base, dados, {}).t1), ref);
  return bloqueadas + ' tentativas de alteração bloqueadas';
});
teste('avaliar() aceita o JSON cru de dados.json e rejeita dados quebrados', function () {
  igual(JSON.stringify(B.avaliar(base, cru, {}).t1.todos), JSON.stringify(B.avaliar(base, dados, {}).t1.todos));
  lanca(function () { B.prepararDados({}); }, 'dados inválidos');
  lanca(function () { B.prepararDados({ caes: { '1': { runs: [{ chave: 'a' }] } } }); }, 'dados inválidos');
  lanca(function () { B.prepararDados({ caes: { '1': { runs: [R('2026-01-01', '12:00', 30, 1), R('2026-01-01', '12:00', 30, 1)] } } }); }, 'chave repetida');
});

// =====================================================================================================
console.log('== 8. (d) determinismo');
var jsonApi = null;
teste('duas avaliações idênticas pela API dão o mesmo JSON (inclusive bootstrap e dobras)', function () {
  var a = JSON.stringify(B.avaliar(base, dados, { dobras: 4, arquivo: 'candidato_base.js' }));
  var b = JSON.stringify(B.avaliar(base, B.carregarDados(ARQ_DADOS), { dobras: 4, arquivo: '/outro/lugar/candidato_base.js' }));
  mesmoTexto(a, b); jsonApi = a;
  verdade(a.indexOf('NaN') < 0 && a.indexOf('Infinity') < 0);
  return a.length + ' caracteres idênticos';
});
teste('duas execuções pela linha de comando dão a mesma saída (JSON e texto) e batem com a API', function () {
  var args = [path.join(AQUI, 'candidato_base.js'), '--json', '--dobras', '4'];
  var r1 = rodar(args), r2 = rodar(args);
  igual(r1.status, 0, 'código de saída: ' + r1.stderr); mesmoTexto(r1.stdout, r2.stdout);
  mesmoTexto(JSON.stringify(JSON.parse(r1.stdout)), jsonApi, 'CLI × API');
  var t1 = rodar(['candidato_base.js', '--dobras', '4']), t2 = rodar(['candidato_base.js', '--dobras', '4']);
  igual(t1.status, 0); mesmoTexto(t1.stdout, t2.stdout);
  ['BANCADA DE TEMPO', 'AMOSTRA', 'T1 — TEMPO', 'T2 — DUELOS', 'calibração', 'DOBRAS'].forEach(function (s) { verdade(t1.stdout.indexOf(s) >= 0, 'faltou "' + s + '" na saída de texto'); });
  return 'JSON: ' + r1.stdout.length + ' caracteres; texto: ' + t1.stdout.split('\n').length + ' linhas';
});
teste('mudar a semente só mexe nos intervalos de confiança', function () {
  var a = B.avaliar(base, dados, {}), b = B.avaliar(base, dados, { semente: 7 });
  igual(JSON.stringify(a.t1.todos), JSON.stringify(b.t1.todos)); igual(a.t2.todos.candidato.acerto, b.t2.todos.candidato.acerto); igual(a.t2.todos.candidato.brier, b.t2.todos.candidato.brier);
  verdade(JSON.stringify(a.t2.todos.candidato.icAcerto90) !== JSON.stringify(b.t2.todos.candidato.icAcerto90));
  var ic = a.t2.todos.candidato.icAcerto90, ac = a.t2.todos.candidato.acerto;
  verdade(ic[0] < ac && ac < ic[1], 'IC90 deveria conter o acerto observado');
  verdade(a.t1.icMae90[0] < a.t1.todos.mae && a.t1.todos.mae < a.t1.icMae90[1]);
});

// =====================================================================================================
console.log('== 9. dobras, comparação pareada e linha de comando');
teste('--dobras K: os grupos repartem os cães e os alvos; pares contam em 1 ou 2 grupos', function () {
  var K = 5, res = B.avaliar(base, dados, { dobras: K }), d = res.dobras, sc = 0, sa = 0, sp = 0, spp = 0, scc = 0;
  igual(d.k, K); igual(d.grupos.length, K);
  d.grupos.forEach(function (g) { sc += g.caes; scc += g.caesFichaCompleta; sa += g.t1.alvos; sp += g.t1.previstos; spp += g.t2.paresPossiveis; });
  igual(sc, dados.ids.length); igual(scc, res.amostra.caesFichaCompleta); igual(sa, res.t1.todos.alvos); igual(sp, res.t1.todos.previstos);
  var mesmo = 0, dif = 0;
  dados.encontros.forEach(function (e) {
    var P = e.participantes, i, j;
    for (i = 0; i < P.length; i++) for (j = i + 1; j < P.length; j++) {
      if (P[i].pos === null || P[j].pos === null || P[i].pos === P[j].pos) continue;
      if (B.grupoDoCao(P[i].dogId, K) === B.grupoDoCao(P[j].dogId, K)) mesmo++; else dif++;
    }
  });
  igual(spp, mesmo + 2 * dif);
  var maeG = 0;
  d.grupos.forEach(function (g) { maeG += g.t1.mae * g.t1.previstos; });
  perto(maeG / res.t1.todos.previstos, res.t1.todos.mae, 1e-12, 'MAE global = média ponderada dos grupos');
  verdade(d.dispersao.mae.min <= res.t1.todos.mae && res.t1.todos.mae <= d.dispersao.mae.max);
  igual(JSON.stringify(B.avaliar(base, dados, { dobras: K }).dobras), JSON.stringify(d));
  igual(B.avaliar(base, dados, {}).dobras, null);
  return 'MAE por grupo: ' + d.grupos.map(function (g) { return g.t1.mae.toFixed(3); }).join(' | ') + ' ; acerto por grupo: ' + d.grupos.map(function (g) { return (100 * g.t2.acerto).toFixed(0) + '%'; }).join(' | ');
});
teste('--comparar: candidato contra si mesmo dá diferença zero; contra outro, diferença coerente com as métricas', function () {
  var c0 = B.avaliar(base, dados, { comparar: base }).comparacao;
  igual(c0.t1.difMae, 0); igual(JSON.stringify(c0.t1.icDifMae90), '[0,0]'); igual(c0.t2.difAcerto, 0); igual(c0.t2.difBrier, 0); igual(c0.t2.mesmoFavorito, 1);
  var solo = B.avaliar(base, dados, {});
  igual(c0.t1.alvosEmComum, solo.t1.todos.previstos); igual(c0.t2.paresEmComum, solo.t2.todos.pares);
  var ultima = { nome: 'ultima', prever: function (e) {
    var c = B.comparaveis(e.runs, e.corrida.pistaId, e.corrida.dist);
    return c.length >= 2 ? { mu: c[0].calc, sigma: 0.35 } : null;
  } };
  var c1 = B.avaliar(base, dados, { comparar: ultima }).comparacao, su = B.avaliar(ultima, dados, {});
  igual(c1.outro, 'ultima'); igual(c1.t1.alvosEmComum, solo.t1.todos.previstos);
  perto(c1.t1.a.mae, solo.t1.todos.mae, 1e-12); perto(c1.t1.b.mae, su.t1.todos.mae, 1e-12); perto(c1.t1.difMae, solo.t1.todos.mae - su.t1.todos.mae, 1e-12);
  perto(c1.t1.difLogVer, solo.t1.todos.logVer - su.t1.todos.logVer, 1e-12);
  perto(c1.t2.a.acerto, solo.t2.todos.candidato.acerto, 1e-12); perto(c1.t2.b.acerto, su.t2.todos.candidato.acerto, 1e-12);
  perto(c1.t2.b.acerto, solo.t2.todos.referencias.r2.acerto, 1e-12, '"última comparável" como candidato = referência r2 da bancada');
  perto(c1.t2.difBrier, solo.t2.todos.candidato.brier - su.t2.todos.candidato.brier, 1e-12);
  verdade(c1.t1.icDifMae90[0] <= c1.t1.difMae && c1.t1.difMae <= c1.t1.icDifMae90[1]);
  igual(JSON.stringify(c0.t2.icDifAcertoPorCao90), '[0,0]'); verdade(c1.t2.icDifBrierPorCao90[0] <= c1.t2.icDifBrierPorCao90[1]);
  return 'base − última: MAE ' + c1.t1.difMae.toFixed(3) + ' s, IC90 [' + c1.t1.icDifMae90[0].toFixed(3) + '; ' + c1.t1.icDifMae90[1].toFixed(3) + ']';
});
teste('referências da bancada conferidas com candidatos equivalentes (r1 = "melhor das 5", r2 = "última")', function () {
  var solo = B.avaliar(base, dados, {}).t2.nucleo;
  var melhor5 = { nome: 'melhor5', prever: function (e) {
    var c = B.comparaveis(e.runs, e.corrida.pistaId, e.corrida.dist).slice(0, 5);
    return c.length >= 2 ? { mu: Math.min.apply(null, c.map(function (r) { return r.calc; })), sigma: 0.3 } : null;
  } };
  var m = B.avaliar(melhor5, dados, {}).t2.nucleo;
  igual(m.pares, solo.pares); perto(m.candidato.acerto, solo.referencias.r1.acerto, 1e-12); perto(m.referencias.r1.difAcerto, 0, 1e-12);
  igual(m.candidato.indecisos, m.pares - m.referencias.r1.decididos);
});
teste('linha de comando: uso, erros, espião no stderr, JSON limpo mesmo com candidato falante', function () {
  igual(rodar([]).status, 2); igual(rodar(['--json']).status, 2); igual(rodar(['candidato_base.js', '--dobras', 'x']).status, 2); igual(rodar(['nao_existe.js']).status, 1);
  igual(rodar(['candidato_base.js', 'candidato_espiao.js']).status, 2, 'dois candidatos posicionais');
  var e = rodar(['candidato_espiao.js', '--json']);
  igual(e.status, 0); verdade(e.stderr.indexOf('SEM VAZAMENTO') >= 0, 'veredito do espião no stderr: ' + e.stderr);
  igual(JSON.parse(e.stdout).chamadas.erros, 0);
  var tmp = path.join(AQUI, '.tmp_candidato_falante.js');
  try {
    fs.writeFileSync(tmp, '"use strict";\nvar b = require("./candidato_base.js");\nconsole.log("carregando...");\nmodule.exports = { prever: function (e) { console.log("oi"); return b.prever(e); } };\n');
    var f1 = rodar([tmp, '--json']);
    igual(f1.status, 0, f1.stderr.slice(0, 300));
    var j = JSON.parse(f1.stdout);
    igual(j.candidato.nome, '.tmp_candidato_falante.js', 'sem nome: usa o nome do arquivo'); verdade(f1.stderr.indexOf('oi') >= 0);
    igual(JSON.stringify(j.t1), JSON.stringify(JSON.parse(jsonApi).t1));
  } finally { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); }
  var c = rodar(['candidato_base.js', '--comparar', 'candidato_espiao.js', '--historico', '5', '--reamostras', '200', '--semente', '3']);
  igual(c.status, 0); verdade(c.stdout.indexOf('COMPARAÇÃO PAREADA') >= 0 && c.stdout.indexOf('histórico limitado às 5') >= 0);
  igual(rodar(['candidato_base.js', '--dados']).status, 2, '--dados sem valor é erro de uso'); igual(rodar(['candidato_base.js', '--comparar']).status, 2, '--comparar sem valor é erro de uso');
  igual(rodar(['candidato_base.js', '--comparar', '--json']).status, 2); igual(rodar(['candidato_base.js', '--semente']).status, 2);
  igual(rodar(['candidato_base.js', '--dados', path.join(AQUI, 'nao_existe.json')]).status, 1, 'arquivo de dados inexistente é falha (1), não uso (2)');
});

// =====================================================================================================
console.log('== 10. revisão independente: recontagem por fora, travas e casos de borda');
/** Recalcula TUDO do candidato_base direto do JSON cru, sem usar nada da bancada (nem planejar, nem comparaveis, nem métricas, nem os encontros gravados). */
function recontarBase(json) {
  var ids = Object.keys(json.caes), S = { alvos: 0, prev: 0, abs: 0, quad: 0, err: 0, z1: 0, z2: 0, faixas: { '0-1': 0, '2': 0, '3-4': 0, '5+': 0 }, porCao: {} };
  function antes(runs, alvo) { return runs.filter(function (r) { return r.inicio < alvo.inicio && !(r.hora === '00:00' && r.data === alvo.data); }).sort(function (a, b) { return b.inicio - a.inicio; }); }
  function comps(runs, alvo) {
    return antes(runs, alvo).filter(function (r) { return r.estado === 'correu' && r.trial === false && typeof r.calc === 'number' && r.pistaId === alvo.pistaId && Math.abs(r.dist - alvo.dist) <= 5; });
  }
  function med(v) { var o = v.slice().sort(function (a, b) { return a - b; }), n = o.length; return n % 2 ? o[(n - 1) / 2] : (o[n / 2 - 1] + o[n / 2]) / 2; }
  function mu(runs, alvo) { var c = comps(runs, alvo); return c.length >= 2 ? med(c.slice(0, 5).map(function (r) { return r.calc; })) : null; }
  ids.forEach(function (id) {
    var runs = json.caes[id].runs;
    runs.forEach(function (r) {
      if (r.estado !== 'correu' || r.trial || typeof r.calc !== 'number' || antes(runs, r).length < 2) return;
      var n = comps(runs, r).length, m = mu(runs, r);
      S.alvos++; S.faixas[n <= 1 ? '0-1' : n === 2 ? '2' : n <= 4 ? '3-4' : '5+']++;
      if (m === null) return;
      var e = r.calc - m;
      S.prev++; S.abs += Math.abs(e); S.quad += e * e; S.err += e; if (Math.abs(e / 0.3) <= 1) S.z1++; if (Math.abs(e / 0.3) <= 2) S.z2++;
      (S.porCao[id] || (S.porCao[id] = [])).push(Math.abs(e));
    });
  });
  // duelos: corridas oficiais agrupadas por data + hora + pista (não usa raceId nem a lista de encontros do arquivo)
  var grupos = {}, T = { encontros: 0, possiveis: 0, pares: 0, corridas: 0, cred: 0, brier: 0, log: 0, r1: 0, d1: 0, r2: 0, d2: 0, r3: 0, d3: 0, cal: [0, 0, 0, 0, 0, 0], caes: {}, duplas: {} };
  ids.forEach(function (id) { json.caes[id].runs.forEach(function (r) { if (!r.trial && typeof r.pos === 'number' && (r.estado === 'correu' || r.estado === 'semtempo')) (grupos[r.chave] || (grupos[r.chave] = [])).push({ id: id, r: r }); }); });
  function escolha(a, b) { return a === null || b === null || a === b ? null : a < b ? 1 : 0; }
  function ponto(esc, y) { return esc === null ? 0.5 : esc === y ? 1 : 0; }
  Object.keys(grupos).forEach(function (k) {
    var g = grupos[k], i, j, teve = false;
    if (g.length < 2) return;
    T.encontros++;
    for (i = 0; i < g.length; i++) for (j = i + 1; j < g.length; j++) {
      var a = g[i], b = g[j];
      if (a.r.pos === b.r.pos) continue;
      T.possiveis++;
      var ra = json.caes[a.id].runs, rb = json.caes[b.id].runs, ma = mu(ra, a.r), mb = mu(rb, b.r);
      if (ma === null || mb === null) continue;
      var y = a.r.pos < b.r.pos ? 1 : 0, p = phiSimpson((mb - ma) / Math.sqrt(0.3 * 0.3 + 0.3 * 0.3)), pf = Math.max(p, 1 - p);
      var ca = comps(ra, a.r).map(function (r) { return r.calc; }), cb = comps(rb, b.r).map(function (r) { return r.calc; });
      var e1 = escolha(Math.min.apply(null, ca.slice(0, 5)), Math.min.apply(null, cb.slice(0, 5))), e2 = escolha(ca[0], cb[0]), e3 = escolha(a.r.spDec, b.r.spDec);
      T.pares++; teve = true;
      T.cred += ponto(escolha(ma, mb), y); T.brier += (p - y) * (p - y); T.log += -Math.log(y ? p : 1 - p);
      T.r1 += ponto(e1, y); if (e1 !== null) T.d1++; T.r2 += ponto(e2, y); if (e2 !== null) T.d2++; T.r3 += ponto(e3, y); if (e3 !== null) T.d3++;
      T.cal[pf < 0.55 ? 0 : pf < 0.6 ? 1 : pf < 0.65 ? 2 : pf < 0.7 ? 3 : pf < 0.8 ? 4 : 5]++;
      T.caes[a.id] = T.caes[b.id] = true; T.duplas[Number(a.id) < Number(b.id) ? a.id + '-' + b.id : b.id + '-' + a.id] = true;
    }
    if (teve) T.corridas++;
  });
  return { t1: S, t2: T };
}
teste('recontagem independente do candidato_base nos dados reais (código próprio, sem planejar/comparaveis/métricas/encontros da bancada)', function () {
  var x = recontarBase(cru), S = x.t1, T = x.t2, res = B.avaliar(base, dados, {}), t = res.t1.todos, b = res.t2.todos, somaCao = 0;
  igual(t.alvos, S.alvos, 'alvos de T1'); igual(t.previstos, S.prev, 'previstos'); perto(t.mae, S.abs / S.prev, 1e-12, 'MAE'); perto(t.rmse, Math.sqrt(S.quad / S.prev), 1e-12, 'RMSE');
  perto(t.vies, S.err / S.prev, 1e-12, 'viés'); perto(t.fracZ1, S.z1 / S.prev, 1e-12); perto(t.fracZ2, S.z2 / S.prev, 1e-12);
  igual(JSON.stringify(res.t1.porComparaveis.map(function (f) { return f.alvos; })), JSON.stringify([S.faixas['0-1'], S.faixas['2'], S.faixas['3-4'], S.faixas['5+']]), 'alvos por nº de comparáveis');
  igual(res.t1.nucleo.alvos, S.prev, 'núcleo = onde há 2+ comparáveis = onde o base prevê');
  Object.keys(S.porCao).forEach(function (id) { var v = S.porCao[id], s = 0; v.forEach(function (e) { s += e; }); somaCao += s / v.length; });
  igual(res.t1.caesComPrevisao, Object.keys(S.porCao).length); perto(res.t1.maeMedioPorCao, somaCao / Object.keys(S.porCao).length, 1e-12, 'MAE com cada cão pesando igual');
  igual(dados.encontros.length, T.encontros, 'encontros = corridas oficiais com 2+ cães com posição, agrupadas por data+hora+pista');
  igual(res.t2.paresPossiveis, T.possiveis, 'pares possíveis'); igual(b.pares, T.pares, 'pares avaliados'); igual(b.corridas, T.corridas, 'corridas com par avaliado');
  perto(b.candidato.acerto, T.cred / T.pares, 1e-12, 'acerto de pares'); perto(b.candidato.brier, T.brier / T.pares, 1e-9, 'Brier'); perto(b.candidato.logLoss, T.log / T.pares, 1e-9, 'log-loss');
  perto(b.referencias.r1.acerto, T.r1 / T.pares, 1e-12, 'r1'); igual(b.referencias.r1.decididos, T.d1); perto(b.referencias.r2.acerto, T.r2 / T.pares, 1e-12, 'r2'); igual(b.referencias.r2.decididos, T.d2);
  perto(b.referencias.r3.acerto, T.r3 / T.pares, 1e-12, 'r3'); igual(b.referencias.r3.decididos, T.d3);
  igual(JSON.stringify(b.calibracao.map(function (f) { return f.n; })), JSON.stringify(T.cal), 'pares por faixa de confiança');
  igual(b.caes, Object.keys(T.caes).length); igual(b.duplasDistintas, Object.keys(T.duplas).length);
  return 'T1: ' + S.alvos + ' alvos, ' + S.prev + ' previstos, MAE ' + (S.abs / S.prev).toFixed(4) + ', RMSE ' + Math.sqrt(S.quad / S.prev).toFixed(4) + ', viés ' + (S.err / S.prev).toFixed(4) +
    ' | T2: ' + T.pares + ' de ' + T.possiveis + ' pares, acerto ' + (100 * T.cred / T.pares).toFixed(2) + '%, r1 ' + (100 * T.r1 / T.pares).toFixed(1) + '%, r2 ' + (100 * T.r2 / T.pares).toFixed(1) + '%, r3 ' + (100 * T.r3 / T.pares).toFixed(1) + '% — iguais aos da bancada';
});
/** Duas corridas de 6 cães (15 pares cada): numa o candidato acerta todos os pares, na outra erra todos. */
function criarDuasCorridas() {
  var caes = {}, p1 = [], p2 = [], t;
  for (t = 1; t <= 6; t++) {
    caes['10' + t] = { id: '10' + t, nome: 'A' + t, nascimento: null, sexo: null, completo: false, runs: [R('2026-03-01', '12:00', 30, t, { raceId: 'PA' + t }), R('2026-03-10', '12:00', 29 + t / 10, t, { raceId: 'C1', trap: t, spDec: 1 + t })] };
    caes['20' + t] = { id: '20' + t, nome: 'B' + t, nascimento: null, sexo: null, completo: false, runs: [R('2026-03-01', '12:00', 30, t, { raceId: 'PB' + t }), R('2026-03-11', '12:00', 29 + t / 10, t, { raceId: 'C2', trap: t, spDec: 1 + t })] };
    p1.push(P('10' + t, t, t, 29 + t / 10, 1 + t)); p2.push(P('20' + t, t, t, 29 + t / 10, 1 + t));
  }
  return { geradoEm: null, caes: caes, encontros: [E('C1', '2026-03-10', p1), E('C2', '2026-03-11', p2)] };
}
var metadeCerta = { nome: 'metade', prever: function (e) {
  if (e.corrida.raceId === 'C1') return { mu: 30 + e.corrida.trap / 10, sigma: 0.3 };       // a ordem certa (posição = trap)
  if (e.corrida.raceId === 'C2') return { mu: 30 - e.corrida.trap / 10, sigma: 0.3 };       // a ordem invertida
  return null;
} };
teste('IC90 de T2 reamostra CORRIDAS, não pares: 2 corridas (uma toda certa, outra toda errada) dão IC [0%; 100%]', function () {
  var b = B.avaliar(metadeCerta, criarDuasCorridas(), {}).t2.todos;
  igual(b.pares, 30); igual(b.corridas, 2); igual(b.candidato.acerto, 0.5);
  igual(JSON.stringify(b.candidato.icAcerto90), '[0,1]', 'reamostrando 30 pares soltos o IC seria de uns ±15 pp; com 2 corridas inteiras é [0; 1]');
  igual(JSON.stringify(b.referencias.r4.icDif90), '[-0.5,0.5]');
  igual(JSON.stringify(b.referencias.r3.icAcerto90), '[1,1]', 'o mercado (menor SP = menor trap) acerta tudo nas duas corridas');
  igual(JSON.stringify(b.referencias.r3.icDif90), '[-1,0]');
  // níveis do intervalo: 5% e 95% exatos
  var k = 0;
  igual(JSON.stringify(B.bootstrap([[1]], function () { return [k++]; }, 1, 101, 1)), '[[5,95]]', 'IC90 = percentis 5 e 95 das réplicas');
  // bootstrap por cão: par (0,1) vale 1, par (0,2) vale 0 -> a média ponderada por w0·w1 e w0·w2 vai de 0 a 1
  igual(JSON.stringify(B.bootstrapPorCao([0, 0], [1, 2], 3, [[1, 0]], 400, 5)), '[[0,1]]', 'o peso do par tem de usar os DOIS cães');
});
teste('trava: a mesma corrida com duas chaves no mesmo cão (horário diferente entre capturas) é recusada', function () {
  function conjunto() {
    return { caes: { '1': { id: '1', nome: 'X', nascimento: null, sexo: null, completo: true, runs: [R('2026-01-01', '12:00', 30, 1, { raceId: 'a' }), R('2026-01-05', '12:00', 30.1, 1, { raceId: 'b' }),
      R('2026-01-10', '12:00', 29.5, 1, { raceId: 'x' }), R('2026-01-10', '12:01', 29.5, 1, { raceId: 'x', fonte: 'form' })] } }, encontros: [] };
  }
  lanca(function () { B.prepararDados(conjunto()); }, 'aparece duas vezes no cão 1');
  var visto = 0, ladrao = { nome: 'ladrao', prever: function (e) { e.runs.forEach(function (r) { if (r.raceId === e.corrida.raceId) visto++; }); return { mu: 30, sigma: 0.3 }; } };
  lanca(function () { B.avaliar(ladrao, conjunto(), {}); }, 'dados inválidos'); igual(visto, 0, 'o candidato nem chegou a ser chamado');
  // trial repete o id da sessão sem problema (vem null do normalizador; mesmo que viesse preenchido, não é corrida)
  var d = conjunto(); d.caes['1'].runs[3] = R('2026-01-09', '00:00', 29.9, 1, { raceId: 'x', trial: true, grade: 'T3' });
  B.prepararDados(d);
  // segunda trava, na montagem da entrada: histórico com a própria corrida-alvo não sai nem com inicio anterior
  var ok = B.prepararDados({ caes: { '1': { runs: [R('2026-01-01', '12:00', 30, 1, { raceId: 'a' }), R('2026-01-10', '12:00', 29.5, 1, { raceId: 'x' })] } }, encontros: [] });
  var alvo = ok.caes['1'].runs[0], copia = Object.freeze(R('2026-01-09', '12:00', 29.5, 1, { raceId: 'x' }));
  lanca(function () { B.montarEntrada({ k: 'k', cao: ok.caes['1'], run: alvo, hist: [copia] }); }, 'é a própria corrida-alvo');
  igual(B.montarEntrada({ k: 'k', cao: ok.caes['1'], run: alvo, hist: [ok.caes['1'].runs[1]] }).runs.length, 1);
});
teste('trava: encontros que contradizem os runs ou contam em dobro são recusados; posição e SP saem do run', function () {
  function conj(participantes, repetir) {
    var e = E('e', '2026-01-10', participantes);
    return { caes: { '1': { runs: [R('2026-01-01', '12:00', 30, 1, { raceId: 'a' }), R('2026-01-10', '12:00', 30.2, 1, { raceId: 'e', spDec: 2 })] },
      '2': { runs: [R('2026-01-01', '13:00', 30, 1, { raceId: 'b' }), R('2026-01-10', '12:00', 30.4, 2, { raceId: 'e', spDec: 3, trap: 2 })] } }, encontros: repetir ? [e, JSON.parse(JSON.stringify(e))] : [e] };
  }
  var certo = { nome: 'c', prever: function (e) { return { mu: e.cao.id === '1' ? 30 : 31, sigma: 0.3 }; } };
  var bom = B.avaliar(certo, conj([P('1', 1, 1, 30.2, 2), P('2', 2, 2, 30.4, 3)]), {}).t2;
  igual(bom.paresPossiveis, 1); igual(bom.todos.candidato.acerto, 1); igual(bom.todos.referencias.r3.acerto, 1);
  lanca(function () { B.prepararDados(conj([P('1', 1, 1, 30.2, 2), P('1', 1, 2, 30.2, 2), P('2', 2, 2, 30.4, 3)])); }, 'duas vezes no encontro', 'o mesmo cão duas vezes viraria um par dele com ele mesmo');
  lanca(function () { B.prepararDados(conj([P('1', 1, 1, 30.2, 2), P('2', 2, 2, 30.4, 3)], true)); }, 'encontro repetido');
  lanca(function () { B.prepararDados(conj([P('1', 1, 2, 30.2, 2), P('2', 2, 1, 30.4, 3)])); }, 'pos do cão 1', 'posição do encontro diferente da do run');
  lanca(function () { B.prepararDados(conj([P('1', 1, 1, 30.2, 5), P('2', 2, 2, 30.4, 3)])); }, 'spDec do cão 1');
  lanca(function () { B.prepararDados({ caes: {}, encontros: [{ raceId: 'e', data: '2026-01-10', inicio: 1, pistaId: '9', participantes: {} }] }); }, 'sem lista de participantes');
  lanca(function () { B.prepararDados({ caes: {}, encontros: [{ raceId: null, data: '2026-01-10', inicio: 1, pistaId: '9', participantes: [] }] }); }, 'sem raceId');
  lanca(function () { B.prepararDados({ caes: {}, encontros: [{ raceId: 'e', data: '2026-01-10', pistaId: '9', participantes: [] }] }); }, 'sem inicio');
  // encontro que só lista os cães: posição e SP vêm dos runs, mesmo resultado
  var magro = B.avaliar(certo, conj([{ dogId: '1' }, { dogId: '2' }]), {}).t2;
  igual(JSON.stringify(magro.todos), JSON.stringify(bom.todos));
  // cão que não está no conjunto: fica de fora e é contado
  var fora = B.avaliar(certo, conj([P('1', 1, 1, 30.2, 2), P('2', 2, 2, 30.4, 3), P('999', 3, 3, 30.9, 9)]), {});
  igual(fora.t2.paresPossiveis, 1); igual(fora.t2.paresPulados.semRun, 1); verdade(B.formatar(fora).indexOf('participante(s) listado(s) sem run') >= 0);
  verdade(B.formatar(B.avaliar(base, dados, { reamostras: 20 })).indexOf('sem run') < 0, 'nos dados reais não há participante sem run');
});
teste('sigmas absurdos (1e-200, 1e200) não geram NaN em T2', function () {
  var d = criarDuasCorridas();
  [1e-200, 5e-324, 1e200].forEach(function (sg) {
    var b = B.avaliar({ nome: 'k', prever: function () { return { mu: 30, sigma: sg }; } }, d, {}).t2.todos;
    igual(b.candidato.acerto, 0.5, 'sigma ' + sg); igual(b.candidato.brier, 0.25, 'Brier com sigma ' + sg); perto(b.candidato.logLoss, Math.LN2, 1e-12); igual(b.candidato.indecisos, 30);
  });
  var b2 = B.avaliar({ nome: 'k', prever: function (e) { return { mu: 30 + e.corrida.trap / 10, sigma: 1e-200 }; } }, d, {}).t2.todos;
  igual(b2.candidato.acerto, 1); igual(b2.candidato.brier, 0); igual(b2.candidato.logLoss, 0);
  verdade(JSON.stringify(b2.candidato).indexOf('null') < 0, 'nenhum número do candidato virou null/NaN');
});
teste('saída com getter que lança ou que muda de valor: conta como exceção / vale o valor lido uma única vez', function () {
  var lancador = { nome: 'getter', prever: function () { var o = { sigma: 0.3 }; Object.defineProperty(o, 'mu', { enumerable: true, get: function () { throw new Error('getter quebrado'); } }); return o; } };
  var r1 = B.avaliar(lancador, dados, { reamostras: 20 });
  igual(r1.chamadas.erros, r1.chamadas.chamadas); igual(r1.chamadas.previsoes, 0); verdade(r1.chamadas.exemplosDeErro.join(' ').indexOf('getter quebrado') >= 0);
  var camaleao = { nome: 'camaleao', prever: function () { var n = 0, o = { sigma: 0.3 }; Object.defineProperty(o, 'mu', { enumerable: true, get: function () { n++; return n === 1 ? 30 : NaN; } }); return o; } };
  var r2 = B.avaliar(camaleao, dados, { reamostras: 20 });
  igual(r2.chamadas.previsoes, r2.chamadas.chamadas); verdade(isFinite(r2.t1.todos.mae) && isFinite(r2.t2.todos.candidato.brier), 'nenhum NaN entrou nas métricas');
  igual(JSON.stringify(r2.t1.todos), JSON.stringify(B.avaliar(constante, dados, { reamostras: 20 }).t1.todos), 'vale o primeiro valor lido (30)');
  var semTexto = { nome: 'mudo', prever: function () { var o = Object.create(null); o.toJSON = function () { throw new Error('x'); }; return o; } };
  igual(B.avaliar(semTexto, dados, { reamostras: 20 }).chamadas.invalidas, r1.chamadas.chamadas, 'saída que nem dá para imprimir é só "inválida"');
});
teste('--comparar com o próprio candidato não o chama de novo (um candidato com memória veria o futuro na 2ª passada)', function () {
  var chamadas = 0, maior = -Infinity, voltas = 0;
  var memoria = { nome: 'memoria', prever: function (e) {
    chamadas++;
    if (maior > e.corrida.inicio) voltas++;
    e.runs.forEach(function (r) { if (r.inicio > maior) maior = r.inicio; });
    if (e.corrida.inicio > maior) maior = e.corrida.inicio;
    return base.prever(e);
  } };
  var res = B.avaliar(memoria, dados, { comparar: memoria, reamostras: 50 });
  igual(chamadas, res.chamadas.chamadas, 'uma chamada por cão × corrida'); igual(voltas, 0, 'nenhuma chamada depois de já ter visto algo posterior');
  igual(res.comparacao.t1.difMae, 0); igual(res.comparacao.t2.difAcerto, 0); igual(res.comparacao.t2.mesmoFavorito, 1); igual(res.comparacao.chamadasDoOutro.chamadas, chamadas);
});
teste('--comparar com coberturas diferentes: só entram os alvos e pares em que os DOIS preveem', function () {
  var exigente = { nome: 'exigente', prever: function (e) {
    var c = B.comparaveis(e.runs, e.corrida.pistaId, e.corrida.dist);
    return c.length >= 5 ? { mu: c[0].calc, sigma: 0.35 } : null;
  } };
  var so = B.avaliar(exigente, dados, { reamostras: 50 }), ab = B.avaliar(base, dados, { comparar: exigente, reamostras: 50 }).comparacao, ba = B.avaliar(exigente, dados, { comparar: base, reamostras: 50 }).comparacao;
  var soBase = B.avaliar(base, dados, { reamostras: 50 });
  verdade(so.t1.todos.previstos > 0 && so.t1.todos.previstos < soBase.t1.todos.previstos && so.t2.todos.pares > 0 && so.t2.todos.pares < soBase.t2.todos.pares, 'o exigente tem de prever menos que o base');
  igual(ab.t1.alvosEmComum, so.t1.todos.previstos); igual(ba.t1.alvosEmComum, so.t1.todos.previstos); igual(ab.t2.paresEmComum, so.t2.todos.pares); igual(ba.t2.paresEmComum, so.t2.todos.pares);
  perto(ab.t1.b.mae, so.t1.todos.mae, 1e-12); perto(ba.t1.a.mae, so.t1.todos.mae, 1e-12); perto(ab.t1.difMae, -ba.t1.difMae, 1e-12, 'trocar A e B troca o sinal');
  perto(ab.t2.b.acerto, so.t2.todos.candidato.acerto, 1e-12); perto(ab.t2.difBrier, -ba.t2.difBrier, 1e-12);
  igual(ab.outroT1.previstos, so.t1.todos.previstos);
  return 'em comum: ' + ab.t1.alvosEmComum + ' alvos e ' + ab.t2.paresEmComum + ' pares (base sozinho: ' + soBase.t1.todos.previstos + ' e ' + soBase.t2.todos.pares + ')';
});
teste('definições nas fronteiras: comparável (±5 m, estado, trial, pista) e |z| <= 1 / <= 2', function () {
  var r = R('2026-01-01', '12:00', 30, 1);
  function c(extra, pista, dist) { var x = JSON.parse(JSON.stringify(r)); Object.keys(extra).forEach(function (k) { x[k] = extra[k]; }); return B.ehComparavel(x, pista === undefined ? '9' : pista, dist === undefined ? 480 : dist); }
  igual(c({}), true); igual(c({ dist: 485 }), true); igual(c({ dist: 475 }), true); igual(c({ dist: 486 }), false); igual(c({ dist: 474 }), false);
  igual(c({}, 9), true, 'pistaId número ou texto'); igual(c({}, '8'), false); igual(c({ trial: true }), false); igual(c({ calc: null }), false); igual(c({ dist: null }), false);
  igual(c({ estado: 'solo' }), false); igual(c({ estado: 'semtempo' }), false); igual(c({ estado: 'nr' }), false); igual(c({}, '9', null), false);
  function m(calc, mu, sigma) { return { run: { calc: calc }, prev: { mu: mu, sigma: sigma } }; }
  var t = B.metricasTempo([m(30.5, 30.25, 0.25), m(30, 30.5, 0.25), m(31, 30.25, 0.25), m(30, 30, 0.25), m(29, 29, 0.5), { run: { calc: 30 }, prev: null }]);
  igual(t.alvos, 6); igual(t.previstos, 5); igual(t.fracZ1, 3 / 5, 'z = +1 exato conta; z = −2 e z = +3 não'); igual(t.fracZ2, 4 / 5, 'z = −2 exato conta');
  perto(t.vies, (0.25 - 0.5 + 0.75) / 5, 1e-15, 'viés = média de (real − mu)'); perto(t.zMedia, (1 - 2 + 3) / 5, 1e-15); perto(t.sigmaMedio, 0.3, 1e-15);
});
teste('normalizador: trial é decidido pelo trialFlag (a hora 00:00 só vale quando o flag falta)', function () {
  function linha(flag, hora, id) { return { raceId: id, raceTime: '2026-05-05 ' + hora, trackId: '4', shortTracName: 'Monmr', trialFlag: flag, typeCde: 'F', gradeCde: 'A5', distanceTitle: '480m', trap: '3', outcomeDesc: '2nd', calcRTimes: '29.90', goingType: 'N', oddsDesc: '2/1', weight: '30.0', winnersTimeS: '29.80' }; }
  var a = C.deForm(linha('NT', '00:00', 77)), b = C.deForm(linha('T3', '14:05', 78)), c = C.deForm(linha('', '00:00', 79)), d = C.deForm(linha(null, '14:05', 80));
  igual(a.trial, false); igual(a.raceId, '77'); igual(b.trial, true); igual(b.raceId, null, 'trial nunca leva o id (é da sessão)'); igual(c.trial, true); igual(c.raceId, null); igual(d.trial, false); igual(d.raceId, '80');
});
teste('construir_dados: a mesma corrida com horário diferente entre /dog e card vira UM run (dog vence) e continua sendo encontro', function () {
  var dir = path.join(AQUI, '.tmp_capturas_teste');
  function linhaDog(id, quando, pos, calc) { return { rInstId: id, raceTime: quando, distMetre: '480', rTypeFlag: 'F', trialFlag: 'NT', trapNum: '1', secTimeS: '4.50', bndPos: '1111', rOutcomeDesc: pos, rpDistDesc: '1', otherDTxt: 'Outro',
    trackShortName: 'Monmr', trackId: '4', winnersTimeS: '29.50', goingType: 'N', oddsDesc: '2/1', rGradeCde: 'A5', calcRTimeS: calc, closeUpCmnt: 'Mid', dWeightKgs: '30.0', raceTitle: '' }; }
  function linhaForm(id, quando, pos, calc, trap) { return { raceId: Number(id), raceTime: quando, trackId: '4', shortTracName: 'Monmr', trialFlag: 'NT', typeCde: 'F', gradeCde: 'A5', raceTitle: null, distanceTitle: '480m', trap: trap || '1', outcomeDesc: pos,
    by: '1', otherDTxt: 'Outro', sectionalTime: '4.50', bndPos: '1111', winnersTimeS: '29.50', calcRTimes: calc, goingType: 'N', oddsDesc: '3/1', weight: '30.0', closeUpCmnt: 'Mid' }; }
  try {
    if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, 'a_dog.json'), JSON.stringify({ rota: '/dog/blocks.sd', params: { dog_id: '111' }, hash: '', status: 200, corpo: JSON.stringify({ details: { dogInfo: { dogId: '111', dogName: 'Um', dateOfBirth: '01Jan24', dogSex: 'D' },
      forms: [linhaDog('9001', '2026-06-10 19:30', '1st', '29.50'), linhaDog('9000', '2026-06-03 19:30', '2nd', '29.70'), linhaDog('8999', '2026-05-27 19:30', '3rd', '29.90')] } }) }));
    fs.writeFileSync(path.join(dir, 'b_card.json'), JSON.stringify({ rota: '/card/blocks.sd', params: { tab: 'form' }, hash: '', status: 200, corpo: JSON.stringify({ form: { dogs: [
      { dogId: '111', dogName: 'Um', dateOfBirth: '01Jan24', dogSex: 'D', forms: [linhaForm('9001', '2026-06-10 19:31', '1st', '29.50'), linhaForm('9000', '2026-06-03 19:30', '2nd', '29.70')] },
      { dogId: '222', dogName: 'Dois', dateOfBirth: '02Feb24', dogSex: 'B', forms: [linhaForm('9001', '2026-06-10 19:31', '2nd', '29.58', '2'), linhaForm('8990', '2026-06-01 18:00', '4th', '30.10', '2'), linhaForm('8980', '2026-05-20 18:00', '4th', '30.20', '2')] }] } }) }));
    var r = C.construir(dir), um = r.dados.caes['111'].runs;
    igual(r.relatorio.mesmaCorridaDuasChaves, 1); igual(um.length, 3, 'a corrida 9001 não pode virar dois runs'); igual(um[0].chave, '2026-06-10 19:30|4', 'fica a versão da ficha /dog'); igual(um[0].fonte, 'dog');
    igual(um.filter(function (x) { return x.raceId === '9001'; }).length, 1);
    igual(r.dados.encontros.length, 1, 'os dois cães continuam se encontrando na 9001 apesar do minuto de diferença'); igual(r.relatorio.incoerenciasEncontros.horaDiferenteNoEncontro, 1);
    var prep = B.prepararDados(r.dados), plano = B.planejar(prep, {});            // e a bancada aceita o resultado: 1 par, sem o alvo no histórico
    igual(plano.pares.length, 1); igual(plano.pares[0].y, 1);
    espiao.reiniciar(); B.avaliar(espiao, prep, { reamostras: 10 }); verdade(espiao.limpo(), espiao.veredito()); espiao.reiniciar();
  } finally { if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true }); }
});

console.log('\n' + (falhas ? 'FALHOU: ' + falhas + ' de ' + total + ' testes' : 'OK: ' + total + ' testes passaram'));
process.exit(falhas ? 1 : 0);
