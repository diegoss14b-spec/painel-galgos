/* Conversor oficial de resultados da GBGB (`api.gbgb.org.uk`) para o formato de lote do painel (`CONTRATO.md`).
   Sem DOM e sem rede: recebe o JSON de reunião da GBGB + o banco atual (para casar pistaId, raceId e dogId
   das corridas pré-live já capturadas no Racing Post) e devolve um lote pronto para `G.motor.mesclar`. */
(function (G) {
  'use strict';
  var u = G.util;
  G.motor = G.motor || {};

  var MESES_ING = {
    jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
    jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12'
  };

  // Apelidos conhecidos de pistas britânicas entre GBGB e Racing Post
  var APELIDOS_PISTA = {
    'pelawgrange': 'starpelaw',
    'wolverhampton': 'dunstallpark'
  };

  function inteiro(v) {
    var n = u.num(v);
    return n !== null && Math.floor(n) === n ? n : (n !== null ? Math.round(n) : null);
  }

  function chaveNome(s) {
    if (!s || typeof s !== 'string') return '';
    var k = s.toLowerCase().replace(/[^a-z0-9]+/g, '');
    return APELIDOS_PISTA[k] || k;
  }

  /** '27/11/2026' ou '2026-11-27' -> '2026-11-27' */
  function lerDataGbgb(v) {
    if (!v || typeof v !== 'string') return null;
    var s = v.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    var m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
    if (m) return m[3] + '-' + m[2] + '-' + m[1];
    return null;
  }

  /** '18:33:00' -> '18:33' */
  function lerHoraGbgb(v) {
    if (!v || typeof v !== 'string') return null;
    var m = /^(\d{1,2}):(\d{2})/.exec(v.trim());
    if (!m) return null;
    var hh = Number(m[1]);
    return (hh < 10 ? '0' : '') + hh + ':' + m[2];
  }

  /** 'Nov-2024' -> '2024-11-01' */
  function lerNascimentoAprox(v) {
    if (!v || typeof v !== 'string') return null;
    var m = /^([A-Za-z]{3})[-\s](\d{4})$/.exec(v.trim());
    if (!m) return null;
    var mes = MESES_ING[m[1].toLowerCase()];
    return mes ? (m[2] + '-' + mes + '-01') : null;
  }

  /** '08.Jn.26' / '20.De.25' -> null ou ISO se reconhecível; ignora 'Suppressed' */
  var MESES_CURTOS_GBGB = {
    ja: '01', fb: '02', fe: '02', mr: '03', ma: '03', ap: '04', my: '05',
    jn: '06', ju: '06', jl: '07', jy: '07', au: '08', ag: '08',
    sp: '09', se: '09', oc: '10', nv: '11', no: '11', de: '12', dc: '12'
  };
  function lerCioGbgb(v) {
    if (!v || typeof v !== 'string') return null;
    var m = /^(\d{1,2})\.([A-Za-z]{2,3})\.(\d{2,4})$/.exec(v.trim());
    if (!m) return null;
    var chave = m[2].toLowerCase().slice(0, 2);
    var mes = MESES_CURTOS_GBGB[chave] || MESES_ING[m[2].toLowerCase().slice(0, 3)];
    if (!mes) return null;
    var ano = m[3].length === 2 ? ('20' + m[3]) : m[3];
    var dia = m[1].length === 1 ? ('0' + m[1]) : m[1];
    return ano + '-' + mes + '-' + dia;
  }

  /** '1st £300 | Others £65...' -> 300 */
  function lerPremio(v) {
    if (!v || typeof v !== 'string') return null;
    var m = /1st\s*[£€]?\s*(\d+(?:\.\d+)?)/i.exec(v);
    return m ? Number(m[1]) : null;
  }

  /** '(6-1) £4.57' -> { traps: [6, 1], valor: 4.57 } */
  function lerApostaCombinada(v) {
    if (!v || typeof v !== 'string') return null;
    var m = /\(([\d-]+)\)\s*[£€]?\s*(\d+(?:\.\d+)?)/.exec(v);
    if (!m) return null;
    var traps = m[1].split('-').map(Number).filter(function (n) { return n >= 1 && n <= 6; });
    var val = Number(m[2]);
    return traps.length >= 2 && isFinite(val) ? { traps: traps, valor: val } : null;
  }

  /** Extrai reuniões distintas de `/api/results?date=YYYY-MM-DD`: [{ meetingId, trackName, data, corridas }] */
  function extrairReunioesLista(jsonLista) {
    var itens = jsonLista && Array.isArray(jsonLista.items) ? jsonLista.items : [];
    var porMeeting = Object.create(null);
    itens.forEach(function (it) {
      if (!it || !it.meetingId) return;
      var mid = String(it.meetingId);
      if (!porMeeting[mid]) {
        porMeeting[mid] = {
          meetingId: mid,
          trackName: it.trackName || '',
          data: lerDataGbgb(it.raceDate),
          racesSet: Object.create(null)
        };
      }
      if (it.raceId) porMeeting[mid].racesSet[String(it.raceId)] = 1;
    });
    return Object.keys(porMeeting).map(function (mid) {
      var m = porMeeting[mid];
      return { meetingId: m.meetingId, trackName: m.trackName, data: m.data, corridas: Object.keys(m.racesSet).length };
    });
  }

  /** Converte o retorno de `/api/results/meeting/{id}` em um lote compatível com `G.motor.mesclar(banco, lote)`. */
  function converterReuniao(payload, bancoRef) {
    var vazio = { vazio: true, pistas: [], caes: [], corridas: [], resultados: [], runs: [] };
    var lista = Array.isArray(payload) ? payload : (payload && typeof payload === 'object' ? [payload] : []);
    if (!lista.length) return vazio;

    var banco = bancoRef && typeof bancoRef === 'object' ? bancoRef : { pistas: {}, corridas: {}, caes: {}, resultados: {} };
    var pistasBanco = banco.pistas || {};
    var corridasBanco = banco.corridas || {};
    var caesBanco = banco.caes || {};
    var resBanco = banco.resultados || {};

    // Índices para casar nomes da GBGB com os ids já guardados no painel
    var pistaPorChave = Object.create(null);
    Object.keys(pistasBanco).forEach(function (pid) {
      var p = pistasBanco[pid];
      if (p && p.nome) pistaPorChave[chaveNome(p.nome)] = p;
    });

    var caoPorChave = Object.create(null);
    Object.keys(caesBanco).forEach(function (did) {
      var c = caesBanco[did];
      if (c && c.nome) {
        var kn = chaveNome(c.nome);
        // Prefere ids numéricos do Racing Post quando existir homônimo
        if (!caoPorChave[kn] || (/^\d+$/.test(String(did)) && !/^\d+$/.test(String(caoPorChave[kn].id)))) {
          caoPorChave[kn] = c;
        }
      }
    });

    var corridasPorPistaData = Object.create(null);
    function indexarRegistroCorrida(obj) {
      if (!obj || !obj.data) return;
      var knPista = chaveNome(obj.pista || (obj.pistaId && pistasBanco[obj.pistaId] && pistasBanco[obj.pistaId].nome) || '');
      if (!knPista) return;
      var k = knPista + '|' + obj.data;
      if (!corridasPorPistaData[k]) corridasPorPistaData[k] = [];
      corridasPorPistaData[k].push(obj);
    }
    Object.keys(corridasBanco).forEach(function (cid) { indexarRegistroCorrida(corridasBanco[cid]); });
    Object.keys(resBanco).forEach(function (rid) {
      if (!corridasBanco[rid]) indexarRegistroCorrida(resBanco[rid]);
    });

    var lote = { vazio: false, pistas: [], caes: [], corridas: [], resultados: [], runs: [] };

    lista.forEach(function (reuniao) {
      if (!reuniao || !Array.isArray(reuniao.races) || !reuniao.trackName) return;
      var trackName = String(reuniao.trackName).trim();
      var knPista = chaveNome(trackName);
      if (!knPista) return;

      var pistaExist = pistaPorChave[knPista] || null;
      var pistaId = pistaExist ? String(pistaExist.id) : ('gbgb:' + knPista);
      if (!pistaExist) {
        lote.pistas.push({ id: pistaId, nome: trackName, abrev: trackName.slice(0, 5), pais: 'GB' });
      }

      var dataReuniao = lerDataGbgb(reuniao.meetingDate);

      reuniao.races.forEach(function (rc) {
        if (!rc || !Array.isArray(rc.traps) || !rc.traps.length) return;
        var dataIso = lerDataGbgb(rc.raceDate) || dataReuniao;
        var hora = lerHoraGbgb(rc.raceTime);
        if (!dataIso || !hora) return;

        var numero = inteiro(rc.raceNumber);
        var dist = inteiro(rc.raceDistance);
        var grade = rc.raceClass ? String(rc.raceClass).trim() : null;
        var ehTrial = /^T/i.test(grade || '') || /trial/i.test(String(rc.raceType || ''));
        if (ehTrial) return; // ignoramos trials na lista de resultados oficiais

        // Procura corrida correspondente no banco (mesma pista + data + hora ou número)
        var candidatas = corridasPorPistaData[knPista + '|' + dataIso] || [];
        var casada = null;
        for (var i = 0; i < candidatas.length; i++) {
          if (candidatas[i].hora === hora) { casada = candidatas[i]; break; }
        }
        if (!casada && numero !== null) {
          for (var j = 0; j < candidatas.length; j++) {
            if (candidatas[j].numero === numero) { casada = candidatas[j]; break; }
          }
        }

        var raceId = casada ? String(casada.id) : ('gbgb:' + String(rc.raceId || (knPista + '-' + dataIso + '-' + hora)));
        var corridaBanco = corridasBanco[raceId] || null;
        var resExist = resBanco[raceId] || null;
        var porTrapCard = Object.create(null);
        if (corridaBanco && Array.isArray(corridaBanco.corredores)) {
          corridaBanco.corredores.forEach(function (cr) { if (cr && cr.trap) porTrapCard[cr.trap] = cr; });
        }
        if (resExist && Array.isArray(resExist.ordem)) {
          resExist.ordem.forEach(function (li) { if (li && li.trap && !porTrapCard[li.trap]) porTrapCard[li.trap] = li; });
        }

        var going = rc.raceGoing !== null && rc.raceGoing !== undefined && String(rc.raceGoing).trim() !== '' ? u.num(rc.raceGoing) : null;
        var inicio = u.ukParaUtc(dataIso, hora);
        var premio = lerPremio(rc.racePrizes);
        var tipo = /^hurd/i.test(String(rc.raceType || '')) ? 'H' : 'F';

        // Descobre tempoVenc, vencedor e segundo colocado
        var tempoVenc = null, nomeVenc = null, nomeSeg = null;
        var contPos = Object.create(null);
        rc.traps.forEach(function (t) {
          var p = inteiro(t && t.resultPosition);
          if (p !== null && p >= 1 && p <= 6) {
            contPos[p] = (contPos[p] || 0) + 1;
            if (p === 1) {
              if (!nomeVenc && t.dogName) nomeVenc = String(t.dogName).trim();
              var rt = u.num(t.resultRunTime);
              if (rt !== null && rt > 0 && (tempoVenc === null || rt < tempoVenc)) tempoVenc = rt;
            } else if (p === 2 && !nomeSeg && t.dogName) {
              nomeSeg = String(t.dogName).trim();
            }
          }
        });
        if (!nomeVenc && tempoVenc === null) return; // corrida ainda sem resultado apurado

        var ordem = [], naoCorreram = [];

        rc.traps.forEach(function (t) {
          if (!t) return;
          var trap = inteiro(t.trapNumber);
          var nome = t.dogName ? String(t.dogName).trim() : null;
          if (!trap || !nome) return;

          // Casa dogId: 1º pelo corredor do mesmo trap no card (se o nome bater), 2º pelo nome no banco, 3º gbgb:<id>
          var knCao = chaveNome(nome);
          var cardTrap = porTrapCard[trap];
          var dogId = null;
          if (cardTrap && cardTrap.dogId && (!cardTrap.nome || chaveNome(cardTrap.nome) === knCao)) {
            dogId = String(cardTrap.dogId);
          } else if (caoPorChave[knCao]) {
            dogId = String(caoPorChave[knCao].id);
          } else {
            dogId = 'gbgb:' + String(t.dogId || (knCao || trap));
          }

          var caoExist = caesBanco[dogId] || null;
          lote.caes.push({
            id: dogId,
            nome: nome,
            sexo: t.dogSex ? String(t.dogSex).toUpperCase() : null,
            cor: t.dogColour ? String(t.dogColour).toUpperCase() : null,
            nascimento: (caoExist && caoExist.nascimento) ? caoExist.nascimento : lerNascimentoAprox(t.dogBorn),
            pai: t.dogSire || null,
            mae: t.dogDam || null,
            treinador: t.trainerName || null,
            cio: (caoExist && caoExist.cio) ? caoExist.cio : lerCioGbgb(t.dogSeason),
            completo: !!(caoExist && caoExist.completo),
            atualizado: Date.now()
          });

          var pos = inteiro(t.resultPosition);
          var sp = t.SP ? String(t.SP).trim() : null;
          var spLida = sp ? u.odds(sp) : null;
          var spDec = spLida ? Math.round(spLida.dec * 100) / 100 : null;
          var fav = spLida ? spLida.fav : (t.resultMarketPos === 1);
          var calcAjustado = u.num(t.resultAdjustedTime);
          var tempoBruto = u.num(t.resultRunTime);
          var usouBruto = !(calcAjustado > 0) && (tempoBruto > 0);
          var calc = calcAjustado > 0 ? calcAjustado : (tempoBruto > 0 ? tempoBruto : null);
          var split = u.num(t.resultSectionalTime);
          var peso = u.num(t.resultDogWeight);
          var obs = t.resultComment ? String(t.resultComment).trim() : null;
          var btnTxt = t.resultBtnDistance ? String(t.resultBtnDistance).trim() : null;

          var ehNr = (pos === null || pos <= 0) && !sp && !obs && !(calc > 0);
          if (ehNr) {
            naoCorreram.push({ trap: trap, dogId: dogId, nome: nome });
            return;
          }

          ordem.push({
            pos: pos >= 1 && pos <= 6 ? pos : null,
            trap: trap,
            dogId: dogId,
            nome: nome,
            sp: sp,
            spDec: spDec,
            fav: !!fav,
            calc: calc > 0 ? calc : null,
            calcBruto: usouBruto,
            corposTxt: btnTxt,
            obs: obs,
            obsAbrev: obs,
            treinador: t.trainerName || null
          });

          // Também alimenta o histórico de runs do galgo para corridas dos dias seguintes (marcando calcBruto se faltar tempo ajustado pelo going)
          lote.runs.push({
            dogId: dogId,
            run: {
              chave: dataIso + ' ' + hora + '|' + pistaId,
              raceId: raceId,
              data: dataIso,
              hora: hora,
              inicio: inicio,
              pistaId: pistaId,
              pista: (pistaExist && pistaExist.nome) || trackName,
              dist: dist,
              estado: calc > 0 ? 'correu' : 'semtempo',
              trap: trap,
              split: split > 0 ? split : null,
              curvas: '',
              pos: pos >= 1 && pos <= 6 ? pos : null,
              empate: !!(pos && contPos[pos] > 1),
              posTxt: pos ? (pos + (pos === 1 ? 'st' : pos === 2 ? 'nd' : pos === 3 ? 'rd' : 'th')) : 'DNF',
              corpos: null,
              byTxt: btnTxt,
              outro: pos === 1 ? nomeSeg : nomeVenc,
              tempoVenc: tempoVenc,
              going: going,
              peso: peso > 0 ? peso : null,
              sp: sp || '',
              spDec: spDec,
              fav: !!fav,
              grade: grade,
              calc: calc > 0 ? calc : null,
              calcBruto: usouBruto,
              obs: obs,
              trial: false,
              tipo: tipo,
              titulo: rc.raceTitle || null,
              fonte: 'resultado'
            }
          });
        });

        if (!ordem.length) return;

        lote.resultados.push({
          id: raceId,
          pistaId: pistaId,
          pista: (pistaExist && pistaExist.nome) || trackName,
          pais: 'GB',
          data: dataIso,
          hora: hora,
          inicio: inicio,
          numero: numero,
          grade: grade,
          distancia: dist,
          going: going,
          premio: premio,
          titulo: rc.raceTitle || null,
          tempoVenc: tempoVenc,
          completo: true,
          ordem: ordem,
          naoCorreram: naoCorreram,
          forecast: lerApostaCombinada(rc.raceForecast),
          tricast: lerApostaCombinada(rc.raceTricast)
        });

        // Se a corrida ainda não estava na agenda do banco, cria também o registro básico de corrida
        if (!corridaBanco) {
          lote.corridas.push({
            id: raceId,
            pistaId: pistaId,
            pista: (pistaExist && pistaExist.nome) || trackName,
            pais: 'GB',
            data: dataIso,
            hora: hora,
            inicio: inicio,
            numero: numero,
            titulo: rc.raceTitle || null,
            grade: grade,
            distancia: dist,
            tipo: tipo,
            tipoDesc: tipo === 'H' ? 'Hurdles' : 'Flat',
            handicap: !!rc.raceHandicap,
            premio: premio,
            postPick: [],
            nap: null,
            statusTxt: null,
            corredores: [],
            stats: null,
            fontes: { lista: 1, card: 0, form: 0, stats: 0 }
          });
        }
      });
    });

    lote.vazio = !lote.resultados.length;
    return lote;
  }

  G.motor.gbgb = {
    extrairReunioesLista: extrairReunioesLista,
    converterReuniao: converterReuniao
  };
})(typeof window !== 'undefined' ? (window.G = window.G || {}) : (globalThis.G = globalThis.G || {}));
