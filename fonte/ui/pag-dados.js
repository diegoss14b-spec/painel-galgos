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
      ['Corrida → aba Card', 'Os seis galgos, treinador, comentário, SP previsto e o tempo previsto pelo Racing Post.'],
      ['Corrida → aba Form', 'O principal: as últimas corridas de cada galgo (tempos, curvas, observações, peso, grade). É com isso que o painel classifica e compara.'],
      ['Corrida → aba Stats', 'Vitórias/corridas de cada galgo na pista, no trap e na categoria; e o retrospecto recente de cada trap.'],
      ['Ficha do galgo (clique no nome)', 'O histórico de vida completo do galgo, para gráficos e análises mais firmes.'],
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
    if (meta.exemplo && !meta.temDadosProprios) avisos.push(c.aviso('info', h('strong', null, 'Você está vendo dados incluídos com o painel'), meta.exemploRotulo ? ' (' + meta.exemploRotulo + '). ' : '. ', 'São dados reais, capturados quando o painel foi criado. Quando capturar os seus, eles se somam a estes. ',
      c.botao('Remover os dados incluídos', function () { G.gravarPref('galgos:semExemplo', '1'); B.limpar().then(function () { c.toast('Dados incluídos removidos.'); G.atualizar(); }); }, { tipo: 'fantasma', pequeno: true, id: 'remover-exemplo' })));

    var corte = (function () { var d = new Date(Date.now() - 30 * 86400000); return d.getFullYear() + '-' + (d.getMonth() < 9 ? '0' : '') + (d.getMonth() + 1) + '-' + (d.getDate() < 10 ? '0' : '') + d.getDate(); })();

    var corpo = [
      estado,
      avisos,
      c.secao('Como capturar', 'leva um minuto para preparar; depois é só navegar', h('div', { class: 'painel' }, passos())),
      c.secao('O que cada página do site alimenta', null, oQueAlimenta()),
      c.secao('Sem o favorito: Tampermonkey ou arquivo', null,
        h('div', { class: 'painel pilha' },
          h('p', { class: 'mudo' }, 'Quem usa Tampermonkey ou Violentmonkey pode instalar o script automático abaixo (ele liga a captura sozinho toda vez que o site abre, sem precisar clicar no favorito). Se você abriu o site sem passar pelo painel, também pode baixar o arquivo de captura no selo e arrastá-lo para cá.'),
          h('div', { class: 'linha' },
            /^https?:/i.test(location.protocol)
              ? h('a', { class: 'btn btn--primario', href: './captura-galgos.user.js', target: '_blank', rel: 'noopener' }, 'Instalar no Tampermonkey (captura-galgos.user.js)')
              : c.botao('Baixar captura-galgos.user.js', function () {
                  var cab = ['// ==UserScript==', '// @name         Captura Galgos (Painel Galgos)', '// @description  Copia para o Painel Galgos o que o próprio site carrega enquanto você navega. Não faz requisições.', '// @version      1.0', '// @match        https://greyhoundbet.racingpost.com/*', '// @run-at       document-start', '// @grant        none', '// ==/UserScript==', '', G.CAPTURA_FONTE || '', ''].join('\n');
                  G.ponte.salvarArquivo('captura-galgos.user.js', cab);
                }, { tipo: 'primario', id: 'baixar-userscript' }),
            c.botao('Escolher arquivo de captura…', function () { entrada.click(); }, { id: 'escolher-arquivo' }),
            entrada))),
      c.secao('Sincronização automática: Reino Unido (GBGB) e Austrália (RaceHub)', 'atualiza a cada 20 minutos sem precisar de VPN nem abrir páginas manualmente',
        h('div', { class: 'painel pilha pilha--p' },
          h('div', { class: 'linha linha--entre' },
            h('span', { class: 'mudo' }, 'Austrália (8 boxes): o GitHub Actions atualiza de 20 em 20 minutos as corridas do dia com fichas completas (tempos, splits, PIR nas curvas, odds) e resultados oficiais encerrados, direto no painel sem VPN.'),
            G.aus ? c.botao(G.aus.estado.rodando ? 'Sincronizando AUS…' : 'Atualizar Austrália agora', function () { G.aus.sincronizar({ forcar: true }); }, { id: 'btn-sync-aus-dados', desabilitado: !!G.aus.estado.rodando }) : null),
          h('div', { class: 'linha linha--entre', style: { 'padding-top': '8px', 'border-top': '1px solid var(--borda)' } },
            h('span', { class: 'mudo' }, 'Reino Unido (GBGB): o painel consulta sozinho a API oficial (api.gbgb.org.uk) de 20 em 20 minutos para preencher resultados encerrados. Pistas da Irlanda continuam vindo pela aba Results do site.'),
            G.gbgb ? c.botao(G.gbgb.estado.rodando ? 'Consultando GBGB…' : 'Atualizar UK (GBGB) agora', function () { G.gbgb.sincronizar({ forcar: false }); }, { id: 'btn-sync-gbgb-dados', desabilitado: !!G.gbgb.estado.rodando }) : null))),
      c.secao('Cópia de segurança', 'os dados ficam só neste navegador; a cópia serve para trocar de computador ou guardar',
        h('div', { class: 'linha' },
          c.botao('Salvar cópia em arquivo', function () {
            var d = new Date();
            var nome = 'painel-galgos-copia-' + d.getFullYear() + (d.getMonth() < 9 ? '0' : '') + (d.getMonth() + 1) + (d.getDate() < 10 ? '0' : '') + d.getDate() + '.json';
            G.ponte.salvarArquivo(nome, JSON.stringify(B.exportar()));
            c.toast('Cópia salva na pasta de downloads: ' + nome);
          }, { id: 'salvar-copia' }),
          c.botao('Restaurar de um arquivo…', function () { entrada.click(); }, { id: 'restaurar-copia' }))),
      c.secao('Limpeza', null,
        h('div', { class: 'linha' },
          botaoPerigoso('apagar-antigas', 'Apagar corridas com mais de 30 dias', 'Clique de novo para confirmar', function () { B.apagarAntesDe(corte).then(function (q) { c.toast(q + ' corridas antigas apagadas. O histórico dos galgos foi mantido.'); G.atualizar(); }); }),
          botaoPerigoso('apagar-tudo', 'Apagar tudo', 'Clique de novo: isto apaga todos os dados', function () { G.gravarPref('galgos:semExemplo', '1'); B.limpar().then(function () { c.toast('Todos os dados foram apagados deste navegador.'); G.atualizar(); }); }))),
      h('p', { class: 'fraco pequeno' }, 'Os dados das corridas pertencem ao Racing Post e ficam guardados só neste computador, para uso pessoal. O painel não tem acesso à internet: nada do que está aqui é enviado para lugar nenhum.')
    ];
    return { titulo: 'Captura e dados', corpo: corpo };
  }

  G.registrar('dados', { titulo: 'Captura e dados', render: render });
})(window.G);
