/* Tela "Corridas": a agenda do dia, com o que o modelo diz de cada corrida já analisável. */
(function (G) {
  'use strict';
  var h = G.h, c = G.c, f = G.fmt;

  function hojeUK() {
    // data de hoje no Reino Unido (as reuniões são organizadas pela data de lá)
    try {
      var p = {};
      new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).forEach(function (x) { p[x.type] = x.value; });
      return p.year + '-' + p.month + '-' + p.day;
    } catch (e) { return f.dataLocal(Date.now()); }
  }

  function familia(grade) {
    var m = /^[A-Za-z]+/.exec(String(grade || ''));
    return m ? m[0].toUpperCase() : '';
  }

  function temAnaliseCorrida(corrida) {
    if (!corrida) return false;
    if (G.banco && typeof G.banco.temAnalise === 'function') return G.banco.temAnalise(corrida);
    return !!(corrida.fontes && corrida.fontes.form);
  }

  function resumoAnalise(corrida) {
    if (!temAnaliseCorrida(corrida)) return null;
    var a = G.banco.analise(corrida.id);
    if (!a || !a.ok) return null;
    var porTrap = {};
    a.caes.forEach(function (d) { porTrap[d.trap] = d; });
    var cob = G.banco && typeof G.banco.coberturaHistorico === 'function' ? G.banco.coberturaHistorico(corrida) : null;
    return { analise: a, primeiro: porTrap[(a.ranking || [])[0]] || null, melhor: (a.melhoresConfrontos || []).filter(function (m) { return m && m.p > 0; })[0] || null, porTrap: porTrap, cobertura: cob };
  }

  function celulaResultado(corrida, resumo) {
    var r = G.banco.resultado(corrida.id);
    if (!r || !r.ordem || !r.ordem.length) return null;
    var ordem = r.ordem.filter(function (o) { return o.pos; }).sort(function (x, y) { return x.pos - y.pos; }).slice(0, 3).map(function (o) { return o.trap; });
    var acertou = resumo && resumo.primeiro ? resumo.primeiro.trap === ordem[0] : null;
    return h('span', { class: 'linha', style: { gap: '6px', 'flex-wrap': 'nowrap' } }, c.ordemTraps(ordem, 'Os três primeiros', corrida.pais),
      acertou === null ? null : c.chip(acertou ? 'acertou' : 'errou', acertou ? 'bom' : 'critico', acertou ? 'O primeiro do modelo venceu' : 'O primeiro do modelo não venceu'));
  }

  function tabelaCorridas(id, lista, mostrarPista) {
    var colunas = [
      { chave: 'hora', rotulo: 'Hora', valor: function (x) { return x.corrida.inicio || 0; }, celula: function (x) {
        var titHora = x.corrida.pais === 'AUS' ? 'Hora local na pista (Austrália)' : 'Hora no Reino Unido';
        return h('span', { class: 'linha', style: { gap: '6px', 'flex-wrap': 'nowrap' } }, h('span', { class: 'corrida-linha__hora' }, f.hora(x.corrida.inicio)), h('span', { class: 'fraco pequeno num', title: titHora }, x.corrida.hora || ''));
      } },
      { chave: 'quando', rotulo: 'Largada', celula: function (x) { return x.corrida.inicio && Math.abs(x.corrida.inicio - Date.now()) < 18 * 3600000 ? c.largada(x.corrida.inicio) : h('span', { class: 'fraco' }, f.data(x.corrida.data)); } }
    ];
    if (mostrarPista) colunas.push({ chave: 'pista', rotulo: 'Pista', valor: function (x) { return x.corrida.pista || ''; }, celula: function (x) {
      var siglaPais = x.corrida.pais === 'AUS' ? ' · AUS' : x.corrida.pais === 'IRE' ? ' · IRL' : null;
      return h('span', { class: 'forte' }, x.corrida.pista, siglaPais ? h('span', { class: 'fraco', style: { 'font-weight': '400' } }, siglaPais) : null);
    } });
    colunas.push(
      { chave: 'num', rotulo: 'Corrida', valor: function (x) { return x.corrida.numero || 0; }, celula: function (x) { return h('a', { href: G.url('corrida', x.corrida.id) }, x.corrida.numero ? 'Corrida ' + x.corrida.numero : (x.corrida.titulo || 'abrir')); } },
      { chave: 'grade', rotulo: 'Cat.', valor: function (x) { return x.corrida.grade || ''; }, celula: function (x) { return c.grade(x.corrida.grade, x.corrida.pais); } },
      { chave: 'dist', rotulo: 'Dist.', classe: 'num', valor: function (x) { return x.corrida.distancia; }, celula: function (x) { return x.corrida.distancia ? x.corrida.distancia + ' m' : '–'; } },
      { chave: 'primeiro', rotulo: '1º do modelo', valor: function (x) { return x.resumo && x.resumo.primeiro ? x.resumo.primeiro.pVencer : null; }, dirInicial: -1, celula: function (x) {
        if (!x.resumo) return G.ponte.linkCorrida(x.corrida, 'card', 'abrir corrida no site', 'btn btn--p');
        var d = x.resumo.primeiro;
        return d ? h('span', { class: 'linha', style: { gap: '6px', 'flex-wrap': 'nowrap' } }, c.cao(d.trap, d.nome, null, { semLink: true, pais: x.corrida.pais }), h('span', { class: 'num forte' }, f.pct(d.pVencer))) : '–';
      } },
      { chave: 'melhor', rotulo: 'Confronto mais claro', valor: function (x) { return x.resumo && x.resumo.melhor ? x.resumo.melhor.p : null; }, dirInicial: -1, dica: 'O par A × B em que o modelo vê a maior diferença', celula: function (x) {
        var m = x.resumo && x.resumo.melhor;
        if (!m) return h('span', { class: 'fraco' }, '–');
        return h('a', { class: 'linha', href: G.url('corrida', x.corrida.id) + '?a=' + m.a + '&b=' + m.b, style: { gap: '5px', 'flex-wrap': 'nowrap', color: 'inherit' }, title: 'Abrir este confronto' },
          c.trap(m.a, { tam: 'p', pais: x.corrida.pais }), h('span', { class: 'fraco' }, 'vence'), c.trap(m.b, { tam: 'p', pais: x.corrida.pais }), h('span', { class: 'num forte' }, f.pct(m.p)), h('span', { class: 'num fraco' }, f.odd(1 / m.p)));
      } },
      { chave: 'conf', rotulo: 'Confiança', celula: function (x) {
        if (!x.resumo) return null;
        var n = (x.resumo.analise.confianca || {}).nivel;
        return c.chip(n === 'alta' ? 'alta' : n === 'baixa' ? 'baixa' : 'média', n === 'alta' ? 'bom' : n === 'baixa' ? 'serio' : 'alerta', ((x.resumo.analise.confianca || {}).motivos || []).join(' · '));
      } },
      { chave: 'res', rotulo: 'Resultado', celula: function (x) { return celulaResultado(x.corrida, x.resumo) || h('span', { class: 'fraco' }, '–'); } }
    );
    return c.tabela({ id: id, colunas: colunas, linhas: lista, aoClicar: function (x) { G.ir('corrida', x.corrida.id); }, vazio: 'Nenhuma corrida com estes filtros.' });
  }

  function render(ctx) {
    var datas = G.banco.datas();
    if (!datas.length) {
      return { titulo: 'Corridas', corpo: c.vazio('Ainda não há corridas no painel',
        'Aqui aparece a agenda do dia com todas as corridas e a análise completa baseada no histórico de carreira dos galgos (abrindo a corrida no site e clicando na página individual de cada participante). Ligue a captura e navegue pelo site: os dados entram na hora.',
        h('a', { class: 'btn btn--primario', href: G.url('dados') }, 'Como capturar as corridas')) };
    }
    var hoje = hojeUK();
    var st = G.ui('corridas', { data: null, dataManual: false, pais: '', pista: '', familia: '', soAnalise: false, soFuturas: false, vista: 'hora' });
    if (ctx.consulta.data && st.dataDaUrl !== ctx.consulta.data) { st.data = ctx.consulta.data; st.dataDaUrl = ctx.consulta.data; st.dataManual = true; }
    var existe = function (d) { return datas.some(function (x) { return x.data === d; }); };
    var agora = Date.now();
    if (!st.data || !existe(st.data) || !st.dataManual) {
      // por padrão: hoje se tiver corridas (ou futuras); senão o próximo dia já com corridas futuras (ex.: noite/madrugada da Austrália); senão última
      var futuras = datas.filter(function (x) { return x.data >= hoje; });
      var hojeTemFutura = existe(hoje) && G.banco.corridasDoDia(hoje).some(function (c0) { return c0.inicio && c0.inicio > agora - 1800000; });
      var proxDiaComFutura = futuras.filter(function (d0) {
        return d0.data > hoje && G.banco.corridasDoDia(d0.data).some(function (c0) { return c0.inicio && c0.inicio > agora && c0.inicio - agora < 20 * 3600000; });
      })[0];
      st.data = hojeTemFutura ? hoje : proxDiaComFutura ? proxDiaComFutura.data : existe(hoje) ? hoje : futuras.length ? futuras[0].data : datas[datas.length - 1].data;
    }
    var todas = G.banco.corridasDoDia(st.data);
    var pistas = {}, familias = {}, paisesBanco = {};
    Object.keys((G.banco.dados && G.banco.dados.corridas) || {}).forEach(function (cid) {
      var cr = G.banco.dados.corridas[cid];
      if (cr && cr.pais) paisesBanco[cr.pais] = 1;
    });
    todas.filter(function (x) { return !st.pais || x.pais === st.pais; }).forEach(function (x) {
      pistas[x.pistaId] = x.pista;
      if (familia(x.grade)) familias[familia(x.grade)] = 1;
    });
    var opcoesPais = [{ valor: '', rotulo: 'Todos' }];
    if (paisesBanco.GB) opcoesPais.push({ valor: 'GB', rotulo: 'Reino Unido' });
    if (paisesBanco.IRE) opcoesPais.push({ valor: 'IRE', rotulo: 'Irlanda' });
    if (paisesBanco.AUS) opcoesPais.push({ valor: 'AUS', rotulo: 'Austrália' });
    var filtradas = todas.filter(function (x) {
      if (st.pais && x.pais !== st.pais) return false;
      if (st.pista && String(x.pistaId) !== String(st.pista)) return false;
      if (st.familia && familia(x.grade) !== st.familia) return false;
      if (st.soAnalise && !temAnaliseCorrida(x)) return false;
      if (st.soFuturas && x.inicio && x.inicio < agora - 120000) return false;
      return true;
    });
    var linhas = filtradas.map(function (x) { return { corrida: x, resumo: resumoAnalise(x) }; });

    var comAnalise = todas.filter(temAnaliseCorrida).length;
    var comResultado = todas.filter(function (x) { return !!G.banco.resultado(x.id); }).length;
    var proxima = todas.filter(function (x) { return x.inicio && x.inicio > agora; })[0] || null;
    var meta = G.banco.dados.meta || {};

    var seletorData = c.selecao('filtro-data', datas.slice().reverse().map(function (d) {
      return { valor: d.data, rotulo: f.data(d.data, true) + (d.data === hoje ? ' (hoje)' : '') + ' · ' + d.corridas + ' corridas' };
    }), st.data, function (v) { st.data = v; st.dataManual = true; st.pista = ''; G.atualizar(); });

    var filtros = h('div', { class: 'barra-filtros' },
      c.campo('Dia', seletorData),
      opcoesPais.length > 2 ? c.campo('País', c.selecao('filtro-pais', opcoesPais, st.pais, function (v) {
        st.pais = v;
        st.pista = '';
        st.familia = '';
        if (v && !G.banco.corridasDoDia(st.data).some(function (x) { return x.pais === v; })) {
          var comPais = datas.filter(function (d0) { return G.banco.corridasDoDia(d0.data).some(function (x) { return x.pais === v; }); });
          if (comPais.length) { st.data = comPais[comPais.length - 1].data; st.dataManual = true; }
        }
        G.atualizar();
      })) : null,
      c.campo('Pista', c.selecao('filtro-pista', [{ valor: '', rotulo: 'Todas (' + Object.keys(pistas).length + ')' }].concat(Object.keys(pistas).sort(function (a, b) { return pistas[a].localeCompare(pistas[b]); }).map(function (id) { return { valor: id, rotulo: pistas[id] }; })), st.pista, function (v) { st.pista = v; G.atualizar(); })),
      c.campo('Categoria', c.selecao('filtro-familia', [{ valor: '', rotulo: 'Todas' }].concat(Object.keys(familias).sort().map(function (k) { return { valor: k, rotulo: k }; })), st.familia, function (v) { st.familia = v; G.atualizar(); })),
      c.marcavel('filtro-analise', 'Só com análise', st.soAnalise, function (v) { st.soAnalise = v; G.atualizar(); }),
      c.marcavel('filtro-futuras', 'Só as que ainda vão largar', st.soFuturas, function (v) { st.soFuturas = v; G.atualizar(); }),
      h('span', { style: { 'margin-left': 'auto' } }, c.grupo('vista', [{ chave: 'hora', rotulo: 'Por horário' }, { chave: 'pista', rotulo: 'Por pista' }], st.vista, function (v) { st.vista = v; G.atualizar(); })));

    var corpo = [];
    if (meta.exemplo && !meta.temDadosProprios) corpo.push(c.aviso('info', h('strong', null, 'Dados incluídos com o painel'), meta.exemploRotulo ? ' (' + meta.exemploRotulo + '). ' : '. ', 'Para ver as corridas de hoje, ', h('a', { href: G.url('dados') }, 'ligue a captura'), ' e navegue pelo site.'));
    corpo.push(c.tiles([
      { rotulo: 'Corridas em ' + f.data(st.data), valor: String(todas.length), nota: Object.keys(pistas).length + (Object.keys(pistas).length === 1 ? ' pista' : ' pistas') },
      { rotulo: 'Com análise', valor: String(comAnalise), nota: comAnalise < todas.length ? 'abra a corrida e a página de cada galgo' : 'todas prontas' },
      { rotulo: 'Próxima largada', valor: proxima ? f.hora(proxima.inicio) : '–', nota: proxima ? proxima.pista + ' · ' + f.contagem(proxima.inicio) : 'nenhuma corrida à frente neste dia' },
      { rotulo: 'Com resultado', valor: String(comResultado), nota: comResultado ? 'veja o placar em Resultados' : 'sincroniza automático (AUS / GBGB)' }
    ]));
    corpo.push(filtros);

    if (st.vista === 'pista') {
      var grupos = {};
      linhas.forEach(function (x) {
        // a mesma pista pode ter duas reuniões no dia: separa quando há um intervalo de mais de 2 h entre corridas
        var k = x.corrida.pistaId;
        if (!grupos[k]) grupos[k] = [];
        grupos[k].push(x);
      });
      Object.keys(grupos).sort(function (a, b) { return (grupos[a][0].corrida.inicio || 0) - (grupos[b][0].corrida.inicio || 0); }).forEach(function (k) {
        var sessoes = [[]];
        grupos[k].forEach(function (x, i) {
          var ant = i ? grupos[k][i - 1] : null;
          if (ant && x.corrida.inicio && ant.corrida.inicio && x.corrida.inicio - ant.corrida.inicio > 2 * 3600000) sessoes.push([]);
          sessoes[sessoes.length - 1].push(x);
        });
        sessoes.forEach(function (sessao, i) {
          var p = sessao[0].corrida, u = sessao[sessao.length - 1].corrida;
          corpo.push(c.secao(p.pista + (sessoes.length > 1 ? ' · ' + (i + 1) + 'ª reunião' : ''), sessao.length + ' corridas · ' + f.hora(p.inicio) + ' às ' + f.hora(u.inicio), tabelaCorridas('tab-corridas-' + k + '-' + i, sessao, false)));
        });
      });
      if (!linhas.length) corpo.push(h('p', { class: 'mudo' }, 'Nenhuma corrida com estes filtros.'));
    } else {
      corpo.push(tabelaCorridas('tab-corridas', linhas, true));
    }
    corpo.push(h('p', { class: 'fraco pequeno' }, 'Horários principais no fuso deste computador; ao lado, a hora local na pista (Reino Unido, Irlanda ou Austrália).'));

    var sincRodando = (G.aus && G.aus.estado && G.aus.estado.rodando) || (G.gbgb && G.gbgb.estado && G.gbgb.estado.rodando);
    return {
      titulo: 'Corridas',
      acoes: [
        (G.aus || G.gbgb) ? c.botao(sincRodando ? 'Sincronizando…' : 'Atualizar dados', function () {
          if (G.aus && G.aus.sincronizar) G.aus.sincronizar({ forcar: true });
          if (G.gbgb && G.gbgb.sincronizar) G.gbgb.sincronizar({ forcar: false });
        }, { id: 'btn-sync-corridas', desabilitado: !!sincRodando, titulo: 'Busca corridas e resultados recentes da Austrália (RaceHub) e do Reino Unido (GBGB)' }) : null,
        h('a', { class: 'btn', href: './ao-vivo.html', target: '_blank', rel: 'noopener', title: 'Abre a página externa de transmissões ao vivo em outra aba' }, 'Ao vivo ↗'),
        c.botao('Abrir o site', function () { G.ponte.abrirSite(); }, { id: 'abrir-site-topo', titulo: 'Abre o Racing Post em outra aba, ligada a este painel' })
      ],
      corpo: corpo
    };
  }

  G.registrar('corridas', { titulo: 'Corridas', render: render });
})(window.G);
