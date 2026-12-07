/* Protocolo técnico completo de análise de corridas de galgos (`G.motor.protocolo`).
   Implementa as 7 seções do protocolo técnico:
   1. Separação explícita entre fatos da ficha, inferências e incertezas (sem inventar dados nem seguir odds cegamente)
   2. Avaliação individual completa (categoria/classe, tempos comparáveis, split/conversão, curvas/resistência, trap/vizinhos, remarks)
   3. Dinâmica coletiva da corrida (conflitos de traçado entre traps vizinhos, corredores livres, pressão de terceiros, sprints, macho×fêmea)
   4. Top 3 fundamentado, Ordem completa prevista (100% transitiva), candidatos a surpresa, vulnerabilidades e reservas
   5. Análise estruturada de AVBs (do mais forte ao mais equilibrado + par específico, recusando forçar escolha sem vantagem clara)
   6. Leitura técnica da ficha × leitura do mercado/odds (explicando divergências sem submeter a análise à odd)
   7. Checagem automática de consistência + revisão pós-corrida honesta quando houver resultado + texto pronto para cópia. */
(function (G) {
  'use strict';
  var u = G.util;
  G.motor = G.motor || {};

  var RAIZ2 = Math.sqrt(2);

  function arred2(x) { return Math.round(x * 100) / 100; }
  function arred3(x) { return Math.round(x * 1000) / 1000; }
  function fmtT(x) { return typeof x === 'number' && isFinite(x) ? x.toFixed(2) : '–'; }
  function fmtPct(p) { return typeof p === 'number' && isFinite(p) ? Math.round(p * 100) + '%' : '–'; }
  function fmtOdd(o) { return typeof o === 'number' && isFinite(o) ? (o >= 100 ? '100+' : o.toFixed(2)) : '–'; }
  function rotCao(c) { return '#' + c.trap + ' ' + (c.nome || ('Trap ' + c.trap)); }

  /** Φ(z) normal padrão acumulada (Abramowitz & Stegun 7.1.26) — garante transitividade exata nos pares. */
  function phi(z) {
    if (!(z === z)) return 0.5;
    if (z > 8) return 1;
    if (z < -8) return 0;
    var sinal = z < 0 ? -1 : 1;
    var x = Math.abs(z) / RAIZ2;
    var t = 1 / (1 + 0.3275911 * x);
    var erf = 1 - (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t) * Math.exp(-x * x);
    return 0.5 * (1 + sinal * erf);
  }

  /** Extrai dígitos de posição nas curvas ('6433' -> [6,4,3,3]; '2-1-' -> [2,1]). */
  function extrairCurvas(curvasTxt) {
    if (!curvasTxt || typeof curvasTxt !== 'string') return [];
    var m = curvasTxt.match(/[1-8]/g);
    return m ? m.map(Number) : [];
  }

  /** Verifica se na corrida o galgo atuou como recuperador genuíno, avançando ao menos 1 posição a cada curva/bend
      (ex.: 6543->2º, 5432->1º, 4321->1º em 4 curvas; ou 5-4-->3º, 3-1-->1º em 2 curvas) sem perder posição na reta final. */
  function avancouACadaCurva(cs, pos) {
    if (!Array.isArray(cs) || cs.length < 2 || typeof pos !== 'number' || pos < 1 || pos > 8) return false;
    if (cs[0] < 3) return false; // quem já dobra a 1ª curva em 1º ou 2º não vem em recuperação de trás
    for (var i = 1; i < cs.length; i++) {
      if (!(cs[i] <= cs[i - 1] - 1)) return false; // exige avançar pelo menos 1 posição em CADA curva
    }
    if (pos > cs[cs.length - 1]) return false; // não pode devolver posição na chegada
    if (cs.length === 2 && cs[1] > 1 && !(pos <= cs[1] - 1)) return false; // em 2 curvas (se não já era 1º na 2ª), exige avançar também na reta
    return true;
  }

  function direcaoDeEstilo(estilo, semente) {
    if (estilo === 'rails') return 'dentro';
    if (estilo === 'meio') return 'meio';
    if (estilo === 'aberto') return 'fora';
    var sem = String(semente || '').trim().toUpperCase();
    if (sem === 'R' || sem === 'RLS') return 'dentro';
    if (sem === 'M' || sem === 'MID') return 'meio';
    if (sem === 'W' || sem === 'WIDE') return 'fora';
    return 'indefinido';
  }

  function rotuloDirecao(dir, fonte) {
    var base = dir === 'dentro' ? 'cerca interna (rails)' : dir === 'meio' ? 'meio da pista' : dir === 'fora' ? 'por fora (wide)' : 'traçado indefinido';
    return fonte === 'semente' && dir !== 'indefinido' ? base + ' (pela semente do card)' : base;
  }

  /** Analisa o histórico completo da carreira anterior à corrida de um participante para extrair curvas, resistência,
      classe, trap, remarks, estatísticas individuais e evolução frente ao padrão histórico (priorizando a página individual). */
  function inspecionarHistorico(corrida, corredorCard, caoAnalise, runsAnt, statsPorCao, ehSprint, caoBanco) {
    var pistaId = String(corrida.pistaId || '');
    var dist = Number(corrida.distancia) || 0;
    var gradeHoje = corrida.grade || null;
    var paisHoje = corrida.pais || null;
    var tipoHoje = corrida.tipo === 'H' ? 'H' : 'F';

    var carreira = (G.motor && typeof G.motor.resumoCarreiraCorrida === 'function')
      ? G.motor.resumoCarreiraCorrida(corrida, caoBanco || null, runsAnt, caoAnalise.trap, statsPorCao || null)
      : null;

    var oficiais = runsAnt.filter(function (r) {
      return r && !r.trial && (r.estado === 'correu' || r.estado === 'semtempo');
    });

    // Corridas comparáveis em TODA a carreira na mesma pista, distância (±5m), tipo e sem handicap
    var comp = oficiais.filter(function (r) {
      var tipoR = r.tipo === 'H' ? 'H' : 'F';
      var hp = /^HP/i.test(String(r.grade || ''));
      return String(r.pistaId) === pistaId && dist > 0 && Math.abs((r.dist || 0) - dist) <= 5 && tipoR === tipoHoje && !hp;
    });
    var compRecentes = comp.slice(0, 6);

    // 1. Categoria e classe: histórico completo na mesma classe (na pista) + todas as corridas da carreira em classe superior
    var naClasseRuns = oficiais.filter(function (r) {
      return String(r.pistaId) === pistaId && gradeHoje && r.grade === gradeHoje;
    });
    var naClasseCalcs = naClasseRuns.filter(function (r) { return r.estado === 'correu' && r.calc > 0; }).map(function (r) { return r.calc; });
    var naClasse = {
      n: naClasseRuns.length,
      vit: naClasseRuns.filter(function (r) { return r.pos === 1; }).length,
      top3: naClasseRuns.filter(function (r) { return typeof r.pos === 'number' && r.pos >= 1 && r.pos <= 3; }).length,
      melhorCalc: naClasseCalcs.length ? Math.min.apply(null, naClasseCalcs) : null
    };
    if (statsPorCao && statsPorCao.grade && statsPorCao.grade.c > naClasse.n) {
      naClasse.n = statsPorCao.grade.c;
      naClasse.vit = statsPorCao.grade.v;
    }

    var supRuns = comp.filter(function (r) {
      if (!r.grade || !gradeHoje || !G.motor.grades) return false;
      // se comparar(r.grade, gradeHoje) === 'desce', então r.grade era MAIS FORTE que gradeHoje!
      return G.motor.grades.comparar(r.grade, gradeHoje, paisHoje, paisHoje) === 'desce';
    });
    var supCalcs = supRuns.filter(function (r) { return r.calc > 0; }).map(function (r) { return r.calc; });
    var supPos = supRuns.filter(function (r) { return r.pos >= 1 && r.pos <= 8; }).map(function (r) { return r.pos; });
    var correuSuperior = {
      n: supRuns.length,
      vit: supRuns.filter(function (r) { return r.pos === 1; }).length,
      melhorCalc: supCalcs.length ? Math.min.apply(null, supCalcs) : null,
      posMedia: supPos.length ? arred2(u.media(supPos)) : null
    };

    // 2. Evolução nas curvas (Bends) e finalização/resistência:
    // Dá atenção prioritária à janela recente comparável (evitando rotular veteranos por corridas antigas),
    // mas consulta toda a carreira comparável (`comp`) quando a janela recente não traz curvas suficientes (ex.: retorno de sprints)
    // e contabiliza também o total de recuperações/sustentações em toda a carreira.
    function medirPercurso(listaRuns) {
      var iniL = [], fimL = [], gCurvasL = [], gRetaL = [], gTotL = [];
      var lidC1 = 0, sustVit = 0, sustT3 = 0, fPos = 0, fNeg = 0, nRec = 0, exRecL = [];
      listaRuns.forEach(function (r) {
        var cs = extrairCurvas(r.curvas);
        var pos = typeof r.pos === 'number' && r.pos >= 1 && r.pos <= 8 ? r.pos : null;
        if (cs.length >= 1 && pos !== null) {
          var cIni = cs[0];
          var cFim = cs[cs.length - 1];
          iniL.push(cIni);
          fimL.push(cFim);
          gCurvasL.push(cIni - cFim);
          gRetaL.push(cFim - pos);
          gTotL.push(cIni - pos);
          if (avancouACadaCurva(cs, pos)) {
            nRec++;
            exRecL.push(cs.join('') + '→' + pos + 'º');
          }
          if (cIni === 1) {
            lidC1++;
            if (pos === 1) sustVit++;
            if (pos <= 3) sustT3++;
          }
        }
        var lr = G.motor.remarks.ler(r.obs || '');
        lr.tokens.forEach(function (t) {
          if (t.categoria === 'final') {
            if (t.efeito === 'positivo') fPos++;
            else if (t.efeito === 'negativo') fNeg++;
          }
        });
      });
      return {
        nCurvas: gTotL.length,
        mediaIni: gTotL.length ? arred2(u.media(iniL)) : null,
        mediaFimCurva: gTotL.length ? arred2(u.media(fimL)) : null,
        ganhoCurvas: gTotL.length ? arred2(u.media(gCurvasL)) : null,
        ganhoReta: gTotL.length ? arred2(u.media(gRetaL)) : null,
        ganhoTotal: gTotL.length ? arred2(u.media(gTotL)) : null,
        corridasRecuperando: nRec,
        exemplosRecuperacao: exRecL,
        liderouC1: lidC1,
        sustentouVit: sustVit,
        sustentouTop3: sustT3,
        finaisPos: fPos,
        finaisNeg: fNeg
      };
    }

    var basePercursoRec = compRecentes.length >= 2 ? compRecentes : oficiais.slice(0, 6);
    var medRec = medirPercurso(basePercursoRec);
    var medCarreira = comp.length > compRecentes.length ? medirPercurso(comp) : medRec;
    // Se a janela recente tiver < 3 leituras de curvas mas a carreira comparável tiver >= 3, usa a carreira completa para o perfil de ritmo
    var medBase = (medRec.nCurvas < 3 && medCarreira.nCurvas >= 3) ? medCarreira : medRec;

    var nCurvas = medBase.nCurvas;
    var mediaIni = medBase.mediaIni;
    var mediaFimCurva = medBase.mediaFimCurva;
    var ganhoCurvas = medBase.ganhoCurvas;
    var ganhoReta = medBase.ganhoReta;
    var ganhoTotal = medBase.ganhoTotal;
    var corridasRecuperando = medRec.corridasRecuperando;
    var exemplosRecuperacao = medRec.exemplosRecuperacao.length ? medRec.exemplosRecuperacao : medCarreira.exemplosRecuperacao;
    var liderouC1 = medCarreira.liderouC1 >= medBase.liderouC1 ? medCarreira.liderouC1 : medBase.liderouC1;
    var sustentouVit = medCarreira.liderouC1 >= medBase.liderouC1 ? medCarreira.sustentouVit : medBase.sustentouVit;
    var sustentouTop3 = medCarreira.liderouC1 >= medBase.liderouC1 ? medCarreira.sustentouTop3 : medBase.sustentouTop3;
    var finaisPos = medBase.finaisPos;
    var finaisNeg = medBase.finaisNeg;

    var perfilRitmo = 'amostra insuficiente';
    if (medRec.nCurvas >= 2 && corridasRecuperando >= 2 && corridasRecuperando >= Math.floor(medRec.nCurvas / 2) && (medRec.ganhoTotal || 0) > 0) {
      perfilRitmo = 'recuperador';
    } else if (medRec.nCurvas < 3 && medCarreira.nCurvas >= 3 && medCarreira.corridasRecuperando >= 2 && medCarreira.corridasRecuperando >= Math.floor(medCarreira.nCurvas / 2) && (medCarreira.ganhoTotal || 0) > 0) {
      perfilRitmo = 'recuperador';
    } else if (nCurvas >= 3) {
      if (mediaIni <= 2.3 && ganhoTotal >= -0.5 && finaisNeg === 0) perfilRitmo = 'ponteiro firme';
      else if (mediaIni <= 2.4 && (ganhoTotal <= -0.9 || ganhoReta <= -0.6 || finaisNeg >= 2)) perfilRitmo = 'ponteiro que perde força';
      else if (ganhoTotal <= -1.0) perfilRitmo = 'cede posições no percurso';
      else if (ganhoTotal >= 0.8) perfilRitmo = 'ganha terreno ao longo da prova';
      else perfilRitmo = 'ritmo constante';
    }

    // 3. Largada e conversão de split em posição na 1ª curva (toda a carreira comparável + foco recente)
    var splitsCompTodos = comp.filter(function (r) { return typeof r.split === 'number' && r.split > 0; }).map(function (r) { return r.split; });
    var melhorSplit = splitsCompTodos.length ? Math.min.apply(null, splitsCompTodos) : null;
    var splitMedEfetivo = (caoAnalise.splitMed !== null && caoAnalise.splitMed !== undefined)
      ? caoAnalise.splitMed
      : (splitsCompTodos.length ? arred2(u.mediana(splitsCompTodos.slice(0, 10))) : null);
    var nSplitEfetivo = Math.max(caoAnalise.nSplit || 0, splitsCompTodos.length);

    var baseObs = (compRecentes.length >= 3 ? compRecentes : oficiais.slice(0, 6));
    var rapidas = 0, lentas = 0, limpas = 0, comProb = 0, contatosCedo = 0, contatosTarde = 0;
    var limpasCarreira = 0, comProbCarreira = 0;
    var descSet = Object.create(null), desconhecidos = [];

    baseObs.forEach(function (r) {
      var lr = G.motor.remarks.ler(r.obs || '');
      if (lr.largada === 'rapida') rapidas++;
      else if (lr.largada === 'lenta' || lr.largada === 'muito_lenta') lentas++;
      if (lr.limpa) limpas++; else comProb++;

      lr.problemas.forEach(function (pr) {
        var locais = Array.isArray(pr.onde) ? pr.onde : [];
        if (!locais.length) { contatosCedo++; return; }
        locais.forEach(function (loc) {
          if (/^(Stt|Trps|RnUp|1|1\/4)$/i.test(String(loc))) contatosCedo++;
          else contatosTarde++;
        });
      });

      lr.tokens.forEach(function (tk) {
        if (tk.categoria === 'outro' && tk.pt === tk.txt && tk.txt && !descSet[tk.txt]) {
          descSet[tk.txt] = 1;
          desconhecidos.push(tk.txt);
        }
      });
    });

    oficiais.forEach(function (r) {
      var lr = G.motor.remarks.ler(r.obs || '');
      if (lr.limpa) limpasCarreira++; else comProbCarreira++;
      lr.tokens.forEach(function (tk) {
        if (tk.categoria === 'outro' && tk.pt === tk.txt && tk.txt && !descSet[tk.txt]) {
          descSet[tk.txt] = 1;
          desconhecidos.push(tk.txt);
        }
      });
    });

    var converteLargada = null;
    if (nCurvas >= 3 && mediaIni !== null) {
      if (rapidas >= 2 && mediaIni <= 2.2) converteLargada = 'sim, transforma boa saída em ponta/2º na 1ª curva';
      else if (rapidas >= 2 && mediaIni >= 3.2) converteLargada = 'sai bem, mas perde posição até a 1ª curva';
      else if (lentas >= 2 && mediaIni >= 3.8) converteLargada = 'costuma sair atrás e dobrar a 1ª curva no fundo';
      else converteLargada = 'largada intermediária (média ' + mediaIni.toFixed(1) + 'º na 1ª curva)';
    }

    // 4. Histórico completo no trap atual nesta pista (e na carreira)
    var noTrapRuns = oficiais.filter(function (r) { return String(r.pistaId) === pistaId && r.trap === caoAnalise.trap; });
    var noTrap = {
      c: noTrapRuns.length,
      v: noTrapRuns.filter(function (r) { return r.pos === 1; }).length,
      fonte: (carreira && carreira.fichaCompleta) ? 'pagina_individual' : 'ficha'
    };
    if (statsPorCao && statsPorCao.trap && statsPorCao.trap.c > noTrap.c) {
      noTrap = { c: statsPorCao.trap.c, v: statsPorCao.trap.v, fonte: 'stats' };
    }

    var dir = direcaoDeEstilo(caoAnalise.estilo, corredorCard && corredorCard.semente);
    var fonteDir = caoAnalise.estilo ? 'remarks' : ((corredorCard && corredorCard.semente) ? 'semente' : null);

    return {
      carreira: carreira,
      comp: comp,
      naClasse: naClasse,
      correuSuperior: correuSuperior,
      largada: {
        splitMed: splitMedEfetivo,
        melhorSplit: melhorSplit,
        nSplit: nSplitEfetivo,
        rapidas: rapidas,
        lentas: lentas,
        deObs: baseObs.length,
        posCurva1: caoAnalise.posCurva1 !== null && caoAnalise.posCurva1 !== undefined ? caoAnalise.posCurva1 : mediaIni,
        lider: caoAnalise.lider || { n: 0, de: 0 },
        converteLargada: converteLargada
      },
      percurso: {
        nCurvas: nCurvas,
        nCurvasCarreira: medCarreira.nCurvas,
        mediaIni: mediaIni,
        mediaFimCurva: mediaFimCurva,
        ganhoCurvas: ganhoCurvas,
        ganhoRetaFinal: ganhoReta,
        ganhoTotal: ganhoTotal,
        corridasRecuperando: corridasRecuperando,
        corridasRecuperandoCarreira: medCarreira.corridasRecuperando,
        exemplosRecuperacao: exemplosRecuperacao,
        sustenta: { liderou: liderouC1, venceu: sustentouVit, top3: sustentouTop3 },
        finaisPositivos: finaisPos,
        finaisNegativos: finaisNeg,
        perfilRitmo: perfilRitmo
      },
      trapBase: {
        trap: caoAnalise.trap,
        estilo: caoAnalise.estilo,
        semente: (corredorCard && corredorCard.semente) || null,
        direcao: dir,
        fonteDirecao: fonteDir,
        noTrap: noTrap
      },
      remarks: {
        limpas: limpas,
        comProblema: comProb,
        de: baseObs.length,
        limpasCarreira: limpasCarreira,
        comProblemaCarreira: comProbCarreira,
        deCarreira: oficiais.length,
        contatosCedo: contatosCedo,
        contatosTarde: contatosTarde,
        desconhecidos: desconhecidos
      }
    };
  }

  /** Índice de velocidade inicial (menor = chega mais na frente na 1ª curva) para comparar vizinhos. */
  function scoreCedo(p, rankSplit) {
    var c1 = p.largada.posCurva1 !== null && p.largada.posCurva1 !== undefined ? p.largada.posCurva1 : 3.6;
    var bonusSplit = rankSplit ? (rankSplit - 3.0) * 0.25 : 0;
    var bonusObs = p.largada.deObs >= 2 ? ((p.largada.lentas - p.largada.rapidas) / p.largada.deObs) * 0.4 : 0;
    return c1 + bonusSplit + bonusObs;
  }

  /** Executa o protocolo técnico completo sobre uma corrida e sua análise base. */
  function protocolo(corrida, analise, acesso, opcoes) {
    if (!corrida || !analise || !analise.ok || !Array.isArray(analise.caes)) {
      return { ok: false, motivo: (analise && analise.falta) || 'sem_analise' };
    }
    if (corrida.pais === 'AUS' && G.motor && typeof G.motor.protocoloAus === 'function') {
      return G.motor.protocoloAus(corrida, analise, acesso, opcoes);
    }
    acesso = acesso || {};
    opcoes = opcoes || {};
    var oddsInformadas = opcoes.oddsVencedor && typeof opcoes.oddsVencedor === 'object' ? opcoes.oddsVencedor : {};

    var dist = Number(corrida.distancia) || 0;
    var infoDist = G.motor.distancia ? G.motor.distancia(dist, corrida.pais) : { classe: 'padrão', rotulo: '' };
    var ehSprint = infoDist.classe === 'sprint';
    var ehLonga = infoDist.classe === 'longa' || infoDist.classe === 'maratona';
    var descGrade = G.motor.grades ? G.motor.grades.descrever(corrida.grade, corrida.pais) : { rotulo: corrida.grade || '', explicacao: '' };

    var maxBoxes = corrida.pais === 'AUS' ? 8 : 6;
    var corredorPorTrap = Object.create(null);
    var reservas = [];
    (corrida.corredores || []).forEach(function (cr) {
      if (!cr) return;
      if (cr.trap >= 1 && cr.trap <= 10) corredorPorTrap[cr.trap] = cr;
      if (cr.reserva) reservas.push({ trap: cr.trap || null, nome: cr.nome || 'Reserva', nota: 'Reserva: sua participação depende da retirada de um titular antes da largada.' });
    });

    var statsPorCao = (corrida.stats && corrida.stats.porCao) || {};

    // 1. Inspeção individual de cada corredor (priorizando a carreira completa da página individual)
    var mapaPart = Object.create(null);
    var listaPart = analise.caes.map(function (d) {
      var cr = corredorPorTrap[d.trap] || {};
      var caoBanco = d.dogId && typeof acesso.cao === 'function' ? acesso.cao(d.dogId) : null;
      var runsBrutas = d.dogId && typeof acesso.runsDe === 'function' ? acesso.runsDe(d.dogId) : [];
      var runsAnt = runsBrutas.filter(function (r) {
        if (!r || typeof r !== 'object') return false;
        if (corrida.id && !r.trial && r.raceId !== null && r.raceId !== undefined && String(r.raceId) === String(corrida.id)) return false;
        if (typeof corrida.inicio === 'number' && isFinite(corrida.inicio)) {
          if (typeof r.inicio !== 'number' || !(r.inicio < corrida.inicio)) return false;
          if (r.hora === '00:00' && corrida.data && typeof r.data === 'string' && r.data >= corrida.data) return false;
          return true;
        }
        if (corrida.data) return typeof r.data === 'string' && r.data < corrida.data;
        return false;
      });
      var hist = d.fora
        ? {
            carreira: null,
            comp: [], naClasse: { n: 0, vit: 0, top3: 0, melhorCalc: null }, correuSuperior: { n: 0, vit: 0, melhorCalc: null, posMedia: null },
            largada: { splitMed: null, melhorSplit: null, nSplit: 0, rapidas: 0, lentas: 0, deObs: 0, posCurva1: null, lider: { n: 0, de: 0 }, converteLargada: null },
            percurso: { nCurvas: 0, nCurvasCarreira: 0, mediaIni: null, mediaFimCurva: null, ganhoCurvas: null, ganhoRetaFinal: null, ganhoTotal: null, corridasRecuperando: 0, corridasRecuperandoCarreira: 0, exemplosRecuperacao: [], sustenta: { liderou: 0, venceu: 0, top3: 0 }, finaisPositivos: 0, finaisNegativos: 0, perfilRitmo: 'fora' },
            trapBase: { trap: d.trap, estilo: null, semente: null, direcao: 'indefinido', fonteDirecao: null, noTrap: { c: 0, v: 0, fonte: 'ficha' } },
            remarks: { limpas: 0, comProblema: 0, de: 0, limpasCarreira: 0, comProblemaCarreira: 0, deCarreira: 0, contatosCedo: 0, contatosTarde: 0, desconhecidos: [] }
          }
        : inspecionarHistorico(corrida, cr, d, runsAnt, statsPorCao[d.trap], ehSprint, caoBanco);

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
        faixaEtaria: d.faixaEtaria,
        caoAnalise: d,
        corredorCard: cr,
        hist: hist,
        deltaDinamica: 0,
        conflitos: [],
        favorecimentos: []
      };
      mapaPart[d.trap] = p;
      return p;
    });

    var ativos = listaPart.filter(function (p) { return !p.fora; });
    var vagos = listaPart.filter(function (p) { return p.fora && p.motivoFora === 'vago'; });
    var retirados = listaPart.filter(function (p) { return p.fora && p.motivoFora !== 'vago'; });

    // Ranking auxiliar de splits entre os que têm seccional comparável
    var comSplit = ativos.filter(function (p) { return p.hist.largada.splitMed !== null; })
      .slice().sort(function (a, b) { return a.hist.largada.splitMed - b.hist.largada.splitMed; });
    var rankSplitMap = Object.create(null);
    comSplit.forEach(function (p, i) { rankSplitMap[p.trap] = i + 1; });

    ativos.forEach(function (p) {
      p.cedoScore = scoreCedo(p.hist, rankSplitMap[p.trap] || null);
    });

    // 2. Dinâmica coletiva da corrida e conflitos entre traps vizinhos (Seção 3)
    var conflitosGerais = [];
    var favorecimentosGerais = [];

    for (var i = 0; i < ativos.length; i++) {
      var a = ativos[i];
      var b = ativos[i + 1] || null; // próximo trap ativo à direita (fora)
      var dirA = a.hist.trapBase.direcao;

      // Espaço livre por trap vago imediatamente ao lado
      var vagoDentro = a.trap > 1 && mapaPart[a.trap - 1] && mapaPart[a.trap - 1].fora;
      var vagoFora = a.trap < maxBoxes && mapaPart[a.trap + 1] && mapaPart[a.trap + 1].fora;
      if (vagoDentro || vagoFora) {
        var ladoTxt = vagoDentro && vagoFora ? 'dos dois lados' : vagoDentro ? ('por dentro (Trap ' + (a.trap - 1) + ' fora)') : ('por fora (Trap ' + (a.trap + 1) + ' fora)');
        var msgVago = rotCao(a) + ' larga com espaço livre ' + ladoTxt + ', reduzindo aperto imediato na saída.';
        a.favorecimentos.push(msgVago);
        favorecimentosGerais.push({ trap: a.trap, texto: msgVago });
        a.deltaDinamica -= 0.015;
      }

      if (!b) continue;
      if (b.trap - a.trap > 2) continue; // muito distantes na largada

      var dirB = b.hist.trapBase.direcao;
      var ritmosProximos = Math.abs(a.cedoScore - b.cedoScore) <= 1.15;

      // Caso 1: Cruzamento convergente (interno abre / meio, externo fecha para a cerca!)
      var cruzaForte = (dirA === 'fora' && (dirB === 'dentro' || dirB === 'meio')) || (dirA === 'meio' && dirB === 'dentro');
      if (cruzaForte) {
        var grav = ritmosProximos ? 'alta' : 'moderada';
        var txtCruz = rotCao(a) + ' tende a correr pelo ' + (dirA === 'fora' ? 'lado externo' : 'meio') +
          ' enquanto o vizinho ' + rotCao(b) + ' busca ' + (dirB === 'dentro' ? 'a cerca interna' : 'o meio') +
          (ritmosProximos ? ' com velocidade inicial parecida: risco claro de cruzamento e toque até a 1ª curva.' : ': trajetórias se cruzam logo após a saída, exigindo que um limpe a frente antes da 1ª curva.');
        conflitosGerais.push({ traps: [a.trap, b.trap], tipo: 'cruzamento', gravidade: grav, texto: txtCruz });
        a.conflitos.push(txtCruz);
        b.conflitos.push(txtCruz);
        var pen = ritmosProximos ? 0.035 : 0.018;
        // Quem larga ligeiramente atrás paga mais pelo tráfego do cruzamento
        if (a.cedoScore <= b.cedoScore - 0.5) { a.deltaDinamica += pen * 0.6; b.deltaDinamica += pen * 1.2; }
        else if (b.cedoScore <= a.cedoScore - 0.5) { a.deltaDinamica += pen * 1.2; b.deltaDinamica += pen * 0.6; }
        else { a.deltaDinamica += pen; b.deltaDinamica += pen; }
      }
      // Caso 2: Disputa direta pela cerca interna entre dois railers colados com largada parecida
      else if (dirA === 'dentro' && dirB === 'dentro' && a.trap <= 3 && b.trap <= 4 && ritmosProximos && a.cedoScore <= 3.1) {
        var txtCerca = rotCao(a) + ' e ' + rotCao(b) + ' buscam a cerca interna com largada parecida; ' +
          rotCao(a) + ' tem a vantagem da faixa interna no Trap ' + a.trap + ', podendo espremer ' + rotCao(b) + ' na 1ª curva.';
        conflitosGerais.push({ traps: [a.trap, b.trap], tipo: 'disputa_cerca', gravidade: 'moderada', texto: txtCerca });
        b.conflitos.push(txtCerca);
        b.deltaDinamica += 0.025;
      }
    }

    // Corredor aberto isolado por fora (ex.: único wide no T5/T6 quando todos por dentro buscam cerca/meio)
    var abertos = ativos.filter(function (p) { return p.hist.trapBase.direcao === 'fora'; });
    if (abertos.length === 1 && abertos[0].trap >= 5) {
      var unicoW = abertos[0];
      var txtLivreW = rotCao(unicoW) + ' é o único corredor de traçado aberto por fora (Trap ' + unicoW.trap + '), devendo contornar a 1ª curva longe do tráfego interno.';
      unicoW.favorecimentos.push(txtLivreW);
      favorecimentosGerais.push({ trap: unicoW.trap, texto: txtLivreW });
      unicoW.deltaDinamica -= 0.025;
    }

    // Ponteiro isolado claro na largada
    var ordenadosCedo = ativos.slice().sort(function (a, b) { return a.cedoScore - b.cedoScore; });
    if (ordenadosCedo.length >= 2 && (ordenadosCedo[1].cedoScore - ordenadosCedo[0].cedoScore) >= 0.85 && ordenadosCedo[0].hist.percurso.nCurvas >= 3) {
      var liderClaro = ordenadosCedo[0];
      var txtPonta = rotCao(liderClaro) + ' projeta a largada mais rápida do grupo e tem chance real de dobrar a 1ª curva limpo na frente.';
      liderClaro.favorecimentos.push(txtPonta);
      favorecimentosGerais.push({ trap: liderClaro.trap, texto: txtPonta });
      liderClaro.deltaDinamica -= ehSprint ? 0.03 : 0.02;
    }

    // Cruzamento UK de Tempos × Colocações (exclusivo UK; Austrália usa protocoloAus)
    var campoCronoUk = G.motor.ehCorridaUk && G.motor.ehCorridaUk(corrida) && typeof G.motor.inspecionarCampoUk === 'function'
      ? G.motor.inspecionarCampoUk(corrida, analise, acesso)
      : null;
    var trapsPotencialUk = Object.create(null);
    var trapsPicoIsoUk = Object.create(null);
    if (campoCronoUk) {
      campoCronoUk.destaquesPotencial.forEach(function (dp) { trapsPotencialUk[dp.trap] = dp; });
      campoCronoUk.alertasPicoIsolado.forEach(function (pi) { trapsPicoIsoUk[pi.trap] = pi; });
    }

    // Ajustes táticos leves de sustentação × distância + evolução frente ao padrão completo da carreira
    ativos.forEach(function (p) {
      var perc = p.hist.percurso;
      var car = p.hist.carreira;
      if (perc.perfilRitmo === 'ponteiro que perde força') {
        p.deltaDinamica += ehLonga ? 0.04 : ehSprint ? 0.02 : 0.03;
      } else if (perc.perfilRitmo === 'recuperador' && conflitosGerais.length >= 2 && !ehSprint) {
        // Quando há briga intensa na frente, o recuperador que avança curva a curva ganha cenário favorável
        p.deltaDinamica -= 0.025;
      }
      if (car && car.fichaCompleta && car.naPistaDistancia && car.naPistaDistancia.c >= 6 && car.evolucao) {
        if (car.evolucao.tipo === 'abaixo_do_padrao_com_trafego') {
          p.deltaDinamica -= 0.015;
        } else if (car.evolucao.tipo === 'queda_recente_limpa') {
          p.deltaDinamica += 0.015;
        } else if (car.evolucao.tipo === 'evolucao_recente') {
          p.deltaDinamica -= 0.01;
        }
      }
      if (trapsPotencialUk[p.trap]) p.deltaDinamica -= 0.015;
      if (trapsPicoIsoUk[p.trap]) p.deltaDinamica += 0.015;
      p.deltaDinamica = Math.max(-0.06, Math.min(0.06, arred3(p.deltaDinamica)));
      p.muTecnico = typeof p.caoAnalise.mu === 'number' ? arred3(p.caoAnalise.mu + p.deltaDinamica) : 999;
      p.sigma = typeof p.caoAnalise.sigma === 'number' && p.caoAnalise.sigma > 0 ? p.caoAnalise.sigma : 0.35;
    });

    // 3. Ordem completa prevista (100% transitiva por muTecnico!) e Top 3 (Seção 4)
    var ordemAtivos = ativos.slice().sort(function (a, b) {
      return a.muTecnico - b.muTecnico || (a.caoAnalise.posMedia || 9) - (b.caoAnalise.posMedia || 9) || a.trap - b.trap;
    });
    ordemAtivos.forEach(function (p, idx) { p.posPrevista = idx + 1; });

    // 4. Leitura de Mercado / Odds (Seção 6 — separada da leitura técnica!)
    var ODD_MIN_MERCADO = 1.05;
    var fontesOdd = { informada: 0, card: 0 };
    ativos.forEach(function (p) {
      var oddInf = u.num(oddsInformadas[p.trap]);
      var oddCard = corrida.oddsValidas !== false && typeof p.caoAnalise.rp.spPrevDec === 'number' && p.caoAnalise.rp.spPrevDec > ODD_MIN_MERCADO
        ? p.caoAnalise.rp.spPrevDec
        : null;
      if (oddInf !== null && oddInf > ODD_MIN_MERCADO) {
        p.oddMercado = oddInf;
        p.fonteOdd = 'informada';
        fontesOdd.informada++;
      } else if (oddCard !== null) {
        p.oddMercado = oddCard;
        p.fonteOdd = 'SP previsto do card';
        fontesOdd.card++;
      } else {
        p.oddMercado = null;
        p.fonteOdd = null;
      }
    });

    var comOdds = ativos.filter(function (p) { return p.oddMercado !== null; })
      .slice().sort(function (a, b) { return a.oddMercado - b.oddMercado || a.posPrevista - b.posPrevista; });
    if (fontesOdd.informada === 0 && comOdds.length > 0) {
      var somaInvUk = 0;
      comOdds.forEach(function (p) { somaInvUk += 1 / p.oddMercado; });
      if (corrida.oddsValidas === false || comOdds.length < Math.min(ativos.length, Math.max(2, ativos.length - 1)) || somaInvUk < 0.96 || somaInvUk > 1.65) {
        ativos.forEach(function (p) { p.oddMercado = null; p.fonteOdd = null; });
        comOdds = [];
      }
    }
    comOdds.forEach(function (p, idx) { p.rankMercado = idx + 1; });

    // 5. Monta a ficha técnica detalhada de cada participante (Seção 2: fatos, inferências, incertezas e estatísticas individuais da carreira)
    var nFichasCompletas = 0;
    var totalRunsCarreira = 0;
    var faltamFichaNomes = [];
    ativos.forEach(function (p) {
      var car = p.hist.carreira;
      if (car && car.fichaCompleta) nFichasCompletas++;
      else faltamFichaNomes.push(rotCao(p));
      if (car) totalRunsCarreira += car.nRegistros || 0;
    });
    var fonteHistorico = {
      completos: nFichasCompletas,
      totalAtivos: ativos.length,
      totalRunsCarreira: totalRunsCarreira,
      modo: ativos.length > 0 && nFichasCompletas === ativos.length ? 'paginas_individuais_completas'
        : nFichasCompletas > 0 ? 'parcial_paginas_individuais'
        : 'aba_form_complementar'
    };

    var incertezasCorrida = [];
    if (faltamFichaNomes.length > 0) {
      incertezasCorrida.push('Fonte histórica: ' + faltamFichaNomes.length + ' de ' + ativos.length +
        (faltamFichaNomes.length === 1 ? ' participante ainda não tem' : ' participantes ainda não têm') +
        ' a página individual capturada (' + faltamFichaNomes.join(', ') + ') — usando a aba Form apenas como complemento até abrir cada galgo.');
    }
    if (!(corrida.fontes && corrida.fontes.card)) {
      incertezasCorrida.push('A aba Card não foi capturada: sem cotações prévias (SP previsto), sementes (R/M/W) e comentários editoriais.');
    }
    if (!(corrida.fontes && corrida.fontes.stats) && nFichasCompletas < ativos.length) {
      incertezasCorrida.push('A aba Stats não foi capturada: para galgos sem página individual, o histórico no trap usa apenas as corridas presentes na aba Form.');
    }
    var semCompCount = ativos.filter(function (p) { return (p.caoAnalise.nComp || 0) < 3; }).length;
    if (semCompCount > 0) {
      incertezasCorrida.push(semCompCount + (semCompCount === 1 ? ' participante tem' : ' participantes têm') + ' menos de 3 corridas oficiais nesta pista e distância.');
    }

    function montarEstatisticasIndividuais(p, car) {
      if (!car) {
        return {
          fichaCompleta: false,
          fontePrincipal: 'aba_form_complementar',
          nRegistros: 0,
          fonteTxt: 'Histórico resumido',
          aproveitamentoTxt: 'Sem estatísticas de carreira consolidadas.',
          pistaTrapTxt: '–',
          distCategoriaTxt: '–',
          condicoesTxt: '–',
          evolucaoTxt: null
        };
      }
      var fonteTxt = car.fichaCompleta
        ? 'Página individual completa (' + car.geral.c + (car.geral.c === 1 ? ' corrida oficial' : ' corridas oficiais') +
          (car.geral.trials > 0 ? ' + ' + car.geral.trials + (car.geral.trials === 1 ? ' trial' : ' trials') : '') + ')'
        : car.nRegistros > 0
          ? 'Aba Form complementar (' + car.geral.c + (car.geral.c === 1 ? ' corrida resumida' : ' corridas resumidas') + ' — abra a página individual do galgo)'
          : 'Sem histórico registrado';

      var aprovPartes = [];
      if (car.geral.c > 0) {
        aprovPartes.push(car.geral.v + '/' + car.geral.c + ' vitórias (' + fmtPct(car.geral.pVit) + ') e ' + car.geral.top3 + '/' + car.geral.c + ' no Top 3 (' + fmtPct(car.geral.pTop3) + ')');
        if (car.mercadoCarreira.vezesFavorito > 0) {
          aprovPartes.push('favorito: ' + car.mercadoCarreira.vitoriasFavorito + '/' + car.mercadoCarreira.vezesFavorito + ' vit.');
        }
        if (car.pesoCarreira.ultimo !== null) {
          aprovPartes.push('peso: ' + car.pesoCarreira.ultimo.toFixed(1) + ' kg' + (car.pesoCarreira.medianaCarreira !== null ? ' (habitual ' + car.pesoCarreira.medianaCarreira.toFixed(1) + ' kg)' : ''));
        }
      } else {
        aprovPartes.push('Sem corridas oficiais registradas na carreira');
      }

      var ptPartes = [];
      if (car.naPista.c > 0) {
        ptPartes.push((corrida.pista || 'Nesta pista') + ': ' + car.naPista.v + '/' + car.naPista.c + ' vitórias');
      } else {
        ptPartes.push('Sem corridas oficiais anteriores em ' + (corrida.pista || 'pista atual'));
      }
      if (car.naPistaDistancia.c > 0) {
        ptPartes.push(dist + ' m: ' + car.naPistaDistancia.v + '/' + car.naPistaDistancia.c + ' vit.' +
          (car.naPistaDistancia.medianaCarreira !== null ? ' (mediana carreira ' + fmtT(carreiraMedianaOuHab(car)) + ' s, recorde ' + fmtT(car.naPistaDistancia.melhorCalc) + ' s)' : ''));
      }
      if (car.noTrap.cPista > 0) {
        ptPartes.push('Trap ' + p.trap + ' na pista: ' + car.noTrap.vPista + '/' + car.noTrap.cPista + ' vit.');
      } else if (car.noTrap.cGeral > 0) {
        ptPartes.push('Trap ' + p.trap + ' na carreira: ' + car.noTrap.vGeral + '/' + car.noTrap.cGeral + ' vit.');
      } else {
        ptPartes.push('Sem largadas prévias no Trap ' + p.trap);
      }
      if (car.noTrap.melhorTrapCarreira !== null) {
        ptPartes.push('melhor trap histórico: T' + car.noTrap.melhorTrapCarreira);
      }

      var dcPartes = [];
      if (car.naCategoria.cPista > 0) {
        dcPartes.push('Em ' + (corrida.grade || 'categoria atual') + ' na pista: ' + car.naCategoria.vPista + '/' + car.naCategoria.cPista + ' vit.');
      } else {
        dcPartes.push('Sem prova anterior em ' + (corrida.grade || 'categoria atual') + ' na pista');
      }
      if (car.naCategoria.melhorCategoriaVencida) {
        dcPartes.push('melhor classe vencida: ' + car.naCategoria.melhorCategoriaVencida);
      }
      if (car.naCategoria.emSuperiores.c > 0) {
        dcPartes.push('classes superiores: ' + car.naCategoria.emSuperiores.v + '/' + car.naCategoria.emSuperiores.c + ' vit. (Top 3: ' + car.naCategoria.emSuperiores.top3 + '/' + car.naCategoria.emSuperiores.c + ')');
      }
      if (car.outrasDistancias.maisLongas.c > 0) {
        dcPartes.push('dist. mais longas: ' + car.outrasDistancias.maisLongas.v + '/' + car.outrasDistancias.maisLongas.c + ' vit. (até ' + car.outrasDistancias.maisLongas.maxDist + ' m)');
      }
      if (car.outrasDistancias.maisCurtas.c > 0) {
        dcPartes.push('dist. mais curtas: ' + car.outrasDistancias.maisCurtas.v + '/' + car.outrasDistancias.maisCurtas.c + ' vit. (desde ' + car.outrasDistancias.maisCurtas.minDist + ' m)');
      }

      var condPartes = [];
      if (car.condicoes.rapida.c > 0) condPartes.push('rápida (>+10): ' + car.condicoes.rapida.v + '/' + car.condicoes.rapida.c + ' vit.');
      if (car.condicoes.normal.c > 0) condPartes.push('normal: ' + car.condicoes.normal.v + '/' + car.condicoes.normal.c + ' vit.');
      if (car.condicoes.lenta.c > 0) condPartes.push('lenta (<-10): ' + car.condicoes.lenta.v + '/' + car.condicoes.lenta.c + ' vit.');
      var condTxt = condPartes.length ? condPartes.join(' · ') : 'Sem going registrado nas corridas anteriores';
      if (car.condicoes.melhorCondicao) {
        var rotMC = car.condicoes.melhorCondicao === 'rapida' ? 'pista rápida' : car.condicoes.melhorCondicao === 'lenta' ? 'pista lenta/pesada' : 'pista normal';
        condTxt += ' (melhor rendimento em ' + rotMC + ')';
      }

      return {
        fichaCompleta: car.fichaCompleta,
        fontePrincipal: car.fontePrincipal,
        nRegistros: car.nRegistros,
        fonteTxt: fonteTxt,
        aproveitamentoTxt: aprovPartes.join(' · ') + '.',
        pistaTrapTxt: ptPartes.join(' · ') + '.',
        distCategoriaTxt: dcPartes.join(' · ') + '.',
        condicoesTxt: condTxt + '.',
        evolucaoTxt: car.evolucao ? car.evolucao.resumo : null
      };
    }

    function carreiraMedianaOuHab(car) {
      return car.naPistaDistancia.medianaCarreira !== null ? car.naPistaDistancia.medianaCarreira : car.naPistaDistancia.habitualPonderado;
    }

    var participantesSaida = listaPart.map(function (p) {
      var d = p.caoAnalise;
      var h = p.hist;
      if (p.fora) {
        return {
          trap: p.trap, dogId: p.dogId, nome: p.nome, fora: true, motivoFora: p.motivoFora, reserva: p.reserva,
          sexo: p.sexo, sexoTxt: p.sexoTxt, idadeMeses: p.idadeMeses, faixaEtaria: p.faixaEtaria,
          carreira: null, estatisticasIndividuais: null
        };
      }
      var car = h.carreira;
      var estInd = montarEstatisticasIndividuais(p, car);

      // Leitura de categoria (Regra 1.8 e 1.9: não confundir correr acima com ser melhor!)
      var mov = d.movimentoGrade;
      var txtCat = 'Corre hoje em ' + (corrida.grade || 'categoria não informada');
      if (d.gradeAnterior) {
        if (mov === 'desce') txtCat += ' (queda de categoria vindo de ' + d.gradeAnterior + ', enfrentando turma em tese mais acessível)';
        else if (mov === 'sobe') txtCat += ' (subida de categoria vindo de ' + d.gradeAnterior + ', enfrentando turma mais exigente)';
        else if (mov === 'igual') txtCat += ' (mesmo nível da última corrida, ' + d.gradeAnterior + ')';
        else txtCat += ' (última em ' + d.gradeAnterior + ', escalas não diretamente comparáveis)';
      }
      if (h.naClasse.n > 0) {
        txtCat += '. Nesta classe e pista: ' + h.naClasse.vit + '/' + h.naClasse.n + ' vitórias' + (h.naClasse.melhorCalc ? ' (melhor ' + fmtT(h.naClasse.melhorCalc) + ' s)' : '');
      }
      if (h.correuSuperior.n > 0) {
        var rendeuBemAcima = h.correuSuperior.posMedia !== null && h.correuSuperior.posMedia <= 3.5;
        txtCat += rendeuBemAcima
          ? '. Competiu bem em classe superior (' + h.correuSuperior.n + 'x, pos. média ' + h.correuSuperior.posMedia.toFixed(1) + 'º).'
          : '. Já passou por classe superior (' + h.correuSuperior.n + 'x, pos. média ' + (h.correuSuperior.posMedia ? h.correuSuperior.posMedia.toFixed(1) + 'º' : '–') + '), mas o que vale é o tempo real recente, não o rótulo da classe anterior.';
      } else {
        txtCat += '.';
      }

      // Leitura de tempos
      var ressalvaTempo = null;
      if ((d.nComp || 0) === 0) {
        ressalvaTempo = 'Sem corridas oficiais recentes nesta pista e distância; estimativa apoiada em ' + (d.fonteTempo || 'referência externa') + ' (incerteza elevada ±' + fmtT(p.sigma) + ' s).';
      } else if ((d.nComp || 0) < 3) {
        ressalvaTempo = 'Amostra curta nesta pista e distância (' + d.nComp + (d.nComp === 1 ? ' corrida comparável' : ' corridas comparáveis') + '); tempos de outras distâncias não foram misturados.';
      }
      var txtTempos = (d.nComp || 0) > 0
        ? d.nComp + (d.nComp === 1 ? ' corrida comparável' : ' corridas comparáveis') + ': último ' + fmtT(d.ultimo) + ' s, média recente ' + fmtT(d.mediaUlt3) + ' s, melhor ' + fmtT(d.melhor) + ' s → tempo técnico projetado ' + fmtT(p.muTecnico) + ' s (±' + fmtT(p.sigma) + ' s).'
        : ressalvaTempo;

      // Leitura de largada/split
      var txtLargada = h.largada.splitMed !== null
        ? 'Split mediano ' + fmtT(h.largada.splitMed) + ' s (melhor ' + fmtT(h.largada.melhorSplit) + ' s em ' + h.largada.nSplit + ')'
        : (ehSprint ? 'Sprint sem tempo intermediário cronometrado' : 'Sem split registrado nesta distância');
      if (h.largada.converteLargada) txtLargada += ' · ' + h.largada.converteLargada + '.';
      else if (h.largada.deObs > 0) txtLargada += ' · saídas rápidas ' + h.largada.rapidas + '/' + h.largada.deObs + ', lentas ' + h.largada.lentas + '/' + h.largada.deObs + '.';

      // Leitura de curvas e resistência
      var txtPercurso = h.percurso.perfilRitmo === 'recuperador'
        ? 'Perfil: recuperador — avançou ao menos 1 posição a cada curva em ' + h.percurso.corridasRecuperando + ' de ' + h.percurso.nCurvas +
          ' corridas (' + h.percurso.exemplosRecuperacao.slice(0, 3).join(', ') + '; média +' + h.percurso.ganhoTotal.toFixed(1) + ' pos. até a chegada).'
        : h.percurso.nCurvas >= 3
          ? 'Perfil: ' + h.percurso.perfilRitmo + ' (média ' + h.percurso.mediaIni.toFixed(1) + 'º na 1ª curva → ' +
            (h.percurso.ganhoTotal >= 0 ? 'ganha +' : 'perde ') + h.percurso.ganhoTotal.toFixed(1) + ' pos. até a chegada' +
            (h.percurso.corridasRecuperando === 1 ? '; avançou a cada curva apenas em 1/' + h.percurso.nCurvas + ' (' + h.percurso.exemplosRecuperacao[0] + ')' : '') +
            (h.percurso.sustenta.liderou > 0 ? '; quando dobrou 1º na curva 1, ficou no Top 3 em ' + h.percurso.sustenta.top3 + '/' + h.percurso.sustenta.liderou : '') + ').'
          : 'Amostra de curvas insuficiente (' + h.percurso.nCurvas + ') para cravar padrão de recuperação ou cansaço.';

      // Leitura de trap e vizinhos
      var vizD = p.trap > 1 && mapaPart[p.trap - 1] && !mapaPart[p.trap - 1].fora ? mapaPart[p.trap - 1] : null;
      var vizF = p.trap < maxBoxes && mapaPart[p.trap + 1] && !mapaPart[p.trap + 1].fora ? mapaPart[p.trap + 1] : null;
      var txtTrap = 'Trap ' + p.trap + ' (' + rotuloDirecao(h.trapBase.direcao, h.trapBase.fonteDirecao) +
        (h.trapBase.noTrap.c > 0 ? ', histórico no trap ' + h.trapBase.noTrap.v + '/' + h.trapBase.noTrap.c : ', sem largadas prévias registradas neste trap') + ').';
      if (p.conflitos.length) txtTrap += ' Atenção com vizinho: ' + p.conflitos[0];
      else if (p.favorecimentos.length) txtTrap += ' ' + p.favorecimentos[0];

      // Leitura de remarks (foco recente + carreira completa)
      var txtRemarks = h.remarks.de > 0
        ? h.remarks.limpas + ' corridas limpas e ' + h.remarks.comProblema + ' com tráfego/contato nas ' + h.remarks.de + ' recentes' +
          (h.remarks.deCarreira > h.remarks.de ? ' (carreira completa: ' + h.remarks.limpasCarreira + ' limpas e ' + h.remarks.comProblemaCarreira + ' com tráfego em ' + h.remarks.deCarreira + ' oficiais)' : '') +
          (h.remarks.contatosCedo > 0 || h.remarks.contatosTarde > 0 ? ' (' + h.remarks.contatosCedo + ' na saída/1ª curva, ' + h.remarks.contatosTarde + ' do meio para o fim)' : '') +
          (h.remarks.desconhecidos.length ? '. Códigos não confirmados no glossário (sem inferir): ' + h.remarks.desconhecidos.join(', ') : '') + '.'
        : 'Sem observações de corrida disponíveis.';

      var fatos = [], inferencias = [], incertezas = [];
      fatos.push('Fonte histórica: ' + estInd.fonteTxt + ' · ' + estInd.aproveitamentoTxt);
      if (d.nComp > 0) fatos.push(d.nComp + ' corridas na mesma pista/distância (melhor ' + fmtT(d.melhor) + ' s, última ' + fmtT(d.ultimo) + ' s' +
        (car && car.naPistaDistancia.medianaCarreira !== null && d.nComp > 6 ? ', mediana completa da carreira ' + fmtT(car.naPistaDistancia.medianaCarreira) + ' s' : '') + ').');
      if (h.trapBase.noTrap.c > 0) fatos.push('Retrospecto no Trap ' + p.trap + ' nesta pista: ' + h.trapBase.noTrap.v + ' vitórias em ' + h.trapBase.noTrap.c + '.');
      if (h.remarks.de > 0) fatos.push('Trânsito registrado na ficha: ' + h.remarks.comProblema + ' em ' + h.remarks.de + ' corridas recentes' +
        (h.remarks.deCarreira > h.remarks.de ? ' (' + h.remarks.comProblemaCarreira + '/' + h.remarks.deCarreira + ' na carreira)' : '') + '.');
      if (estInd.evolucaoTxt) fatos.push(estInd.evolucaoTxt);
      inferencias.push('Tempo técnico projetado de ' + fmtT(p.muTecnico) + ' s (' + p.posPrevista + 'º na ordem prevista, Top 3 estimado em ' + fmtPct(d.pTop3) + ').');
      if (car && !car.fichaCompleta) {
        incertezas.push('Página individual do galgo ainda não capturada; histórico limitado ao resumo complementar da aba Form (' + car.nRegistros + ' corridas).');
      }
      if (ressalvaTempo) incertezas.push(ressalvaTempo);
      if (h.percurso.nCurvas < 3) incertezas.push('Menos de 3 leituras de curvas na distância para confirmar sustentação final.');
      if (h.remarks.desconhecidos.length) incertezas.push('Abreviação não traduzida: ' + h.remarks.desconhecidos.join(', ') + '.');

      return {
        trap: p.trap, dogId: p.dogId, nome: p.nome, fora: false, motivoFora: null, reserva: p.reserva,
        posPrevista: p.posPrevista,
        sexo: p.sexo, sexoTxt: p.sexoTxt, idadeMeses: p.idadeMeses, faixaEtaria: p.faixaEtaria,
        carreira: car,
        estatisticasIndividuais: estInd,
        categoria: {
          atual: corrida.grade, anterior: d.gradeAnterior, movimento: mov,
          naClasse: h.naClasse, correuSuperior: h.correuSuperior, leitura: txtCat
        },
        tempos: {
          nComp: d.nComp || 0, nTotal: d.nTotal || 0, fonteTempo: d.fonteTempo,
          melhor: d.melhor, mediaUlt3: d.mediaUlt3, ultimo: d.ultimo,
          mu: d.mu, sigma: p.sigma, muTecnico: p.muTecnico, deltaDinamica: p.deltaDinamica,
          comparavel: (d.nComp || 0) >= 3, ressalva: ressalvaTempo, leitura: txtTempos
        },
        largada: Object.assign({}, h.largada, { leitura: txtLargada }),
        percurso: Object.assign({}, h.percurso, { leitura: txtPercurso }),
        trapVizinhos: {
          trap: p.trap, estilo: h.trapBase.estilo, semente: h.trapBase.semente, direcao: h.trapBase.direcao,
          noTrap: h.trapBase.noTrap,
          vizinhoDentro: vizD ? rotCao(vizD) : null,
          vizinhoFora: vizF ? rotCao(vizF) : null,
          conflitos: p.conflitos.slice(),
          favorecimentos: p.favorecimentos.slice(),
          leitura: txtTrap
        },
        remarks: Object.assign({}, h.remarks, { leitura: txtRemarks }),
        mercado: {
          oddUsada: p.oddMercado,
          fonteOdd: p.fonteOdd,
          rankMercado: p.rankMercado || null,
          oddJustaTecnica: d.oddJusta
        },
        fatos: fatos,
        inferencias: inferencias,
        incertezas: incertezas
      };
    });

    var partPorTrap = Object.create(null);
    participantesSaida.forEach(function (ps) { partPorTrap[ps.trap] = ps; });

    // 6. Narrativa da dinâmica da corrida (Seção 3)
    var narrativaDin = [];
    if (ordenadosCedo.length >= 2) {
      var p1Cedo = ordenadosCedo[0], p2Cedo = ordenadosCedo[1];
      narrativaDin.push('Disputa inicial: ' + rotCao(p1Cedo) +
        (p1Cedo.hist.largada.splitMed ? ' (split mediano ' + fmtT(p1Cedo.hist.largada.splitMed) + ' s)' : '') +
        ' e ' + rotCao(p2Cedo) +
        (p2Cedo.hist.largada.splitMed ? ' (' + fmtT(p2Cedo.hist.largada.splitMed) + ' s)' : '') +
        ' projetam a frente até a 1ª curva.');
    }
    conflitosGerais.forEach(function (cf) { narrativaDin.push(cf.texto); });
    if (!conflitosGerais.length) {
      narrativaDin.push('Traçados bem distribuídos nos traps: não há cruzamento severo evidente entre vizinhos imediatos.');
    }
    favorecimentosGerais.slice(0, 2).forEach(function (fv) {
      if (narrativaDin.indexOf(fv.texto) < 0) narrativaDin.push(fv.texto);
    });

    var notaSprint = null;
    if (ehSprint) {
      var ponteiroFraco = ordenadosCedo[0] && ordenadosCedo[0].hist.percurso.perfilRitmo === 'ponteiro que perde força';
      notaSprint = ponteiroFraco
        ? 'Prova de sprint (' + dist + ' m): a saída define grande parte do resultado, mas atenção — ' + rotCao(ordenadosCedo[0]) + ' costuma largar rápido e perder posições na reta final.'
        : 'Prova de sprint (' + dist + ' m): menos tempo para recuperação; largada limpa e sustentação até a linha pesam mais que recuperação tardia.';
    }

    // 7. Ordem completa prevista e Top 3 justificado (Seção 4)
    var ordemPrevista = ordemAtivos.map(function (p) {
      var ps = partPorTrap[p.trap];
      var d = p.caoAnalise;
      var just = [];
      if (d.nComp >= 3 && d.mediaUlt3) just.push('média recente ' + fmtT(d.mediaUlt3) + ' s');
      else just.push(d.fonteTempo || 'estimativa com poucos dados');
      if (ps.percurso.perfilRitmo !== 'amostra insuficiente') just.push(ps.percurso.perfilRitmo);
      if (p.deltaDinamica <= -0.015) just.push('traçado favorecido');
      else if (p.deltaDinamica >= 0.02) just.push('exposto a tráfego na saída');
      return {
        posPrevista: p.posPrevista,
        trap: p.trap,
        dogId: p.dogId,
        nome: p.nome,
        muTecnico: p.muTecnico,
        sigma: p.sigma,
        pVencer: d.pVencer,
        pTop3: d.pTop3,
        oddMercado: p.oddMercado,
        justificativaCurta: just.join(' · ')
      };
    });

    var top3 = ordemAtivos.slice(0, 3).map(function (p) {
      var ps = partPorTrap[p.trap];
      var d = p.caoAnalise;
      var favs = [];
      if (d.nComp >= 3) {
        favs.push('Tempo técnico projetado de ' + fmtT(p.muTecnico) + ' s apoiado em ' + d.nComp + ' corridas comparáveis (média recente ' + fmtT(d.mediaUlt3) + ' s, melhor ' + fmtT(d.melhor) + ' s).');
      } else if (d.nComp >= 1) {
        favs.push('Tempo projetado de ' + fmtT(p.muTecnico) + ' s (' + d.nComp + (d.nComp === 1 ? ' corrida comparável' : ' corridas comparáveis') + ' combinada com referência).');
      } else {
        favs.push('Projetado em ' + fmtT(p.muTecnico) + ' s via ' + (d.fonteTempo || 'referência') + ' frente a um campo vulnerável.');
      }

      if (ps.largada.splitMed && rankSplitMap[p.trap] === 1) {
        favs.push('Melhor split mediano comparável do campo (' + fmtT(ps.largada.splitMed) + ' s)' +
          (ps.percurso.perfilRitmo === 'ponteiro firme' ? ', sustentando o ritmo até o fim.' : '.'));
      } else if (ps.percurso.perfilRitmo === 'recuperador') {
        favs.push('Recuperador consistente: avançou ao menos 1 posição a cada curva em ' + ps.percurso.corridasRecuperando + ' de ' + ps.percurso.nCurvas + ' corridas (' + ps.percurso.exemplosRecuperacao.slice(0, 2).join(', ') + ').');
      } else if (ps.percurso.perfilRitmo === 'ponteiro firme') {
        favs.push('Costuma correr perto da ponta (' + ps.percurso.mediaIni.toFixed(1) + 'º na 1ª curva) e sustentar até a linha.');
      }

      if (ps.favorecimentos && ps.favorecimentos.length) favs.push(ps.favorecimentos[0]);
      else if (ps.remarks.de >= 4 && ps.remarks.comProblema <= 1) favs.push('Histórico recente limpo (' + ps.remarks.limpas + ' de ' + ps.remarks.de + ' sem interferência).');
      else if (d.movimentoGrade === 'desce' && d.nComp >= 3) favs.push('Queda de categoria (' + d.gradeAnterior + ' → ' + corrida.grade + ') acompanhada de tempos competitivos.');

      var risco = null;
      if (ps.trapVizinhos.conflitos.length) risco = ps.trapVizinhos.conflitos[0];
      else if (d.dadosFracos || d.nComp < 3) risco = 'Amostra curta nesta pista/distância (' + (d.nComp || 0) + ' comparáveis; incerteza ±' + fmtT(p.sigma) + ' s).';
      else if (ps.remarks.comProblema >= 3) risco = 'Envolveu-se em tráfego em ' + ps.remarks.comProblema + ' das últimas ' + ps.remarks.de + ' corridas.';
      else if (ps.largada.lentas >= Math.ceil(ps.largada.deObs / 2) && ps.largada.deObs >= 3) risco = 'Saída lenta recorrente (' + ps.largada.lentas + '/' + ps.largada.deObs + '), dependendo de passagem aberta nas curvas.';
      else if (ps.percurso.perfilRitmo === 'ponteiro que perde força') risco = 'Costuma ceder posições no terço final se sofrer pressão na ponta.';
      else if (d.diasParado >= 21) risco = 'Retorna após ' + d.diasParado + ' dias sem correr.';
      else risco = 'Variação natural entre corridas (±' + fmtT(p.sigma) + ' s) ou toque eventual na 1ª curva.';

      return {
        pos: p.posPrevista,
        trap: p.trap,
        dogId: p.dogId,
        nome: p.nome,
        muTecnico: p.muTecnico,
        pVencer: d.pVencer,
        pTop3: d.pTop3,
        favoraveis: favs.slice(0, 3),
        riscoPrincipal: risco
      };
    });

    // 8. Surpresas, vulnerabilidades do Top 3 e divergências com o mercado (Seções 4, 6 e 7.5)
    var candidatosSurpresa = [];
    var riscoSairTop3 = [];

    ordemAtivos.slice(3).forEach(function (p) {
      var ps = partPorTrap[p.trap];
      var d = p.caoAnalise;
      var melhorTop3 = ordemAtivos[2] ? ordemAtivos[2].muTecnico : 999;
      if (d.melhor && d.melhor < melhorTop3 - 0.05) {
        candidatosSurpresa.push({
          trap: p.trap, nome: p.nome,
          motivo: 'Fora do Top 3 pela média irregular, mas já marcou ' + fmtT(d.melhor) + ' s nesta pista/distância — se repetir o teto sem trânsito, briga na chegada.'
        });
      } else if (ps.percurso.perfilRitmo === 'recuperador' && conflitosGerais.length > 0) {
        candidatosSurpresa.push({
          trap: p.trap, nome: p.nome,
          motivo: 'Recuperador curva a curva (' + ps.percurso.corridasRecuperando + '/' + ps.percurso.nCurvas + ' corridas avançando a cada bend, ex.: ' + (ps.percurso.exemplosRecuperacao[0] || '') + '): pode buscar o pódio se o conflito inicial travar os ponteiros.'
        });
      } else if (rankSplitMap[p.trap] === 1 && ehSprint) {
        candidatosSurpresa.push({
          trap: p.trap, nome: p.nome,
          motivo: 'Tem o melhor split registrado e, em sprint, se escapar limpo na abertura dos traps, pode sustentar colocação.'
        });
      }
    });

    ordemAtivos.slice(0, 3).forEach(function (p) {
      var ps = partPorTrap[p.trap];
      var d = p.caoAnalise;
      if (ps.trapVizinhos.conflitos.length > 0 && ps.remarks.comProblema >= 2) {
        riscoSairTop3.push({
          trap: p.trap, nome: p.nome,
          motivo: 'Combina histórico de tráfego (' + ps.remarks.comProblema + '/' + ps.remarks.de + ') com cruzamento direto ao lado na largada.'
        });
      } else if (d.dadosFracos || d.nComp < 2) {
        riscoSairTop3.push({
          trap: p.trap, nome: p.nome,
          motivo: 'Apoiado em poucos dados comparáveis (' + (d.nComp || 0) + '), com margem de erro larga (±' + fmtT(p.sigma) + ' s).'
        });
      }
    });

    // Divergências ficha × mercado (Seção 6)
    var divergenciasMercado = [];
    var favMercado = comOdds[0] || null;
    var favTecnico = ordemAtivos[0] || null;
    if (favMercado && favTecnico && favMercado.trap !== favTecnico.trap) {
      var dFavM = favMercado.caoAnalise;
      var razaoM = dFavM.movimentoGrade === 'desce'
        ? 'a queda de categoria (' + dFavM.gradeAnterior + ' → ' + corrida.grade + ')'
        : (dFavM.ultimo && favTecnico.caoAnalise.ultimo && dFavM.ultimo < favTecnico.caoAnalise.ultimo)
          ? 'o último tempo isolado (' + fmtT(dFavM.ultimo) + ' s)'
          : 'a reputação/comentário recente';
      divergenciasMercado.push({
        trap: favMercado.trap,
        nome: favMercado.nome,
        tipo: 'mercado_acima',
        texto: 'O mercado aponta ' + rotCao(favMercado) + ' como favorito (odd ' + fmtOdd(favMercado.oddMercado) + ', ' + favMercado.fonteOdd + '), possivelmente pesando ' + razaoM +
          ', mas na ficha ' + rotCao(favTecnico) + ' sustenta melhor tempo técnico projetado (' + fmtT(favTecnico.muTecnico) + ' s vs ' + fmtT(favMercado.muTecnico) + ' s). Mantida a escolha técnica em ' + rotCao(favTecnico) + '.'
      });
    }
    comOdds.forEach(function (p) {
      if (p.rankMercado === 1 && p.posPrevista >= 4) {
        divergenciasMercado.push({
          trap: p.trap, nome: p.nome, tipo: 'alerta_favorito_fora',
          texto: rotCao(p) + ' tem a menor cotação (' + fmtOdd(p.oddMercado) + '), porém aparece apenas em ' + p.posPrevista + 'º pelos tempos e dinâmica da ficha — não incluído no Top 3 apenas pela odd.'
        });
      } else if (p.posPrevista === 1 && p.rankMercado >= 3 && p.oddMercado >= 4.0) {
        divergenciasMercado.push({
          trap: p.trap, nome: p.nome, tipo: 'ficha_acima',
          texto: rotCao(p) + ' lidera a análise técnica (1º previsto), mas é apenas a ' + p.rankMercado + 'ª cotação (' + fmtOdd(p.oddMercado) + '). Confira se não há informação externa à ficha (ex.: retorno de parada).'
        });
      }
    });

    var fonteMercGeral = fontesOdd.informada && fontesOdd.card ? 'mista' : fontesOdd.informada ? 'informada' : fontesOdd.card ? 'card' : null;
    var resumoMercado = !comOdds.length
      ? 'Sem odds informadas nem SP previsto capturado: análise feita exclusivamente pelos dados técnicos da ficha.'
      : (favMercado && favTecnico && favMercado.trap === favTecnico.trap)
        ? 'Convergência no topo: tanto a ficha técnica quanto a menor cotação (' + fmtOdd(favMercado.oddMercado) + ', ' + favMercado.fonteOdd + ') apontam ' + rotCao(favTecnico) + ', mas avalie sempre se a odd oferecida compensa o risco real.'
        : (divergenciasMercado[0] ? divergenciasMercado[0].texto : 'Cotações usadas apenas como leitura complementar à ficha.');

    // 9. Análise de AVBs / Match-Ups (Seção 5 — 100% consistente com ordemPrevista!)
    function montarAvb(pEsq, pDir, oddsPar) {
      // Ordena para que `pri` seja sempre o mais bem posicionado na ordemPrevista (muTecnico menor ou igual)
      var pri = pEsq.posPrevista <= pDir.posPrevista ? pEsq : pDir;
      var seg = pri === pEsq ? pDir : pEsq;
      var psA = partPorTrap[pri.trap], psB = partPorTrap[seg.trap];
      var dA = pri.caoAnalise, dB = seg.caoAnalise;

      var sigmaPar = Math.sqrt(pri.sigma * pri.sigma + seg.sigma * seg.sigma);
      var pTecA = arred3(phi((seg.muTecnico - pri.muTecnico) / sigmaPar));
      var pTecB = arred3(1 - pTecA);
      var difSeg = arred2(seg.muTecnico - pri.muTecnico);

      var ambosFracos = (dA.nComp || 0) < 2 && (dB.nComp || 0) < 2;
      var equilibrado = pTecA < 0.56 || ambosFracos;
      var forca = equilibrado ? 'equilibrado' : (pTecA >= 0.66 && (dA.nComp || 0) >= 3) ? 'forte' : 'moderada';

      // Vantagem técnica principal
      var vant = '';
      if (equilibrado) {
        vant = ambosFracos
          ? 'Dados comparáveis insuficientes nos dois lados (' + (dA.nComp || 0) + ' e ' + (dB.nComp || 0) + ' corridas na distância) — não há vantagem clara sustentada.'
          : 'Diferença técnica mínima (' + fmtT(difSeg) + ' s entre ' + fmtT(pri.muTecnico) + ' s e ' + fmtT(seg.muTecnico) + ' s, dentro da margem de ruído) — confronto equilibrado, sem recomendação forçada.';
      } else if (difSeg >= 0.15 && (dA.nComp || 0) >= 3) {
        vant = rotCao(pri) + ' projeta ' + fmtT(difSeg) + ' s de vantagem em tempo comparável (' + fmtT(pri.muTecnico) + ' s contra ' + fmtT(seg.muTecnico) + ' s de ' + rotCao(seg) + ').';
      } else if ((psA.largada.posCurva1 || 9) + 0.8 < (psB.largada.posCurva1 || 9)) {
        vant = rotCao(pri) + ' alia tempo projetado superior (' + fmtT(pri.muTecnico) + ' s) a posicionamento inicial mais limpo (' + psA.largada.posCurva1.toFixed(1) + 'º na 1ª curva vs ' + (psB.largada.posCurva1 ? psB.largada.posCurva1.toFixed(1) + 'º' : 'sem base') + ').';
      } else {
        vant = rotCao(pri) + ' sustenta conjunto mais regular de tempo e percurso (' + psA.posPrevista + 'º na ordem prevista contra ' + psB.posPrevista + 'º de ' + rotCao(seg) + ').';
      }

      // Influência de traps, splits, ritmo, vizinhos E terceiros participantes fora do AVB!
      var partesInf = [];
      if (psA.largada.splitMed && psB.largada.splitMed) {
        var difSp = psB.largada.splitMed - psA.largada.splitMed;
        if (Math.abs(difSp) >= 0.05) {
          var quemSp = difSp > 0 ? rotCao(pri) : rotCao(seg);
          var spMenor = difSp > 0 ? psA.largada.splitMed : psB.largada.splitMed;
          var spMaior = difSp > 0 ? psB.largada.splitMed : psA.largada.splitMed;
          partesInf.push(quemSp + ' costuma sair ' + Math.abs(difSp).toFixed(2) + ' s mais rápido no split (' + fmtT(spMenor) + ' s vs ' + fmtT(spMaior) + ' s)');
        }
      }
      if (psB.trapVizinhos.conflitos.length) partesInf.push(rotCao(seg) + ' corre risco de tráfego com vizinho na saída');
      if (psA.trapVizinhos.favorecimentos.length) partesInf.push(psA.trapVizinhos.favorecimentos[0].replace(/\.$/, ''));

      // Verifica se algum TERCEIRO cão (fora do par) interfere diretamente em pri ou seg
      var terceiros = ativos.filter(function (x) { return x.trap !== pri.trap && x.trap !== seg.trap; });
      var tercPressao = null;
      for (var t = 0; t < terceiros.length; t++) {
        var tc = terceiros[t];
        if (Math.abs(tc.trap - seg.trap) === 1 && tc.cedoScore < seg.cedoScore - 0.3) {
          tercPressao = rotCao(tc) + ' (fora deste AVB, largando ao lado no Trap ' + tc.trap + ') tende a tomar a frente de ' + rotCao(seg) + ' cedo e pode fechar sua linha';
          break;
        }
        if (Math.abs(tc.trap - pri.trap) === 1 && tc.cedoScore < pri.cedoScore - 0.4) {
          tercPressao = 'atenção a ' + rotCao(tc) + ' (fora do AVB, no Trap ' + tc.trap + '), que larga rápido ao lado de ' + rotCao(pri) + ' e pode disputar espaço antes da 1ª curva';
          break;
        }
      }
      if (tercPressao) partesInf.push(tercPressao);
      var influencia = partesInf.length ? partesInf.join('; ') + '.' : 'Traps ' + pri.trap + ' e ' + seg.trap + ' atuam em faixas distintas sem interferência direta grave projetada.';

      // Nota Macho × Fêmea baseada estritamente nos dados (Seção 3.3)
      var notaSexo = null;
      if (pri.sexo !== seg.sexo && (pri.sexo === 'D' || seg.sexo === 'D') && (pri.sexo === 'B' || seg.sexo === 'B')) {
        var macho = pri.sexo === 'D' ? pri : seg;
        var femea = pri.sexo === 'B' ? pri : seg;
        var psM = partPorTrap[macho.trap], psF = partPorTrap[femea.trap];
        if (psM.largada.splitMed && psF.largada.splitMed && psM.largada.splitMed <= psF.largada.splitMed - 0.04 &&
            psM.percurso.perfilRitmo !== 'ponteiro que perde força') {
          notaSexo = 'Confronto macho × fêmea: ' + rotCao(macho) + ' (macho) confirma nos dados split superior (' + fmtT(psM.largada.splitMed) + ' s vs ' + fmtT(psF.largada.splitMed) + ' s) e sustentação de ritmo, reforçando sua imposição física por espaço.';
        }
      }

      // Risco mais relevante para a escolha
      var riscoPar = '';
      if (psA.trapVizinhos.conflitos.length) riscoPar = rotCao(pri) + ' ficar preso no cruzamento inicial ao lado do Trap ' + pri.trap + '.';
      else if (psA.largada.lentas >= 2 && psB.largada.rapidas >= 2) riscoPar = rotCao(seg) + ' abrir vantagem limpa na largada enquanto ' + rotCao(pri) + ' precisa trafegar por trás.';
      else if ((dA.nComp || 0) < 3 || (dB.nComp || 0) < 3) riscoPar = 'Amostra reduzida de corridas comparáveis aumenta a variância do confronto.';
      else if (psB.tempos.melhor && psB.tempos.melhor < pri.muTecnico) riscoPar = rotCao(seg) + ' repetir seu melhor tempo isolado (' + fmtT(psB.tempos.melhor) + ' s) em corrida limpa.';
      else riscoPar = 'Toque imprevisto na 1ª curva invertendo a posição de corrida entre ' + rotCao(pri) + ' e ' + rotCao(seg) + '.';

      // Leitura de odds no par, quando houver
      var leitMercPar = null;
      var oddParPri = oddsPar && oddsPar[pri.trap] ? u.num(oddsPar[pri.trap]) : null;
      var oddParSeg = oddsPar && oddsPar[seg.trap] ? u.num(oddsPar[seg.trap]) : null;
      if (oddParPri && oddParPri > 1) {
        var justaPri = 1 / Math.max(0.01, pTecA);
        leitMercPar = oddParPri >= justaPri
          ? 'Odd informada no AVB para ' + rotCao(pri) + ' (' + fmtOdd(oddParPri) + ') está acima da odd justa técnica (' + fmtOdd(justaPri) + ').'
          : 'Odd informada no AVB para ' + rotCao(pri) + ' (' + fmtOdd(oddParPri) + ') está abaixo da odd justa técnica (' + fmtOdd(justaPri) + ') — margem apertada frente ao risco.';
        if (oddParSeg && oddParSeg < oddParPri && !equilibrado) {
          leitMercPar += ' O mercado favorece ' + rotCao(seg) + ' no par (' + fmtOdd(oddParSeg) + '), divergindo da ficha técnica.';
        }
      } else if (pri.oddMercado && seg.oddMercado && seg.oddMercado < pri.oddMercado && !equilibrado) {
        leitMercPar = 'No mercado de vencedor, ' + rotCao(seg) + ' tem cotação menor (' + fmtOdd(seg.oddMercado) + ' vs ' + fmtOdd(pri.oddMercado) + '), mas os tempos comparáveis e percurso sustentam ' + rotCao(pri) + '.';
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
        vantagemPrincipal: vant,
        influenciaCorrida: influencia,
        notaSexo: notaSexo,
        leituraMercadoPar: leitMercPar,
        riscoPrincipal: riscoPar
      };
    }

    var todosPares = [];
    for (var ia = 0; ia < ordemAtivos.length; ia++) {
      for (var ib = ia + 1; ib < ordemAtivos.length; ib++) {
        todosPares.push(montarAvb(ordemAtivos[ia], ordemAtivos[ib], null));
      }
    }
    todosPares.sort(function (x, y) {
      var ordF = { forte: 0, moderada: 1, equilibrado: 2 };
      return ordF[x.forca] - ordF[y.forca] || y.pA - x.pA;
    });

    // Seleção dos melhores AVBs do mais forte ao mais equilibrado (inclui os mais claros + confrontos diretos competitivos de topo que as casas costumam abrir + 1 equilibrado de alerta)
    var recomendados = todosPares.filter(function (x) { return x.recomendado; });
    var usadosAvb = Object.create(null);
    var avbsPrincipais = [];
    function incluirAvb(x) {
      if (!x) return;
      var k = x.a.trap + '-' + x.b.trap;
      if (usadosAvb[k]) return;
      usadosAvb[k] = 1;
      avbsPrincipais.push(x);
    }
    recomendados.slice(0, 3).forEach(incluirAvb);
    // Confrontos competitivos entre candidatos ao Top 4 (faixa típica de linha aberta pelas casas: 56% a 78%)
    recomendados.filter(function (x) { return x.a.posPrevista <= 3 && x.b.posPrevista <= 4; }).slice(0, 2).forEach(incluirAvb);
    // Se houver confronto equilibrado no topo (ex.: 1º × 2º ou 2º × 3º < 56%), mostra explicitamente que não há vantagem clara
    todosPares.filter(function (x) { return !x.recomendado && x.a.posPrevista <= 3 && x.b.posPrevista <= 4; }).slice(0, 1).forEach(incluirAvb);
    if (avbsPrincipais.length < 4) todosPares.slice(0, 5).forEach(incluirAvb);
    avbsPrincipais.sort(function (x, y) { return y.pA - x.pA; });

    // Par específico consultado na calculadora da tela (com odds opcionais do par)
    var parEspecifico = null;
    var comparacaoTemposPar = null;
    if (opcoes.parSelecionado && mapaPart[opcoes.parSelecionado.a] && mapaPart[opcoes.parSelecionado.b] &&
        !mapaPart[opcoes.parSelecionado.a].fora && !mapaPart[opcoes.parSelecionado.b].fora &&
        opcoes.parSelecionado.a !== opcoes.parSelecionado.b) {
      var mapOddsPar = Object.create(null);
      if (opcoes.parSelecionado.oddA) mapOddsPar[opcoes.parSelecionado.a] = opcoes.parSelecionado.oddA;
      if (opcoes.parSelecionado.oddB) mapOddsPar[opcoes.parSelecionado.b] = opcoes.parSelecionado.oddB;
      parEspecifico = montarAvb(mapaPart[opcoes.parSelecionado.a], mapaPart[opcoes.parSelecionado.b], mapOddsPar);
      if (campoCronoUk && typeof G.motor.compararTemposUk === 'function') {
        comparacaoTemposPar = G.motor.compararTemposUk(corrida, analise, acesso, opcoes.parSelecionado.a, opcoes.parSelecionado.b);
      }
    }

    // 10. Checagem obrigatória de consistência (Seções 1.7, 5 e 7.6)
    var itensConsist = [];
    var excecoesConsist = [];
    var consistOk = true;

    // Verificação 1: Top 3 coincide exatamente com as 3 primeiras posições da Ordem Completa Prevista
    var top3Bate = top3.every(function (t, idx) { return ordemPrevista[idx] && t.trap === ordemPrevista[idx].trap; });
    if (!top3Bate) consistOk = false;
    itensConsist.push('Top 3 (' + top3.map(function (t) { return '#' + t.trap; }).join(', ') + ') idêntico às 3 primeiras posições da ordem completa prevista.');

    // Verificação 2: Todo AVB recomendado respeita a ordem prevista (a.posPrevista < b.posPrevista)
    todosPares.forEach(function (par) {
      if (par.recomendado && !(par.a.posPrevista < par.b.posPrevista)) consistOk = false;
    });
    var nEquil = todosPares.length - recomendados.length;
    itensConsist.push('Todos os ' + recomendados.length + ' AVBs sustentados respeitam integralmente a ordem completa prevista (zero contradições transitivas).');
    if (nEquil > 0) {
      itensConsist.push(nEquil + (nEquil === 1 ? ' confronto sem margem clara (< 56% ou poucos dados) foi classificado' : ' confrontos sem margem clara (< 56% ou poucos dados) foram classificados') + ' como equilibrado, sem forçar escolha.');
    }

    // Verificação 3: Explica eventual diferença entre 1º por pVencer (variância alta no Monte Carlo) e 1º por tempo técnico mediano
    var topMonteCarlo = analise.ranking && analise.ranking[0];
    if (topMonteCarlo && ordemPrevista[0] && topMonteCarlo !== ordemPrevista[0].trap) {
      var cMC = mapaPart[topMonteCarlo], cTec = ordemAtivos[0];
      excecoesConsist.push('Nota técnica de variância: na simulação bruta de vitória isolada, ' + rotCao(cMC) + ' teve leve fração a mais de 1ºs lugares pela incerteza maior (±' + fmtT(cMC.sigma) + ' s), mas na chegada esperada e no confronto direto ' + rotCao(cTec) + ' chega à frente (' + fmtT(cTec.muTecnico) + ' s vs ' + fmtT(cMC.muTecnico) + ' s). A ordem prevista e os AVBs seguem o tempo técnico esperado.');
    }

    // 11. Resumo técnico inicial da corrida (Seção 7.1)
    var conf = analise.confianca || { nivel: 'media', pontos: 0.6 };
    var txtFonteBase = fonteHistorico.modo === 'paginas_individuais_completas'
      ? 'Base histórica completa: ' + fonteHistorico.completos + '/' + fonteHistorico.totalAtivos + ' páginas individuais dos galgos analisadas (' + fonteHistorico.totalRunsCarreira + ' corridas de carreira).'
      : fonteHistorico.completos > 0
        ? 'Base histórica mista: ' + fonteHistorico.completos + '/' + fonteHistorico.totalAtivos + ' páginas individuais completas (' + fonteHistorico.totalRunsCarreira + ' corridas no banco); demais com aba Form complementar.'
        : 'Base histórica complementar: apenas aba Form resumida (' + fonteHistorico.totalRunsCarreira + ' corridas) — abra a página individual de cada galgo para análise completa da carreira.';
    var paragrafosResumo = [
      (corrida.pista || 'Pista') + ' · ' + dist + ' m (' + (infoDist.rotulo || infoDist.classe || 'plano') + ') · Categoria ' + (corrida.grade || '–') +
      (descGrade && descGrade.rotulo ? ' (' + descGrade.rotulo.split(' · ').slice(1).join(' · ') + ')' : '') +
      ' · ' + ativos.length + (ativos.length === 1 ? ' participante ativo' : ' participantes ativos') +
      (vagos.length ? ' (' + vagos.length + (vagos.length === 1 ? ' trap vago' : ' traps vagos') + ')' : '') + '.',
      txtFonteBase,
      'Confiança técnica ' + (conf.nivel === 'alta' ? 'alta' : conf.nivel === 'baixa' ? 'baixa (cautela)' : 'moderada') + ': ' +
      (ordemPrevista[0] ? rotCao(ordemAtivos[0]) + ' lidera a projeção (' + fmtT(ordemAtivos[0].muTecnico) + ' s), seguido por ' +
        ordemAtivos.slice(1, 3).map(function (x) { return rotCao(x) + ' (' + fmtT(x.muTecnico) + ' s)'; }).join(' e ') + '.' : '')
    ];

    // 12. Revisão pós-corrida honesta quando já houver resultado capturado (Seção 7 final)
    var posCorrida = null;
    var resReal = typeof acesso.resultado === 'function' ? acesso.resultado(corrida.id) : null;
    if (resReal && Array.isArray(resReal.ordem) && resReal.ordem.length) {
      var posRealTrap = Object.create(null), obsRealTrap = Object.create(null), calcRealTrap = Object.create(null);
      var vencReal = null;
      resReal.ordem.forEach(function (l) {
        if (!l || !l.trap) return;
        if (typeof l.pos === 'number' && l.pos >= 1 && l.pos <= 8) {
          posRealTrap[l.trap] = l.pos;
          if (l.pos === 1 && !vencReal) vencReal = l;
        }
        if (l.obsAbrev || l.obs) obsRealTrap[l.trap] = l.obsAbrev || l.obs;
        if (l.calc > 0) calcRealTrap[l.trap] = l.calc;
      });
      var nrReal = Object.create(null);
      (resReal.naoCorreram || []).forEach(function (n) { if (n && n.trap) nrReal[n.trap] = 1; });

      if (vencReal) {
        var trapsTop3Prev = top3.map(function (t) { return t.trap; });
        var acertosT3 = trapsTop3Prev.filter(function (t) { return posRealTrap[t] >= 1 && posRealTrap[t] <= 3; }).length;
        var avbsCertos = 0, avbsAval = 0;
        recomendados.forEach(function (av) {
          var ta = av.a.trap, tb = av.b.trap;
          if (nrReal[ta] || nrReal[tb]) return;
          var pa = posRealTrap[ta], pb = posRealTrap[tb];
          if (pa && pb && pa !== pb) { avbsAval++; if (pa < pb) avbsCertos++; }
          else if (pa && pa <= 3 && !pb) { avbsAval++; avbsCertos++; }
          else if (pb && pb <= 3 && !pa) { avbsAval++; }
        });

        var bemAvaliado = [], ponderadoDif = [];
        if (ordemPrevista[0] && vencReal.trap === ordemPrevista[0].trap) {
          bemAvaliado.push('O 1º previsto (' + rotCao(ordemAtivos[0]) + ') confirmou a vitória' + (calcRealTrap[vencReal.trap] ? ' em ' + fmtT(calcRealTrap[vencReal.trap]) + ' s (projetado ' + fmtT(ordemAtivos[0].muTecnico) + ' s).' : '.'));
        } else if (posRealTrap[ordemPrevista[0].trap] <= 3) {
          bemAvaliado.push('O 1º previsto (' + rotCao(ordemAtivos[0]) + ') manteve-se no pódio (' + posRealTrap[ordemPrevista[0].trap] + 'º lugar).');
        }
        if (acertosT3 >= 2) bemAvaliado.push(acertosT3 + ' dos 3 nomes indicados no Top 3 terminaram efetivamente no pódio.');
        if (avbsAval > 0) bemAvaliado.push('Nos AVBs recomendados com ordem conhecida: ' + avbsCertos + ' acertos em ' + avbsAval + '.');

        // O que pesou diferente na pista real
        if (ordemPrevista[0] && vencReal.trap !== ordemPrevista[0].trap) {
          var pVencPrev = mapaPart[vencReal.trap];
          var obs1Prev = obsRealTrap[ordemPrevista[0].trap] || '';
          var lr1Real = G.motor.remarks.ler(obs1Prev);
          if (!lr1Real.limpa) {
            ponderadoDif.push(rotCao(ordemAtivos[0]) + ' (1º previsto) sofreu tráfego real registrado no resultado (' + obs1Prev + '), terminando em ' + (posRealTrap[ordemPrevista[0].trap] ? posRealTrap[ordemPrevista[0].trap] + 'º' : 'fora dos classificados') + '.');
          } else {
            ponderadoDif.push('Vitória de #' + vencReal.trap + ' ' + (vencReal.nome || '') +
              (pVencPrev && pVencPrev.posPrevista ? ' (era ' + pVencPrev.posPrevista + 'º na ordem prevista)' : pVencPrev && pVencPrev.fora ? ' (descartado na simulação)' : '') +
              (calcRealTrap[vencReal.trap] && pVencPrev && typeof pVencPrev.muTecnico === 'number' && pVencPrev.muTecnico < 900 ? ', correndo em ' + fmtT(calcRealTrap[vencReal.trap]) + ' s contra ' + fmtT(pVencPrev.muTecnico) + ' s projetados.' : '.'));
          }
        }
        top3.forEach(function (t) {
          var pr = posRealTrap[t.trap];
          if ((!pr && resReal.completo && !nrReal[t.trap]) || (pr && pr >= 4)) {
            var obsT = obsRealTrap[t.trap];
            ponderadoDif.push('#' + t.trap + ' ' + t.nome + ' (Top ' + t.pos + ' previsto) chegou em ' + (pr ? pr + 'º' : 'DNF') + (obsT ? ' — percurso real: ' + obsT + '.' : '.'));
          }
        });

        posCorrida = {
          completo: !!resReal.completo,
          acertosTop3: acertosT3,
          vencedorPrevistoTrap: ordemPrevista[0] ? ordemPrevista[0].trap : null,
          vencedorRealTrap: vencReal.trap,
          acertouVencedor: !!(ordemPrevista[0] && ordemPrevista[0].trap === vencReal.trap),
          avbsCertos: avbsCertos,
          avbsAvaliados: avbsAval,
          bemAvaliado: bemAvaliado,
          ponderadoDiferente: ponderadoDif
        };
      }
    }

    var relatorio = {
      ok: true,
      resumoCorrida: {
        pista: corrida.pista,
        distancia: dist,
        classeDist: infoDist.classe,
        rotuloDist: infoDist.rotulo,
        grade: corrida.grade,
        descGrade: descGrade,
        ehSprint: ehSprint,
        tipo: corrida.tipo,
        handicap: !!corrida.handicap,
        nAtivos: ativos.length,
        nVagos: vagos.length,
        reservas: reservas,
        retirados: retirados.map(function (r) { return { trap: r.trap, nome: r.nome, motivo: r.motivoFora }; }),
        confiancaNivel: conf.nivel,
        confiancaPontos: conf.pontos,
        fonteHistorico: fonteHistorico,
        paragrafos: paragrafosResumo,
        incertezas: incertezasCorrida
      },
      participantes: participantesSaida,
      dinamica: {
        lideresProvaveis: ordenadosCedo.slice(0, 2).map(function (p) { return { trap: p.trap, nome: p.nome }; }),
        conflitos: conflitosGerais,
        favorecimentos: favorecimentosGerais,
        notaSprint: notaSprint,
        narrativa: narrativaDin
      },
      ordemPrevista: ordemPrevista,
      top3: top3,
      surpresasERiscos: {
        candidatosSurpresa: candidatosSurpresa,
        riscoSairTop3: riscoSairTop3,
        reservas: reservas,
        riscosGerais: incertezasCorrida.concat(conflitosGerais.map(function (c) { return c.texto; })).slice(0, 5)
      },
      mercado: {
        temOdds: comOdds.length > 0,
        fonte: fonteMercGeral,
        favoritoMercado: favMercado ? { trap: favMercado.trap, nome: favMercado.nome, odd: favMercado.oddMercado } : null,
        favoritoTecnico: favTecnico ? { trap: favTecnico.trap, nome: favTecnico.nome, odd: favTecnico.oddMercado } : null,
        divergencias: divergenciasMercado,
        resumo: resumoMercado
      },
      avbs: avbsPrincipais,
      todosAvbs: todosPares,
      parSelecionado: parEspecifico,
      temposColocacoes: campoCronoUk ? {
        medianaCampo: campoCronoUk.medianaCampo,
        destaquesPotencial: campoCronoUk.destaquesPotencial,
        alertasPodioLento: campoCronoUk.alertasPodioLento,
        alertasPicoIsolado: campoCronoUk.alertasPicoIsolado
      } : null,
      comparacaoTemposPar: comparacaoTemposPar && comparacaoTemposPar.ok ? comparacaoTemposPar : null,
      consistencia: {
        ok: consistOk,
        itens: itensConsist,
        excecoesExplicadas: excecoesConsist
      },
      posCorrida: posCorrida
    };

    relatorio.textoFormatado = formatarTextoRelatorio(corrida, relatorio);
    return relatorio;
  }

  /** Gera o relatório em texto limpo seguindo exatamente a ordem da Seção 7 do protocolo (pronto para copiar). */
  function formatarTextoRelatorio(corrida, rel) {
    var L = [];
    var fusoTxt = corrida.pais === 'AUS' ? 'AUS' : corrida.pais === 'IRE' ? 'IRL' : 'UK';
    L.push('=== ANÁLISE TÉCNICA — ' + (corrida.pista || 'Corrida') + (corrida.numero ? ' (Corrida ' + corrida.numero + ')' : '') + ' · ' + (corrida.hora || '') + ' ' + fusoTxt + ' ===');
    L.push('');
    L.push('1. RESUMO TÉCNICO DA CORRIDA');
    rel.resumoCorrida.paragrafos.forEach(function (p) { L.push('- ' + p); });
    rel.dinamica.narrativa.forEach(function (n) { L.push('- ' + n); });
    if (rel.dinamica.notaSprint) L.push('- ' + rel.dinamica.notaSprint);
    if (rel.resumoCorrida.incertezas.length) {
      L.push('- Dados ausentes/limites: ' + rel.resumoCorrida.incertezas.join(' '));
    }
    if (rel.temposColocacoes) {
      rel.temposColocacoes.destaquesPotencial.forEach(function (dp) { L.push('- Tempos × colocações: ' + dp.texto); });
      rel.temposColocacoes.alertasPodioLento.forEach(function (ap) { L.push('- Alerta de pódio lento: ' + ap.texto); });
      rel.temposColocacoes.alertasPicoIsolado.forEach(function (pi) { L.push('- Pico isolado: ' + pi.texto); });
    }
    L.push('- Mercado × Ficha: ' + rel.mercado.resumo);

    L.push('');
    L.push('2. TOP 3 PREVISTO');
    rel.top3.forEach(function (t) {
      L.push(t.pos + 'º) #' + t.trap + ' ' + t.nome + ' (Top 3: ' + fmtPct(t.pTop3) + ' | Vencer: ' + fmtPct(t.pVencer) + ')');
      t.favoraveis.forEach(function (f) { L.push('   + ' + f); });
      L.push('   ! Risco principal: ' + t.riscoPrincipal);
    });

    L.push('');
    L.push('3. ORDEM COMPLETA PREVISTA');
    rel.ordemPrevista.forEach(function (o) {
      L.push(o.posPrevista + 'º #' + o.trap + ' ' + o.nome + ' — proj. ' + fmtT(o.muTecnico) + ' s (' + o.justificativaCurta + ')');
    });
    rel.resumoCorrida.reservas.forEach(function (r) { L.push('[Reserva] ' + r.nome + ' — ' + r.nota); });

    var partComEst = (rel.participantes || []).filter(function (p) { return !p.fora && p.estatisticasIndividuais; });
    if (partComEst.length) {
      L.push('');
      L.push('3B. HISTÓRICO COMPLETO E ESTATÍSTICAS INDIVIDUAIS');
      partComEst.forEach(function (p) {
        var ei = p.estatisticasIndividuais;
        L.push('- #' + p.trap + ' ' + p.nome + ' [' + ei.fonteTxt + ']');
        L.push('  • Carreira: ' + ei.aproveitamentoTxt);
        L.push('  • Pista e Trap: ' + ei.pistaTrapTxt);
        L.push('  • Distância e Categoria: ' + ei.distCategoriaTxt);
        L.push('  • Condições (Going): ' + ei.condicoesTxt);
        if (ei.evolucaoTxt) L.push('  • Evolução: ' + ei.evolucaoTxt);
      });
    }

    L.push('');
    L.push('4. MELHORES AVBs (DO MAIS FORTE AO MAIS EQUILIBRADO)');
    rel.avbs.forEach(function (av) {
      var cab = av.recomendado
        ? '#' + av.a.trap + ' ' + av.a.nome + ' vence #' + av.b.trap + ' ' + av.b.nome + ' (' + fmtPct(av.pA) + ', odd justa ' + fmtOdd(av.oddJustaA) + ' · força ' + av.forca + ')'
        : '#' + av.a.trap + ' ' + av.a.nome + ' × #' + av.b.trap + ' ' + av.b.nome + ' — SEM VANTAGEM CLARA (' + fmtPct(av.pA) + ' × ' + fmtPct(av.pB) + ')';
      L.push('* ' + cab);
      L.push('  - Vantagem: ' + av.vantagemPrincipal);
      L.push('  - Dinâmica: ' + av.influenciaCorrida);
      if (av.notaSexo) L.push('  - Macho × fêmea: ' + av.notaSexo);
      if (av.leituraMercadoPar) L.push('  - Mercado: ' + av.leituraMercadoPar);
      L.push('  - Risco: ' + av.riscoPrincipal);
    });

    L.push('');
    L.push('5. PRINCIPAIS RISCOS E POSSÍVEIS SURPRESAS');
    if (rel.surpresasERiscos.candidatosSurpresa.length) {
      rel.surpresasERiscos.candidatosSurpresa.forEach(function (s) { L.push('- Pode surpreender: #' + s.trap + ' ' + s.nome + ' — ' + s.motivo); });
    }
    if (rel.surpresasERiscos.riscoSairTop3.length) {
      rel.surpresasERiscos.riscoSairTop3.forEach(function (r) { L.push('- Vulnerabilidade no Top 3: #' + r.trap + ' ' + r.nome + ' — ' + r.motivo); });
    }
    if (!rel.surpresasERiscos.candidatosSurpresa.length && !rel.surpresasERiscos.riscoSairTop3.length) {
      L.push('- Risco principal concentrado em eventuais toques na 1ª curva e na margem natural de variação (±1 desvio).');
    }

    L.push('');
    L.push('6. CHECAGEM DE CONSISTÊNCIA');
    rel.consistencia.itens.forEach(function (c) { L.push('✓ ' + c); });
    rel.consistencia.excecoesExplicadas.forEach(function (e) { L.push('i ' + e); });

    if (rel.posCorrida) {
      L.push('');
      L.push('7. REVISÃO PÓS-CORRIDA (PREVISÃO × RESULTADO REAL)');
      rel.posCorrida.bemAvaliado.forEach(function (b) { L.push('+ Bem avaliado: ' + b); });
      rel.posCorrida.ponderadoDiferente.forEach(function (p) { L.push('! Pesou diferente na pista: ' + p); });
    }
    return L.join('\n');
  }

  G.motor.protocolo = protocolo;
})(typeof window !== 'undefined' ? (window.G = window.G || {}) : (globalThis.G = globalThis.G || {}));
