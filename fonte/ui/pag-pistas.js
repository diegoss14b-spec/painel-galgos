/* Tela "Pistas": lista das pistas conhecidas (#/pistas) e retrato detalhado de cada pista (#/pistas/<id>). */
(function (G) {
  'use strict';
  var h = G.h, c = G.c, f = G.fmt;
  var TEM = Object.prototype.hasOwnProperty;

  function rotuloPais(pais) {
    if (pais === 'IRE') return 'Irlanda';
    if (pais === 'GB') return 'Reino Unido';
    if (pais === 'AUS') return 'Austrália';
    return '–';
  }

  /** Prepara a lista de pistas com uma varredura única de corridas e resultados (sem chamar pistaResumo por linha). */
  function prepararLinhasPistas(dados, agoraMs) {
    dados = dados || (G.banco && G.banco.dados) || { pistas: {}, corridas: {}, resultados: {} };
    var agora = typeof agoraMs === 'number' && isFinite(agoraMs) ? agoraMs : Date.now();
    var pistasMap = dados.pistas || {};
    var corridasMap = dados.corridas || {};
    var resMap = dados.resultados || {};

    var acc = Object.create(null);
    function garantir(id, nome, pais) {
      if (!id || id === '__proto__' || (id in Object.prototype)) return null;
      var k = String(id);
      if (!acc[k]) {
        var p = TEM.call(pistasMap, k) ? pistasMap[k] : null;
        acc[k] = {
          id: k,
          nome: (p && p.nome) || nome || ('Pista ' + k),
          pais: (p && p.pais) || pais || null,
          corridas: 0,
          resultados: 0,
          distsSet: Object.create(null),
          proxima: null
        };
      } else {
        if (!acc[k].pais && pais) acc[k].pais = pais;
        if ((!acc[k].nome || /^Pista /.test(acc[k].nome)) && nome) acc[k].nome = nome;
      }
      return acc[k];
    }

    Object.keys(pistasMap).forEach(function (id) {
      var p = pistasMap[id];
      if (p) garantir(id, p.nome, p.pais);
    });

    Object.keys(corridasMap).forEach(function (cid) {
      var cor = corridasMap[cid];
      if (!cor || !cor.pistaId) return;
      var g = garantir(cor.pistaId, cor.pista, cor.pais);
      if (!g) return;
      g.corridas++;
      if (typeof cor.distancia === 'number' && cor.distancia > 0) g.distsSet[cor.distancia] = true;
      if (cor.inicio && cor.inicio > agora && (!g.proxima || cor.inicio < g.proxima.inicio)) {
        g.proxima = cor;
      }
    });

    Object.keys(resMap).forEach(function (rid) {
      var r = resMap[rid];
      if (!r || !r.pistaId) return;
      var g = garantir(r.pistaId, r.pista, r.pais);
      if (!g) return;
      g.resultados++;
      if (typeof r.distancia === 'number' && r.distancia > 0) g.distsSet[r.distancia] = true;
    });

    var linhas = Object.keys(acc).map(function (id) {
      var g = acc[id];
      var dists = Object.keys(g.distsSet).map(Number).sort(function (a, b) { return a - b; });
      return {
        id: g.id,
        nome: g.nome,
        pais: g.pais,
        paisRotulo: rotuloPais(g.pais),
        corridas: g.corridas,
        resultados: g.resultados,
        distancias: dists,
        distanciasTxt: dists.length ? dists.map(function (d) { return d + ' m'; }).join(', ') : '–',
        proxima: g.proxima,
        proximaInicio: g.proxima ? g.proxima.inicio : null
      };
    });

    linhas.sort(function (a, b) {
      return b.corridas - a.corridas || b.resultados - a.resultados || a.nome.localeCompare(b.nome, 'pt-BR');
    });
    return linhas;
  }

  var cacheLista = { chave: '', linhas: null };
  function obterLista() {
    var agora = Date.now();
    var ch = G.estado.versaoDados + ':' + Math.floor(agora / 30000);
    if (cacheLista.chave !== ch || !cacheLista.linhas) {
      cacheLista.chave = ch;
      cacheLista.linhas = prepararLinhasPistas(G.banco.dados, agora);
    }
    return cacheLista.linhas;
  }

  var cacheDetalhe = { chave: '', valor: null };
  function obterDetalhe(id) {
    var agora = Date.now();
    var ch = id + ':' + G.estado.versaoDados + ':' + Math.floor(agora / 30000);
    if (cacheDetalhe.chave !== ch) {
      cacheDetalhe.chave = ch;
      cacheDetalhe.valor = G.motor.pistaResumo(id, G.banco.dados, agora);
    }
    return cacheDetalhe.valor;
  }

  function renderLista() {
    var linhas = obterLista();
    if (!linhas.length) {
      return {
        titulo: 'Pistas',
        corpo: c.vazio('Ainda não há pistas no painel',
          'As pistas aparecem aqui quando você abre a agenda de corridas, um card ou uma página de resultados no site com a captura ligada.',
          h('a', { class: 'btn btn--primario', href: G.url('dados') }, 'Como capturar dados'))
      };
    }

    var tabela = c.tabela({
      id: 'tab-pistas',
      ordemInicial: { chave: 'corridas', dir: -1 },
      aoClicar: function (l) { G.ir('pistas', l.id); },
      vazio: 'Nenhuma pista encontrada.',
      colunas: [
        { chave: 'nome', rotulo: 'Pista', valor: function (l) { return l.nome; }, celula: function (l) {
          return h('a', { class: 'forte', href: G.url('pistas', l.id) }, l.nome);
        } },
        { chave: 'pais', rotulo: 'País', valor: function (l) { return l.paisRotulo === '–' ? null : l.paisRotulo; }, celula: function (l) { return l.paisRotulo; } },
        { chave: 'perfil', rotulo: 'Perfil da pista', valor: function (l) { var pf = G.banco && G.banco.perfilPista ? G.banco.perfilPista(l.id) : null; return pf && pf.taxaFav !== null ? pf.taxaFav : null; }, dirInicial: -1, celula: function (l) {
          var pf = G.banco && G.banco.perfilPista ? G.banco.perfilPista(l.id) : null;
          if (!pf || !pf.rotulo) return h('span', { class: 'fraco pequeno' }, 'poucas apuradas');
          return c.chip(pf.rotulo, pf.tipo, pf.dica);
        } },
        { chave: 'corridas', rotulo: 'Corridas no painel', classe: 'num', dirInicial: -1, valor: function (l) { return l.corridas; }, celula: function (l) { return String(l.corridas); } },
        { chave: 'resultados', rotulo: 'Com resultado', classe: 'num', dirInicial: -1, valor: function (l) { return l.resultados; }, celula: function (l) { return String(l.resultados); } },
        { chave: 'distancias', rotulo: 'Distâncias', classe: 'quebra', valor: function (l) { return l.distancias[0] || null; }, celula: function (l) {
          return l.distancias.length ? l.distanciasTxt : h('span', { class: 'fraco' }, '–');
        } },
        { chave: 'proxima', rotulo: 'Próxima corrida', valor: function (l) { return l.proximaInicio; }, celula: function (l) {
          if (!l.proxima) return h('span', { class: 'fraco' }, '–');
          var cr = l.proxima;
          return h('a', { href: G.url('corrida', cr.id), class: 'num' },
            f.hora(cr.inicio) + (cr.numero ? ' · Corrida ' + cr.numero : '') + (cr.grade ? ' (' + cr.grade + ')' : ''));
        } }
      ],
      linhas: linhas
    });

    return { titulo: 'Pistas', corpo: [tabela] };
  }

  function renderDetalhe(id) {
    var r = obterDetalhe(id);
    var migalha = h('a', { href: G.url('pistas') }, '← Pistas');
    if (!r) {
      return {
        titulo: 'Pista não encontrada',
        migalha: migalha,
        corpo: c.vazio('Esta pista não está no painel',
          'Não há corridas nem resultados guardados para este identificador.',
          h('a', { class: 'btn btn--primario', href: G.url('pistas') }, 'Ver todas as pistas'))
      };
    }

    var pais = r.pista.pais;
    var tiles = c.tiles([
      { rotulo: 'Corridas no painel', valor: String(r.corridas), nota: rotuloPais(pais) !== '–' ? rotuloPais(pais) : 'país não informado' },
      { rotulo: 'Resultados guardados', valor: String(r.resultados), nota: r.resultados ? 'reuniões já apuradas' : 'nenhum resultado ainda' },
      { rotulo: 'Distâncias vistas', valor: String(r.distancias.length), nota: r.distancias.length ? r.distancias.map(function (d) { return d.dist + ' m'; }).join(', ') : 'nenhuma corrida no painel' },
      { rotulo: 'Categorias vistas', valor: String(r.grades.length), nota: r.grades.length ? r.grades.slice(0, 5).map(function (g) { return g.grade; }).join(', ') : 'sem categorias no painel' }
    ]);

    var pfDet = G.banco && G.banco.perfilPista ? G.banco.perfilPista(id) : null;
    var corpo = [];
    if (pfDet && (pfDet.rotulo || pfDet.trapDestaque)) {
      corpo.push(h('div', { class: 'linha' },
        pfDet.rotulo ? c.chip(pfDet.rotulo, pfDet.tipo, pfDet.dica) : null,
        pfDet.trapDestaque ? c.chip(pfDet.trapDestaque.rotulo, 'contorno', 'Desempenho histórico acima da média nesta caixa') : null,
        pfDet.dica ? h('span', { class: 'mudo pequeno' }, pfDet.dica) : null));
    }
    corpo.push(tiles);

    // Seção Traps: retrospecto recente do site + contagem nos resultados do painel
    var partesTraps = [];
    var todosBoxes = pais === 'AUS' ? [1, 2, 3, 4, 5, 6, 7, 8] : [1, 2, 3, 4, 5, 6];
    if (r.trapsRecentes) {
      var trapsNums = todosBoxes.filter(function (n) { return !!r.trapsRecentes[n]; });
      var maxVit = Math.max.apply(null, trapsNums.map(function (n) { return r.trapsRecentes[n].v || 0; }).concat([1]));
      var totalJanela = trapsNums.length ? (r.trapsRecentes[trapsNums[0]].c || 0) : 0;

      partesTraps.push(h('div', { class: 'painel pilha' },
        G.g.barras({
          titulo: 'Vitórias recentes por trap na pista',
          sub: pais === 'AUS'
            ? 'retrospecto recente na pista; em equilíbrio puro, cada box venceria 1 em 8 (12,5%)'
            : 'retrospecto recente informado pelo próprio site; em equilíbrio puro, cada trap venceria 1 em 6 (17%)',
          max: maxVit,
          itens: trapsNums.map(function (n) {
            var st = r.trapsRecentes[n];
            var pct = st.c > 0 ? f.pct(st.v / st.c) : '0%';
            return {
              rotulo: c.trap(n, { pais: pais }),
              valor: st.v,
              texto: st.v + ' de ' + st.c + ' (' + pct + ')',
              dica: 'Trap ' + n + ': venceu ' + st.v + ' das últimas ' + st.c + ' corridas da pista'
            };
          })
        }),
        totalJanela > 0 && totalJanela < 60
          ? c.aviso('info', 'A janela recente desta pista tem só ', h('strong', null, totalJanela + ' corridas'), ' (menos de 60): diferenças de algumas vitórias entre traps acontecem facilmente por acaso.')
          : null
      ));
    }

    if (r.trapsNosResultados && r.trapsNosResultados.length) {
      partesTraps.push(c.painel('Contado nos resultados guardados neste painel',
        c.tabela({
          id: 'tab-pista-traps-res',
          compacta: true,
          colunas: [
            { chave: 'trap', rotulo: 'Trap', valor: function (x) { return x.trap; }, celula: function (x) { return c.trap(x.trap, { tam: 'p' }); } },
            { chave: 'largadas', rotulo: 'Largadas', classe: 'num', valor: function (x) { return x.largadas; } },
            { chave: 'vit', rotulo: 'Vitórias', classe: 'num', valor: function (x) { return x.largadas ? x.vit / x.largadas : 0; }, celula: function (x) {
              return x.largadas ? x.vit + ' (' + f.pct(x.vit / x.largadas) + ')' : '0';
            } },
            { chave: 'top3', rotulo: 'Top 3', classe: 'num', valor: function (x) { return x.largadas ? x.top3 / x.largadas : 0; }, celula: function (x) {
              return x.largadas ? x.top3 + ' (' + f.pct(x.top3 / x.largadas) + ')' : '0';
            } }
          ],
          linhas: r.trapsNosResultados
        }),
        r.resultados < 60 ? h('p', { class: 'fraco pequeno', style: { 'margin-top': '8px' } }, 'Baseado em ' + r.resultados + (r.resultados === 1 ? ' corrida capturada' : ' corridas capturadas') + ' no painel.') : null
      ));
    }

    if (!partesTraps.length) {
      partesTraps.push(h('div', { class: 'painel' },
        h('p', { class: 'mudo' }, 'Ainda não há estatísticas de traps para esta pista. Abra a aba Stats de uma corrida desta pista ou capture uma reunião de resultados no site.')));
    }
    var pistaBanco = G.banco && G.banco.pista ? G.banco.pista(id) : null;
    var tabTrapsPorDist = pistaBanco && Array.isArray(pistaBanco.trapsPorDist) && pistaBanco.trapsPorDist.length
      ? c.painel('Retrospecto oficial por distância e trap (histórico completo da pista)',
          c.tabela({
            id: 'tab-pista-traps-dist',
            compacta: true,
            colunas: [
              { chave: 'dist', rotulo: 'Distância', classe: 'num', valor: function (x) { return x.dist; }, celula: function (x) { return h('span', { class: 'forte' }, x.dist + ' m'); } },
              { chave: 'n', rotulo: 'Corridas', classe: 'num', dirInicial: -1, valor: function (x) { return x.corridas; }, celula: function (x) { return String(x.corridas); } }
            ].concat(todosBoxes.map(function (tp) {
              return {
                chave: 't' + tp,
                rotulo: 'T' + tp,
                classe: 'num',
                valor: function (x) { return x.traps && x.traps[tp] ? x.traps[tp].pct : null; },
                celula: function (x) {
                  var st = x.traps && x.traps[tp];
                  if (!st || typeof st.pct !== 'number' || !isFinite(st.pct)) return h('span', { class: 'fraco' }, '–');
                  var maior = 0;
                  for (var k = 1; k <= todosBoxes.length; k++) { if (x.traps[k] && typeof x.traps[k].pct === 'number' && x.traps[k].pct > maior) maior = x.traps[k].pct; }
                  var destaque = maior > 0 && st.pct >= maior - 0.01;
                  return h('span', { class: destaque ? 'forte' : null, title: st.v + ' vitórias em ' + st.c + ' corridas' }, st.pct.toFixed(1) + '%');
                }
              };
            })),
            linhas: pistaBanco.trapsPorDist.slice(0, 12)
          }))
      : null;

    corpo.push(c.secao('Traps', 'desempenho por caixa de largada',
      partesTraps.length > 1 ? h('div', { class: 'grade-2' }, partesTraps) : partesTraps[0],
      tabTrapsPorDist));

    // Seção Tempos por categoria (só n >= 3, já filtrado em pistaResumo)
    var tabTempos = c.tabela({
      id: 'tab-pista-tempos',
      compacta: true,
      vazio: 'Ainda há menos de 3 corridas por combinação de distância e categoria nesta pista.',
      colunas: [
        { chave: 'dist', rotulo: 'Distância', classe: 'num', valor: function (x) { return x.dist; }, celula: function (x) { return x.dist + ' m'; } },
        { chave: 'grade', rotulo: 'Categoria', valor: function (x) { return x.grade; }, celula: function (x) { return c.grade(x.grade, pais); } },
        { chave: 'n', rotulo: 'Corridas', classe: 'num', valor: function (x) { return x.n; } },
        { chave: 'mediana', rotulo: 'Mediana do vencedor', classe: 'num', dica: 'Tempo mediano do vencedor já descontando o going (estado da pista)', valor: function (x) { return x.mediana; }, celula: function (x) { return h('span', { class: 'forte' }, f.tempo(x.mediana) + ' s'); } }
      ],
      linhas: r.temposPorGrade.filter(function (x) { return x.n >= 3; })
    });
    corpo.push(c.secao('Tempos por categoria', 'serve para saber que tempo cada categoria costuma exigir para vencer (só grupos com 3 ou mais corridas)',
      h('div', { class: 'painel' }, tabTempos)));

    // Distâncias e Categorias lado a lado em .grade-2
    var tabDist = c.painel('Distâncias', c.tabela({
      id: 'tab-pista-dist',
      compacta: true,
      vazio: 'Nenhuma corrida programada desta pista no painel.',
      colunas: [
        { chave: 'dist', rotulo: 'Distância', classe: 'num', valor: function (x) { return x.dist; }, celula: function (x) { return x.dist + ' m'; } },
        { chave: 'classe', rotulo: 'Tipo', celula: function (x) { return G.motor.distancia(x.dist, pais).rotulo || x.classe || '–'; } },
        { chave: 'corridas', rotulo: 'Corridas', classe: 'num', valor: function (x) { return x.corridas; } }
      ],
      linhas: r.distancias
    }));

    var tabGrades = c.painel('Categorias', c.tabela({
      id: 'tab-pista-grades',
      compacta: true,
      vazio: 'Nenhuma categoria vista nas corridas programadas.',
      colunas: [
        { chave: 'grade', rotulo: 'Categoria', valor: function (x) { return x.grade; }, celula: function (x) { return c.grade(x.grade, pais); } },
        { chave: 'corridas', rotulo: 'Corridas', classe: 'num', valor: function (x) { return x.corridas; } }
      ],
      linhas: r.grades
    }));
    corpo.push(h('div', { class: 'grade-2' }, tabDist, tabGrades));

    // Próximas corridas nesta pista
    if (r.proximas && r.proximas.length) {
      var tabProx = c.tabela({
        id: 'tab-pista-proximas',
        compacta: true,
        aoClicar: function (cr) { G.ir('corrida', cr.id); },
        colunas: [
          { chave: 'hora', rotulo: 'Hora local', valor: function (cr) { return cr.inicio || 0; }, celula: function (cr) {
            return h('span', { class: 'num forte' }, f.hora(cr.inicio), cr.data ? h('span', { class: 'fraco', style: { 'font-weight': '400' } }, ' · ' + f.data(cr.data)) : null);
          } },
          { chave: 'num', rotulo: 'Corrida', valor: function (cr) { return cr.numero || 0; }, celula: function (cr) {
            return h('a', { href: G.url('corrida', cr.id) }, cr.numero ? 'Corrida ' + cr.numero : (cr.titulo || 'Abrir corrida'));
          } },
          { chave: 'grade', rotulo: 'Categoria', valor: function (cr) { return cr.grade || ''; }, celula: function (cr) { return c.grade(cr.grade, pais); } },
          { chave: 'dist', rotulo: 'Distância', classe: 'num', valor: function (cr) { return cr.distancia; }, celula: function (cr) { return cr.distancia ? cr.distancia + ' m' : '–'; } }
        ],
        linhas: r.proximas
      });
      corpo.push(c.secao('Próximas corridas nesta pista', r.proximas.length + (r.proximas.length === 1 ? ' corrida à frente' : ' corridas à frente'),
        tabProx));
    }

    return { titulo: r.pista.nome || ('Pista ' + id), migalha: migalha, corpo: pais === 'AUS' ? h('div', { class: 'pilha aus-corrida' }, corpo) : corpo };
  }

  function render(ctx) {
    var id = ctx.args && ctx.args[0] ? String(ctx.args[0]) : '';
    return id ? renderDetalhe(id) : renderLista();
  }

  G.telas = G.telas || {};
  G.telas.pistas = { linhas: prepararLinhasPistas };
  G.registrar('pistas', { titulo: 'Pistas', render: render });
})(window.G);
