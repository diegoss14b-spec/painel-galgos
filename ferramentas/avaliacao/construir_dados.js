#!/usr/bin/env node
/* construir_dados.js — monta dados.json (runs no formato "Run" do contrato, seção 2) a partir das capturas brutas.

   Uso: node construir_dados.js [--cap DIR] [--saida ARQUIVO] [--quieto]

   Fontes:
     (a) rota /dog/blocks.sd                          -> details.forms[]         (ficha vitalícia; cão "completo")
     (b) rota /card/blocks.sd com params.tab == form  -> form.dogs[].forms[]     (últimas ~5 linhas de cada cão)
   Deduplicação por cão + chave (`${data} ${hora}|${pistaId}`). Precedência dog > form, campo a campo
   (nulo ou '' nunca apaga valor). Exceções documentadas em analise/dog/ESQUEMA.md (9.2): a distância batida
   vem do form quando as duas fontes divergem, e o grade de trial (vazio no dog) é o do form / sintetizado.
   Segunda trava: a mesma corrida oficial (raceId) fica uma única vez por cão, mesmo que a data/hora venha diferente
   entre capturas (o que mudaria a chave) — senão o resultado do alvo apareceria no histórico do próprio alvo.

   Todo o conteúdo das capturas é tratado como DADO: só JSON.parse, nada é executado. Sem rede.
   A saída é determinística (geradoEm: null; cães, runs e encontros em ordem fixa). */
'use strict';
var fs = require('fs');
var path = require('path');

var AQUI = __dirname;
var CAP_PADRAO = path.resolve(AQUI, '..', '..', 'amostras', 'capturas');
var SAIDA_PADRAO = path.join(AQUI, 'dados.json');

// ---------- leitura tolerante de valores ----------
function vazio(v) { return v === null || v === undefined || v === ''; }
function txt(v) { return vazio(v) ? '' : String(v).trim(); }
/** Número finito ou null ('' / null / 'N' / texto -> null). Aceita sinal explícito ('+10'). */
function num(v) {
  if (vazio(v)) return null;
  if (typeof v === 'number') return isFinite(v) ? v : null;
  var s = String(v).trim();
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(s)) return null;
  var n = Number(s);
  return isFinite(n) ? n : null;
}
/** Como num(), mas 0 também é ausência ('0.00' de tempo, '0.0' de peso). */
function positivo(v) { var n = num(v); return n !== null && n > 0 ? n : null; }
function p2(n) { return (n < 10 ? '0' : '') + n; }

// ---------- datas ----------
var MES = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
/** '20May25' | '2Oct24' -> '2025-05-20'. Inválido -> null. */
function dataCurta(v) {
  var m = /^(\d{1,2})([A-Za-z]{3})(\d{2})$/.exec(txt(v));
  if (!m) return null;
  var mes = MES[m[2].toLowerCase()], dia = Number(m[1]), ano = Number(m[3]);
  if (!mes || dia < 1 || dia > 31) return null;
  ano += ano > 70 ? 1900 : 2000;
  return ano + '-' + p2(mes) + '-' + p2(dia);
}
/** 01:00 UTC do último domingo do mês (mes: 0 = janeiro). */
function ultimoDomingoUtc(ano, mes) {
  var x = new Date(Date.UTC(ano, mes + 1, 0, 1, 0));
  x.setUTCDate(x.getUTCDate() - x.getUTCDay());
  return x.getTime();
}
/** Horário de verão britânico/irlandês: do último domingo de março ao último domingo de outubro (01:00 UTC). */
function horarioVeraoUK(msUtc) {
  var ano = new Date(msUtc).getUTCFullYear();
  return msUtc >= ultimoDomingoUtc(ano, 2) && msUtc < ultimoDomingoUtc(ano, 9);
}
/** Data e hora locais do Reino Unido ('YYYY-MM-DD', 'HH:MM') -> instante em ms UTC (mesma regra de G.util.ukParaUtc). */
function ukParaUtc(dataIso, hora) {
  var d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dataIso || '');
  var h = /^(\d{1,2}):(\d{2})$/.exec(hora || '00:00');
  if (!d || !h) return null;
  var chute = Date.UTC(+d[1], +d[2] - 1, +d[3], +h[1], +h[2]);
  return chute - (horarioVeraoUK(chute - 3600000) ? 60 : 0) * 60000;
}

// ---------- campos com formato próprio ----------
/** '1st' | '=3rd' | 'NR' | '' -> { pos, empate, posTxt }. Nunca usa rOutcomeId (não é a posição). */
function posicao(v) {
  var s = txt(v);
  var r = { pos: null, empate: false, posTxt: s || null };
  var m = /^(=)?(\d)(?:st|nd|rd|th)$/.exec(s);
  if (m && Number(m[2]) >= 1) { r.pos = Number(m[2]); r.empate = m[1] === '='; }
  return r;
}
var ABREV_CORPOS = { shd: 0.125, hd: 0.25, nk: 0.375 };
/** Distância batida: '11 1/4' (dog.rpDistDesc), '11&frac14;' (dog.by), '11&frac12' (form.by), 'shd', 'dist' -> { txt: '11¼', corpos: 11.25 }. */
function distanciaBatida(v) {
  var r = { txt: null, corpos: null };
  if (vazio(v)) return r;
  var cru = String(v).replace(/&frac12;?/g, ' 1/2').replace(/&frac14;?/g, ' 1/4').replace(/&frac34;?/g, ' 3/4').replace(/\s+/g, ' ').trim();
  if (!cru) return r;
  r.txt = cru.replace(/(^| )1\/2$/, '½').replace(/(^| )1\/4$/, '¼').replace(/(^| )3\/4$/, '¾');
  if (Object.prototype.hasOwnProperty.call(ABREV_CORPOS, cru)) { r.corpos = ABREV_CORPOS[cru]; return r; }
  var m = /^(\d+)?(?: ?(\d)\/(\d))?$/.exec(cru);
  if (m && (m[1] !== undefined || m[2] !== undefined) && (m[3] === undefined || Number(m[3]) > 0)) {
    r.corpos = (m[1] ? Number(m[1]) : 0) + (m[2] ? Number(m[2]) / Number(m[3]) : 0);
  }
  return r;                                   // 'dist' e desconhecidos: corpos = null
}
/** '11/1' | '15/8F' | '2/1J' | '5/2C' | 'EvsF' | '' -> { sp, dec, fav }. */
function odds(v) {
  var s = txt(v).replace(/\s+/g, '');
  var r = { sp: s, dec: null, fav: false };
  if (!s) return r;
  var n = null, d = null, suf = '';
  var m = /^(\d+)\/(\d+)([A-Za-z]*)$/.exec(s);
  if (m) { n = Number(m[1]); d = Number(m[2]); suf = m[3]; }
  else {
    m = /^evs([A-Za-z]*)$/i.exec(s);
    if (m) { n = 1; d = 1; suf = m[1]; }
  }
  if (n !== null && d > 0) {
    r.dec = n / d + 1;                         // odd decimal, sem arredondar (igual ao normalizador do projeto)
    r.fav = /^(F|J|C|JF|CF)$/i.test(suf);
  }
  return r;
}
/** 'N' -> 0 ; '+10' -> 10 ; '-20' ou -20 (número, só no bloco dog) -> -20 ; ausente -> null. */
function going(v) {
  if (vazio(v)) return null;
  if (v === 'N' || v === 'n') return 0;
  return num(v);
}

// ---------- uma linha de forma -> Run do contrato ----------
function montarRun(x, fonte) {
  var m = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})$/.exec(txt(x.raceTime));
  var pistaId = txt(x.trackId);
  if (!m || !pistaId) return null;
  var data = m[1], hora = m[2];
  var inicio = ukParaUtc(data, hora);
  if (inicio === null) return null;
  var flag = txt(x.trialFlag);
  var mT = /^T(\d)$/.exec(flag);
  var trial = flag ? flag !== 'NT' : hora === '00:00';
  var nTrial = mT ? Number(mT[1]) : null;
  var p = posicao(x.outcome);
  var calc = positivo(x.calc);
  var outro = txt(x.otherName);
  var anomalia = false, estado;
  if (p.posTxt === 'NR') estado = 'nr';
  else if (p.pos !== null) estado = calc !== null ? 'correu' : 'semtempo';
  else if (trial && (nTrial === 1 || outro === 'Solo')) estado = 'solo';
  else { estado = 'semtempo'; anomalia = true; }      // sem posição, sem ser NR nem trial solo (0 linhas na amostra)
  var grade = txt(x.grade);
  if (!grade && trial) grade = nTrial === null || nTrial === 1 ? 'T' : 'T' + nTrial;   // mesma regra do card (71/71)
  var by = distanciaBatida(x.byRaw);
  var o = odds(x.odds);
  var trap = num(x.trap);
  if (trap === null || trap < 1 || trap > 6 || trap !== Math.floor(trap)) trap = null;
  var run = {
    chave: data + ' ' + hora + '|' + pistaId,
    raceId: trial || vazio(x.raceId) ? null : String(x.raceId),      // em trial o id é da sessão: fica null
    data: data, hora: hora, inicio: inicio,
    pistaId: pistaId, pista: txt(x.trackShort) || null, dist: positivo(x.dist),
    estado: estado,
    trap: trap, split: positivo(x.split), curvas: txt(x.bnd),
    pos: p.pos, empate: p.empate, posTxt: p.posTxt,
    corpos: calc === null ? null : by.corpos, byTxt: by.txt,          // sem tempo: 'dist' ou valor aberrante ('89'), descartado
    outro: outro || null,
    tempoVenc: positivo(x.winnersTime), going: going(x.going),
    peso: positivo(x.weight), sp: o.sp, spDec: o.dec, fav: o.fav,
    grade: grade || null, calc: calc, obs: txt(x.remarks) || null,
    trial: trial, tipo: x.tipo === 'H' ? 'H' : 'F', titulo: txt(x.title) || null, fonte: fonte
  };
  if (anomalia) Object.defineProperty(run, '_anomalia', { value: true, enumerable: false });
  return run;
}
function primeiro(a, b) { return vazio(a) ? b : a; }
/** (a) linha de details.forms[] do bloco dog. */
function deDog(l) {
  return montarRun({
    raceId: l.rInstId, raceTime: l.raceTime, trackId: l.trackId, trackShort: l.trackShortName, trialFlag: l.trialFlag,
    tipo: l.rTypeFlag, grade: l.rGradeCde, title: l.raceTitle, dist: l.distMetre, trap: l.trapNum, outcome: l.rOutcomeDesc,
    byRaw: primeiro(l.rpDistDesc, l.by), otherName: primeiro(l.otherDTxt, l.otherDogName), split: l.secTimeS, bnd: l.bndPos,
    winnersTime: l.winnersTimeS, calc: l.calcRTimeS, going: l.goingType, odds: l.oddsDesc,
    weight: primeiro(l.dWeightKgs, l.weight), remarks: primeiro(l.closeUpCmnt, l.remarks)
  }, 'dog');
}
/** (b) linha de form.dogs[].forms[] do card (tab=form). */
function deForm(l) {
  return montarRun({
    raceId: l.raceId, raceTime: l.raceTime, trackId: l.trackId, trackShort: l.shortTracName, trialFlag: l.trialFlag,
    tipo: l.typeCde, grade: l.gradeCde, title: l.raceTitle, dist: txt(l.distanceTitle).replace(/m$/i, ''), trap: l.trap, outcome: l.outcomeDesc,
    byRaw: l.by, otherName: primeiro(l.otherDTxt, l.otherDogName), split: l.sectionalTime, bnd: l.bndPos,
    winnersTime: l.winnersTimeS, calc: l.calcRTimes, going: l.goingType, odds: l.oddsDesc,
    weight: l.weight, remarks: l.closeUpCmnt
  }, 'form');
}

var CAMPOS = ['chave', 'raceId', 'data', 'hora', 'inicio', 'pistaId', 'pista', 'dist', 'estado', 'trap', 'split', 'curvas',
  'pos', 'empate', 'posTxt', 'corpos', 'byTxt', 'outro', 'tempoVenc', 'going', 'peso', 'sp', 'spDec', 'fav',
  'grade', 'calc', 'obs', 'trial', 'tipo', 'titulo', 'fonte'];
/** Funde o mesmo run visto nas duas fontes: dog > form, campo a campo; devolve { run, conflitos: [campos] }. */
function fundir(d, f) {
  if (!d) return { run: f, conflitos: [] };
  if (!f) return { run: d, conflitos: [] };
  var out = {}, conflitos = [];
  CAMPOS.forEach(function (k) {
    var a = d[k], b = f[k];
    out[k] = vazio(a) ? b : a;
    if (k !== 'fonte' && !vazio(a) && !vazio(b) && a !== b) conflitos.push(k);
  });
  // exceções: a distância batida do form é a coerente com o tempo quando as fontes divergem (2/54 pares)
  if (f.byTxt !== null && d.byTxt !== null && (f.byTxt !== d.byTxt || f.corpos !== d.corpos)) { out.byTxt = f.byTxt; out.corpos = f.corpos; }
  if (out.trial && !vazio(f.grade)) out.grade = f.grade;
  out.fonte = 'dog';
  return { run: out, conflitos: conflitos };
}

// ---------- leitura das capturas ----------
function lerCaptura(arquivo) {
  var inv;
  try { inv = JSON.parse(fs.readFileSync(arquivo, 'utf8')); } catch (e) { return null; }
  if (!inv || typeof inv !== 'object' || typeof inv.rota !== 'string') return null;
  var corpo = null;
  if (typeof inv.corpo === 'string' && inv.corpo !== '') { try { corpo = JSON.parse(inv.corpo); } catch (e2) { corpo = null; } }
  return { rota: inv.rota, params: inv.params && typeof inv.params === 'object' ? inv.params : {}, corpo: corpo };
}

function construir(dirCap) {
  var arquivos = fs.readdirSync(dirCap).filter(function (f) { return /\.json$/i.test(f); }).sort();
  var cont = { arquivos: arquivos.length, dog: 0, form: 0, ignorados: 0, linhasDog: 0, linhasForm: 0, linhasInvalidas: 0, anomalias: 0, repetidasMesmaFonte: 0 };
  var bruto = {};          // dogId -> { id, nome, nascimento, sexo, completo, porChave: { chave: { dog, form } } }
  function cao(id) {
    if (!bruto[id]) bruto[id] = { id: id, nome: null, nascimento: null, sexo: null, completo: false, porChave: {} };
    return bruto[id];
  }
  function ficha(c, nome, nasc, sexo, forte) {
    var s = txt(sexo).toUpperCase();
    if (txt(nome) && (forte || !c.nome)) c.nome = txt(nome);
    if (dataCurta(nasc) && (forte || !c.nascimento)) c.nascimento = dataCurta(nasc);
    if ((s === 'D' || s === 'B') && (forte || !c.sexo)) c.sexo = s;
  }
  function guardar(c, run, fonte) {
    if (!run) { cont.linhasInvalidas++; return; }
    if (run._anomalia) cont.anomalias++;
    var g = c.porChave[run.chave] || (c.porChave[run.chave] = { dog: null, form: null });
    if (g[fonte]) cont.repetidasMesmaFonte++;        // mesma fonte capturada de novo: a mais recente vence
    g[fonte] = run;
  }
  arquivos.forEach(function (nome) {
    var cap = lerCaptura(path.join(dirCap, nome));
    if (!cap || !cap.corpo || typeof cap.corpo !== 'object') { cont.ignorados++; return; }
    if (cap.rota === '/dog/blocks.sd' && cap.corpo.details && typeof cap.corpo.details === 'object') {
      var det = cap.corpo.details, info = det.dogInfo && typeof det.dogInfo === 'object' ? det.dogInfo : {};
      var id = txt(info.dogId) || txt(cap.params.dog_id);
      if (!/^\d+$/.test(id) || !Array.isArray(det.forms)) { cont.ignorados++; return; }
      var c = cao(id);
      c.completo = true;
      ficha(c, info.dogName, info.dateOfBirth, info.dogSex, true);
      det.forms.forEach(function (l) { if (l && typeof l === 'object') { cont.linhasDog++; guardar(c, deDog(l), 'dog'); } });
      cont.dog++;
    } else if (cap.rota === '/card/blocks.sd' && cap.params.tab === 'form' && cap.corpo.form && Array.isArray(cap.corpo.form.dogs)) {
      cap.corpo.form.dogs.forEach(function (d) {
        if (!d || typeof d !== 'object') return;
        var idc = txt(d.dogId);
        if (!/^\d+$/.test(idc)) return;
        var cc = cao(idc);
        ficha(cc, d.dogName, d.dateOfBirth, d.dogSex, false);
        (Array.isArray(d.forms) ? d.forms : []).forEach(function (l) { if (l && typeof l === 'object') { cont.linhasForm++; guardar(cc, deForm(l), 'form'); } });
      });
      cont.form++;
    } else cont.ignorados++;
  });

  // fusão e ordenação
  var caes = {}, conflitos = {}, nasDuas = 0, mesmaCorridaDuasChaves = 0;
  Object.keys(bruto).sort(function (a, b) { return Number(a) - Number(b); }).forEach(function (id) {
    var b = bruto[id], runs = [];
    Object.keys(b.porChave).forEach(function (ch) {
      var g = b.porChave[ch], r = fundir(g.dog, g.form);
      if (g.dog && g.form) { nasDuas++; r.conflitos.forEach(function (k) { conflitos[k] = (conflitos[k] || 0) + 1; }); }
      runs.push(r.run);
    });
    // A mesma corrida (raceId de corrida oficial) só pode existir uma vez por cão. Se a data/hora divergir entre capturas, a chave muda e a corrida
    // viraria dois runs: um deles entraria no histórico do outro, levando o resultado do alvo ao candidato. Fica um só: fonte dog > form; depois, a chave maior.
    var porCorrida = {}, unicos = [];
    runs.forEach(function (r) {
      if (r.trial || r.raceId === null) { unicos.push(r); return; }
      var ja = porCorrida[r.raceId];
      if (!ja) { porCorrida[r.raceId] = r; unicos.push(r); return; }
      mesmaCorridaDuasChaves++;
      var novoVence = ja.fonte !== r.fonte ? r.fonte === 'dog' : r.chave > ja.chave;
      if (novoVence) { unicos[unicos.indexOf(ja)] = r; porCorrida[r.raceId] = r; }
    });
    runs = unicos;
    runs.sort(function (x, y) { return y.inicio - x.inicio || (x.chave < y.chave ? 1 : x.chave > y.chave ? -1 : 0); });   // mais recente primeiro
    caes[id] = { id: id, nome: b.nome, nascimento: b.nascimento, sexo: b.sexo, completo: b.completo, runs: runs };
  });

  // encontros: corridas oficiais (não trial) com 2+ cães do conjunto que de fato correram (posição registrada)
  var grupos = {}, nrComId = 0;
  Object.keys(caes).forEach(function (id) {
    caes[id].runs.forEach(function (r) {
      if (r.trial || r.raceId === null) return;
      if (r.estado !== 'correu' && r.estado !== 'semtempo') { if (r.estado === 'nr') nrComId++; return; }
      if (r.pos === null) return;                         // sem posição registrada não há duelo possível
      var k = r.raceId + '|' + r.data + '|' + r.pistaId;   // mesmo raceId, mesma data e pista (é assim que a bancada acha o run); a hora é conferida abaixo
      (grupos[k] || (grupos[k] = [])).push({ dogId: id, run: r });
    });
  });
  var porRace = {}, encontros = [], incoerencias = { raceIdEmVariasChaves: 0, horaDiferenteNoEncontro: 0, trapRepetido: 0, posRepetidaSemEmpate: 0, distOuGradeDiferente: 0 };
  Object.keys(grupos).forEach(function (k) { var rid = k.split('|')[0]; porRace[rid] = (porRace[rid] || 0) + 1; });
  Object.keys(porRace).forEach(function (rid) { if (porRace[rid] > 1) incoerencias.raceIdEmVariasChaves++; });      // mesmo raceId em datas ou pistas diferentes
  Object.keys(grupos).forEach(function (k) {
    var g = grupos[k];
    if (g.length < 2) return;
    g.sort(function (a, b) { return (a.run.trap || 9) - (b.run.trap || 9) || Number(a.dogId) - Number(b.dogId); });
    var r0 = g[0].run, traps = {}, posVistas = {};
    if (g.some(function (x) { return x.run.inicio !== r0.inicio; })) incoerencias.horaDiferenteNoEncontro++;        // a mesma corrida com horários diferentes entre os cães
    g.forEach(function (x) {
      if (x.run.trap !== null) { if (traps[x.run.trap]) incoerencias.trapRepetido++; traps[x.run.trap] = true; }
      if (x.run.pos !== null) (posVistas[x.run.pos] || (posVistas[x.run.pos] = [])).push(x.run.empate);
      if (x.run.dist !== r0.dist || x.run.grade !== r0.grade) incoerencias.distOuGradeDiferente++;
    });
    Object.keys(posVistas).forEach(function (pos) {       // mesma posição para dois cães só é coerente se os dois vierem marcados como empate
      var v = posVistas[pos];
      if (v.length > 1 && v.some(function (emp) { return !emp; })) incoerencias.posRepetidaSemEmpate++;
    });
    encontros.push({
      raceId: r0.raceId, data: r0.data, inicio: r0.inicio, pistaId: r0.pistaId, dist: r0.dist, grade: r0.grade,
      participantes: g.map(function (x) { return { dogId: x.dogId, trap: x.run.trap, pos: x.run.pos, empate: x.run.empate, calc: x.run.calc, spDec: x.run.spDec }; })
    });
  });
  encontros.sort(function (a, b) { return a.inicio - b.inicio || Number(a.raceId) - Number(b.raceId); });

  return {
    dados: { geradoEm: null, caes: caes, encontros: encontros },
    relatorio: { leitura: cont, runsNasDuasFontes: nasDuas, conflitosDogForm: conflitos, mesmaCorridaDuasChaves: mesmaCorridaDuasChaves, nrComRaceId: nrComId, incoerenciasEncontros: incoerencias }
  };
}

/** JSON determinístico e legível: um run (e um encontro) por linha. */
function serializar(dados) {
  var ids = Object.keys(dados.caes);
  var out = ['{', '"geradoEm": null,', '"caes": {'];
  ids.forEach(function (id, i) {
    var c = dados.caes[id];
    out.push(JSON.stringify(id) + ': {"id":' + JSON.stringify(c.id) + ',"nome":' + JSON.stringify(c.nome) + ',"nascimento":' + JSON.stringify(c.nascimento) +
      ',"sexo":' + JSON.stringify(c.sexo) + ',"completo":' + JSON.stringify(c.completo) + ',"runs":[');
    c.runs.forEach(function (r, j) { out.push(JSON.stringify(r) + (j < c.runs.length - 1 ? ',' : '')); });
    out.push(']}' + (i < ids.length - 1 ? ',' : ''));
  });
  out.push('},', '"encontros": [');
  dados.encontros.forEach(function (e, i) { out.push(JSON.stringify(e) + (i < dados.encontros.length - 1 ? ',' : '')); });
  out.push(']', '}');
  return out.join('\n') + '\n';
}

function contar(lista, f) { var m = {}; lista.forEach(function (x) { var k = f(x); m[k] = (m[k] || 0) + 1; }); return m; }
function emLinha(m) { return Object.keys(m).sort().map(function (k) { return k + ' ' + m[k]; }).join(' | '); }

function principal(argv) {
  var dirCap = CAP_PADRAO, saida = SAIDA_PADRAO, quieto = false;
  for (var i = 0; i < argv.length; i++) {
    if (argv[i] === '--cap') dirCap = path.resolve(argv[++i]);
    else if (argv[i] === '--saida') saida = path.resolve(argv[++i]);
    else if (argv[i] === '--quieto') quieto = true;
    else { console.error('Uso: node construir_dados.js [--cap DIR] [--saida ARQUIVO] [--quieto]'); process.exit(2); }
  }
  var r = construir(dirCap);
  fs.writeFileSync(saida, serializar(r.dados));
  if (quieto) return;
  var d = r.dados, rel = r.relatorio, todos = [];
  Object.keys(d.caes).forEach(function (id) { d.caes[id].runs.forEach(function (x) { todos.push(x); }); });
  var completos = Object.keys(d.caes).filter(function (id) { return d.caes[id].completo; });
  console.log('Capturas lidas de ' + dirCap);
  console.log('  arquivos ' + rel.leitura.arquivos + ' | fichas /dog ' + rel.leitura.dog + ' | cards tab=form ' + rel.leitura.form + ' | outros (ignorados) ' + rel.leitura.ignorados);
  console.log('  linhas brutas: dog ' + rel.leitura.linhasDog + ' + form ' + rel.leitura.linhasForm + ' | inválidas ' + rel.leitura.linhasInvalidas +
    ' | repetidas na mesma fonte ' + rel.leitura.repetidasMesmaFonte + ' | sem estado reconhecível ' + rel.leitura.anomalias);
  console.log('Conjunto deduplicado -> ' + saida);
  console.log('  cães ' + Object.keys(d.caes).length + ' (ficha completa ' + completos.length + ', só card ' + (Object.keys(d.caes).length - completos.length) + ') | sem nascimento ' +
    Object.keys(d.caes).filter(function (id) { return !d.caes[id].nascimento; }).length + ' | sem sexo ' + Object.keys(d.caes).filter(function (id) { return !d.caes[id].sexo; }).length);
  console.log('  runs ' + todos.length + ' | nas duas fontes ' + rel.runsNasDuasFontes + ' | campos divergentes dog x form: ' + (Object.keys(rel.conflitosDogForm).length ? emLinha(rel.conflitosDogForm) : 'nenhum'));
  console.log('  por fonte: ' + emLinha(contar(todos, function (x) { return x.fonte; })));
  console.log('  por estado: ' + emLinha(contar(todos, function (x) { return x.estado; })) + ' | trials ' + todos.filter(function (x) { return x.trial; }).length + ' | sem calc ' + todos.filter(function (x) { return x.calc === null; }).length);
  var datas = todos.map(function (x) { return x.data; }).sort();
  console.log('  período: ' + datas[0] + ' a ' + datas[datas.length - 1]);
  console.log('  mesma corrida com duas chaves no mesmo cão (ficou uma só): ' + rel.mesmaCorridaDuasChaves +
    ' | linhas NR com raceId (fora dos encontros): ' + rel.nrComRaceId + ' | incoerências nos encontros: ' + emLinha(rel.incoerenciasEncontros));
  // o resumo dos encontros usa as MESMAS definições da bancada (uma única fonte da verdade)
  var bancada = require('./avaliar.js');
  console.log(bancada.textoAmostra(bancada.resumoAmostra(bancada.prepararDados(d))));
}

module.exports = { construir: construir, serializar: serializar, ukParaUtc: ukParaUtc, montarRun: montarRun, deDog: deDog, deForm: deForm,
  distanciaBatida: distanciaBatida, odds: odds, posicao: posicao, going: going, dataCurta: dataCurta };
if (require.main === module) principal(process.argv.slice(2));
