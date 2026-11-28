/* Tela "Galgos": busca e visão geral de todos os galgos capturados no painel. */
(function (G) {
  'use strict';
  var h = G.h, c = G.c, f = G.fmt, u = G.util;
  var TEM = Object.prototype.hasOwnProperty;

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

  function normTexto(s) {
    var txt = String(s || '').toLowerCase();
    try { txt = txt.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) {}
    return txt.trim();
  }

  function rotuloSexo(sexo) {
    if (sexo === 'D' || sexo === 'M') return 'macho';
    if (sexo === 'B' || sexo === 'F') return 'fêmea';
    return '–';
  }

  function codigoSexo(sexo) {
    if (sexo === 'D' || sexo === 'M') return 'D';
    if (sexo === 'B' || sexo === 'F') return 'B';
    return '';
  }

  /** Prepara as linhas da tabela de galgos numa única passagem, sem chamar G.motor.perfil por cão. */
  function prepararLinhas(dados, agoraMs) {
    dados = dados || (G.banco && G.banco.dados) || { caes: {}, runs: {}, corridas: {}, pistas: {} };
    var agora = typeof agoraMs === 'number' && isFinite(agoraMs) ? agoraMs : Date.now();
    var hoje = hojeUK(agora);
    var caesMap = dados.caes || {};
    var runsMap = dados.runs || {};
    var corridasMap = dados.corridas || {};
    var pistasMap = dados.pistas || {};

    // Índice dogId -> próxima corrida marcada (varredura única de dados.corridas)
    var proxPorCao = Object.create(null);
    Object.keys(corridasMap).forEach(function (cid) {
      var cor = corridasMap[cid];
      if (!cor || !Array.isArray(cor.corredores)) return;
      var futura = cor.inicio ? cor.inicio > agora : (cor.data && cor.data >= hoje);
      if (!futura) return;
      for (var i = 0; i < cor.corredores.length; i++) {
        var item = cor.corredores[i];
        if (!item || item.vago || item.naoCorre || !item.dogId) continue;
        var did = String(item.dogId);
        var atual = proxPorCao[did];
        if (!atual || (cor.inicio || 9e15) < (atual.corrida.inicio || 9e15)) {
          proxPorCao[did] = { corrida: cor, trap: item.trap };
        }
      }
    });

    var somaRuns = 0, nCompletos = 0, nComCorrida = 0;
    var linhas = Object.keys(caesMap).map(function (id) {
      var cao = caesMap[id];
      if (!cao || typeof cao !== 'object') return null;
      if (cao.completo) nCompletos++;

      var mRuns = TEM.call(runsMap, id) && runsMap[id] ? runsMap[id] : {};
      var listaRuns = Object.keys(mRuns).map(function (k) { return mRuns[k]; }).filter(Boolean);
      somaRuns += listaRuns.length;
      listaRuns.sort(function (a, b) { return (b.inicio || 0) - (a.inicio || 0); });

      var corridas = 0, vitorias = 0;
      var ultimaRun = null;
      var gruposPD = Object.create(null), melhorChavePD = null, melhorN = -1, melhorIniPD = -1;

      for (var i = 0; i < listaRuns.length; i++) {
        var r = listaRuns[i];
        if (r.estado !== 'nr' && !ultimaRun) ultimaRun = r;
        if (r.trial === false && (r.estado === 'correu' || r.estado === 'semtempo')) {
          corridas++;
          if (r.pos === 1) vitorias++;
          if (r.pistaId && r.dist) {
            var k = String(r.pistaId) + '|' + r.dist;
            var g = gruposPD[k];
            if (!g) {
              var pObj = TEM.call(pistasMap, r.pistaId) ? pistasMap[r.pistaId] : null;
              var abrev = (pObj && (pObj.abrev || pObj.nome)) || r.pista || String(r.pistaId);
              g = gruposPD[k] = { rotulo: abrev + ' ' + r.dist + 'm', n: 0, ini: r.inicio || 0, melhor: null, calcsRecentes: [] };
            }
            g.n++;
            if (r.estado === 'correu' && typeof r.calc === 'number' && r.calc > 0) {
              if (g.melhor === null || r.calc < g.melhor) g.melhor = r.calc;
              if (g.calcsRecentes.length < 6) g.calcsRecentes.push(r.calc);
            }
            if (g.n > melhorN || (g.n === melhorN && g.ini > melhorIniPD)) {
              melhorN = g.n;
              melhorIniPD = g.ini;
              melhorChavePD = k;
            }
          }
        }
      }

      var pd = melhorChavePD ? gruposPD[melhorChavePD] : null;
      var ultimosCalcs = pd ? pd.calcsRecentes.slice().reverse() : [];
      var idadeMeses = cao.nascimento ? u.idadeMeses(cao.nascimento, hoje) : null;
      var faixa = G.motor.faixaEtaria(idadeMeses);
      var proxima = proxPorCao[id] || null;
      if (proxima) nComCorrida++;

      var ultimaPista = null;
      if (ultimaRun) {
        var pUlt = ultimaRun.pistaId && TEM.call(pistasMap, ultimaRun.pistaId) ? pistasMap[ultimaRun.pistaId] : null;
        ultimaPista = (pUlt && (pUlt.abrev || pUlt.nome)) || ultimaRun.pista || null;
      }

      return {
        id: String(cao.id || id),
        nome: cao.nome || ('Galgo ' + id),
        nomeBusca: normTexto(cao.nome || ''),
        completo: !!cao.completo,
        sexo: codigoSexo(cao.sexo),
        sexoRotulo: rotuloSexo(cao.sexo),
        treinador: cao.treinador || null,
        idadeMeses: idadeMeses,
        faixa: faixa,
        corridas: corridas,
        vitorias: vitorias,
        pVit: corridas > 0 ? vitorias / corridas : null,
        ultimaData: ultimaRun ? ultimaRun.data : null,
        ultimaPista: ultimaPista,
        ultimoInicio: ultimaRun ? (ultimaRun.inicio || 0) : null,
        melhorCalc: pd ? pd.melhor : null,
        rotuloPD: pd ? pd.rotulo : null,
        ultimosCalcs: ultimosCalcs,
        proxima: proxima,
        proximaInicio: proxima ? (proxima.corrida.inicio || 9e14) : null
      };
    }).filter(Boolean);

    // Pré-ordena por nome para servir de desempate estável quando ordenar pela próxima corrida
    linhas.sort(function (a, b) { return a.nome.localeCompare(b.nome, 'pt-BR'); });
    linhas.resumo = { total: linhas.length, completos: nCompletos, comCorrida: nComCorrida, runs: somaRuns };
    return linhas;
  }

  var cache = { chave: '', linhas: null };
  function obterLinhas() {
    var agora = Date.now();
    var ch = G.estado.versaoDados + ':' + Math.floor(agora / 30000);
    if (cache.chave !== ch || !cache.linhas) {
      cache.chave = ch;
      cache.linhas = prepararLinhas(G.banco.dados, agora);
    }
    return cache.linhas;
  }

  function render() {
    var todas = obterLinhas();
    if (!todas.length) {
      return {
        titulo: 'Galgos',
        corpo: c.vazio('Ainda não há galgos no painel',
          'Os galgos aparecem aqui automaticamente quando você abre a aba Form de uma corrida ou a ficha de um galgo no site com a captura ligada.',
          h('a', { class: 'btn btn--primario', href: G.url('dados') }, 'Como capturar os galgos'))
      };
    }

    var st = G.ui('galgos', { busca: '', sexo: '', faixa: '', soCompletos: false, soComCorrida: false });
    var termo = normTexto(st.busca);
    var filtradas = todas.filter(function (l) {
      if (termo && l.nomeBusca.indexOf(termo) < 0) return false;
      if (st.sexo && l.sexo !== st.sexo) return false;
      if (st.faixa && l.faixa !== st.faixa) return false;
      if (st.soCompletos && !l.completo) return false;
      if (st.soComCorrida && !l.proxima) return false;
      return true;
    });

    var res = todas.resumo || { total: todas.length, completos: 0, comCorrida: 0, runs: 0 };
    var tiles = c.tiles([
      { rotulo: 'Galgos no painel', valor: String(res.total), nota: filtradas.length < res.total ? filtradas.length + ' com os filtros atuais' : 'todos listados abaixo' },
      { rotulo: 'Com ficha completa', valor: String(res.completos), nota: 'histórico de vida capturado' },
      { rotulo: 'Com corrida marcada', valor: String(res.comCorrida), nota: 'hoje ou nos próximos dias' },
      { rotulo: 'Corridas no histórico', valor: String(res.runs), nota: 'linhas de forma guardadas' }
    ]);

    var filtros = h('div', { class: 'barra-filtros' },
      c.campo('Buscar pelo nome', c.busca('busca-galgo', st.busca, 'Nome do galgo…', function (v) { st.busca = v; G.atualizar(); })),
      c.campo('Sexo', c.selecao('filtro-sexo', [
        { valor: '', rotulo: 'Todos' },
        { valor: 'D', rotulo: 'Machos' },
        { valor: 'B', rotulo: 'Fêmeas' }
      ], st.sexo, function (v) { st.sexo = v; G.atualizar(); })),
      c.campo('Idade', c.selecao('filtro-faixa', [
        { valor: '', rotulo: 'Todas' },
        { valor: 'filhote', rotulo: 'Filhote (< 2a)' },
        { valor: 'jovem', rotulo: 'Jovem (2a a 2a 5m)' },
        { valor: 'auge', rotulo: 'No auge (2a 6m a 3a 11m)' },
        { valor: 'veterano', rotulo: 'Veterano (4a+)' }
      ], st.faixa, function (v) { st.faixa = v; G.atualizar(); })),
      c.marcavel('filtro-completos', 'Só com ficha completa', st.soCompletos, function (v) { st.soCompletos = v; G.atualizar(); }),
      c.marcavel('filtro-com-corrida', 'Só com corrida marcada', st.soComCorrida, function (v) { st.soComCorrida = v; G.atualizar(); })
    );

    var tabela = c.tabela({
      id: 'tab-galgos',
      limite: 60,
      ordemInicial: { chave: 'proxima', dir: 1 },
      aoClicar: function (l) { G.ir('galgo', l.id); },
      vazio: 'Nenhum galgo corresponde aos filtros escolhidos.',
      colunas: [
        { chave: 'nome', rotulo: 'Galgo', valor: function (l) { return l.nome; }, celula: function (l) {
          return h('span', { class: 'linha', style: { gap: '6px', 'flex-wrap': 'nowrap' } },
            h('a', { class: 'forte', href: G.url('galgo', l.id) }, l.nome),
            l.completo ? c.chip('ficha completa', 'bom', 'Histórico de vida completo capturado no painel') : null);
        } },
        { chave: 'idade', rotulo: 'Idade', valor: function (l) { return l.idadeMeses; }, celula: function (l) { return c.idade(l.idadeMeses, l.faixa); } },
        { chave: 'sexo', rotulo: 'Sexo', valor: function (l) { return l.sexoRotulo === '–' ? null : l.sexoRotulo; }, celula: function (l) { return l.sexoRotulo; } },
        { chave: 'treinador', rotulo: 'Treinador', valor: function (l) { return l.treinador; }, celula: function (l) { return l.treinador || h('span', { class: 'fraco' }, '–'); } },
        { chave: 'corridas', rotulo: 'Corridas', classe: 'num', dirInicial: -1, dica: 'Corridas oficiais no histórico guardado (sem trials)', valor: function (l) { return l.corridas; }, celula: function (l) { return String(l.corridas); } },
        { chave: 'vitorias', rotulo: 'Vitórias', classe: 'num', dirInicial: -1, valor: function (l) { return l.pVit; }, celula: function (l) {
          if (!l.corridas) return h('span', { class: 'fraco' }, '–');
          return h('span', null, h('span', { class: 'forte' }, String(l.vitorias)), h('span', { class: 'fraco' }, ' · ' + f.pct(l.pVit)));
        } },
        { chave: 'ultima', rotulo: 'Última corrida', dirInicial: -1, valor: function (l) { return l.ultimoInicio; }, celula: function (l) {
          if (!l.ultimaData) return h('span', { class: 'fraco' }, '–');
          return h('span', null, f.data(l.ultimaData), l.ultimaPista ? h('span', { class: 'fraco' }, ' · ' + l.ultimaPista) : null);
        } },
        { chave: 'melhor', rotulo: 'Melhor tempo', classe: 'num', dica: 'Menor tempo calculado na pista e distância em que mais correu', valor: function (l) { return l.melhorCalc; }, celula: function (l) {
          if (!l.melhorCalc) return h('span', { class: 'fraco' }, '–');
          return h('span', null, h('span', { class: 'forte' }, f.tempo(l.melhorCalc)), h('span', { class: 'fraco pequeno' }, ' · ' + l.rotuloPD));
        } },
        { chave: 'tendencia', rotulo: 'Últimos tempos', dica: 'Até 6 tempos recentes na mesma pista e distância (mais alto = mais rápido)', celula: function (l) {
          if (l.ultimosCalcs.length < 2) return h('span', { class: 'fraco' }, '–');
          return G.g.centelha(l.ultimosCalcs, { inverter: true, titulo: l.rotuloPD + ': ' + l.ultimosCalcs.map(function (v) { return f.tempo(v); }).join(' → ') });
        } },
        { chave: 'proxima', rotulo: 'Próxima corrida', valor: function (l) { return l.proximaInicio; }, celula: function (l) {
          if (!l.proxima) return h('span', { class: 'fraco' }, '–');
          var cr = l.proxima.corrida;
          var txt = (cr.pista || 'Corrida') + ' ' + f.hora(cr.inicio) + (l.proxima.trap ? ' · T' + l.proxima.trap : '');
          return h('a', { href: G.url('corrida', cr.id), class: 'num' }, txt);
        } }
      ],
      linhas: filtradas
    });

    return { titulo: 'Galgos', corpo: [tiles, filtros, tabela] };
  }

  G.telas = G.telas || {};
  G.telas.galgos = { linhas: prepararLinhas };
  G.registrar('galgos', { titulo: 'Galgos', render: render });
})(window.G);
