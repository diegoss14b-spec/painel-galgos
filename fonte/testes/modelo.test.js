/* Testes completos do modelo de análise e confrontos (fonte/motor/modelo.js),
   cobrindo especificação, revisão estatística independente e revisão de contrato/robustez. */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');

require('../motor/util.js');
require('../motor/dominio.js');
require('../motor/remarks.js');
require('../motor/normalizar.js');
require('../motor/modelo.js');
const G = globalThis.G;
const u = G.util, M = G.motor;

const CAP = process.argv[2] || process.env.GALGOS_CAP || path.resolve(__dirname, '..', '..', 'amostras', 'capturas');
if (!fs.existsSync(CAP)) { console.error('Pasta de capturas não encontrada: ' + CAP); process.exit(2); }

const falhas = [];
let feitos = 0;
function teste(nome, fn) {
  try { fn(); feitos++; console.log('  ok      ' + nome); }
  catch (e) { falhas.push(nome); console.error('  FALHA   ' + nome + '\n          ' + String(e && e.stack || e).split('\n').slice(0, 6).join('\n          ')); }
}

// ---------- monta o banco real a partir das 59 capturas ----------
const banco = M.bancoVazio();
fs.readdirSync(CAP).filter((f) => f.endsWith('.json')).sort().forEach((nome, i) => {
  const e = JSON.parse(fs.readFileSync(path.join(CAP, nome), 'utf8'));
  const lote = M.normalizar({ rota: e.rota, params: e.params || {}, corpo: e.corpo, ts: 1795824000000 + i * 60000 });
  if (!lote.vazio) M.mesclar(banco, lote);
});

function criarAcesso(b, fora) {
  let cachePar = null;
  function parDaCategoria(pistaId, dist, grade) {
    if (!cachePar) {
      const grupos = {}, vistos = {};
      Object.keys(b.runs).forEach((dogId) => {
        Object.keys(b.runs[dogId]).forEach((k) => {
          const r = b.runs[dogId][k];
          if (!r || r.trial || !r.grade || !(r.tempoVenc > 0) || !r.dist || r.going === null || r.going === undefined) return;
          const ck = r.pistaId + '|' + r.data + ' ' + r.hora;
          if (vistos[ck]) return;
          vistos[ck] = 1;
          const g = r.pistaId + '|' + r.dist + '|' + r.grade;
          (grupos[g] = grupos[g] || []).push(r.tempoVenc + r.going / 100);
        });
      });
      cachePar = {};
      Object.keys(grupos).forEach((g) => { if (grupos[g].length >= 5) cachePar[g] = { mediana: u.mediana(grupos[g]), n: grupos[g].length }; });
    }
    return cachePar[pistaId + '|' + dist + '|' + grade] || null;
  }
  return {
    cao: (id) => b.caes[String(id)] || null,
    runsDe: (id) => {
      const m = b.runs[String(id)] || {};
      return Object.keys(m).map((k) => m[k]).sort((x, y) => (y.inicio || 0) - (x.inicio || 0));
    },
    pista: (id) => b.pistas[String(id)] || null,
    resultado: (id) => b.resultados[String(id)] || null,
    parDaCategoria: parDaCategoria,
    fora: fora || []
  };
}

const RUIM_TXT = /undefined|NaN|Infinity|\[object Object\]/;
const PROIBIDO_HONESTIDADE = /\b(vai ganhar|vai vencer|certeza|garantid[oa]|aposta segura|valor garantido)\b/i;

function varrerObjeto(v, caminho) {
  assert.notStrictEqual(v, undefined, 'undefined em ' + caminho);
  if (typeof v === 'number') assert.ok(isFinite(v), 'número não finito em ' + caminho + ': ' + v);
  else if (typeof v === 'string') {
    assert.ok(!RUIM_TXT.test(v), 'texto corrompido em ' + caminho + ': ' + v);
    assert.ok(!PROIBIDO_HONESTIDADE.test(v), 'promessa indevida em ' + caminho + ': ' + v);
  } else if (Array.isArray(v)) v.forEach((x, i) => varrerObjeto(x, caminho + '[' + i + ']'));
  else if (v && typeof v === 'object') Object.keys(v).forEach((k) => varrerObjeto(v[k], caminho + '.' + k));
}

const corridasComForma = Object.keys(banco.corridas).map((k) => banco.corridas[k]).filter((c) => c.fontes && c.fontes.form);
const acessoPadrao = criarAcesso(banco);

console.log('modelo.test.js');

// 1. Todas as corridas reais com forma: contrato, probabilidades, determinismo e textos
let tempoMedioMs = 0, piorMs = 0, totalParesExplicados = 0;
teste('1. todas as 17 corridas reais com forma: probabilidades somam 1, matriz coerente, determinismo, sem NaN/undefined', () => {
  assert.strictEqual(corridasComForma.length, 17);
  const tIni = process.hrtime.bigint();
  corridasComForma.forEach((c) => {
    const t0 = process.hrtime.bigint();
    const a = M.analisar(c, acessoPadrao);
    const dt = Number(process.hrtime.bigint() - t0) / 1e6;
    if (dt > piorMs) piorMs = dt;

    assert.strictEqual(a.ok, true, 'corrida ' + c.id + ' deveria estar ok');
    assert.strictEqual(a.falta, null);
    assert.strictEqual(a.raceId, c.id);
    varrerObjeto(a, 'analise(' + c.id + ')');

    // Conformidade campo a campo com a seção 5 do CONTRATO.md
    ['raceId', 'ok', 'falta', 'avisos', 'confianca', 'pista', 'distancia', 'grade', 'classeDist', 'caes', 'matriz', 'ranking', 'ritmo', 'melhoresConfrontos'].forEach((k) => {
      assert.ok(Object.prototype.hasOwnProperty.call(a, k), 'falta campo ' + k + ' na análise');
    });
    assert.ok(['alta', 'media', 'baixa'].includes(a.confianca.nivel));
    assert.ok(a.confianca.pontos >= 0 && a.confianca.pontos <= 1);
    assert.ok(a.confianca.motivos.length >= 1 && a.confianca.motivos.every((m) => m.trim().length > 3));

    const ativos = a.caes.filter((d) => !d.fora);
    assert.ok(ativos.length >= 5 && ativos.length <= 6);
    const somaV = ativos.reduce((s, d) => s + d.pVencer, 0);
    const soma2 = ativos.reduce((s, d) => s + d.pTop2, 0);
    const soma3 = ativos.reduce((s, d) => s + d.pTop3, 0);
    assert.ok(Math.abs(somaV - 1) <= 0.001, 'soma pVencer = ' + somaV);
    assert.ok(Math.abs(soma2 - Math.min(2, ativos.length)) <= 0.001, 'soma pTop2 = ' + soma2);
    assert.ok(Math.abs(soma3 - Math.min(3, ativos.length)) <= 0.001, 'soma pTop3 = ' + soma3);

    // Campos de cada cão, etiquetas sem duplicata/contradição e no máximo 6
    ativos.forEach((d) => {
      assert.ok(d.mu > 10 && d.mu < 60 && d.sigma >= 0.15 && d.sigma <= 0.65);
      assert.ok(d.oddJusta >= 1 && isFinite(d.oddJusta) && d.oddTop3 >= 1 && isFinite(d.oddTop3));
      assert.ok(d.etiquetas.length <= 6, 'mais de 6 etiquetas');
      const txts = d.etiquetas.map((e) => e.texto);
      assert.strictEqual(new Set(txts).size, txts.length, 'etiqueta repetida: ' + txts.join(', '));
      assert.ok(!(txts.includes('melhorando') && txts.includes('piorando')), 'etiquetas contraditórias de tendência');
      assert.ok(!(txts.includes('corridas limpas') && txts.some((t) => /com trânsito/.test(t))), 'etiquetas contraditórias de trânsito');
      d.ajustes.forEach((aj) => assert.ok(aj.texto && aj.texto.trim().length > 2));
    });

    // Ranking segue pVencer decrescente; ritmo segue posCurva1 crescente
    for (let i = 1; i < a.ranking.length; i++) {
      const ant = ativos.find((d) => d.trap === a.ranking[i - 1]);
      const atu = ativos.find((d) => d.trap === a.ranking[i]);
      assert.ok(ant.pVencer >= atu.pVencer, 'ranking fora de ordem em ' + c.id);
    }
    for (let i = 1; i < a.ritmo.length; i++) {
      const ant = ativos.find((d) => d.trap === a.ritmo[i - 1]);
      const atu = ativos.find((d) => d.trap === a.ritmo[i]);
      if (ant.posCurva1 !== null && atu.posCurva1 !== null) assert.ok(ant.posCurva1 <= atu.posCurva1);
      if (ant.posCurva1 === null) assert.strictEqual(atu.posCurva1, null, 'sem posCurva1 veio antes de quem tem');
    }

    // Matriz e melhoresConfrontos
    ativos.forEach((x) => ativos.forEach((y) => {
      if (x.trap === y.trap) return;
      const p = a.matriz[x.trap][y.trap], q = a.matriz[y.trap][x.trap];
      assert.ok(p >= 0 && p <= 1 && Math.abs(p + q - 1) < 1e-9);
    }));
    for (let i = 0; i < a.melhoresConfrontos.length; i++) {
      const mc = a.melhoresConfrontos[i];
      assert.ok(mc.p >= 0.5 && Math.abs(mc.p - a.matriz[mc.a][mc.b]) < 1e-9);
      if (i > 0) assert.ok(a.melhoresConfrontos[i - 1].p >= mc.p);
    }

    // Determinismo exato
    const b = M.analisar(c, acessoPadrao);
    assert.strictEqual(JSON.stringify(a), JSON.stringify(b), 'análise não determinística em ' + c.id);
  });
  tempoMedioMs = Number(process.hrtime.bigint() - tIni) / 1e6 / corridasComForma.length;
  assert.ok(tempoMedioMs < 20, 'tempo médio de analisar acima de 20 ms: ' + tempoMedioMs.toFixed(2) + ' ms');
});

// 2. Confrontos (explicar) em todos os pares das 17 corridas + conferência contra runs brutas
teste('2. explicar() em todos os pares reais: pA + pB = 1, veredito coerente, motivos verdadeiros e ressalvas honestas', () => {
  let paresConferidosComRuns = 0;
  corridasComForma.forEach((c) => {
    const a = M.analisar(c, acessoPadrao);
    const ativos = a.caes.filter((d) => !d.fora);
    ativos.forEach((x) => ativos.forEach((y) => {
      if (x.trap === y.trap) return;
      const cf = M.explicar(a, x.trap, y.trap);
      totalParesExplicados++;
      varrerObjeto(cf, 'explicar(' + c.id + ',' + x.trap + ',' + y.trap + ')');
      assert.ok(Math.abs(cf.pA + cf.pB - 1) < 1e-6);
      assert.strictEqual(cf.vantagemSeg, Math.round((y.mu - x.mu) * 100) / 100);
      assert.ok(cf.motivos.length >= 1 && cf.motivos.length <= 5, 'motivos fora de 1..5');
      assert.ok(cf.ressalvas.length >= 1 && cf.ressalvas.length <= 4, 'ressalvas vazias');
      cf.fatores.forEach((ft, idx) => {
        assert.ok(ft.melhor === 'A' || ft.melhor === 'B' || ft.melhor === null);
        assert.ok(ft.a.length >= 1 && ft.b.length >= 1 && ft.texto.length >= 3);
        if (idx > 0) assert.ok(cf.fatores[idx - 1].peso >= ft.peso, 'fatores fora da ordem de peso');
      });
      if (Math.abs(cf.pA - 0.5) < 0.05) {
        assert.strictEqual(cf.veredito, 'equilibrado');
      } else {
        assert.strictEqual(cf.veredito, cf.pA > 0.5 ? 'A' : 'B');
        const fav = cf.veredito === 'A' ? x : y;
        if (fav.dadosFracos) {
          assert.ok(cf.ressalvas.some((r) => /base fraca|poucos dados/i.test(r)), 'favorito com base fraca sem ressalva');
        }
      }
      // Confere nos dados brutos que a frase de trânsito, quando aparece, reflete exatamente problemasRecentes
      if (paresConferidosComRuns < 25 && x.trap < y.trap) {
        const runsX = acessoPadrao.runsDe(x.dogId).filter((r) => r.inicio < c.inicio && !r.trial && r.estado !== 'nr').slice(0, 5);
        const nProbBruto = runsX.filter((r) => !M.remarks.ler(r.obs || '').limpa).length;
        assert.strictEqual(x.problemasRecentes.n, nProbBruto);
        assert.strictEqual(x.problemasRecentes.de, runsX.length);
        paresConferidosComRuns++;
      }
    }));
  });
  assert.ok(totalParesExplicados > 400 && paresConferidosComRuns >= 15);
});

// 3. Revisão estatística independente: planilha manual de 5 casos da seção 10 centésimo a centésimo
teste('3. revisão estatística: 5 cenários calculados à mão batem centésimo a centésimo com _prever', () => {
  const ctxBase = { pistaId: '4', dist: 480, tipo: 'F', grade: 'A8', data: '2026-11-28', inicio: u.ukParaUtc('2026-11-28', '12:00'), trap: 2, pais: 'GB' };
  function mkRun(diasAtras, calc, obs, extra) {
    const ms = ctxBase.inicio - diasAtras * 86400000;
    const d = new Date(ms).toISOString().slice(0, 10);
    return Object.assign({
      chave: d + ' 11:00|4', raceId: String(1000 + diasAtras), data: d, hora: '11:00', inicio: ms,
      pistaId: '4', pista: 'Monmr', dist: 480, estado: 'correu', trap: 2, split: 4.55, curvas: '2222',
      pos: 2, empate: false, posTxt: '2nd', calc: calc, obs: obs || 'Rls', trial: false, tipo: 'F', grade: 'A8'
    }, extra || {});
  }

  // (a) Cão com trânsito (1 oc = -0.18, 2 oc = -0.28, Blk = -0.48)
  const runsTrans = [
    mkRun(7, 29.90, 'Rls,Crd1'),           // adj = 29.72, w = 1
    mkRun(14, 30.10, 'Rls,Crd1&3'),        // adj = 29.82, w = 0.8
    mkRun(21, 30.30, 'Rls,Blk2'),          // adj = 29.82, w = 0.64
    mkRun(28, 29.70, 'Rls,QAw')            // adj = 29.70, w = 0.512
  ];
  const baseEspA = (29.72 * 1 + 29.82 * 0.8 + 29.82 * 0.64 + 29.70 * 0.512) / (1 + 0.8 + 0.64 + 0.512);
  const trEspA = Math.round((0.23 + 0.31 * (3 / 4)) * 0.23 * 1000) / 1000;
  const prevA = M._prever({ id: '1', nascimento: '2023-06-01', sexo: 'D' }, runsTrans, ctxBase);
  assert.ok(Math.abs(prevA.base - baseEspA) <= 0.002, 'base trânsito: ' + prevA.base + ' vs ' + baseEspA);
  assert.ok(Math.abs(prevA.mu - (baseEspA + trEspA)) <= 0.002, 'mu trânsito: ' + prevA.mu + ' vs ' + (baseEspA + trEspA));

  // (b) Cão completando janela com trial solo em padrão (+0.05) e sprint (+0.20)
  const runsTrial = [
    mkRun(10, 29.80, 'Rls'),                                                          // oficial, adj = 29.80, w = 1
    mkRun(20, 29.75, 'Rls', { trial: true, estado: 'solo', grade: 'T', hora: '00:00' }) // solo padrão, adj = 29.80, w = 0.8 * 0.6 = 0.48
  ];
  const prevB = M._prever({ id: '2', nascimento: '2024-01-01', sexo: 'D' }, runsTrial, ctxBase);
  const trEspB = Math.round(0.23 * 0.23 * 1000) / 1000;
  assert.ok(Math.abs(prevB.base - 29.80) <= 0.002);
  assert.ok(Math.abs(prevB.mu - (29.80 + trEspB)) <= 0.002);

  // (c) Cão voltando de pausa >= 29 dias (+0.10 s) e trap contra o estilo (+0.03 s: rails no trap 6)
  const runsPausa = [mkRun(35, 29.60, 'Rls'), mkRun(42, 29.60, 'Rls'), mkRun(49, 29.60, 'Rls')];
  const prevC = M._prever({ id: '3', nascimento: '2023-05-01', sexo: 'D' }, runsPausa, Object.assign({}, ctxBase, { trap: 6 }));
  assert.strictEqual(prevC.diasParado, 35);
  assert.strictEqual(prevC.trapCoerente, false);
  assert.ok(Math.abs(prevC.mu - (29.60 + trEspB + 0.10 + 0.03)) <= 0.002, 'mu pausa+trap: ' + prevC.mu);

  // (d) Poucos dados (1 comparável) + previsão RP: encolhimento (1 * muProprio + 1.5 * ref) / 2.5
  const runs1 = [mkRun(10, 29.50, 'Rls')];
  const muPropD = 29.50 + trEspB;
  const muEspD = (1 * muPropD + 1.5 * 30.00) / 2.5;
  const prevD = M._prever({ id: '4', nascimento: '2024-01-01', sexo: 'B' }, runs1, Object.assign({}, ctxBase, { previsaoRP: 30.00 }));
  assert.ok(Math.abs(prevD.mu - muEspD) <= 0.002, 'mu poucos dados: ' + prevD.mu + ' vs ' + muEspD);

  // (e) Sem base em _prever -> mu null; resolvido em analisar() como mediana dos outros + 0.10
  const prevE = M._prever({ id: '5', nascimento: '2024-01-01', sexo: 'D' }, [], ctxBase);
  assert.strictEqual(prevE.mu, null);
  assert.strictEqual(prevE.fonteTempo, 'sem base');
});

// 4. Revisão estatística da simulação: fórmula fechada Φ e simulação independente (LCG 200.000 amostras)
teste('4. revisão estatística: sem DNF a matriz bate com Φ analítica e pVencer/pTop3 batem com simulação independente de 200k', () => {
  const c0 = JSON.parse(JSON.stringify(corridasComForma[0]));
  c0._pNaoCompleta = 0;
  const a0 = M.analisar(c0, acessoPadrao);
  const ativos = a0.caes.filter((d) => !d.fora);

  // Compara cada par com Φ((muB - muA) / sqrt(sigA^2 + sigB^2))
  ativos.forEach((x) => ativos.forEach((y) => {
    if (x.trap >= y.trap) return;
    const exato = u.phi((y.mu - x.mu) / Math.hypot(x.sigma, y.sigma));
    const mc = a0.matriz[x.trap][y.trap];
    const erroPadrao = Math.sqrt(exato * (1 - exato) / 20000);
    assert.ok(Math.abs(mc - exato) <= Math.max(0.012, 4 * erroPadrao), `par ${x.trap}x${y.trap}: MC=${mc.toFixed(4)} vs Φ=${exato.toFixed(4)}`);
  }));

  // Simulador independente (gerador congruencial linear próprio, 200.000 corridas) com P(DNF)=0.012
  const aReal = M.analisar(corridasComForma[0], acessoPadrao);
  const at = aReal.caes.filter((d) => !d.fora);
  let estadoLcg = 123456789;
  const lcg = () => { estadoLcg = (Math.imul(1664525, estadoLcg) + 1013904223) >>> 0; return (estadoLcg + 0.5) / 4294967296; };
  const normIndep = () => Math.sqrt(-2 * Math.log(lcg())) * Math.cos(6.283185307179586 * lcg());
  const N2 = 200000, vit = at.map(() => 0), top3 = at.map(() => 0);
  for (let it = 0; it < N2; it++) {
    const ts = at.map((d) => d.mu + d.sigma * normIndep() + (lcg() < 0.012 ? 5 : 0));
    const ord = ts.map((t, i) => [t, i]).sort((p, q) => p[0] - q[0]);
    vit[ord[0][1]]++;
    for (let k = 0; k < 3; k++) top3[ord[k][1]]++;
  }
  at.forEach((d, i) => {
    assert.ok(Math.abs(d.pVencer - vit[i] / N2) < 0.012, `pVencer cão ${d.trap}: ${d.pVencer} vs ${vit[i] / N2}`);
    assert.ok(Math.abs(d.pTop3 - top3[i] / N2) < 0.015, `pTop3 cão ${d.trap}: ${d.pTop3} vs ${top3[i] / N2}`);
  });
});

// 5. Vazamento de futuro, monotonicidade, retirar galgo e casos sintéticos
teste('5. sem vazamento de futuro, monotonicidade, retirar galgo, sem base, 1 e 2 corredores, cães idênticos', () => {
  // Mutação de futuro: adicionar corridas posteriores (e trial 00:00 no mesmo dia) não altera um único byte da análise
  const c = corridasComForma[0];
  const antes = JSON.stringify(M.analisar(c, acessoPadrao));
  const bancoMut = JSON.parse(JSON.stringify(banco));
  c.corredores.filter((x) => x.dogId).forEach((x) => {
    bancoMut.runs[x.dogId]['2026-11-28 00:00|4'] = {
      chave: '2026-11-28 00:00|4', raceId: null, data: '2026-11-28', hora: '00:00', inicio: u.ukParaUtc('2026-11-28', '00:00'),
      pistaId: '4', pista: 'Monmr', dist: 480, estado: 'solo', trap: 1, calc: 27.50, obs: 'QAw', trial: true, tipo: 'F', grade: 'T'
    };
    bancoMut.runs[x.dogId]['2026-11-29 12:00|4'] = {
      chave: '2026-11-29 12:00|4', raceId: '9999999', data: '2026-11-29', hora: '12:00', inicio: u.ukParaUtc('2026-11-29', '12:00'),
      pistaId: '4', pista: 'Monmr', dist: 480, estado: 'correu', trap: 1, pos: 1, calc: 27.10, obs: 'ALd', trial: false, tipo: 'F', grade: 'A1'
    };
  });
  const depois = JSON.stringify(M.analisar(c, criarAcesso(bancoMut)));
  assert.strictEqual(depois, antes, 'vazamento de futuro detectado!');

  // Retirar um trap redistribui probabilidades e aumenta chances dos demais
  const a6 = M.analisar(c, acessoPadrao);
  const a5 = M.analisar(c, criarAcesso(banco, [1]));
  assert.strictEqual(a5.caes.find((d) => d.trap === 1).fora, true);
  assert.strictEqual(a5.caes.find((d) => d.trap === 1).motivoFora, 'retirado por você');
  const rest = a5.caes.filter((d) => !d.fora);
  assert.ok(Math.abs(rest.reduce((s, d) => s + d.pVencer, 0) - 1) < 1e-6);
  rest.forEach((d) => {
    const antesD = a6.caes.find((x) => x.trap === d.trap);
    assert.ok(d.pVencer > antesD.pVencer, 'chance deveria subir ao retirar adversário');
  });

  // Monotonicidade: melhorar os tempos de um cão em 0.20 s aumenta pVencer dele
  const bancoRap = JSON.parse(JSON.stringify(banco));
  const alvoId = c.corredores[0].dogId;
  Object.keys(bancoRap.runs[alvoId]).forEach((k) => {
    if (bancoRap.runs[alvoId][k].calc) bancoRap.runs[alvoId][k].calc -= 0.20;
  });
  const aRap = M.analisar(c, criarAcesso(bancoRap));
  assert.ok(aRap.caes[0].pVencer > a6.caes[0].pVencer + 0.05, 'monotonicidade falhou');

  // Corrida sem forma -> ok: false, falta: 'form'
  const semF = Object.keys(banco.corridas).map((k) => banco.corridas[k]).find((x) => !(x.fontes && x.fontes.form));
  const aSem = M.analisar(semF, acessoPadrao);
  assert.strictEqual(aSem.ok, false);
  assert.strictEqual(aSem.falta, 'form');

  // Todos sem base (6 cães idênticos sem histórico): ~16.7% cada; 1 corredor -> pVencer 1
  const corridaIdem = {
    id: '888888', pistaId: '4', pista: 'Monmore', pais: 'GB', data: '2026-11-28', hora: '15:00',
    inicio: u.ukParaUtc('2026-11-28', '15:00'), distancia: 480, grade: 'A8', tipo: 'F',
    fontes: { form: 1 },
    corredores: [1, 2, 3, 4, 5, 6].map((t) => ({ trap: t, dogId: 'id' + t, nome: 'Galgo ' + t, vago: false }))
  };
  const aIdem = M.analisar(corridaIdem, { cao: () => null, runsDe: () => [], pista: () => ({ pais: 'GB' }) });
  assert.strictEqual(aIdem.ok, true);
  varrerObjeto(aIdem, 'todosSemBase');
  aIdem.caes.forEach((d) => assert.ok(Math.abs(d.pVencer - 1 / 6) < 0.02, '6 idênticos: ' + d.pVencer));

  const a1 = M.analisar(corridaIdem, { cao: () => null, runsDe: () => [], fora: [2, 3, 4, 5, 6] });
  assert.strictEqual(a1.caes[0].pVencer, 1);
  assert.deepStrictEqual(a1.matriz, { 1: {} });
  assert.deepStrictEqual(a1.melhoresConfrontos, []);
});

// 6. Fuzz de entradas hostis/quebradas e verificação dos números de G.motor.sobre contra a bancada
teste('6. fuzz de entradas malformadas nunca lança nem gera NaN; G.motor.sobre bate com a bancada', () => {
  const hostis = [
    null, undefined, {}, { id: '__proto__', corredores: 'x' },
    { id: '1', fontes: { form: 1 }, distancia: null, grade: 'HP', handicap: true, tipo: 'H',
      corredores: [{ trap: 1, dogId: 'a', nome: '' }, { trap: 1, dogId: 'dup' }, { trap: 9, dogId: 'x' }, { trap: 2, vago: true }, { trap: 3, dogId: 'b', naoCorre: true }, { trap: 4, dogId: 'c', previsaoRP: 'NaN', brt: -5 }] }
  ];
  const acessoHostil = {
    cao: (id) => id === 'a' ? { id: 'a', nascimento: 'data-ruim', sexo: 'B', cio: '2026-10-01' } : null,
    runsDe: (id) => id === 'a' ? [null, 'x', { inicio: NaN }, { inicio: 1, data: '2026-10-01', pistaId: '4', dist: 480, estado: 'correu', calc: 29.9, obs: 'Crd1,'.repeat(200) }] : [],
    fora: [99, -1, 'constructor', null]
  };
  hostis.forEach((h, i) => {
    const r = M.analisar(h, acessoHostil);
    varrerObjeto(r, 'hostil[' + i + ']');
    const cf = M.explicar(r, 1, 4);
    varrerObjeto(cf, 'explicarHostil[' + i + ']');
  });

  // Confere G.motor.sobre contra a bancada real
  const av = require('../../ferramentas/avaliacao/avaliar.js');
  const cand = require('../../ferramentas/modelo/candidato_painel.js');
  const medido = av.avaliar(cand, av.carregarDados());
  const txtSobre = JSON.stringify(M.sobre);
  assert.ok(txtSobre.includes(medido.t1.todos.rmse.toFixed(3)), 'RMSE da bancada em sobre');
  assert.ok(txtSobre.includes((medido.t1.todos.fracZ1 * 100).toFixed(1) + '%'), 'cobertura ±1σ em sobre');
  assert.ok(txtSobre.includes((medido.t2.nucleo.candidato.acerto * 100).toFixed(1) + '%'), 'acerto T2 núcleo em sobre');
  assert.ok(txtSobre.includes((medido.t2.nucleo.referencias.r3.acerto * 100).toFixed(1) + '%'), 'acerto mercado em sobre');
});

// 7. ritmoRun, resumoRuns e classificação de desgaste na reta ("Fumante" vs "Forte na reta") em UK e AUS
teste('7. ritmoRun e resumoRuns tratam bndPos (UK) e pir (AUS) corretamente e classificam Fumante / Forte na reta', () => {
  // UK: bndPos tem apenas as curvas antes da chegada
  const ukRec = M.ritmoRun({ pistaId: '4', curvas: '5432', pos: 1 });
  assert.strictEqual(ukRec.c1, 5);
  assert.strictEqual(ukRec.ultCurva, 2);
  assert.strictEqual(ukRec.rec, 4);
  assert.strictEqual(ukRec.desgaste, -1);

  // UK: ponteiro que entrega na reta final
  const ukFum = M.ritmoRun({ pistaId: '4', curvas: '1123', pos: 5 });
  assert.strictEqual(ukFum.rec, -4);
  assert.strictEqual(ukFum.desgaste, 2);

  // AUS: pir com 3 dígitos cujo último coincide com a chegada (2ª curva -> 2º; chegada -> 6º)
  const ausFum = M.ritmoRun({ pistaId: 'au:hobart', curvas: '226', pos: 6 });
  assert.strictEqual(ausFum.c1, 2);
  assert.strictEqual(ausFum.ultCurva, 2);
  assert.strictEqual(ausFum.rec, -4);
  assert.strictEqual(ausFum.desgaste, 4);

  // AUS: pir de 1 único dígito igual à chegada = sem parcial intermediária
  assert.strictEqual(M.ritmoRun({ pistaId: 'au:angle-park', curvas: '3', pos: 3 }), null);

  const resumoFumante = M.resumoRuns([
    { pistaId: '4', estado: 'correu', trial: false, calc: 29.80, split: 4.12, curvas: '1123', pos: 5 },
    { pistaId: '4', estado: 'correu', trial: false, calc: 29.90, split: 4.15, curvas: '1223', pos: 5 },
    { pistaId: '4', estado: 'correu', trial: false, calc: 29.75, split: 4.10, curvas: '2223', pos: 4 }
  ]);
  assert.strictEqual(resumoFumante.fumante, true);
  assert.strictEqual(resumoFumante.forteFim, false);
  assert.ok(resumoFumante.desgasteMed >= 1.5);

  const resumoForte = M.resumoRuns([
    { pistaId: '4', estado: 'correu', trial: false, calc: 29.50, split: 4.35, curvas: '5543', pos: 2 },
    { pistaId: '4', estado: 'correu', trial: false, calc: 29.48, split: 4.32, curvas: '4433', pos: 1 }
  ]);
  assert.strictEqual(resumoForte.forteFim, true);
  assert.strictEqual(resumoForte.fumante, false);
  assert.ok(resumoForte.desgasteMed <= -1.0);
});

// 8. Vazamento 12:00 UTC em corridas noturnas de WA (GAL-15), guarda de trap > 8 na AUS (GAL-04) e exclusão de calcBruto (GAL-12)
teste('8. corridas noturnas de WA excluem formEntries da própria data (12:00 UTC), AUS bloqueia trap > 8 e calcBruto não entra em nComp', () => {
  // Cannington às 22:00 AWST de 2026-12-02 = 2026-12-02T14:00:00Z (> 12:00:00Z!)
  const iniWa = Date.parse('2026-12-02T14:00:00.000Z');
  const runsWa = [
    { chave: 'mesmo-dia', data: '2026-12-02', hora: '12:00', inicio: Date.parse('2026-12-02T12:00:00.000Z'), pistaId: 'au:cannington', dist: 520, estado: 'correu', calc: 29.50, tempoVenc: 29.50, pos: 1, trial: false, tipo: 'F', fonte: 'form' },
    { chave: 'anterior-1', data: '2026-11-25', hora: '12:00', inicio: Date.parse('2026-11-25T12:00:00.000Z'), pistaId: 'au:cannington', dist: 520, estado: 'correu', calc: 30.20, tempoVenc: 29.95, pos: 4, trial: false, tipo: 'F', fonte: 'form' },
    { chave: 'anterior-2', data: '2026-11-18', hora: '12:00', inicio: Date.parse('2026-11-18T12:00:00.000Z'), pistaId: 'au:cannington', dist: 520, estado: 'correu', calc: 30.24, tempoVenc: 30.00, pos: 3, trial: false, tipo: 'F', fonte: 'form' }
  ];
  const corWa = {
    id: 'au:wa_noite', pistaId: 'au:cannington', pista: 'Cannington', pais: 'AUS', data: '2026-12-02', hora: '22:00',
    inicio: iniWa, distancia: 520, grade: 'G5', tipo: 'F', fontes: { form: 1 },
    corredores: [
      { trap: 1, dogId: 'au:w1', nome: 'WA Dog One', vago: false, naoCorre: false },
      { trap: 2, dogId: 'au:w2', nome: 'WA Dog Two', vago: false, naoCorre: false },
      // Reserva legada em cache com trap 9 e naoCorre=false: modelo deve forçar fora=true!
      { trap: 9, dogId: 'au:w9', nome: 'WA Reserve Nine', vago: false, reserva: true, naoCorre: false }
    ]
  };
  const anWa = M.analisar(corWa, {
    cao: (id) => ({ id, nome: id, pais: 'AUS' }),
    runsDe: (id) => id === 'au:w1' ? runsWa : runsWa.slice(1),
    pista: () => ({ id: 'au:cannington', nome: 'Cannington', pais: 'AUS' })
  });
  const d1 = anWa.caes.find((d) => d.trap === 1);
  const d9 = anWa.caes.find((d) => d.trap === 9);
  assert.strictEqual(d1.nComp, 2, 'Run de 2026-12-02 12:00 UTC não pode vazar para corrida noturna da mesma data em WA');
  assert.strictEqual(d1.melhor, 30.20);
  assert.strictEqual(d9.fora, true, 'Trap 9 na Austrália jamais pode ficar ativo na simulação');
  assert.strictEqual(anWa.caes.filter((d) => !d.fora).length, 2);

  // GBGB calcBruto=true não entra nas comparáveis de _prever
  const prBruto = M._prever({ id: 'gb1' }, [
    { chave: 'bruto', data: '2026-11-25', hora: '19:00', inicio: 2000, pistaId: '4', dist: 480, estado: 'correu', calc: 28.40, calcBruto: true, trial: false, tipo: 'F' },
    { chave: 'ajustado', data: '2026-11-18', hora: '19:00', inicio: 1000, pistaId: '4', dist: 480, estado: 'correu', calc: 29.10, calcBruto: false, trial: false, tipo: 'F' }
  ], { pistaId: '4', dist: 480, tipo: 'F', data: '2026-11-28', inicio: 5000, trap: 1, pais: 'GB' });
  assert.strictEqual(prBruto.nComp, 1);
  assert.strictEqual(prBruto.melhor, 29.10);
});

// 9. Calibração de sigma na simulação AUS (6a / GAL-02): UK 100% invariante, AUS preserva mu/ordem determinística e reduz sobreconfiança
teste('9. FATOR_SIGMA_SIM_AUS calibra simulação AUS sem alterar mu nem ordem determinística e mantém UK 100% inalterado', () => {
  assert.strictEqual(M.FATOR_SIGMA_SIM_AUS, 1.90);
  const fatorOrig = M.FATOR_SIGMA_SIM_AUS;
  try {
    // (a) UK/IRE: 0.00 delta byte a byte nas 17 corridas reais com forma
    const snapUkCal = corridasComForma.map((c) => JSON.stringify(M.analisar(c, acessoPadrao)));
    M.FATOR_SIGMA_SIM_AUS = 1.0;
    const snapUkSem = corridasComForma.map((c) => JSON.stringify(M.analisar(c, acessoPadrao)));
    assert.deepStrictEqual(snapUkCal, snapUkSem, 'UK/IRE teve alteração com FATOR_SIGMA_SIM_AUS');

    // (b) AUS: mu, base, sigma individual e ordem determinística 1..8 permanecem 100% idênticos, mas sobreconfiança cai
    const iniAus = Date.parse('2026-12-02T09:00:00.000Z');
    const mkRunsAus = (baseCalc) => [0, 1, 2, 3].map((k) => ({
      chave: 'au_' + baseCalc + '_' + k, data: '2026-11-' + String(24 - k * 5).padStart(2, '0'), hora: '12:00',
      inicio: iniAus - (k + 1) * 5 * 86400000, pistaId: 'au:meadows', dist: 525, estado: 'correu',
      trap: 2, calc: baseCalc + k * 0.03, tempoVenc: 29.90, pos: k < 2 ? 2 : 3, trial: false, tipo: 'F', fonte: 'form'
    }));
    const corAus = {
      id: 'au:calib_8box', pistaId: 'au:meadows', pista: 'The Meadows', pais: 'AUS', data: '2026-12-02', hora: '20:00',
      inicio: iniAus, distancia: 525, grade: 'G5', tipo: 'F', fontes: { form: 1 },
      corredores: [1, 2, 3, 4, 5, 6, 7, 8].map((t) => ({ trap: t, dogId: 'au:c' + t, nome: 'Aus ' + t, vago: false, naoCorre: false }))
    };
    const acAus = {
      cao: (id) => ({ id, nome: id, pais: 'AUS' }),
      runsDe: (id) => mkRunsAus(29.85 + (Number(id.replace('au:c', '')) - 1) * 0.11),
      pista: () => ({ id: 'au:meadows', nome: 'The Meadows', pais: 'AUS' })
    };

    M.FATOR_SIGMA_SIM_AUS = 1.0;
    const anSem = M.analisar(corAus, acAus);
    M.FATOR_SIGMA_SIM_AUS = fatorOrig;
    const anCal = M.analisar(corAus, acAus);

    assert.deepStrictEqual(anCal.caes.map((d) => d.mu), anSem.caes.map((d) => d.mu), 'mu AUS mudou');
    assert.deepStrictEqual(anCal.caes.map((d) => d.sigma), anSem.caes.map((d) => d.sigma), 'sigma individual AUS mudou');
    const ordMuSem = anSem.caes.slice().sort((a, b) => a.mu - b.mu || a.trap - b.trap).map((d) => d.trap);
    const ordMuCal = anCal.caes.slice().sort((a, b) => a.mu - b.mu || a.trap - b.trap).map((d) => d.trap);
    assert.deepStrictEqual(ordMuCal, ordMuSem, 'ordem determinística 1..8 por mu mudou');
    assert.deepStrictEqual(anCal.ranking, [1, 2, 3, 4, 5, 6, 7, 8]);
    assert.ok(anCal.caes[0].pVencer < anSem.caes[0].pVencer - 0.05, 'pVencer do favorito AUS deve reduzir sobreconfiança');
    assert.ok(anCal.matriz[1][8] > 0.5 && anCal.matriz[1][8] < anSem.matriz[1][8], 'matriz AvB AUS deve suavizar extremo sem inverter favorito');
  } finally {
    M.FATOR_SIGMA_SIM_AUS = fatorOrig;
  }
});

console.log('\ndesempenho: analisar() média ' + tempoMedioMs.toFixed(2) + ' ms | pior caso ' + piorMs.toFixed(2) + ' ms | pares explicados: ' + totalParesExplicados);
console.log('RESUMO: ' + (feitos + falhas.length) + ' testes, ' + feitos + ' ok, ' + falhas.length + ' falha(s)');
process.exitCode = falhas.length ? 1 : 0;
