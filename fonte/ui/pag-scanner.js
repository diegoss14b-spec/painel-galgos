/* Tela "Scanner AvB": varre todas as corridas analisáveis do dia em busca dos melhores confrontos diretos
   (Galgo A vence Galgo B) segundo critérios objetivos de probabilidade, vantagem de tempo, largada,
   desgaste final do adversário ("Fumante") e proteção contra trombada em traps vizinhas. */
(function (G) {
  'use strict';
  var h = G.h, c = G.c, f = G.fmt;

  var CHAVE_SALVOS = 'galgos:filtrosScannerAvb';

  var PRESETS = {
    padrao: {
      rotulo: 'Claros (≥65%)',
      dica: 'Confrontos com pelo menos 65% de chance no modelo, Galgo A entre os 3 primeiros previstos e ambos com ≥ 2 corridas comparáveis',
      cfg: { pMin: '0.65', vantTempo: '0', vantSplit: '0', minComp: 2, soTop3: true, contraFumante: false, antiTrombada: false, semContraEstilo: false, semVago: false }
    },
    seguro: {
      rotulo: 'Alta confiança',
      dica: 'Chance ≥ 72%, vantagem mínima de 0.12 s, ambos com ≥ 2 corridas comparáveis, sem traps vizinhas (anti-trombada), sem trap contra o estilo em A e corrida completa',
      cfg: { pMin: '0.72', vantTempo: '0.12', vantSplit: '0', minComp: 2, soTop3: true, contraFumante: false, antiTrombada: true, semContraEstilo: true, semVago: true }
    },
    fumante: {
      rotulo: 'Contra Fumante',
      dica: 'Filtra duelos em que o adversário (Galgo B) costuma entregar posições na reta final e ambos têm ≥ 2 corridas comparáveis',
      cfg: { pMin: '0.60', vantTempo: '0', vantSplit: '0', minComp: 2, soTop3: true, contraFumante: true, antiTrombada: false, semContraEstilo: false, semVago: false }
    },
    largada: {
      rotulo: 'Largada + Tempo',
      dica: 'Galgo A larga pelo menos 0.05 s mais rápido no seccional, tem ≥ 0.10 s de vantagem no tempo esperado, ambos com ≥ 2 corridas comparáveis e sem dividir trap vizinha com B',
      cfg: { pMin: '0.65', vantTempo: '0.10', vantSplit: '0.05', minComp: 2, soTop3: true, contraFumante: false, antiTrombada: true, semContraEstilo: false, semVago: false }
    }
  };

  function hojeUK() {
    try {
      var p = {};
      new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).forEach(function (x) { p[x.type] = x.value; });
      return p.year + '-' + p.month + '-' + p.day;
    } catch (e) { return f.dataLocal(Date.now()); }
  }

  function lerSalvos() {
    try {
      var bruto = G.lerPref ? G.lerPref(CHAVE_SALVOS, '[]') : '[]';
      var arr = JSON.parse(bruto);
      return Array.isArray(arr) ? arr.filter(function (x) { return x && typeof x.nome === 'string' && x.cfg && typeof x.cfg === 'object'; }) : [];
    } catch (e) { return []; }
  }

  function gravarSalvos(lista) {
    if (G.gravarPref) G.gravarPref(CHAVE_SALVOS, JSON.stringify(lista.slice(0, 20)));
  }

  function aplicarCfg(st, cfg) {
    if (!cfg) return;
    st.pMin = String(cfg.pMin || '0.65');
    st.vantTempo = String(cfg.vantTempo || '0');
    st.vantSplit = String(cfg.vantSplit || '0');
    st.minComp = cfg.minComp !== undefined && cfg.minComp !== null ? (Number(cfg.minComp) || 0) : 2;
    st.soTop3 = !!cfg.soTop3;
    st.contraFumante = !!cfg.contraFumante;
    st.antiTrombada = !!cfg.antiTrombada;
    st.semContraEstilo = !!cfg.semContraEstilo;
    st.semVago = !!cfg.semVago;
  }

  function extrairCfg(st) {
    return {
      pMin: st.pMin,
      vantTempo: st.vantTempo,
      vantSplit: st.vantSplit,
      minComp: Number(st.minComp) || 0,
      soTop3: !!st.soTop3,
      contraFumante: !!st.contraFumante,
      antiTrombada: !!st.antiTrombada,
      semContraEstilo: !!st.semContraEstilo,
      semVago: !!st.semVago
    };
  }

  function avaliarResultadoPar(corridaId, trapA, trapB) {
    var r = G.banco.resultado(corridaId);
    if (!r || !Array.isArray(r.ordem) || !r.ordem.length) return null;
    var itemA = null, itemB = null;
    r.ordem.forEach(function (o) {
      if (!o || o.naoCorreu) return;
      if (o.trap === trapA) itemA = o;
      if (o.trap === trapB) itemB = o;
    });
    if ((r.naoCorreram || []).some(function (n) { return n && (n.trap === trapA || n.trap === trapB); })) return null;
    var pA = itemA && typeof itemA.pos === 'number' && itemA.pos >= 1 ? itemA.pos : null;
    var pB = itemB && typeof itemB.pos === 'number' && itemB.pos >= 1 ? itemB.pos : null;
    if (pA !== null && pB !== null) {
      if (pA === pB) return { estado: 'empate', posA: pA, posB: pB };
      return { estado: pA < pB ? 'venceu' : 'perdeu', posA: pA, posB: pB };
    }
    if (!r.completo) {
      if (pA !== null && pA <= 3 && pB === null) return { estado: 'venceu', posA: pA, posB: null };
      if (pB !== null && pB <= 3 && pA === null) return { estado: 'perdeu', posA: null, posB: pB };
    }
    return null;
  }

  var cacheDia = { chave: '', pares: null };
  function paresDoDia(dataIso) {
    var ch = G.estado.versaoDados + '|' + dataIso;
    if (cacheDia.chave === ch && cacheDia.pares) return cacheDia.pares;
    var corridas = G.banco.corridasDoDia(dataIso);
    var pares = [];
    corridas.forEach(function (cor) {
      if (!cor || !cor.fontes || !cor.fontes.form) return;
      var an = G.banco.analise(cor.id);
      if (!an || !an.ok) return;
      var ativos = an.caes.filter(function (d) { return !d.fora; });
      if (ativos.length < 2) return;
      var nEsperado = cor.pais === 'AUS' ? 8 : 6;
      var completa = ativos.length >= nEsperado && !an.caes.some(function (d) { return d.trap <= nEsperado && d.fora; });
      for (var i = 0; i < ativos.length; i++) {
        for (var j = 0; j < ativos.length; j++) {
          if (i === j) continue;
          var a = ativos[i], b = ativos[j];
          var p = an.matriz[a.trap] ? an.matriz[a.trap][b.trap] : null;
          if (typeof p !== 'number' || p < 0.55) continue;
          var vantTempo = (typeof a.mu === 'number' && typeof b.mu === 'number') ? (b.mu - a.mu) : null;
          var vantSplit = (typeof a.splitMed === 'number' && typeof b.splitMed === 'number') ? (b.splitMed - a.splitMed) : null;
          pares.push({
            idUnico: cor.id + ':' + a.trap + 'x' + b.trap,
            corrida: cor,
            analise: an,
            a: a,
            b: b,
            p: p,
            oddJusta: 1 / p,
            vantTempo: vantTempo,
            vantSplit: vantSplit,
            vizinhos: Math.abs(a.trap - b.trap) === 1,
            completa: completa,
            res: avaliarResultadoPar(cor.id, a.trap, b.trap)
          });
        }
      }
    });
    cacheDia = { chave: ch, pares: pares };
    return pares;
  }

  function render(ctx) {
    var datas = G.banco.datas();
    if (!datas.length) {
      return {
        titulo: 'Scanner AvB',
        corpo: c.vazio('Ainda não há corridas para varrer',
          'O Scanner AvB analisa automaticamente todos os duelos diretos (Galgo A vence Galgo B) das corridas com histórico no painel. Sincronize a Austrália ou capture as abas Form do Reino Unido/Irlanda para começar.',
          h('a', { class: 'btn btn--primario', href: G.url('dados') }, 'Ir para Captura e dados'))
      };
    }

    var hoje = hojeUK();
    var st = G.ui('scanner', {
      data: null, dataManual: false, pais: '', pista: '', soFuturas: false,
      preset: 'padrao', presetSalvo: '', nomeSalvar: '',
      pMin: '0.65', vantTempo: '0', vantSplit: '0', minComp: 2,
      soTop3: true, contraFumante: false, antiTrombada: false, semContraEstilo: false, semVago: false
    });

    if (ctx.consulta.data && st.dataDaUrl !== ctx.consulta.data) {
      st.data = ctx.consulta.data; st.dataDaUrl = ctx.consulta.data; st.dataManual = true;
    }

    var existe = function (d) { return datas.some(function (x) { return x.data === d; }); };
    var agora = Date.now();
    if (!st.data || !existe(st.data) || !st.dataManual) {
      var comAnaliseLista = datas.filter(function (d0) {
        return G.banco.corridasDoDia(d0.data).some(function (c0) { return c0.fontes && c0.fontes.form; });
      });
      var hojeTemAnalise = existe(hoje) && G.banco.corridasDoDia(hoje).some(function (c0) { return c0.fontes && c0.fontes.form; });
      var proxComAnalise = comAnaliseLista.filter(function (d0) { return d0.data > hoje; })[0];
      st.data = hojeTemAnalise ? hoje : proxComAnalise ? proxComAnalise.data : comAnaliseLista.length ? comAnaliseLista[comAnaliseLista.length - 1].data : datas[datas.length - 1].data;
    }

    var todasCorridasDia = G.banco.corridasDoDia(st.data);
    var pistas = {}, paisesBanco = {};
    Object.keys((G.banco.dados && G.banco.dados.corridas) || {}).forEach(function (cid) {
      var cr = G.banco.dados.corridas[cid];
      if (cr && cr.pais) paisesBanco[cr.pais] = 1;
    });
    todasCorridasDia.filter(function (x) { return !st.pais || x.pais === st.pais; }).forEach(function (x) {
      pistas[x.pistaId] = x.pista;
    });

    var opcoesPais = [{ valor: '', rotulo: 'Todos' }];
    if (paisesBanco.GB) opcoesPais.push({ valor: 'GB', rotulo: 'Reino Unido' });
    if (paisesBanco.IRE) opcoesPais.push({ valor: 'IRE', rotulo: 'Irlanda' });
    if (paisesBanco.AUS) opcoesPais.push({ valor: 'AUS', rotulo: 'Austrália' });

    var pMinNum = Number(st.pMin) || 0.55;
    var vtMinNum = Number(st.vantTempo) || 0;
    var vsMinNum = Number(st.vantSplit) || 0;
    var minCompNum = st.minComp !== undefined && st.minComp !== null ? (Number(st.minComp) || 0) : 2;

    var candidatos = paresDoDia(st.data);
    var filtrados = candidatos.filter(function (item) {
      var cor = item.corrida;
      if (st.pais && cor.pais !== st.pais) return false;
      if (st.pista && String(cor.pistaId) !== String(st.pista)) return false;
      if (st.soFuturas && cor.inicio && cor.inicio < agora - 120000) return false;
      if (st.semVago && !item.completa) return false;
      if (minCompNum > 0 && ((item.a.nComp || 0) < minCompNum || (item.b.nComp || 0) < minCompNum)) return false;
      if (item.p < pMinNum - 1e-9) return false;
      if (vtMinNum > 0 && (item.vantTempo === null || item.vantTempo < vtMinNum - 1e-9)) return false;
      if (vsMinNum > 0 && (item.vantSplit === null || item.vantSplit < vsMinNum - 1e-9)) return false;
      if (st.soTop3 && (!(item.a.rank >= 1 && item.a.rank <= 3))) return false;
      if (st.contraFumante && !item.b.fumante) return false;
      if (st.antiTrombada && item.vizinhos) return false;
      if (st.semContraEstilo && item.a.trapCoerente === false) return false;
      return true;
    });

    var corridasSet = Object.create(null);
    var somaP = 0, nContraFum = 0, nAvaliados = 0, nAcertos = 0;
    filtrados.forEach(function (it) {
      corridasSet[it.corrida.id] = 1;
      somaP += it.p;
      if (it.b.fumante) nContraFum++;
      if (it.res && (it.res.estado === 'venceu' || it.res.estado === 'perdeu')) {
        nAvaliados++;
        if (it.res.estado === 'venceu') nAcertos++;
      }
    });
    var nCorridasNoFiltro = Object.keys(corridasSet).length;
    var mediaP = filtrados.length ? (somaP / filtrados.length) : null;

    var salvos = lerSalvos();
    var itensPreset = Object.keys(PRESETS).map(function (k) {
      return { chave: k, rotulo: PRESETS[k].rotulo, titulo: PRESETS[k].dica };
    });
    if (st.preset === 'personalizado') itensPreset.push({ chave: 'personalizado', rotulo: 'Personalizado', titulo: 'Critérios ajustados manualmente abaixo' });

    function mexeuManual() { st.preset = 'personalizado'; st.presetSalvo = ''; G.atualizar(); }

    var barraPresets = h('div', { class: 'painel pilha pilha--p' },
      h('div', { class: 'linha linha--entre' },
        h('div', { class: 'linha' },
          h('span', { class: 'rotulo' }, 'Estratégia rápida:'),
          c.grupo('scanner-preset', itensPreset, st.preset, function (k) {
            if (PRESETS[k]) { st.preset = k; st.presetSalvo = ''; aplicarCfg(st, PRESETS[k].cfg); G.atualizar(); }
          })),
        h('div', { class: 'linha', style: { gap: '6px' } },
          salvos.length ? c.selecao('scanner-carregar', [{ valor: '', rotulo: 'Meus filtros salvos (' + salvos.length + ')' }].concat(salvos.map(function (s, idx) {
            return { valor: String(idx), rotulo: s.nome };
          })), st.presetSalvo, function (v) {
            st.presetSalvo = v;
            var item = v !== '' ? salvos[Number(v)] : null;
            if (item) { st.preset = 'personalizado'; aplicarCfg(st, item.cfg); }
            G.atualizar();
          }) : null,
          st.presetSalvo !== '' && salvos[Number(st.presetSalvo)] ? c.botao('Excluir salvo', function () {
            var idx = Number(st.presetSalvo);
            var novos = salvos.filter(function (_, i) { return i !== idx; });
            gravarSalvos(novos);
            st.presetSalvo = '';
            c.toast('Filtro salvo removido.');
            G.atualizar();
          }, { tipo: 'fantasma', pequeno: true, id: 'scanner-excluir-salvo' }) : null,
          h('input', { type: 'text', id: 'scanner-nome-salvar', value: st.nomeSalvar || '', placeholder: 'Nome p/ salvar filtro…', style: { width: '165px', 'max-width': '100%', padding: '4px 8px' }, oninput: function (e) { st.nomeSalvar = e.target.value; } }),
          c.botao('Salvar filtro', function () {
            var nm = String(st.nomeSalvar || '').trim().slice(0, 40);
            if (!nm) { c.toast('Digite um nome curto antes de salvar o filtro.'); return; }
            var atual = salvos.filter(function (x) { return x.nome.toLowerCase() !== nm.toLowerCase(); });
            atual.unshift({ nome: nm, cfg: extrairCfg(st) });
            gravarSalvos(atual);
            st.nomeSalvar = '';
            st.presetSalvo = '0';
            c.toast('Filtro "' + nm + '" salvo neste navegador.');
            G.atualizar();
          }, { pequeno: true, id: 'scanner-salvar' }))),
      h('div', { class: 'barra-filtros', style: { 'padding-top': '6px', 'border-top': '1px solid var(--borda)' } },
        c.campo('Dia', c.selecao('sc-data', datas.slice().reverse().map(function (d) {
          var nForm = G.banco.corridasDoDia(d.data).filter(function (x) { return x.fontes && x.fontes.form; }).length;
          return { valor: d.data, rotulo: f.data(d.data, true) + (d.data === hoje ? ' (hoje)' : '') + ' · ' + nForm + ' analisadas' };
        }), st.data, function (v) { st.data = v; st.dataManual = true; st.pista = ''; G.atualizar(); })),
        opcoesPais.length > 2 ? c.campo('País', c.selecao('sc-pais', opcoesPais, st.pais, function (v) {
          st.pais = v; st.pista = '';
          if (v && !G.banco.corridasDoDia(st.data).some(function (x) { return x.pais === v && x.fontes && x.fontes.form; })) {
            var comPais = datas.filter(function (d0) { return G.banco.corridasDoDia(d0.data).some(function (x) { return x.pais === v && x.fontes && x.fontes.form; }); });
            if (comPais.length) { st.data = comPais[comPais.length - 1].data; st.dataManual = true; }
          }
          G.atualizar();
        })) : null,
        c.campo('Pista', c.selecao('sc-pista', [{ valor: '', rotulo: 'Todas (' + Object.keys(pistas).length + ')' }].concat(Object.keys(pistas).sort(function (a, b) { return pistas[a].localeCompare(pistas[b]); }).map(function (id) { return { valor: id, rotulo: pistas[id] }; })), st.pista, function (v) { st.pista = v; G.atualizar(); })),
        c.campo('Chance mín. (A)', c.selecao('sc-pmin', [
          { valor: '0.55', rotulo: '≥ 55% (odd justa ≤ 1.82)' },
          { valor: '0.60', rotulo: '≥ 60% (odd justa ≤ 1.67)' },
          { valor: '0.65', rotulo: '≥ 65% (odd justa ≤ 1.54)' },
          { valor: '0.70', rotulo: '≥ 70% (odd justa ≤ 1.43)' },
          { valor: '0.75', rotulo: '≥ 75% (odd justa ≤ 1.33)' },
          { valor: '0.80', rotulo: '≥ 80% (odd justa ≤ 1.25)' }
        ], st.pMin, function (v) { st.pMin = v; mexeuManual(); })),
        c.campo('Vant. tempo mín.', c.selecao('sc-vtempo', [
          { valor: '0', rotulo: 'Qualquer' },
          { valor: '0.08', rotulo: '≥ 0.08 s' },
          { valor: '0.12', rotulo: '≥ 0.12 s' },
          { valor: '0.18', rotulo: '≥ 0.18 s' },
          { valor: '0.25', rotulo: '≥ 0.25 s' }
        ], st.vantTempo, function (v) { st.vantTempo = v; mexeuManual(); })),
        c.campo('Vant. split mín.', c.selecao('sc-vsplit', [
          { valor: '0', rotulo: 'Qualquer' },
          { valor: '0.04', rotulo: '≥ 0.04 s' },
          { valor: '0.08', rotulo: '≥ 0.08 s' },
          { valor: '0.12', rotulo: '≥ 0.12 s' }
        ], st.vantSplit, function (v) { st.vantSplit = v; mexeuManual(); }))),
      h('div', { class: 'linha', style: { gap: '10px 16px', 'padding-top': '2px' } },
        c.marcavel('sc-futuras', 'Só as que ainda vão largar', st.soFuturas, function (v) { st.soFuturas = v; G.atualizar(); }),
        c.marcavel('sc-mincomp', 'Ambos com ≥ 2 corridas comparáveis', minCompNum >= 2, function (v) { st.minComp = v ? 2 : 0; mexeuManual(); }),
        c.marcavel('sc-top3', 'Galgo A no Top 3 do modelo', st.soTop3, function (v) { st.soTop3 = v; mexeuManual(); }),
        c.marcavel('sc-fumante', 'Exigir Galgo B "Fumante" (cede na reta)', st.contraFumante, function (v) { st.contraFumante = v; mexeuManual(); }),
        c.marcavel('sc-antitrombada', 'Anti-trombada (evitar traps vizinhas)', st.antiTrombada, function (v) { st.antiTrombada = v; mexeuManual(); }),
        c.marcavel('sc-estilo', 'Sem trap contra o estilo em A', st.semContraEstilo, function (v) { st.semContraEstilo = v; mexeuManual(); }),
        c.marcavel('sc-completa', 'Apenas corridas completas', st.semVago, function (v) { st.semVago = v; mexeuManual(); }))
    );

    var tiles = c.tiles([
      { rotulo: 'Confrontos encontrados', valor: String(filtrados.length), nota: nCorridasNoFiltro + (nCorridasNoFiltro === 1 ? ' corrida' : ' corridas') + ' em ' + f.data(st.data) },
      { rotulo: 'Chance média (A vence B)', valor: mediaP !== null ? f.pct(mediaP) : '–', nota: mediaP !== null ? 'odd justa média ' + f.odd(1 / mediaP) : 'sem confrontos no filtro' },
      { rotulo: 'Contra adversário Fumante', valor: String(nContraFum), nota: 'duelos onde B costuma ceder na reta' },
      { rotulo: 'Placar nos encerrados', valor: nAvaliados ? (nAcertos + '/' + nAvaliados + ' (' + Math.round(nAcertos / nAvaliados * 100) + '%)') : '–', nota: nAvaliados ? (nAcertos > 0 ? ('odd mín. eq. ' + f.odd(1 / (nAcertos / nAvaliados)) + ' (5% com.: ' + f.odd(1 + (1 / (nAcertos / nAvaliados) - 1) / 0.95) + ')') : 'confrontos filtrados apurados no dia') : 'nenhuma corrida filtrada encerrada ainda' }
    ]);

    var tabela = c.tabela({
      id: 'tab-scanner-avb',
      limite: 80,
      ordemInicial: { chave: 'p', dir: -1 },
      aoClicar: function (l) { location.hash = G.url('corrida', l.corrida.id) + '?a=' + l.a.trap + '&b=' + l.b.trap; },
      vazio: candidatos.length
        ? 'Nenhum confronto atende a todos os critérios marcados acima. Experimente relaxar a chance mínima ou desmarcar filtros restritivos.'
        : 'Nenhuma corrida com aba Form/histórico analisável nesta data (' + f.data(st.data, true) + '). Escolha outra data ou capture a aba Form das corridas.',
      colunas: [
        { chave: 'hora', rotulo: 'Prova', classe: 'sc-col-prova', valor: function (l) { return l.corrida.inicio || 0; }, celula: function (l) {
          var sigla = l.corrida.pais === 'AUS' ? ' · AUS' : l.corrida.pais === 'IRE' ? ' · IRL' : '';
          var cont = l.corrida.inicio && Math.abs(l.corrida.inicio - Date.now()) < 18 * 3600000 ? f.contagem(l.corrida.inicio) : f.data(l.corrida.data);
          return h('div', { class: 'pilha', style: { gap: '1px' } },
            h('span', { class: 'linha', style: { gap: '5px' } },
              h('span', { class: 'corrida-linha__hora' }, f.hora(l.corrida.inicio)),
              h('span', { class: 'forte' }, l.corrida.pista),
              sigla ? h('span', { class: 'fraco pequeno' }, sigla) : null),
            h('span', { class: 'pequeno mudo num' }, (l.corrida.numero ? 'R' + l.corrida.numero : 'Prova') + ' · ' + (l.corrida.grade || '–') + (l.corrida.distancia ? ' ' + l.corrida.distancia + 'm' : '') + (cont ? ' · ' + cont : '')));
        } },
        { chave: 'duelo', rotulo: 'Confronto (A vence B)', celula: function (l) {
          return h('div', { class: 'pilha', style: { gap: '2px' } },
            h('span', { class: 'linha', style: { gap: '5px', 'flex-wrap': 'nowrap' } },
              c.cao(l.a.trap, l.a.nome, null, { semLink: true, pais: l.corrida.pais, tam: 'p' }),
              h('span', { class: 'pequeno fraco num' }, '(' + l.a.rank + 'º)')),
            h('span', { class: 'linha', style: { gap: '5px', 'flex-wrap': 'nowrap' } },
              h('span', { class: 'fraco pequeno' }, 'vence'),
              c.cao(l.b.trap, l.b.nome, null, { semLink: true, pais: l.corrida.pais, tam: 'p' }),
              h('span', { class: 'pequeno fraco num' }, '(' + l.b.rank + 'º)')));
        } },
        { chave: 'p', rotulo: 'Chance · Justa', dirInicial: -1, valor: function (l) { return l.p; }, celula: function (l) {
          return h('div', { class: 'pilha', style: { gap: '1px' } },
            h('span', { class: 'num forte' }, f.pct(l.p)),
            h('span', { class: 'pequeno mudo num' }, 'justa ' + f.odd(l.oddJusta)));
        } },
        { chave: 'vt', rotulo: 'Vant. tempo', classe: 'num', dirInicial: -1, dica: 'Diferença de tempo esperado a favor do Galgo A (segundos)', valor: function (l) { return l.vantTempo; }, celula: function (l) {
          return l.vantTempo !== null ? f.delta(l.vantTempo) + '\u00a0s' : '–';
        } },
        { chave: 'vs', rotulo: 'Vant. split', classe: 'num', dirInicial: -1, dica: 'Diferença de seccional típico a favor do Galgo A (positivo = A larga mais rápido)', valor: function (l) { return l.vantSplit; }, celula: function (l) {
          return l.vantSplit !== null ? f.delta(l.vantSplit) + '\u00a0s' : '–';
        } },
        { chave: 'retaB', rotulo: 'Reta de B', dica: 'Comportamento do adversário (Galgo B) na reta final: Fumante = costuma perder posições no fim', dirInicial: -1, valor: function (l) { return l.b.desgasteMed; }, celula: function (l) {
          return c.desgaste(l.b);
        } },
        { chave: 'res', rotulo: 'Resultado', celula: function (l) {
          if (!l.res) return h('span', { class: 'fraco' }, '–');
          var placarPos = (l.res.posA ? l.res.posA + 'º' : 'fora') + ' × ' + (l.res.posB ? l.res.posB + 'º' : 'fora');
          if (l.res.estado === 'venceu') return c.chip('venceu (' + placarPos + ')', 'bom');
          if (l.res.estado === 'perdeu') return c.chip('perdeu (' + placarPos + ')', 'critico');
          return c.chip('empate (' + placarPos + ')', 'contorno');
        } },
        { chave: 'abrir', rotulo: '', celula: function (l) {
          return h('a', { class: 'btn btn--p btn--fantasma', href: G.url('corrida', l.corrida.id) + '?a=' + l.a.trap + '&b=' + l.b.trap, title: 'Abrir esta corrida direto no comparativo deste duelo' }, 'Comparar →');
        } }
      ],
      linhas: filtrados
    });

    return {
      titulo: 'Scanner AvB',
      acoes: [
        h('a', { class: 'btn', href: './ao-vivo.html', target: '_blank', rel: 'noopener', title: 'Abre a página externa de transmissões ao vivo em outra aba' }, 'Ao vivo ↗')
      ],
      corpo: [
        tiles,
        barraPresets,
        tabela,
        h('p', { class: 'fraco pequeno' }, 'Clique em qualquer linha para abrir a corrida já posicionada no comparativo A × B daquele duelo. O placar nos encerrados verifica automaticamente os confrontos filtrados contra os resultados oficiais já recebidos.')
      ]
    };
  }

  G.registrar('scanner', { titulo: 'Scanner AvB', render: render });
})(window.G);
