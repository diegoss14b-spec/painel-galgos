/* Banco local do painel: guarda tudo no navegador (IndexedDB), com espelho em memória.
   A normalização e a mescla são do motor (G.motor.normalizar / G.motor.mesclar); aqui ficam
   só a persistência, a ingestão e as consultas usadas pelas telas. Nada sai do computador. */
(function (G) {
  'use strict';
  var NOME = (G && G.NOME_BANCO) ? String(G.NOME_BANCO) : 'painel-galgos', VERSAO = 1;
  var LOJAS = ['corridas', 'caes', 'runs', 'resultados', 'pistas', 'meta'];
  var TEM = Object.prototype.hasOwnProperty;
  var db = null;
  var B = { dados: null, persistente: false, erro: null };
  var cacheAnalise = Object.create(null);

  function chaveSegura(k) {
    if (k === null || k === undefined || k === '') return false;
    var s = String(k);
    return s !== '__proto__' && !(s in Object.prototype);
  }

  function vazio() { return G.motor.bancoVazio(); }

  // ---------- IndexedDB ----------
  function abrir() {
    return new Promise(function (ok) {
      try {
        if (!window.indexedDB) { ok(null); return; }
        var req = indexedDB.open(NOME, VERSAO);
        req.onupgradeneeded = function () {
          var d = req.result;
          LOJAS.forEach(function (l) { if (!d.objectStoreNames.contains(l)) d.createObjectStore(l, { keyPath: 'id' }); });
        };
        req.onsuccess = function () { ok(req.result); };
        req.onerror = function () { B.erro = String(req.error && req.error.message || 'IndexedDB indisponível'); ok(null); };
        req.onblocked = function () { ok(null); };
      } catch (e) { B.erro = String(e && e.message || e); ok(null); }
    });
  }
  function lerLoja(nome) {
    return new Promise(function (ok) {
      try {
        var req = db.transaction(nome, 'readonly').objectStore(nome).getAll();
        req.onsuccess = function () { ok(req.result || []); };
        req.onerror = function () { ok([]); };
      } catch (e) { ok([]); }
    });
  }
  function transacao(fn) {
    return new Promise(function (ok) {
      if (!db) { ok(false); return; }
      try {
        var tx = db.transaction(LOJAS, 'readwrite');
        tx.oncomplete = function () { ok(true); };
        tx.onerror = tx.onabort = function () { B.erro = String(tx.error && tx.error.message || 'falha ao gravar'); ok(false); };
        fn(tx);
      } catch (e) { B.erro = String(e && e.message || e); ok(false); }
    });
  }

  /** Abre o banco e carrega tudo para a memória. Sempre resolve (cai para "só memória" se o navegador negar). */
  function iniciar() {
    B.dados = vazio();
    try {
      if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.persist === 'function') {
        var pPersist = navigator.storage.persist();
        if (pPersist && typeof pPersist.catch === 'function') pPersist.catch(function () {});
      }
    } catch (e) {}
    return abrir().then(function (d) {
      db = d;
      B.persistente = !!d;
      if (!d) return B;
      return Promise.all(LOJAS.map(lerLoja)).then(function (listas) {
        var dados = vazio();
        listas[0].forEach(function (x) { if (x && chaveSegura(x.id)) dados.corridas[x.id] = x; });
        listas[1].forEach(function (x) { if (x && chaveSegura(x.id)) dados.caes[x.id] = x; });
        listas[2].forEach(function (x) { if (x && chaveSegura(x.id)) dados.runs[x.id] = x.runs || {}; });
        listas[3].forEach(function (x) { if (x && chaveSegura(x.id)) dados.resultados[x.id] = x; });
        listas[4].forEach(function (x) { if (x && chaveSegura(x.id)) dados.pistas[x.id] = x; });
        listas[5].forEach(function (x) {
          if (x && x.id === 'meta' && x.valor && typeof x.valor === 'object') {
            Object.keys(x.valor).forEach(function (k) { if (chaveSegura(k)) dados.meta[k] = x.valor[k]; });
          }
        });
        B.dados = dados;
        return B;
      });
    });
  }

  function gravar(mud) {
    return transacao(function (tx) {
      (mud.corridas || []).forEach(function (id) { if (B.dados.corridas[id]) tx.objectStore('corridas').put(B.dados.corridas[id]); });
      (mud.caes || []).forEach(function (id) { if (B.dados.caes[id]) tx.objectStore('caes').put(B.dados.caes[id]); });
      (mud.runs || []).forEach(function (id) { if (B.dados.runs[id]) tx.objectStore('runs').put({ id: String(id), runs: B.dados.runs[id] }); });
      (mud.resultados || []).forEach(function (id) { if (B.dados.resultados[id]) tx.objectStore('resultados').put(B.dados.resultados[id]); });
      (mud.pistas || []).forEach(function (id) { if (B.dados.pistas[id]) tx.objectStore('pistas').put(B.dados.pistas[id]); });
      tx.objectStore('meta').put({ id: 'meta', valor: B.dados.meta });
    });
  }

  function tudoMudou() {
    return { corridas: Object.keys(B.dados.corridas), caes: Object.keys(B.dados.caes), runs: Object.keys(B.dados.runs), resultados: Object.keys(B.dados.resultados), pistas: Object.keys(B.dados.pistas) };
  }

  /** Sem argumento: esquece todas as análises. Com a lista de mudanças de uma ingestão: esquece só as corridas afetadas. */
  function invalidar(mud) {
    G.estado.versaoDados++;
    if (!mud) { cacheAnalise = Object.create(null); return; }
    var corridasAfetadas = Object.create(null);
    (mud.corridas || []).concat(mud.resultados || []).forEach(function (id) { corridasAfetadas[id] = 1; });
    var caesMudados = Object.create(null);
    (mud.caes || []).concat(mud.runs || []).forEach(function (id) { caesMudados[id] = 1; });
    var pistasMudadas = Object.create(null);
    (mud.pistas || []).forEach(function (pid) { pistasMudadas[pid] = 1; });
    (mud.runs || []).forEach(function (dogId) {
      var m = TEM.call(B.dados.runs, dogId) ? B.dados.runs[dogId] : null;
      if (!m) return;
      Object.keys(m).forEach(function (k) { if (m[k] && m[k].pistaId) pistasMudadas[String(m[k].pistaId)] = 1; });
    });
    if (Object.keys(caesMudados).length || Object.keys(pistasMudadas).length) {
      Object.keys(cacheAnalise).forEach(function (chave) {
        var rid = chave.split('|')[0];
        var cor = TEM.call(B.dados.corridas, rid) ? B.dados.corridas[rid] : null;
        if (!cor) { corridasAfetadas[rid] = 1; return; }
        if (cor.pistaId && pistasMudadas[String(cor.pistaId)]) { corridasAfetadas[rid] = 1; return; }
        var cs = cor.corredores || [];
        for (var i = 0; i < cs.length; i++) { if (cs[i] && cs[i].dogId && caesMudados[cs[i].dogId]) { corridasAfetadas[rid] = 1; break; } }
      });
    }
    Object.keys(cacheAnalise).forEach(function (chave) { if (corridasAfetadas[chave.split('|')[0]]) delete cacheAnalise[chave]; });
  }

  /** Recebe capturas brutas [{ rota, params, corpo, ts }] (do favorito, de um arquivo ou do exemplo), normaliza e guarda.
      Devolve um resumo { itens, aceitos, ignorados, erros, corridas, caes, runs, resultados }. */
  function ingerir(itens, origem) {
    var resumo = { itens: 0, aceitos: 0, ignorados: 0, erros: 0, corridas: 0, caes: 0, runs: 0, resultados: 0, origem: origem || 'captura' };
    var mud = { corridas: {}, caes: {}, runs: {}, resultados: {}, pistas: {} };
    (itens || []).forEach(function (item) {
      resumo.itens++;
      var lote;
      try { lote = G.motor.normalizar(item); } catch (e) { resumo.erros++; console.warn('captura ignorada', e); return; }
      if (!lote || lote.vazio) { resumo.ignorados++; return; }
      var m;
      try { m = G.motor.mesclar(B.dados, lote); } catch (e2) { resumo.erros++; console.warn('falha ao mesclar', e2); return; }
      resumo.aceitos++;
      ['corridas', 'caes', 'runs', 'resultados', 'pistas'].forEach(function (k) { (m[k] || []).forEach(function (id) { mud[k][id] = 1; }); });
    });
    var lista = {};
    Object.keys(mud).forEach(function (k) { lista[k] = Object.keys(mud[k]); });
    resumo.corridas = lista.corridas.length; resumo.caes = lista.caes.length; resumo.runs = lista.runs.length; resumo.resultados = lista.resultados.length;
    if (resumo.aceitos) {
      var agora = Date.now();
      B.dados.meta.capturas = (B.dados.meta.capturas || 0) + resumo.aceitos;
      B.dados.meta.ultimaCaptura = agora;
      if (!B.dados.meta.primeiraCaptura) B.dados.meta.primeiraCaptura = agora;
      if (origem === 'exemplo') B.dados.meta.exemplo = true;
      else if (origem !== 'copia') B.dados.meta.temDadosProprios = true;
      invalidar(lista);
      gravar(lista);
    }
    return resumo;
  }

  /** Cópia de segurança completa (objeto pronto para JSON.stringify). */
  function exportar() { return { tipo: 'galgos:copia', v: 1, criado: Date.now(), dados: B.dados }; }

  /** Mescla um banco inteiro (cópia de segurança ou exemplo embutido) e grava. patchMeta: campos extras para banco.meta. */
  function carregarBanco(dados, patchMeta) {
    G.motor.mesclarBancos(B.dados, dados);
    if (patchMeta) Object.keys(patchMeta).forEach(function (k) { if (chaveSegura(k)) B.dados.meta[k] = patchMeta[k]; });
    invalidar();
    return gravar(tudoMudou());
  }

  /** Restaura/mescla uma cópia de segurança feita por exportar(). */
  function importarCopia(obj) {
    if (!obj || obj.tipo !== 'galgos:copia' || !obj.dados || typeof obj.dados !== 'object') throw new Error('Este arquivo não é uma cópia de segurança do painel.');
    return carregarBanco(obj.dados, { temDadosProprios: true });
  }

  /** Apaga tudo (banco e memória). */
  function limpar() {
    B.dados = vazio();
    invalidar();
    return transacao(function (tx) { LOJAS.forEach(function (l) { tx.objectStore(l).clear(); }); });
  }

  /** Remove corridas e resultados anteriores a `dataIso` (os históricos dos cães são mantidos). */
  function apagarAntesDe(dataIso) {
    var foraSet = Object.create(null);
    Object.keys(B.dados.corridas).forEach(function (id) {
      if (B.dados.corridas[id] && B.dados.corridas[id].data && B.dados.corridas[id].data < dataIso) {
        foraSet[id] = 1;
        delete B.dados.corridas[id];
        delete B.dados.resultados[id];
      }
    });
    Object.keys(B.dados.resultados).forEach(function (id) {
      if (B.dados.resultados[id] && B.dados.resultados[id].data && B.dados.resultados[id].data < dataIso) {
        foraSet[id] = 1;
        delete B.dados.resultados[id];
      }
    });
    var fora = Object.keys(foraSet);
    invalidar();
    return transacao(function (tx) { fora.forEach(function (id) { tx.objectStore('corridas').delete(id); tx.objectStore('resultados').delete(id); }); }).then(function () { return fora.length; });
  }

  // ---------- consultas ----------
  function corrida(id) { var k = String(id); return TEM.call(B.dados.corridas, k) ? B.dados.corridas[k] : null; }
  function cao(id) { var k = String(id); return TEM.call(B.dados.caes, k) ? B.dados.caes[k] : null; }
  function resultado(id) { var k = String(id); return TEM.call(B.dados.resultados, k) ? B.dados.resultados[k] : null; }
  function pista(id) { var k = String(id); return TEM.call(B.dados.pistas, k) ? B.dados.pistas[k] : null; }
  /** Histórico do cão, do mais recente para o mais antigo. */
  function runsDe(dogId) {
    var k = String(dogId);
    var mapa = TEM.call(B.dados.runs, k) ? B.dados.runs[k] : null;
    if (!mapa) return [];
    return Object.keys(mapa).map(function (ch) { return mapa[ch]; }).sort(function (a, b) { return (b.inicio || 0) - (a.inicio || 0); });
  }

  var cacheAgenda = { versao: -1, datas: null, porData: null };
  function garantirAgenda() {
    if (cacheAgenda.versao === G.estado.versaoDados && cacheAgenda.datas) return cacheAgenda;
    var porData = Object.create(null);
    Object.keys(B.dados.corridas).forEach(function (id) {
      var c = B.dados.corridas[id];
      if (!c || !c.data) return;
      if (!porData[c.data]) porData[c.data] = [];
      porData[c.data].push(c);
    });
    var listaDatas = Object.keys(porData).sort().map(function (d) {
      porData[d].sort(function (a, b) { return (a.inicio || 0) - (b.inicio || 0) || String(a.pista).localeCompare(String(b.pista)); });
      return { data: d, corridas: porData[d].length };
    });
    cacheAgenda = { versao: G.estado.versaoDados, datas: listaDatas, porData: porData };
    return cacheAgenda;
  }

  /** Datas (do Reino Unido) que têm corridas guardadas, em ordem crescente. */
  function datas() { return garantirAgenda().datas; }
  /** Corridas de uma data, por horário. */
  function corridasDoDia(dataIso) {
    var m = garantirAgenda().porData;
    return dataIso && m[dataIso] ? m[dataIso].slice() : [];
  }

  var cachePar = { versao: -1, mapa: null, listas: null };
  /** Tempo típico do vencedor (mediana, já ajustada pelo going) nas corridas guardadas daquela pista + distância + categoria.
      Quando `antesDe` (ms) é informado, usa estritamente corridas anteriores ao instante da previsão (zero vazamento em replays).
      Devolve { mediana, n } quando há pelo menos 5 corridas distintas; senão null. */
  function parDaCategoria(pistaId, dist, grade, antesDe, dataAlvo) {
    if (cachePar.versao !== G.estado.versaoDados) {
      var grupos = Object.create(null), listas = Object.create(null), vistos = Object.create(null);
      Object.keys(B.dados.runs).forEach(function (dogId) {
        var mapa = B.dados.runs[dogId];
        Object.keys(mapa).forEach(function (k) {
          var r = mapa[k];
          if (!r || r.trial || !r.grade || !(r.tempoVenc > 0) || !r.dist || r.going === null || r.going === undefined) return;
          // Na Austrália todas as runs de form vêm às 12:00 sem raceId: inclui dist, grade e tempoVenc para não colapsar a reunião
          var corridaK = r.raceId
            ? ('id:' + r.raceId)
            : [r.pistaId, r.data, r.hora || '', r.dist, r.grade, r.tempoVenc].join('|');
          if (vistos[corridaK]) return;
          vistos[corridaK] = 1;
          var g = r.pistaId + '|' + r.dist + '|' + r.grade;
          var tAj = r.tempoVenc + r.going / 100;
          (grupos[g] = grupos[g] || []).push(tAj);
          (listas[g] = listas[g] || []).push({
            inicio: typeof r.inicio === 'number' && isFinite(r.inicio) ? r.inicio : 0,
            data: typeof r.data === 'string' ? r.data : '',
            hora: r.hora || '',
            fonte: r.fonte || '',
            ehAus: /^au:/i.test(String(r.pistaId || '')),
            t: tAj
          });
        });
      });
      var pronto = Object.create(null);
      Object.keys(grupos).forEach(function (g) { if (grupos[g].length >= 5) pronto[g] = { mediana: G.util.mediana(grupos[g]), n: grupos[g].length }; });
      cachePar = { versao: G.estado.versaoDados, mapa: pronto, listas: listas };
    }
    var chaveGrupo = pistaId + '|' + dist + '|' + grade;
    if (typeof antesDe === 'number' && isFinite(antesDe) && antesDe > 0) {
      var arr = cachePar.listas[chaveGrupo];
      if (!arr || arr.length < 5) return null;
      var dataRef = typeof dataAlvo === 'string' && dataAlvo ? dataAlvo : new Date(antesDe).toISOString().slice(0, 10);
      var temposAnt = [];
      for (var i = 0; i < arr.length; i++) {
        var x = arr[i];
        if (!(x.inicio > 0 && x.inicio < antesDe)) continue;
        if (x.hora === '00:00' && dataRef && x.data >= dataRef) continue;
        if (x.ehAus && x.fonte === 'form' && x.hora === '12:00' && dataRef && x.data >= dataRef) continue;
        temposAnt.push(x.t);
      }
      return temposAnt.length >= 5 ? { mediana: G.util.mediana(temposAnt), n: temposAnt.length } : null;
    }
    return cachePar.mapa[chaveGrupo] || null;
  }

  /** Cobertura histórica dos participantes ativos de uma corrida:
      distingue páginas individuais completas (`cao.completo` / `/dog/blocks.sd`) do resumo complementar da aba Form. */
  function coberturaHistorico(corridaOuId) {
    var c = corridaOuId && typeof corridaOuId === 'object' ? corridaOuId : corrida(corridaOuId);
    if (!c || !Array.isArray(c.corredores) || !c.corredores.length) {
      return { ativos: 0, completos: 0, comRuns: 0, totalRuns: 0, faltamFicha: [], fontePrincipal: 'sem_historico' };
    }
    var ehAus = c.pais === 'AUS' || /^au:/i.test(String(c.pistaId || c.id || ''));
    var ini = typeof c.inicio === 'number' && isFinite(c.inicio) ? c.inicio : null;
    var ativos = 0, completos = 0, comRuns = 0, totalRuns = 0;
    var faltamFicha = [];

    c.corredores.forEach(function (cr) {
      if (!cr || cr.vago || cr.naoCorre || !cr.dogId) return;
      if (ehAus && cr.trap > 8) return;
      ativos++;
      var id = String(cr.dogId);
      var ficha = cao(id);
      var rs = runsDe(id).filter(function (r) {
        if (!r || r.estado === 'nr') return false;
        if (c.id && !r.trial && r.raceId !== null && r.raceId !== undefined && String(r.raceId) === String(c.id)) return false;
        if (ini !== null) return typeof r.inicio === 'number' && r.inicio < ini;
        if (c.data) return typeof r.data === 'string' && r.data < c.data;
        return false;
      });
      var temDogRun = rs.some(function (r) { return r.fonte === 'dog'; });
      var ehCompleto = ehAus || !!(ficha && ficha.completo) || temDogRun;
      if (rs.length > 0) {
        comRuns++;
        totalRuns += rs.length;
      }
      if (ehCompleto) {
        completos++;
      } else {
        faltamFicha.push({ trap: cr.trap, dogId: id, nome: cr.nome || (ficha && ficha.nome) || ('Trap ' + cr.trap) });
      }
    });

    var fontePrincipal = ativos === 0 ? 'sem_historico'
      : completos === ativos ? 'paginas_individuais_completas'
      : completos > 0 ? 'parcial_paginas_individuais'
      : ((c.fontes && c.fontes.form) || comRuns > 0) ? 'aba_form_complementar'
      : 'sem_historico';

    return {
      ativos: ativos,
      completos: completos,
      comRuns: comRuns,
      totalRuns: totalRuns,
      faltamFicha: faltamFicha,
      fontePrincipal: fontePrincipal
    };
  }

  /** Verifica se a corrida já tem base histórica para análise (páginas individuais dos galgos ou aba Form complementar). */
  function temAnalise(corridaOuId) {
    var c = corridaOuId && typeof corridaOuId === 'object' ? corridaOuId : corrida(corridaOuId);
    if (!c) return false;
    if (c.fontes && c.fontes.form) {
      var anF = analise(c.id);
      return !!(anF && anF.ok);
    }
    var cob = coberturaHistorico(c);
    if (cob.ativos < 2) return false;
    if (!(cob.completos >= Math.min(2, cob.ativos) || cob.comRuns >= Math.ceil(cob.ativos / 2))) return false;
    var an = analise(c.id);
    return !!(an && an.ok);
  }

  /** Análise do motor para uma corrida (com cache). opc: { fora: [traps retirados à mão] } */
  function analise(raceId, opc) {
    var c = corrida(raceId);
    if (!c) return null;
    var fora = (opc && opc.fora ? opc.fora.slice().sort().join(',') : '');
    var chave = raceId + '|' + fora;
    if (!cacheAnalise[chave]) {
      cacheAnalise[chave] = G.motor.analisar(c, {
        cao: cao, runsDe: runsDe, pista: pista, resultado: resultado, parDaCategoria: parDaCategoria,
        fora: opc && opc.fora ? opc.fora : []
      });
    }
    return cacheAnalise[chave];
  }

  var cacheContagens = { versao: -1, valor: null };
  function contagens() {
    if (cacheContagens.versao === G.estado.versaoDados && cacheContagens.valor) return cacheContagens.valor;
    var nRuns = 0;
    Object.keys(B.dados.runs).forEach(function (id) { nRuns += Object.keys(B.dados.runs[id]).length; });
    var val = { corridas: Object.keys(B.dados.corridas).length, caes: Object.keys(B.dados.caes).length, runs: nRuns, resultados: Object.keys(B.dados.resultados).length, pistas: Object.keys(B.dados.pistas).length };
    cacheContagens = { versao: G.estado.versaoDados, valor: val };
    return val;
  }

  var cacheTamanho = { versao: -1, bytes: 0 };
  /** Tamanho aproximado dos dados guardados, em bytes. */
  function tamanho() {
    if (cacheTamanho.versao === G.estado.versaoDados) return cacheTamanho.bytes;
    var n = 0;
    try { n = JSON.stringify(B.dados).length; } catch (e) { n = 0; }
    cacheTamanho = { versao: G.estado.versaoDados, bytes: n };
    return n;
  }

  /** Mescla um lote já convertido (ex.: resultados oficiais da GBGB) no banco e grava apenas o que mudou. */
  function mesclarLote(lote, origem) {
    var vazioRes = { corridas: 0, caes: 0, runs: 0, resultados: 0, pistas: 0 };
    if (!lote || lote.vazio) return vazioRes;
    var m = G.motor.mesclar(B.dados, lote);
    var res = {
      corridas: (m.corridas || []).length,
      caes: (m.caes || []).length,
      runs: (m.runs || []).length,
      resultados: (m.resultados || []).length,
      pistas: (m.pistas || []).length
    };
    if (res.corridas || res.caes || res.runs || res.resultados || res.pistas) {
      B.dados.meta.ultimaCaptura = Date.now();
      if (origem === 'gbgb') B.dados.meta.ultimoGbgb = Date.now();
      else if (origem !== 'exemplo' && origem !== 'copia') B.dados.meta.temDadosProprios = true;
      invalidar(m);
      gravar(m);
    }
    return res;
  }

  var cachePerfilPista = { versao: -1, mapa: null };
  function perfilPista(pistaId, antesDe) {
    if (!pistaId || !G.motor.perfilPista) return null;
    if (cachePerfilPista.versao !== G.estado.versaoDados || !cachePerfilPista.mapa) {
      cachePerfilPista = { versao: G.estado.versaoDados, mapa: Object.create(null) };
    }
    var k = String(pistaId);
    if (!chaveSegura(k)) return null;
    var temCorte = typeof antesDe === 'number' && isFinite(antesDe) && antesDe > 0;
    var ch = temCorte ? (k + '@' + antesDe) : k;
    if (!TEM.call(cachePerfilPista.mapa, ch)) {
      cachePerfilPista.mapa[ch] = G.motor.perfilPista(k, B.dados, temCorte ? antesDe : undefined);
    }
    return cachePerfilPista.mapa[ch];
  }

  /** Protocolo técnico completo da corrida (Top 3, ordem prevista, dinâmica de vizinhos, mercado e AVBs consistentes). */
  function protocolo(raceId, opc) {
    var c = corrida(raceId);
    if (!c || !G.motor.protocolo) return null;
    var an = analise(raceId, opc);
    if (!an || !an.ok) return null;
    return G.motor.protocolo(c, an, {
      cao: cao, runsDe: runsDe, pista: pista, resultado: resultado
    }, opc || {});
  }

  /** Protocolo de Comparação Técnica de Tempos — Galgo A × Galgo B (exclusivo UK). */
  function compararTemposUk(raceId, trapA, trapB, opc) {
    var c = corrida(raceId);
    if (!c || !G.motor.compararTemposUk || (G.motor.ehCorridaUk && !G.motor.ehCorridaUk(c))) return null;
    var an = analise(raceId, opc);
    if (!an || !an.ok) return null;
    var res = G.motor.compararTemposUk(c, an, {
      cao: cao, runsDe: runsDe, pista: pista, resultado: resultado
    }, trapA, trapB);
    return res && res.ok ? res : null;
  }

  B.iniciar = iniciar;
  B.ingerir = ingerir;
  B.mesclarLote = mesclarLote;
  B.perfilPista = perfilPista;
  B.protocolo = protocolo;
  B.compararTemposUk = compararTemposUk;
  B.exportar = exportar;
  B.importarCopia = importarCopia;
  B.carregarBanco = carregarBanco;
  B.limpar = limpar;
  B.apagarAntesDe = apagarAntesDe;
  B.corrida = corrida;
  B.cao = cao;
  B.resultado = resultado;
  B.pista = pista;
  B.runsDe = runsDe;
  B.datas = datas;
  B.corridasDoDia = corridasDoDia;
  B.analise = analise;
  B.coberturaHistorico = coberturaHistorico;
  B.temAnalise = temAnalise;
  B.parDaCategoria = parDaCategoria;
  B.contagens = contagens;
  B.tamanho = tamanho;
  G.banco = B;
})(window.G);
