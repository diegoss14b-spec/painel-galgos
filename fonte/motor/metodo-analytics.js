/* MÉTODO DE ANÁLISE DE CORRIDAS DE GALGOS — GREYHOUNDS ANALYTICS (`G.motor.metodoAnalytics`).
   Implementa integralmente as 12 seções do método para Reino Unido (GB), Irlanda (IRE) e Austrália (AUS):
   - Prioridade dos 6 critérios (1. Dinâmica, 2. Categoria, 3. Tempos/velocidade, 4. Trap/adaptação, 5. Split/Recuperador/Mantenedor, 6. Condição/interferências)
   - Classificação rigorosa de perfil: SPLIT | RECUPERADOR | MANTENEDOR | PERDEDOR DE POSIÇÃO (ou Sem evidência)
   - Análise das 4 curvas, interferência de terceiros fora do AVB, traps (AUS 1-3/4-5/6-8 e UK/IE 1-6), gênero e sprints
   - Formato obrigatório A -> G (Identificação, Tabela de Participantes, Dinâmica Provável, Classificação Prevista,
     Melhores AVBs com seleção V1/V2, Top 3 e Conclusão com indicação explícita de quando evitar a corrida).
   Sem DOM e sem rede. */
(function (G) {
  'use strict';
  var u = G.util;
  G.motor = G.motor || {};

  function fmtT(x) { return typeof x === 'number' && isFinite(x) && x > 0 ? x.toFixed(2) + 's' : '–'; }
  function fmtPct(p) { return typeof p === 'number' && isFinite(p) ? Math.round(p * 100) + '%' : '–'; }
  function fmtOdd(o) { return typeof o === 'number' && isFinite(o) && o > 1 ? (o >= 100 ? '100+' : o.toFixed(2)) : '–'; }

  function extrairCurvas(curvasTxt) {
    if (!curvasTxt || typeof curvasTxt !== 'string') return [];
    var m = curvasTxt.match(/[1-8]/g);
    return m ? m.map(Number) : [];
  }

  function regiaoAus(trap) {
    if (trap >= 1 && trap <= 3) return 'Interno (1–3)';
    if (trap >= 4 && trap <= 5) return 'Intermediário (4–5)';
    if (trap >= 6 && trap <= 8) return 'Externo (6–8)';
    return 'Box ' + trap;
  }

  /** Classifica o perfil de corrida conforme a Seção 3 do Método Greyhounds Analytics.
      Exige evidência histórica mínima (>= 2 corridas com curvas/parciais ou >= 3 com remarks/splits claros). */
  function classificarPerfilAnalytics(caoAn, partProt, runsAnt, rankSplit, totalComSplit) {
    var oficiais = (runsAnt || []).filter(function (r) {
      return r && !r.trial && (r.estado === 'correu' || r.estado === 'semtempo');
    }).slice(0, 8);

    var ini = [], ganhoCurvas = [], ganhoFinal = [], ganhoTotal = [];
    var qAw = 0, sAw = 0, rnOn = 0, fd = 0;

    oficiais.forEach(function (r) {
      var cs = extrairCurvas(r.curvas);
      var pos = typeof r.pos === 'number' && r.pos >= 1 && r.pos <= 8 ? r.pos : null;
      if (cs.length >= 1 && pos !== null) {
        var c1 = cs[0];
        var cUlt = cs[cs.length - 1];
        ini.push(c1);
        ganhoCurvas.push(c1 - cUlt);
        ganhoFinal.push(cUlt - pos);
        ganhoTotal.push(c1 - pos);
      } else if (typeof r.posSplit === 'number' && r.posSplit >= 1 && pos !== null) {
        ini.push(r.posSplit);
        ganhoTotal.push(r.posSplit - pos);
      }
      if (G.motor.remarks && r.obs) {
        var lr = G.motor.remarks.ler(r.obs);
        if (lr.largada === 'rapida') qAw++;
        else if (lr.largada === 'lenta' || lr.largada === 'muito_lenta') sAw++;
        lr.tokens.forEach(function (tk) {
          if (tk.categoria === 'final' && tk.efeito === 'positivo') rnOn++;
          if (tk.categoria === 'final' && tk.efeito === 'negativo') fd++;
        });
      }
    });

    var percProt = partProt && partProt.percurso ? partProt.percurso : null;
    if (percProt && percProt.perfilRitmo === 'recuperador') {
      return { codigo: 'RECUPERADOR', rotulo: 'RECUPERADOR', evidencia: true };
    }

    var nEvid = ganhoTotal.length;
    if (nEvid >= 2) {
      var mIni = u.media(ini);
      var mTot = u.media(ganhoTotal);
      var mCurv = ganhoCurvas.length >= 2 ? u.media(ganhoCurvas) : 0;
      var mReta = ganhoFinal.length >= 2 ? u.media(ganhoFinal) : 0;

      // PERDEDOR DE POSIÇÃO: costuma largar bem, mas perde rendimento/posições ao longo da corrida
      if (mIni <= 2.65 && (mTot <= -0.75 || mReta <= -0.6 || fd >= 2 || (caoAn && caoAn.fumante))) {
        return { codigo: 'PERDEDOR_POSICAO', rotulo: 'PERDEDOR DE POSIÇÃO', evidencia: true };
      }
      // RECUPERADOR: ganha posições durante a corrida, especialmente nas curvas
      if ((mIni >= 2.8 && mTot >= 0.85 && (mCurv >= 0.5 || rnOn >= 1)) || (mTot >= 1.15)) {
        return { codigo: 'RECUPERADOR', rotulo: 'RECUPERADOR', evidencia: true };
      }
      // SPLIT: larga rapidamente e busca assumir as primeiras posições
      if (mIni <= 2.25 || (rankSplit === 1 && mIni <= 2.7 && qAw >= 1)) {
        return { codigo: 'SPLIT', rotulo: 'SPLIT', evidencia: true };
      }
      // Perde posições mesmo largando do meio
      if (mTot <= -1.0 || (caoAn && caoAn.fumante)) {
        return { codigo: 'PERDEDOR_POSICAO', rotulo: 'PERDEDOR DE POSIÇÃO', evidencia: true };
      }
      // MANTENEDOR: conserva sua posição durante o percurso
      return { codigo: 'MANTENEDOR', rotulo: 'MANTENEDOR', evidencia: true };
    }

    // Fallback apenas quando houver forte evidência de split/remarks (>= 3 corridas) sem curvas gravadas
    if (oficiais.length >= 3 && totalComSplit >= 3 && rankSplit === 1 && qAw >= 2) {
      return { codigo: 'SPLIT', rotulo: 'SPLIT', evidencia: true };
    }
    if (oficiais.length >= 3 && rnOn >= 2 && sAw >= 1) {
      return { codigo: 'RECUPERADOR', rotulo: 'RECUPERADOR', evidencia: true };
    }

    return { codigo: 'SEM_EVIDENCIA', rotulo: 'Sem evidência suficiente', evidencia: false };
  }

  function resumirCategoria(corrida, caoAn, partProt) {
    var grHoje = corrida.grade || '–';
    var pais = corrida.pais || 'GB';
    var patHoje = G.motor.grades && G.motor.grades.patamar ? G.motor.grades.patamar(grHoje, pais) : null;
    var rotBase = grHoje;
    if (pais === 'AUS' && patHoje) {
      if (patHoje.ehMaiden) rotBase = grHoje + ' [Maiden s/ vitórias]';
      else if (patHoje.ehFfa) rotBase = grHoje + ' [FFA Elite]';
    }
    var mov = caoAn ? caoAn.movimentoGrade : (partProt && partProt.categoria && partProt.categoria.movimento);
    var ant = caoAn ? caoAn.gradeAnterior : (partProt && partProt.categoria && partProt.categoria.anterior);
    var patAnt = ant && G.motor.grades && G.motor.grades.patamar ? G.motor.grades.patamar(ant, pais) : null;
    var antRot = ant && pais === 'AUS' && patAnt && patAnt.ehMaiden ? (ant + ' Maiden') : ant;
    if (mov === 'desce' && ant) return rotBase + ' (↓ desce de ' + antRot + ')';
    if (mov === 'sobe' && ant) return rotBase + ' (↑ sobe de ' + antRot + ')';
    if (ant && ant === grHoje) return rotBase + ' (mantém)';
    return rotBase;
  }

  function resumirAdaptacaoTrap(corrida, caoAn, partProt) {
    var ehAus = corrida.pais === 'AUS';
    if (ehAus && partProt && partProt.traps) {
      var ad = partProt.traps.adaptacao;
      var reg = regiaoAus(caoAn.trap);
      return reg + ' · ' + (ad === 'favoravel' ? 'Adaptado (' + partProt.traps.rotuloPreferencia + ')'
        : ad === 'desfavoravel' ? 'Desfavorável (prefere ' + partProt.traps.rotuloPreferencia + ')'
        : 'Neutro');
    }
    var tv = partProt && partProt.trapVizinhos ? partProt.trapVizinhos : null;
    var nt = tv && tv.noTrap && tv.noTrap.c > 0 ? (tv.noTrap.v + '/' + tv.noTrap.c + ' vit.') : 'sem hist. no trap';
    var coer = caoAn && caoAn.trapCoerente === true ? 'combina com traçado'
      : (caoAn && caoAn.trapCoerente === false ? 'contra o estilo' : (tv && tv.direcao && tv.direcao !== 'indefinido' ? tv.direcao : 'neutro'));
    return 'T' + caoAn.trap + ' (' + nt + ' · ' + coer + ')';
  }

  function resumirPontosFortesFracos(corrida, caoAn, partProt, perfil, rankSplit) {
    var fortes = [], fracos = [];
    if (caoAn.movimentoGrade === 'desce' && caoAn.gradeAnterior) {
      fortes.push('desce de ' + caoAn.gradeAnterior + '→' + corrida.grade + ' (enfrenta adversários de nível inferior)');
    } else if (partProt && partProt.categoria && partProt.categoria.correuSuperior && partProt.categoria.correuSuperior.n >= 2 &&
               (partProt.categoria.correuSuperior.posMedia === null || partProt.categoria.correuSuperior.posMedia <= 3.6)) {
      fortes.push('experiência competitiva em categoria superior (' + partProt.categoria.correuSuperior.n + 'x)');
    }
    if (rankSplit === 1 && caoAn.splitMed) {
      fortes.push('melhor split (' + fmtT(caoAn.splitMed) + ')');
    }
    if (perfil.codigo === 'RECUPERADOR') {
      fortes.push('avança posições nas curvas');
    } else if (perfil.codigo === 'SPLIT' && perfil.evidencia) {
      fortes.push('velocidade inicial para buscar a ponta');
    } else if (perfil.codigo === 'MANTENEDOR') {
      fortes.push('sustenta posição no percurso');
    }
    if (partProt && partProt.trapVizinhos && partProt.trapVizinhos.favorecimentos && partProt.trapVizinhos.favorecimentos.length) {
      fortes.push('espaço favorável na largada');
    }
    if (caoAn.tendencia !== null && caoAn.tendencia <= -0.06) {
      fortes.push('tempos recentes em evolução');
    }
    if (caoAn.forteFim) {
      fortes.push('finalização forte na reta');
    }

    if (perfil.codigo === 'PERDEDOR_POSICAO') {
      fracos.push('cede posições após largar bem');
    }
    if (partProt && partProt.trapVizinhos && partProt.trapVizinhos.conflitos && partProt.trapVizinhos.conflitos.length) {
      fracos.push('risco de cruzamento/tráfego com vizinho');
    }
    if (caoAn.trapCoerente === false || (partProt && partProt.traps && partProt.traps.adaptacao === 'desfavoravel')) {
      fracos.push('trap fora da zona ideal');
    }
    if ((caoAn.nComp || 0) < 2) {
      fracos.push('poucas corridas nesta distância (' + (caoAn.nComp || 0) + ')');
    }
    if (caoAn.tendencia !== null && caoAn.tendencia >= 0.07) {
      fracos.push('queda recente de rendimento');
    }
    if (caoAn.movimentoGrade === 'sobe' && caoAn.gradeAnterior) {
      fracos.push('sobe de ' + caoAn.gradeAnterior + '→' + corrida.grade + ' (enfrenta adversários de nível superior)');
    }
    if (partProt && partProt.remarks && partProt.remarks.comProblema >= 3) {
      fracos.push('trânsito frequente (' + partProt.remarks.comProblema + '/' + partProt.remarks.de + ')');
    }

    var txtF = fortes.length ? ('+ ' + fortes.slice(0, 2).join(', ')) : '+ regularidade dentro da média';
    var txtW = fracos.length ? ('− ' + fracos.slice(0, 2).join(', ')) : '− sem vulnerabilidade grave evidente';
    return { fortes: fortes, fracos: fracos, resumo: txtF + ' | ' + txtW };
  }

  /** Executa o Método Greyhounds Analytics (Seções 1–12 e Formato A–G) sobre uma corrida analisada. */
  function metodoAnalytics(corrida, analise, prot, acesso, opcoes) {
    if (!corrida || !analise || !analise.ok || !prot || !prot.ok) return null;
    acesso = acesso || {};
    opcoes = opcoes || {};

    var dist = Number(corrida.distancia) || 0;
    var infoDist = G.motor.distancia ? G.motor.distancia(dist, corrida.pais) : { classe: 'padrão', rotulo: '' };
    var ehSprint = infoDist.classe === 'sprint';
    var ehAus = corrida.pais === 'AUS';
    var rotTrap = ehAus ? 'Box' : 'Trap';

    var caoAnPorTrap = Object.create(null);
    (analise.caes || []).forEach(function (d) { if (d && !d.fora) caoAnPorTrap[d.trap] = d; });
    var partProtPorTrap = Object.create(null);
    (prot.participantes || []).forEach(function (p) { if (p && !p.fora) partProtPorTrap[p.trap] = p; });

    var ativosAn = (analise.caes || []).filter(function (d) { return d && !d.fora; }).sort(function (a, b) { return a.trap - b.trap; });
    var comSplit = ativosAn.filter(function (d) { return typeof d.splitMed === 'number' && d.splitMed > 0; })
      .slice().sort(function (a, b) { return a.splitMed - b.splitMed; });
    var rankSplit = Object.create(null);
    comSplit.forEach(function (d, idx) { rankSplit[d.trap] = idx + 1; });

    // A. Identificação da corrida + Regra Obrigatória de Identificação Regional de Categoria
    var regraCat = G.motor.grades && G.motor.grades.regraRegional
      ? G.motor.grades.regraRegional(corrida.pais || 'GB', corrida.grade, corrida.pista)
      : { resumo: (ehAus ? 'Austrália (AU): FFA > G1 > G2–G4 > G5 > G6–G7 > Maiden' : 'UK/IE: menor número = categoria superior'), patamar: { rotulo: corrida.grade || '–' } };

    var identificacao = {
      pista: corrida.pista || 'Pista',
      pais: corrida.pais || 'GB',
      numero: corrida.numero || null,
      hora: corrida.hora || null,
      distancia: dist,
      rotuloDistancia: infoDist.rotulo || infoDist.classe || '',
      ehSprint: ehSprint,
      categoria: corrida.grade || '–',
      patamarCategoria: regraCat.patamar ? regraCat.patamar.rotulo : (corrida.grade || '–'),
      regraCategoria: regraCat.resumo,
      participantesAtivos: ativosAn.length
    };

    // B. Análise dos participantes (Tabela oficial + nível competitivo por categoria)
    var perfilPorTrap = Object.create(null);
    var tabelaParticipantes = ativosAn.map(function (d) {
      var pp = partProtPorTrap[d.trap] || null;
      var runsAnt = d.dogId && typeof acesso.runsDe === 'function'
        ? acesso.runsDe(d.dogId).filter(function (r) { return !corrida.inicio || (r.inicio || 0) < corrida.inicio; })
        : [];
      var perfil = classificarPerfilAnalytics(d, pp, runsAnt, rankSplit[d.trap] || null, comSplit.length);
      perfilPorTrap[d.trap] = perfil;
      var pf = resumirPontosFortesFracos(corrida, d, pp, perfil, rankSplit[d.trap] || null);
      var melhorTempo = d.melhor || (pp && pp.tempos && pp.tempos.melhor) || null;
      var splitVal = d.splitMed || (pp && pp.largada && pp.largada.splitMed) || null;
      var catProt = pp && pp.categoria ? pp.categoria : {};
      var nSup = catProt.correuSuperior ? (catProt.correuSuperior.n || 0) : 0;
      var nInf = catProt.correuInferior ? (catProt.correuInferior.n || 0) : 0;
      var difDeg = (G.motor.grades && G.motor.grades.diferencaDegraus && d.gradeAnterior && corrida.grade)
        ? G.motor.grades.diferencaDegraus(d.gradeAnterior, corrida.grade, corrida.pais, corrida.pais)
        : 0;
      var indiceCat = (typeof difDeg === 'number' ? difDeg : 0) + 0.35 * nSup - 0.30 * nInf;

      return {
        trap: d.trap,
        dogId: d.dogId,
        nome: d.nome || (rotTrap + ' ' + d.trap),
        sexo: d.sexo || (pp && pp.sexo) || null,
        categoria: resumirCategoria(corrida, d, pp),
        gradeAnterior: d.gradeAnterior || null,
        desceCategoria: d.movimentoGrade === 'desce',
        sobeCategoria: d.movimentoGrade === 'sobe',
        enfrentaNivelInferior: d.movimentoGrade === 'desce',
        enfrentaNivelSuperior: d.movimentoGrade === 'sobe',
        correuSuperiorN: nSup,
        correuInferiorN: nInf,
        indiceNivelCategoria: Math.round(indiceCat * 100) / 100,
        melhorTempo: melhorTempo,
        melhorTempoFmt: fmtT(melhorTempo),
        tempoProjetado: pp && typeof pp.muTecnico === 'number' ? pp.muTecnico : d.mu,
        split: splitVal,
        splitFmt: fmtT(splitVal),
        rankSplit: rankSplit[d.trap] || null,
        perfilCodigo: perfil.codigo,
        perfil: perfil.rotulo,
        adaptacaoTrap: resumirAdaptacaoTrap(corrida, d, pp),
        pontosFortes: pf.fortes,
        pontosFracos: pf.fracos,
        pontosResumo: pf.resumo
      };
    });

    // C. Dinâmica provável (5 respostas obrigatórias + análise de gênero/sprint da Seção 6)
    var lideresProt = (prot.dinamica && prot.dinamica.lideresProvaveis) || [];
    var splitsLista = tabelaParticipantes.filter(function (x) { return x.perfilCodigo === 'SPLIT'; });
    var recLista = tabelaParticipantes.filter(function (x) { return x.perfilCodigo === 'RECUPERADOR'; });
    var perdLista = tabelaParticipantes.filter(function (x) { return x.perfilCodigo === 'PERDEDOR_POSICAO'; });
    var mantLista = tabelaParticipantes.filter(function (x) { return x.perfilCodigo === 'MANTENEDOR'; });

    var quemLargaMelhor = comSplit.length > 0
      ? comSplit.slice(0, 2).map(function (d) { return '#' + d.trap + ' ' + d.nome + ' (' + fmtT(d.splitMed) + ')'; }).join(' e ')
      : (lideresProt.length > 0
          ? lideresProt.map(function (l) { return '#' + l.trap + ' ' + l.nome; }).join(' e ') + ' (pela posição habitual na 1ª curva)'
          : 'Sem splits cronometrados suficientes; largada aberta.');

    var quemAssumeLideranca = splitsLista.length > 0
      ? splitsLista.slice(0, 2).map(function (x) { return '#' + x.trap + ' ' + x.nome; }).join(' e ') +
        (splitsLista.length >= 2 ? ' devem disputar diretamente a ponta até a 1ª curva.' : ' tem caminho favorável para assumir a ponta cedo.')
      : (lideresProt[0] ? '#' + lideresProt[0].trap + ' ' + lideresProt[0].nome + ' projeta tomar a frente na abordagem da 1ª curva.' : 'Liderança indefinida pela ausência de ponteiro claro.');

    var quemRecupera = recLista.length > 0
      ? recLista.map(function (x) { return '#' + x.trap + ' ' + x.nome; }).join(', ') + ' — ganha posições nas curvas e se beneficia se houver briga na frente.'
      : 'Nenhum participante apresenta padrão comprovado de recuperador curva a curva no histórico recente.';

    var quemPerde = perdLista.length > 0
      ? perdLista.map(function (x) { return '#' + x.trap + ' ' + x.nome; }).join(', ') + ' — histórico de perda de rendimento/posições no terço final.'
      : 'Nenhum participante com padrão recorrente severo de perda de posições após largar na frente.';

    var conflitosTxt = (prot.dinamica && Array.isArray(prot.dinamica.conflitos) && prot.dinamica.conflitos.length)
      ? prot.dinamica.conflitos.map(function (c) { return c.texto; })
      : ['Sem cruzamento severo direto detectado entre traps vizinhos; atenção normal ao funil da 1ª curva.'];

    // Seção 6: Gênero e corridas curtas (sprints)
    var notaGeneroSprint = null;
    var machos = tabelaParticipantes.filter(function (x) { return x.sexo === 'D' && x.split !== null; });
    var femeas = tabelaParticipantes.filter(function (x) { return x.sexo === 'B' && x.split !== null; });
    if (ehSprint) {
      if (machos.length && femeas.length) {
        var melhorM = machos.slice().sort(function (a, b) { return a.split - b.split; })[0];
        var melhorF = femeas.slice().sort(function (a, b) { return a.split - b.split; })[0];
        notaGeneroSprint = 'Corrida curta (' + dist + ' m — largada crítica): comparando splits reais entre machos e fêmeas, ' +
          (melhorM.split < melhorF.split - 0.03
            ? 'o macho #' + melhorM.trap + ' ' + melhorM.nome + ' confirma vantagem real de saída (' + melhorM.splitFmt + ' vs ' + melhorF.splitFmt + ' de #' + melhorF.trap + ' ' + melhorF.nome + ').'
            : 'a fêmea #' + melhorF.trap + ' ' + melhorF.nome + ' iguala ou supera os machos no split real (' + melhorF.splitFmt + ' vs ' + melhorM.splitFmt + '), sem favorecimento automático por gênero.');
      } else {
        notaGeneroSprint = 'Corrida curta (' + dist + ' m): velocidade de largada tem peso decisivo; qualquer atraso no box compromete a recuperação.';
      }
    }

    // Comparação de nível competitivo por categoria entre participantes
    var descemLista = tabelaParticipantes.filter(function (x) { return x.enfrentaNivelInferior; });
    var sobemLista = tabelaParticipantes.filter(function (x) { return x.enfrentaNivelSuperior; });
    var comBagagemSup = tabelaParticipantes.filter(function (x) { return !x.enfrentaNivelInferior && x.correuSuperiorN >= 2; });
    var partesCat = [];
    if (descemLista.length) {
      partesCat.push('Enfrentam adversários de nível inferior (queda de categoria): ' +
        descemLista.map(function (x) { return '#' + x.trap + ' ' + x.nome + ' (' + x.gradeAnterior + '→' + corrida.grade + ')'; }).join(', ') + '.');
    }
    if (sobemLista.length) {
      partesCat.push('Enfrentam adversários de nível superior (subida de categoria): ' +
        sobemLista.map(function (x) { return '#' + x.trap + ' ' + x.nome + ' (' + x.gradeAnterior + '→' + corrida.grade + ')'; }).join(', ') + '.');
    }
    if (comBagagemSup.length) {
      partesCat.push('Bagagem recente em nível superior: ' +
        comBagagemSup.map(function (x) { return '#' + x.trap + ' ' + x.nome + ' (' + x.correuSuperiorN + 'x acima)'; }).join(', ') + '.');
    }
    var resumoCategoria = partesCat.length
      ? partesCat.join(' ')
      : 'Todos os participantes vêm do mesmo patamar competitivo (' + (corrida.grade || 'sem mudança de categoria') + ').';

    var dinamicaProvavel = {
      quemLargaMelhor: quemLargaMelhor,
      quemAssumeLideranca: quemAssumeLideranca,
      quemRecupera: quemRecupera,
      quemPerde: quemPerde,
      interferenciasCurvas: conflitosTxt,
      notaGeneroSprint: notaGeneroSprint,
      resumoCategoria: resumoCategoria
    };

    // D. Classificação prevista (formato exato Seção 9: "1º — Trap X — Nome do galgo")
    var tabPorTrap = Object.create(null);
    tabelaParticipantes.forEach(function (t) { tabPorTrap[t.trap] = t; });

    var classificacaoPrevista = (prot.ordemPrevista || []).map(function (o) {
      var tp = tabPorTrap[o.trap] || {};
      var motivos = [];
      if (tp.perfil && tp.perfilCodigo !== 'SEM_EVIDENCIA') motivos.push('perfil ' + tp.perfil);
      if (tp.desceCategoria) motivos.push('desce de ' + tp.gradeAnterior + '→' + corrida.grade + ' (nível inferior hoje)');
      else if (tp.sobeCategoria) motivos.push('sobe de ' + tp.gradeAnterior + '→' + corrida.grade + ' (nível superior hoje)');
      else if (tp.correuSuperiorN >= 2) motivos.push(tp.correuSuperiorN + 'x recentes em nível superior');
      if (o.justificativaCurta) motivos.push(o.justificativaCurta);
      return {
        posicao: o.posPrevista,
        trap: o.trap,
        dogId: o.dogId,
        nome: o.nome,
        linhaFormatada: o.posPrevista + 'º — ' + rotTrap + ' ' + o.trap + ' — ' + o.nome,
        tempoProjetado: o.muTecnico,
        pVencer: o.pVencer,
        pTop3: o.pTop3,
        motivoResumo: motivos.join(' · ')
      };
    });

    // E. Melhores AVBs (com V1 / V2 explícito na ordem dos traps da linha!)
    var corredorCardPorTrap = Object.create(null);
    (corrida.corredores || []).forEach(function (cr) { if (cr && cr.trap) corredorCardPorTrap[cr.trap] = cr; });

    var avbsAnalytics = (prot.avbs || []).map(function (av) {
      // V1 = participante do menor trap; V2 = participante do maior trap (padrão universal de casas AvB)
      var aEhMenorTrap = av.a.trap < av.b.trap;
      var v1 = aEhMenorTrap ? av.a : av.b;
      var v2 = aEhMenorTrap ? av.b : av.a;
      var selecao = !av.recomendado ? 'EVITAR' : (aEhMenorTrap ? 'V1' : 'V2');

      var crFav = corredorCardPorTrap[av.a.trap] || {};
      var crAdv = corredorCardPorTrap[av.b.trap] || {};
      var oddDisp = null, oddFonte = null;
      if (opcoes.parSelecionado &&
          ((opcoes.parSelecionado.a === v1.trap && opcoes.parSelecionado.b === v2.trap) ||
           (opcoes.parSelecionado.a === v2.trap && opcoes.parSelecionado.b === v1.trap))) {
        var oddDig = av.a.trap === opcoes.parSelecionado.a ? u.num(opcoes.parSelecionado.oddA) : u.num(opcoes.parSelecionado.oddB);
        if (oddDig && oddDig > 1) { oddDisp = oddDig; oddFonte = 'informada no duelo'; }
      }
      var oddMercRef = crFav.bfBack && crFav.bfBack > 1.05
        ? 'Betfair venc. ' + crFav.bfBack.toFixed(2) + (crAdv.bfBack ? ' × ' + crAdv.bfBack.toFixed(2) : '')
        : (crFav.spPrev ? 'SP venc. ' + crFav.spPrev + (crAdv.spPrev ? ' × ' + crAdv.spPrev : '') : null);

      var grauConf = !av.recomendado ? 'Baixa (sem vantagem)' : av.forca === 'forte' ? 'Alta' : 'Moderada';
      var tpFav = tabPorTrap[av.a.trap] || {};
      var tpAdv = tabPorTrap[av.b.trap] || {};

      var justPartes = [];
      if (tpFav.perfilCodigo && tpFav.perfilCodigo !== 'SEM_EVIDENCIA') {
        justPartes.push('#' + av.a.trap + ' ' + av.a.nome + ' (' + tpFav.perfil + (tpAdv.perfilCodigo && tpAdv.perfilCodigo !== 'SEM_EVIDENCIA' ? ' vs ' + tpAdv.perfil + ' de #' + av.b.trap : '') + ')');
      }
      if (tpFav.desceCategoria && !tpAdv.desceCategoria) {
        justPartes.push('Vantagem de categoria: #' + av.a.trap + ' cai de ' + tpFav.gradeAnterior + '→' + corrida.grade + ' enfrentando nível inferior' +
          (tpAdv.sobeCategoria ? ', enquanto #' + av.b.trap + ' sobe de ' + tpAdv.gradeAnterior + '→' + corrida.grade : ''));
      } else if (!tpFav.sobeCategoria && tpAdv.sobeCategoria) {
        justPartes.push('Vantagem de categoria: #' + av.b.trap + ' sobe de ' + tpAdv.gradeAnterior + '→' + corrida.grade + ' enfrentando nível superior');
      } else if ((tpFav.indiceNivelCategoria - tpAdv.indiceNivelCategoria) >= 0.7) {
        justPartes.push('Maior bagagem competitiva recente em categorias superiores de #' + av.a.trap);
      }
      if (av.vantagemPrincipal) justPartes.push(av.vantagemPrincipal.replace(/\.$/, ''));
      if (av.influenciaCorrida) justPartes.push(av.influenciaCorrida.replace(/\.$/, ''));
      if (av.notaSexo) justPartes.push(av.notaSexo.replace(/\.$/, ''));

      return {
        v1: { trap: v1.trap, dogId: v1.dogId, nome: v1.nome },
        v2: { trap: v2.trap, dogId: v2.dogId, nome: v2.nome },
        favorito: { trap: av.a.trap, dogId: av.a.dogId, nome: av.a.nome },
        adversario: { trap: av.b.trap, dogId: av.b.dogId, nome: av.b.nome },
        recomendado: !!av.recomendado,
        selecao: selecao,
        selecaoRotulo: !av.recomendado
          ? 'Sem entrada (confronto equilibrado)'
          : (selecao + ' — #' + av.a.trap + ' ' + av.a.nome),
        oddDisponivel: oddDisp,
        oddFonte: oddFonte,
        oddMercadoRef: oddMercRef,
        oddJusta: av.oddJustaA,
        probabilidade: av.pA,
        probabilidadeFmt: fmtPct(av.pA),
        confianca: grauConf,
        forca: av.forca,
        justificativa: justPartes.join('. ') + '.',
        risco: av.riscoPrincipal
      };
    });

    // F. Top 3
    var top3Analytics = (prot.top3 || []).map(function (t) {
      var tp = tabPorTrap[t.trap] || {};
      return {
        pos: t.pos,
        trap: t.trap,
        dogId: t.dogId,
        nome: t.nome,
        perfil: tp.perfil || '–',
        pTop3: t.pTop3,
        pTop3Fmt: fmtPct(t.pTop3),
        pVencer: t.pVencer,
        motivos: t.favoraveis || [],
        risco: t.riscoPrincipal
      };
    });

    // G. Conclusão e filtro rigoroso de corrida a evitar (Seções 10 e 11.G)
    var confBase = (analise.confianca && analise.confianca.nivel) || 'media';
    var qtdPoucosDados = ativosAn.filter(function (d) { return (d.nComp || 0) < 2; }).length;
    var avbsRecomendados = avbsAnalytics.filter(function (a) { return a.recomendado && a.probabilidade >= 0.58; });
    var melhorAvb = avbsRecomendados[0] || null;

    var motivosEvitar = [];
    if (confBase === 'baixa') {
      motivosEvitar.push('confiança geral baixa nos dados comparáveis (' + ((analise.confianca && analise.confianca.motivos || []).join('; ') || 'alta incerteza') + ')');
    }
    if (ativosAn.length > 0 && qtdPoucosDados > Math.floor(ativosAn.length / 2)) {
      motivosEvitar.push(qtdPoucosDados + ' de ' + ativosAn.length + ' participantes têm menos de 2 corridas comparáveis nesta distância');
    }
    if (!melhorAvb) {
      motivosEvitar.push('nenhum confronto direto (AVB) atinge margem estatística segura (>= 58%)');
    }
    if (corrida.handicap) {
      motivosEvitar.push('corrida de handicap (largadas escalonadas elevam a variância de tráfego nas curvas)');
    }

    var evitarCorrida = motivosEvitar.length > 0 && (confBase === 'baixa' || !melhorAvb || corrida.handicap);
    var grauConfiancaGeral = evitarCorrida ? 'Baixa' : (confBase === 'alta' && melhorAvb && melhorAvb.forca === 'forte') ? 'Alta' : 'Moderada';

    // Melhor oportunidade de Top 3: combina pTop3, vantagem de categoria (desce = bônus, sobe = cautela) e baixa perda de posição
    var candidatosTop3 = top3Analytics.slice().sort(function (a, b) {
      var ta = tabPorTrap[a.trap] || {}, tb = tabPorTrap[b.trap] || {};
      var ajA = (ta.perfilCodigo === 'PERDEDOR_POSICAO' ? -0.08 : 0) + (ta.desceCategoria ? 0.03 : ta.sobeCategoria ? -0.025 : 0);
      var ajB = (tb.perfilCodigo === 'PERDEDOR_POSICAO' ? -0.08 : 0) + (tb.desceCategoria ? 0.03 : tb.sobeCategoria ? -0.025 : 0);
      return ((b.pTop3 || 0) + ajB) - ((a.pTop3 || 0) + ajA);
    });
    var melhorOpTop3 = candidatosTop3[0] || null;
    var primeiro = classificacaoPrevista[0] || null;

    var conclusao = {
      evitarCorrida: evitarCorrida,
      motivoEvitar: motivosEvitar.length ? motivosEvitar.join('; ') + '.' : null,
      grauConfianca: grauConfiancaGeral,
      melhorSelecao: evitarCorrida || !primeiro
        ? 'Sem entrada recomendada (evitar exposição nesta corrida)'
        : ('#' + primeiro.trap + ' ' + primeiro.nome + ' (vitória estimada ' + fmtPct(primeiro.pVencer) + ', proj. ' + fmtT(primeiro.tempoProjetado) + ')'),
      melhorAvb: melhorAvb
        ? ('#' + melhorAvb.v1.trap + ' ' + melhorAvb.v1.nome + ' × #' + melhorAvb.v2.trap + ' ' + melhorAvb.v2.nome +
           ' → ' + melhorAvb.selecao + ' (#' + melhorAvb.favorito.trap + ' ' + melhorAvb.favorito.nome +
           ', prob. ' + melhorAvb.probabilidadeFmt + ', odd justa ' + fmtOdd(melhorAvb.oddJusta) + ', confiança ' + melhorAvb.confianca.toLowerCase() + ')')
        : 'Nenhum AVB com vantagem clara suficiente nesta corrida.',
      melhorTop3: melhorOpTop3
        ? ('#' + melhorOpTop3.trap + ' ' + melhorOpTop3.nome + ' (Top 3 estimado em ' + melhorOpTop3.pTop3Fmt + ' · perfil ' + melhorOpTop3.perfil + ')')
        : 'Sem oportunidade segura de Top 3.',
      vereditoCorrida: evitarCorrida
        ? 'EVITAR A CORRIDA — ' + motivosEvitar.join('; ') + '.'
        : (grauConfiancaGeral === 'Alta'
            ? 'CORRIDA FAVORÁVEL — vantagem técnica clara alinhada à dinâmica de pista.'
            : 'OPERAR COM SELETIVIDADE — priorizar apenas o melhor AVB/Top 3 caso a odd oferecida supere a odd justa.')
    };

    var saida = {
      identificacao: identificacao,
      participantes: tabelaParticipantes,
      dinamica: dinamicaProvavel,
      classificacao: classificacaoPrevista,
      avbs: avbsAnalytics,
      top3: top3Analytics,
      conclusao: conclusao
    };
    saida.textoFormatado = formatarTextoAnalytics(saida, rotTrap);
    return saida;
  }

  function formatarTextoAnalytics(an, rotTrap) {
    var L = [];
    var id = an.identificacao;
    L.push('=== GREYHOUNDS ANALYTICS — ' + id.pista + (id.numero ? ' · Corrida ' + id.numero : '') + (id.hora ? ' (' + id.hora + ')' : '') + ' ===');
    L.push('');
    L.push('A. IDENTIFICAÇÃO DA CORRIDA');
    L.push('- Pista: ' + id.pista + ' (' + (id.pais === 'AUS' ? 'Austrália' : id.pais === 'IRE' ? 'Irlanda' : 'Reino Unido') + ')');
    L.push('- Número da corrida: ' + (id.numero ? 'Corrida ' + id.numero : '–'));
    L.push('- Distância: ' + (id.distancia ? id.distancia + ' m' + (id.rotuloDistancia ? ' (' + id.rotuloDistancia + ')' : '') : '–'));
    L.push('- Categoria: ' + id.categoria + (id.patamarCategoria && id.patamarCategoria !== id.categoria ? ' (' + id.patamarCategoria + ')' : ''));
    L.push('- Regra regional de categoria: ' + id.regraCategoria);
    L.push('- Quantidade de participantes: ' + id.participantesAtivos);

    L.push('');
    L.push('B. ANÁLISE DOS PARTICIPANTES');
    an.participantes.forEach(function (p) {
      L.push('* ' + rotTrap + ' ' + p.trap + ' — ' + p.nome + ' | Cat: ' + p.categoria + ' | Melhor: ' + p.melhorTempoFmt +
        ' | Split: ' + p.splitFmt + ' | Perfil: ' + p.perfil + ' | Trap: ' + p.adaptacaoTrap);
      L.push('  ' + p.pontosResumo);
    });

    L.push('');
    L.push('C. DINÂMICA PROVÁVEL');
    L.push('- Quem deve largar melhor: ' + an.dinamica.quemLargaMelhor);
    L.push('- Quem pode assumir a liderança: ' + an.dinamica.quemAssumeLideranca);
    L.push('- Quem pode recuperar posições: ' + an.dinamica.quemRecupera);
    L.push('- Quais galgos podem perder posições: ' + an.dinamica.quemPerde);
    L.push('- Interferências nas curvas: ' + an.dinamica.interferenciasCurvas.join(' '));
    L.push('- Nível competitivo & categoria: ' + an.dinamica.resumoCategoria);
    if (an.dinamica.notaGeneroSprint) L.push('- Gênero e sprint: ' + an.dinamica.notaGeneroSprint);

    L.push('');
    L.push('D. CLASSIFICAÇÃO PREVISTA');
    an.classificacao.forEach(function (c) {
      L.push(c.linhaFormatada + (c.motivoResumo ? '  [' + c.motivoResumo + ']' : ''));
    });

    L.push('');
    L.push('E. MELHORES AVBs');
    an.avbs.forEach(function (av) {
      var oddTxt = av.oddDisponivel ? fmtOdd(av.oddDisponivel) + ' (justa ' + fmtOdd(av.oddJusta) + ')'
        : ('justa ' + fmtOdd(av.oddJusta) + (av.oddMercadoRef ? ' · ref. ' + av.oddMercadoRef : ''));
      L.push('* #' + av.v1.trap + ' ' + av.v1.nome + ' (V1) × #' + av.v2.trap + ' ' + av.v2.nome + ' (V2)');
      L.push('  - Seleção: ' + av.selecaoRotulo + ' | Probabilidade: ' + av.probabilidadeFmt + ' | Odd: ' + oddTxt + ' | Confiança: ' + av.confianca);
      L.push('  - Justificativa: ' + av.justificativa);
      L.push('  - Risco: ' + av.risco);
    });

    L.push('');
    L.push('F. TOP 3');
    an.top3.forEach(function (t) {
      L.push(t.pos + 'º — ' + rotTrap + ' ' + t.trap + ' — ' + t.nome + ' (Top 3: ' + t.pTop3Fmt + ' · Perfil: ' + t.perfil + ')');
      t.motivos.forEach(function (m) { L.push('   + ' + m); });
      L.push('   ! Risco: ' + t.risco);
    });

    L.push('');
    L.push('G. CONCLUSÃO');
    L.push('- Melhor seleção da corrida: ' + an.conclusao.melhorSelecao);
    L.push('- Melhor AVB: ' + an.conclusao.melhorAvb);
    L.push('- Melhor oportunidade de Top 3: ' + an.conclusao.melhorTop3);
    L.push('- Grau de confiança: ' + an.conclusao.grauConfianca);
    L.push('- Recomendação: ' + an.conclusao.vereditoCorrida);

    return L.join('\n');
  }

  G.motor.metodoAnalytics = metodoAnalytics;
})(typeof window !== 'undefined' ? (window.G = window.G || {}) : (globalThis.G = globalThis.G || {}));
