/* Testes do módulo de domínio (fonte/motor/dominio.js): categorias, distância, idade e segundos por corpo.
   Uso: node fonte/testes/dominio.test.js [pasta com capturas .json]      (ou variável GALGOS_CAP)
   Sem pasta, valem os dados fixos abaixo, extraídos das capturas reais em 2026-11-27; se a pasta existir
   (a informada ou a padrão do projeto), os códigos são extraídos de novo e conferidos um a um, junto com o que
   os textos afirmam a partir dos dados (trial Tn = n galgos, OR na Irlanda, prêmio de KS, classes de distância).
   As capturas são apenas lidas como JSON: nada que venha delas é executado. Sai com código 1 se algo falhar. */
'use strict';
var assert = require('assert');
var fs = require('fs');
var path = require('path');

require('../motor/util.js');
require('../motor/dominio.js');
var G = globalThis.G;
var motor = G.motor;
var grades = motor.grades;

var CAP_PADRAO = require('path').resolve(__dirname, '..', '..', 'amostras', 'capturas');
var PONTO = ' · ';
var CLASSES = ['graduada', 'sprint', 'fundo', 'maratona', 'barreiras', 'aberta', 'trial', 'handicap', 'filhotes', 'novatos', 'outra'];

// ---------- dados fixos, tirados das capturas reais ----------
/* Todos os códigos de grade que aparecem nas capturas (43), somando raceGrade (listas de reuniões, cards, stats,
   ficha do cão e resultados), gradeCde e rGradeCde (linhas de forma), bestTimeGrade e gradeDescription. */
var CODIGOS_CAPTURAS = [
  'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'A10', 'A11', 'A12',
  'B1', 'B2', 'B3', 'B4', 'B5',
  'D1', 'D2', 'D3', 'D4', 'D5',
  'HP', 'IV', 'KS', 'ON2', 'ON3',
  'OR', 'OR1', 'OR2', 'OR3',
  'S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7',
  'T', 'T1', 'T2', 'T3', 'T4'
];
/* Em que país cada código apareceu (OR2 só apareceu numa pista que não está nas listas, sem país). */
var CODIGOS_POR_PAIS = {
  GB: ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'A10', 'A11', 'A12', 'B1', 'B2', 'B3', 'B4', 'B5', 'D1', 'D2', 'D3', 'D4', 'D5',
    'HP', 'IV', 'KS', 'OR', 'OR1', 'OR3', 'S1', 'S2', 'S3', 'S4', 'T', 'T1', 'T2', 'T3', 'T4'],
  IRE: ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'D3', 'D4', 'ON2', 'ON3', 'OR', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'T', 'T1', 'T2', 'T3']
};
/* Distâncias (m) em que cada família graduada apareceu, por país, e a classe de distância esperada. */
var DISTANCIAS_REAIS = [
  { pais: 'GB', familia: 'A', classe: 'padrão', metros: [400, 415, 435, 450, 462, 480, 483, 491, 500] },
  { pais: 'GB', familia: 'B', classe: 'padrão', metros: [450, 460, 480] },
  { pais: 'GB', familia: 'D', classe: 'sprint', metros: [238, 245, 261, 264, 268, 270, 275, 277, 280, 290, 305] },
  { pais: 'GB', familia: 'S', classe: 'longa', metros: [575, 630, 680, 712] },
  { pais: 'IRE', familia: 'A', classe: 'padrão', metros: [457, 480, 503, 521, 526, 549] },
  { pais: 'IRE', familia: 'S', classe: 'sprint', metros: [274, 297, 302, 320, 366] },
  { pais: 'IRE', familia: 'D', classe: 'longa', metros: [668, 686] }
];
/* Classe de distância que corresponde à classe da categoria (só para as famílias presas a uma distância). */
var DISTANCIA_DA_CLASSE = { graduada: 'padrão', sprint: 'sprint', fundo: 'longa', maratona: 'maratona' };
var FAMILIAS_COM_DISTANCIA = ['A', 'AA', 'B', 'D', 'S', 'M'];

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
    console.log('          ' + String((e && e.message) || e).split('\n').join('\n          '));
  }
}

/** Confere a forma do que descrever() devolve; `codigo` (opcional) é o código canônico esperado no rótulo. */
function conferirDescricao(d, contexto, codigo) {
  assert.ok(d && typeof d === 'object', contexto + ': não devolveu objeto');
  assert.deepStrictEqual(Object.keys(d).sort(), ['classe', 'explicacao', 'nivel', 'rotulo'], contexto + ': chaves');
  assert.ok(CLASSES.indexOf(d.classe) >= 0, contexto + ': classe inválida ' + JSON.stringify(d.classe));
  assert.ok(typeof d.rotulo === 'string' && d.rotulo.trim() !== '', contexto + ': rótulo vazio');
  assert.ok(typeof d.explicacao === 'string' && d.explicacao.trim() !== '', contexto + ': explicação vazia');
  assert.ok(d.nivel === null || (typeof d.nivel === 'number' && d.nivel >= 0 && Math.floor(d.nivel) === d.nivel), contexto + ': nível inválido ' + d.nivel);
  assert.ok(/[.!?]$/.test(d.explicacao), contexto + ': explicação sem ponto final');
  assert.ok(d.explicacao.length <= 260, contexto + ': explicação comprida demais (' + d.explicacao.length + ')');
  assert.ok(!/undefined|NaN|null|\[object/.test(d.rotulo + ' ' + d.explicacao), contexto + ': texto quebrado: ' + d.rotulo + ' | ' + d.explicacao);
  assert.strictEqual(d.rotulo, d.rotulo.trim(), contexto + ': rótulo com espaço sobrando');
  assert.ok(!/·\s*$/.test(d.rotulo) && !/^\s*·/.test(d.rotulo), contexto + ': rótulo com um lado vazio: ' + JSON.stringify(d.rotulo));
  if (codigo) {
    assert.strictEqual(d.rotulo.indexOf(codigo + PONTO), 0, contexto + ': rótulo não começa com o código: ' + d.rotulo);
    assert.ok(/[a-zà-ú]{4}/.test(d.rotulo.slice((codigo + PONTO).length)), contexto + ': rótulo sem descrição depois do código: ' + JSON.stringify(d.rotulo));
  }
}
function descreverSemLancar(codigo, pais) {
  try { return grades.descrever(codigo, pais); }
  catch (e) { assert.fail('descrever(' + JSON.stringify(codigo) + ', ' + JSON.stringify(pais) + ') lançou: ' + ((e && e.message) || e)); }
  return null;
}

console.log('dominio.test.js');

// ---------- partes ----------
teste('partes: separa família e número', function () {
  assert.deepStrictEqual(grades.partes('A10'), { familia: 'A', numero: 10, bruto: 'A10' });
  assert.deepStrictEqual(grades.partes('D4'), { familia: 'D', numero: 4, bruto: 'D4' });
  assert.deepStrictEqual(grades.partes('OR'), { familia: 'OR', numero: null, bruto: 'OR' });
  assert.deepStrictEqual(grades.partes('OR3'), { familia: 'OR', numero: 3, bruto: 'OR3' });
  assert.deepStrictEqual(grades.partes('T'), { familia: 'T', numero: null, bruto: 'T' });
  assert.deepStrictEqual(grades.partes('T3'), { familia: 'T', numero: 3, bruto: 'T3' });
  assert.deepStrictEqual(grades.partes('HP'), { familia: 'HP', numero: null, bruto: 'HP' });
  assert.deepStrictEqual(grades.partes('ON2'), { familia: 'ON', numero: 2, bruto: 'ON2' });
  assert.deepStrictEqual(grades.partes('AA0'), { familia: 'AA', numero: 0, bruto: 'AA0' });
  assert.deepStrictEqual(grades.partes('A0'), { familia: 'A', numero: 0, bruto: 'A0' });
});
teste('partes: aceita minúsculas, espaços, null e os rótulos do site', function () {
  assert.deepStrictEqual(grades.partes(' a10 '), { familia: 'A', numero: 10, bruto: 'a10' });
  assert.deepStrictEqual(grades.partes('or 3'), { familia: 'OR', numero: 3, bruto: 'or 3' });
  assert.deepStrictEqual(grades.partes('\tt\n'), { familia: 'T', numero: null, bruto: 't' });
  assert.deepStrictEqual(grades.partes(null), { familia: null, numero: null, bruto: '' });
  assert.deepStrictEqual(grades.partes(undefined), { familia: null, numero: null, bruto: '' });
  assert.deepStrictEqual(grades.partes(''), { familia: null, numero: null, bruto: '' });
  assert.deepStrictEqual(grades.partes('   '), { familia: null, numero: null, bruto: '' });
  assert.deepStrictEqual(grades.partes('Grade: (A3)'), { familia: 'A', numero: 3, bruto: 'Grade: (A3)' });
  assert.deepStrictEqual(grades.partes('Open Race'), { familia: 'OR', numero: null, bruto: 'Open Race' });
});
teste('partes: o que não é código devolve familia null, sem lançar', function () {
  ['A1/A2', 'A-1', 'A+1', 'A1.0', 'A1e1', 'A1000', '10', '?', 'Reserves', 'categoria', '1A', 'A1B', '(A3)', 'Grade: ()', 'Grade: (A3', 'open race 1', 'TTTTTTT'].forEach(function (x) {
    var p = grades.partes(x);
    assert.strictEqual(p.familia, null, x);
    assert.strictEqual(p.numero, null, x);
    assert.strictEqual(p.bruto, x);
  });
  assert.deepStrictEqual(grades.partes(7), { familia: null, numero: null, bruto: '7' });
  [NaN, Infinity, true, {}, [], function () {}, Symbol('s'), Object.create(null), { toString: function () { throw new Error('não chame'); } },
    new String('A10'), new Number(3), BigInt(10)].forEach(function (x) {
    assert.deepStrictEqual(grades.partes(x), { familia: null, numero: null, bruto: '' });
  });
});
teste('partes: só letras de A a Z formam família (não converte ß em SS, ı em I, ligaduras nem algarismos de outros alfabetos)', function () {
  ['ß1', 'ı', 'ıt', 'ﬁ1', 'ſ1', 'A١', 'Ａ１', 'É1', 'Á', 'Ç2', 'grade: (ß1)'].forEach(function (x) {
    var p = grades.partes(x);
    assert.strictEqual(p.familia, null, JSON.stringify(x));
    assert.strictEqual(p.numero, null, JSON.stringify(x));
    assert.strictEqual(p.bruto, x, JSON.stringify(x));
    var d = grades.descrever(x);
    assert.strictEqual(d.classe, 'outra', JSON.stringify(x));
    assert.ok(/categoria não identificada$/.test(d.rotulo), JSON.stringify(x) + ' -> ' + d.rotulo);
    assert.strictEqual(grades.comparar(x, x), null, JSON.stringify(x));
  });
  // as variantes do rótulo do site continuam valendo, em qualquer caixa
  assert.deepStrictEqual(grades.partes('GRADE: (a3)'), { familia: 'A', numero: 3, bruto: 'GRADE: (a3)' });
  assert.deepStrictEqual(grades.partes('grade:(or)'), { familia: 'OR', numero: null, bruto: 'grade:(or)' });
  assert.deepStrictEqual(grades.partes('Grade:  ( ON2 )'), { familia: 'ON', numero: 2, bruto: 'Grade:  ( ON2 )' });
  assert.deepStrictEqual(grades.partes('OPEN  race'), { familia: 'OR', numero: null, bruto: 'OPEN  race' });
  assert.deepStrictEqual(grades.partes('A001'), { familia: 'A', numero: 1, bruto: 'A001' });
  assert.deepStrictEqual(grades.partes('a\n1'), { familia: 'A', numero: 1, bruto: 'a\n1' });
  // caractere invisível ou de controle no meio é ruído, como o espaço: não estraga o código
  assert.deepStrictEqual(grades.partes('A1\u200b'), { familia: 'A', numero: 1, bruto: 'A1\u200b' });
  assert.deepStrictEqual(grades.partes('o\u0000r\u00a03'), { familia: 'OR', numero: 3, bruto: 'o\u0000r\u00a03' });
  assert.strictEqual(grades.descrever('A1\u200b').rotulo, 'A1' + PONTO + 'graduada padrão');
});

// ---------- descrever ----------
teste('descrever: exemplo do contrato (A10)', function () {
  var esperado = {
    classe: 'graduada', nivel: 10, rotulo: 'A10' + PONTO + 'graduada padrão',
    explicacao: 'Corrida graduada na distância padrão da pista (4 curvas). A1 é a mais forte; A10 fica entre as mais fracas.'
  };
  assert.deepStrictEqual(grades.descrever('A10'), esperado);
  assert.deepStrictEqual(grades.descrever('A10', 'GB'), esperado);
  assert.deepStrictEqual(grades.descrever(' a10 '), esperado);
});
teste('descrever: classe e nível de cada família conhecida', function () {
  var casos = [
    ['A1', 'graduada', 1], ['A6', 'graduada', 6], ['A12', 'graduada', 12], ['B2', 'graduada', 2],
    ['D1', 'sprint', 1], ['D5', 'sprint', 5], ['S1', 'fundo', 1], ['S6', 'fundo', 6],
    ['M1', 'maratona', 1], ['E2', 'fundo', 2], ['H3', 'barreiras', 3], ['P4', 'filhotes', 4],
    ['HP', 'handicap', null], ['OR', 'aberta', null], ['OR1', 'aberta', 1], ['OR2', 'aberta', 2], ['OR3', 'aberta', 3],
    ['IT', 'outra', null], ['IV', 'outra', null], ['KS', 'outra', null],
    ['T', 'trial', null], ['T1', 'trial', null], ['T2', 'trial', null], ['T3', 'trial', null], ['T6', 'trial', null],
    ['N1', 'novatos', 1], ['N3', 'novatos', 3], ['ON2', 'novatos', 2], ['ON3', 'novatos', 3], ['AA0', 'graduada', 0]
  ];
  casos.forEach(function (c) {
    var d = grades.descrever(c[0]);
    conferirDescricao(d, c[0], c[0]);
    assert.strictEqual(d.classe, c[1], c[0] + ': classe');
    assert.strictEqual(d.nivel, c[2], c[0] + ': nível');
  });
});
teste('descrever: a frase situa o número na escala (A1 mais forte ... A10 entre as mais fracas)', function () {
  assert.ok(/A1 é a mais forte da escala\.$/.test(grades.descrever('A1').explicacao));
  assert.ok(/A1 é a mais forte; A3 fica entre as mais fortes\.$/.test(grades.descrever('A3').explicacao));
  assert.ok(/A1 é a mais forte; A6 fica no meio da escala, que costuma ir até A11\.$/.test(grades.descrever('A6').explicacao));
  assert.ok(/A1 é a mais forte; A9 fica entre as mais fracas\.$/.test(grades.descrever('A9').explicacao));
  assert.ok(/A1 é a mais forte; A12 fica entre as mais fracas\.$/.test(grades.descrever('A12').explicacao));
  assert.ok(/D1 é a mais forte; D4 fica entre as mais fracas\.$/.test(grades.descrever('D4', 'GB').explicacao));
  assert.ok(/S1 é a mais forte; S2 fica entre as mais fortes\.$/.test(grades.descrever('S2', 'GB').explicacao));
  assert.ok(/quanto maior o número, mais fraca\.$/.test(grades.descrever('A').explicacao));
});
teste('descrever: S e D trocam de sentido na Irlanda', function () {
  assert.strictEqual(grades.descrever('S3', 'GB').classe, 'fundo');
  assert.strictEqual(grades.descrever('S3', 'IRE').classe, 'sprint');
  assert.strictEqual(grades.descrever('D3', 'GB').classe, 'sprint');
  assert.strictEqual(grades.descrever('D3', 'IRE').classe, 'fundo');
  assert.strictEqual(grades.descrever('S3', 'IRE').rotulo, 'S3' + PONTO + 'sprint');
  assert.strictEqual(grades.descrever('D3', 'IRE').rotulo, 'D3' + PONTO + 'fundo');
  assert.strictEqual(grades.descrever('S3', 'ire').classe, 'sprint', 'país em minúsculas');
  assert.strictEqual(grades.descrever('S3', ' Ireland ').classe, 'sprint', 'nome do país por extenso');
  // sem país vale o sentido do Reino Unido, com a ressalva escrita; com país informado a ressalva some
  assert.strictEqual(grades.descrever('S3').classe, 'fundo');
  assert.strictEqual(grades.descrever('D3').classe, 'sprint');
  assert.ok(/Na Irlanda, o S é sprint\.$/.test(grades.descrever('S3').explicacao));
  assert.ok(/Na Irlanda, o D costuma ser prova longa\.$/.test(grades.descrever('D3').explicacao));
  assert.ok(!/Irlanda/.test(grades.descrever('S3', 'GB').explicacao));
  assert.ok(!/Irlanda/.test(grades.descrever('D3', 'GB').explicacao));
  assert.ok(/Reino Unido/.test(grades.descrever('S3', 'IRE').explicacao));
  assert.ok(/Reino Unido/.test(grades.descrever('D3', 'IRE').explicacao));
  // país que o painel não reconhece conta como não informado
  assert.strictEqual(grades.descrever('S3', 'XX').classe, 'fundo');
  assert.ok(/Na Irlanda, o S é sprint\.$/.test(grades.descrever('S3', 'XX').explicacao));
  // as outras famílias não mudam com o país (OR muda: ver o teste seguinte)
  ['B2', 'HP', 'T3', 'ON2', 'KS', 'IV', 'M1', 'H2', 'P3', 'E1', 'N2', 'IT', 'AA0', 'X7'].forEach(function (cod) {
    assert.deepStrictEqual(grades.descrever(cod, 'IRE'), grades.descrever(cod, 'GB'), cod);
    assert.deepStrictEqual(grades.descrever(cod), grades.descrever(cod, 'GB'), cod);
  });
  // A na Irlanda: a escala começa em A0, e acima dela só existe a AA0
  assert.ok(/525 jardas/.test(grades.descrever('A3', 'IRE').explicacao));
  assert.ok(/A0 é a mais forte; A3 fica entre as mais fortes\.$/.test(grades.descrever('A3', 'IRE').explicacao));
  assert.strictEqual(grades.descrever('A0', 'IRE').nivel, 0);
  assert.ok(/A0 é a mais forte da escala; acima dela, só a AA0\.$/.test(grades.descrever('A0', 'IRE').explicacao), grades.descrever('A0', 'IRE').explicacao);
  assert.ok(/A1 é a mais forte da escala\.$/.test(grades.descrever('A1', 'GB').explicacao), 'no Reino Unido não existe categoria acima da A1');
  assert.ok(/A0 fica acima de A1, no topo da escala\.$/.test(grades.descrever('A0').explicacao));
});
teste('descrever: OR no Reino Unido é corrida aberta; na Irlanda cobre também o topo das escalas graduadas', function () {
  var gb = grades.descrever('OR', 'GB'), ire = grades.descrever('OR', 'IRE');
  assert.deepStrictEqual(grades.descrever('OR'), gb, 'sem país vale o sentido do Reino Unido');
  assert.ok(/aceita galgos de qualquer pista/.test(gb.explicacao));
  assert.ok(!/Irlanda/.test(gb.explicacao));
  conferirDescricao(ire, 'OR/IRE', 'OR');
  assert.strictEqual(ire.classe, 'aberta');
  assert.strictEqual(ire.nivel, null);
  assert.strictEqual(ire.rotulo, 'OR' + PONTO + 'corrida aberta');
  assert.strictEqual(ire.explicacao, 'Na Irlanda, o site marca como OR as corridas abertas (open race) e também o topo das escalas graduadas (A0, AA0, S0, DD0). Costuma ser o nível mais alto da pista.');
  assert.ok(!/qualquer pista/.test(ire.explicacao), 'a regra britânica de pista de origem não vale para a Irlanda');
  var or1 = grades.descrever('OR1', 'IRE');
  conferirDescricao(or1, 'OR1/IRE', 'OR1');
  assert.strictEqual(or1.nivel, 1);
  assert.ok(/^Na Irlanda, o site marca como OR/.test(or1.explicacao) && /OR1 é a categoria mais alta: as competições mais importantes\.$/.test(or1.explicacao), or1.explicacao);
  // comparar continua sem resposta para aberta, com ou sem país
  assert.strictEqual(grades.comparar('A1', 'OR', 'IRE', 'IRE'), null);
  assert.strictEqual(grades.comparar('OR', 'OR', 'IRE', 'IRE'), null);
});
teste('descrever: o que não dá para conferir vem com ressalva, e nada é afirmado além do que se sabe', function () {
  var ks = grades.descrever('KS').explicacao;
  assert.ok(!/inscriç/.test(ks), 'KS: não afirma de onde vem o prêmio');
  assert.ok(/costuma pagar prêmio maior que as corridas graduadas\.$/.test(ks), ks);
  ['ON2', 'ON3', 'ON', 'N1', 'N3', 'N'].forEach(function (cod) {
    [undefined, 'GB', 'IRE'].forEach(function (pais) {
      var e = grades.descrever(cod, pais).explicacao;
      assert.ok(/ Em geral, quanto menor o número, mais forte\.$/.test(e), cod + '/' + pais + ': ' + e);
    });
  });
  assert.ok(/em geral com 8 curvas ou mais\. /.test(grades.descrever('M1').explicacao), grades.descrever('M1').explicacao);
  assert.ok(!/a distância mais longa/.test(grades.descrever('M1').explicacao), 'M: pode haver categoria mais longa que a maratona');
  assert.ok(/distância longa, em geral com 6 curvas\. /.test(grades.descrever('S2', 'GB').explicacao), grades.descrever('S2', 'GB').explicacao);
  assert.ok(/distância curta, com 2 curvas\. /.test(grades.descrever('D2', 'GB').explicacao), 'sprint tem 2 curvas em qualquer pista');
  assert.ok(/costuma indicar corrida graduada de distância longa \(em geral, 6 curvas\)/.test(grades.descrever('D3', 'IRE').explicacao));
  assert.ok(/; em geral, quanto menor o número, mais forte\.$/.test(grades.descrever('X7').explicacao));
  assert.ok(/mais longa que a padrão da pista\. /.test(grades.descrever('E1').explicacao), 'E: texto genérico, sem número de curvas');
  assert.ok(!/curvas/.test(grades.descrever('E1').explicacao));
  // AA0: o topo irlandês não é só das 525 jardas (há AA0 de 550 nas capturas) e no site vem como OR
  var aa = grades.descrever('AA0', 'IRE');
  conferirDescricao(aa, 'AA0', 'AA0');
  assert.strictEqual(aa.explicacao, 'Topo da escala irlandesa das corridas de 4 curvas (525 jardas, cerca de 480 m, ou distância próxima). Fica acima de A0 e de A1. No site, costuma aparecer como OR.');
  // trial: só afirma quantos galgos correram quando o número está entre 1 e 6
  assert.ok(/costuma indicar/.test(grades.descrever('T0').explicacao) && /costuma indicar/.test(grades.descrever('T7').explicacao));
});
teste('descrever: código não identificado vira rótulo de uma linha só, sem caractere partido ao meio', function () {
  var fim = PONTO + 'categoria não identificada';
  assert.strictEqual(grades.descrever('A1\nB2').rotulo, 'A1 B2' + fim);
  assert.strictEqual(grades.descrever('a\t\t/\r\nb').rotulo, 'a / b' + fim);
  assert.strictEqual(grades.descrever('x\u0000/\u0007y').rotulo, 'x / y' + fim, 'caractere de controle vira espaço');
  assert.strictEqual(grades.descrever('\u200b?\u200b').rotulo, '?' + fim, 'caractere invisível não vai para o rótulo');
  var inverte = String.fromCharCode(0x202e);   // marca que inverte a direção do texto na tela
  assert.strictEqual(grades.descrever('ab' + inverte + '/cd').rotulo, 'ab /cd' + fim, 'marca de direção não vai para o rótulo');
  assert.deepStrictEqual(grades.partes('A' + inverte + '3'), { familia: 'A', numero: 3, bruto: 'A' + inverte + '3' });
  // só ruído (controle, invisíveis) é o mesmo que nada
  ['\u0001\u0002', '\u200b', ' \u200b\u0000\t'].forEach(function (x) {
    assert.deepStrictEqual(grades.descrever(x), grades.descrever(''), JSON.stringify(x));
  });
  assert.deepStrictEqual(grades.descrever(''), { classe: 'outra', nivel: null, rotulo: 'sem categoria', explicacao: 'Categoria não informada.' });
  var cao = '\ud83d\udc15';   // um caractere que ocupa dois códigos
  var soltos = /[\ud800-\udbff](?![\udc00-\udfff])|(?:^|[^\ud800-\udbff])[\udc00-\udfff]/;
  var r1 = grades.descrever('aaaaaaaaaaa' + cao + 'zz').rotulo;
  assert.strictEqual(r1, 'aaaaaaaaaaa…' + fim);
  assert.ok(!soltos.test(r1), 'metade de caractere no rótulo');
  var r2 = grades.descrever(new Array(9).join(cao)).rotulo;
  assert.strictEqual(r2, new Array(7).join(cao) + '…' + fim);
  assert.ok(!soltos.test(r2), 'metade de caractere no rótulo');
  assert.strictEqual(grades.descrever('exatamente12').rotulo, 'exatamente12' + fim, '12 caracteres cabem inteiros');
  assert.strictEqual(grades.descrever('exatamente123').rotulo, 'exatamente12…' + fim);
  [' A1/A2 ', 'A1\nB2', new Array(300).join('linha\n')].forEach(function (x) {
    var d = grades.descrever(x);
    conferirDescricao(d, JSON.stringify(x).slice(0, 20));
    assert.ok(!/[\u0000-\u001f]/.test(d.rotulo), 'rótulo com quebra de linha ou controle');
    assert.ok(d.rotulo.length <= 13 + fim.length, 'rótulo comprido: ' + d.rotulo.length);
  });
});
teste('descrever: trial, aberta e handicap', function () {
  assert.strictEqual(grades.descrever('T').rotulo, 'T' + PONTO + 'trial sozinho');
  assert.strictEqual(grades.descrever('T1').rotulo, 'T1' + PONTO + 'trial sozinho');
  assert.strictEqual(grades.descrever('T2').rotulo, 'T2' + PONTO + 'trial com 2 galgos');
  assert.strictEqual(grades.descrever('T3').rotulo, 'T3' + PONTO + 'trial com 3 galgos');
  assert.strictEqual(grades.descrever('T6').rotulo, 'T6' + PONTO + 'trial com 6 galgos');
  assert.strictEqual(grades.descrever('T9').rotulo, 'T9' + PONTO + 'trial', 'número fora de 1 a 6: não afirma quantos correram');
  assert.ok(/sozinho/.test(grades.descrever('T').explicacao));
  assert.ok(/sozinho/.test(grades.descrever('T1').explicacao));
  assert.ok(!/sozinho/.test(grades.descrever('T2').explicacao));
  assert.ok(/\(aqui, 2\)/.test(grades.descrever('T2').explicacao));
  assert.ok(/\(aqui, 4\)/.test(grades.descrever('T4').explicacao));
  assert.ok(/treino cronometrado/.test(grades.descrever('T2').explicacao));
  assert.ok(/costuma indicar/.test(grades.descrever('T9').explicacao));
  assert.strictEqual(grades.descrever('OR').rotulo, 'OR' + PONTO + 'corrida aberta');
  assert.strictEqual(grades.descrever('OR1').rotulo, 'OR1' + PONTO + 'corrida aberta, categoria 1');
  assert.ok(/open race/.test(grades.descrever('OR3').explicacao));
  assert.ok(/OR1 é a categoria mais alta: /.test(grades.descrever('OR1').explicacao));
  assert.ok(/OR1 é a categoria mais alta; OR2 vem logo abaixo\.$/.test(grades.descrever('OR2').explicacao));
  assert.ok(/OR1 é a categoria mais alta; OR3 é a mais baixa das numeradas\.$/.test(grades.descrever('OR3').explicacao));
  assert.ok(/OR1 é a mais importante/.test(grades.descrever('OR').explicacao));
  assert.strictEqual(grades.descrever('HP').rotulo, 'HP' + PONTO + 'handicap');
  assert.ok(/não são comparáveis/.test(grades.descrever('HP').explicacao));
  assert.strictEqual(grades.descrever('KS').rotulo, 'KS' + PONTO + 'kennel sweepstake');
  assert.strictEqual(grades.descrever('IV').rotulo, 'IV' + PONTO + 'por convite');
  assert.ok(/fora da escala normal/.test(grades.descrever('KS').explicacao) && /fora da escala normal/.test(grades.descrever('IV').explicacao));
});
teste('descrever: família desconhecida vira "outra", com explicação genérica e honesta', function () {
  var d = grades.descrever('X7');
  conferirDescricao(d, 'X7', 'X7');
  assert.strictEqual(d.classe, 'outra');
  assert.strictEqual(d.nivel, 7);
  assert.ok(/^Categoria X7 da pista/.test(d.explicacao), d.explicacao);
  assert.ok(/quanto menor o número, mais forte\.$/.test(d.explicacao), d.explicacao);
  var semNumero = grades.descrever('zz');
  conferirDescricao(semNumero, 'zz', 'ZZ');
  assert.strictEqual(semNumero.classe, 'outra');
  assert.strictEqual(semNumero.nivel, null);
  assert.ok(!/menor o número/.test(semNumero.explicacao), semNumero.explicacao);
});
teste('descrever: nunca lança, nem com entrada estranha', function () {
  var esquisitos = [null, undefined, '', ' ', 0, 5, -1, NaN, Infinity, true, false, {}, [], ['A1'], function () {}, Symbol('x'), Object.create(null),
    { toString: function () { throw new Error('não chame'); } }, new Date(0), 'A1/A2', 'Grade: (A3)', 'Open Race', '???', 'ÁÉ',
    new Array(5001).join('A'), 'A1\n', '\tor3\t', '__proto__', 'constructor', 'toString', 'hasOwnProperty', 'T0', 'T99', 'OR0', 'A999', 'A1000',
    '<img src=x onerror=alert(1)>', 'Reserves'];
  var paises = [undefined, null, '', 'GB', 'IRE', 'ire', 'XX', 0, {}, [], Symbol('p'), '__proto__', 'constructor'];
  var n = 0;
  esquisitos.forEach(function (x, i) {
    paises.forEach(function (p, j) {
      var d;
      try { d = grades.descrever(x, p); } catch (e) { assert.fail('descrever lançou no caso ' + i + '/' + j + ': ' + ((e && e.message) || e)); }
      conferirDescricao(d, 'caso ' + i + '/' + j);
      n++;
    });
  });
  assert.strictEqual(n, esquisitos.length * paises.length);
  assert.strictEqual(grades.descrever(null).classe, 'outra');
  assert.strictEqual(grades.descrever(null).nivel, null);
  assert.strictEqual(grades.descrever('A1/A2').classe, 'outra');
  assert.ok(grades.descrever(new Array(5001).join('A')).rotulo.length < 60, 'rótulo de texto comprido é encurtado');
});

// ---------- todos os códigos das capturas ----------
var EM_OUTRA = [];
teste('capturas (lista fixa): descrever() dá classe e rótulo para os ' + CODIGOS_CAPTURAS.length + ' códigos reais', function () {
  assert.strictEqual(CODIGOS_CAPTURAS.length, 43);
  CODIGOS_CAPTURAS.forEach(function (cod) {
    [undefined, 'GB', 'IRE'].forEach(function (pais) {
      conferirDescricao(descreverSemLancar(cod, pais), cod + '/' + pais, cod);
    });
    var p = grades.partes(cod);
    assert.strictEqual(p.familia + (p.numero === null ? '' : p.numero), cod, 'partes remonta o código ' + cod);
    if (grades.descrever(cod).classe === 'outra') EM_OUTRA.push(cod);
  });
});
teste('capturas (lista fixa): classe esperada de cada código no país em que apareceu', function () {
  var esperada = { GB: { A: 'graduada', B: 'graduada', D: 'sprint', S: 'fundo', HP: 'handicap', IV: 'outra', KS: 'outra', OR: 'aberta', T: 'trial' },
    IRE: { A: 'graduada', D: 'fundo', S: 'sprint', ON: 'novatos', OR: 'aberta', T: 'trial' } };
  Object.keys(CODIGOS_POR_PAIS).forEach(function (pais) {
    CODIGOS_POR_PAIS[pais].forEach(function (cod) {
      assert.ok(CODIGOS_CAPTURAS.indexOf(cod) >= 0, cod + ' está na lista geral');
      var fam = grades.partes(cod).familia;
      assert.ok(esperada[pais][fam], 'família ' + fam + ' prevista em ' + pais);
      assert.strictEqual(grades.descrever(cod, pais).classe, esperada[pais][fam], cod + ' em ' + pais);
    });
  });
  assert.deepStrictEqual(EM_OUTRA, ['IV', 'KS'], 'códigos reais que ficam em "outra"');
});
teste('capturas (dados fixos): a classe da categoria bate com a distância em que ela foi corrida', function () {
  DISTANCIAS_REAIS.forEach(function (linha) {
    var d = grades.descrever(linha.familia + '2', linha.pais);
    assert.strictEqual(DISTANCIA_DA_CLASSE[d.classe], linha.classe, linha.pais + ' ' + linha.familia + ': classe ' + d.classe);
    linha.metros.forEach(function (m) {
      assert.strictEqual(motor.distancia(m, linha.pais).classe, linha.classe, linha.pais + ' ' + linha.familia + ' ' + m + ' m');
    });
  });
});

// ---------- comparar ----------
teste('comparar: sobe = categoria mais forte hoje (número menor)', function () {
  assert.strictEqual(grades.comparar('A9', 'A8'), 'sobe');
  assert.strictEqual(grades.comparar('A8', 'A9'), 'desce');
  assert.strictEqual(grades.comparar('A8', 'A8'), 'igual');
  assert.strictEqual(grades.comparar('A10', 'A1'), 'sobe');
  assert.strictEqual(grades.comparar('A9', 'A10'), 'desce', 'compara como número, não como texto');
  assert.strictEqual(grades.comparar('a9', ' A8 '), 'sobe');
  assert.strictEqual(grades.comparar('D3', 'D4'), 'desce');
  assert.strictEqual(grades.comparar('S4', 'S2'), 'sobe');
  assert.strictEqual(grades.comparar('B2', 'B2'), 'igual');
  assert.strictEqual(grades.comparar('ON3', 'ON2'), 'sobe');
  assert.strictEqual(grades.comparar('A1', 'A0'), 'sobe');
  assert.strictEqual(grades.comparar('A0', 'AA0'), 'sobe', 'AA0 fica acima de A0 na mesma escala');
  assert.strictEqual(grades.comparar('AA0', 'A1'), 'desce');
  assert.strictEqual(grades.comparar('Grade: (A3)', 'A2'), 'sobe', 'aceita o rótulo do site');
  assert.strictEqual(grades.comparar('A01', 'A1'), 'igual', 'zero à esquerda não muda o número');
});
teste('comparar: AA fica acima de toda a escala A, como diz a explicação', function () {
  assert.ok(/Fica acima de A0 e de A1\./.test(grades.descrever('AA1').explicacao));
  [['A0', 'AA0'], ['A0', 'AA1'], ['A0', 'AA9'], ['A1', 'AA1'], ['A10', 'AA0']].forEach(function (par) {
    assert.strictEqual(grades.comparar(par[0], par[1]), 'sobe', par.join(' -> '));
    assert.strictEqual(grades.comparar(par[1], par[0]), 'desce', par[1] + ' -> ' + par[0]);
  });
  assert.strictEqual(grades.comparar('AA0', 'AA0'), 'igual');
  assert.strictEqual(grades.comparar('AA1', 'AA0'), 'sobe');
});
teste('comparar: trial, aberta, handicap, especiais, famílias diferentes e famílias desconhecidas dão null', function () {
  [['D4', 'A8'], ['A8', 'D4'], ['B2', 'A2'], ['S2', 'D2'], ['T3', 'A8'], ['A8', 'T'], ['T', 'T'], ['T3', 'T3'], ['T2', 'T3'],
    ['OR', 'OR'], ['OR3', 'OR1'], ['OR1', 'OR1'], ['OR', 'A1'], ['A1', 'OR'], ['A1', 'OR1'], ['HP', 'HP'], ['HP', 'A3'], ['KS', 'KS'], ['IV', 'IV'], ['IV', 'KS'], ['IT', 'IT'],
    ['A', 'A'], ['A', 'A3'], ['A3', 'A'], ['ON2', 'N2'], ['ON2', 'OR'], ['X3', 'Y2'], [null, 'A8'], ['A8', null], [undefined, undefined],
    ['', ''], ['A8', ''], ['A1/A2', 'A2'], [{}, []], [5, 5], ['9', '8'], ['Open Race', 'OR'],
    // família que o painel não conhece: não se sabe o que o número quer dizer (num trial, por exemplo, é a quantidade de galgos)
    ['X3', 'X2'], ['X2', 'X3'], ['X2', 'X2'], ['RACE1', 'RACE2'], ['DD0', 'DD1'], ['SS0', 'S1'], ['ZZ9', 'ZZ9']].forEach(function (par) {
    assert.strictEqual(grades.comparar(par[0], par[1]), null, JSON.stringify(par));
  });
});
teste('comparar: matriz de códigos reais e inventados (só responde dentro da mesma escala; a ordem inversa dá o contrário)', function () {
  var ESCALA = { A: 'A', AA: 'A', B: 'B', D: 'D', S: 'S', M: 'M', E: 'E', H: 'H', P: 'P', N: 'N', ON: 'ON' };   // famílias graduadas
  var codigos = CODIGOS_CAPTURAS.concat(['A0', 'AA0', 'AA1', 'M1', 'M2', 'E1', 'E3', 'H1', 'H2', 'P1', 'P5', 'N1', 'N2', 'ON1', 'IT', 'IT2', 'IV1', 'KS3', 'HP2',
    'OR0', 'T0', 'T6', 'X1', 'X2', 'ZZ9', 'RACE1', 'RACE2', 'DD0', 'SS0', 'A', 'D', '', '??', 'A1/A2']);
  /** Força de um código numa escala: [0 se AA (acima de toda a escala A), número]; null se não tem lugar em escala nenhuma. */
  function lugar(cod) {
    var p = grades.partes(cod);
    if (!p.familia || p.numero === null || !Object.prototype.hasOwnProperty.call(ESCALA, p.familia)) return null;
    return { escala: ESCALA[p.familia], ordem: [p.familia === 'AA' ? 0 : 1, p.numero] };
  }
  var respostas = { sobe: 0, desce: 0, igual: 0, nenhuma: 0 };
  codigos.forEach(function (a) {
    codigos.forEach(function (b) {
      var la = lugar(a), lb = lugar(b), esperado = null;
      if (la && lb && la.escala === lb.escala) {
        var dif = (lb.ordem[0] - la.ordem[0]) || (lb.ordem[1] - la.ordem[1]);
        esperado = dif < 0 ? 'sobe' : dif > 0 ? 'desce' : 'igual';
      }
      var r = grades.comparar(a, b);
      assert.strictEqual(r, esperado, JSON.stringify(a) + ' -> ' + JSON.stringify(b));
      assert.strictEqual(grades.comparar(b, a), r === 'sobe' ? 'desce' : r === 'desce' ? 'sobe' : r, 'ordem inversa de ' + JSON.stringify(a) + ' -> ' + JSON.stringify(b));
      respostas[r === null ? 'nenhuma' : r]++;
    });
  });
  assert.strictEqual(respostas.sobe, respostas.desce, 'tantos "sobe" quantos "desce"');
  assert.ok(respostas.sobe >= 100 && respostas.igual >= 30 && respostas.nenhuma >= 1000, 'matriz degenerada: ' + JSON.stringify(respostas));
  // nenhum código de trial, aberta, handicap ou corrida especial se compara com coisa alguma, nem consigo mesmo
  ['T', 'T1', 'T2', 'T3', 'T4', 'T6', 'OR', 'OR1', 'OR2', 'OR3', 'HP', 'HP2', 'IV', 'KS', 'IT'].forEach(function (esp) {
    codigos.forEach(function (c) {
      assert.strictEqual(grades.comparar(esp, c), null, esp + ' -> ' + c);
      assert.strictEqual(grades.comparar(c, esp), null, c + ' -> ' + esp);
    });
  });
});
teste('comparar: países opcionais (Irlanda x Reino Unido não se comparam)', function () {
  assert.strictEqual(grades.comparar('A3', 'A5', 'IRE', 'GB'), null);
  assert.strictEqual(grades.comparar('S3', 'S3', 'GB', 'IRE'), null);
  assert.strictEqual(grades.comparar('A3', 'A5', 'GB', 'GB'), 'desce');
  assert.strictEqual(grades.comparar('A3', 'A5', 'IRE', 'IRE'), 'desce');
  assert.strictEqual(grades.comparar('A3', 'A5', 'IRE'), 'desce', 'só um país informado: compara');
  assert.strictEqual(grades.comparar('A3', 'A5', null, 'GB'), 'desce');
});

// ---------- lista ----------
teste('lista: uma linha por família, pronta para a tela de ajuda', function () {
  var lista = grades.lista;
  assert.ok(Array.isArray(lista));
  assert.ok(lista.length >= 12 && lista.length <= 18, 'tamanho ' + lista.length);
  assert.strictEqual(lista[0].codigo, 'A1–A11');
  var vistos = {};
  lista.forEach(function (l) {
    assert.deepStrictEqual(Object.keys(l).sort(), ['codigo', 'explicacao']);
    assert.ok(typeof l.codigo === 'string' && l.codigo.trim() !== '');
    assert.ok(typeof l.explicacao === 'string' && l.explicacao.trim() !== '' && /\.$/.test(l.explicacao), l.codigo);
    assert.ok(l.explicacao.length <= 260, l.codigo + ': ' + l.explicacao.length);
    assert.ok(!vistos[l.codigo], 'código repetido: ' + l.codigo);
    vistos[l.codigo] = true;
  });
  // toda família conhecida (inclusive todas as que aparecem nas capturas) tem linha
  ['A', 'B', 'D', 'S', 'M', 'E', 'H', 'P', 'HP', 'OR', 'IT', 'IV', 'KS', 'T', 'N', 'ON'].forEach(function (fam) {
    var re = new RegExp('(^|[^A-Z])' + fam + '(\\d|[^A-Za-z]|$)');
    assert.ok(lista.some(function (l) { return re.test(l.codigo); }), 'família sem linha na lista: ' + fam);
  });
  CODIGOS_CAPTURAS.forEach(function (cod) {
    var fam = grades.partes(cod).familia;
    var re = new RegExp('(^|[^A-Z])' + fam + '(\\d|[^A-Za-z]|$)');
    assert.ok(lista.some(function (l) { return re.test(l.codigo); }), 'código das capturas sem linha na lista: ' + cod);
  });
});
teste('lista: diz o mesmo que descrever(), com as mesmas ressalvas', function () {
  function linha(codigo) {
    var achadas = grades.lista.filter(function (l) { return l.codigo === codigo; });
    assert.strictEqual(achadas.length, 1, 'linha ' + codigo);
    return achadas[0].explicacao;
  }
  assert.ok(!/inscriç/.test(linha('KS')) && /costuma pagar prêmio maior que as graduadas\.$/.test(linha('KS')), linha('KS'));
  assert.ok(/em geral com 8 curvas ou mais\.$/.test(linha('M1, M2…')), linha('M1, M2…'));
  assert.ok(/em geral com 6 curvas \(cerca de 575 a 715 m\)/.test(linha('S1–S6')), linha('S1–S6'));
  assert.ok(/com 2 curvas \(cerca de 240 a 300 m\)/.test(linha('D1–D5')), linha('D1–D5'));
  assert.ok(/acima dela, só a AA0\. No site, A0 e AA0 costumam aparecer como OR\.$/.test(linha('A0–A10 (Irlanda)')), linha('A0–A10 (Irlanda)'));
  assert.ok(/S é sprint \(2 curvas\) e D costuma ser prova longa \(em geral, 6 curvas\)\.$/.test(linha('S e D (Irlanda)')), linha('S e D (Irlanda)'));
  assert.ok(/Em geral, quanto menor o número, mais forte\.$/.test(linha('N1–N3 e ON (Irlanda)')), linha('N1–N3 e ON (Irlanda)'));
  assert.ok(/T ou T1 = sozinho/.test(linha('T, T1–T6')));
  // as faixas de metros citadas na lista cobrem o que apareceu nas capturas do Reino Unido
  DISTANCIAS_REAIS.forEach(function (d) {
    if (d.pais !== 'GB') return;
    var faixa = { A: [400, 500], D: [238, 305], S: [575, 715] }[d.familia];
    if (faixa) d.metros.forEach(function (m) { assert.ok(m >= faixa[0] && m <= faixa[1], d.familia + ' ' + m + ' m fora da faixa citada na lista'); });
  });
});
teste('textos: português sem espaço dobrado, pontuação solta, frase em minúscula nem resto de código', function () {
  var textos = [];
  var codigos = CODIGOS_CAPTURAS.concat(['A0', 'AA0', 'A', 'B', 'D', 'S', 'M1', 'M', 'E1', 'H1', 'P1', 'N1', 'N', 'ON', 'IT', 'T0', 'T5', 'T6', 'T7', 'OR0', 'OR4', 'X7', 'X', '??', '']);
  codigos.forEach(function (cod) {
    [undefined, 'GB', 'IRE'].forEach(function (pais) {
      var d = grades.descrever(cod, pais);
      textos.push({ de: 'explicação de ' + cod + '/' + pais, texto: d.explicacao, frase: true });
      textos.push({ de: 'rótulo de ' + cod + '/' + pais, texto: d.rotulo, frase: false });
    });
  });
  grades.lista.forEach(function (l) {
    textos.push({ de: 'lista ' + l.codigo, texto: l.explicacao, frase: true });
    textos.push({ de: 'código da lista ' + l.codigo, texto: l.codigo, frase: false });
  });
  [1, 264, 330, 366, 480, 600, 750, 900].forEach(function (m) {
    [undefined, 'GB', 'IRE'].forEach(function (pais) { textos.push({ de: 'distância ' + m + '/' + pais, texto: motor.distancia(m, pais).rotulo, frase: false }); });
  });
  assert.ok(textos.length > 400, 'textos conferidos: ' + textos.length);
  textos.forEach(function (t) {
    var s = t.texto;
    assert.ok(typeof s === 'string' && s !== '', t.de + ': vazio');
    assert.strictEqual(s, s.trim(), t.de + ': espaço nas pontas');
    assert.ok(!/ {2}/.test(s), t.de + ': espaço dobrado em "' + s + '"');
    assert.ok(!/\s[.,;:!?)]/.test(s), t.de + ': espaço antes de pontuação em "' + s + '"');
    assert.ok(!/[,;:](?=[^\s)])/.test(s), t.de + ': falta espaço depois de pontuação em "' + s + '"');
    assert.ok(!/\.\.|,,|;;|\( | \)|\(\)/.test(s), t.de + ': pontuação repetida ou parêntese solto em "' + s + '"');
    assert.strictEqual((s.match(/\(/g) || []).length, (s.match(/\)/g) || []).length, t.de + ': parênteses desencontrados em "' + s + '"');
    assert.ok(!/undefined|NaN|null|\[object|function|true|false/.test(s), t.de + ': resto de código em "' + s + '"');
    if (!t.frase) return;
    assert.ok(/^[A-ZÀ-Ú]/.test(s), t.de + ': não começa com maiúscula: "' + s + '"');
    assert.ok(/\.$/.test(s), t.de + ': não termina com ponto: "' + s + '"');
    assert.ok(s.length <= 260, t.de + ': ' + s.length + ' caracteres');
    // depois de ponto final, a frase seguinte começa com maiúscula
    assert.ok(!/\. [a-zà-ú]/.test(s), t.de + ': frase começando em minúscula em "' + s + '"');
  });
});

// ---------- distância ----------
/* Resultados esperados de distancia(). O rótulo só diz um número de curvas quando ele vale em qualquer pista. */
var DIST = {
  sprint: { classe: 'sprint', curvas: 2, rotulo: 'sprint, 2 curvas' },
  padrao: { classe: 'padrão', curvas: 4, rotulo: 'padrão, 4 curvas' },
  padraoIncerto: { classe: 'padrão', curvas: 4, rotulo: 'padrão, 2 ou 4 curvas' },   // 330 a 399 m sem país
  longa: { classe: 'longa', curvas: 6, rotulo: 'longa, 6 curvas' },
  longaIncerta: { classe: 'longa', curvas: 6, rotulo: 'longa, 6 ou 8 curvas' },       // 740 a 780 m
  maratona: { classe: 'maratona', curvas: 8, rotulo: 'maratona, 8 curvas ou mais' }
};
teste('distancia: faixas e limites', function () {
  [[1, DIST.sprint], [238, DIST.sprint], [264, DIST.sprint], [329, DIST.sprint], [329.9, DIST.sprint],
    [330, DIST.padraoIncerto], [366, DIST.padraoIncerto], [399.9, DIST.padraoIncerto],
    [400, DIST.padrao], [480, DIST.padrao], [570, DIST.padrao],
    [571, DIST.longa], [630, DIST.longa], [712, DIST.longa], [739.9, DIST.longa],
    [740, DIST.longaIncerta], [750, DIST.longaIncerta], [780, DIST.longaIncerta],
    [781, DIST.maratona], [900, DIST.maratona], [1100, DIST.maratona]].forEach(function (c) {
    assert.deepStrictEqual(motor.distancia(c[0]), c[1], c[0] + ' m');
  });
  assert.deepStrictEqual(motor.distancia('480'), DIST.padrao);
  assert.deepStrictEqual(motor.distancia('491m'), DIST.padrao);
  assert.deepStrictEqual(motor.distancia(' 264 m '), DIST.sprint);
  assert.deepStrictEqual(motor.distancia('480M'), DIST.padrao);
  assert.deepStrictEqual(motor.distancia('0480'), DIST.padrao);
  assert.deepStrictEqual(motor.distancia('569,5'), DIST.padrao, 'vírgula decimal');
  assert.deepStrictEqual(motor.distancia('570.6'), DIST.longa, 'acima de 570 já é longa');
  assert.deepStrictEqual(motor.distancia(480, 'GB'), DIST.padrao);
});
teste('distancia: nas fronteiras, um milímetro a mais ou a menos muda a classe no lugar certo', function () {
  // [último valor da classe de baixo, primeiro da classe de cima]: 330 já é padrão; 570 ainda é padrão; 780 ainda é longa
  [[329.999, 'sprint', 330, 'padrão'], [570, 'padrão', 570.001, 'longa'], [780, 'longa', 780.001, 'maratona']].forEach(function (f) {
    [undefined, 'GB', 'XX'].forEach(function (pais) {
      assert.strictEqual(motor.distancia(f[0], pais).classe, f[1], f[0] + ' m/' + pais);
      assert.strictEqual(motor.distancia(f[2], pais).classe, f[3], f[2] + ' m/' + pais);
      assert.strictEqual(motor.distancia(String(f[0]), pais).classe, f[1], '"' + f[0] + '"/' + pais);
      assert.strictEqual(motor.distancia(f[2] + 'm', pais).classe, f[3], '"' + f[2] + 'm"/' + pais);
    });
  });
  assert.deepStrictEqual([329, 330, 570, 571, 780, 781].map(function (m) { return motor.distancia(m, 'GB').curvas; }), [2, 4, 4, 6, 6, 8]);
  // na Irlanda a fronteira do sprint é 400 m; as outras duas não mudam
  assert.strictEqual(motor.distancia(399.999, 'IRE').classe, 'sprint');
  assert.strictEqual(motor.distancia(400, 'IRE').classe, 'padrão');
  assert.strictEqual(motor.distancia(570, 'IRE').classe, 'padrão');
  assert.strictEqual(motor.distancia(570.001, 'IRE').classe, 'longa');
  assert.strictEqual(motor.distancia(780, 'IRE').classe, 'longa');
  assert.strictEqual(motor.distancia(780.001, 'IRE').classe, 'maratona');
  // a classe e o número de curvas nunca diminuem quando a distância aumenta; o rótulo tem sempre um destes formatos
  var ORDEM = ['sprint', 'padrão', 'longa', 'maratona'];
  var FORMATO = /^(sprint, 2 curvas|padrão, 4 curvas|padrão, 2 ou 4 curvas|longa, 6 curvas|longa, 6 ou 8 curvas|maratona, 8 curvas ou mais)$/;
  [undefined, 'GB', 'IRE'].forEach(function (pais) {
    var antes = null;
    for (var m = 0.5; m <= 1300; m += 0.5) {
      var d = motor.distancia(m, pais);
      assert.ok(FORMATO.test(d.rotulo), m + ' m/' + pais + ': ' + d.rotulo);
      assert.strictEqual(d.rotulo.indexOf(d.classe + ', '), 0, m + ' m: rótulo começa pela classe');
      assert.strictEqual(d.curvas, [2, 4, 6, 8][ORDEM.indexOf(d.classe)], m + ' m: curvas típicas da classe');
      if (antes) assert.ok(ORDEM.indexOf(d.classe) >= ORDEM.indexOf(antes.classe), m + ' m/' + pais + ': a classe voltou atrás');
      antes = d;
    }
  });
});
teste('distancia: o rótulo não afirma o número de curvas onde há exceção conhecida', function () {
  // 330 a 399 m: 4 curvas no Reino Unido; na Irlanda são sprints de 2 curvas. Sem país, o rótulo diz as duas coisas.
  assert.deepStrictEqual(motor.distancia(366), DIST.padraoIncerto);
  assert.deepStrictEqual(motor.distancia(366, 'XX'), DIST.padraoIncerto, 'país não reconhecido conta como não informado');
  assert.deepStrictEqual(motor.distancia(366, 'GB'), DIST.padrao);
  assert.deepStrictEqual(motor.distancia(366, 'IRE'), DIST.sprint);
  assert.deepStrictEqual(motor.distancia(400), DIST.padrao, 'de 400 m em diante são 4 curvas nos dois países');
  // 740 a 780 m: em pista pequena já são 8 curvas (os 750 m de Romford, que aparecem nas capturas, são duas voltas)
  [undefined, 'GB', 'IRE'].forEach(function (pais) {
    assert.deepStrictEqual(motor.distancia(739, pais), DIST.longa, '739/' + pais);
    assert.deepStrictEqual(motor.distancia(740, pais), DIST.longaIncerta, '740/' + pais);
    assert.deepStrictEqual(motor.distancia(750, pais), DIST.longaIncerta, '750/' + pais);
    assert.deepStrictEqual(motor.distancia(777, pais), DIST.longaIncerta, '777/' + pais);
    // maratona: 8 é o mínimo (há maratonas de 10 curvas em pistas pequenas)
    assert.deepStrictEqual(motor.distancia(925, pais), DIST.maratona, '925/' + pais);
  });
});
teste('distancia: todas as distâncias vistas nas capturas (lista fixa), no país em que apareceram', function () {
  var VISTAS = {
    GB: { sprint: [210, 238, 245, 261, 264, 268, 270, 275, 277, 280, 285, 290, 305], 'padrão': [400, 415, 435, 450, 460, 462, 480, 483, 491, 500, 515],
      longa: [575, 590, 630, 640, 659, 660, 664, 680, 684, 695, 712, 750] },
    IRE: { sprint: [274, 297, 302, 320, 366], 'padrão': [457, 480, 503, 521, 526, 549], longa: [668, 686, 777] },
    '': { sprint: [253, 260], 'padrão': [450, 460], longa: [650] }   // Oxford e Valley só aparecem em linhas sem país
  };
  var n = 0, comRessalva = [];
  Object.keys(VISTAS).forEach(function (pais) {
    Object.keys(VISTAS[pais]).forEach(function (classe) {
      VISTAS[pais][classe].forEach(function (m) {
        var d = motor.distancia(m, pais || undefined);
        assert.strictEqual(d.classe, classe, m + ' m/' + pais);
        if (/ ou /.test(d.rotulo)) comRessalva.push(pais + ' ' + m);
        n++;
      });
    });
  });
  assert.strictEqual(n, 55);
  // só duas distâncias reais caem em zona de dúvida: os 750 m de Romford e as 850 jardas (777 m) de Shelbourne Park
  assert.deepStrictEqual(comRessalva, ['GB 750', 'IRE 777']);
  // as 400 jardas de Dundalk (366 m, categoria S) só saem como sprint se o país for informado
  assert.strictEqual(motor.distancia(366, 'IRE').rotulo, 'sprint, 2 curvas');
  assert.strictEqual(motor.distancia(366).rotulo, 'padrão, 2 ou 4 curvas');
});
teste('distancia: sem valor válido devolve classe null e rótulo vazio', function () {
  var vazio = { classe: null, curvas: null, rotulo: '' };
  [null, undefined, NaN, '', ' ', 'abc', '525y', '480 metros', 0, -5, Infinity, -Infinity, true, false, {}, [], [480], function () {}, Symbol('m'), Object.create(null),
    { toString: function () { throw new Error('não chame'); } }].forEach(function (v, i) {
    assert.deepStrictEqual(motor.distancia(v), vazio, 'caso ' + i);
  });
  assert.notStrictEqual(motor.distancia(null), motor.distancia(null), 'cada chamada devolve um objeto novo');
});
teste('distancia: país opcional (na Irlanda o sprint vai até 400 m: as 400 jardas de Dundalk)', function () {
  assert.strictEqual(motor.distancia(366).classe, 'padrão', 'sem país valem as faixas do contrato');
  assert.strictEqual(motor.distancia(366, 'GB').classe, 'padrão');
  assert.strictEqual(motor.distancia(366, 'IRE').classe, 'sprint');
  assert.strictEqual(motor.distancia(366, 'IRE').curvas, 2);
  assert.strictEqual(motor.distancia(399.9, 'IRE').classe, 'sprint');
  assert.strictEqual(motor.distancia(400, 'IRE').classe, 'padrão');
  assert.strictEqual(motor.distancia(457, 'IRE').classe, 'padrão');
  assert.strictEqual(motor.distancia(686, 'IRE').classe, 'longa');
  // usada direto num map (o 2º argumento vira o índice), continua valendo a faixa padrão
  assert.deepStrictEqual([264, 366, 480, 630].map(motor.distancia).map(function (d) { return d.classe; }), ['sprint', 'padrão', 'padrão', 'longa']);
});

// ---------- idade ----------
teste('faixaEtaria: filhote < 24, jovem 24 a < 30, auge 30 a < 48, veterano >= 48', function () {
  [[0, 'filhote'], [12, 'filhote'], [23.99, 'filhote'], [24, 'jovem'], [29.99, 'jovem'], [30, 'auge'], [36, 'auge'], [47.99, 'auge'],
    [48, 'veterano'], [60, 'veterano'], [150, 'veterano'], ['36', 'auge'], ['23,5', 'filhote']].forEach(function (c) {
    assert.strictEqual(motor.faixaEtaria(c[0]), c[1], String(c[0]));
  });
  [null, undefined, NaN, '', 'abc', -1, -0.01, Infinity, -Infinity, {}, [], [36], true, false, function () {}, Symbol('i'), Object.create(null),
    { toString: function () { throw new Error('não chame'); } }].forEach(function (v, i) {
    assert.strictEqual(motor.faixaEtaria(v), null, 'caso ' + i);
  });
  // coerente com a idade calculada pelo util (nascido em 27Jun24, corrida em 2026-11-28: 29 meses)
  assert.strictEqual(motor.faixaEtaria(G.util.idadeMeses('2024-06-27', '2026-11-28')), 'jovem');
});

// ---------- segundos por corpo ----------
teste('segPorCorpo: 0.08 no Reino Unido (e por padrão), 0.07 na Irlanda', function () {
  assert.strictEqual(motor.segPorCorpo('GB'), 0.08);
  assert.strictEqual(motor.segPorCorpo('IRE'), 0.07);
  ['ire', ' IRE ', 'IE', 'IRL', 'Ireland', 'Irlanda'].forEach(function (p) {
    assert.strictEqual(motor.segPorCorpo(p), 0.07, p);
  });
  ['gb', 'UK', 'GBR'].forEach(function (p) {
    assert.strictEqual(motor.segPorCorpo(p), 0.08, p);
  });
  [undefined, null, '', 'XX', 0, {}, [], Symbol('p')].forEach(function (p) {
    assert.strictEqual(motor.segPorCorpo(p), 0.08);
  });
});

// ---------- robustez ----------
teste('nenhuma função do módulo lança, seja qual for o tipo da entrada', function () {
  var valores = [null, undefined, '', ' ', 'A10', 'T', 'IRE', 'GB', '480', 'x', 0, -0, 1, -1, 1.5, 480, 1e21, NaN, Infinity, -Infinity, true, false,
    {}, [], [1, 2], ['A1'], function () {}, Symbol('v'), Object.create(null), new Date(0), /x/,
    { toString: function () { throw new Error('não chame'); }, valueOf: function () { throw new Error('não chame'); } }];
  var movimentos = [null, 'sobe', 'desce', 'igual'];
  var faixas = [null, 'filhote', 'jovem', 'auge', 'veterano'];
  var chamadas = 0;
  valores.forEach(function (a, i) {
    valores.forEach(function (b, j) {
      var onde = 'valores ' + i + ' e ' + j;
      try {
        assert.deepStrictEqual(Object.keys(grades.partes(a)), ['familia', 'numero', 'bruto'], onde);
        conferirDescricao(grades.descrever(a, b), onde);
        assert.ok(movimentos.indexOf(grades.comparar(a, b, b, a)) >= 0, onde);
        var d = motor.distancia(a, b);
        assert.deepStrictEqual(Object.keys(d), ['classe', 'curvas', 'rotulo'], onde);
        assert.ok(faixas.indexOf(motor.faixaEtaria(a)) >= 0, onde);
        assert.ok([0.07, 0.08].indexOf(motor.segPorCorpo(a)) >= 0, onde);
      } catch (e) {
        if (e && e.code === 'ERR_ASSERTION') throw e;
        assert.fail('lançou com ' + onde + ': ' + ((e && e.message) || 'erro'));
      }
      chamadas++;
    });
  });
  assert.strictEqual(chamadas, valores.length * valores.length);
});
teste('entradas sorteadas (20 mil, semente fixa): nada lança e as respostas mantêm a forma', function () {
  var rnd = G.util.aleatorio(20261127);
  var PEDACOS = ['A', 'a', 'AA', 'B', 'D', 'S', 'M', 'E', 'H', 'P', 'N', 'ON', 'OR', 'HP', 'IT', 'IV', 'KS', 'T', 'X', 'Grade: (', ')', 'Open Race', '0', '1', '2', '3', '9', '10', '12', '99', '000',
    ' ', '\n', '\t', '/', '-', '.', ',', ':', 'm', 'ß', 'ı', 'É', '\ud83d\udc15', '\ud83d', '\u0000', '\u200b', '__proto__', 'constructor', 'IRE', 'GB', '480', '366', '570', '780', '1e3'];
  var FIXOS = [null, undefined, '', NaN, Infinity, -Infinity, 0, -0, true, false, {}, [], Symbol('x'), function () {}, Object.create(null), new Date(0), /x/, BigInt(7),
    new String('A1'), new Number(480), { valueOf: function () { throw new Error('não chame'); }, toString: function () { throw new Error('não chame'); } }];
  function sorteia() {
    var tipo = rnd();
    if (tipo < 0.12) return FIXOS[Math.floor(rnd() * FIXOS.length)];
    if (tipo < 0.3) return (rnd() - 0.2) * Math.pow(10, Math.floor(rnd() * 8) - 2);   // números de -2e4 a 8e5, com fração
    var n = 1 + Math.floor(rnd() * 4), s = '';
    while (n-- > 0) s += PEDACOS[Math.floor(rnd() * PEDACOS.length)];
    return s;
  }
  var FAMS = ['A', 'AA', 'B', 'D', 'S', 'M', 'E', 'H', 'P', 'N', 'ON', 'OR', 'HP', 'IT', 'IV', 'KS', 'T', 'X'];
  function codigo() { return FAMS[Math.floor(rnd() * FAMS.length)] + (rnd() < 0.85 ? String(Math.floor(rnd() * 13)) : ''); }
  var MOVIMENTOS = [null, 'sobe', 'desce', 'igual'], FAIXAS = [null, 'filhote', 'jovem', 'auge', 'veterano'], CLASSES_DIST = [null, 'sprint', 'padrão', 'longa', 'maratona'];
  var respostas = { codigos: 0, comparacoes: 0, distancias: 0, idades: 0 };
  for (var i = 0; i < 20000; i++) {
    var doisCodigos = rnd() < 0.3;   // em 3 de cada 10 rodadas, dois códigos bem formados (para comparar ter o que responder)
    var a = doisCodigos ? codigo() : sorteia(), b = doisCodigos ? codigo() : sorteia(), onde = 'rodada ' + i;
    try {
      var p = grades.partes(a);
      assert.deepStrictEqual(Object.keys(p), ['familia', 'numero', 'bruto'], onde);
      assert.ok(p.familia === null ? p.numero === null : /^[A-Z]{1,6}$/.test(p.familia), onde + ': família ' + p.familia);
      assert.ok(p.numero === null || (p.numero >= 0 && p.numero <= 999 && Math.floor(p.numero) === p.numero), onde + ': número ' + p.numero);
      if (p.familia) respostas.codigos++;
      conferirDescricao(grades.descrever(a, b), onde);
      var mov = grades.comparar(a, b), inv = grades.comparar(b, a);
      assert.ok(MOVIMENTOS.indexOf(mov) >= 0, onde);
      assert.strictEqual(inv, mov === 'sobe' ? 'desce' : mov === 'desce' ? 'sobe' : mov, onde + ': ordem inversa');
      assert.ok(MOVIMENTOS.indexOf(grades.comparar(a, b, b, a)) >= 0, onde);
      if (mov) respostas.comparacoes++;
      var d = motor.distancia(a, b);
      assert.deepStrictEqual(Object.keys(d), ['classe', 'curvas', 'rotulo'], onde);
      assert.ok(CLASSES_DIST.indexOf(d.classe) >= 0, onde);
      assert.ok(d.classe === null ? d.curvas === null && d.rotulo === '' : d.rotulo.indexOf(d.classe + ', ') === 0 && [2, 4, 6, 8].indexOf(d.curvas) >= 0, onde + ': ' + JSON.stringify(d));
      if (d.classe) respostas.distancias++;
      var faixa = motor.faixaEtaria(a);
      assert.ok(FAIXAS.indexOf(faixa) >= 0, onde);
      if (faixa) respostas.idades++;
      assert.ok([0.07, 0.08].indexOf(motor.segPorCorpo(a)) >= 0, onde);
    } catch (e) {
      if (e && e.code === 'ERR_ASSERTION') throw e;
      assert.fail('lançou na ' + onde + ': ' + ((e && e.message) || 'erro'));
    }
  }
  // o sorteio precisa exercitar os dois lados de cada função, não só as entradas inválidas
  assert.ok(respostas.codigos > 2000 && respostas.comparacoes > 20 && respostas.distancias > 1500 && respostas.idades > 1500, JSON.stringify(respostas));
});

// ---------- o arquivo em si ----------
teste('arquivo: padrão do contrato (IIFE, estilo conservador, sem rede nem DOM)', function () {
  var fonte = fs.readFileSync(require.resolve('../motor/dominio.js'), 'utf8');
  assert.ok(/^\/\*[\s\S]*?\*\/\s*\(function \(G\) \{\s*'use strict';/.test(fonte), 'começa com comentário e IIFE');
  var fim = "})(typeof window !== 'undefined' ? (window.G = window.G || {}) : (globalThis.G = globalThis.G || {}));";
  assert.strictEqual(fonte.trim().slice(-fim.length), fim, 'termina como manda o contrato');
  assert.ok(/var u = G\.util;\s*G\.motor = G\.motor \|\| \{\};/.test(fonte), 'pendura em G.motor sem apagar o que já existe');
  assert.ok(!/https?:\/\//i.test(fonte), 'sem endereços externos');
  var semComentarios = fonte.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s\/\/.*$/gm, '');
  assert.ok(!/=>|`/.test(semComentarios), 'sem arrow function nem template literal');
  assert.ok(!/\b(let|const|class|import|export|require|async|await)\b/.test(semComentarios), 'sem let/const/class/módulos');
  assert.ok(!/\b(document|innerHTML|insertAdjacentHTML|fetch|XMLHttpRequest|eval|localStorage)\b/.test(semComentarios), 'sem DOM, rede ou eval');
  assert.ok(!/<\/script|<!--/i.test(fonte), 'nada que quebre o <script> do painel montado');
});
teste('arquivo: sem caractere invisível, de controle ou partido no código (no módulo e neste teste)', function () {
  [require.resolve('../motor/dominio.js'), __filename].forEach(function (arquivo) {
    var texto = fs.readFileSync(arquivo, 'utf8');
    var estranhos = [];
    for (var i = 0; i < texto.length && estranhos.length < 8; i++) {
      var c = texto.charCodeAt(i);
      // controle (menos a quebra de linha), espaços especiais, invisíveis, marcas de direção e metades de caractere: no código, só como \uXXXX
      if ((c < 32 && c !== 10) || (c >= 0x7f && c <= 0xa0) || c === 0x1680 || (c >= 0x2000 && c <= 0x200f) || (c >= 0x2028 && c <= 0x202f) ||
        (c >= 0x205f && c <= 0x206f) || c === 0x3000 || c === 0xfeff || (c >= 0xd800 && c <= 0xdfff)) {
        estranhos.push('U+' + c.toString(16).toUpperCase() + ' na linha ' + texto.slice(0, i).split('\n').length);
      }
    }
    assert.deepStrictEqual(estranhos, [], path.basename(arquivo));
  });
});
teste('arquivo: recarregar não apaga o que já existe em G.motor.grades; com window, vai para window.G', function () {
  var util = require.resolve('../motor/util.js');
  var dominio = require.resolve('../motor/dominio.js');
  grades.marcaDeTeste = 123;
  delete require.cache[dominio];
  require(dominio);
  assert.strictEqual(globalThis.G.motor.grades, grades, 'o objeto grades é o mesmo depois de recarregar');
  assert.strictEqual(grades.marcaDeTeste, 123);
  delete grades.marcaDeTeste;
  assert.strictEqual(grades.descrever('A10').rotulo, 'A10' + PONTO + 'graduada padrão');
  var janela = {};
  globalThis.window = janela;
  try {
    [util, dominio].forEach(function (arq) { delete require.cache[arq]; require(arq); });
    assert.ok(janela.G && janela.G.motor && janela.G.motor.grades, 'pendurou em window.G');
    assert.notStrictEqual(janela.G, G);
    assert.strictEqual(janela.G.motor.distancia(480).rotulo, 'padrão, 4 curvas');
    assert.strictEqual(janela.G.motor.grades.descrever('D4').classe, 'sprint');
    assert.strictEqual(janela.G.motor.grades.comparar('A9', 'A8'), 'sobe');
    assert.strictEqual(janela.G.motor.faixaEtaria(50), 'veterano');
    assert.strictEqual(janela.G.motor.segPorCorpo('IRE'), 0.07);
  } finally {
    delete globalThis.window;
  }
});

// ---------- capturas reais, lidas de novo (quando a pasta existe) ----------
function andar(o, visita) {
  if (Array.isArray(o)) { o.forEach(function (x) { andar(x, visita); }); return; }
  if (o && typeof o === 'object') {
    visita(o);
    Object.keys(o).forEach(function (k) { andar(o[k], visita); });
  }
}
function metrosDe(v) {
  var m = /^\s*(\d+)/.exec(v === null || v === undefined ? '' : String(v));
  return m ? Number(m[1]) : null;
}
function ordemDeCodigo(a, b) {
  var pa = /^([A-Z]*)(\d*)$/.exec(a) || [a, a, ''], pb = /^([A-Z]*)(\d*)$/.exec(b) || [b, b, ''];
  return pa[1] < pb[1] ? -1 : pa[1] > pb[1] ? 1 : Number(pa[2] || -1) - Number(pb[2] || -1);
}
/** Lê a pasta e devolve tudo o que há de grade nas capturas: códigos, país e distância de cada ocorrência. */
function extrair(pasta) {
  var CHAVES = ['raceGrade', 'gradeCde', 'rGradeCde', 'bestTimeGrade', 'gradeDescription'];
  var arquivos = fs.readdirSync(pasta).filter(function (f) { return /\.json$/i.test(f); }).sort();
  var docs = [];
  arquivos.forEach(function (nome) {
    var item, dados;
    try { item = JSON.parse(fs.readFileSync(path.join(pasta, nome), 'utf8')); } catch (e) { return; }
    if (!item || typeof item.corpo !== 'string' || !item.corpo) return;
    try { dados = JSON.parse(item.corpo); } catch (e2) { return; }
    docs.push(dados);
  });
  var paisDaPista = {};
  docs.forEach(function (d) {
    andar(d, function (o) {
      if (o.trackId !== null && o.trackId !== undefined && o.trackId !== '' && typeof o.country === 'string' && o.country) paisDaPista[String(o.trackId)] = o.country;
    });
  });
  var r = { arquivos: arquivos.length, lidos: docs.length, codigos: {}, vazios: 0, ocorrencias: 0, pares: {}, medidas: [], rotulos: [], trials: [],
    distancias: [], linhasTrial: [], titulos: [], premios: [] };
  docs.forEach(function (d) {
    andar(d, function (o) {
      var pais = typeof o.country === 'string' && o.country ? o.country : (paisDaPista[String(o.trackId)] || null);
      var dist = 'distance' in o ? metrosDe(o.distance) : 'distanceTitle' in o ? metrosDe(o.distanceTitle) : 'distMetre' in o ? metrosDe(o.distMetre) : null;
      if (dist) r.distancias.push({ pais: pais, metros: dist });
      // linhas de forma (aba Form e ficha do cão): tipo de trial, colocação e nome do outro galgo
      if (typeof o.trialFlag === 'string') r.linhasTrial.push({ flag: o.trialFlag, pos: o.rOutcomeId, outro: o.otherDTxt, codigo: typeof o.gradeCde === 'string' ? o.gradeCde.trim() : null });
      // corridas com título e grade (listas de reuniões, resultados e linhas de forma)
      var gradeDaLinha = typeof o.raceGrade === 'string' ? o.raceGrade : typeof o.gradeCde === 'string' ? o.gradeCde : typeof o.rGradeCde === 'string' ? o.rGradeCde : '';
      if (typeof o.raceTitle === 'string' && o.raceTitle && gradeDaLinha.trim()) {
        var idCorrida = o.raceId !== undefined && o.raceId !== null ? o.raceId : o.rInstId;
        r.titulos.push({ id: idCorrida === undefined || idCorrida === null ? o.raceTitle : String(idCorrida), pais: pais, titulo: o.raceTitle, codigo: gradeDaLinha.trim() });
      }
      var premio = Number('prizeSterling' in o ? o.prizeSterling : o.racePrize);
      if (typeof o.raceGrade === 'string' && o.raceGrade.trim() && typeof o.trackName === 'string' && o.trackName && premio > 0) {
        r.premios.push({ pista: o.trackName, codigo: o.raceGrade.trim(), premio: premio });
      }
      CHAVES.forEach(function (k) {
        if (typeof o[k] !== 'string') return;
        var cod = o[k].trim();
        r.ocorrencias++;
        if (!cod) { r.vazios++; return; }
        r.codigos[cod] = (r.codigos[cod] || 0) + 1;
        if (pais) r.pares[pais + '|' + cod] = true;
        if (pais && dist && k !== 'bestTimeGrade') r.medidas.push({ pais: pais, codigo: cod, metros: dist });
        if (k === 'gradeCde' && typeof o.trialFlag === 'string') r.trials.push({ codigo: cod, trial: o.trialFlag !== 'NT' });
      });
      if (typeof o.title_test === 'string') {
        o.title_test.split(',').forEach(function (c) { c = c.trim(); if (c) r.codigos[c] = (r.codigos[c] || 0) + 1; });
      }
      if (typeof o.gradeTitle === 'string' && typeof o.raceGrade === 'string') r.rotulos.push({ rotulo: o.gradeTitle, codigo: o.raceGrade.trim() });
    });
  });
  return r;
}

var pedida = process.argv[2] || process.env.GALGOS_CAP || '';
var pasta = pedida || CAP_PADRAO;
if (pedida && !fs.existsSync(pedida)) {
  teste('capturas reais: a pasta informada existe', function () { assert.fail('pasta não encontrada: ' + pedida); });
} else if (!fs.existsSync(pasta)) {
  notas.push('capturas reais: pasta padrão ausente; valeram só os dados fixos (passe a pasta como argumento ou em GALGOS_CAP).');
} else {
  var cap = null;
  teste('capturas reais: lê a pasta e encontra códigos de grade', function () {
    cap = extrair(pasta);
    assert.ok(cap.lidos > 0, 'nenhuma captura legível em ' + pasta);
    assert.ok(Object.keys(cap.codigos).length > 0, 'nenhum código de grade encontrado');
  });
  teste('capturas reais: descrever() não lança e dá classe e rótulo para TODOS os códigos encontrados', function () {
    assert.ok(cap, 'extração falhou');
    var codigos = Object.keys(cap.codigos).sort(ordemDeCodigo);
    var outra = [];
    codigos.forEach(function (cod) {
      var p = grades.partes(cod);
      var canonico = p.familia ? p.familia + (p.numero === null ? '' : p.numero) : null;
      [undefined, 'GB', 'IRE'].forEach(function (pais) { conferirDescricao(descreverSemLancar(cod, pais), cod + '/' + pais, canonico); });
      if (grades.descrever(cod).classe === 'outra') outra.push(cod);
    });
    Object.keys(cap.pares).forEach(function (par) {
      var x = par.split('|');
      conferirDescricao(descreverSemLancar(x[1], x[0]), par);
    });
    conferirDescricao(descreverSemLancar('', undefined), 'grade vazia');   // trials na ficha do cão e bestTimeGrade vazio
    var novos = codigos.filter(function (c) { return CODIGOS_CAPTURAS.indexOf(c) < 0; });
    var sumidos = CODIGOS_CAPTURAS.filter(function (c) { return codigos.indexOf(c) < 0; });
    notas.push('capturas reais: ' + cap.lidos + ' de ' + cap.arquivos + ' arquivos com corpo; ' + cap.ocorrencias + ' campos de grade (' + cap.vazios + ' vazios); ' +
      codigos.length + ' códigos distintos: ' + codigos.join(' '));
    notas.push('capturas reais: códigos na classe "outra": ' + (outra.join(', ') || 'nenhum'));
    if (novos.length) notas.push('ATENÇÃO: códigos novos nas capturas, fora da lista fixa do teste (acrescente): ' + novos.join(', '));
    if (sumidos.length) notas.push('capturas reais: códigos da lista fixa que não estão nesta pasta: ' + sumidos.join(', '));
  });
  teste('capturas reais: a classe da categoria bate com a distância de cada corrida (A, B, D, S por país)', function () {
    assert.ok(cap, 'extração falhou');
    var conferidas = 0, erradas = [];
    cap.medidas.forEach(function (x) {
      var p = grades.partes(x.codigo);
      if (FAMILIAS_COM_DISTANCIA.indexOf(p.familia) < 0) return;
      var esperada = DISTANCIA_DA_CLASSE[grades.descrever(x.codigo, x.pais).classe];
      var obtida = motor.distancia(x.metros, x.pais).classe;
      conferidas++;
      if (esperada !== obtida) erradas.push(x.pais + ' ' + x.codigo + ' ' + x.metros + ' m: categoria diz ' + esperada + ', distância diz ' + obtida);
    });
    // pasta só com ficha de galgo ou aba Stats não traz o país: nesse caso não há o que conferir (e não é defeito do módulo)
    notas.push('capturas reais: ' + conferidas + ' ocorrências de A/B/D/S com país e distância conferidas contra a classe de distância');
    assert.strictEqual(erradas.length, 0, erradas.length + ' divergência(s):\n' + erradas.slice(0, 12).join('\n'));
  });
  teste('capturas reais: linhas de trial têm código da família T, e só elas; rótulos do site são entendidos', function () {
    assert.ok(cap, 'extração falhou');
    cap.trials.forEach(function (x) {
      assert.strictEqual(grades.descrever(x.codigo).classe === 'trial', x.trial, 'código ' + x.codigo + ' com trial=' + x.trial);
    });
    cap.rotulos.forEach(function (x) {
      var doRotulo = grades.partes(x.rotulo), doCodigo = grades.partes(x.codigo);
      assert.strictEqual(doRotulo.familia, doCodigo.familia, x.rotulo + ' x ' + x.codigo);
      if (doRotulo.familia !== 'OR') assert.strictEqual(doRotulo.numero, doCodigo.numero, x.rotulo + ' x ' + x.codigo);
    });
    notas.push('capturas reais: ' + cap.trials.length + ' linhas de forma (trial x corrida) e ' + cap.rotulos.length + ' rótulos gradeTitle conferidos');
  });

  // ----- as afirmações dos textos, conferidas contra as capturas (se os dados mudarem, o texto precisa ser revisto) -----
  teste('capturas reais: "Tn = n galgos": nos trials a colocação nunca passa de n, e T/T1 é sempre sozinho', function () {
    assert.ok(cap, 'extração falhou');
    var porTipo = {}, maior = {};
    cap.linhasTrial.forEach(function (x) {
      var m = /^T(\d)$/.exec(x.flag);
      if (!m) { assert.strictEqual(x.flag, 'NT', 'tipo de linha desconhecido: ' + x.flag); return; }
      var n = Number(m[1]);
      porTipo[n] = (porTipo[n] || 0) + 1;
      if (x.codigo) assert.strictEqual(x.codigo, n === 1 ? 'T' : 'T' + n, 'código do trial de ' + n);
      if (n === 1) { assert.strictEqual(x.outro, 'Solo', 'trial T1 com outro galgo: ' + x.outro); return; }
      var pos = Number(x.pos);
      assert.ok(pos >= 1 && pos <= n && Math.floor(pos) === pos, 'trial T' + n + ' com colocação ' + JSON.stringify(x.pos));
      maior[n] = Math.max(maior[n] || 0, pos);
      assert.notStrictEqual(x.outro, 'Solo', 'trial T' + n + ' marcado como sozinho');
    });
    var tipos = Object.keys(porTipo).sort();
    if (!tipos.length) { notas.push('capturas reais: nenhuma linha de trial nesta pasta; "Tn = n galgos" ficou sem conferência'); return; }
    tipos.forEach(function (n) {
      var d = grades.descrever(n === '1' ? 'T' : 'T' + n);
      assert.strictEqual(d.classe, 'trial');
      assert.ok(n === '1' ? /sozinho/.test(d.rotulo) : d.rotulo === 'T' + n + PONTO + 'trial com ' + n + ' galgos', d.rotulo);
    });
    notas.push('capturas reais: trials por tipo ' + tipos.map(function (n) { return 'T' + n + '×' + porTipo[n] + (maior[n] ? ' (pior colocação ' + maior[n] + 'º)' : ' (Solo)'); }).join(', '));
  });
  teste('capturas reais: na Irlanda, corrida com A0, AA0, S0 ou DD0 no título vem com o código OR (e esses códigos não aparecem)', function () {
    assert.ok(cap, 'extração falhou');
    var TOPO = /(^|[^A-Za-z0-9])(AA0|A0|SS0|S0|DD0|D0)([^A-Za-z0-9]|$)/i;
    var vistas = {}, total = 0, outras = [], abertasIre = {};
    cap.titulos.forEach(function (x) {
      if (x.pais !== 'IRE') return;
      if (grades.partes(x.codigo).familia === 'OR') abertasIre[x.id] = true;
      if (!TOPO.test(x.titulo) || vistas[x.id]) return;
      vistas[x.id] = true;
      total++;
      if (grades.partes(x.codigo).familia !== 'OR') outras.push(x.codigo + ' | ' + x.titulo);
    });
    var comoCodigo = Object.keys(cap.codigos).filter(function (c) { return /^(AA|SS|DD|A|S|D)0+$/.test(c); });
    notas.push('capturas reais: ' + total + ' corridas irlandesas com A0/AA0/S0/DD0 no título, de ' + Object.keys(abertasIre).length + ' com código OR; fora de OR: ' + outras.length +
      '; A0/AA0/S0/DD0 como código: ' + (comoCodigo.join(', ') || 'nenhum'));
    if (!total) return;   // pasta sem corridas desse tipo: nada a conferir
    assert.strictEqual(outras.length, 0, 'títulos de topo com código diferente de OR (rever os textos de OR/Irlanda e de AA):\n' + outras.slice(0, 10).join('\n'));
    assert.deepStrictEqual(comoCodigo, [], 'código de topo irlandês apareceu como grade (rever "No site, costuma aparecer como OR")');
    assert.ok(/topo das escalas graduadas \(A0, AA0, S0, DD0\)/.test(grades.descrever('OR', 'IRE').explicacao));
  });
  teste('capturas reais: KS paga mais que a graduada mais bem paga da mesma pista ("costuma pagar prêmio maior")', function () {
    assert.ok(cap, 'extração falhou');
    var GRADUADAS = { A: 1, B: 1, D: 1, S: 1 };
    var tetoDaPista = {}, ks = [];
    cap.premios.forEach(function (x) {
      var fam = grades.partes(x.codigo).familia;
      if (fam === 'KS') ks.push(x);
      else if (GRADUADAS[fam] === 1) tetoDaPista[x.pista] = Math.max(tetoDaPista[x.pista] || 0, x.premio);
    });
    var comparaveis = ks.filter(function (x) { return tetoDaPista[x.pista] > 0; });
    var acima = comparaveis.filter(function (x) { return x.premio > tetoDaPista[x.pista]; });
    notas.push('capturas reais: KS com prêmio acima da graduada mais bem paga da pista em ' + acima.length + ' de ' + comparaveis.length + ' ocorrências');
    if (!comparaveis.length) return;   // pasta sem KS: nada a conferir
    assert.ok(acima.length >= 0.8 * comparaveis.length, 'KS deixou de pagar mais que as graduadas: rever o texto de KS');
  });
  teste('capturas reais: toda distância capturada tem classe, e o rótulo com dúvida só aparece nas zonas previstas', function () {
    assert.ok(cap, 'extração falhou');
    var vistas = {}, duvidas = {};
    cap.distancias.forEach(function (x) {
      var chave = (x.pais || '?') + ' ' + x.metros;
      if (vistas[chave]) return;
      vistas[chave] = true;
      var d = motor.distancia(x.metros, x.pais || undefined);
      assert.ok(d.classe, chave + ' m sem classe');
      if (/ ou /.test(d.rotulo)) {
        duvidas[chave] = d.rotulo;
        assert.ok((x.metros >= 330 && x.metros < 400 && !x.pais) || (x.metros >= 740 && x.metros <= 780), 'dúvida fora da zona prevista: ' + chave + ' m');
      }
    });
    notas.push('capturas reais: ' + Object.keys(vistas).length + ' pares país+distância classificados; rótulo com dúvida em: ' +
      (Object.keys(duvidas).sort().map(function (k) { return k + ' m (' + duvidas[k] + ')'; }).join('; ') || 'nenhum'));
  });
}

// ---------- resumo ----------
console.log('');
console.log('códigos reais (lista fixa): ' + CODIGOS_CAPTURAS.length + ' | na classe "outra": ' + (EM_OUTRA.join(', ') || 'nenhum'));
notas.forEach(function (n) { console.log(n); });
console.log('RESUMO: ' + total + ' testes, ' + (total - falhas.length) + ' ok, ' + falhas.length + ' falha(s)' + (falhas.length ? ': ' + falhas.join(' | ') : ''));
process.exitCode = falhas.length ? 1 : 0;
