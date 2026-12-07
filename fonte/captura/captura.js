/* Captura Galgos: roda DENTRO da aba do site greyhoundbet.racingpost.com (favorito ou userscript).
   É passiva: não faz nenhuma requisição. Só guarda uma cópia das respostas que o próprio site
   carrega enquanto você navega e as entrega ao Painel Galgos (janela que abriu o site) ou a um arquivo.
   Escrita em ES5, sem comentários de linha, para funcionar como favorito (javascript:). */
(function () {
  'use strict';
  var W = window, D = document, CHAVE = '__galgosCaptura';
  if (W[CHAVE]) { try { W[CHAVE].mostrar(); } catch (e0) {} return; }

  var NO_SITE = /(^|\.)greyhoundbet\.racingpost\.com$/i.test(location.hostname);
  var ROTAS = /^\/(meeting|card|dog|results)\/blocks\.sd$/;
  var LIMITE_ITENS = 800, LIMITE_BYTES = 48 * 1024 * 1024;
  var est = { itens: [], seq: 0, total: 0, bytes: 0, confirmados: 0, conectado: false, ultimoPainel: 0, sessaoPainel: '', origemPainel: '*', minimizado: false };

  /* ---------- registro passivo ---------- */
  function registrar(urlBruta, texto) {
    try {
      if (typeof texto !== 'string' || texto.length < 3) return;
      var u = new URL(String(urlBruta), location.href);
      if (u.origin !== location.origin || !ROTAS.test(u.pathname)) return;
      var params = {};
      u.searchParams.forEach(function (v, k) { if (k !== '__proto__' && !(k in Object.prototype)) params[k] = v; });
      var item = { id: ++est.seq, rota: u.pathname, params: params, corpo: texto, ts: Date.now(), enviado: false, confirmado: false };
      est.itens.push(item);
      est.total++;
      est.bytes += texto.length;
      while (est.itens.length > LIMITE_ITENS || est.bytes > LIMITE_BYTES) { est.bytes -= est.itens.shift().corpo.length; }
      enviarPendentes();
      pintar();
    } catch (e1) {}
  }

  function instalarGanchos() {
    try {
      var abrir = XMLHttpRequest.prototype.open, mandar = XMLHttpRequest.prototype.send;
      XMLHttpRequest.prototype.open = function (metodo, url) {
        try { this.__galgosUrl = url; } catch (e2) {}
        return abrir.apply(this, arguments);
      };
      XMLHttpRequest.prototype.send = function () {
        var x = this;
        try {
          x.addEventListener('load', function () {
            try { if (x.status === 200 && (x.responseType === '' || x.responseType === 'text')) registrar(x.__galgosUrl, x.responseText); } catch (e3) {}
          });
        } catch (e4) {}
        return mandar.apply(this, arguments);
      };
    } catch (e5) {}
    try {
      if (typeof W.fetch === 'function') {
        var buscar = W.fetch;
        W.fetch = function (entrada) {
          var p = buscar.apply(this, arguments);
          try {
            var url = typeof entrada === 'string' ? entrada : (entrada && entrada.url);
            p.then(function (r) {
              try {
                if (!r || !r.ok || !url) return;
                var u = new URL(String(url), location.href);
                if (u.origin !== location.origin || !ROTAS.test(u.pathname)) return;
                r.clone().text().then(function (t) { registrar(url, t); }, function () {});
              } catch (e6) {}
            }, function () {});
          } catch (e7) {}
          return p;
        };
      }
    } catch (e8) {}
  }

  /* ---------- conversa com o painel (a janela que abriu esta aba) ---------- */
  function painel() { try { return W.opener && !W.opener.closed ? W.opener : null; } catch (e9) { return null; } }

  function ola() {
    var p = painel();
    if (p) { try { p.postMessage({ tipo: 'galgos:ola', v: 1, capturados: est.total }, '*'); } catch (e10) {} }
    if (est.conectado && Date.now() - est.ultimoPainel > 16000) { est.conectado = false; pintar(); }
    if (!raiz || !raiz.isConnected) pintar();
  }

  function enviarPendentes() {
    if (!est.conectado) return;
    var p = painel();
    if (!p) { est.conectado = false; return; }
    var destino = est.origemPainel || '*';
    for (var i = 0; i < est.itens.length; i++) {
      var it = est.itens[i];
      if (it.enviado) continue;
      try {
        p.postMessage({ tipo: 'galgos:captura', v: 1, itens: [{ id: it.id, rota: it.rota, params: it.params, corpo: it.corpo, ts: it.ts }] }, destino);
        it.enviado = true;
      } catch (e11) { break; }
    }
  }

  W.addEventListener('message', function (ev) {
    try {
      var d = ev.data;
      if (!d || typeof d !== 'object' || ev.source !== painel()) return;
      if (d.tipo === 'galgos:painel') {
        var era = est.conectado;
        est.conectado = true;
        est.ultimoPainel = Date.now();
        est.origemPainel = (ev.origin && ev.origin !== 'null') ? ev.origin : '*';
        var trocouSessao = d.sessao && d.sessao !== est.sessaoPainel;
        if (trocouSessao) {
          var tinhaSessao = !!est.sessaoPainel;
          est.sessaoPainel = String(d.sessao);
          for (var j = 0; j < est.itens.length; j++) {
            if (d.vazio || !est.itens[j].confirmado) {
              est.itens[j].enviado = false;
              if (d.vazio) est.itens[j].confirmado = false;
            }
          }
          if (d.vazio && tinhaSessao) est.confirmados = 0;
        }
        if (!era || trocouSessao) { enviarPendentes(); pintar(); }
      } else if (d.tipo === 'galgos:ok') {
        if (Array.isArray(d.ids) && d.ids.length) {
          for (var k = 0; k < est.itens.length; k++) {
            if (d.ids.indexOf(est.itens[k].id) >= 0 && !est.itens[k].confirmado) {
              est.itens[k].confirmado = true;
              est.confirmados++;
            }
          }
        } else {
          est.confirmados += Number(d.quantos) || 0;
          for (var m = 0; m < est.itens.length; m++) { if (est.itens[m].enviado) est.itens[m].confirmado = true; }
        }
        est.ultimoPainel = Date.now();
        pintar();
      }
    } catch (e12) {}
  });

  /* ---------- arquivo (quando não há painel ligado) ---------- */
  function dois(n) { return (n < 10 ? '0' : '') + n; }
  function baixar() {
    try {
      var agora = new Date();
      var nome = 'capturas-galgos-' + agora.getFullYear() + dois(agora.getMonth() + 1) + dois(agora.getDate()) + '-' + dois(agora.getHours()) + dois(agora.getMinutes()) + '.json';
      var conteudo = JSON.stringify({ tipo: 'galgos:arquivo', v: 1, criado: Date.now(), itens: est.itens.map(function (i) { return { rota: i.rota, params: i.params, corpo: i.corpo, ts: i.ts }; }) });
      var blob = new Blob([conteudo], { type: 'application/json' });
      var a = D.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = nome;
      a.style.display = 'none';
      D.body.appendChild(a);
      a.click();
      setTimeout(function () { try { URL.revokeObjectURL(a.href); a.remove(); } catch (e13) {} }, 4000);
    } catch (e14) {}
  }

  /* ---------- selo na página ---------- */
  var raiz = null, caixa = null;
  function el(tag, estilo, texto) {
    var n = D.createElement(tag);
    if (estilo) n.setAttribute('style', estilo);
    if (texto !== undefined && texto !== null) n.textContent = texto;
    return n;
  }
  function montar() {
    if (raiz && raiz.isConnected) return;
    raiz = el('div', 'position:fixed;right:14px;bottom:14px;z-index:2147483647;all:initial;position:fixed;right:14px;bottom:14px;z-index:2147483647;');
    var sombra = raiz.attachShadow ? raiz.attachShadow({ mode: 'open' }) : raiz;
    caixa = el('div', 'font:13px/1.4 system-ui,-apple-system,Segoe UI,Arial,sans-serif;color:#0b0b0b;background:#fcfcfb;border:1px solid #c3c2b7;border-radius:10px;box-shadow:0 6px 24px rgba(0,0,0,.25);padding:10px 12px;max-width:280px;');
    sombra.appendChild(caixa);
    (D.body || D.documentElement).appendChild(raiz);
  }
  function botao(texto, aoClicar, forte) {
    var b = el('button', 'font:600 12px system-ui,-apple-system,Segoe UI,Arial,sans-serif;cursor:pointer;border-radius:6px;padding:5px 10px;border:1px solid ' + (forte ? '#2a78d6' : '#c3c2b7') + ';background:' + (forte ? '#2a78d6' : '#fcfcfb') + ';color:' + (forte ? '#fff' : '#0b0b0b') + ';', texto);
    b.type = 'button';
    b.addEventListener('click', aoClicar);
    return b;
  }
  function pintar() {
    try {
      montar();
      while (caixa.firstChild) caixa.removeChild(caixa.firstChild);
      if (!NO_SITE) {
        caixa.appendChild(el('div', 'font-weight:700;margin-bottom:4px;', 'Captura Galgos'));
        caixa.appendChild(el('div', 'color:#52514e;', 'Este favorito só funciona no site greyhoundbet.racingpost.com. Abra o site e clique de novo.'));
        return;
      }
      if (est.minimizado) {
        var pilula = botao('Galgos ' + (est.conectado ? '✓ ' : '• ') + est.total, function () { est.minimizado = false; pintar(); }, est.conectado);
        pilula.title = 'Captura ligada. Clique para abrir.';
        caixa.setAttribute('style', 'all:initial;');
        caixa.appendChild(pilula);
        return;
      }
      caixa.setAttribute('style', 'font:13px/1.4 system-ui,-apple-system,Segoe UI,Arial,sans-serif;color:#0b0b0b;background:#fcfcfb;border:1px solid #c3c2b7;border-radius:10px;box-shadow:0 6px 24px rgba(0,0,0,.25);padding:10px 12px;max-width:280px;');
      var topo = el('div', 'display:flex;align-items:center;gap:8px;margin-bottom:4px;');
      topo.appendChild(el('span', 'display:inline-block;width:9px;height:9px;border-radius:50%;background:' + (est.conectado ? '#0ca30c' : '#fab219') + ';'));
      topo.appendChild(el('strong', 'flex:1;', 'Captura Galgos ligada'));
      var menos = el('button', 'all:unset;cursor:pointer;color:#52514e;font:700 14px system-ui;padding:0 4px;', '–');
      menos.title = 'Minimizar';
      menos.addEventListener('click', function () { est.minimizado = true; pintar(); });
      topo.appendChild(menos);
      caixa.appendChild(topo);
      caixa.appendChild(el('div', 'font-variant-numeric:tabular-nums;', est.total + (est.total === 1 ? ' página capturada' : ' páginas capturadas')));
      if (est.conectado) {
        caixa.appendChild(el('div', 'color:#006300;', 'Painel conectado: ' + est.confirmados + ' recebidas'));
      } else {
        caixa.appendChild(el('div', 'color:#7a5200;margin-bottom:6px;', painel() ? 'Procurando o painel…' : 'Painel não conectado nesta aba.'));
        if (est.itens.length) caixa.appendChild(botao('Baixar arquivo (' + est.itens.length + ')', baixar, true));
      }
      if (!est.total) caixa.appendChild(el('div', 'color:#52514e;margin-top:6px;', 'Navegue normalmente: abra a corrida (Card) e clique no nome de cada galgo para capturar todo o histórico da carreira (a aba Form serve como complemento).'));
    } catch (e15) {}
  }

  W[CHAVE] = { mostrar: function () { est.minimizado = false; pintar(); }, estado: est, baixar: baixar };
  if (NO_SITE) {
    instalarGanchos();
    ola();
    setInterval(ola, 4000);
  }
  if (D.body) pintar(); else D.addEventListener('DOMContentLoaded', pintar);
})();
