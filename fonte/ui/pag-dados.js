/* Tela "Captura e dados": como alimentar o painel, importar/exportar e limpar. */
(function (G) {
  'use strict';
  var h = G.h, c = G.c;
  var armado = {};   // botões de apagar em dois cliques

  function botaoPerigoso(id, rotulo, confirmar, acao) {
    var pronto = armado[id] && Date.now() - armado[id] < 5000;
    return c.botao(pronto ? confirmar : rotulo, function () {
      if (pronto) { armado[id] = 0; acao(); }
      else { armado[id] = Date.now(); G.atualizar(); setTimeout(G.atualizar, 5200); }
    }, { tipo: 'perigo', id: id });
  }

  function linhaFavorito() {
    var a = h('a', { class: 'favorito', href: G.ponte.favorito(), draggable: 'true', title: 'Arraste para a barra de favoritos', onclick: function (e) { e.preventDefault(); c.toast('Este botão é para arrastar até a barra de favoritos do navegador. Depois, clique nele já dentro do site.', 6500); } }, 'Captura Galgos');
    return h('div', { class: 'linha' }, a, h('span', { class: 'mudo' }, '← arraste este botão para a barra de favoritos'));
  }

  function passos() {
    return h('ol', { class: 'passos' },
      h('li', null, h('div', { class: 'pilha pilha--p' },
        h('strong', null, 'Guarde o favorito (uma vez só)'),
        linhaFavorito(),
        h('span', { class: 'mudo pequeno' }, 'Não vê a barra de favoritos? Aperte ', h('kbd', null, 'Ctrl'), ' + ', h('kbd', null, 'Shift'), ' + ', h('kbd', null, 'B'), ' (no Mac: ', h('kbd', null, '⌘'), ' + ', h('kbd', null, 'Shift'), ' + ', h('kbd', null, 'B'), ').'))),
      h('li', null, h('div', { class: 'pilha pilha--p' },
        h('strong', null, 'Abra o site por este botão'),
        h('div', null, c.botao('Abrir o Racing Post em outra aba', function () { G.ponte.abrirSite(); }, { tipo: 'primario', id: 'abrir-site' })),
        h('span', { class: 'mudo pequeno' }, 'Abrir por aqui é o que liga a aba do site a este painel. Deixe esta aba do painel aberta.'))),
      h('li', null, h('div', { class: 'pilha pilha--p' },
        h('strong', null, 'Na aba do site, clique no favorito "Captura Galgos"'),
        h('span', { class: 'mudo' }, 'Aparece um selo "Captura Galgos ligada" no canto da página. Se a página do site for recarregada, o selo some: clique no favorito de novo.'))),
      h('li', null, h('div', { class: 'pilha pilha--p' },
        h('strong', null, 'Navegue normalmente'),
        h('span', { class: 'mudo' }, 'Cada página que você abrir depois do clique é copiada para cá na hora. O favorito não baixa nada sozinho e não faz pedidos ao site: ele só guarda o que o próprio site já carregou para você.'))));
  }

  function oQueAlimenta() {
    var linhas = [
      ['Cards → Today (lista de reuniões)', 'A programação do dia: todas as corridas, com horário, grade e distância.'],
      ['Corrida → página principal (aba Card)', 'Os participantes inscritos, treinador, semente (R/M/W), comentário, SP previsto e links para a página individual de cada galgo.'],
      ['Página individual do galgo (clique no nome ou número)', 'FONTE PRINCIPAL: todo o histórico de carreira do galgo (os 16 campos de todas as corridas registradas) + estatísticas individuais na pista, no trap e na categoria.'],
      ['Corrida → aba Form', 'Complemento rápido: resumo das últimas 5 a 6 corridas quando você ainda não abriu a página individual de todos os participantes.'],
      ['Corrida → aba Stats', 'Complemento de retrospecto recente de cada trap na pista (as vitórias na pista, trap e categoria também já vêm na página individual do galgo).'],
      ['Results → pista → "full meeting results"', 'Os três primeiros de todas as corridas daquela reunião de uma vez. Já alimenta a tela Resultados e o placar de acertos do modelo.'],
      ['Results → uma corrida da reunião', 'A ordem de chegada completa daquela corrida, com tempos, odds e como cada galgo correu.']
    ];
    return h('div', { class: 'rolagem-x' }, h('table', { class: 'tabela' },
      h('thead', null, h('tr', null, h('th', null, 'Página que você abre no site'), h('th', null, 'O que entra no painel'))),
      h('tbody', null, linhas.map(function (l) { return h('tr', null, h('td', { class: 'forte' }, l[0]), h('td', { class: 'quebra' }, l[1])); }))));
  }

  function render() {
    var B = G.banco, n = B.contagens(), meta = B.dados.meta || {};
    var cap = G.estado.captura;
    var entrada = h('input', { type: 'file', id: 'arquivo-importar', accept: '.json,application/json', multiple: true, class: 'so-leitor', onchange: function (e) {
      Array.prototype.forEach.call(e.target.files || [], function (f) {
        G.ponte.lerArquivo(f).then(function (msg) { c.toast(msg, 6500); }, function (err) { c.toast(err.message, 7500); });
      });
      e.target.value = '';
    } });

    var estado = c.tiles([
      { rotulo: 'Captura', valor: cap.conectado ? 'Conectada' : 'Desligada', nota: cap.conectado ? cap.recebidos + ' páginas recebidas nesta sessão' : 'nenhuma aba do site ligada a este painel' },
      { rotulo: 'Corridas guardadas', valor: String(n.corridas), nota: n.resultados + ' com resultado' },
      { rotulo: 'Galgos', valor: String(n.caes), nota: n.runs + ' corridas no histórico' },
      { rotulo: 'Espaço usado', valor: G.fmt.bytes(B.tamanho()), nota: meta.ultimaCaptura ? 'última captura ' + G.fmt.contagem(meta.ultimaCaptura) : 'ainda sem capturas suas' }
    ]);

    var avisos = [];
    if (!B.persistente) avisos.push(c.aviso('alerta', h('strong', null, 'Este navegador não deixou guardar os dados em disco. '), 'O painel funciona, mas tudo some ao fechar a aba. Use a cópia de segurança abaixo antes de fechar, ou abra o painel em outro navegador (Chrome ou Edge).'));
    if (meta.exemplo && !meta.temDadosProprios) {
      var ehDemoSimulado = /simulad/i.test(String(meta.exemploRotulo || ''));
      avisos.push(c.aviso(ehDemoSimulado ? 'alerta' : 'info',
        h('strong', null, ehDemoSimulado ? 'Modo demonstração (banco isolado)' : 'Você está vendo dados incluídos com o painel'),
        meta.exemploRotulo ? ' (' + meta.exemploRotulo + '). ' : '. ',
        ehDemoSimulado
          ? 'Inclui forma pré-corrida simulada apenas para exibição, guardada em banco separado sem contaminar o painel principal. '
          : 'São dados reais, capturados quando o painel foi criado. Quando capturar os seus, eles se somam a estes. ',
        c.botao('Remover os dados incluídos', function () { G.gravarPref('galgos:semExemplo', '1'); B.limpar().then(function () { c.toast('Dados incluídos removidos.'); G.atualizar(); }); }, { tipo: 'fantasma', pequeno: true, id: 'remover-exemplo' })));
    }

    var infoAus = G.aus && typeof G.aus.infoIdade === 'function' ? G.aus.infoIdade() : null;
    if (infoAus && (infoAus.nivel === 'critico' || infoAus.nivel === 'alerta')) {
      avisos.push(c.aviso(infoAus.nivel === 'critico' ? 'serio' : 'alerta',
        h('strong', null, infoAus.nivel === 'critico' ? 'Pacote da Austrália defasado: ' : 'Atenção à idade dos dados da Austrália: '),
        'dados gerados em ' + infoAus.geradoTxt + ' (há ' + infoAus.idadeDadosTxt + ')' +
        (infoAus.consultadoTxt ? ' · última consulta HTTP há ' + infoAus.consultadoTxt + '.' : '.')));
    }

    var corte = (function () { var d = new Date(Date.now() - 30 * 86400000); return d.getFullYear() + '-' + (d.getMonth() < 9 ? '0' : '') + (d.getMonth() + 1) + '-' + (d.getDate() < 10 ? '0' : '') + d.getDate(); })();

    var subAus = infoAus && (infoAus.geradoEm || infoAus.consultadoEm)
      ? h('span', { class: 'pequeno mudo num' },
          'Última consulta HTTP: ' + (infoAus.consultadoTxt ? 'há ' + infoAus.consultadoTxt : '–') +
          ' · Dados do pacote AUS gerados: ' + (infoAus.geradoTxt ? infoAus.geradoTxt + ' (há ' + infoAus.idadeDadosTxt + ')' : 'ainda não lido'))
      : null;

    var corpo = [
      estado,
      avisos,
      c.secao('Sincronização automática (funciona direto no celular e no computador)', 'consulta a cada 20 minutos sem precisar de extensão nem VPN',
        h('div', { class: 'painel pilha pilha--p' },
          h('div', { class: 'linha linha--entre' },
            h('div', { class: 'pilha', style: { gap: '2px' } },
              h('span', { class: 'mudo' }, 'Austrália (8 boxes): corridas do dia com fichas completas (tempos, splits, PIR nas curvas, odds) e resultados oficiais encerrados via RaceHub.'),
              subAus),
            G.aus ? c.botao(G.aus.estado.rodando ? 'Sincronizando AUS…' : 'Atualizar Austrália agora', function () { G.aus.sincronizar({ forcar: true }); }, { id: 'btn-sync-aus-dados', desabilitado: !!G.aus.estado.rodando }) : null),
          h('div', { class: 'linha linha--entre', style: { 'padding-top': '8px', 'border-top': '1px solid var(--borda)' } },
            h('span', { class: 'mudo' }, 'Reino Unido (GBGB): consulta direta à API oficial (api.gbgb.org.uk) para preencher resultados encerrados das pistas britânicas.'),
            G.gbgb ? c.botao(G.gbgb.estado.rodando ? 'Consultando GBGB…' : 'Atualizar UK (GBGB) agora', function () { G.gbgb.sincronizar({ forcar: false }); }, { id: 'btn-sync-gbgb-dados', desabilitado: !!G.gbgb.estado.rodando }) : null))),
      c.secao('Importar capturas ou cópia de segurança (.json)', 'no celular, importe aqui arquivos gerados no computador ou salve seu backup',
        h('div', { class: 'painel linha' },
          c.botao('Escolher arquivo .json…', function () { entrada.click(); }, { tipo: 'primario', id: 'escolher-arquivo' }),
          c.botao('Salvar cópia de segurança', function () {
            var d = new Date();
            var nome = 'painel-galgos-copia-' + d.getFullYear() + (d.getMonth() < 9 ? '0' : '') + (d.getMonth() + 1) + (d.getDate() < 10 ? '0' : '') + d.getDate() + '.json';
            G.ponte.salvarArquivo(nome, JSON.stringify(B.exportar()));
            c.toast('Cópia salva na pasta de downloads: ' + nome);
          }, { id: 'salvar-copia' }),
          c.botao('Restaurar cópia…', function () { entrada.click(); }, { id: 'restaurar-copia' }),
          entrada)),
      c.secao('Captura pelo computador (Racing Post UK & Irlanda)', 'para capturar as corridas e o histórico completo da página individual de cada galgo',
        h('div', { class: 'painel pilha' },
          passos(),
          h('div', { class: 'linha', style: { 'padding-top': '8px', 'border-top': '1px solid var(--borda)' } },
            h('span', { class: 'mudo pequeno' }, 'Alternativa automática no computador (Tampermonkey / Violentmonkey):'),
            /^https?:/i.test(location.protocol)
              ? h('a', { class: 'btn', href: './captura-galgos.user.js', target: '_blank', rel: 'noopener' }, 'Instalar script Tampermonkey')
              : c.botao('Baixar script Tampermonkey', function () {
                  var cab = ['// ==UserScript==', '// @name         Captura Galgos (Painel Galgos)', '// @description  Copia para o Painel Galgos o que o próprio site carrega enquanto você navega. Não faz requisições.', '// @version      1.0', '// @match        https://greyhoundbet.racingpost.com/*', '// @run-at       document-start', '// @grant        none', '// ==/UserScript==', '', G.CAPTURA_FONTE || '', ''].join('\n');
                  G.ponte.salvarArquivo('captura-galgos.user.js', cab);
                }, { id: 'baixar-userscript' })))),
      c.secao('O que cada página do site alimenta', null, oQueAlimenta()),
      c.secao('Limpeza', null,
        h('div', { class: 'linha' },
          botaoPerigoso('apagar-antigas', 'Apagar corridas com mais de 30 dias', 'Toque de novo para confirmar', function () { B.apagarAntesDe(corte).then(function (q) { c.toast(q + ' corridas antigas apagadas. O histórico dos galgos foi mantido.'); G.atualizar(); }); }),
          botaoPerigoso('apagar-tudo', 'Apagar tudo', 'Toque de novo: apaga todos os dados', function () { G.gravarPref('galgos:semExemplo', '1'); B.limpar().then(function () { c.toast('Todos os dados foram apagados deste navegador.'); G.atualizar(); }); }))),
      h('p', { class: 'fraco pequeno' }, 'Os dados ficam guardados localmente neste navegador para uso pessoal. Apenas as sincronizações públicas (RaceHub AUS no próprio GitHub Pages e resultados oficiais GBGB) acessam a rede.')
    ];
    return { titulo: 'Captura e dados', corpo: corpo };
  }

  G.registrar('dados', { titulo: 'Captura e dados', render: render });
})(window.G);
