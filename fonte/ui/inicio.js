/* Partida do painel: tema, rodapé do trilho, carga do banco, exemplo embutido e relógio. */
(function (G) {
  'use strict';
  var h = G.h;

  // ---------- tema (auto / claro / escuro) ----------
  function lerPref(chave, padrao) { try { return localStorage.getItem(chave) || padrao; } catch (e) { return padrao; } }
  function gravarPref(chave, valor) { try { localStorage.setItem(chave, valor); } catch (e) { /* armazenamento bloqueado: segue sem lembrar */ } }
  var TEMAS = ['auto', 'claro', 'escuro'];
  function aplicarTema(t) {
    var raiz = document.documentElement;
    if (t === 'claro') raiz.setAttribute('data-theme', 'light');
    else if (t === 'escuro') raiz.setAttribute('data-theme', 'dark');
    else raiz.removeAttribute('data-theme');
  }
  G.tema = lerPref('galgos:tema', 'auto');
  aplicarTema(G.tema);
  G.alternarTema = function () {
    G.tema = TEMAS[(TEMAS.indexOf(G.tema) + 1) % TEMAS.length];
    gravarPref('galgos:tema', G.tema);
    aplicarTema(G.tema);
    pintarRodape();
  };
  G.lerPref = lerPref;
  G.gravarPref = gravarPref;

  // ---------- rodapé do trilho: estado da captura, contagens, tema ----------
  function pintarRodape() {
    var pe = document.getElementById('trilho-pe');
    if (!pe) return;
    var n = G.banco && G.banco.dados ? G.banco.contagens() : { corridas: 0, caes: 0 };
    var ligado = G.estado.captura.conectado;
    pe.replaceChildren(
      h('a', { href: G.url('dados'), title: ligado ? 'A aba do site está enviando capturas para este painel.' : 'Nenhuma aba do site conectada. Clique para ver como capturar.' },
        G.c.chip(ligado ? 'Captura conectada' : 'Captura desligada', ligado ? 'bom' : 'contorno')),
      h('span', { class: 'num' }, n.corridas + ' corridas · ' + n.caes + ' galgos'),
      h('button', { type: 'button', class: 'btn btn--p', id: 'botao-tema', title: 'Alternar entre tema automático, claro e escuro', onclick: G.alternarTema }, 'Tema: ' + G.tema)
    );
  }
  G.aposDesenhar = pintarRodape;

  // ---------- exemplo embutido ----------
  /** Carrega os dados reais embutidos na montagem (reunião capturada na criação do painel). */
  G.carregarExemplo = function () {
    if (!G.EXEMPLO || !G.EXEMPLO.dados) return false;
    G.banco.carregarBanco(G.EXEMPLO.dados, { exemplo: true, exemploRotulo: G.EXEMPLO.rotulo || '' });
    return true;
  };

  // ---------- partida ----------
  function partir() {
    G.banco.iniciar().then(function () {
      var vazio = !G.banco.contagens().corridas && !G.banco.contagens().caes;
      if (vazio && G.EXEMPLO && lerPref('galgos:semExemplo', '') !== '1') G.carregarExemplo();
      G.ponte.iniciar();
      if (G.uk && G.uk.iniciar) G.uk.iniciar();
      if (G.gbgb && G.gbgb.iniciar) G.gbgb.iniciar();
      if (G.aus && G.aus.iniciar) G.aus.iniciar();
      window.addEventListener('hashchange', G.desenhar);
      G.desenhar();
      // relógio: as contagens regressivas se atualizam sozinhas, sem redesenhar a tela
      setInterval(function () { if (!document.hidden) G.c.atualizarLargadas(); }, 15000);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', partir); else partir();
})(window.G);
