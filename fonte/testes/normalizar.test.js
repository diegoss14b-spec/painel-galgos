/* Testes do normalizador e da mescla (fonte/motor/normalizar.js) com as capturas reais e com casos sintéticos.
   Uso: node fonte/testes/normalizar.test.js [pasta com as capturas .json]     (ou variável GALGOS_CAP)
   Sai com código 1 se algum teste falhar e 2 se a pasta de capturas não existir. Não usa rede. */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');

require('../motor/util.js');
require('../motor/normalizar.js');
const G = globalThis.G;
const u = G.util, M = G.motor;

// pasta das capturas reais usadas na criação do painel (as contagens abaixo são dessa amostra: ver analise/*/ESQUEMA.md)
const CAP_PADRAO = require('path').resolve(__dirname, '..', '..', 'amostras', 'capturas');
const CAP = process.argv[2] || process.env.GALGOS_CAP || CAP_PADRAO;
if (!fs.existsSync(CAP)) {
  console.error('Pasta de capturas não encontrada: ' + CAP + '\nInforme a pasta: node fonte/testes/normalizar.test.js <pasta>   (ou GALGOS_CAP=<pasta>)');
  process.exit(2);
}

// ---------- apoio ----------
const falhas = [];
let feitos = 0;
function teste(nome, fn) {
  try { fn(); feitos++; console.log('ok    ' + nome); }
  catch (e) { falhas.push(nome); console.error('FALHA ' + nome + '\n      ' + String(e && e.stack || e).split('\n').slice(0, 6).join('\n      ')); }
}
const TS0 = 1795824000000;      // 2026-11-28 00:00 UTC, perto da hora em que as capturas foram feitas
const LISTAS = ['corridas', 'caes', 'runs', 'resultados', 'pistas'];
const nChaves = (o) => Object.keys(o).length;
const valores = (o) => Object.keys(o).map((k) => o[k]);

const arquivos = fs.readdirSync(CAP).filter((f) => f.endsWith('.json')).sort();
/** Uma captura = invólucro { rota, params, hash, status, corpo }. Só lido como JSON; nada de lá é executado. */
const capturas = arquivos.map((nome, i) => {
  const e = JSON.parse(fs.readFileSync(path.join(CAP, nome), 'utf8'));
  return { nome: nome, i: i, rota: e.rota, params: e.params || {}, corpo: e.corpo };
});
const corpoDe = (prefixo) => JSON.parse(capturas.filter((c) => c.nome.indexOf(prefixo) === 0)[0].corpo);

/** Carimbos de hora possíveis para a mesma sequência de capturas. */
const CARIMBOS = {
  porArquivo: (c) => TS0 + c.i * 60000,              // cada captura tem a sua hora, chegue quando chegar
  iguais: () => TS0,                                 // tudo com a mesma hora (como o teste das telas)
  porChegada: (c, pos) => TS0 + pos * 60000,         // hora = ordem de chegada (uso real, ao vivo)
  ausente: () => undefined                           // capturas sem carimbo (o exemplo embutido)
};
function ingerir(seq, carimbo, banco) {
  banco = banco || M.bancoVazio();
  const mudancas = [];
  seq.forEach((c, pos) => {
    const lote = M.normalizar({ rota: c.rota, params: c.params, corpo: c.corpo, ts: carimbo(c, pos) });
    if (!lote.vazio) mudancas.push({ nome: c.nome, m: M.mesclar(banco, lote) });
  });
  return { banco: banco, mudancas: mudancas };
}
function embaralhar(xs, semente) {
  const r = u.aleatorio(semente), a = xs.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
  return a;
}
/** JSON canônico (chaves em ordem). semTs: ignora só os carimbos de hora (fontes vira "capturada ou não"; some 'atualizado'). */
function ordenado(v, semTs) {
  if (Array.isArray(v)) return v.map((x) => ordenado(x, semTs));
  if (v && typeof v === 'object') {
    const o = {};
    Object.keys(v).sort().forEach((k) => {
      if (semTs && k === 'atualizado') return;
      if (semTs && k === 'fontes') { o[k] = { card: !!v[k].card, form: !!v[k].form, lista: !!v[k].lista, stats: !!v[k].stats }; return; }
      o[k] = ordenado(v[k], semTs);
    });
    return o;
  }
  return v;
}
const canonico = (v, semTs) => JSON.stringify(ordenado(v, semTs));
/** Primeiras diferenças entre dois valores, para a mensagem de erro. */
function diferencas(a, b, caminho, saida) {
  saida = saida || [];
  if (saida.length >= 8 || JSON.stringify(a) === JSON.stringify(b)) return saida;
  const obj = (x) => x && typeof x === 'object' && !Array.isArray(x);
  if (obj(a) && obj(b)) { Array.from(new Set(Object.keys(a).concat(Object.keys(b)))).forEach((k) => diferencas(a[k], b[k], caminho + '.' + k, saida)); return saida; }
  if (Array.isArray(a) && Array.isArray(b) && a.length === b.length) { a.forEach((x, i) => diferencas(x, b[i], caminho + '[' + i + ']', saida)); return saida; }
  saida.push(caminho + ': ' + String(JSON.stringify(a)).slice(0, 90) + ' != ' + String(JSON.stringify(b)).slice(0, 90));
  return saida;
}
function mesmoBanco(a, b, semTs, rotulo) {
  if (canonico(a, semTs) !== canonico(b, semTs)) assert.fail(rotulo + ': bancos diferentes\n      ' + diferencas(ordenado(a, semTs), ordenado(b, semTs), '').join('\n      '));
}
function semMudancas(mudancas, rotulo) {
  const com = mudancas.filter((x) => LISTAS.some((k) => x.m[k].length));
  assert.strictEqual(com.length, 0, rotulo + ': ' + com.length + ' capturas devolveram mudanças, ex.: ' + JSON.stringify(com.slice(0, 2)));
}
function contarRuns(banco) { let n = 0; Object.keys(banco.runs).forEach((d) => { n += nChaves(banco.runs[d]); }); return n; }

/** Confere que tudo no banco é JSON limpo e, no modo estrito, as regras de formato do contrato. Devolve contagens. */
function conferirSaude(banco, estrito) {
  const cont = { corridas: 0, corredores: 0, caes: 0, runs: 0, resultados: 0, linhas: 0, pistas: 0, vencedores: 0, idades: 0 };
  (function andar(v, caminho) {
    assert.notStrictEqual(v, undefined, 'undefined em ' + caminho);
    if (typeof v === 'number') assert.ok(isFinite(v), 'número não finito em ' + caminho + ': ' + v);
    else if (typeof v === 'string') assert.ok(!estrito || v.indexOf('&frac') < 0, 'entidade HTML em ' + caminho + ': ' + v);
    else if (Array.isArray(v)) v.forEach((x, i) => andar(x, caminho + '[' + i + ']'));
    else if (v && typeof v === 'object') Object.keys(v).forEach((k) => andar(v[k], caminho + '.' + k));
    else assert.ok(v === null || typeof v === 'boolean', 'tipo inesperado em ' + caminho + ': ' + typeof v);
  })(banco, 'banco');
  assert.ok(!/\bNaN\b|\bundefined\b|\bInfinity\b/.test(JSON.stringify(banco).replace(/"(?:[^"\\]|\\.)*"/g, '""')), 'NaN/undefined/Infinity no JSON');

  Object.keys(banco.corridas).forEach((id) => {
    const c = banco.corridas[id];
    cont.corridas++;
    assert.strictEqual(c.id, id, 'corrida guardada na chave errada');
    ['lista', 'card', 'form', 'stats'].forEach((k) => assert.ok(typeof c.fontes[k] === 'number' && c.fontes[k] >= 0, 'fontes.' + k + ' de ' + id));
    assert.strictEqual(typeof c.handicap, 'boolean'); assert.strictEqual(typeof c.nap, 'boolean');
    assert.ok(Array.isArray(c.postPick) && Array.isArray(c.corredores));
    if (c.inicio !== null || estrito) {
      assert.ok(typeof c.inicio === 'number' && isFinite(c.inicio), 'inicio da corrida ' + id);
      assert.strictEqual(c.inicio, u.ukParaUtc(c.data, c.hora), 'inicio da corrida ' + id + ' não bate com data/hora');
    }
    if (estrito) {
      assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(c.data) && /^\d{2}:\d{2}$/.test(c.hora), 'data/hora da corrida ' + id);
      assert.ok(c.pistaId && banco.pistas[c.pistaId], 'pista da corrida ' + id + ' não está no banco');
      assert.ok(c.tipo === 'F' || c.tipo === 'H', 'tipo da corrida ' + id);
      assert.ok(Number.isInteger(c.distancia) && c.distancia > 200 && c.distancia < 1100, 'distância da corrida ' + id);
    }
    let anterior = 0;
    c.corredores.forEach((x) => {
      cont.corredores++;
      assert.ok(Number.isInteger(x.trap) && x.trap >= 1 && x.trap <= 6, 'trap fora de 1..6 na corrida ' + id);
      assert.ok(x.trap > anterior, 'corredores fora de ordem ou repetidos na corrida ' + id);
      anterior = x.trap;
      assert.strictEqual(typeof x.vago, 'boolean'); assert.strictEqual(typeof x.reserva, 'boolean'); assert.strictEqual(typeof x.naoCorre, 'boolean');
      if (x.vago) assert.ok(x.dogId === null && x.nome === null, 'trap vago com cão na corrida ' + id);
      else {
        assert.ok(typeof x.dogId === 'string' && x.dogId !== '', 'corredor sem dogId na corrida ' + id);
        if (estrito) assert.ok(banco.caes[x.dogId], 'corredor ' + x.dogId + ' sem ficha em caes');
      }
    });
  });
  Object.keys(banco.caes).forEach((id) => {
    const c = banco.caes[id];
    cont.caes++;
    assert.strictEqual(c.id, id);
    assert.strictEqual(typeof c.completo, 'boolean');
    assert.ok(c.sexo === null || c.sexo === 'D' || c.sexo === 'B', 'sexo do cão ' + id);
    if (c.nascimento !== null) {
      assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(c.nascimento), 'nascimento do cão ' + id);
      const idade = u.idadeMeses(c.nascimento, '2026-11-28');
      assert.ok(typeof idade === 'number' && isFinite(idade) && idade > 6 && idade < 120, 'idade não calculável para o cão ' + id + ': ' + idade);
      cont.idades++;
    }
    if (c.cio !== null) assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(c.cio), 'cio do cão ' + id);
  });
  Object.keys(banco.runs).forEach((dogId) => {
    Object.keys(banco.runs[dogId]).forEach((chave) => {
      const r = banco.runs[dogId][chave];
      cont.runs++;
      assert.ok(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}\|\d+$/.test(chave), 'chave de run fora do formato: ' + chave);
      assert.strictEqual(r.chave, chave);
      assert.strictEqual(chave, r.data + ' ' + r.hora + '|' + r.pistaId, 'chave não é data hora|pistaId');
      assert.strictEqual(r.inicio, u.ukParaUtc(r.data, r.hora), 'inicio do run ' + chave);
      assert.ok(['correu', 'solo', 'nr', 'semtempo'].indexOf(r.estado) >= 0, 'estado do run ' + chave + ': ' + r.estado);
      assert.ok(['form', 'dog', 'resultado'].indexOf(r.fonte) >= 0, 'fonte do run ' + chave + ': ' + r.fonte);
      assert.ok(r.trap === null || (Number.isInteger(r.trap) && r.trap >= 1 && r.trap <= 6), 'trap do run ' + chave);
      assert.ok(r.pos === null || (Number.isInteger(r.pos) && r.pos >= 1 && r.pos <= 6), 'pos do run ' + chave);
      assert.ok(r.tipo === 'F' || r.tipo === 'H');
      ['empate', 'fav', 'trial'].forEach((k) => assert.strictEqual(typeof r[k], 'boolean', k + ' do run ' + chave));
      assert.strictEqual(typeof r.sp, 'string'); assert.strictEqual(typeof r.curvas, 'string');
      ['split', 'tempoVenc', 'peso', 'calc', 'spDec'].forEach((k) => assert.ok(r[k] === null || r[k] > 0, k + ' zerado no run ' + chave));
      if (!estrito) return;      // coerência entre campos só vale para dados reais (respostas deformadas misturam versões)
      if (r.trial) { assert.strictEqual(r.raceId, null, 'trial com raceId'); assert.ok(/^T/.test(r.grade), 'trial sem grade T: ' + r.grade); assert.strictEqual(r.hora, '00:00'); }
      else assert.ok(/^\d+$/.test(r.raceId), 'corrida sem raceId no run ' + chave);
      if (r.estado === 'correu') assert.ok(r.calc !== null, 'correu sem tempo');
      if (r.estado === 'semtempo') assert.ok(r.calc === null && r.corpos === null);
      if (r.estado === 'nr') assert.ok(r.pos === null && r.calc === null && r.posTxt === 'NR');
      if (r.estado === 'solo') assert.ok(r.trial && r.pos === null && r.outro === 'Solo');
      if (r.sp) assert.ok(r.spDec > 1, 'SP sem decimal: ' + r.sp);
      assert.ok(Number.isInteger(r.dist) && r.dist > 200, 'dist do run ' + chave);
      // vencedor (e trial solo): tempo calculado = tempo do vencedor + going/100
      if ((r.pos === 1 && !r.empate || r.estado === 'solo') && r.tempoVenc !== null && r.going !== null && r.calc !== null) {
        assert.ok(Math.abs(r.calc - (r.tempoVenc + r.going / 100)) <= 0.011, 'calc do vencedor não fecha em ' + dogId + ' ' + chave + ': ' + r.calc + ' x ' + r.tempoVenc + ' ' + r.going);
        cont.vencedores++;
      }
    });
  });
  Object.keys(banco.resultados).forEach((id) => {
    const r = banco.resultados[id];
    cont.resultados++;
    assert.strictEqual(r.id, id);
    assert.strictEqual(typeof r.completo, 'boolean');
    if (estrito) assert.strictEqual(r.inicio, u.ukParaUtc(r.data, r.hora), 'inicio do resultado ' + id);
    let anterior = 0;
    r.ordem.forEach((l) => {
      cont.linhas++;
      assert.ok(l.pos === null || (Number.isInteger(l.pos) && l.pos >= 1 && l.pos <= 6));
      assert.ok(l.trap === null || (l.trap >= 1 && l.trap <= 6));
      assert.ok((l.pos === null ? 99 : l.pos) >= anterior, 'ordem do resultado ' + id + ' fora da colocação');
      anterior = l.pos === null ? 99 : l.pos;
      assert.strictEqual(typeof l.fav, 'boolean');
      if (l.calc !== null && l.pos === 1 && r.going !== null) assert.ok(Math.abs(l.calc - (r.tempoVenc + r.going / 100)) <= 0.011, 'calc do vencedor no resultado ' + id);
    });
    assert.ok(Array.isArray(r.naoCorreram));
  });
  Object.keys(banco.pistas).forEach((id) => {
    const p = banco.pistas[id];
    cont.pistas++;
    assert.strictEqual(p.id, id);
    if (estrito) assert.ok(typeof p.nome === 'string' && p.nome !== '' && (p.pais === 'GB' || p.pais === 'IRE'), 'pista ' + id);
  });
  return cont;
}

// ---------- respostas sintéticas no formato do site ----------
function caoCard(trap, dogId, extra) {
  return Object.assign({ dogId: String(dogId), trackId: '4', trapNum: String(trap), dogName: 'Galgo ' + dogId, dogColor: 'BK', dogSex: 'D',
    forecastComment: 'comentario do ' + dogId, chanceOfWin: 29.5 + trap / 100, trainerName: 'T Treinador', trainerLocation: 'Monmore', forecast: '3/1',
    topSpeed: '90', wideYn: '', handicapMetre: '', diffusionName: 'GALGO_' + dogId, spotlightComment: 'comentario do ' + dogId, nonRunner: '', reserved: '',
    isVacant: '', dateOfBirth: '2Oct24', brt: '29.7', bestTimeGrade: '', bestTimeGradeDate: '', sire: 'Pai Comum', dam: 'Mae ' + dogId, birthMonYY: 'Oct24',
    dateOfSeason: '', shortForm: '12345' }, extra || {});
}
function caoForm(trap, dogId, linhas, extra) {
  return Object.assign(caoCard(trap, dogId), { chanceOfWin: '', shortForm: '', spotlightComment: '', nonRunner: 'Y', isVacant: false, dateOfBirth: '02Oct24', brt: '29.70',
    bestTimeGrade: 'A9', bestTimeGradeDate: '7Nov26', forms: linhas || [] }, extra || {});
}
function cabecalhos(raceId, extra) {
  extra = extra || {};
  const ids = extra.corridas || [raceId];
  return {
    'card-header': { raceId: raceId, races: { '2700001': { meeting_abandoned: 0, track: 'Monmore', races: ids.map((id, i) => ({ raceId: id, raceDate: '2026-12-05', raceTime: '1' + (1 + i) + ':01' })), track_id: '4', tv_id: '', tv_name: '' } }, courseId: 2700001, country: 'GB', trackAbbrName: 'Mon' },
    'card-title': { postPick: extra.postPick || '1-2-3', napNum: '', distance: 480, raceGrade: extra.grade || 'A5', raceTypeDesc: 'Flat', raceDatetime: '1796468460', raceHour: '11', raceMin: '01', reserved: '', tvId: '', bagsCode: 'B', raceTitle: 'Race 1' },
    'card-tabs': { raceId: raceId, raceDate: '2026-12-05 11:01', distance: '480', raceStatus: 0, raceTitle: extra.titulo || '', bagsCode: 'B', trackName: 'MONMORE', trackCde: 'MONM', rpTrackShortName: 'Monmr', trackId: '4', country: 'GB', typeDesc: 'Flat', raceGrade: extra.grade || 'A5', selTrapNum: '1', tvId: '', dangerTrapNum: '2', fcastAltTrapNum: '3', napNum: '', raceDateDate: '2026-12-05', raceDateTime: '11:01' }
  };
}
function itemCard(raceId, bloco, dogs, ts, extra) {
  const corpo = Object.assign({}, cabecalhos(raceId, extra));
  corpo[bloco] = bloco === 'stats' ? dogs : { dogs: dogs };
  return { rota: '/card/blocks.sd', params: { track_id: '4', race_id: raceId, r_date: '2026-12-05', tab: bloco, blocks: 'card-header,card-pager,card-tabs,card-title,' + bloco }, corpo: JSON.stringify(corpo), ts: ts };
}
/** Linha da aba Form (form.dogs[].forms[]) — valores de uma linha real. */
function linhaForm(extra) {
  return Object.assign({ bndPos: '2123', by: '11&frac12', calcRTimes: '30.68', clipId: '', closeUpCmnt: 'Rls,Ld1-1/2,Crd3/4&4', handicapMetre: '', distanceTitle: '480m', goingType: '-40',
    gradeCde: 'A10', oddsDesc: '18/1', otherDHandicapMetre: '', otherDTxt: 'Oreillys Ralph', otherDogId: 600313, otherDogName: 'Oreillys Ralph', outcomeDesc: '5th', rOutcomeId: '5',
    raceGradeId: '15', raceId: 2235861, raceTime: '2026-11-21 11:01', raceTitle: null, resultDate: '21Nov26', resultsAvailable: 1, sectionalTime: '4.65', shortTracName: 'Monmr',
    trackId: '4', trackName: 'MONMORE', trap: '2', trialFlag: 'NT', typeCde: 'F', videoid: '', weight: '27.6', winnersTimeS: '30.16' }, extra || {});
}
/** Linha da ficha do cão (details.forms[]) — a mesma corrida vista pela outra fonte (repare na distância batida diferente). */
function linhaDog(extra) {
  return Object.assign({ rInstId: '2235861', raceTime: '2026-11-21 11:01', rFormDatetime: '2026-11-21 11:01', distMetre: '480', rTypeFlag: 'F', trialFlag: 'NT', trapNum: '2', secTimeS: '4.65',
    bndPos: '2123', rOutcomeDesc: '5th', rOutcomeId: '5', rpDistDesc: '11 1/4', otherDTxt: 'Oreillys Ralph', trackShortName: 'Monmr', trackId: '4', countryCde: 'GB', rTypeCde: 'F',
    handicapMetre: '', otherDHandicapMetre: '', winnersTimeS: '30.16', goingType: -40, oddsDesc: '18/1', oddsFrctnNumer: '18', oddsFrctnDenom: '1', favFlag: '1', rGradeCde: 'A10',
    calcRTimeS: '30.68', closeUpCmnt: 'Rls,Ld1-1/2,Crd3/4&4', dWeightKgs: '27.6', videoid: '1', clipId: '1', raceTitle: '', raceGradeId: '15', resultsAvailable: 1, shortDate: '21Nov26',
    by: '11&frac14;', otherDogId: 600313, otherDogName: 'Oreillys Ralph', remarks: 'Rls,Ld1-1/2,Crd3/4&4', weight: '27.6' }, extra || {});
}
function itemDog(dogId, linhas, ts, extra) {
  extra = extra || {};
  const corpo = { details: { forms: linhas, dogInfo: Object.assign({ dogName: 'Galgo ' + dogId, dogId: String(dogId), dogColor: 'BK', dogSex: 'D', health: '', healthDate: '', dateOfBirth: '02Oct24',
    yearOfBirth: '2024', monthOfBirh: '10', dayOfBirth: '2', sireName: 'Pai Comum', damName: 'Mae ' + dogId, colorDesc: 'Black', sexDescr: 'dog', reserved: '', trapNum: '2' }, extra.info || {}) } };
  if (extra.header) corpo.header = extra.header;
  return { rota: '/dog/blocks.sd', params: Object.assign({ race_id: '9000001', r_date: '2026-12-05', dog_id: String(dogId), blocks: 'header,details' }, extra.params || {}), corpo: JSON.stringify(corpo), ts: ts };
}
function itemFormDe(raceId, dogId, linhas, ts) { return itemCard(raceId, 'form', [caoForm(2, dogId, linhas)], ts); }
function linhaResultado(raceId, pos, trap, dogId, extra) {
  return Object.assign({ raceId: raceId, position: String(pos), trap: String(trap), resultHandicap: '', name: 'Galgo ' + dogId, dogSex: '', dogDateOfBirth: '', dogSire: '', dogDam: '',
    msgTimeOff: '2026-12-04 19:30', status: String(pos), reservename: '', dogId: String(dogId), reserveDogId: '', comment: '', withdrawreason: '', calcRTimeS: '', dogColor: '',
    fract: (pos + 1) + '/1', trainer: '', favFlag: '', rpDistDesc: pos === 1 ? '' : '1 1/2', splitTime: '', winnersTimeS: '29.50', raceStatus: 'R', rStatusCde: 'R',
    finalROutcomeId: String(pos), reserveYn: '', isNonRunner: '0', isReserved: '0', videoid: '' }, extra || {});
}
function completa(l, calc, extra) {
  return Object.assign(l, { dogSex: 'B', dogDateOfBirth: '2024-03-09 03:00', dogSire: 'PAI EM MAIUSCULAS', dogDam: 'MAE DO ' + l.dogId, comment: 'middle, ran on', withdrawreason: 'Mid,RanOn',
    calcRTimeS: calc, dogColor: 'bk', trainer: 'T Treinador' }, extra || {});
}
function itemResultado(corridas, resultados, ts, extra) {
  extra = extra || {};
  const ids = extra.racesIds || corridas.map((c) => c.raceId);
  const corpo = { list: { forecasts: extra.forecasts || {}, tricasts: extra.tricasts || {}, deadHeats: [], sp: { TOTAL_SP: 0, TRACK_ID: '4', R_DATE: '2026-12-04' },
    track: { track_id: '4', track: 'Monmore', meeting_abandoned: 0, tv_id: '', tv_name: '', races: corridas, title: 0, trackShortName: '', firstRace: '2026-12-04 19:30', lastRace: '2026-12-04 21:30',
      racesCount: corridas.length, racesIds: ids, resultsCount: corridas.length, results: resultados } } };
  corpo[extra.pedida ? 'meetingHeader' : 'header'] = { dates: [], currentDate: 'Dec 05', selectedDate: 'Dec 04' };
  const params = { track_id: '4', r_date: '2026-12-04', r_time: '19:30', blocks: extra.pedida ? 'meetingHeader,results-meeting-pager,list' : 'header,list' };
  if (extra.pedida) params.race_id = extra.pedida;
  return { rota: '/results/blocks.sd', params: params, corpo: JSON.stringify(corpo), ts: ts };
}
function corridaResultado(raceId, hora, extra) {
  return Object.assign({ raceId: raceId, rTime: '2026-12-04 ' + hora, raceDate: '2026-12-04 ' + hora, goTypeNum: '-20', distance: '480', raceTitle: 'Race 1', raceType: 'F', raceStatus: 'R', actBagsCde: 'B',
    trackName: 'MONMORE', trackShortName: '', trackId: '4', country: 'GB', racePrize: '120.00', gradeDescription: 'A5', raceGrade: 'A5', time: '2026-12-04 ' + hora, status: 'R' }, extra || {});
}
const normalizarEMesclar = (banco, item) => M.mesclar(banco, M.normalizar(item));

// =====================================================================================
// 1. Capturas reais: nada lança, corpo vazio vira { vazio: true }
// =====================================================================================
let tempoMs = null, cpuMs = null;
teste('1. as 59 capturas passam por normalizar + mesclar sem exceção; corpo vazio dá { vazio: true }', () => {
  assert.strictEqual(capturas.length, 59, 'a pasta deveria ter as 59 capturas da amostra');
  assert.deepStrictEqual(['bancoVazio', 'normalizar', 'mesclar', 'mesclarBancos'].map((f) => typeof M[f] + ' ' + M[f].length), ['function 0', 'function 1', 'function 2', 'function 2']);
  assert.deepStrictEqual(M.bancoVazio(), { corridas: {}, caes: {}, runs: {}, resultados: {}, pistas: {}, meta: {} });
  // primeira passada, a frio e sem mais nada no meio, para medir o tempo. Vale o tempo de CPU, para a conta não
  // depender de a máquina estar ocupada com outros testes
  const t0 = process.hrtime.bigint(), cpu0 = process.cpuUsage();
  ingerir(capturas, CARIMBOS.porArquivo);
  const cpu = process.cpuUsage(cpu0);
  tempoMs = Number(process.hrtime.bigint() - t0) / 1e6;
  cpuMs = (cpu.user + cpu.system) / 1000;
  assert.ok(cpuMs < 1000, 'normalizar + mesclar as 59 capturas gastou ' + cpuMs.toFixed(0) + ' ms de CPU');
  // segunda passada, conferindo cada lote
  const banco = M.bancoVazio(), vazias = [];
  capturas.forEach((c) => {
    const item = { rota: c.rota, params: c.params, corpo: c.corpo, ts: TS0 + c.i * 60000 }, itemAntes = JSON.stringify(item);
    const lote = M.normalizar(item);
    assert.strictEqual(JSON.stringify(item), itemAntes, 'normalizar não pode alterar o item: ' + c.nome);
    if (c.corpo === '') { assert.deepStrictEqual(lote, { vazio: true }, c.nome); vazias.push(c.nome.slice(0, 4)); return; }
    assert.ok(!lote.vazio, 'captura com corpo deu vazio: ' + c.nome);
    assert.deepStrictEqual(Object.keys(lote).sort(), LISTAS.slice().sort(), 'forma do lote de ' + c.nome);
    LISTAS.forEach((k) => assert.ok(Array.isArray(lote[k])));
    lote.runs.forEach((x) => assert.ok(typeof x.dogId === 'string' && x.run && x.run.chave, 'item de runs sem { dogId, run }'));
    assert.deepStrictEqual(M.normalizar(item), lote, 'normalizar tem de ser determinístico: ' + c.nome);
    const loteAntes = JSON.stringify(lote);
    const m = M.mesclar(banco, lote);
    assert.strictEqual(JSON.stringify(lote), loteAntes, 'mesclar não pode alterar o lote: ' + c.nome);
    assert.deepStrictEqual(Object.keys(m).sort(), LISTAS.slice().sort(), 'forma do retorno de mesclar');
    LISTAS.forEach((k) => m[k].forEach((id) => assert.strictEqual(typeof id, 'string')));
  });
  assert.deepStrictEqual(vazias, ['b001', 'b005', 'c052'], 'capturas de corpo vazio');
});

teste('1b. entrada ruim nunca lança: vira { vazio: true } (e mesclar ignora lixo)', () => {
  const card = capturas.filter((c) => c.nome.indexOf('b002') === 0)[0], dog = capturas.filter((c) => c.nome.indexOf('c034') === 0)[0];
  const ruins = [null, undefined, 0, '', 'texto', [], {}, { rota: '/card/blocks.sd' }, { rota: '/card/blocks.sd', corpo: '' }, { rota: '/card/blocks.sd', corpo: '   \n' },
    { rota: '/card/blocks.sd', corpo: '{' }, { rota: '/card/blocks.sd', corpo: 'null' }, { rota: '/card/blocks.sd', corpo: '[]' }, { rota: '/card/blocks.sd', corpo: '42' },
    { rota: '/card/blocks.sd', corpo: '{}' }, { rota: '/card/blocks.sd', corpo: '{"tips":{"x":1}}', params: { race_id: '1' } }, { rota: '/card/blocks.sd', corpo: '{"card":{"dogs":[]}}', params: { race_id: '1' } },
    { rota: '/card/blocks.sd', corpo: '{"card":{"dogs":[{"trapNum":"1"}]}}', params: {} },
    { rota: '/outra/blocks.sd', corpo: card.corpo, params: card.params }, { rota: null, corpo: card.corpo }, { rota: 42, corpo: card.corpo },
    { rota: '/dog/blocks.sd', corpo: card.corpo, params: card.params },            // rota de um tipo, corpo de outro
    { rota: '/meeting/blocks.sd', corpo: dog.corpo, params: dog.params }, { rota: '/results/blocks.sd', corpo: card.corpo, params: card.params },
    { rota: '/meeting/blocks.sd', corpo: '{"list":{"items":"x"}}' }, { rota: '/results/blocks.sd', corpo: '{"meetings":{"tracks":[]}}' }, { rota: '/results/blocks.sd', corpo: '{"list":{"track":{}}}' },
    { rota: '/dog/blocks.sd', corpo: '{"details":{}}', params: {} }, { rota: '/dog/blocks.sd', corpo: '{"details":{"dogInfo":{"dogId":"x"},"forms":[]}}', params: {} }];
  ruins.forEach((item, i) => assert.deepStrictEqual(M.normalizar(item), { vazio: true }, 'entrada ruim nº ' + i));
  const banco = M.bancoVazio();
  const lixo = [null, undefined, 1, 'x', [], {}, { vazio: true }, { corridas: 'x', caes: 7, runs: null, resultados: {}, pistas: [null, 1, 'a', [], {}] },
    { corridas: [null, 3, 'x', {}, { id: null }, { id: '' }, { id: '__proto__', pista: 'x' }], caes: [{}, { id: [] }], runs: [null, {}, { dogId: '1' }, { dogId: '1', run: {} }, { dogId: '__proto__', run: { chave: 'a' } }, { run: { chave: 'a' } }], resultados: [0, { id: {} }], pistas: [{ nome: 'sem id' }] }];
  lixo.forEach((l, i) => assert.deepStrictEqual(M.mesclar(banco, l), { corridas: [], caes: [], runs: [], resultados: [], pistas: [] }, 'lote ruim nº ' + i));
  [null, undefined, 3, 'x', []].forEach((b) => assert.deepStrictEqual(M.mesclar(b, { corridas: [{ id: '1' }] }), { corridas: [], caes: [], runs: [], resultados: [], pistas: [] }));
  assert.deepStrictEqual(banco, M.bancoVazio(), 'lixo não pode criar registros');
  assert.strictEqual(Object.getPrototypeOf(banco.corridas), Object.prototype, 'protótipo do mapa trocado');
  assert.doesNotThrow(() => { M.mesclarBancos(null, banco); M.mesclarBancos(banco, null); M.mesclarBancos(banco, 'x'); M.mesclarBancos(banco, { corridas: [1], caes: 'x', runs: { a: 3, b: [1], c: { k: null } }, resultados: null, pistas: { p: 1 }, meta: 5 }); });
  assert.deepStrictEqual(banco, M.bancoVazio());
});

teste('1c. respostas reais deformadas ao acaso (semente fixa) não derrubam nada nem sujam o banco', () => {
  const r = u.aleatorio(20261127);
  const LIXO = [null, '', 'x', 0, -1, 1e21, true, false, [], {}, 'NaN', '__proto__', 'constructor', '999999999999999999999999', [null], { a: 1 }, '2026-13-45 99:99', '&frac12;', 3.7, '6', 'N', '99', 'T9', '=7th', '1/0', -0.0001, ['a', { b: null }], '2026-11-28', '00:00', 7, '7'];
  const banco = M.bancoVazio();
  let rodadas = 0, aproveitadas = 0;
  capturas.filter((c) => c.corpo !== '').forEach((c) => {
    // JSON cortado no meio: inválido, tem de dar vazio
    const corte = 1 + Math.floor(r() * (c.corpo.length - 2));
    assert.deepStrictEqual(M.normalizar({ rota: c.rota, params: c.params, corpo: c.corpo.slice(0, corte), ts: 5 }), { vazio: true }, 'JSON cortado de ' + c.nome);
    for (let rodada = 0; rodada < 6; rodada++) {
      const corpo = JSON.parse(c.corpo), nos = [];
      (function andar(v) { if (v && typeof v === 'object') Object.keys(v).forEach((k) => { nos.push([v, k]); andar(v[k]); }); })(corpo);
      const quantas = 1 + Math.floor(r() * 6);
      for (let k = 0; k < quantas; k++) {
        const no = nos[Math.floor(r() * nos.length)], sorte = r();
        if (sorte < 0.12) delete no[0][no[1]];
        else if (sorte < 0.17 && !Array.isArray(no[0])) Object.defineProperty(no[0], '__proto__', { value: LIXO[Math.floor(r() * LIXO.length)], enumerable: true, configurable: true, writable: true });
        else no[0][no[1]] = LIXO[Math.floor(r() * LIXO.length)];
      }
      const params = r() < 0.2 ? { race_id: LIXO[Math.floor(r() * LIXO.length)], dog_id: LIXO[Math.floor(r() * LIXO.length)], r_date: LIXO[Math.floor(r() * LIXO.length)] } : c.params;
      const item = { rota: c.rota, params: params, corpo: JSON.stringify(corpo), ts: r() < 0.3 ? LIXO[Math.floor(r() * LIXO.length)] : 10 + rodadas };
      let lote, m;
      assert.doesNotThrow(() => { lote = M.normalizar(item); }, 'normalizar lançou com ' + c.nome + ' deformada');
      assert.ok(lote && (lote.vazio === true || LISTAS.every((k) => Array.isArray(lote[k]))), 'retorno estranho de normalizar');
      assert.doesNotThrow(() => { m = M.mesclar(banco, lote); }, 'mesclar lançou com ' + c.nome + ' deformada');
      assert.ok(LISTAS.every((k) => Array.isArray(m[k])));
      rodadas++;
      if (!lote.vazio) aproveitadas++;
    }
  });
  assert.strictEqual({}.polluted, undefined);
  assert.deepStrictEqual(Object.keys(Object.prototype), [], 'Object.prototype ganhou chaves');
  ['corridas', 'caes', 'runs', 'resultados', 'pistas'].forEach((k) => assert.strictEqual(Object.getPrototypeOf(banco[k]), Object.prototype, 'protótipo de banco.' + k + ' trocado'));
  conferirSaude(banco, false);
  // e o banco deformado ainda se junta a um banco bom sem lançar
  const bom = ingerir(capturas, CARIMBOS.porArquivo).banco;
  assert.doesNotThrow(() => M.mesclarBancos(bom, banco));
  conferirSaude(bom, false);
  assert.ok(rodadas === 56 * 6 && aproveitadas > 200, 'rodadas ' + rodadas + ', aproveitadas ' + aproveitadas);
});

// =====================================================================================
// 2. Contagens que os ESQUEMA.md permitem prever
// =====================================================================================
const REF = ingerir(capturas, CARIMBOS.porArquivo).banco;      // banco de referência dos testes seguintes (não é alterado)
const REF_JSON = JSON.stringify(REF);

teste('2a. corridas: 267 da programação de 28/11 + 221 da lista de resultados de 27/11; fontes card 14, form 17, stats 4', () => {
  const cs = valores(REF.corridas);
  assert.strictEqual(cs.length, 488);
  assert.strictEqual(cs.filter((c) => c.data === '2026-11-28').length, 267, 'programação de 2026-11-28');
  assert.strictEqual(cs.filter((c) => c.data === '2026-11-27').length, 221, 'corridas distintas na lista de resultados de 2026-11-27');
  assert.strictEqual(cs.filter((c) => c.fontes.lista).length, 267);
  assert.ok(cs.filter((c) => c.fontes.lista).every((c) => c.data === '2026-11-28'));
  assert.strictEqual(cs.filter((c) => c.fontes.card).length, 14, 'corridas com a aba Card');
  assert.strictEqual(cs.filter((c) => c.fontes.form).length, 17, 'corridas com a aba Form');
  assert.strictEqual(cs.filter((c) => c.fontes.stats).length, 4, 'corridas com a aba Stats');
  assert.deepStrictEqual(cs.filter((c) => c.fontes.stats).map((c) => c.id).sort(), ['2237096', '2237169', '2237170', '2237180']);
  assert.strictEqual(cs.filter((c) => c.stats).length, 4);
  // programação: 162 GB + 105 IRE, 25 reuniões em 22 pistas; quem só veio da programação não tem corredores inventados
  const prog = cs.filter((c) => c.data === '2026-11-28');
  assert.strictEqual(prog.filter((c) => c.pais === 'GB').length, 162);
  assert.strictEqual(prog.filter((c) => c.pais === 'IRE').length, 105);
  assert.strictEqual(new Set(prog.map((c) => c.pistaId)).size, 22);
  assert.strictEqual(prog.filter((c) => c.numero === 1).length, 25, 'uma "corrida 1" por reunião');
  const lista = capturas.filter((c) => c.nome.indexOf('001_') === 0)[0];
  const loteLista = M.normalizar({ rota: lista.rota, params: lista.params, corpo: lista.corpo, ts: 5 });
  assert.deepStrictEqual([loteLista.corridas.length, loteLista.pistas.length, loteLista.caes.length, loteLista.runs.length, loteLista.resultados.length], [267, 25, 0, 0, 0], 'uma Corrida por corrida e uma Pista por reunião');
  assert.ok(loteLista.corridas.every((c) => c.corredores.length === 0 && c.stats === null && c.fontes.lista === 5 && c.fontes.card === 0));
  // tolerâncias de entrada: corpo já como objeto, rota com endereço inteiro, carimbo em texto
  assert.deepStrictEqual(M.normalizar({ rota: 'https://greyhoundbet.racingpost.com/meeting/blocks.sd?r_date=2026-11-28', params: lista.params, corpo: JSON.parse(lista.corpo), ts: '5' }), loteLista);
  // handicap pela grade HP: 4 corridas na programação e 7 na lista de resultados (nenhuma com card capturado)
  assert.strictEqual(cs.filter((c) => c.handicap).length, 11);
  assert.ok(cs.every((c) => c.handicap === /^HP/.test(c.grade)));
  assert.ok(cs.filter((c) => !c.fontes.card && !c.fontes.form).every((c) => c.corredores.length === 0), 'corredores inventados');
  assert.strictEqual(cs.filter((c) => c.corredores.length).length, 17);
  // a mesma pista com duas reuniões no dia: o número recomeça (Monmore 11:01-14:07 e 18:14-21:50; Doncaster 10+9; Romford 12+12)
  const numeros = (pistaId) => prog.filter((c) => c.pistaId === pistaId).sort((a, b) => a.inicio - b.inicio).map((c) => c.numero);
  const ate = (n) => Array.from({ length: n }, (x, i) => i + 1);
  assert.deepStrictEqual(numeros('4'), ate(12).concat(ate(12)));
  assert.deepStrictEqual(numeros('66'), ate(10).concat(ate(9)));
  assert.deepStrictEqual(numeros('11'), ate(12).concat(ate(12)));
  // na reunião da noite de Monmore os ids não seguem o horário (…2237484, 2236542, 2237485…): o número segue a lista
  assert.strictEqual(REF.corridas['2236542'].numero, 8);
  assert.strictEqual(REF.corridas['2237485'].numero, 9);
  // lista de resultados: Cork tem uma reunião "fantasma" repetindo 2 corridas sem resultado; fica a versão com resultado
  assert.strictEqual(REF.corridas['2236491'].statusTxt, 'P'); assert.strictEqual(REF.corridas['2236491'].numero, 2);
  assert.strictEqual(REF.corridas['2236492'].statusTxt, 'P'); assert.strictEqual(REF.corridas['2236492'].numero, 3);
  const st = {}; cs.forEach((c) => { st[c.data + ' ' + c.statusTxt] = (st[c.data + ' ' + c.statusTxt] || 0) + 1; });
  assert.deepStrictEqual(st, { '2026-11-28 O': 267, '2026-11-27 R': 118, '2026-11-27 P': 103 });
});

teste('2b. corridas de 5 cães têm o trap certo marcado como vago; as de 6 não têm vago', () => {
  const vagoEsperado = { '2237170': 5, '2237173': 5, '2237174': 3, '2237175': 4, '2237177': 4, '2237178': 4, '2237179': 5, '2237180': 4, '2236757': 6 };
  const comCorredores = valores(REF.corridas).filter((c) => c.corredores.length);
  comCorredores.forEach((c) => {
    assert.deepStrictEqual(c.corredores.map((x) => x.trap), [1, 2, 3, 4, 5, 6], 'traps da corrida ' + c.id);
    const vagos = c.corredores.filter((x) => x.vago);
    if (vagoEsperado[c.id]) {
      assert.deepStrictEqual(vagos.map((x) => x.trap), [vagoEsperado[c.id]], 'trap vago da corrida ' + c.id);
      assert.deepStrictEqual(vagos[0], { trap: vagoEsperado[c.id], dogId: null, nome: null, vago: true, reserva: false, naoCorre: false, spPrev: null, spPrevDec: null, comentario: null, topSpeed: null,
        previsaoRP: null, formaCurta: null, treinador: null, semente: null, handicapM: null, brt: null, brtGrade: null, brtData: null });
    } else assert.strictEqual(vagos.length, 0, 'corrida ' + c.id + ' não devia ter trap vago');
    // o "Y"/false da aba Form não pode marcar ninguém como não corredor, reserva ou vago
    c.corredores.filter((x) => !x.vago).forEach((x) => assert.ok(!x.naoCorre && !x.reserva && typeof x.dogId === 'string'));
  });
  assert.strictEqual(comCorredores.filter((c) => c.corredores.some((x) => x.vago)).length, 9);
  assert.strictEqual(comCorredores.reduce((s, c) => s + c.corredores.filter((x) => !x.vago).length, 0), 93, 'cães nos 17 cards');
});

teste('2c. cães: 99 fichas (93 dos cards + 6 do resultado completo); 11 completas com a carreira inteira sem duplicar as linhas do card', () => {
  assert.strictEqual(nChaves(REF.caes), 99);
  const completos = valores(REF.caes).filter((c) => c.completo);
  assert.strictEqual(completos.length, 11);
  // nº de linhas de details.forms por cão (dog/ESQUEMA.md 7.10)
  const vitalicia = { '595638': 44, '599494': 22, '602762': 4, '576853': 157, '597149': 34, '569968': 179, '599954': 23, '599499': 26, '587143': 93, '597250': 41, '579957': 140 };
  assert.deepStrictEqual(completos.map((c) => c.id).sort(), Object.keys(vitalicia).sort());
  let total = 0;
  capturas.filter((c) => c.rota === '/dog/blocks.sd').forEach((c) => {
    const bruto = JSON.parse(c.corpo), id = bruto.details.dogInfo.dogId;
    assert.strictEqual(bruto.details.forms.length, vitalicia[id], 'linhas brutas do cão ' + id);
    assert.strictEqual(nChaves(REF.runs[id]), vitalicia[id], 'runs do cão ' + id + ' (linhas do card não podem duplicar)');
    assert.ok(valores(REF.runs[id]).every((r) => r.fonte === 'dog'), 'todo run destes cães tem a ficha como fonte principal');
    total += vitalicia[id];
  });
  assert.strictEqual(total, 763);
  // 93 cães com forma (aba Form ou ficha); os outros 6 só têm a linha do resultado completo
  const comForma = Object.keys(REF.runs).filter((d) => valores(REF.runs[d]).some((r) => r.fonte === 'form' || r.fonte === 'dog'));
  assert.strictEqual(comForma.length, 93);
  assert.strictEqual(nChaves(REF.runs), 99);
  const porFonte = {}, porEstado = {};
  Object.keys(REF.runs).forEach((d) => valores(REF.runs[d]).forEach((r) => { porFonte[r.fonte] = (porFonte[r.fonte] || 0) + 1; porEstado[r.estado] = (porEstado[r.estado] || 0) + 1; }));
  // 763 linhas da ficha + 478 da aba Form, 54 em comum -> 1187; mais as 6 linhas do resultado completo
  assert.deepStrictEqual(porFonte, { dog: 763, form: 424, resultado: 6 });
  assert.strictEqual(contarRuns(REF), 1193);
  // ficha: ran 721, solo 31, sem tempo 6, nr 5; form: 442, 28, 4, 4; em comum 53 corridas + 1 solo; +6 do resultado
  assert.deepStrictEqual(porEstado, { correu: 1116, solo: 58, semtempo: 10, nr: 9 });
  // os 82 cães só com a aba Form têm de 3 a 8 linhas
  comForma.filter((d) => !REF.caes[d].completo).forEach((d) => { const n = nChaves(REF.runs[d]); assert.ok(n >= 3 && n <= 8, 'cão ' + d + ' com ' + n + ' runs'); });
  assert.strictEqual(valores(REF.caes).filter((c) => c.nascimento).length, 99);
  assert.strictEqual(valores(REF.caes).filter((c) => c.cio).length, 7, 'fêmeas com data de cio "(Ssn data)"');
  assert.strictEqual(valores(REF.caes).filter((c) => c.sexo === 'D').length, 47);
});

teste('2d. resultados de 27/11: Central Park 12 corridas (1 completa com 6 cães, 11 só com os 3 primeiros); Shelbourne Park 10 só com os 3 primeiros', () => {
  assert.strictEqual(nChaves(REF.resultados), 22);
  const cp = valores(REF.resultados).filter((r) => r.pistaId === '70'), sh = valores(REF.resultados).filter((r) => r.pistaId === '21');
  assert.strictEqual(cp.length, 12); assert.strictEqual(sh.length, 10);
  assert.ok(cp.concat(sh).every((r) => r.data === '2026-11-27'));
  assert.ok(cp.every((r) => r.pista === 'Central Park' && r.pais === 'GB') && sh.every((r) => r.pista === 'Shelbourne Park' && r.pais === 'IRE'));
  const completas = cp.filter((r) => r.completo);
  assert.deepStrictEqual(completas.map((r) => r.id), ['2236881']);
  assert.strictEqual(completas[0].ordem.length, 6);
  assert.deepStrictEqual(completas[0].ordem.map((l) => l.pos), [1, 2, 3, 4, 5, 6]);
  assert.deepStrictEqual(completas[0].ordem.map((l) => l.trap), [6, 1, 4, 5, 2, 3]);
  cp.filter((r) => !r.completo).concat(sh).forEach((r) => {
    assert.deepStrictEqual(r.ordem.map((l) => l.pos), [1, 2, 3], 'top 3 do resultado ' + r.id);
    assert.ok(r.ordem.every((l) => l.calc === null && l.obs === null && l.obsAbrev === null), 'linha lite com dado de completa em ' + r.id);
  });
  assert.strictEqual(cp.filter((r) => !r.completo).length, 11);
  assert.ok(sh.every((r) => !r.completo));
  // numeração pela ordem de racesIds (em Shelbourne os ids não são contíguos: 2236341, 2236342, 2236496, 2236497, 2236574…)
  assert.deepStrictEqual(sh.sort((a, b) => a.inicio - b.inicio).map((r) => r.numero), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepStrictEqual(sh.map((r) => r.id), ['2236341', '2236342', '2236496', '2236497', '2236574', '2236575', '2236576', '2237063', '2237064', '2237065']);
  assert.deepStrictEqual(cp.sort((a, b) => a.inicio - b.inicio).map((r) => r.numero), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  // going: -10 nas 7 corridas de 277 m e -20 nas 5 de 491 m de Central Park; 0 em Shelbourne
  assert.ok(cp.every((r) => r.going === (r.distancia === 277 ? -10 : -20)) && sh.every((r) => r.going === 0));
  // único não corredor da amostra
  const comNr = valores(REF.resultados).filter((r) => r.naoCorreram.length);
  assert.deepStrictEqual(comNr.map((r) => r.id), ['2236497']);
  assert.deepStrictEqual(comNr[0].naoCorreram, [{ trap: 6, dogId: '593414', nome: 'Gallant Captain' }]);
  // forecast em 21 de 22 (falta 2236341) e tricast em 20 (faltam 2236341 e 2236884)
  assert.deepStrictEqual(valores(REF.resultados).filter((r) => !r.forecast).map((r) => r.id), ['2236341']);
  assert.deepStrictEqual(valores(REF.resultados).filter((r) => !r.tricast).map((r) => r.id).sort(), ['2236341', '2236884']);
  assert.deepStrictEqual(REF.resultados['2236881'].forecast, { traps: [6, 1], valor: 4.57 });
  assert.deepStrictEqual(REF.resultados['2236881'].tricast, { traps: [6, 1, 4], valor: 8.7 });
  assert.strictEqual(nChaves(REF.pistas), 29, 'pistas na união da programação com os resultados');
});

teste('2e. valores pontuais conferidos com os ESQUEMA.md (card, form, stats, ficha do cão, resultado)', () => {
  const c = REF.corridas['2237169'];
  assert.deepStrictEqual([c.pistaId, c.pista, c.pais, c.data, c.hora, c.numero, c.titulo, c.grade, c.distancia, c.tipo, c.tipoDesc, c.handicap, c.premio, c.statusTxt],
    ['4', 'Monmore', 'GB', '2026-11-28', '11:01', 1, 'Race 1', 'A10', 480, 'F', 'Flat', false, 115, 'O']);
  assert.strictEqual(c.inicio, 1795863660000, 'epoch do site para 2026-11-28 11:01 (card-title.raceDatetime)');
  assert.deepStrictEqual(c.postPick, [4, 6, 2]); assert.strictEqual(c.nap, false);
  assert.deepStrictEqual(c.corredores[0], { trap: 1, dogId: '599494', nome: 'Freyas Fancy', vago: false, reserva: false, naoCorre: false, spPrev: '10/1', spPrevDec: 11,
    comentario: 'Expecting big odds but may not be totally out of it', topSpeed: 81, previsaoRP: 30.26, formaCurta: '16665', treinador: 'P Curtin', semente: null, handicapM: null,
    brt: 30.32, brtGrade: 'A10', brtData: '2026-10-31' });
  // sufixos do Post Pick: '3-5-6 (nap)' e '6-3-2 (nb)'
  assert.deepStrictEqual([REF.corridas['2237177'].postPick, REF.corridas['2237177'].nap], [[3, 5, 6], true]);
  assert.deepStrictEqual([REF.corridas['2237179'].postPick, REF.corridas['2237179'].nap], [[6, 3, 2], false]);
  assert.strictEqual(valores(REF.corridas).filter((x) => x.nap).length, 1);
  // card irlandês: sem tempo previsto, mas com Post Pick; título com nome
  const ire = REF.corridas['2237096'];
  assert.ok(ire.corredores.every((x) => x.previsaoRP === null) && ire.pais === 'IRE');
  assert.deepStrictEqual(ire.postPick, [2, 1, 5]); assert.strictEqual(ire.titulo, 'Winter Racing Festival Juvenile 525');
  // chanceOfWin é tempo previsto: 75 números (480 m ~29-30 s, 264 m ~16 s), "" nos 6 irlandeses e em quem só veio pela aba Form
  const todos = [].concat.apply([], valores(REF.corridas).map((x) => x.corredores.filter((y) => !y.vago)));
  assert.strictEqual(todos.filter((x) => x.previsaoRP !== null).length, 69);
  assert.ok(todos.filter((x) => x.previsaoRP !== null).every((x) => x.previsaoRP > 15 && x.previsaoRP < 31));
  assert.strictEqual(todos.filter((x) => x.semente === 'W').length, 22); assert.strictEqual(todos.filter((x) => x.semente === 'M').length, 6);
  assert.strictEqual(todos.filter((x) => x.brt === null).length, 4, 'brt "" / "0" = sem tempo recente');
  assert.strictEqual(todos.filter((x) => x.topSpeed === null).length, 9, 'topSpeed "0" = sem índice');
  assert.strictEqual(todos.filter((x) => x.spPrev === null).length, 6, 'Limerick sem SP previsto');
  assert.ok(todos.every((x) => x.handicapM === null && x.topSpeed !== 0 && x.brt !== 0));
  // nome cadastrado vence 'Race 1' (Dunstall Park e Limerick); pista vinda do card ganha a abreviação
  assert.strictEqual(REF.corridas['2237489'].titulo, 'Jenningsbet Best Odds Guaranteed Stakes');
  assert.strictEqual(REF.corridas['2237086'].titulo, 'Eamonn Butler Memorial A7/A8 525');
  assert.deepStrictEqual(REF.pistas['4'], { id: '4', nome: 'Monmore', abrev: 'Monmr', pais: 'GB' });
  assert.deepStrictEqual(REF.pistas['21'], { id: '21', nome: 'Shelbourne Park', abrev: 'ShelPk', pais: 'IRE' });
  assert.deepStrictEqual(REF.pistas['49'], { id: '49', nome: 'Galway', abrev: null, pais: 'IRE' });
  // stats (stats/ESQUEMA.md seção 13)
  const s = c.stats;
  assert.deepStrictEqual(s.porCao[1], { dogId: '599494', pista: { v: 3, c: 18 }, trap: { v: 3, c: 13 }, grade: { v: 1, c: 8 }, trapGrade: { v: 1, c: 5 } });
  assert.deepStrictEqual(s.porCao[5], { dogId: '569968', pista: { v: 18, c: 162 }, trap: { v: 6, c: 37 }, grade: { v: 10, c: 71 }, trapGrade: { v: 5, c: 15 } });
  assert.deepStrictEqual(s.trapsRecentes, { 1: { v: 16, c: 72 }, 2: { v: 11, c: 72 }, 3: { v: 11, c: 72 }, 4: { v: 14, c: 72 }, 5: { v: 10, c: 72 }, 6: { v: 10, c: 72 } });
  assert.deepStrictEqual(Object.keys(REF.corridas['2237170'].stats.porCao), ['1', '2', '3', '4', '6'], 'trap 5 vago não tem estatística');
  assert.deepStrictEqual(Object.keys(REF.corridas['2237170'].stats.trapsRecentes), ['1', '2', '3', '4', '5', '6']);
  assert.deepStrictEqual(REF.corridas['2237170'].stats.porCao[6], { dogId: '579957', pista: { v: 22, c: 126 }, trap: { v: 1, c: 8 }, grade: { v: 0, c: 0 }, trapGrade: { v: 0, c: 0 } });
  assert.deepStrictEqual(REF.corridas['2237096'].stats.trapsRecentes[1], { v: 10, c: 42 });
  // ficha do cão
  assert.deepStrictEqual(REF.caes['602762'], { id: '602762', nome: 'Sugar Flytline', sexo: 'D', cor: 'BK', nascimento: '2025-05-20', pai: 'Droopys Flytline', mae: 'Droopys Request',
    treinador: REF.caes['602762'].treinador, cio: null, completo: true, atualizado: REF.caes['602762'].atualizado });
  assert.ok(typeof REF.caes['602762'].treinador === 'string', 'o treinador vem do card (a ficha do cão não traz)');
  assert.strictEqual(REF.caes['599494'].nascimento, '2024-06-27');
  assert.deepStrictEqual(REF.runs['602762']['2026-11-23 15:38|4'], { chave: '2026-11-23 15:38|4', raceId: '2236431', data: '2026-11-23', hora: '15:38', inicio: u.ukParaUtc('2026-11-23', '15:38'),
    pistaId: '4', pista: 'Monmr', dist: 480, estado: 'correu', trap: 2, split: 4.68, curvas: '6445', pos: 6, empate: false, posTxt: '6th', corpos: 11.25, byTxt: '11¼', outro: 'Flyhigh Spinner',
    tempoVenc: 30.1, going: -20, peso: 32, sp: '11/1', spDec: 12, fav: false, grade: 'A10', calc: 30.81, obs: 'SAw,Rls,Crd1&RnIn', trial: false, tipo: 'F', titulo: null, fonte: 'dog' });
  // trial solo: grade sintetizado 'T', sem raceId, hora 00:00, 'Solo'
  assert.deepStrictEqual(REF.runs['602762']['2026-11-04 00:00|4'], { chave: '2026-11-04 00:00|4', raceId: null, data: '2026-11-04', hora: '00:00', inicio: u.ukParaUtc('2026-11-04', '00:00'),
    pistaId: '4', pista: 'Monmr', dist: 264, estado: 'solo', trap: 4, split: null, curvas: '', pos: null, empate: false, posTxt: null, corpos: null, byTxt: null, outro: 'Solo',
    tempoVenc: 16.54, going: -5, peso: 32.2, sp: '', spDec: null, fav: false, grade: 'T', calc: 16.49, obs: 'Mid-Rls', trial: true, tipo: 'F', titulo: 'Reserves', fonte: 'dog' });
  // as duas divergências reais de distância batida: vale a aba Form (11½ e 6¼), embora a ficha diga 11¼ e 6
  assert.deepStrictEqual([REF.runs['599494']['2026-11-21 11:01|4'].byTxt, REF.runs['599494']['2026-11-21 11:01|4'].corpos, REF.runs['599494']['2026-11-21 11:01|4'].fonte], ['11½', 11.5, 'dog']);
  assert.deepStrictEqual([REF.runs['599954']['2026-11-23 15:38|4'].byTxt, REF.runs['599954']['2026-11-23 15:38|4'].corpos], ['6¼', 6.25]);
  // em horário de verão a hora de parede do Reino Unido fica 1 h à frente do UTC
  const verao = valores(REF.runs['569968']).filter((r) => r.data === '2026-07-07' || (r.data > '2026-06-01' && r.data < '2026-09-01' && !r.trial))[0];
  assert.strictEqual(verao.inicio, Date.UTC(+verao.data.slice(0, 4), +verao.data.slice(5, 7) - 1, +verao.data.slice(8, 10), +verao.hora.slice(0, 2) - 1, +verao.hora.slice(3, 5)));
  // resultado completo: tempo calculado já com o going somado (17.01 - 0.10), comentário extenso e abreviado, SP com marca de favorito
  const r = REF.resultados['2236881'];
  assert.deepStrictEqual([r.pistaId, r.pista, r.pais, r.data, r.hora, r.numero, r.grade, r.distancia, r.going, r.premio, r.titulo, r.tempoVenc, r.completo], ['70', 'Central Park', 'GB', '2026-11-27', '11:09', 1, 'D4', 277, -10, 105, 'Race 1', 17.01, true]);
  assert.deepStrictEqual(r.ordem[0], { pos: 1, trap: 6, dogId: '602623', nome: 'Queen Athena', sp: '11/10F', spDec: 2.1, fav: true, calc: 16.91, corposTxt: null, obs: 'wide, led first', obsAbrev: 'Wide,Ld1', treinador: 'B O\'Sullivan' });
  assert.deepStrictEqual(r.ordem.map((l) => l.calc), [16.91, 16.95, 17.15, 17.28, 17.29, 17.57]);
  assert.deepStrictEqual(r.ordem.map((l) => l.corposTxt), [null, '½', '2½', '1½', 'shd', '3½']);
  // cada linha completa virou run (fonte 'resultado') e ficha do cão
  assert.deepStrictEqual(REF.caes['602623'], { id: '602623', nome: 'Queen Athena', sexo: 'B', cor: 'BK', nascimento: '2025-06-22', pai: 'Droopys Flytline', mae: 'Queen Joni', treinador: 'B O\'Sullivan', cio: null, completo: false, atualizado: REF.caes['602623'].atualizado });
  assert.deepStrictEqual(REF.runs['602623']['2026-11-27 11:09|70'], { chave: '2026-11-27 11:09|70', raceId: '2236881', data: '2026-11-27', hora: '11:09', inicio: u.ukParaUtc('2026-11-27', '11:09'), pistaId: '70',
    pista: 'Central Park', dist: 277, estado: 'correu', trap: 6, split: null, curvas: '', pos: 1, empate: false, posTxt: '1st', corpos: 0.5, byTxt: '½', outro: 'Scilly Paris', tempoVenc: 17.01, going: -10,
    peso: null, sp: '11/10F', spDec: 2.1, fav: true, grade: 'D4', calc: 16.91, obs: 'Wide,Ld1', trial: false, tipo: 'F', titulo: null, fonte: 'resultado' });
  // distância acumulada até o vencedor (½, +2½ = 3, +1½ = 4½, +shd = 4⅝ -> 4½, +3½ = 8⅛ -> 8); 'outro' = vencedor
  const dosSeis = r.ordem.map((l) => REF.runs[l.dogId]['2026-11-27 11:09|70']);
  assert.deepStrictEqual(dosSeis.map((x) => x.corpos), [0.5, 0.5, 3, 4.5, 4.625, 8.125]);
  assert.deepStrictEqual(dosSeis.map((x) => x.byTxt), ['½', '½', '3', '4½', '4½', '8']);
  assert.deepStrictEqual(dosSeis.map((x) => x.outro), ['Scilly Paris', 'Queen Athena', 'Queen Athena', 'Queen Athena', 'Queen Athena', 'Queen Athena']);
  // resultado lite de corrida 'P': título nomeado da lista de resultados fica na corrida, embora a página da reunião diga 'Race 6'
  assert.strictEqual(REF.resultados['2236575'].titulo, 'Race 6');
  assert.ok(!/^Race \d+$/.test(REF.corridas['2236575'].titulo), 'título da corrida 2236575: ' + REF.corridas['2236575'].titulo);
  assert.deepStrictEqual(REF.resultados['2236575'].ordem.map((l) => [l.sp, l.fav]), [['6/4J', true], ['6/4J', true], ['7/2', false]]);
  assert.strictEqual(REF.resultados['2236341'].ordem[0].sp, 'EvsF'); assert.strictEqual(REF.resultados['2236341'].ordem[0].spDec, 2);
});

// =====================================================================================
// 3. Idempotência e independência de ordem
// =====================================================================================
teste('3a. idempotência: ingerir tudo de novo não muda o banco e devolve listas de mudanças vazias', () => {
  Object.keys(CARIMBOS).forEach((nome) => {
    const carimbo = CARIMBOS[nome];
    const { banco } = ingerir(capturas, carimbo);
    const antes = canonico(banco, false), antesSemTs = canonico(banco, true);
    // 2ª passada, mesmos carimbos: nada muda, nem os ts
    semMudancas(ingerir(capturas, carimbo, banco).mudancas, nome + ' (2ª passada)');
    assert.strictEqual(canonico(banco, false), antes, nome + ': a 2ª passada mudou o banco');
    // 3ª passada, capturas mais novas com o mesmo conteúdo: só os carimbos sobem, e isso não conta como mudança
    semMudancas(ingerir(capturas, (c, pos) => (carimbo(c, pos) || 1) + 86400000, banco).mudancas, nome + ' (3ª passada, ts maiores)');
    assert.strictEqual(canonico(banco, true), antesSemTs, nome + ': a 3ª passada mudou algo além dos ts');
    if (nome === 'porArquivo') {
      assert.notStrictEqual(canonico(banco, false), antes, 'os carimbos deviam ter subido');
      assert.strictEqual(banco.corridas['2237169'].fontes.form, TS0 + 3 * 60000 + 86400000, 'fontes.form = maior ts');
      assert.strictEqual(banco.corridas['2237169'].fontes.lista, TS0 + 14 * 60000 + 86400000, 'fontes.lista = maior ts (a programação veio 5 vezes)');
    }
  });
});

teste('3b. independência de ordem: normal, invertida e embaralhada dão o mesmo banco (ignorando só os ts)', () => {
  const refSemTs = canonico(REF, true);
  let comparacoes = 0;
  Object.keys(CARIMBOS).forEach((nome) => {
    const carimbo = CARIMBOS[nome];
    const ordens = { normal: capturas, invertida: capturas.slice().reverse() };
    for (let s = 1; s <= 6; s++) ordens['embaralhada ' + s] = embaralhar(capturas, 7919 * s);
    Object.keys(ordens).forEach((o) => {
      const { banco } = ingerir(ordens[o], carimbo);
      if (canonico(banco, true) !== refSemTs) assert.fail('carimbo ' + nome + ', ordem ' + o + ':\n      ' + diferencas(ordenado(REF, true), ordenado(banco, true), '').join('\n      '));
      // com a hora presa à captura, até os carimbos finais são os mesmos
      if (nome === 'porArquivo') mesmoBanco(banco, REF, false, 'ordem ' + o + ' com ts por arquivo');
      comparacoes++;
    });
  });
  assert.strictEqual(comparacoes, 32);
  assert.notDeepStrictEqual(embaralhar(capturas, 7919).map((c) => c.i), capturas.map((c) => c.i));
});

// =====================================================================================
// 4. Sanidade de todos os registros
// =====================================================================================
let SAUDE = null;
teste('4. sanidade: JSON limpo, sem "&frac", inicio = ukParaUtc(data, hora), chaves de run, traps 1..6, idades, calc dos vencedores', () => {
  SAUDE = conferirSaude(REF, true);
  assert.deepStrictEqual([SAUDE.corridas, SAUDE.caes, SAUDE.runs, SAUDE.resultados, SAUDE.pistas], [488, 99, 1193, 22, 29]);
  assert.strictEqual(SAUDE.corredores, 17 * 6);
  assert.strictEqual(SAUDE.linhas, 21 * 3 + 6);
  assert.strictEqual(SAUDE.idades, 99, 'todo cão com nascimento tem idade calculável');
  assert.ok(SAUDE.vencedores > 150, 'vencedores/solos conferidos: ' + SAUDE.vencedores);
  assert.ok(REF_JSON.indexOf('&frac') < 0 && REF_JSON.indexOf('½') > 0, 'frações devem estar em Unicode');
  // textos livres do site ficam crus (o & de 'Crd1&2' não é entidade)
  assert.ok(REF_JSON.indexOf('Crd1&2') > 0);
});

// =====================================================================================
// 5. mesclarBancos
// =====================================================================================
teste('5. mesclarBancos: banco vazio + banco reproduz o banco; um banco consigo mesmo não se altera; meta soma/min/max', () => {
  const copia = M.bancoVazio();
  assert.strictEqual(M.mesclarBancos(copia, REF), undefined);
  assert.strictEqual(JSON.stringify(copia), REF_JSON, 'cópia diferente do original');
  assert.strictEqual(JSON.stringify(REF), REF_JSON, 'mesclarBancos alterou a origem');
  // a cópia é independente: mexer nela não mexe na origem
  assert.notStrictEqual(copia.corridas['2237169'], REF.corridas['2237169']);
  assert.notStrictEqual(copia.corridas['2237169'].corredores[0], REF.corridas['2237169'].corredores[0]);
  assert.notStrictEqual(copia.runs['599494']['2026-11-21 11:01|4'], REF.runs['599494']['2026-11-21 11:01|4']);
  assert.notStrictEqual(copia.resultados['2236881'].ordem[0], REF.resultados['2236881'].ordem[0]);
  copia.corridas['2237169'].corredores[0].nome = 'alterado'; copia.corridas['2237169'].stats.porCao[1].pista.v = 99; copia.resultados['2236881'].ordem.pop();
  assert.strictEqual(JSON.stringify(REF), REF_JSON);
  // consigo mesmo (o próprio objeto e uma cópia idêntica): nada muda
  const b = M.bancoVazio(); M.mesclarBancos(b, REF);
  b.meta = { capturas: 56, primeiraCaptura: 5000, ultimaCaptura: 9000, exemplo: true, exemploRotulo: 'amostra', temDadosProprios: false };
  const antes = JSON.stringify(b);
  M.mesclarBancos(b, b);
  assert.strictEqual(JSON.stringify(b), antes, 'mesclar o banco com ele mesmo alterou');
  const gemeo = JSON.parse(antes);
  M.mesclarBancos(b, gemeo);
  const semMeta = (x) => JSON.stringify(Object.assign({}, x, { meta: null }));
  assert.strictEqual(semMeta(b), semMeta(JSON.parse(antes)), 'mesclar com uma cópia idêntica alterou os dados');
  assert.strictEqual(JSON.stringify(gemeo), antes, 'a origem foi alterada');
  // meta: soma 'capturas', menor 'primeiraCaptura', maior 'ultimaCaptura', booleanos verdadeiros preservados
  assert.deepStrictEqual(b.meta, { capturas: 112, primeiraCaptura: 5000, ultimaCaptura: 9000, exemplo: true, exemploRotulo: 'amostra', temDadosProprios: false });
  const d = M.bancoVazio(); d.meta = { capturas: 3, primeiraCaptura: 7000, ultimaCaptura: 8000, temDadosProprios: true, exemplo: false };
  M.mesclarBancos(d, { meta: { capturas: 10, primeiraCaptura: 6000, ultimaCaptura: 7500, exemplo: true, exemploRotulo: 'x', temDadosProprios: false } });
  assert.deepStrictEqual(d.meta, { capturas: 13, primeiraCaptura: 6000, ultimaCaptura: 8000, temDadosProprios: true, exemplo: true, exemploRotulo: 'x' });
  const e = M.bancoVazio(); M.mesclarBancos(e, M.bancoVazio());
  assert.deepStrictEqual(e, M.bancoVazio(), 'dois bancos vazios continuam um banco vazio');
  const f = M.bancoVazio(); M.mesclarBancos(f, { meta: { capturas: 4, ultimaCaptura: 77 }, corridas: {} });
  assert.deepStrictEqual(f.meta, { capturas: 4, ultimaCaptura: 77 });
  // mesma política de mesclar(): duas metades (e dois pedaços sobrepostos) juntadas dão o mesmo banco da ingestão inteira
  const pares = ingerir(capturas.filter((c) => c.i % 2 === 0), CARIMBOS.porArquivo).banco, impares = ingerir(capturas.filter((c) => c.i % 2 === 1), CARIMBOS.porArquivo).banco;
  M.mesclarBancos(pares, impares);
  mesmoBanco(pares, REF, false, 'pares + ímpares');
  const inicio = ingerir(capturas.filter((c) => c.i < 34), CARIMBOS.porArquivo).banco, fim = ingerir(capturas.filter((c) => c.i >= 20), CARIMBOS.porArquivo).banco;
  M.mesclarBancos(fim, inicio);
  mesmoBanco(fim, REF, false, 'pedaços sobrepostos');
});

// =====================================================================================
// 6. Reserva: outro cão no mesmo trap numa captura mais nova; trap que fica vago e volta a ter cão
// =====================================================================================
teste('6. reserva: outro dogId no mesmo trap em captura mais nova substitui o corredor por inteiro', () => {
  const R = '9000001', seis = [1, 2, 3, 4, 5, 6].map((t) => caoCard(t, 700000 + t));
  const banco = M.bancoVazio();
  let m = normalizarEMesclar(banco, itemCard(R, 'card', seis, 1000));
  assert.deepStrictEqual(m.corridas, [R]); assert.strictEqual(m.caes.length, 6);
  m = normalizarEMesclar(banco, itemCard(R, 'form', [1, 2, 3, 4, 5, 6].map((t) => caoForm(t, 700000 + t, [linhaForm()], t === 3 ? { dateOfSeason: '(Ssn 03Aug26)', dogSex: 'B' } : {})), 1100));
  const statsBloco = (ids) => ({ raceGrade: 'A5', raceTime: '11:01', trackName: 'Monmore', vacantTraps: [], reservedTraps: [],
    dogPerformance: ids.map((id, i) => ({ wins: '2', total: '10', num: String(i + 1), performance: 20, normalized: 100, vacant: 0, hasRun: '10' })),
    recentTrapStats: [1, 2, 3, 4, 5, 6].map((t) => ({ wins: '12', total: '72', num: String(t), performance: 16, normalized: 100, vacant: 0, hasRun: '72' })),
    recordAtThisGrade: ids.map((id, i) => ({ wins: '1', total: '4', num: String(i + 1), performance: 25, normalized: 100, vacant: 0, hasRun: '4' })),
    trapTrackRecords: ids.map((id, i) => ({ wins: '0', total: '2', num: String(i + 1), performance: 0, normalized: 100, vacant: 0, hasRun: '2' })),
    trapRecord: ids.map((id, i) => ({ wins: '1', total: '5', num: String(i + 1), normalized: 100, dogId: String(id) })) });
  normalizarEMesclar(banco, itemCard(R, 'stats', statsBloco(seis.map((d) => d.dogId)), 1200));
  let c = banco.corridas[R];
  assert.deepStrictEqual(c.fontes, { lista: 0, card: 1000, form: 1100, stats: 1200 });
  assert.deepStrictEqual([c.corredores[2].dogId, c.corredores[2].brtGrade, c.corredores[2].brtData, c.corredores[2].formaCurta, c.corredores[2].previsaoRP], ['700003', 'A9', '2026-11-07', '12345', 29.53]);
  assert.strictEqual(banco.caes['700003'].cio, '2026-08-03');
  assert.deepStrictEqual(c.stats.porCao[3], { dogId: '700003', pista: { v: 2, c: 10 }, trap: { v: 1, c: 5 }, grade: { v: 1, c: 4 }, trapGrade: { v: 0, c: 2 } });

  // captura mais nova do card: no trap 3 entrou a reserva 700099
  const comReserva = seis.map((d) => d.trapNum === '3' ? caoCard(3, 700099, { dogName: 'Reserva Veloz', reserved: 'Y', forecast: '9/2', forecastComment: 'entrou de reserva', chanceOfWin: 29.11, brt: '0', shortForm: 'T1', topSpeed: '0', trainerName: 'R Reserva' }) : d);
  m = normalizarEMesclar(banco, itemCard(R, 'card', comReserva, 2000));
  assert.deepStrictEqual(m.corridas, [R], 'a troca tem de ser devolvida como mudança');
  assert.deepStrictEqual(m.caes, ['700099'], 'só a ficha da reserva é nova');
  c = banco.corridas[R];
  // por inteiro: nada do cão antigo (brt, grade e data do brt, forma curta) sobra no trap
  assert.deepStrictEqual(c.corredores[2], { trap: 3, dogId: '700099', nome: 'Reserva Veloz', vago: false, reserva: true, naoCorre: false, spPrev: '9/2', spPrevDec: 5.5, comentario: 'entrou de reserva',
    topSpeed: null, previsaoRP: 29.11, formaCurta: 'T1', treinador: 'R Reserva', semente: null, handicapM: null, brt: null, brtGrade: null, brtData: null });
  assert.deepStrictEqual(c.corredores.map((x) => x.dogId), ['700001', '700002', '700099', '700004', '700005', '700006']);
  assert.strictEqual(c.corredores[0].brtGrade, 'A9', 'os outros traps mantêm o que veio da aba Form');
  assert.ok(banco.caes['700003'] && banco.runs['700003'], 'o cão que saiu continua com ficha e histórico');
  // a estatística do trap 3 era do cão antigo: sai; as dos outros ficam
  assert.deepStrictEqual(Object.keys(c.stats.porCao), ['1', '2', '4', '5', '6']);
  assert.strictEqual(nChaves(c.stats.trapsRecentes), 6);

  // captura ANTIGA chegando depois (ex.: arquivo importado) não traz o cão antigo de volta, nem mexe em nada
  const antes = canonico(banco, false);
  m = normalizarEMesclar(banco, itemCard(R, 'card', seis, 900));
  assert.deepStrictEqual(m, { corridas: [], caes: [], runs: [], resultados: [], pistas: [] });
  m = normalizarEMesclar(banco, itemCard(R, 'form', [1, 2, 3, 4, 5, 6].map((t) => caoForm(t, 700000 + t, [linhaForm()])), 1500));
  assert.strictEqual(banco.corridas[R].corredores[2].dogId, '700099', 'form mais antigo que o card da reserva não desfaz a troca');
  assert.strictEqual(banco.corridas[R].fontes.form, 1500);
  assert.deepStrictEqual(m.corridas, []);
  // stats novas, já com a reserva: voltam a valer para o trap 3
  normalizarEMesclar(banco, itemCard(R, 'stats', statsBloco(comReserva.map((d) => d.dogId)), 2100));
  assert.strictEqual(banco.corridas[R].stats.porCao[3].dogId, '700099');
  // mesma coisa em qualquer ordem de chegada (carimbos presos às capturas)
  const sequencia = [itemCard(R, 'card', seis, 1000), itemCard(R, 'form', [1, 2, 3, 4, 5, 6].map((t) => caoForm(t, 700000 + t, [linhaForm()], t === 3 ? { dateOfSeason: '(Ssn 03Aug26)', dogSex: 'B' } : {})), 1100),
    itemCard(R, 'stats', statsBloco(seis.map((d) => d.dogId)), 1200), itemCard(R, 'card', comReserva, 2000), itemCard(R, 'card', seis, 900),
    itemCard(R, 'form', [1, 2, 3, 4, 5, 6].map((t) => caoForm(t, 700000 + t, [linhaForm()])), 1500), itemCard(R, 'stats', statsBloco(comReserva.map((d) => d.dogId)), 2100)];
  const final = canonico(banco, false);
  assert.notStrictEqual(final, antes);
  [sequencia.slice().reverse(), embaralhar(sequencia, 3), embaralhar(sequencia, 11), embaralhar(sequencia, 29)].forEach((seq, i) => {
    const b2 = M.bancoVazio();
    seq.forEach((it) => normalizarEMesclar(b2, it));
    assert.strictEqual(canonico(b2, false), final, 'ordem alternativa nº ' + i + ':\n      ' + diferencas(ordenado(banco), ordenado(b2), '').join('\n      '));
  });
});

teste('6b. trap vago: só captura de card/form MAIS NOVA esvazia um trap ou põe um cão no lugar do vago', () => {
  const R = '9000002', seis = [1, 2, 3, 4, 5, 6].map((t) => caoCard(t, 710000 + t)), cinco = seis.filter((d) => d.trapNum !== '5');
  const banco = M.bancoVazio();
  normalizarEMesclar(banco, itemCard(R, 'card', seis, 1000));
  // captura mais antiga sem o trap 5: não esvazia
  assert.deepStrictEqual(normalizarEMesclar(banco, itemCard(R, 'form', cinco.map((d) => caoForm(+d.trapNum, d.dogId, [])), 800)).corridas, [R], 'o form traz brtGrade/brtData novos para 5 cães');
  assert.strictEqual(banco.corridas[R].corredores[4].dogId, '710005');
  // captura mais nova sem o trap 5: o cão foi retirado
  assert.deepStrictEqual(normalizarEMesclar(banco, itemCard(R, 'card', cinco, 2000)).corridas, [R]);
  assert.deepStrictEqual([banco.corridas[R].corredores[4].vago, banco.corridas[R].corredores[4].dogId, banco.corridas[R].corredores.length], [true, null, 6]);
  // captura antiga com o cão não desfaz a retirada…
  assert.deepStrictEqual(normalizarEMesclar(banco, itemCard(R, 'card', seis, 1500)).corridas, []);
  assert.strictEqual(banco.corridas[R].corredores[4].vago, true);
  // …e uma mais nova, com outro cão no lugar, preenche a vaga
  const comNovo = cinco.concat([caoCard(5, 710055)]);
  assert.deepStrictEqual(normalizarEMesclar(banco, itemCard(R, 'form', comNovo.map((d) => caoForm(+d.trapNum, d.dogId, [])), 3000)).corridas, [R]);
  assert.deepStrictEqual([banco.corridas[R].corredores[4].vago, banco.corridas[R].corredores[4].dogId], [false, '710055']);
  assert.deepStrictEqual(banco.corridas[R].corredores.map((x) => x.trap), [1, 2, 3, 4, 5, 6]);
  // marcas do bloco card: não corredor / reserva entram; as do bloco form ("Y" para todos) nunca
  const R2 = '9000003', b2 = M.bancoVazio();
  normalizarEMesclar(b2, itemCard(R2, 'form', seis.map((d) => caoForm(+d.trapNum, d.dogId, [], { nonRunner: 'Y', reserved: 'Y', isVacant: true })), 1000));
  assert.ok(b2.corridas[R2].corredores.every((x) => !x.naoCorre && !x.reserva && !x.vago));
  normalizarEMesclar(b2, itemCard(R2, 'card', seis.map((d) => d.trapNum === '2' ? caoCard(2, 710002, { nonRunner: 'Y' }) : d), 900));
  assert.deepStrictEqual(b2.corridas[R2].corredores.map((x) => x.naoCorre), [false, true, false, false, false, false], 'a marca do card vale mesmo com o form mais novo (o form não fala disso)');
  normalizarEMesclar(b2, itemCard(R2, 'card', seis, 1200));
  assert.ok(b2.corridas[R2].corredores.every((x) => !x.naoCorre), 'card mais novo sem a marca: volta a correr');
  // isVacant marcado no card (nunca visto, mas previsto): se o item ainda traz o cão, ele fica na lista marcado como quem
  // não corre; se não traz cão nenhum, o trap fica vago pela regra da ausência
  const b3 = M.bancoVazio();
  normalizarEMesclar(b3, itemCard('9000004', 'card', seis.map((d) => d.trapNum === '6' ? caoCard(6, 710006, { isVacant: 'Y' }) : d.trapNum === '5' ? caoCard(5, '', { isVacant: 'Y', dogName: '' }) : d), 1000));
  assert.deepStrictEqual(b3.corridas['9000004'].corredores.map((x) => [x.dogId, x.vago, x.naoCorre]),
    [['710001', false, false], ['710002', false, false], ['710003', false, false], ['710004', false, false], [null, true, false], ['710006', false, true]]);
  assert.ok(b3.caes['710006'] && !b3.caes['710005']);
  // bloco sem nenhum cão não informa nada: não esvazia a corrida nem marca a página como capturada
  normalizarEMesclar(b3, itemCard('9000004', 'card', [], 5000));
  assert.deepStrictEqual([b3.corridas['9000004'].corredores.filter((x) => !x.vago).length, b3.corridas['9000004'].fontes.card], [5, 1000]);
  // metros de handicap (formato nunca visto nas capturas): número, 'R3' e 'Scr' são aceitos e marcam a corrida como handicap
  const b4 = M.bancoVazio();
  normalizarEMesclar(b4, itemCard('9000005', 'card', seis.map((d, i) => caoCard(i + 1, 710001 + i, { handicapMetre: ['Scr', 'R3', '5', '', '7.5', 'x'][i] })), 1000));
  assert.deepStrictEqual(b4.corridas['9000005'].corredores.map((x) => x.handicapM), [0, 3, 5, null, 7.5, null]);
  assert.strictEqual(b4.corridas['9000005'].handicap, true);
  assert.strictEqual(b3.corridas['9000004'].handicap, false);
});

// =====================================================================================
// 7. Só o que mudou de verdade
// =====================================================================================
teste('7. mesclar devolve só os ids que mudaram (carimbo mais novo sozinho não conta)', () => {
  const banco = M.bancoVazio(), R = '9000010', seis = [1, 2, 3, 4, 5, 6].map((t) => caoCard(t, 720000 + t));
  const primeira = normalizarEMesclar(banco, itemCard(R, 'card', seis, 1000));
  assert.deepStrictEqual(primeira, { corridas: [R], caes: ['720001', '720002', '720003', '720004', '720005', '720006'], runs: [], resultados: [], pistas: ['4'] });
  assert.deepStrictEqual(normalizarEMesclar(banco, itemCard(R, 'card', seis, 1000)), { corridas: [], caes: [], runs: [], resultados: [], pistas: [] });
  // mesma página capturada mais tarde, igual: nada a regravar, mas a memória fica com o carimbo novo
  assert.deepStrictEqual(normalizarEMesclar(banco, itemCard(R, 'card', seis, 5000)), { corridas: [], caes: [], runs: [], resultados: [], pistas: [] });
  assert.strictEqual(banco.corridas[R].fontes.card, 5000); assert.strictEqual(banco.caes['720001'].atualizado, 5000);
  // captura mais antiga não baixa o carimbo
  normalizarEMesclar(banco, itemCard(R, 'card', seis, 300));
  assert.strictEqual(banco.corridas[R].fontes.card, 5000); assert.strictEqual(banco.caes['720001'].atualizado, 5000);
  // mudou o SP previsto de um cão: só a corrida muda (a ficha do cão não tem SP)
  const novoSp = seis.map((d) => d.trapNum === '4' ? caoCard(4, 720004, { forecast: '7/4' }) : d);
  assert.deepStrictEqual(normalizarEMesclar(banco, itemCard(R, 'card', novoSp, 6000)), { corridas: [R], caes: [], runs: [], resultados: [], pistas: [] });
  assert.deepStrictEqual([banco.corridas[R].corredores[3].spPrev, banco.corridas[R].corredores[3].spPrevDec], ['7/4', 2.75]);
  // a versão antiga chegando depois não desfaz
  assert.deepStrictEqual(normalizarEMesclar(banco, itemCard(R, 'card', seis, 5500)).corridas, []);
  assert.strictEqual(banco.corridas[R].corredores[3].spPrev, '7/4');
  // mudou o treinador de um cão: muda a corrida (corredor) e a ficha
  const novoTreinador = novoSp.map((d) => d.trapNum === '1' ? caoCard(1, 720001, { trainerName: 'N Novo' }) : d);
  assert.deepStrictEqual(normalizarEMesclar(banco, itemCard(R, 'card', novoTreinador, 7000)), { corridas: [R], caes: ['720001'], runs: [], resultados: [], pistas: [] });
  // primeira captura da aba Form: fontes.form sai de 0 -> conta como mudança da corrida; runs listados por cão
  const form = itemCard(R, 'form', novoTreinador.map((d) => caoForm(+d.trapNum, d.dogId, d.trapNum === '1' ? [linhaForm(), linhaForm({ raceTime: '2026-11-14 11:01', raceId: 2234000 })] : [], { trainerName: d.trainerName, forecast: d.forecast })), 8000);
  const m = normalizarEMesclar(banco, form);
  assert.deepStrictEqual(m, { corridas: [R], caes: [], runs: ['720001'], resultados: [], pistas: [] });
  assert.strictEqual(nChaves(banco.runs['720001']), 2);
  assert.deepStrictEqual(normalizarEMesclar(banco, form), { corridas: [], caes: [], runs: [], resultados: [], pistas: [] });
  // programação repetida (o site a recarrega sozinho): 2ª vez sem nenhuma mudança
  const lista = capturas.filter((c) => c.nome.indexOf('001_') === 0)[0], b2 = M.bancoVazio();
  const m1 = M.mesclar(b2, M.normalizar({ rota: lista.rota, params: lista.params, corpo: lista.corpo, ts: 10 }));
  assert.deepStrictEqual([m1.corridas.length, m1.pistas.length, m1.caes.length], [267, 22, 0]);
  assert.deepStrictEqual(M.mesclar(b2, M.normalizar({ rota: lista.rota, params: lista.params, corpo: lista.corpo, ts: 20 })), { corridas: [], caes: [], runs: [], resultados: [], pistas: [] });
});

// =====================================================================================
// 8. Runs: precedência dog > form > resultado, campo a campo, e as duas exceções
// =====================================================================================
teste('8. runs deduplicados por chave: dog > form > resultado; distância batida e grade de trial valem as do Form', () => {
  const D = '730001', CH = '2026-11-21 11:01|4';
  const fDog = () => itemDog(D, [linhaDog({ closeUpCmnt: 'Rls,Ld1', remarks: 'Rls,Ld1', dWeightKgs: '27.7', weight: '27.7', secTimeS: '' })], 2000);
  const fForm = () => itemFormDe('9000020', D, [linhaForm({ sectionalTime: '4.65', weight: '27.6', closeUpCmnt: 'Rls,Ld1-1/2,Crd3/4&4' })], 1000);
  const esperado = (r) => {
    assert.deepStrictEqual([r.byTxt, r.corpos], ['11½', 11.5], 'distância batida: vale a do Form');
    assert.deepStrictEqual([r.obs, r.peso], ['Rls,Ld1', 27.7], 'campos em que as duas falam: vale a ficha do cão');
    assert.strictEqual(r.split, 4.65, 'o que falta na ficha é preenchido pelo Form');
    assert.strictEqual(r.fonte, 'dog');
  };
  // nas duas ordens, e repetindo as capturas, o resultado é o mesmo
  [[fForm, fDog], [fDog, fForm], [fDog, fForm, fDog, fForm, fDog], [fForm, fDog, fForm, fDog, fDog]].forEach((seq, i) => {
    const b = M.bancoVazio();
    seq.forEach((f) => normalizarEMesclar(b, f()));
    assert.strictEqual(nChaves(b.runs[D]), 1, 'sequência ' + i + ' duplicou o run');
    esperado(b.runs[D][CH]);
    // repetir não muda nada
    assert.deepStrictEqual(normalizarEMesclar(b, fDog()).runs, [], 'sequência ' + i + ': ficha repetida mudou o run');
    assert.deepStrictEqual(normalizarEMesclar(b, fForm()).runs, [], 'sequência ' + i + ': form repetido mudou o run');
  });
  // só a ficha: vale o que ela diz (11¼)
  const so = M.bancoVazio(); normalizarEMesclar(so, fDog());
  assert.deepStrictEqual([so.runs[D][CH].byTxt, so.runs[D][CH].corpos, so.runs[D][CH].split], ['11¼', 11.25, null]);

  // trial: a ficha manda a grade vazia (sintetiza 'T3'); se o Form disser outra coisa, vale o Form
  const T = '2026-11-10 00:00|4';
  const trialDog = () => itemDog(D, [linhaDog({ rInstId: '2234105', raceTime: '2026-11-10 00:00', rFormDatetime: '2026-11-10 00:00', trialFlag: 'T3', rTypeCde: '3', rGradeCde: '', raceGradeId: '', oddsDesc: '', rOutcomeDesc: '2nd', rpDistDesc: '2', raceTitle: 'Reserves', resultsAvailable: 0 })], 2000);
  const trialForm = (grade) => itemFormDe('9000020', D, [linhaForm({ raceId: 2234105, raceTime: '2026-11-10 00:00', trialFlag: 'T3', typeCde: '3', gradeCde: grade, raceGradeId: '', oddsDesc: '', outcomeDesc: '2nd', by: '2', raceTitle: 'Reserves' })], 1000);
  let b = M.bancoVazio(); normalizarEMesclar(b, trialDog());
  assert.deepStrictEqual([b.runs[D][T].grade, b.runs[D][T].trial, b.runs[D][T].raceId, b.runs[D][T].hora, b.runs[D][T].estado, b.runs[D][T].titulo], ['T3', true, null, '00:00', 'correu', 'Reserves']);
  assert.deepStrictEqual(normalizarEMesclar(b, trialForm('T3')).runs, [], 'grade sintetizada = grade do Form: nada muda');
  [[trialDog, () => trialForm('TX')], [() => trialForm('TX'), trialDog], [trialDog, () => trialForm('TX'), trialDog]].forEach((seq) => {
    b = M.bancoVazio(); seq.forEach((f) => normalizarEMesclar(b, f()));
    assert.strictEqual(b.runs[D][T].grade, 'TX', 'grade de trial divergente: vale a do Form');
    assert.strictEqual(b.runs[D][T].fonte, 'dog');
  });

  // resultado completo + histórico da mesma corrida (mesma data, hora e pista): uma linha só; o resultado só preenche o que falta
  const resultado = () => itemResultado([corridaResultado('2240001', '19:30')], { '2240001': [completa(linhaResultado('2240001', 1, 3, 730009), 29.5), completa(linhaResultado('2240001', 2, 2, D, { rpDistDesc: '2 1/4', favFlag: 'F', fract: '6/4' }), 29.68)] }, 500, { pedida: '2240001' });
  const mesmaNoForm = () => itemFormDe('9000020', D, [linhaForm({ raceId: 2240001, raceTime: '2026-12-04 19:30', outcomeDesc: '2nd', by: '2&frac12', calcRTimes: '29.49', winnersTimeS: '29.50', goingType: '-20', oddsDesc: '6/4F', gradeCde: 'A5', closeUpCmnt: null, weight: '27.9', sectionalTime: '4.50', bndPos: '3222', otherDTxt: 'Outro Nome' })], 700);
  const K = '2026-12-04 19:30|4';
  [[resultado, mesmaNoForm], [mesmaNoForm, resultado], [resultado, mesmaNoForm, resultado]].forEach((seq, i) => {
    b = M.bancoVazio(); seq.forEach((f) => normalizarEMesclar(b, f()));
    const r = b.runs[D][K];
    assert.strictEqual(nChaves(b.runs[D]), 1);
    assert.deepStrictEqual([r.fonte, r.calc, r.byTxt, r.corpos, r.outro, r.pista, r.peso, r.split, r.curvas, r.sp, r.fav], ['form', 29.49, '2½', 2.5, 'Outro Nome', 'Monmr', 27.9, 4.5, '3222', '6/4F', true], 'sequência ' + i);
    assert.strictEqual(r.obs, 'Mid,RanOn', 'o comentário, que o Form não trouxe, vem do resultado');
  });
  // sozinho, o run do resultado: tempo com o going somado (29.68 - 0.20), distância acumulada, SP com a marca de favorito
  b = M.bancoVazio(); normalizarEMesclar(b, resultado());
  assert.deepStrictEqual([b.runs[D][K].fonte, b.runs[D][K].calc, b.runs[D][K].tempoVenc, b.runs[D][K].going, b.runs[D][K].byTxt, b.runs[D][K].corpos, b.runs[D][K].sp, b.runs[D][K].fav, b.runs[D][K].posTxt, b.runs[D][K].outro, b.runs[D][K].grade, b.runs[D][K].raceId],
    ['resultado', 29.48, 29.5, -20, '2¼', 2.25, '6/4F', true, '2nd', 'Galgo 730009', 'A5', '2240001']);
  assert.deepStrictEqual([b.caes[D].nascimento, b.caes[D].sexo, b.caes[D].cor, b.caes[D].pai, b.caes[D].mae, b.caes[D].treinador, b.caes[D].completo], ['2024-03-09', 'B', 'BK', 'Pai Em Maiusculas', 'Mae Do ' + D, 'T Treinador', false]);
});

// =====================================================================================
// 9. Conversões das linhas de forma
// =====================================================================================
teste('9. linhas de forma: posição pelo texto, estados, zeros que são nulos, going, distância batida, favorito, grade de trial', () => {
  const dia = (n) => '2026-10-' + (n < 10 ? '0' + n : n) + ' 11:01';
  const linhas = [
    linhaDog({ raceTime: dia(1), rOutcomeDesc: '=3rd', rOutcomeId: '3=', rpDistDesc: '3 1/2', by: '3&frac12;', goingType: 'N', oddsDesc: '5/2J' }),
    linhaDog({ raceTime: dia(2), rOutcomeDesc: 'NR', rOutcomeId: 'NR', rpDistDesc: '', by: '', calcRTimeS: '0.00', dWeightKgs: '', weight: '', oddsDesc: '', secTimeS: '', bndPos: '', closeUpCmnt: 'Lame', remarks: 'Lame', otherDTxt: '', otherDogName: '' }),
    linhaDog({ raceTime: dia(3), rOutcomeDesc: '6th', rpDistDesc: 'dist', by: 'dist', calcRTimeS: '0.00', goingType: '+10', oddsDesc: '15/8F' }),
    linhaDog({ raceTime: dia(4), rOutcomeDesc: '1st', rOutcomeId: '1', rpDistDesc: 'shd', by: 'shd', calcRTimeS: '30.26', winnersTimeS: '30.16', goingType: '+10', oddsDesc: 'EvsF', secTimeS: '0.00' }),
    linhaDog({ raceTime: dia(5), rOutcomeDesc: '2nd', rpDistDesc: 'hd', by: 'hd', goingType: -5, oddsDesc: '5/2C', dWeightKgs: '0.0', weight: '0.0' }),
    linhaDog({ raceTime: dia(6), rOutcomeDesc: '2nd', rpDistDesc: 'nk', by: 'nk', goingType: '', oddsDesc: '100/30' }),
    linhaDog({ raceTime: dia(7), rOutcomeDesc: '4th', rpDistDesc: '3/4', by: '&frac34;', oddsDesc: '7/1' }),
    linhaDog({ raceTime: dia(8), rOutcomeDesc: '5th', rpDistDesc: '', by: '12&frac14;', calcRTimeS: '0' }),
    linhaDog({ raceTime: '2026-10-09 00:00', rFormDatetime: '2026-10-09 00:00', rInstId: '2230000', trialFlag: 'T1', rTypeCde: '1', rGradeCde: '', raceGradeId: '', rOutcomeDesc: '', rOutcomeId: '', rpDistDesc: '', by: '', otherDTxt: 'Solo', otherDogName: 'Solo', oddsDesc: '', bndPos: '', secTimeS: '', calcRTimeS: '16.49', winnersTimeS: '16.54', goingType: -5, distMetre: '264', raceTitle: 'Reserves', resultsAvailable: 0 }),
    linhaDog({ raceTime: '2026-10-10 00:00', rFormDatetime: '2026-10-10 00:00', rInstId: '', trialFlag: 'T2', rTypeCde: '2', rGradeCde: '', rOutcomeDesc: '1st', rpDistDesc: '1 3/4', by: '1&frac34;', oddsDesc: '', raceTitle: '' }),
    linhaDog({ raceTime: dia(11), trackId: '56', trackShortName: 'Thurl', rOutcomeDesc: '3rd', rpDistDesc: '2', by: '2' })
  ];
  const lote = M.normalizar(itemDog('740001', linhas, 1000));
  const r = {}; lote.runs.forEach((x) => { assert.strictEqual(x.dogId, '740001'); r[x.run.chave] = x.run; });
  assert.strictEqual(lote.runs.length, 11);
  const de = (n) => r['2026-10-' + (n < 10 ? '0' + n : n) + ' 11:01|4'];
  // "=3rd" -> pos 3 com empate (nunca pelo código rOutcomeId); "N" -> going 0; sufixo J = favorito conjunto
  assert.deepStrictEqual([de(1).pos, de(1).empate, de(1).posTxt, de(1).byTxt, de(1).corpos, de(1).going, de(1).sp, de(1).spDec, de(1).fav, de(1).estado], [3, true, '=3rd', '3½', 3.5, 0, '5/2J', 3.5, true, 'correu']);
  // NR: não correu; "0.00", "" e "0.0" viram null
  assert.deepStrictEqual([de(2).estado, de(2).pos, de(2).posTxt, de(2).calc, de(2).peso, de(2).split, de(2).corpos, de(2).byTxt, de(2).sp, de(2).spDec, de(2).obs, de(2).outro, de(2).tempoVenc, de(2).curvas], ['nr', null, 'NR', null, null, null, null, null, '', null, 'Lame', null, 30.16, '']);
  // terminou sem tempo ("dist"): conta como corrida, mas sem número
  assert.deepStrictEqual([de(3).estado, de(3).pos, de(3).calc, de(3).byTxt, de(3).corpos, de(3).going, de(3).fav, de(3).spDec], ['semtempo', 6, null, 'dist', null, 10, true, 2.875]);
  // vencedor: shd = 0,125; "+10" -> 10; Evs = 1/1; parcial "0.00" -> null
  assert.deepStrictEqual([de(4).pos, de(4).corpos, de(4).byTxt, de(4).going, de(4).sp, de(4).spDec, de(4).fav, de(4).split, de(4).calc], [1, 0.125, 'shd', 10, 'EvsF', 2, true, null, 30.26]);
  // hd = 0,25; going número -5 (a ficha manda número quando é negativo); sufixo C; peso "0.0" -> null
  assert.deepStrictEqual([de(5).corpos, de(5).byTxt, de(5).going, de(5).fav, de(5).spDec, de(5).peso], [0.25, 'hd', -5, true, 3.5, null]);
  // nk = 0,375; going ausente -> null; 100/30 sem sufixo
  assert.deepStrictEqual([de(6).corpos, de(6).byTxt, de(6).going, de(6).fav, de(6).sp], [0.375, 'nk', null, false, '100/30']);
  assert.ok(Math.abs(de(6).spDec - (100 / 30 + 1)) < 1e-9);
  // fração pura; e quando só vem a versão com entidade (com ';')
  assert.deepStrictEqual([de(7).byTxt, de(7).corpos], ['¾', 0.75]);
  assert.deepStrictEqual([de(8).byTxt, de(8).corpos, de(8).estado, de(8).calc], ['12¼', null, 'semtempo', null], 'sem tempo, a margem numérica não vale (caso "89")');
  // trial solo: grade 'T', sem raceId (o id é da sessão de trials), hora 00:00, calc = tempo + going
  const solo = r['2026-10-09 00:00|4'];
  assert.deepStrictEqual([solo.estado, solo.trial, solo.grade, solo.raceId, solo.hora, solo.pos, solo.posTxt, solo.outro, solo.dist, solo.calc, solo.tempoVenc, solo.going, solo.titulo, solo.inicio],
    ['solo', true, 'T', null, '00:00', null, null, 'Solo', 264, 16.49, 16.54, -5, 'Reserves', u.ukParaUtc('2026-10-09', '00:00')]);
  const t2 = r['2026-10-10 00:00|4'];
  assert.deepStrictEqual([t2.estado, t2.trial, t2.grade, t2.raceId, t2.pos, t2.byTxt, t2.corpos, t2.titulo], ['correu', true, 'T2', null, 1, '1¾', 1.75, null]);
  // a chave leva a pista: mesma hora em outra pista é outro run; pista = abreviação
  assert.deepStrictEqual([r['2026-10-11 11:01|56'].pistaId, r['2026-10-11 11:01|56'].pista, r['2026-10-11 11:01|56'].raceId], ['56', 'Thurl', '2235861']);
  // horário de verão: 11:01 no Reino Unido em outubro (antes do dia 25) = 10:01 UTC
  assert.strictEqual(de(1).inicio, Date.UTC(2026, 9, 1, 10, 1));
  // aba Form: entidade SEM ';', outcomeDesc null no solo, códigos numéricos de rOutcomeId ignorados, goingType sempre string
  const lf = M.normalizar(itemFormDe('9000030', '740002', [
    linhaForm({ raceTime: dia(1), by: '&frac12', outcomeDesc: '=2nd', rOutcomeId: '12', goingType: 'N' }),
    linhaForm({ raceTime: dia(2), by: null, outcomeDesc: 'NR', rOutcomeId: '18', calcRTimes: '0.00', weight: '0.0', oddsDesc: '', otherDTxt: null, otherDogName: null, closeUpCmnt: 'NnArrvl', sectionalTime: '', bndPos: '' }),
    linhaForm({ raceTime: '2026-10-03 00:00', raceId: null, trialFlag: 'T1', typeCde: '1', gradeCde: 'T', raceGradeId: '', by: null, outcomeDesc: null, rOutcomeId: '', otherDTxt: 'Solo', otherDogName: 'Solo', oddsDesc: '', bndPos: '', sectionalTime: '', calcRTimes: '16.36', winnersTimeS: '16.26', goingType: '+10', distanceTitle: '264m', raceTitle: 'Reserves' }),
    linhaForm({ raceTime: dia(4), by: '89', calcRTimes: '0.00', weight: '0.0', oddsDesc: '', closeUpCmnt: null, outcomeDesc: '6th', sectionalTime: '0.00' }),
    linhaForm({ raceTime: dia(5), by: '6&frac14', outcomeDesc: '4th', goingType: '+5', oddsDesc: '10/11F', bndPos: '4-3-', sectionalTime: '' })
  ], 1000));
  const f = {}; lf.runs.forEach((x) => { f[x.run.chave] = x.run; });
  assert.ok(lf.runs.every((x) => x.dogId === '740002' && x.run.fonte === 'form'));
  const df = (n) => f['2026-10-0' + n + ' 11:01|4'];
  assert.deepStrictEqual([df(1).pos, df(1).empate, df(1).posTxt, df(1).byTxt, df(1).corpos, df(1).going], [2, true, '=2nd', '½', 0.5, 0]);
  assert.deepStrictEqual([df(2).estado, df(2).pos, df(2).calc, df(2).peso, df(2).obs, df(2).outro, df(2).raceId], ['nr', null, null, null, 'NnArrvl', null, '2235861']);
  assert.deepStrictEqual([f['2026-10-03 00:00|4'].estado, f['2026-10-03 00:00|4'].grade, f['2026-10-03 00:00|4'].raceId, f['2026-10-03 00:00|4'].going, f['2026-10-03 00:00|4'].calc], ['solo', 'T', null, 10, 16.36]);
  assert.deepStrictEqual([df(4).estado, df(4).byTxt, df(4).corpos, df(4).split, df(4).obs], ['semtempo', '89', null, null, null]);
  assert.deepStrictEqual([df(5).byTxt, df(5).corpos, df(5).going, df(5).fav, df(5).curvas, df(5).split], ['6¼', 6.25, 5, true, '4-3-', null]);
  assert.ok(Math.abs(df(5).spDec - (10 / 11 + 1)) < 1e-9);
  // dois trials do mesmo cão no mesmo dia e pista chegam ambos com 00:00: não podem virar uma linha só
  const tA = { raceTime: '2026-10-20 00:00', rFormDatetime: '2026-10-20 00:00', rInstId: '2231000', trialFlag: 'T1', rTypeCde: '1', rGradeCde: '', raceGradeId: '', rOutcomeDesc: '', rOutcomeId: '', rpDistDesc: '', by: '', otherDTxt: 'Solo', otherDogName: 'Solo', oddsDesc: '', bndPos: '', secTimeS: '', raceTitle: 'Reserves', goingType: 'N' };
  const doisDog = [linhaDog(Object.assign({}, tA, { distMetre: '480', calcRTimeS: '29.90', winnersTimeS: '29.90' })), linhaDog(Object.assign({}, tA, { distMetre: '264', calcRTimeS: '16.40', winnersTimeS: '16.40' })), linhaDog({ raceTime: dia(12) })];
  const tF = { raceTime: '2026-10-20 00:00', raceId: 2231000, trialFlag: 'T1', typeCde: '1', gradeCde: 'T', raceGradeId: '', by: null, outcomeDesc: null, rOutcomeId: '', otherDTxt: 'Solo', otherDogName: 'Solo', oddsDesc: '', bndPos: '', sectionalTime: '', raceTitle: 'Reserves', goingType: 'N' };
  const doisForm = [linhaForm(Object.assign({}, tF, { distanceTitle: '480m', calcRTimes: '29.90', winnersTimeS: '29.90' })), linhaForm(Object.assign({}, tF, { distanceTitle: '264m', calcRTimes: '16.40', winnersTimeS: '16.40' }))];
  const bt = M.bancoVazio();
  normalizarEMesclar(bt, itemDog('740004', doisDog, 10));
  assert.deepStrictEqual(Object.keys(bt.runs['740004']).sort(), ['2026-10-12 11:01|4', '2026-10-20 00:00|4', '2026-10-20 00:01|4']);
  assert.deepStrictEqual([bt.runs['740004']['2026-10-20 00:00|4'].dist, bt.runs['740004']['2026-10-20 00:01|4'].dist, bt.runs['740004']['2026-10-20 00:01|4'].hora, bt.runs['740004']['2026-10-20 00:01|4'].inicio - bt.runs['740004']['2026-10-20 00:00|4'].inicio], [480, 264, '00:01', 60000]);
  // a aba Form traz o topo da mesma lista, na mesma ordem: cai nas mesmas chaves (inclusive quando só a 1ª linha cabe)
  assert.deepStrictEqual(normalizarEMesclar(bt, itemFormDe('9000031', '740004', doisForm, 20)).runs, []);
  assert.deepStrictEqual(normalizarEMesclar(bt, itemFormDe('9000031', '740004', doisForm.slice(0, 1), 30)).runs, []);
  assert.strictEqual(nChaves(bt.runs['740004']), 3);
  // a mesma linha repetida na lista não vira um segundo trial
  assert.strictEqual(M.normalizar(itemDog('740005', [doisDog[0], doisDog[0], doisDog[1]], 10)).runs.length, 2);
  // linhas sem data, sem hora ou sem pista não têm chave: são descartadas, sem derrubar as outras
  const ruim = M.normalizar(itemDog('740003', [linhaDog({ raceTime: '', rFormDatetime: '' }), linhaDog({ raceTime: '2026-10-01', rFormDatetime: null }), linhaDog({ trackId: '' }), linhaDog({ trackId: 'abc' }), null, 'x', linhaDog({ raceTime: dia(12) })], 1));
  assert.deepStrictEqual(ruim.runs.map((x) => x.run.chave), ['2026-10-12 11:01|4']);
});

// =====================================================================================
// 10. Resultados: lite × completa, ordem das corridas, não corredores
// =====================================================================================
teste('10. resultado: completo só sobe; linha completa nunca é trocada por lite; ordem por colocação; corridas pela ordem de racesIds', () => {
  // ids fora da ordem numérica: Object.keys(results) daria 2239990, 2240001, 2240002; a ordem das corridas é a de racesIds
  const A = '2240001', B = '2239990', C = '2240002';
  const corridas = [corridaResultado(A, '19:30'), corridaResultado(B, '19:48', { goTypeNum: 'N', raceTitle: 'Race 2' }), corridaResultado(C, '20:05', { goTypeNum: '', raceTitle: 'Race 3', raceStatus: 'P', status: 'P' })];
  const top3 = (id, base) => [3, 1, 2].map((pos) => linhaResultado(id, pos, pos + 1, base + pos));      // fora de ordem de propósito
  const lite = () => itemResultado(corridas, { [A]: top3(A, 750000), [B]: top3(B, 751000).concat([linhaResultado(B, 'N', 6, 751009, { position: 'N', status: 'N', finalROutcomeId: 'N', isNonRunner: '1', fract: '', isVacant: '0', trainer: 'J McGee' })]), [C]: top3(C, 752000) }, 1000,
    { forecasts: { [A]: [{ raceId: A, forecast1st: '2', forecast2nd: '3', forecastMoney: '12.68' }] }, tricasts: { [A]: [{ raceId: A, tricast1st: '2', tricast2nd: '3', tricast3rd: '4', tricastMoney: '44.55' }] } });
  const seisDeA = () => [1, 2, 3, 4, 5, 6].map((pos) => completa(linhaResultado(A, pos, pos + 1 > 6 ? 1 : pos + 1, 750000 + pos, { rpDistDesc: pos === 1 ? '' : pos === 4 ? 'nk' : '1 1/2', favFlag: pos === 2 ? 'F' : '' }), 29.5 + (pos - 1) * 0.12));
  const completaDeA = () => itemResultado(corridas, { [A]: seisDeA().reverse(), [B]: top3(B, 751000), [C]: top3(C, 752000) }, 2000, { pedida: A });

  const lo = M.normalizar(lite());
  assert.deepStrictEqual(lo.corridas.map((c) => [c.id, c.numero, c.hora]), [[A, 1, '19:30'], [B, 2, '19:48'], [C, 3, '20:05']]);
  assert.deepStrictEqual(lo.resultados.map((r) => [r.id, r.numero, r.completo, r.going]), [[A, 1, false, -20], [B, 2, false, 0], [C, 3, false, null]]);
  assert.deepStrictEqual(lo.resultados[0].ordem.map((l) => l.pos), [1, 2, 3], 'linhas sempre por colocação');
  assert.deepStrictEqual(lo.resultados[1].naoCorreram, [{ trap: 6, dogId: '751009', nome: 'Galgo 751009' }]);
  assert.strictEqual(lo.resultados[1].ordem.length, 3, 'o não corredor não entra na ordem');
  assert.deepStrictEqual([lo.runs.length, lo.caes.length, lo.pistas.length], [0, 0, 1], 'linhas lite não viram run nem ficha de cão');
  assert.deepStrictEqual([lo.corridas[0].premio, lo.corridas[0].statusTxt, lo.corridas[2].statusTxt, lo.corridas[0].corredores.length, lo.corridas[0].fontes.lista], [120, 'R', 'P', 0, 0]);

  const lc = M.normalizar(completaDeA());
  assert.deepStrictEqual(lc.resultados.map((r) => [r.id, r.completo, r.ordem.length]), [[A, true, 6], [B, false, 3], [C, false, 3]], 'só a corrida pedida vem completa');
  assert.deepStrictEqual([lc.runs.length, lc.caes.length], [6, 6]);
  assert.ok(lc.runs.every((x) => x.run.fonte === 'resultado' && x.run.chave === '2026-12-04 19:30|4' && x.run.raceId === A));
  // margem do 4º = 'nk': 1½ + 1½ + nk(0,375) = 3,375 -> texto no ¼ de baixo
  assert.deepStrictEqual(lc.runs.map((x) => [x.run.pos, x.run.corpos, x.run.byTxt]), [[1, 1.5, '1½'], [2, 1.5, '1½'], [3, 3, '3'], [4, 3.375, '3¼'], [5, 4.875, '4¾'], [6, 6.375, '6¼']]);

  const conferir = (banco, rotulo) => {
    const r = banco.resultados[A];
    assert.strictEqual(r.completo, true, rotulo + ': completo');
    assert.deepStrictEqual(r.ordem.map((l) => l.pos), [1, 2, 3, 4, 5, 6], rotulo + ': ordem');
    assert.ok(r.ordem.every((l) => l.calc !== null && l.obsAbrev === 'Mid,RanOn' && l.obs === 'middle, ran on' && l.treinador === 'T Treinador'), rotulo + ': a linha completa foi trocada por lite');
    assert.deepStrictEqual(r.ordem.map((l) => l.calc), [29.3, 29.42, 29.54, 29.66, 29.78, 29.9], rotulo + ': calc = tempo + going/100');
    assert.deepStrictEqual([r.ordem[1].sp, r.ordem[1].fav], ['3/1F', true]);
    assert.deepStrictEqual(r.forecast, { traps: [2, 3], valor: 12.68 }); assert.deepStrictEqual(r.tricast, { traps: [2, 3, 4], valor: 44.55 });
    assert.strictEqual(banco.resultados[B].completo, false); assert.strictEqual(banco.resultados[B].naoCorreram.length, 1);
    assert.strictEqual(nChaves(banco.resultados), 3);
  };
  const b1 = M.bancoVazio();
  assert.deepStrictEqual(normalizarEMesclar(b1, lite()).resultados.sort(), [B, A, C].sort());
  assert.deepStrictEqual(normalizarEMesclar(b1, completaDeA()).resultados, [A], 'só o resultado que ficou completo mudou');
  conferir(b1, 'lite depois completa');
  // a página da reunião de novo (lite): não rebaixa nem muda nada
  assert.deepStrictEqual(normalizarEMesclar(b1, lite()), { corridas: [], caes: [], runs: [], resultados: [], pistas: [] });
  conferir(b1, 'lite por cima da completa');
  const b2 = M.bancoVazio();
  normalizarEMesclar(b2, completaDeA()); normalizarEMesclar(b2, lite());
  conferir(b2, 'completa depois lite');
  assert.strictEqual(canonico(b2, true), canonico(b1, true), 'a ordem de chegada das páginas de resultado não importa');
  // lite com valor diferente não troca a linha completa; completa nova troca
  const liteErrada = itemResultado(corridas, { [A]: top3(A, 750000).map((l) => Object.assign(l, { fract: '50/1', name: 'Outro Nome' })) }, 3000);
  assert.deepStrictEqual(normalizarEMesclar(b1, liteErrada).resultados, []);
  assert.strictEqual(b1.resultados[A].ordem[0].sp, '2/1');
  const corrigida = itemResultado(corridas, { [A]: seisDeA().map((l) => l.position === '1' ? Object.assign(l, { fract: '7/4', favFlag: 'F' }) : l) }, 4000, { pedida: A });
  assert.deepStrictEqual(normalizarEMesclar(b1, corrigida).resultados, [A]);
  assert.deepStrictEqual([b1.resultados[A].ordem[0].sp, b1.resultados[A].ordem[0].spDec, b1.resultados[A].ordem[0].fav], ['7/4F', 2.75, true]);
  // quem aparece com colocação deixa de estar entre os que não correram
  const b3 = M.bancoVazio();
  normalizarEMesclar(b3, lite());
  normalizarEMesclar(b3, itemResultado(corridas, { [B]: [1, 2, 3, 4].map((pos) => completa(linhaResultado(B, pos, pos === 4 ? 6 : pos + 1, pos === 4 ? 751009 : 751000 + pos), 29.5 + pos / 10)) }, 5000, { pedida: B }));
  assert.deepStrictEqual([b3.resultados[B].naoCorreram, b3.resultados[B].ordem.length, b3.resultados[B].completo], [[], 4, true]);
  // "completo" = ordem inteira conhecida: corrida pedida com linhas completas (mesmo com só 3 colocados) ou mais de 3 colocados
  const tres = [1, 2, 3].map((pos) => completa(linhaResultado(C, pos, pos, 752000 + pos), 29.5 + pos / 10));
  assert.strictEqual(M.normalizar(itemResultado(corridas, { [C]: tres }, 1, { pedida: C })).resultados[0].completo, true);
  assert.strictEqual(M.normalizar(itemResultado(corridas, { [C]: tres }, 1, { pedida: A })).resultados[0].completo, false, 'linhas completas de corrida não pedida, só 3: não dá para saber se é a ordem inteira');
  assert.strictEqual(M.normalizar(itemResultado(corridas, { [C]: [1, 2, 3, 4, 5].map((pos) => linhaResultado(C, pos, pos, 752000 + pos)) }, 1)).resultados[0].completo, true);
  assert.strictEqual(M.normalizar(itemResultado(corridas, { [C]: top3(C, 752000) }, 1, { pedida: C })).resultados[0].completo, false, 'corrida pedida, mas só com linhas lite');
  // colocação desconhecida (código nunca visto): a ordem só guarda colocações conhecidas, e o cão não vira "não correu"
  const estranho = M.normalizar(itemResultado(corridas, { [C]: top3(C, 752000).concat([linhaResultado(C, 'F', 6, 752009, { position: 'F', status: 'F', finalROutcomeId: 'F' })]) }, 1)).resultados[0];
  assert.deepStrictEqual([estranho.ordem.map((l) => l.pos), estranho.naoCorreram, estranho.completo], [[1, 2, 3], [], false]);
  // resultado sem linhas (corrida ainda sem resultado) não vira registro
  const semLinhas = M.normalizar(itemResultado([corridaResultado(A, '19:30', { raceStatus: 'O' })], {}, 1));
  assert.deepStrictEqual([semLinhas.resultados.length, semLinhas.corridas.length], [0, 1]);
});

// =====================================================================================
// 11. Card só com o bloco card; cabeçalho da ficha do cão
// =====================================================================================
teste('11. resposta só com o bloco card usa params.race_id; o cabeçalho da ficha do cão vira stats da corrida de contexto', () => {
  const b006 = capturas.filter((c) => c.nome.indexOf('b006') === 0)[0];
  assert.strictEqual(b006.params.track_id, undefined); assert.deepStrictEqual(Object.keys(JSON.parse(b006.corpo)), ['card']);
  const lote = M.normalizar({ rota: b006.rota, params: b006.params, corpo: b006.corpo, ts: 77 });
  assert.strictEqual(lote.corridas.length, 1);
  const c = lote.corridas[0];
  assert.deepStrictEqual([c.id, c.pistaId, c.data, c.hora, c.inicio, c.grade, c.corredores.length, c.fontes.card, c.fontes.form], ['2237169', '4', '2026-11-28', null, null, null, 6, 77, 0]);
  assert.deepStrictEqual([lote.caes.length, lote.runs.length, lote.pistas.length], [6, 0, 0]);
  // igual ao bloco card da resposta completa da mesma corrida
  const b002 = capturas.filter((x) => x.nome.indexOf('b002') === 0)[0];
  assert.deepStrictEqual(c.corredores, M.normalizar({ rota: b002.rota, params: b002.params, corpo: b002.corpo, ts: 77 }).corridas[0].corredores);
  // sozinha no banco: corrida conhecida, sem hora; depois os cabeçalhos completam sem conflito
  const banco = M.bancoVazio();
  M.mesclar(banco, lote);
  assert.deepStrictEqual([banco.corridas['2237169'].inicio, banco.corridas['2237169'].handicap, banco.corridas['2237169'].nap], [null, false, false]);
  M.mesclar(banco, M.normalizar({ rota: b002.rota, params: b002.params, corpo: b002.corpo, ts: 50 }));
  assert.deepStrictEqual(banco.corridas['2237169'], Object.assign(JSON.parse(JSON.stringify(REF.corridas['2237169'])), { premio: null, stats: null, fontes: { lista: 0, card: 77, form: 0, stats: 0 },
    corredores: banco.corridas['2237169'].corredores }));
  assert.ok(banco.corridas['2237169'].corredores.every((x) => x.brtGrade === null && x.brtData === null), 'grade e data do brt só vêm na aba Form');

  // ficha do cão: o header é da corrida de contexto (params.race_id)
  const c033 = capturas.filter((x) => x.nome.indexOf('c033') === 0)[0];
  const ld = M.normalizar({ rota: c033.rota, params: c033.params, corpo: c033.corpo, ts: 9 });
  assert.deepStrictEqual([ld.caes.length, ld.runs.length, ld.corridas.length, ld.resultados.length, ld.pistas.length], [1, 22, 1, 0, 0]);
  assert.deepStrictEqual([ld.caes[0].id, ld.caes[0].completo, ld.caes[0].treinador], ['599494', true, null]);
  const p = ld.corridas[0];
  assert.deepStrictEqual([p.id, p.pistaId, p.pista, p.data, p.hora, p.grade, p.corredores.length, p.fontes.stats], ['2237169', null, 'Monmore', '2026-11-28', '11:01', 'A10', 0, 0]);
  // mesmos números da aba Stats, menos a medida trap+categoria (que a ficha não traz: lá trapTrackRecords é cópia do "neste trap")
  const daAba = JSON.parse(JSON.stringify(REF.corridas['2237169'].stats));
  Object.keys(daAba.porCao).forEach((t) => { daAba.porCao[t].trapGrade = null; });
  assert.deepStrictEqual(p.stats, daAba);
  // a aba Stats vale mais: chegando antes ou depois da ficha, é ela que fica
  const b004 = capturas.filter((x) => x.nome.indexOf('b004') === 0)[0];
  [[c033, b004], [b004, c033]].forEach((seq) => {
    const b = M.bancoVazio();
    seq.forEach((x, i) => M.mesclar(b, M.normalizar({ rota: x.rota, params: x.params, corpo: x.corpo, ts: 100 + i })));
    assert.deepStrictEqual(b.corridas['2237169'].stats, REF.corridas['2237169'].stats);
  });
  // sem race_id nos parâmetros, ou com o cão fora do cabeçalho, o header é ignorado (a ficha e os runs entram normalmente)
  const semContexto = M.normalizar({ rota: c033.rota, params: { dog_id: '599494' }, corpo: c033.corpo, ts: 9 });
  assert.deepStrictEqual([semContexto.corridas.length, semContexto.caes.length, semContexto.runs.length], [0, 1, 22]);
  const corpoTrocado = JSON.parse(c033.corpo); corpoTrocado.details.dogInfo.trapNum = '4';
  assert.strictEqual(M.normalizar({ rota: c033.rota, params: c033.params, corpo: JSON.stringify(corpoTrocado), ts: 9 }).corridas.length, 0);
});

// =====================================================================================
// 12. Regras gerais da mescla
// =====================================================================================
teste('12. mescla: vazio nunca apaga; nome vence "Race N"; status só avança; mais novo vence; cão completo é OU; lotes feitos à mão', () => {
  const banco = M.bancoVazio(), R = '9000040';
  const m = M.mesclar(banco, { corridas: [{ id: R, pistaId: '4', pista: 'Monmore', data: '2026-12-05', hora: '11:01', titulo: 'Race 3', grade: 'A5', distancia: 480, statusTxt: 'O', premio: 120, fontes: { lista: 100 } }] });
  assert.deepStrictEqual(m, { corridas: [R], caes: [], runs: [], resultados: [], pistas: [] });
  // registro guardado sai com todas as chaves do contrato, na ordem, mesmo vindo de um lote mínimo
  assert.deepStrictEqual(Object.keys(banco.corridas[R]), ['id', 'pistaId', 'pista', 'pais', 'data', 'hora', 'inicio', 'numero', 'titulo', 'grade', 'distancia', 'tipo', 'tipoDesc', 'handicap', 'premio', 'postPick', 'nap', 'statusTxt', 'corredores', 'stats', 'fontes']);
  assert.deepStrictEqual([banco.corridas[R].inicio, banco.corridas[R].handicap, banco.corridas[R].nap, banco.corridas[R].postPick, banco.corridas[R].fontes], [u.ukParaUtc('2026-12-05', '11:01'), false, false, [], { lista: 100, card: 0, form: 0, stats: 0 }]);
  // nulos, '' e listas vazias de uma captura MAIS NOVA não apagam nada
  assert.deepStrictEqual(M.mesclar(banco, { corridas: [{ id: R, pistaId: null, pista: '', data: null, hora: '', titulo: null, grade: '', distancia: null, statusTxt: '', premio: null, postPick: [], corredores: [], stats: null, fontes: { card: 900 } }] }).corridas, [R], 'só a página nova (fontes.card) conta como mudança');
  assert.deepStrictEqual([banco.corridas[R].pista, banco.corridas[R].hora, banco.corridas[R].titulo, banco.corridas[R].grade, banco.corridas[R].distancia, banco.corridas[R].premio], ['Monmore', '11:01', 'Race 3', 'A5', 480, 120]);
  // título: nome de verdade vence 'Race N' mesmo vindo de captura mais antiga; e 'Race N' mais novo não desfaz
  M.mesclar(banco, { corridas: [{ id: R, titulo: 'Coral Sprint Final', fontes: { lista: 50 } }] });
  assert.strictEqual(banco.corridas[R].titulo, 'Coral Sprint Final');
  M.mesclar(banco, { corridas: [{ id: R, titulo: 'Race 3', fontes: { card: 5000 } }] });
  assert.strictEqual(banco.corridas[R].titulo, 'Coral Sprint Final');
  // status: O < P < R, independente da ordem e da idade das capturas
  M.mesclar(banco, { corridas: [{ id: R, statusTxt: 'R' }] }); M.mesclar(banco, { corridas: [{ id: R, statusTxt: 'O', fontes: { lista: 99999 } }] }); M.mesclar(banco, { corridas: [{ id: R, statusTxt: 'P' }] });
  assert.strictEqual(banco.corridas[R].statusTxt, 'R');
  // valores diferentes: vale a captura mais nova; a mais antiga não desfaz
  M.mesclar(banco, { corridas: [{ id: R, grade: 'A4', fontes: { card: 200000 } }] });
  M.mesclar(banco, { corridas: [{ id: R, grade: 'A6', fontes: { lista: 10 } }] });
  assert.strictEqual(banco.corridas[R].grade, 'A4');
  assert.deepStrictEqual(banco.corridas[R].fontes, { lista: 99999, card: 200000, form: 0, stats: 0 });
  // mesma idade e valores diferentes: critério fixo (o maior), para o resultado não depender de quem chegou primeiro
  M.mesclar(banco, { corridas: [{ id: R, grade: 'A3', distancia: 500, fontes: { form: 200000 } }] });
  assert.deepStrictEqual([banco.corridas[R].grade, banco.corridas[R].distancia], ['A4', 500]);
  // handicap pela grade 'HP' (programação) e Post Pick + nap do card
  const hp = M.bancoVazio();
  M.mesclar(hp, { corridas: [{ id: '1', grade: 'HP', handicap: true, postPick: [1, 2, 3], nap: true, fontes: { card: 5 } }] });
  M.mesclar(hp, { corridas: [{ id: '1', handicap: false, postPick: [], nap: null, fontes: { lista: 9 } }] });
  assert.deepStrictEqual([hp.corridas['1'].handicap, hp.corridas['1'].postPick, hp.corridas['1'].nap], [true, [1, 2, 3], true]);
  M.mesclar(hp, { corridas: [{ id: '1', postPick: [4, 2, 3], nap: false, fontes: { card: 50 } }] });
  assert.deepStrictEqual([hp.corridas['1'].postPick, hp.corridas['1'].nap], [[4, 2, 3], false], 'Post Pick novo leva o nap junto');

  // cão: completo é OU lógico; campo não nulo mais novo vence; nulo não apaga
  const D = '760001';
  M.mesclar(banco, { caes: [{ id: D, nome: 'Galgo Um', sexo: 'D', treinador: 'A Antigo', nascimento: '2024-10-02', completo: true, atualizado: 500 }] });
  assert.deepStrictEqual(Object.keys(banco.caes[D]), ['id', 'nome', 'sexo', 'cor', 'nascimento', 'pai', 'mae', 'treinador', 'cio', 'completo', 'atualizado']);
  assert.deepStrictEqual(M.mesclar(banco, { caes: [{ id: D, nome: null, treinador: 'N Novo', cio: '2026-08-03', completo: false, atualizado: 900 }] }).caes, [D]);
  assert.deepStrictEqual(banco.caes[D], { id: D, nome: 'Galgo Um', sexo: 'D', cor: null, nascimento: '2024-10-02', pai: null, mae: null, treinador: 'N Novo', cio: '2026-08-03', completo: true, atualizado: 900 });
  assert.deepStrictEqual(M.mesclar(banco, { caes: [{ id: D, treinador: 'A Antigo', atualizado: 600 }] }).caes, [], 'captura mais antiga não desfaz');
  assert.strictEqual(banco.caes[D].treinador, 'N Novo');

  // mesmo texto com outra caixa não é novidade: o card escreve "J O'neill" e o resultado "J O'Neill"; fica sempre a mesma grafia
  [[["J O'neill", 100], ["J O'Neill", 50]], [["J O'Neill", 50], ["J O'neill", 100]], [["J O'neill", 100], ["J O'Neill", 50], ["J O'neill", 900], ["J O'NEILL", 950]]].forEach((seq) => {
    const bc = M.bancoVazio();
    seq.forEach((x) => M.mesclar(bc, { caes: [{ id: 'c1', treinador: x[0], atualizado: x[1] }] }));
    assert.strictEqual(bc.caes.c1.treinador, "J O'Neill");
  });
  const bc2 = M.bancoVazio();
  M.mesclar(bc2, { caes: [{ id: 'c1', treinador: "J O'Neill", atualizado: 50 }] });
  assert.deepStrictEqual(M.mesclar(bc2, { caes: [{ id: 'c1', treinador: "J O'neill", atualizado: 100 }] }).caes, [], 'só mudou a caixa: não é mudança');

  // lotes feitos à mão por outros módulos/testes: corredores e runs mínimos, ids livres
  const livre = M.bancoVazio();
  const inicio = u.ukParaUtc('2026-12-05', '12:00');
  const mm = M.mesclar(livre, { corridas: [{ id: 'r1', pistaId: 'p1', data: '2026-12-05', hora: '12:00', distancia: 480, corredores: [{ trap: 2, dogId: 'b' }, { trap: 1, dogId: 'a', nome: 'A' }, { trap: 9, dogId: 'z' }, { trap: 3, vago: true }], fontes: { form: 1 } }],
    caes: [{ id: 'a', nome: 'A' }, { id: 'b' }], pistas: [{ id: 'p1', nome: 'Pista Um', pais: 'GB' }],
    runs: [{ dogId: 'a', run: { data: '2026-11-01', hora: '10:00', pistaId: 'p1', calc: 29.5, estado: 'correu', pos: 1 } }, { dogId: 'a', run: { chave: 'k2', calc: 30, estado: 'correu' } }] });
  assert.deepStrictEqual(mm, { corridas: ['r1'], caes: ['a', 'b'], runs: ['a'], resultados: [], pistas: ['p1'] });
  assert.deepStrictEqual(livre.corridas.r1.corredores.map((x) => [x.trap, x.dogId, x.vago]), [[1, 'a', false], [2, 'b', false], [3, null, true]], 'por trap, só 1..6');
  assert.strictEqual(livre.corridas.r1.inicio, inicio);
  assert.deepStrictEqual(Object.keys(livre.runs.a), ['2026-11-01 10:00|p1', 'k2']);
  assert.deepStrictEqual(Object.keys(livre.runs.a.k2), ['chave', 'raceId', 'data', 'hora', 'inicio', 'pistaId', 'pista', 'dist', 'estado', 'trap', 'split', 'curvas', 'pos', 'empate', 'posTxt', 'corpos', 'byTxt', 'outro', 'tempoVenc', 'going', 'peso', 'sp', 'spDec', 'fav', 'grade', 'calc', 'obs', 'trial', 'tipo', 'titulo', 'fonte']);
  assert.deepStrictEqual([livre.runs.a.k2.chave, livre.runs.a.k2.calc, livre.runs.a.k2.sp, livre.runs.a.k2.curvas, livre.runs.a.k2.empate], ['k2', 30, '', '', false]);
  assert.ok(!/undefined|NaN|Infinity/.test(JSON.stringify(livre)));
  // o lote não é guardado por referência: mexer nele depois não mexe no banco
  const lote = { corridas: [{ id: 'r2', postPick: [1, 2, 3], corredores: [{ trap: 1, dogId: 'a', nome: 'A' }], stats: { porCao: { 1: { pista: { v: 1, c: 2 } } }, trapsRecentes: {} } }] };
  M.mesclar(livre, lote);
  lote.corridas[0].postPick.push(9); lote.corridas[0].corredores[0].nome = 'mudou'; lote.corridas[0].stats.porCao[1].pista.v = 99;
  assert.deepStrictEqual([livre.corridas.r2.postPick, livre.corridas.r2.corredores[0].nome, livre.corridas.r2.stats.porCao[1].pista.v], [[1, 2, 3], 'A', 1]);
});

// =====================================================================================
// 13. Revisão independente: campo a campo contra JSON bruto, chaves de protótipo, fuso verão, datas e empates
// =====================================================================================
teste('13a. revisão campo a campo contra o JSON bruto: 3 corridas (6 galgos, 5 galgos, irlandesa) e 2 fichas completas', () => {
  const progArq = JSON.parse(capturas.find((c) => c.nome.indexOf('001_') === 0).corpo);
  function conferirCorridaBruta(raceId) {
    let progRace = null, progIdx = -1;
    progArq.list.items.forEach((m) => {
      m.races.forEach((r, idx) => { if (r.raceId === raceId) { progRace = r; progIdx = idx; } });
    });
    const cardCap = capturas.find((c) => c.rota === '/card/blocks.sd' && c.params.race_id === raceId && c.params.tab === 'card' && c.corpo.indexOf('card-tabs') >= 0);
    const formCap = capturas.find((c) => c.rota === '/card/blocks.sd' && c.params.race_id === raceId && c.params.tab === 'form' && c.corpo !== '');
    const jCard = cardCap ? JSON.parse(cardCap.corpo) : null, jForm = formCap ? JSON.parse(formCap.corpo) : null;
    const cab = (jCard || jForm)['card-tabs'], tit = (jCard || jForm)['card-title'];
    const norm = REF.corridas[raceId];
    assert.strictEqual(norm.pistaId, cab.trackId);
    assert.strictEqual(norm.pais, cab.country);
    assert.strictEqual(norm.data, cab.raceDateDate);
    assert.strictEqual(norm.hora, cab.raceDateTime);
    assert.strictEqual(norm.inicio, Number(tit.raceDatetime) * 1000);
    assert.strictEqual(norm.numero, progIdx + 1);
    assert.strictEqual(norm.grade, tit.raceGrade);
    assert.strictEqual(norm.distancia, Number(tit.distance));
    assert.strictEqual(norm.premio, Number(progRace.prizeSterling));
    const dogsCard = jCard ? jCard.card.dogs : [], dogsForm = jForm ? jForm.form.dogs : [];
    for (let t = 1; t <= 6; t++) {
      const dc = dogsCard.find((d) => Number(d.trapNum) === t), df = dogsForm.find((d) => Number(d.trapNum) === t);
      const cor = norm.corredores[t - 1];
      assert.strictEqual(cor.trap, t);
      if (!dc && !df) { assert.strictEqual(cor.vago, true); assert.strictEqual(cor.dogId, null); }
      else {
        const d = dc || df;
        assert.strictEqual(cor.vago, false);
        assert.strictEqual(cor.dogId, d.dogId);
        assert.strictEqual(cor.nome, d.dogName);
        assert.strictEqual(cor.treinador, d.trainerName);
        assert.strictEqual(cor.spPrev, d.forecast || null);
        assert.strictEqual(cor.comentario, d.forecastComment || null);
        assert.strictEqual(cor.topSpeed, d.topSpeed && d.topSpeed !== '0' ? Number(d.topSpeed) : null);
        assert.strictEqual(cor.previsaoRP, dc && dc.chanceOfWin !== '' ? Number(dc.chanceOfWin) : null);
        assert.strictEqual(cor.formaCurta, dc ? (dc.shortForm || null) : null);
        assert.strictEqual(cor.semente, d.wideYn === 'W' || d.wideYn === 'M' ? d.wideYn : null);
        assert.strictEqual(cor.brt, d.brt && d.brt !== '0' ? Number(d.brt) : null);
        assert.strictEqual(cor.brtGrade, df && df.bestTimeGrade ? df.bestTimeGrade : null);
      }
    }
  }
  conferirCorridaBruta('2237169');   // 6 galgos (Monmore GB)
  conferirCorridaBruta('2236757');   // 5 galgos (Hove OR GB)
  conferirCorridaBruta('2237096');   // 6 galgos (Shelbourne Park IRE)

  ['569968', '579957'].forEach((dogId) => {
    const bruto = JSON.parse(capturas.find((c) => c.rota === '/dog/blocks.sd' && c.params.dog_id === dogId).corpo);
    const info = bruto.details.dogInfo, cao = REF.caes[dogId], runs = REF.runs[dogId];
    assert.deepStrictEqual([cao.nome, cao.sexo, cao.cor, cao.pai, cao.mae, cao.completo], [info.dogName, info.dogSex, info.dogColor, info.sireName, info.damName, true]);
    assert.strictEqual(nChaves(runs), bruto.details.forms.length);
    bruto.details.forms.forEach((f) => {
      const r = runs[f.raceTime + '|' + f.trackId];
      assert.ok(r, 'run ausente ' + dogId + ' ' + f.raceTime);
      assert.strictEqual(r.dist, Number(f.distMetre));
      assert.strictEqual(r.trap, Number(f.trapNum));
      assert.strictEqual(r.calc, Number(f.calcRTimeS) > 0 ? Number(f.calcRTimeS) : null);
      assert.strictEqual(r.split, f.secTimeS && Number(f.secTimeS) > 0 ? Number(f.secTimeS) : null);
      assert.strictEqual(r.peso, f.dWeightKgs && Number(f.dWeightKgs) > 0 ? Number(f.dWeightKgs) : null);
      assert.strictEqual(r.going, f.goingType === 'N' ? 0 : (f.goingType === '' ? null : Number(f.goingType)));
    });
  });
});

teste('13b. segurança de chaves, datas impossíveis, fuso de verão (BST), 2º trial repetido e empate no resultado', () => {
  // chaves de Object.prototype nunca entram como id ou chave de run
  const bp = M.bancoVazio();
  ['__proto__', 'constructor', 'toString', 'valueOf', 'hasOwnProperty', 'isPrototypeOf', 'propertyIsEnumerable', 'toLocaleString'].forEach((k) => {
    M.mesclar(bp, {
      corridas: [{ id: k, pista: 'X' }], caes: [{ id: k, nome: 'X' }], pistas: [{ id: k, nome: 'X' }], resultados: [{ id: k, pista: 'X' }],
      runs: [{ dogId: k, run: { chave: '2026-01-01 12:00|4', calc: 29.5 } }, { dogId: '123', run: { chave: k, calc: 29.5 } }]
    });
  });
  assert.deepStrictEqual([nChaves(bp.corridas), nChaves(bp.caes), nChaves(bp.pistas), nChaves(bp.resultados)], [0, 0, 0, 0]);
  assert.strictEqual(bp.runs['123'], undefined);
  assert.strictEqual(typeof bp.corridas.toString, 'function');

  // datas impossíveis de calendário rejeitadas
  assert.strictEqual(u.dataCurta('31Feb26'), null);
  assert.strictEqual(u.dataCurta('29Feb25'), null);
  assert.strictEqual(u.dataIso('2026-02-31'), null);
  assert.strictEqual(M.normalizar(itemDog('749999', [linhaDog({ raceTime: '2026-02-31 11:01', rFormDatetime: '2026-02-31 11:01' })], 1)).runs.length, 0);

  // fuso sintético de verão (BST = UTC+1) vs inverno (GMT = UTC+0), incluindo fronteiras de mudança de hora em 2026
  const cardVerao = itemCard('9000099', 'card', [caoCard(1, 790001)], 100);
  const cvObj = JSON.parse(cardVerao.corpo);
  cvObj['card-tabs'].raceDate = '2026-07-15 19:30'; cvObj['card-tabs'].raceDateDate = '2026-07-15'; cvObj['card-tabs'].raceDateTime = '19:30';
  cardVerao.corpo = JSON.stringify(cvObj); cardVerao.params.r_date = '2026-07-15';
  const lv = M.normalizar(cardVerao).corridas[0];
  assert.strictEqual(lv.inicio, Date.UTC(2026, 6, 15, 18, 30), '19:30 BST = 18:30 UTC');
  assert.strictEqual(u.ukParaUtc('2026-03-29', '00:30'), Date.UTC(2026, 2, 29, 0, 30), 'antes da entrada em BST');
  assert.strictEqual(u.ukParaUtc('2026-03-29', '02:00'), Date.UTC(2026, 2, 29, 1, 0), 'logo após entrada em BST');
  assert.strictEqual(u.ukParaUtc('2026-10-25', '00:30'), Date.UTC(2026, 9, 24, 23, 30), 'antes da saída de BST');
  assert.strictEqual(u.ukParaUtc('2026-10-25', '02:00'), Date.UTC(2026, 9, 25, 2, 0), 'após retorno a GMT');

  // 2º trial no mesmo dia repetido na lista não vira um 3º trial em 00:02
  const tBase = { raceTime: '2026-10-20 00:00', rFormDatetime: '2026-10-20 00:00', rInstId: '2231000', trialFlag: 'T1', rTypeCde: '1', rGradeCde: '', raceGradeId: '', rOutcomeDesc: '', rOutcomeId: '', rpDistDesc: '', by: '', otherDTxt: 'Solo', otherDogName: 'Solo', oddsDesc: '', bndPos: '', secTimeS: '', raceTitle: 'Reserves', goingType: 'N' };
  const t1 = linhaDog(Object.assign({}, tBase, { distMetre: '480', calcRTimeS: '29.90', winnersTimeS: '29.90' }));
  const t2 = linhaDog(Object.assign({}, tBase, { distMetre: '264', calcRTimeS: '16.40', winnersTimeS: '16.40' }));
  assert.strictEqual(M.normalizar(itemDog('740099', [t1, t2, t2], 10)).runs.length, 2);

  // empate na página completa de resultado preserva empate=true no run gerado
  const resEmp = itemResultado([corridaResultado('2240099', '20:00')], {
    '2240099': [
      completa(linhaResultado('2240099', 1, 1, 780001), 29.50),
      completa(linhaResultado('2240099', '=2', 2, 780002, { position: '=2', rpDistDesc: '2' }), 29.66),
      completa(linhaResultado('2240099', '=2', 3, 780003, { position: '=2', rpDistDesc: '' }), 29.66)
    ]
  }, 1000, { pedida: '2240099' });
  const be = M.bancoVazio(); normalizarEMesclar(be, resEmp);
  assert.strictEqual(be.runs['780002']['2026-12-04 20:00|4'].empate, true);
  assert.strictEqual(be.runs['780003']['2026-12-04 20:00|4'].empate, true);
});

teste('14. novo site Racing Post (Next.js RSC): programação, reunião, card, form, stats, predictor, galgo, resultados e deduplicação', () => {
  function rscDoc(rotaArr, linhas) {
    return ['0:' + JSON.stringify({ P: null, c: rotaArr })].concat(linhas).join('\n');
  }
  const cabRomford = [
    '10:' + JSON.stringify(['$', 'div', null, {
      children: ['$', '$L5a', null, {
        date: '2026-12-14', track: 'ROMFORD', time: '13:42', startsAt: '2026-12-14T13:42:00+00:00',
        children: [['$', 'header', null, {
          children: [
            ['$', 'h1', null, { children: [['$', 'span', null, { children: '13:42' }], ' ', ['$', '$L5d', null, { href: '/racecards/2026-12-14/romford', children: 'Romford' }]] }],
            ['$', 'p', null, { children: [['$', 'span', 'race', { children: ['Race ', '10'] }], ['$', 'span', 'grade', { title: 'Grade', children: ['Grade ', 'A6'] }], ['$', 'span', 'distance', { title: 'Distance', children: ['Distance ', '400m'] }], ['$', 'span', 'prize', { title: 'Winner prize', children: ['Winner prize ', '£135'] }]] }],
            ['$', 'p', null, { children: ['Monday 14 December 2026', ' · Post Pick: 1-2-5'] }]
          ]
        }]]
      }]
    }])
  ];

  // (a) Programação do dia (UK + Irlanda + by-time)
  const rscDia = rscDoc(['', 'racecards', '2026-12-14'], [
    '10:' + JSON.stringify(['$', 'div', null, {
      children: [
        ['$', 'section', 'irish', { children: ['$', 'li', '119965-irish', { children: [['$', '$L50', null, { href: '/racecards/2026-12-14/youghal', children: 'Youghal' }], ['$', 'ul', null, { children: [['$', 'li', '2240140', { children: ['$', '$L50', null, { href: '/racecards/2026-12-14/youghal/2240140', children: ['13:40'] }] }]] }]] }] }],
        ['$', 'section', null, { 'aria-labelledby': 'by-time', children: ['$', 'ul', null, { children: [
          ['$', 'li', '2240381', { children: ['$', 'div', null, { children: [
            ['$', '$L50', null, { href: '/racecards/2026-12-14/romford/2240381' }],
            ['$', 'strong', null, { children: '13:42' }], ['$', 'span', null, { children: ['Race ', 10] }],
            ['$', '$L50', null, { href: '/racecards/2026-12-14/romford', children: 'Romford' }],
            ['$', 'span', 'grade', { title: 'Grade', children: ['Grade ', 'A6'] }],
            ['$', 'span', 'distance', { title: 'Distance', children: ['Distance ', '400m'] }],
            ['$', 'span', 'prize', { title: 'Winner prize', children: ['Winner prize ', '£135'] }]
          ] }] }]
        ] }] }]
      ]
    }])
  ]);

  // (b) Reunião (/racecards/YYYY-MM-DD/romford)
  const rscReuniao = rscDoc(['', 'racecards', '2026-12-14', 'romford'], [
    '10:' + JSON.stringify(['$', 'h1', null, { children: ['Romford', ' Racecards'] }]),
    '11:' + JSON.stringify(['$', '$L4f', null, {
      date: '2026-12-14', races: [
        { raceId: 2240381, time: '13:42', title: 'Every Sofa Deserves A Greyhound', grade: 'A6', distance: '400m', prize: '£135', state: 'open', number: 10, postPick: { forecast: [1, 2, 5], nap: true } }
      ]
    }])
  ]);

  // (c) Card + Form + Stats + Predictor
  const rscCard = rscDoc(['', 'racecards', '2026-12-14', 'romford', '2240381'], cabRomford.concat([
    '12:' + JSON.stringify(['$', '$L5a', null, {
      trackName: 'Romford',
      runners: [
        { trap: 1, dogId: 595054, dogName: 'Zazzeras Iris', vacant: false, reserve: false, trainer: 'P Young', form: '22134', colour: 'White & Blue', bestTime: '24.30', topspeed: 97, forecast: '5/4', seeding: null, spotlight: 'Strong claims' },
        { trap: 2, dogId: 596223, dogName: 'Bacon Hotpot', vacant: false, reserve: false, trainer: 'P Burr', form: '13422', colour: 'Brindled', bestTime: '24.34', topspeed: 100, forecast: '7/2', seeding: 'W', spotlight: 'May lead' },
        { trap: 6, dogId: null, dogName: 'Vacant', vacant: true, reserve: false }
      ]
    }])
  ]));

  const cabTabForma = ['$', 'thead', null, { children: ['$', 'tr', null, { children: ['Date', 'Track', 'Dist', 'Trp', 'Split', 'Bends', 'Pos', 'By', '1st/2nd', 'Remarks', 'WnTm', 'Gng', 'Wght', 'SP', 'Grade', 'CalTm'].map((h) => ['$', 'th', null, { children: h }]) }] }];
  const rscForm = rscDoc(['', 'racecards', '2026-12-14', 'romford', '2240381', 'form'], cabRomford.concat([
    '12:' + JSON.stringify(['$', 'section', 'dog-595054', {
      children: [
        ['$', 'h2', null, { children: [['$', 'span', null, { role: 'img', 'aria-label': 'Trap 1', children: 1 }], ['$', '$L5d', null, { href: '/dogs/595054/zazzeras-iris', children: 'Zazzeras Iris' }]] }],
        ['$', 'p', null, { children: ['w be b Bubbly Apache-Good April Jun24', ' · ', 'Trainer: P Young'] }],
        ['$', 'p', null, { children: ['Best recent: ', ['$', 'span', null, { children: '24.30' }], ' on 21 Oct 26', ' (T4)'] }],
        ['$', 'table', null, { children: [cabTabForma, ['$', 'tbody', null, { children: [
          ['$', 'tr', '2237689-0', { children: [
            ['$', 'td', null, { children: ['$', '$L5d', null, { href: '/results/2026-11-30/romford/2237689', children: '30 Nov 26' }] }],
            ['$', 'td', null, { title: 'Romford', children: ['Romfd', ''] }],
            ['$', 'td', null, { children: '400m' }], ['$', 'td', null, { children: 1 }],
            ['$', 'td', null, { children: '3.83' }], ['$', 'td', null, { children: '1222' }],
            ['$', 'td', null, { children: '2nd' }], ['$', 'td', null, { children: '½' }],
            ['$', 'td', null, { children: 'Deelish Lenny' }],
            ['$', 'td', null, { children: ['QAw,', 'Rls,', 'RnOn'] }],
            ['$', 'td', null, { children: '24.63' }], ['$', 'td', null, { children: 'N' }],
            ['$', 'td', null, { children: '27.4' }], ['$', 'td', null, { children: ['$', '$L71', null, { value: '7/4F' }] }],
            ['$', 'td', null, { children: 'A6' }], ['$', 'td', null, { children: '24.67' }]
          ] }],
          ['$', 'tr', 'trial-1', { children: [
            ['$', 'td', null, { children: '23 Oct 26' }],
            ['$', 'td', null, { title: 'Romford', children: ['Romfd', ' (T)'] }],
            ['$', 'td', null, { children: '400m' }], ['$', 'td', null, { children: 2 }],
            ['$', 'td', null, { children: '4.10' }], ['$', 'td', null, { children: '' }],
            ['$', 'td', null, { children: '' }], ['$', 'td', null, { children: '' }],
            ['$', 'td', null, { children: 'Solo' }], ['$', 'td', null, { children: 'Mid' }],
            ['$', 'td', null, { children: '25.10' }], ['$', 'td', null, { children: '-10' }],
            ['$', 'td', null, { children: '27.2' }], ['$', 'td', null, { children: '' }],
            ['$', 'td', null, { children: 'T1' }], ['$', 'td', null, { children: '25.00' }]
          ] }]
        ] }]] }]
      ]
    }]),
    '13:' + JSON.stringify(['$', 'section', 'dog-596223', {
      children: [
        ['$', 'h2', null, { children: [['$', 'span', null, { role: 'img', 'aria-label': 'Trap 2', children: 2 }], ['$', '$L5d', null, { href: '/dogs/596223/bacon-hotpot', children: 'Bacon Hotpot' }], ['$', 'span', null, { title: 'Wide seed', children: '(W)' }]] }],
        ['$', 'p', null, { children: ['bd d Dromana Bucko-Coolavanny Kitty Jun24', ' · ', 'Trainer: P Burr'] }]
      ]
    }])
  ]));

  const rscStats = rscDoc(['', 'racecards', '2026-12-14', 'romford', '2240381', 'stats'], cabRomford.concat([
    '12:' + JSON.stringify(['$', 'section', 'dog_records', { children: ['$', 'table', null, { children: ['$', 'tbody', null, { children: [['$', 'tr', '1-595054', { children: [['$', 'td', null, { children: '1' }], ['$', 'td', null, { children: 'Zazzeras Iris' }], ['$', 'td', null, { children: [5, '/', 22] }], ['$', 'td', null, { children: '22.7%' }]] }]] }] }] }]),
    '13:' + JSON.stringify(['$', 'section', 'recent_trap_stats', { children: ['$', 'table', null, { children: ['$', 'tbody', null, { children: [['$', 'tr', '1-595054', { children: [['$', 'td', null, { children: 'Trap 1' }], ['$', 'td', null, { children: [16, '/', 71] }], ['$', 'td', null, { children: '22.5%' }]] }]] }] }] }])
  ]));

  const rscPred = rscDoc(['', 'racecards', '2026-12-14', 'romford', '2240381', 'predictor'], cabRomford.concat([
    '12:' + JSON.stringify(['$', '$L59', null, { rows: [{ rank: 1, trap: 1, dogId: 595054, dogName: 'Zazzeras Iris', colour: 'White & Blue', projectedSecs: 24.50 }] }])
  ]));

  // (d) Ficha do galgo (com data de nascimento exata e cio)
  const rscDog = rscDoc(['', 'dogs', '595054', 'zazzeras-iris'], [
    '10:' + JSON.stringify(['$', 'div', null, {
      children: [
        ['$', 'h1', null, { children: 'Zazzeras Iris' }],
        ['$', 'dl', null, { children: [
          ['$', 'div', null, { children: [['$', 'dt', null, { children: 'Sex' }], ['$', 'dd', null, { children: 'Bitch' }]] }],
          ['$', 'div', null, { children: [['$', 'dt', null, { children: 'Colour' }], ['$', 'dd', null, { children: 'White & Blue' }]] }],
          ['$', 'div', null, { children: [['$', 'dt', null, { children: 'Born' }], ['$', 'dd', null, { children: '7 Jun 2024' }]] }],
          ['$', 'div', null, { children: [['$', 'dt', null, { children: 'Sire' }], ['$', 'dd', null, { children: 'Bubbly Apache' }]] }],
          ['$', 'div', null, { children: [['$', 'dt', null, { children: 'Dam' }], ['$', 'dd', null, { children: 'Good April' }]] }]
        ] }],
        ['$', 'li', '0', { children: ['Season', ' (27 Apr 2026)'] }],
        ['$', 'table', null, { children: [['$', 'caption', null, { children: 'Career form for Zazzeras Iris' }], cabTabForma, ['$', 'tbody', null, { children: [
          ['$', 'tr', '2237689-0', { children: [
            ['$', 'td', null, { children: ['$', '$L52', null, { href: '/results/2026-11-30/romford/2237689', children: '30 Nov 2026' }] }],
            ['$', 'td', null, { children: ['Romfd', ''] }],
            ['$', 'td', null, { children: '400m' }], ['$', 'td', null, { children: 1 }],
            ['$', 'td', null, { children: '3.83' }], ['$', 'td', null, { children: '1222' }],
            ['$', 'td', null, { children: '2nd' }], ['$', 'td', null, { children: '½' }],
            ['$', 'td', null, { children: 'Deelish Lenny' }], ['$', 'td', null, { children: ['QAw,', 'Rls,', 'RnOn'] }],
            ['$', 'td', null, { children: '24.63' }], ['$', 'td', null, { children: 'N' }],
            ['$', 'td', null, { children: '27.4' }], ['$', 'td', null, { children: ['$', '$L71', null, { value: '7/4F' }] }],
            ['$', 'td', null, { children: 'A6' }], ['$', 'td', null, { children: '24.67' }]
          ] }]
        ] }]] }]
      ]
    }])
  ]);

  // (e) Resultado completo da corrida 2237689 (mesmo raceId do Form/Dog acima, agora com hora real 12:15!)
  const rscRes = rscDoc(['', 'results', '2026-11-30', 'romford', '2237689'], [
    '10:' + JSON.stringify(['$', 'div', null, {
      children: [
        ['$', 'header', null, { children: [
          ['$', 'h1', null, { children: [['$', 'span', null, { children: '12:15' }], ' ', ['$', '$L58', null, { href: '/results/2026-11-30/romford', children: 'Romford' }]] }],
          ['$', 'p', null, { children: [['$', 'span', 'race', { children: ['Race ', '5'] }], ['$', 'span', 'grade', { title: 'Grade', children: ['Grade ', 'A6'] }], ['$', 'span', 'distance', { title: 'Distance', children: ['Distance ', '400m'] }], ['$', 'span', 'prize', { title: 'Winner prize', children: ['Winner prize ', '£135'] }]] }]
        ] }],
        ['$', 'dl', null, { children: [
          ['$', 'div', null, { children: [['$', 'dt', null, { children: 'Win Time' }], ['$', 'dd', null, { children: ['24.63', 's'] }]] }],
          ['$', 'div', null, { children: [['$', 'dt', null, { children: 'Forecast' }], ['$', 'dd', null, { children: ['4-1', ' ', ['$', 'span', null, { children: '£12.50' }]] }]] }],
          ['$', 'div', null, { children: [['$', 'dt', null, { children: 'Tricast' }], ['$', 'dd', null, { children: ['4-1-3', ' ', ['$', 'span', null, { children: '£44.00' }]] }]] }]
        ] }],
        ['$', 'table', null, { children: [
          ['$', 'caption', null, { children: 'Finishing order' }],
          ['$', 'tbody', '596580', { children: [
            ['$', 'tr', null, { children: [['$', 'td', null, { children: '1st' }], ['$', 'td', null, { children: ['$', 'span', null, { 'aria-label': 'Trap 4', children: 4 }] }], ['$', 'td', null, { children: ['$', '$L58', null, { href: '/dogs/596580/deelish-lenny', children: 'Deelish Lenny' }] }], ['$', 'td', null, { children: ['$', '$L5f', null, { value: '3/1' }] }], ['$', 'td', null, { children: '' }], ['$', 'td', null, { children: '24.63' }], ['$', 'td', null, { children: '3.80' }]] }],
            ['$', 'tr', null, { children: [['$', 'td', null, { colSpan: 2 }], ['$', 'td', null, { colSpan: 5, children: [['$', 'div', null, { children: [['$', 'span', null, { children: 'M Wiley' }]] }], ['$', 'div', null, { children: 'quick away, always led' }]] }]] }]
          ] }],
          ['$', 'tbody', '595054', { children: [
            ['$', 'tr', null, { children: [['$', 'td', null, { children: '2nd' }], ['$', 'td', null, { children: ['$', 'span', null, { 'aria-label': 'Trap 1', children: 1 }] }], ['$', 'td', null, { children: ['$', '$L58', null, { href: '/dogs/595054/zazzeras-iris', children: 'Zazzeras Iris' }] }], ['$', 'td', null, { children: ['$', '$L5f', null, { value: '7/4F' }] }], ['$', 'td', null, { children: '½' }], ['$', 'td', null, { children: '24.67' }], ['$', 'td', null, { children: '3.83' }]] }],
            ['$', 'tr', null, { children: [['$', 'td', null, { colSpan: 2 }], ['$', 'td', null, { colSpan: 5, children: [['$', 'div', null, { children: [['$', 'span', null, { children: 'P Young' }]] }], ['$', 'div', null, { children: 'rails, ran on' }]] }]] }]
          ] }]
        ] }]
      ]
    }])
  ]);

  const itens = [
    { rota: '/racecards/2026-12-14', params: {}, corpo: rscDia, ts: 1000 },
    { rota: '/racecards/2026-12-14/romford', params: {}, corpo: rscReuniao, ts: 2000 },
    { rota: '/racecards/2026-12-14/romford/2240381', params: {}, corpo: rscCard, ts: 3000 },
    { rota: '/racecards/2026-12-14/romford/2240381/form', params: {}, corpo: rscForm, ts: 4000 },
    { rota: '/racecards/2026-12-14/romford/2240381/stats', params: {}, corpo: rscStats, ts: 5000 },
    { rota: '/racecards/2026-12-14/romford/2240381/predictor', params: {}, corpo: rscPred, ts: 6000 },
    { rota: '/dogs/595054/zazzeras-iris', params: {}, corpo: rscDog, ts: 7000 },
    { rota: '/results/2026-11-30/romford/2237689', params: {}, corpo: rscRes, ts: 8000 }
  ];

  const bn = M.bancoVazio();
  itens.forEach((it) => normalizarEMesclar(bn, it));

  assert.strictEqual(bn.corridas['2240140'].pais, 'IRE');
  assert.strictEqual(bn.corridas['2240140'].pistaId, '59');
  const c = bn.corridas['2240381'];
  assert.strictEqual(c.pistaId, '11');
  assert.strictEqual(c.pista, 'Romford');
  assert.strictEqual(c.grade, 'A6');
  assert.strictEqual(c.distancia, 400);
  assert.strictEqual(c.premio, 135);
  assert.strictEqual(c.titulo, 'Every Sofa Deserves A Greyhound');
  assert.deepStrictEqual(c.postPick, [1, 2, 5]);
  assert.strictEqual(c.corredores.length, 6);
  assert.strictEqual(c.corredores[0].previsaoRP, 24.5);
  assert.strictEqual(c.corredores[0].brt, 24.3);
  assert.strictEqual(c.corredores[0].brtGrade, 'T4');
  assert.strictEqual(c.corredores[0].brtData, '2026-10-21');
  assert.strictEqual(c.corredores[1].semente, 'W');
  assert.strictEqual(c.corredores[5].vago, true);
  assert.deepStrictEqual(c.stats.porCao[1].pista, { v: 5, c: 22 });
  assert.deepStrictEqual(c.stats.trapsRecentes[1], { v: 16, c: 71 });

  const cao = bn.caes['595054'];
  assert.strictEqual(cao.completo, true);
  assert.strictEqual(cao.cor, 'WBE');
  assert.strictEqual(cao.sexo, 'B');
  assert.strictEqual(cao.nascimento, '2024-06-07'); // dia exato da ficha vence Jun24 (dia 15) do Form
  assert.strictEqual(cao.cio, '2026-04-27');

  // Deduplicação por raceId: Form/Dog (00:00) + Resultado (12:15) viram UM único run em 12:15, mantendo curvas/peso/fonte='dog'
  const runsIris = Object.values(bn.runs['595054']);
  assert.strictEqual(runsIris.length, 2, 'esperado 1 corrida oficial unificada + 1 trial solo');
  const rOficial = runsIris.find((r) => !r.trial);
  assert.strictEqual(rOficial.chave, '2026-11-30 12:15|11');
  assert.strictEqual(rOficial.curvas, '1222');
  assert.strictEqual(rOficial.peso, 27.4);
  assert.strictEqual(rOficial.sp, '7/4F');
  assert.strictEqual(rOficial.fav, true);
  assert.strictEqual(rOficial.fonte, 'dog');
  const rTrial = runsIris.find((r) => r.trial);
  assert.strictEqual(rTrial.estado, 'solo');
  assert.strictEqual(rTrial.grade, 'T1');

  const res = bn.resultados['2237689'];
  assert.strictEqual(res.completo, true);
  assert.strictEqual(res.tempoVenc, 24.63);
  assert.deepStrictEqual(res.forecast, { traps: [4, 1], valor: 12.5 });
  assert.deepStrictEqual(res.tricast, { traps: [4, 1, 3], valor: 44 });
  assert.strictEqual(res.ordem[0].nome, 'Deelish Lenny');
  assert.strictEqual(res.ordem[1].treinador, 'P Young');

  // Ordem inversa com mesmo ts produz exatamente o mesmo banco (comutatividade)
  const bF = M.bancoVazio(), bR = M.bancoVazio();
  itens.forEach((it) => normalizarEMesclar(bF, Object.assign({}, it, { ts: 5000 })));
  itens.slice().reverse().forEach((it) => normalizarEMesclar(bR, Object.assign({}, it, { ts: 5000 })));
  mesmoBanco(bF, bR, true, 'Next.js RSC ordem direta x inversa');

  // Idempotência: reingerir todos os itens com ts novo produz zero mudanças
  const mud2 = itens.map((it, idx) => ({ nome: it.rota, m: normalizarEMesclar(bn, Object.assign({}, it, { ts: 20000 + idx })) }));
  semMudancas(mud2, 'Next.js RSC 2a passagem');

  // Prefetch / RSC malformado vira { vazio: true }
  assert.deepStrictEqual(M.normalizar({ rota: '/racecards/2026-12-14/romford/2240381/form', params: {}, corpo: '0:{"b":"abc"}\n1:[["children",{"s":"form"}]]', ts: 1 }), { vazio: true });
});

// ---------- resumo ----------
const tamanho = Buffer.byteLength(REF_JSON, 'utf8');
console.log('');
console.log('banco final (59 capturas, 3 de corpo vazio): corridas ' + nChaves(REF.corridas) + ' | cães ' + nChaves(REF.caes) + ' | runs ' + contarRuns(REF) + ' (de ' + nChaves(REF.runs) + ' cães) | resultados ' + nChaves(REF.resultados) + ' | pistas ' + nChaves(REF.pistas));
console.log('fontes: programação ' + valores(REF.corridas).filter((c) => c.fontes.lista).length + ' | card ' + valores(REF.corridas).filter((c) => c.fontes.card).length + ' | form ' + valores(REF.corridas).filter((c) => c.fontes.form).length + ' | stats ' + valores(REF.corridas).filter((c) => c.fontes.stats).length +
  ' | cães completos ' + valores(REF.caes).filter((c) => c.completo).length + ' | resultados completos ' + valores(REF.resultados).filter((r) => r.completo).length);
if (SAUDE) console.log('conferidos: ' + SAUDE.corredores + ' corredores, ' + SAUDE.linhas + ' linhas de resultado, ' + SAUDE.idades + ' idades, ' + SAUDE.vencedores + ' tempos de vencedor/solo');
console.log('JSON do banco: ' + tamanho + ' bytes (' + (tamanho / 1024).toFixed(0) + ' KB)' + (tempoMs === null ? '' : ' | normalizar + mesclar as 59 capturas (a frio): ' + cpuMs.toFixed(0) + ' ms de CPU, ' + tempoMs.toFixed(0) + ' ms no relógio'));
console.log(feitos + ' testes ok, ' + falhas.length + ' com falha' + (falhas.length ? ': ' + falhas.join(' | ') : ''));
process.exitCode = falhas.length ? 1 : 0;
