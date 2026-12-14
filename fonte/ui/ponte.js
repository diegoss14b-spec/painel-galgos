/* Ponte de captura (lado do painel): recebe o que o favorito "Captura Galgos" copia na aba do site,
   lê arquivos de captura/cópia e monta o endereço do favorito. Só aceita mensagens do site do Racing Post. */
(function (G) {
  'use strict';
  var ORIGEM_SITE = 'https://greyhoundbet.racingpost.com';
  var SESSAO = String(Date.now()) + '-' + Math.random().toString(36).slice(2, 8);
  var P = { janela: null, ultimoOla: 0, recebidos: 0, lotes: [], sessao: SESSAO };
  var temporizador = null, acumulado = null;

  function conectado() { return Date.now() - P.ultimoOla < 13000; }

  function aoReceber(ev) {
    if (ev.origin !== ORIGEM_SITE) return;                 // qualquer outra origem é ignorada
    var d = ev.data;
    if (!d || typeof d !== 'object') return;
    if (d.tipo === 'galgos:ola') {
      var era = conectado();
      P.ultimoOla = Date.now();
      P.janela = ev.source;
      var cnt = G.banco && G.banco.dados ? G.banco.contagens() : { corridas: 0, caes: 0, resultados: 0 };
      var semDados = !cnt.corridas && !cnt.caes && !cnt.resultados;
      try { ev.source.postMessage({ tipo: 'galgos:painel', v: 1, sessao: SESSAO, vazio: semDados }, ORIGEM_SITE); } catch (e) { /* aba fechada */ }
      if (!era) { G.estado.captura.conectado = true; G.atualizar(); }
      return;
    }
    if (d.tipo === 'galgos:captura' && Array.isArray(d.itens)) {
      P.ultimoOla = Date.now();
      var itens = d.itens.filter(itemValido);
      if (!itens.length) return;
      var r = G.banco.ingerir(itens, 'captura');
      P.recebidos += itens.length;
      G.estado.captura.recebidos = P.recebidos;
      G.estado.captura.ultimo = Date.now();
      var ids = itens.map(function (it) { return it.id; }).filter(Boolean);
      try { ev.source.postMessage({ tipo: 'galgos:ok', v: 1, quantos: itens.length, ids: ids, sessao: SESSAO }, ORIGEM_SITE); } catch (e2) { /* aba fechada */ }
      anunciar(r);
      G.atualizar();
    }
  }

  function itemValido(it) {
    return it && typeof it === 'object' && typeof it.rota === 'string' && typeof it.corpo === 'string' && it.corpo.length < 8 * 1024 * 1024 && it.params && typeof it.params === 'object';
  }

  // agrupa os recados para não empilhar um toast por página capturada
  function anunciar(r) {
    if (!acumulado) acumulado = { aceitos: 0, corridas: 0, caes: 0, resultados: 0 };
    acumulado.aceitos += r.aceitos; acumulado.corridas += r.corridas; acumulado.caes += r.caes; acumulado.resultados += r.resultados;
    clearTimeout(temporizador);
    temporizador = setTimeout(function () {
      var a = acumulado; acumulado = null;
      if (!a.aceitos) return;
      var partes = [];
      if (a.corridas) partes.push(a.corridas + (a.corridas === 1 ? ' corrida' : ' corridas'));
      if (a.caes) partes.push(a.caes + (a.caes === 1 ? ' galgo' : ' galgos'));
      if (a.resultados) partes.push(a.resultados + (a.resultados === 1 ? ' resultado' : ' resultados'));
      G.c.toast('Captura recebida: ' + (partes.join(', ') || a.aceitos + ' páginas') + '.');
    }, 900);
  }

  /** Abre o site em outra aba mantendo o vínculo com o painel (é esse vínculo que permite receber as capturas). */
  function abrirSite() {
    var w = window.open(ORIGEM_SITE + '/', 'galgos_site');
    if (!w) { G.c.toast('O navegador bloqueou a nova aba. Permita pop-ups para este arquivo e tente de novo.'); return null; }
    P.janela = w;
    return w;
  }

  /** Slug da pista para as URLs do novo site do Racing Post (com fallback '_' que o próprio site redireciona). */
  function slugPista(corrida) {
    if (!corrida) return '_';
    var p = G.banco && G.banco.pista && corrida.pistaId ? G.banco.pista(corrida.pistaId) : null;
    if (p && typeof p.slug === 'string' && p.slug) return p.slug;
    var nome = String(corrida.pista || (p && p.nome) || '').trim();
    if (!nome) return '_';
    if (/^curraheen/i.test(nome)) return 'cork';
    if (/^brighton/i.test(nome)) return 'hove';
    var s = nome.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return s || '_';
  }

  /** Endereço de uma corrida no site (aba 'card' | 'form' | 'stats' | 'predictor', ou URL direta em `urlFonte` para Austrália). */
  function urlCorrida(corrida, aba) {
    if (corrida && typeof corrida.urlFonte === 'string' && /^https?:\/\//i.test(corrida.urlFonte)) return corrida.urlFonte;
    if (!corrida || !corrida.data || !corrida.id) return ORIGEM_SITE + '/racecards';
    var cid = String(corrida.id);
    if (!/^\d+$/.test(cid)) {
      return ORIGEM_SITE + '/racecards/' + encodeURIComponent(String(corrida.data)) + '/' + encodeURIComponent(slugPista(corrida));
    }
    var tab = String(aba || 'form').toLowerCase();
    var sufixo = (tab === 'form' || tab === 'stats' || tab === 'predictor' || tab === 'smart-view') ? ('/' + tab) : '';
    return ORIGEM_SITE + '/racecards/' + encodeURIComponent(String(corrida.data)) + '/' + encodeURIComponent(slugPista(corrida)) + '/' + encodeURIComponent(cid) + sufixo;
  }
  /** Endereço do resultado de uma corrida no site. */
  function urlResultado(corrida) {
    if (corrida && typeof corrida.urlFonte === 'string' && /^https?:\/\//i.test(corrida.urlFonte)) return corrida.urlFonte;
    if (!corrida || !corrida.data || !corrida.id) return ORIGEM_SITE + '/results';
    var cid = String(corrida.id);
    if (!/^\d+$/.test(cid)) {
      return ORIGEM_SITE + '/results/' + encodeURIComponent(String(corrida.data)) + '/' + encodeURIComponent(slugPista(corrida));
    }
    return ORIGEM_SITE + '/results/' + encodeURIComponent(String(corrida.data)) + '/' + encodeURIComponent(slugPista(corrida)) + '/' + encodeURIComponent(cid);
  }
  /** Link que leva a aba do site (a mesma já ligada ao painel) para uma corrida. Com a captura ligada, ela entra no painel na hora. */
  function linkCorrida(corrida, aba, rotulo, classe) {
    return G.h('a', { class: classe || 'btn', href: urlCorrida(corrida, aba), target: 'galgos_site', title: 'Abre esta corrida na aba do site. Com a captura ligada, ela entra no painel na hora.' }, rotulo);
  }

  /** Endereço javascript: do favorito, a partir do código-fonte embutido na montagem. */
  function favorito() { return 'javascript:' + encodeURIComponent(G.CAPTURA_FONTE || '') + 'void 0'; }

  /** Lê um arquivo .json escolhido/arrastado: capturas do favorito ou cópia de segurança do painel. Devolve Promise com um resumo em texto. */
  function lerArquivo(arquivo) {
    return new Promise(function (ok, falha) {
      if (arquivo.size > 200 * 1024 * 1024) { falha(new Error('Arquivo grande demais (' + G.fmt.bytes(arquivo.size) + ').')); return; }
      var leitor = new FileReader();
      leitor.onerror = function () { falha(new Error('Não consegui ler o arquivo.')); };
      leitor.onload = function () {
        var obj;
        try { obj = JSON.parse(String(leitor.result)); } catch (e) { falha(new Error('O arquivo não é um JSON válido. Use o arquivo baixado pelo favorito "Captura Galgos" ou uma cópia de segurança do painel.')); return; }
        try { ok(importarObjeto(obj)); } catch (e2) { falha(e2); }
      };
      leitor.readAsText(arquivo);
    });
  }

  function importarObjeto(obj) {
    if (obj && obj.tipo === 'galgos:arquivo' && Array.isArray(obj.itens)) {
      var r = G.banco.ingerir(obj.itens.filter(itemValido), 'arquivo');
      G.atualizar();
      return r.aceitos + ' de ' + r.itens + ' páginas importadas (' + r.corridas + ' corridas, ' + r.caes + ' galgos, ' + r.resultados + ' resultados).';
    }
    if (obj && obj.tipo === 'galgos:copia') {
      G.banco.importarCopia(obj);
      G.atualizar();
      var n = G.banco.contagens();
      return 'Cópia de segurança restaurada: ' + n.corridas + ' corridas e ' + n.caes + ' galgos no painel.';
    }
    if (Array.isArray(obj) && obj.length && itemValido(obj[0])) {
      var r2 = G.banco.ingerir(obj.filter(itemValido), 'arquivo');
      G.atualizar();
      return r2.aceitos + ' de ' + r2.itens + ' páginas importadas.';
    }
    throw new Error('Não reconheci este arquivo. Use o arquivo baixado pelo favorito "Captura Galgos" ou uma cópia de segurança do painel.');
  }

  /** Oferece um arquivo para salvar (cópia de segurança). */
  function salvarArquivo(nome, texto) {
    var blob = new Blob([texto], { type: 'application/json' });
    var a = G.h('a', { href: URL.createObjectURL(blob), download: nome, style: { display: 'none' } });
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  }

  function iniciar() {
    window.addEventListener('message', aoReceber);
    // o estado "conectado" expira sozinho quando a aba do site some
    setInterval(function () {
      var agora = conectado();
      if (G.estado.captura.conectado !== agora) { G.estado.captura.conectado = agora; G.atualizar(); }
    }, 5000);
    // arrastar um arquivo para qualquer lugar da janela importa
    window.addEventListener('dragover', function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0) e.preventDefault(); });
    window.addEventListener('drop', function (e) {
      if (!e.dataTransfer || !e.dataTransfer.files || !e.dataTransfer.files.length) return;
      e.preventDefault();
      Array.prototype.forEach.call(e.dataTransfer.files, function (f) {
        lerArquivo(f).then(function (msg) { G.c.toast(msg, 6000); }, function (err) { G.c.toast(err.message, 7000); });
      });
    });
  }

  P.ORIGEM_SITE = ORIGEM_SITE;
  P.conectado = conectado;
  P.abrirSite = abrirSite;
  P.favorito = favorito;
  P.urlCorrida = urlCorrida;
  P.urlResultado = urlResultado;
  P.linkCorrida = linkCorrida;
  P.lerArquivo = lerArquivo;
  P.importarObjeto = importarObjeto;
  P.salvarArquivo = salvarArquivo;
  P.iniciar = iniciar;
  G.ponte = P;
})(window.G);
