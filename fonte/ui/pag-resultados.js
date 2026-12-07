/* Tela "Resultados": placar honesto de acertos do modelo, calibração das faixas e corridas apuradas. */
(function (G) {
  'use strict';
  var h = G.h, c = G.c, f = G.fmt;
  var TEM = Object.prototype.hasOwnProperty;

  /** Prepara a lista para G.motor.placar e as linhas da tabela de resultados (função pura). */
  function montarResultados(dados, opc) {
    dados = dados || (G.banco && G.banco.dados) || { resultados: {}, corridas: {} };
    opc = opc || {};
    var escopo = opc.escopo === 'dia' ? 'dia' : 'tudo';
    var dataFiltro = opc.data || '';
    var obterAnalise = typeof opc.analise === 'function' ? opc.analise : function (id) {
      return G.banco && typeof G.banco.analise === 'function' ? G.banco.analise(id) : null;
    };

    var resMap = dados.resultados || {};
    var corridasMap = dados.corridas || {};
    var caesMap = dados.caes || {};
    var runsMap = dados.runs || {};

    function corridaTemHistorico(cor) {
      if (!cor) return false;
      if (cor.fontes && cor.fontes.form) return true;
      if (!Array.isArray(cor.corredores) || !cor.corredores.length) return false;
      var ehAus = cor.pais === 'AUS' || /^au:/i.test(String(cor.pistaId || cor.id || ''));
      var ini = typeof cor.inicio === 'number' && isFinite(cor.inicio) ? cor.inicio : null;
      var ativos = 0, completos = 0, comRuns = 0;
      cor.corredores.forEach(function (cr) {
        if (!cr || cr.vago || cr.naoCorre || !cr.dogId || (ehAus && cr.trap > 8)) return;
        ativos++;
        var id = String(cr.dogId);
        var ficha = TEM.call(caesMap, id) ? caesMap[id] : null;
        if (ehAus || (ficha && ficha.completo)) completos++;
        var mr = TEM.call(runsMap, id) ? runsMap[id] : null;
        if (mr && typeof mr === 'object') {
          var temAnt = Object.keys(mr).some(function (k) {
            var r = mr[k];
            if (!r || r.estado === 'nr') return false;
            if (cor.id && !r.trial && r.raceId !== null && r.raceId !== undefined && String(r.raceId) === String(cor.id)) return false;
            if (ini !== null) return typeof r.inicio === 'number' && r.inicio < ini;
            if (cor.data) return typeof r.data === 'string' && r.data < cor.data;
            return false;
          });
          if (temAnt) comRuns++;
        }
      });
      return ativos >= 2 && (completos >= Math.min(2, ativos) || comRuns >= Math.ceil(ativos / 2));
    }
    var contDatas = Object.create(null);
    var todos = [];

    Object.keys(resMap).forEach(function (id) {
      var r = resMap[id];
      if (!r || typeof r !== 'object') return;
      todos.push(r);
      if (r.data) contDatas[r.data] = (contDatas[r.data] || 0) + 1;
    });

    var datas = Object.keys(contDatas).sort().reverse().map(function (d) {
      return { data: d, resultados: contDatas[d] };
    });

    var filtrados = escopo === 'dia' && dataFiltro
      ? todos.filter(function (r) { return r.data === dataFiltro; })
      : todos.slice();

    filtrados.sort(function (a, b) {
      return (b.inicio || 0) - (a.inicio || 0) || String(b.data || '').localeCompare(String(a.data || '')) || String(b.hora || '').localeCompare(String(a.hora || ''));
    });

    var paraPlacar = [];
    var analisePorId = Object.create(null);
    var semAnalise = 0;

    filtrados.forEach(function (r) {
      var cor = TEM.call(corridasMap, r.id) ? corridasMap[r.id] : null;
      var an = null;
      if (corridaTemHistorico(cor)) {
        an = obterAnalise(r.id);
      }
      if (an && an.ok) {
        analisePorId[r.id] = an;
        paraPlacar.push({ corrida: cor, analise: an, resultado: r });
      } else {
        semAnalise++;
      }
    });

    var placar = G.motor.placar(paraPlacar);
    var placarPorId = Object.create(null);
    placar.porCorrida.forEach(function (pc) {
      if (pc && pc.raceId) placarPorId[pc.raceId] = pc;
    });

    var linhas = filtrados.map(function (r) {
      var cor = TEM.call(corridasMap, r.id) ? corridasMap[r.id] : null;
      var an = analisePorId[r.id] || null;
      var pc = placarPorId[r.id] || null;
      var ordemChegada = (r.ordem || []).filter(function (o) { return typeof o.pos === 'number' && o.pos >= 1; })
        .sort(function (a, b) { return a.pos - b.pos || (a.trap || 0) - (b.trap || 0); });
      var trapsTop3 = ordemChegada.slice(0, 3).map(function (o) { return o.trap; }).filter(Boolean);
      var venc = ordemChegada.filter(function (o) { return o.pos === 1; })[0] || null;

      var caoPrevisto = null;
      if (an && Array.isArray(an.ranking) && an.ranking.length) {
        var tPrev = an.ranking[0];
        caoPrevisto = (an.caes || []).filter(function (d) { return d.trap === tPrev; })[0] || { trap: tPrev, nome: 'Trap ' + tPrev, dogId: null };
      }

      return {
        id: String(r.id),
        resultado: r,
        corrida: cor,
        data: r.data || (cor && cor.data) || '',
        inicio: r.inicio || (cor && cor.inicio) || 0,
        horaUK: r.hora || (cor && cor.hora) || '',
        pista: r.pista || (cor && cor.pista) || '–',
        pais: r.pais || (cor && cor.pais) || null,
        numero: r.numero || (cor && cor.numero) || null,
        grade: r.grade || (cor && cor.grade) || null,
        trapsTop3: trapsTop3,
        spVenc: venc && venc.sp ? venc.sp : null,
        spVencDec: venc && typeof venc.spDec === 'number' ? venc.spDec : null,
        favVenceu: !!(venc && venc.fav),
        completo: !!r.completo,
        caoPrevisto: caoPrevisto,
        acertou: pc ? pc.acertou : null,
        paresCertos: pc ? pc.paresCertos : null,
        paresTotal: pc ? pc.paresTotal : null,
        taxaPares: pc && pc.paresTotal > 0 ? pc.paresCertos / pc.paresTotal : null
      };
    });

    return {
      datas: datas,
      lista: paraPlacar,
      placar: placar,
      semAnalise: semAnalise,
      linhas: linhas
    };
  }

  var cache = { chave: '', valor: null };
  function obterMontagem(escopo, data) {
    var ch = G.estado.versaoDados + ':' + escopo + ':' + (escopo === 'dia' ? data : '');
    if (cache.chave !== ch || !cache.valor) {
      cache.chave = ch;
      cache.valor = montarResultados(G.banco.dados, { escopo: escopo, data: data, analise: G.banco.analise });
    }
    return cache.valor;
  }

  function tileTaxa(rotulo, obj, notaVazia, sufixoExtra) {
    if (!obj || !obj.de) {
      return { rotulo: rotulo, valor: '–', nota: notaVazia || 'sem corridas avaliáveis' };
    }
    return {
      rotulo: rotulo,
      valor: f.pct(obj.acertos / obj.de),
      sufixo: sufixoExtra || null,
      nota: obj.acertos + ' de ' + obj.de + (obj.de === 1 ? ' corrida' : ' corridas')
    };
  }

  function acaoGbgb(dataAlvo, idBotao) {
    if (!G.gbgb || typeof G.gbgb.sincronizar !== 'function') return null;
    var rodando = !!G.gbgb.estado.rodando;
    return c.botao(rodando ? 'Consultando GBGB…' : 'Atualizar UK (GBGB)', function () {
      G.gbgb.sincronizar({ data: dataAlvo || null, forcar: !!dataAlvo });
    }, { id: idBotao || 'btn-sync-gbgb', desabilitado: rodando, titulo: 'Busca resultados oficiais encerrados das pistas do Reino Unido na GBGB (também roda sozinho a cada 20 min)' });
  }

  function acaoAus(idBotao) {
    if (!G.aus || typeof G.aus.sincronizar !== 'function') return null;
    var rodando = !!G.aus.estado.rodando;
    return c.botao(rodando ? 'Atualizando AUS…' : 'Atualizar Austrália', function () {
      G.aus.sincronizar({ forcar: true });
    }, { id: idBotao || 'btn-sync-aus', desabilitado: rodando, titulo: 'Sincroniza cards pré-live e resultados encerrados da Austrália (também roda sozinho a cada 20 min)' });
  }

  function render(ctx) {
    var totalBanco = Object.keys((G.banco.dados && G.banco.dados.resultados) || {}).length;
    if (!totalBanco) {
      return {
        titulo: 'Resultados',
        acoes: [acaoAus('btn-sync-aus'), acaoGbgb(null, 'btn-sync-gbgb')],
        corpo: c.vazio('Ainda não há resultados no painel',
          'Reino Unido (GBGB) e Austrália (RaceHub via GitHub Actions) atualizam automaticamente a cada 20 minutos — ou clique nos botões abaixo agora. Para pistas da Irlanda, abra Results → "full meeting results" no site com a captura ligada.',
          acaoAus('btn-sync-aus-vazio'),
          acaoGbgb(null, 'btn-sync-gbgb-vazio'),
          h('a', { class: 'btn', href: G.url('dados') }, 'Como capturar na Irlanda'))
      };
    }

    var st = G.ui('resultados', { escopo: 'tudo', data: '' });
    if (ctx.consulta && ctx.consulta.data && st.dataDaUrl !== ctx.consulta.data) {
      st.escopo = 'dia';
      st.data = ctx.consulta.data;
      st.dataDaUrl = ctx.consulta.data;
    }

    // Descobre as datas disponíveis antes de validar st.data
    var pré = obterMontagem('tudo', '');
    var datasDisp = pré.datas;
    if (st.escopo === 'dia' && !st.data && datasDisp.length) {
      st.data = datasDisp[0].data;
    }

    var m = st.escopo === 'dia' ? obterMontagem('dia', st.data) : pré;
    var pl = m.placar;

    var opcoesData = datasDisp.map(function (d) {
      return { valor: d.data, rotulo: f.data(d.data, true) + ' · ' + d.resultados + (d.resultados === 1 ? ' resultado' : ' resultados') };
    });
    if (st.escopo === 'dia' && st.data && !datasDisp.some(function (d) { return d.data === st.data; })) {
      opcoesData.unshift({ valor: st.data, rotulo: f.data(st.data, true) + ' · 0 resultados' });
    }

    var filtros = h('div', { class: 'barra-filtros' },
      c.campo('Período', c.grupo('escopo-resultados', [
        { chave: 'tudo', rotulo: 'Tudo (' + totalBanco + ')' },
        { chave: 'dia', rotulo: 'Um dia' }
      ], st.escopo, function (v) {
        st.escopo = v;
        if (v === 'dia' && !st.data && datasDisp.length) st.data = datasDisp[0].data;
        G.atualizar();
      })),
      st.escopo === 'dia' ? c.campo('Dia', c.selecao('filtro-data-res', opcoesData, st.data, function (v) {
        st.data = v;
        G.atualizar();
      })) : null
    );

    var corpo = [filtros];
    var infoAusRes = G.aus && typeof G.aus.infoIdade === 'function' ? G.aus.infoIdade() : null;
    if (infoAusRes && (infoAusRes.nivel === 'critico' || infoAusRes.nivel === 'alerta')) {
      corpo.push(c.aviso(infoAusRes.nivel === 'critico' ? 'serio' : 'alerta',
        h('strong', null, infoAusRes.nivel === 'critico' ? 'Pacote da Austrália defasado: ' : 'Idade do pacote da Austrália: '),
        'dados gerados em ' + infoAusRes.geradoTxt + ' (há ' + infoAusRes.idadeDadosTxt + ')' +
        (infoAusRes.consultadoTxt ? ' · última consulta HTTP há ' + infoAusRes.consultadoTxt + '.' : '.')));
    }

    // Seção: Placar do modelo
    if (pl.corridas > 0) {
      var tiles = c.tiles([
        tileTaxa('1º do modelo venceu', pl.vencedor, 'sem corridas avaliadas'),
        tileTaxa('1º do modelo no top 3', pl.top3, 'sem corridas avaliadas'),
        {
          rotulo: 'Confrontos A × B certos',
          valor: pl.pares.de ? f.pct(pl.pares.acertos / pl.pares.de) : '–',
          nota: pl.pares.de ? pl.pares.acertos + ' de ' + pl.pares.de + ' confrontos' : 'sem pares avaliáveis'
        },
        tileTaxa('Post Pick venceu', pl.postPick, 'sem Post Pick capturado', 'ref.'),
        tileTaxa('Favorito (SP) venceu', pl.favorito, 'sem SP conhecido', 'ref.')
      ]);

      var notaAmostra = pl.corridas < 50
        ? 'Amostra ainda pequena (' + pl.corridas + (pl.corridas === 1 ? ' corrida avaliada' : ' corridas avaliadas') + ', menos de 50): ainda é pouco para concluir com firmeza. Por sorte pura, escolher 1 de 6 acertaria cerca de 17% dos vencedores e um confronto A × B acertaria 50%.'
        : 'Baseado em ' + pl.corridas + ' corridas que tinham histórico dos galgos capturado antes da largada. Referência de sorte pura: 1 em 6 (17%) para vencedor e 1 em 2 (50%) nos confrontos.';

      corpo.push(c.secao('Placar do modelo', 'só entram corridas com histórico prévio dos galgos capturado (o motor usa estritamente corridas anteriores à largada)',
        tiles,
        h('p', { class: 'mudo pequeno' }, notaAmostra)));

      // Seção: O modelo exagera na confiança? (esconde faixas com 0 pares)
      var faixasAtivas = pl.faixas.filter(function (fx) { return fx.pares > 0; });
      if (faixasAtivas.length > 0) {
        var tabCalib = c.tabela({
          id: 'tab-calibracao',
          compacta: true,
          colunas: [
            { chave: 'faixa', rotulo: 'Confiança do modelo no par', celula: function (fx) {
              return Math.round(fx.de * 100) + '% a ' + Math.round(fx.ate * 100) + '%';
            } },
            { chave: 'pares', rotulo: 'Confrontos', classe: 'num', valor: function (fx) { return fx.pares; } },
            { chave: 'real', rotulo: 'Acerto real', valor: function (fx) { return fx.acertos / fx.pares; }, celula: function (fx) {
              var real = fx.acertos / fx.pares;
              return c.medidor(real, f.pct(real) + ' (' + fx.acertos + '/' + fx.pares + ')');
            } },
            { chave: 'esp', rotulo: 'Acerto esperado', classe: 'num', valor: function (fx) { return fx.esperado / fx.pares; }, celula: function (fx) {
              return f.pct(fx.esperado / fx.pares);
            } }
          ],
          linhas: faixasAtivas
        });
        corpo.push(c.secao('O modelo exagera na confiança?',
          'se o acerto real fica abaixo do esperado nas faixas altas, o modelo está confiante demais',
          h('div', { class: 'painel' }, tabCalib)));
      }
    } else if (m.linhas.length > 0) {
      corpo.push(c.aviso('info',
        h('strong', null, 'Ainda não há corridas no placar do modelo. '),
        'Para medir os acertos com honestidade, capture primeiro o histórico dos galgos (páginas individuais na corrida) e depois os resultados ao fim da reunião.'));
    }

    if (m.semAnalise > 0 && pl.corridas > 0) {
      corpo.push(c.aviso('info',
        m.semAnalise + (m.semAnalise === 1 ? ' corrida tem resultado mas não tinha' : ' corridas têm resultado mas não tinham') +
        ' histórico dos galgos capturado antes da largada; ' + (m.semAnalise === 1 ? 'ela não entra' : 'elas não entram') + ' no placar.'));
    } else if (m.semAnalise > 0 && pl.corridas === 0) {
      corpo.push(h('p', { class: 'mudo pequeno' },
        m.semAnalise + (m.semAnalise === 1 ? ' corrida tem resultado mas não tinha' : ' corridas têm resultado mas não tinham') +
        ' histórico dos galgos capturado; por isso ' + (m.semAnalise === 1 ? 'ela não entra' : 'elas não entram') + ' no placar acima.'));
    }

    // Tabela de corridas com resultado
    var tabRes = c.tabela({
      id: 'tab-resultados',
      limite: 50,
      ordemInicial: { chave: 'quando', dir: -1 },
      aoClicar: function (l) { G.ir('corrida', l.id); },
      vazio: 'Nenhum resultado capturado para este filtro.',
      colunas: [
        { chave: 'data', rotulo: 'Data', valor: function (l) { return l.data; }, celula: function (l) { return f.data(l.data); } },
        { chave: 'quando', rotulo: 'Hora local', dirInicial: -1, valor: function (l) { return l.inicio; }, celula: function (l) {
          return h('span', { class: 'num forte' }, l.inicio ? f.hora(l.inicio) : (l.horaUK || '–'));
        } },
        { chave: 'pista', rotulo: 'Pista', valor: function (l) { return l.pista; }, celula: function (l) {
          var sig = l.pais === 'AUS' ? ' · AUS' : l.pais === 'IRE' ? ' · IRL' : null;
          return h('span', { class: 'forte' }, l.pista, sig ? h('span', { class: 'fraco', style: { 'font-weight': '400' } }, sig) : null);
        } },
        { chave: 'corrida', rotulo: 'Corrida', valor: function (l) { return l.numero || 0; }, celula: function (l) {
          return h('a', { href: G.url('corrida', l.id) }, l.numero ? 'Corrida ' + l.numero : ('Corrida ' + l.id));
        } },
        { chave: 'grade', rotulo: 'Cat.', valor: function (l) { return l.grade || ''; }, celula: function (l) { return c.grade(l.grade, l.pais); } },
        { chave: 'chegada', rotulo: 'Chegada', celula: function (l) {
          return l.trapsTop3.length ? c.ordemTraps(l.trapsTop3, 'Os até 3 primeiros colocados', l.pais) : h('span', { class: 'fraco' }, '–');
        } },
        { chave: 'sp', rotulo: 'SP do vencedor', classe: 'num', valor: function (l) { return l.spVencDec; }, celula: function (l) {
          if (!l.spVenc) return h('span', { class: 'fraco' }, '–');
          return h('span', null, l.spVenc, l.favVenceu ? h('span', { class: 'fraco pequeno' }, ' · fav') : null);
        } },
        { chave: 'tipo', rotulo: 'Resultado', celula: function (l) {
          return l.completo
            ? c.chip('completo', 'bom', 'Ordem completa de chegada capturada')
            : c.chip('top 3', 'contorno', 'Resumo da reunião: apenas os três primeiros colocados');
        } },
        { chave: 'modelo', rotulo: '1º do modelo', celula: function (l) {
          if (!l.caoPrevisto) return h('span', { class: 'fraco' }, 'sem análise');
          return h('span', { class: 'linha', style: { gap: '6px', 'flex-wrap': 'nowrap' } },
            c.cao(l.caoPrevisto.trap, l.caoPrevisto.nome, l.caoPrevisto.dogId, { tam: 'p', pais: l.pais }),
            l.acertou === null ? null : c.chip(l.acertou ? 'acertou' : 'errou', l.acertou ? 'bom' : 'critico'));
        } },
        { chave: 'pares', rotulo: 'Confrontos certos', classe: 'num', dirInicial: -1, valor: function (l) { return l.taxaPares; }, celula: function (l) {
          if (!l.paresTotal) return h('span', { class: 'fraco' }, '–');
          return h('span', null, h('span', { class: 'forte' }, l.paresCertos + ' de ' + l.paresTotal), h('span', { class: 'fraco' }, ' (' + f.pct(l.taxaPares) + ')'));
        } }
      ],
      linhas: m.linhas
    });

    corpo.push(c.secao('Corridas com resultado', m.linhas.length + (m.linhas.length === 1 ? ' corrida' : ' corridas'), tabRes));
    if ((G.gbgb && G.gbgb.estado.ultimoOk) || (G.aus && (G.aus.estado.ultimoOk || G.aus.estado.ultimoGeradoEm))) {
      var txtAusRodape = infoAusRes && infoAusRes.geradoTxt
        ? 'Pacote AUS gerado em ' + infoAusRes.geradoTxt + ' (há ' + infoAusRes.idadeDadosTxt +
          (infoAusRes.consultadoTxt ? ', consulta HTTP há ' + infoAusRes.consultadoTxt : '') + '). '
        : '';
      corpo.push(h('p', { class: 'fraco pequeno' },
        txtAusRodape + 'Reino Unido (GBGB) consultado a cada 20 min; pistas da Irlanda vêm pela captura passiva no site.'));
    }

    return {
      titulo: 'Resultados',
      acoes: [acaoAus('btn-sync-aus'), acaoGbgb(st.escopo === 'dia' ? st.data : null, 'btn-sync-gbgb')],
      corpo: corpo
    };
  }

  G.telas = G.telas || {};
  G.telas.resultados = { montar: montarResultados };
  G.registrar('resultados', { titulo: 'Resultados', render: render });
})(window.G);
