/* Núcleo da interface: criação segura de DOM, estado, rotas e formatação.
   Regra de ouro: todo texto vindo dos dados capturados é NÃO CONFIÁVEL e entra na página
   apenas como nó de texto (h() faz isso). Nunca use innerHTML com dados. */
(function (G) {
  'use strict';

  var SVGNS = 'http://www.w3.org/2000/svg';

  function aplicarProps(el, props, svg) {
    if (!props) return;
    Object.keys(props).forEach(function (k) {
      var v = props[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'class') { if (svg) el.setAttribute('class', v); else el.className = v; }
      else if (k === 'style' && typeof v === 'object') { Object.keys(v).forEach(function (p) { el.style.setProperty(p, v[p]); }); }
      else if (k === 'dataset') { Object.keys(v).forEach(function (d) { el.dataset[d] = v[d]; }); }
      else if (k.slice(0, 2) === 'on' && typeof v === 'function') { el.addEventListener(k.slice(2).toLowerCase(), v); }
      else if (k === 'value' && !svg) { el.value = v; }
      else if (k === 'checked' || k === 'disabled' || k === 'selected' || k === 'open' || k === 'hidden') { if (v) el.setAttribute(k, ''); }
      else if (v === true) { el.setAttribute(k, ''); }
      else { el.setAttribute(k, String(v)); }
    });
  }

  function anexar(el, filhos) {
    filhos.forEach(function (f) {
      if (f === null || f === undefined || f === false || f === true) return;
      if (Array.isArray(f)) { anexar(el, f); return; }
      if (f instanceof Node) { el.appendChild(f); return; }
      el.appendChild(document.createTextNode(String(f)));
    });
  }

  /** Cria um elemento HTML. Strings/números viram texto; null/false são ignorados; arrays são achatados. */
  function h(tag, props) {
    var el = document.createElement(tag);
    aplicarProps(el, props, false);
    anexar(el, Array.prototype.slice.call(arguments, 2));
    return el;
  }

  /** Cria um elemento SVG (mesma assinatura de h). */
  function s(tag, props) {
    var el = document.createElementNS(SVGNS, tag);
    aplicarProps(el, props, true);
    anexar(el, Array.prototype.slice.call(arguments, 2));
    return el;
  }

  var TEM = Object.prototype.hasOwnProperty;

  // ---------- estado e redesenho ----------
  var estado = {
    rota: { pagina: 'corridas', args: [], consulta: {} },
    ui: Object.create(null), // estado de interface por página (filtros, abas, ordenação)
    versaoDados: 0,  // incrementa a cada ingestão; serve de chave de cache
    captura: { conectado: false, recebidos: 0, ultimo: 0 }
  };
  var paginas = Object.create(null);
  var agendado = false;

  /** Estado de interface de uma página, com valores padrão. */
  function ui(pagina, padrao) {
    var ch = String(pagina || '');
    if (!estado.ui[ch]) estado.ui[ch] = {};
    if (padrao) Object.keys(padrao).forEach(function (k) { if (!TEM.call(estado.ui[ch], k)) estado.ui[ch][k] = padrao[k]; });
    return estado.ui[ch];
  }

  /** Pede um redesenho da página atual (agrupa chamadas no mesmo quadro). */
  function atualizar() {
    if (agendado) return;
    agendado = true;
    (window.requestAnimationFrame || setTimeout)(function () { agendado = false; desenhar(); });
  }

  function lerRota() {
    var bruto = (location.hash || '').replace(/^#\/?/, '');
    var partes = bruto.split('?');
    var caminho = partes[0].split('/').filter(Boolean).map(function (p) { try { return decodeURIComponent(p); } catch (e) { return p; } });
    var consulta = Object.create(null);
    (partes[1] || '').split('&').filter(Boolean).forEach(function (kv) {
      var i = kv.indexOf('=');
      var k = i < 0 ? kv : kv.slice(0, i);
      var v = i < 0 ? '' : kv.slice(i + 1);
      try { k = decodeURIComponent(k); } catch (e) {}
      try { v = decodeURIComponent(v); } catch (e2) {}
      if (k && k !== '__proto__') consulta[k] = v;
    });
    return { pagina: caminho[0] || 'corridas', args: caminho.slice(1), consulta: consulta };
  }

  /** Monta um endereço interno: G.url('corrida', 2237169) -> '#/corrida/2237169'. */
  function url() {
    var partes = Array.prototype.slice.call(arguments).map(function (p) { return encodeURIComponent(String(p)); });
    return '#/' + partes.join('/');
  }
  function ir() { location.hash = url.apply(null, arguments); }

  function registrar(nome, def) { paginas[nome] = def; }

  function desenhar() {
    var raiz = document.getElementById('palco');
    if (!raiz) return;
    if (G.c && G.c.esconderDica) G.c.esconderDica();
    estado.rota = lerRota();
    var def = paginas[estado.rota.pagina] || paginas.corridas;
    // preserva foco/seleção e rolagem entre redesenhos (os campos precisam de id estável)
    var ativo = document.activeElement;
    var foco = ativo && ativo.id ? { id: ativo.id, ini: safeSel(ativo, 'selectionStart'), fim: safeSel(ativo, 'selectionEnd') } : null;
    var mesmaPagina = raiz.dataset.pagina === location.hash;
    var rolagem = mesmaPagina ? window.scrollY : 0;
    var saida;
    try {
      saida = def.render({ rota: estado.rota, args: estado.rota.args, consulta: estado.rota.consulta });
    } catch (erro) {
      console.error(erro);
      saida = { titulo: 'Algo deu errado nesta tela', corpo: h('div', { class: 'aviso aviso--critico' }, h('span', { class: 'aviso__icone' }, '!'), h('div', null, 'Não foi possível montar esta tela: ', String(erro && erro.message || erro), '. Os seus dados continuam guardados.')) };
    }
    raiz.replaceChildren(
      h('header', { class: 'cabecalho' },
        h('div', { class: 'cabecalho__titulo' }, saida.migalha ? h('div', { class: 'migalha' }, saida.migalha) : null, h('h1', null, saida.titulo || def.titulo || '')),
        saida.acoes ? h('div', { class: 'cabecalho__acoes' }, saida.acoes) : null),
      h('main', { class: 'conteudo', id: 'conteudo' }, saida.corpo)
    );
    raiz.dataset.pagina = location.hash;
    document.title = (saida.titulo || def.titulo || 'Painel') + ' · Painel Galgos';
    marcarNav();
    if (foco) {
      var el = document.getElementById(foco.id);
      if (el && el.focus) {
        el.focus({ preventScroll: true });
        if (foco.ini !== null && el.setSelectionRange) { try { el.setSelectionRange(foco.ini, foco.fim); } catch (e) { /* tipo sem seleção */ } }
      }
    }
    window.scrollTo(0, rolagem);
    if (typeof G.aposDesenhar === 'function') G.aposDesenhar();
  }
  function safeSel(el, prop) { try { return typeof el[prop] === 'number' ? el[prop] : null; } catch (e) { return null; } }

  function marcarNav() {
    var atual = estado.rota.pagina;
    var grupo = (paginas[atual] && paginas[atual].grupo) || atual;
    Array.prototype.forEach.call(document.querySelectorAll('.nav a'), function (a) {
      if (a.dataset.pagina === grupo) {
        a.setAttribute('aria-current', 'page');
        try { if (window.innerWidth <= 900 && a.scrollIntoView) a.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) {}
      } else {
        a.removeAttribute('aria-current');
      }
    });
  }

  // ---------- formatação ----------
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  var MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  var fmt = {
    /** Tempo em segundos com 2 casas (igual ao site): 29.59 */
    tempo: function (x) { return x === null || x === undefined || !isFinite(x) ? '–' : Number(x).toFixed(2); },
    /** Diferença com sinal: +0.21 / −0.08 */
    delta: function (x, casas) { if (x === null || x === undefined || !isFinite(x)) return '–'; var c = casas === undefined ? 2 : casas; var v = Number(x).toFixed(c); return (x > 0 ? '+' : x < 0 ? '−' : '') + v.replace('-', ''); },
    /** Probabilidade 0..1 como porcentagem inteira: 62% */
    pct: function (p, casas) { return p === null || p === undefined || !isFinite(p) ? '–' : (p * 100).toFixed(casas || 0) + '%'; },
    /** Odd decimal: 1.60 */
    odd: function (o) { return o === null || o === undefined || !isFinite(o) ? '–' : o >= 100 ? '100+' : Number(o).toFixed(2); },
    num: function (x, casas) { return x === null || x === undefined || !isFinite(x) ? '–' : Number(x).toFixed(casas === undefined ? 0 : casas); },
    /** '2026-11-28' -> '28/11' (ou '28/11/2026' com ano) */
    data: function (iso, comAno) { if (!iso) return '–'; var p = String(iso).slice(0, 10).split('-'); return p.length < 3 ? String(iso) : p[2] + '/' + p[1] + (comAno ? '/' + p[0] : ''); },
    /** '2026-11-28' -> '28 nov 26' */
    dataCurta: function (iso) { if (!iso) return '–'; var p = String(iso).slice(0, 10).split('-'); return p.length < 3 ? String(iso) : Number(p[2]) + ' ' + MESES[Number(p[1]) - 1] + ' ' + p[0].slice(2); },
    /** Instante (ms UTC) -> hora local do computador: '08:01' */
    hora: function (ms) { if (!ms) return '–'; var d = new Date(ms); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); },
    /** Instante (ms UTC) -> data local ISO 'YYYY-MM-DD' */
    dataLocal: function (ms) { var d = new Date(ms); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); },
    /** Idade em meses -> '2a 5m' */
    idade: function (meses) { if (meses === null || meses === undefined || !isFinite(meses)) return '–'; var a = Math.floor(meses / 12), m = Math.floor(meses % 12); return a + 'a ' + m + 'm'; },
    /** Distância até um instante: 'em 3 min', 'em 1 h 20', 'há 12 min' */
    contagem: function (ms, agora) {
      if (!ms) return '';
      var d = Math.round((ms - (agora || Date.now())) / 60000);
      var abs = Math.abs(d);
      var txt = abs < 1 ? 'agora' : abs < 60 ? abs + ' min' : abs < 1440 ? Math.floor(abs / 60) + ' h ' + pad2(abs % 60) : Math.floor(abs / 1440) + ' d';
      if (abs < 1) return 'agora';
      return d > 0 ? 'em ' + txt : 'há ' + txt;
    },
    peso: function (kg) { return kg === null || kg === undefined || !isFinite(kg) ? '–' : Number(kg).toFixed(1) + ' kg'; },
    bytes: function (n) { if (!n) return '0 KB'; return n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
  };

  // ---------- exportação ----------
  G.h = h;
  G.s = s;
  G.estado = estado;
  G.paginas = paginas;
  G.ui = ui;
  G.atualizar = atualizar;
  G.desenhar = desenhar;
  G.registrar = registrar;
  G.url = url;
  G.ir = ir;
  G.fmt = fmt;
})(window.G = window.G || {});
