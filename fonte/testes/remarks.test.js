/* Testes do leitor de observações de corrida (fonte/motor/remarks.js).
   Uso: node fonte/testes/remarks.test.js [pasta com capturas .json]      (ou variável GALGOS_CAP)
   Sem pasta, valem os dados fixos abaixo (casos de mesa e o vocabulário real, extraído das capturas em 2026-11-27);
   se a pasta existir (a informada ou a padrão do projeto), todas as observações são extraídas de novo e conferidas:
   nenhuma lança, cobertura do vocabulário, taxa de corridas com problema (45% na calibração) e contagem de
   ocorrências igual à do script da calibração.
   As capturas são apenas lidas como JSON: nada que venha delas é executado. Sai com código 1 se algo falhar. */
'use strict';
var assert = require('assert');
var fs = require('fs');
var path = require('path');

require('../motor/util.js');
require('../motor/remarks.js');
var G = globalThis.G;
var R = G.motor.remarks;
var ler = R.ler;

var CAP_PADRAO = require('path').resolve(__dirname, '..', '..', 'amostras', 'capturas');
var CATEGORIAS = ['largada', 'posicao', 'lideranca', 'problema', 'final', 'outro'];
var EFEITOS = ['positivo', 'negativo', 'neutro'];
var LOCAIS = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8', 'largada', 'subida', 'reta_final', '1/4', '1/2', '3/4'];
var COBERTURA_MINIMA = 0.97;
var TAXA_CALIBRACAO = 45.0;   // % de corridas não-trial com problema de trânsito (analise/calibracao/saida_q4.txt: 465 de 1033)

// ---------- dados fixos ----------
/* Vocabulário real: cada token (entre vírgulas) das observações abreviadas das capturas e quantas vezes aparece.
   1238 strings não vazias (closeUpCmnt das formas e das fichas, withdrawreason dos resultados), 2827 tokens, 212 distintos. */
var VOCABULARIO_REAL =
  'Mid:452|SAw:309|W:252|Rls:153|Crd1:150|MsdBrk:149|RnOn:139|EP:135|EvCh:112|QAw:90|Rls-Mid:63|Mid-Rls:52|Crd3:47|Mid-W:39|ALd:38|Crd1/4:30|Crd2:24|' +
  'ClrRn:23|FnWll:23|LdNrLn:21|Ld1:18|Crd1&2:15|VSAw:15|Ld4:14|Blk1:13|Crd1&1/4:13|HldOn:13|Crd4:12|Fcd-Ck1:12|Ld3:11|(HT):10|Crd1&3:10|Ld2:10|EvAw:9|' +
  'LdRnIn:8|Bmp1:7|CrdRnIn:7|CrdRnUp:7|CrdStt&1:7|Ld1-NrLn:7|Ld1/2:7|StmbStt:7|Crd3/4:6|CrdStt:6|LckdEP:6|Ld-1/2:6|Crd1&4:5|Crd1&RnIn:5|Crd1/2:5|' +
  'Fcd-Ck3:5|Ld-3:5|Ld-NrLn:5|Blk3:4|Crd1/4&2:4|Crd2&3:4|Fcd-Ckd1:4|Ld-4:4|A2nd:3|Blk&Fell1:3|Crd1&2&3:3|Crd1/4&3:3|Crd3&4:3|DrewClr:3|Fcd-Ck&Blk2:3|' +
  'Fcd-Ck1/2:3|Lame:3|Ld-RnIn:3|Ld3-4:3|Ld3/4:3|Ld4-NrLn:3|Ld6:3|SnLd:3|A3rd:2|Blk&Stmb1:2|Blk1/2:2|Blk2:2|Crd:2|Crd&Fcd-Ck1:2|Crd1&1/2:2|Crd1&2&4:2|' +
  'Crd1&3/4:2|Crd3/4&4:2|CrdRnUp&1:2|CrdRnUp&1&2:2|CrdRnUp&2:2|FAw:2|Fcd-Ck&Crd1:2|Fcd-Ck2:2|Fcd-Ck4:2|Fcd-CkNrLn:2|Fcd-CkRnIn:2|Fcd-CkRnUp:2|Fcd-Ckd2:2|' +
  'HitRls1:2|HitRls2:2|Ld-1:2|Ld1-1/2:2|Ld1-4:2|Ld2-NrLn:2|MidRnIn:2|NnArrvl:2|NvrShwd:2|RlsRnIn:2|SltCrd 1/2:2|SnLd-RnIn:2|ToRls:2|VQAw:2|2ndFr1-4:1|' +
  'AHandy:1|Awk2:1|Bd1/4:1|Blk&FellStt:1|Blk1/4:1|Blk4:1|Bmp1&1/4:1|Bmp5:1|ByStwds:1|Chl&Crd4:1|Chl1/2:1|Chl3:1|ChlNrLn:1|ChlRnIn:1|ChlTo1:1|Ckd1:1|' +
  'Cm,Agn(HT):1|CmAgn:1|Crd&Fcd-Ck3:1|Crd&Fell4:1|Crd&Ld1-NrLn:1|Crd&Ld3/4:1|Crd&Ld4:1|Crd&Stmb1/4:1|Crd&VW2:1|Crd1&1/4&3:1|Crd1&1/4&4:1|Crd1&1/4&RnIn:1|' +
  'Crd1&2&3&4:1|Crd1/4&2&3:1|Crd1/4&3&4:1|Crd2&3&4:1|Crd2&4:1|Crd3&RnIn:1|Crd4&RnIn:1|Crd5:1|CrdRnUp&1&1/4:1|CrdRnUp&1/2&3:1|CrdRnUp&1/4&2:1|' +
  'CrdRnUp&2&3&3/4:1|CrdStt&1&1/4:1|CrdStt&1/4&2:1|CrdStt&RnUp:1|CrdW1:1|CutIn1:1|DrewClr1:1|Fcd-Ck&Bmp1:1|Fcd-Ck&Crd1/4:1|Fcd-Ck3/4:1|Fcd-Ck3/4&4:1|' +
  'Fcd-Ckd1&3:1|Fcd-Ckd3:1|FcdW1/2:1|FcdW2:1|Fdd:1|GngWll:1|HitRls:1|Imp1:1|Imp3:1|ImpRnIn:1|In Season:1|KO1:1|Ld-1/4:1|Ld-3/4:1|Ld-5:1|Ld-CghtNrLn:1|' +
  'Ld1-2:1|Ld1-Crd3:1|Ld1-RnIn:1|Ld1/2-CrdRnIn:1|Ld1/2-NrLn:1|Ld1/4:1|Ld1/4-4:1|Ld1/4-NrLn:1|Ld2-3:1|Ld2-4:1|Ld2-CrdRnIn:1|Ld3-5:1|Ld4-CrdNrLn:1|Ld5:1|' +
  'LdRnUp:1|LdTo1:1|Mid1:1|MidRnUp:1|MidToWide:1|MsdTrbl:1|Non Arrival:1|RanOn:1|RlsToMid:1|RnW2:1|SltCrd&Ld1:1|Sn2nd:1|StmbSltStt:1|StmbTrps:1|StydWll:1|' +
  'VW:1|VW1-2:1|VW1/4:1|VW2:1|WRnIn:1|WRnUp:1|WRnUp&RnIn:1|Wide:1|WtVartn:1';

/* Os 6 comentários de resultado que as capturas trazem: abreviado (withdrawreason) e por extenso (comment). */
var PARES_RESULTADO = [
  ['Wide,Ld1', 'wide, led first'],
  ['Rls,SAw,RanOn', 'rails, slow away, ran on'],
  ['Mid,EP,LdTo1', 'middle, early pace, led to first'],
  ['MidToWide,ChlTo1', 'middle to wide, challenged to first'],
  ['RlsToMid,VSAw,SltCrd 1/2', 'rails to middle, very slow away, slightly crowded half'],
  ['Mid,SltCrd 1/2', 'middle, slightly crowded half']
];

/* Casos de mesa: texto, estilo, largada, liderou, nº de problemas, gravidade, tradução.
   Quase todos são strings reais das capturas; os últimos são grafias previstas e um token inventado. */
var MESA = [
  ['Rls,SAw,Crd1&3,RnOn', 'rails', 'lenta', false, 1, 2, 'correu por dentro, junto à cerca; largou devagar; apertado nas curvas 1 e 3; veio forte no fim'],
  ['Rls,Ld1-1/2,Crd3/4&4', 'rails', 'normal', true, 1, 2, 'correu por dentro, junto à cerca; liderou da curva 1 até a metade; apertado a 3/4 do percurso e na curva 4'],
  ['QAw,Mid,ALd', 'meio', 'rapida', true, 0, 0, 'largou rápido; correu pelo meio da pista; liderou de ponta a ponta'],
  ['QAw,Mid,HldOn', 'meio', 'rapida', true, 0, 0, 'largou rápido; correu pelo meio da pista; segurou a ponta até o fim'],
  ['SAw,W,Blk&Fell1', 'aberto', 'lenta', false, 2, 4, 'largou devagar; correu aberto, por fora; bloqueado e caiu na curva 1'],
  ['W,SAw,SltCrd&Ld1', 'aberto', 'lenta', true, 1, 0.5, 'correu aberto, por fora; largou devagar; levemente apertado e assumiu a ponta na curva 1'],
  ['Rls,Blk&Stmb1', 'rails', 'normal', false, 2, 4, 'correu por dentro, junto à cerca; bloqueado e tropeçou na curva 1'],
  ['CrdStt&1', null, 'normal', false, 1, 2, 'apertado na largada e na curva 1'],
  ['CrdRnUp&1&1/4,Imp3', null, 'normal', false, 2, 4, 'apertado na reta inicial, na curva 1 e a 1/4 do percurso; atrapalhado na curva 3'],
  ['CrdRnUp&2&3&3/4', null, 'normal', false, 1, 4, 'apertado na reta inicial, na curva 2, na curva 3 e a 3/4 do percurso'],
  ['EP,Rls-Mid,Crd1&1/4,Ld3-4', 'meio', 'rapida', true, 1, 2, 'mostrou velocidade no início; correu da cerca para o meio; apertado na curva 1 e a 1/4 do percurso; liderou da curva 3 até a curva 4'],
  ['Mid,QAw,Ld-1/4,Ld3', 'meio', 'rapida', true, 0, 0, 'correu pelo meio da pista; largou rápido; liderou até 1/4 do percurso; assumiu a ponta na curva 3'],
  ['SAw,W,LdNrLn', 'aberto', 'lenta', true, 0, 0, 'largou devagar; correu aberto, por fora; assumiu a ponta perto da chegada'],
  ['QAw,Ld-NrLn', null, 'rapida', true, 0, 0, 'largou rápido; liderou até perto da chegada'],
  ['Mid,Ld1-NrLn', 'meio', 'normal', true, 0, 0, 'correu pelo meio da pista; liderou da curva 1 até perto da chegada'],
  ['W,VQAw,Ld-CghtNrLn', 'aberto', 'rapida', true, 0, 0, 'correu aberto, por fora; largou muito rápido; liderou até perto da chegada, onde foi alcançado'],
  ['Ld1/2-CrdRnIn', null, 'normal', true, 1, 1, 'liderou da metade até a reta final, onde foi apertado'],
  ['Ld1-Crd3', null, 'normal', true, 1, 1, 'liderou da curva 1 até a curva 3, onde foi apertado'],
  ['Crd&Ld1-NrLn', null, 'normal', true, 1, 1, 'apertado na curva 1 e liderou da curva 1 até perto da chegada'],
  ['Rls,Chl&Crd4,LdRnIn', 'rails', 'normal', true, 1, 1, 'correu por dentro, junto à cerca; desafiou o líder e foi apertado na curva 4; assumiu a ponta na reta final'],
  ['W,EP,SnLd-RnIn', 'aberto', 'rapida', true, 0, 0, 'correu aberto, por fora; mostrou velocidade no início; logo assumiu a ponta e liderou até a reta final'],
  ['Rls,Crd1,HitRls,Bd1/4', 'rails', 'normal', false, 3, 5, 'correu por dentro, junto à cerca; apertado na curva 1; bateu na cerca; derrubado a 1/4 do percurso'],
  ['Mid,Crd2,Blk3', 'meio', 'normal', false, 2, 3, 'correu pelo meio da pista; apertado na curva 2; bloqueado na curva 3'],
  ['Blk&FellStt', null, 'normal', false, 2, 4, 'bloqueado e caiu na largada'],
  ['StmbSltStt', null, 'normal', false, 1, 0.5, 'tropeçou de leve na largada'],
  ['StmbStt,W,(HT)', 'aberto', 'normal', false, 1, 2, 'tropeçou na largada; correu aberto, por fora; tempo cronometrado à mão'],
  ['StmbTrps,RlsRnIn', null, 'normal', false, 1, 2, 'tropeçou na saída das caixas; junto à cerca na reta final'],
  ['QAw,Mid,Ld-3/4,Cm,Agn(HT)', 'meio', 'rapida', true, 0, 0, 'largou rápido; correu pelo meio da pista; liderou até 3/4 do percurso; reagiu depois de ser ultrapassado (tempo cronometrado à mão)'],
  ['Rls-Mid,Fcd-Ck1,RnOn,(HT)', 'meio', 'normal', false, 1, 1, 'correu da cerca para o meio; forçado a frear na curva 1; veio forte no fim; tempo cronometrado à mão'],
  ['SAw,Fcd-Ckd1&3', null, 'lenta', false, 1, 2, 'largou devagar; forçado a frear nas curvas 1 e 3'],
  ['Fcd-Ck&Blk2', null, 'normal', false, 2, 3, 'forçado a frear e bloqueado na curva 2'],
  ['Crd&Fcd-Ck1', null, 'normal', false, 2, 2, 'apertado e forçado a frear na curva 1'],
  ['Fcd-Ck&Bmp1', null, 'normal', false, 2, 2, 'forçado a frear e levou um tranco na curva 1'],
  ['Crd&VW2', null, 'normal', false, 1, 1, 'apertado e muito aberto na curva 2'],
  ['Mid-W,VW2', 'aberto', 'normal', false, 0, 0, 'correu do meio para fora; muito aberto na curva 2'],
  ['SAw,VW1-2', null, 'lenta', false, 0, 0, 'largou devagar; muito aberto da curva 1 até a curva 2'],
  ['EP,W,VW', 'aberto', 'rapida', false, 0, 0, 'mostrou velocidade no início; correu aberto, por fora; correu muito aberto, bem por fora'],
  ['WRnUp&RnIn', null, 'normal', false, 0, 0, 'aberto na reta inicial e na reta final'],
  ['QAw,Mid,ToRls,ALd', 'meio', 'rapida', true, 0, 0, 'largou rápido; correu pelo meio da pista; buscou a cerca; liderou de ponta a ponta'],
  ['Rls-Mid,EP,2ndFr1-4', 'meio', 'rapida', false, 0, 0, 'correu da cerca para o meio; mostrou velocidade no início; em 2º da curva 1 até a curva 4'],
  ['Mid,A2nd', 'meio', 'normal', false, 0, 0, 'correu pelo meio da pista; correu sempre em 2º'],
  ['VSAw,EP,Rls-Mid', 'meio', 'muito_lenta', false, 0, 0, 'largou muito devagar; mostrou velocidade no início; correu da cerca para o meio'],
  ['SAw,Mid-W,LckdEP', 'aberto', 'lenta', false, 0, 0, 'largou devagar; correu do meio para fora; faltou velocidade no início'],
  ['MsdBrk,EvCh', null, 'lenta', false, 0, 0, 'largou atrasado; teve todas as chances'],
  ['SAw,Rls,MsdTrbl,RnOn', 'rails', 'lenta', false, 0, 0, 'largou devagar; correu por dentro, junto à cerca; escapou da confusão; veio forte no fim'],
  ['W,ClrRn', 'aberto', 'normal', false, 0, 0, 'correu aberto, por fora; teve corrida limpa, sem trânsito'],
  ['EvAw,Mid,Crd2,NvrShwd', 'meio', 'normal', false, 1, 1, 'largou junto com os outros; correu pelo meio da pista; apertado na curva 2; nunca apareceu na disputa'],
  ['Lame', null, 'normal', false, 0, 0, 'retirado por estar manco'],
  ['Non Arrival', null, 'normal', false, 0, 0, 'retirado: não compareceu'],
  ['In Season', null, 'normal', false, 0, 0, 'retirada por estar no cio'],
  ['QAw,Ld-RnIn,Crd', null, 'rapida', true, 1, 1, 'largou rápido; liderou até a reta final; apertado'],
  ['Mid,HitRls1,LdRnIn', 'meio', 'normal', true, 1, 2, 'correu pelo meio da pista; bateu na cerca na curva 1; assumiu a ponta na reta final'],
  ['Mid,EP,Ld-1,FcdW2', 'meio', 'rapida', true, 1, 1, 'correu pelo meio da pista; mostrou velocidade no início; liderou até a curva 1; forçado a abrir na curva 2'],
  ['SAw,Mid,KO1', 'meio', 'lenta', false, 1, 2, 'largou devagar; correu pelo meio da pista; derrubado na curva 1'],
  ['SAw,EP,Mid', 'meio', 'lenta', false, 0, 0, 'largou devagar; mostrou velocidade no início; correu pelo meio da pista'],
  // abreviação dos resultados (Wide, RanOn, To, espaço antes da fração)
  ['Wide,Ld1', 'aberto', 'normal', true, 0, 0, 'correu aberto, por fora; assumiu a ponta na curva 1'],
  ['Rls,SAw,RanOn', 'rails', 'lenta', false, 0, 0, 'correu por dentro, junto à cerca; largou devagar; veio forte no fim'],
  ['Mid,EP,LdTo1', 'meio', 'rapida', true, 0, 0, 'correu pelo meio da pista; mostrou velocidade no início; liderou até a curva 1'],
  ['MidToWide,ChlTo1', 'aberto', 'normal', false, 0, 0, 'correu do meio para fora; desafiou o líder até a curva 1'],
  ['RlsToMid,VSAw,SltCrd 1/2', 'meio', 'muito_lenta', false, 1, 0.5, 'correu da cerca para o meio; largou muito devagar; levemente apertado na metade do percurso'],
  // por extenso
  ['rails to middle, very slow away, slightly crowded half', 'meio', 'muito_lenta', false, 1, 0.5, 'correu da cerca para o meio; largou muito devagar; levemente apertado na metade do percurso'],
  ['wide, led first', 'aberto', 'normal', true, 0, 0, 'correu aberto, por fora; assumiu a ponta na curva 1'],
  // grafias previstas (sem ocorrência nas capturas) e token inventado
  ['BdlyCrd2', null, 'normal', false, 1, 2, 'muito apertado na curva 2'],
  ['Mid,XyzAbc3,Crd1', 'meio', 'normal', false, 1, 1, 'correu pelo meio da pista; XyzAbc3; apertado na curva 1']
];

// ---------- mini-estrutura de teste ----------
var total = 0;
var falhas = [];
var notas = [];
function teste(nome, fn) {
  total++;
  try {
    fn();
    console.log('  ok      ' + nome);
  } catch (e) {
    falhas.push(nome);
    console.log('  FALHOU  ' + nome);
    console.log('          ' + String((e && e.message) || e).split('\n').slice(0, 14).join('\n          '));
  }
}

/** Confere a forma de uma leitura (seção 4 do contrato) e a coerência entre os campos. */
function conferirForma(l, ctx) {
  assert.ok(l && typeof l === 'object', ctx + ': não devolveu objeto');
  assert.deepStrictEqual(Object.keys(l).sort(), ['bruto', 'estilo', 'gravidade', 'largada', 'liderou', 'limpa', 'problemas', 'pt', 'tokens'], ctx + ': chaves da leitura');
  assert.strictEqual(typeof l.bruto, 'string', ctx + ': bruto');
  assert.ok(Array.isArray(l.tokens), ctx + ': tokens');
  l.tokens.forEach(function (t, i) {
    var c = ctx + ': token ' + i + ' (' + String(t && t.txt).slice(0, 30) + ')';
    assert.ok(t && typeof t === 'object', c);
    Object.keys(t).forEach(function (k) { assert.ok(['txt', 'base', 'categoria', 'pt', 'efeito', 'onde', 'intensidade'].indexOf(k) >= 0, c + ': campo inesperado ' + k); });
    assert.ok(typeof t.txt === 'string' && t.txt !== '', c + ': txt');
    assert.ok(typeof t.base === 'string' && t.base !== '', c + ': base');
    assert.ok(CATEGORIAS.indexOf(t.categoria) >= 0, c + ': categoria ' + t.categoria);
    assert.ok(typeof t.pt === 'string' && t.pt !== '', c + ': pt');
    assert.ok(EFEITOS.indexOf(t.efeito) >= 0, c + ': efeito ' + t.efeito);
    if ('onde' in t) {
      assert.ok(Array.isArray(t.onde), c + ': onde');
      t.onde.forEach(function (o) { assert.ok(LOCAIS.indexOf(o) >= 0, c + ': local ' + o); });
    }
    if (t.categoria === 'problema') {
      assert.ok(Array.isArray(t.onde), c + ': problema sem onde');
      assert.ok([0.5, 1, 2].indexOf(t.intensidade) >= 0, c + ': intensidade ' + t.intensidade);
      assert.strictEqual(t.efeito, 'negativo', c + ': problema tem efeito negativo');
    } else assert.ok(!('intensidade' in t), c + ': intensidade fora de problema');
  });
  assert.ok([null, 'rails', 'meio', 'aberto'].indexOf(l.estilo) >= 0, ctx + ': estilo ' + l.estilo);
  assert.ok([null, 'rapida', 'normal', 'lenta', 'muito_lenta'].indexOf(l.largada) >= 0, ctx + ': largada ' + l.largada);
  assert.strictEqual(l.largada === null, l.tokens.length === 0, ctx + ': largada só é null sem tokens');
  assert.strictEqual(typeof l.liderou, 'boolean', ctx + ': liderou');
  assert.ok(Array.isArray(l.problemas), ctx + ': problemas');
  var gravidade = 0, ocorr = 0;
  l.problemas.forEach(function (p) {
    assert.deepStrictEqual(Object.keys(p).sort(), ['base', 'intensidade', 'onde'], ctx + ': chaves do problema');
    assert.ok(typeof p.base === 'string' && p.base !== '', ctx + ': base do problema');
    assert.ok(Array.isArray(p.onde), ctx + ': onde do problema');
    p.onde.forEach(function (o) { assert.ok(LOCAIS.indexOf(o) >= 0, ctx + ': local ' + o); });
    assert.ok([0.5, 1, 2].indexOf(p.intensidade) >= 0, ctx + ': intensidade ' + p.intensidade);
    gravidade += p.intensidade * Math.max(1, p.onde.length);
    ocorr += Math.max(1, p.onde.length);
  });
  assert.strictEqual(l.gravidade, gravidade, ctx + ': gravidade = soma de intensidade x locais');
  assert.strictEqual(l.limpa, l.problemas.length === 0, ctx + ': limpa');
  assert.strictEqual(l.tokens.some(function (t) { return t.categoria === 'problema'; }), l.problemas.length > 0, ctx + ': token de problema <-> problemas');
  assert.strictEqual(R.ocorrencias(l), ocorr, ctx + ': ocorrencias');
  assert.strictEqual(l.pt, l.tokens.map(function (t) { return t.pt; }).join('; '), ctx + ': pt = partes unidas por "; "');
  assert.strictEqual(typeof JSON.stringify(l), 'string', ctx + ': serializável');
}

/** Um token foi entendido? (o desconhecido devolve o próprio texto como tradução) */
function conhecido(t) { return !(t.categoria === 'outro' && t.pt === t.txt); }

/** Leitura sem o que depende da grafia de origem (bruto e txt), para comparar abreviado x por extenso. */
function essencia(l) {
  return {
    tokens: l.tokens.map(function (t) { var c = {}; Object.keys(t).forEach(function (k) { if (k !== 'txt') c[k] = t[k]; }); return c; }),
    estilo: l.estilo, largada: l.largada, liderou: l.liderou, problemas: l.problemas, gravidade: l.gravidade, limpa: l.limpa, pt: l.pt
  };
}
function repetir(s, n) { return new Array(n + 1).join(s); }
function um(texto) {
  var l = ler(texto);
  assert.strictEqual(l.tokens.length, 1, JSON.stringify(texto) + ' devia ser um token só, veio ' + l.tokens.length);
  return l.tokens[0];
}

/** Contagem de ocorrências de trânsito como no script da calibração (analise/calibracao/lib.py, função trouble). */
var ORACULO_TIPOS = [/Fell/, /KO\d|KO$|KO&/, /(^|[^A-Za-z])Bd\d/, /Blk/, /HitRls/, /Bmp/, /Imp/, /Stmb|Stb/, /Ck/, /FcdW/, /Crd/, /Awk/];
var ORACULO_LOCAL = /^(RnUp|RnIn|Stt|NrLn|W?\d(\/\d)?|\d(\/\d)?-\d(\/\d)?)$/;
function oraculo(obs) {
  var n = 0;
  String(obs || '').split(',').forEach(function (t) {
    var anterior = false;
    t = t.trim();
    if (!t || t === 'MsdTrbl') return;
    t.split('&').forEach(function (s) {
      if (ORACULO_TIPOS.some(function (rx) { return rx.test(s); })) { n++; anterior = true; }
      else if (anterior && ORACULO_LOCAL.test(s)) n++;
      else anterior = false;
    });
  });
  return n;
}

/** Conta tokens de uma lista de strings: total, fora de 'outro', entendidos, e as contagens por token. */
function contarTokens(strings) {
  var r = { strings: 0, tokens: 0, foraDeOutro: 0, entendidos: 0, porToken: {}, outro: {}, bases: {}, comProblema: 0 };
  strings.forEach(function (s) {
    var l = ler(s);
    if (l.tokens.length) r.strings++;
    if (!l.limpa) r.comProblema++;
    l.tokens.forEach(function (t) {
      r.tokens++;
      r.porToken[t.txt] = (r.porToken[t.txt] || 0) + 1;
      if (t.categoria !== 'outro') r.foraDeOutro++;
      else r.outro[t.txt] = { n: ((r.outro[t.txt] || {}).n || 0) + 1, conhecido: conhecido(t) };
      if (conhecido(t)) { r.entendidos++; r.bases[t.base] = t.categoria; }
    });
  });
  return r;
}
function pct(a, b) { return b ? (100 * a / b).toFixed(2) + '%' : '-'; }
function listaOutro(c, limite) {
  return Object.keys(c.outro).sort(function (a, b) { return c.outro[b].n - c.outro[a].n || (a < b ? -1 : 1); }).slice(0, limite)
    .map(function (k) { return k + '×' + c.outro[k].n + (c.outro[k].conhecido ? '' : ' [DESCONHECIDO]'); });
}

// ---------- API e leitura vazia ----------
console.log('Leitor de observações (remarks)');
teste('API: G.motor.remarks exporta ler, ocorrencias e glossario', function () {
  assert.strictEqual(typeof R.ler, 'function');
  assert.strictEqual(typeof R.ocorrencias, 'function');
  assert.ok(Array.isArray(R.glossario) && R.glossario.length > 50);
});
teste('leitura vazia para null, undefined, texto vazio e o que não é string, sem lançar', function () {
  var vazia = { bruto: '', tokens: [], estilo: null, largada: null, liderou: false, problemas: [], gravidade: 0, limpa: true, pt: '' };
  var armadilha = { toString: function () { throw new Error('não era para converter'); }, valueOf: function () { throw new Error('não era para converter'); } };
  [null, undefined, '', '   ', '\t\n', 0, 1, -1.5, NaN, Infinity, true, false, {}, [], ['Crd1'], { length: 3 }, function () {},
    new String('Crd1'), new Date(0), /Crd1/, armadilha, Symbol('Crd1')].forEach(function (v) {
    var l = ler(v);
    assert.deepStrictEqual(l, vazia, 'entrada ' + (typeof v === 'symbol' ? 'symbol' : typeof v === 'object' && v !== null ? Object.prototype.toString.call(v) : JSON.stringify(String(v))));
    conferirForma(l, 'vazia');
  });
  assert.deepStrictEqual(ler(), vazia);
  // texto só com separadores: guarda o que veio em `bruto`, mas a leitura é a vazia
  [',', ' , ,, ', ',,,'].forEach(function (v) {
    var l = ler(v), esperada = JSON.parse(JSON.stringify(vazia));
    esperada.bruto = v.trim();
    assert.deepStrictEqual(l, esperada, 'entrada ' + JSON.stringify(v));
    conferirForma(l, 'só separadores');
  });
  assert.notStrictEqual(ler(null), ler(null), 'cada chamada devolve um objeto novo');
  assert.notStrictEqual(ler(null).tokens, ler(null).tokens);
});
teste('exemplo do contrato: Rls,SAw,Crd1&3,RnOn', function () {
  assert.deepStrictEqual(ler('Rls,SAw,Crd1&3,RnOn'), {
    bruto: 'Rls,SAw,Crd1&3,RnOn',
    tokens: [
      { txt: 'Rls', base: 'Rls', categoria: 'posicao', pt: 'correu por dentro, junto à cerca', efeito: 'neutro' },
      { txt: 'SAw', base: 'SAw', categoria: 'largada', pt: 'largou devagar', efeito: 'negativo' },
      { txt: 'Crd1&3', base: 'Crd', categoria: 'problema', pt: 'apertado nas curvas 1 e 3', efeito: 'negativo', onde: ['c1', 'c3'], intensidade: 1 },
      { txt: 'RnOn', base: 'RnOn', categoria: 'final', pt: 'veio forte no fim', efeito: 'positivo' }
    ],
    estilo: 'rails', largada: 'lenta', liderou: false,
    problemas: [{ base: 'Crd', onde: ['c1', 'c3'], intensidade: 1 }],
    gravidade: 2, limpa: false,
    pt: 'correu por dentro, junto à cerca; largou devagar; apertado nas curvas 1 e 3; veio forte no fim'
  });
});
teste('frases pedidas na tarefa saem exatamente assim', function () {
  assert.strictEqual(um('Crd1').pt, 'apertado na curva 1');
  assert.strictEqual(um('SAw').pt, 'largou devagar');
  assert.strictEqual(um('Ld1-1/2').pt, 'liderou da curva 1 até a metade');
  assert.strictEqual(um('Rls').pt, 'correu por dentro, junto à cerca');
  assert.strictEqual(um('RnOn').pt, 'veio forte no fim');
});

// ---------- casos de mesa ----------
teste('casos de mesa (' + MESA.length + '): estilo, largada, liderou, nº de problemas, gravidade e tradução', function () {
  var erros = [];
  assert.ok(MESA.length >= 30, 'menos de 30 casos de mesa');
  MESA.forEach(function (c) {
    var l = ler(c[0]);
    try {
      conferirForma(l, c[0]);
      assert.strictEqual(l.bruto, c[0], 'bruto');
      assert.strictEqual(l.estilo, c[1], 'estilo');
      assert.strictEqual(l.largada, c[2], 'largada');
      assert.strictEqual(l.liderou, c[3], 'liderou');
      assert.strictEqual(l.problemas.length, c[4], 'nº de problemas');
      assert.strictEqual(l.gravidade, c[5], 'gravidade');
      assert.strictEqual(l.limpa, c[4] === 0, 'limpa');
      assert.strictEqual(l.pt, c[6], 'pt');
    } catch (e) {
      erros.push(JSON.stringify(c[0]) + ' -> ' + String(e.message).split('\n').slice(0, 6).join(' | '));
    }
  });
  assert.strictEqual(erros.length, 0, erros.length + ' caso(s) divergente(s):\n' + erros.join('\n'));
});

// ---------- tokens compostos ----------
teste('compostos: cada token devolve { txt, base, categoria, pt, efeito, onde?, intensidade? }', function () {
  assert.deepStrictEqual(um('Crd1&3'), { txt: 'Crd1&3', base: 'Crd', categoria: 'problema', pt: 'apertado nas curvas 1 e 3', efeito: 'negativo', onde: ['c1', 'c3'], intensidade: 1 });
  assert.deepStrictEqual(um('Ld1-1/2'), { txt: 'Ld1-1/2', base: 'Ld', categoria: 'lideranca', pt: 'liderou da curva 1 até a metade', efeito: 'neutro', onde: ['c1', '1/2'] });
  assert.deepStrictEqual(um('RlsToMid'), { txt: 'RlsToMid', base: 'Rls-Mid', categoria: 'posicao', pt: 'correu da cerca para o meio', efeito: 'neutro' });
  assert.deepStrictEqual(um('Rls-Mid'), { txt: 'Rls-Mid', base: 'Rls-Mid', categoria: 'posicao', pt: 'correu da cerca para o meio', efeito: 'neutro' });
  assert.deepStrictEqual(um('CrdRnIn'), { txt: 'CrdRnIn', base: 'Crd', categoria: 'problema', pt: 'apertado na reta final', efeito: 'negativo', onde: ['reta_final'], intensidade: 1 });
  assert.deepStrictEqual(um('SltCrd1'), { txt: 'SltCrd1', base: 'Crd', categoria: 'problema', pt: 'levemente apertado na curva 1', efeito: 'negativo', onde: ['c1'], intensidade: 0.5 });
  assert.deepStrictEqual(um('Blk&Stmb1'), { txt: 'Blk&Stmb1', base: 'Blk', categoria: 'problema', pt: 'bloqueado e tropeçou na curva 1', efeito: 'negativo', onde: ['c1'], intensidade: 2 });
  assert.deepStrictEqual(ler('Blk&Stmb1').problemas, [{ base: 'Blk', onde: ['c1'], intensidade: 2 }, { base: 'Stmb', onde: ['c1'], intensidade: 2 }]);
  assert.deepStrictEqual(um('Crd3/4&4'), { txt: 'Crd3/4&4', base: 'Crd', categoria: 'problema', pt: 'apertado a 3/4 do percurso e na curva 4', efeito: 'negativo', onde: ['3/4', 'c4'], intensidade: 1 });
  assert.deepStrictEqual(um('(HT)'), { txt: '(HT)', base: '(HT)', categoria: 'outro', pt: 'tempo cronometrado à mão', efeito: 'neutro' });
  assert.deepStrictEqual(um('LdNrLn'), { txt: 'LdNrLn', base: 'Ld', categoria: 'lideranca', pt: 'assumiu a ponta perto da chegada', efeito: 'positivo', onde: ['reta_final'] });
  assert.deepStrictEqual(um('Ld-NrLn'), { txt: 'Ld-NrLn', base: 'Ld', categoria: 'lideranca', pt: 'liderou até perto da chegada', efeito: 'neutro', onde: ['reta_final'] });
  assert.deepStrictEqual(um('MidRnIn'), { txt: 'MidRnIn', base: 'Mid', categoria: 'posicao', pt: 'pelo meio na reta final', efeito: 'neutro', onde: ['reta_final'] });
  // o token com problema é mostrado como problema, mesmo começando por outra palavra
  assert.deepStrictEqual(um('Chl&Crd4'), { txt: 'Chl&Crd4', base: 'Crd', categoria: 'problema', pt: 'desafiou o líder e foi apertado na curva 4', efeito: 'negativo', onde: ['c4'], intensidade: 1 });
  assert.deepStrictEqual(um('Ld1-Crd3'), { txt: 'Ld1-Crd3', base: 'Crd', categoria: 'problema', pt: 'liderou da curva 1 até a curva 3, onde foi apertado', efeito: 'negativo', onde: ['c3'], intensidade: 1 });
  assert.deepStrictEqual(um('Crd&Ld4'), { txt: 'Crd&Ld4', base: 'Crd', categoria: 'problema', pt: 'apertado e assumiu a ponta na curva 4', efeito: 'negativo', onde: ['c4'], intensidade: 1 });
  // entre dois problemas vale o mais forte
  assert.strictEqual(um('Fcd-Ck&Blk2').base, 'Blk');
  assert.strictEqual(um('Crd&Fell4').base, 'Fell');
  assert.strictEqual(um('Crd&Fcd-Ck1').base, 'Crd');
  // 'Cm,Agn(HT)' é um token só, e o texto original fica inteiro para a interface reescrever a string
  var l = ler('QAw,Mid,Ld-3/4,Cm,Agn(HT)');
  assert.deepStrictEqual(l.tokens.map(function (t) { return t.txt; }), ['QAw', 'Mid', 'Ld-3/4', 'Cm,Agn(HT)']);
  assert.deepStrictEqual(l.tokens[3], { txt: 'Cm,Agn(HT)', base: 'CmAgn', categoria: 'final', pt: 'reagiu depois de ser ultrapassado (tempo cronometrado à mão)', efeito: 'positivo' });
  assert.strictEqual(l.tokens.map(function (t) { return t.txt; }).join(','), l.bruto);
});
teste('locais: c1..c6, largada, subida, reta_final e frações (caixas contam como largada; perto da linha, como reta final)', function () {
  [['Crd1', ['c1']], ['Crd2', ['c2']], ['Crd3', ['c3']], ['Crd4', ['c4']], ['Crd5', ['c5']], ['Crd6', ['c6']],
    ['CrdStt', ['largada']], ['StmbTrps', ['largada']], ['CrdRnUp', ['subida']], ['CrdRnIn', ['reta_final']], ['Fcd-CkNrLn', ['reta_final']],
    ['Crd1/4', ['1/4']], ['Crd1/2', ['1/2']], ['Crd3/4', ['3/4']], ['SltCrd 1/2', ['1/2']], ['Crd', []], ['HitRls', []],
    ['CrdStt&1&1/4', ['largada', 'c1', '1/4']], ['CrdRnUp&1/2&3', ['subida', '1/2', 'c3']], ['Crd1&1/4&RnIn', ['c1', '1/4', 'reta_final']],
    ['Blk&FellStt', ['largada']], ['Crd1-3', ['c1', 'c3']]].forEach(function (c) {
    var l = ler(c[0]);
    assert.deepStrictEqual(l.problemas[0].onde, c[1], c[0] + ': onde do problema');
    assert.deepStrictEqual(l.tokens[0].onde, c[1], c[0] + ': onde do token');
  });
  assert.strictEqual(um('CrdRnUp').pt, 'apertado na reta inicial');
  assert.strictEqual(um('StmbTrps').pt, 'tropeçou na saída das caixas');
  assert.strictEqual(um('Fcd-CkNrLn').pt, 'forçado a frear perto da chegada');
  assert.strictEqual(um('Crd1&2&3&4').pt, 'apertado nas curvas 1, 2, 3 e 4');
  assert.strictEqual(um('LdRnUp').pt, 'assumiu a ponta na reta inicial');
  assert.strictEqual(um('Ld1/4-4').pt, 'liderou de 1/4 do percurso até a curva 4');
  assert.strictEqual(um('Ld1/2-NrLn').pt, 'liderou da metade até perto da chegada');
});

// ---------- síntese ----------
teste('conjunto de trânsito igual ao da calibração (e o que NÃO é problema)', function () {
  [['Crd1', 'Crd'], ['SltCrd1', 'Crd'], ['CrdRnUp', 'Crd'], ['CrdStt', 'Crd'], ['CrdRnIn', 'Crd'], ['CrdW1', 'CrdW'], ['Bmp1', 'Bmp'], ['Blk1', 'Blk'],
    ['Imp1', 'Imp'], ['Stmb1', 'Stmb'], ['StmbStt', 'Stmb'], ['StbStt', 'Stmb'], ['Fcd-Ck1', 'Fcd-Ck'], ['Fcd-Ckd1', 'Fcd-Ck'], ['Ckd1', 'Ckd'], ['FcdW2', 'FcdW'],
    ['HitRls', 'HitRls'], ['HitRls1', 'HitRls'], ['Awk2', 'Awk'], ['Fell', 'Fell'], ['KO1', 'KO'], ['Bd1/4', 'Bd'], ['Ld1-Crd3', 'Crd'], ['Chl&Crd4', 'Crd']].forEach(function (c) {
    var l = ler(c[0]);
    assert.strictEqual(l.limpa, false, c[0] + ' é problema de trânsito');
    assert.strictEqual(l.problemas.length, 1, c[0]);
    assert.strictEqual(l.problemas[0].base, c[1], c[0] + ': base');
    assert.strictEqual(l.tokens[0].categoria, 'problema', c[0] + ': categoria');
    assert.strictEqual(oraculo(c[0]) > 0, true, c[0] + ': a calibração também conta');
  });
  ['MsdTrbl', 'ClrRn', 'Lame', 'NnArrvl', 'Non Arrival', 'In Season', 'WtVartn', 'ByStwds', 'SAw', 'MsdBrk', 'VSAw', 'LckdEP', 'QAw', 'EP', 'EvCh', 'NvrShwd', 'Fdd',
    'RnOn', 'VW2', 'RnW2', 'CutIn1', 'ToRls', '(HT)', 'Ld-CghtNrLn', 'Ld1-NrLn', 'ChlNrLn', 'WRnUp&RnIn', 'Mid', 'Rls-Mid', 'ALd', 'A2nd', 'XyzAbc3'].forEach(function (t) {
    var l = ler(t);
    assert.strictEqual(l.limpa, true, t + ' não é problema de trânsito');
    assert.strictEqual(l.gravidade, 0, t);
    assert.notStrictEqual(l.tokens[0].categoria, 'problema', t);
    assert.strictEqual(oraculo(t), 0, t + ': a calibração também não conta');
  });
});
teste('intensidade (0.5 leve, 1 normal, 2 forte) e gravidade = soma de intensidade x nº de locais', function () {
  [['SltCrd1', 0.5], ['Crd1', 1], ['BdlyCrd1', 2], ['BCrd1', 2], ['Bmp1', 1], ['Imp1', 1], ['Fcd-Ck1', 1], ['Ckd1', 1], ['FcdW2', 1], ['Awk2', 1], ['CrdW1', 1],
    ['Blk1', 2], ['Fell', 2], ['KO1', 2], ['HitRls1', 2], ['Stmb1', 2], ['Bd1/4', 2], ['StmbSltStt', 0.5], ['SltBlk1', 0.5], ['BdlyBlk1', 2]].forEach(function (c) {
    assert.strictEqual(ler(c[0]).problemas[0].intensidade, c[1], c[0] + ': intensidade do problema');
    assert.strictEqual(um(c[0]).intensidade, c[1], c[0] + ': intensidade do token');
  });
  [['Crd', 1], ['Crd1', 1], ['Crd1&3', 2], ['Crd1&2&3&4', 4], ['SltCrd1&2', 1], ['Blk1', 2], ['Blk1&2', 4], ['Blk&Fell1', 4], ['Crd1,Blk3', 3], ['SltCrd 1/2', 0.5],
    ['Mid,RnOn', 0], ['Crd1,Crd3,Crd4', 3], ['HitRls', 2], ['BdlyCrd1&2', 4]].forEach(function (c) {
    assert.strictEqual(ler(c[0]).gravidade, c[1], c[0] + ': gravidade');
  });
});
teste('ocorrencias(leitura): conta por local, como a calibração', function () {
  [['Crd1&3', 2], ['Crd', 1], ['Blk&Fell1', 2], ['Crd&Ld4', 1], ['Chl&Crd4', 1], ['Crd&VW2', 1], ['Ld1-Crd3', 1], ['CrdRnUp&2&3&3/4', 4], ['Crd1,Crd3', 2],
    ['Fcd-Ck3/4&4', 2], ['Crd&Stmb1/4', 2], ['CrdStt&RnUp', 2], ['Crd&Fcd-Ck1', 2], ['Fcd-Ckd1&3', 2], ['SltCrd 1/2', 1], ['StmbSltStt', 1], ['Mid,RnOn', 0],
    ['SAw,Rls,MsdTrbl,RnOn', 0], ['Rls,Crd1,HitRls,Bd1/4', 3], ['', 0]].forEach(function (c) {
    assert.strictEqual(R.ocorrencias(ler(c[0])), c[1], c[0]);
    assert.strictEqual(oraculo(c[0]), c[1], c[0] + ': contagem da calibração');
  });
  [null, undefined, 0, 'Crd1', {}, { problemas: null }, { problemas: 'Crd1' }, { problemas: 3 }, { problemas: {} }, { problemas: [] }].forEach(function (v) {
    assert.strictEqual(R.ocorrencias(v), 0, 'entrada estranha: ' + JSON.stringify(v));
  });
  assert.strictEqual(R.ocorrencias({ problemas: [null, {}, { onde: 'c1' }, { onde: [] }, { onde: ['c1', 'c2'] }] }), 5);
});
teste('largada: rápida, normal, lenta, muito lenta; a saída das caixas manda sobre o ritmo (EP)', function () {
  [['QAw', 'rapida'], ['VQAw', 'rapida'], ['FAw', 'rapida'], ['EP', 'rapida'], ['SAw', 'lenta'], ['MsdBrk', 'lenta'], ['LckdEP', 'lenta'], ['VSAw', 'muito_lenta'],
    ['EvAw', 'normal'], ['Mid', 'normal'], ['Crd1', 'normal'], ['StmbStt', 'normal'], ['CrdStt', 'normal'], ['Lame', 'normal'], ['(HT)', 'normal'], ['XyzAbc', 'normal'],
    ['SAw,EP', 'lenta'], ['EP,SAw', 'lenta'], ['VSAw,EP', 'muito_lenta'], ['MsdBrk,EP', 'lenta'], ['EvAw,EP', 'normal'], ['QAw,LckdEP', 'rapida'], ['SAw,VSAw', 'muito_lenta'],
    ['slow away', 'lenta'], ['very slow away', 'muito_lenta'], ['quick away', 'rapida'], ['early pace', 'rapida'], ['missed break', 'lenta'],
    ['', null], ['  ', null], [',,', null], [null, null]].forEach(function (c) {
    assert.strictEqual(ler(c[0]).largada, c[1], JSON.stringify(c[0]));
  });
});
teste('estilo: rails, meio, aberto; na transição vale o destino; posição com local não define estilo', function () {
  [['Rls', 'rails'], ['Mid', 'meio'], ['W', 'aberto'], ['Wide', 'aberto'], ['VW', 'aberto'], ['Rls-Mid', 'meio'], ['RlsToMid', 'meio'], ['Mid-Rls', 'rails'],
    ['MidToRls', 'rails'], ['Mid-W', 'aberto'], ['MidToWide', 'aberto'], ['MidToW', 'aberto'], ['W-Mid', 'meio'], ['rails to middle', 'meio'], ['middle to wide', 'aberto'],
    ['MidRnIn', null], ['RlsRnIn', null], ['WRnUp&RnIn', null], ['VW2', null], ['Mid1', null], ['Crd&VW2', null], ['HitRls', null], ['HitRls1', null], ['FnWll', null],
    ['FcdW2', null], ['CrdW1', null], ['RnW2', null], ['SAw,Crd1', null], ['', null],
    ['ToRls', 'rails'], ['Mid,ToRls', 'meio'], ['EP,W,VW', 'aberto'], ['MsdBrk,W,FnWll', 'aberto'], ['Mid,HitRls1,LdRnIn', 'meio'], ['Crd1,Rls', 'rails']].forEach(function (c) {
    assert.strictEqual(ler(c[0]).estilo, c[1], JSON.stringify(c[0]));
  });
});
teste('liderou: qualquer liderança conta; desafiar ou correr colocado não', function () {
  ['ALd', 'SnLd', 'Ld', 'Ld1', 'Ld-3', 'LdTo1', 'Ld1-4', 'LdNrLn', 'LdRnIn', 'Ld-CghtNrLn', 'Ld1-Crd3', 'Crd&Ld4', 'SltCrd&Ld1', 'SnLd-RnIn', 'DrewClr', 'DrewClr1',
    'HldOn', 'DispLd', 'led first', 'always led', 'Mid,QAw,Ld-1/4,Ld3'].forEach(function (t) { assert.strictEqual(ler(t).liderou, true, t); });
  ['Chl3', 'ChlTo1', 'ChlNrLn', 'A2nd', 'A3rd', 'AHandy', 'Sn2nd', '2ndFr1-4', 'RnOn', 'FnWll', 'EP', 'QAw', 'Mid', 'Crd1', 'CmAgn', 'EvCh', 'XyzLd', ''].forEach(function (t) {
    assert.strictEqual(ler(t).liderou, false, t);
  });
});
teste('efeito: positivo, negativo ou neutro conforme o que o token diz', function () {
  [['QAw', 'positivo'], ['EP', 'positivo'], ['SAw', 'negativo'], ['MsdBrk', 'negativo'], ['EvAw', 'neutro'], ['Rls', 'neutro'], ['Mid-W', 'neutro'], ['VW', 'negativo'],
    ['RnW2', 'negativo'], ['Ld1', 'positivo'], ['ALd', 'positivo'], ['Ld-3', 'neutro'], ['Ld1-NrLn', 'neutro'], ['SnLd', 'positivo'], ['SnLd-RnIn', 'neutro'],
    ['A2nd', 'neutro'], ['Chl3', 'positivo'], ['Crd1', 'negativo'], ['Crd&Ld4', 'negativo'], ['RnOn', 'positivo'], ['EvCh', 'neutro'], ['Fdd', 'negativo'],
    ['NvrShwd', 'negativo'], ['ClrRn', 'neutro'], ['MsdTrbl', 'positivo'], ['Lame', 'neutro'], ['(HT)', 'neutro'], ['XyzAbc', 'neutro']].forEach(function (c) {
    assert.strictEqual(um(c[0]).efeito, c[1], c[0]);
  });
});
teste('token desconhecido: categoria outro, pt = o próprio token, efeito neutro, e não atrapalha o resto', function () {
  var l = ler('Mid,XyzAbc3,Crd1');
  assert.deepStrictEqual(l.tokens[1], { txt: 'XyzAbc3', base: 'XyzAbc3', categoria: 'outro', pt: 'XyzAbc3', efeito: 'neutro' });
  assert.strictEqual(l.estilo, 'meio');
  assert.strictEqual(l.problemas.length, 1);
  ['Crd1&', '&Crd1', 'Crd1-', '-Crd1', 'Slt', 'Bdly', 'SltSltCrd1', 'Crd12', 'Crd9', 'Crd0', 'Crd1/3', 'Crd2/4', 'crd1', 'CRD1', 'To', 'Fr', '-', '&', '1', '1/2', 'RnIn',
    'Agn(HT)', 'Cm', 'Crdx', 'Wknds', 'Middle1x', 'Ld1st2', '(HT', 'HT', 'Crd(1)', 'Crd.1', 'the', 'bend', 'to', 'and', 'first', 'half', 'slightly'].forEach(function (t) {
    var tok = um(t);
    assert.deepStrictEqual(tok, { txt: t, base: t, categoria: 'outro', pt: t, efeito: 'neutro' }, t);
    assert.strictEqual(ler(t).limpa, true, t);
  });
});
teste('grafias alternativas dão a mesma leitura (dialeto dos resultados e variantes previstas)', function () {
  [['Wide', 'W'], ['RanOn', 'RnOn'], ['RlsToMid', 'Rls-Mid'], ['MidToRls', 'Mid-Rls'], ['MidToWide', 'Mid-W'], ['MidToW', 'Mid-W'], ['LdTo1', 'Ld-1'], ['SltCrd 1/2', 'SltCrd1/2'],
    ['Fcd-Ckd1', 'Fcd-Ck1'], ['FcdCk1', 'Fcd-Ck1'], ['Ck1', 'Ckd1'], ['StbStt', 'StmbStt'], ['FinWll', 'FnWll'], ['BCrd1', 'BdlyCrd1'], ['BdBmp1', 'BdlyBmp1'],
    ['Non Arrival', 'NnArrvl'], ['CrdSlt1', 'SltCrd1'], ['Crd 1 & 3', 'Crd1&3'], [' Rls , SAw ', 'Rls,SAw'], ['Rls,,SAw,', 'Rls,SAw'], ['Cm,Agn', 'CmAgn'],
    ['ClrRun', 'ClrRn'], ['OutP', 'Outp'], ['VWide', 'VW'], ['WideToMid', 'W-Mid'], ['DispLdTo2', 'DispLd-2']].forEach(function (c) {
    assert.deepStrictEqual(essencia(ler(c[0])), essencia(ler(c[1])), c[0] + ' x ' + c[1]);
    assert.ok(ler(c[0]).tokens.every(conhecido), c[0] + ' devia ser entendido');
  });
});

// ---------- por extenso ----------
teste('por extenso: os 6 comentários reais dão a MESMA estrutura do abreviado', function () {
  PARES_RESULTADO.forEach(function (p) {
    var a = ler(p[0]), e = ler(p[1]);
    conferirForma(e, p[1]);
    assert.ok(e.tokens.every(conhecido), p[1] + ': frase não entendida');
    assert.deepStrictEqual(essencia(e), essencia(a), p[1] + ' x ' + p[0]);
    assert.strictEqual(e.bruto, p[1]);
    assert.deepStrictEqual(e.tokens.map(function (t) { return t.txt; }), p[1].split(', '));
  });
});
teste('por extenso: outras frases comuns, maiúsculas e frase desconhecida', function () {
  [['crowded first and third', 'Crd1&3'], ['badly baulked third', 'BdlyBlk3'], ['badly baulked third bend', 'BdlyBlk3'], ['forced to check run in', 'Fcd-CkRnIn'],
    ['led near line', 'LdNrLn'], ['led to near line', 'Ld-NrLn'], ['led first to third', 'Ld1-3'], ['always led', 'ALd'], ['soon led', 'SnLd'], ['stumbled start', 'StmbStt'],
    ['bumped first', 'Bmp1'], ['hit rails second', 'HitRls2'], ['fell', 'Fell'], ['knocked over first', 'KO1'], ['missed break', 'MsdBrk'], ['quick away', 'QAw'],
    ['every chance', 'EvCh'], ['clear run', 'ClrRn'], ['finished well', 'FnWll'], ['held on', 'HldOn'], ['came again', 'CmAgn'], ['never showed', 'NvrShwd'],
    ['crowded run up', 'CrdRnUp'], ['crowded quarter', 'Crd1/4'], ['crowded three quarters', 'Crd3/4'], ['very wide second', 'VW2'], ['wide run in', 'WRnIn'],
    ['crowded and led fourth', 'Crd&Ld4'], ['lame', 'Lame'], ['non arrival', 'NnArrvl'], ['in season', 'In Season'], ['hand timed', '(HT)'], ['always second', 'A2nd'],
    ['Rails, Slow Away, Ran On', 'Rls,SAw,RnOn'], ['RAILS', 'Rls'], ['slow  away', 'SAw'], ['ran on.', 'RnOn'], ['Led First', 'Ld1']].forEach(function (c) {
    assert.deepStrictEqual(essencia(ler(c[0])), essencia(ler(c[1])), c[0] + ' x ' + c[1]);
    assert.ok(ler(c[0]).tokens.every(conhecido), c[0] + ' devia ser entendida');
  });
  var l = ler('rails, did something odd, slow away');
  assert.deepStrictEqual(l.tokens[1], { txt: 'did something odd', base: 'did something odd', categoria: 'outro', pt: 'did something odd', efeito: 'neutro' });
  assert.strictEqual(l.estilo, 'rails');
  assert.strictEqual(l.largada, 'lenta');
  ['constructor', 'to string', 'has own property', '__proto__', 'value of', 'crowded somewhere', 'led to', 'and first'].forEach(function (f) {
    assert.strictEqual(conhecido(um(f)), false, f + ' não é frase conhecida');
  });
});

// ---------- glossário ----------
teste('glossario: forma, ordem (categoria, depois alfabética) e coerência com ler()', function () {
  var vistos = {};
  R.glossario.forEach(function (g, i) {
    var ant = R.glossario[i - 1], t;
    assert.deepStrictEqual(Object.keys(g).sort(), ['categoria', 'efeito', 'pt', 'token'], 'chaves de ' + g.token);
    assert.ok(typeof g.token === 'string' && g.token !== '' && g.token === g.token.trim(), 'token');
    assert.ok(CATEGORIAS.indexOf(g.categoria) >= 0, g.token + ': categoria ' + g.categoria);
    assert.ok(EFEITOS.indexOf(g.efeito) >= 0, g.token + ': efeito ' + g.efeito);
    assert.ok(typeof g.pt === 'string' && g.pt.length >= 4 && g.pt === g.pt.trim() && !/[.;,]$/.test(g.pt), g.token + ': pt "' + g.pt + '"');
    assert.ok(!/undefined|NaN|null|\[object/.test(g.pt), g.token + ': texto quebrado: ' + g.pt);
    assert.ok(!vistos[g.token], g.token + ' repetido');
    vistos[g.token] = g;
    if (ant) {
      assert.ok(ant.categoria <= g.categoria, 'categoria fora de ordem em ' + g.token);
      if (ant.categoria === g.categoria) assert.ok(ant.token.toLowerCase() <= g.token.toLowerCase(), 'ordem alfabética: ' + ant.token + ' antes de ' + g.token);
    }
    // o que o glossário diz de um token-base é o que ler() devolve para ele sozinho
    t = um(g.token);
    assert.strictEqual(t.categoria, g.categoria, g.token + ': categoria no glossário x ler()');
    assert.strictEqual(t.efeito, g.efeito, g.token + ': efeito no glossário x ler()');
    if (conhecido(t)) assert.strictEqual(t.base, g.token, g.token + ': base');
  });
  CATEGORIAS.forEach(function (c) { assert.ok(R.glossario.some(function (g) { return g.categoria === c; }), 'categoria sem verbete: ' + c); });
  ['Crd', 'Bmp', 'Blk', 'Imp', 'Stmb', 'Fcd-Ck', 'Ckd', 'FcdW', 'HitRls', 'Awk', 'Fell', 'KO', 'Bd', 'CrdW'].forEach(function (b) {
    assert.ok(vistos[b] && vistos[b].categoria === 'problema' && vistos[b].efeito === 'negativo', b + ' devia estar no glossário como problema');
  });
  notas.push('glossário: ' + R.glossario.length + ' verbetes (' + CATEGORIAS.map(function (c) { return c + ' ' + R.glossario.filter(function (g) { return g.categoria === c; }).length; }).join(', ') + ')');
});

// ---------- vocabulário real (lista fixa) ----------
var FIXO = {};
VOCABULARIO_REAL.split('|').forEach(function (par) { var i = par.lastIndexOf(':'); FIXO[par.slice(0, i)] = Number(par.slice(i + 1)); });
teste('vocabulário real (lista fixa): todos os ' + Object.keys(FIXO).length + ' tokens são entendidos, com forma válida e texto em minúsculas', function () {
  var tokens = 0, foraDeOutro = 0, ruins = [], bases = {};
  Object.keys(FIXO).forEach(function (txt) {
    var l = ler(txt), t;
    conferirForma(l, txt);
    assert.strictEqual(l.tokens.length, 1, txt + ': devia ser um token');
    t = l.tokens[0];
    assert.strictEqual(t.txt, txt);
    tokens += FIXO[txt];
    if (t.categoria !== 'outro') foraDeOutro += FIXO[txt];
    if (!conhecido(t)) ruins.push(txt + '×' + FIXO[txt]);
    else bases[t.base] = 1;
    assert.strictEqual(t.pt, t.pt.toLowerCase(), txt + ': tradução em minúsculas');
    assert.ok(!/[.;]$/.test(t.pt) && t.pt === t.pt.trim(), txt + ': sem ponto final nem espaço sobrando: "' + t.pt + '"');
    assert.ok(!/undefined|nan|null|\[object/.test(t.pt), txt + ': texto quebrado: ' + t.pt);
    assert.strictEqual(l.limpa, oraculo(txt) === 0, txt + ': problema de trânsito x calibração');
    assert.strictEqual(R.ocorrencias(l), oraculo(txt), txt + ': nº de ocorrências x calibração');
  });
  assert.strictEqual(tokens, 2827, 'soma das contagens da lista fixa');
  assert.strictEqual(ruins.length, 0, 'tokens reais não entendidos: ' + ruins.join(', '));
  assert.ok(foraDeOutro / tokens >= COBERTURA_MINIMA, 'cobertura ' + pct(foraDeOutro, tokens) + ' abaixo de 97%');
  Object.keys(bases).forEach(function (b) { assert.ok(R.glossario.some(function (g) { return g.token === b; }), 'token-base real fora do glossário: ' + b); });
  notas.push('lista fixa: ' + tokens + ' ocorrências de ' + Object.keys(FIXO).length + ' tokens; fora de "outro": ' + foraDeOutro + ' = ' + pct(foraDeOutro, tokens) +
    '; entendidos: ' + (tokens - ruins.length) + ' = ' + pct(tokens - ruins.length, tokens) + '; ' + Object.keys(bases).length + ' tokens-base distintos, todos no glossário');
});

// ---------- entradas hostis ----------
teste('entradas hostis: strings enormes, HTML, vírgulas duplas, só espaços — nada lança nem demora', function () {
  var hostis = {
    'Crd1, repetido 200 mil vezes': repetir('Crd1,', 200000),
    '1 MB sem vírgula': repetir('A', 1 << 20),
    '1 MB de vírgulas': repetir(',', 1 << 20),
    '1 MB de espaços': repetir(' ', 1 << 20),
    '500 mil vírgulas e um x': repetir(',', 500000) + 'x',
    '40 tokens, 500 mil vírgulas e um x': repetir('Rls,', 40) + repetir(',', 500000) + 'x',
    'espaço e vírgula alternados, 1 MB': repetir(' ,', 1 << 19),
    '1 MB de &': repetir('&', 1 << 20),
    'Slt repetido 100 mil vezes': repetir('Slt', 100000),
    'frase repetida 100 mil vezes': repetir('slow away ', 100000),
    'token no limite de tamanho': repetir('Crd1&', 12) + '1',
    'HTML': '<script>alert(1)</script>,<img src=x onerror=alert(1)>,Crd1,</script><b>Rls</b>,&lt;Mid&gt;,&amp;',
    'nomes de protótipo': '__proto__,constructor,toString,hasOwnProperty,valueOf,prototype,length',
    'frases com nomes de protótipo': 'constructor prototype, to string, has own property, __proto__ first',
    'unicode e controle': 'Crd1\u0000,\uD83D\uDC15,Rls\u00A0,\u202EdrC,\uFEFFMid,Crd\u0301',
    'quebras de linha e tabulação': 'Rls\n,SAw\t,\r\nCrd1',
    'só separadores': ' , ,, ,',
    'vírgulas duplas': 'Rls,,SAw,,,Crd1,',
    'só números': '1,2,3,1/2,3/4,7,0,-1',
    'parênteses': '(HT),(HT)(HT),((HT)),(HT,HT),()',
    'ligações soltas': '&,-,&&,--,Crd&,&Crd,Ld-,-Ld,Crd&&1,Ld--1,To,Fr,ToTo1',
    'regex': '.*,(a+)+$,[,\\,^Crd1$',
    'undefined e afins': 'undefined,null,NaN,[object Object],true'
  };
  Object.keys(hostis).forEach(function (nome) {
    var inicio = Date.now(), l = ler(hostis[nome]), ms = Date.now() - inicio;
    conferirForma(l, nome);
    assert.ok(ms < 1500, nome + ': demorou ' + ms + ' ms');
    assert.ok(l.tokens.length <= 41, nome + ': ' + l.tokens.length + ' tokens (o limite é 40 mais o resto)');
    assert.ok(l.pt.length <= 41 * 300, nome + ': tradução com ' + l.pt.length + ' caracteres');
  });
  // HTML não é interpretado nem alterado: volta como texto, e o token legítimo ao lado continua lido
  var h = ler(hostis.HTML);
  assert.strictEqual(h.tokens[0].pt, '<script>alert(1)</script>');
  assert.strictEqual(h.tokens[0].categoria, 'outro');
  assert.deepStrictEqual(h.problemas, [{ base: 'Crd', onde: ['c1'], intensidade: 1 }]);
  assert.strictEqual(h.estilo, null, 'Rls dentro de <b> não é token');
  // vírgulas duplas e espaços somem; quebras de linha contam como espaço
  assert.deepStrictEqual(ler('Rls,,SAw,,,Crd1,').tokens.map(function (t) { return t.txt; }), ['Rls', 'SAw', 'Crd1']);
  assert.deepStrictEqual(essencia(ler('Rls\n,SAw\t,\r\nCrd1')), essencia(ler('Rls,SAw,Crd1')));
  // string gigante: os 40 primeiros tokens são lidos e o resto vai num token só, com a tradução cortada
  var g = ler(repetir('Crd1,', 200000));
  assert.strictEqual(g.tokens.length, 41);
  assert.strictEqual(g.problemas.length, 40);
  assert.strictEqual(g.tokens[40].categoria, 'outro');
  assert.ok(g.tokens[40].pt.length <= 64 && g.tokens[40].base.length <= 64, 'tradução do resto cortada');
  assert.strictEqual(ler(repetir('A', 1 << 20)).tokens[0].pt.length, 64);
  // nada fica guardado entre chamadas: mexer numa leitura não muda a seguinte
  var a = ler('Rls,Crd1&3');
  a.tokens[1].onde.push('c6'); a.problemas[0].onde.length = 0; a.tokens.length = 0;
  assert.deepStrictEqual(ler('Rls,Crd1&3').problemas, [{ base: 'Crd', onde: ['c1', 'c3'], intensidade: 1 }]);
  assert.deepStrictEqual(ler('Rls,Crd1&3').tokens[1].onde, ['c1', 'c3']);
});
teste('sorteio: 30 mil strings montadas com pedaços do vocabulário e lixo — forma sempre válida, nada lança', function () {
  var PEDACOS = ['Crd', 'Blk', 'Bmp', 'Imp', 'Stmb', 'Stb', 'Fell', 'KO', 'Bd', 'Awk', 'HitRls', 'Fcd-Ck', 'Fcd-Ckd', 'Ckd', 'Ck', 'FcdW', 'CrdW', 'Ld', 'ALd', 'SnLd', 'DispLd',
    'DrewClr', 'Chl', 'Cght', 'AHandy', 'A2nd', '2nd', 'Sn3rd', 'Rls', 'Mid', 'W', 'VW', 'Wide', 'ToRls', 'RnW', 'CutIn', 'QAw', 'SAw', 'VSAw', 'MsdBrk', 'EP', 'LckdEP', 'EvAw',
    'RnOn', 'RanOn', 'FnWll', 'HldOn', 'EvCh', 'CmAgn', 'Cm', 'Agn', 'ClrRn', 'MsdTrbl', 'Lame', 'In Season', 'Non Arrival', '(HT)', 'Slt', 'Bdly', 'B', '1', '2', '3', '4', '5',
    '6', '7', '0', '1/4', '1/2', '3/4', '2/4', 'RnUp', 'RnIn', 'NrLn', 'Stt', 'Trps', '&', '&', '-', '-', 'To', 'Fr', 'Frm', ',', ',', ',', ' ', '  ', 'x', 'Z', 'é', '<', '>', '(',
    ')', '/', '.', 'rails', 'middle', 'wide', 'slow away', 'led', 'to', 'first', 'half', 'and', 'slightly', 'crowded', 'run in', 'badly', 'baulked', 'constructor'];
  var sorte = G.util.aleatorio(20261127), n, k, s, l, comProblema = 0, entendidas = 0, inicio = Date.now();
  for (n = 0; n < 30000; n++) {
    s = '';
    for (k = 1 + Math.floor(sorte() * 12); k > 0; k--) s += PEDACOS[Math.floor(sorte() * PEDACOS.length)];
    try { l = ler(s); } catch (e) { assert.fail('ler lançou para ' + JSON.stringify(s) + ': ' + (e && e.stack || e)); }
    conferirForma(l, JSON.stringify(s));
    // a interface reescreve a string juntando os txt com vírgula: tem de dar o texto original, sem os vazios
    assert.strictEqual(l.tokens.map(function (t) { return t.txt; }).join(','), s.split(',').map(function (p) { return p.trim(); }).filter(Boolean).join(','), JSON.stringify(s));
    if (n % 500 === 0) assert.deepStrictEqual(ler(s), l, 'mesma entrada, mesma leitura: ' + JSON.stringify(s));
    if (!l.limpa) comProblema++;
    if (l.tokens.length && l.tokens.every(conhecido)) entendidas++;
  }
  assert.ok(comProblema > 1000 && entendidas > 1000, 'sorteio pobre: ' + comProblema + ' com problema, ' + entendidas + ' entendidas');
  notas.push('sorteio: 30000 strings (' + entendidas + ' entendidas por inteiro, ' + comProblema + ' com problema) em ' + (Date.now() - inicio) + ' ms, nenhuma lançou');
});
teste('o módulo roda no navegador: sem dependências, estilo conservador, carrega sozinho em window.G', function () {
  var fonte = fs.readFileSync(path.join(__dirname, '..', 'motor', 'remarks.js'), 'utf8');
  var codigo = fonte.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  [/=>/, /\blet\s/, /\bconst\s/, /`/, /\bclass\s/, /\basync\b/, /\bawait\b/, /\brequire\s*\(/, /\bmodule\b/, /\bprocess\b/, /\bimport\b/, /\bexport\b/, /<\/script/i,
    /\binnerHTML\b/, /\beval\s*\(/, /\bfetch\s*\(/, /XMLHttpRequest/].forEach(function (rx) {
    assert.ok(!rx.test(codigo), 'remarks.js não devia conter ' + rx);
  });
  var janela = {};
  new Function('window', fonte)(janela);   // eslint-disable-line no-new-func
  assert.strictEqual(typeof janela.G.motor.remarks.ler, 'function');
  assert.deepStrictEqual(janela.G.motor.remarks.ler('Rls,SAw,Crd1&3,RnOn'), ler('Rls,SAw,Crd1&3,RnOn'));
  assert.deepStrictEqual(janela.G.motor.remarks.glossario, R.glossario);
});

// ---------- capturas reais, lidas de novo (quando a pasta existe) ----------
/** Lê a pasta e devolve as observações: abreviadas, por extenso, pares do mesmo cão e as linhas de forma. */
function extrair(pasta) {
  var r = { lidos: 0, abreviadas: [], cobertura: [], extenso: [], pares: [], linhas: [] };
  fs.readdirSync(pasta).filter(function (f) { return /\.json$/i.test(f); }).sort().forEach(function (nome) {
    var item, corpo, info, res;
    try { item = JSON.parse(fs.readFileSync(path.join(pasta, nome), 'utf8')); } catch (e) { return; }
    if (!item || typeof item.corpo !== 'string' || !item.corpo) return;
    try { corpo = JSON.parse(item.corpo); } catch (e) { return; }
    if (!corpo || typeof corpo !== 'object') return;
    r.lidos++;
    if (item.rota === '/dog/blocks.sd' && corpo.details && Array.isArray(corpo.details.forms)) {
      info = corpo.details.dogInfo || {};
      corpo.details.forms.forEach(function (f) {
        if (!f) return;
        r.abreviadas.push(f.closeUpCmnt, f.remarks);
        r.cobertura.push(f.closeUpCmnt);
        if (f.remarks !== f.closeUpCmnt) r.cobertura.push(f.remarks);
        r.linhas.push({ fonte: 'dog', cao: String(info.dogId), corrida: String(f.rInstId || ''), data: String(f.raceTime).slice(0, 10), pista: String(f.trackId),
          dist: String(f.distMetre), trial: f.trialFlag, trap: String(f.trapNum), calc: String(f.calcRTimeS), pos: f.rOutcomeDesc, obs: f.closeUpCmnt });
      });
    } else if (item.rota === '/card/blocks.sd' && corpo.form && Array.isArray(corpo.form.dogs)) {
      corpo.form.dogs.forEach(function (d) {
        ((d && d.forms) || []).forEach(function (f) {
          if (!f) return;
          r.abreviadas.push(f.closeUpCmnt);
          r.cobertura.push(f.closeUpCmnt);
          r.linhas.push({ fonte: 'card', cao: String(d.dogId), corrida: String(f.raceId || ''), data: String(f.raceTime).slice(0, 10), pista: String(f.trackId),
            dist: String(f.distanceTitle).replace(/m$/, ''), trial: f.trialFlag, trap: String(f.trap), calc: String(f.calcRTimes), pos: f.outcomeDesc, obs: f.closeUpCmnt });
        });
      });
    } else if (item.rota === '/results/blocks.sd' && corpo.list && corpo.list.track && corpo.list.track.results && typeof corpo.list.track.results === 'object') {
      res = corpo.list.track.results;
      Object.keys(res).forEach(function (id) {
        (Array.isArray(res[id]) ? res[id] : []).forEach(function (linha) {
          if (!linha) return;
          r.abreviadas.push(linha.withdrawreason);
          r.cobertura.push(linha.withdrawreason);
          r.extenso.push(linha.comment);
          if (linha.withdrawreason && linha.comment) r.pares.push([linha.withdrawreason, linha.comment]);
        });
      });
    }
  });
  return r;
}
/** Uma linha por cão e corrida, como no build.py da calibração (a ficha do cão vale mais que o card). */
function deduplicar(linhas) {
  var grupos = {};
  linhas.forEach(function (x) {
    var chave = x.trial === 'NT' && x.corrida ? ['R', x.cao, x.corrida].join('|') : ['T', x.cao, x.data, x.pista, x.dist, x.trial, x.trap, x.calc].join('|');
    if (!grupos[chave] || (grupos[chave].fonte !== 'dog' && x.fonte === 'dog')) grupos[chave] = x;
  });
  return Object.keys(grupos).map(function (k) { return grupos[k]; });
}

var pedida = process.argv[2] || process.env.GALGOS_CAP || '';
var pasta = pedida || CAP_PADRAO;
if (pedida && !fs.existsSync(pedida)) {
  teste('capturas reais: a pasta informada existe', function () { assert.fail('pasta não encontrada: ' + pedida); });
} else if (!fs.existsSync(pasta)) {
  notas.push('capturas reais: pasta padrão ausente; valeram só os dados fixos (passe a pasta como argumento ou em GALGOS_CAP).');
} else {
  var cap = null;
  teste('capturas reais (a): todas as observações abreviadas e por extenso são lidas sem lançar', function () {
    cap = extrair(pasta);
    assert.ok(cap.lidos > 0, 'nenhuma captura legível em ' + pasta);
    assert.ok(cap.abreviadas.length > 0, 'nenhuma observação abreviada nas capturas');
    var preenchidas = 0;
    cap.abreviadas.concat(cap.extenso).forEach(function (s, i) {
      var l;
      try { l = ler(s); } catch (e) { assert.fail('ler lançou para ' + JSON.stringify(s) + ': ' + (e && e.stack || e)); }
      conferirForma(l, 'observação ' + i + ' ' + JSON.stringify(s));
      if (l.tokens.length) preenchidas++;
      else assert.ok(s === null || s === undefined || String(s).replace(/[\s,]/g, '') === '', 'texto com conteúdo ficou sem tokens: ' + JSON.stringify(s));
    });
    notas.push('capturas reais: ' + cap.lidos + ' respostas lidas; ' + cap.abreviadas.length + ' observações abreviadas e ' + cap.extenso.length +
      ' por extenso passadas por ler() (' + preenchidas + ' com conteúdo, o resto vazio ou null); nenhuma lançou');
  });
  teste('capturas reais (b): pelo menos 97% das ocorrências de tokens abreviados fora da categoria "outro"', function () {
    assert.ok(cap, 'extração falhou');
    var c = contarTokens(cap.cobertura);
    var novos = Object.keys(c.porToken).filter(function (k) { return !(k in FIXO); });
    var sumidos = Object.keys(FIXO).filter(function (k) { return !(k in c.porToken); });
    var desconhecidos = Object.keys(c.outro).filter(function (k) { return !c.outro[k].conhecido; });
    notas.push('cobertura (b): ' + c.strings + ' strings, ' + c.tokens + ' tokens (' + Object.keys(c.porToken).length + ' distintos); fora de "outro": ' + c.foraDeOutro + ' = ' +
      pct(c.foraDeOutro, c.tokens) + ' (mínimo 97%); entendidos pelo vocabulário: ' + c.entendidos + ' = ' + pct(c.entendidos, c.tokens));
    notas.push('  20 mais frequentes na categoria "outro": ' + (listaOutro(c, 20).join(', ') || 'nenhum'));
    notas.push('  desconhecidos de verdade (pt = o próprio token): ' + (desconhecidos.length ? desconhecidos.map(function (k) { return k + '×' + c.outro[k].n; }).join(', ') : 'nenhum'));
    if (novos.length) notas.push('  tokens desta pasta que não estão na lista fixa: ' + novos.slice(0, 30).map(function (k) { return k + '×' + c.porToken[k]; }).join(', '));
    if (sumidos.length) notas.push('  tokens da lista fixa que não estão nesta pasta: ' + sumidos.slice(0, 30).join(', '));
    assert.ok(c.tokens > 0, 'nenhum token');
    assert.ok(c.foraDeOutro / c.tokens >= COBERTURA_MINIMA, 'cobertura ' + pct(c.foraDeOutro, c.tokens) + ' abaixo de 97%; em "outro": ' + listaOutro(c, 20).join(', '));
    Object.keys(c.bases).forEach(function (b) { assert.ok(R.glossario.some(function (g) { return g.token === b; }), 'token-base real fora do glossário: ' + b); });
    if (!pedida) {
      assert.deepStrictEqual(novos, [], 'a pasta padrão ganhou tokens: atualize a lista fixa');
      assert.deepStrictEqual(sumidos, [], 'a pasta padrão perdeu tokens: atualize a lista fixa');
      Object.keys(FIXO).forEach(function (k) { assert.strictEqual(c.porToken[k], FIXO[k], 'contagem de ' + k); });
    }
  });
  teste('capturas reais (d): corridas não-trial "com problema" perto dos 45% da calibração, e mesma contagem de ocorrências', function () {
    assert.ok(cap, 'extração falhou');
    var runs = deduplicar(cap.linhas), divergentes = [], comTransito = 0;
    runs.forEach(function (x) {
      var l = ler(x.obs), meu = R.ocorrencias(l), dela = oraculo(x.obs);
      if (dela > 0) comTransito++;
      if (meu !== dela || l.limpa !== (dela === 0)) divergentes.push(JSON.stringify(x.obs) + ': leitor ' + meu + ', calibração ' + dela);
    });
    var corridas = runs.filter(function (x) { return x.trial === 'NT' && String(x.pos || '').trim().toUpperCase() !== 'NR'; });
    var naoTrial = runs.filter(function (x) { return x.trial === 'NT'; });
    var comProblema = corridas.filter(function (x) { return !ler(x.obs).limpa; }).length;
    var comProblemaNT = naoTrial.filter(function (x) { return !ler(x.obs).limpa; }).length;
    var trials = runs.filter(function (x) { return x.trial !== 'NT'; });
    var comProblemaTrial = trials.filter(function (x) { return !ler(x.obs).limpa; }).length;
    var porN = [0, 0, 0, 0];
    corridas.forEach(function (x) { porN[Math.min(3, R.ocorrencias(ler(x.obs)))]++; });
    var taxa = corridas.length ? 100 * comProblema / corridas.length : 0;
    notas.push('problemas (d): ' + cap.linhas.length + ' linhas de forma, ' + runs.length + ' depois de tirar repetidas; corridas não-trial que o cão correu: ' + corridas.length +
      '; com problema de trânsito: ' + comProblema + ' = ' + taxa.toFixed(1) + '% (calibração: ' + TAXA_CALIBRACAO.toFixed(1) + '%, diferença ' + (taxa - TAXA_CALIBRACAO).toFixed(1) + ' ponto)');
    notas.push('  contando também as ' + (naoTrial.length - corridas.length) + ' linhas de não corredor: ' + comProblemaNT + ' de ' + naoTrial.length + ' = ' + pct(comProblemaNT, naoTrial.length) +
      '; trials: ' + comProblemaTrial + ' de ' + trials.length + ' = ' + pct(comProblemaTrial, trials.length));
    notas.push('  corridas por nº de ocorrências (0, 1, 2, 3+): ' + porN.join(', ') + '; linhas em que leitor e calibração divergem: ' + divergentes.length + ' de ' + runs.length +
      ' (' + comTransito + ' com trânsito pela calibração)');
    assert.strictEqual(divergentes.length, 0, 'ocorrências diferentes das da calibração:\n' + divergentes.slice(0, 15).join('\n'));
    if (corridas.length >= 300) assert.ok(Math.abs(taxa - TAXA_CALIBRACAO) <= 3, 'taxa de corridas com problema ' + taxa.toFixed(1) + '% a mais de 3 pontos dos 45% da calibração: investigar');
    else notas.push('  amostra pequena (' + corridas.length + ' corridas): taxa não comparada com a calibração');
    if (!pedida) {
      assert.strictEqual(corridas.length, 1033, 'nº de corridas não-trial da calibração');
      assert.strictEqual(comProblema, 465, 'nº de corridas com problema da calibração');
    }
  });
  teste('capturas reais: comentário por extenso e abreviado do mesmo cão dão a mesma leitura', function () {
    assert.ok(cap, 'extração falhou');
    cap.pares.forEach(function (p) {
      assert.ok(ler(p[1]).tokens.every(conhecido), 'frase não entendida: ' + p[1]);
      assert.deepStrictEqual(essencia(ler(p[1])), essencia(ler(p[0])), p[1] + ' x ' + p[0]);
    });
    var c = contarTokens(cap.extenso);
    notas.push('por extenso: ' + cap.pares.length + ' pares abreviado/extenso iguais; ' + c.tokens + ' frases em ' + c.strings + ' comentários, ' + c.entendidos + ' entendidas (' + pct(c.entendidos, c.tokens) + ')');
    if (!pedida) assert.deepStrictEqual(cap.pares, PARES_RESULTADO, 'pares da pasta padrão x lista fixa');
  });
}

// ---------- resumo ----------
console.log('');
notas.forEach(function (n) { console.log(n); });
console.log('RESUMO: ' + total + ' testes, ' + (total - falhas.length) + ' ok, ' + falhas.length + ' falha(s)' + (falhas.length ? ': ' + falhas.join(' | ') : ''));
process.exitCode = falhas.length ? 1 : 0;
