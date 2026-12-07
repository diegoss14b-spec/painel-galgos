/* Tela "Ficha do galgo": idade, evolução dos tempos, onde rende mais e histórico completo. */
(function (G) {
  'use strict';
  var h = G.h, c = G.c, f = G.fmt, u = G.util;

  var CORES_PELO = {
    BK: 'preto', BD: 'tigrado', BE: 'azul', F: 'fulvo', FW: 'fulvo', W: 'branco', DUN: 'baio',
    WBK: 'branco e preto', BKW: 'preto e branco',
    WBD: 'branco e tigrado', BDW: 'tigrado e branco',
    WBE: 'branco e azul', BEW: 'azul e branco',
    WF: 'branco e fulvo', WFW: 'branco e fulvo', FBW: 'fulvo e branco',
    DKBD: 'tigrado escuro', LTBD: 'tigrado claro',
    BKBD: 'preto e tigrado', BDBK: 'tigrado e preto',
    BEF: 'azul e fulvo', BEBD: 'azul e tigrado'
  };

  var NOME_FAIXA = {
    filhote: 'filhote (menos de 2 anos)',
    jovem: 'jovem (2 a 2 anos e meio)',
    auge: 'no auge (2 anos e meio a 4 anos)',
    veterano: 'veterano (4 anos ou mais)'
  };
  var CURTO_FAIXA = { filhote: 'filhote', jovem: 'jovem', auge: 'no auge', veterano: 'veterano' };

  var _fmtHojeUK = null;
  try {
    _fmtHojeUK = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' });
  } catch (e) {}

  function hojeUK(agoraMs) {
    if (_fmtHojeUK) {
      try {
        var p = {};
        _fmtHojeUK.formatToParts(new Date(agoraMs)).forEach(function (x) { p[x.type] = x.value; });
        return p.year + '-' + p.month + '-' + p.day;
      } catch (e) {}
    }
    return f.dataLocal(agoraMs);
  }

  function traduzirCor(cod) {
    if (!cod) return null;
    var limpo = String(cod).toUpperCase().replace(/[^A-Z]/g, '');
    return CORES_PELO[limpo] || String(cod).toLowerCase();
  }

  function traduzirProblema(base) {
    var gl = (G.motor.remarks && G.motor.remarks.glossario) || [];
    for (var i = 0; i < gl.length; i++) {
      if (gl[i].token === base) return gl[i].pt.split(' (')[0];
    }
    var lido = G.motor.remarks ? G.motor.remarks.ler(base) : null;
    return (lido && lido.pt) || base;
  }

  /** Prepara os pontos de tempo calculado e seccional para a pista+distância selecionada (função pura). */
  function dadosDoGrafico(p, chavePD, muEsperado) {
    if (!p || !Array.isArray(p.runs) || !chavePD) {
      return { pistaId: null, dist: null, pontosCalc: [], pontosSplit: [], referencias: [] };
    }
    var partes = String(chavePD).split('|');
    var pid = partes[0], dist = Number(partes[1]) || 0;
    var runsPD = p.runs.filter(function (r) {
      return String(r.pistaId) === pid && r.dist === dist && r.estado !== 'nr';
    }).slice().reverse(); // ordem cronológica (mais antiga à esquerda)

    var pontosCalc = [], pontosSplit = [];
    var xAnt = -1e15;
    runsPD.forEach(function (r, idx) {
      var x = typeof r.inicio === 'number' && r.inicio > 0 ? r.inicio : (idx + 1) * 1000;
      if (x <= xAnt) x = xAnt + 1;
      xAnt = x;

      var estado = r.trial ? 'trial' : (r.leitura && r.leitura.limpa === false ? 'problema' : 'normal');
      var det = [
        r.grade || (r.trial ? 'Trial' : null),
        r.trap ? 'T' + r.trap : null,
        r.pos ? r.pos + 'º' : (r.posTxt || null),
        r.obs || null
      ].filter(Boolean).join(' · ');
      var rotX = f.data(r.data);

      if (r.estado === 'correu' && typeof r.calc === 'number' && r.calc > 0) {
        pontosCalc.push({ x: x, y: r.calc, rotuloX: rotX, detalhe: det, estado: estado });
      }
      if (typeof r.split === 'number' && r.split > 0) {
        pontosSplit.push({ x: x, y: r.split, rotuloX: rotX, detalhe: det, estado: estado });
      }
    });

    var referencias = [];
    if (typeof muEsperado === 'number' && isFinite(muEsperado) && muEsperado > 0) {
      referencias.push({ y: muEsperado, rotulo: 'tempo esperado ' + f.tempo(muEsperado) });
    }
    return { pistaId: pid, dist: dist, pontosCalc: pontosCalc, pontosSplit: pontosSplit, referencias: referencias };
  }

  /** Gera uma frase-resumo honesta sobre idade × desempenho, exigindo >= 5 corridas na faixa para afirmar. */
  function fraseIdade(porIdade, faixaAtual) {
    var lista = Array.isArray(porIdade) ? porIdade : [];
    var firmes = lista.filter(function (x) {
      return x && x.n >= 5 && typeof x.calcMedioRel === 'number' && isFinite(x.calcMedioRel);
    });
    if (!firmes.length) {
      return 'Ainda há poucas corridas por faixa de idade (menos de 5 com tempo comparável) para afirmar em que fase ele rendeu melhor.';
    }
    var nomeCurto = function (fx) { return fx === 'auge' ? 'no auge' : 'como ' + (CURTO_FAIXA[fx] || fx); };
    if (firmes.length === 1) {
      var u0 = firmes[0];
      return 'Só há amostra firme (5 ou mais corridas) ' + nomeCurto(u0.faixa) + ', com ' + u0.n + ' corridas e ' + f.pct(u0.n ? u0.vit / u0.n : 0) + ' de vitórias; falta histórico em outras fases para comparar.';
    }
    var melhor = firmes.slice().sort(function (a, b) { return a.calcMedioRel - b.calcMedioRel; })[0];
    var atual = faixaAtual ? firmes.filter(function (x) { return x.faixa === faixaAtual; })[0] : firmes[firmes.length - 1];
    if (!atual) atual = firmes[firmes.length - 1];

    if (atual.faixa === melhor.faixa) {
      if (atual.calcMedioRel <= -0.04) {
        return 'Vive a sua fase mais rápida ' + nomeCurto(atual.faixa) + ': corre em média ' + Math.abs(atual.calcMedioRel).toFixed(2) + ' s abaixo do seu tempo mediano (' + atual.n + ' corridas).';
      }
      return 'Mantém tempos regulares entre as faixas com 5 ou mais corridas, com leve vantagem ' + nomeCurto(melhor.faixa) + ' (' + melhor.n + ' corridas).';
    }
    var dif = atual.calcMedioRel - melhor.calcMedioRel;
    if (dif >= 0.08) {
      return 'Rendeu melhor ' + nomeCurto(melhor.faixa) + '; ' + nomeCurto(atual.faixa) + ' está em média ' + dif.toFixed(2) + ' s mais lento (' + atual.n + ' corridas na fase atual).';
    }
    return 'Os tempos médios ' + nomeCurto(melhor.faixa) + ' e ' + nomeCurto(atual.faixa) + ' estão próximos (diferença de ' + dif.toFixed(2) + ' s em ' + atual.n + ' corridas recentes).';
  }

  var cachePerfil = { chave: '', valor: null };
  function obterPerfil(id) {
    var agora = Date.now();
    var ch = id + ':' + G.estado.versaoDados + ':' + Math.floor(agora / 30000);
    if (cachePerfil.chave !== ch) {
      cachePerfil.chave = ch;
      cachePerfil.valor = G.motor.perfil(id, {
        cao: G.banco.cao,
        runsDe: G.banco.runsDe,
        pista: G.banco.pista,
        corridas: function () {
          return Object.keys(G.banco.dados.corridas).map(function (k) { return G.banco.dados.corridas[k]; });
        },
        agora: agora
      });
    }
    return cachePerfil.valor;
  }

  function render(ctx) {
    var id = ctx.args && ctx.args[0] ? String(ctx.args[0]) : '';
    var p = id ? obterPerfil(id) : null;
    var migalha = h('a', { href: G.url('galgos') }, '← Galgos');

    if (!p) {
      return {
        titulo: 'Galgo não encontrado',
        migalha: migalha,
        corpo: c.vazio('Este galgo não está no painel',
          'Ele pode ainda não ter sido capturado ou o endereço está incompleto. Veja a lista de todos os galgos guardados.',
          h('a', { class: 'btn btn--primario', href: G.url('galgos') }, 'Ir para a lista de galgos'))
      };
    }

    var cao = p.cao;
    var hoje = hojeUK(Date.now());
    var idadeHoje = cao.nascimento ? u.idadeMeses(cao.nascimento, hoje) : null;
    var faixaHoje = G.motor.faixaEtaria(idadeHoje);

    var acoes = [];
    if (G.ponte && typeof G.ponte.linkCao === 'function') {
      var lkCao = G.ponte.linkCao(cao.id, p.proximaCorrida && p.proximaCorrida.corrida,
        cao.completo ? 'Abrir página individual no site ↗' : 'Capturar carreira completa no site ↗', 'btn');
      if (lkCao) acoes.push(lkCao);
    }
    if (p.proximaCorrida && p.proximaCorrida.corrida) {
      var pc = p.proximaCorrida.corrida;
      acoes.push(h('a', { class: 'btn btn--primario', href: G.url('corrida', pc.id) },
        'Próxima corrida: ' + (pc.pista || 'Corrida') + ' ' + f.hora(pc.inicio)));
    }

    // Linha de fatos com destaque para a idade
    var sexoTxt = cao.sexo === 'D' ? 'macho' : cao.sexo === 'B' ? 'fêmea' : null;
    var filiacao = cao.pai || cao.mae ? (cao.pai || '?') + ' × ' + (cao.mae || '?') : null;
    var linhaFatos = h('div', { class: 'linha' },
      idadeHoje !== null ? h('span', { class: 'chip chip--info', title: (c.FAIXAS && c.FAIXAS[faixaHoje]) || '' },
        c.idade(idadeHoje, faixaHoje), faixaHoje ? ' · ' + (CURTO_FAIXA[faixaHoje] || faixaHoje) : null) : null,
      sexoTxt ? h('span', { class: 'forte' }, sexoTxt) : null,
      cao.cor ? h('span', { class: 'mudo' }, traduzirCor(cao.cor)) : null,
      cao.nascimento ? h('span', { class: 'mudo' }, 'nasc. ' + f.data(cao.nascimento, true)) : null,
      filiacao ? h('span', { class: 'mudo', title: 'Pai × mãe' }, filiacao) : null,
      cao.treinador ? h('span', { class: 'mudo' }, 'treinador ' + cao.treinador) : null,
      cao.sexo === 'B' && cao.cio ? c.chip('cio em ' + f.data(cao.cio, true), 'info', 'Última data de cio informada pelo site') : null,
      h('span', { style: { 'margin-left': 'auto' } },
        cao.completo
          ? c.chip('ficha completa', 'bom', 'Histórico de vida completo capturado da ficha do galgo no site')
          : c.chip('só as últimas corridas', 'contorno', 'Abrir a ficha deste galgo no site traz o histórico completo de vida'))
    );

    var pdPrincipal = p.porPistaDist[0] || null;
    var tiles = c.tiles([
      { rotulo: 'Corridas oficiais', valor: String(p.resumo.corridas), nota: p.resumo.trials ? '+ ' + p.resumo.trials + (p.resumo.trials === 1 ? ' trial' : ' trials') : 'sem trials guardados' },
      { rotulo: 'Vitórias', valor: String(p.resumo.vitorias), sufixo: p.resumo.corridas ? '(' + f.pct(p.resumo.pVit) + ')' : null, nota: p.resumo.corridas ? 'em ' + p.resumo.corridas + ' corridas' : 'sem corridas oficiais' },
      { rotulo: 'Top 3', valor: String(p.resumo.top3), sufixo: p.resumo.corridas ? '(' + f.pct(p.resumo.pTop3) + ')' : null, nota: 'chegadas entre 1º e 3º' },
      { rotulo: 'Melhor tempo', valor: pdPrincipal && pdPrincipal.melhor ? f.tempo(pdPrincipal.melhor) : '–', nota: pdPrincipal ? pdPrincipal.pista + ' ' + pdPrincipal.dist + ' m (' + pdPrincipal.n + ' corridas)' : 'sem tempo calculado' },
      { rotulo: 'Dias sem correr', valor: p.resumo.diasParado !== null ? String(p.resumo.diasParado) : '–', nota: p.resumo.ultima ? 'última em ' + f.data(p.resumo.ultima, true) : 'sem data recente' }
    ]);

    var corpo = [linhaFatos, tiles];

    // Seletor de pista+distância e gráficos de evolução
    var st = G.ui('galgo', { pdPorCao: {} });
    if (!st.pdPorCao || typeof st.pdPorCao !== 'object') st.pdPorCao = {};

    var chavePadrao = pdPrincipal ? (pdPrincipal.pistaId + '|' + pdPrincipal.dist) : '';
    if (p.proximaCorrida && p.proximaCorrida.corrida) {
      var cand = String(p.proximaCorrida.corrida.pistaId) + '|' + p.proximaCorrida.corrida.distancia;
      if (p.porPistaDist.some(function (x) { return (x.pistaId + '|' + x.dist) === cand; })) chavePadrao = cand;
    }
    var chaveAtual = st.pdPorCao[cao.id];
    if (!chaveAtual || !p.porPistaDist.some(function (x) { return (x.pistaId + '|' + x.dist) === chaveAtual; })) {
      chaveAtual = chavePadrao;
      st.pdPorCao[cao.id] = chaveAtual;
    }

    var muProx = null;
    if (p.proximaCorrida && p.proximaCorrida.corrida && chaveAtual) {
      var prc = p.proximaCorrida.corrida;
      var partesSel = chaveAtual.split('|');
      if (String(prc.pistaId) === partesSel[0] && Math.abs((prc.distancia || 0) - Number(partesSel[1])) <= 5) {
        var an = G.banco.analise(prc.id);
        if (an && an.ok && Array.isArray(an.caes)) {
          var dAn = an.caes.filter(function (x) { return String(x.dogId) === String(cao.id) && !x.fora; })[0];
          if (dAn && typeof dAn.mu === 'number') muProx = dAn.mu;
        }
      }
    }

    if (p.porPistaDist.length > 0) {
      var opcoesPD = p.porPistaDist.map(function (x) {
        return { valor: x.pistaId + '|' + x.dist, rotulo: x.pista + ' ' + x.dist + ' m · ' + x.n + (x.n === 1 ? ' corrida' : ' corridas') };
      });
      var dg = dadosDoGrafico(p, chaveAtual, muProx);
      var grafCalc = G.g.linha({
        titulo: 'Tempo calculado ao longo do tempo',
        sub: 'mais alto = mais rápido; cada ponto é uma corrida nesta pista e distância',
        inverterY: true,
        tituloY: 's',
        referencias: dg.referencias,
        series: [{ nome: cao.nome || 'Galgo', cor: 'var(--acento-marca)', pontos: dg.pontosCalc }]
      });
      var grafSplit = dg.pontosSplit.length >= 3 ? G.g.linha({
        titulo: 'Tempo seccional (largada)',
        sub: 'mais alto = largada mais rápida; tempo até a 1ª passagem',
        inverterY: true,
        tituloY: 's',
        series: [{ nome: 'Seccional', cor: 'var(--acento-marca)', pontos: dg.pontosSplit }]
      }) : null;

      corpo.push(c.secao('Evolução dos tempos', 'só se comparam tempos da mesma pista e distância',
        h('div', { class: 'barra-filtros' },
          c.campo('Pista e distância', c.selecao('sel-pistadist', opcoesPD, chaveAtual, function (v) { st.pdPorCao[cao.id] = v; G.atualizar(); }))),
        grafSplit ? h('div', { class: 'grade-2' }, h('div', { class: 'painel' }, grafCalc), h('div', { class: 'painel' }, grafSplit)) : h('div', { class: 'painel' }, grafCalc)
      ));
    }

    // Seção própria: Idade e desempenho
    var tabIdade = c.tabela({
      id: 'tab-idade',
      compacta: true,
      vazio: 'Sem data de nascimento ou corridas oficiais para separar por faixa de idade.',
      colunas: [
        { chave: 'faixa', rotulo: 'Fase da vida', celula: function (x) {
          return h('span', { class: x.faixa === faixaHoje ? 'forte' : null }, NOME_FAIXA[x.faixa] || x.faixa, x.faixa === faixaHoje ? ' (atual)' : null);
        } },
        { chave: 'n', rotulo: 'Corridas', classe: 'num', valor: function (x) { return x.n; }, celula: function (x) { return String(x.n); } },
        { chave: 'vit', rotulo: 'Vitórias', classe: 'num', valor: function (x) { return x.n ? x.vit / x.n : 0; }, celula: function (x) { return x.vit + ' (' + f.pct(x.n ? x.vit / x.n : 0) + ')'; } },
        { chave: 'top3', rotulo: 'Top 3', classe: 'num', valor: function (x) { return x.n ? x.top3 / x.n : 0; }, celula: function (x) { return x.top3 + ' (' + f.pct(x.n ? x.top3 / x.n : 0) + ')'; } },
        { chave: 'rel', rotulo: 'Tempo vs o normal dele', classe: 'num',
          dica: 'Diferença média para a mediana do próprio galgo na mesma pista e distância (só grupos com 3+ corridas). Negativo = mais rápido que o normal dele.',
          valor: function (x) { return x.calcMedioRel; },
          celula: function (x) { return x.calcMedioRel === null ? h('span', { class: 'fraco' }, '–') : f.delta(x.calcMedioRel, 2) + ' s'; } }
      ],
      linhas: p.porIdade
    });
    corpo.push(c.secao('Idade e desempenho', 'como os resultados mudaram conforme a idade',
      h('div', { class: 'painel pilha' },
        h('p', { class: 'mudo' }, fraseIdade(p.porIdade, faixaHoje)),
        tabIdade)));

    // Seção: Onde rende mais (3 tabelas compactas + pista+distância abaixo)
    var tabTrap = c.painel('Por trap', c.tabela({
      id: 'tab-por-trap', compacta: true, vazio: 'Sem corridas oficiais.',
      colunas: [
        { chave: 'trap', rotulo: 'Trap', valor: function (x) { return x.trap; }, celula: function (x) { return c.trap(x.trap, { tam: 'p' }); } },
        { chave: 'n', rotulo: 'Corr.', classe: 'num', valor: function (x) { return x.n; } },
        { chave: 'vit', rotulo: 'Vit.', classe: 'num', valor: function (x) { return x.n ? x.vit / x.n : 0; }, celula: function (x) { return f.pct(x.n ? x.vit / x.n : 0); } },
        { chave: 'top3', rotulo: 'Top 3', classe: 'num', valor: function (x) { return x.n ? x.top3 / x.n : 0; }, celula: function (x) { return f.pct(x.n ? x.top3 / x.n : 0); } },
        { chave: 'pos', rotulo: 'Pos. média', classe: 'num', valor: function (x) { return x.posMedia; }, celula: function (x) { return f.num(x.posMedia, 1); } }
      ],
      linhas: p.porTrap
    }));

    var tabGrade = c.painel('Por categoria', c.tabela({
      id: 'tab-por-grade', compacta: true, vazio: 'Sem categorias registradas.',
      colunas: [
        { chave: 'grade', rotulo: 'Cat.', valor: function (x) { return x.grade; }, celula: function (x) { return c.grade(x.grade); } },
        { chave: 'n', rotulo: 'Corr.', classe: 'num', valor: function (x) { return x.n; } },
        { chave: 'vit', rotulo: 'Vit.', classe: 'num', valor: function (x) { return x.n ? x.vit / x.n : 0; }, celula: function (x) { return f.pct(x.n ? x.vit / x.n : 0); } },
        { chave: 'top3', rotulo: 'Top 3', classe: 'num', valor: function (x) { return x.n ? x.top3 / x.n : 0; }, celula: function (x) { return f.pct(x.n ? x.top3 / x.n : 0); } },
        { chave: 'pos', rotulo: 'Pos. média', classe: 'num', valor: function (x) { return x.posMedia; }, celula: function (x) { return f.num(x.posMedia, 1); } }
      ],
      linhas: p.porGrade
    }));

    var tabDist = c.painel('Por distância', c.tabela({
      id: 'tab-por-dist', compacta: true, vazio: 'Sem distâncias registradas.',
      colunas: [
        { chave: 'classe', rotulo: 'Classe', valor: function (x) { return x.classe; } },
        { chave: 'n', rotulo: 'Corr.', classe: 'num', valor: function (x) { return x.n; } },
        { chave: 'vit', rotulo: 'Vit.', classe: 'num', valor: function (x) { return x.n ? x.vit / x.n : 0; }, celula: function (x) { return f.pct(x.n ? x.vit / x.n : 0); } },
        { chave: 'top3', rotulo: 'Top 3', classe: 'num', valor: function (x) { return x.n ? x.top3 / x.n : 0; }, celula: function (x) { return f.pct(x.n ? x.top3 / x.n : 0); } },
        { chave: 'pos', rotulo: 'Pos. média', classe: 'num', valor: function (x) { return x.posMedia; }, celula: function (x) { return f.num(x.posMedia, 1); } }
      ],
      linhas: p.porDistancia
    }));

    var tabPD = c.painel('Por pista e distância', c.tabela({
      id: 'tab-por-pistadist', compacta: true, vazio: 'Sem corridas oficiais.',
      colunas: [
        { chave: 'pista', rotulo: 'Pista', valor: function (x) { return x.pista; }, celula: function (x) { return h('a', { href: G.url('pistas', x.pistaId) }, x.pista); } },
        { chave: 'dist', rotulo: 'Distância', classe: 'num', valor: function (x) { return x.dist; }, celula: function (x) { return x.dist + ' m'; } },
        { chave: 'n', rotulo: 'Corridas', classe: 'num', valor: function (x) { return x.n; } },
        { chave: 'vit', rotulo: 'Vitórias', classe: 'num', valor: function (x) { return x.n ? x.vit / x.n : 0; }, celula: function (x) { return x.vit + ' (' + f.pct(x.n ? x.vit / x.n : 0) + ')'; } },
        { chave: 'melhor', rotulo: 'Melhor', classe: 'num', valor: function (x) { return x.melhor; }, celula: function (x) { return f.tempo(x.melhor); } },
        { chave: 'mediana', rotulo: 'Mediana', classe: 'num', valor: function (x) { return x.mediana; }, celula: function (x) { return f.tempo(x.mediana); } },
        { chave: 'ultimo', rotulo: 'Último', classe: 'num', valor: function (x) { return x.ultimo; }, celula: function (x) { return h('span', { class: 'forte' }, f.tempo(x.ultimo)); } }
      ],
      linhas: p.porPistaDist
    }));

    var tabPistaTot = c.painel('Vitórias totais por pista', c.tabela({
      id: 'tab-por-pista', compacta: true, vazio: 'Sem corridas oficiais.',
      colunas: [
        { chave: 'pista', rotulo: 'Pista', valor: function (x) { return x.pista; }, celula: function (x) { return h('a', { href: G.url('pistas', x.pistaId) }, x.pista); } },
        { chave: 'n', rotulo: 'Corridas', classe: 'num', valor: function (x) { return x.n; } },
        { chave: 'vit', rotulo: 'Vitórias', classe: 'num', valor: function (x) { return x.pVit; }, celula: function (x) { return x.vit + ' (' + f.pct(x.pVit) + ')'; } },
        { chave: 'top3', rotulo: 'Top 3', classe: 'num', valor: function (x) { return x.pTop3; }, celula: function (x) { return x.top3 + ' (' + f.pct(x.pTop3) + ')'; } },
        { chave: 'pos', rotulo: 'Pos. média', classe: 'num', valor: function (x) { return x.posMedia; }, celula: function (x) { return f.num(x.posMedia, 1); } }
      ],
      linhas: p.porPista || []
    }));

    var tabCondicao = c.painel('Por condição de pista (Going)', c.tabela({
      id: 'tab-por-condicao', compacta: true, vazio: 'Sem going registrado nas corridas oficiais.',
      colunas: [
        { chave: 'cond', rotulo: 'Condição', valor: function (x) { return x.rotulo; } },
        { chave: 'n', rotulo: 'Corr.', classe: 'num', valor: function (x) { return x.n; } },
        { chave: 'vit', rotulo: 'Vit.', classe: 'num', valor: function (x) { return x.pVit; }, celula: function (x) { return x.vit + ' (' + f.pct(x.pVit) + ')'; } },
        { chave: 'top3', rotulo: 'Top 3', classe: 'num', valor: function (x) { return x.pTop3; }, celula: function (x) { return x.top3 + ' (' + f.pct(x.pTop3) + ')'; } },
        { chave: 'rel', rotulo: 'Tempo vs normal', classe: 'num', valor: function (x) { return x.calcMedioRel; }, celula: function (x) { return x.calcMedioRel === null ? h('span', { class: 'fraco' }, '–') : f.delta(x.calcMedioRel, 2) + ' s'; } }
      ],
      linhas: p.porCondicao || []
    }));

    corpo.push(c.secao('Onde rende mais', 'estatísticas individuais da carreira completa por trap, categoria, distância, pista e condição (going)',
      h('div', { class: 'grade-3' }, tabTrap, tabGrade, tabDist),
      h('div', { class: 'grade-2' }, tabPistaTot, tabCondicao),
      tabPD));

    // Seção: Como corre
    var colPos = G.g.colunas({
      titulo: 'Colocações na carreira',
      sub: p.resumo.corridas ? 'em ' + p.resumo.corridas + ' corridas oficiais' : 'sem corridas oficiais',
      itens: p.posicoes.map(function (qtd, idx) {
        return { rotulo: (idx + 1) + 'º', valor: qtd, dica: (idx + 1) + 'º lugar: ' + qtd + (qtd === 1 ? ' vez' : ' vezes') };
      })
    });

    var ROT_ESTILO = {
      rails: 'por dentro, junto à cerca (rails)',
      meio: 'pelo meio da pista (middle)',
      aberto: 'por fora, aberto (wide)'
    };
    var estiloTxt = p.estilo ? ROT_ESTILO[p.estilo] : 'sem padrão definido (menos de 3 corridas recentes com traçado)';

    var partesLargada = [];
    if (p.largada.splitMed !== null) partesLargada.push('seccional típico ' + f.tempo(p.largada.splitMed) + ' s' + (pdPrincipal ? ' (' + pdPrincipal.pista + ' ' + pdPrincipal.dist + ' m)' : ''));
    if (p.largada.de > 0) {
      partesLargada.push('largou rápido em ' + p.largada.rapidas + ' de ' + p.largada.de);
      partesLargada.push('largou devagar em ' + p.largada.lentas + ' de ' + p.largada.de);
    }

    var tiposOrd = Object.keys(p.problemas.porTipo || {}).sort(function (a, b) { return p.problemas.porTipo[b] - p.problemas.porTipo[a]; });
    var txtTransito = p.problemas.de > 0
      ? 'teve problema em ' + p.problemas.n + ' das últimas ' + p.problemas.de + ' corridas' +
        (tiposOrd.length ? ' (' + tiposOrd.slice(0, 3).map(function (k) { return traduzirProblema(k) + ': ' + p.problemas.porTipo[k]; }).join(', ') + ')' : '')
      : 'sem corridas recentes para medir';

    var nodoPeso = null;
    if (p.pesos.length > 0) {
      var ultPeso = p.pesos[p.pesos.length - 1].peso;
      var antPeso = p.pesos.length >= 2 ? p.pesos[p.pesos.length - 2].peso : null;
      var deltaPeso = antPeso !== null ? ultPeso - antPeso : null;
      nodoPeso = h('span', { class: 'linha', style: { gap: '8px' } },
        h('span', { class: 'num forte' }, f.peso(ultPeso)),
        deltaPeso !== null ? h('span', { class: 'mudo num' }, '(' + f.delta(deltaPeso, 1) + ' kg vs anterior)') : null,
        p.pesos.length >= 2 ? G.g.centelha(p.pesos.map(function (x) { return x.peso; }), { titulo: 'Evolução do peso (kg)' }) : null);
    }

    corpo.push(c.secao('Como corre', 'padrão observado nas até 10 corridas oficiais mais recentes',
      h('div', { class: 'grade-2' },
        h('div', { class: 'painel' }, colPos),
        h('div', { class: 'painel' }, c.def([
          ['Estilo na pista', estiloTxt],
          ['Largada', partesLargada.join(' · ') || 'sem dados'],
          ['Trânsito', txtTransito],
          ['Peso', nodoPeso || 'não informado']
        ])))));

    // Seção: Histórico completo
    var selPartes = chaveAtual ? chaveAtual.split('|') : [];
    corpo.push(c.secao('Histórico completo', p.runs.length + (p.runs.length === 1 ? ' registro guardado' : ' registros guardados') + (selPartes.length === 2 ? ' · realçando a pista e distância selecionadas acima' : ''),
      c.tabelaForma({
        id: 'tab-historico',
        runs: p.runs,
        limite: 25,
        pistaId: selPartes[0] || null,
        dist: selPartes[1] ? Number(selPartes[1]) : null
      })));

    corpo.push(h('p', { class: 'fraco pequeno' },
      'Lembrete: percentuais calculados com poucas corridas enganam bastante; olhe sempre o número de corridas (n) ao lado de cada estatística.'));

    return { titulo: cao.nome || ('Galgo ' + id), migalha: migalha, acoes: acoes, corpo: cao.pais === 'AUS' ? h('div', { class: 'pilha aus-corrida' }, corpo) : corpo };
  }

  G.telas = G.telas || {};
  G.telas.galgo = { dadosDoGrafico: dadosDoGrafico, fraseIdade: fraseIdade };
  G.registrar('galgo', { titulo: 'Ficha do galgo', grupo: 'galgos', render: render });
})(window.G);
