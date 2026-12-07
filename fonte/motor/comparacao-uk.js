/* Protocolo de Comparação Técnica de Tempos — Galgo A × Galgo B (`G.motor.compararTemposUk`).
   Exclusivo para corridas do Reino Unido (UK / GB; Austrália utiliza `protocoloAus`).
   Regra principal: não analisa a colocação isoladamente — analisa o tempo registrado em relação
   à colocação, condições da corrida (going, categoria, tempo do vencedor), sequência histórica
   (tempo habitual vs pico isolado, consistência, frequência competitiva) e desempenho real
   (split, curvas, recuperação curva a curva, sustentação na reta e remarks verificados).
   Sem DOM, sem rede, sem inventar tempos nem prometer resultados. */
(function (G) {
  'use strict';
  var u = G.util;
  G.motor = G.motor || {};

  function arred2(x) { return Math.round(x * 100) / 100; }
  function arred3(x) { return Math.round(x * 1000) / 1000; }
  function ehNum(x) { return typeof x === 'number' && isFinite(x); }
  function fmtT(x) { return ehNum(x) && x > 0 ? x.toFixed(2) : '–'; }
  function fmtGoing(g) {
    if (!ehNum(g)) return 's/ going';
    if (g === 0) return 'going N';
    return 'going ' + (g > 0 ? '+' : '') + g;
  }
  function rotCao(trap, nome) { return '#' + trap + ' ' + (nome || ('Trap ' + trap)); }

  /** Verifica se a corrida pertence ao circuito UK (exclui Austrália e Irlanda). */
  function ehCorridaUk(corrida) {
    if (!corrida || typeof corrida !== 'object') return false;
    if (corrida.pais === 'AUS' || corrida.pais === 'IRE') return false;
    if (/^au:/i.test(String(corrida.pistaId || corrida.id || ''))) return false;
    return true;
  }

  function extrairCurvas(curvasTxt) {
    if (!curvasTxt || typeof curvasTxt !== 'string') return [];
    var m = curvasTxt.match(/[1-6]/g);
    return m ? m.map(Number) : [];
  }

  /** Regra estrita de recuperador: avança ao menos 1 posição em CADA curva sem devolver na chegada. */
  function avancouACadaCurva(cs, pos) {
    if (!Array.isArray(cs) || cs.length < 2 || typeof pos !== 'number' || pos < 1 || pos > 6) return false;
    if (cs[0] < 3) return false;
    for (var i = 1; i < cs.length; i++) {
      if (!(cs[i] <= cs[i - 1] - 1)) return false;
    }
    if (pos > cs[cs.length - 1]) return false;
    if (cs.length === 2 && cs[1] > 1 && !(pos <= cs[1] - 1)) return false;
    return true;
  }

  /** Calcula tendência cronológica (s/corrida); negativo = baixando tempos (evolução). */
  function tendenciaTempos(calcsRecentesPrimeiro) {
    var n = calcsRecentesPrimeiro.length;
    if (n < 3) return null;
    var xm = (n - 1) / 2, ym = u.media(calcsRecentesPrimeiro), num = 0, den = 0;
    for (var i = 0; i < n; i++) {
      var x = i;
      var y = calcsRecentesPrimeiro[n - 1 - i];
      num += (x - xm) * (y - ym);
      den += (x - xm) * (x - xm);
    }
    return den > 0 ? arred3(num / den) : 0;
  }

  /** Enriquecimento factual de uma corrida anterior sem inventar projeções. */
  function enriquecerRun(r, corrida, ehSprint) {
    var going = ehNum(r.going) ? r.going : null;
    var calc = ehNum(r.calc) && r.calc > 0 ? r.calc : null;
    var tempoBruto = calc !== null && going !== null ? arred2(calc - going / 100) : null;
    var vencCalc = null;
    if (ehNum(r.tempoVenc) && r.tempoVenc > 0) {
      vencCalc = arred2(r.tempoVenc + (going !== null ? going / 100 : 0));
    } else if (r.pos === 1 && calc !== null) {
      vencCalc = calc;
    }
    var deltaVenc = null;
    if (calc !== null && vencCalc !== null) {
      deltaVenc = arred2(Math.max(0, calc - vencCalc));
    } else if (r.pos === 1) {
      deltaVenc = 0;
    } else if (ehNum(r.corpos) && r.corpos >= 0) {
      deltaVenc = arred2(r.corpos * 0.08);
    }

    var lr = G.motor.remarks ? G.motor.remarks.ler(r.obs || '') : { limpa: true, largada: 'normal', problemas: [], tokens: [] };
    var nOc = G.motor.remarks && G.motor.remarks.ocorrencias ? G.motor.remarks.ocorrencias(lr) : 0;
    var temBlk = false;
    var resumoProb = [];
    (lr.problemas || []).forEach(function (pr) {
      if (pr && pr.base === 'Blk') temBlk = true;
      if (pr && pr.pt && resumoProb.indexOf(pr.pt) < 0) resumoProb.push(pr.pt);
    });
    var descTransito = nOc === 0 ? 0 : nOc === 1 ? 0.18 : nOc === 2 ? 0.28 : 0.35;
    if (temBlk && descTransito < 0.48) descTransito = 0.48;
    if (ehSprint) descTransito *= 0.5;

    var cs = extrairCurvas(r.curvas);
    var pos = typeof r.pos === 'number' && r.pos >= 1 && r.pos <= 6 ? r.pos : null;
    var c1 = cs.length ? cs[0] : null;
    var ultC = cs.length ? cs[cs.length - 1] : null;
    var recTotal = c1 !== null && pos !== null ? (c1 - pos) : null;
    var desgasteReta = ultC !== null && pos !== null ? (pos - ultC) : null;
    var recuperouCadaBend = avancouACadaCurva(cs, pos);

    var finalForte = false, finalFraco = false;
    var desconhecidos = [];
    (lr.tokens || []).forEach(function (tk) {
      if (tk.categoria === 'final') {
        if (tk.efeito === 'positivo') finalForte = true;
        else if (tk.efeito === 'negativo') finalFraco = true;
      }
      if (tk.categoria === 'outro' && tk.pt === tk.txt && tk.txt && desconhecidos.indexOf(tk.txt) < 0) {
        desconhecidos.push(tk.txt);
      }
    });

    var relClasse = (r.grade && corrida.grade && G.motor.grades)
      ? G.motor.grades.comparar(r.grade, corrida.grade, 'GB', 'GB')
      : null; // 'desce' => r.grade era MAIS FORTE que corrida.grade

    return {
      chave: r.chave || null,
      data: r.data || null,
      pistaId: r.pistaId ? String(r.pistaId) : null,
      pista: r.pista || null,
      dist: ehNum(r.dist) ? r.dist : null,
      trap: ehNum(r.trap) ? r.trap : null,
      grade: r.grade || null,
      relClasse: relClasse,
      pos: pos,
      calc: calc,
      going: going,
      tempoBruto: tempoBruto,
      vencCalc: vencCalc,
      deltaVenc: deltaVenc,
      split: ehNum(r.split) && r.split > 0 ? r.split : null,
      curvas: r.curvas || '',
      c1: c1,
      ultCurva: ultC,
      recTotal: recTotal,
      desgasteReta: desgasteReta,
      recuperouCadaBend: recuperouCadaBend,
      obs: r.obs || '',
      limpa: !!lr.limpa,
      largada: lr.largada || 'normal',
      problemasPt: resumoProb,
      descontoTransito: arred3(descTransito),
      finalForte: finalForte,
      finalFraco: finalFraco,
      desconhecidos: desconhecidos
    };
  }

  /** Extrai o perfil cronométrico, comparabilidade, histórico completo de carreira e desempenho real de um participante UK.
      Prioriza a página individual do galgo (todas as corridas registradas na carreira), dando peso maior às corridas mais recentes. */
  function inspecionarCaoCrono(corrida, caoAnalise, runsAnt, ehSprint, caoBanco, statsCao) {
    var pistaHoje = String(corrida.pistaId || '');
    var distHoje = u.num(corrida.distancia) || 0;
    var tipoHoje = corrida.tipo === 'H' ? 'H' : 'F';

    var carreira = (G.motor && typeof G.motor.resumoCarreiraCorrida === 'function')
      ? G.motor.resumoCarreiraCorrida(corrida, caoBanco || null, runsAnt, caoAnalise.trap, statsCao || null)
      : null;

    var ant = (Array.isArray(runsAnt) ? runsAnt : []).filter(function (r) {
      if (!r || typeof r !== 'object' || r.estado === 'nr') return false;
      if (corrida.id && !r.trial && r.raceId !== null && r.raceId !== undefined && String(r.raceId) === String(corrida.id)) return false;
      if (ehNum(corrida.inicio)) {
        if (!ehNum(r.inicio) || !(r.inicio < corrida.inicio)) return false;
        if (r.hora === '00:00' && corrida.data && typeof r.data === 'string' && r.data >= corrida.data) return false;
        return true;
      }
      if (corrida.data) {
        return typeof r.data === 'string' && r.data < corrida.data;
      }
      return false;
    }).sort(function (a, b) { return (b.inicio || 0) - (a.inicio || 0); });

    var oficiais = ant.filter(function (r) {
      return !r.trial && (r.estado === 'correu' || r.estado === 'semtempo');
    });

    // 1. Corridas diretamente comparáveis em TODA a carreira: mesma pista, mesma distância (±5m), mesmo tipo, sem handicap, calc válido
    var compDiretas = oficiais.filter(function (r) {
      var tipoR = r.tipo === 'H' ? 'H' : 'F';
      var hp = /^HP/i.test(String(r.grade || ''));
      return !r.calcBruto && r.calc > 0 && String(r.pistaId) === pistaHoje && distHoje > 0 && Math.abs((r.dist || 0) - distHoje) <= 5 && tipoR === tipoHoje && !hp;
    }).map(function (r) { return enriquecerRun(r, corrida, ehSprint); });

    // Trials na mesma pista e distância em toda a carreira (apoio secundário caso faltem oficiais)
    var trialsPD = ant.filter(function (r) {
      return r.trial && r.calc > 0 && String(r.pistaId) === pistaHoje && distHoje > 0 && Math.abs((r.dist || 0) - distHoje) <= 5;
    }).map(function (r) { return enriquecerRun(r, corrida, ehSprint); });

    // 2. Referência secundária em toda a carreira: outras pistas, mesma faixa de distância (±15m), mesmo tipo, sem HP
    var secMesmaDist = oficiais.filter(function (r) {
      var tipoR = r.tipo === 'H' ? 'H' : 'F';
      var hp = /^HP/i.test(String(r.grade || ''));
      return r.calc > 0 && String(r.pistaId) !== pistaHoje && distHoje > 0 && Math.abs((r.dist || 0) - distHoje) <= 15 && tipoR === tipoHoje && !hp;
    }).map(function (r) { return enriquecerRun(r, corrida, ehSprint); });

    // 3. Outras distâncias na carreira (mesma pista ou outras) — nunca tratadas como equivalentes diretas
    var outrasDist = oficiais.filter(function (r) {
      return r.calc > 0 && distHoje > 0 && Math.abs((r.dist || 0) - distHoje) > 15;
    }).map(function (r) { return enriquecerRun(r, corrida, ehSprint); });

    // Utiliza TODAS as corridas comparáveis da carreira (sem truncar em 6), priorizando as mais recentes nos agregados ponderados
    var seq = compDiretas;
    var calcs = seq.map(function (x) { return x.calc; });
    var calcsOrd = calcs.slice().sort(function (a, b) { return a - b; });
    var melhor = calcsOrd.length ? calcsOrd[0] : null;
    var segundoMelhor = calcsOrd.length >= 2 ? calcsOrd[1] : null;
    var pesosHab = calcs.map(function (_, idx) { return idx < 6 ? 1 : Math.max(0.15, Math.pow(0.85, idx - 5)); });
    var tempoHabitual = calcs.length ? arred2(u.medianaPonderada(calcs, pesosHab)) : null;
    var medianaCarreira = calcs.length ? arred2(u.mediana(calcs)) : null;
    var mediaRecente = calcs.length ? arred2(u.media(calcs.slice(0, Math.min(4, calcs.length)))) : null;
    var ultimo = calcs.length ? calcs[0] : null;
    var calcsConsist = calcs.slice(0, Math.min(12, calcs.length));
    var consistencia = calcsConsist.length >= 2 ? arred2(u.desvio(calcsConsist)) : null;
    var consistenciaCarreira = calcs.length >= 2 ? arred2(u.desvio(calcs)) : null;
    var tendencia = tendenciaTempos(calcs.slice(0, Math.min(8, calcs.length)));
    var difMelhorHabitual = (melhor !== null && tempoHabitual !== null) ? arred2(tempoHabitual - melhor) : null;

    // Detecta "tempo excepcional isolado": melhor muito distante da mediana habitual E do 2º melhor tempo
    var limIsoHab = ehSprint ? 0.16 : 0.24;
    var limIsoSeg = ehSprint ? 0.13 : 0.18;
    var picoIsolado = !!(calcs.length >= 3 && difMelhorHabitual !== null && difMelhorHabitual >= limIsoHab &&
      segundoMelhor !== null && (segundoMelhor - melhor) >= limIsoSeg);

    var melhorRun = seq.filter(function (x) { return x.calc === melhor; })[0] || null;

    // Média ponderada robusta: se houver pico isolado, limita o outlier a `tempoHabitual - 0.12` para não distorcer a leitura habitual
    var adjsRobustos = [], pesosRob = [];
    seq.forEach(function (x, idx) {
      var calcBase = (picoIsolado && x.calc === melhor && tempoHabitual !== null)
        ? Math.max(x.calc, tempoHabitual - (ehSprint ? 0.08 : 0.12))
        : x.calc;
      var adj = calcBase - x.descontoTransito * 0.75;
      adjsRobustos.push(adj);
      pesosRob.push(Math.pow(0.82, idx));
    });
    var mediaRobusta = adjsRobustos.length ? arred3(u.mediaPonderada(adjsRobustos, pesosRob)) : null;

    // Desempenho por faixa de colocação (pódio 1º–2º vs chegadas atrás 3º–6º) e nível dos adversários (vencCalc)
    var runsPodio = seq.filter(function (x) { return x.pos === 1 || x.pos === 2; });
    var runsVitoria = seq.filter(function (x) { return x.pos === 1; });
    var runsAtras = seq.filter(function (x) { return x.pos !== null && x.pos >= 3; });
    var vencsEnfrentados = seq.filter(function (x) { return x.vencCalc !== null; }).map(function (x) { return x.vencCalc; });
    var deltasVenc = seq.filter(function (x) { return x.deltaVenc !== null; }).map(function (x) { return x.deltaVenc; });
    var goingsVistos = seq.filter(function (x) { return x.going !== null; }).map(function (x) { return x.going; });
    var emClasseSup = seq.filter(function (x) { return x.relClasse === 'desce'; }).length;
    var emClasseInf = seq.filter(function (x) { return x.relClasse === 'sobe'; }).length;

    var melhorVitoria = runsVitoria.length ? runsVitoria.slice().sort(function (a, b) { return a.calc - b.calc; })[0] : null;
    var melhorPodio = runsPodio.length ? runsPodio.slice().sort(function (a, b) { return a.calc - b.calc; })[0] : null;
    var melhorAtras = runsAtras.length ? runsAtras.slice().sort(function (a, b) { return a.calc - b.calc; })[0] : null;

    // Referência secundária (outras pistas na mesma distância): avaliada apenas por Δvenc, nunca tempo bruto direto!
    var deltasSec = secMesmaDist.filter(function (x) { return x.deltaVenc !== null; }).map(function (x) { return x.deltaVenc; });
    var deltaSecMed = deltasSec.length ? arred2(u.mediana(deltasSec)) : null;
    var pistasSec = [];
    secMesmaDist.forEach(function (x) {
      var rot = (x.pista || ('Pista ' + x.pistaId)) + ' ' + x.dist + ' m';
      if (pistasSec.indexOf(rot) < 0) pistasSec.push(rot);
    });

    // Desempenho real em toda a carreira comparável (Seção 4: splits, curvas, recuperação, sustentação, remarks), com ênfase na forma recente
    var baseReal = seq.length >= 2 ? seq : (secMesmaDist.length >= 2 ? secMesmaDist : oficiais.map(function (r) { return enriquecerRun(r, corrida, ehSprint); }));
    var baseRealRec = baseReal.slice(0, 6);
    var splitsPD = seq.filter(function (x) { return x.split !== null; }).map(function (x) { return x.split; });
    var pesosSplit = splitsPD.map(function (_, idx) { return idx < 6 ? 1 : Math.max(0.15, Math.pow(0.85, idx - 5)); });
    var splitMed = splitsPD.length ? arred2(u.medianaPonderada(splitsPD, pesosSplit)) : null;
    var melhorSplit = splitsPD.length ? Math.min.apply(null, splitsPD) : null;

    var c1List = [], recList = [], desgList = [];
    var c1RecList = [], recRecList = [], desgRecList = [], nRecRecente = 0;
    var nRecCurvaACurva = 0, exRec = [];
    var liderouC1 = 0, sustentouLideranca = 0, cedeuLideranca = 0;
    var nLimpa = 0, nComProb = 0, probExemplos = [], descTodos = [];
    var largRapidas = 0, largLentas = 0;
    var finPos = 0, finNeg = 0;

    baseReal.forEach(function (x, idx) {
      if (x.c1 !== null && x.pos !== null) {
        c1List.push(x.c1);
        recList.push(x.recTotal);
        desgList.push(x.desgasteReta);
        if (idx < baseRealRec.length) {
          c1RecList.push(x.c1);
          recRecList.push(x.recTotal);
          desgRecList.push(x.desgasteReta);
          if (x.recuperouCadaBend) nRecRecente++;
        }
        if (x.recuperouCadaBend) {
          nRecCurvaACurva++;
          exRec.push(x.curvas + '→' + x.pos + 'º');
        }
        if (x.c1 === 1) {
          liderouC1++;
          if (x.pos <= 2) sustentouLideranca++;
          if (x.pos >= 4) cedeuLideranca++;
        }
      }
      if (x.largada === 'rapida') largRapidas++;
      else if (x.largada === 'lenta' || x.largada === 'muito_lenta') largLentas++;
      if (x.limpa) nLimpa++;
      else {
        nComProb++;
        if (x.obs && probExemplos.length < 3) probExemplos.push(x.obs + (x.calc ? ' (' + fmtT(x.calc) + ' s, ' + (x.pos ? x.pos + 'º' : '–') + ')' : ''));
      }
      if (x.finalForte) finPos++;
      if (x.finalFraco) finNeg++;
      x.desconhecidos.forEach(function (d0) { if (descTodos.indexOf(d0) < 0) descTodos.push(d0); });
    });

    var baseC1 = c1RecList.length >= 3 ? c1RecList : c1List;
    var baseRec = recRecList.length >= 3 ? recRecList : recList;
    var baseDesg = desgRecList.length >= 3 ? desgRecList : desgList;
    var posC1Med = baseC1.length ? arred2(u.media(baseC1)) : null;
    var recMed = baseRec.length ? arred2(u.media(baseRec)) : null;
    var desgMed = baseDesg.length ? arred2(u.media(baseDesg)) : null;
    var recRecMed = recRecList.length ? u.media(recRecList) : 0;
    var recCarMed = recList.length ? u.media(recList) : 0;
    var recuperadorRecente = c1RecList.length >= 2 && nRecRecente >= 2 && nRecRecente >= Math.floor(c1RecList.length / 2) && recRecMed > 0;
    var recuperadorCarreira = c1List.length >= 2 && nRecCurvaACurva >= 2 && nRecCurvaACurva >= Math.floor(c1List.length / 2) && recCarMed > 0;
    var recuperadorEstrito = recuperadorRecente || recuperadorCarreira;
    var perdeReta = (baseDesg.length >= 2 && desgMed >= 0.55) || (finNeg >= 2 && finNeg >= Math.ceil(baseReal.length * 0.25)) || !!(caoAnalise && caoAnalise.fumante);
    var forteReta = (baseDesg.length >= 2 && desgMed <= -0.45) || (finPos >= 2 && finPos >= Math.ceil(baseReal.length * 0.25)) || !!(caoAnalise && caoAnalise.forteFim);

    // Tempos competitivos obtidos APESAR de interferência real registrada nos remarks
    var competitivasComTrafego = seq.filter(function (x) {
      return !x.limpa && tempoHabitual !== null && x.calc <= tempoHabitual + 0.12;
    });

    return {
      trap: caoAnalise.trap,
      dogId: caoAnalise.dogId || null,
      nome: caoAnalise.nome || ('Trap ' + caoAnalise.trap),
      caoAnalise: caoAnalise,
      carreira: carreira,
      fichaCompleta: !!(carreira ? carreira.fichaCompleta : (caoBanco && caoBanco.completo)),
      fonteHistorico: carreira ? carreira.fontePrincipal : ((caoBanco && caoBanco.completo) ? 'pagina_individual' : 'aba_form_complementar'),
      nOficiaisTotal: oficiais.length,
      compDiretas: compDiretas,
      seq: seq,
      nComp: compDiretas.length,
      trialsPD: trialsPD,
      secMesmaDist: secMesmaDist,
      pistasSec: pistasSec,
      deltaSecMed: deltaSecMed,
      outrasDist: outrasDist,
      melhor: melhor,
      melhorRun: melhorRun,
      segundoMelhor: segundoMelhor,
      tempoHabitual: tempoHabitual,
      medianaCarreira: medianaCarreira,
      mediaRecente: mediaRecente,
      mediaRobusta: mediaRobusta,
      ultimo: ultimo,
      consistencia: consistencia,
      consistenciaCarreira: consistenciaCarreira,
      tendencia: tendencia,
      difMelhorHabitual: difMelhorHabitual,
      picoIsolado: picoIsolado,
      melhorVitoria: melhorVitoria,
      melhorPodio: melhorPodio,
      melhorAtras: melhorAtras,
      runsPodioN: runsPodio.length,
      runsVitoriaN: runsVitoria.length,
      runsAtrasN: runsAtras.length,
      vencMedEnfrentado: vencsEnfrentados.length ? arred2(u.mediana(vencsEnfrentados)) : null,
      deltaVencMed: deltasVenc.length ? arred2(u.mediana(deltasVenc)) : null,
      goingsVistos: goingsVistos,
      emClasseSup: emClasseSup,
      emClasseInf: emClasseInf,
      real: {
        amostra: baseReal.length,
        splitMed: splitMed,
        melhorSplit: melhorSplit,
        nSplit: splitsPD.length,
        posC1Med: posC1Med,
        recMed: recMed,
        desgasteMed: desgMed,
        nCurvas: c1List.length,
        nRecCurvaACurva: nRecCurvaACurva,
        exemplosRec: exRec,
        recuperador: recuperadorEstrito,
        liderouC1: liderouC1,
        sustentouLideranca: sustentouLideranca,
        cedeuLideranca: cedeuLideranca,
        largRapidas: largRapidas,
        largLentas: largLentas,
        limpas: nLimpa,
        comProblema: nComProb,
        probExemplos: probExemplos,
        competitivasComTrafego: competitivasComTrafego,
        perdeReta: perdeReta,
        forteReta: forteReta,
        desconhecidos: descTodos
      }
    };
  }

  /** Descreve um registro tempo+colocação de forma factual ('4º em 28.50 s (A5, obs: Crd1)'). */
  function fmtRegRun(r, mostrarPista) {
    if (!r) return '–';
    var partes = [];
    if (mostrarPista && r.pista) partes.push(r.pista + (r.dist ? ' ' + r.dist + 'm' : ''));
    if (r.grade) partes.push(r.grade);
    if (r.going !== null) partes.push(fmtGoing(r.going));
    if (r.vencCalc !== null && r.pos !== 1) partes.push('venc. ' + fmtT(r.vencCalc) + ' s');
    if (!r.limpa && r.obs) partes.push('obs: ' + r.obs);
    return (r.pos ? r.pos + 'º' : 's/pos') + ' em ' + fmtT(r.calc) + ' s' + (partes.length ? ' (' + partes.join(', ') + ')' : '');
  }

  /** Inspeciona cruzamentos de Tempo × Colocação em todo o campo UK (usado também por `G.motor.protocolo`). */
  function inspecionarCampoUk(corrida, analise, acesso) {
    if (!ehCorridaUk(corrida) || !analise || !analise.ok || !Array.isArray(analise.caes)) return null;
    acesso = acesso || {};
    var dist = u.num(corrida.distancia) || 0;
    var infoDist = G.motor.distancia ? G.motor.distancia(dist, corrida.pais || 'GB') : { classe: 'padrão' };
    var ehSprint = infoDist.classe === 'sprint';

    var perfis = Object.create(null);
    var vitoriasCampo = [];
    var todosCalcs = [];

    var statsPorCao = (corrida.stats && corrida.stats.porCao) || {};
    analise.caes.forEach(function (d) {
      if (!d || d.fora) return;
      var runsAnt = d.dogId && typeof acesso.runsDe === 'function' ? acesso.runsDe(d.dogId) : [];
      var caoBanco = d.dogId && typeof acesso.cao === 'function' ? acesso.cao(d.dogId) : null;
      var pf = inspecionarCaoCrono(corrida, d, runsAnt, ehSprint, caoBanco, statsPorCao[d.trap]);
      perfis[d.trap] = pf;
      pf.seq.slice(0, 12).forEach(function (r) {
        todosCalcs.push(r.calc);
        if (r.pos === 1) vitoriasCampo.push({ trap: d.trap, nome: pf.nome, run: r });
      });
    });

    var medianaCampo = todosCalcs.length ? arred2(u.mediana(todosCalcs)) : null;
    var destaquesPotencial = [];
    var alertasPodioLento = [];
    var alertasPicoIsolado = [];

    Object.keys(perfis).map(Number).sort(function (a, b) { return a - b; }).forEach(function (trap) {
      var pf = perfis[trap];
      var rot = rotCao(pf.trap, pf.nome);

      // 1. Chegou atrás (3º–6º) com tempo igual ou melhor que vitória de adversário da corrida (ou <= +0.16s de vencedor forte)
      for (var i = 0; i < pf.seq.length; i++) {
        var r = pf.seq[i];
        if (r.pos !== null && r.pos >= 3) {
          var vitMaisLenta = vitoriasCampo.filter(function (v) {
            return v.trap !== pf.trap && r.calc <= v.run.calc + 0.01;
          }).sort(function (a, b) { return a.run.calc - b.run.calc; })[0];

          if (vitMaisLenta) {
            var txtInv = rot + ' marcou ' + fmtT(r.calc) + ' s chegando em ' + r.pos + 'º lugar' +
              (r.grade ? ' (' + r.grade + (r.vencCalc ? ', venc. ' + fmtT(r.vencCalc) + ' s' : '') + (!r.limpa && r.obs ? ', obs: ' + r.obs : '') + ')' : '') +
              ' — tempo ' + (Math.abs(r.calc - vitMaisLenta.run.calc) <= 0.01 ? 'idêntico à' : 'mais rápido que a') +
              ' vitória de ' + rotCao(vitMaisLenta.trap, vitMaisLenta.nome) + ' (1º em ' + fmtT(vitMaisLenta.run.calc) + ' s' +
              (vitMaisLenta.run.grade ? ', ' + vitMaisLenta.run.grade : '') + '). Potencial cronométrico superior ao que a colocação isolada sugere.';
            destaquesPotencial.push({ trap: pf.trap, nome: pf.nome, run: r, rivalTrap: vitMaisLenta.trap, texto: txtInv });
            break;
          } else if (r.pos >= 4 && r.deltaVenc !== null && r.deltaVenc <= 0.16 && r.vencCalc !== null) {
            var txtProx = rot + ' chegou em ' + r.pos + 'º lugar com ' + fmtT(r.calc) + ' s, a apenas +' + r.deltaVenc.toFixed(2) +
              ' s do vencedor (' + fmtT(r.vencCalc) + ' s' + (!r.limpa && r.obs ? ', enfrentando ' + r.obs : '') + ') — relógio competitivo mascarado pela colocação.';
            destaquesPotencial.push({ trap: pf.trap, nome: pf.nome, run: r, rivalTrap: null, texto: txtProx });
            break;
          }
        }
      }

      // 2. Vitória ou 2º lugar em tempo lento frente ao padrão do campo
      if (medianaCampo !== null && pf.melhorPodio && pf.melhorPodio.calc >= medianaCampo + 0.20 && (pf.tempoHabitual || 999) >= medianaCampo + 0.12) {
        alertasPodioLento.push({
          trap: pf.trap,
          nome: pf.nome,
          texto: rot + ' tem ' + pf.melhorPodio.pos + 'º lugar recente em ' + fmtT(pf.melhorPodio.calc) + ' s (acima da mediana de ' +
            fmtT(medianaCampo) + ' s do campo nesta pista/distância) — colocação favorável obtida em corrida mais lenta.'
        });
      }

      // 3. Tempo excepcional isolado distante do tempo habitual
      if (pf.picoIsolado) {
        alertasPicoIsolado.push({
          trap: pf.trap,
          nome: pf.nome,
          texto: rot + ' tem melhor marca de ' + fmtT(pf.melhor) + ' s isolada (+' + pf.difMelhorHabitual.toFixed(2) +
            ' s distante do seu tempo habitual de ' + fmtT(pf.tempoHabitual) + ' s; 2º melhor ' + fmtT(pf.segundoMelhor) + ' s).'
        });
      }
    });

    return {
      medianaCampo: medianaCampo,
      perfis: perfis,
      destaquesPotencial: destaquesPotencial,
      alertasPodioLento: alertasPodioLento,
      alertasPicoIsolado: alertasPicoIsolado
    };
  }

  /** Executa o Protocolo de Comparação Técnica de Tempos — Galgo A × Galgo B (exclusivo UK).
      Mantém Galgo A = `trapA` e Galgo B = `trapB` exatamente na ordem solicitada (100% anti-simétrico ao inverter). */
  function compararTemposUk(corrida, analise, acesso, trapA, trapB) {
    if (!ehCorridaUk(corrida) || !analise || !analise.ok || !Array.isArray(analise.caes)) {
      return { ok: false, motivo: corrida && corrida.pais === 'AUS' ? 'aus_usa_protocolo_proprio' : 'indisponivel' };
    }
    acesso = acesso || {};
    var ta = u.num(trapA), tb = u.num(trapB);
    if (!ta || !tb || ta === tb) return { ok: false, motivo: 'par_invalido' };

    var dA = null, dB = null;
    for (var i = 0; i < analise.caes.length; i++) {
      var c = analise.caes[i];
      if (!c || c.fora) continue;
      if (c.trap === ta) dA = c;
      if (c.trap === tb) dB = c;
    }
    if (!dA || !dB) return { ok: false, motivo: 'corredor_ausente' };

    var dist = u.num(corrida.distancia) || 0;
    var infoDist = G.motor.distancia ? G.motor.distancia(dist, corrida.pais || 'GB') : { classe: 'padrão', rotulo: '' };
    var ehSprint = infoDist.classe === 'sprint';

    var statsPorCao = (corrida.stats && corrida.stats.porCao) || {};
    var caoBancoA = dA.dogId && typeof acesso.cao === 'function' ? acesso.cao(dA.dogId) : null;
    var caoBancoB = dB.dogId && typeof acesso.cao === 'function' ? acesso.cao(dB.dogId) : null;
    var runsA = dA.dogId && typeof acesso.runsDe === 'function' ? acesso.runsDe(dA.dogId) : [];
    var runsB = dB.dogId && typeof acesso.runsDe === 'function' ? acesso.runsDe(dB.dogId) : [];

    var A = inspecionarCaoCrono(corrida, dA, runsA, ehSprint, caoBancoA, statsPorCao[dA.trap]);
    var B = inspecionarCaoCrono(corrida, dB, runsB, ehSprint, caoBancoB, statsPorCao[dB.trap]);
    var rotA = 'Galgo A (' + rotCao(A.trap, A.nome) + ')';
    var rotB = 'Galgo B (' + rotCao(B.trap, B.nome) + ')';

    // =========================================================================
    // SEÇÃO 2: COMPARABILIDADE OBRIGATÓRIA
    // =========================================================================
    var ambosDiretos = A.nComp >= 1 && B.nComp >= 1;
    var ambosSolidos = A.nComp >= 3 && B.nComp >= 3;
    var ambosSecundarios = A.nComp === 0 && B.nComp === 0 && A.secMesmaDist.length >= 1 && B.secMesmaDist.length >= 1;
    var mistaPista = (A.nComp >= 1 && B.nComp === 0) || (B.nComp >= 1 && A.nComp === 0);
    var semBaseComp = A.nComp === 0 && B.nComp === 0 && (A.secMesmaDist.length === 0 || B.secMesmaDist.length === 0);

    var nivelComp = ambosSolidos ? 'direta_completa'
      : ambosDiretos ? 'direta_curta'
      : ambosSecundarios ? 'secundaria_mesma_dist'
      : mistaPista ? 'assimetrica'
      : 'limitada';

    var itensComp = [];
    // Fonte prioritária do histórico (página individual vs aba Form complementar)
    var txtFonteA = A.fichaCompleta
      ? 'página individual (' + A.nOficiaisTotal + (A.nOficiaisTotal === 1 ? ' corrida oficial' : ' corridas oficiais') + ' na carreira)'
      : 'aba Form complementar (' + A.nOficiaisTotal + ' corridas resumidas)';
    var txtFonteB = B.fichaCompleta
      ? 'página individual (' + B.nOficiaisTotal + (B.nOficiaisTotal === 1 ? ' corrida oficial' : ' corridas oficiais') + ' na carreira)'
      : 'aba Form complementar (' + B.nOficiaisTotal + ' corridas resumidas)';
    itensComp.push('Fonte histórica analisada: Galgo A via ' + txtFonteA + '; Galgo B via ' + txtFonteB + '.');
    // Pista & Distância
    if (ambosDiretos) {
      itensComp.push('Mesma pista e distância (' + (corrida.pista || 'pista atual') + ' · ' + dist + ' m): Galgo A tem ' +
        A.nComp + (A.nComp === 1 ? ' corrida oficial comparável' : ' corridas oficiais comparáveis') + ' e Galgo B tem ' +
        B.nComp + (B.nComp === 1 ? ' corrida oficial comparável' : ' corridas oficiais comparáveis') + '.');
    } else if (ambosSecundarios) {
      itensComp.push('Sem histórico na pista atual (' + (corrida.pista || 'hoje') + '): utilizada referência secundária em outras pistas na mesma faixa de distância (A: ' +
        A.pistasSec.slice(0, 2).join(', ') + '; B: ' + B.pistasSec.slice(0, 2).join(', ') +
        '). Os tempos brutos de pistas distintas não são tratados como equivalentes — compara-se a distância relativa ao vencedor ajustado.');
    } else if (mistaPista) {
      var comLocal = A.nComp >= 1 ? A : B;
      var semLocal = A.nComp >= 1 ? B : A;
      var rotComL = A.nComp >= 1 ? 'Galgo A' : 'Galgo B';
      var rotSemL = A.nComp >= 1 ? 'Galgo B' : 'Galgo A';
      itensComp.push('Comparabilidade assimétrica: ' + rotComL + ' possui ' + comLocal.nComp + ' corrida(s) em ' + (corrida.pista || 'pista atual') +
        ' ' + dist + ' m, enquanto ' + rotSemL + ' ainda não correu nesta pista/distância' +
        (semLocal.pistasSec.length ? ' (referência secundária em ' + semLocal.pistasSec.slice(0, 2).join(', ') + ', não equivalente em tempo bruto).' : ' (sem referência na distância).'));
    } else {
      itensComp.push('Comparabilidade limitada: faltam corridas oficiais na mesma pista e distância para comparação cronométrica direta.');
    }

    // Condições de pista (going) e de corrida
    if (ambosDiretos) {
      var txtGoingA = A.goingsVistos.length ? 'going médio ' + (u.media(A.goingsVistos) >= 0 ? '+' : '') + Math.round(u.media(A.goingsVistos)) : 'going não informado';
      var txtGoingB = B.goingsVistos.length ? 'going médio ' + (u.media(B.goingsVistos) >= 0 ? '+' : '') + Math.round(u.media(B.goingsVistos)) : 'going não informado';
      itensComp.push('Condições de pista: tempos comparados por T.calc (já normalizados pelo going oficial da pista; A com ' + txtGoingA + ', B com ' + txtGoingB + ').');
    }
    if (corrida.handicap) {
      itensComp.push('Atenção às condições de corrida: prova de Handicap (largadas escalonadas alteram a dinâmica habitual de tempo livre).');
    }

    // Categoria e nível real dos adversários (vencCalc enfrentado)
    var difTurma = (A.vencMedEnfrentado !== null && B.vencMedEnfrentado !== null)
      ? arred2(B.vencMedEnfrentado - A.vencMedEnfrentado) // > 0 => vencedores das provas de A foram MAIS RÁPIDOS (turma mais forte!)
      : null;
    if (difTurma !== null && Math.abs(difTurma) >= 0.12) {
      var quemForte = difTurma > 0 ? rotA : rotB;
      var vForte = difTurma > 0 ? A.vencMedEnfrentado : B.vencMedEnfrentado;
      var vFraco = difTurma > 0 ? B.vencMedEnfrentado : A.vencMedEnfrentado;
      itensComp.push('Nível dos adversários enfrentados: ' + quemForte + ' competiu em baterias mais fortes (vencedores em mediana de ' +
        fmtT(vForte) + ' s contra ' + fmtT(vFraco) + ' s nas provas do rival).');
    } else if (dA.gradeAnterior || dB.gradeAnterior) {
      itensComp.push('Categoria hoje: ' + (corrida.grade || '–') + ' (A vem de ' + (dA.gradeAnterior || '–') + '; B vem de ' + (dB.gradeAnterior || '–') + ').');
    }

    // Condições de largada hoje (traps e estilo)
    var txtLargComp = 'Largada hoje: Galgo A sai do Trap ' + A.trap +
      (dA.estilo ? ' (estilo ' + (dA.estilo === 'rails' ? 'interno' : dA.estilo === 'meio' ? 'meio' : 'aberto') + (dA.trapCoerente === false ? ', contra o estilo' : dA.trapCoerente === true ? ', favorável' : '') + ')' : '') +
      '; Galgo B sai do Trap ' + B.trap +
      (dB.estilo ? ' (estilo ' + (dB.estilo === 'rails' ? 'interno' : dB.estilo === 'meio' ? 'meio' : 'aberto') + (dB.trapCoerente === false ? ', contra o estilo' : dB.trapCoerente === true ? ', favorável' : '') + ')' : '') + '.';
    itensComp.push(txtLargComp);

    // =========================================================================
    // SEÇÃO 1: COMPARAÇÃO DE TEMPOS × COLOCAÇÕES (REGRA PRINCIPAL)
    // =========================================================================
    var inversoes = []; // casos em que colocação inferior teve tempo <= vitória/pódio do rival!
    var vantagemRelacao = 0; // em segundos equivalentes (> 0 favorece A; < 0 favorece B)

    function checarInversao(atrasCao, podioCao, sinalA) {
      // Verifica se `atrasCao` terminou em 3º..6º marcando tempo igual ou mais rápido que vitória (ou 2º se sem vitória) de `podioCao`
      var refPodio = podioCao.melhorVitoria || podioCao.melhorPodio;
      if (!refPodio || !atrasCao.seq.length) return;
      var corridaAtrasForte = atrasCao.seq.filter(function (r) {
        return r.pos !== null && r.pos >= 3 && r.calc <= refPodio.calc + 0.01;
      }).sort(function (x, y) { return x.calc - y.calc || (y.pos - x.pos); })[0];

      if (corridaAtrasForte) {
        var nomeAt = sinalA > 0 ? rotA : rotB;
        var nomePd = sinalA > 0 ? rotB : rotA;
        var igual = Math.abs(corridaAtrasForte.calc - refPodio.calc) <= 0.015;
        var difPos = corridaAtrasForte.pos - refPodio.pos;
        var txt = nomeAt + ' registrou ' + fmtRegRun(corridaAtrasForte, false) + ', tempo ' +
          (igual ? 'idêntico ao' : arred2(refPodio.calc - corridaAtrasForte.calc).toFixed(2) + ' s mais rápido que o') +
          ' de ' + nomePd + ' quando terminou em ' + fmtRegRun(refPodio, false) +
          (difPos >= 2 ? ' (mesmo chegando ' + difPos + ' posições atrás).' : '.') +
          ' Demonstra potencial competitivo superior ao que a colocação isolada aparenta.';
        inversoes.push({ favorece: sinalA > 0 ? 'A' : 'B', tipo: 'atras_bate_podio', texto: txt });
        vantagemRelacao += sinalA * (igual ? 0.055 : Math.min(0.09, 0.05 + (refPodio.calc - corridaAtrasForte.calc) * 0.25));
      }
    }

    if (ambosDiretos) {
      checarInversao(A, B, +1);
      checarInversao(B, A, -1);

      // Também valoriza quem correu em turmas mais fortes mantendo relógio competitivo mesmo sem vencer
      if (difTurma !== null && Math.abs(difTurma) >= 0.14) {
        vantagemRelacao += u.clamp(difTurma * 0.15, -0.045, 0.045);
      }

      // Alerta quando um lado tem vitória recente mais lenta que o tempo habitual do adversário que não venceu
      if (A.melhorVitoria && B.tempoHabitual !== null && B.runsVitoriaN === 0 && A.melhorVitoria.calc >= B.tempoHabitual + 0.06) {
        inversoes.push({
          favorece: 'B',
          tipo: 'vitoria_lenta',
          texto: 'Cautela com a colocação isolada: a vitória de ' + rotA + ' (' + fmtRegRun(A.melhorVitoria, false) +
            ') foi mais lenta que o tempo habitual de ' + rotB + ' (' + fmtT(B.tempoHabitual) + ' s mesmo sem vitória recente no recorte).'
        });
        vantagemRelacao -= 0.035;
      }
      if (B.melhorVitoria && A.tempoHabitual !== null && A.runsVitoriaN === 0 && B.melhorVitoria.calc >= A.tempoHabitual + 0.06) {
        inversoes.push({
          favorece: 'A',
          tipo: 'vitoria_lenta',
          texto: 'Cautela com a colocação isolada: a vitória de ' + rotB + ' (' + fmtRegRun(B.melhorVitoria, false) +
            ') foi mais lenta que o tempo habitual de ' + rotA + ' (' + fmtT(A.tempoHabitual) + ' s mesmo sem vitória recente no recorte).'
        });
        vantagemRelacao += 0.035;
      }
    } else if (ambosSecundarios && A.deltaSecMed !== null && B.deltaSecMed !== null) {
      var difDeltaSec = arred2(B.deltaSecMed - A.deltaSecMed);
      if (Math.abs(difDeltaSec) >= 0.10) {
        vantagemRelacao += u.clamp(difDeltaSec * 0.25, -0.07, 0.07);
      }
    }

    // =========================================================================
    // SEÇÃO 3: ANÁLISE DO HISTÓRICO (CARREIRA COMPLETA, HABITUAL × PICO ISOLADO, FREQUÊNCIA)
    // =========================================================================
    var limiarCompetitivo = null;
    var seqJanA = A.seq.slice(0, Math.min(16, A.seq.length));
    var seqJanB = B.seq.slice(0, Math.min(16, B.seq.length));
    var freqA = { n: 0, de: seqJanA.length, nCarreira: 0, deCarreira: A.seq.length };
    var freqB = { n: 0, de: seqJanB.length, nCarreira: 0, deCarreira: B.seq.length };
    if (ambosDiretos) {
      var uniaoCalcs = seqJanA.map(function (x) { return x.calc; }).concat(seqJanB.map(function (x) { return x.calc; }));
      uniaoCalcs.sort(function (x, y) { return x - y; });
      // Limiar competitivo simétrico: mediana conjunta balanceada (até 16 comparáveis por lado, 100% simétrico)
      limiarCompetitivo = arred2(u.mediana(uniaoCalcs));
      freqA.n = seqJanA.filter(function (x) { return x.calc <= limiarCompetitivo + 0.02; }).length;
      freqB.n = seqJanB.filter(function (x) { return x.calc <= limiarCompetitivo + 0.02; }).length;
      freqA.nCarreira = A.seq.filter(function (x) { return x.calc <= limiarCompetitivo + 0.02; }).length;
      freqB.nCarreira = B.seq.filter(function (x) { return x.calc <= limiarCompetitivo + 0.02; }).length;
    }

    function notaCarreiraIndividual(rot, X) {
      var cr = X.carreira;
      if (!cr || !cr.geral || cr.geral.c === 0) return null;
      var partes = [cr.geral.v + '/' + cr.geral.c + ' vitórias na carreira'];
      if (cr.naPista && cr.naPista.c > 0) partes.push(cr.naPista.v + '/' + cr.naPista.c + ' na pista');
      if (cr.noTrap && cr.noTrap.cPista > 0) partes.push(cr.noTrap.vPista + '/' + cr.noTrap.cPista + ' no Trap ' + X.trap);
      if (cr.naCategoria && cr.naCategoria.cPista > 0) partes.push(cr.naCategoria.vPista + '/' + cr.naCategoria.cPista + ' em ' + (cr.naCategoria.grade || 'categoria'));
      if (cr.naCategoria && cr.naCategoria.emSuperiores && cr.naCategoria.emSuperiores.c > 0) {
        partes.push(cr.naCategoria.emSuperiores.v + '/' + cr.naCategoria.emSuperiores.c + ' em categorias superiores');
      }
      if (cr.outrasDistancias && cr.outrasDistancias.maisLongas.c > 0) {
        partes.push('experiência em distâncias mais longas (' + cr.outrasDistancias.maisLongas.v + '/' + cr.outrasDistancias.maisLongas.c + ' até ' + cr.outrasDistancias.maisLongas.maxDist + 'm)');
      } else if (cr.outrasDistancias && cr.outrasDistancias.maisCurtas.c > 0) {
        partes.push('experiência em distâncias mais curtas (' + cr.outrasDistancias.maisCurtas.v + '/' + cr.outrasDistancias.maisCurtas.c + ' desde ' + cr.outrasDistancias.maisCurtas.minDist + 'm)');
      }
      if (cr.condicoes && cr.condicoes.melhorCondicao) {
        var mc = cr.condicoes.melhorCondicao;
        var rotCond = mc === 'rapida' ? 'pista rápida' : mc === 'lenta' ? 'pista lenta/pesada' : 'pista normal';
        partes.push('melhor rendimento em ' + rotCond + ' (' + cr.condicoes[mc].v + '/' + cr.condicoes[mc].c + ')');
      }
      return rot + ' — estatísticas de carreira: ' + partes.join(', ') + '.';
    }

    var notasHistorico = [];
    if (ambosDiretos) {
      notasHistorico.push(rotA + ': tempo habitual ' + fmtT(A.tempoHabitual) + ' s' +
        (A.medianaCarreira !== null && A.nComp > 6 ? ' (mediana completa da carreira ' + fmtT(A.medianaCarreira) + ' s em ' + A.nComp + ' comparáveis)' : '') +
        ', melhor ' + fmtT(A.melhor) + ' s, último ' + fmtT(A.ultimo) + ' s' +
        (A.consistencia !== null ? ', oscilação ±' + fmtT(A.consistencia) + ' s' : '') +
        (limiarCompetitivo !== null ? ', tempos competitivos (≤ ' + fmtT(limiarCompetitivo + 0.02) + ' s) em ' + freqA.n + '/' + freqA.de + (A.nComp > freqA.de ? ' (' + freqA.nCarreira + '/' + freqA.deCarreira + ' na carreira)' : '') : '') + '.');
      notasHistorico.push(rotB + ': tempo habitual ' + fmtT(B.tempoHabitual) + ' s' +
        (B.medianaCarreira !== null && B.nComp > 6 ? ' (mediana completa da carreira ' + fmtT(B.medianaCarreira) + ' s em ' + B.nComp + ' comparáveis)' : '') +
        ', melhor ' + fmtT(B.melhor) + ' s, último ' + fmtT(B.ultimo) + ' s' +
        (B.consistencia !== null ? ', oscilação ±' + fmtT(B.consistencia) + ' s' : '') +
        (limiarCompetitivo !== null ? ', tempos competitivos (≤ ' + fmtT(limiarCompetitivo + 0.02) + ' s) em ' + freqB.n + '/' + freqB.de + (B.nComp > freqB.de ? ' (' + freqB.nCarreira + '/' + freqB.deCarreira + ' na carreira)' : '') : '') + '.');
    }
    var nCarA = notaCarreiraIndividual(rotA, A);
    var nCarB = notaCarreiraIndividual(rotB, B);
    if (nCarA) notasHistorico.push(nCarA);
    if (nCarB) notasHistorico.push(nCarB);
    if (A.carreira && A.carreira.evolucao && A.carreira.evolucao.resumo) {
      notasHistorico.push(rotA + ' — ' + A.carreira.evolucao.resumo);
    }
    if (B.carreira && B.carreira.evolucao && B.carreira.evolucao.resumo) {
      notasHistorico.push(rotB + ' — ' + B.carreira.evolucao.resumo);
    }
    if (A.picoIsolado) {
      notasHistorico.push('Atenção (pico isolado): o melhor tempo de ' + rotA + ' (' + fmtT(A.melhor) + ' s) destoa em ' +
        A.difMelhorHabitual.toFixed(2) + ' s do seu ritmo habitual (' + fmtT(A.tempoHabitual) + ' s; 2º melhor ' + fmtT(A.segundoMelhor) +
        ' s) — não deve superar sozinho um histórico mais regular.');
    }
    if (B.picoIsolado) {
      notasHistorico.push('Atenção (pico isolado): o melhor tempo de ' + rotB + ' (' + fmtT(B.melhor) + ' s) destoa em ' +
        B.difMelhorHabitual.toFixed(2) + ' s do seu ritmo habitual (' + fmtT(B.tempoHabitual) + ' s; 2º melhor ' + fmtT(B.segundoMelhor) +
        ' s) — não deve superar sozinho um histórico mais regular.');
    }
    if (A.tendencia !== null && Math.abs(A.tendencia) >= 0.05) {
      notasHistorico.push(rotA + ' mostra ' + (A.tendencia < 0 ? 'evolução nos tempos recentes (' + A.tendencia.toFixed(2) + ' s/corrida).' : 'queda de rendimento recente (+' + A.tendencia.toFixed(2) + ' s/corrida).'));
    }
    if (B.tendencia !== null && Math.abs(B.tendencia) >= 0.05) {
      notasHistorico.push(rotB + ' mostra ' + (B.tendencia < 0 ? 'evolução nos tempos recentes (' + B.tendencia.toFixed(2) + ' s/corrida).' : 'queda de rendimento recente (+' + B.tendencia.toFixed(2) + ' s/corrida).'));
    }

    // =========================================================================
    // SEÇÃO 4: ANÁLISE DO DESEMPENHO REAL (SPLIT, CURVAS, RECUPERAÇÃO, REMARKS, RETA)
    // =========================================================================
    var notasReal = [];
    var ajDesempenhoReal = 0; // > 0 favorece A; < 0 favorece B

    // 4.1 Split inicial e 1ª curva
    if (A.real.splitMed !== null && B.real.splitMed !== null) {
      var difSp = arred2(B.real.splitMed - A.real.splitMed); // > 0 => A mais rápido
      if (Math.abs(difSp) >= 0.04) {
        notasReal.push('Split inicial: ' + (difSp > 0 ? rotA : rotB) + ' larga ' + Math.abs(difSp).toFixed(2) +
          ' s mais rápido na mediana (' + fmtT(A.real.splitMed) + ' s vs ' + fmtT(B.real.splitMed) + ' s).');
        ajDesempenhoReal += u.clamp(difSp * (ehSprint ? 0.30 : 0.18), -0.04, 0.04);
      } else {
        notasReal.push('Split inicial equilibrado (' + fmtT(A.real.splitMed) + ' s em A contra ' + fmtT(B.real.splitMed) + ' s em B).');
      }
    } else if (A.real.posC1Med !== null && B.real.posC1Med !== null) {
      var difC1 = arred2(B.real.posC1Med - A.real.posC1Med);
      if (Math.abs(difC1) >= 0.6) {
        notasReal.push('Posição na 1ª curva: ' + (difC1 > 0 ? rotA : rotB) + ' contorna mais à frente (média ' +
          A.real.posC1Med.toFixed(1) + 'º em A vs ' + B.real.posC1Med.toFixed(1) + 'º em B).');
        ajDesempenhoReal += u.clamp(difC1 * 0.015, -0.03, 0.03);
      }
    }

    // 4.2 Recuperação curva a curva e sustentação até a chegada
    if (A.real.recuperador !== B.real.recuperador) {
      var recQuem = A.real.recuperador ? A : B;
      var rotRec = A.real.recuperador ? rotA : rotB;
      notasReal.push('Capacidade de recuperação: ' + rotRec + ' é recuperador comprovado, avançando ao menos 1 posição a cada curva em ' +
        recQuem.real.nRecCurvaACurva + '/' + recQuem.real.nCurvas + ' corridas (' + recQuem.real.exemplosRec.slice(0, 2).join(', ') + ').');
      ajDesempenhoReal += A.real.recuperador ? 0.02 : -0.02;
    }
    if (A.real.perdeReta !== B.real.perdeReta) {
      var cansaQuem = A.real.perdeReta ? rotA : rotB;
      notasReal.push('Sustentação final: ' + cansaQuem + ' apresenta histórico de ceder posições na reta final, enquanto o adversário sustenta melhor até a linha.');
      ajDesempenhoReal += A.real.perdeReta ? -0.03 : 0.03;
    } else if (A.real.forteReta !== B.real.forteReta) {
      var forteQuem = A.real.forteReta ? rotA : rotB;
      notasReal.push('Sustentação final: ' + forteQuem + ' costuma ganhar posições nos metros finais.');
      ajDesempenhoReal += A.real.forteReta ? 0.02 : -0.02;
    }

    // 4.3 Remarks e interferências reais (sem atribuir potencial sem evidência!)
    if (A.real.competitivasComTrafego.length > 0) {
      var exTrA = A.real.competitivasComTrafego[0];
      notasReal.push('Evidência nos remarks de ' + rotA + ': marcou tempo competitivo (' + fmtT(exTrA.calc) + ' s, ' +
        (exTrA.pos ? exTrA.pos + 'º' : '–') + ') mesmo sofrendo interferência registrada (' + exTrA.obs + ').');
    } else if (A.runsAtrasN >= 2 && A.real.comProblema === 0) {
      notasReal.push('Remarks de ' + rotA + ': chegadas atrás ocorreram em corridas limpas, sem interferência registrada que sugira tempo oculto não expresso.');
    }
    if (B.real.competitivasComTrafego.length > 0) {
      var exTrB = B.real.competitivasComTrafego[0];
      notasReal.push('Evidência nos remarks de ' + rotB + ': marcou tempo competitivo (' + fmtT(exTrB.calc) + ' s, ' +
        (exTrB.pos ? exTrB.pos + 'º' : '–') + ') mesmo sofrendo interferência registrada (' + exTrB.obs + ').');
    } else if (B.runsAtrasN >= 2 && B.real.comProblema === 0) {
      notasReal.push('Remarks de ' + rotB + ': chegadas atrás ocorreram em corridas limpas, sem interferência registrada que sugira tempo oculto não expresso.');
    }

    var todosDesc = A.real.desconhecidos.concat(B.real.desconhecidos.filter(function (x) { return A.real.desconhecidos.indexOf(x) < 0; }));
    if (todosDesc.length) {
      notasReal.push('Códigos de remarks não traduzidos (mantidos sem inventar significado): ' + todosDesc.join(', ') + '.');
    }

    // =========================================================================
    // SEÇÃO 5: AS 5 PERGUNTAS OBRIGATÓRIAS E CONCLUSÃO OBJETIVA (100% SIMÉTRICO)
    // =========================================================================

    // Índice cronométrico comparável individual (menor em segundos = mais forte)
    function indiceCronoIndividual(X) {
      if (X.nComp >= 1 && X.tempoHabitual !== null && X.mediaRobusta !== null) {
        var baseX = X.nComp >= 3
          ? (0.52 * X.mediaRobusta + 0.48 * X.tempoHabitual)
          : (0.55 * (ehNum(X.caoAnalise.mu) ? X.caoAnalise.mu : X.mediaRobusta) + 0.45 * X.tempoHabitual);
        var penPausa = (ehNum(X.caoAnalise.diasParado) && X.caoAnalise.diasParado >= 29) ? 0.06 : 0;
        var penTrap = X.caoAnalise.trapCoerente === false ? 0.025 : (X.caoAnalise.trapCoerente === true ? -0.01 : 0);
        return arred3(baseX + penPausa + penTrap);
      }
      if (ehNum(X.caoAnalise.mu)) return arred3(X.caoAnalise.mu);
      return null;
    }

    var indCronoA = indiceCronoIndividual(A);
    var indCronoB = indiceCronoIndividual(B);

    // Vantagem cronométrica pura (> 0 favorece A; < 0 favorece B)
    var vantTempos = 0;
    if (ambosDiretos && indCronoA !== null && indCronoB !== null) {
      vantTempos = arred3(indCronoB - indCronoA);
    } else if (ambosSecundarios && A.deltaSecMed !== null && B.deltaSecMed !== null) {
      vantTempos = arred3(B.deltaSecMed - A.deltaSecMed);
    } else if (indCronoA !== null && indCronoB !== null && !semBaseComp) {
      vantTempos = arred3((indCronoB - indCronoA) * 0.7);
    }

    // 5.1 Pergunta 1: Qual galgo possui os melhores tempos comparáveis?
    var respTempos = { vencedor: 'equilibrado', resumo: '' };
    if (semBaseComp) {
      respTempos.vencedor = 'indefinido';
      respTempos.resumo = 'Sem corridas comparáveis suficientes na pista ou distância para apontar superioridade cronométrica.';
    } else if (ambosDiretos) {
      if (Math.abs(vantTempos) < 0.04) {
        respTempos.vencedor = 'equilibrado';
        respTempos.resumo = 'Empate técnico nos tempos comparáveis (habitual ' + fmtT(A.tempoHabitual) + ' s em A vs ' + fmtT(B.tempoHabitual) + ' s em B; melhores ' + fmtT(A.melhor) + ' s vs ' + fmtT(B.melhor) + ' s).';
      } else {
        var mT = vantTempos > 0 ? 'A' : 'B';
        var gT = mT === 'A' ? A : B, pT = mT === 'A' ? B : A;
        var rotGT = mT === 'A' ? rotA : rotB;
        var notaPicoT = (pT.picoIsolado && pT.melhor < gT.melhor)
          ? ' (embora o rival tenha um pico isolado de ' + fmtT(pT.melhor) + ' s fora do seu padrão habitual de ' + fmtT(pT.tempoHabitual) + ' s)'
          : '';
        respTempos.vencedor = mT;
        respTempos.resumo = rotGT + ' — sustenta tempo habitual de ' + fmtT(gT.tempoHabitual) + ' s (melhor ' + fmtT(gT.melhor) + ' s) contra ' +
          fmtT(pT.tempoHabitual) + ' s (melhor ' + fmtT(pT.melhor) + ' s) do adversário' + notaPicoT + '.';
      }
    } else if (ambosSecundarios) {
      if (Math.abs(vantTempos) < 0.08) {
        respTempos.vencedor = 'equilibrado';
        respTempos.resumo = 'Equilíbrio na referência secundária de mesma distância (média +' + fmtT(A.deltaSecMed) + ' s vs +' + fmtT(B.deltaSecMed) + ' s para os respectivos vencedores).';
      } else {
        var mSec = vantTempos > 0 ? 'A' : 'B';
        respTempos.vencedor = mSec;
        respTempos.resumo = (mSec === 'A' ? rotA : rotB) + ' pela referência secundária na distância (correu mais próximo dos vencedores: +' +
          (mSec === 'A' ? A.deltaSecMed : B.deltaSecMed).toFixed(2) + ' s vs +' + (mSec === 'A' ? B.deltaSecMed : A.deltaSecMed).toFixed(2) + ' s, com cautela por serem pistas distintas).';
      }
    } else {
      var comBase = A.nComp >= 1 ? 'A' : 'B';
      var cObj = comBase === 'A' ? A : B;
      respTempos.vencedor = comBase;
      respTempos.resumo = (comBase === 'A' ? rotA : rotB) + ' é o único com tempo comprovado nesta pista e distância (habitual ' +
        fmtT(cObj.tempoHabitual) + ' s em ' + cObj.nComp + ' corrida(s)); o adversário depende de referência indireta.';
    }

    // 5.2 Pergunta 2: Qual apresenta melhor relação entre tempo e colocação?
    var scoreRelacao = arred3(vantagemRelacao + vantTempos * 0.35);
    var respRelacao = { vencedor: 'equilibrado', resumo: '' };
    if (semBaseComp) {
      respRelacao.vencedor = 'indefinido';
      respRelacao.resumo = 'Amostra insuficiente para confrontar tempos e colocações sob mesmas condições.';
    } else if (inversoes.length > 0 && Math.abs(vantagemRelacao) >= 0.03) {
      var vencInv = vantagemRelacao > 0 ? 'A' : 'B';
      var invPrincipal = inversoes.filter(function (x) { return x.favorece === vencInv; })[0] || inversoes[0];
      respRelacao.vencedor = vencInv;
      respRelacao.resumo = invPrincipal.texto;
    } else if (Math.abs(scoreRelacao) >= 0.045) {
      var mRel = scoreRelacao > 0 ? 'A' : 'B';
      var gRel = mRel === 'A' ? A : B, pRel = mRel === 'A' ? B : A;
      respRelacao.vencedor = mRel;
      respRelacao.resumo = (mRel === 'A' ? rotA : rotB) + ' — entrega relógio mais forte em relação às posições de chegada' +
        (gRel.deltaVencMed !== null && pRel.deltaVencMed !== null
          ? ' (mediana a +' + gRel.deltaVencMed.toFixed(2) + ' s do vencedor contra +' + pRel.deltaVencMed.toFixed(2) + ' s do rival).'
          : '.');
    } else {
      respRelacao.vencedor = 'equilibrado';
      respRelacao.resumo = 'Relação tempo × colocação equilibrada: as posições de chegada dos dois refletem de forma coerente os relógios registrados.';
    }

    // 5.3 Pergunta 3: Qual demonstra maior consistência?
    var scoreConsist = 0; // > 0 favorece A; < 0 favorece B
    if (A.consistencia !== null && B.consistencia !== null) {
      scoreConsist += u.clamp((B.consistencia - A.consistencia) * 1.2, -0.35, 0.35);
    } else if (A.nComp >= 3 && B.nComp <= 1) {
      scoreConsist += 0.18;
    } else if (B.nComp >= 3 && A.nComp <= 1) {
      scoreConsist -= 0.18;
    }
    if (freqA.de >= 2 && freqB.de >= 2) {
      scoreConsist += ((freqA.n / freqA.de) - (freqB.n / freqB.de)) * 0.25;
    }
    if (A.picoIsolado && !B.picoIsolado) scoreConsist -= 0.15;
    if (B.picoIsolado && !A.picoIsolado) scoreConsist += 0.15;
    scoreConsist = arred3(scoreConsist);

    var respConsist = { vencedor: 'equilibrado', resumo: '' };
    if (A.nComp < 2 && B.nComp < 2) {
      respConsist.vencedor = 'indefinido';
      respConsist.resumo = 'Menos de 2 corridas comparáveis na pista/distância para medir regularidade com segurança.';
    } else if (Math.abs(scoreConsist) >= 0.08) {
      var mCon = scoreConsist > 0 ? 'A' : 'B';
      var gCon = mCon === 'A' ? A : B, pCon = mCon === 'A' ? B : A;
      respConsist.vencedor = mCon;
      if (gCon.consistencia !== null && pCon.consistencia !== null) {
        respConsist.resumo = (mCon === 'A' ? rotA : rotB) + ' — oscila menos (±' + fmtT(gCon.consistencia) + ' s contra ±' + fmtT(pCon.consistencia) + ' s)' +
          (limiarCompetitivo !== null ? ' e repete tempos competitivos em ' + (mCon === 'A' ? freqA.n + '/' + freqA.de : freqB.n + '/' + freqB.de) + ' corridas.' : '.');
      } else {
        respConsist.resumo = (mCon === 'A' ? rotA : rotB) + ' — possui sequência comprovada na distância (' + gCon.nComp + ' corridas' +
          (limiarCompetitivo !== null ? ', ' + (mCon === 'A' ? freqA.n + '/' + freqA.de : freqB.n + '/' + freqB.de) + ' competitivas' : '') +
          '), enquanto o adversário tem amostra curta (' + pCon.nComp + ').';
      }
    } else {
      respConsist.vencedor = 'equilibrado';
      respConsist.resumo = 'Regularidade semelhante nos tempos recentes' +
        (A.consistencia !== null && B.consistencia !== null ? ' (±' + fmtT(A.consistencia) + ' s em A vs ±' + fmtT(B.consistencia) + ' s em B).' : '.');
    }

    // 5.4 Pergunta 4: Qual possui maior potencial competitivo?
    // Combina teto comprovado (com evidência!) + tempo habitual + relação tempo×colocação + tráfego superado + evolução
    var bonusEvidenciaA = (A.real.competitivasComTrafego.length >= 1 ? 0.03 : 0) + (A.tendencia !== null && A.tendencia <= -0.06 ? 0.025 : 0);
    var bonusEvidenciaB = (B.real.competitivasComTrafego.length >= 1 ? 0.03 : 0) + (B.tendencia !== null && B.tendencia <= -0.06 ? 0.025 : 0);
    var scorePotencial = arred3(vantTempos * 0.75 + vantagemRelacao * 0.85 + ajDesempenhoReal * 0.6 + (bonusEvidenciaA - bonusEvidenciaB));
    var respPotencial = { vencedor: 'equilibrado', resumo: '' };
    if (semBaseComp) {
      respPotencial.vencedor = 'indefinido';
      respPotencial.resumo = 'Sem evidências cronométricas comparáveis para atribuir potencial superior a um dos lados.';
    } else if (Math.abs(scorePotencial) >= 0.045) {
      var mPot = scorePotencial > 0 ? 'A' : 'B';
      var gPot = mPot === 'A' ? A : B;
      var razoesPot = [];
      if ((mPot === 'A' && vantTempos >= 0.04) || (mPot === 'B' && vantTempos <= -0.04)) razoesPot.push('melhor base cronométrica (' + fmtT(gPot.tempoHabitual) + ' s habitual)');
      if ((mPot === 'A' && vantagemRelacao >= 0.03) || (mPot === 'B' && vantagemRelacao <= -0.03)) razoesPot.push('tempos fortes mesmo em colocações discretas/turmas duras');
      if (gPot.real.competitivasComTrafego.length >= 1) razoesPot.push('relógio competitivo obtido apesar de tráfego verificado nos remarks');
      if (gPot.real.recuperador) razoesPot.push('capacidade comprovada de avançar curva a curva');
      else if (gPot.real.forteReta) razoesPot.push('finalização forte até a chegada');
      if (!razoesPot.length) razoesPot.push('conjunto superior de tempo, ritmo e sustentação');
      respPotencial.vencedor = mPot;
      respPotencial.resumo = (mPot === 'A' ? rotA : rotB) + ' — apoiado em ' + razoesPot.join(', ') + '.';
    } else {
      respPotencial.vencedor = 'equilibrado';
      respPotencial.resumo = 'Potencial competitivo equivalente pelos dados disponíveis na ficha, sem evidência concreta que separe os dois.';
    }

    // 5.5 Pergunta 5 e Conclusão Objetiva ('Vantagem do Galgo A' | 'Vantagem do Galgo B' | 'Confronto equilibrado')
    var difTotal = arred3(vantTempos + vantagemRelacao * 0.65 + ajDesempenhoReal * 0.50 + scoreConsist * 0.06);
    var sigmaA = ehNum(dA.sigma) && dA.sigma > 0 ? dA.sigma : 0.30;
    var sigmaB = ehNum(dB.sigma) && dB.sigma > 0 ? dB.sigma : 0.30;
    var zPar = difTotal / Math.hypot(sigmaA, sigmaB);

    var preferido = 'equilibrado';
    if (!semBaseComp && (Math.abs(difTotal) >= 0.055 || (Math.abs(vantagemRelacao) >= 0.05 && Math.abs(difTotal) >= 0.04)) && Math.abs(zPar) >= 0.11) {
      preferido = difTotal > 0 ? 'A' : 'B';
    }

    var veredito = preferido === 'A' ? 'Vantagem do Galgo A'
      : preferido === 'B' ? 'Vantagem do Galgo B'
      : 'Confronto equilibrado';

    // Grau de confiança ('alta' | 'moderada' | 'baixa') — nunca promete acerto!
    var confianca = 'baixa';
    var motivoConfianca = '';
    if (preferido === 'equilibrado') {
      confianca = 'baixa';
      motivoConfianca = semBaseComp
        ? 'Faltam corridas comparáveis na mesma pista/distância.'
        : 'Diferença cronométrica mínima frente à variação natural entre corridas; não se força escolha sem margem real.';
    } else {
      var gEscolhido = preferido === 'A' ? A : B;
      var pEscolhido = preferido === 'A' ? B : A;
      if (ambosSolidos && Math.abs(difTotal) >= 0.14 && Math.abs(zPar) >= 0.36 && !gEscolhido.picoIsolado && !corrida.handicap) {
        confianca = 'alta';
        motivoConfianca = 'Ambos têm 3+ corridas oficiais na mesma pista e distância, com vantagem clara tanto no tempo habitual quanto na consistência.';
      } else if (ambosDiretos && (A.nComp >= 2 && B.nComp >= 2) && Math.abs(difTotal) >= 0.07 && Math.abs(zPar) >= 0.18) {
        confianca = 'moderada';
        motivoConfianca = 'Vantagem sustentada em tempos comparáveis e relação tempo × colocação, sujeita a largada e trânsito na 1ª curva.';
      } else {
        confianca = 'baixa';
        motivoConfianca = !ambosDiretos
          ? 'Comparação apoiada parcialmente em referência secundária/indireta fora da pista atual (exige cautela).'
          : (pEscolhido.nComp < 2 || gEscolhido.nComp < 2)
            ? 'Amostra curta de corridas comparáveis na pista e distância.'
            : 'Margem estreita no confronto direto; vantagem técnica existe, porém com sensibilidade alta ao percurso.';
      }
    }

    // Checa se a simulação bruta de `analise.matriz` aponta sentido oposto (>55%) para explicar com transparência total
    var pSimA = (analise.matriz && analise.matriz[A.trap] && ehNum(analise.matriz[A.trap][B.trap])) ? analise.matriz[A.trap][B.trap] : 0.5;
    var notaDivergenciaSim = null;
    if ((preferido === 'A' && pSimA < 0.46) || (preferido === 'B' && pSimA > 0.54)) {
      notaDivergenciaSim = 'Nota de transparência: a média bruta do modelo geral inclinava levemente ao outro lado (' +
        Math.round((preferido === 'A' ? 1 - pSimA : pSimA) * 100) + '%), mas pelo protocolo técnico de tempos × colocações pesaram o ritmo habitual (sem distorção de pico isolado) e a qualidade dos relógios frente às colocações.';
    }

    var motivosConclusao = [];
    if (preferido === 'equilibrado') {
      motivosConclusao.push(respTempos.resumo);
      if (inversoes.length) motivosConclusao.push(inversoes[0].texto);
      else motivosConclusao.push(respRelacao.resumo);
      motivosConclusao.push('Grau de confiança baixo para tomada de posição: o protocolo recomenda cautela e não força vencedor quando os relógios se equivalem.');
    } else {
      var rotVenc = preferido === 'A' ? rotA : rotB;
      if (respTempos.vencedor === preferido) motivosConclusao.push(respTempos.resumo);
      if (respRelacao.vencedor === preferido) motivosConclusao.push(respRelacao.resumo);
      if (respConsist.vencedor === preferido) motivosConclusao.push(respConsist.resumo);
      if (respPotencial.vencedor === preferido && motivosConclusao.length < 3) motivosConclusao.push(respPotencial.resumo);
      if (!motivosConclusao.length) motivosConclusao.push(rotVenc + ' reúne melhor equilíbrio entre relógio habitual, percurso e sustentação.');
      if (notaDivergenciaSim) motivosConclusao.push(notaDivergenciaSim);
    }

    var textoEscolha = preferido === 'A'
      ? rotA + ' (' + veredito + ' · confiança ' + confianca + '). ' + motivoConfianca
      : preferido === 'B'
        ? rotB + ' (' + veredito + ' · confiança ' + confianca + '). ' + motivoConfianca
        : 'Confronto equilibrado (sem escolha forçada · confiança ' + confianca + '). ' + motivoConfianca;

    var saida = {
      ok: true,
      modo: 'UK_TEMPOS_AB',
      pista: corrida.pista || null,
      distancia: dist,
      grade: corrida.grade || null,
      a: {
        trap: A.trap, dogId: A.dogId, nome: A.nome, nComp: A.nComp,
        fichaCompleta: A.fichaCompleta, fonteHistorico: A.fonteHistorico, nOficiaisTotal: A.nOficiaisTotal,
        melhor: A.melhor, tempoHabitual: A.tempoHabitual, medianaCarreira: A.medianaCarreira, mediaRecente: A.mediaRecente, ultimo: A.ultimo,
        consistencia: A.consistencia, consistenciaCarreira: A.consistenciaCarreira, tendencia: A.tendencia, picoIsolado: A.picoIsolado,
        freqCompetitiva: freqA, vencMedEnfrentado: A.vencMedEnfrentado, deltaVencMed: A.deltaVencMed,
        melhorPodioFmt: fmtRegRun(A.melhorVitoria || A.melhorPodio, false),
        melhorAtrasFmt: fmtRegRun(A.melhorAtras, false),
        splitMed: A.real.splitMed, recuperador: A.real.recuperador, perdeReta: A.real.perdeReta, forteReta: A.real.forteReta,
        comProblema: A.real.comProblema, amostraObs: A.real.amostra,
        carreira: A.carreira
      },
      b: {
        trap: B.trap, dogId: B.dogId, nome: B.nome, nComp: B.nComp,
        fichaCompleta: B.fichaCompleta, fonteHistorico: B.fonteHistorico, nOficiaisTotal: B.nOficiaisTotal,
        melhor: B.melhor, tempoHabitual: B.tempoHabitual, medianaCarreira: B.medianaCarreira, mediaRecente: B.mediaRecente, ultimo: B.ultimo,
        consistencia: B.consistencia, consistenciaCarreira: B.consistenciaCarreira, tendencia: B.tendencia, picoIsolado: B.picoIsolado,
        freqCompetitiva: freqB, vencMedEnfrentado: B.vencMedEnfrentado, deltaVencMed: B.deltaVencMed,
        melhorPodioFmt: fmtRegRun(B.melhorVitoria || B.melhorPodio, false),
        melhorAtrasFmt: fmtRegRun(B.melhorAtras, false),
        splitMed: B.real.splitMed, recuperador: B.real.recuperador, perdeReta: B.real.perdeReta, forteReta: B.real.forteReta,
        comProblema: B.real.comProblema, amostraObs: B.real.amostra,
        carreira: B.carreira
      },
      comparabilidade: {
        nivel: nivelComp,
        itens: itensComp
      },
      temposColocacoes: {
        inversoes: inversoes,
        vantagemSeg: arred2(vantagemRelacao)
      },
      historico: {
        limiarCompetitivo: limiarCompetitivo,
        notas: notasHistorico
      },
      desempenhoReal: {
        notas: notasReal
      },
      respostas: {
        melhoresTempos: respTempos,
        relacaoTempoColocacao: respRelacao,
        maiorConsistencia: respConsist,
        maiorPotencial: respPotencial,
        escolhaConfronto: { vencedor: preferido, resumo: textoEscolha }
      },
      conclusao: {
        veredito: veredito, // 'Vantagem do Galgo A' | 'Vantagem do Galgo B' | 'Confronto equilibrado'
        preferido: preferido, // 'A' | 'B' | 'equilibrado'
        confianca: confianca, // 'alta' | 'moderada' | 'baixa'
        motivoConfianca: motivoConfianca,
        motivos: motivosConclusao,
        difEfetivaSeg: arred2(difTotal),
        notaDivergenciaSim: notaDivergenciaSim
      }
    };

    saida.textoFormatado = formatarTextoComparacaoUk(corrida, saida);
    return saida;
  }

  /** Formata o parecer completo do Protocolo de Comparação Técnica de Tempos — Galgo A × Galgo B (pronto para copiar). */
  function formatarTextoComparacaoUk(corrida, rel) {
    var L = [];
    L.push('=== PROTOCOLO DE COMPARAÇÃO TÉCNICA DE TEMPOS (UK) — GALGO A × GALGO B ===');
    L.push((corrida.pista || 'Pista') + (corrida.numero ? ' · Corrida ' + corrida.numero : '') + ' · ' + (rel.distancia || '') + ' m · Categoria ' + (rel.grade || '–'));
    L.push('Galgo A: #' + rel.a.trap + ' ' + rel.a.nome + '  ×  Galgo B: #' + rel.b.trap + ' ' + rel.b.nome);
    L.push('');
    L.push('1. COMPARAÇÃO DE TEMPOS E COLOCAÇÕES');
    L.push('- Galgo A (#' + rel.a.trap + ' ' + rel.a.nome + '): melhor em pódio ' + rel.a.melhorPodioFmt + ' | melhor chegando atrás (3º–6º) ' + rel.a.melhorAtrasFmt);
    L.push('- Galgo B (#' + rel.b.trap + ' ' + rel.b.nome + '): melhor em pódio ' + rel.b.melhorPodioFmt + ' | melhor chegando atrás (3º–6º) ' + rel.b.melhorAtrasFmt);
    if (rel.temposColocacoes.inversoes.length) {
      rel.temposColocacoes.inversoes.forEach(function (inv) { L.push('* ' + inv.texto); });
    } else {
      L.push('- ' + rel.respostas.relacaoTempoColocacao.resumo);
    }

    L.push('');
    L.push('2. COMPARABILIDADE OBRIGATÓRIA');
    rel.comparabilidade.itens.forEach(function (it) { L.push('- ' + it); });

    L.push('');
    L.push('3. ANÁLISE DO HISTÓRICO (SEQUÊNCIA E CONSISTÊNCIA)');
    rel.historico.notas.forEach(function (n) { L.push('- ' + n); });

    L.push('');
    L.push('4. ANÁLISE DO DESEMPENHO REAL (SPLIT, CURVAS, REMARKS E RETA)');
    if (rel.desempenhoReal.notas.length) {
      rel.desempenhoReal.notas.forEach(function (n) { L.push('- ' + n); });
    } else {
      L.push('- Sem divergências marcantes de split, curvas ou tráfego nos dados visíveis.');
    }

    L.push('');
    L.push('5. CONCLUSÃO COMPARATIVA');
    L.push('- Melhores tempos comparáveis: ' + rel.respostas.melhoresTempos.resumo);
    L.push('- Melhor relação tempo × colocação: ' + rel.respostas.relacaoTempoColocacao.resumo);
    L.push('- Maior consistência: ' + rel.respostas.maiorConsistencia.resumo);
    L.push('- Maior potencial competitivo: ' + rel.respostas.maiorPotencial.resumo);
    L.push('- Escolha no confronto direto: ' + rel.respostas.escolhaConfronto.resumo);
    L.push('');
    L.push('VEREDITO OBJETIVO: ' + rel.conclusao.veredito.toUpperCase() + ' (Grau de confiança: ' + rel.conclusao.confianca + ')');
    rel.conclusao.motivos.forEach(function (m) { L.push('  • ' + m); });
    L.push('Nota metodológica: estimativa técnica fundamentada nos tempos e condições registradas na ficha, sem projeções artificiais nem promessa de resultado.');
    return L.join('\n');
  }

  G.motor.ehCorridaUk = ehCorridaUk;
  G.motor.inspecionarCampoUk = inspecionarCampoUk;
  G.motor.compararTemposUk = compararTemposUk;
})(typeof window !== 'undefined' ? (window.G = window.G || {}) : (globalThis.G = globalThis.G || {}));
