/* Modelo estatístico de análise de corridas e confrontos A × B (especificação v1, seção 10 do contrato).
   Estima tempo esperado (mu) e incerteza (sigma) por galgo a partir apenas de corridas anteriores à largada,
   roda uma única simulação de Monte Carlo determinística e explica cada confronto em português claro. */
(function (G) {
  'use strict';
  var u = G.util;
  G.motor = G.motor || {};

  var N_MC = 20000;
  var P_NAO_COMPLETA = 0.012;
  var PENALIDADE_DNF = 5.0;
  var SIGMA_BASE = { sprint: 0.22, 'padrão': 0.31, longa: 0.34, maratona: 0.36 };
  // Fator global de calibração medido na bancada: sem ele, os multiplicadores cumulativos de 10.4 inflam σ médio
  // para 0.308 s e levam a cobertura de ±1σ a 78.0% (acima do teto de 76%). Com ×0.88, ±1σ fica em ~70% nos dois grupos.
  var ESCALA_SIGMA = 0.88;
  // Calibração walk-forward específica da simulação AUS (8 boxes, sem going allowance; mu e ordem determinística intactos, UK inalterado):
  // treino 2026-12-01 (129 corridas, 2.606 pares) -> validação cega 2026-12-02 (105 corridas, 2.104 pares):
  // com ×1.90, fora da amostra Brier cai de 0.2336 -> 0.2258 (nComp>=2: 0.2292 -> 0.2198), LogLoss de 0.6681 -> 0.6411
  // (nComp>=2: 0.6605 -> 0.6275), ECE de 7.33 pp -> 2.27 pp e Scanner AvB (nComp>=2) de 81.90% vs 70.53% para 74.92% vs 74.63%.
  var FATOR_SIGMA_SIM_AUS = 1.90;
  var TEM = Object.prototype.hasOwnProperty;

  function arred2(x) { return Math.round(x * 100) / 100; }
  function arred3(x) { return Math.round(x * 1000) / 1000; }
  function fmtTempo(x) { return typeof x === 'number' && isFinite(x) ? x.toFixed(2) : '–'; }
  function fmtSeg(x) { return Math.abs(x).toFixed(2) + ' s'; }
  function fmtIdade(meses) {
    if (typeof meses !== 'number' || !isFinite(meses) || meses < 0) return null;
    var tot = Math.floor(meses), a = Math.floor(tot / 12), m = tot % 12;
    return a > 0 ? a + 'a ' + m + 'm' : m + 'm';
  }
  function nomeFaixa(f) {
    return f === 'filhote' ? 'filhote' : f === 'jovem' ? 'jovem' : f === 'auge' ? 'no auge' : f === 'veterano' ? 'veterano' : '';
  }
  function nomeEstilo(e) {
    return e === 'rails' ? 'por dentro' : e === 'meio' ? 'pelo meio' : e === 'aberto' ? 'por fora' : null;
  }

  /** Tempo típico aproximado (s) apenas para o caso extremo em que nenhum galgo da corrida tem qualquer base. */
  function tempoTipicoDist(metros) {
    var m = u.num(metros);
    return m && m > 0 ? arred2(m / 16.15) : 30.0;
  }

  /** Posição na 1ª curva extraída de `curvas` ('2123' -> 2, '4-3-' -> 4, '85' -> 8; '' ou '0...' -> null). */
  function lerPosCurva1(curvas) {
    if (typeof curvas !== 'string' || !curvas) return null;
    var c = curvas.charAt(0);
    return c >= '1' && c <= '8' ? Number(c) : null;
  }

  /** Extrai posições nas curvas, recuperação total (1ª marca -> chegada) e desgaste na reta (chegada - última curva).
      Em pistas australianas (`au:*`), `pir` inclui a posição de chegada no último dígito quando há 2+ parciais. */
  function ritmoRun(r) {
    if (!r || typeof r !== 'object') return null;
    var pos = typeof r.pos === 'number' && r.pos >= 1 && r.pos <= 8 ? r.pos : null;
    if (pos === null || typeof r.curvas !== 'string' || !r.curvas) return null;
    var m = r.curvas.match(/[1-8]/g);
    if (!m || !m.length) return null;
    var cs = m.map(Number);
    var ehAus = /^au:/i.test(String(r.pistaId || ''));
    var ultCurva = null;
    if (ehAus) {
      if (cs.length >= 2 && cs[cs.length - 1] === pos) ultCurva = cs[cs.length - 2];
      else if (cs.length >= 1 && cs[cs.length - 1] !== pos) ultCurva = cs[cs.length - 1];
      else return null;
    } else {
      ultCurva = cs[cs.length - 1];
    }
    var c1 = cs[0];
    return {
      curvas: cs,
      c1: c1,
      ultCurva: ultCurva,
      pos: pos,
      rec: c1 - pos,
      desgaste: pos - ultCurva
    };
  }

  /** Agrega métricas rápidas sobre qualquer recorte de corridas (card, filtros visíveis e Scanner AvB). */
  function resumoRuns(runs) {
    var lista = Array.isArray(runs) ? runs : [];
    var oficiais = lista.filter(function (r) { return r && !r.trial && r.estado !== 'nr'; });
    var calcs = [], splits = [], posicoes = [], recs = [], desgastes = [];
    var vit = 0, top3 = 0;
    oficiais.forEach(function (r) {
      if (r.pos === 1) vit++;
      if (typeof r.pos === 'number' && r.pos >= 1 && r.pos <= 3) top3++;
      if (typeof r.pos === 'number' && r.pos >= 1 && r.pos <= 8) posicoes.push(r.pos);
      if (r.estado === 'correu' && typeof r.calc === 'number' && r.calc > 0) calcs.push(r.calc);
      if (typeof r.split === 'number' && r.split > 0) splits.push(r.split);
      var rt = ritmoRun(r);
      if (rt) {
        recs.push(rt.rec);
        desgastes.push(rt.desgaste);
      }
    });
    var recMed = recs.length ? arred2(u.media(recs)) : null;
    var desgasteMed = desgastes.length ? arred2(u.media(desgastes)) : null;
    var nDesg = desgastes.length;
    var fumante = nDesg >= 2 && (desgasteMed >= 0.60 || (nDesg >= 3 && desgasteMed >= 0.45 && recMed !== null && recMed <= -0.60));
    var forteFim = nDesg >= 2 && desgasteMed <= -0.50;
    return {
      n: oficiais.length,
      vit: vit,
      top3: top3,
      calcMed: calcs.length ? arred2(u.media(calcs)) : null,
      melhorCalc: calcs.length ? Math.min.apply(null, calcs) : null,
      splitMed: splits.length ? arred2(u.media(splits)) : null,
      melhorSplit: splits.length ? Math.min.apply(null, splits) : null,
      posMed: posicoes.length ? arred2(u.media(posicoes)) : null,
      recMed: recMed,
      desgasteMed: desgasteMed,
      nDesgaste: nDesg,
      fumante: fumante,
      forteFim: forteFim
    };
  }

  /** Inclinação por corrida (s/corrida) em ordem cronológica; negativo = tempos caindo = galgo melhorando. */
  function calcularTendencia(calcsRecentesPrimeiro) {
    var n = calcsRecentesPrimeiro.length;
    if (n < 3) return null;
    // cronológico: índice 0 = mais antiga, n-1 = mais recente
    var xm = (n - 1) / 2, ym = u.media(calcsRecentesPrimeiro), num = 0, den = 0, i, x, y;
    for (i = 0; i < n; i++) {
      x = i;
      y = calcsRecentesPrimeiro[n - 1 - i];
      num += (x - xm) * (y - ym);
      den += (x - xm) * (x - xm);
    }
    return den > 0 ? arred3(num / den) : 0;
  }

  /** Filtra runs estritamente anteriores à corrida-alvo e ordena do mais recente ao mais antigo. */
  function filtrarAnteriores(runs, ctx) {
    var iniAlvo = ctx && typeof ctx.inicio === 'number' && isFinite(ctx.inicio) ? ctx.inicio : null;
    var dataAlvo = ctx && typeof ctx.data === 'string' && ctx.data ? ctx.data : null;
    var raceIdAlvo = ctx && ctx.raceId !== null && ctx.raceId !== undefined && ctx.raceId !== '' ? String(ctx.raceId) : null;
    var out = [], i, r;
    if (!Array.isArray(runs)) return out;
    for (i = 0; i < runs.length; i++) {
      r = runs[i];
      if (!r || typeof r !== 'object') continue;
      if (raceIdAlvo && !r.trial && r.raceId !== null && r.raceId !== undefined && String(r.raceId) === raceIdAlvo) continue;
      if (iniAlvo !== null) {
        if (typeof r.inicio !== 'number' || !isFinite(r.inicio) || !(r.inicio < iniAlvo)) continue;
        if (r.hora === '00:00' && dataAlvo && typeof r.data === 'string' && r.data >= dataAlvo) continue;
        if (r.fonte === 'form' && r.hora === '12:00' && /^au:/i.test(String(r.pistaId || '')) && dataAlvo && typeof r.data === 'string' && r.data >= dataAlvo) continue;
      } else if (dataAlvo) {
        if (typeof r.data !== 'string' || !(r.data < dataAlvo)) continue;
      } else {
        continue;   // sem data nem instante da corrida-alvo não é possível garantir anterioridade
      }
      out.push(r);
    }
    out.sort(function (a, b) {
      var d = (b.inicio || 0) - (a.inicio || 0);
      if (d !== 0) return d;
      var ca = String(a.chave || ''), cb = String(b.chave || '');
      return ca < cb ? 1 : ca > cb ? -1 : 0;
    });
    return out;
  }

  /** Dias entre a run e a corrida-alvo. */
  function diasAntes(r, ctx) {
    if (ctx.data && r.data) {
      var d = u.diasEntre(r.data, ctx.data);
      if (typeof d === 'number' && isFinite(d)) return d;
    }
    if (typeof ctx.inicio === 'number' && typeof r.inicio === 'number') {
      return Math.round((ctx.inicio - r.inicio) / 86400000);
    }
    return null;
  }

  /** Desconto de trânsito (10.2) e ajuste de trial (10.2) para uma run comparável. */
  function ajustarRun(r, classeDist, leitura) {
    var nOc = G.motor.remarks.ocorrencias(leitura);
    var temBlk = false, i;
    for (i = 0; i < leitura.problemas.length; i++) {
      if (leitura.problemas[i] && leitura.problemas[i].base === 'Blk') { temBlk = true; break; }
    }
    var desc = nOc === 0 ? 0 : nOc === 1 ? 0.18 : nOc === 2 ? 0.28 : 0.35;
    if (temBlk && desc < 0.48) desc = 0.48;
    if (classeDist === 'sprint') desc *= 0.5;

    var ajTrial = 0;
    if (r.trial) {
      var solo = r.estado === 'solo' || r.outro === 'Solo' || /^T1?$/i.test(String(r.grade || ''));
      if (classeDist === 'sprint') ajTrial = solo ? 0.20 : 0.07;
      else ajTrial = solo ? 0.05 : 0;
    }
    return {
      run: r,
      leitura: leitura,
      desconto: desc,
      ajusteTrial: ajTrial,
      adj: r.calc - desc + ajTrial
    };
  }

  /** Moda de estilo ('rails'|'meio'|'aberto') com mínimo de 3 corridas e 60% de pureza; fallback na semente do card. */
  function inferirEstilo(itensComLeitura, semente) {
    var cont = { rails: 0, meio: 0, aberto: 0 }, total = 0, i, e;
    for (i = 0; i < itensComLeitura.length; i++) {
      e = itensComLeitura[i].leitura.estilo;
      if (e && TEM.call(cont, e)) { cont[e]++; total++; }
    }
    if (total >= 3) {
      var melhor = 'rails';
      if (cont.meio > cont[melhor]) melhor = 'meio';
      if (cont.aberto > cont[melhor]) melhor = 'aberto';
      if (cont[melhor] / total >= 0.6) return melhor;
    }
    var sem = typeof semente === 'string' ? semente.trim().toUpperCase() : '';
    if (sem === 'W') return 'aberto';
    if (sem === 'M') return 'meio';
    return null;
  }

  function avaliarTrapEstilo(trap, estilo, maxBoxes) {
    var topo = maxBoxes || 6;
    if (!estilo || typeof trap !== 'number' || trap < 1 || trap > topo) return null;
    var limFora = topo - 1; // 5..6 em 6 traps; 7..8 em 8 boxes
    if ((estilo === 'rails' && trap >= limFora) || (estilo === 'aberto' && trap <= 2)) return false;
    if ((estilo === 'rails' && trap <= 2) || (estilo === 'aberto' && trap >= limFora) || (estilo === 'meio' && trap >= 3 && trap <= limFora - 1)) return true;
    return null;
  }

  /** Núcleo puro de previsão por galgo (usado pelo painel e pela bancada de avaliação). */
  function _prever(cao, runs, ctx) {
    ctx = ctx || {};
    var distNum = u.num(ctx.dist);
    var infoDist = G.motor.distancia(distNum, ctx.pais);
    var classeDist = infoDist.classe || 'padrão';
    var sigmaBase = SIGMA_BASE[classeDist] || 0.31;
    var tipoAlvo = ctx.tipo === 'H' ? 'H' : 'F';
    var pistaAlvo = ctx.pistaId !== null && ctx.pistaId !== undefined && ctx.pistaId !== '' ? String(ctx.pistaId) : null;
    var trapHoje = u.num(ctx.trap);

    var ant = filtrarAnteriores(runs, ctx);
    var participacoes = ant.filter(function (r) { return r.estado !== 'nr'; });
    var oficiaisAnt = participacoes.filter(function (r) { return !r.trial; });

    // Peso, dias parado, mudança de categoria (sobre todo o histórico anterior válido)
    var pesosAnt = [];
    var i, r;
    for (i = 0; i < participacoes.length && pesosAnt.length < 2; i++) {
      if (typeof participacoes[i].peso === 'number' && participacoes[i].peso > 0) pesosAnt.push(participacoes[i].peso);
    }
    var peso = pesosAnt.length ? pesosAnt[0] : null;
    var pesoDelta = pesosAnt.length >= 2 ? arred2(pesosAnt[0] - pesosAnt[1]) : null;
    var diasParado = participacoes.length ? diasAntes(participacoes[0], ctx) : null;
    if (diasParado !== null && diasParado < 0) diasParado = null;

    var ultimaOficial = oficiaisAnt.length ? oficiaisAnt[0] : null;
    var gradeAnterior = ultimaOficial && ultimaOficial.grade ? ultimaOficial.grade : null;
    var paisAnt = ultimaOficial && ctx.paisDaPista ? ctx.paisDaPista(ultimaOficial.pistaId) : null;
    var movimentoGrade = gradeAnterior && ctx.grade ? G.motor.grades.comparar(gradeAnterior, ctx.grade, paisAnt, ctx.pais) : null;

    // Corridas comparáveis (10.1): mesma pista, |dist - D| <= 5 m (10 m na Austrália), mesmo tipo, não HP, calc válido
    var tolDistComp = ctx.pais === 'AUS' ? 10 : 5;
    var todasComp = [], comp240 = [];
    if (pistaAlvo !== null && distNum !== null) {
      for (i = 0; i < participacoes.length; i++) {
        r = participacoes[i];
        var okEstado = r.estado === 'correu' || (r.trial && r.estado === 'solo');
        if (!okEstado || r.calcBruto) continue;
        if (typeof r.calc !== 'number' || !isFinite(r.calc) || !(r.calc > 0)) continue;
        if (String(r.pistaId) !== pistaAlvo) continue;
        if (typeof r.dist !== 'number' || Math.abs(r.dist - distNum) > tolDistComp) continue;
        if ((r.tipo || 'F') !== tipoAlvo) continue;
        if (!ctx.aceitarRunsHp && /^HP/i.test(String(r.grade || ''))) continue;
        var dias = diasAntes(r, ctx);
        var itemC = { run: r, dias: dias };
        todasComp.push(itemC);
        if (dias === null || dias <= 240) comp240.push(itemC);
      }
    }

    var comp120 = comp240.filter(function (x) { return x.dias === null || x.dias <= 120; });
    var oficiais120 = comp120.filter(function (x) { return !x.run.trial; });
    // Janela padrão 120d; estende a 240d se <3 oficiais; se ainda houver <2 comparáveis em 240d, aceita mais antigas (com penalidade de janelaEstendida)
    var pool = oficiais120.length >= 3 ? comp120 : (comp240.length >= 2 ? comp240 : todasComp);

    var oficiaisPool = pool.filter(function (x) { return !x.run.trial; });
    var trialsPool = pool.filter(function (x) { return !!x.run.trial; });
    var escolhidas = oficiaisPool.slice(0, 5);
    if (escolhidas.length < 3 && trialsPool.length > 0) {
      escolhidas = escolhidas.concat(trialsPool.slice(0, 5 - escolhidas.length));
      escolhidas.sort(function (a, b) { return (b.run.inicio || 0) - (a.run.inicio || 0); });
    }

    var janelaEstendida = escolhidas.some(function (x) { return x.dias !== null && x.dias > 120; });
    var usadas = escolhidas.map(function (x, idx) {
      var leit = G.motor.remarks.ler(x.run.obs || '');
      var aj = ajustarRun(x.run, classeDist, leit);
      aj.peso = Math.pow(0.8, idx) * (x.run.trial ? 0.6 : 1.0);
      aj.dias = x.dias;
      return aj;
    });

    // Leitura das últimas corridas oficiais para estilo, largada e trânsito recente
    var oficiaisRecentes = oficiaisAnt.slice(0, 5).map(function (ro) {
      return { run: ro, leitura: G.motor.remarks.ler(ro.obs || '') };
    });
    var fonteEstilo = usadas.length >= 3 ? usadas : oficiaisRecentes;
    var estilo = inferirEstilo(fonteEstilo, ctx.semente);
    var trapCoerente = avaliarTrapEstilo(trapHoje, estilo, ctx.pais === 'AUS' ? 8 : 6);

    var nProbRec = 0;
    for (i = 0; i < oficiaisRecentes.length; i++) {
      if (!oficiaisRecentes[i].leitura.limpa) nProbRec++;
    }
    var problemasRecentes = { n: nProbRec, de: oficiaisRecentes.length };

    // Estatísticas das comparáveis (tempos, consistência, seccional, 1ª curva, vitórias/top3)
    var calcsComp = usadas.map(function (x) { return x.run.calc; });
    var adjsComp = usadas.map(function (x) { return x.adj; });
    var melhor = calcsComp.length ? Math.min.apply(null, calcsComp) : null;
    var mediaUlt3 = calcsComp.length ? u.media(calcsComp.slice(0, 3)) : null;
    var ultimo = calcsComp.length ? calcsComp[0] : null;
    var tendencia = calcularTendencia(calcsComp);
    var consistencia = calcsComp.length >= 2 ? u.desvio(calcsComp) : null;
    var dpAdj = adjsComp.length >= 2 ? u.desvio(adjsComp) : null;

    // Seccional e 1ª curva: só na mesma pista e distância (comparáveis de até 240 dias)
    var splits = [], posC1 = [], nLiderC1 = 0;
    for (i = 0; i < todasComp.length && i < 6; i++) {
      var rc = todasComp[i].run;
      if ((classeDist !== 'sprint' || ctx.pais === 'AUS') && typeof rc.split === 'number' && rc.split > 0) splits.push(rc.split);
      if (!rc.trial) {
        var pc = lerPosCurva1(rc.curvas);
        if (pc !== null) {
          posC1.push(pc);
          if (pc === 1) nLiderC1++;
        }
      }
    }
    var splitMed = splits.length ? u.mediana(splits) : null;
    var nSplit = splits.length;
    var posCurva1 = posC1.length ? u.media(posC1) : null;
    var lider = { n: nLiderC1, de: posC1.length };

    // Vitórias e top 3 nas comparáveis oficiais recentes (até 5)
    var compOficiais5 = todasComp.filter(function (x) { return !x.run.trial && (x.run.estado === 'correu' || x.run.estado === 'semtempo'); }).slice(0, 5);
    var nVitComp = 0, nTop3Comp = 0;
    for (i = 0; i < compOficiais5.length; i++) {
      var p = compOficiais5[i].run.pos;
      if (p === 1) nVitComp++;
      if (typeof p === 'number' && p >= 1 && p <= 3) nTop3Comp++;
    }
    var vitorias = { n: nVitComp, de: compOficiais5.length };
    var top3 = { n: nTop3Comp, de: compOficiais5.length };

    // Referências externas para poucos ou nenhum dado (10.5)
    var prevRP = positivo(ctx.previsaoRP);
    var parCat = null;
    if (typeof ctx.parDaCategoria === 'function' && pistaAlvo && distNum && ctx.grade) {
      try { parCat = ctx.parDaCategoria(pistaAlvo, distNum, ctx.grade, ctx.inicio, ctx.data); } catch (e) { parCat = null; }
    }
    var refPar = parCat && typeof parCat.mediana === 'number' && isFinite(parCat.mediana) && parCat.n >= 5 ? parCat.mediana + 0.33 : null;
    var refs = [], nomesRef = [];
    if (prevRP !== null) { refs.push(prevRP); nomesRef.push('previsão RP'); }
    if (refPar !== null) { refs.push(refPar); nomesRef.push('tempo típico da categoria'); }
    var refExterna = refs.length ? u.media(refs) : null;

    var idadeMeses = cao && cao.nascimento && ctx.data ? u.idadeMeses(cao.nascimento, ctx.data) : null;

    // Cálculo de base, mu, sigma e ajustes (10.3, 10.4, 10.5)
    var nComp = usadas.length;
    var nTrialsUsados = usadas.filter(function (x) { return !!x.run.trial; }).length;
    var nOficiaisUsados = nComp - nTrialsUsados;
    var nEfetivo = nOficiaisUsados + 0.5 * nTrialsUsados;
    var base = null, mu = null, sigma = sigmaBase, fonteTempo = 'pista+distância';
    var ajustes = [], dadosFracos = false, motivoFraco = null, temExtraSigma = false;

    if (nComp > 0) {
      var pesosW = usadas.map(function (x) { return x.peso; });
      base = u.mediaPonderada(adjsComp, pesosW);

      // Trânsito esperado hoje (10.3)
      var nProbUsadas = usadas.filter(function (x) { return !x.leitura.limpa; }).length;
      var fracProb = nProbUsadas / nComp;
      var pProbHoje = 0.23 + 0.31 * fracProb;
      var custoHoje = classeDist === 'sprint' ? 0.16 : 0.23;
      var segTransito = arred3(pProbHoje * custoHoje);
      ajustes.push({
        chave: 'transito',
        seg: segTransito,
        texto: fracProb >= 0.6 ? 'trânsito frequente no histórico' : 'margem média para trânsito'
      });

      var muProprio = base + segTransito;

      if (diasParado !== null && diasParado >= 29) {
        muProprio += 0.10;
        ajustes.push({ chave: 'parado', seg: 0.10, texto: 'volta após ' + diasParado + ' dias sem correr' });
      }
      if (trapCoerente === false) {
        muProprio += 0.03;
        ajustes.push({ chave: 'trap', seg: 0.03, texto: 'trap ' + trapHoje + ' contra o estilo' });
      }

      // Encolhimento com 1 ou 2 comparáveis quando há referência externa (10.5)
      if (nComp <= 2 && refExterna !== null) {
        var muComb = (nComp * muProprio + 1.5 * refExterna) / (nComp + 1.5);
        var segComb = arred3(muComb - muProprio);
        ajustes.push({
          chave: 'poucos_dados',
          seg: segComb,
          texto: 'combinado com ' + nomesRef.join(' e ')
        });
        mu = muComb;
      } else {
        mu = muProprio;
      }

      // Sigma (10.4) + fator global ESCALA_SIGMA calibrado na bancada
      sigma = sigmaBase * ESCALA_SIGMA;
      var limiteReg = classeDist === 'sprint' ? 0.17 : 0.22;
      if (nComp >= 5 && nTrialsUsados === 0 && dpAdj !== null && dpAdj <= limiteReg) {
        sigma *= 0.85;
      }
      var multN = nEfetivo >= 4 ? 1.00 : nEfetivo >= 3 ? 1.05 : nEfetivo >= 2 ? 1.20 : 1.45;
      sigma *= multN;

      if (idadeMeses !== null && idadeMeses < 24) { sigma *= 1.10; temExtraSigma = true; }
      if (dpAdj !== null && dpAdj > 1.3 * sigmaBase) { sigma *= 1.20; temExtraSigma = true; }
      if (janelaEstendida) { sigma *= 1.15; temExtraSigma = true; }
      if (nTrialsUsados > 0) { sigma *= 1.10; temExtraSigma = true; }
      sigma = u.clamp(sigma, 0.15, 0.65);

      if (nOficiaisUsados === 0) {
        dadosFracos = true;
        motivoFraco = 'só trials nesta pista e distância';
      } else if (nComp === 1 && refExterna === null) {
        dadosFracos = true;
        motivoFraco = 'só 1 corrida nesta pista e distância';
      }
    } else {
      // 0 comparáveis (10.5)
      dadosFracos = true;
      temExtraSigma = true;
      var brt = positivo(ctx.brt);
      if (refExterna !== null) {
        base = refExterna;
        mu = refExterna;
        sigma = u.clamp(1.35 * sigmaBase, 0.15, 0.65);
        fonteTempo = prevRP !== null && refPar !== null ? 'previsão RP' : prevRP !== null ? 'previsão RP' : 'tempo típico da categoria';
        motivoFraco = 'sem corridas nesta pista e distância; usado ' + nomesRef.join(' e ');
      } else if (brt !== null) {
        base = brt;
        mu = brt + 0.25;
        ajustes.push({ chave: 'poucos_dados', seg: 0.25, texto: 'desconto de otimismo sobre o melhor tempo recente' });
        sigma = u.clamp(1.5 * sigmaBase, 0.15, 0.65);
        fonteTempo = 'melhor tempo recente';
        motivoFraco = 'sem corridas visíveis na distância; usado o melhor tempo recente';
      } else {
        base = null;
        mu = null;
        sigma = u.clamp(2.0 * sigmaBase, 0.15, 0.65);
        fonteTempo = 'sem base';
        motivoFraco = 'sem histórico nem referência nesta pista e distância';
      }
    }

    return {
      mu: mu !== null ? arred3(mu) : null,
      sigma: arred3(sigma),
      base: base !== null ? arred3(base) : null,
      nComp: nComp,
      nOficiaisComp: nOficiaisUsados,
      nTrialsComp: nTrialsUsados,
      nTotal: participacoes.length,
      fonteTempo: fonteTempo,
      ajustes: ajustes,
      usadas: usadas.map(function (x) {
        return { chave: x.run.chave, calc: x.run.calc, adj: arred3(x.adj), desconto: arred3(x.desconto), ajusteTrial: arred3(x.ajusteTrial), peso: arred3(x.peso), trial: !!x.run.trial };
      }),
      melhor: melhor,
      mediaUlt3: mediaUlt3 !== null ? arred3(mediaUlt3) : null,
      ultimo: ultimo,
      tendencia: tendencia,
      consistencia: consistencia !== null ? arred3(consistencia) : null,
      splitMed: splitMed !== null ? arred3(splitMed) : null,
      nSplit: nSplit,
      posCurva1: posCurva1 !== null ? arred2(posCurva1) : null,
      lider: lider,
      estilo: estilo,
      trapCoerente: trapCoerente,
      problemasRecentes: problemasRecentes,
      oficiaisRecentes: oficiaisRecentes,
      vitorias: vitorias,
      top3: top3,
      diasParado: diasParado,
      peso: peso,
      pesoDelta: pesoDelta,
      gradeAnterior: gradeAnterior,
      movimentoGrade: movimentoGrade,
      dadosFracos: dadosFracos,
      motivoFraco: motivoFraco,
      janelaEstendida: janelaEstendida,
      temExtraSigma: temExtraSigma
    };
  }

  function positivo(v) { var n = u.num(v); return n !== null && n > 0 ? n : null; }

  /** Simulação de Monte Carlo coerente para vitória, top 2, top 3, posição média e matriz de pares (10.6). */
  function simularCorrida(ativos, sementeTxt, pNaoCompleta, fatorSigma) {
    var K = ativos.length, i, j, it;
    var res = { pVencer: [], pTop2: [], pTop3: [], posMedia: [], matriz: {} };
    for (i = 0; i < K; i++) res.matriz[ativos[i].trap] = {};
    if (K === 0) return res;
    if (K === 1) {
      res.pVencer = [1]; res.pTop2 = [1]; res.pTop3 = [1]; res.posMedia = [1];
      return res;
    }

    var pDnf = typeof pNaoCompleta === 'number' ? pNaoCompleta : P_NAO_COMPLETA;
    var multSigma = typeof fatorSigma === 'number' && isFinite(fatorSigma) && fatorSigma > 0 ? fatorSigma : 1;
    var rnd = u.aleatorio(u.semente(sementeTxt));
    var norm = u.normal(rnd);
    var mus = new Array(K), sigs = new Array(K), tempos = new Array(K);
    var vit = new Array(K), t2 = new Array(K), t3 = new Array(K), somaPos = new Array(K);
    var frente = new Array(K * K);
    for (i = 0; i < K; i++) {
      mus[i] = ativos[i].mu;
      sigs[i] = multSigma === 1 ? ativos[i].sigma : ativos[i].sigma * multSigma;
      vit[i] = 0; t2[i] = 0; t3[i] = 0; somaPos[i] = 0;
    }
    for (i = 0; i < K * K; i++) frente[i] = 0;

    for (it = 0; it < N_MC; it++) {
      for (i = 0; i < K; i++) {
        var t = mus[i] + sigs[i] * norm();
        if (pDnf > 0 && rnd() < pDnf) t += PENALIDADE_DNF;
        tempos[i] = t;
      }
      for (i = 0; i < K; i++) {
        var pos = 1, ti = tempos[i];
        for (j = i + 1; j < K; j++) {
          if (ti < tempos[j]) {
            frente[i * K + j]++;
          } else {
            frente[j * K + i]++;
            pos++;
          }
        }
        for (j = 0; j < i; j++) {
          if (tempos[j] <= ti) pos++;
        }
        somaPos[i] += pos;
        if (pos === 1) { vit[i]++; t2[i]++; t3[i]++; }
        else if (pos === 2) { t2[i]++; t3[i]++; }
        else if (pos === 3) { t3[i]++; }
      }
    }

    for (i = 0; i < K; i++) {
      res.pVencer.push(vit[i] / N_MC);
      res.pTop2.push(t2[i] / N_MC);
      res.pTop3.push(t3[i] / N_MC);
      res.posMedia.push(arred2(somaPos[i] / N_MC));
      for (j = 0; j < K; j++) {
        if (i !== j) res.matriz[ativos[i].trap][ativos[j].trap] = frente[i * K + j] / N_MC;
      }
    }
    return res;
  }

  /** Monta até 6 etiquetas ordenadas por importância, sem duplicatas nem contradições (10.8). */
  function montarEtiquetas(d, prev, ehMelhorMu) {
    var lista = [];
    function por(prioridade, texto, tipo, dica) {
      lista.push({ p: prioridade, texto: texto, tipo: tipo, dica: dica });
    }

    // 1. Qualidade da base e destaque de tempo
    if (d.nComp === 0) {
      por(100, 'poucos dados', 'serio', d.motivoFraco || 'Sem corridas comparáveis nesta pista e distância.');
    } else if (prev.nOficiaisComp === 0) {
      por(98, 'só trials', 'serio', 'Ainda não tem corrida oficial nesta pista e distância; tempo estimado por trials.');
    } else if (d.nComp <= 2) {
      por(95, 'poucos dados', 'serio', 'Apenas ' + d.nComp + (d.nComp === 1 ? ' corrida comparável' : ' corridas comparáveis') + ' nesta pista e distância.');
    }

    if (ehMelhorMu && !d.dadosFracos) {
      por(92, 'melhor tempo esperado', 'bom', 'Menor tempo esperado da corrida (' + fmtTempo(d.mu) + ' s).');
    }

    if (prev.janelaEstendida) {
      por(86, 'dados antigos', 'alerta', 'Inclui corridas de mais de 4 meses atrás para completar a amostra.');
    }

    // 2. Pausa longa
    if (d.diasParado !== null && d.diasParado >= 29) {
      por(84, 'volta de pausa de ' + d.diasParado + ' dias', 'alerta', 'Está há ' + d.diasParado + ' dias sem correr; o modelo soma +0.10 s por cautela.');
    }

    // 3. Trânsito (mutuamente exclusivo entre muito trânsito e corridas limpas)
    if (d.problemasRecentes.de >= 3 && d.problemasRecentes.n >= 3) {
      por(80, d.problemasRecentes.n + ' de ' + d.problemasRecentes.de + ' com trânsito', 'serio', 'Sofreu toques ou bloqueios em ' + d.problemasRecentes.n + ' das últimas ' + d.problemasRecentes.de + ' corridas oficiais.');
    } else if (d.problemasRecentes.de >= 4 && d.problemasRecentes.n === 0) {
      por(72, 'corridas limpas', 'bom', 'Nenhuma ocorrência de trânsito nas últimas ' + d.problemasRecentes.de + ' corridas oficiais.');
    }

    // 4. Curva 1 / largada
    if (d.lider.de >= 4 && d.lider.n / d.lider.de >= 0.4) {
      por(76, 'costuma liderar', 'bom', 'Passou em 1º na primeira curva em ' + d.lider.n + ' de ' + d.lider.de + ' corridas recentes.');
    }
    var nLentas = 0, nLarg = prev.oficiaisRecentes.length, i;
    for (i = 0; i < nLarg; i++) {
      var lg = prev.oficiaisRecentes[i].leitura.largada;
      if (lg === 'lenta' || lg === 'muito_lenta') nLentas++;
    }
    if (nLarg >= 3 && nLentas / nLarg >= 0.5) {
      por(74, 'larga devagar', 'alerta', 'Largou devagar em ' + nLentas + ' das últimas ' + nLarg + ' corridas oficiais.');
    }

    // 5. Idade
    if (d.faixaEtaria === 'filhote') {
      por(70, 'filhote em evolução', 'info', 'Menos de 2 anos (' + fmtIdade(d.idadeMeses) + '): pode evoluir rápido, mas oscila mais.');
    } else if (d.faixaEtaria === 'veterano') {
      por(68, 'veterano', 'alerta', '4 anos ou mais (' + fmtIdade(d.idadeMeses) + '): faixa em que o rendimento costuma cair.');
    }

    // 6. Trap contra o estilo e resistência na reta final
    if (d.trapCoerente === false) {
      por(65, 'trap contra o estilo', 'alerta', 'Corre ' + nomeEstilo(d.estilo) + ', mas hoje larga do trap ' + d.trap + '.');
    }
    if (d.fumante && typeof d.desgasteMed === 'number') {
      por(64, 'cede na reta', 'alerta', 'Índice de desgaste final +' + d.desgasteMed.toFixed(1) + ' pos. em média na reta (cansa nos metros finais).');
    } else if (d.forteFim && typeof d.desgasteMed === 'number') {
      por(59, 'forte na reta', 'bom', 'Costuma avançar na reta final (' + Math.abs(d.desgasteMed).toFixed(1) + ' pos. ganhas em média).');
    }

    // 7. Tendência (mutuamente exclusivo)
    if (d.tendencia !== null && d.nComp >= 4) {
      if (d.tendencia <= -0.06) {
        por(62, 'melhorando', 'bom', 'Tempos recentes em queda (' + d.tendencia.toFixed(2) + ' s por corrida).');
      } else if (d.tendencia >= 0.06) {
        por(62, 'piorando', 'alerta', 'Tempos recentes subindo (+' + d.tendencia.toFixed(2) + ' s por corrida).');
      }
    }

    // 8. Mudança de categoria
    if (d.movimentoGrade === 'desce') {
      por(58, 'desce de categoria', 'info', 'Vem de ' + d.gradeAnterior + ' para uma categoria mais acessível.');
    } else if (d.movimentoGrade === 'sobe') {
      por(58, 'sobe de categoria', 'info', 'Vem de ' + d.gradeAnterior + ' para uma categoria mais forte.');
    }

    // 9. Variação de peso e cio
    if (d.pesoDelta !== null && Math.abs(d.pesoDelta) >= 1.0) {
      var sinal = d.pesoDelta > 0 ? '+' : '';
      por(54, 'peso ' + sinal + d.pesoDelta.toFixed(1) + ' kg', 'alerta', 'Mudança de ' + sinal + d.pesoDelta.toFixed(1) + ' kg em relação à corrida anterior.');
    }
    if (d.sexo === 'B' && d.semanasDesdeCio !== null && d.semanasDesdeCio >= 0 && d.semanasDesdeCio <= 26) {
      por(50, 'fêmea: cio há ' + Math.round(d.semanasDesdeCio) + ' sem.', 'info', 'Última data de cio informada pelo site: ' + d.cio + '.');
    }
    if (d.rp && d.rp.noPostPick === 1) {
      por(45, '1º no Post Pick', 'info', 'Primeira escolha dos analistas do Racing Post.');
    } else if (d.rp && d.rp.noPostPick) {
      por(40, 'no Post Pick', 'info', d.rp.noPostPick + 'ª escolha do Racing Post.');
    }

    lista.sort(function (a, b) { return b.p - a.p; });
    return lista.slice(0, 6).map(function (x) { return { texto: x.texto, tipo: x.tipo, dica: x.dica }; });
  }

  /** Calcula a confiança global da corrida (10.7). */
  function calcularConfianca(corrida, ativos, prevPorTrap) {
    if (!ativos.length) return { nivel: 'baixa', pontos: 0, motivos: ['Nenhum galgo ativo para analisar'] };
    var soma = 0, nSem3 = 0, nFracos = 0, nExtras = 0;
    ativos.forEach(function (d) {
      var pr = prevPorTrap[d.trap];
      var pts;
      if (d.dadosFracos || d.nComp === 0) { pts = 0.15; nFracos++; nSem3++; }
      else if (d.nComp <= 2) { pts = 0.4; nSem3++; }
      else if (d.nComp === 3 || pr.temExtraSigma) { pts = 0.7; if (pr.temExtraSigma) nExtras++; }
      else { pts = 1.0; }
      soma += pts;
    });
    var pontos = soma / ativos.length;
    var motivos = [];
    if (corrida.handicap) {
      pontos *= 0.6;
      motivos.push('corrida de handicap (largadas escalonadas)');
    }
    if (corrida.tipo === 'H') {
      pontos *= 0.6;
      motivos.push('corrida com barreiras');
    }
    if (nFracos > 0) {
      motivos.push(nFracos === 1 ? '1 galgo sem corridas oficiais nesta pista e distância' : nFracos + ' galgos sem corridas oficiais nesta pista e distância');
    } else if (nSem3 > 0) {
      motivos.push(nSem3 === 1 ? '1 galgo com menos de 3 corridas nesta pista e distância' : nSem3 + ' galgos com menos de 3 corridas nesta pista e distância');
    }
    if (nExtras >= 2) {
      motivos.push('históricos com oscilação alta, trials ou filhotes');
    }
    pontos = u.clamp(arred2(pontos), 0, 1);
    var nivel = pontos >= 0.8 ? 'alta' : pontos >= 0.55 ? 'media' : 'baixa';
    if (!motivos.length) {
      motivos.push(nivel === 'alta' ? 'todos os galgos têm histórico recente na pista e distância' : 'histórico recente parcial em parte dos galgos');
    }
    return { nivel: nivel, pontos: pontos, motivos: motivos };
  }

  /** Analisa uma corrida completa (seção 5 do contrato). */
  function analisar(corrida, acesso) {
    corrida = corrida && typeof corrida === 'object' ? corrida : {};
    acesso = acesso && typeof acesso === 'object' ? acesso : {};
    var raceId = String(corrida.id || '');
    var distNum = u.num(corrida.distancia);
    var paisCorrida = corrida.pais || (acesso.pista && corrida.pistaId && acesso.pista(corrida.pistaId) ? acesso.pista(corrida.pistaId).pais : null);
    if (!paisCorrida && (/^au:/i.test(String(corrida.pistaId || '')) || /^au:/i.test(raceId))) paisCorrida = 'AUS';
    else if (typeof paisCorrida === 'string' && /^au(s|stralia)?$/i.test(paisCorrida.trim())) paisCorrida = 'AUS';
    var infoDist = G.motor.distancia(distNum, paisCorrida);
    var classeDist = infoDist.classe;
    var maxTrap = paisCorrida === 'AUS' ? 10 : 6;
    var foraSet = {};
    if (Array.isArray(acesso.fora)) {
      acesso.fora.forEach(function (t) { var n = u.num(t); if (n >= 1 && n <= maxTrap) foraSet[n] = true; });
    }

    var corredoresBrutos = Array.isArray(corrida.corredores) ? corrida.corredores.slice() : [];
    corredoresBrutos.sort(function (a, b) { return (a && a.trap || 0) - (b && b.trap || 0); });
    // Remove traps inválidos ou duplicados
    var corredores = [], trapsVistos = {};
    corredoresBrutos.forEach(function (c) {
      if (!c || typeof c !== 'object') return;
      var t = u.num(c.trap);
      if (t === null || t < 1 || t > maxTrap || Math.floor(t) !== t || trapsVistos[t]) return;
      trapsVistos[t] = true;
      corredores.push(c);
    });

    // Verifica se há forma capturada ou alguma run anterior
    var temFonteForm = !!(corrida.fontes && corrida.fontes.form);
    var runsPorCao = {};
    var algumComRun = false;
    corredores.forEach(function (cor) {
      var id = cor.dogId ? String(cor.dogId) : null;
      if (!id) return;
      var rs = typeof acesso.runsDe === 'function' ? acesso.runsDe(id) : [];
      var ant = filtrarAnteriores(Array.isArray(rs) ? rs : [], { inicio: corrida.inicio, data: corrida.data, raceId: raceId });
      runsPorCao[id] = ant;
      if (ant.length > 0) algumComRun = true;
    });

    var postPick = Array.isArray(corrida.postPick) ? corrida.postPick : [];
    function montarBasico(cor) {
      var trap = u.num(cor.trap);
      var dogId = cor.dogId ? String(cor.dogId) : null;
      var ficha = dogId && typeof acesso.cao === 'function' ? acesso.cao(dogId) : null;
      var vago = !!cor.vago || !dogId;
      var reservaFora = !vago && paisCorrida === 'AUS' && trap > 8;
      var naoCorre = !vago && (!!cor.naoCorre || reservaFora);
      var retirado = !vago && !naoCorre && !!foraSet[trap];
      var fora = vago || naoCorre || retirado;
      var motivoFora = vago ? 'vago' : reservaFora ? 'reserva em espera' : naoCorre ? 'não corre' : retirado ? 'retirado por você' : null;
      var sexo = ficha && ficha.sexo ? ficha.sexo : null;
      var idadeMeses = ficha && ficha.nascimento && corrida.data ? u.idadeMeses(ficha.nascimento, corrida.data) : null;
      if (idadeMeses !== null) idadeMeses = arred2(idadeMeses);
      var faixa = G.motor.faixaEtaria(idadeMeses);
      var cio = ficha && ficha.cio ? ficha.cio : null;
      var diasCio = cio && corrida.data ? u.diasEntre(cio, corrida.data) : null;
      var semanasDesdeCio = diasCio !== null && diasCio >= 0 ? arred2(diasCio / 7) : null;
      var posPP = postPick.indexOf(trap);
      return {
        trap: trap,
        dogId: dogId,
        nome: vago ? null : (cor.nome || (ficha && ficha.nome) || 'Galgo ' + trap),
        fora: fora,
        motivoFora: motivoFora,
        sexo: sexo,
        idadeMeses: idadeMeses,
        faixaEtaria: faixa,
        peso: null, pesoDelta: null, diasParado: null,
        cio: cio, semanasDesdeCio: semanasDesdeCio,
        nComp: 0, nTotal: 0, fonteTempo: 'sem base',
        base: null, mu: null, sigma: null, ajustes: [],
        melhor: null, mediaUlt3: null, ultimo: null, tendencia: null,
        splitMed: null, nSplit: 0, posCurva1: null, lider: { n: 0, de: 0 },
        estilo: null, trapCoerente: null,
        problemasRecentes: { n: 0, de: 0 },
        consistencia: null,
        gradeAnterior: null, movimentoGrade: null,
        vitorias: { n: 0, de: 0 }, top3: { n: 0, de: 0 },
        recMed: null, desgasteMed: null, nDesgaste: 0, fumante: false, forteFim: false, posMedRecente: null,
        rp: {
          previsao: positivo(cor.previsaoRP),
          spPrev: cor.spPrev || null,
          spPrevDec: positivo(cor.spPrevDec),
          comentario: cor.comentario || null,
          topSpeed: positivo(cor.topSpeed),
          noPostPick: posPP >= 0 && posPP < 3 ? posPP + 1 : null
        },
        pVencer: 0, pTop2: 0, pTop3: 0, posMedia: null, oddJusta: null, oddTop3: null, rank: null,
        etiquetas: [],
        dadosFracos: true, motivoFraco: vago ? null : 'forma não capturada',
        _cor: cor, _ficha: ficha
      };
    }

    var caes = corredores.map(montarBasico);

    if ((!temFonteForm && !algumComRun) || !corredores.length) {
      caes.forEach(function (d) { delete d._cor; delete d._ficha; });
      return {
        raceId: raceId,
        ok: false,
        falta: 'form',
        avisos: [],
        confianca: { nivel: 'baixa', pontos: 0, motivos: ['Falta capturar a aba Form desta corrida'] },
        pista: corrida.pista || null,
        distancia: distNum,
        grade: corrida.grade || null,
        classeDist: classeDist,
        caes: caes,
        matriz: {},
        ranking: [],
        ritmo: [],
        melhoresConfrontos: []
      };
    }

    // Roda _prever para cada corredor com dogId
    var prevPorTrap = {};
    var paisDaPista = function (pid) {
      if (!pid || typeof acesso.pista !== 'function') return null;
      var p = acesso.pista(pid);
      return p && p.pais ? p.pais : null;
    };

    // Detecta corrida Handicap (HP) de UK e Irlanda (nunca Austrália)
    var temAlgumHpPositivo = caes.some(function (d) {
      return !d.fora && d._cor && typeof d._cor.handicapM === 'number' && isFinite(d._cor.handicapM) && d._cor.handicapM > 0;
    });
    var ehHpUkIe = paisCorrida !== 'AUS' && !!(corrida.handicap || /^HP\b/i.test(String(corrida.grade || '').trim()) || temAlgumHpPositivo);

    caes.forEach(function (d) {
      if (!d.dogId) return;
      var cor = d._cor;
      var pr = _prever(d._ficha, runsPorCao[d.dogId] || [], {
        raceId: raceId,
        pistaId: corrida.pistaId,
        dist: distNum,
        tipo: corrida.tipo || 'F',
        grade: corrida.grade || null,
        data: corrida.data || null,
        inicio: corrida.inicio !== undefined ? corrida.inicio : null,
        trap: d.trap,
        pais: paisCorrida,
        previsaoRP: cor.previsaoRP,
        brt: cor.brt,
        semente: cor.semente,
        aceitarRunsHp: ehHpUkIe,
        parDaCategoria: acesso.parDaCategoria,
        paisDaPista: paisDaPista
      });
      prevPorTrap[d.trap] = pr;
      d.peso = pr.peso; d.pesoDelta = pr.pesoDelta; d.diasParado = pr.diasParado;
      d.nComp = pr.nComp; d.nTotal = pr.nTotal; d.fonteTempo = pr.fonteTempo;
      d.base = pr.base; d.mu = pr.mu; d.sigma = pr.sigma; d.ajustes = pr.ajustes;
      d.melhor = pr.melhor; d.mediaUlt3 = pr.mediaUlt3; d.ultimo = pr.ultimo; d.tendencia = pr.tendencia;
      d.splitMed = pr.splitMed; d.nSplit = pr.nSplit; d.posCurva1 = pr.posCurva1; d.lider = pr.lider;
      d.estilo = pr.estilo; d.trapCoerente = pr.trapCoerente;
      d.problemasRecentes = pr.problemasRecentes; d.consistencia = pr.consistencia;
      d.gradeAnterior = pr.gradeAnterior; d.movimentoGrade = pr.movimentoGrade;
      d.vitorias = pr.vitorias; d.top3 = pr.top3;
      d.dadosFracos = pr.dadosFracos; d.motivoFraco = pr.motivoFraco;
      var runsCao = runsPorCao[d.dogId] || [];
      var compR = runsCao.filter(function (r0) {
        return r0 && !r0.trial && String(r0.pistaId) === String(corrida.pistaId) && distNum && Math.abs((r0.dist || 0) - distNum) <= 10;
      }).slice(0, 6);
      var rrComp = resumoRuns(compR);
      var rrBase = rrComp.nDesgaste >= 2 ? rrComp : resumoRuns(runsCao.slice(0, 6));
      d.recMed = rrBase.recMed;
      d.desgasteMed = rrBase.desgasteMed;
      d.nDesgaste = rrBase.nDesgaste;
      d.fumante = rrBase.fumante;
      d.forteFim = rrBase.forteFim;
      d.posMedRecente = rrComp.posMed !== null ? rrComp.posMed : rrBase.posMed;
    });

    // Metodologia Austrália (Pilares 1 e 3): hierarquia Nível 1/2/3 para quem não correu na pista atual + adaptação regional (Inside 1–3, Middle 4–5, Outside 6–8)
    var ativos = caes.filter(function (d) { return !d.fora; });
    if (paisCorrida === 'AUS' && ativos.length > 0) {
      var ehRetaHoje = /straight|healesville|capalaba/i.test(String(corrida.pistaId || corrida.pista || ''));
      var vencsHoje = [];
      ativos.forEach(function (d) {
        (runsPorCao[d.dogId] || []).forEach(function (r0) {
          if (r0 && !r0.trial && String(r0.pistaId) === String(corrida.pistaId) && distNum && Math.abs((r0.dist || 0) - distNum) <= 10 && r0.tempoVenc > 0) {
            vencsHoje.push(r0.tempoVenc);
          }
        });
      });
      var musN1 = ativos.filter(function (d) { return d.nComp > 0 && typeof d.mu === 'number' && isFinite(d.mu); }).map(function (d) { return d.mu; });
      var refVencAus = vencsHoje.length >= 2 ? u.mediana(vencsHoje)
        : musN1.length ? (u.mediana(musN1) - 0.28)
        : (tempoTipicoDist(distNum) - 0.25);

      var regiaoBox = function (bx) { return bx >= 1 && bx <= 3 ? 'inside' : bx >= 4 && bx <= 5 ? 'middle' : bx >= 6 && bx <= 8 ? 'outside' : null; };
      var rotReg = { inside: 'Inside (1–3)', middle: 'Middle (4–5)', outside: 'Outside (6–8)' };

      ativos.forEach(function (d) {
        var rAnt = (runsPorCao[d.dogId] || []).filter(function (x) { return x && !x.trial && x.estado !== 'nr'; });

        // Nível 2 e Nível 3 quando o galgo nunca correu nesta pista+distância (ou só tinha par genérico)
        if ((d.nComp || 0) === 0 && rAnt.length > 0 && distNum) {
          var comRelogio = rAnt.filter(function (x) { return x.calc > 0 && x.tempoVenc > 0; });
          var runsN2 = comRelogio.filter(function (x) {
            var ehRetaRun = /straight|healesville|capalaba/i.test(String(x.pistaId || x.pista || ''));
            return ehRetaRun === ehRetaHoje && Math.abs((x.dist || 0) - distNum) <= 25;
          });
          if (runsN2.length > 0) {
            var deltas2 = runsN2.slice(0, 5).map(function (x) { return u.clamp(x.calc - x.tempoVenc, -0.35, 1.40); });
            var dm2 = u.mediana(deltas2);
            d.base = arred3(refVencAus + dm2);
            d.mu = arred3(d.base + 0.07);
            d.sigma = arred3(u.clamp(1.25 * (SIGMA_BASE[classeDist] || 0.31), 0.20, 0.65));
            d.fonteTempo = 'nível 2 (mesma distância em outra pista)';
            d.dadosFracos = runsN2.length < 2;
            d.motivoFraco = 'estreante na pista; comparado por Nível 2 (' + runsN2.length + (runsN2.length === 1 ? ' corrida' : ' corridas') + ' na mesma distância em outra pista)';
            d.ajustes = [{ chave: 'nivel2_aus', seg: 0.07, texto: 'cautela de estreia na pista (Nível 2)' }];
          } else if (comRelogio.length > 0) {
            var deltas3 = comRelogio.slice(0, 5).map(function (x) {
              var fator = x.dist > 0 ? (distNum / x.dist) : 1;
              return u.clamp((x.calc - x.tempoVenc) * fator, -0.25, 1.50);
            });
            var dm3 = u.mediana(deltas3);
            d.base = arred3(refVencAus + dm3);
            d.mu = arred3(d.base + 0.14);
            d.sigma = arred3(u.clamp(1.48 * (SIGMA_BASE[classeDist] || 0.31), 0.24, 0.65));
            d.fonteTempo = 'nível 3 (outra pista e distância — cautela)';
            d.dadosFracos = true;
            d.motivoFraco = 'sem corridas na pista ou distância equivalente; comparado por Nível 3 com cautela';
            d.ajustes = [{ chave: 'nivel3_aus', seg: 0.14, texto: 'cautela elevada: outra pista e distância (Nível 3)' }];
          }
        }

        // Pilar 1: adaptação histórica por região de traps (Inside 1–3, Middle 4–5, Outside 6–8) combinando tempos e colocações
        if (typeof d.mu === 'number' && isFinite(d.mu)) {
          var regHoje = regiaoBox(d.trap);
          if (regHoje) {
            var accR = { inside: [], middle: [], outside: [] };
            rAnt.forEach(function (x) {
              var rg = regiaoBox(x.trap);
              if (!rg) return;
              var dv = (x.calc > 0 && x.tempoVenc > 0) ? u.clamp(x.calc - x.tempoVenc, -0.35, 1.50)
                : (typeof x.pos === 'number' && x.pos >= 1) ? 0.11 * (x.pos - 1) : null;
              if (dv === null) return;
              var penPos = (typeof x.pos === 'number' && x.pos >= 1) ? 0.05 * (x.pos - 3.5) : 0;
              accR[rg].push(dv + penPos);
            });
            var indReg = {};
            ['inside', 'middle', 'outside'].forEach(function (rg) {
              indReg[rg] = accR[rg].length ? { n: accR[rg].length, ind: u.media(accR[rg]) } : { n: 0, ind: null };
            });
            var melhorRg = null;
            ['inside', 'middle', 'outside'].forEach(function (rg) {
              if (indReg[rg].n >= 2 && (melhorRg === null || indReg[rg].ind < indReg[melhorRg].ind)) melhorRg = rg;
            });
            var stHoje = indReg[regHoje];
            if (stHoje.n >= 2 && stHoje.ind <= 0.24 && (!melhorRg || regHoje === melhorRg || (stHoje.ind - indReg[melhorRg].ind) <= 0.08)) {
              d.mu = arred3(d.mu - 0.045);
              d.trapCoerente = true;
              d.ajustes.push({ chave: 'trap_aus', seg: -0.045, texto: 'adaptado à faixa ' + rotReg[regHoje] });
            } else if (melhorRg && melhorRg !== regHoje && indReg[melhorRg].n >= 3 && indReg[melhorRg].ind <= 0.28) {
              var caiNaRegiao = stHoje.n >= 2 && (stHoje.ind - indReg[melhorRg].ind) >= 0.16;
              var extremoOpostoSemHist = stHoje.n === 0 && indReg[melhorRg].n >= 4 &&
                ((melhorRg === 'inside' && regHoje === 'outside') || (melhorRg === 'outside' && regHoje === 'inside'));
              if (caiNaRegiao || extremoOpostoSemHist) {
                d.mu = arred3(d.mu + 0.055);
                d.trapCoerente = false;
                d.ajustes.push({ chave: 'trap_aus', seg: 0.055, texto: 'fora da zona habitual (' + rotReg[melhorRg] + ' → ' + rotReg[regHoje] + ')' });
              }
            }
          }
        }
      });
    }

    // Física e dinâmica de Handicap (HP — exclusivamente UK e Irlanda) quando há marcas escalonadas reais
    if (ehHpUkIe && ativos.length > 0) {
      var marcasValidasHp = [];
      caes.forEach(function (d) {
        var hm = d._cor && typeof d._cor.handicapM === 'number' && isFinite(d._cor.handicapM) && d._cor.handicapM >= 0 ? d._cor.handicapM : null;
        d.handicapM = hm;
        d.distEfetiva = (hm !== null && distNum && distNum > hm) ? (distNum - hm) : distNum;
        d.muDistCheia = (typeof d.mu === 'number' && isFinite(d.mu)) ? d.mu : null;
        if (!d.fora && hm !== null) marcasValidasHp.push(hm);
      });
      var temEscalonamentoHp = distNum && distNum >= 200 && marcasValidasHp.length >= 2 &&
        Math.max.apply(null, marcasValidasHp) > 0 &&
        Math.max.apply(null, marcasValidasHp) !== Math.min.apply(null, marcasValidasHp);

      if (temEscalonamentoHp) {
        ativos.forEach(function (d) {
          if (d.mu === null || !isFinite(d.mu) || d.handicapM === null) return;
          var credHp = d.handicapM > 0 ? arred3(-0.076 * d.handicapM) : 0;
          var nFrente = 0, nMesmaLinhaRls = 0, nColadosCruzando = 0;
          ativos.forEach(function (o) {
            if (o.trap === d.trap || o.handicapM === null) return;
            var difM = o.handicapM - d.handicapM;
            if (difM >= 2) {
              nFrente++;
              if (difM <= 14 && d.estilo === 'rails' && (o.estilo === 'rails' || o.trap <= 2)) nMesmaLinhaRls++;
            }
            if (Math.abs(difM) <= 2 && Math.abs(o.trap - d.trap) === 1) {
              if ((o.trap > d.trap && o.estilo === 'rails') || (o.trap < d.trap && o.estilo === 'aberto')) nColadosCruzando++;
            }
          });

          var ajTraf = 0, motivosTraf = [];
          if (nFrente === 0 && d.handicapM >= 6) {
            if (d.fumante) {
              ajTraf += 0.08;
              motivosTraf.push('cede terreno no trecho final apesar da vantagem inicial');
            } else if ((d.posCurva1 !== null && d.posCurva1 <= 2.5) || (d.lider && d.lider.n >= 1)) {
              ajTraf -= 0.05;
              motivosTraf.push('pista limpa na frente para sustentar a vantagem');
            } else {
              ajTraf -= 0.02;
              motivosTraf.push('larga na ponta do escalonamento sem tráfego à frente');
            }
          } else if (nFrente > 0) {
            var ehRecForte = (d.recMed !== null && d.recMed >= 0.8) || d.forteFim;
            ajTraf += nFrente * (ehRecForte ? 0.020 : 0.032);
            motivosTraf.push('precisa ultrapassar ' + nFrente + (nFrente === 1 ? ' galgo' : ' galgos') + ' à frente');
            if (d.estilo === 'rails' && nMesmaLinhaRls >= 1) {
              ajTraf += 0.055;
              motivosTraf.push('risco de bloqueio interno na cerca');
            } else if (d.estilo === 'aberto' && nFrente >= 3) {
              ajTraf -= 0.015;
              motivosTraf.push('faixa externa com menor risco de fechamento');
            }
            if (nFrente >= 3 && typeof d.sigma === 'number' && isFinite(d.sigma)) {
              d.sigma = u.clamp(arred3(d.sigma * 1.08), 0.15, 0.65);
            }
          }
          if (nColadosCruzando >= 1) {
            ajTraf += 0.030;
            motivosTraf.push('disputa de espaço imediata rumo à 1ª curva');
          }

          if (credHp !== 0) {
            d.mu = arred3(d.mu + credHp);
            d.ajustes.push({ chave: 'handicap_m', seg: credHp, texto: 'vantagem de largada R' + d.handicapM + 'm (percorre ' + d.distEfetiva + ' m)' });
          }
          if (Math.abs(ajTraf) >= 0.01) {
            var segTr = arred3(ajTraf);
            d.mu = arred3(d.mu + segTr);
            d.ajustes.push({ chave: 'dinamica_hp', seg: segTr, texto: motivosTraf.join('; ') });
          }
        });
      }
    }

    // Resolve "sem base" (mu === null) nos cães que vão correr (10.5c)
    var musConhecidos = ativos.filter(function (d) { return typeof d.mu === 'number' && isFinite(d.mu); }).map(function (d) { return d.mu; });
    var medOutros = musConhecidos.length ? u.mediana(musConhecidos) : tempoTipicoDist(distNum);
    ativos.forEach(function (d) {
      if (d.mu === null || !isFinite(d.mu)) {
        d.base = arred3(medOutros);
        d.mu = arred3(medOutros + 0.10);
        d.ajustes = [{ chave: 'poucos_dados', seg: 0.10, texto: 'sem histórico na pista; estimado pela mediana da corrida' }];
        if (!d.sigma || !isFinite(d.sigma)) d.sigma = u.clamp(2.0 * (SIGMA_BASE[classeDist] || 0.31), 0.15, 0.65);
        d.fonteTempo = 'sem base';
        d.dadosFracos = true;
        if (!d.motivoFraco) d.motivoFraco = 'sem histórico nem referência nesta pista e distância';
      }
    });

    // Simulação de Monte Carlo (semente derivada de raceId + traps fora ordenados; AUS aplica FATOR_SIGMA_SIM_AUS sem alterar mu)
    var trapsFora = caes.filter(function (d) { return d.fora; }).map(function (d) { return d.trap; }).sort(function (a, b) { return a - b; });
    var sementeTxt = raceId + '|' + trapsFora.join(',') + '|' + ativos.map(function (d) { return d.trap; }).join(',');
    var fatorAusCfg = typeof G.motor.FATOR_SIGMA_SIM_AUS === 'number' && isFinite(G.motor.FATOR_SIGMA_SIM_AUS) && G.motor.FATOR_SIGMA_SIM_AUS > 0
      ? G.motor.FATOR_SIGMA_SIM_AUS
      : FATOR_SIGMA_SIM_AUS;
    var fatorSigmaSim = paisCorrida === 'AUS' ? fatorAusCfg : 1;
    var sim = simularCorrida(ativos, sementeTxt, corrida._pNaoCompleta, fatorSigmaSim);

    ativos.forEach(function (d, idx) {
      d.pVencer = sim.pVencer[idx];
      d.pTop2 = sim.pTop2[idx];
      d.pTop3 = sim.pTop3[idx];
      d.posMedia = sim.posMedia[idx];
      d.oddJusta = arred2(1 / Math.max(0.005, d.pVencer));
      d.oddTop3 = arred2(1 / Math.max(0.005, d.pTop3));
    });

    // Ranking por pVencer desc (desempate: menor mu, menor trap)
    var ordRank = ativos.slice().sort(function (a, b) {
      return b.pVencer - a.pVencer || a.mu - b.mu || a.trap - b.trap;
    });
    ordRank.forEach(function (d, idx) { d.rank = idx + 1; });
    var ranking = ordRank.map(function (d) { return d.trap; });

    // Etiquetas (10.8)
    var menorMu = ativos.length ? Math.min.apply(null, ativos.map(function (d) { return d.mu; })) : null;
    ativos.forEach(function (d) {
      var pr = prevPorTrap[d.trap] || { nOficiaisComp: 0, janelaEstendida: false, oficiaisRecentes: [] };
      d.etiquetas = montarEtiquetas(d, pr, menorMu !== null && d.mu === menorMu);
    });

    // Ritmo: posição média na 1ª curva asc; desempate splitMed asc; sem dado vai para o fim
    var ordRitmo = ativos.slice().sort(function (a, b) {
      var hasA = a.posCurva1 !== null ? 0 : 1, hasB = b.posCurva1 !== null ? 0 : 1;
      if (hasA !== hasB) return hasA - hasB;
      if (a.posCurva1 !== null && b.posCurva1 !== null && a.posCurva1 !== b.posCurva1) return a.posCurva1 - b.posCurva1;
      var spA = a.splitMed !== null ? a.splitMed : 999, spB = b.splitMed !== null ? b.splitMed : 999;
      if (spA !== spB) return spA - spB;
      return a.trap - b.trap;
    });
    var ritmo = ordRitmo.map(function (d) { return d.trap; });

    // Melhores confrontos: pares únicos ordenados por |p - 0.5| desc, com `a` sendo o favorito
    var melhoresConfrontos = [], i, j;
    for (i = 0; i < ativos.length; i++) {
      for (j = i + 1; j < ativos.length; j++) {
        var ta = ativos[i].trap, tb = ativos[j].trap;
        var pab = sim.matriz[ta][tb];
        if (pab >= 0.5) melhoresConfrontos.push({ a: ta, b: tb, p: pab, difMu: ativos[j].mu - ativos[i].mu });
        else melhoresConfrontos.push({ a: tb, b: ta, p: sim.matriz[tb][ta], difMu: ativos[i].mu - ativos[j].mu });
      }
    }
    melhoresConfrontos.sort(function (x, y) {
      return y.p - x.p || y.difMu - x.difMu || x.a - y.a || x.b - y.b;
    });
    melhoresConfrontos = melhoresConfrontos.map(function (m) { return { a: m.a, b: m.b, p: m.p }; });

    // Avisos curtos em PT-BR
    var avisos = [];
    var trapsVagos = caes.filter(function (d) { return d.motivoFora === 'vago'; }).map(function (d) { return d.trap; });
    if (trapsVagos.length === 1) avisos.push('Trap ' + trapsVagos[0] + ' vago');
    else if (trapsVagos.length > 1) avisos.push('Traps ' + trapsVagos.join(', ') + ' vagos');

    var trapsRetirados = caes.filter(function (d) { return d.motivoFora === 'retirado por você'; }).map(function (d) { return d.trap; });
    if (trapsRetirados.length === 1) avisos.push('Trap ' + trapsRetirados[0] + ' retirado por você');
    else if (trapsRetirados.length > 1) avisos.push('Traps ' + trapsRetirados.join(', ') + ' retirados por você');

    var nSemComp = ativos.filter(function (d) { return d.nComp === 0; }).length;
    var nPoucas = ativos.filter(function (d) { return d.nComp > 0 && d.nComp < 3; }).length;
    if (nSemComp > 0) avisos.push((nSemComp === 1 ? '1 galgo' : nSemComp + ' galgos') + ' sem corridas nesta pista e distância');
    if (nPoucas > 0) avisos.push((nPoucas === 1 ? '1 galgo' : nPoucas + ' galgos') + ' com menos de 3 corridas comparáveis');
    if (corrida.handicap) avisos.push('Handicap: os galgos largam de marcas diferentes');
    if (corrida.tipo === 'H') avisos.push('Corrida com barreiras');

    var confianca = calcularConfianca(corrida, ativos, prevPorTrap);

    caes.forEach(function (d) { delete d._cor; delete d._ficha; });

    return {
      raceId: raceId,
      ok: ativos.length > 0,
      falta: ativos.length > 0 ? null : 'form',
      avisos: avisos,
      confianca: confianca,
      pista: corrida.pista || null,
      distancia: distNum,
      grade: corrida.grade || null,
      classeDist: classeDist,
      caes: caes,
      matriz: sim.matriz,
      ranking: ranking,
      ritmo: ritmo,
      melhoresConfrontos: melhoresConfrontos
    };
  }

  // =====================================================================================
  // CONFRONTO A × B (`explicar`, seção 6 do contrato e docs/tarefas/modelo.md)
  // =====================================================================================

  function descreverFonteCurta(d) {
    if (d.nComp > 0) {
      if (d.motivoFraco && /só trials/.test(d.motivoFraco)) {
        return d.nComp + (d.nComp === 1 ? ' trial na pista' : ' trials na pista');
      }
      return d.nComp + (d.nComp === 1 ? ' corrida na pista' : ' corridas na pista');
    }
    return d.fonteTempo || 'sem base';
  }

  function ehNum(x) { return typeof x === 'number' && isFinite(x); }
  function numOuNull(x) { return ehNum(x) ? x : null; }
  function parContagem(o) {
    return o && typeof o === 'object' && ehNum(o.n) && ehNum(o.de) ? { n: o.n, de: o.de } : { n: 0, de: 0 };
  }
  function caoSeguroExplicar(d, trapPadrao) {
    var tr = d && ehNum(d.trap) ? d.trap : (trapPadrao || 1);
    if (!d || typeof d !== 'object') {
      return {
        trap: tr, dogId: null, nome: 'Trap ' + tr, fora: true, mu: 30, sigma: 0.35,
        nComp: 0, fonteTempo: 'sem base', mediaUlt3: null, melhor: null, ultimo: null,
        consistencia: null, splitMed: null, posCurva1: null, idadeMeses: null, faixaEtaria: null,
        tendencia: null, gradeAnterior: null, movimentoGrade: null, estilo: null, trapCoerente: null,
        diasParado: null, peso: null, pesoDelta: null,
        desgasteMed: null, recMed: null, fumante: false, forteFim: false,
        lider: { n: 0, de: 0 }, problemasRecentes: { n: 0, de: 0 }, vitorias: { n: 0, de: 0 }, top3: { n: 0, de: 0 },
        rp: {}, dadosFracos: true, motivoFraco: 'sem base'
      };
    }
    return {
      trap: tr,
      dogId: d.dogId || null,
      nome: d.nome || ('Trap ' + tr),
      fora: !!d.fora,
      mu: numOuNull(d.mu),
      sigma: ehNum(d.sigma) && d.sigma > 0 ? d.sigma : 0.35,
      nComp: ehNum(d.nComp) ? d.nComp : 0,
      fonteTempo: d.fonteTempo || 'sem base',
      mediaUlt3: numOuNull(d.mediaUlt3),
      melhor: numOuNull(d.melhor),
      ultimo: numOuNull(d.ultimo),
      consistencia: numOuNull(d.consistencia),
      splitMed: numOuNull(d.splitMed),
      posCurva1: numOuNull(d.posCurva1),
      idadeMeses: numOuNull(d.idadeMeses),
      faixaEtaria: d.faixaEtaria || null,
      tendencia: numOuNull(d.tendencia),
      gradeAnterior: d.gradeAnterior || null,
      movimentoGrade: d.movimentoGrade || null,
      estilo: d.estilo || null,
      trapCoerente: typeof d.trapCoerente === 'boolean' ? d.trapCoerente : null,
      diasParado: numOuNull(d.diasParado),
      peso: numOuNull(d.peso),
      pesoDelta: numOuNull(d.pesoDelta),
      desgasteMed: numOuNull(d.desgasteMed),
      recMed: numOuNull(d.recMed),
      fumante: !!d.fumante,
      forteFim: !!d.forteFim,
      lider: parContagem(d.lider),
      problemasRecentes: parContagem(d.problemasRecentes),
      vitorias: parContagem(d.vitorias),
      top3: parContagem(d.top3),
      rp: d.rp && typeof d.rp === 'object' ? d.rp : {},
      dadosFracos: !!d.dadosFracos,
      motivoFraco: d.motivoFraco || null
    };
  }

  function explicar(analise, trapA, trapB) {
    analise = analise && typeof analise === 'object' ? analise : { caes: [], matriz: {} };
    var ta = u.num(trapA), tb = u.num(trapB);
    var origA = null, origB = null, i;
    var lista = Array.isArray(analise.caes) ? analise.caes : [];
    for (i = 0; i < lista.length; i++) {
      if (lista[i] && lista[i].trap === ta) origA = lista[i];
      if (lista[i] && lista[i].trap === tb) origB = lista[i];
    }
    var A = caoSeguroExplicar(origA, ta || 1);
    var B = caoSeguroExplicar(origB, tb || 2);

    var pA = analise.matriz && analise.matriz[A.trap] && typeof analise.matriz[A.trap][B.trap] === 'number'
      ? analise.matriz[A.trap][B.trap]
      : 0.5;
    if (A.trap === B.trap) pA = 0.5;
    var pB = arred3(1 - pA);
    pA = arred3(1 - pB);
    var oddJustaA = arred2(1 / Math.max(0.005, pA));
    var oddJustaB = arred2(1 / Math.max(0.005, pB));
    var muA = typeof A.mu === 'number' ? A.mu : null;
    var muB = typeof B.mu === 'number' ? B.mu : null;
    var vantagemSeg = muA !== null && muB !== null ? arred2(muB - muA) : 0;

    var veredito = Math.abs(pA - 0.5) < 0.05 ? 'equilibrado' : (pA > 0.5 ? 'A' : 'B');
    var ladoFav = pA >= 0.5 ? 'A' : 'B';
    var Fav = ladoFav === 'A' ? A : B;
    var Adv = ladoFav === 'A' ? B : A;
    var nomeA = A.nome || ('Trap ' + A.trap);
    var nomeB = B.nome || ('Trap ' + B.trap);
    var nomeFav = Fav.nome || ('Trap ' + Fav.trap);
    var nomeAdv = Adv.nome || ('Trap ' + Adv.trap);

    var fatores = [];
    function addFator(chave, nome, txtA, txtB, melhor, peso, texto, fraseFav, fraseContra) {
      fatores.push({
        chave: chave,
        nome: nome,
        a: txtA === null || txtA === undefined || txtA === '' ? '–' : String(txtA),
        b: txtB === null || txtB === undefined || txtB === '' ? '–' : String(txtB),
        melhor: melhor === 'A' || melhor === 'B' ? melhor : null,
        peso: u.clamp(arred3(peso || 0), 0, 1),
        texto: texto || nome,
        _fav: fraseFav || null,
        _contra: fraseContra || null
      });
    }

    // 1. Tempo esperado
    if (muA !== null && muB !== null) {
      var dMu = Math.abs(muB - muA);
      var mTempo = dMu < 0.01 ? null : muA < muB ? 'A' : 'B';
      var pTempo = dMu < 0.01 ? 0.02 : Math.min(1, dMu / 0.30);
      var txtTempo = mTempo === null ? 'Tempos esperados praticamente iguais'
        : (mTempo === 'A' ? nomeA : nomeB) + ' é ' + fmtSeg(dMu) + ' mais rápido no tempo esperado';
      var frTempo = dMu >= 0.03 ? ('Tempo esperado ' + fmtSeg(dMu) + ' melhor (' + fmtTempo(Fav.mu) + ' contra ' + fmtTempo(Adv.mu) + ').') : null;
      addFator('tempo', 'Tempo esperado', fmtTempo(muA) + ' s', fmtTempo(muB) + ' s', mTempo, pTempo, txtTempo, frTempo, null);
    }

    // 2. Média das 3 últimas, melhor tempo recente e última corrida
    function fatorTempoHist(chave, rotulo, va, vb, verboFav, fem) {
      if (va === null && vb === null) return;
      var adjRap = fem ? 'mais rápida' : 'mais rápido';
      var d = va !== null && vb !== null ? Math.abs(vb - va) : 0;
      var m = va !== null && vb !== null && d >= 0.02 ? (va < vb ? 'A' : 'B') : null;
      var peso = m ? 0.5 * Math.min(1, d / 0.30) : 0.03;
      var txt = m ? ((m === 'A' ? nomeA : nomeB) + ' tem ' + rotulo.toLowerCase() + ' ' + fmtSeg(d) + ' ' + adjRap) : (rotulo + ' sem vantagem clara');
      var vGanhador = m === 'A' ? va : vb, vPerdedor = m === 'A' ? vb : va;
      var fr = m && d >= 0.05 ? (verboFav + ' ' + fmtSeg(d) + ' ' + adjRap + ' (' + fmtTempo(vGanhador) + ' contra ' + fmtTempo(vPerdedor) + ').') : null;
      addFator(chave, rotulo, va !== null ? fmtTempo(va) + ' s' : '–', vb !== null ? fmtTempo(vb) + ' s' : '–', m, peso, txt, fr, fr);
    }
    fatorTempoHist('media3', 'Média das 3 últimas', A.mediaUlt3, B.mediaUlt3, 'Média das 3 últimas corridas', true);
    fatorTempoHist('melhor', 'Melhor tempo recente', A.melhor, B.melhor, 'Melhor tempo recente', false);
    fatorTempoHist('ultimo', 'Última corrida', A.ultimo, B.ultimo, 'Última corrida nesta pista', true);

    // 3. Regularidade
    if (A.consistencia !== null || B.consistencia !== null) {
      var ca = A.consistencia, cb = B.consistencia;
      var mReg = ca !== null && cb !== null && Math.abs(cb - ca) >= 0.04 ? (ca < cb ? 'A' : 'B') : null;
      var pReg = mReg ? Math.min(0.4, Math.abs(cb - ca) / 0.35 * 0.4) : 0.04;
      var cMenos = mReg === 'A' ? ca : cb, cMais = mReg === 'A' ? cb : ca;
      var txtReg = mReg ? ((mReg === 'A' ? nomeA : nomeB) + ' oscila menos entre uma corrida e outra') : 'Oscilação parecida nos tempos recentes';
      var frReg = mReg && Math.abs(cb - ca) >= 0.07 ? ('Mais regular nos tempos recentes (oscilação de ' + fmtTempo(cMenos) + ' s contra ' + fmtTempo(cMais) + ' s).') : null;
      addFator('regularidade', 'Regularidade', ca !== null ? '±' + fmtTempo(ca) + ' s' : '–', cb !== null ? '±' + fmtTempo(cb) + ' s' : '–', mReg, pReg, txtReg, frReg, frReg);
    }

    // 4. Trânsito recente
    if (A.problemasRecentes.de > 0 || B.problemasRecentes.de > 0) {
      var fa = A.problemasRecentes.de >= 2 ? A.problemasRecentes.n / A.problemasRecentes.de : null;
      var fb = B.problemasRecentes.de >= 2 ? B.problemasRecentes.n / B.problemasRecentes.de : null;
      var dPr = fa !== null && fb !== null ? Math.abs(fb - fa) : 0;
      var mPr = fa !== null && fb !== null && dPr >= 0.25 ? (fa < fb ? 'A' : 'B') : null;
      var pPr = mPr ? Math.min(0.5, dPr * 0.65) : 0.05;
      var gPr = mPr === 'A' ? A.problemasRecentes : B.problemasRecentes;
      var pPrAdv = mPr === 'A' ? B.problemasRecentes : A.problemasRecentes;
      var txtPr = mPr ? ((mPr === 'A' ? nomeA : nomeB) + ' encontrou menos trânsito nas últimas corridas') : 'Frequência parecida de trânsito recente';
      var frPr = mPr ? ('Teve trânsito em ' + gPr.n + ' das últimas ' + gPr.de + ' corridas; o adversário em ' + pPrAdv.n + ' de ' + pPrAdv.de + '.') : null;
      addFator('problemas', 'Trânsito recente',
        A.problemasRecentes.de ? A.problemasRecentes.n + ' de ' + A.problemasRecentes.de : '–',
        B.problemasRecentes.de ? B.problemasRecentes.n + ' de ' + B.problemasRecentes.de : '–',
        mPr, pPr, txtPr, frPr, frPr);
    }

    // 5a. Seccional típico (só quando os dois têm seccional na mesma pista+distância)
    if (A.splitMed !== null && B.splitMed !== null) {
      var dSp = Math.abs(B.splitMed - A.splitMed);
      var mSp = dSp >= 0.03 ? (A.splitMed < B.splitMed ? 'A' : 'B') : null;
      var pSp = mSp ? Math.min(0.4, dSp / 0.15 * 0.4) : 0.04;
      var spMelhor = mSp === 'A' ? A.splitMed : B.splitMed, spPior = mSp === 'A' ? B.splitMed : A.splitMed;
      var txtSp = mSp ? ((mSp === 'A' ? nomeA : nomeB) + ' tem seccional típico ' + fmtSeg(dSp) + ' mais rápido') : 'Seccional típico parecido';
      var frSp = mSp && dSp >= 0.05 ? ('Larga mais rápido no seccional (' + fmtTempo(spMelhor) + ' s contra ' + fmtTempo(spPior) + ' s).') : null;
      addFator('largada', 'Seccional típico', fmtTempo(A.splitMed) + ' s', fmtTempo(B.splitMed) + ' s', mSp, pSp, txtSp, frSp, frSp);
    }

    // 5b. 1ª curva
    if (A.posCurva1 !== null || B.posCurva1 !== null) {
      var c1a = A.posCurva1, c1b = B.posCurva1;
      var dC1 = c1a !== null && c1b !== null ? Math.abs(c1b - c1a) : 0;
      var mC1 = c1a !== null && c1b !== null && dC1 >= 0.5 ? (c1a < c1b ? 'A' : 'B') : null;
      var pC1 = mC1 ? Math.min(0.4, dC1 / 2.5 * 0.4) : 0.04;
      var txtC1A = c1a !== null ? c1a.toFixed(1) + 'º' + (A.lider.de ? ' (líder ' + A.lider.n + '/' + A.lider.de + ')' : '') : '–';
      var txtC1B = c1b !== null ? c1b.toFixed(1) + 'º' + (B.lider.de ? ' (líder ' + B.lider.n + '/' + B.lider.de + ')' : '') : '–';
      var gC1 = mC1 === 'A' ? A : B, pC1Adv = mC1 === 'A' ? B : A;
      var txtC1 = mC1 ? ((mC1 === 'A' ? nomeA : nomeB) + ' costuma contornar a 1ª curva mais à frente') : 'Posição parecida na 1ª curva';
      var frC1 = mC1 ? (gC1.lider.n >= 2 ? 'Costuma passar melhor na 1ª curva (liderou ' + gC1.lider.n + ' de ' + gC1.lider.de + '; média ' + gC1.posCurva1.toFixed(1) + 'º contra ' + pC1Adv.posCurva1.toFixed(1) + 'º).'
        : 'Passa mais à frente na 1ª curva (média ' + gC1.posCurva1.toFixed(1) + 'º contra ' + pC1Adv.posCurva1.toFixed(1) + 'º).') : null;
      addFator('curva1', '1ª curva', txtC1A, txtC1B, mC1, pC1, txtC1, frC1, frC1);
    }

    // 5c. Reta final / desgaste (fumante vs sustenta)
    if (A.desgasteMed !== null || B.desgasteMed !== null) {
      var fmtDesg = function (d) {
        if (d.desgasteMed === null) return '–';
        var s = (d.desgasteMed > 0 ? '+' : d.desgasteMed < 0 ? '−' : '') + Math.abs(d.desgasteMed).toFixed(1) + ' pos.';
        if (d.fumante) return s + ' (cede na reta)';
        if (d.forteFim) return s + ' (avança na reta)';
        return s;
      };
      var dDg = A.desgasteMed !== null && B.desgasteMed !== null ? Math.abs(B.desgasteMed - A.desgasteMed) : 0;
      var mDg = A.desgasteMed !== null && B.desgasteMed !== null && dDg >= 0.45 ? (A.desgasteMed < B.desgasteMed ? 'A' : 'B') : null;
      var pDg = mDg ? Math.min(0.32, dDg / 1.8 * 0.32) : 0.03;
      var gDg = mDg === 'A' ? A : B, pDgAdv = mDg === 'A' ? B : A;
      var txtDg = mDg ? ((mDg === 'A' ? nomeA : nomeB) + ' sustenta melhor a reta final') : 'Sustentação parecida na reta final';
      var frDg = mDg ? (pDgAdv.fumante
        ? ('Sustenta melhor até a linha; o adversário costuma ceder posições na reta final (+' + pDgAdv.desgasteMed.toFixed(1) + ' pos. em média).')
        : ('Melhor finalização na reta (' + fmtDesg(gDg) + ' contra ' + fmtDesg(pDgAdv) + ').')) : null;
      addFator('reta', 'Reta final / desgaste', fmtDesg(A), fmtDesg(B), mDg, pDg, txtDg, frDg, frDg);
    }

    // 6. Colocações recentes (forma)
    if (A.top3.de > 0 || B.top3.de > 0) {
      var scoreA = A.top3.de >= 2 ? (A.vitorias.n * 2 + A.top3.n) / (A.top3.de * 3) : null;
      var scoreB = B.top3.de >= 2 ? (B.vitorias.n * 2 + B.top3.n) / (B.top3.de * 3) : null;
      var dFm = scoreA !== null && scoreB !== null ? Math.abs(scoreB - scoreA) : 0;
      var mFm = scoreA !== null && scoreB !== null && dFm >= 0.18 ? (scoreA > scoreB ? 'A' : 'B') : null;
      var pFm = mFm ? Math.min(0.35, dFm * 0.55) : 0.03;
      var fmtCol = function (d) { return d.top3.de ? d.vitorias.n + ' vit, ' + d.top3.n + '/' + d.top3.de + ' top 3' : '–'; };
      var gFm = mFm === 'A' ? A : B;
      var frFm = mFm ? ('Melhores colocações recentes na distância (' + gFm.top3.n + ' top 3 em ' + gFm.top3.de + ', com ' + gFm.vitorias.n + (gFm.vitorias.n === 1 ? ' vitória' : ' vitórias') + ').') : null;
      addFator('forma', 'Colocações recentes', fmtCol(A), fmtCol(B), mFm, pFm, mFm ? ((mFm === 'A' ? nomeA : nomeB) + ' chegou mais vezes entre os primeiros') : 'Colocações recentes equilibradas', frFm, frFm);
    }

    // 7. Idade
    if (A.idadeMeses !== null || B.idadeMeses !== null) {
      var fmtId = function (d) { return d.idadeMeses !== null ? fmtIdade(d.idadeMeses) + (d.faixaEtaria ? ' (' + nomeFaixa(d.faixaEtaria) + ')' : '') : '–'; };
      var mId = null, pId = 0.03, frId = null;
      var vetA = A.faixaEtaria === 'veterano', vetB = B.faixaEtaria === 'veterano';
      var filEvA = A.faixaEtaria === 'filhote' && A.tendencia !== null && A.tendencia <= -0.05;
      var filEvB = B.faixaEtaria === 'filhote' && B.tendencia !== null && B.tendencia <= -0.05;
      if (vetA !== vetB) {
        mId = vetA ? 'B' : 'A';
        pId = 0.22;
        var vet = vetA ? A : B;
        frId = 'É mais jovem que o adversário, que já é veterano (' + fmtIdade(vet.idadeMeses) + ').';
      } else if (filEvA !== filEvB) {
        mId = filEvA ? 'A' : 'B';
        pId = 0.20;
        frId = 'É filhote e vem baixando seus tempos nas últimas corridas.';
      }
      addFator('idade', 'Idade', fmtId(A), fmtId(B), mId, pId, mId ? ('Fator idade favorece ' + (mId === 'A' ? nomeA : nomeB)) : 'Idades sem vantagem clara', frId, frId);
    }

    // 8. Categoria
    if (A.gradeAnterior || B.gradeAnterior) {
      var fmtCat = function (d) {
        if (!d.gradeAnterior) return '–';
        if (d.movimentoGrade === 'desce') return 'desce de ' + d.gradeAnterior + (analise.grade ? ' para ' + analise.grade : '');
        if (d.movimentoGrade === 'sobe') return 'sobe de ' + d.gradeAnterior + (analise.grade ? ' para ' + analise.grade : '');
        if (d.movimentoGrade === 'igual') return 'mantém ' + d.gradeAnterior;
        return 'vem de ' + d.gradeAnterior;
      };
      var valMov = function (m) { return m === 'desce' ? 1 : m === 'igual' ? 0 : m === 'sobe' ? -1 : null; };
      var vaM = valMov(A.movimentoGrade), vbM = valMov(B.movimentoGrade);
      var mCat = null, pCat = 0.03, frCat = null;
      if (vaM !== null && vbM !== null && vaM !== vbM && (A.movimentoGrade === 'desce' || B.movimentoGrade === 'desce')) {
        mCat = vaM > vbM ? 'A' : 'B';
        pCat = vaM - vbM !== 0 && Math.abs(vaM - vbM) >= 2 ? 0.28 : 0.20;
        var gCat = mCat === 'A' ? A : B;
        frCat = 'Desce de categoria hoje (vem de ' + gCat.gradeAnterior + (analise.grade ? ' para ' + analise.grade : '') + ').';
      }
      addFator('categoria', 'Categoria', fmtCat(A), fmtCat(B), mCat, pCat, mCat ? ((mCat === 'A' ? nomeA : nomeB) + ' vem de categoria mais forte') : 'Sem vantagem de mudança de categoria', frCat, frCat);
    }

    // 9. Trap e estilo
    if (A.estilo || B.estilo) {
      var fmtTrap = function (d) {
        var baseT = 'T' + d.trap;
        if (!d.estilo) return baseT;
        var est = 'corre ' + nomeEstilo(d.estilo);
        if (d.trapCoerente === true) return baseT + ', ' + est + ': combina';
        if (d.trapCoerente === false) return baseT + ', ' + est + ': contra o estilo';
        return baseT + ', ' + est;
      };
      var vTr = function (d) { return d.trapCoerente === true ? 1 : d.trapCoerente === false ? -1 : 0; };
      var tA = vTr(A), tB = vTr(B);
      var mTr = tA !== tB && (A.trapCoerente === false || B.trapCoerente === false || (A.trapCoerente === true && B.estilo) || (B.trapCoerente === true && A.estilo))
        ? (tA > tB ? 'A' : 'B') : null;
      var pTr = mTr ? (Math.abs(tA - tB) >= 2 ? 0.25 : 0.16) : 0.03;
      var gTr = mTr === 'A' ? A : B, pTrAdv = mTr === 'A' ? B : A;
      var frTr = mTr ? (pTrAdv.trapCoerente === false
        ? ('O adversário larga do trap ' + pTrAdv.trap + ', contra o seu estilo (' + nomeEstilo(pTrAdv.estilo) + ').')
        : ('Larga do trap ' + gTr.trap + ', alinhado ao seu estilo (' + nomeEstilo(gTr.estilo) + ').')) : null;
      addFator('trap', 'Trap e estilo', fmtTrap(A), fmtTrap(B), mTr, pTr, mTr ? ('Desenho de largada favorece ' + (mTr === 'A' ? nomeA : nomeB)) : 'Traps neutros para o estilo dos dois', frTr, frTr);
    }

    // 10. Dias sem correr
    if (A.diasParado !== null || B.diasParado !== null) {
      var paLongo = A.diasParado !== null && A.diasParado >= 29;
      var pbLongo = B.diasParado !== null && B.diasParado >= 29;
      var mPa = paLongo !== pbLongo ? (paLongo ? 'B' : 'A') : null;
      var pPa = mPa ? 0.26 : 0.02;
      var parado = paLongo ? A : B;
      var frPa = mPa ? ('Vem em ritmo ativo, enquanto o adversário volta de ' + parado.diasParado + ' dias sem correr.') : null;
      addFator('parado', 'Dias sem correr', A.diasParado !== null ? A.diasParado + ' dias' : '–', B.diasParado !== null ? B.diasParado + ' dias' : '–',
        mPa, pPa, mPa ? ((paLongo ? nomeA : nomeB) + ' volta de pausa longa') : 'Ambos em atividade recente', frPa, frPa);
    }

    // 11. Peso
    if (A.peso !== null || B.peso !== null) {
      var fmtP = function (d) {
        if (d.peso === null) return '–';
        var dl = d.pesoDelta !== null ? ' (' + (d.pesoDelta >= 0 ? '+' : '') + d.pesoDelta.toFixed(1) + ')' : '';
        return d.peso.toFixed(1) + ' kg' + dl;
      };
      var instA = A.pesoDelta !== null && Math.abs(A.pesoDelta) >= 1.0;
      var instB = B.pesoDelta !== null && Math.abs(B.pesoDelta) >= 1.0;
      var mPe = instA !== instB && A.pesoDelta !== null && B.pesoDelta !== null ? (instA ? 'B' : 'A') : null;
      var pPe = mPe ? 0.14 : 0.02;
      var inst = instA ? A : B;
      var frPe = mPe ? ('Peso estável; o adversário variou ' + (inst.pesoDelta > 0 ? '+' : '') + inst.pesoDelta.toFixed(1) + ' kg desde a última corrida.') : null;
      addFator('peso', 'Peso', fmtP(A), fmtP(B), mPe, pPe, mPe ? ((instA ? nomeA : nomeB) + ' teve variação brusca de peso') : 'Informativo (sem impacto direto no tempo)', frPe, frPe);
    }

    // 12. Base de dados
    var firmeza = function (d) { return d.dadosFracos ? 0 : Math.min(5, d.nComp); };
    var fA = firmeza(A), fB = firmeza(B);
    var mDados = Math.abs(fA - fB) >= 2 ? (fA > fB ? 'A' : 'B') : null;
    var pDados = mDados ? Math.min(0.30, Math.abs(fA - fB) * 0.07) : 0.03;
    var gDad = mDados === 'A' ? A : B, pDad = mDados === 'A' ? B : A;
    var frDad = mDados ? ('Base mais firme na pista (' + descreverFonteCurta(gDad) + ' contra ' + descreverFonteCurta(pDad) + ').') : null;
    addFator('dados', 'Base de dados', descreverFonteCurta(A), descreverFonteCurta(B), mDados, pDados,
      mDados ? ((mDados === 'A' ? nomeA : nomeB) + ' tem histórico mais confiável na pista') : 'Mesmo nível de histórico na pista', frDad, frDad);

    // 13. Racing Post (referência externa)
    var rpA = A.rp || {}, rpB = B.rp || {};
    if (rpA.previsao !== null || rpB.previsao !== null || rpA.spPrev || rpB.spPrev || rpA.noPostPick || rpB.noPostPick) {
      var fmtRP = function (rp) {
        var partes = [];
        if (rp.previsao !== null && rp.previsao !== undefined) partes.push(fmtTempo(rp.previsao) + ' s');
        if (rp.spPrev) partes.push('SP ' + rp.spPrev);
        if (rp.noPostPick) partes.push(rp.noPostPick + 'º Post Pick');
        return partes.length ? partes.join(' · ') : '–';
      };
      var mRP = null, pRP = 0.04;
      if (rpA.previsao && rpB.previsao && Math.abs(rpB.previsao - rpA.previsao) >= 0.04) {
        mRP = rpA.previsao < rpB.previsao ? 'A' : 'B';
        pRP = Math.min(0.35, Math.abs(rpB.previsao - rpA.previsao) / 0.30 * 0.35);
      } else if (rpA.spPrevDec && rpB.spPrevDec && Math.abs(rpB.spPrevDec - rpA.spPrevDec) >= 0.5) {
        mRP = rpA.spPrevDec < rpB.spPrevDec ? 'A' : 'B';
        pRP = 0.20;
      } else if (rpA.noPostPick && !rpB.noPostPick) {
        mRP = 'A'; pRP = 0.15;
      } else if (rpB.noPostPick && !rpA.noPostPick) {
        mRP = 'B'; pRP = 0.15;
      }
      var frRP = mRP ? ('O Racing Post também aponta para este lado (' + fmtRP(mRP === 'A' ? rpA : rpB) + ').') : null;
      addFator('rp', 'Previsão do Racing Post', fmtRP(rpA), fmtRP(rpB), mRP, pRP,
        mRP ? ('Referência externa do site aponta para ' + (mRP === 'A' ? nomeA : nomeB)) : 'Referência externa equilibrada', frRP, null);
    }

    fatores.sort(function (x, y) { return y.peso - x.peso; });

    // Monta `motivos` (3 a 5 frases coerentes com o lado favorito ou explicando o equilíbrio) e `ressalvas`
    var motivos = [], ressalvas = [];
    if (veredito === 'equilibrado') {
      var pctA = Math.round(pA * 100), pctB = 100 - pctA;
      motivos.push('Confronto praticamente empatado (' + pctA + '% contra ' + pctB + '%): os tempos esperados estão muito próximos (' + fmtTempo(muA) + ' s e ' + fmtTempo(muB) + ' s).');
      fatores.forEach(function (ft) {
        if (motivos.length < 3 && ft.chave !== 'tempo' && ft.chave !== 'rp' && ft.melhor && ft.peso >= 0.15 && ft._fav) {
          var quem = ft.melhor === 'A' ? nomeA : nomeB;
          motivos.push(quem + ': ' + ft._fav.charAt(0).toLowerCase() + ft._fav.slice(1));
        }
      });
      ressalvas.push('A diferença entre os dois é muito menor que a oscilação normal de um galgo de uma corrida para outra.');
    } else {
      fatores.forEach(function (ft) {
        if (ft.melhor === ladoFav && ft._fav && motivos.length < 5) {
          // Evita repetir 3 frases seguidas só sobre tempo bruto quando já falou do tempo esperado
          if ((ft.chave === 'ultimo' || ft.chave === 'melhor') && motivos.length >= 2) return;
          motivos.push(ft._fav);
        }
      });
      if (!motivos.length && muA !== null && muB !== null) {
        motivos.push(nomeFav + ' tem tempo esperado ligeiramente menor (' + fmtTempo(Fav.mu) + ' s contra ' + fmtTempo(Adv.mu) + ' s).');
      }
      if (motivos.length < 3) {
        if (Fav.sigma < Adv.sigma - 0.03) {
          motivos.push('Incerteza menor na estimativa (±' + fmtTempo(Fav.sigma) + ' s contra ±' + fmtTempo(Adv.sigma) + ' s de ' + nomeAdv + ').');
        }
        if (motivos.length < 3 && Fav.nComp >= 3) {
          motivos.push('Estimativa apoiada em ' + Fav.nComp + ' corridas recentes nesta pista e distância.');
        }
      }
      if (muA !== null && muB !== null && Math.abs(muB - muA) < 0.18) {
        ressalvas.push('A diferença de tempo esperado (' + fmtSeg(Math.abs(muB - muA)) + ') é menor que a oscilação normal de uma corrida para outra.');
      }
    }

    // Ressalvas de dados fracos e fatores contrários relevantes
    if (Fav.dadosFracos) {
      ressalvas.push(nomeFav + ' tem base fraca nesta pista (' + (Fav.motivoFraco || 'poucos dados') + ').');
    } else if (Fav.nComp <= 2) {
      ressalvas.push(nomeFav + ' tem apenas ' + Fav.nComp + (Fav.nComp === 1 ? ' corrida comparável' : ' corridas comparáveis') + ' na pista e distância.');
    }
    if (Adv.dadosFracos) {
      ressalvas.push(nomeAdv + ' tem poucos dados na distância, o que aumenta a margem de surpresa.');
    }

    fatores.forEach(function (ft) {
      if (veredito === 'equilibrado') return;
      if (ft.melhor && ft.melhor !== ladoFav && ft.peso >= 0.16 && ressalvas.length < 4) {
        if (ft.chave === 'rp') {
          var rpAdv = ladoFav === 'A' ? rpB : rpA;
          ressalvas.push('Diverge do Racing Post, que aponta ' + nomeAdv + (rpAdv.previsao ? ' (' + fmtTempo(rpAdv.previsao) + ' s)' : (rpAdv.spPrev ? ' (SP ' + rpAdv.spPrev + ')' : '')) + '.');
        } else if (ft._contra) {
          ressalvas.push('A favor de ' + nomeAdv + ': ' + ft._contra.charAt(0).toLowerCase() + ft._contra.slice(1));
        }
      }
    });

    if (!ressalvas.length) {
      ressalvas.push('Trânsito na primeira curva ou largada ruim podem inverter qualquer confronto.');
    }

    var fatoresLimpos = fatores.map(function (ft) {
      return { chave: ft.chave, nome: ft.nome, a: ft.a, b: ft.b, melhor: ft.melhor, peso: ft.peso, texto: ft.texto };
    });

    return {
      a: origA && typeof origA === 'object' ? origA : A,
      b: origB && typeof origB === 'object' ? origB : B,
      pA: pA,
      pB: pB,
      oddJustaA: oddJustaA,
      oddJustaB: oddJustaB,
      vantagemSeg: vantagemSeg,
      fatores: fatoresLimpos,
      motivos: motivos.slice(0, 5),
      ressalvas: ressalvas.slice(0, 4),
      veredito: veredito
    };
  }

  // =====================================================================================
  // DESCRIÇÃO HONESTA DO MODELO (`G.motor.sobre`, seção 10.9)
  // =====================================================================================

  var sobre = {
    versao: '1.0',
    resumo: [
      'Para cada galgo, o painel procura as até 5 últimas corridas oficiais na mesma pista e distância (tolerância de 5 m) nos últimos 4 meses, dando peso um pouco maior às mais recentes. Se faltarem corridas oficiais, estende a busca até 8 meses e completa com trials.',
      'Antes de tirar a média, o modelo desconta parte do atraso causado por toques e bloqueios registrados nas observações da corrida (de 0.18 s em um toque simples até 0.48 s em bloqueio, metade disso no sprint) e depois soma uma margem para o trânsito que pode acontecer hoje, além de pequenos ajustes quando o galgo volta de 29 dias ou mais parado (+0.10 s) ou larga de um trap oposto ao seu estilo (+0.03 s).',
      'Quando um galgo tem menos de 3 corridas na pista e distância (cerca de 38% dos inscritos num card típico), a estimativa é combinada com a previsão de tempo do próprio Racing Post e com o tempo típico da categoria guardada no painel, aumentando a faixa de incerteza.',
      'Com o tempo esperado e a incerteza de cada galgo, o painel simula 20 mil corridas (incluindo ~1,2% de chance de queda ou imprevisto grave) para calcular, de forma coerente entre si, a chance de vencer, de chegar no top 3 e de cada galgo bater qualquer outro no confronto direto (AvB).',
      'Na bancada de avaliação sem vazamento de futuro sobre as corridas capturadas (877 alvos previstos), o erro típico do tempo previsto foi de 0.256 s (erro absoluto médio de 0.200 s) e a faixa de ±1 desvio cobriu 70.7% dos resultados reais (70.5% nos galgos com ficha completa e 71.4% nos galgos só com o card).'
    ],
    parametros: [
      { nome: 'Janela de histórico', valor: 'até 5 corridas (120–240 dias)', explicacao: 'Mesma pista e distância (±5 m), peso 0.8^i da mais recente para a mais antiga; trials entram só se houver menos de 3 corridas oficiais (peso × 0.6).' },
      { nome: 'Desconto de trânsito passado', valor: '0.18 / 0.28 / 0.35 s (Blk 0.48 s)', explicacao: 'Por 1, 2 ou 3+ ocorrências na corrida passada; em sprints vale metade.' },
      { nome: 'Trânsito esperado hoje', valor: '0.04 a 0.12 s', explicacao: 'Custo médio esperado conforme a frequência com que o galgo se envolve em trânsito.' },
      { nome: 'Pausa longa (29+ dias)', valor: '+0.10 s', explicacao: 'Acréscimo cautelar no tempo esperado após 29 dias ou mais sem correr.' },
      { nome: 'Trap contra o estilo', valor: '+0.03 s', explicacao: 'Galgo de cerca interna largando dos traps 5–6, ou aberto largando dos traps 1–2.' },
      { nome: 'Incerteza base (desvio)', valor: '0.22 s (sprint) · 0.31 s (padrão) × 0.88', explicacao: 'Base por distância calibrada por fator global 0.88 na bancada (evita inflar em dobro com os multiplicadores de amostra curta, filhote e oscilação); piso 0.15 s e teto 0.65 s.' },
      { nome: 'Simulação da corrida', valor: '20.000 carreiras', explicacao: 'Monte Carlo com semente fixa da corrida e 1,2% de chance de imprevisto grave por galgo.' }
    ],
    limites: [
      'A amostra de calibração de base é do Reino Unido (1.187 corridas de 93 galgos, 89% dos alvos em Monmore): em outras pistas britânicas, em distâncias longas e nas corridas australianas (8 boxes) a incerteza real costuma ser maior.',
      'Não há evidência de que o modelo bata as casas de aposta: na bancada de confrontos passados, o modelo acertou 61.4% dos 118 pares do núcleo contra 67.8% do favorito do mercado (menor SP), e 60.3% contra 65.8% nos 190 pares totais (na calibração inicial de 83 pares foram 64% contra 71%). O valor do painel é organizar a leitura em segundos e mostrar onde a base é firme ou fraca.',
      'O tempo seccional recente não previu quem lidera na 1ª curva (acerto de 50% a 55% na calibração): por isso o painel mostra o retrospecto de largada, sem prometer quem vai pontear.',
      'Toques na largada, quedas, estado real do galgo no dia e pista mudando entre corridas são imprevisíveis; trate todas as probabilidades e odds justas como estimativas.'
    ]
  };

  G.motor.FATOR_SIGMA_SIM_AUS = FATOR_SIGMA_SIM_AUS;
  G.motor._prever = _prever;
  G.motor.ritmoRun = ritmoRun;
  G.motor.resumoRuns = resumoRuns;
  G.motor.analisar = analisar;
  G.motor.explicar = explicar;
  G.motor.sobre = sobre;
})(typeof window !== 'undefined' ? (window.G = window.G || {}) : (globalThis.G = globalThis.G || {}));
