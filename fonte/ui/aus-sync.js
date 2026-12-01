/* Sincronização automática e discreta da Austrália (pré-live + resultados encerrados) a cada 20 minutos
   a partir do pacote estático `./dados/aus-recente.json`, atualizado no repositório pelo GitHub Actions
   (sem precisar de VPN no Brasil e sem gastar créditos de hospedagem). */
(function (G) {
  'use strict';

  var URL_REMOTA = 'https://diegoss14b-spec.github.io/painel-galgos/dados/aus-recente.json';
  var INTERVALO_MS = 20 * 60 * 1000; // 20 minutos
  var ultimoGeradoVisto = 0;

  var estado = {
    rodando: false,
    ultimoOk: 0,
    ultimoGeradoEm: 0,
    ultimoErro: null,
    corridasTotal: 0,
    resultadosTotal: 0
  };

  function buscarJson(url) {
    if (typeof window.fetch !== 'function') return Promise.reject(new Error('Navegador sem suporte a fetch'));
    var sep = url.indexOf('?') >= 0 ? '&' : '?';
    return window.fetch(url + sep + '_t=' + Math.floor(Date.now() / 60000), {
      method: 'GET',
      credentials: 'omit',
      cache: 'no-store'
    }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }

  function carregarPacote() {
    var ehHttp = typeof location !== 'undefined' && /^https?:$/i.test(location.protocol || '');
    if (ehHttp) {
      return buscarJson('./dados/aus-recente.json').catch(function () {
        return buscarJson(URL_REMOTA);
      });
    }
    return buscarJson(URL_REMOTA);
  }

  /** Sincroniza corridas, fichas e resultados da Austrália.
      opc: { forcar: bool, silencioso: bool } */
  function sincronizar(opc) {
    opc = opc || {};
    if (estado.rodando) return Promise.resolve(estado);
    if (!G.motor || !G.motor.racehub || !G.banco || typeof G.banco.mesclarLote !== 'function') return Promise.resolve(estado);

    estado.rodando = true;
    estado.ultimoErro = null;
    G.atualizar();

    return carregarPacote().then(function (pacote) {
      var geradoEm = pacote && typeof pacote.geradoEm === 'number' ? pacote.geradoEm : 0;
      if (!opc.forcar && geradoEm > 0 && geradoEm === ultimoGeradoVisto) {
        estado.rodando = false;
        estado.ultimoOk = Date.now();
        if (!opc.silencioso && G.c && G.c.toast) {
          G.c.toast('Austrália: o painel já está com a atualização mais recente.');
        }
        G.atualizar();
        return estado;
      }

      var lote = G.motor.racehub.normalizarPacote(pacote);
      var mud = { corridas: 0, resultados: 0 };
      if (lote && !lote.vazio) {
        mud = G.banco.mesclarLote(lote, 'racehub');
      }
      ultimoGeradoVisto = geradoEm || Date.now();
      estado.rodando = false;
      estado.ultimoOk = Date.now();
      estado.ultimoGeradoEm = geradoEm;
      estado.corridasTotal = lote ? lote.corridas.length : 0;
      estado.resultadosTotal = lote ? lote.resultados.length : 0;

      if (!opc.silencioso && G.c && G.c.toast) {
        G.c.toast((mud.corridas || mud.resultados)
          ? 'Austrália atualizada: +' + mud.corridas + ' corridas, +' + mud.resultados + ' resultados.'
          : 'Austrália conferida: todos os cards e resultados publicados já estão em dia.');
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
  }

  function iniciar() {
    if (typeof window === 'undefined' || typeof window.fetch !== 'function') return;
    setTimeout(function () { sincronizar({ silencioso: true }); }, 600);
    setInterval(function () {
      if (!document.hidden) sincronizar({ silencioso: true });
    }, INTERVALO_MS);
  }

  G.aus = {
    estado: estado,
    sincronizar: sincronizar,
    iniciar: iniciar
  };
})(window.G = window.G || {});
