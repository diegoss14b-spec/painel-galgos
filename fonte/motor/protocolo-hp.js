/* ANÁLISE TÉCNICA DE CORRIDAS HP (HANDICAP) — REINO UNIDO (GB) E IRLANDA (IRE) (`G.motor.protocoloHp`).
   Implementa integralmente o protocolo especializado para corridas Handicap (HP) de UK e Irlanda (nunca Austrália):
   1. Dinâmica da corrida — prioridade máxima (Largador, Recuperador REC, Mantenedor, Perdedor de posições,
      Corredor de dentro, Corredor de fora, Inconstante e interação/bloqueios entre perfis)
   2. Categoria real inferida do histórico graduado (A1..A11, B1..B8, D1..D5, S1..S7, OR/IV/KS) + potencial de compensação
   3. Distância nominal, marca de largada (Scr vs R<m>m), distância efetiva percorrida e proibição de comparar tempos brutos sem contexto
   4. Capacidade real de recuperação e ultrapassagem (déficit em metros, ritmo, vulnerabilidade do ponteiro, tráfego e espaço físico)
   5. Interferências e congestionamentos (saída, 1ª curva, curvas intermediárias e reta final)
   6. Comparação individual dos participantes (sem inventar dados ausentes)
   7. Simulação cronológica da corrida (com cenário alternativo de interferência)
   8. Classificação prevista do 1º ao último com justificativa integrada
   9. Melhores AVBs (Head-to-Head) com grau de confiança Alto / Médio / Baixo (incluindo vitórias por vantagem de largada)
   10. Top 3 — Seleções finais (sem forçar 3 nomes quando os dados não sustentarem)
   11. Formato obrigatório em 10 seções ordenadas (estrutura JSON + `textoFormatado` copiável em 1 clique).
   Sem DOM e sem rede. */
(function (G) {
  'use strict';
  var u = G.util;
  G.motor = G.motor || {};

  function arred2(x) { return Math.round(x * 100) / 100; }
  function fmtT(x) { return typeof x === 'number' && isFinite(x) && x > 0 ? x.toFixed(2) + 's' : '–'; }
  function fmtPct(p) { return typeof p === 'number' && isFinite(p) ? Math.round(p * 100) + '%' : '–'; }
  function fmtOdd(o) { return typeof o === 'number' && isFinite(o) && o > 1 ? (o >= 100 ? '100+' : o.toFixed(2)) : '–'; }

  /** Identifica se uma corrida pertence ao escopo HP (Handicap) de Reino Unido ou Irlanda (nunca Austrália). */
  function ehCorridaHp(corrida) {
    if (!corrida || typeof corrida !== 'object') return false;
    var pais = typeof corrida.pais === 'string' ? corrida.pais.trim().toUpperCase() : '';
    if (pais === 'AUS' || pais === 'AU' || /^au:/i.test(String(corrida.pistaId || '')) || /^au:/i.test(String(corrida.id || ''))) {
      return false;
    }
    if (corrida.handicap === true) return true;
    if (/^HP\b/i.test(String(corrida.grade || '').trim())) return true;
    if (Array.isArray(corrida.corredores)) {
      for (var i = 0; i < corrida.corredores.length; i++) {
        var cr = corrida.corredores[i];
        if (cr && !cr.vago && !cr.naoCorre && typeof cr.handicapM === 'number' && isFinite(cr.handicapM) && cr.handicapM > 0) {
          return true;
        }
      }
    }
    return false;
  }

  function extrairCurvas(curvasTxt) {
    if (!curvasTxt || typeof curvasTxt !== 'string') return [];
    var m = curvasTxt.match(/[1-8]/g);
    return m ? m.map(Number) : [];
  }

  function lerMarcaObsHp(obs) {
    if (typeof obs !== 'string' || !obs) return null;
    var m = /^\(\s*(?:R(\d+(?:\.\d+)?)|Scr)\s*\)/i.exec(obs.trim());
    if (!m) return null;
    return m[1] !== undefined ? Number(m[1]) : 0;
  }

  function formatarMarcaCurta(m) {
    if (typeof m !== 'number' || !isFinite(m) || m < 0) return 'Marca pendente';
    return m === 0 ? 'Scr (0 m)' : ('R' + m + 'm (+' + m + ' m)');
  }

  /** Extrai a categoria graduada real do galgo a partir do histórico de carreira anterior à corrida HP.
      Em UK/IE, números menores representam categorias mais fortes (ex.: A2 > A5 > A8). */
  function inferirCategoriaReal(corrida, corCard, runsAnt) {
    var distHoje = u.num(corrida.distancia);
    var pais = corrida.pais === 'IRE' ? 'IRE' : 'GB';
    var oficiais = (runsAnt || []).filter(function (r) {
      return r && !r.trial && r.estado !== 'nr';
    });

    var graduadasMesmaFaixa = [];
    var graduadasOutras = [];
    var qtdHp = 0;

    oficiais.forEach(function (r) {
      var gr = r.grade ? String(r.grade).trim().toUpperCase() : '';
      if (!gr || /^T\d?$/i.test(gr)) return;
      if (/^HP\b/i.test(gr)) {
        qtdHp++;
        return;
      }
      var mesmaFaixa = distHoje && typeof r.dist === 'number' && Math.abs(r.dist - distHoje) <= 45;
      if (mesmaFaixa) graduadasMesmaFaixa.push(r);
      else graduadasOutras.push(r);
    });

    function pontuarCodigoGrade(grCod) {
      if (!grCod) return null;
      var s = String(grCod).trim().toUpperCase();
      if (/^AA0?$/.test(s)) return 0.2;
      var mOr = /^OR(\d)?$/.exec(s);
      if (mOr) return mOr[1] ? (0.3 + (Number(mOr[1]) - 1) * 0.2) : 0.5;
      if (s === 'IV' || s === 'KS' || s === 'IT') return 0.8;
      var mNum = /^([ABDSHMEP]|ON)(\d{1,2})$/.exec(s);
      if (mNum) {
        var fam = mNum[1], num = Number(mNum[2]);
        // A e B são escalas principais de 4 curvas; D/S em distância diferente recebem leve ajuste contextual
        if (fam === 'A' || fam === 'B') return num;
        return num + 0.25;
      }
      return null;
    }

    var escolhida = null, fonte = 'sem_dados';
    if (graduadasMesmaFaixa.length > 0) {
      escolhida = graduadasMesmaFaixa[0];
      fonte = 'graduada_mesma_dist';
    } else if (graduadasOutras.length > 0) {
      escolhida = graduadasOutras[0];
      fonte = 'graduada_outra_dist';
    } else if (corCard && corCard.brtGrade && !/^HP\b/i.test(String(corCard.brtGrade)) && !/^T\d?$/i.test(String(corCard.brtGrade))) {
      var codBrt = String(corCard.brtGrade).trim().toUpperCase();
      return {
        codigo: codBrt,
        rotulo: codBrt + ' (ref. BRT na pista)',
        nivel: pontuarCodigoGrade(codBrt),
        fonte: 'brt_pista',
        qtdHpRecentes: qtdHp,
        melhorRecente: codBrt
      };
    }

    if (!escolhida) {
      if (qtdHp > 0) {
        return {
          codigo: null,
          rotulo: 'Especialista HP (' + qtdHp + (qtdHp === 1 ? ' corrida HP' : ' corridas HP') + ', sem graduada recente)',
          nivel: null,
          fonte: 'especialista_hp',
          qtdHpRecentes: qtdHp,
          melhorRecente: null
        };
      }
      return {
        codigo: null,
        rotulo: 'Sem categoria graduada registrada',
        nivel: null,
        fonte: 'sem_dados',
        qtdHpRecentes: 0,
        melhorRecente: null
      };
    }

    var cod = String(escolhida.grade).trim().toUpperCase();
    var nivel = pontuarCodigoGrade(cod);

    // Verifica melhor categoria graduada nas últimas 6 graduadas da mesma faixa
    var melhorCod = cod, melhorNiv = nivel;
    var poolRec = (fonte === 'graduada_mesma_dist' ? graduadasMesmaFaixa : graduadasOutras).slice(0, 6);
    poolRec.forEach(function (r) {
      var c2 = String(r.grade).trim().toUpperCase();
      var n2 = pontuarCodigoGrade(c2);
      if (n2 !== null && (melhorNiv === null || n2 < melhorNiv)) {
        melhorNiv = n2;
        melhorCod = c2;
      }
    });

    var sufixo = '';
    if (fonte === 'graduada_outra_dist' && escolhida.dist) {
      sufixo = ' (em ' + escolhida.dist + ' m)';
    } else if (qtdHp >= 3 && oficiais[0] && /^HP\b/i.test(String(oficiais[0].grade || ''))) {
      sufixo = ' (últ. graduada; ' + qtdHp + 'x HP)';
    } else if (melhorCod && melhorCod !== cod && melhorNiv !== null && nivel !== null && (nivel - melhorNiv) >= 1) {
      sufixo = ' (já correu ' + melhorCod + ')';
    }

    // Valida descrição regional via dominio.js quando disponível
    if (G.motor.grades && typeof G.motor.grades.descrever === 'function') {
      G.motor.grades.descrever(cod, pais);
    }

    return {
      codigo: cod,
      rotulo: cod + sufixo,
      nivel: nivel,
      fonte: fonte,
      qtdHpRecentes: qtdHp,
      melhorRecente: melhorCod
    };
  }

  /** Analisa perfil de corrida, tendência nas curvas (dentro/meio/fora), largada, recuperação e inconstância. */
  function analisarPerfilIndividualHp(corrida, caoAn, corCard, runsAnt) {
    var oficiais = (runsAnt || []).filter(function (r) {
      return r && !r.trial && (r.estado === 'correu' || r.estado === 'semtempo');
    });
    var recentes = oficiais.slice(0, 10);
    var distHoje = u.num(corrida.distancia);

    var posIni = [], ganhoCurvas = [], ganhoCadaBend = 0, runsComBends = 0, ganhoReta = [], ganhoTotal = [], posFinais = [];
    var qAw = 0, sAw = 0, rnOn = 0, fd = 0, liderouN = 0, probN = 0;
    var contLinha = { dentro: 0, meio: 0, fora: 0 };

    recentes.forEach(function (r) {
      var cs = extrairCurvas(r.curvas);
      var pos = typeof r.pos === 'number' && r.pos >= 1 && r.pos <= 8 ? r.pos : null;
      if (pos !== null) posFinais.push(pos);
      if (cs.length >= 2 && pos !== null) {
        runsComBends++;
        var c1 = cs[0], cUlt = cs[cs.length - 1];
        posIni.push(c1);
        ganhoCurvas.push(c1 - cUlt);
        ganhoReta.push(cUlt - pos);
        ganhoTotal.push(c1 - pos);
        // Critério de recuperador de curvas: avança consistentemente entre curvas / chegada
        var seq = cs.concat([pos]);
        var avancos = 0;
        for (var bi = 1; bi < seq.length; bi++) {
          if (seq[bi] < seq[bi - 1]) avancos++;
        }
        if (avancos >= Math.max(2, seq.length - 2) && (c1 - pos) >= 2) ganhoCadaBend++;
      } else if (cs.length === 1 && pos !== null) {
        posIni.push(cs[0]);
        ganhoTotal.push(cs[0] - pos);
      } else if (typeof r.posSplit === 'number' && r.posSplit >= 1 && pos !== null) {
        posIni.push(r.posSplit);
        ganhoTotal.push(r.posSplit - pos);
      }

      if (G.motor.remarks && r.obs) {
        var lr = G.motor.remarks.ler(r.obs);
        if (lr.largada === 'rapida') qAw++;
        else if (lr.largada === 'lenta' || lr.largada === 'muito_lenta') sAw++;
        if (lr.liderou) liderouN++;
        if (!lr.limpa) probN++;
        if (lr.estilo === 'rails') contLinha.dentro++;
        else if (lr.estilo === 'meio') contLinha.meio++;
        else if (lr.estilo === 'aberto') contLinha.fora++;
        lr.tokens.forEach(function (tk) {
          if (tk.categoria === 'final' && tk.efeito === 'positivo') rnOn++;
          if (tk.categoria === 'final' && tk.efeito === 'negativo') fd++;
        });
      }
    });

    // Complementa contagem de linha de corrida com histórico mais amplo (até 16 corridas) quando recente tiver poucos tokens
    if ((contLinha.dentro + contLinha.meio + contLinha.fora) < 2) {
      oficiais.slice(10, 18).forEach(function (r) {
        if (!G.motor.remarks || !r.obs) return;
        var lr = G.motor.remarks.ler(r.obs);
        if (lr.estilo === 'rails') contLinha.dentro++;
        else if (lr.estilo === 'meio') contLinha.meio++;
        else if (lr.estilo === 'aberto') contLinha.fora++;
      });
    }

    // Tendência nas curvas (dentro / meio / fora)
    var totLinha = contLinha.dentro + contLinha.meio + contLinha.fora;
    var tendenciaCodigo = 'indefinida';
    var tendenciaCurvas = 'Sem tendência confirmada nos remarks';
    var semCard = corCard && typeof corCard.semente === 'string' ? corCard.semente.trim().toUpperCase() : '';

    if (totLinha >= 2) {
      if (contLinha.dentro >= contLinha.meio && contLinha.dentro >= contLinha.fora && contLinha.dentro / totLinha >= 0.45) {
        tendenciaCodigo = 'dentro';
        tendenciaCurvas = 'Corredor de dentro (procura a cerca / Rls — ' + contLinha.dentro + '/' + totLinha + ')';
      } else if (contLinha.fora >= contLinha.dentro && contLinha.fora >= contLinha.meio && contLinha.fora / totLinha >= 0.45) {
        tendenciaCodigo = 'fora';
        tendenciaCurvas = 'Corredor de fora (trajetória aberta / W — ' + contLinha.fora + '/' + totLinha + ')';
      } else {
        tendenciaCodigo = 'meio';
        tendenciaCurvas = 'Faixa intermediária (meio de pista / Mid — ' + contLinha.meio + '/' + totLinha + ')';
      }
    } else if (caoAn && caoAn.estilo === 'rails') {
      tendenciaCodigo = 'dentro';
      tendenciaCurvas = 'Corredor de dentro (Rls)';
    } else if (caoAn && caoAn.estilo === 'aberto' || semCard === 'W') {
      tendenciaCodigo = 'fora';
      tendenciaCurvas = semCard === 'W' ? 'Corredor de fora (semente Wide)' : 'Corredor de fora (W)';
    } else if (caoAn && caoAn.estilo === 'meio' || semCard === 'M') {
      tendenciaCodigo = 'meio';
      tendenciaCurvas = semCard === 'M' ? 'Faixa intermediária (semente Middle)' : 'Faixa intermediária (Mid)';
    } else if (totLinha === 1) {
      if (contLinha.dentro === 1) { tendenciaCodigo = 'dentro'; tendenciaCurvas = 'Indício interno (1 registro Rls)'; }
      else if (contLinha.fora === 1) { tendenciaCodigo = 'fora'; tendenciaCurvas = 'Indício externo (1 registro W)'; }
      else { tendenciaCodigo = 'meio'; tendenciaCurvas = 'Indício pelo meio (1 registro Mid)'; }
    }

    // Inconstância (oscilação elevada de tempos ou largadas erráticas)
    var dpTempo = caoAn && typeof caoAn.consistencia === 'number' && isFinite(caoAn.consistencia) ? caoAn.consistencia : null;
    var dpPos = posFinais.length >= 4 ? u.desvio(posFinais) : null;
    var inconstante = !!(
      (dpTempo !== null && dpTempo >= 0.34) ||
      (dpPos !== null && dpPos >= 1.85 && qAw >= 1 && sAw >= 2)
    );

    // Classificação primária de perfil (Seção 1)
    var perfilCodigo = 'SEM_DADOS';
    var perfilBase = 'Sem dados suficientes para confirmar perfil';
    var mIni = posIni.length >= 2 ? u.media(posIni) : null;
    var mTot = ganhoTotal.length >= 2 ? u.media(ganhoTotal) : null;
    var mCurv = ganhoCurvas.length >= 2 ? u.media(ganhoCurvas) : 0;
    var mReta = ganhoReta.length >= 2 ? u.media(ganhoReta) : 0;

    if (ganhoTotal.length >= 2 && mIni !== null && mTot !== null) {
      if ((mIni <= 2.6 && (mTot <= -0.75 || mReta <= -0.60 || fd >= 2)) || mTot <= -1.0 || (caoAn && caoAn.fumante && mTot <= -0.35)) {
        perfilCodigo = 'PERDEDOR_POSICOES';
        perfilBase = 'Perdedor de posições';
      } else if (ganhoCadaBend >= 2 || (mIni >= 2.75 && mTot >= 0.85 && (mCurv >= 0.45 || rnOn >= 1)) || mTot >= 1.15) {
        perfilCodigo = 'RECUPERADOR';
        perfilBase = 'Recuperador (REC)';
      } else if (mIni <= 2.25 || (qAw >= 2 && mIni <= 2.65) || (liderouN >= 2 && mIni <= 2.50)) {
        perfilCodigo = 'LARGADOR';
        perfilBase = 'Largador';
      } else {
        perfilCodigo = 'MANTENEDOR';
        perfilBase = 'Mantenedor';
      }
    } else if (recentes.length >= 3) {
      if (fd >= 2 || (caoAn && caoAn.fumante)) {
        perfilCodigo = 'PERDEDOR_POSICOES';
        perfilBase = 'Perdedor de posições';
      } else if (rnOn >= 2 && (sAw >= 1 || (caoAn && caoAn.forteFim))) {
        perfilCodigo = 'RECUPERADOR';
        perfilBase = 'Recuperador (REC)';
      } else if (qAw >= 2 || liderouN >= 2) {
        perfilCodigo = 'LARGADOR';
        perfilBase = 'Largador';
      } else if (recentes.length >= 4 && probN <= 2) {
        perfilCodigo = 'MANTENEDOR';
        perfilBase = 'Mantenedor';
      }
    }

    var etiquetasPerfil = [perfilBase];
    if (tendenciaCodigo === 'dentro') etiquetasPerfil.push('Corredor de dentro');
    else if (tendenciaCodigo === 'fora') etiquetasPerfil.push('Corredor de fora');
    if (inconstante) etiquetasPerfil.push('Inconstante');

    // Capacidade de largada
    var capLargada;
    var spMed = caoAn && typeof caoAn.splitMed === 'number' ? caoAn.splitMed : null;
    if (perfilCodigo === 'LARGADOR' || (qAw >= 2 && sAw === 0)) {
      capLargada = 'Forte saída (' + (spMed ? 'split ' + fmtT(spMed) + ', ' : '') + qAw + ' largada(s) rápida(s)' + (mIni !== null ? ', média ' + mIni.toFixed(1) + 'º na 1ª curva' : '') + ')';
    } else if (sAw >= 3 || (recentes.length >= 3 && sAw / recentes.length >= 0.5)) {
      capLargada = 'Saída lenta frequente (' + sAw + '/' + recentes.length + ' com atraso na caixa' + (spMed ? ', split ' + fmtT(spMed) : '') + ')';
    } else if (spMed !== null || mIni !== null) {
      capLargada = 'Saída regular (' + [spMed ? 'split ' + fmtT(spMed) : null, mIni !== null ? mIni.toFixed(1) + 'º na 1ª curva' : null].filter(Boolean).join(' · ') + ')';
    } else if (recentes.length > 0) {
      capLargada = qAw > sAw ? 'Saída positiva nos remarks (' + qAw + 'x rápida)' : sAw > 0 ? 'Oscila na caixa (' + sAw + 'x lenta)' : 'Sem parciais de split registrados';
    } else {
      capLargada = 'Dados insuficientes de largada';
    }

    // Capacidade de recuperação
    var capRec;
    var nivelRec = 0; // -1 fraca/cede, 0 neutra, 1 moderada, 2 forte
    var fmtGanho = function (v) { return (v >= 0 ? '+' : '') + v.toFixed(1); };
    if (perfilCodigo === 'RECUPERADOR') {
      nivelRec = 2;
      capRec = 'Alta capacidade de recuperação (' + (mTot !== null ? 'ganho médio de ' + fmtGanho(mTot) + ' pos.' : rnOn + 'x forte no fim') + ')';
    } else if (perfilCodigo === 'PERDEDOR_POSICOES') {
      nivelRec = -1;
      capRec = 'Baixa sustentação; costuma ceder posições (' + (mTot !== null ? fmtGanho(mTot) + ' pos. em média' : 'desgaste final recorrente') + ')';
    } else if (rnOn >= 2 || (mTot !== null && mTot >= 0.45) || (caoAn && caoAn.forteFim)) {
      nivelRec = 1;
      capRec = 'Recuperação moderada no terço final (' + (mTot !== null ? fmtGanho(mTot) + ' pos. em média' : rnOn + 'x RnOn/FnWll') + ')';
    } else if (ganhoTotal.length >= 2 || recentes.length >= 3) {
      nivelRec = 0;
      capRec = 'Mantém ritmo sem arrancada longa de ultrapassagem';
    } else {
      nivelRec = 0;
      capRec = 'Sem amostra suficiente de parciais/curvas para confirmar recuperação';
    }

    // Comprovação na distância da prova
    var corridasNaDistancia = oficiais.filter(function (r) {
      return distHoje && typeof r.dist === 'number' && r.dist >= distHoje - 20;
    }).length;
    var corridasMaisCurtas = oficiais.filter(function (r) {
      return distHoje && typeof r.dist === 'number' && r.dist < distHoje - 80;
    }).length;
    var compDist;
    if (!distHoje) {
      compDist = { provado: false, corridasNaFaixa: 0, texto: 'Distância nominal não informada' };
    } else if (corridasNaDistancia >= 3) {
      compDist = { provado: true, corridasNaFaixa: corridasNaDistancia, texto: 'Comprovado em ' + distHoje + ' m (' + corridasNaDistancia + ' corridas na faixa)' };
    } else if (corridasNaDistancia >= 1) {
      compDist = { provado: true, corridasNaFaixa: corridasNaDistancia, texto: 'Experiência parcial na distância (' + corridasNaDistancia + (corridasNaDistancia === 1 ? ' corrida' : ' corridas') + ')' };
    } else if (corridasMaisCurtas >= 2) {
      compDist = { provado: false, corridasNaFaixa: 0, texto: 'Sobe de distância curta (' + corridasMaisCurtas + ' corridas em sprint/curta; fôlego não comprovado em ' + distHoje + ' m)' };
    } else {
      compDist = { provado: false, corridasNaFaixa: 0, texto: 'Sem comprovação prévia registrada em ' + distHoje + ' m' };
    }

    // Histórico específico em corridas HP
    var runsHp = oficiais.filter(function (r) { return /^HP\b/i.test(String(r.grade || '')); });
    var vitHp = runsHp.filter(function (r) { return r.pos === 1; }).length;
    var top3Hp = runsHp.filter(function (r) { return typeof r.pos === 'number' && r.pos >= 1 && r.pos <= 3; }).length;

    return {
      perfilCodigo: perfilCodigo,
      perfilBase: perfilBase,
      perfilCorrida: etiquetasPerfil.join(' · '),
      inconstante: inconstante,
      tendenciaCodigo: tendenciaCodigo,
      tendenciaCurvas: tendenciaCurvas,
      capacidadeLargada: capLargada,
      capacidadeRecuperacao: capRec,
      nivelRecuperacao: nivelRec,
      comprovacaoDistancia: compDist,
      estatHp: { corridas: runsHp.length, vitorias: vitHp, top3: top3Hp },
      metricas: {
        mIni: mIni,
        mTot: mTot,
        qAw: qAw,
        sAw: sAw,
        rnOn: rnOn,
        fd: fd,
        liderouN: liderouN,
        probN: probN,
        amostraRecente: recentes.length,
        dpTempo: dpTempo
      }
    };
  }

  /** Detecta todos os enroscos, bloqueios de linha e espaços livres entre os participantes no escalonamento HP. */
  function mapearDinamicaEEnroscosHp( fichas, temMarcas ) {
    var enroscos = [];
    var interacoes = [];
    var espacoLivre = [];
    var terceiros = [];
    var riscoPorTrap = {};
    fichas.forEach(function (f) { riscoPorTrap[f.trap] = []; });

    // Ordena do que larga mais na frente (maior handicapM) para o scratch (0 m)
    var ordFrente = fichas.slice().sort(function (a, b) {
      var ma = a.handicapM !== null ? a.handicapM : -1;
      var mb = b.handicapM !== null ? b.handicapM : -1;
      return mb - ma || a.trap - b.trap;
    });

    // 1. Bloqueio na cerca interna (exemplo clássico: recuperador por dentro encontra outro corredor de dentro à frente)
    fichas.forEach(function (atras) {
      var frenteMesmaLinha = fichas.filter(function (fr) {
        if (fr.trap === atras.trap) return false;
        if (temMarcas && atras.handicapM !== null && fr.handicapM !== null) {
          var dif = fr.handicapM - atras.handicapM;
          if (dif < 2 || dif > 15) return false;
        } else if (fr.trap >= atras.trap) {
          return false;
        }
        if (atras.tendenciaCodigo === 'dentro') {
          return fr.tendenciaCodigo === 'dentro' || (fr.trap <= 2 && fr.tendenciaCodigo !== 'fora');
        }
        return false;
      });

      if (atras.tendenciaCodigo === 'dentro' && frenteMesmaLinha.length > 0) {
        var bloqueadores = frenteMesmaLinha.map(function (x) {
          return '#' + x.trap + ' ' + x.nome + (x.handicapM !== null ? ' (R' + x.handicapM + 'm)' : '');
        }).join(' e ');
        var txtBlk = 'Trap ' + atras.trap + ' (' + atras.nome + ', ' + atras.perfilBase + ' por dentro) encontra ' + bloqueadores +
          ' à sua frente procurando a mesma faixa interna: risco real de ficar fechado na cerca nas curvas 1–3 mesmo tendo motor para buscar.';
        enroscos.push({
          tipo: 'bloqueio_interno',
          traps: [atras.trap].concat(frenteMesmaLinha.map(function (x) { return x.trap; })),
          onde: 'curvas 1 a 3 (cerca interna)',
          severidade: atras.perfilCodigo === 'RECUPERADOR' ? 'alta' : 'moderada',
          descricao: txtBlk
        });
        riscoPorTrap[atras.trap].push('risco de bloqueio interno atrás de ' + frenteMesmaLinha.map(function (x) { return '#' + x.trap; }).join('/'));
      }
    });

    // 2. Disputa imediata de trajetória entre galgos que largam em marcas próximas (diferença <= 3 m)
    for (var i = 0; i < fichas.length; i++) {
      for (var j = i + 1; j < fichas.length; j++) {
        var a = fichas[i], b = fichas[j]; // a.trap < b.trap
        var marcasProximas = temMarcas && a.handicapM !== null && b.handicapM !== null
          ? Math.abs(a.handicapM - b.handicapM) <= 3
          : Math.abs(a.trap - b.trap) === 1;
        if (!marcasProximas) continue;

        var cruza = (b.tendenciaCodigo === 'dentro' && a.tendenciaCodigo !== 'dentro') ||
                    (a.tendenciaCodigo === 'fora' && b.tendenciaCodigo !== 'fora') ||
                    (a.tendenciaCodigo === 'dentro' && b.tendenciaCodigo === 'dentro' && Math.abs(a.trap - b.trap) <= 2);
        if (cruza) {
          var descCruz = '#' + a.trap + ' ' + a.nome + ' (' + a.marcaCurta + ') e #' + b.trap + ' ' + b.nome + ' (' + b.marcaCurta +
            ') partem quase juntos e disputam a mesma linha até a 1ª curva (' + a.tendenciaCodigo + ' × ' + b.tendenciaCodigo + '), com risco de toque ou perda de velocidade.';
          enroscos.push({
            tipo: 'convergencia_curva1',
            traps: [a.trap, b.trap],
            onde: 'reta inicial e entrada da 1ª curva',
            severidade: 'moderada',
            descricao: descCruz
          });
          riscoPorTrap[a.trap].push('disputa de espaço na 1ª curva com #' + b.trap);
          riscoPorTrap[b.trap].push('disputa de espaço na 1ª curva com #' + a.trap);
        }
      }
    }

    // 3. Ponteiro que perde posições virando "tampão" no meio do pelotão
    fichas.forEach(function (f) {
      var naFrente = temMarcas && f.handicapM !== null && f.handicapM >= 8;
      if (naFrente && f.perfilCodigo === 'PERDEDOR_POSICOES') {
        var msgTampao = '#' + f.trap + ' ' + f.nome + ' larga na frente (' + f.marcaCurta + '), mas tem perfil Perdedor de posições: ao perder ritmo a partir da 2ª/3ª curva, pode formar parede à frente de quem vem embalado na mesma linha.';
        enroscos.push({
          tipo: 'ponteiro_cansando',
          traps: [f.trap],
          onde: '2ª e 3ª curvas',
          severidade: 'moderada',
          descricao: msgTampao
        });
        terceiros.push(msgTampao);
      }
      if (f.inconstante || (f.metricas.amostraRecente >= 5 && (f.metricas.probN / f.metricas.amostraRecente) >= 0.68)) {
        var msgInst = '#' + f.trap + ' ' + f.nome + ' registra histórico elevado de tráfego/oscilação (' +
          f.metricas.probN + '/' + f.metricas.amostraRecente + ' corridas com contato) e pode alterar a prova de vizinhos mesmo fora de um AVB.';
        terceiros.push(msgInst);
        riscoPorTrap[f.trap].push('histórico elevado de tráfego (' + f.metricas.probN + '/' + f.metricas.amostraRecente + ')');
      }
    });

    // 4. Quem tem pista limpa / espaço livre para desenvolver velocidade
    if (temMarcas && ordFrente.length > 0) {
      var ponteiro = ordFrente[0];
      var segundo = ordFrente[1] || null;
      var folgaPonta = (ponteiro.handicapM !== null && segundo && segundo.handicapM !== null) ? (ponteiro.handicapM - segundo.handicapM) : 0;
      if (ponteiro.handicapM >= 6 && (folgaPonta >= 3 || ponteiro.perfilCodigo === 'LARGADOR' || ponteiro.perfilCodigo === 'MANTENEDOR')) {
        espacoLivre.push('#' + ponteiro.trap + ' ' + ponteiro.nome + ' (' + ponteiro.marcaCurta + ') larga na dianteira' +
          (folgaPonta >= 3 ? ' com ' + folgaPonta + ' m de folga sobre o 2º do escalonamento' : '') + ', podendo contornar a 1ª curva em pista limpa.');
      }
    }
    fichas.forEach(function (f) {
      if (f.tendenciaCodigo === 'fora') {
        var outrosFora = fichas.filter(function (o) { return o.trap !== f.trap && o.tendenciaCodigo === 'fora'; });
        if (outrosFora.length === 0) {
          espacoLivre.push('#' + f.trap + ' ' + f.nome + ' é o único corredor de fora confirmado no campo: percorre raio ligeiramente maior nas curvas, mas escapa do funil interno.');
        }
      }
    });

    // Síntese de interação coletiva
    var qtdDentro = fichas.filter(function (f) { return f.tendenciaCodigo === 'dentro'; }).length;
    var qtdRec = fichas.filter(function (f) { return f.perfilCodigo === 'RECUPERADOR'; }).length;
    if (qtdDentro >= 3) {
      interacoes.push('Concentração interna elevada: ' + qtdDentro + ' participantes procuram a cerca (Rls), aumentando o risco de congestionamento por dentro para quem larga atrás.');
    }
    if (qtdRec >= 2) {
      interacoes.push(qtdRec + ' recuperadores disputam a fase final de ultrapassagem (' +
        fichas.filter(function (f) { return f.perfilCodigo === 'RECUPERADOR'; }).map(function (f) { return '#' + f.trap + ' ' + f.nome; }).join(', ') +
        '); nem todos terão corredor livre ao mesmo tempo nas curvas 3 e 4.');
    }
    if (!enroscos.length) {
      interacoes.push('Escalonamento distribuído sem cruzamento severo evidente na saída, restando o tráfego natural das ultrapassagens nas curvas.');
    }

    return {
      interacoes: interacoes,
      enroscos: enroscos,
      espacoLivre: espacoLivre,
      terceirosInterferentes: terceiros,
      riscoPorTrap: riscoPorTrap
    };
  }

  /** Avalia a capacidade real de recuperação e ultrapassagem de cada perseguidor sobre os galgos da frente (Seção 4). */
  function avaliarRecuperacaoEUltrapassagem(fichas, dinamica, temMarcas) {
    var avaliacoes = [];
    if (!temMarcas) {
      fichas.forEach(function (f) {
        avaliacoes.push({
          trap: f.trap,
          nome: f.nome,
          marcaTxt: f.marcaCurta,
          alvoFrenteTxt: 'Marcas de handicap não divulgadas',
          desvantagemM: null,
          adversariosAFrente: null,
          ritmoEAlcance: f.tempoEquivDistCheia ? ('Ritmo base ' + fmtT(f.tempoEquivDistCheia) + ' na distância cheia') : 'Sem tempo comparável na pista',
          vulnerabilidadeFrente: 'Aguardando definição das marcas de largada',
          espacoDisponivel: f.tendenciaCurvas,
          viabilidade: 'Indefinida',
          conclusao: 'Sem as marcas em metros no card não é possível calcular o déficit exato de alcance.'
        });
      });
      return {
        avaliacoes: avaliacoes,
        sintese: 'Marcas de handicap pendentes no card: a dificuldade exata de alcance em metros depende da publicação oficial do escalonamento.'
      };
    }

    var ordFrente = fichas.slice().sort(function (a, b) {
      var ma = a.handicapM !== null ? a.handicapM : -1;
      var mb = b.handicapM !== null ? b.handicapM : -1;
      return mb - ma || a.trap - b.trap;
    });
    var liderLargada = ordFrente[0];

    fichas.forEach(function (f) {
      var mMeu = f.handicapM !== null ? f.handicapM : 0;
      var aFrente = fichas.filter(function (o) {
        return o.trap !== f.trap && o.handicapM !== null && o.handicapM > mMeu;
      });
      if (aFrente.length === 0) {
        var sustenta = f.perfilCodigo === 'PERDEDOR_POSICOES'
          ? 'Vulnerável no terço final: costuma perder posições e pode ser alcançado se os perseguidores tiverem curva limpa.'
          : (f.metricas.sAw >= 2 && f.metricas.amostraRecente >= 3)
            ? 'Risco na abertura da caixa: largadas lentas recentes podem devolver parte da vantagem logo nos primeiros metros.'
            : 'Boa condição de defesa: larga na frente sem ninguém bloqueando sua trajetória inicial.';
        avaliacoes.push({
          trap: f.trap,
          nome: f.nome,
          marcaTxt: f.marcaCurta,
          alvoFrenteTxt: 'Larga na ponta do handicap (0 adversários à frente)',
          desvantagemM: 0,
          adversariosAFrente: 0,
          ritmoEAlcance: f.tempoLiquidoProjetado ? ('Tempo líquido projetado ' + fmtT(f.tempoLiquidoProjetado)) : 'Sem tempo base na pista',
          vulnerabilidadeFrente: 'É o próprio alvo da frente (' + f.perfilBase + ')',
          espacoDisponivel: 'Pista limpa à frente na saída',
          viabilidade: f.perfilCodigo === 'PERDEDOR_POSICOES' ? 'Moderada' : 'Alta',
          conclusao: sustenta
        });
        return;
      }

      var maxM = liderLargada && liderLargada.handicapM !== null ? liderLargada.handicapM : mMeu;
      var deficitM = Math.max(0, maxM - mMeu);
      var qtdPassar = aFrente.length;
      var ponteirosVulneraveis = aFrente.filter(function (o) {
        return o.perfilCodigo === 'PERDEDOR_POSICOES' || (o.metricas.sAw >= 2 && o.metricas.amostraRecente >= 3);
      });
      var ponteirosFirmes = aFrente.filter(function (o) {
        return o.handicapM >= mMeu + 8 && (o.perfilCodigo === 'LARGADOR' || o.perfilCodigo === 'MANTENEDOR') && o.metricas.sAw <= 1;
      });
      var temBloqueio = (dinamica.riscoPorTrap[f.trap] || []).some(function (r) { return /bloqueio interno/.test(r); });

      var ganhoLiquidoSobrePonta = (liderLargada && liderLargada.tempoLiquidoProjetado && f.tempoLiquidoProjetado)
        ? (liderLargada.tempoLiquidoProjetado - f.tempoLiquidoProjetado)
        : null;

      var ritmoTxt = ganhoLiquidoSobrePonta !== null
        ? (ganhoLiquidoSobrePonta >= 0.08
          ? 'Ritmo líquido projetado ' + ganhoLiquidoSobrePonta.toFixed(2) + 's mais rápido que o ponteiro #' + liderLargada.trap
          : ganhoLiquidoSobrePonta <= -0.10
            ? 'Mesmo descontando o ritmo superior, fica ' + Math.abs(ganhoLiquidoSobrePonta).toFixed(2) + 's atrás do tempo líquido projetado de #' + liderLargada.trap
            : 'Chegada projetada colada ao ponteiro #' + liderLargada.trap + ' (diferença líquida ' + Math.abs(ganhoLiquidoSobrePonta).toFixed(2) + 's)')
        : 'Comparação cronométrica limitada por histórico curto na pista';

      var vulnTxt = ponteirosFirmes.length > 0
        ? ('Alvo difícil na frente: ' + ponteirosFirmes.map(function (o) { return '#' + o.trap + ' (' + o.marcaCurta + ', ' + o.perfilBase + ')'; }).join(', ') + ' tende a sustentar posição.')
        : ponteirosVulneraveis.length > 0
          ? ('Favorece alcance: ' + ponteirosVulneraveis.map(function (o) { return '#' + o.trap + ' (' + o.marcaCurta + ')'; }).join(', ') + ' apresenta perda de ritmo ou saída lenta.')
          : 'Adversários à frente de sustentação intermediária.';

      var espacoTxt = temBloqueio
        ? 'Restrito: procura dentro atrás de rivais que ocupam a mesma cerca interna.'
        : f.tendenciaCodigo === 'fora'
          ? 'Favorável por fora: trajetória externa livre do congestionamento interno.'
          : qtdPassar >= 4
            ? 'Tráfego denso: precisa costurar ' + qtdPassar + ' galgos ao longo das 4 curvas.'
            : 'Espaço moderado (' + qtdPassar + (qtdPassar === 1 ? ' adversário' : ' adversários') + ' à frente).';

      var viab = 'Moderada';
      if (temBloqueio && deficitM >= 8) viab = 'Comprometida';
      else if (f.perfilCodigo === 'PERDEDOR_POSICOES' && deficitM >= 5) viab = 'Comprometida';
      else if ((ganhoLiquidoSobrePonta !== null && ganhoLiquidoSobrePonta <= -0.18) && ponteirosFirmes.length > 0) viab = 'Comprometida';
      else if (!temBloqueio && (f.nivelRecuperacao >= 1 || qtdPassar <= 2) && (ganhoLiquidoSobrePonta === null || ganhoLiquidoSobrePonta >= 0.04)) viab = 'Alta';

      var concl;
      if (viab === 'Alta') {
        concl = 'Condição real de buscar os ponteiros: combina motor compatível com o déficit de ' + deficitM + ' m e linha de ultrapassagem viável.';
      } else if (viab === 'Comprometida') {
        concl = 'Dificuldade elevada para buscar a vitória (' + deficitM + ' m para tirar sobre ' + qtdPassar + (qtdPassar === 1 ? ' galgo' : ' galgos') +
          (temBloqueio ? ' com risco de porta fechada por dentro' : ponteirosFirmes.length ? ' contra ponteiro consistente' : '') + ').';
      } else {
        concl = 'Alcance parcial provável: tem ritmo para ganhar posições rumo ao Top 3, mas depende de passagem limpa nas curvas 2 e 3 para alcançar a ponta.';
      }

      avaliacoes.push({
        trap: f.trap,
        nome: f.nome,
        marcaTxt: f.marcaCurta,
        alvoFrenteTxt: 'Tirar até ' + deficitM + ' m sobre #' + liderLargada.trap + ' (' + qtdPassar + (qtdPassar === 1 ? ' galgo' : ' galgos') + ' à frente)',
        desvantagemM: deficitM,
        adversariosAFrente: qtdPassar,
        ritmoEAlcance: ritmoTxt,
        vulnerabilidadeFrente: vulnTxt,
        espacoDisponivel: espacoTxt,
        viabilidade: viab,
        conclusao: concl
      });
    });

    var amplitude = (ordFrente[0].handicapM || 0) - (ordFrente[ordFrente.length - 1].handicapM || 0);
    var sintese = 'Amplitude total do handicap: ' + amplitude + ' m entre #' + ordFrente[0].trap + ' (' + ordFrente[0].marcaCurta +
      ') e #' + ordFrente[ordFrente.length - 1].trap + ' (' + ordFrente[ordFrente.length - 1].marcaCurta + '). ' +
      (avaliacoes.some(function (a) { return a.adversariosAFrente >= 3 && a.viabilidade === 'Alta'; })
        ? 'Há perseguidor de trás com ritmo líquido e linha limpa para alcançar a frente.'
        : 'Os galgos do scratch enfrentam tráfego real; vantagem para quem alia marca intermediária/frontal e corrida limpa.');

    return { avaliacoes: avaliacoes, sintese: sintese };
  }

  /** Monta a simulação cronológica passo a passo e o cenário alternativo de interferência (Seções 5 e 7). */
  function simularCenarioCorridaHp(fichas, dinamica, recInfo, ordClassificacao, temMarcas) {
    var ordFrente = fichas.slice().sort(function (a, b) {
      var ma = a.handicapM !== null ? a.handicapM : -1;
      var mb = b.handicapM !== null ? b.handicapM : -1;
      return mb - ma || a.trap - b.trap;
    });
    var liderSaida = ordFrente[0];
    var viceSaida = ordFrente[1] || null;

    var saidaTxt;
    if (temMarcas && liderSaida) {
      var liderAtrasado = liderSaida.metricas.sAw >= 2 && liderSaida.metricas.amostraRecente >= 3;
      if (liderAtrasado && viceSaida && (liderSaida.handicapM - (viceSaida.handicapM || 0)) <= 4) {
        saidaTxt = '#' + liderSaida.trap + ' ' + liderSaida.nome + ' parte na marca mais avançada (' + liderSaida.marcaCurta +
          '), mas seu histórico de saída lenta permite que #' + viceSaida.trap + ' ' + viceSaida.nome + ' (' + viceSaida.marcaCurta + ') encoste já nos primeiros metros.';
      } else {
        saidaTxt = '#' + liderSaida.trap + ' ' + liderSaida.nome + ' inicia mais próximo da chegada (' + liderSaida.marcaCurta + ', percorre ' +
          (liderSaida.distEfetiva || '–') + ' m) e deve comandar os primeiros metros' +
          (viceSaida ? ', seguido no escalonamento por #' + viceSaida.trap + ' ' + viceSaida.nome + ' (' + viceSaida.marcaCurta + ').' : '.');
      }
    } else {
      var largadores = fichas.filter(function (f) { return f.perfilCodigo === 'LARGADOR'; });
      saidaTxt = largadores.length
        ? ('Sem marcas em metros no card; pela velocidade inicial pura, ' + largadores.map(function (f) { return '#' + f.trap + ' ' + f.nome; }).join(' e ') + ' reúnem melhor saída de caixa.')
        : 'Marcas pendentes no card; posicionamento inicial dependerá do escalonamento oficial.';
    }

    var curvas12Txt = dinamica.enroscos.length > 0
      ? ('Na aproximação e contorno das curvas 1 e 2, atenção principal para: ' + dinamica.enroscos[0].descricao)
      : ('Contorno inicial tende a manter a fila do handicap até a metade da prova, com os galgos da frente ditando a cerca.');

    var recuperadoresReais = fichas.filter(function (f) {
      var av = recInfo.avaliacoes.find(function (a) { return a.trap === f.trap; });
      return (f.perfilCodigo === 'RECUPERADOR' || f.nivelRecuperacao >= 1) && (!av || av.viabilidade !== 'Comprometida');
    });
    var perdedoresFrente = fichas.filter(function (f) {
      return f.perfilCodigo === 'PERDEDOR_POSICOES';
    });

    var curvas34Txt = (recuperadoresReais.length ? ('A partir da 2ª e 3ª curvas, ' + recuperadoresReais.map(function (f) { return '#' + f.trap + ' ' + f.nome; }).join(' e ') + ' tendem a encurtar a distância sobre o pelotão dianteiro. ') : 'Poucos galgos de trás exibem arrancada limpa comprovada nas curvas finais. ') +
      (perdedoresFrente.length ? (perdedoresFrente.map(function (f) { return '#' + f.trap + ' ' + f.nome; }).join(' e ') + ' apresenta(m) risco de perder rendimento na segunda metade.') : 'Os ponteiros não mostram colapso acentuado recente.');

    var p1 = ordClassificacao[0], p2 = ordClassificacao[1], p3 = ordClassificacao[2];
    var finalTxt = 'Na reta final (RnIn), o cenário base aponta #' + p1.trap + ' ' + p1.nome + ' em melhores condições de cruzar na frente' +
      (p2 ? ', com #' + p2.trap + ' ' + p2.nome : '') + (p3 ? ' e #' + p3.trap + ' ' + p3.nome + ' completando a disputa direta pelo Top 3.' : '.');

    // Candidato a surpreender no Top 3 (categoria inferior bem colocada na frente ou 4º previsto muito próximo)
    var surpresas = fichas.filter(function (f) {
      var posPrev = ordClassificacao.findIndex(function (x) { return x.trap === f.trap; }) + 1;
      var ehInfVantagem = f.handicapM !== null && f.handicapM >= 8 && f.nivelNumerico !== null && f.nivelNumerico >= 6 && f.pTop3 >= 0.32;
      return (posPrev === 4 && f.pTop3 >= 0.40) || (posPrev >= 3 && ehInfVantagem);
    });
    var surpresaTxt = surpresas.length
      ? surpresas.map(function (s) {
        return '#' + s.trap + ' ' + s.nome + ' (' + s.categoria + ', ' + s.marcaCurta + ' — chance estimada de Top 3 em ' + fmtPct(s.pTop3) + ' se tiver frente limpa)';
      }).join('; ')
      : 'Sem azarão destacado fora os postulantes diretos; oscilações dependem de eventual toque na 1ª curva.';

    var prejudicados = fichas.filter(function (f) {
      return (dinamica.riscoPorTrap[f.trap] || []).length > 0;
    });
    var prejudicadosTxt = prejudicados.length
      ? prejudicados.map(function (f) { return '#' + f.trap + ' ' + f.nome + ' (' + dinamica.riscoPorTrap[f.trap][0] + ')'; }).join('; ')
      : 'Nenhum participante com bloqueio crônico isolado além do trânsito normal de handicap.';

    var cenarioAlt;
    if (dinamica.enroscos.length > 0) {
      var enr = dinamica.enroscos[0];
      var beneficiado = ordClassificacao.find(function (o) { return enr.traps.indexOf(o.trap) < 0; });
      var gatilhoAlt = enr.traps.length === 1
        ? ('a perda de ritmo de #' + enr.traps[0] + ' (' + enr.onde + ') segure quem vem na mesma linha')
        : ('o enrosco entre ' + enr.traps.map(function (t) { return '#' + t; }).join(' e ') + ' (' + enr.onde + ') provoque freada brusca');
      cenarioAlt = 'Hipótese alternativa de interferência: caso ' + gatilhoAlt + ', ' +
        (beneficiado ? ('#' + beneficiado.trap + ' ' + beneficiado.nome + ' (' + beneficiado.marcaCurta + ') é o principal candidato a herdar espaço limpo e subir na classificação.') : 'quem contornar por fora sem contato ganha vantagem decisiva.');
    } else if (liderSaida && perdedoresFrente.indexOf(liderSaida) < 0 && ordClassificacao[0].trap !== liderSaida.trap) {
      cenarioAlt = 'Hipótese alternativa: se #' + liderSaida.trap + ' ' + liderSaida.nome + ' (' + liderSaida.marcaCurta +
        ') abrir vantagem limpa acima do habitual até a 2ª curva e houver tráfego no pelotão intermediário, pode sustentar de ponta a ponta.';
    } else {
      cenarioAlt = 'Hipótese alternativa: se o ponteiro do handicap largar atrasado (SAw) e perder a cerca antes da 1ª curva, os galgos das marcas intermediárias assumem o controle cedo.';
    }

    return {
      saidaPrimeirosMetros: saidaTxt,
      primeiraESegundaCurvas: curvas12Txt,
      curvasFinaisERecuperacao: curvas34Txt,
      trechoFinal: finalTxt,
      quemAssumeLideranca: liderSaida ? ('#' + liderSaida.trap + ' ' + liderSaida.nome + ' (' + liderSaida.marcaCurta + ') na saída; ' + '#' + p1.trap + ' ' + p1.nome + ' projetado na chegada') : ('#' + p1.trap + ' ' + p1.nome),
      quemAproveitaDistancia: fichas.filter(function (f) { return f.handicapM !== null && f.handicapM >= 8 && f.perfilCodigo !== 'PERDEDOR_POSICOES'; })
        .map(function (f) { return '#' + f.trap + ' ' + f.nome + ' (' + f.marcaCurta + ')'; }).join(', ') || 'Nenhum ponteiro com folga ampla e sustentação confirmada',
      quemPerdePosicoes: perdedoresFrente.map(function (f) { return '#' + f.trap + ' ' + f.nome + ' (' + f.marcaCurta + ')'; }).join(', ') || 'Nenhum perdedor crônico de posições identificado',
      quemRecuperaTerreno: recuperadoresReais.map(function (f) { return '#' + f.trap + ' ' + f.nome + ' (' + f.marcaCurta + ')'; }).join(', ') || 'Recuperação limitada pelo escalonamento/tráfego',
      principaisCongestionamentos: dinamica.enroscos.length ? dinamica.enroscos.map(function (e) { return e.onde + ' (' + e.traps.map(function (t) { return '#' + t; }).join('×') + ')'; }).join('; ') : 'Sem ponto crítico severo além da disputa normal por curvas',
      quemPodeSerPrejudicado: prejudicadosTxt,
      quemPodeSurpreenderTop3: surpresaTxt,
      cenarioAlternativo: cenarioAlt
    };
  }

  /** Seleciona e detalha os melhores confrontos diretos AVB (Head-to-Head) para corrida HP (Seção 9). */
  function selecionarMelhoresAvbsHp(fichasPorTrap, ordClassificacao, analise, dinamica, recInfo, temMarcas) {
    var pares = [];
    var n = ordClassificacao.length;
    for (var i = 0; i < n; i++) {
      for (var j = i + 1; j < n; j++) {
        var fav = ordClassificacao[i], adv = ordClassificacao[j];
        var p = analise.matriz && analise.matriz[fav.trap] && typeof analise.matriz[fav.trap][adv.trap] === 'number'
          ? analise.matriz[fav.trap][adv.trap]
          : 0.5;
        if (p < 0.5) continue;
        pares.push({ fav: fav, adv: adv, p: p });
      }
    }

    pares.sort(function (x, y) { return y.p - x.p || x.fav.trap - y.fav.trap || x.adv.trap - y.adv.trap; });

    // Prioriza confrontos informativos e sem repetição excessiva do mesmo galgo
    var escolhidos = [], usoTrap = {};
    pares.forEach(function (par) {
      if (escolhidos.length >= 4) return;
      if (par.p < 0.55 && escolhidos.length >= 2) return;
      var cFav = usoTrap[par.fav.trap] || 0;
      var cAdv = usoTrap[par.adv.trap] || 0;
      if (cFav >= 2 || cAdv >= 2) return;
      usoTrap[par.fav.trap] = cFav + 1;
      usoTrap[par.adv.trap] = cAdv + 1;
      escolhidos.push(par);
    });
    if (!escolhidos.length && pares.length) escolhidos.push(pares[0]);

    return escolhidos.map(function (par) {
      var f = par.fav, a = par.adv;
      var difM = (temMarcas && f.handicapM !== null && a.handicapM !== null) ? (f.handicapM - a.handicapM) : null;
      var vantDistTxt = difM === null
        ? 'Marcas em metros não informadas no card'
        : difM > 0
          ? ('+' + difM + ' m a favor de #' + f.trap + ' ' + f.nome + ' (' + f.marcaCurta + ', percorre ' + f.distEfetiva + ' m vs ' + a.marcaCurta + ', ' + a.distEfetiva + ' m)')
          : difM < 0
            ? ('#' + a.trap + ' ' + a.nome + ' larga ' + Math.abs(difM) + ' m à frente (' + a.marcaCurta + ', ' + a.distEfetiva + ' m), exigindo ultrapassagem de #' + f.trap + ' (' + f.marcaCurta + ', ' + f.distEfetiva + ' m)')
            : ('Mesma marca de largada (' + f.marcaCurta + ' · ambos percorrem ' + f.distEfetiva + ' m)');

      var compensadoLargada = !!(difM !== null && difM >= 4 && f.nivelNumerico !== null && a.nivelNumerico !== null && f.nivelNumerico > a.nivelNumerico);

      var avFav = recInfo.avaliacoes.find(function (x) { return x.trap === f.trap; });
      var avAdv = recInfo.avaliacoes.find(function (x) { return x.trap === a.trap; });
      var riscosFav = dinamica.riscoPorTrap[f.trap] || [];
      var riscosAdv = dinamica.riscoPorTrap[a.trap] || [];

      var dinTxt;
      if (compensadoLargada) {
        dinTxt = 'Embora #' + a.trap + ' possua categoria superior (' + a.categoriaCodigo + ' vs ' + f.categoriaCodigo + '), #' + f.trap +
          ' recebe +' + difM + ' m de vantagem e larga com menos tráfego à frente, obrigando #' + a.trap + ' a ultrapassar o pelotão nas curvas.';
      } else if (difM !== null && difM < 0) {
        dinTxt = '#' + f.trap + ' larga ' + Math.abs(difM) + ' m atrás, mas supera #' + a.trap + ' em ritmo líquido projetado (' +
          fmtT(f.tempoLiquidoProjetado) + ' vs ' + fmtT(a.tempoLiquidoProjetado) + ')' +
          (a.perfilCodigo === 'PERDEDOR_POSICOES' ? ' e encontra #' + a.trap + ' vulnerável no terço final.' : ' com espaço viável de aproximação.');
      } else {
        dinTxt = '#' + f.trap + ' combina melhor tempo líquido projetado (' + fmtT(f.tempoLiquidoProjetado) + ' vs ' + fmtT(a.tempoLiquidoProjetado) +
          ') e posição estratégica compatível no escalonamento.';
      }

      var capUltTxt = difM !== null && difM < 0
        ? (avFav ? avFav.conclusao : f.capacidadeRecuperacao)
        : (avAdv ? ('Adversário #' + a.trap + ': ' + avAdv.conclusao) : a.capacidadeRecuperacao);

      var interfPartes = [];
      if (riscosAdv.length) interfPartes.push('#' + a.trap + ' exposto a ' + riscosAdv[0]);
      if (riscosFav.length) interfPartes.push('Atenção em #' + f.trap + ': ' + riscosFav[0]);
      if (dinamica.terceirosInterferentes.length) {
        interfPartes.push('Terceiros no percurso podem gerar tráfego nas curvas intermediárias');
      }
      var interfTxt = interfPartes.length ? interfPartes.join('; ') + '.' : 'Sem cruzamento direto severo mapeado entre as linhas dos dois.';

      var dadosBons = !f.dadosFracos && !a.dadosFracos && temMarcas;
      var grauConf = (!temMarcas || par.p < 0.58 || (!dadosBons && par.p < 0.64) || riscosFav.some(function (r) { return /bloqueio interno/.test(r); }))
        ? 'Baixo'
        : (par.p >= 0.67 && dadosBons && !riscosFav.length)
          ? 'Alto'
          : 'Médio';

      var justTxt = '#' + f.trap + ' ' + f.nome + ' à frente de #' + a.trap + ' ' + a.nome + ' (probabilidade estimada ' + fmtPct(par.p) +
        ', odd justa ' + fmtOdd(1 / Math.max(0.01, par.p)) + '): ' +
        (compensadoLargada
          ? 'oportunidade típica de HP em que a vantagem de largada (+' + difM + ' m) e a corrida mais limpa superam a diferença teórica de categoria.'
          : difM !== null && difM < 0
            ? 'capacidade real de buscar os ' + Math.abs(difM) + ' m diante de ritmo superior e vulnerabilidade do alvo.'
            : 'superioridade no conjunto categoria + distância efetiva + dinâmica de curva.');

      return {
        escolhido: { trap: f.trap, dogId: f.dogId, nome: f.nome, categoria: f.categoria, marcaTxt: f.marcaCurta },
        adversario: { trap: a.trap, dogId: a.dogId, nome: a.nome, categoria: a.categoria, marcaTxt: a.marcaCurta },
        trapsTxt: 'Trap ' + f.trap + ' vs Trap ' + a.trap,
        categoriasTxt: '#' + f.trap + ': ' + f.categoria + ' × #' + a.trap + ': ' + a.categoria,
        vantagemDistanciaTxt: vantDistTxt,
        vantagemM: difM,
        compensadoPelaLargada: compensadoLargada,
        dinamicaConfronto: dinTxt,
        capacidadeUltrapassagem: capUltTxt,
        possibilidadeInterferencia: interfTxt,
        justificativa: justTxt,
        probabilidade: arred2(par.p),
        probabilidadeFmt: fmtPct(par.p),
        oddJusta: arred2(1 / Math.max(0.01, par.p)),
        grauConfianca: grauConf
      };
    });
  }

  /** Seleciona o Top 3 final sem forçar 3 nomes quando os dados ou a clareza da corrida não sustentarem (Seção 10). */
  function selecionarTop3Hp(ordClassificacao, dinamica, temMarcas) {
    if (!temMarcas) {
      return {
        selecoes: [],
        notaNaoForcado: 'Nenhuma seleção final de Top 3 foi forçada porque as marcas de handicap (metros de largada) ainda não constam no card.'
      };
    }

    var candidatos = ordClassificacao.slice(0, 3).filter(function (f, idx) {
      if (idx === 0) return !f.dadosFracos || f.pTop3 >= 0.48;
      if (idx === 1) return f.pTop3 >= 0.44 && !(f.dadosFracos && f.pTop3 < 0.52);
      // 3ª vaga: não força quando probabilidade de pódio é muito pulverizada ou há bloqueio interno grave com dados fracos
      var temBlk = (dinamica.riscoPorTrap[f.trap] || []).some(function (r) { return /bloqueio interno/.test(r); });
      if (f.pTop3 < 0.42) return false;
      if (f.dadosFracos && (f.pTop3 < 0.52 || temBlk)) return false;
      return true;
    });

    var selecoes = candidatos.map(function (f) {
      var riscos = dinamica.riscoPorTrap[f.trap] || [];
      var vantPrincipal = f.handicapM !== null && f.handicapM >= 10
        ? ('Vantagem frontal de ' + f.marcaCurta + ' (percorre só ' + f.distEfetiva + ' m) com saída em pista limpa')
        : f.handicapM === 0
          ? ('Superioridade técnica (' + f.categoria + ') e ritmo líquido competitivo mesmo largando do scratch')
          : ('Equilíbrio entre marca intermediária (' + f.marcaCurta + ', ' + f.distEfetiva + ' m) e ritmo consistente (' + fmtT(f.tempoLiquidoProjetado) + ')');
      var riscoPrincipal = riscos.length
        ? riscos[0]
        : f.handicapM === 0
          ? 'Precisa negociar tráfego de todos os galgos escalonados à frente nas curvas'
          : f.perfilCodigo === 'PERDEDOR_POSICOES'
            ? 'Queda de rendimento nos metros finais sob pressão'
            : 'Sensível a eventual aperto na entrada da 1ª curva';

      return {
        trap: f.trap,
        dogId: f.dogId,
        nome: f.nome,
        categoria: f.categoria,
        distanciaLargada: f.distanciaLargadaTxt,
        pTop3: f.pTop3,
        pVencer: f.pVencer,
        principalVantagem: vantPrincipal,
        principalRisco: riscoPrincipal,
        justificativa: 'Chance estimada de Top 3 em ' + fmtPct(f.pTop3) + ' (vitória ' + fmtPct(f.pVencer) + '): ' + f.motivoClassificacao
      };
    });

    var nota = null;
    if (selecoes.length < 3) {
      nota = selecoes.length === 0
        ? 'Dados históricos insuficientes nos participantes para sustentar seleções confiáveis de Top 3.'
        : ('Apenas ' + selecoes.length + (selecoes.length === 1 ? ' seleção foi mantida' : ' seleções foram mantidas') +
           ': as demais vagas estão pulverizadas ou sob risco elevado de congestionamento/amostra curta, sem forçar 3 nomes.');
    }

    return { selecoes: selecoes, notaNaoForcado: nota };
  }

  /** Formata o relatório copiável na ordem estrita das 10 seções obrigatórias (Seção 11). */
  function formatarTextoProtocoloHp(corrida, rel) {
    var L = [];
    var regTxt = corrida.pais === 'IRE' ? 'IRLANDA' : 'UK';
    L.push('=== ANÁLISE TÉCNICA DE CORRIDA HP (HANDICAP — ' + regTxt + ') ===');
    L.push((corrida.pista || 'Pista') + (corrida.numero ? ' · Corrida ' + corrida.numero : '') +
      (corrida.hora ? ' · ' + corrida.hora : '') + ' · ' + (corrida.distancia ? corrida.distancia + ' m' : 'distância n/d') + ' · Grade ' + (corrida.grade || 'HP'));
    L.push('');

    L.push('1. RESUMO TÉCNICO DA CORRIDA');
    rel.resumoTecnico.paragrafos.forEach(function (p) { L.push('- ' + p); });
    L.push('- Regra cronométrica: ' + rel.resumoTecnico.regraTempos);
    if (rel.resumoTecnico.incertezas.length) {
      L.push('- Limitações e dados ausentes: ' + rel.resumoTecnico.incertezas.join(' '));
    }

    L.push('');
    L.push('2. TABELA COMPARATIVA DOS GALGOS');
    rel.tabelaComparativa.forEach(function (g) {
      L.push('T' + g.trap + ' ' + g.nome + ' | Cat: ' + g.categoria + ' | Largada: ' + g.distanciaLargadaTxt +
        ' | Perfil: ' + g.perfilCorrida + ' | Curvas: ' + g.tendenciaCurvas + ' | Top 3: ' + g.chanceTop3);
      L.push('   Largada: ' + g.capacidadeLargada + ' | Recuperação: ' + g.capacidadeRecuperacao);
      L.push('   + Fortes: ' + g.pontosFortes + ' | - Fracos: ' + g.pontosFracos);
      L.push('   ! Interferências: ' + g.possiveisInterferencias);
    });

    L.push('');
    L.push('3. ANÁLISE DA DINÂMICA E POSSÍVEIS ENROSCOS');
    rel.dinamicaEnroscos.interacoes.forEach(function (x) { L.push('- ' + x); });
    rel.dinamicaEnroscos.enroscos.forEach(function (e) { L.push('- [Enrosco — ' + e.onde + '] ' + e.descricao); });
    rel.dinamicaEnroscos.espacoLivre.forEach(function (el) { L.push('- [Espaço livre] ' + el); });
    rel.dinamicaEnroscos.terceirosInterferentes.forEach(function (t) { L.push('- [Interferência de terceiros] ' + t); });

    L.push('');
    L.push('4. ANÁLISE DE CATEGORIA E DISTÂNCIA');
    L.push('- Categoria mais forte: ' + rel.categoriaDistancia.categoriaMaisForte);
    L.push('- Categoria mais inferior: ' + rel.categoriaDistancia.categoriaMaisInferior);
    L.push('- Diferença de nível: ' + rel.categoriaDistancia.diferencaNiveis);
    L.push('- Mais próximo da chegada: ' + rel.categoriaDistancia.maisProximoChegada);
    L.push('- Maior distância a percorrer: ' + rel.categoriaDistancia.maiorDistancia);
    L.push('- Compensação categoria × handicap: ' + rel.categoriaDistancia.compensacaoInferiores);

    L.push('');
    L.push('5. CAPACIDADE DE RECUPERAÇÃO E ULTRAPASSAGEM');
    L.push('- ' + rel.recuperacaoUltrapassagem.sintese);
    rel.recuperacaoUltrapassagem.avaliacoes.forEach(function (av) {
      L.push('* #' + av.trap + ' ' + av.nome + ' (' + av.marcaTxt + ' · Viabilidade ' + av.viabilidade + '): ' + av.alvoFrenteTxt +
        '. ' + av.ritmoEAlcance + '. ' + av.espacoDisponivel + ' ' + av.conclusao);
    });

    L.push('');
    L.push('6. SIMULAÇÃO DA CORRIDA');
    L.push('- Saída e primeiros metros: ' + rel.simulacao.saidaPrimeirosMetros);
    L.push('- 1ª e 2ª curvas: ' + rel.simulacao.primeiraESegundaCurvas);
    L.push('- Recuperação e curvas finais: ' + rel.simulacao.curvasFinaisERecuperacao);
    L.push('- Reta final: ' + rel.simulacao.trechoFinal);
    L.push('- Quem pode perder posições: ' + rel.simulacao.quemPerdePosicoes);
    L.push('- Quem pode ser prejudicado: ' + rel.simulacao.quemPodeSerPrejudicado);
    L.push('- Candidatos a surpreender no Top 3: ' + rel.simulacao.quemPodeSurpreenderTop3);
    L.push('- ' + rel.simulacao.cenarioAlternativo);

    L.push('');
    L.push('7. CLASSIFICAÇÃO PREVISTA');
    rel.classificacaoPrevista.forEach(function (cl) {
      L.push(cl.posicao + 'º — Trap ' + cl.trap + ' — ' + cl.nome + ' (' + cl.categoria + ' · ' + cl.marcaTxt +
        (cl.tempoLiquidoProjetado ? ' · proj. líquida ' + fmtT(cl.tempoLiquidoProjetado) : '') + ') — ' + cl.motivo);
    });

    L.push('');
    L.push('8. MELHORES AVBs (HEAD-TO-HEAD)');
    if (!rel.avbs.length) {
      L.push('- Dados insuficientes para recomendar confronto direto com margem técnica clara.');
    } else {
      rel.avbs.forEach(function (av) {
        L.push('* Escolha: #' + av.escolhido.trap + ' ' + av.escolhido.nome + ' vence #' + av.adversario.trap + ' ' + av.adversario.nome +
          ' (' + av.trapsTxt + ' | Confiança: ' + av.grauConfianca + ' | Prob. estimada: ' + av.probabilidadeFmt + ')');
        L.push('  - Categorias: ' + av.categoriasTxt);
        L.push('  - Vantagem de distância: ' + av.vantagemDistanciaTxt);
        L.push('  - Dinâmica e ultrapassagem: ' + av.dinamicaConfronto + ' ' + av.capacidadeUltrapassagem);
        L.push('  - Interferências: ' + av.possibilidadeInterferencia);
        L.push('  - Justificativa: ' + av.justificativa);
      });
    }

    L.push('');
    L.push('9. TOP 3 — SELEÇÕES FINAIS');
    rel.top3.selecoes.forEach(function (s, idx) {
      L.push((idx + 1) + ') Trap ' + s.trap + ' — ' + s.nome + ' (Cat: ' + s.categoria + ' | Largada: ' + s.distanciaLargada + ')');
      L.push('   + Principal vantagem: ' + s.principalVantagem);
      L.push('   ! Principal risco: ' + s.principalRisco);
      L.push('   > Justificativa: ' + s.justificativa);
    });
    if (rel.top3.notaNaoForcado) {
      L.push('- Nota de rigor: ' + rel.top3.notaNaoForcado);
    }

    L.push('');
    L.push('10. PRINCIPAIS RISCOS E POSSÍVEIS SURPRESAS');
    rel.riscosESurpresas.riscosPrincipais.forEach(function (r) { L.push('- Risco: ' + r); });
    rel.riscosESurpresas.possiveisSurpresas.forEach(function (s) { L.push('- Possível surpresa: ' + s); });
    L.push('- Nota metodológica: ' + rel.riscosESurpresas.fatosVsHipoteses);

    return L.join('\n');
  }

  /** Executa a análise técnica completa de corrida HP (Handicap) para Reino Unido e Irlanda. */
  function protocoloHp(corrida, analise, prot, acesso, opcoes) {
    if (!ehCorridaHp(corrida) || !analise || !analise.ok) return null;
    acesso = acesso && typeof acesso === 'object' ? acesso : {};
    var distNominal = u.num(corrida.distancia);
    var corPorTrap = {};
    (Array.isArray(corrida.corredores) ? corrida.corredores : []).forEach(function (cr) {
      if (cr && cr.trap) corPorTrap[cr.trap] = cr;
    });

    var ativosAn = (analise.caes || []).filter(function (d) { return !d.fora; });
    if (!ativosAn.length) return null;

    var marcasValidas = [];
    ativosAn.forEach(function (d) {
      var cr = corPorTrap[d.trap];
      var hm = typeof d.handicapM === 'number' && isFinite(d.handicapM) ? d.handicapM
        : (cr && typeof cr.handicapM === 'number' && isFinite(cr.handicapM) && cr.handicapM >= 0 ? cr.handicapM : null);
      if (hm !== null) marcasValidas.push(hm);
    });
    var temMarcas = marcasValidas.length >= 2 &&
      Math.max.apply(null, marcasValidas) > 0 &&
      Math.max.apply(null, marcasValidas) !== Math.min.apply(null, marcasValidas);

    // 1. Constrói ficha técnica HP de cada participante ativo
    var fichas = ativosAn.map(function (d) {
      var cr = corPorTrap[d.trap] || null;
      var runsBrutas = (d.dogId && typeof acesso.runsDe === 'function') ? (acesso.runsDe(d.dogId) || []) : [];
      var runsAnt = runsBrutas.filter(function (r) {
        if (!r) return false;
        if (corrida.id && r.raceId && String(r.raceId) === String(corrida.id)) return false;
        if (typeof corrida.inicio === 'number' && typeof r.inicio === 'number') return r.inicio < corrida.inicio;
        if (corrida.data && r.data) return r.data < corrida.data;
        return true;
      });

      var hm = typeof d.handicapM === 'number' && isFinite(d.handicapM) ? d.handicapM
        : (cr && typeof cr.handicapM === 'number' && isFinite(cr.handicapM) && cr.handicapM >= 0 ? cr.handicapM : null);
      var distEf = (temMarcas && hm !== null && distNominal && distNominal > hm) ? (distNominal - hm) : distNominal;
      var marcaCurta = temMarcas && hm !== null ? formatarMarcaCurta(hm) : 'Marca não informada';
      var distLargTxt = temMarcas && hm !== null
        ? (marcaCurta + (distEf ? ' · percorre ' + distEf + ' m' : ''))
        : ('Marca pendente' + (distNominal ? ' (distância base ' + distNominal + ' m)' : ''));

      var catInfo = inferirCategoriaReal(corrida, cr, runsAnt);
      var perfInfo = analisarPerfilIndividualHp(corrida, d, cr, runsAnt);
      var muCheia = typeof d.muDistCheia === 'number' && isFinite(d.muDistCheia) ? d.muDistCheia : (temMarcas ? null : d.mu);
      var muLiq = typeof d.mu === 'number' && isFinite(d.mu) ? d.mu : null;

      return {
        trap: d.trap,
        dogId: d.dogId || null,
        nome: d.nome || ('Trap ' + d.trap),
        dadosFracos: !!d.dadosFracos,
        nComp: d.nComp || 0,
        categoria: catInfo.rotulo,
        categoriaCodigo: catInfo.codigo || 'HP',
        nivelNumerico: catInfo.nivel,
        fonteCategoria: catInfo.fonte,
        handicapM: temMarcas ? hm : null,
        marcaCurta: marcaCurta,
        distEfetiva: distEf,
        distanciaLargadaTxt: distLargTxt,
        tempoEquivDistCheia: muCheia,
        tempoLiquidoProjetado: muLiq,
        perfilCodigo: perfInfo.perfilCodigo,
        perfilBase: perfInfo.perfilBase,
        perfilCorrida: perfInfo.perfilCorrida,
        inconstante: perfInfo.inconstante,
        tendenciaCodigo: perfInfo.tendenciaCodigo,
        tendenciaCurvas: perfInfo.tendenciaCurvas,
        capacidadeLargada: perfInfo.capacidadeLargada,
        capacidadeRecuperacao: perfInfo.capacidadeRecuperacao,
        nivelRecuperacao: perfInfo.nivelRecuperacao,
        comprovacaoDistancia: perfInfo.comprovacaoDistancia,
        estatHp: perfInfo.estatHp,
        metricas: perfInfo.metricas,
        pVencer: d.pVencer || 0,
        pTop3: d.pTop3 || 0,
        rankModelo: d.rank || 99
      };
    });

    // 2. Dinâmica coletiva, bloqueios de linha e interferências
    var dinamica = mapearDinamicaEEnroscosHp(fichas, temMarcas);

    // 3. Capacidade de recuperação e ultrapassagem
    var recInfo = avaliarRecuperacaoEUltrapassagem(fichas, dinamica, temMarcas);

    // 4. Completa pontos fortes, fracos, interferências e chance real de Top 3 em cada ficha
    fichas.forEach(function (f) {
      var avRec = recInfo.avaliacoes.find(function (a) { return a.trap === f.trap; });
      var fortes = [], fracos = [];

      if (f.handicapM !== null && f.handicapM >= 10) {
        fortes.push('vantagem frontal de ' + f.handicapM + ' m (percorre ' + f.distEfetiva + ' m)');
      } else if (f.handicapM !== null && f.handicapM >= 5) {
        fortes.push('marca intermediária favorável (+' + f.handicapM + ' m)');
      }
      if (f.nivelNumerico !== null && f.nivelNumerico <= 3) {
        fortes.push('categoria graduada forte (' + f.categoriaCodigo + ')');
      }
      if (f.perfilCodigo === 'LARGADOR') fortes.push('ganha terreno logo na abertura da caixa');
      else if (f.perfilCodigo === 'RECUPERADOR') fortes.push('recupera posições nas curvas');
      else if (f.perfilCodigo === 'MANTENEDOR') fortes.push('sustenta posição e ritmo regular');
      if (f.estatHp.vitorias > 0) {
        fortes.push('experiência vitoriosa em HP (' + f.estatHp.vitorias + '/' + f.estatHp.corridas + ' vit.)');
      } else if (f.estatHp.top3 >= 2) {
        fortes.push('regular em provas HP (' + f.estatHp.top3 + '/' + f.estatHp.corridas + ' no Top 3)');
      }
      if (f.comprovacaoDistancia.provado && f.comprovacaoDistancia.corridasNaFaixa >= 3) {
        fortes.push('fôlego comprovado na distância');
      }

      if (f.perfilCodigo === 'PERDEDOR_POSICOES') fracos.push('costuma perder posições no decorrer da prova');
      if (f.inconstante) fracos.push('desempenho inconstante entre corridas');
      if (f.metricas.sAw >= 2 && f.metricas.amostraRecente >= 3) fracos.push('saídas lentas frequentes (' + f.metricas.sAw + '/' + f.metricas.amostraRecente + ')');
      if (f.handicapM === 0 && fichas.length >= 5) fracos.push('larga do scratch precisando ultrapassar o pelotão');
      if (!f.comprovacaoDistancia.provado) fracos.push(f.comprovacaoDistancia.texto.toLowerCase());
      if (f.dadosFracos) fracos.push('amostra comparável reduzida nesta pista/distância');
      if (avRec && avRec.viabilidade === 'Comprometida') {
        fracos.push(f.pTop3 >= 0.45 ? 'dificuldade para buscar a vitória contra a dianteira limpa' : 'alcance comprometido pela dinâmica/déficit');
      }

      f.listaFortes = fortes;
      f.listaFracos = fracos;
      f.pontosFortes = fortes.length ? fortes.slice(0, 3).join('; ') : 'Sem destaque técnico isolado na amostra disponível';
      f.pontosFracos = fracos.length ? fracos.slice(0, 3).join('; ') : 'Sem vulnerabilidade crônica registrada';

      var intRiscos = dinamica.riscoPorTrap[f.trap] || [];
      f.possiveisInterferencias = intRiscos.length
        ? intRiscos.join('; ')
        : (f.handicapM !== null && f.handicapM >= 10 && (!avRec || avRec.adversariosAFrente === 0)
          ? 'Baixa exposição inicial (larga à frente em pista limpa)'
          : 'Exposto ao tráfego natural das ultrapassagens nas curvas');

      if (!temMarcas) {
        f.chanceTop3 = 'Cautela (' + fmtPct(f.pTop3) + ' sem marcas)';
      } else if (f.pTop3 >= 0.56 && !f.dadosFracos) {
        f.chanceTop3 = 'Alta (' + fmtPct(f.pTop3) + ')';
      } else if (f.pTop3 >= 0.38) {
        f.chanceTop3 = 'Moderada (' + fmtPct(f.pTop3) + ')';
      } else {
        f.chanceTop3 = 'Baixa (' + fmtPct(f.pTop3) + ')';
      }
    });

    // 5. Classificação prevista do 1º ao último (coerente com o ranking líquido + dinâmica HP)
    var ordClass = fichas.slice().sort(function (a, b) {
      return a.rankModelo - b.rankModelo || b.pVencer - a.pVencer || a.trap - b.trap;
    });

    ordClass.forEach(function (f, idx) {
      var pos = idx + 1;
      var avRec = recInfo.avaliacoes.find(function (a) { return a.trap === f.trap; });
      var motivos = [];
      if (f.handicapM !== null) {
        motivos.push(f.handicapM === 0 ? 'larga do scratch (' + f.distEfetiva + ' m)' : ('recebe +' + f.handicapM + ' m (' + f.distEfetiva + ' m)'));
      }
      motivos.push('cat. ' + f.categoriaCodigo);
      motivos.push('perfil ' + f.perfilBase);
      if (f.tempoLiquidoProjetado) motivos.push('proj. líquida ' + fmtT(f.tempoLiquidoProjetado));
      if (pos <= 2 && avRec && avRec.adversariosAFrente === 0) motivos.push('beneficiado por pista limpa inicial');
      else if (pos <= 3 && avRec && avRec.viabilidade === 'Alta') motivos.push('alcance viável nas curvas');
      else if (pos >= 4 && (dinamica.riscoPorTrap[f.trap] || []).length) motivos.push(dinamica.riscoPorTrap[f.trap][0]);
      else if (pos >= 4 && avRec && avRec.viabilidade === 'Comprometida') motivos.push('dificuldade para tirar o déficit no tráfego');
      f.motivoClassificacao = motivos.join(' · ');
    });

    var classificacaoPrevista = ordClass.map(function (f, idx) {
      return {
        posicao: idx + 1,
        trap: f.trap,
        dogId: f.dogId,
        nome: f.nome,
        categoria: f.categoria,
        marcaTxt: f.marcaCurta,
        distEfetiva: f.distEfetiva,
        tempoLiquidoProjetado: f.tempoLiquidoProjetado,
        pVencer: f.pVencer,
        pTop3: f.pTop3,
        motivo: f.motivoClassificacao
      };
    });

    // 6. Análise de Categoria e Distância (Seções 2 e 3)
    var comCat = fichas.filter(function (f) { return f.nivelNumerico !== null; }).slice().sort(function (a, b) {
      return a.nivelNumerico - b.nivelNumerico || a.trap - b.trap;
    });
    var catMaisForte = comCat.length
      ? ('#' + comCat[0].trap + ' ' + comCat[0].nome + ' — ' + comCat[0].categoria + ' (' + comCat[0].marcaCurta + ')')
      : 'Sem corridas graduadas recentes suficientes para hierarquizar todos os participantes';
    var catMaisInf = comCat.length >= 2
      ? ('#' + comCat[comCat.length - 1].trap + ' ' + comCat[comCat.length - 1].nome + ' — ' + comCat[comCat.length - 1].categoria + ' (' + comCat[comCat.length - 1].marcaCurta + ')')
      : 'Amostra graduada parcial no campo';
    var difNiveisTxt = comCat.length >= 2
      ? ('Amplitude de ' + Math.max(0, Math.round((comCat[comCat.length - 1].nivelNumerico - comCat[0].nivelNumerico) * 10) / 10) +
         ' degraus na escala UK/IE (lembrando: número menor = categoria superior, ex.: ' + comCat[0].categoriaCodigo + ' acima de ' + comCat[comCat.length - 1].categoriaCodigo + ').')
      : 'Participantes concentrados em provas HP/especiais com poucas referências graduadas diretas.';

    var ordMarcas = fichas.slice().sort(function (a, b) {
      return (b.handicapM !== null ? b.handicapM : -1) - (a.handicapM !== null ? a.handicapM : -1) || a.trap - b.trap;
    });
    var maisProxTxt = temMarcas
      ? ('#' + ordMarcas[0].trap + ' ' + ordMarcas[0].nome + ' (' + ordMarcas[0].marcaCurta + ' · percorre ' + ordMarcas[0].distEfetiva + ' m)')
      : 'Marcas de largada não divulgadas no card';
    var scrLista = temMarcas ? fichas.filter(function (f) { return f.handicapM === 0; }) : [];
    var maiorDistTxt = temMarcas
      ? (scrLista.length
        ? scrLista.map(function (f) { return '#' + f.trap + ' ' + f.nome + ' (Scr · percorre ' + f.distEfetiva + ' m)'; }).join(', ')
        : ('#' + ordMarcas[ordMarcas.length - 1].trap + ' ' + ordMarcas[ordMarcas.length - 1].nome + ' (' + ordMarcas[ordMarcas.length - 1].marcaCurta + ' · percorre ' + ordMarcas[ordMarcas.length - 1].distEfetiva + ' m)'))
      : ('Distância base da prova: ' + (distNominal ? distNominal + ' m' : 'não informada'));

    var infComChance = fichas.filter(function (f) {
      return f.handicapM !== null && f.handicapM >= 8 && (f.nivelNumerico === null || f.nivelNumerico >= 6) && f.pTop3 >= 0.36 && f.perfilCodigo !== 'PERDEDOR_POSICOES';
    });
    var compInfTxt = !temMarcas
      ? 'Sem marcas publicadas não é possível validar compensação de distância para categorias inferiores.'
      : infComChance.length
        ? (infComChance.map(function (f) { return '#' + f.trap + ' ' + f.nome + ' (' + f.categoriaCodigo + ', ' + f.marcaCurta + ')'; }).join(' e ') +
           ' tem condição real de brigar pelo Top 3 graças à distância reduzida e pista limpa inicial — vantagem posicional de handicap, não superioridade técnica bruta.')
        : 'Os galgos das categorias mais baixas na frente apresentam limitação de sustentação ou folga curta em metros diante dos perseguidores.';

    var alertaTempos = 'Em corridas HP, nunca compare tempos brutos (RunTime) de distâncias efetivas diferentes como equivalentes: o CalTm oficial normaliza 0,08 s por metro de handicap, e a projeção líquida deste relatório já desconta a distância real percorrida (' +
      (temMarcas ? (ordMarcas[0].distEfetiva + ' m a ' + ordMarcas[ordMarcas.length - 1].distEfetiva + ' m') : (distNominal ? distNominal + ' m' : 'distância variável')) + ') somada ao custo de tráfego.';

    // 7. Simulação, AVBs, Top 3 e Riscos/Surpresas
    var simulacao = simularCenarioCorridaHp(fichas, dinamica, recInfo, ordClass, temMarcas);
    var fichasPorTrap = {};
    fichas.forEach(function (f) { fichasPorTrap[f.trap] = f; });
    var avbs = selecionarMelhoresAvbsHp(fichasPorTrap, ordClass, analise, dinamica, recInfo, temMarcas);
    var top3 = selecionarTop3Hp(ordClass, dinamica, temMarcas);

    var incertezas = [];
    if (!temMarcas) incertezas.push('As marcas de handicap em metros não constam no card atual.');
    var semCatN = fichas.filter(function (f) { return f.fonteCategoria === 'sem_dados'; }).length;
    if (semCatN > 0) incertezas.push(semCatN + (semCatN === 1 ? ' galgo sem corrida graduada registrada.' : ' galgos sem corrida graduada registrada.'));
    var semPerfilN = fichas.filter(function (f) { return f.perfilCodigo === 'SEM_DADOS'; }).length;
    if (semPerfilN > 0) incertezas.push(semPerfilN + (semPerfilN === 1 ? ' participante com amostra curta para confirmar perfil de curvas.' : ' participantes com amostra curta para confirmar perfil de curvas.'));
    var dadosFracosN = fichas.filter(function (f) { return f.dadosFracos; }).length;
    if (dadosFracosN > 0) incertezas.push(dadosFracosN + (dadosFracosN === 1 ? ' participante com menos corridas comparáveis na pista.' : ' participantes com menos corridas comparáveis na pista.'));

    var riscosPrincipais = [];
    dinamica.enroscos.forEach(function (e) { riscosPrincipais.push(e.descricao); });
    if (incertezas.length) riscosPrincipais.push('Incerteza de amostra: ' + incertezas.join(' '));
    if (!riscosPrincipais.length) {
      riscosPrincipais.push('Tráfego natural de corrida escalonada nas curvas 2 e 3 quando o pelotão se comprime.');
    }

    var possiveisSurpresas = [];
    if (simulacao.quemPodeSurpreenderTop3 && !/^Sem azarão/.test(simulacao.quemPodeSurpreenderTop3)) {
      possiveisSurpresas.push(simulacao.quemPodeSurpreenderTop3);
    }
    possiveisSurpresas.push(simulacao.cenarioAlternativo);

    var resumoParagrafos = [
      (corrida.pista || 'Pista') + (corrida.numero ? ' · Corrida ' + corrida.numero : '') + ' · ' +
        (distNominal ? distNominal + ' m' : 'distância n/d') + ' · Handicap (' + (corrida.pais === 'IRE' ? 'Irlanda' : 'Reino Unido') + ') com ' +
        fichas.length + ' participantes ativos.',
      temMarcas
        ? ('Escalonamento de largada vai de ' + ordMarcas[0].marcaCurta + ' (#' + ordMarcas[0].trap + ' ' + ordMarcas[0].nome + ', percorre ' + ordMarcas[0].distEfetiva + ' m) até ' +
           ordMarcas[ordMarcas.length - 1].marcaCurta + ' (#' + ordMarcas[ordMarcas.length - 1].trap + ' ' + ordMarcas[ordMarcas.length - 1].nome + ', percorre ' + ordMarcas[ordMarcas.length - 1].distEfetiva + ' m).')
        : 'Atenção: corrida classificada como Handicap (HP), porém sem marcas individuais em metros publicadas no card até o momento.',
      'Cenário-chave: ' + (dinamica.enroscos.length ? dinamica.enroscos[0].descricao : recInfo.sintese)
    ];

    var relatorioHp = {
      ok: true,
      temMarcasConhecidas: temMarcas,
      resumoTecnico: {
        identificacao: {
          pista: corrida.pista || '–',
          pais: corrida.pais === 'IRE' ? 'IRE' : 'GB',
          numero: corrida.numero || null,
          hora: corrida.hora || null,
          distancia: distNominal,
          grade: corrida.grade || 'HP',
          participantes: fichas.length
        },
        paragrafos: resumoParagrafos,
        regraTempos: alertaTempos,
        incertezas: incertezas
      },
      tabelaComparativa: fichas,
      dinamicaEnroscos: dinamica,
      categoriaDistancia: {
        categoriaMaisForte: catMaisForte,
        categoriaMaisInferior: catMaisInf,
        diferencaNiveis: difNiveisTxt,
        maisProximoChegada: maisProxTxt,
        maiorDistancia: maiorDistTxt,
        compensacaoInferiores: compInfTxt,
        alertaComparacaoTempos: alertaTempos
      },
      recuperacaoUltrapassagem: recInfo,
      simulacao: simulacao,
      classificacaoPrevista: classificacaoPrevista,
      avbs: avbs,
      top3: top3,
      riscosESurpresas: {
        riscosPrincipais: riscosPrincipais,
        possiveisSurpresas: possiveisSurpresas,
        fatosVsHipoteses: 'Fatos observados: categorias graduadas anteriores, marcas em metros, splits, remarks e tempos normalizados (CalTm). Hipóteses da simulação: pontos de encontro nas curvas e eventuais bloqueios de trajetória. A confiança reflete apenas a qualidade dos dados disponíveis.'
      },
      textoFormatado: ''
    };

    relatorioHp.textoFormatado = formatarTextoProtocoloHp(corrida, relatorioHp);
    return relatorioHp;
  }

  G.motor.ehCorridaHp = ehCorridaHp;
  G.motor.protocoloHp = protocoloHp;
})(typeof window !== 'undefined' ? (window.G = window.G || {}) : (globalThis.G = globalThis.G || {}));
