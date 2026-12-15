/* Conversor puro dos pacotes da Austrália (RaceHub JSON -> formato interno do Painel Galgos).
   Suporta 8 boxes oficiais + reservas (9 e 10), categorias australianas (FFA, G1..G7, MX, RW, MDN),
   tempos individuais, 1º split (firstSec), posições nas curvas (PIR), pesos, odds e resultados completos.
   Sem DOM e sem rede (roda igual no Node, GitHub Actions e navegador). */
(function (G) {
  'use strict';
  var u = G.util;
  G.motor = G.motor || {};

  var FUSO_ESTADO = {
    VIC: 'Australia/Sydney',
    NSW: 'Australia/Sydney',
    ACT: 'Australia/Sydney',
    TAS: 'Australia/Hobart',
    QLD: 'Australia/Brisbane',
    SA: 'Australia/Adelaide',
    NT: 'Australia/Darwin',
    WA: 'Australia/Perth'
  };

  var NOMES_CANONICOS = {
    meadows: 'The Meadows',
    sandown: 'Sandown',
    gardens: 'The Gardens',
    'q1-lakeside': 'Q1 Lakeside',
    'q2-parklands': 'Q2 Parklands',
    'albion-park': 'Albion Park',
    'wentworth-park': 'Wentworth Park',
    'angle-park': 'Angle Park',
    'murray-bridge': 'Murray Bridge',
    'murray-bridge-straight': 'Murray Bridge Straight',
    'richmond-straight': 'Richmond Straight'
  };

  var formatadoresHora = Object.create(null);
  var formatadoresData = Object.create(null);
  var ODD_MIN_VALIDA = 1.05;

  function obterFmtHora(tz) {
    if (!formatadoresHora[tz]) {
      try {
        formatadoresHora[tz] = new Intl.DateTimeFormat('en-GB', {
          timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false
        });
      } catch (e) {
        formatadoresHora[tz] = null;
      }
    }
    return formatadoresHora[tz];
  }

  function obterFmtData(tz) {
    if (!formatadoresData[tz]) {
      try {
        formatadoresData[tz] = new Intl.DateTimeFormat('en-GB', {
          timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit'
        });
      } catch (e) {
        formatadoresData[tz] = null;
      }
    }
    return formatadoresData[tz];
  }

  function dataLocalAus(inicioMs, estado) {
    if (!inicioMs || !isFinite(inicioMs)) return null;
    var tz = FUSO_ESTADO[String(estado || '').toUpperCase()] || 'Australia/Sydney';
    var fmt = obterFmtData(tz);
    if (fmt) {
      try {
        var partes = {};
        fmt.formatToParts(new Date(inicioMs)).forEach(function (p) { partes[p.type] = p.value; });
        if (partes.year && partes.month && partes.day) {
          return partes.year + '-' + partes.month + '-' + partes.day;
        }
      } catch (e) {}
    }
    return new Date(inicioMs).toISOString().slice(0, 10);
  }

  function horaLocalAus(inicioMs, estado) {
    if (!inicioMs || !isFinite(inicioMs)) return null;
    var tz = FUSO_ESTADO[String(estado || '').toUpperCase()] || 'Australia/Sydney';
    var fmt = obterFmtHora(tz);
    if (fmt) {
      try {
        var partes = {};
        fmt.formatToParts(new Date(inicioMs)).forEach(function (p) { partes[p.type] = p.value; });
        if (partes.hour && partes.minute) {
          var hh = partes.hour === '24' ? '00' : partes.hour;
          return hh + ':' + partes.minute;
        }
      } catch (e) {}
    }
    return new Date(inicioMs).toISOString().slice(11, 16);
  }

  /** Normaliza apelidos de pistas australianas ('Meadows (MEP)', 'The Meadows' -> 'meadows';
      'Sandown (SAP)', 'Sandown Park' -> 'sandown'; preserva 'Murray Bridge Straight' != 'Murray Bridge'). */
  function slugPistaAus(nome) {
    if (!nome || typeof nome !== 'string') return '';
    var s = nome.trim().toLowerCase()
      .replace(/\([^)]*\)/g, ' ')
      .replace(/^the\s+/i, '')
      .replace(/\bsandown\s+park\b/g, 'sandown')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    return s;
  }

  function idPistaAus(nome) {
    var sl = slugPistaAus(nome);
    return sl ? 'au:' + sl : null;
  }

  function capitalizarPalavras(s) {
    return String(s || '').trim().replace(/\([^)]*\)/g, '').trim().split(/\s+/).map(function (p) {
      if (!p) return '';
      if (/^q[12]$/i.test(p)) return p.toUpperCase();
      return p.charAt(0).toUpperCase() + p.slice(1).toLowerCase();
    }).join(' ');
  }

  function nomePistaAus(nome, slug) {
    var sl = slug || slugPistaAus(nome);
    if (sl && NOMES_CANONICOS[sl]) return NOMES_CANONICOS[sl];
    return capitalizarPalavras(nome || sl || 'Pista AUS');
  }

  /** Converte categorias variadas da Austrália ('Grade 5', 'Mixed 4/5', 'Free For All', 'Tier 3 - Maiden',
      'Grade 5 T3', 'TG1-4W', 'TG5+W', '5C', '5P', '5Y', 'FFAY', 'MP', 'Y/P/C', 'FF', 'SE', 'X67') nos códigos
      canônicos da escala AUS em `dominio.js` (FFAC/FFA/FFAP/FFAY, SE, GC1..7/G1..7/GP1..7/GY1..7, MX1..7,
      CLSC/CLSP/CLSY, TGW1..6, RWC/RW/RWP/RWY, TIER, MDNC/MDN/MDNP/MDNY, MST). */
  function normalizarGradeAus(raceClass, gradeCode) {
    var bruto = String(raceClass || gradeCode || '').trim();
    var cod = String(gradeCode || '').trim().toUpperCase();
    if (!bruto && !cod) return null;
    var s = bruto.toUpperCase();

    if (/\bTRIAL\b|^T\d?$/.test(s)) return 'T';
    var mFfaSuf = /^FFA([CPY])$/.exec(s) || /^FFA([CPY])$/.exec(cod);
    if (mFfaSuf) return 'FFA' + mFfaSuf[1];
    if (/\bFREE FOR ALL\b|\bFFA\b|^FF$|\bOPEN\b|\bGROUP\s*(?:[123]|LISTED)\b|\bNON\s*GRADED\b|^NG\b|^NG1/i.test(s) || cod === 'FFA' || cod === 'FF' || cod === 'NG') return 'FFA';
    if (/^SE$|\bSPECIAL\s*EVENT\b/i.test(s) || cod === 'SE') return 'SE';

    var mMdnSuf = /^(?:M|MDN)([CPY])$/.exec(s) || /^(?:M|MDN)([CPY])$/.exec(cod);
    if (mMdnSuf) return 'MDN' + mMdnSuf[1];
    if (/\bMAIDEN\b|^M$|^MDN$|^J\/M$/i.test(s) || /\bMAIDEN\b/i.test(bruto) || cod === 'M' || cod === 'MDN') return 'MDN';
    if (/\bMASTERS\b|^M[1-5]$|^M[1-3]\/M[2-3]|^MI4\/5MA|\bFTAMA\b/i.test(s)) return 'MST';

    // Time-Graded por número de vitórias (SA: TG1-4W vs TG5+W -> maior nº de vitórias = mais forte)
    var mTgW = /^TG\s*(\d+)\s*(?:-\s*\d+|\+)\s*W\b/i.exec(s) || /^TG\s*(\d+)\s*(?:-\s*\d+|\+)\s*W\b/i.exec(cod);
    if (mTgW) return 'TGW' + mTgW[1];

    // Reuniões de acesso (Tier 3 / Bottom Up / Rank Limit) ficam abaixo da Grade 5 regular
    if (/\bTIER\s*3\b|\bT3\b|\bBOTTOM\s*UP\b|\bRANK\s*LIMIT\b/i.test(s)) return 'TIER';

    var mNovSuf = /^(?:NOV|RW)([CPY])$/.exec(s) || /^(?:NOV|RW)([CPY])$/.exec(cod);
    if (mNovSuf) return 'RW' + mNovSuf[1];
    if (/\bRESTRICTED\s*WIN\b|\bR\/W\b|\bNOVICE\b|^NOV$|^RW$/i.test(s) || cod === 'NOV' || cod === 'RW') return 'RW';

    var mMix = /(?:MIXED(?:\s+GRADE)?|MX|X)\s*([1-7])\s*[\/&-]\s*([1-7])/i.exec(s) || /^([1-7])\s*\/\s*([1-7])(?:\s*\/\s*[1-7])?$/.exec(s) || /^X([1-7])([1-7])$/.exec(cod || s);
    if (mMix) return 'MX' + Math.min(Number(mMix[1]), Number(mMix[2]));
    if (/^M\/6$|^6\/M$/.test(s)) return 'MX6';
    if (/^5\/M$|^M\/5$|^MX$/.test(s)) return 'MX5';

    // Grades com sigla de classe australiana: Y (Country/Interior) < P (Provincial) < C (City/Metropolitano)
    var mGrSuf = /^G?([1-7])([CPY])$/.exec(s) || /^G([CPY])([1-7])$/.exec(s) || /^G?([1-7])([CPY])$/.exec(cod);
    if (mGrSuf) {
      var ehLetraPrimeiro = /^[CPY]$/.test(mGrSuf[1]);
      var numG = ehLetraPrimeiro ? mGrSuf[2] : mGrSuf[1];
      var clsG = ehLetraPrimeiro ? mGrSuf[1] : mGrSuf[2];
      return 'G' + clsG + numG;
    }

    var mGrade = /\b(?:GRADE|CLASS)\s*([1-7])\b/i.exec(s) || /^([1-7])$/.exec(s) || /^G([1-7])$/.exec(s) || /^TG([1-7])$/.exec(s) || /^([1-7])$/.exec(cod);
    if (mGrade) return 'G' + mGrade[1];

    // Siglas puras de nível de reunião (Y = Country/Interior < P = Provincial < C = City/Metropolitano)
    if (/^(?:C|CITY|CLSC)$/.test(s) || cod === 'C') return 'CLSC';
    if (/^(?:P|PROVINCIAL|CLSP)$/.test(s) || cod === 'P') return 'CLSP';
    if (/^(?:Y|COUNTRY|CLSY)$/.test(s) || cod === 'Y') return 'CLSY';

    var limpo = s.replace(/[^A-Z0-9]/g, '').slice(0, 6);
    return limpo || null;
  }

  function limparPir(pir) {
    if (!pir && pir !== 0) return '';
    var m = String(pir).match(/[1-8]/g);
    return m ? m.join('') : '';
  }

  function lerPremio(p) {
    if (typeof p === 'number' && isFinite(p) && p > 0) return Math.round(p);
    if (typeof p !== 'string') return null;
    var m = p.replace(/,/g, '').match(/(\d+(?:\.\d+)?)/);
    return m ? Math.round(Number(m[1])) : null;
  }

  function posTxtDe(pos) {
    if (pos === 1) return '1st';
    if (pos === 2) return '2nd';
    if (pos === 3) return '3rd';
    return typeof pos === 'number' && pos >= 4 ? pos + 'th' : null;
  }

  function escolherOddRunner(oddsArr) {
    if (!Array.isArray(oddsArr) || !oddsArr.length) return null;
    var melhor = null;
    for (var i = 0; i < oddsArr.length; i++) {
      var o = oddsArr[i];
      var w = o && u.num(o.winOdds);
      if (w !== null && w > ODD_MIN_VALIDA) {
        if (o.bookmaker === 'SP') return w;
        if (melhor === null || w > melhor) melhor = w;
      }
    }
    return melhor;
  }

  /** Converte um pacote consolidado `{ geradoEm, reunioes: [...] }` num lote `{ pistas, caes, corridas, runs, resultados }`
      pronto para `G.motor.mesclar(banco, lote)`. */
  function normalizarPacote(pacote) {
    var lote = { pistas: [], caes: [], corridas: [], runs: [], resultados: [], vazio: true };
    if (!pacote || !Array.isArray(pacote.reunioes) || !pacote.reunioes.length) return lote;

    var ts = typeof pacote.geradoEm === 'number' && pacote.geradoEm > 0 ? pacote.geradoEm : Date.now();
    var pistasVistas = Object.create(null);
    var caesVistos = Object.create(null);

    function garantirPista(nomeBruto, estado) {
      var sl = slugPistaAus(nomeBruto);
      if (!sl) return null;
      var pid = 'au:' + sl;
      var nome = nomePistaAus(nomeBruto, sl);
      if (!pistasVistas[pid]) {
        pistasVistas[pid] = true;
        lote.pistas.push({
          id: pid,
          nome: nome,
          abrev: nome.replace(/[^A-Za-z0-9]/g, '').slice(0, 6) || 'AUS',
          pais: 'AUS',
          estado: estado || null
        });
      }
      return { id: pid, nome: nome };
    }

    pacote.reunioes.forEach(function (reuniao) {
      if (!reuniao || typeof reuniao !== 'object') return;
      if (reuniao.country && reuniao.country !== 'AU' && reuniao.country !== 'AUS') return;
      var infoPista = garantirPista(reuniao.track || reuniao.name, reuniao.state);
      if (!infoPista) return;
      var dataReuniao = typeof reuniao.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(reuniao.date) ? reuniao.date : null;
      var baseUrl = reuniao.racePathBase ? 'https://racehub.com.au' + reuniao.racePathBase : null;

      (reuniao.corridas || reuniao.races || []).forEach(function (rc) {
        if (!rc || typeof rc !== 'object') return;
        var rawId = rc.raceId || rc.id;
        if (!rawId) return;
        var corridaId = /^au:/i.test(String(rawId)) ? String(rawId) : 'au:' + String(rawId);
        var numCorrida = u.num(rc.raceNumber);
        var dist = u.num(rc.distance);
        if (!dist || dist <= 0) return;
        dist = Math.round(dist);

        var inicioMs = rc.startTime ? Date.parse(rc.startTime) : null;
        if (!inicioMs || !isFinite(inicioMs)) return;
        var dataCorrida = dataReuniao || dataLocalAus(inicioMs, reuniao.state);
        var horaLocal = horaLocalAus(inicioMs, reuniao.state);
        var grade = normalizarGradeAus(rc.raceClass, null);
        var premio = lerPremio(rc.prizeMoney);
        var urlFonte = baseUrl && numCorrida ? baseUrl + '/race-' + numCorrida : 'https://racehub.com.au/form-guide/greyhound-racing';

        var runners = Array.isArray(rc.runners) ? rc.runners : [];
        var temRunners = runners.length > 0;
        var temForm = false;

        var resRaw = Array.isArray(rc.results) ? rc.results : [];
        var ehEncerrada = rc.status === 'FINAL' || rc.status === 'INTERIM' || rc.status === 'PAYING';
        var placingsPre = ehEncerrada ? resRaw.filter(function (r) { return r && /^PLACING-\d+$/.test(String(r.dividendType || '')); }) : [];
        var listaResPre = placingsPre.length > 0 ? placingsPre : (ehEncerrada ? resRaw.filter(function (r) { return r && !r.dividendType && r.position >= 1 && r.position <= 8; }) : []);
        var tabsNoResultado = Object.create(null);
        var nTabsNoResultado = 0;
        listaResPre.forEach(function (pl) {
          var tb = u.num(pl && pl.tabNo);
          if (tb && !tabsNoResultado[tb]) { tabsNoResultado[tb] = true; nTabsNoResultado++; }
        });
        var temResultadoConfiavel = nTabsNoResultado >= 4;

        // Separa titulares (1..8) e reservas (9..10 ou emergency=true) para promover reservas apenas aos boxes com titular retirado
        var titularesBrutos = [];
        var reservasBrutas = [];
        var boxOcupadoAtivo = Object.create(null);
        var boxTitularRetirado = Object.create(null);

        runners.forEach(function (ru) {
          if (!ru || !ru.name) return;
          var tabNo = u.num(ru.tabNo);
          var boxNum = u.num(ru.boxNumber || ru.barrierDraw);
          var ehReserva = !!ru.emergency || (tabNo !== null && tabNo >= 9);
          if (!ehReserva) {
            var boxTit = (boxNum >= 1 && boxNum <= 8) ? boxNum : (tabNo >= 1 && tabNo <= 8 ? tabNo : null);
            if (!boxTit) return;
            if (!ru.scratched) boxOcupadoAtivo[boxTit] = true;
            else boxTitularRetirado[boxTit] = true;
            titularesBrutos.push({ ru: ru, tabNo: tabNo, boxNum: boxTit, ehReserva: false });
          } else {
            reservasBrutas.push({ ru: ru, tabNo: tabNo, boxNum: boxNum, ehReserva: true });
          }
        });

        reservasBrutas.sort(function (a, b) { return (a.tabNo || 99) - (b.tabNo || 99); });

        // Lista ordenada de boxes 1..8 cujo titular foi retirado (scratched=true); boxes sem titular (ex.: 3 e 6 na WA) NÃO entram!
        var vagasPorRetirada = [];
        for (var bv = 1; bv <= 8; bv++) {
          if (boxTitularRetirado[bv] && !boxOcupadoAtivo[bv]) vagasPorRetirada.push(bv);
        }

        var porTrap = Object.create(null);
        var statsPorCao = Object.create(null), temStats = false;
        var runnerPorTab = Object.create(null);

        var filaProcessar = [];
        titularesBrutos.forEach(function (it) {
          filaProcessar.push({
            ru: it.ru,
            tabNo: it.tabNo,
            ehReserva: false,
            slotTrap: it.boxNum,
            retirado: !!it.ru.scratched,
            reservaDe: null
          });
        });

        reservasBrutas.forEach(function (it) {
          var ru = it.ru;
          var tabNo = it.tabNo;
          var boxNum = it.boxNum;
          var retirado = !!ru.scratched;
          var podePromover = !retirado && (!temResultadoConfiavel || (tabNo !== null && !!tabsNoResultado[tabNo]));
          var boxDestino = null;

          if (podePromover) {
            if (boxNum >= 1 && boxNum <= 8 && !boxOcupadoAtivo[boxNum]) {
              boxDestino = boxNum;
              var idxVaga = vagasPorRetirada.indexOf(boxNum);
              if (idxVaga >= 0) vagasPorRetirada.splice(idxVaga, 1);
            } else if (vagasPorRetirada.length > 0) {
              boxDestino = vagasPorRetirada.shift();
            }
          }

          var slotTrap;
          if (boxDestino !== null) {
            boxOcupadoAtivo[boxDestino] = true;
            slotTrap = boxDestino;
            retirado = false;
          } else {
            slotTrap = (tabNo >= 9 && tabNo <= 10 && !porTrap[tabNo]) ? tabNo : null;
            retirado = true; // Reserva não promovida para 1..8 jamais corre como "trap 9/10" ativa
          }

          filaProcessar.push({
            ru: ru,
            tabNo: tabNo,
            ehReserva: true,
            slotTrap: slotTrap,
            retirado: retirado,
            reservaDe: boxDestino !== null ? tabNo : null
          });
        });

        filaProcessar.forEach(function (item) {
          var ru = item.ru;
          var tabNo = item.tabNo;
          var ehReserva = item.ehReserva;
          var retirado = item.retirado;
          var slotTrap = item.slotTrap;
          if (!slotTrap && ehReserva) {
            slotTrap = !porTrap[9] ? 9 : (!porTrap[10] ? 10 : null);
          }
          if (!slotTrap || slotTrap < 1 || slotTrap > 10) return;

          var rawDogId = ru.entityId || ru.id || (slugPistaAus(ru.name) || 'cao');
          var dogId = /^au:/i.test(String(rawDogId)) ? String(rawDogId) : 'au:' + String(rawDogId);
          var nomeCao = capitalizarPalavras(ru.name);
          var sexo = /^b/i.test(String(ru.sex || '')) ? 'B' : /^d/i.test(String(ru.sex || '')) ? 'D' : null;
          var dob = typeof ru.dob === 'string' && /^\d{4}-\d{2}-\d{2}/.test(ru.dob) ? ru.dob.slice(0, 10) : null;
          var treinador = ru.trainer ? capitalizarPalavras(ru.trainer) : null;

          if (tabNo !== null) runnerPorTab[tabNo] = { trap: slotTrap, dogId: dogId, nome: nomeCao, treinador: treinador, retirado: retirado };

          if (!caesVistos[dogId]) {
            caesVistos[dogId] = true;
            lote.caes.push({
              id: dogId,
              nome: nomeCao,
              sexo: sexo,
              cor: ru.colour ? String(ru.colour).toUpperCase() : null,
              nascimento: dob,
              pai: ru.sireName ? capitalizarPalavras(ru.sireName) : null,
              mae: ru.damName ? capitalizarPalavras(ru.damName) : null,
              treinador: treinador,
              pais: 'AUS',
              completo: true,
              atualizado: ts
            });
          }

          var oddDec = escolherOddRunner(ru.odds);
          var brt = u.num(ru.bestTime);
          var comentario = ru.formComments || ru.analysis || null;

          porTrap[slotTrap] = {
            trap: slotTrap,
            dogId: dogId,
            nome: nomeCao,
            vago: false,
            reserva: ehReserva,
            reservaDe: item.reservaDe,
            naoCorre: retirado,
            spPrev: oddDec !== null && oddDec > ODD_MIN_VALIDA ? oddDec.toFixed(2) : null,
            spPrevDec: oddDec !== null && oddDec > ODD_MIN_VALIDA ? oddDec : null,
            comentario: comentario,
            formaCurta: ru.last10 || null,
            treinador: treinador,
            brt: brt !== null && brt > 0 ? brt : null
          };

          // Estatísticas pré-calculadas pelo RaceHub (pista e box)
          var stJ = ru.statsJson || ru.stats;
          if (stJ && typeof stJ === 'object') {
            var pSt = stJ.trackDistance || stJ.track || null;
            var bSt = stJ.trackDistanceBox || stJ.trackBox || stJ.box || null;
            if (pSt || bSt) {
              statsPorCao[slotTrap] = {
                dogId: dogId,
                pista: pSt && typeof pSt.t === 'number' ? { v: pSt.w || 0, c: pSt.t } : null,
                trap: bSt && typeof bSt.t === 'number' ? { v: bSt.w || 0, c: bSt.t } : null,
                grade: null,
                trapGrade: null
              };
              temStats = true;
            }
          }

          // Histórico de corridas (formEntries)
          var entries = Array.isArray(ru.formEntries) ? ru.formEntries : [];
          if (entries.length > 0) temForm = true;
          entries.forEach(function (fe, idx) {
            if (!fe || typeof fe !== 'object') return;
            var dtRun = typeof fe.date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(fe.date) ? fe.date.slice(0, 10) : null;
            if (!dtRun) return;
            var pRun = garantirPista(fe.track || reuniao.track || reuniao.name, null);
            if (!pRun) return;
            var distRun = u.num(fe.distance);
            if (!distRun || distRun <= 0) return;
            distRun = Math.round(distRun);

            var calc = u.num(fe.raceTime);
            var pos = u.num(fe.finishPosition);
            var boxAnt = u.num(fe.box);
            var split = u.num(fe.firstSec);
            var tVenc = u.num(fe.winTime);
            var peso = u.num(fe.weight);
            var spDec = u.num(fe.startingPrice !== null && fe.startingPrice !== undefined ? fe.startingPrice : fe.sp);
            var corpos = u.num(fe.margin);
            var pirLimpo = limparPir(fe.pir);
            var grRun = normalizarGradeAus(fe.grade, fe.gradeCode);
            var ehTrial = grRun === 'T';

            // Instante anterior determinístico ao meio-dia UTC daquela data
            var iniRun = Date.parse(dtRun + 'T12:00:00Z') - idx * 1000;
            var chave = dtRun + ' 12:00|' + pRun.id + '|' + distRun;

            lote.runs.push({
              dogId: dogId,
              run: {
                chave: chave,
                data: dtRun,
                hora: '12:00',
                inicio: iniRun,
                pistaId: pRun.id,
                pista: pRun.nome,
                dist: distRun,
                estado: calc !== null && calc > 0 ? 'correu' : 'semtempo',
                trap: boxAnt >= 1 && boxAnt <= 10 ? boxAnt : null,
                split: split !== null && split > 0 ? split : null,
                curvas: pirLimpo,
                pos: pos >= 1 && pos <= 8 ? pos : null,
                empate: false,
                posTxt: posTxtDe(pos),
                corpos: corpos !== null && corpos >= 0 ? corpos : null,
                byTxt: corpos !== null && corpos > 0 ? corpos.toFixed(2) + 'L' : null,
                outro: fe.winner ? capitalizarPalavras(fe.winner) : null,
                tempoVenc: tVenc !== null && tVenc > 0 ? tVenc : null,
                going: 0,
                peso: peso !== null && peso > 0 ? peso : null,
                sp: spDec !== null && spDec > ODD_MIN_VALIDA ? spDec.toFixed(2) : '',
                spDec: spDec !== null && spDec > ODD_MIN_VALIDA ? spDec : null,
                fav: spDec !== null && spDec > ODD_MIN_VALIDA && spDec <= 2.4,
                grade: grRun,
                calc: calc !== null && calc > 0 ? calc : null,
                obs: '',
                trial: ehTrial,
                tipo: 'F',
                fonte: 'form'
              }
            });
          });
        });

        var corredores = [];
        if (temRunners) {
          for (var b = 1; b <= 8; b++) {
            corredores.push(porTrap[b] || { trap: b, dogId: null, nome: null, vago: true, reserva: false, naoCorre: false });
          }
          if (porTrap[9]) corredores.push(porTrap[9]);
          if (porTrap[10]) corredores.push(porTrap[10]);
        }

        // Valida as cotações do card sobre quem realmente vai largar (1..8 ativos)
        var ativosCard = corredores.filter(function (cr) { return cr && !cr.vago && !cr.naoCorre && cr.trap >= 1 && cr.trap <= 8; });
        var comOddCard = ativosCard.filter(function (cr) { return typeof cr.spPrevDec === 'number' && cr.spPrevDec > ODD_MIN_VALIDA; });
        var freqOddsBaixas = Object.create(null), maxRepBaixa = 0;
        comOddCard.forEach(function (cr) {
          if (cr.spPrevDec <= 1.10) {
            var kOdd = cr.spPrevDec.toFixed(2);
            freqOddsBaixas[kOdd] = (freqOddsBaixas[kOdd] || 0) + 1;
            if (freqOddsBaixas[kOdd] > maxRepBaixa) maxRepBaixa = freqOddsBaixas[kOdd];
          }
        });
        if (ativosCard.length >= 2 && maxRepBaixa >= Math.ceil(ativosCard.length * 0.5)) {
          corredores.forEach(function (cr) { if (cr) { cr.spPrev = null; cr.spPrevDec = null; } });
          comOddCard = [];
        }
        var somaInvCard = 0;
        comOddCard.forEach(function (cr) { somaInvCard += 1 / cr.spPrevDec; });
        var oddsValidas = ativosCard.length >= 2 &&
          comOddCard.length >= Math.min(ativosCard.length, Math.max(2, ativosCard.length - 1)) &&
          somaInvCard >= 0.96 && somaInvCard <= 1.65;

        // Seleções do analista da pista (equivalente ao Post Pick)
        var picks = [u.num(rc.tip1), u.num(rc.tip2), u.num(rc.tip3)].map(function (tb) {
          return tb && runnerPorTab[tb] ? runnerPorTab[tb].trap : tb;
        }).filter(function (x) { return typeof x === 'number' && x >= 1 && x <= 8; });

        lote.corridas.push({
          id: corridaId,
          pistaId: infoPista.id,
          pista: infoPista.nome,
          pais: 'AUS',
          data: dataCorrida,
          hora: horaLocal,
          inicio: inicioMs,
          numero: numCorrida,
          titulo: rc.raceName || null,
          grade: grade,
          distancia: dist,
          tipo: 'F',
          handicap: false,
          premio: premio,
          postPick: picks,
          oddsValidas: oddsValidas,
          statusTxt: rc.status || null,
          urlFonte: urlFonte,
          corredores: corredores,
          stats: temStats ? { porCao: statsPorCao, trapsRecentes: {} } : null,
          fontes: {
            lista: ts,
            card: temRunners ? ts : 0,
            form: (temForm || temRunners) ? ts : 0,
            stats: temStats ? ts : 0
          }
        });

        // Resultados (completos em PLACING-1..8 ou parciais do resumo da reunião)
        if (resRaw.length > 0 && ehEncerrada) {
          var usarLista = listaResPre;

          if (usarLista.length > 0) {
            var naoCorreram = [];
            var nrTrapMap = Object.create(null);
            corredores.forEach(function (cr) {
              if (cr && !cr.vago && cr.naoCorre && cr.dogId) {
                naoCorreram.push({ trap: cr.trap, dogId: cr.dogId, nome: cr.nome });
                nrTrapMap[cr.trap] = true;
              }
            });

            var menorSpRes = Infinity;
            usarLista.forEach(function (pl) {
              var s = u.num(pl.startingPrice);
              if (s !== null && s > ODD_MIN_VALIDA && s < menorSpRes) menorSpRes = s;
            });

            var menorSpCard = Infinity;
            if (oddsValidas) {
              ativosCard.forEach(function (cr) {
                if (!nrTrapMap[cr.trap] && typeof cr.spPrevDec === 'number' && cr.spPrevDec > ODD_MIN_VALIDA && cr.spPrevDec < menorSpCard) {
                  menorSpCard = cr.spPrevDec;
                }
              });
            }

            var usarFallbackCardSp = menorSpRes === Infinity && oddsValidas && menorSpCard < Infinity;
            var menorSp = usarFallbackCardSp ? menorSpCard : menorSpRes;
            if (!usarFallbackCardSp && oddsValidas && menorSpCard < menorSp - 1e-6 && usarLista.length < ativosCard.length) {
              menorSp = menorSpCard;
            }

            var ordem = [];
            var tempoVenc = null;
            usarLista.forEach(function (pl) {
              var pos = u.num(pl.position);
              var tb = u.num(pl.tabNo);
              if (!pos || pos < 1 || pos > 8) return;
              var ref = tb && runnerPorTab[tb] ? runnerPorTab[tb] : null;
              var trapRes = ref ? ref.trap : (tb >= 1 && tb <= 8 ? tb : null);
              if (!trapRes) return;
              var calcRes = u.num(pl.raceTime);
              if (pos === 1 && calcRes !== null && calcRes > 0) tempoVenc = calcRes;
              var spRes = u.num(pl.startingPrice);
              if (!(spRes !== null && spRes > ODD_MIN_VALIDA) && usarFallbackCardSp && porTrap[trapRes] && porTrap[trapRes].spPrevDec > ODD_MIN_VALIDA) {
                spRes = porTrap[trapRes].spPrevDec;
              }
              var mg = u.num(pl.margin);
              var nomeRes = (ref && ref.nome) || (pl.runnerName ? capitalizarPalavras(pl.runnerName) : null);

              ordem.push({
                pos: pos,
                trap: trapRes,
                dogId: ref ? ref.dogId : null,
                nome: nomeRes,
                sp: spRes !== null && spRes > ODD_MIN_VALIDA ? spRes.toFixed(2) : null,
                spDec: spRes !== null && spRes > ODD_MIN_VALIDA ? spRes : null,
                fav: spRes !== null && spRes > ODD_MIN_VALIDA && menorSp < Infinity && Math.abs(spRes - menorSp) < 1e-6,
                calc: calcRes !== null && calcRes > 0 ? calcRes : null,
                corposTxt: pos > 1 && mg !== null && mg >= 0 ? mg + 'L' : null,
                obs: null,
                obsAbrev: null,
                treinador: ref ? ref.treinador : null
              });
            });

            if (ordem.length > 0) {
              lote.resultados.push({
                id: corridaId,
                pistaId: infoPista.id,
                pista: infoPista.nome,
                pais: 'AUS',
                data: dataCorrida,
                hora: horaLocal,
                inicio: inicioMs,
                numero: numCorrida,
                titulo: rc.raceName || null,
                grade: grade,
                distancia: dist,
                going: 0,
                premio: premio,
                tempoVenc: tempoVenc,
                completo: placingsPre.length >= 4,
                urlFonte: urlFonte,
                ordem: ordem,
                naoCorreram: naoCorreram
              });
            }
          }
        }
      });
    });

    lote.vazio = !(lote.corridas.length || lote.resultados.length || lote.runs.length);
    return lote;
  }

  G.motor.racehub = {
    slugPistaAus: slugPistaAus,
    idPistaAus: idPistaAus,
    nomePistaAus: nomePistaAus,
    normalizarGradeAus: normalizarGradeAus,
    horaLocalAus: horaLocalAus,
    normalizarPacote: normalizarPacote
  };
})(typeof window !== 'undefined' ? (window.G = window.G || {}) : (globalThis.G = globalThis.G || {}));
