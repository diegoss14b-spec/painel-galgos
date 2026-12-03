/* Sincronização automática e discreta de resultados encerrados do Reino Unido via API pública oficial da GBGB
   (`https://api.gbgb.org.uk/api/results`), a cada 20 minutos e sob demanda.
   Não faz requisições ao Racing Post; se o painel estiver offline sem internet, falha em silêncio sem atrapalhar. */
(function (G) {
  'use strict';

  var BASE_GBGB = 'https://api.gbgb.org.uk/api/results';
  var ITENS_POR_PAGINA = 200;
  var MAX_PAGINAS = 10;
  var INTERVALO_MS = 20 * 60 * 1000; // 20 minutos
  var memoriaReunioes = Object.create(null); // meetingId -> nº de corridas apuradas já baixadas

  var estado = {
    rodando: false,
    ultimoOk: 0,
    ultimoErro: null,
    corridasAtualizadas: 0,
    reunioesHoje: 0
  };

  var _fmtDataUK = null;
  try {
    _fmtDataUK = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' });
  } catch (e) {}

  function dataIsoUK(ms) {
    if (_fmtDataUK) {
      try {
        var p = {};
        _fmtDataUK.formatToParts(new Date(ms)).forEach(function (x) { p[x.type] = x.value; });
        return p.year + '-' + p.month + '-' + p.day;
      } catch (e) {}
    }
    return new Date(ms).toISOString().slice(0, 10);
  }

  function buscarJson(url, fnFetch) {
    var f = fnFetch || (typeof window !== 'undefined' && typeof window.fetch === 'function' ? window.fetch.bind(window) : null);
    if (!f) return Promise.reject(new Error('Navegador sem suporte a fetch'));
    return f(url, { method: 'GET', credentials: 'omit', cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }

  function buscarTodasPaginas(dataIso, fnFetch) {
    var todosItens = [];
    function urlPag(p) {
      return BASE_GBGB + '?page=' + p + '&itemsPerPage=' + ITENS_POR_PAGINA + '&date=' + encodeURIComponent(dataIso) + '&race_type=race';
    }
    return buscarJson(urlPag(1), fnFetch).then(function (json1) {
      var itens1 = json1 && Array.isArray(json1.items) ? json1.items : [];
      todosItens = todosItens.concat(itens1);
      var meta = (json1 && json1.meta) || {};
      var pageCount = Number(meta.pageCount) || (Number(meta.count) > ITENS_POR_PAGINA ? Math.ceil(Number(meta.count) / ITENS_POR_PAGINA) : 0);

      function lerRestantes(pagAtual) {
        if (pagAtual > MAX_PAGINAS) return Promise.resolve({ items: todosItens });
        if (pageCount > 0 && pagAtual > pageCount) return Promise.resolve({ items: todosItens });
        if (pageCount === 0 && itens1.length < ITENS_POR_PAGINA) return Promise.resolve({ items: todosItens });

        return buscarJson(urlPag(pagAtual), fnFetch).then(function (jsonP) {
          var itensP = jsonP && Array.isArray(jsonP.items) ? jsonP.items : [];
          todosItens = todosItens.concat(itensP);
          if (pageCount > 0) {
            return pagAtual < pageCount ? lerRestantes(pagAtual + 1) : { items: todosItens };
          }
          return itensP.length === ITENS_POR_PAGINA ? lerRestantes(pagAtual + 1) : { items: todosItens };
        });
      }

      return (pageCount > 1 || (pageCount === 0 && itens1.length === ITENS_POR_PAGINA))
        ? lerRestantes(2)
        : { items: todosItens };
    });
  }

  /** Sincroniza os resultados encerrados da data UK informada (padrão: hoje no Reino Unido).
      opc: { data: 'YYYY-MM-DD', forcar: bool, silencioso: bool, fetch: fn } */
  function sincronizar(opc) {
    opc = opc || {};
    if (estado.rodando) return Promise.resolve(estado);
    if (!G.motor || !G.motor.gbgb || !G.banco || typeof G.banco.mesclarLote !== 'function') return Promise.resolve(estado);

    var datasAlvo = [];
    var ontemAlvo = null;
    if (opc.data) {
      datasAlvo.push(opc.data);
    } else {
      var agora = Date.now();
      var hoje = dataIsoUK(agora);
      datasAlvo.push(hoje);
      // Nas primeiras horas da manhã no Reino Unido (ou quando há corridas de ontem sem resultado completo), confere ontem uma vez
      var ontem = dataIsoUK(agora - 86400000);
      if (!memoriaReunioes['__ontem:' + ontem]) {
        var temOntemIncompleto = Object.keys(G.banco.dados.corridas || {}).some(function (cid) {
          var c = G.banco.dados.corridas[cid];
          var r = G.banco.dados.resultados[cid];
          return c && c.data === ontem && c.pais === 'GB' && (!r || !r.completo);
        });
        if (temOntemIncompleto) {
          datasAlvo.push(ontem);
          ontemAlvo = ontem;
        } else {
          memoriaReunioes['__ontem:' + ontem] = -1;
        }
      }
    }

    estado.rodando = true;
    estado.ultimoErro = null;
    G.atualizar();

    var novasTotal = 0;
    var errosParciais = [];
    var reunioesSucesso = 0;
    var reunioesTentadas = 0;

    function processarData(dataIso) {
      return buscarTodasPaginas(dataIso, opc.fetch).then(function (jsonLista) {
        var reunioes = G.motor.gbgb.extrairReunioesLista(jsonLista);
        if (dataIso === datasAlvo[0]) estado.reunioesHoje = reunioes.length;

        var pendentes = reunioes.filter(function (m) {
          if (opc.forcar) return true;
          var jaTem = memoriaReunioes[m.meetingId] || 0;
          return m.corridas > jaTem;
        });

        var errosData = 0;
        var cadeia = Promise.resolve();
        pendentes.forEach(function (m) {
          cadeia = cadeia.then(function () {
            reunioesTentadas++;
            var urlMeeting = BASE_GBGB + '/meeting/' + encodeURIComponent(m.meetingId) + '?meeting=' + encodeURIComponent(m.meetingId);
            return buscarJson(urlMeeting, opc.fetch).then(function (jsonReuniao) {
              var lote = G.motor.gbgb.converterReuniao(jsonReuniao, G.banco.dados);
              if (lote && !lote.vazio) {
                var mud = G.banco.mesclarLote(lote, 'gbgb');
                novasTotal += mud.resultados;
              }
              memoriaReunioes[m.meetingId] = m.corridas;
              reunioesSucesso++;
            }, function (errM) {
              errosData++;
              errosParciais.push(errM);
            });
          });
        });

        return cadeia.then(function () {
          if (ontemAlvo && dataIso === ontemAlvo && errosData === 0) {
            memoriaReunioes['__ontem:' + ontemAlvo] = -1;
          }
        });
      });
    }

    var seq = Promise.resolve();
    datasAlvo.forEach(function (dt) {
      seq = seq.then(function () { return processarData(dt); });
    });

    return seq.then(function () {
      if (reunioesTentadas > 0 && reunioesSucesso === 0 && errosParciais.length > 0) {
        throw errosParciais[0];
      }
      estado.rodando = false;
      estado.ultimoOk = Date.now();
      estado.ultimoErro = errosParciais.length ? String(errosParciais[0] && errosParciais[0].message || errosParciais[0]) : null;
      estado.corridasAtualizadas += novasTotal;
      if (!opc.silencioso && G.c && G.c.toast) {
        G.c.toast(novasTotal > 0
          ? 'GBGB: ' + novasTotal + (novasTotal === 1 ? ' resultado atualizado.' : ' resultados atualizados.')
          : 'GBGB: todos os resultados publicados hoje já estão em dia.');
      } else if (novasTotal > 0 && G.c && G.c.toast) {
        G.c.toast('Resultados do Reino Unido atualizados (GBGB): +' + novasTotal + (novasTotal === 1 ? ' corrida.' : ' corridas.'));
      }
      G.atualizar();
      return estado;
    }, function (err) {
      estado.rodando = false;
      estado.ultimoErro = String(err && err.message || err);
      if (!opc.silencioso && G.c && G.c.toast) {
        G.c.toast('Não foi possível consultar a GBGB agora (' + estado.ultimoErro + '). Verifique a conexão.');
      }
      G.atualizar();
      return estado;
    });
  }

  function iniciar() {
    if (typeof window === 'undefined' || typeof window.fetch !== 'function') return;
    // Primeira checagem discreta 2,5 s após abrir, e depois a cada 20 minutos quando a aba estiver visível
    setTimeout(function () { sincronizar({ silencioso: true }); }, 2500);
    setInterval(function () {
      if (!document.hidden) sincronizar({ silencioso: true });
    }, INTERVALO_MS);
  }

  function limparMemoria() {
    memoriaReunioes = Object.create(null);
  }

  G.gbgb = {
    estado: estado,
    sincronizar: sincronizar,
    iniciar: iniciar,
    _limparMemoria: limparMemoria
  };
})(typeof window !== 'undefined' ? (window.G = window.G || {}) : (globalThis.G = globalThis.G || {}));
