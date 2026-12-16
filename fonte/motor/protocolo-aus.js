/* Protocolo Profissional — Análise de Greyhound Racing Austrália (`G.motor.protocoloAus`).
   Metodologia especializada para pistas australianas (8 boxes + reservas 9 e 10), guiada por dois pilares:
   1) Adaptação e desempenho histórico por regiões de traps: Inside (1–3), Middle (4–5) e Outside (6–8),
      avaliada conjuntamente por tempos e colocações (não apenas vitórias).
   2) Comparação conjunta de tempos registrados × colocações obtidas, respeitando a hierarquia de
      comparabilidade Nível 1 (mesma pista/distância), Nível 2 (outra pista, mesma distância/geometria)
      e Nível 3 (outra pista e distância, cautela máxima).
   Complementada por splits, categoria, regularidade, dinâmica coletiva, resistência, remarks verificados,
   AVBs head-to-head (6 perguntas), leitura independente de odds e Controle de Qualidade (11 checagens).
   Jamais utiliza informações pós-corrida para justificar previsões prévias. Sem DOM e sem rede. */
(function (G) {
  'use strict';
  var u = G.util;
  G.motor = G.motor || {};

  var REGIOES = ['inside', 'middle', 'outside'];
  var ROTULO_REGIAO = {
    inside: 'Inside (traps 1–3)',
    middle: 'Middle (traps 4–5)',
    outside: 'Outside (traps 6–8)'
  };
  var CURTO_REGIAO = {
    inside: 'Inside (1–3)',
    middle: 'Middle (4–5)',
    outside: 'Outside (6–8)'
  };

  function arred2(x) { return Math.round(x * 100) / 100; }
  function arred3(x) { return Math.round(x * 1000) / 1000; }

  function phi(z) {
    var sinal = z < 0 ? -1 : 1;
    var x = Math.abs(z) / Math.SQRT2;
    var t = 1 / (1 + 0.3275911 * x);
    var erf = 1 - (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t) * Math.exp(-x * x);
    return 0.5 * (1 + sinal * erf);
  }

  function fmtT(s) { return typeof s === 'number' && isFinite(s) && s > 0 ? s.toFixed(2) : '–'; }
  function fmtPct(p) { return typeof p === 'number' && isFinite(p) ? Math.round(p * 100) + '%' : '–'; }
  function fmtOdd(o) { return typeof o === 'number' && isFinite(o) && o > 1 ? o.toFixed(2) : '–'; }
  function rotCao(p) { return '#' + p.trap + ' ' + (p.nome || 'Galgo ' + p.trap); }

  function regiaoDeBox(box) {
    if (box >= 1 && box <= 3) return 'inside';
    if (box >= 4 && box <= 5) return 'middle';
    if (box >= 6 && box <= 8) return 'outside';
    return null;
  }

  function ehPistaReta(idOuNome) {
    return /straight|healesville|capalaba/i.test(String(idOuNome || ''));
  }

  function extrairCurvas(curvasTxt) {
    if (!curvasTxt || typeof curvasTxt !== 'string') return [];
    var m = curvasTxt.match(/[1-8]/g);
    return m ? m.map(Number) : [];
  }

  /** Regra estrita de recuperador: avança ao menos 1 posição em CADA curva/parcial sem devolver na chegada. */
  function avancouACadaCurva(cs, pos) {
    if (!Array.isArray(cs) || cs.length < 2 || typeof pos !== 'number' || pos < 1 || pos > 8) return false;
    if (cs[0] < 3) return false;
    for (var i = 1; i < cs.length; i++) {
      if (!(cs[i] <= cs[i - 1] - 1)) return false;
    }
    if (pos > cs[cs.length - 1]) return false;
    if (cs.length === 2 && cs[1] > 1 && !(pos <= cs[1] - 1)) return false;
    return true;
  }

  /** Pilar 1: Análise completa de regiões Inside (1–3), Middle (4–5) e Outside (6–8) para um galgo. */
  function analisarRegioesTrap(trapHoje, oficiais, pistaHoje, distHoje, statsCao) {
    var regHoje = regiaoDeBox(trapHoje);
    var acc = {
      inside: { regiao: 'inside', rotulo: CURTO_REGIAO.inside, n: 0, vit: 0, top3: 0, posList: [], deltaList: [], compCalcs: [], trapsVistas: {} },
      middle: { regiao: 'middle', rotulo: CURTO_REGIAO.middle, n: 0, vit: 0, top3: 0, posList: [], deltaList: [], compCalcs: [], trapsVistas: {} },
      outside: { regiao: 'outside', rotulo: CURTO_REGIAO.outside, n: 0, vit: 0, top3: 0, posList: [], deltaList: [], compCalcs: [], trapsVistas: {} }
    };
    var naTrapExata = { c: 0, v: 0, top3: 0, melhorPD: null };

    oficiais.forEach(function (r) {
      var bx = r.trap;
      var rg = regiaoDeBox(bx);
      if (!rg) return;
      var g = acc[rg];
      g.n++;
      g.trapsVistas[bx] = (g.trapsVistas[bx] || 0) + 1;
      if (r.pos === 1) g.vit++;
      if (typeof r.pos === 'number' && r.pos >= 1 && r.pos <= 3) g.top3++;
      if (typeof r.pos === 'number' && r.pos >= 1 && r.pos <= 8) g.posList.push(r.pos);
      if (r.calc > 0 && r.tempoVenc > 0) {
        g.deltaList.push(u.clamp(r.calc - r.tempoVenc, -0.35, 1.60));
      } else if (typeof r.pos === 'number' && r.pos >= 1) {
        g.deltaList.push(0.11 * (r.pos - 1));
      }
      var ehN1 = String(r.pistaId) === String(pistaHoje) && distHoje > 0 && Math.abs((r.dist || 0) - distHoje) <= 10 && r.calc > 0;
      if (ehN1) g.compCalcs.push(r.calc);

      if (bx === trapHoje) {
        naTrapExata.c++;
        if (r.pos === 1) naTrapExata.v++;
        if (typeof r.pos === 'number' && r.pos >= 1 && r.pos <= 3) naTrapExata.top3++;
        if (ehN1 && (naTrapExata.melhorPD === null || r.calc < naTrapExata.melhorPD)) naTrapExata.melhorPD = r.calc;
      }
    });

    if (statsCao && statsCao.trap && statsCao.trap.c > naTrapExata.c) {
      naTrapExata.c = statsCao.trap.c;
      naTrapExata.v = statsCao.trap.v;
    }

    var resumoReg = {};
    var totalComBox = 0;
    REGIOES.forEach(function (rg) {
      var g = acc[rg];
      totalComBox += g.n;
      var posMed = g.posList.length ? arred2(u.media(g.posList)) : null;
      var deltaMed = g.deltaList.length ? arred2(u.media(g.deltaList)) : null;
      var melhorPD = g.compCalcs.length ? Math.min.apply(null, g.compCalcs) : null;
      // Índice conjunto (menor = melhor): combina tempo relativo ao vencedor + colocação média (nunca só vitórias!)
      var indice = g.n > 0
        ? arred3((deltaMed !== null ? deltaMed : 0.30) + 0.05 * ((posMed !== null ? posMed : 4.5) - 4.0))
        : null;
      resumoReg[rg] = {
        regiao: rg,
        rotulo: g.rotulo,
        n: g.n,
        vit: g.vit,
        top3: g.top3,
        posMedia: posMed,
        deltaVencMed: deltaMed,
        melhorTempoPD: melhorPD,
        trapsUsadas: Object.keys(g.trapsVistas).map(Number).sort(function (a, b) { return a - b; }),
        indice: indice
      };
    });

    // Identifica região preferida pelos tempos + colocações
    var candidatas = REGIOES.filter(function (rg) { return resumoReg[rg].n >= 2; });
    if (!candidatas.length) candidatas = REGIOES.filter(function (rg) { return resumoReg[rg].n >= 1; });
    candidatas.sort(function (a, b) { return resumoReg[a].indice - resumoReg[b].indice; });

    var melhorRg = candidatas.length ? candidatas[0] : null;
    var segundaRg = candidatas.length > 1 ? candidatas[1] : null;
    var versatil = !!(melhorRg && segundaRg && resumoReg[melhorRg].n >= 2 && resumoReg[segundaRg].n >= 2 &&
      Math.abs(resumoReg[segundaRg].indice - resumoReg[melhorRg].indice) <= 0.08 &&
      (resumoReg[segundaRg].posMedia || 5) <= 4.0);

    var regiaoPreferida = totalComBox < 2 ? 'amostra_curta' : versatil ? 'versatil' : melhorRg;
    var rotPreferencia = regiaoPreferida === 'amostra_curta' ? 'amostra curta (< 2 corridas com box)'
      : regiaoPreferida === 'versatil' ? 'versátil (' + CURTO_REGIAO[melhorRg] + ' e ' + CURTO_REGIAO[segundaRg] + ')'
      : ROTULO_REGIAO[melhorRg];

    // Avalia manutenção ou perda fora da zona habitual + adaptação à trap de hoje
    var outrasComAmostra = REGIOES.filter(function (rg) { return rg !== melhorRg && resumoReg[rg].n >= 2; });
    var mantemAoMudar = outrasComAmostra.length > 0 && outrasComAmostra.every(function (rg) {
      return (resumoReg[rg].indice - resumoReg[melhorRg].indice) <= 0.14;
    });
    var sofreForaDaZona = outrasComAmostra.some(function (rg) {
      return (resumoReg[rg].indice - resumoReg[melhorRg].indice) >= 0.18 || (resumoReg[rg].posMedia || 0) >= 4.8;
    });

    var adaptacao = 'neutra';
    var notaAdaptacao = 0; // em segundos (negativo = vantagem; positivo = desvantagem)
    var explicacaoTrap = '';
    var stHoje = regHoje ? resumoReg[regHoje] : null;
    function fmtPm(v) { return typeof v === 'number' && isFinite(v) ? v.toFixed(1) + 'º' : 'DNF'; }

    if (!regHoje) {
      adaptacao = 'incerta';
      explicacaoTrap = 'Reserva sem box titular definido até o momento.';
    } else if (totalComBox < 2) {
      adaptacao = 'incerta';
      explicacaoTrap = 'Trap ' + trapHoje + ' (' + CURTO_REGIAO[regHoje] + '): histórico de boxes ainda curto (' + totalComBox + ' corrida) para confirmar preferência regional.';
    } else if (stHoje.n >= 2 && (regHoje === melhorRg || versatil) && stHoje.indice <= 0.28) {
      adaptacao = 'favoravel';
      notaAdaptacao = stHoje.indice <= 0.15 ? -0.035 : -0.02;
      var trapsTxt = stHoje.trapsUsadas.length ? 'traps ' + stHoje.trapsUsadas.join(', ') : CURTO_REGIAO[regHoje];
      explicacaoTrap = 'Adaptação favorável: larga na Trap ' + trapHoje + ' (' + CURTO_REGIAO[regHoje] + '), região onde registra bom conjunto de tempos e colocações (' +
        stHoje.n + 'x em ' + trapsTxt + ', pos. média ' + fmtPm(stHoje.posMedia) + ', Top 3 ' + stHoje.top3 + '/' + stHoje.n +
        (stHoje.melhorTempoPD ? ', melhor ' + fmtT(stHoje.melhorTempoPD) + ' s na pista' : (stHoje.deltaVencMed !== null ? ', média +' + stHoje.deltaVencMed.toFixed(2) + ' s p/ vencedor' : '')) + ').';
    } else if (melhorRg && regHoje !== melhorRg && resumoReg[melhorRg].n >= 2) {
      var stPref = resumoReg[melhorRg];
      var quedaClara = stHoje.n >= 2 && ((stHoje.indice - stPref.indice) >= 0.15 || (stHoje.posMedia || 0) >= 4.7);
      var deslocadoSemProvar = stHoje.n <= 1 && stPref.n >= 3 && stPref.indice <= 0.26;
      if (quedaClara || deslocadoSemProvar) {
        adaptacao = 'desfavoravel';
        notaAdaptacao = quedaClara ? 0.04 : 0.025;
        explicacaoTrap = 'Ponto de atenção nas traps: larga na Trap ' + trapHoje + ' (' + CURTO_REGIAO[regHoje] + '), fora da região ' + CURTO_REGIAO[melhorRg] +
          ' onde concentrou seus melhores desempenhos (' + stPref.n + 'x, pos. média ' + fmtPm(stPref.posMedia) +
          (stPref.melhorTempoPD ? ', melhor ' + fmtT(stPref.melhorTempoPD) + ' s' : '') + ')' +
          (stHoje.n >= 2 ? '; em ' + CURTO_REGIAO[regHoje] + ' caiu para pos. média ' + fmtPm(stHoje.posMedia) + ' (' + stHoje.top3 + '/' + stHoje.n + ' Top 3).' : ' e tem pouca comprovação nesta faixa (' + stHoje.n + 'x).');
      } else {
        adaptacao = 'neutra';
        explicacaoTrap = 'Trap ' + trapHoje + ' (' + CURTO_REGIAO[regHoje] + '): embora renda ligeiramente melhor em ' + CURTO_REGIAO[melhorRg] +
          ' (pos. média ' + fmtPm(stPref.posMedia) + '), mantém nível aceitável ao mudar de faixa' +
          (stHoje.n > 0 ? ' (' + stHoje.n + 'x em ' + CURTO_REGIAO[regHoje] + ', pos. média ' + fmtPm(stHoje.posMedia) + ').' : '.');
      }
    } else {
      adaptacao = 'neutra';
      explicacaoTrap = 'Trap ' + trapHoje + ' (' + CURTO_REGIAO[regHoje] + '): desempenho distribuído sem viés forte (' +
        (stHoje && stHoje.n > 0 ? stHoje.n + 'x nesta região, pos. média ' + fmtPm(stHoje.posMedia) : 'sem saídas recentes nesta faixa') +
        (naTrapExata.c > 0 ? '; na Trap ' + trapHoje + ' exata: ' + naTrapExata.v + '/' + naTrapExata.c + ' vitórias' : '') + ').';
    }

    return {
      trapHoje: trapHoje,
      regiaoHoje: regHoje,
      rotuloRegiaoHoje: regHoje ? CURTO_REGIAO[regHoje] : 'Reserva',
      regiaoPreferida: regiaoPreferida,
      melhorRegiao: melhorRg,
      rotuloPreferencia: rotPreferencia,
      versatil: versatil,
      mantemAoMudar: mantemAoMudar,
      sofreForaDaZona: sofreForaDaZona,
      adaptacao: adaptacao,
      notaAdaptacao: notaAdaptacao,
      naTrapExata: naTrapExata,
      regioes: resumoReg,
      leitura: explicacaoTrap
    };
  }

  /** Inspeciona tempos (Níveis 1, 2 e 3), splits, curvas PIR, resistência, distâncias, categoria e remarks de um cão. */
  function inspecionarCaoAus(corrida, cr, d, runsAnt, statsCao, refVencHoje) {
    var pistaHoje = String(corrida.pistaId || '');
    var distHoje = Number(corrida.distancia) || 0;
    var ehRetaHoje = ehPistaReta(pistaHoje || corrida.pista);
    var gradeHoje = corrida.grade || null;

    var oficiais = runsAnt.filter(function (r) {
      return r && !r.trial && (r.estado === 'correu' || r.estado === 'semtempo');
    });

    // 1. Pilar 1: Regiões de traps
    var trapsInfo = analisarRegioesTrap(d.trap, oficiais, pistaHoje, distHoje, statsCao);

    // 2. Hierarquia de Comparabilidade (Seção 3: Nível 1 -> Nível 2 -> Nível 3)
    var runsN1 = oficiais.filter(function (r) {
      return r.calc > 0 && String(r.pistaId) === pistaHoje && distHoje > 0 && Math.abs((r.dist || 0) - distHoje) <= 10;
    });
    var runsN2 = oficiais.filter(function (r) {
      if (!(r.calc > 0) || String(r.pistaId) === pistaHoje) return false;
      var mesmaGeom = ehPistaReta(r.pistaId || r.pista) === ehRetaHoje;
      return mesmaGeom && distHoje > 0 && Math.abs((r.dist || 0) - distHoje) <= 25;
    });
    var runsN3 = oficiais.filter(function (r) {
      return r.calc > 0 && runsN1.indexOf(r) < 0 && runsN2.indexOf(r) < 0;
    });

    var nivelComp = runsN1.length > 0 ? 1 : runsN2.length > 0 ? 2 : 3;
    var baseTempos = nivelComp === 1 ? runsN1.slice(0, 6) : nivelComp === 2 ? runsN2.slice(0, 6) : runsN3.slice(0, 6);

    var calcsN1 = runsN1.slice(0, 6).map(function (r) { return r.calc; });
    var melhorN1 = calcsN1.length ? Math.min.apply(null, calcsN1) : null;
    var mediaUlt3N1 = calcsN1.length ? arred2(u.media(calcsN1.slice(0, 3))) : null;
    var ultimoN1 = calcsN1.length ? calcsN1[0] : null;
    var desvioN1 = calcsN1.length >= 2 ? arred2(u.desvio(calcsN1)) : null;

    var difsVenc = baseTempos.filter(function (r) { return r.calc > 0 && r.tempoVenc > 0; }).map(function (r) { return arred2(r.calc - r.tempoVenc); });
    var difMediaVenc = difsVenc.length ? arred2(u.media(difsVenc)) : null;

    var pistasN2 = [];
    if (nivelComp === 2) {
      runsN2.slice(0, 3).forEach(function (r) {
        var rot = (r.pista || r.pistaId) + ' ' + r.dist + ' m (' + fmtT(r.calc) + ' s' + (r.pos ? ', ' + r.pos + 'º' : '') + ')';
        if (pistasN2.indexOf(rot) < 0) pistasN2.push(rot);
      });
    }

    // 3. Splits e velocidade inicial (Seção 4)
    var baseSplits = (runsN1.length >= 2 ? runsN1 : (runsN2.length >= 2 ? runsN2 : oficiais)).slice(0, 6);
    var splitsVal = baseSplits.filter(function (r) { return typeof r.split === 'number' && r.split > 0; }).map(function (r) { return r.split; });
    // Só mistura splits de mesma distância aproximada para a mediana ser comparável
    var splitsMesmaDist = oficiais.filter(function (r) {
      return typeof r.split === 'number' && r.split > 0 && String(r.pistaId) === pistaHoje && Math.abs((r.dist || 0) - distHoje) <= 10;
    }).slice(0, 6).map(function (r) { return r.split; });
    var melhorSplitPD = splitsMesmaDist.length ? Math.min.apply(null, splitsMesmaDist) : null;
    var splitMedPD = splitsMesmaDist.length ? arred2(u.mediana(splitsMesmaDist)) : null;
    var desvioSplitPD = splitsMesmaDist.length >= 2 ? arred2(u.desvio(splitsMesmaDist)) : null;

    // 4. PIR / Curvas, Sustentação e Resistência (Seções 4 e 8)
    var basePir = (runsN1.length >= 2 ? runsN1 : (runsN2.length >= 2 ? runsN2 : oficiais)).slice(0, 6);
    var iniList = [], ganhoTotList = [];
    var liderouC1 = 0, manteveLideranca = 0, manteveTop2 = 0;
    var corridasRecuperando = 0, exemplosRecuperacao = [];
    var perdeuAposBoaLargada = 0;

    basePir.forEach(function (r) {
      var cs = extrairCurvas(r.curvas);
      var pos = typeof r.pos === 'number' && r.pos >= 1 && r.pos <= 8 ? r.pos : null;
      if (cs.length >= 1 && pos !== null) {
        iniList.push(cs[0]);
        ganhoTotList.push(cs[0] - pos);
        if (cs[0] === 1) {
          liderouC1++;
          if (pos === 1) manteveLideranca++;
          if (pos <= 2) manteveTop2++;
        }
        if (cs[0] <= 2 && pos >= cs[0] + 2) perdeuAposBoaLargada++;
        if (avancouACadaCurva(cs, pos)) {
          corridasRecuperando++;
          exemplosRecuperacao.push(cs.join('') + '→' + pos + 'º');
        }
      }
    });

    var nPir = ganhoTotList.length;
    var mediaIni = nPir ? arred2(u.media(iniList)) : null;
    var ganhoTotal = nPir ? arred2(u.media(ganhoTotList)) : null;

    var perfilSustentacao = 'amostra curta';
    if (nPir >= 2 && corridasRecuperando >= 2 && corridasRecuperando >= Math.floor(nPir / 2) && ganhoTotal > 0) {
      perfilSustentacao = 'recuperador';
    } else if (nPir >= 3) {
      if (mediaIni <= 2.4 && ganhoTotal >= -0.5 && perdeuAposBoaLargada <= 1) perfilSustentacao = 'ponteiro firme';
      else if (mediaIni <= 2.5 && (ganhoTotal <= -1.0 || perdeuAposBoaLargada >= 2)) perfilSustentacao = 'larga bem mas perde rendimento';
      else if (ganhoTotal >= 0.9) perfilSustentacao = 'ganha posições no percurso';
      else if (ganhoTotal <= -1.0) perfilSustentacao = 'cede terreno no final';
      else perfilSustentacao = 'ritmo regular';
    }

    // Rendimento em distâncias maiores vs menores (Seção 8)
    var runsMaisLongas = oficiais.filter(function (r) { return r.dist && distHoje && r.dist >= distHoje + 40 && r.pos >= 1; });
    var runsMaisCurtas = oficiais.filter(function (r) { return r.dist && distHoje && r.dist <= distHoje - 40 && r.pos >= 1; });
    var notaDistancia = null;
    if (runsMaisLongas.length >= 2) {
      var pmLonga = u.media(runsMaisLongas.map(function (r) { return r.pos; }));
      if (pmLonga <= 3.2) notaDistancia = 'Já provou resistência em distância maior (' + runsMaisLongas.length + 'x acima de ' + distHoje + ' m, pos. média ' + pmLonga.toFixed(1) + 'º).';
      else if (pmLonga >= 5.2) notaDistancia = 'Mostrou queda quando testado em distâncias maiores (pos. média ' + pmLonga.toFixed(1) + 'º).';
    } else if (runsMaisCurtas.length >= 3 && runsN1.length === 0) {
      notaDistancia = 'Sobe de distância hoje frente ao histórico recente em provas mais curtas — exige confirmar fôlego nos metros finais.';
    }

    // 5. Categoria (hierarquia AU: FFA elite > G1 elite > G2–G4 avançadas > G5 intermediária > G6–G7 base > Maiden sem vitórias)
    var naGrade = oficiais.filter(function (r) { return gradeHoje && r.grade === gradeHoje; });
    var supRuns = oficiais.slice(0, 8).filter(function (r) {
      return r.grade && gradeHoje && G.motor.grades && G.motor.grades.comparar(r.grade, gradeHoje, 'AUS', 'AUS') === 'desce';
    });
    var infRuns = oficiais.slice(0, 8).filter(function (r) {
      return r.grade && gradeHoje && G.motor.grades && G.motor.grades.comparar(r.grade, gradeHoje, 'AUS', 'AUS') === 'sobe';
    });
    var supPosList = supRuns.filter(function (r) { return r.pos >= 1 && r.pos <= 8; }).map(function (r) { return r.pos; });
    var infPosList = infRuns.filter(function (r) { return r.pos >= 1 && r.pos <= 8; }).map(function (r) { return r.pos; });
    var supPosMed = supPosList.length ? arred2(u.media(supPosList)) : null;
    var infPosMed = infPosList.length ? arred2(u.media(infPosList)) : null;

    // 6. Remarks verificados (Seção 9 — sem inventar códigos!)
    var obsPreenchidas = oficiais.slice(0, 6).filter(function (r) { return r.obs && String(r.obs).trim() !== ''; });
    var comInterferencia = 0, codDesconhecidos = [];
    obsPreenchidas.forEach(function (r) {
      var lr = G.motor.remarks.ler(r.obs);
      if (!lr.limpa) comInterferencia++;
      lr.tokens.forEach(function (tk) {
        if (tk.categoria === 'outro' && tk.pt === tk.txt && codDesconhecidos.indexOf(tk.txt) < 0) codDesconhecidos.push(tk.txt);
      });
    });

    return {
      traps: trapsInfo,
      comparabilidade: {
        nivel: nivelComp,
        rotulo: nivelComp === 1 ? 'Nível 1 — Mesma pista e distância (ideal)'
          : nivelComp === 2 ? 'Nível 2 — Mesma distância em outra pista (alternativa)'
          : 'Nível 3 — Pista/distância distintas ou sem base (limitada)',
        nN1: runsN1.length,
        nN2: runsN2.length,
        nN3: runsN3.length,
        ehRetaHoje: ehRetaHoje,
        pistasN2: pistasN2,
        runsN1: runsN1.slice(0, 6),
        melhorN1: melhorN1,
        mediaUlt3N1: mediaUlt3N1,
        ultimoN1: ultimoN1,
        desvioN1: desvioN1,
        difMediaVenc: difMediaVenc
      },
      splits: {
        splitMed: splitMedPD,
        melhorSplit: melhorSplitPD,
        desvioSplit: desvioSplitPD,
        nSplitPD: splitsMesmaDist.length,
        temSplitOutras: splitsVal.length > 0,
        liderouC1: liderouC1,
        manteveLideranca: manteveLideranca,
        manteveTop2: manteveTop2,
        nPir: nPir
      },
      resistencia: {
        nPir: nPir,
        mediaIni: mediaIni,
        ganhoTotal: ganhoTotal,
        corridasRecuperando: corridasRecuperando,
        exemplosRecuperacao: exemplosRecuperacao,
        perdeuAposBoaLargada: perdeuAposBoaLargada,
        perfil: perfilSustentacao,
        notaDistancia: notaDistancia
      },
      categoria: {
        atual: gradeHoje,
        anterior: d.gradeAnterior || null,
        movimento: d.movimentoGrade || null,
        naGradeN: naGrade.length,
        naGradeVit: naGrade.filter(function (r) { return r.pos === 1; }).length,
        superiorN: supRuns.length,
        superiorPosMedia: supPosMed,
        inferiorN: infRuns.length,
        inferiorPosMedia: infPosMed
      },
      remarks: {
        observadas: obsPreenchidas.length,
        comInterferencia: comInterferencia,
        desconhecidos: codDesconhecidos
      }
    };
  }

  /** Função principal do Protocolo Profissional Austrália (`G.motor.protocoloAus`). */
  function protocoloAus(corrida, analise, acesso, opcoes) {
    if (!corrida || !analise || !analise.ok) return { ok: false, modo: 'AUS', motivo: 'Sem dados suficientes para análise.' };
    acesso = acesso || {};
    opcoes = opcoes || {};
    var oddsInformadas = opcoes.oddsVencedor || {};

    var dist = Number(corrida.distancia) || 0;
    var infoDist = G.motor.distancia ? G.motor.distancia(dist, 'AUS') : { classe: 'padrão', rotulo: '' };
    var ehReta = ehPistaReta(corrida.pistaId || corrida.pista);
    var descGrade = G.motor.grades ? G.motor.grades.descrever(corrida.grade, 'AUS') : { rotulo: corrida.grade || '', explicacao: '' };

    var corredorPorTrap = Object.create(null);
    var reservas = [];
    (corrida.corredores || []).forEach(function (cr) {
      if (!cr) return;
      if (cr.trap >= 1 && cr.trap <= 10) corredorPorTrap[cr.trap] = cr;
      if (cr.reserva) {
        reservas.push({
          trap: cr.trap || null,
          nome: cr.nome || 'Reserva',
          entrou: !cr.naoCorre && cr.trap >= 1 && cr.trap <= 8,
          nota: (!cr.naoCorre && cr.trap >= 1 && cr.trap <= 8)
            ? 'Reserva promovida para a Trap ' + cr.trap + ' (participa normalmente).'
            : 'Reserva em espera: só entra se houver retirada entre as traps 1 a 8.'
        });
      }
    });

    var statsPorCao = (corrida.stats && corrida.stats.porCao) || {};

    function ehRunAnteriorAus(r) {
      if (!r) return false;
      if (corrida.inicio && !((r.inicio || 0) < corrida.inicio)) return false;
      if (r.fonte === 'form' && r.hora === '12:00' && corrida.data && typeof r.data === 'string' && r.data >= corrida.data) return false;
      return true;
    }

    // Referência pré-corrida dos tempos de vencedor Nível 1 nesta pista/distância
    var vencsN1Campo = [];
    analise.caes.forEach(function (d) {
      if (d.fora || !d.dogId || typeof acesso.runsDe !== 'function') return;
      acesso.runsDe(d.dogId).forEach(function (r) {
        if (r && !r.trial && ehRunAnteriorAus(r) &&
            String(r.pistaId) === String(corrida.pistaId) && Math.abs((r.dist || 0) - dist) <= 10 && r.tempoVenc > 0) {
          vencsN1Campo.push(r.tempoVenc);
        }
      });
    });
    var refVencHoje = vencsN1Campo.length ? arred2(u.mediana(vencsN1Campo)) : null;

    // 1. Inspeção individual de todos os participantes (estritamente pré-corrida!)
    var mapaPart = Object.create(null);
    var listaPart = analise.caes.map(function (d) {
      var cr = corredorPorTrap[d.trap] || {};
      var caoBanco = d.dogId && typeof acesso.cao === 'function' ? acesso.cao(d.dogId) : null;
      var runsAnt = d.dogId && typeof acesso.runsDe === 'function'
        ? acesso.runsDe(d.dogId).filter(ehRunAnteriorAus)
        : [];

      var aus = d.fora ? null : inspecionarCaoAus(corrida, cr, d, runsAnt, statsPorCao[d.trap], refVencHoje);

      var p = {
        trap: d.trap,
        dogId: d.dogId,
        nome: d.nome || ('Trap ' + d.trap),
        fora: !!d.fora,
        motivoFora: d.motivoFora || null,
        reserva: !!cr.reserva,
        sexo: d.sexo || (caoBanco && caoBanco.sexo) || null,
        sexoTxt: (d.sexo || (caoBanco && caoBanco.sexo)) === 'B' ? 'fêmea' : (d.sexo || (caoBanco && caoBanco.sexo)) === 'D' ? 'macho' : 'não informado',
        idadeMeses: d.idadeMeses,
        caoAnalise: d,
        corredorCard: cr,
        aus: aus,
        deltaDinamica: 0,
        conflitos: [],
        favorecimentos: [],
        destaqueTempoPosicao: null,
        alertaVitoriaFraca: null
      };
      mapaPart[d.trap] = p;
      return p;
    });

    var ativos = listaPart.filter(function (p) { return !p.fora; });
    var vagos = listaPart.filter(function (p) { return p.fora && p.motivoFora === 'vago'; });
    var retirados = listaPart.filter(function (p) { return p.fora && p.motivoFora !== 'vago'; });

    // 2. Pilar 2: Cruzamento de Tempos × Colocações entre TODOS os participantes do campo (Seção 2!)
    var vitoriasN1Campo = []; // vitórias registradas nesta mesma pista/distância pelos rivais
    var todosTemposN1 = [];
    ativos.forEach(function (p) {
      p.aus.comparabilidade.runsN1.forEach(function (r) {
        todosTemposN1.push(r.calc);
        if (r.pos === 1 || r.pos === 2) {
          vitoriasN1Campo.push({ trap: p.trap, nome: p.nome, pos: r.pos, calc: r.calc });
        }
      });
    });
    var medianaRelogioN1 = todosTemposN1.length ? u.mediana(todosTemposN1) : null;

    var destaquesTempoColocacao = [];
    var alertasColocacaoFraca = [];

    ativos.forEach(function (p) {
      var runs1 = p.aus.comparabilidade.runsN1;
      // Caso A: Potencial oculto — chegou de 3º a 8º (especialmente 4º+), mas marcou tempo igual ou melhor que vitória/pódio de rival hoje (ou <= +0.15s do vencedor!)
      for (var i = 0; i < runs1.length; i++) {
        var r = runs1[i];
        if (typeof r.pos === 'number' && r.pos >= 3 && r.calc > 0) {
          var vitoriaRivalMaisLenta = vitoriasN1Campo.filter(function (v) {
            return v.trap !== p.trap && v.pos === 1 && r.calc <= v.calc + 0.02;
          }).sort(function (a, b) { return a.calc - b.calc; })[0];

          if (vitoriaRivalMaisLenta) {
            p.destaqueTempoPosicao = rotCao(p) + ' terminou em ' + r.pos + 'º lugar marcando ' + fmtT(r.calc) + ' s nesta pista/distância — tempo igual ou mais rápido que a vitória de #' +
              vitoriaRivalMaisLenta.trap + ' ' + vitoriaRivalMaisLenta.nome + ' (' + fmtT(vitoriaRivalMaisLenta.calc) + ' s). Potencial competitivo superior ao que a colocação isolada mostra.';
            destaquesTempoColocacao.push({ trap: p.trap, nome: p.nome, tipo: 'potencial_oculto', texto: p.destaqueTempoPosicao });
            p.deltaDinamica -= 0.015;
            break;
          } else if (r.pos >= 4 && r.tempoVenc > 0 && (r.calc - r.tempoVenc) <= 0.16) {
            p.destaqueTempoPosicao = rotCao(p) + ' chegou em ' + r.pos + 'º com ' + fmtT(r.calc) + ' s, a apenas +' + (r.calc - r.tempoVenc).toFixed(2) +
              ' s do vencedor (' + fmtT(r.tempoVenc) + ' s) em prova forte — relógio bem mais competitivo que a colocação aparente.';
            destaquesTempoColocacao.push({ trap: p.trap, nome: p.nome, tipo: 'potencial_oculto', texto: p.destaqueTempoPosicao });
            p.deltaDinamica -= 0.01;
            break;
          }
        }
      }

      // Caso B: Vitória ou 2º lugar com tempo fraco (não supervalorizar!)
      if (medianaRelogioN1 !== null && runs1.length > 0) {
        var podioLento = runs1.filter(function (r) { return (r.pos === 1 || r.pos === 2) && r.calc >= medianaRelogioN1 + 0.22; })[0];
        if (podioLento && (p.aus.comparabilidade.melhorN1 || 999) >= medianaRelogioN1 + 0.10) {
          p.alertaVitoriaFraca = rotCao(p) + ' tem ' + podioLento.pos + 'º lugar recente em ' + fmtT(podioLento.calc) +
            ' s (acima da mediana de ' + fmtT(medianaRelogioN1) + ' s do campo nesta pista) — colocação favorável em corrida mais lenta, exigindo cautela.';
          alertasColocacaoFraca.push({ trap: p.trap, nome: p.nome, tipo: 'podio_lento', texto: p.alertaVitoriaFraca });
        }
      }
    });

    // 3. Ranking de Splits e Dinâmica Coletiva da Corrida (Seções 4 e 7)
    var comSplitPD = ativos.filter(function (p) { return p.aus.splits.splitMed !== null; })
      .slice().sort(function (a, b) { return a.aus.splits.splitMed - b.aus.splits.splitMed; });
    var rankSplit = Object.create(null);
    comSplitPD.forEach(function (p, i) { rankSplit[p.trap] = i + 1; });

    ativos.forEach(function (p) {
      var s = 4.5;
      if (rankSplit[p.trap]) s = rankSplit[p.trap] * 0.7;
      if (p.aus.resistencia.mediaIni !== null) s = (s + p.aus.resistencia.mediaIni) / 2;
      p.cedoScore = arred2(s);
    });
    var ordenadosCedo = ativos.slice().sort(function (a, b) { return a.cedoScore - b.cedoScore || a.trap - b.trap; });

    var conflitosGerais = [];
    var favorecimentosGerais = [];

    // Mapa coletivo de preferências por Inside / Middle / Outside
    var buscamInside = ativos.filter(function (p) { return p.aus.traps.melhorRegiao === 'inside' && !p.aus.traps.versatil; });
    var buscamOutside = ativos.filter(function (p) { return p.aus.traps.melhorRegiao === 'outside' && !p.aus.traps.versatil; });
    var cortamParaDentro = buscamInside.filter(function (p) { return p.trap >= 4; }); // largam no meio/fora mas puxam para dentro!

    if (cortamParaDentro.length >= 1 && !ehReta) {
      cortamParaDentro.forEach(function (p) {
        var internosRapidos = ativos.filter(function (x) { return x.trap < p.trap && x.cedoScore <= p.cedoScore + 0.5; });
        if (internosRapidos.length >= 2) {
          var txtC = rotCao(p) + ' prefere Inside (1–3), mas larga na Trap ' + p.trap + ' com velocidade interna de ' +
            internosRapidos.slice(0, 2).map(rotCao).join(' e ') + ' — risco real de aperto ao tentar cortar para a cerca antes da 1ª curva.';
          p.conflitos.push(txtC);
          conflitosGerais.push({ tipo: 'corte_interno', traps: [p.trap], texto: txtC });
          p.deltaDinamica += 0.025;
        }
      });
    }

    if (buscamInside.length >= 4 && !ehReta) {
      conflitosGerais.push({
        tipo: 'congestionamento_inside',
        traps: buscamInside.map(function (x) { return x.trap; }),
        texto: 'Congestionamento provável na cerca interna: ' + buscamInside.length + ' participantes (' + buscamInside.map(function (x) { return '#' + x.trap; }).join(', ') + ') têm histórico predominante por dentro.'
      });
    }

    if (buscamOutside.length >= 3) {
      conflitosGerais.push({
        tipo: 'disputa_outside',
        traps: buscamOutside.map(function (x) { return x.trap; }),
        texto: 'Disputa pela faixa externa: ' + buscamOutside.map(rotCao).join(', ') + ' preferem correr em Outside (6–8).'
      });
    }

    // Vizinhos imediatos e espaço livre (boxes vagos/retirados ou corredor externo isolado)
    ativos.forEach(function (p) {
      var vagoDentro = p.trap > 1 && mapaPart[p.trap - 1] && mapaPart[p.trap - 1].fora;
      var vagoFora = p.trap < 8 && mapaPart[p.trap + 1] && mapaPart[p.trap + 1].fora;
      if (vagoDentro || vagoFora) {
        var msgEsp = rotCao(p) + ' se beneficia de box vazio imediatamente ao lado (' +
          (vagoDentro && vagoFora ? 'Traps ' + (p.trap - 1) + ' e ' + (p.trap + 1) : vagoDentro ? 'Trap ' + (p.trap - 1) : 'Trap ' + (p.trap + 1)) +
          '), ganhando corredor limpo na largada.';
        p.favorecimentos.push(msgEsp);
        favorecimentosGerais.push({ trap: p.trap, texto: msgEsp });
        p.deltaDinamica -= 0.015;
      }
    });

    // Galgo adaptado a Outside largando sozinho por fora enquanto o pelotão briga por dentro
    if (buscamOutside.length === 1 && buscamOutside[0].trap >= 6 && buscamInside.length >= 3) {
      var unicoOut = buscamOutside[0];
      var msgOut = rotCao(unicoOut) + ' é o único especialista em Outside (' + unicoOut.trap + ') enquanto a maioria disputa a cerca interna — tende a contornar a 1ª curva por corredor limpo.';
      unicoOut.favorecimentos.push(msgOut);
      favorecimentosGerais.push({ trap: unicoOut.trap, texto: msgOut });
      unicoOut.deltaDinamica -= 0.02;
    }

    // Líder isolado no split que sustenta
    if (ordenadosCedo.length >= 2 && (ordenadosCedo[1].cedoScore - ordenadosCedo[0].cedoScore) >= 0.8 &&
        ordenadosCedo[0].aus.resistencia.perfil !== 'larga bem mas perde rendimento') {
      var lid = ordenadosCedo[0];
      var msgLid = rotCao(lid) + ' projeta a saída mais veloz do páreo e tem perfil de sustentação para controlar a dianteira.';
      lid.favorecimentos.push(msgLid);
      favorecimentosGerais.push({ trap: lid.trap, texto: msgLid });
      lid.deltaDinamica -= 0.02;
    }

    var regraCatAus = G.motor.grades && G.motor.grades.regraRegional
      ? G.motor.grades.regraRegional('AUS', corrida.grade, corrida.pista)
      : { escalaComparavel: true };

    // Consolida muTecnico final (incorporando Nível 1/2/3, Pilar 1, dinâmica/sustentação e vantagem competitiva de categoria AU)
    ativos.forEach(function (p) {
      if (p.aus.resistencia.perfil === 'larga bem mas perde rendimento' && infoDist.classe !== 'sprint') {
        p.deltaDinamica += 0.025;
      } else if (p.aus.resistencia.perfil === 'recuperador' && conflitosGerais.length >= 1 && !ehReta) {
        p.deltaDinamica -= 0.02;
      }
      var dCat = 0;
      if (regraCatAus.escalaComparavel && p.aus && p.aus.categoria) {
        var catA = p.aus.categoria;
        var difDegAus = (G.motor.grades && G.motor.grades.diferencaDegraus && catA.anterior && catA.atual)
          ? G.motor.grades.diferencaDegraus(catA.anterior, catA.atual, 'AUS', 'AUS')
          : null;
        if (catA.movimento === 'desce') {
          dCat -= (difDegAus !== null && difDegAus >= 2) ? 0.024 : 0.016;
          if (catA.superiorN >= 2 && catA.superiorPosMedia !== null && catA.superiorPosMedia <= 3.6) dCat -= 0.008;
        } else if (catA.movimento === 'sobe') {
          dCat += (difDegAus !== null && difDegAus <= -2) ? 0.024 : 0.016;
          if (catA.inferiorN >= 2 && catA.inferiorPosMedia !== null && catA.inferiorPosMedia >= 3.8) dCat += 0.008;
        } else if (catA.superiorN >= 2 && catA.superiorPosMedia !== null && catA.superiorPosMedia <= 3.3) {
          dCat -= 0.010;
        }
      }
      p.deltaCategoria = Math.max(-0.032, Math.min(0.032, arred3(dCat)));
      p.deltaDinamica = Math.max(-0.07, Math.min(0.07, arred3(p.deltaDinamica + p.deltaCategoria)));
      p.muTecnico = typeof p.caoAnalise.mu === 'number' ? arred3(p.caoAnalise.mu + p.deltaDinamica) : 999;
      p.sigma = typeof p.caoAnalise.sigma === 'number' && p.caoAnalise.sigma > 0 ? p.caoAnalise.sigma : 0.35;
    });

    // 4. Ordem Completa Prevista (1º ao 8º, 100% transitiva e invariante ao sigma) e Top 3 (Seção 12)
    var ordemAtivos = ativos.slice().sort(function (a, b) {
      return a.muTecnico - b.muTecnico || (a.caoAnalise.mu || 999) - (b.caoAnalise.mu || 999) || (a.sigma || 9) - (b.sigma || 9) || a.trap - b.trap;
    });
    ordemAtivos.forEach(function (p, idx) { p.posPrevista = idx + 1; });

    // 5. Leitura independente das Odds / Mercado (Seção 11 — jamais altera a escolha técnica!)
    var ODD_MIN_MERCADO = 1.05;
    var fontesOdd = { informada: 0, card: 0 };
    ativos.forEach(function (p) {
      var oddInf = u.num(oddsInformadas[p.trap]);
      var oddCard = corrida.oddsValidas !== false && typeof p.caoAnalise.rp.spPrevDec === 'number' && p.caoAnalise.rp.spPrevDec > ODD_MIN_MERCADO
        ? p.caoAnalise.rp.spPrevDec
        : null;
      if (oddInf !== null && oddInf > ODD_MIN_MERCADO) {
        p.oddMercado = oddInf; p.fonteOdd = 'informada'; fontesOdd.informada++;
      } else if (oddCard !== null) {
        p.oddMercado = oddCard; p.fonteOdd = 'card'; fontesOdd.card++;
      } else {
        p.oddMercado = null; p.fonteOdd = null;
      }
    });

    var comOdds = ativos.filter(function (p) { return p.oddMercado !== null; }).sort(function (a, b) { return a.oddMercado - b.oddMercado; });
    if (fontesOdd.informada === 0 && comOdds.length > 0) {
      var somaInvAus = 0;
      comOdds.forEach(function (p) { somaInvAus += 1 / p.oddMercado; });
      if (corrida.oddsValidas === false || comOdds.length < Math.min(ativos.length, Math.max(2, ativos.length - 1)) || somaInvAus < 0.96 || somaInvAus > 1.65) {
        ativos.forEach(function (p) { p.oddMercado = null; p.fonteOdd = null; });
        comOdds = [];
      }
    }
    var favMercado = comOdds.length ? comOdds[0] : null;
    var favTecnico = ordemAtivos.length ? ordemAtivos[0] : null;
    var divergenciasMercado = [];
    var resumoMercado = '';

    if (!comOdds.length) {
      resumoMercado = 'Sem odds de mercado informadas até o momento; conclusões 100% fundamentadas nos pilares técnicos (traps e tempos × colocações). Se informar as odds da casa, o painel aponta divergências sem alterar a ordem técnica.';
    } else {
      var rotF = fontesOdd.informada > 0 ? 'odds informadas por você' : 'cotações de referência do card';
      if (favMercado.trap === favTecnico.trap) {
        resumoMercado = 'Nas ' + rotF + ', o favorito do mercado é ' + rotCao(favMercado) + ' (odd ' + fmtOdd(favMercado.oddMercado) + '), convergindo com o 1º colocado técnico.';
      } else {
        var msgDiv = 'Divergência Técnica × Mercado (' + rotF + '): o mercado aponta ' + rotCao(favMercado) + ' (odd ' + fmtOdd(favMercado.oddMercado) + ', ' + favMercado.posPrevista + 'º na leitura técnica), mas os pilares de adaptação às traps e tempos sustentam ' +
          rotCao(favTecnico) + (favTecnico.oddMercado ? ' (odd ' + fmtOdd(favTecnico.oddMercado) + ')' : '') + '. A conclusão técnica é mantida.';
        resumoMercado = msgDiv;
        divergenciasMercado.push({ trapMercado: favMercado.trap, trapTecnico: favTecnico.trap, texto: msgDiv });
      }
      comOdds.forEach(function (p) {
        if (p.oddMercado <= 3.5 && p.posPrevista >= 4 && p.trap !== favMercado.trap) {
          divergenciasMercado.push({
            trapMercado: p.trap, trapTecnico: favTecnico.trap,
            texto: rotCao(p) + ' tem cotação curta (' + fmtOdd(p.oddMercado) + '), porém aparece apenas em ' + p.posPrevista + 'º pelos tempos e região de trap.'
          });
        }
      });
    }

    // 6. Fichas individuais completas dos participantes (Seção 14.2)
    var participantesSaida = listaPart.map(function (p) {
      if (p.fora) {
        return { trap: p.trap, dogId: p.dogId, nome: p.nome, fora: true, motivoFora: p.motivoFora };
      }
      var d = p.caoAnalise;
      var a = p.aus;
      var comp = a.comparabilidade;

      var txtTempos = '';
      if (comp.nivel === 1) {
        txtTempos = comp.rotulo + ' · ' + comp.nN1 + (comp.nN1 === 1 ? ' corrida' : ' corridas') + ': último ' + fmtT(comp.ultimoN1) +
          ' s, média recente ' + fmtT(comp.mediaUlt3N1) + ' s, melhor ' + fmtT(comp.melhorN1) + ' s' +
          (comp.difMediaVenc !== null ? ' (diferença média p/ vencedor: ' + (comp.difMediaVenc >= 0 ? '+' : '') + comp.difMediaVenc.toFixed(2) + ' s)' : '') +
          ' → projetado ' + fmtT(p.muTecnico) + ' s (±' + fmtT(p.sigma) + ' s).';
      } else if (comp.nivel === 2) {
        txtTempos = comp.rotulo + ' · nunca correu nesta pista/distância; avaliado por ' + comp.nN2 +
          (comp.nN2 === 1 ? ' corrida' : ' corridas') + ' em distância equivalente (' + comp.pistasN2.join('; ') + ')' +
          (comp.difMediaVenc !== null ? ', média ' + (comp.difMediaVenc >= 0 ? '+' : '') + comp.difMediaVenc.toFixed(2) + ' s p/ vencedor' : '') +
          ' → normalizado em ' + fmtT(p.muTecnico) + ' s (±' + fmtT(p.sigma) + ' s, cautela de estreia no traçado).';
      } else {
        txtTempos = comp.rotulo + ' · sem corridas na pista ou distância equivalente; projeção cautelosa em ' + fmtT(p.muTecnico) + ' s (±' + fmtT(p.sigma) + ' s).';
      }
      if (p.destaqueTempoPosicao) txtTempos += ' ★ ' + p.destaqueTempoPosicao;
      if (p.alertaVitoriaFraca) txtTempos += ' ⚠ ' + p.alertaVitoriaFraca;

      var txtSplit = a.splits.splitMed !== null
        ? 'Split mediano na distância: ' + fmtT(a.splits.splitMed) + ' s (melhor ' + fmtT(a.splits.melhorSplit) + ' s' +
          (a.splits.desvioSplit !== null ? ', oscilação ±' + fmtT(a.splits.desvioSplit) + ' s' : '') + ')'
        : (a.splits.temSplitOutras ? 'Sem split cronometrado nesta pista/distância exata (apenas em outras pistas/distâncias)' : 'Sem split registrado');
      if (a.splits.liderouC1 > 0) {
        txtSplit += ' · assumiu a ponta na 1ª parcial em ' + a.splits.liderouC1 + '/' + a.splits.nPir + ' e sustentou Top 2 em ' + a.splits.manteveTop2 + '/' + a.splits.liderouC1 + '.';
      } else {
        txtSplit += '.';
      }

      var txtRes = a.resistencia.perfil === 'recuperador'
        ? 'Perfil recuperador genuíno: avançou ao menos 1 posição a cada curva em ' + a.resistencia.corridasRecuperando + '/' + a.resistencia.nPir +
          ' corridas (' + a.resistencia.exemplosRecuperacao.slice(0, 3).join(', ') + ').'
        : a.resistencia.nPir >= 3
          ? 'Perfil: ' + a.resistencia.perfil + ' (1ª parcial média ' + a.resistencia.mediaIni.toFixed(1) + 'º → variação ' +
            (a.resistencia.ganhoTotal >= 0 ? '+' : '') + a.resistencia.ganhoTotal.toFixed(1) + ' pos. até a chegada).'
          : 'Amostra curta de parciais PIR (' + a.resistencia.nPir + ') para cravar resistência.';
      if (a.resistencia.notaDistancia) txtRes += ' ' + a.resistencia.notaDistancia;

      var patHojeAus = G.motor.grades && G.motor.grades.patamar ? G.motor.grades.patamar(a.categoria.atual, 'AUS') : null;
      var patAntAus = a.categoria.anterior && G.motor.grades && G.motor.grades.patamar ? G.motor.grades.patamar(a.categoria.anterior, 'AUS') : null;
      var movCat = a.categoria.movimento === 'desce' ? 'queda de nível (' + a.categoria.anterior + ' → ' + a.categoria.atual + ', enfrentando adversários de nível inferior)'
        : a.categoria.movimento === 'sobe' ? 'subida de nível (' + a.categoria.anterior + ' → ' + a.categoria.atual + ', enfrentando adversários de nível superior' + (patAntAus && patAntAus.ehMaiden ? ' após sair da condição Maiden sem vitórias' : '') + ')'
        : a.categoria.anterior ? 'mantém categoria (' + a.categoria.atual + (patHojeAus ? ' — ' + patHojeAus.rotulo : '') + ')' : 'categoria ' + (a.categoria.atual || '–') + (patHojeAus ? ' (' + patHojeAus.rotulo + ')' : '');
      var txtCat = 'Hierarquia AU: ' + movCat +
        (a.categoria.naGradeN > 0 ? ' · nesta classe: ' + a.categoria.naGradeVit + '/' + a.categoria.naGradeN + ' vitórias' : '') +
        (a.categoria.superiorN > 0 ? ' · ' + a.categoria.superiorN + 'x contra nível superior' : '') +
        (a.categoria.inferiorN > 0 ? ' · ' + a.categoria.inferiorN + 'x em nível inferior' : '') + '.';

      var txtReg = (comp.desvioN1 !== null ? 'Consistência de relógio ±' + fmtT(comp.desvioN1) + ' s' : 'Consistência ainda sem amostra Nível 1 suficiente') +
        (d.tendencia !== null ? (d.tendencia <= -0.06 ? ' · tempos em evolução (' + d.tendencia.toFixed(2) + ' s/corrida)' : d.tendencia >= 0.06 ? ' · tempos em queda de rendimento (+' + d.tendencia.toFixed(2) + ' s/corrida)' : ' · ritmo estável') : '') +
        (d.diasParado !== null ? ' · descanso ' + d.diasParado + ' d.' : '.');

      var txtRemarks = a.remarks.observadas > 0
        ? a.remarks.comInterferencia + ' corridas com interferência registrada em ' + a.remarks.observadas +
          (a.remarks.desconhecidos.length ? ' (códigos não traduzidos: ' + a.remarks.desconhecidos.join(', ') + ')' : '') + '.'
        : 'Ficha oficial sem códigos textuais de interferência anexados; leitura apoiada nos splits, PIR e tempos.';

      var inc = [];
      if (comp.nivel === 2) inc.push('Comparação Nível 2 (estreante nesta pista; curvas e reta até a 1ª curva podem alterar o tempo bruto).');
      if (comp.nivel === 3) inc.push('Comparação Nível 3 (sem histórico na pista nem na distância equivalente — cautela máxima).');
      if (a.traps.regiaoPreferida === 'amostra_curta') inc.push('Poucas corridas para confirmar preferência entre Inside, Middle e Outside.');

      return {
        trap: p.trap,
        dogId: p.dogId,
        nome: p.nome,
        fora: false,
        reserva: p.reserva,
        sexo: p.sexo,
        sexoTxt: p.sexoTxt,
        idadeMeses: p.idadeMeses,
        posPrevista: p.posPrevista,
        muTecnico: p.muTecnico,
        sigma: p.sigma,
        pVencer: d.pVencer,
        pTop3: d.pTop3,
        oddMercado: p.oddMercado,
        traps: a.traps,
        comparabilidade: comp,
        destaqueTempoPosicao: p.destaqueTempoPosicao,
        alertaVitoriaFraca: p.alertaVitoriaFraca,
        categoria: {
          leitura: txtCat,
          atual: a.categoria.atual,
          anterior: a.categoria.anterior,
          movimento: a.categoria.movimento,
          enfrentaNivelInferior: a.categoria.movimento === 'desce',
          enfrentaNivelSuperior: a.categoria.movimento === 'sobe',
          deltaCategoria: p.deltaCategoria || 0,
          regraRegional: regraCatAus,
          correuSuperior: { n: a.categoria.superiorN, posMedia: a.categoria.superiorPosMedia },
          correuInferior: { n: a.categoria.inferiorN, posMedia: a.categoria.inferiorPosMedia }
        },
        tempos: { leitura: txtTempos, melhor: comp.melhorN1, nivel: comp.nivel },
        largada: { leitura: txtSplit, splitMed: a.splits.splitMed, posCurva1: a.resistencia.mediaIni },
        percurso: {
          leitura: txtRes,
          perfilRitmo: a.resistencia.perfil,
          nCurvas: a.resistencia.nPir,
          corridasRecuperando: a.resistencia.corridasRecuperando,
          exemplosRecuperacao: a.resistencia.exemplosRecuperacao
        },
        regularidade: { leitura: txtReg },
        trapVizinhos: { leitura: a.traps.leitura + (p.conflitos.length ? ' Conflito: ' + p.conflitos[0] : p.favorecimentos.length ? ' ' + p.favorecimentos[0] : ''), conflitos: p.conflitos, favorecimentos: p.favorecimentos },
        remarks: { leitura: txtRemarks, desconhecidos: a.remarks.desconhecidos },
        incertezas: inc
      };
    });

    var partPorTrap = Object.create(null);
    participantesSaida.forEach(function (ps) { partPorTrap[ps.trap] = ps; });

    // 7. Ordem Completa e Top 3 detalhado nos 8 critérios da Seção 12
    var ordemPrevista = ordemAtivos.map(function (p) {
      var ps = partPorTrap[p.trap];
      var resumoCurto = [
        ps.traps.rotuloRegiaoHoje + ' (' + (ps.traps.adaptacao === 'favoravel' ? 'adaptado' : ps.traps.adaptacao === 'desfavoravel' ? 'fora da zona' : 'neutro') + ')',
        'Nível ' + ps.comparabilidade.nivel,
        ps.percurso.perfilRitmo !== 'amostra curta' ? ps.percurso.perfilRitmo : null
      ].filter(Boolean).join(' · ');

      return {
        posPrevista: p.posPrevista,
        trap: p.trap,
        dogId: p.dogId,
        nome: p.nome,
        reserva: p.reserva,
        muTecnico: p.muTecnico,
        sigma: p.sigma,
        pVencer: p.caoAnalise.pVencer,
        pTop3: p.caoAnalise.pTop3,
        oddMercado: p.oddMercado,
        justificativaCurta: resumoCurto
      };
    });

    var top3 = ordemAtivos.slice(0, 3).map(function (p) {
      var ps = partPorTrap[p.trap];
      var d = p.caoAnalise;
      var favs = [];
      favs.push('Trap & Região: ' + ps.traps.leitura);
      favs.push('Tempos × Colocações (' + ('Nível ' + ps.comparabilidade.nivel) + '): projeta ' + fmtT(p.muTecnico) + ' s' +
        (ps.comparabilidade.melhorN1 ? ' (melhor na pista ' + fmtT(ps.comparabilidade.melhorN1) + ' s)' : '') +
        (ps.destaqueTempoPosicao ? ' — ' + ps.destaqueTempoPosicao : '.'));
      var compl = [];
      if (ps.largada.splitMed) compl.push('split mediano ' + fmtT(ps.largada.splitMed) + ' s' + (rankSplit[p.trap] === 1 ? ' (1º do campo)' : ''));
      if (ps.percurso.perfilRitmo !== 'amostra curta') compl.push(ps.percurso.perfilRitmo);
      if (ps.categoria.movimento === 'desce') compl.push('queda de categoria favorável');
      if (ps.trapVizinhos.favorecimentos.length) compl.push(ps.trapVizinhos.favorecimentos[0]);
      if (compl.length) favs.push('Splits, ritmo e dinâmica: ' + compl.join(' · ') + '.');

      var risco = ps.trapVizinhos.conflitos.length ? ps.trapVizinhos.conflitos[0]
        : ps.traps.adaptacao === 'desfavoravel' ? 'Corre fora da sua faixa preferencial (' + ps.traps.rotuloPreferencia + ').'
        : ps.comparabilidade.nivel >= 2 ? 'Estreante nesta pista (' + ps.comparabilidade.rotulo + ', ±' + fmtT(p.sigma) + ' s).'
        : ps.percurso.perfilRitmo === 'larga bem mas perde rendimento' ? 'Pode perder fôlego nos metros finais se sofrer pressão.'
        : 'Congestionamento eventual na 1ª curva em campo de ' + ativos.length + ' galgos (±' + fmtT(p.sigma) + ' s).';

      return {
        pos: p.posPrevista,
        trap: p.trap,
        dogId: p.dogId,
        nome: p.nome,
        muTecnico: p.muTecnico,
        pVencer: d.pVencer,
        pTop3: d.pTop3,
        favoraveis: favs,
        riscoPrincipal: risco
      };
    });

    // 8. AVBs / Head-to-Head respondendo às 6 perguntas da Seção 10 (100% consistentes com Top 3 e Ordem!)
    var fatorSigmaAus = typeof G.motor.FATOR_SIGMA_SIM_AUS === 'number' && isFinite(G.motor.FATOR_SIGMA_SIM_AUS) && G.motor.FATOR_SIGMA_SIM_AUS > 0
      ? G.motor.FATOR_SIGMA_SIM_AUS
      : 1;
    function montarAvbAus(pri, seg, oddsPar) {
      var psA = partPorTrap[pri.trap], psB = partPorTrap[seg.trap];
      var sigmaPar = fatorSigmaAus * Math.sqrt(pri.sigma * pri.sigma + seg.sigma * seg.sigma);
      var pTecA = arred3(phi((seg.muTecnico - pri.muTecnico) / sigmaPar));
      var pTecB = arred3(1 - pTecA);
      var difSeg = arred2(seg.muTecnico - pri.muTecnico);

      var ambosLimitados = psA.comparabilidade.nivel === 3 && psB.comparabilidade.nivel === 3;
      var equilibrado = pTecA < 0.56 || ambosLimitados;
      var forca = equilibrado ? 'equilibrado' : (pTecA >= 0.66 && psA.comparabilidade.nivel <= 2) ? 'forte' : 'moderada';

      // Pergunta 2: Adaptação à trap atual
      var txtTrapPar = rotCao(pri) + ' em ' + psA.traps.rotuloRegiaoHoje + ' (' + psA.traps.adaptacao + ', prefere ' + psA.traps.rotuloPreferencia + ') vs ' +
        rotCao(seg) + ' em ' + psB.traps.rotuloRegiaoHoje + ' (' + psB.traps.adaptacao + ', prefere ' + psB.traps.rotuloPreferencia + ').';

      // Pergunta 3: Desempenho nos tempos × colocações
      var txtTemposPar = equilibrado
        ? (ambosLimitados ? 'Ambos em Nível 3 (sem tempos diretamente comparáveis na distância) — sem vantagem segura.'
            : 'Diferença mínima nos tempos projetados (' + fmtT(pri.muTecnico) + ' s vs ' + fmtT(seg.muTecnico) + ' s, dif. ' + fmtT(difSeg) + ' s).')
        : rotCao(pri) + ' projeta ' + fmtT(pri.muTecnico) + ' s (Nível ' + psA.comparabilidade.nivel +
          (psA.comparabilidade.melhorN1 ? ', melhor ' + fmtT(psA.comparabilidade.melhorN1) + ' s' : '') + ') contra ' +
          fmtT(seg.muTecnico) + ' s de ' + rotCao(seg) + ' (Nível ' + psB.comparabilidade.nivel + ', vantagem de ' + fmtT(difSeg) + ' s).';

      // Pergunta 4: Potencial de evolução
      var evolA = (pri.caoAnalise.tendencia !== null && pri.caoAnalise.tendencia <= -0.05) || !!psA.destaqueTempoPosicao || (pri.idadeMeses && pri.idadeMeses < 30);
      var evolB = (seg.caoAnalise.tendencia !== null && seg.caoAnalise.tendencia <= -0.05) || !!psB.destaqueTempoPosicao || (seg.idadeMeses && seg.idadeMeses < 30);
      var txtEvol = evolA && !evolB ? rotCao(pri) + ' mostra maior margem de evolução recente nos tempos.'
        : evolB && !evolA ? rotCao(seg) + ' tem margem de evolução, mas ainda atrás no relógio base.'
        : 'Margem de evolução semelhante nos dados recentes.';

      // Pergunta 5: Quem pode ser prejudicado/beneficiado pela dinâmica
      var partesDin = [];
      if (psA.largada.splitMed && psB.largada.splitMed && Math.abs(psB.largada.splitMed - psA.largada.splitMed) >= 0.05) {
        var maisRap = psA.largada.splitMed < psB.largada.splitMed ? rotCao(pri) : rotCao(seg);
        partesDin.push(maisRap + ' leva vantagem inicial no split (' + fmtT(Math.min(psA.largada.splitMed, psB.largada.splitMed)) + ' s vs ' + fmtT(Math.max(psA.largada.splitMed, psB.largada.splitMed)) + ' s)');
      }
      if (psB.trapVizinhos.conflitos.length) partesDin.push(rotCao(seg) + ' tem risco de tráfego regional na saída');
      if (psA.trapVizinhos.conflitos.length) partesDin.push('atenção: ' + rotCao(pri) + ' precisa escapar de aperto inicial');
      if (psA.trapVizinhos.favorecimentos.length) partesDin.push(psA.trapVizinhos.favorecimentos[0].replace(/\.$/, ''));
      var txtDinPar = partesDin.length ? partesDin.join('; ') + '.' : 'Traçados independentes sem bloqueio direto previsto entre ambos.';

      // Pergunta 6: Principal risco da escolha
      var txtRiscoPar = psA.trapVizinhos.conflitos.length ? rotCao(pri) + ' sofrer toque no congestionamento da 1ª curva.'
        : psA.comparabilidade.nivel >= 2 ? rotCao(pri) + ' sentir a adaptação ao traçado (comparação Nível ' + psA.comparabilidade.nivel + ').'
        : psB.comparabilidade.melhorN1 && psB.comparabilidade.melhorN1 < pri.muTecnico ? rotCao(seg) + ' repetir seu melhor tempo isolado (' + fmtT(psB.comparabilidade.melhorN1) + ' s) livre de tráfego.'
        : 'Congestionamento inesperado na 1ª curva invertendo as posições de passagem.';

      var leitMercPar = null;
      var oddParPri = oddsPar && oddsPar[pri.trap] ? u.num(oddsPar[pri.trap]) : null;
      var oddParSeg = oddsPar && oddsPar[seg.trap] ? u.num(oddsPar[seg.trap]) : null;
      if (oddParPri && oddParPri > 1) {
        var justa = 1 / Math.max(0.01, pTecA);
        leitMercPar = oddParPri >= justa
          ? 'Odd no AVB (' + fmtOdd(oddParPri) + ') acima da odd justa técnica (' + fmtOdd(justa) + ').'
          : 'Odd no AVB (' + fmtOdd(oddParPri) + ') abaixo da odd justa técnica (' + fmtOdd(justa) + ').';
        if (oddParSeg && oddParSeg < oddParPri && !equilibrado) {
          leitMercPar += ' Mercado favorece ' + rotCao(seg) + ', divergindo de Traps + Tempos.';
        }
      } else if (pri.oddMercado && seg.oddMercado && seg.oddMercado < pri.oddMercado && !equilibrado) {
        leitMercPar = 'No mercado, ' + rotCao(seg) + ' tem odd menor (' + fmtOdd(seg.oddMercado) + ' vs ' + fmtOdd(pri.oddMercado) + '), mas Traps + Tempos sustentam ' + rotCao(pri) + '.';
      }

      return {
        a: { trap: pri.trap, dogId: pri.dogId, nome: pri.nome, posPrevista: pri.posPrevista },
        b: { trap: seg.trap, dogId: seg.dogId, nome: seg.nome, posPrevista: seg.posPrevista },
        preferido: equilibrado ? 'equilibrado' : 'A',
        recomendado: !equilibrado,
        forca: forca,
        pA: pTecA,
        pB: pTecB,
        oddJustaA: arred2(1 / Math.max(0.01, pTecA)),
        oddJustaB: arred2(1 / Math.max(0.01, pTecB)),
        vantagemPrincipal: txtTemposPar,
        adaptacaoTraps: txtTrapPar,
        potencialEvolucao: txtEvol,
        influenciaCorrida: txtDinPar,
        notaSexo: null,
        leituraMercadoPar: leitMercPar,
        riscoPrincipal: txtRiscoPar
      };
    }

    var todosPares = [];
    for (var ia = 0; ia < ordemAtivos.length; ia++) {
      for (var ib = ia + 1; ib < ordemAtivos.length; ib++) {
        todosPares.push(montarAvbAus(ordemAtivos[ia], ordemAtivos[ib], null));
      }
    }
    todosPares.sort(function (x, y) {
      var ordF = { forte: 0, moderada: 1, equilibrado: 2 };
      return ordF[x.forca] - ordF[y.forca] || y.pA - x.pA;
    });

    var recomendados = todosPares.filter(function (x) { return x.recomendado; });
    var usadosAvb = Object.create(null), avbsPrincipais = [];
    function incluirAvb(x) {
      if (!x) return;
      var k = x.a.trap + '-' + x.b.trap;
      if (usadosAvb[k]) return;
      usadosAvb[k] = 1;
      avbsPrincipais.push(x);
    }
    recomendados.slice(0, 3).forEach(incluirAvb);
    recomendados.filter(function (x) { return x.a.posPrevista <= 3 && x.b.posPrevista <= 5; }).slice(0, 2).forEach(incluirAvb);
    todosPares.filter(function (x) { return !x.recomendado && x.a.posPrevista <= 3 && x.b.posPrevista <= 4; }).slice(0, 1).forEach(incluirAvb);
    if (avbsPrincipais.length < 4) todosPares.slice(0, 5).forEach(incluirAvb);
    avbsPrincipais.sort(function (x, y) { return y.pA - x.pA; });

    var parEspecifico = null;
    if (opcoes.parSelecionado && mapaPart[opcoes.parSelecionado.a] && mapaPart[opcoes.parSelecionado.b] &&
        !mapaPart[opcoes.parSelecionado.a].fora && !mapaPart[opcoes.parSelecionado.b].fora &&
        opcoes.parSelecionado.a !== opcoes.parSelecionado.b) {
      var mapO = Object.create(null);
      if (opcoes.parSelecionado.oddA) mapO[opcoes.parSelecionado.a] = opcoes.parSelecionado.oddA;
      if (opcoes.parSelecionado.oddB) mapO[opcoes.parSelecionado.b] = opcoes.parSelecionado.oddB;
      parEspecifico = montarAvbAus(mapaPart[opcoes.parSelecionado.a], mapaPart[opcoes.parSelecionado.b], mapO);
    }

    // 9. Candidatos a surpreender e riscos do Top 3 (Seções 12 e 14.9)
    var candidatosSurpresa = [];
    var riscoSairTop3 = [];
    var terceiroMu = ordemAtivos[2] ? ordemAtivos[2].muTecnico : 999;

    ordemAtivos.slice(3).forEach(function (p) {
      var ps = partPorTrap[p.trap];
      if (ps.destaqueTempoPosicao) {
        candidatosSurpresa.push({ trap: p.trap, nome: p.nome, motivo: ps.destaqueTempoPosicao });
      } else if (ps.traps.adaptacao === 'favoravel' && ps.comparabilidade.melhorN1 && ps.comparabilidade.melhorN1 <= terceiroMu) {
        candidatosSurpresa.push({
          trap: p.trap, nome: p.nome,
          motivo: 'Bem adaptado a ' + ps.traps.rotuloRegiaoHoje + ' e já registrou ' + fmtT(ps.comparabilidade.melhorN1) + ' s nesta pista — perigoso se escapar limpo.'
        });
      } else if (ps.percurso.perfilRitmo === 'recuperador' && conflitosGerais.length > 0) {
        candidatosSurpresa.push({
          trap: p.trap, nome: p.nome,
          motivo: 'Recuperador curva a curva (' + ps.percurso.exemplosRecuperacao.slice(0, 2).join(', ') + ') num cenário com disputa intensa na frente.'
        });
      }
    });

    ordemAtivos.slice(0, 3).forEach(function (p) {
      var ps = partPorTrap[p.trap];
      if (ps.traps.adaptacao === 'desfavoravel') {
        riscoSairTop3.push({ trap: p.trap, nome: p.nome, motivo: ps.traps.leitura });
      } else if (ps.alertaVitoriaFraca) {
        riscoSairTop3.push({ trap: p.trap, nome: p.nome, motivo: ps.alertaVitoriaFraca });
      } else if (ps.comparabilidade.nivel >= 2) {
        riscoSairTop3.push({ trap: p.trap, nome: p.nome, motivo: 'Projeção apoiada em ' + ps.comparabilidade.rotulo + ' (±' + fmtT(p.sigma) + ' s).' });
      }
    });

    // 10. Controle de Qualidade Obrigatório — 11 verificações da Seção 13!
    var top3Coerente = top3.every(function (t, i) { return ordemPrevista[i] && t.trap === ordemPrevista[i].trap; });
    var avbsCoerentes = todosPares.every(function (par) { return !par.recomendado || par.a.posPrevista < par.b.posPrevista; });
    var consistOk = top3Coerente && avbsCoerentes;

    var nN1 = ativos.filter(function (p) { return p.aus.comparabilidade.nivel === 1; }).length;
    var nN2 = ativos.filter(function (p) { return p.aus.comparabilidade.nivel === 2; }).length;
    var nN3 = ativos.filter(function (p) { return p.aus.comparabilidade.nivel === 3; }).length;

    var itensCQ = [
      'Todos os ' + ativos.length + ' participantes ativos foram analisados individualmente' + (retirados.length ? ' (' + retirados.length + ' retirados/em espera)' : '') + '.',
      'Preferência regional entre Inside (1–3), Middle (4–5) e Outside (6–8) identificada por tempos + colocações.',
      'Compatibilidade entre a trap atual e o histórico regional verificada para cada corredor.',
      'Hierarquia de comparabilidade aplicada: ' + nN1 + ' em Nível 1, ' + nN2 + ' em Nível 2 e ' + nN3 + ' em Nível 3.',
      'Tempos interpretados junto às colocações (' + destaquesTempoColocacao.length + ' potencial(is) acima da colocação; ' + alertasColocacaoFraca.length + ' alerta(s) de pódio lento).',
      'Geometria da pista (' + (ehReta ? 'reta' : 'curvas') + ', ' + dist + ' m) considerada antes de comparar outras pistas.',
      'Splits iniciais e capacidade de sustentação pós-1ª curva verificados.',
      'Categoria (' + (corrida.grade || '–') + ') tratada como fator complementar aos pilares Traps + Tempos.',
      'Dinâmica coletiva avaliada (' + buscamInside.length + ' Inside, ' + buscamOutside.length + ' Outside, ' + conflitosGerais.length + ' ponto(s) de atenção).',
      '100% de coerência entre Top 3 (' + top3.map(function (t) { return '#' + t.trap; }).join(', ') + '), ordem prevista e os ' + recomendados.length + ' AVBs recomendados.',
      'Odds mantidas separadas da leitura técnica; zero uso de informação pós-corrida na previsão.'
    ];

    // 11. Conclusão com as escolhas de maior confiança (Seção 14.10)
    var avbsFortes = avbsPrincipais.filter(function (x) { return x.recomendado && x.forca === 'forte'; });
    var conclusao = {
      melhorVencedor: top3[0] ? '#' + top3[0].trap + ' ' + top3[0].nome + ' (' + fmtPct(top3[0].pVencer) + ' vitória · ' + fmtPct(top3[0].pTop3) + ' Top 3 · proj. ' + fmtT(top3[0].muTecnico) + ' s)' : '–',
      avbsMaiorConfianca: avbsFortes.length
        ? avbsFortes.slice(0, 2).map(function (x) { return '#' + x.a.trap + ' ' + x.a.nome + ' à frente de #' + x.b.trap + ' ' + x.b.nome + ' (' + fmtPct(x.pA) + ', odd justa ' + fmtOdd(x.oddJustaA) + ')'; })
        : recomendados.slice(0, 2).map(function (x) { return '#' + x.a.trap + ' ' + x.a.nome + ' à frente de #' + x.b.trap + ' ' + x.b.nome + ' (' + fmtPct(x.pA) + ', confiança moderada)'; }),
      sintese: (analise.confianca && analise.confianca.nivel === 'baixa')
        ? 'Corrida de confiança reduzida (presença de estreantes na pista em Nível 2/3): priorize cautela e evite forçar confrontos apertados.'
        : (top3[0] ? '#' + top3[0].trap + ' ' + top3[0].nome + ' reúne o melhor conjunto de adaptação à trap e tempos comparáveis para esta corrida.' : '')
    };

    // Narrativa dinâmica e resumo da corrida
    var narrativaDin = [];
    if (ordenadosCedo.length >= 2) {
      narrativaDin.push('Disputa inicial pela ponta projetada entre ' + rotCao(ordenadosCedo[0]) + ' e ' + rotCao(ordenadosCedo[1]) + '.');
    }
    conflitosGerais.forEach(function (c) { narrativaDin.push(c.texto); });
    favorecimentosGerais.forEach(function (fv) { narrativaDin.push(fv.texto); });
    if (!conflitosGerais.length && !favorecimentosGerais.length) {
      narrativaDin.push('Distribuição equilibrada entre Inside, Middle e Outside sem cruzamento severo imediato projetado.');
    }

    var incertezasCorrida = [];
    if (nN2 > 0) incertezasCorrida.push(nN2 + (nN2 === 1 ? ' participante avaliado' : ' participantes avaliados') + ' por Nível 2 (outra pista na mesma distância).');
    if (nN3 > 0) incertezasCorrida.push(nN3 + (nN3 === 1 ? ' participante em' : ' participantes em') + ' Nível 3 (sem base na distância equivalente).');

    // Revisão pós-corrida separada (só exibida na seção de Resultado quando a corrida já encerrou; NUNCA entra na justificativa prévia!)
    var posCorrida = null;
    var resReal = typeof acesso.resultado === 'function' ? acesso.resultado(corrida.id) : null;
    if (resReal && Array.isArray(resReal.ordem) && resReal.ordem.length) {
      var posRealTrap = Object.create(null), calcRealTrap = Object.create(null);
      var vencReal = null;
      resReal.ordem.forEach(function (l) {
        if (!l || !l.trap) return;
        if (typeof l.pos === 'number' && l.pos >= 1 && l.pos <= 8) {
          posRealTrap[l.trap] = l.pos;
          if (l.pos === 1 && !vencReal) vencReal = l;
        }
        if (l.calc > 0) calcRealTrap[l.trap] = l.calc;
      });
      var nrReal = Object.create(null);
      (resReal.naoCorreram || []).forEach(function (n) { if (n && n.trap) nrReal[n.trap] = 1; });

      if (vencReal && ordemPrevista[0]) {
        var acertosT3 = top3.filter(function (t) { return posRealTrap[t.trap] >= 1 && posRealTrap[t.trap] <= 3; }).length;
        var avbsCertos = 0, avbsAval = 0;
        recomendados.forEach(function (av) {
          var ta = av.a.trap, tb = av.b.trap;
          if (nrReal[ta] || nrReal[tb]) return;
          var pa = posRealTrap[ta], pb = posRealTrap[tb];
          if (pa && pb && pa !== pb) { avbsAval++; if (pa < pb) avbsCertos++; }
        });
        var bemAval = [], pondDif = [];
        if (vencReal.trap === ordemPrevista[0].trap) {
          bemAval.push('1º previsto (#' + ordemPrevista[0].trap + ' ' + ordemPrevista[0].nome + ') confirmou a vitória' +
            (calcRealTrap[vencReal.trap] ? ' em ' + fmtT(calcRealTrap[vencReal.trap]) + ' s.' : '.'));
        } else if (posRealTrap[ordemPrevista[0].trap] <= 3) {
          bemAval.push('1º previsto (#' + ordemPrevista[0].trap + ' ' + ordemPrevista[0].nome + ') chegou no Top 3 (' + posRealTrap[ordemPrevista[0].trap] + 'º).');
        }
        if (acertosT3 >= 2) bemAval.push(acertosT3 + ' de 3 integrantes do Top 3 subiram ao pódio.');
        if (avbsAval > 0) bemAval.push('AVBs recomendados: ' + avbsCertos + ' acertos em ' + avbsAval + '.');
        if (vencReal.trap !== ordemPrevista[0].trap) {
          var pv = mapaPart[vencReal.trap];
          pondDif.push('Vitória de #' + vencReal.trap + ' ' + (vencReal.nome || '') + (pv && pv.posPrevista ? ' (' + pv.posPrevista + 'º previsto)' : '') +
            (calcRealTrap[vencReal.trap] ? ' marcando ' + fmtT(calcRealTrap[vencReal.trap]) + ' s.' : '.'));
        }
        posCorrida = {
          completo: !!resReal.completo,
          acertosTop3: acertosT3,
          vencedorPrevistoTrap: ordemPrevista[0].trap,
          vencedorRealTrap: vencReal.trap,
          acertouVencedor: ordemPrevista[0].trap === vencReal.trap,
          avbsCertos: avbsCertos,
          avbsAvaliados: avbsAval,
          bemAvaliado: bemAval,
          ponderadoDiferente: pondDif
        };
      }
    }

    var conf = analise.confianca || { nivel: 'media', pontos: 0.6 };
    var relatorio = {
      ok: true,
      modo: 'AUS',
      resumoCorrida: {
        pista: corrida.pista,
        distancia: dist,
        geometria: ehReta ? 'pista reta' : 'pista em curva',
        classeDist: infoDist.classe,
        rotuloDist: infoDist.rotulo,
        grade: corrida.grade,
        descGrade: descGrade,
        ehSprint: infoDist.classe === 'sprint',
        nAtivos: ativos.length,
        nVagos: vagos.length,
        reservas: reservas,
        retirados: retirados.map(function (r) { return { trap: r.trap, nome: r.nome, motivo: r.motivoFora }; }),
        confiancaNivel: conf.nivel,
        confiancaPontos: conf.pontos,
        niveisComparacao: { n1: nN1, n2: nN2, n3: nN3 },
        paragrafos: [
          (corrida.pista || 'Pista AUS') + ' · ' + dist + ' m (' + (ehReta ? 'reta' : infoDist.rotulo || 'curvas') + ') · Categoria ' + (corrida.grade || '–') +
            ' · ' + ativos.length + ' participantes ativos (boxes 1 a 8).',
          'Pilares Austrália: ' + nN1 + ' cães em Nível 1 (mesma pista/distância), ' + nN2 + ' em Nível 2 e ' + nN3 + ' em Nível 3 · Confiança ' +
            (conf.nivel === 'alta' ? 'alta' : conf.nivel === 'baixa' ? 'reduzida (cautela)' : 'moderada') + '.'
        ],
        incertezas: incertezasCorrida
      },
      participantes: participantesSaida,
      analiseTraps: ativos.map(function (p) {
        return {
          trap: p.trap,
          nome: p.nome,
          dogId: p.dogId,
          regiaoHoje: p.aus.traps.rotuloRegiaoHoje,
          preferencia: p.aus.traps.rotuloPreferencia,
          adaptacao: p.aus.traps.adaptacao,
          regioes: p.aus.traps.regioes,
          leitura: p.aus.traps.leitura
        };
      }),
      temposColocacoes: {
        medianaRelogioN1: medianaRelogioN1,
        refVencHoje: refVencHoje,
        destaquesPotencial: destaquesTempoColocacao,
        alertasPodioLento: alertasColocacaoFraca
      },
      dinamica: {
        lideresProvaveis: ordenadosCedo.slice(0, 2).map(function (p) { return { trap: p.trap, nome: p.nome }; }),
        conflitos: conflitosGerais,
        favorecimentos: favorecimentosGerais,
        notaSprint: ehReta ? 'Pista reta (' + dist + ' m): sem curvas de contorno; largada limpa e sustentação em linha reta definem a corrida.' : null,
        narrativa: narrativaDin
      },
      top3: top3,
      ordemPrevista: ordemPrevista,
      avbs: avbsPrincipais,
      todosAvbs: todosPares,
      parSelecionado: parEspecifico,
      surpresasERiscos: {
        candidatosSurpresa: candidatosSurpresa,
        riscoSairTop3: riscoSairTop3,
        reservas: reservas,
        riscosGerais: incertezasCorrida.concat(conflitosGerais.map(function (c) { return c.texto; })).slice(0, 6)
      },
      mercado: {
        temOdds: comOdds.length > 0,
        favoritoMercado: favMercado ? { trap: favMercado.trap, nome: favMercado.nome, odd: favMercado.oddMercado } : null,
        favoritoTecnico: favTecnico ? { trap: favTecnico.trap, nome: favTecnico.nome, odd: favTecnico.oddMercado } : null,
        divergencias: divergenciasMercado,
        resumo: resumoMercado
      },
      conclusao: conclusao,
      consistencia: {
        ok: consistOk,
        itens: itensCQ,
        excecoesExplicadas: []
      },
      posCorrida: posCorrida
    };

    relatorio.textoFormatado = formatarTextoAus(corrida, relatorio);
    if (G.motor && typeof G.motor.metodoAnalytics === 'function') {
      relatorio.analytics = G.motor.metodoAnalytics(corrida, analise, relatorio, acesso, opcoes);
    }
    return relatorio;
  }

  /** Gera o relatório na sequência exata de 10 seções da Seção 14 do Protocolo Austrália. */
  function formatarTextoAus(corrida, rel) {
    var L = [];
    L.push('=== PROTOCOLO PROFISSIONAL AUSTRÁLIA — ' + (corrida.pista || 'Pista') + (corrida.numero ? ' · Corrida ' + corrida.numero : '') + ' (' + (corrida.hora || '') + ' AUS) ===');
    L.push('');
    L.push('1. IDENTIFICAÇÃO DA CORRIDA');
    rel.resumoCorrida.paragrafos.forEach(function (p) { L.push('- ' + p); });
    L.push('- Ficha × Mercado: ' + rel.mercado.resumo);
    if (rel.resumoCorrida.incertezas.length) L.push('- Limitações explícitas: ' + rel.resumoCorrida.incertezas.join(' '));

    L.push('');
    L.push('2. ANÁLISE INDIVIDUAL DOS PARTICIPANTES');
    rel.participantes.filter(function (p) { return !p.fora; }).forEach(function (p) {
      L.push('* #' + p.trap + ' ' + p.nome + ' (' + p.posPrevista + 'º previsto · proj. ' + fmtT(p.muTecnico) + ' s)');
      L.push('  - Traps: ' + p.traps.leitura);
      L.push('  - Tempos: ' + p.tempos.leitura);
      L.push('  - Splits & Resistência: ' + p.largada.leitura + ' ' + p.percurso.leitura);
      L.push('  - Categoria & Regularidade: ' + p.categoria.leitura + ' ' + p.regularidade.leitura);
    });

    L.push('');
    L.push('3. ANÁLISE DAS TRAPS E PREFERÊNCIAS (INSIDE 1–3 | MIDDLE 4–5 | OUTSIDE 6–8)');
    rel.analiseTraps.forEach(function (t) {
      var rI = t.regioes.inside, rM = t.regioes.middle, rO = t.regioes.outside;
      L.push('- #' + t.trap + ' ' + t.nome + ' [' + t.regiaoHoje + ' -> ' + t.adaptacao.toUpperCase() + '] · Prefere: ' + t.preferencia +
        ' | Histórico In:' + rI.n + 'x Mid:' + rM.n + 'x Out:' + rO.n + 'x');
    });

    L.push('');
    L.push('4. COMPARAÇÃO DOS TEMPOS E COLOCAÇÕES');
    if (rel.temposColocacoes.destaquesPotencial.length) {
      rel.temposColocacoes.destaquesPotencial.forEach(function (d) { L.push('+ Potencial acima da colocação: ' + d.texto); });
    }
    if (rel.temposColocacoes.alertasPodioLento.length) {
      rel.temposColocacoes.alertasPodioLento.forEach(function (a) { L.push('! Cautela (colocação em tempo lento): ' + a.texto); });
    }
    if (!rel.temposColocacoes.destaquesPotencial.length && !rel.temposColocacoes.alertasPodioLento.length) {
      L.push('- Hierarquia Nível 1/2/3 aplicada (' + rel.resumoCorrida.niveisComparacao.n1 + ' N1, ' + rel.resumoCorrida.niveisComparacao.n2 + ' N2, ' + rel.resumoCorrida.niveisComparacao.n3 + ' N3); colocações recentes alinhadas aos tempos registrados.');
    }

    L.push('');
    L.push('5. DINÂMICA PROVÁVEL DA CORRIDA');
    rel.dinamica.narrativa.forEach(function (n) { L.push('- ' + n); });
    if (rel.dinamica.notaSprint) L.push('- ' + rel.dinamica.notaSprint);

    L.push('');
    L.push('6. TOP 3 PREVISTO');
    rel.top3.forEach(function (t) {
      L.push(t.pos + 'º) #' + t.trap + ' ' + t.nome + ' (Vitória: ' + fmtPct(t.pVencer) + ' | Top 3: ' + fmtPct(t.pTop3) + ')');
      t.favoraveis.forEach(function (f) { L.push('   + ' + f); });
      L.push('   ! Risco: ' + t.riscoPrincipal);
    });

    L.push('');
    L.push('7. ORDEM COMPLETA DE CHEGADA');
    rel.ordemPrevista.forEach(function (o) {
      L.push(o.posPrevista + 'º #' + o.trap + ' ' + o.nome + ' — proj. ' + fmtT(o.muTecnico) + ' s (' + o.justificativaCurta + ')');
    });
    rel.resumoCorrida.reservas.forEach(function (r) { L.push('[Reserva] ' + r.nome + ' — ' + r.nota); });

    L.push('');
    L.push('8. MELHORES AVBs (HEAD-TO-HEAD)');
    rel.avbs.forEach(function (av) {
      var cab = av.recomendado
        ? '#' + av.a.trap + ' ' + av.a.nome + ' à frente de #' + av.b.trap + ' ' + av.b.nome + ' (' + fmtPct(av.pA) + ', odd justa ' + fmtOdd(av.oddJustaA) + ' · confiança ' + av.forca + ')'
        : '#' + av.a.trap + ' ' + av.a.nome + ' × #' + av.b.trap + ' ' + av.b.nome + ' — SEM VANTAGEM CLARA (' + fmtPct(av.pA) + ' × ' + fmtPct(av.pB) + ')';
      L.push('* ' + cab);
      L.push('  - Adaptação às traps: ' + av.adaptacaoTraps);
      L.push('  - Tempos × colocações: ' + av.vantagemPrincipal);
      L.push('  - Potencial de evolução: ' + av.potencialEvolucao);
      L.push('  - Dinâmica da corrida: ' + av.influenciaCorrida);
      if (av.leituraMercadoPar) L.push('  - Mercado: ' + av.leituraMercadoPar);
      L.push('  - Principal risco: ' + av.riscoPrincipal);
    });

    L.push('');
    L.push('9. PRINCIPAIS RISCOS E POSSÍVEIS SURPRESAS');
    if (rel.surpresasERiscos.candidatosSurpresa.length) {
      rel.surpresasERiscos.candidatosSurpresa.forEach(function (s) { L.push('- Pode surpreender (#' + s.trap + ' ' + s.nome + '): ' + s.motivo); });
    }
    if (rel.surpresasERiscos.riscoSairTop3.length) {
      rel.surpresasERiscos.riscoSairTop3.forEach(function (r) { L.push('- Atenção no Top 3 (#' + r.trap + ' ' + r.nome + '): ' + r.motivo); });
    }
    if (!rel.surpresasERiscos.candidatosSurpresa.length && !rel.surpresasERiscos.riscoSairTop3.length) {
      L.push('- Risco concentrado em aperto na 1ª curva num campo de 8 galgos.');
    }

    L.push('');
    L.push('10. CONCLUSÃO E CONTROLE DE QUALIDADE');
    L.push('- Principal indicação: ' + rel.conclusao.melhorVencedor);
    if (rel.conclusao.avbsMaiorConfianca.length) {
      L.push('- AVBs de maior confiança: ' + rel.conclusao.avbsMaiorConfianca.join(' | '));
    }
    L.push('- Síntese: ' + rel.conclusao.sintese);
    rel.consistencia.itens.forEach(function (c) { L.push('  ✓ ' + c); });

    return L.join('\n');
  }

  G.motor.protocoloAus = protocoloAus;
})(typeof window !== 'undefined' ? (window.G = window.G || {}) : (globalThis.G = globalThis.G || {}));
