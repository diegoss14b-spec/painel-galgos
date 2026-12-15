/* Sincronização automática e discreta da Austrália (pré-live + resultados encerrados) a cada 20 minutos
   a partir do pacote estático `./dados/aus-recente.json`, atualizado no repositório pelo GitHub Actions.
   Separa explicitamente `ultimoOk` (última consulta HTTP) de `ultimoGeradoEm` (idade real dos dados no pacote). */
(function (G) {
  'use strict';

  var URL_REMOTA = 'https://diegoss14b-spec.github.io/painel-galgos/dados/aus-recente.json';
  var INTERVALO_MS = 20 * 60 * 1000; // 20 minutos
  var LIMIAR_ALERTA_MS = 90 * 60 * 1000;   // > 90 min
  var LIMIAR_CRITICO_MS = 180 * 60 * 1000; // > 180 min
  var ultimoGeradoVisto = 0;

  var estado = {
    rodando: false,
    ultimoOk: 0,
    ultimoGeradoEm: 0,
    ultimoErro: null,
    corridasTotal: 0,
    resultadosTotal: 0
  };

  function fmtDuracao(ms) {
    if (typeof ms !== 'number' || !isFinite(ms) || ms < 0) return '–';
    var min = Math.round(ms / 60000);
    if (min < 1) return 'menos de 1 min';
    if (min < 60) return min + ' min';
    var h = Math.floor(min / 60), rm = min % 60;
    if (h < 24) return rm > 0 ? (h + ' h ' + rm + ' min') : (h + ' h');
    var d = Math.floor(h / 24), rh = h % 24;
    return rh > 0 ? (d + ' d ' + rh + ' h') : (d + ' d');
  }

  function fmtCarimbo(ts) {
    if (!ts || !isFinite(ts)) return '–';
    if (G.fmt && typeof G.fmt.hora === 'function' && typeof G.fmt.data === 'function') {
      var iso = new Date(ts).toISOString().slice(0, 10);
      return G.fmt.data(iso) + ' ' + G.fmt.hora(ts);
    }
    return new Date(ts).toISOString().slice(0, 16).replace('T', ' ');
  }

  function infoIdade(agoraMs) {
    var ag = typeof agoraMs === 'number' && isFinite(agoraMs) ? agoraMs : Date.now();
    var ger = estado.ultimoGeradoEm > 0 ? estado.ultimoGeradoEm : 0;
    var ok = estado.ultimoOk > 0 ? estado.ultimoOk : 0;
    var idadeMs = ger > 0 ? Math.max(0, ag - ger) : null;
    var nivel = ger <= 0 ? null : idadeMs > LIMIAR_CRITICO_MS ? 'critico' : idadeMs > LIMIAR_ALERTA_MS ? 'alerta' : 'ok';
    return {
      consultadoEm: ok,
      geradoEm: ger,
      idadeDadosMs: idadeMs,
      idadeDadosTxt: idadeMs !== null ? fmtDuracao(idadeMs) : null,
      geradoTxt: ger > 0 ? fmtCarimbo(ger) : null,
      consultadoTxt: ok > 0 ? fmtDuracao(Math.max(0, ag - ok)) : null,
      nivel: nivel
    };
  }

  function mensagemSemNovidades(geradoEm, agoraMs) {
    var ag = typeof agoraMs === 'number' && isFinite(agoraMs) ? agoraMs : Date.now();
    if (!(geradoEm > 0)) return 'Austrália consultada: pacote sem carimbo de geração ou sem novidades.';
    var idade = Math.max(0, ag - geradoEm);
    if (idade > LIMIAR_CRITICO_MS) {
      return 'Austrália consultada agora, mas o pacote publicado está defasado (dados gerados em ' + fmtCarimbo(geradoEm) + ', há ' + fmtDuracao(idade) + ').';
    }
    if (idade > LIMIAR_ALERTA_MS) {
      return 'Austrália consultada: sem alterações recentes no pacote (dados gerados há ' + fmtDuracao(idade) + ', em ' + fmtCarimbo(geradoEm) + ').';
    }
    return 'Austrália consultada: sem corridas ou resultados novos desde o pacote de ' + fmtCarimbo(geradoEm) + ' (há ' + fmtDuracao(idade) + ').';
  }

  function buscarJson(url, fnFetch) {
    var f = fnFetch || (typeof window !== 'undefined' && typeof window.fetch === 'function' ? window.fetch.bind(window) : null);
    if (!f) return Promise.reject(new Error('Navegador sem suporte a fetch'));
    return f(url, {
      method: 'GET',
      credentials: 'omit',
      cache: 'no-cache'
    }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }

  function carregarPacote(fnFetch) {
    var ehHttp = typeof location !== 'undefined' && /^https?:$/i.test(location.protocol || '');
    if (ehHttp) {
      return buscarJson('./dados/aus-recente.json', fnFetch).catch(function () {
        return buscarJson(URL_REMOTA, fnFetch);
      });
    }
    return buscarJson(URL_REMOTA, fnFetch);
  }

  var promessaAtual = null;

  /** Sincroniza corridas, fichas e resultados da Austrália.
      opc: { forcar: bool, silencioso: bool, fetch: fn, agora: ms } */
  function sincronizar(opc) {
    opc = opc || {};
    if (estado.rodando) return promessaAtual || Promise.resolve(estado);
    if (!G.motor || !G.motor.racehub || !G.banco || typeof G.banco.mesclarLote !== 'function') return Promise.resolve(estado);

    estado.rodando = true;
    estado.ultimoErro = null;
    G.atualizar();

    promessaAtual = carregarPacote(opc.fetch).then(function (pacote) {
      var agora = typeof opc.agora === 'number' && isFinite(opc.agora) ? opc.agora : Date.now();
      var geradoEm = pacote && typeof pacote.geradoEm === 'number' && pacote.geradoEm > 0 ? pacote.geradoEm : 0;

      if (!opc.forcar && geradoEm > 0 && geradoEm === ultimoGeradoVisto) {
        estado.rodando = false;
        estado.ultimoOk = agora;
        estado.ultimoGeradoEm = geradoEm;
        if (!opc.silencioso && G.c && G.c.toast) {
          G.c.toast(mensagemSemNovidades(geradoEm, agora));
        }
        G.atualizar();
        return estado;
      }

      var lote = G.motor.racehub.normalizarPacote(pacote);
      var mud = { corridas: 0, resultados: 0 };
      if (lote && !lote.vazio) {
        mud = G.banco.mesclarLote(lote, 'racehub');
      }
      if (geradoEm > 0) ultimoGeradoVisto = geradoEm;
      estado.rodando = false;
      estado.ultimoOk = agora;
      estado.ultimoGeradoEm = geradoEm;
      estado.corridasTotal = lote ? lote.corridas.length : 0;
      estado.resultadosTotal = lote ? lote.resultados.length : 0;

      if (!opc.silencioso && G.c && G.c.toast) {
        G.c.toast((mud.corridas || mud.resultados)
          ? 'Austrália atualizada: +' + mud.corridas + ' corridas, +' + mud.resultados + ' resultados (pacote de ' + fmtCarimbo(geradoEm) + ').'
          : mensagemSemNovidades(geradoEm, agora));
      } else if ((mud.corridas > 0 || mud.resultados > 0) && G.c && G.c.toast) {
        var partes = [];
        if (mud.corridas > 0) partes.push(mud.corridas + (mud.corridas === 1 ? ' corrida' : ' corridas'));
        if (mud.resultados > 0) partes.push(mud.resultados + (mud.resultados === 1 ? ' resultado' : ' resultados'));
        G.c.toast('Austrália sincronizada: +' + partes.join(' e ') + '.');
      }
      G.atualizar();
      return estado;
    }, function (err) {
      estado.rodando = false;
      estado.ultimoErro = String(err && err.message || err);
      if (!opc.silencioso && G.c && G.c.toast) {
        G.c.toast('Não foi possível baixar o pacote da Austrália agora (' + estado.ultimoErro + ').');
      }
      G.atualizar();
      return estado;
    });
    return promessaAtual;
  }

  function iniciar() {
    if (typeof window === 'undefined' || typeof window.fetch !== 'function') return;
    setTimeout(function () { sincronizar({ silencioso: true }); }, 200);
    setInterval(function () {
      if (!document.hidden) sincronizar({ silencioso: true });
    }, INTERVALO_MS);
  }

  G.aus = {
    estado: estado,
    infoIdade: infoIdade,
    sincronizar: sincronizar,
    aguardarAtual: function () { return promessaAtual; },
    iniciar: iniciar
  };
})(typeof window !== 'undefined' ? (window.G = window.G || {}) : (globalThis.G = globalThis.G || {}));
