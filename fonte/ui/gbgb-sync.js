/* Sincronização automática e discreta de resultados encerrados do Reino Unido via API pública oficial da GBGB
   (`https://api.gbgb.org.uk/api/results`), a cada 20 minutos e sob demanda.
   Não faz requisições ao Racing Post; se o painel estiver offline sem internet, falha em silêncio sem atrapalhar. */
(function (G) {
  'use strict';

  var BASE_GBGB = 'https://api.gbgb.org.uk/api/results';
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

  function buscarJson(url) {
    if (typeof window.fetch !== 'function') return Promise.reject(new Error('Navegador sem suporte a fetch'));
    return window.fetch(url, { method: 'GET', credentials: 'omit', cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }

  /** Sincroniza os resultados encerrados da data UK informada (padrão: hoje no Reino Unido).
      opc: { data: 'YYYY-MM-DD', forcar: bool, silencioso: bool } */
  function sincronizar(opc) {
    opc = opc || {};
    if (estado.rodando) return Promise.resolve(estado);
    if (!G.motor || !G.motor.gbgb || !G.banco || typeof G.banco.mesclarLote !== 'function') return Promise.resolve(estado);

    var datasAlvo = [];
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
        if (temOntemIncompleto) datasAlvo.push(ontem);
        memoriaReunioes['__ontem:' + ontem] = -1;
      }
    }

    estado.rodando = true;
    estado.ultimoErro = null;
    G.atualizar();

    var novasTotal = 0;

    function processarData(dataIso) {
      var urlLista = BASE_GBGB + '?page=1&itemsPerPage=200&date=' + encodeURIComponent(dataIso) + '&race_type=race';
      return buscarJson(urlLista).then(function (jsonLista) {
        var reunioes = G.motor.gbgb.extrairReunioesLista(jsonLista);
        if (dataIso === datasAlvo[0]) estado.reunioesHoje = reunioes.length;

        var pendentes = reunioes.filter(function (m) {
          if (opc.forcar) return true;
          var jaTem = memoriaReunioes[m.meetingId] || 0;
          return m.corridas > jaTem;
        });

        // Busca sequencialmente apenas as reuniões que tiveram corridas novas encerradas
        var cadeia = Promise.resolve();
        pendentes.forEach(function (m) {
          cadeia = cadeia.then(function () {
            var urlMeeting = BASE_GBGB + '/meeting/' + encodeURIComponent(m.meetingId) + '?meeting=' + encodeURIComponent(m.meetingId);
            return buscarJson(urlMeeting).then(function (jsonReuniao) {
              var lote = G.motor.gbgb.converterReuniao(jsonReuniao, G.banco.dados);
              if (lote && !lote.vazio) {
                var mud = G.banco.mesclarLote(lote, 'gbgb');
                novasTotal += mud.resultados;
              }
              memoriaReunioes[m.meetingId] = m.corridas;
            });
          });
        });
        return cadeia;
      });
    }

    var seq = Promise.resolve();
    datasAlvo.forEach(function (dt) {
      seq = seq.then(function () { return processarData(dt); });
    });

    return seq.then(function () {
      estado.rodando = false;
      estado.ultimoOk = Date.now();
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

  G.gbgb = {
    estado: estado,
    sincronizar: sincronizar,
    iniciar: iniciar
  };
})(window.G = window.G || {});
