#!/usr/bin/env node
/* avaliar.js — bancada de avaliação de modelos de tempo para galgos (mu, sigma), só com os dados capturados.

   Uso:  node avaliar.js <caminho/candidato.js> [--json] [--dobras K]
   Extras opcionais:
     --historico N     entrega ao candidato só as N runs mais recentes (ex.: 5 = cenário "só o card foi capturado")
     --comparar b.js   comparação pareada com outro candidato nos alvos/pares em que os dois preveem (diferença + IC90)
     --dados arq.json  outro arquivo de dados (padrão: dados.json ao lado deste script, gerado por construir_dados.js)
     --reamostras B    réplicas do bootstrap (padrão 2000)      --semente S   semente do bootstrap (padrão 20261127)
   Saída: tabela de texto; com --json, um único objeto JSON (mesmos números). Código de saída 0 = avaliou; 1 = falha; 2 = uso.

   Candidato = módulo Node que exporta { nome, prever(entrada) }.
     entrada = { cao: { id, nascimento, sexo },
                 runs: [runs do cão com inicio < corrida.inicio, mais recente primeiro; qualquer pista/distância, trials inclusive],
                 corrida: { raceId, pistaId, dist, data, inicio, trap, grade, tipo } }
     saída   = { mu, sigma } (segundos; números finitos, sigma > 0)  ou  null ("sem base")
   Qualquer outra saída (NaN, sigma <= 0, undefined...) ou exceção é contada à parte e vale como "sem previsão".

   Garantias contra vazamento do futuro:
     - só chegam ao candidato runs com inicio < corrida.inicio (trava dupla: filtro + verificação antes de cada chamada);
     - trial (hora desconhecida, '00:00') do MESMO dia da corrida também fica de fora;
     - a mesma corrida (raceId) não pode aparecer duas vezes no mesmo cão (ex.: horário diferente entre capturas, que muda a chave):
       os dados são recusados, porque uma das cópias levaria o resultado do alvo para dentro do próprio histórico;
     - `corrida` leva só o que se sabe antes da largada; resultado, tempo, going e SP da corrida-alvo nunca são passados;
     - as chamadas são feitas em ordem cronológica da corrida-alvo, então nem um candidato com memória vê o futuro
       (vale para UMA avaliação por processo: avaliar de novo o mesmo objeto com memória recomeça do passado já tendo visto tudo;
       por isso `--comparar` com o próprio candidato reaproveita as previsões em vez de chamá-lo outra vez);
     - os objetos entregues são congelados: um candidato não consegue alterar os dados dos seguintes.
   Os encontros de dados.json são conferidos com os runs: cão ou corrida repetidos, ou posição/SP diferentes dos do run, são recusados;
   posição e SP usados em T2 saem sempre do run (a mesma fonte do alvo de T1).

   T1 (tempo): alvos = runs 'correu', não trial, com calc e >= 2 runs anteriores do cão. Erro = real − mu.
   T2 (duelos): pares de cães do conjunto que correram a mesma corrida oficial; p = Φ((muB − muA)/sqrt(σA² + σB²)) = P(A à frente de B).
       p = 0.5 exato (ou referência sem dado/empatada) vale meio acerto. Referências nos MESMOS pares: r1 menor calc das últimas
       5 comparáveis, r2 calc da última comparável, r3 menor SP na corrida, r4 moeda.
   "Núcleo" = alvos/pares em que o cão (os dois cães) tinha >= 2 comparáveis anteriores: é o mesmo conjunto para qualquer
       candidato, logo é o recorte certo para comparar candidatos entre si (confira a cobertura: tem de ser 100%).
   Comparável = mesma pista, distância ±5 m, estado 'correu', não trial, com calc.
   Tudo é determinístico: mesma entrada, mesmo resultado (bootstrap com semente fixa; nenhuma data/hora na saída). */
'use strict';
var fs = require('fs');
var path = require('path');

var AQUI = __dirname;
var DADOS_PADRAO = path.join(AQUI, 'dados.json');

// ---------- definições fixas da bancada ----------
var DEF = {
  versao: 1,
  tolDist: 5,              // "mesma distância" = diferença de até 5 m
  minAnteriores: 2,        // alvo de T1 precisa de pelo menos 2 runs anteriores do mesmo cão
  nucleoMin: 2,            // "núcleo": cão com >= 2 comparáveis anteriores (é onde o candidato_base prevê)
  janelaRef: 5,            // r1: menor calc entre as últimas 5 comparáveis
  faixas: [[0.5, 0.55], [0.55, 0.6], [0.6, 0.65], [0.65, 0.7], [0.7, 0.8], [0.8, 1]],
  classes: [['sprint', '< 330 m'], ['padrão', '330–570 m'], ['longa', '571–780 m'], ['maratona', '> 780 m']],   // mesmos cortes de G.motor.distancia (regra GB)
  reamostras: 2000,        // réplicas do bootstrap
  semente: 20261127,       // semente fixa do bootstrap
  epsLog: 1e-12            // piso de probabilidade no log-loss (evita infinito)
};
var LN_2PI = Math.log(2 * Math.PI);
var INV_RAIZ_2PI = 0.3989422804014327;
congelar(DEF);

// ---------- matemática ----------
/** Normal acumulada padrão Φ(z), precisa também nas caudas (série de Marsaglia no centro, fração contínua nas caudas). */
function phi(z) {
  if (z !== z) return NaN;
  if (z === Infinity) return 1;
  if (z === -Infinity) return 0;
  var a = Math.abs(z), cauda;                       // cauda = P(Z > a)
  if (a < 3) {
    var soma = a, termo = a, i = 1, nova;
    for (;;) { i += 2; termo = termo * a * a / i; nova = soma + termo; if (nova === soma) break; soma = nova; }
    cauda = 0.5 - soma * Math.exp(-0.5 * a * a) * INV_RAIZ_2PI;
  } else {
    var fc = a, k;
    for (k = 200; k >= 1; k--) fc = a + k / fc;     // a + 1/(a + 2/(a + 3/(a + ...)))
    cauda = Math.exp(-0.5 * a * a) * INV_RAIZ_2PI / fc;
  }
  return z > 0 ? 1 - cauda : cauda;
}
/** Gerador pseudoaleatório determinístico (mulberry32). */
function aleatorio(semente) {
  var a = semente >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    var t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Quantil com interpolação linear sobre um vetor já ordenado. */
function quantil(ordenado, q) {
  var n = ordenado.length;
  if (!n) return null;
  var pos = (n - 1) * q, i = Math.floor(pos), j = Math.min(n - 1, i + 1);
  return ordenado[i] + (ordenado[j] - ordenado[i]) * (pos - i);
}
/** Grupo estável (0..k-1) de um cão: FNV-1a do dogId + mistura final (não depende da ordem nem do resto dos dados). */
function grupoDoCao(dogId, k) {
  var h = 2166136261, s = String(dogId), i;
  for (i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) % k;
}
/** Bootstrap por conglomerado: reamostra conglomerados (vetores de somas) com reposição; devolve [p5, p95] de cada estatística. */
function bootstrap(conglomerados, calcular, nEstat, reamostras, semente) {
  var G = conglomerados.length, j, b, g;
  if (!G) { var vazio = []; for (j = 0; j < nEstat; j++) vazio.push(null); return vazio; }
  var m = conglomerados[0].length, rnd = aleatorio(semente), reps = [], somas = new Array(m);
  for (j = 0; j < nEstat; j++) reps.push(new Array(reamostras));
  for (b = 0; b < reamostras; b++) {
    for (j = 0; j < m; j++) somas[j] = 0;
    for (g = 0; g < G; g++) { var c = conglomerados[Math.floor(rnd() * G)]; for (j = 0; j < m; j++) somas[j] += c[j]; }
    var est = calcular(somas);
    for (j = 0; j < nEstat; j++) reps[j][b] = est[j];
  }
  return reps.map(function (v) { v.sort(function (x, y) { return x - y; }); return [quantil(v, 0.05), quantil(v, 0.95)]; });
}

// ---------- dados ----------
function cmpId(a, b) {
  var na = Number(a), nb = Number(b);
  if (isFinite(na) && isFinite(nb) && na !== nb) return na - nb;
  return a < b ? -1 : a > b ? 1 : 0;
}
function ordemRecente(x, y) { return y.inicio - x.inicio || (x.chave < y.chave ? 1 : x.chave > y.chave ? -1 : 0); }
function congelar(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.keys(o).forEach(function (k) { congelar(o[k]); }); }
  return o;
}
/** Copia, valida, ordena (runs: mais recente primeiro) e congela o conteúdo de dados.json. */
function prepararDados(bruto) {
  if (!bruto || typeof bruto !== 'object' || !bruto.caes || typeof bruto.caes !== 'object') throw new Error('dados inválidos: falta "caes"');
  var d = JSON.parse(JSON.stringify({ caes: bruto.caes, encontros: Array.isArray(bruto.encontros) ? bruto.encontros : [] }));
  var ids = Object.keys(d.caes).sort(cmpId), caes = {};
  ids.forEach(function (id) {
    var c = d.caes[id];
    if (!c || !Array.isArray(c.runs)) throw new Error('dados inválidos: cão ' + id + ' sem lista de runs');
    var vistas = {}, corridasVistas = {};
    c.runs.forEach(function (r) {
      if (!r || typeof r.inicio !== 'number' || !isFinite(r.inicio) || typeof r.chave !== 'string') throw new Error('dados inválidos: run sem inicio/chave (cão ' + id + ')');
      if (vistas[r.chave]) throw new Error('dados inválidos: chave repetida ' + r.chave + ' (cão ' + id + ')');
      vistas[r.chave] = true;
      if (!r.trial && r.raceId !== null && r.raceId !== undefined) {     // em trial o id é da sessão (vem null); em corrida identifica a corrida
        var kr = String(r.raceId);
        if (corridasVistas[kr]) throw new Error('dados inválidos: a corrida ' + kr + ' aparece duas vezes no cão ' + id + ' (' + corridasVistas[kr] + ' e ' + r.chave +
          '): o resultado do alvo entraria no próprio histórico');
        corridasVistas[kr] = r.chave;
      }
    });
    c.runs.sort(ordemRecente);
    caes[id] = { id: id, nome: c.nome === undefined ? null : c.nome, nascimento: c.nascimento === undefined ? null : c.nascimento,
      sexo: c.sexo === undefined ? null : c.sexo, completo: !!c.completo, runs: c.runs };
  });
  // encontros: são uma cópia resumida dos runs; aqui se confere que não contradizem os runs nem contam nada em dobro
  var encVistos = {};
  d.encontros.forEach(function (e, i) {
    if (!e || typeof e !== 'object' || !Array.isArray(e.participantes)) throw new Error('dados inválidos: encontro ' + i + ' sem lista de participantes');
    if (e.raceId === null || e.raceId === undefined) throw new Error('dados inválidos: encontro ' + i + ' sem raceId');
    if (typeof e.inicio !== 'number' || !isFinite(e.inicio)) throw new Error('dados inválidos: encontro ' + e.raceId + ' sem inicio');
    var ke = String(e.raceId), caesVistos = {};
    if (encVistos[ke]) throw new Error('dados inválidos: encontro repetido (corrida ' + ke + '): os pares seriam contados em dobro');
    encVistos[ke] = true;
    e.participantes.forEach(function (pt) {
      if (!pt || typeof pt !== 'object') throw new Error('dados inválidos: participante inválido no encontro ' + ke);
      var kd = String(pt.dogId);
      if (caesVistos[kd]) throw new Error('dados inválidos: cão ' + kd + ' aparece duas vezes no encontro ' + ke);
      caesVistos[kd] = true;
      var run = runDoEncontro(caes[kd], e);
      if (!run) return;                                // cão fora do conjunto ou sem run dessa corrida: fica de fora dos pares (contado em paresPulados.semRun)
      ['pos', 'spDec'].forEach(function (campo) {      // o que T2 usa: se o encontro trouxer, tem de ser igual ao do run
        if (pt[campo] !== undefined && pt[campo] !== run[campo]) throw new Error('dados inválidos: ' + campo + ' do cão ' + kd + ' no encontro ' + ke +
          ' (' + JSON.stringify(pt[campo]) + ') difere do run (' + JSON.stringify(run[campo]) + ')');
      });
    });
  });
  d.encontros.sort(function (a, b) { return a.inicio - b.inicio || cmpId(String(a.raceId), String(b.raceId)); });
  return congelar({ ids: ids, caes: caes, encontros: d.encontros });
}
/** Run (não trial) do cão na corrida do encontro `e`, ou null. */
function runDoEncontro(cao, e) {
  var i, r;
  if (!cao) return null;
  for (i = 0; i < cao.runs.length; i++) {
    r = cao.runs[i];
    if (!r.trial && r.raceId !== null && r.raceId !== undefined && String(r.raceId) === String(e.raceId) && r.data === e.data && String(r.pistaId) === String(e.pistaId)) return r;
  }
  return null;
}
function carregarDados(caminho) { return prepararDados(JSON.parse(fs.readFileSync(caminho || DADOS_PADRAO, 'utf8'))); }

/** Runs do cão que a bancada considera ANTERIORES à corrida `alvo` (mais recente primeiro). */
function anteriores(runs, alvo) {
  var lista = [], excluidos = 0, i, r;
  for (i = 0; i < runs.length; i++) {
    r = runs[i];
    if (!(r.inicio < alvo.inicio)) continue;
    if (r.hora === '00:00' && r.data >= alvo.data) { excluidos++; continue; }     // trial de hora desconhecida no mesmo dia
    lista.push(r);
  }
  return { lista: lista, excluidos: excluidos };
}
/** Comparável = mesma pista, distância ±5 m, estado 'correu', não trial, com calc. */
function ehComparavel(r, pistaId, dist) {
  return r.estado === 'correu' && !r.trial && r.calc !== null && r.calc !== undefined && String(r.pistaId) === String(pistaId) &&
    typeof r.dist === 'number' && typeof dist === 'number' && Math.abs(r.dist - dist) <= DEF.tolDist;
}
function comparaveis(runs, pistaId, dist) { return runs.filter(function (r) { return ehComparavel(r, pistaId, dist); }); }
function classeDistancia(m) {
  if (typeof m !== 'number' || !isFinite(m) || m <= 0) return null;
  return m < 330 ? 'sprint' : m <= 570 ? 'padrão' : m <= 780 ? 'longa' : 'maratona';
}
function rotuloClasse(c) { return c[0] + ' (' + c[1] + ')'; }

// ---------- montagem dos pedidos (um por cão × corrida) ----------
/** Monta, sem chamar ninguém, tudo o que será pedido ao candidato: alvos de T1 e participantes dos encontros (T2). */
function planejar(dados, opc) {
  var historico = opc && opc.historico > 0 ? Math.floor(opc.historico) : 0;
  var porChave = {}, pedidos = [], excluidosMesmoDia = 0;
  function pedir(cao, run, ant) {
    var k = cao.id + '|' + run.chave;
    if (porChave[k]) return porChave[k];
    ant = ant || anteriores(cao.runs, run);
    excluidosMesmoDia += ant.excluidos;
    var hist = historico ? ant.lista.slice(0, historico) : ant.lista;
    var comp = comparaveis(hist, run.pistaId, run.dist), n5 = Math.min(comp.length, DEF.janelaRef), melhor = null, i;
    for (i = 0; i < n5; i++) if (melhor === null || comp[i].calc < melhor) melhor = comp[i].calc;
    var amplo = hist.filter(function (r) {            // qualquer run com tempo na mesma pista e distância (trials e solos inclusive)
      return r.calc !== null && r.calc !== undefined && String(r.pistaId) === String(run.pistaId) && typeof r.dist === 'number' && Math.abs(r.dist - run.dist) <= DEF.tolDist;
    }).length;
    var p = { k: k, cao: cao, run: run, nAnteriores: ant.lista.length, hist: hist, nComp: comp.length, nCompComTrials: amplo,
      ref1: melhor, ref2: comp.length ? comp[0].calc : null, nucleo: comp.length >= DEF.nucleoMin,
      classe: classeDistancia(run.dist), alvo: false, prev: null };
    porChave[k] = p; pedidos.push(p);
    return p;
  }
  // T1
  var alvos = [];
  dados.ids.forEach(function (id) {
    var cao = dados.caes[id];
    cao.runs.forEach(function (run) {
      if (run.estado !== 'correu' || run.trial || run.calc === null || run.calc === undefined) return;
      var ant = anteriores(cao.runs, run);
      if (ant.lista.length < DEF.minAnteriores) return;
      var p = pedir(cao, run, ant);
      p.alvo = true;
      alvos.push(p);
    });
  });
  // T2
  var pares = [], pulados = { empate: 0, semPosicao: 0, semRun: 0 }, corridas = 0, participantes = [];
  dados.encontros.forEach(function (e, idx) {
    var parts = [], vistosNoEncontro = {};
    (e.participantes || []).forEach(function (pt) {
      var cao = dados.caes[pt.dogId], run = runDoEncontro(cao, e);
      if (!run) { pulados.semRun++; return; }           // (conta participantes, não pares)
      if (vistosNoEncontro[cao.id]) throw new Error('BANCADA: cão ' + cao.id + ' duas vezes no encontro ' + e.raceId);
      vistosNoEncontro[cao.id] = true;
      // posição e SP saem do RUN (a mesma fonte do alvo de T1), não da cópia guardada no encontro
      var ped = typeof run.pos === 'number' ? pedir(cao, run) : null;     // sem posição não entra em par nenhum: nem é pedido ao candidato
      parts.push({ run: run, ped: ped });
      if (ped) participantes.push(ped);
    });
    var antes = pares.length, i2, j2;
    for (i2 = 0; i2 < parts.length; i2++) for (j2 = i2 + 1; j2 < parts.length; j2++) {
      var a = parts[i2], b = parts[j2];
      if (typeof a.run.pos !== 'number' || typeof b.run.pos !== 'number') { pulados.semPosicao++; continue; }
      if (a.run.pos === b.run.pos) { pulados.empate++; continue; }
      pares.push({ corrida: idx, a: a.ped, b: b.ped, y: a.run.pos < b.run.pos ? 1 : 0, spA: typeof a.run.spDec === 'number' ? a.run.spDec : null, spB: typeof b.run.spDec === 'number' ? b.run.spDec : null,
        nucleo: a.ped.nucleo && b.ped.nucleo });
    }
    if (pares.length > antes) corridas++;
  });
  // ordem cronológica da corrida-alvo: nada do que um candidato já viu é posterior à corrida que ele está prevendo
  pedidos.sort(function (x, y) { return x.run.inicio - y.run.inicio || cmpId(x.cao.id, y.cao.id) || (x.run.chave < y.run.chave ? -1 : x.run.chave > y.run.chave ? 1 : 0); });
  return { pedidos: pedidos, alvos: alvos, pares: pares, pulados: pulados, corridasComPar: corridas, participantes: participantes,
    excluidosMesmoDia: excluidosMesmoDia, historico: historico };
}

/** Entrada exata entregue ao candidato para um pedido (objetos novos e congelados a cada chamada). */
function montarEntrada(p) {
  // só o que se sabe antes da largada (tudo isto está no card da corrida); `tipo` = plano ('F') ou barreiras ('H')
  var corrida = { raceId: p.run.raceId, pistaId: p.run.pistaId, dist: p.run.dist, data: p.run.data, inicio: p.run.inicio, trap: p.run.trap, grade: p.run.grade,
    tipo: p.run.tipo === undefined ? null : p.run.tipo };
  var runs = p.hist.slice(), i, temId = corrida.raceId !== null && corrida.raceId !== undefined;
  for (i = 0; i < runs.length; i++) {
    if (!(runs[i].inicio < corrida.inicio)) throw new Error('BANCADA: vazamento bloqueado — run ' + runs[i].chave + ' não é anterior à corrida ' + p.k);
    if (temId && !runs[i].trial && runs[i].raceId !== null && runs[i].raceId !== undefined && String(runs[i].raceId) === String(corrida.raceId)) {
      throw new Error('BANCADA: vazamento bloqueado — o run ' + runs[i].chave + ' é a própria corrida-alvo ' + p.k + ' (mesmo raceId)');
    }
    if (!Object.isFrozen(runs[i])) throw new Error('BANCADA: run não congelado (' + runs[i].chave + ')');
  }
  return { cao: Object.freeze({ id: p.cao.id, nascimento: p.cao.nascimento, sexo: p.cao.sexo }), runs: runs, corrida: Object.freeze(corrida) };
}

/** Chama o candidato para todos os pedidos (ordem cronológica) e guarda a previsão validada em pedido.prev. */
function prever(candidato, plano) {
  var est = { chamadas: 0, previsoes: 0, nulos: 0, invalidas: 0, erros: 0, exemplosDeErro: [] };
  function problema(tipo, p, msg) {
    est[tipo]++;
    if (est[tipo] <= 3) est.exemplosDeErro.push((tipo === 'erros' ? 'exceção' : 'saída inválida') + ' em ' + p.k + ': ' + String(msg).slice(0, 200));   // até 3 exemplos de cada tipo
  }
  plano.pedidos.forEach(function (p) {
    var entrada = montarEntrada(p), s, mu, sigma;
    est.chamadas++;
    p.prev = null;
    try {                                              // mu e sigma são lidos UMA vez, aqui dentro: um getter que lança ou muda de valor não derruba nem contamina a bancada
      s = candidato.prever(entrada);
      if (s !== null && typeof s === 'object') { mu = s.mu; sigma = s.sigma; }
    } catch (e) { problema('erros', p, e && e.message ? e.message : e); return; }
    if (s === null) { est.nulos++; return; }
    if (!s || typeof s !== 'object' || typeof mu !== 'number' || typeof sigma !== 'number' || !isFinite(mu) || !isFinite(sigma) || !(sigma > 0)) {
      var visto;
      try { visto = JSON.stringify(s); } catch (e2) { try { visto = String(s); } catch (e3) { visto = '(saída que não dá para mostrar)'; } }
      problema('invalidas', p, visto === undefined ? 'undefined' : visto);
      return;
    }
    est.previsoes++;
    p.prev = { mu: mu, sigma: sigma };
  });
  return est;
}

// ---------- T1: métricas de tempo ----------
function metricasTempo(alvos) {
  var n = alvos.length, erros = [], zs = [], sLog = 0, sSig = 0, sAbs = 0, sQuad = 0, sErr = 0, sZ = 0, n1 = 0, n2 = 0;
  alvos.forEach(function (a) {
    if (!a.prev) return;
    var e = a.run.calc - a.prev.mu, z = e / a.prev.sigma;
    erros.push(e); zs.push(z);
    sAbs += Math.abs(e); sQuad += e * e; sErr += e; sZ += z;
    if (Math.abs(z) <= 1) n1++;
    if (Math.abs(z) <= 2) n2++;
    sLog += -0.5 * LN_2PI - Math.log(a.prev.sigma) - 0.5 * z * z;
    sSig += a.prev.sigma;
  });
  var k = erros.length;
  var m = { alvos: n, previstos: k, cobertura: n ? k / n : null, mae: null, rmse: null, vies: null, zMedia: null, zDp: null, fracZ1: null, fracZ2: null, logVer: null, sigmaMedio: null };
  if (!k) return m;
  var zm = sZ / k, sq = 0;
  zs.forEach(function (z) { sq += (z - zm) * (z - zm); });
  m.mae = sAbs / k; m.rmse = Math.sqrt(sQuad / k); m.vies = sErr / k;
  m.zMedia = zm; m.zDp = k > 1 ? Math.sqrt(sq / (k - 1)) : null;
  m.fracZ1 = n1 / k; m.fracZ2 = n2 / k; m.logVer = sLog / k; m.sigmaMedio = sSig / k;
  return m;
}
/** Somas por cão (conglomerado) para o bootstrap de T1: [n, Σ|e|, Σe²]. */
function conglomeradosTempo(alvos) {
  var porCao = {}, ordem = [];
  alvos.forEach(function (a) {
    if (!a.prev) return;
    var e = a.run.calc - a.prev.mu, c = porCao[a.cao.id];
    if (!c) { c = porCao[a.cao.id] = [0, 0, 0]; ordem.push(a.cao.id); }
    c[0]++; c[1] += Math.abs(e); c[2] += e * e;
  });
  return ordem.sort(cmpId).map(function (id) { return porCao[id]; });
}

// ---------- T2: métricas de duelos ----------
function credito(escolha, y) { return escolha === null ? 0.5 : escolha === y ? 1 : 0; }     // escolha: 1 = A na frente, 0 = B, null = indeciso
function menor(a, b) { return a === null || b === null || a === b ? null : a < b ? 1 : 0; }  // quem tem o MENOR valor é o escolhido
/** Números de um par já previsto. */
function contaPar(par) {
  var A = par.a.prev, B = par.b.prev;
  var dp = Math.sqrt(A.sigma * A.sigma + B.sigma * B.sigma);
  if (!(dp > 0) || !isFinite(dp)) dp = Math.hypot(A.sigma, B.sigma);     // sigmas minúsculos (ou enormes): o quadrado estoura; hypot não
  var d = (B.mu - A.mu) / dp;
  if (d !== d) d = 0;                                                    // 0/0 ou ∞/∞: sem preferência (p = 0.5), nunca NaN nas métricas
  var pA = phi(d), pB = phi(-d), y = par.y;
  var esc = pA > pB ? 1 : pA < pB ? 0 : null;
  var pm = par.spA !== null && par.spB !== null ? par.spB / (par.spA + par.spB) : 0.5;        // mercado (Luce): (1/spA) / (1/spA + 1/spB)
  return {
    y: y, pA: pA, pFav: Math.max(pA, pB), esc: esc, cred: credito(esc, y),
    quad: (pA - y) * (pA - y), log: -Math.log(Math.max(DEF.epsLog, y ? pA : pB)),
    e1: menor(par.a.ref1, par.b.ref1), e2: menor(par.a.ref2, par.b.ref2), e3: menor(par.spA, par.spB),
    quadM: (pm - y) * (pm - y), logM: -Math.log(Math.max(DEF.epsLog, y ? pm : 1 - pm))
  };
}
/** Bloco completo de T2 sobre uma lista de pares (só entram os que têm previsão para os dois cães). */
function metricasPares(pares, possiveis, opc) {
  var av = [], porCorrida = {}, ordem = [];
  pares.forEach(function (par) { if (par.a.prev && par.b.prev) av.push({ par: par, c: contaPar(par) }); });
  var n = av.length;
  var S = { cred: 0, indec: 0, quad: 0, log: 0, c1: 0, d1: 0, a1: 0, c2: 0, d2: 0, a2: 0, c3: 0, d3: 0, a3: 0, quadM: 0, logM: 0 };
  var faixas = DEF.faixas.map(function (f) { return { de: f[0], ate: f[1], n: 0, cred: 0, sp: 0 }; });
  var porCao = {}, idsCao = [], porDupla = {}, tipos = { ambosFichaCompleta: [0, 0, 0], misto: [0, 0, 0], ambosSoCard: [0, 0, 0] };     // [pares, acertos, Σ(p − y)²]
  av.forEach(function (x) {
    var c = x.c, k = x.par.corrida, v = porCorrida[k], i, ca = x.par.a.cao, cb = x.par.b.cao;
    if (!v) { v = porCorrida[k] = [0, 0, 0, 0, 0, 0, 0]; ordem.push(k); }
    [ca, cb].forEach(function (cao) { if (porCao[cao.id] === undefined) { porCao[cao.id] = 0; idsCao.push(cao.id); } porCao[cao.id]++; });
    var dupla = cmpId(ca.id, cb.id) < 0 ? ca.id + '-' + cb.id : cb.id + '-' + ca.id;
    porDupla[dupla] = (porDupla[dupla] || 0) + 1;
    var tp = tipos[ca.completo && cb.completo ? 'ambosFichaCompleta' : ca.completo || cb.completo ? 'misto' : 'ambosSoCard'];
    tp[0]++; tp[1] += c.cred; tp[2] += c.quad;
    var k1 = credito(c.e1, c.y), k2 = credito(c.e2, c.y), k3 = credito(c.e3, c.y);
    v[0]++; v[1] += c.cred; v[2] += c.quad; v[3] += c.log; v[4] += k1; v[5] += k2; v[6] += k3;
    S.cred += c.cred; S.quad += c.quad; S.log += c.log; if (c.esc === null) S.indec++;
    S.c1 += k1; if (c.e1 !== null) { S.d1++; S.a1 += k1; }
    S.c2 += k2; if (c.e2 !== null) { S.d2++; S.a2 += k2; }
    S.c3 += k3; if (c.e3 !== null) { S.d3++; S.a3 += k3; }
    S.quadM += c.quadM; S.logM += c.logM;
    for (i = 0; i < faixas.length; i++) {
      if (c.pFav >= faixas[i].de && (c.pFav < faixas[i].ate || i === faixas.length - 1)) { faixas[i].n++; faixas[i].cred += c.cred; faixas[i].sp += c.pFav; break; }
    }
  });
  var bloco = { corridas: ordem.length, pares: n, paresPossiveis: possiveis, cobertura: possiveis ? n / possiveis : null,
    caes: idsCao.length, maiorParticipacao: null, duplasDistintas: Object.keys(porDupla).length, maiorRepeticaoDeDupla: null,
    candidato: null, referencias: null, calibracao: null, porTipoDePar: null };
  if (!n) return bloco;
  ordem.sort(function (a, b) { return a - b; });
  idsCao.sort(cmpId);
  bloco.maiorParticipacao = Math.max.apply(null, idsCao.map(function (id) { return porCao[id]; })) / n;       // fração dos pares em que está o cão mais presente
  bloco.maiorRepeticaoDeDupla = Math.max.apply(null, Object.keys(porDupla).map(function (k) { return porDupla[k]; }));   // quantas vezes a mesma dupla de cães se enfrentou
  var ic = bootstrap(ordem.map(function (k) { return porCorrida[k]; }), function (s) {
    return [s[1] / s[0], s[2] / s[0], s[3] / s[0], s[4] / s[0], s[5] / s[0], s[6] / s[0], (s[1] - s[4]) / s[0], (s[1] - s[5]) / s[0], (s[1] - s[6]) / s[0], s[1] / s[0] - 0.5];
  }, 10, opc.reamostras, opc.semente);
  var ac = S.cred / n;
  function ref(rotulo, c, d, a, icA, icD) {
    return { rotulo: rotulo, acerto: c / n, decididos: d, acertoDecididos: d ? a / d : null, icAcerto90: icA, difAcerto: ac - c / n, icDif90: icD };
  }
  var ix = indicesDeCaes(av.map(function (x) { return x.par; }));
  var icCao = bootstrapPorCao(ix.ia, ix.ib, ix.D, [av.map(function (x) { return x.c.cred; }), av.map(function (x) { return x.c.quad; })], opc.reamostras, opc.semente + 50);
  bloco.candidato = { acerto: ac, indecisos: S.indec, brier: S.quad / n, logLoss: S.log / n, icAcerto90: ic[0], icBrier90: ic[1], icLogLoss90: ic[2],
    icAcertoPorCao90: icCao[0], icBrierPorCao90: icCao[1] };
  bloco.referencias = {
    r1: ref('menor calc das últimas ' + DEF.janelaRef + ' comparáveis', S.c1, S.d1, S.a1, ic[3], ic[6]),
    r2: ref('calc da última comparável', S.c2, S.d2, S.a2, ic[4], ic[7]),
    r3: ref('mercado: menor SP na corrida', S.c3, S.d3, S.a3, ic[5], ic[8]),
    r4: { rotulo: 'moeda (50%)', acerto: 0.5, decididos: 0, acertoDecididos: null, icAcerto90: null, difAcerto: ac - 0.5, icDif90: ic[9], brier: 0.25, logLoss: Math.LN2 }
  };
  bloco.referencias.r3.brier = S.quadM / n;           // probabilidade aproximada pelo SP (Luce); só para dar escala ao Brier
  bloco.referencias.r3.logLoss = S.logM / n;
  bloco.calibracao = faixas.map(function (f) { return { de: f.de, ate: f.ate, n: f.n, acerto: f.n ? f.cred / f.n : null, pMedio: f.n ? f.sp / f.n : null }; });
  bloco.porTipoDePar = {};
  Object.keys(tipos).forEach(function (k) { var t = tipos[k]; bloco.porTipoDePar[k] = { pares: t[0], acerto: t[0] ? t[1] / t[0] : null, brier: t[0] ? t[2] / t[0] : null }; });
  return bloco;
}
/** IC90 alternativo reamostrando CÃES em vez de corridas: cada par pesa w[cão A] × w[cão B].
    `ia`/`ib` = índice (0..D-1) dos dois cães de cada par; `vetores` = valores por par; devolve [p5, p95] da média ponderada de cada vetor.
    Mais largo que o IC por corridas quando poucos cães (ou a mesma dupla, repetida) concentram os pares. */
function bootstrapPorCao(ia, ib, D, vetores, reamostras, semente) {
  var n = ia.length, K = vetores.length, rnd = aleatorio(semente), reps = [], w = new Array(D), somas = new Array(K), b, k, j, tent, sw, peso;
  for (j = 0; j < K; j++) reps.push([]);
  for (b = 0; b < reamostras && n && D; b++) {
    for (tent = 0; tent < 50; tent++) {                       // sorteio que não deixa nenhum par inteiro é refeito
      for (k = 0; k < D; k++) w[k] = 0;
      for (k = 0; k < D; k++) w[Math.floor(rnd() * D)]++;
      sw = 0;
      for (j = 0; j < K; j++) somas[j] = 0;
      for (k = 0; k < n; k++) {
        peso = w[ia[k]] * w[ib[k]];
        if (!peso) continue;
        sw += peso;
        for (j = 0; j < K; j++) somas[j] += peso * vetores[j][k];
      }
      if (sw > 0) { for (j = 0; j < K; j++) reps[j].push(somas[j] / sw); break; }
    }
  }
  return reps.map(function (v) {
    if (!v.length) return null;
    v.sort(function (x, y) { return x - y; });
    return [quantil(v, 0.05), quantil(v, 0.95)];
  });
}
/** Índices dos cães de uma lista de pares { a: {cao}, b: {cao} } para o bootstrapPorCao. */
function indicesDeCaes(pares) {
  var pos = {}, D = 0, ia = [], ib = [];
  pares.forEach(function (par) {
    [par.a.cao.id, par.b.cao.id].forEach(function (id) { if (pos[id] === undefined) pos[id] = D++; });
    ia.push(pos[par.a.cao.id]); ib.push(pos[par.b.cao.id]);
  });
  return { ia: ia, ib: ib, D: D };
}

// ---------- resumo da amostra (independe do candidato) ----------
function faixaContagem(n) { return n <= 4 ? String(n) : n <= 9 ? '5-9' : n <= 19 ? '10-19' : '20+'; }
var FAIXAS_CONT = ['0', '1', '2', '3', '4', '5-9', '10-19', '20+'];
function resumoAmostra(dados, opc) {
  var plano = planejar(dados, opc || {});
  var runs = 0, porEstado = {}, trials = 0, minData = null, maxData = null, completos = 0;
  dados.ids.forEach(function (id) {
    var c = dados.caes[id];
    if (c.completo) completos++;
    c.runs.forEach(function (r) {
      runs++; porEstado[r.estado] = (porEstado[r.estado] || 0) + 1; if (r.trial) trials++;
      if (minData === null || r.data < minData) minData = r.data;
      if (maxData === null || r.data > maxData) maxData = r.data;
    });
  });
  function zeros() { var o = {}; FAIXAS_CONT.forEach(function (f) { o[f] = 0; }); return o; }
  var t1 = { alvos: plano.alvos.length, deFichaCompleta: 0, deSoCard: 0, noNucleo: 0, caesComAlvo: 0, porDistancia: {}, pistaPrincipal: null, fracaoDos4CaesComMaisAlvos: null };
  var caesAlvo = {}, pistasAlvo = {}, nomePista = {};
  DEF.classes.forEach(function (c) { t1.porDistancia[c[0]] = 0; });
  plano.alvos.forEach(function (a) {
    if (a.cao.completo) t1.deFichaCompleta++; else t1.deSoCard++;
    if (a.nucleo) t1.noNucleo++;
    if (a.classe) t1.porDistancia[a.classe]++;
    caesAlvo[a.cao.id] = (caesAlvo[a.cao.id] || 0) + 1;
    pistasAlvo[a.run.pistaId] = (pistasAlvo[a.run.pistaId] || 0) + 1; nomePista[a.run.pistaId] = a.run.pista;
  });
  t1.caesComAlvo = Object.keys(caesAlvo).length;
  if (plano.alvos.length) {                           // concentração: quanto da amostra vem de uma pista e de poucos cães
    var pid = Object.keys(pistasAlvo).sort(function (x, y) { return pistasAlvo[y] - pistasAlvo[x] || cmpId(x, y); })[0];
    var maiores = Object.keys(caesAlvo).map(function (id) { return caesAlvo[id]; }).sort(function (x, y) { return y - x; }).slice(0, 4), soma4 = 0;
    maiores.forEach(function (x) { soma4 += x; });
    t1.pistaPrincipal = { pistaId: pid, pista: nomePista[pid] || null, alvos: pistasAlvo[pid], fracao: pistasAlvo[pid] / plano.alvos.length };
    t1.fracaoDos4CaesComMaisAlvos = soma4 / plano.alvos.length;
  }
  var tamanhos = {}, porPista = {}, dist = { todos: zeros(), fichaCompleta: zeros(), soCard: zeros() }, distAnt = zeros(), distAmplo = zeros(), caesEnc = {};
  dados.encontros.forEach(function (e) {
    var t = (e.participantes || []).length, k = e.pistaId + ':' + e.dist + 'm';
    tamanhos[t] = (tamanhos[t] || 0) + 1; porPista[k] = (porPista[k] || 0) + 1;
  });
  plano.participantes.forEach(function (p) {
    var f = faixaContagem(p.nComp);
    dist.todos[f]++; dist[p.cao.completo ? 'fichaCompleta' : 'soCard'][f]++;
    distAnt[faixaContagem(p.hist.length)]++;
    distAmplo[faixaContagem(p.nCompComTrials)]++;
    caesEnc[p.cao.id] = true;
  });
  var minimos = [1, 2, 3, 5], paresPorMin = {}, tipoPar = { ambosFichaCompleta: 0, misto: 0, ambosSoCard: 0 };
  minimos.forEach(function (m) { paresPorMin['>=' + m] = 0; });
  plano.pares.forEach(function (par) {
    var mn = Math.min(par.a.nComp, par.b.nComp), ca = par.a.cao.completo, cb = par.b.cao.completo;
    minimos.forEach(function (m) { if (mn >= m) paresPorMin['>=' + m]++; });
    tipoPar[ca && cb ? 'ambosFichaCompleta' : ca || cb ? 'misto' : 'ambosSoCard']++;
  });
  return {
    caes: dados.ids.length, caesFichaCompleta: completos, caesSoCard: dados.ids.length - completos,
    runs: runs, runsPorEstado: porEstado, trials: trials, periodo: [minData, maxData],
    historicoLimitadoA: plano.historico || null, trialsDoMesmoDiaExcluidos: plano.excluidosMesmoDia,
    t1: t1,
    encontros: {
      corridas: dados.encontros.length, corridasComPar: plano.corridasComPar, participantes: plano.participantes.length, caesDistintos: Object.keys(caesEnc).length,
      tamanhos: tamanhos, porPistaDist: porPista,
      paresPossiveis: plano.pares.length, paresPulados: plano.pulados, paresPorTipoDeCao: tipoPar,
      paresComAmbosComparaveis: paresPorMin,
      comparaveisAnterioresPorParticipante: dist,
      comparaveisContandoTrialsPorParticipante: distAmplo,
      runsAnterioresPorParticipante: distAnt
    }
  };
}

// ---------- avaliação completa ----------
function opcoesPadrao(opc) {
  opc = opc || {};
  return { dobras: opc.dobras > 1 ? Math.floor(opc.dobras) : 0, historico: opc.historico > 0 ? Math.floor(opc.historico) : 0,
    reamostras: opc.reamostras > 0 ? Math.floor(opc.reamostras) : DEF.reamostras, semente: typeof opc.semente === 'number' && isFinite(opc.semente) ? opc.semente >>> 0 : DEF.semente,
    arquivo: opc.arquivo || null, comparar: opc.comparar || null, arquivoComparar: opc.arquivoComparar || null };
}
function nomeDe(candidato, arquivo) { return candidato && typeof candidato.nome === 'string' && candidato.nome ? candidato.nome : (arquivo ? path.basename(arquivo) : 'sem nome'); }

var FAIXAS_COMP = [['0-1', 0, 1], ['2', 2, 2], ['3-4', 3, 4], ['5+', 5, Infinity]];     // nº de comparáveis anteriores do alvo
function blocoT1(alvos, opc) {
  var t1 = { todos: metricasTempo(alvos), nucleo: metricasTempo(alvos.filter(function (a) { return a.nucleo; })),
    foraDoNucleo: metricasTempo(alvos.filter(function (a) { return !a.nucleo; })), porComparaveis: [], porDistancia: {}, porFicha: null,
    icMae90: null, icRmse90: null, caesComPrevisao: 0, maeMedioPorCao: null };
  FAIXAS_COMP.forEach(function (fx) {                 // lista (e não objeto) para manter a ordem das faixas no JSON
    var m = metricasTempo(alvos.filter(function (a) { return a.nComp >= fx[1] && a.nComp <= fx[2]; })), linha = { comparaveis: fx[0] };
    Object.keys(m).forEach(function (k) { linha[k] = m[k]; });
    t1.porComparaveis.push(linha);
  });
  DEF.classes.forEach(function (c) { t1.porDistancia[c[0]] = metricasTempo(alvos.filter(function (a) { return a.classe === c[0]; })); });
  t1.porFicha = { completa: metricasTempo(alvos.filter(function (a) { return a.cao.completo; })), soCard: metricasTempo(alvos.filter(function (a) { return !a.cao.completo; })) };
  var cong = conglomeradosTempo(alvos), somaMae = 0;
  var ic = bootstrap(cong, function (s) { return [s[1] / s[0], Math.sqrt(s[2] / s[0])]; }, 2, opc.reamostras, opc.semente + 1);
  t1.icMae90 = ic[0]; t1.icRmse90 = ic[1];
  cong.forEach(function (c) { somaMae += c[1] / c[0]; });
  t1.caesComPrevisao = cong.length;
  t1.maeMedioPorCao = cong.length ? somaMae / cong.length : null;      // cada cão pesa igual (tira o peso dos poucos cães com centenas de alvos)
  return t1;
}
function blocoT2(plano, opc) {
  var nucleo = plano.pares.filter(function (p) { return p.nucleo; });
  return { corridasComPar: plano.corridasComPar, paresPossiveis: plano.pares.length, paresPulados: plano.pulados,
    todos: metricasPares(plano.pares, plano.pares.length, { reamostras: opc.reamostras, semente: opc.semente + 2 }),
    nucleo: metricasPares(nucleo, nucleo.length, { reamostras: opc.reamostras, semente: opc.semente + 2 }) };   // mesma semente: mesmos pares => mesmos números
}
function resumoDispersao(valores) {
  var v = valores.filter(function (x) { return typeof x === 'number'; });
  if (!v.length) return null;
  var s = 0, q = 0, mn = v[0], mx = v[0];
  v.forEach(function (x) { s += x; if (x < mn) mn = x; if (x > mx) mx = x; });
  var m = s / v.length;
  v.forEach(function (x) { q += (x - m) * (x - m); });
  return { grupos: v.length, min: mn, max: mx, media: m, dp: v.length > 1 ? Math.sqrt(q / (v.length - 1)) : null };
}
function blocoDobras(dados, plano, opc) {
  var K = opc.dobras, grupos = [], g;
  var grupoDe = {};
  dados.ids.forEach(function (id) { grupoDe[id] = grupoDoCao(id, K); });
  for (g = 0; g < K; g++) {
    var caes = dados.ids.filter(function (id) { return grupoDe[id] === g; });
    var alvos = plano.alvos.filter(function (a) { return grupoDe[a.cao.id] === g; });
    var pares = plano.pares.filter(function (p) { return grupoDe[p.a.cao.id] === g || grupoDe[p.b.cao.id] === g; });
    var mt = metricasTempo(alvos), mp = metricasPares(pares, pares.length, { reamostras: 1, semente: opc.semente + 100 + g });
    grupos.push({ grupo: g, caes: caes.length, caesFichaCompleta: caes.filter(function (id) { return dados.caes[id].completo; }).length,
      t1: mt,
      t2: { paresPossiveis: pares.length, pares: mp.pares, corridas: mp.corridas, acerto: mp.candidato ? mp.candidato.acerto : null,
        brier: mp.candidato ? mp.candidato.brier : null, logLoss: mp.candidato ? mp.candidato.logLoss : null,
        acertoR1: mp.referencias ? mp.referencias.r1.acerto : null, acertoR3: mp.referencias ? mp.referencias.r3.acerto : null } });
  }
  return { k: K, nota: 'T2 por grupo = pares em que ao menos um dos cães é do grupo (um par entre grupos diferentes conta nos dois)',
    grupos: grupos,
    dispersao: { mae: resumoDispersao(grupos.map(function (x) { return x.t1.mae; })), rmse: resumoDispersao(grupos.map(function (x) { return x.t1.rmse; })),
      vies: resumoDispersao(grupos.map(function (x) { return x.t1.vies; })), zDp: resumoDispersao(grupos.map(function (x) { return x.t1.zDp; })),
      acerto: resumoDispersao(grupos.map(function (x) { return x.t2.acerto; })), brier: resumoDispersao(grupos.map(function (x) { return x.t2.brier; })) } };
}

/** Comparação pareada de dois candidatos nos alvos e pares em que OS DOIS preveem (diferença = A − B). */
function blocoComparacao(planoA, planoB, nomeB, opc) {
  var prevB = {};
  planoB.pedidos.forEach(function (p) { prevB[p.k] = p.prev; });
  // T1
  var comuns = planoA.alvos.filter(function (a) { return a.prev && prevB[a.k]; });
  var espelho = comuns.map(function (a) { return { run: a.run, cao: a.cao, prev: prevB[a.k] }; });
  var mA = metricasTempo(comuns), mB = metricasTempo(espelho), porCao = {}, ordem = [];
  comuns.forEach(function (a) {
    var b = prevB[a.k], eA = a.run.calc - a.prev.mu, eB = a.run.calc - b.mu, zA = eA / a.prev.sigma, zB = eB / b.sigma, c = porCao[a.cao.id];
    if (!c) { c = porCao[a.cao.id] = [0, 0, 0, 0, 0]; ordem.push(a.cao.id); }
    c[0]++; c[1] += Math.abs(eA); c[2] += Math.abs(eB);
    c[3] += -0.5 * LN_2PI - Math.log(a.prev.sigma) - 0.5 * zA * zA; c[4] += -0.5 * LN_2PI - Math.log(b.sigma) - 0.5 * zB * zB;
  });
  var ic1 = bootstrap(ordem.sort(cmpId).map(function (id) { return porCao[id]; }), function (s) { return [(s[1] - s[2]) / s[0], (s[3] - s[4]) / s[0]]; }, 2, opc.reamostras, opc.semente + 4);
  var t1 = { alvosEmComum: comuns.length, caes: ordem.length, a: mA, b: mB,
    difMae: comuns.length ? mA.mae - mB.mae : null, icDifMae90: ic1[0], difLogVer: comuns.length ? mA.logVer - mB.logVer : null, icDifLogVer90: ic1[1] };
  // T2
  var porCorrida = {}, ordemC = [], n = 0, S = [0, 0, 0, 0, 0, 0], iguais = 0, comunsT2 = [], dCred = [], dQuad = [], dLog = [];
  planoA.pares.forEach(function (par) {
    var bA = prevB[par.a.k], bB = prevB[par.b.k];
    if (!par.a.prev || !par.b.prev || !bA || !bB) return;
    var cA = contaPar(par), cB = contaPar({ a: { prev: bA, ref1: null, ref2: null }, b: { prev: bB, ref1: null, ref2: null }, y: par.y, spA: par.spA, spB: par.spB });
    var v = porCorrida[par.corrida];
    if (!v) { v = porCorrida[par.corrida] = [0, 0, 0, 0, 0, 0, 0]; ordemC.push(par.corrida); }
    v[0]++; v[1] += cA.cred; v[2] += cB.cred; v[3] += cA.quad; v[4] += cB.quad; v[5] += cA.log; v[6] += cB.log;
    S[0] += cA.cred; S[1] += cB.cred; S[2] += cA.quad; S[3] += cB.quad; S[4] += cA.log; S[5] += cB.log;
    if (cA.esc === cB.esc) iguais++;
    comunsT2.push(par); dCred.push(cA.cred - cB.cred); dQuad.push(cA.quad - cB.quad); dLog.push(cA.log - cB.log);
    n++;
  });
  var ixc = indicesDeCaes(comunsT2), icCao = bootstrapPorCao(ixc.ia, ixc.ib, ixc.D, [dCred, dQuad, dLog], opc.reamostras, opc.semente + 6);
  var ic2 = bootstrap(ordemC.sort(function (x, y) { return x - y; }).map(function (k) { return porCorrida[k]; }), function (s) {
    return [(s[1] - s[2]) / s[0], (s[3] - s[4]) / s[0], (s[5] - s[6]) / s[0]];
  }, 3, opc.reamostras, opc.semente + 5);
  var t2 = { paresEmComum: n, corridas: ordemC.length, mesmoFavorito: n ? iguais / n : null,
    a: n ? { acerto: S[0] / n, brier: S[2] / n, logLoss: S[4] / n } : null, b: n ? { acerto: S[1] / n, brier: S[3] / n, logLoss: S[5] / n } : null,
    difAcerto: n ? (S[0] - S[1]) / n : null, icDifAcerto90: ic2[0], difBrier: n ? (S[2] - S[3]) / n : null, icDifBrier90: ic2[1],
    difLogLoss: n ? (S[4] - S[5]) / n : null, icDifLogLoss90: ic2[2],
    icDifAcertoPorCao90: icCao[0], icDifBrierPorCao90: icCao[1], icDifLogLossPorCao90: icCao[2] };
  return { outro: nomeB, nota: 'diferenças = candidato − outro, só onde os dois preveem; IC90 por bootstrap pareado (T1 reamostra cães; T2 reamostra corridas e, à parte, cães)', t1: t1, t2: t2 };
}

/** Avalia um candidato. `dados` = saída de carregarDados/prepararDados. Devolve um objeto só com dados (serializável). */
function avaliar(candidato, dados, opcoes) {
  if (!candidato || typeof candidato.prever !== 'function') throw new Error('candidato inválido: precisa exportar { nome, prever(entrada) }');
  if (!dados || !Array.isArray(dados.ids) || !Object.isFrozen(dados)) dados = prepararDados(dados);      // aceita também o JSON cru de dados.json
  var opc = opcoesPadrao(opcoes);
  var plano = planejar(dados, opc);
  var chamadas = prever(candidato, plano);
  var res = {
    bancada: { versao: DEF.versao, semente: opc.semente, reamostras: opc.reamostras, epsLogLoss: DEF.epsLog, historicoLimitadoA: opc.historico || null,
      comparavel: 'mesma pista, distância ±' + DEF.tolDist + ' m, estado correu, não trial, com calc',
      alvoT1: 'run correu, não trial, com calc e >= ' + DEF.minAnteriores + ' runs anteriores do cão',
      nucleo: 'cão com >= ' + DEF.nucleoMin + ' comparáveis anteriores (T2: os dois cães do par)',
      indeciso: 'p = 0.5 (ou referência sem dado/empatada) vale meio acerto' },
    candidato: { nome: nomeDe(candidato, opc.arquivo), arquivo: opc.arquivo ? path.basename(opc.arquivo) : null },
    amostra: resumoAmostra(dados, opc),
    chamadas: chamadas,
    t1: blocoT1(plano.alvos, opc),
    t2: blocoT2(plano, opc),
    dobras: opc.dobras ? blocoDobras(dados, plano, opc) : null,
    comparacao: null
  };
  if (opc.comparar) {
    if (typeof opc.comparar.prever !== 'function') throw new Error('candidato de comparação inválido');
    var planoB, chamadasB;
    if (opc.comparar === candidato) { planoB = plano; chamadasB = chamadas; }      // o mesmo objeto não é chamado de novo: com memória, a 2ª passada já teria visto o futuro
    else { planoB = planejar(dados, opc); chamadasB = prever(opc.comparar, planoB); }
    res.comparacao = blocoComparacao(plano, planoB, nomeDe(opc.comparar, opc.arquivoComparar), opc);
    res.comparacao.chamadasDoOutro = chamadasB;
    res.comparacao.outroT1 = metricasTempo(planoB.alvos);
  }
  return res;
}

// ---------- saída em texto ----------
function arred(x, casas) { var s = x.toFixed(casas); return Number(s) === 0 ? (0).toFixed(casas) : s; }
function f(x, casas) { return typeof x === 'number' && isFinite(x) ? arred(x, casas === undefined ? 3 : casas) : '–'; }
function fs_(x, casas) { return typeof x === 'number' && isFinite(x) ? (Number(arred(x, casas === undefined ? 3 : casas)) > 0 ? '+' : '') + arred(x, casas === undefined ? 3 : casas) : '–'; }
function pc(x, casas) { return typeof x === 'number' && isFinite(x) ? arred(100 * x, casas === undefined ? 1 : casas) + '%' : '–'; }
function pp(x) { return typeof x === 'number' && isFinite(x) ? (Number(arred(100 * x, 1)) > 0 ? '+' : '') + arred(100 * x, 1) + ' pp' : '–'; }
function icPc(ic) { return ic && typeof ic[0] === 'number' ? '[' + arred(100 * ic[0], 1) + '; ' + arred(100 * ic[1], 1) + ']' : '–'; }
function icPp(ic) { return ic && typeof ic[0] === 'number' ? '[' + (Number(arred(100 * ic[0], 1)) > 0 ? '+' : '') + arred(100 * ic[0], 1) + '; ' + (Number(arred(100 * ic[1], 1)) > 0 ? '+' : '') + arred(100 * ic[1], 1) + '] pp' : '–'; }
function icN(ic, casas) { return ic && typeof ic[0] === 'number' ? '[' + arred(ic[0], casas === undefined ? 3 : casas) + '; ' + arred(ic[1], casas === undefined ? 3 : casas) + ']' : '–'; }
function icS(ic, casas) { return ic && typeof ic[0] === 'number' ? '[' + fs_(ic[0], casas) + '; ' + fs_(ic[1], casas) + ']' : '–'; }
/** Tabela de largura fixa. `alinh`: uma letra por coluna ('e' esquerda, 'd' direita). */
function tabela(linhas, alinh) {
  var larg = [];
  linhas.forEach(function (l) { l.forEach(function (c, i) { larg[i] = Math.max(larg[i] || 0, String(c).length); }); });
  return linhas.map(function (l) {
    return l.map(function (c, i) {
      var s = String(c), esp = new Array(larg[i] - s.length + 1).join(' ');
      return alinh.charAt(i) === 'e' ? s + esp : esp + s;
    }).join('  ').replace(/\s+$/, '');
  }).join('\n');
}
function emLinha(obj, ordem) { return (ordem || Object.keys(obj)).map(function (k) { return k + ': ' + obj[k]; }).join(' | '); }

function textoAmostra(a) {
  var e = a.encontros, L = [];
  L.push('AMOSTRA' + (a.historicoLimitadoA ? ' (histórico limitado às ' + a.historicoLimitadoA + ' runs mais recentes)' : ''));
  L.push('  cães ' + a.caes + ' (ficha completa ' + a.caesFichaCompleta + ', só card ' + a.caesSoCard + ') | runs ' + a.runs + ' (trials ' + a.trials + ') | ' + a.periodo[0] + ' a ' + a.periodo[1]);
  L.push('  T1: ' + a.t1.alvos + ' alvos em ' + a.t1.caesComAlvo + ' cães (ficha completa ' + a.t1.deFichaCompleta + ', só card ' + a.t1.deSoCard + ') | no núcleo (>= ' + DEF.nucleoMin + ' comparáveis) ' + a.t1.noNucleo +
    ' | ' + emLinha(a.t1.porDistancia));
  if (a.t1.pistaPrincipal) L.push('      concentração: ' + pc(a.t1.pistaPrincipal.fracao, 0) + ' dos alvos na pista ' + (a.t1.pistaPrincipal.pista || a.t1.pistaPrincipal.pistaId) +
    '; os 4 cães com mais alvos somam ' + pc(a.t1.fracaoDos4CaesComMaisAlvos, 0));
  L.push('  T2: ' + e.corridas + ' encontros (corridas oficiais com 2+ cães do conjunto), ' + e.participantes + ' participações de ' + e.caesDistintos + ' cães, ' + e.paresPossiveis + ' pares com resultado' +
    ' (pulados: empate ' + e.paresPulados.empate + ', sem posição ' + e.paresPulados.semPosicao + ')' +
    (e.paresPulados.semRun ? ' | ATENÇÃO: ' + e.paresPulados.semRun + ' participante(s) listado(s) sem run no conjunto (ficaram fora dos pares)' : ''));
  L.push('      cães por encontro — ' + emLinha(e.tamanhos) + ' | pares por tipo — ambos ficha completa ' + e.paresPorTipoDeCao.ambosFichaCompleta + ', misto ' + e.paresPorTipoDeCao.misto + ', ambos só card ' + e.paresPorTipoDeCao.ambosSoCard);
  L.push('      pares em que os DOIS cães tinham comparáveis anteriores — ' + emLinha(e.paresComAmbosComparaveis));
  L.push('      corridas anteriores comparáveis por participante (mesma pista, distância ±' + DEF.tolDist + ' m, correu, não trial, com calc):');
  var cab = ['', ''].concat(FAIXAS_CONT), d = e.comparaveisAnterioresPorParticipante;
  function lin(rot, o) { return ['', rot].concat(FAIXAS_CONT.map(function (k) { return o[k]; })); }
  L.push(tabela([cab, lin('todos', d.todos), lin('ficha completa', d.fichaCompleta), lin('só card', d.soCard),
    lin('(contando também trials com tempo)', e.comparaveisContandoTrialsPorParticipante), lin('(runs anteriores de qualquer tipo)', e.runsAnterioresPorParticipante)], 'eedddddddd').replace(/^/gm, '    '));
  if (a.trialsDoMesmoDiaExcluidos) L.push('  trials do mesmo dia da corrida-alvo deixados de fora do histórico: ' + a.trialsDoMesmoDiaExcluidos);
  return L.join('\n');
}

function linhaT1(rotulo, m) {
  return [rotulo, m.alvos, m.previstos, pc(m.cobertura), f(m.mae), f(m.rmse), fs_(m.vies), fs_(m.zMedia, 2), f(m.zDp, 2), pc(m.fracZ1), pc(m.fracZ2), f(m.logVer), f(m.sigmaMedio)];
}
function textoT2(titulo, b) {
  var L = [titulo + ' — ' + b.pares + ' pares avaliados de ' + b.paresPossiveis + ' possíveis (' + pc(b.cobertura) + '), em ' + b.corridas + ' corridas'];
  if (!b.pares) { L.push('  (nenhum par com previsão para os dois cães)'); return L.join('\n'); }
  var c = b.candidato, r = b.referencias, dec = b.pares - c.indecisos;
  var linhas = [['', 'pares', 'decide', 'acerto', 'IC90 acerto', 'acerto no que decide', 'Brier', 'log-loss', 'candidato − ref.', 'IC90 da diferença']];
  linhas.push(['candidato', b.pares, dec, pc(c.acerto), icPc(c.icAcerto90), pc(dec ? (c.acerto * b.pares - 0.5 * c.indecisos) / dec : null), f(c.brier, 4), f(c.logLoss, 4), '', '']);
  ['r1', 'r2', 'r3', 'r4'].forEach(function (k) {
    var x = r[k];
    linhas.push([k + ' ' + ROTULO_CURTO[k], b.pares, k === 'r4' ? '–' : x.decididos, pc(x.acerto), icPc(x.icAcerto90), pc(x.acertoDecididos), f(x.brier, 4), f(x.logLoss, 4), pp(x.difAcerto), icPp(x.icDif90)]);
  });
  L.push(tabela(linhas, 'eddddddddd').replace(/^/gm, '  '));
  L.push('  IC90 do candidato — Brier ' + icN(c.icBrier90, 4) + ' | log-loss ' + icN(c.icLogLoss90, 4) +
    ' || reamostrando CÃES em vez de corridas: acerto ' + icPc(c.icAcertoPorCao90) + ', Brier ' + icN(c.icBrierPorCao90, 4));
  var tp = b.porTipoDePar;
  L.push('  ' + b.caes + ' cães e ' + b.duplasDistintas + ' duplas distintas nestes pares (o cão mais presente está em ' + pc(b.maiorParticipacao, 0) + ' deles; a dupla mais repetida, ' + b.maiorRepeticaoDeDupla + ' vezes)');
  L.push('  por tipo de par — ' +
    [['ambosFichaCompleta', 'os dois com ficha completa'], ['misto', 'misto'], ['ambosSoCard', 'os dois só card']].map(function (t) {
      return t[1] + ': ' + tp[t[0]].pares + ' pares, acerto ' + pc(tp[t[0]].acerto, 0);
    }).join(' | '));
  var cal = [['confiança no favorito', 'pares', 'acerto real', 'p médio']];
  b.calibracao.forEach(function (x) { cal.push([arred(x.de, 2) + '–' + arred(x.ate, 2), x.n, pc(x.acerto), f(x.pMedio, 3)]); });
  L.push('  calibração do candidato (bem calibrado: acerto real ≈ p médio):');
  L.push(tabela(cal, 'eddd').replace(/^/gm, '    '));
  return L.join('\n');
}
var ROTULO_CURTO = { r1: 'melhor das 5 últimas', r2: 'última comparável', r3: 'mercado (menor SP)', r4: 'moeda' };
function formatar(res) {
  var L = [], t1 = res.t1, ch = res.chamadas;
  L.push('BANCADA DE TEMPO — candidato: ' + res.candidato.nome + (res.candidato.arquivo ? ' (' + res.candidato.arquivo + ')' : ''));
  L.push(textoAmostra(res.amostra));
  L.push('  chamadas ao candidato: ' + ch.chamadas + ' (ordem cronológica) | previsões ' + ch.previsoes + ' | null ' + ch.nulos + ' | saídas inválidas ' + ch.invalidas + ' | exceções ' + ch.erros);
  ch.exemplosDeErro.forEach(function (e) { L.push('    ! ' + e); });
  L.push('');
  L.push('T1 — TEMPO (alvo: ' + res.bancada.alvoT1 + '; erro = real − mu, em segundos)');
  var linhas = [['grupo', 'alvos', 'prev.', 'cobert.', 'MAE', 'RMSE', 'viés', 'z méd', 'z dp', '|z|<=1', '|z|<=2', 'logver', 'σ médio']];
  linhas.push(linhaT1('todos os alvos', t1.todos));
  linhas.push(linhaT1('núcleo (>= ' + DEF.nucleoMin + ' comparáveis anteriores)', t1.nucleo));
  t1.porComparaveis.forEach(function (m) { linhas.push(linhaT1('com ' + m.comparaveis.replace('-', ' a ') + ' comparáveis anteriores', m)); });
  DEF.classes.forEach(function (c) { linhas.push(linhaT1('distância ' + rotuloClasse(c), t1.porDistancia[c[0]])); });
  linhas.push(linhaT1('cães com ficha completa', t1.porFicha.completa));
  linhas.push(linhaT1('cães só com card', t1.porFicha.soCard));
  linhas.push(['ideal', '', '', '100.0%', '0', '0', '0', '0', '1', '68.3%', '95.4%', 'maior', '']);
  L.push(tabela(linhas, 'edddddddddddd').replace(/^/gm, '  '));
  L.push('  IC90 (bootstrap reamostrando cães) em todos os alvos previstos — MAE ' + icN(t1.icMae90) + ' | RMSE ' + icN(t1.icRmse90) +
    ' | MAE com cada cão pesando igual (' + t1.caesComPrevisao + ' cães): ' + f(t1.maeMedioPorCao));
  L.push('');
  L.push('T2 — DUELOS (p = P(A chega à frente de B); ' + res.bancada.indeciso + '; IC90 por bootstrap de CORRIDAS, semente ' + res.bancada.semente + ')');
  L.push(textoT2('todos os pares do candidato', res.t2.todos));
  var tituloNucleo = 'núcleo (os dois cães com >= ' + DEF.nucleoMin + ' comparáveis; é o recorte para comparar candidatos entre si)';
  if (res.t2.todos.pares && res.t2.todos.pares === res.t2.nucleo.pares) {
    L.push(tituloNucleo + ' — ' + res.t2.nucleo.pares + ' de ' + res.t2.nucleo.paresPossiveis + ' possíveis (' + pc(res.t2.nucleo.cobertura) + '): são os mesmos pares acima, mesmos números.');
  } else L.push(textoT2(tituloNucleo, res.t2.nucleo));
  L.push('  r1/r2/r3 escolhem o cão de MENOR valor (calc ou SP). Brier/log-loss de r3 usam p = (1/spA)/(1/spA + 1/spB), só para dar escala.');
  if (res.dobras) {
    var d = res.dobras, dl = [['grupo', 'cães', 'compl.', 'T1 alvos', 'cobert.', 'MAE', 'RMSE', 'viés', 'z dp', 'T2 pares', 'acerto', 'Brier', 'acerto r1', 'acerto r3']];
    d.grupos.forEach(function (g) {
      dl.push([g.grupo, g.caes, g.caesFichaCompleta, g.t1.alvos, pc(g.t1.cobertura), f(g.t1.mae), f(g.t1.rmse), fs_(g.t1.vies), f(g.t1.zDp, 2), g.t2.pares, pc(g.t2.acerto), f(g.t2.brier, 4), pc(g.t2.acertoR1), pc(g.t2.acertoR3)]);
    });
    L.push('');
    L.push('DOBRAS — ' + d.k + ' grupos estáveis de cães (hash do dogId)');
    L.push(tabela(dl, 'dddddddddddddd').replace(/^/gm, '  '));
    var di = d.dispersao;
    L.push('  entre grupos — MAE ' + (di.mae ? f(di.mae.min) + ' a ' + f(di.mae.max) + ' (dp ' + f(di.mae.dp) + ')' : '–') +
      ' | viés ' + (di.vies ? fs_(di.vies.min) + ' a ' + fs_(di.vies.max) : '–') +
      ' | acerto ' + (di.acerto ? pc(di.acerto.min) + ' a ' + pc(di.acerto.max) + ' (dp ' + (di.acerto.dp === null ? '–' : arred(100 * di.acerto.dp, 1) + ' pp') + ')' : '–') +
      ' | Brier ' + (di.brier ? f(di.brier.min, 4) + ' a ' + f(di.brier.max, 4) : '–'));
    L.push('  ' + d.nota + '.');
  }
  if (res.comparacao) {
    var c = res.comparacao, a1 = c.t1, a2 = c.t2;
    L.push('');
    L.push('COMPARAÇÃO PAREADA — ' + res.candidato.nome + ' (A) × ' + c.outro + ' (B), só onde os dois preveem');
    var cl = [['T1: ' + a1.alvosEmComum + ' alvos, ' + a1.caes + ' cães', 'MAE', 'RMSE', 'viés', 'z dp', 'logver'],
      ['A ' + res.candidato.nome, f(a1.a.mae), f(a1.a.rmse), fs_(a1.a.vies), f(a1.a.zDp, 2), f(a1.a.logVer)],
      ['B ' + c.outro, f(a1.b.mae), f(a1.b.rmse), fs_(a1.b.vies), f(a1.b.zDp, 2), f(a1.b.logVer)]];
    L.push(tabela(cl, 'eddddd').replace(/^/gm, '  '));
    L.push('  A − B: MAE ' + fs_(a1.difMae) + ' s, IC90 ' + icS(a1.icDifMae90) + ' | logver ' + fs_(a1.difLogVer) + ', IC90 ' + icS(a1.icDifLogVer90) + '   (MAE menor e logver maior = melhor)');
    if (a2.paresEmComum) {
      var c2 = [['T2: ' + a2.paresEmComum + ' pares, ' + a2.corridas + ' corridas', 'acerto', 'Brier', 'log-loss'],
        ['A ' + res.candidato.nome, pc(a2.a.acerto), f(a2.a.brier, 4), f(a2.a.logLoss, 4)],
        ['B ' + c.outro, pc(a2.b.acerto), f(a2.b.brier, 4), f(a2.b.logLoss, 4)]];
      L.push(tabela(c2, 'eddd').replace(/^/gm, '  '));
      L.push('  A − B: acerto ' + pp(a2.difAcerto) + ', IC90 ' + icPp(a2.icDifAcerto90) + ' | Brier ' + fs_(a2.difBrier, 4) + ', IC90 ' + icS(a2.icDifBrier90, 4) +
        ' | log-loss ' + fs_(a2.difLogLoss, 4) + ', IC90 ' + icS(a2.icDifLogLoss90, 4) + ' | mesmo favorito em ' + pc(a2.mesmoFavorito) + ' dos pares');
      L.push('  reamostrando CÃES em vez de corridas: acerto IC90 ' + icPp(a2.icDifAcertoPorCao90) + ' | Brier IC90 ' + icS(a2.icDifBrierPorCao90, 4) + ' | log-loss IC90 ' + icS(a2.icDifLogLossPorCao90, 4));
    } else L.push('  T2: nenhum par em comum');
    L.push('  IC90 que contém 0 = diferença não distinguível do acaso nesta amostra.');
  }
  return L.join('\n');
}

// ---------- linha de comando ----------
function carregarCandidato(caminho) {
  var abs = path.resolve(caminho);
  var c = require(abs);
  if (!c || typeof c.prever !== 'function') throw new Error(caminho + ' não exporta { nome, prever(entrada) }');
  return c;
}
function principal(argv) {
  var arq = null, json = false, opc = {}, dadosArq = DADOS_PADRAO, comparar = null, i, a;
  function inteiro(v, nome, min) {
    var n = Number(v);
    if (v === undefined || v === '' || !isFinite(n) || n !== Math.floor(n) || n < min) { console.error(nome + ' precisa de um inteiro >= ' + min); process.exit(2); }
    return n;
  }
  function caminhoDe(v, nome) {
    if (v === undefined || v === '' || v.charAt(0) === '-') { console.error(nome + ' precisa de um caminho de arquivo'); process.exit(2); }
    return String(v);
  }
  for (i = 0; i < argv.length; i++) {
    a = argv[i];
    if (a === '--json') json = true;
    else if (a === '--dobras') opc.dobras = inteiro(argv[++i], '--dobras', 2);
    else if (a === '--historico') opc.historico = inteiro(argv[++i], '--historico', 1);
    else if (a === '--reamostras') opc.reamostras = inteiro(argv[++i], '--reamostras', 1);
    else if (a === '--semente') opc.semente = inteiro(argv[++i], '--semente', 0);
    else if (a === '--dados') dadosArq = path.resolve(caminhoDe(argv[++i], '--dados'));
    else if (a === '--comparar') comparar = caminhoDe(argv[++i], '--comparar');
    else if (a.charAt(0) === '-' || arq) { arq = null; break; }
    else arq = a;
  }
  if (!arq) {
    console.error('Uso: node avaliar.js <caminho/candidato.js> [--json] [--dobras K] [--historico N] [--comparar outro.js] [--dados arquivo.json] [--reamostras B] [--semente S]');
    process.exit(2);
  }
  var registro = console.log;
  if (json) console.log = function () { console.error.apply(console, arguments); };     // o que o candidato imprimir não suja o JSON
  var res;
  try {
    var dados = carregarDados(dadosArq);
    opc.arquivo = arq;
    if (comparar) { opc.comparar = carregarCandidato(comparar); opc.arquivoComparar = comparar; }
    res = avaliar(carregarCandidato(arq), dados, opc);
  } catch (e) {
    console.log = registro;
    console.error('Falha: ' + (e && e.message ? e.message : e));
    process.exit(1);
  }
  console.log = registro;
  console.log(json ? JSON.stringify(res, null, 1) : formatar(res));
}

module.exports = { DEF: DEF, phi: phi, aleatorio: aleatorio, quantil: quantil, grupoDoCao: grupoDoCao, bootstrap: bootstrap, bootstrapPorCao: bootstrapPorCao,
  prepararDados: prepararDados, carregarDados: carregarDados, anteriores: anteriores, runDoEncontro: runDoEncontro, ehComparavel: ehComparavel, comparaveis: comparaveis,
  classeDistancia: classeDistancia, planejar: planejar, montarEntrada: montarEntrada, metricasTempo: metricasTempo, metricasPares: metricasPares,
  resumoAmostra: resumoAmostra, textoAmostra: textoAmostra, avaliar: avaliar, formatar: formatar };
if (require.main === module) principal(process.argv.slice(2));
