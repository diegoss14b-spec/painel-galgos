/* Conversor puro do pacote da GreyhoundAPI Live (Reino Unido + Irlanda) -> formato interno (`CONTRATO.md`).
   Unifica pistaId, raceId e dogId com registros existentes no banco (Racing Post / GBGB) sem perder dados,
   preenchendo histórico de carreira, estatísticas de pista por distância, clima, mercado Betfair,
   confrontos diretos reais (H2H), desempenho de treinadores e resultados oficiais completos.
   Sem DOM e sem rede (roda igual no Node, GitHub Actions e navegador). */
(function (G) {
  'use strict';
  var u = G.util;
  G.motor = G.motor || {};

  var TEM = Object.prototype.hasOwnProperty;
  var ODD_MIN_VALIDA = 1.05;

  // Tabela canônica das pistas UK e Irlanda (mesmos ids numéricos do Racing Post em normalizar.js)
  var PISTAS_CANONICAS = [
    { id: '2',  pais: 'GB',  slug: 'crayford',        nome: 'Crayford',        abrev: 'Cryfd',  aliases: ['crayford', 'cryfd', 'crayf'] },
    { id: '3',  pais: 'GB',  slug: 'swindon',         nome: 'Swindon',         abrev: 'Swndn',  aliases: ['swindon', 'swndn', 'swind'] },
    { id: '4',  pais: 'GB',  slug: 'monmore',         nome: 'Monmore',         abrev: 'Monmr',  aliases: ['monmore', 'monmr', 'monm', 'monmoregreen'] },
    { id: '5',  pais: 'GB',  slug: 'hove',            nome: 'Hove',            abrev: 'Hove',   aliases: ['hove', 'brightonhove', 'brighton'] },
    { id: '6',  pais: 'GB',  slug: 'newcastle',       nome: 'Newcastle',       abrev: 'Nwcst',  aliases: ['newcastle', 'nwcst', 'newc'] },
    { id: '7',  pais: 'GB',  slug: 'oxford',          nome: 'Oxford',          abrev: 'Oxfrd',  aliases: ['oxford', 'oxfrd', 'oxfd'] },
    { id: '11', pais: 'GB',  slug: 'romford',         nome: 'Romford',         abrev: 'Romfd',  aliases: ['romford', 'romfd', 'romf'] },
    { id: '12', pais: 'GB',  slug: 'perry-barr',      nome: 'Perry Barr',      abrev: 'PBarr',  aliases: ['perrybarr', 'pbarr'] },
    { id: '16', pais: 'GB',  slug: 'yarmouth',        nome: 'Yarmouth',        abrev: 'Yrmth',  aliases: ['yarmouth', 'yrmth', 'yarm', 'greatyarmouth'] },
    { id: '21', pais: 'IRE', slug: 'shelbourne-park', nome: 'Shelbourne Park', abrev: 'ShelPk', aliases: ['shelbournepark', 'shelbourne', 'shelb', 'shelpk'] },
    { id: '33', pais: 'GB',  slug: 'nottingham',      nome: 'Nottingham',      abrev: 'Notts',  aliases: ['nottingham', 'notts', 'nott'] },
    { id: '34', pais: 'GB',  slug: 'sheffield',       nome: 'Sheffield',       abrev: 'Sheff',  aliases: ['sheffield', 'sheff', 'shef'] },
    { id: '40', pais: 'IRE', slug: 'limerick',        nome: 'Limerick',        abrev: 'Limrk',  aliases: ['limerick', 'limrk'] },
    { id: '41', pais: 'IRE', slug: 'clonmel',         nome: 'Clonmel',         abrev: 'Clnml',  aliases: ['clonmel', 'clnml', 'clonm'] },
    { id: '42', pais: 'IRE', slug: 'cork',            nome: 'Cork',            abrev: 'Cork',   aliases: ['cork', 'curraheenpark', 'curraheen'] },
    { id: 'rp:derry',       pais: 'IRE', slug: 'derry',           nome: 'Derry',           abrev: 'Derry',  aliases: ['derry', 'lderry', 'londonderry'] },
    { id: '45', pais: 'IRE', slug: 'dundalk',         nome: 'Dundalk',         abrev: 'Dndlk',  aliases: ['dundalk', 'dndlk', 'dundk'] },
    { id: 'rp:enniscorthy', pais: 'IRE', slug: 'enniscorthy',     nome: 'Enniscorthy',     abrev: 'Ennis',  aliases: ['enniscorthy', 'ennis'] },
    { id: '49', pais: 'IRE', slug: 'galway',          nome: 'Galway',          abrev: 'Galway', aliases: ['galway', 'glwy', 'galwy'] },
    { id: '50', pais: 'IRE', slug: 'kilkenny',        nome: 'Kilkenny',        abrev: 'Kilky',  aliases: ['kilkenny', 'kilky'] },
    { id: '51', pais: 'IRE', slug: 'lifford',         nome: 'Lifford',         abrev: 'Lffrd',  aliases: ['lifford', 'lffrd', 'liffrd'] },
    { id: '53', pais: 'IRE', slug: 'mullingar',       nome: 'Mullingar',       abrev: 'Mullg',  aliases: ['mullingar', 'mullg', 'mllgr', 'mulgr'] },
    { id: '55', pais: 'IRE', slug: 'newbridge',       nome: 'Newbridge',       abrev: 'Nwbrdg', aliases: ['newbridge', 'nwbrdg', 'newbr'] },
    { id: '56', pais: 'IRE', slug: 'thurles',         nome: 'Thurles',         abrev: 'Thurl',  aliases: ['thurles', 'thurl'] },
    { id: '57', pais: 'IRE', slug: 'tralee',          nome: 'Tralee',          abrev: 'Trlee',  aliases: ['tralee', 'trlee', 'trale', 'tral', 'kingdomgreyhoundstadium'] },
    { id: '58', pais: 'IRE', slug: 'waterford',       nome: 'Waterford',       abrev: 'Wtrfd',  aliases: ['waterford', 'wtrfd', 'wford', 'kilcohanpark'] },
    { id: '59', pais: 'IRE', slug: 'youghal',         nome: 'Youghal',         abrev: 'Youghl', aliases: ['youghal', 'youghl', 'yghl', 'yghal'] },
    { id: 'rp:drumbo-park', pais: 'IRE', slug: 'drumbo-park',     nome: 'Drumbo Park',     abrev: 'Drumpk', aliases: ['drumbopark', 'drumbo', 'drumpk'] },
    { id: '61', pais: 'GB',  slug: 'sunderland',      nome: 'Sunderland',      abrev: 'Sland',  aliases: ['sunderland', 'sland', 'sund'] },
    { id: '66', pais: 'GB',  slug: 'doncaster',       nome: 'Doncaster',       abrev: 'Donc',   aliases: ['doncaster', 'donc'] },
    { id: '68', pais: 'GB',  slug: 'henlow',          nome: 'Henlow',          abrev: 'Henlw',  aliases: ['henlow', 'henlw'] },
    { id: '69', pais: 'GB',  slug: 'harlow',          nome: 'Harlow',          abrev: 'Hrlw',   aliases: ['harlow', 'hrlw', 'harlw', 'harl'] },
    { id: '70', pais: 'GB',  slug: 'central-park',    nome: 'Central Park',    abrev: 'CPark',  aliases: ['centralpark', 'cpark', 'cpk'] },
    { id: '73', pais: 'GB',  slug: 'valley',          nome: 'Valley',          abrev: 'Vlley',  aliases: ['valley', 'vlley', 'vally', 'thevalley'] },
    { id: '76', pais: 'GB',  slug: 'kinsley',         nome: 'Kinsley',         abrev: 'Knsly',  aliases: ['kinsley', 'knsly', 'kinsl'] },
    { id: '86', pais: 'GB',  slug: 'star-pelaw',      nome: 'Star Pelaw',      abrev: 'SPelw',  aliases: ['starpelaw', 'pelawgrange', 'pelaw', 'spelw'] },
    { id: '94', pais: 'GB',  slug: 'suffolk-downs',   nome: 'Suffolk Downs',   abrev: 'Sfflk',  aliases: ['suffolkdowns', 'sfflk', 'suffd'] },
    { id: '98', pais: 'GB',  slug: 'towcester',       nome: 'Towcester',       abrev: 'Towcs',  aliases: ['towcester', 'towcs', 'towc'] },
    { id: '99', pais: 'GB',  slug: 'dunstall-park',   nome: 'Dunstall Park',   abrev: 'DunPk',  aliases: ['dunstallpark', 'dunpk', 'dunst', 'wolverhampton'] }
  ];

  var PISTA_POR_CHAVE = Object.create(null);
  PISTAS_CANONICAS.forEach(function (p) {
    p.aliases.forEach(function (a) { PISTA_POR_CHAVE[a] = p; });
  });
  var PISTAS_IRE_EXTRAS = { enniscorthy: 1, drumbopark: 1, drumbo: 1, derry: 1, longford: 1, haroldscross: 1, ennis: 1 };

  var MESES_ING = {
    jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
    jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12'
  };
  var MESES_CURTOS = {
    ja: '01', fb: '02', fe: '02', mr: '03', ma: '03', ap: '04', my: '05',
    jn: '06', ju: '06', jl: '07', jy: '07', au: '08', ag: '08',
    sp: '09', se: '09', oc: '10', nv: '11', no: '11', de: '12', dc: '12'
  };

  function chaveNome(s) {
    if (!s || typeof s !== 'string') return '';
    return s.toLowerCase().replace(/[^a-z0-9]+/g, '');
  }

  function slugDeTexto(s) {
    return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  }

  function inteiro(v) {
    var n = u.num(v);
    return n !== null && isFinite(n) ? Math.round(n) : null;
  }

  function arred2(n) {
    return Math.round(n * 100) / 100;
  }

  function mapPais(reg, chavePista) {
    var r = String(reg || '').toUpperCase().trim();
    if (r === 'AU' || r === 'AUS') return 'AUS';
    if (r === 'IE' || r === 'IRE') return 'IRE';
    if (r === 'GB' || r === 'UK') return 'GB';
    if (chavePista && PISTAS_IRE_EXTRAS[chavePista]) return 'IRE';
    return 'GB';
  }

  /** Normaliza pista australiana da GreyhoundAPI ('Bet Nation Townsville', 'Ladbrokes Q1 Lakeside')
      para o mesmo slug/id `'au:...'` usado pelo RaceHub em `racehub.js`. */
  var NOMES_AUS_CANON = {
    meadows: 'The Meadows', sandown: 'Sandown', gardens: 'The Gardens',
    'q1-lakeside': 'Q1 Lakeside', 'q2-parklands': 'Q2 Parklands', 'albion-park': 'Albion Park',
    'wentworth-park': 'Wentworth Park', 'angle-park': 'Angle Park', 'murray-bridge': 'Murray Bridge',
    'murray-bridge-straight': 'Murray Bridge Straight', 'richmond-straight': 'Richmond Straight'
  };
  function resolverPistaAusGapi(nomeBruto) {
    var limpo = String(nomeBruto || '').trim()
      .replace(/^(bet\s+nation|ladbrokes|sportsbet|tab|palmerbet|sky\s+racing)\s+/i, '')
      .trim();
    var sl = limpo.toLowerCase()
      .replace(/\([^)]*\)/g, ' ')
      .replace(/^the\s+/i, '')
      .replace(/\bsandown\s+park\b/g, 'sandown')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    if (!sl) return null;
    var nome = NOMES_AUS_CANON[sl] || limpo;
    return {
      id: 'au:' + sl,
      nome: nome,
      abrev: nome.replace(/[^A-Za-z0-9]/g, '').slice(0, 6) || 'AUS',
      pais: 'AUS',
      slug: sl
    };
  }

  /** Interpreta o going da GreyhoundAPI:
      GB: "20" -> 20, "-10" -> -10, "0" -> 0, "N" -> 0;
      IE: "-.40 Slow" -> -40, "+.10 Fast" -> 10, "-0.20 Slow" -> -20, "Normal" -> 0;
      Ausente / "Sand" -> null. */
  function lerGoingGapi(v) {
    if (typeof v === 'number') {
      if (!isFinite(v)) return null;
      return Math.abs(v) > 0 && Math.abs(v) < 2 ? Math.round(v * 100) : Math.round(v);
    }
    if (typeof v !== 'string') return null;
    var s = v.trim();
    if (!s) return null;
    if (/^(n|normal|standard|level|0)$/i.test(s)) return 0;
    // Formato irlandês: "-.40 Slow", "+.10 Fast", "-0.30 Slow", "0.20 Fast"
    var mIe = /^([+-]?)\s*(?:0?\.(\d{1,2})|(\d+)\.(\d{1,2}))(?:\s*(slow|fast|normal))?/i.exec(s);
    if (mIe) {
      var sinal = mIe[1] === '-' ? -1 : (mIe[1] === '+' ? 1 : (mIe[5] && /slow/i.test(mIe[5]) ? -1 : 1));
      var val;
      if (mIe[2] !== undefined) {
        val = Number('0.' + mIe[2]) * 100;
      } else {
        val = Number(mIe[3] + '.' + mIe[4]) * 100;
      }
      var res = Math.round(sinal * val);
      return isFinite(res) ? res : null;
    }
    // Formato britânico inteiro: "20", "+15", "-10"
    var mGb = /^([+-]?\d{1,3})(?:\s*(?:fast|slow))?$/i.exec(s);
    if (mGb) {
      var n = Number(mGb[1]);
      return isFinite(n) ? n : null;
    }
    return null;
  }

  /** '1st €275 | 2nd €75...' ou '1st £300 | Others £65' -> 275 / 300 */
  function parsearPremio(v) {
    if (typeof v === 'number' && isFinite(v) && v > 0) return Math.round(v);
    if (typeof v !== 'string') return null;
    var m1 = /1st\s*[£€$]?\s*(\d[\d,]*(?:\.\d+)?)/i.exec(v);
    if (m1) return Math.round(Number(m1[1].replace(/,/g, '')));
    var m2 = /[£€$]\s*(\d[\d,]*(?:\.\d+)?)/.exec(v);
    return m2 ? Math.round(Number(m2[1].replace(/,/g, ''))) : null;
  }

  /** '(2-4) £8.15' -> { traps: [2, 4], valor: 8.15 } (ignora £0.00 / €0.00). */
  function lerCombinada(v, maxTrap) {
    if (!v || typeof v !== 'string') return null;
    var m = /\(([\d-]+)\)\s*[£€$]?\s*(\d+(?:\.\d+)?)/.exec(v);
    if (!m) return null;
    var lim = maxTrap || 6;
    var traps = m[1].split('-').map(Number).filter(function (n) { return n >= 1 && n <= lim; });
    var valor = Number(m[2]);
    return traps.length >= 2 && isFinite(valor) && valor > 0 ? { traps: traps, valor: arred2(valor) } : null;
  }

  /** Aceita ISO 'YYYY-MM-DD', '08.Jn.26', '03Aug26', '(Ssn 03Aug26)'; ignora 'Unknown', 'Suppressed', ''. */
  function lerCioGapi(v) {
    if (!v || typeof v !== 'string') return null;
    var s = v.trim();
    if (!s || /^(unknown|suppressed|none|n\/a|-)$/i.test(s)) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    var mDot = /^(\d{1,2})\.([A-Za-z]{2,3})\.(\d{2,4})$/.exec(s);
    if (mDot) {
      var mes = MESES_CURTOS[mDot[2].toLowerCase().slice(0, 2)] || MESES_ING[mDot[2].toLowerCase().slice(0, 3)];
      if (!mes) return null;
      var ano = mDot[3].length === 2 ? ('20' + mDot[3]) : mDot[3];
      var dia = mDot[1].length === 1 ? ('0' + mDot[1]) : mDot[1];
      return ano + '-' + mes + '-' + dia;
    }
    var mRp = /(\d{1,2})\s*([A-Za-z]{3})\s*(\d{2,4})/.exec(s);
    if (mRp) {
      var mes2 = MESES_ING[mRp[2].toLowerCase()];
      if (!mes2) return null;
      var ano2 = mRp[3].length === 2 ? ('20' + mRp[3]) : mRp[3];
      var dia2 = mRp[1].length === 1 ? ('0' + mRp[1]) : mRp[1];
      return ano2 + '-' + mes2 + '-' + dia2;
    }
    return null;
  }

  function posTxtDe(pos, empate) {
    if (!pos || pos < 1) return 'DNF';
    var suf = pos === 1 ? 'st' : pos === 2 ? 'nd' : pos === 3 ? 'rd' : 'th';
    return (empate ? '=' : '') + pos + suf;
  }

  function resolverPistaGapi(nomeBruto, regHint, pistaPorChaveBanco) {
    var rUp = String(regHint || '').toUpperCase().trim();
    if (rUp === 'AU' || rUp === 'AUS') {
      return resolverPistaAusGapi(nomeBruto);
    }
    var nome = typeof nomeBruto === 'string' ? nomeBruto.trim() : '';
    var kn = chaveNome(nome);
    if (!kn) return null;
    var canon = PISTA_POR_CHAVE[kn] || null;
    if (canon) {
      return { id: canon.id, nome: canon.nome, abrev: canon.abrev, pais: canon.pais, slug: canon.slug };
    }
    if (pistaPorChaveBanco && pistaPorChaveBanco[kn]) {
      var pb = pistaPorChaveBanco[kn];
      return {
        id: String(pb.id),
        nome: pb.nome || nome,
        abrev: pb.abrev || nome.slice(0, 5),
        pais: pb.pais || mapPais(regHint, kn),
        slug: pb.slug || slugDeTexto(nome)
      };
    }
    var sl = slugDeTexto(nome);
    var pais = mapPais(regHint, kn);
    return { id: 'rp:' + sl, nome: nome, abrev: nome.replace(/[^A-Za-z0-9]/g, '').slice(0, 6) || sl.slice(0, 5), pais: pais, slug: sl };
  }

  function normalizarClima(w) {
    if (!w || typeof w !== 'object') return null;
    var temp = u.num(w.t !== undefined ? w.t : w.temp_c);
    var hum = u.num(w.hum !== undefined ? w.hum : w.humidity_pct);
    var vento = u.num(w.v !== undefined ? w.v : w.wind_kph);
    var raj = u.num(w.raj !== undefined ? w.raj : w.gust_kph);
    var dir = typeof (w.dir || w.wind_from) === 'string' ? (w.dir || w.wind_from).trim() : null;
    var precip = u.num(w.p !== undefined ? w.p : w.precip_mm);
    var cond = typeof (w.cond || w.conditions) === 'string' ? (w.cond || w.conditions).trim() : null;
    var r6 = u.num(w.r6 !== undefined ? w.r6 : (w.before_race && w.before_race.rain_6h_mm));
    var r24 = u.num(w.r24 !== undefined ? w.r24 : (w.before_race && w.before_race.rain_24h_mm));
    if (temp === null && !cond && vento === null && r24 === null) return null;
    return {
      tempC: temp !== null ? Math.round(temp * 10) / 10 : null,
      umidadePct: hum !== null ? Math.round(hum) : null,
      ventoKph: vento !== null ? Math.round(vento * 10) / 10 : null,
      rajadaKph: raj !== null ? Math.round(raj * 10) / 10 : null,
      ventoDir: dir || null,
      precipMm: precip !== null ? Math.round(precip * 10) / 10 : null,
      condicao: cond || null,
      chuva6hMm: r6 !== null ? Math.round(r6 * 10) / 10 : null,
      chuva24hMm: r24 !== null ? Math.round(r24 * 10) / 10 : null
    };
  }

  function montarTrapsPorDist(pStats, ehAus) {
    if (!pStats || !Array.isArray(pStats.dists) || !pStats.dists.length) return null;
    var maxTp = ehAus ? 8 : 6;
    var lista = [];
    pStats.dists.forEach(function (dd) {
      if (!dd || !(dd.d > 0) || !(dd.n > 0) || !Array.isArray(dd.t)) return;
      var traps = {};
      dd.t.forEach(function (arr) {
        if (!Array.isArray(arr) || arr.length < 2) return;
        var tp = inteiro(arr[0]), wins = inteiro(arr[1]);
        if (tp >= 1 && tp <= maxTp && wins !== null) {
          traps[tp] = { v: wins, c: dd.n, pct: arr.length >= 3 ? u.num(arr[2]) : arred2((wins / dd.n) * 100) };
        }
      });
      if (Object.keys(traps).length > 0) {
        lista.push({ dist: Math.round(dd.d), corridas: Math.round(dd.n), traps: traps });
      }
    });
    lista.sort(function (a, b) { return b.corridas - a.corridas || a.dist - b.dist; });
    return lista.length ? lista : null;
  }

  function trapsRecentesParaDist(trapsPorDist, dist, ehAus) {
    if (!Array.isArray(trapsPorDist) || !trapsPorDist.length) return null;
    var maxTp = ehAus ? 8 : 6;
    var alvo = null;
    if (dist > 0) {
      for (var i = 0; i < trapsPorDist.length; i++) {
        if (trapsPorDist[i].dist === dist && trapsPorDist[i].corridas >= 20) { alvo = trapsPorDist[i]; break; }
      }
      if (!alvo) {
        var melhorDif = 999;
        for (var j = 0; j < trapsPorDist.length; j++) {
          var dif = Math.abs(trapsPorDist[j].dist - dist);
          if (dif <= 15 && trapsPorDist[j].corridas >= 20 && dif < melhorDif) {
            melhorDif = dif;
            alvo = trapsPorDist[j];
          }
        }
      }
    }
    if (!alvo) alvo = trapsPorDist[0];
    if (!alvo || !alvo.traps) return null;
    var out = {};
    for (var tp = 1; tp <= maxTp; tp++) {
      if (alvo.traps[tp]) out[tp] = { v: alvo.traps[tp].v, c: alvo.traps[tp].c };
    }
    return Object.keys(out).length ? out : null;
  }

  function formatarTreinadorStats(trObj, nomePista) {
    if (!trObj || typeof trObj !== 'object' || !(trObj.r12 > 0)) return null;
    var r12 = Math.round(trObj.r12);
    var w12 = Math.round(trObj.w12 || 0);
    var p12 = u.num(trObj.p12);
    if (p12 === null) p12 = r12 > 0 ? arred2((w12 / r12) * 100) : 0;
    var out = { corridas12m: r12, vitorias12m: w12, pct12m: p12 };
    if (nomePista && trObj.pistas && typeof trObj.pistas === 'object') {
      var knAlvo = chaveNome(nomePista);
      var ks = Object.keys(trObj.pistas);
      for (var i = 0; i < ks.length; i++) {
        if (chaveNome(ks[i]) === knAlvo) {
          var par = trObj.pistas[ks[i]];
          if (Array.isArray(par) && par[1] > 0) {
            out.pistaVitorias = Math.round(par[0] || 0);
            out.pistaCorridas = Math.round(par[1]);
            out.pistaPct = arred2((out.pistaVitorias / out.pistaCorridas) * 100);
          }
          break;
        }
      }
    }
    return out;
  }

  function montarCarreira(car) {
    if (!car || typeof car !== 'object' || !(car.r > 0)) return null;
    var porGrade = [];
    if (Array.isArray(car.gr)) {
      car.gr.forEach(function (g) {
        if (Array.isArray(g) && g[0] && g[1] > 0) {
          porGrade.push({ grade: String(g[0]), corridas: Math.round(g[1]), vitorias: Math.round(g[2] || 0) });
        }
      });
    }
    return {
      corridas: Math.round(car.r),
      vitorias: Math.round(car.w || 0),
      pct: u.num(car.p) !== null ? arred2(u.num(car.p)) : arred2(((car.w || 0) / car.r) * 100),
      ultima: typeof car.ult === 'string' && /^\d{4}-\d{2}-\d{2}/.test(car.ult) ? car.ult.slice(0, 10) : null,
      diasDescanso: inteiro(car.dUlt),
      porGrade: porGrade
    };
  }

  /** Converte o pacote JSON consolidado (`dados/uk-recente.json`) num lote pronto para `G.motor.mesclar`. */
  function converterPacote(pacote, bancoRef) {
    var vazio = { vazio: true, pistas: [], caes: [], corridas: [], resultados: [], runs: [] };
    if (!pacote || typeof pacote !== 'object') return vazio;
    var corridasRaw = Array.isArray(pacote.corridas) ? pacote.corridas : [];
    var resultadosRaw = Array.isArray(pacote.resultados) ? pacote.resultados : [];
    if (!corridasRaw.length && !resultadosRaw.length) return vazio;

    var ts = typeof pacote.geradoEm === 'number' && pacote.geradoEm > 0 ? pacote.geradoEm : Date.now();
    var banco = bancoRef && typeof bancoRef === 'object' ? bancoRef : { pistas: {}, corridas: {}, caes: {}, resultados: {} };
    var pistasBanco = banco.pistas || {};
    var corridasBanco = banco.corridas || {};
    var caesBanco = banco.caes || {};
    var resBanco = banco.resultados || {};

    // Índices do banco existente para unificar ids com capturas Racing Post / GBGB
    var pistaPorChaveBanco = Object.create(null);
    Object.keys(pistasBanco).forEach(function (pid) {
      var p = pistasBanco[pid];
      if (p && p.nome) pistaPorChaveBanco[chaveNome(p.nome)] = p;
    });

    var caoPorChaveBanco = Object.create(null);
    Object.keys(caesBanco).forEach(function (did) {
      var c = caesBanco[did];
      if (c && c.nome) {
        var kn = chaveNome(c.nome);
        // Prefere ids numéricos curtos do Racing Post quando existir homônimo
        if (!caoPorChaveBanco[kn] || (/^\d{1,8}$/.test(String(did)) && !/^\d{1,8}$/.test(String(caoPorChaveBanco[kn].id)))) {
          caoPorChaveBanco[kn] = c;
        }
      }
    });

    var corridasPorPistaData = Object.create(null);
    function indexarBanco(obj) {
      if (!obj || !obj.data) return;
      var knP = chaveNome(obj.pista || (obj.pistaId && pistasBanco[obj.pistaId] && pistasBanco[obj.pistaId].nome) || '');
      if (!knP) return;
      var k = knP + '|' + obj.data;
      if (!corridasPorPistaData[k]) corridasPorPistaData[k] = [];
      corridasPorPistaData[k].push(obj);
    }
    Object.keys(corridasBanco).forEach(function (cid) { indexarBanco(corridasBanco[cid]); });
    Object.keys(resBanco).forEach(function (rid) { if (!corridasBanco[rid]) indexarBanco(resBanco[rid]); });

    var lote = { vazio: true, pistas: [], caes: [], corridas: [], resultados: [], runs: [] };
    var pistasVistas = Object.create(null);
    var trapsPorDistPorPistaId = Object.create(null);
    var caesEmitidos = Object.create(null);
    var runsEmitidosCao = Object.create(null);
    var raceIdPorGapiRid = Object.create(null);
    var dogIdPorGapiDid = Object.create(null);

    var pistasStatsMap = (pacote.pistas && typeof pacote.pistas === 'object') ? pacote.pistas : {};
    var treinadoresMap = (pacote.treinadores && typeof pacote.treinadores === 'object') ? pacote.treinadores : {};
    var caesPacote = (pacote.caes && typeof pacote.caes === 'object') ? pacote.caes : {};

    function garantirPista(nome, reg, trIdGapi) {
      var info = resolverPistaGapi(nome, reg, pistaPorChaveBanco);
      if (!info) return null;
      var pStats = trIdGapi && TEM.call(pistasStatsMap, String(trIdGapi)) ? pistasStatsMap[String(trIdGapi)] : null;
      if (!pStats) {
        var knAlvo = chaveNome(info.nome);
        var ks = Object.keys(pistasStatsMap);
        for (var i = 0; i < ks.length; i++) {
          if (pistasStatsMap[ks[i]] && chaveNome(pistasStatsMap[ks[i]].nome) === knAlvo) {
            pStats = pistasStatsMap[ks[i]];
            break;
          }
        }
      }
      var ehAusPista = info.pais === 'AUS';
      var tpd = trapsPorDistPorPistaId[info.id] || montarTrapsPorDist(pStats, ehAusPista);
      if (tpd) trapsPorDistPorPistaId[info.id] = tpd;

      if (!pistasVistas[info.id]) {
        pistasVistas[info.id] = true;
        var regPista = {
          id: info.id,
          nome: info.nome,
          abrev: info.abrev,
          pais: info.pais,
          slug: info.slug
        };
        if (tpd) regPista.trapsPorDist = tpd;
        lote.pistas.push(regPista);
      }
      return info;
    }

    // Registra todas as pistas com stats históricos no pacote (mesmo que não corram hoje)
    Object.keys(pistasStatsMap).forEach(function (k) {
      var ps = pistasStatsMap[k];
      if (ps && ps.nome) garantirPista(ps.nome, ps.reg, ps.id || k);
    });

    function resolverRaceId(gapiRid, knPista, dataIso, hora, numero, rpIdHint, paisPista) {
      var gKey = String(gapiRid);
      if (raceIdPorGapiRid[gKey]) return raceIdPorGapiRid[gKey];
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
      var id = casada ? String(casada.id)
        : (rpIdHint && /^\d+$/.test(String(rpIdHint))) ? String(rpIdHint)
        : (paisPista === 'AUS' ? ('au:gapi-' + gKey) : ('gapi:' + gKey));
      raceIdPorGapiRid[gKey] = id;
      return id;
    }

    function resolverDogId(gapiDid, nome, trapCardMap, trap, rpDidHint, paisPista) {
      var gKey = gapiDid ? String(gapiDid) : '';
      if (gKey && dogIdPorGapiDid[gKey]) return dogIdPorGapiDid[gKey];
      var pc = gKey && TEM.call(caesPacote, gKey) ? caesPacote[gKey] : null;
      var rpDid = rpDidHint || (pc && pc.rpDid) || null;
      var kn = chaveNome(nome);
      var cardTrap = trapCardMap && trap ? trapCardMap[trap] : null;
      var id = null;
      if (cardTrap && cardTrap.dogId && (!cardTrap.nome || chaveNome(cardTrap.nome) === kn)) {
        id = String(cardTrap.dogId);
      } else if (rpDid && /^\d+$/.test(String(rpDid))) {
        id = String(rpDid);
      } else if (kn && caoPorChaveBanco[kn]) {
        id = String(caoPorChaveBanco[kn].id);
      } else {
        var pref = paisPista === 'AUS' ? 'au:gapi-' : 'gapi:';
        id = pref + (gKey || kn || String(trap || '0'));
      }
      if (gKey) dogIdPorGapiDid[gKey] = id;
      return id;
    }

    function emitirCaoERuns(dogId, gapiDid, dadosBase, nomePistaAtual) {
      var gKey = gapiDid ? String(gapiDid) : '';
      var pc = gKey && TEM.call(caesPacote, gKey) ? caesPacote[gKey] : null;
      var trId = (dadosBase && dadosBase.trId) || (pc && pc.trId) || null;
      var trObj = trId && TEM.call(treinadoresMap, String(trId)) ? treinadoresMap[String(trId)] : null;
      var trStats = formatarTreinadorStats(trObj, nomePistaAtual);
      var carreira = pc ? montarCarreira(pc.car) : null;

      if (!caesEmitidos[dogId]) {
        caesEmitidos[dogId] = true;
        var sexoBruto = (dadosBase && dadosBase.sex) || (pc && pc.sex) || '';
        var sexo = /^b/i.test(sexoBruto) ? 'B' : /^d/i.test(sexoBruto) ? 'D' : null;
        var corBruta = (dadosBase && dadosBase.cor) || (pc && pc.cor) || null;
        var nasc = (dadosBase && dadosBase.nasc) || (pc && pc.nasc) || null;
        var cio = pc ? lerCioGapi(pc.cio) : null;
        var regCao = {
          id: dogId,
          nome: (dadosBase && dadosBase.n) || (pc && pc.nome) || null,
          sexo: sexo,
          cor: corBruta ? String(corBruta).toUpperCase() : null,
          nascimento: typeof nasc === 'string' && /^\d{4}-\d{2}-\d{2}/.test(nasc) ? nasc.slice(0, 10) : null,
          pai: (dadosBase && dadosBase.pai) || (pc && pc.pai) || null,
          mae: (dadosBase && dadosBase.mae) || (pc && pc.mae) || null,
          treinador: (dadosBase && dadosBase.tr) || (pc && pc.tr) || null,
          cio: cio,
          completo: !!(pc && Array.isArray(pc.runs) && pc.runs.length > 0),
          atualizado: ts
        };
        var dono = (dadosBase && dadosBase.dono) || (pc && pc.dono) || null;
        if (dono) regCao.dono = dono;
        if (carreira) regCao.carreira = carreira;
        if (carreira && carreira.diasDescanso !== null) regCao.diasDescanso = carreira.diasDescanso;
        else if (dadosBase && dadosBase.dUlt !== null && dadosBase.dUlt !== undefined) regCao.diasDescanso = inteiro(dadosBase.dUlt);
        if (trStats) regCao.treinadorStats = trStats;
        lote.caes.push(regCao);
      }

      if (pc && Array.isArray(pc.runs) && pc.runs.length > 0 && !runsEmitidosCao[dogId]) {
        runsEmitidosCao[dogId] = true;
        var runsTemporariosCao = [];
        pc.runs.forEach(function (rr) {
          if (!rr || !rr.dt || !rr.p) return;
          var pRun = garantirPista(rr.p, rr.reg, null);
          if (!pRun) return;
          var horaRun = typeof rr.h === 'string' && /^\d{2}:\d{2}/.test(rr.h) ? rr.h.slice(0, 5) : '00:00';
          var uSecRun = u.num(rr.u);
          var iniRun = (uSecRun !== null && uSecRun > 0)
            ? Math.round(uSecRun * 1000)
            : (horaRun !== '00:00' ? u.ukParaUtc(rr.dt, horaRun) : Date.parse(rr.dt + 'T00:00:00Z'));
          if (!iniRun || !isFinite(iniRun)) return;
          var ehAusRun = pRun.pais === 'AUS';
          var gng = lerGoingGapi(rr.gng);
          if (ehAusRun && gng === null) gng = 0;
          var rt = u.num(rr.rt);
          var cAdj = u.num(rr.c);
          var calc = (cAdj !== null && cAdj > 0) ? arred2(cAdj) : (rt !== null && rt > 0 ? arred2(gng !== null ? rt + gng / 100 : rt) : null);
          var usouBruto = !ehAusRun && !(cAdj !== null && cAdj > 0) && rt !== null && rt > 0 && gng === null;
          var pos = inteiro(rr.pos);
          var emp = !!rr.emp;
          var sp = typeof rr.sp === 'string' && rr.sp.trim() ? rr.sp.trim() : '';
          var spD = u.num(rr.spD);
          if (spD === null && sp) {
            var spParsed = u.odds(sp);
            if (spParsed && spParsed.dec) spD = arred2(spParsed.dec);
          }
          var grBruto = typeof rr.gr === 'string' && rr.gr.trim() ? rr.gr.trim() : null;
          var ehTrial = !!(rr.tr || (grBruto ? /^T\d?$/i.test(grBruto) : false));
          var gr = pRun.pais === 'AUS' && grBruto && !ehTrial && G.motor.racehub && G.motor.racehub.normalizarGradeAus
            ? G.motor.racehub.normalizarGradeAus(grBruto, null)
            : grBruto;
          var raceIdRun = ehTrial ? null : (rr.rpRid && /^\d+$/.test(String(rr.rpRid)) ? String(rr.rpRid) : (rr.rid ? (raceIdPorGapiRid[String(rr.rid)] || ('gapi:' + String(rr.rid))) : null));
          var maxTpRun = pRun.pais === 'AUS' ? 8 : 6;

          var runObj = {
            chave: rr.dt + ' ' + horaRun + '|' + pRun.id,
            raceId: raceIdRun,
            data: rr.dt,
            hora: horaRun,
            inicio: iniRun,
            pistaId: pRun.id,
            pista: pRun.nome,
            dist: inteiro(rr.d),
            estado: calc !== null && calc > 0 ? 'correu' : 'semtempo',
            trap: inteiro(rr.t),
            split: u.num(rr.sec) > 0 ? arred2(u.num(rr.sec)) : null,
            curvas: typeof rr.cur === 'string' ? rr.cur : '',
            pos: pos >= 1 && pos <= maxTpRun ? pos : null,
            empate: emp,
            posTxt: posTxtDe(pos, emp),
            corpos: u.num(rr.cp) !== null && u.num(rr.cp) >= 0 ? arred2(u.num(rr.cp)) : null,
            byTxt: typeof rr.by === 'string' && rr.by ? rr.by : null,
            outro: typeof rr.out === 'string' && rr.out ? rr.out : null,
            tempoVenc: u.num(rr.tv) > 0 ? arred2(u.num(rr.tv)) : null,
            going: gng,
            peso: u.num(rr.wt) > 0 ? Math.round(u.num(rr.wt) * 10) / 10 : null,
            sp: sp,
            spDec: spD !== null && spD > ODD_MIN_VALIDA ? arred2(spD) : null,
            fav: !!rr.fav,
            grade: gr,
            calc: calc,
            obs: typeof rr.obs === 'string' ? rr.obs : '',
            trial: ehTrial,
            tipo: rr.tp === 'H' ? 'H' : 'F',
            fonte: 'dog'
          };
          if (usouBruto) runObj.calcBruto = true;
          if (inteiro(rr.ps) >= 1 && inteiro(rr.ps) <= maxTpRun) runObj.posSplit = inteiro(rr.ps);
          if (u.num(rr.bfB) > ODD_MIN_VALIDA) runObj.bfBack = arred2(u.num(rr.bfB));
          if (u.num(rr.bfL) > ODD_MIN_VALIDA) runObj.bfLay = arred2(u.num(rr.bfL));
          if (u.num(rr.kmh) > 0) runObj.velKmh = arred2(u.num(rr.kmh));

          runsTemporariosCao.push(runObj);
        });

        // Consolida pares oficiais da mesma data e pista quando um veio com hora real (GAPI) e outro com '00:00' (RP)
        var porDiaPista = Object.create(null);
        var consolidadosCao = [];
        runsTemporariosCao.forEach(function (ro) {
          if (ro.trial) { consolidadosCao.push(ro); return; }
          var kdp = ro.data + '|' + ro.pistaId;
          if (!porDiaPista[kdp]) porDiaPista[kdp] = [];
          porDiaPista[kdp].push(ro);
        });
        Object.keys(porDiaPista).forEach(function (kdp) {
          var arr = porDiaPista[kdp];
          if (arr.length === 1) { consolidadosCao.push(arr[0]); return; }
          var comHora = arr.filter(function (x) { return x.hora && x.hora !== '00:00'; });
          var semHora = arr.filter(function (x) { return !x.hora || x.hora === '00:00'; });
          if (comHora.length >= 1 && semHora.length >= 1) {
            semHora.forEach(function (sh) {
              var alvo = comHora.filter(function (ch) { return !sh.trap || !ch.trap || sh.trap === ch.trap; })[0] || comHora[0];
              if (!alvo.curvas && sh.curvas) alvo.curvas = sh.curvas;
              if (!alvo.obs && sh.obs) alvo.obs = sh.obs;
              if (sh.raceId && !/^gapi:/.test(String(sh.raceId)) && (!alvo.raceId || /^gapi:/.test(String(alvo.raceId)))) alvo.raceId = sh.raceId;
              if (!alvo.split && sh.split) alvo.split = sh.split;
              if (!alvo.byTxt && sh.byTxt) alvo.byTxt = sh.byTxt;
              if (alvo.corpos === null && sh.corpos !== null) alvo.corpos = sh.corpos;
              if (!alvo.outro && sh.outro) alvo.outro = sh.outro;
              if (!alvo.peso && sh.peso) alvo.peso = sh.peso;
              if (!alvo.sp && sh.sp) { alvo.sp = sh.sp; alvo.spDec = sh.spDec; alvo.fav = sh.fav; }
              if (!alvo.grade && sh.grade) alvo.grade = sh.grade;
              if (!alvo.calc && sh.calc) { alvo.calc = sh.calc; alvo.estado = sh.estado; delete alvo.calcBruto; }
            });
            comHora.forEach(function (ch) { consolidadosCao.push(ch); });
          } else {
            arr.forEach(function (x) { consolidadosCao.push(x); });
          }
        });
        consolidadosCao.forEach(function (ro) {
          lote.runs.push({ dogId: dogId, run: ro });
        });
      }

      return { pc: pc, carreira: carreira, trStats: trStats };
    }

    // 1. Corridas pré-live / hoje / ontem (com runners, carreira, clima, Betfair, H2H e stats)
    var corridasEmitidasIds = Object.create(null);
    var resRawPorRid = Object.create(null);
    resultadosRaw.forEach(function (res) {
      if (res && res.rid) resRawPorRid[String(res.rid)] = res;
    });

    function lerMarcaHpObs(obs) {
      if (typeof obs !== 'string' || !obs) return null;
      var m = /^\(\s*(?:R(\d+(?:\.\d+)?)|Scr)\s*\)/i.exec(obs.trim());
      if (!m) return null;
      return m[1] !== undefined ? Number(m[1]) : 0;
    }

    corridasRaw.forEach(function (rc) {
      if (!rc || !rc.rid || !rc.pista || !rc.dt || !rc.h) return;
      var pInfo = garantirPista(rc.pista, rc.reg, rc.trId);
      if (!pInfo) return;
      var ehAusCor = pInfo.pais === 'AUS';
      var maxTrapCor = ehAusCor ? 8 : 6;
      var hora = String(rc.h).slice(0, 5);
      var num = inteiro(rc.num);
      var dist = inteiro(rc.d);
      var raceId = resolverRaceId(rc.rid, chaveNome(pInfo.nome), rc.dt, hora, num, rc.rpId, pInfo.pais);
      var corridaBanco = corridasBanco[raceId] || null;
      var resExist = resBanco[raceId] || null;

      var porTrapCard = Object.create(null);
      if (corridaBanco && Array.isArray(corridaBanco.corredores)) {
        corridaBanco.corredores.forEach(function (cr) { if (cr && cr.trap) porTrapCard[cr.trap] = cr; });
      }
      if (resExist && Array.isArray(resExist.ordem)) {
        resExist.ordem.forEach(function (li) { if (li && li.trap && !porTrapCard[li.trap]) porTrapCard[li.trap] = li; });
      }

      var inicio = ehAusCor ? (rc.utc ? Date.parse(rc.utc) : null) : u.ukParaUtc(rc.dt, hora);
      if (!inicio && rc.utc) inicio = Date.parse(rc.utc);
      if (!inicio || !isFinite(inicio)) return;

      var mkt = rc.mkt && typeof rc.mkt === 'object' ? rc.mkt : null;
      var mktRunners = mkt && mkt.r && typeof mkt.r === 'object' ? mkt.r : {};
      var mercadoBfOut = null;
      var temBfValido = false;
      var runnersBfOut = {};

      var porTrap = Object.create(null);
      var statsPorCao = Object.create(null);
      var temForm = false;
      var temStatsCao = false;
      var runnersArr = Array.isArray(rc.runners) ? rc.runners : [];

      var ativosHp = runnersArr.filter(function (ru) {
        var t0 = ru ? inteiro(ru.t) : null;
        return ru && !ru.nr && t0 >= 1 && t0 <= maxTrapCor;
      });
      // Na GreyhoundAPI, corridas HP já encerradas vêm com placeholder uniforme [1,1,1,1,1,1] em handicap_metres
      var todosHpUm = ativosHp.length >= 3 && ativosHp.every(function (ru) { return u.num(ru.hpM) === 1; });
      var temHpPositivoReal = !todosHpUm && ativosHp.some(function (ru) {
        var m = u.num(ru.hpM);
        return m !== null && m > 0;
      });
      var ehHpCor = !ehAusCor && !!(rc.hp || /^HP\b/i.test(String(rc.gr || '').trim()) || temHpPositivoReal || (corridaBanco && corridaBanco.handicap));
      var hpRecuperadoPorTrap = Object.create(null);
      if (ehHpCor && !temHpPositivoReal) {
        var resCorHp = resRawPorRid[String(rc.rid)] || null;
        if (resCorHp && Array.isArray(resCorHp.pos) && resCorHp.pos.length) {
          var gngValHp = lerGoingGapi(resCorHp.gng !== undefined && resCorHp.gng !== null ? resCorHp.gng : rc.gng);
          var gngSegHp = gngValHp !== null ? gngValHp / 100 : 0;
          var tempRec = Object.create(null);
          var achouRecPositivo = false;
          resCorHp.pos.forEach(function (pr) {
            var tpR = inteiro(pr && pr.t);
            var cVal = u.num(pr && pr.c), rtVal = u.num(pr && pr.rt);
            if (tpR && cVal > 0 && rtVal > 0) {
              var mCalc = Math.round((cVal - rtVal - gngSegHp) / 0.08) || 0;
              if (mCalc >= 0 && mCalc <= 60) {
                tempRec[tpR] = mCalc;
                if (mCalc > 0) achouRecPositivo = true;
              }
            }
          });
          if (achouRecPositivo) hpRecuperadoPorTrap = tempRec;
        }
      }

      runnersArr.forEach(function (ru) {
        if (!ru || !ru.n) return;
        var trap = inteiro(ru.t);
        if (!trap || trap < 1 || trap > maxTrapCor) return;
        var dogId = resolverDogId(ru.did, ru.n, porTrapCard, trap, ru.rpDid, pInfo.pais);
        var extra = emitirCaoERuns(dogId, ru.did, ru, pInfo.nome);
        var pc = extra.pc;

        var parBf = TEM.call(mktRunners, String(trap)) ? mktRunners[String(trap)] : null;
        var bfBack = Array.isArray(parBf) && u.num(parBf[0]) > ODD_MIN_VALIDA ? arred2(u.num(parBf[0])) : null;
        var bfLay = Array.isArray(parBf) && u.num(parBf[1]) > ODD_MIN_VALIDA ? arred2(u.num(parBf[1])) : null;
        if (bfBack !== null || bfLay !== null) {
          temBfValido = true;
          runnersBfOut[trap] = { back: bfBack, lay: bfLay };
        }

        var spTxt = typeof ru.sp === 'string' && ru.sp.trim() ? ru.sp.trim() : null;
        var spDec = u.num(ru.spD);
        if (spDec === null && spTxt) {
          var parsed = u.odds(spTxt);
          if (parsed && parsed.dec) spDec = arred2(parsed.dec);
        }
        var spFonte = spDec !== null && spDec > ODD_MIN_VALIDA ? 'sp' : null;
        if (spDec === null && bfBack !== null) {
          spDec = bfBack;
          spTxt = bfBack.toFixed(2);
          spFonte = 'betfair';
        }

        var handicapMRunner = null;
        if (ehHpCor) {
          if (temHpPositivoReal) {
            var mRu = u.num(ru.hpM);
            handicapMRunner = (mRu !== null && mRu >= 0) ? mRu : null;
          } else if (TEM.call(hpRecuperadoPorTrap, trap)) {
            handicapMRunner = hpRecuperadoPorTrap[trap];
          } else if (pc && Array.isArray(pc.runs)) {
            for (var hi = 0; hi < pc.runs.length; hi++) {
              var rHp = pc.runs[hi];
              if (rHp && rHp.dt === rc.dt && (!rHp.t || inteiro(rHp.t) === trap)) {
                var mObs = lerMarcaHpObs(rHp.obs);
                if (mObs !== null) { handicapMRunner = mObs; break; }
              }
            }
          }
          if (handicapMRunner === null && porTrapCard[trap] && typeof porTrapCard[trap].handicapM === 'number' && isFinite(porTrapCard[trap].handicapM)) {
            handicapMRunner = porTrapCard[trap].handicapM;
          }
        }

        var crObj = {
          trap: trap,
          dogId: dogId,
          nome: String(ru.n).trim(),
          vago: false,
          reserva: false,
          naoCorre: !!ru.nr,
          spPrev: spTxt || (typeof ru.spRp === 'string' && ru.spRp ? ru.spRp : null),
          spPrevDec: spDec !== null && spDec > ODD_MIN_VALIDA ? spDec : (u.num(ru.spRpD) > ODD_MIN_VALIDA ? arred2(u.num(ru.spRpD)) : null),
          comentario: typeof ru.com === 'string' && ru.com ? ru.com : null,
          semente: (ru.sem === 'W' || ru.sem === 'M') ? ru.sem : null,
          topSpeed: u.num(ru.ts) > 0 ? Math.round(u.num(ru.ts)) : null,
          treinador: ru.tr ? String(ru.tr).trim() : null,
          handicapM: handicapMRunner
        };
        if (spFonte) crObj.spFonte = spFonte;
        if (bfBack !== null) crObj.bfBack = bfBack;
        if (bfLay !== null) crObj.bfLay = bfLay;
        if (u.num(ru.wt) > 0) crObj.pesoAtual = Math.round(u.num(ru.wt) * 10) / 10;
        if (u.num(ru.dwt) !== null && isFinite(u.num(ru.dwt))) crObj.pesoDelta = Math.round(u.num(ru.dwt) * 10) / 10;
        var dDesc = inteiro(ru.dUlt);
        if (dDesc === null && extra.carreira && extra.carreira.diasDescanso !== null) dDesc = extra.carreira.diasDescanso;
        if (dDesc !== null && dDesc >= 0) crObj.diasDescanso = dDesc;
        if (extra.trStats) crObj.treinadorStats = extra.trStats;

        // Computa BRT e stats individuais a partir da carreira do cão (estritamente anterior à corrida)
        if (pc && Array.isArray(pc.runs) && pc.runs.length > 0) {
          temForm = true;
          var vP = 0, cP = 0, vT = 0, cT = 0, vTG = 0, cTG = 0;
          var brt = null, brtGr = null, brtDt = null;
          var knPista = chaveNome(pInfo.nome);
          var corteSec = inicio > 0 ? Math.round(inicio / 1000) : 0;
          pc.runs.forEach(function (rr) {
            if (!rr || !rr.dt) return;
            var uR = u.num(rr.u);
            if (uR !== null && uR > 0 && corteSec > 0) {
              if (uR >= corteSec) return;
            } else {
              if (rr.dt > rc.dt) return;
              if (rr.dt === rc.dt && rr.h && rr.h >= hora) return;
            }
            var pRunSt = resolverPistaGapi(rr.p, rr.reg, pistaPorChaveBanco);
            var mesmaPista = pRunSt ? pRunSt.id === pInfo.id : (chaveNome(rr.p) === knPista);
            var posR = inteiro(rr.pos);
            if (!posR) return;
            if (mesmaPista) {
              cP++;
              if (posR === 1) vP++;
              if (dist && Math.abs((inteiro(rr.d) || 0) - dist) <= 5) {
                var ehRunHpBrt = /^HP\b/i.test(String(rr.gr || '').trim());
                var tR = u.num(rr.c) > 0 ? u.num(rr.c) : (ehRunHpBrt ? null : u.num(rr.rt));
                if (tR !== null && tR > 0 && (brt === null || tR < brt)) {
                  brt = arred2(tR);
                  brtGr = rr.gr || null;
                  brtDt = rr.dt;
                }
              }
            }
            if (inteiro(rr.t) === trap) {
              cT++;
              if (posR === 1) vT++;
              if (rc.gr && rr.gr && String(rr.gr).toUpperCase() === String(rc.gr).toUpperCase()) {
                cTG++;
                if (posR === 1) vTG++;
              }
            }
          });
          if (brt !== null) {
            crObj.brt = brt;
            crObj.brtGrade = brtGr;
            crObj.brtData = brtDt;
          }
          var gradeStat = null;
          if (extra.carreira && Array.isArray(extra.carreira.porGrade) && rc.gr) {
            var grAlvo = String(rc.gr).toUpperCase();
            for (var gi = 0; gi < extra.carreira.porGrade.length; gi++) {
              if (String(extra.carreira.porGrade[gi].grade).toUpperCase() === grAlvo) {
                gradeStat = { v: extra.carreira.porGrade[gi].vitorias, c: extra.carreira.porGrade[gi].corridas };
                break;
              }
            }
          }
          if (cP > 0 || cT > 0 || gradeStat) {
            statsPorCao[trap] = {
              dogId: dogId,
              pista: cP > 0 ? { v: vP, c: cP } : null,
              trap: cT > 0 ? { v: vT, c: cT } : null,
              grade: gradeStat,
              trapGrade: cTG > 0 ? { v: vTG, c: cTG } : null
            };
            temStatsCao = true;
          }
        }

        porTrap[trap] = crObj;
      });

      if (temBfValido) {
        var volBf = mkt && u.num(mkt.vol) > 0 ? Math.round(u.num(mkt.vol)) : null;
        mercadoBfOut = {
          marketId: mkt && mkt.id ? String(mkt.id) : null,
          atualizadoEm: (mkt && mkt.ts) ? mkt.ts : ts,
          volume: volBf,
          runners: runnersBfOut
        };
      }

      var corredores = [];
      if (runnersArr.length > 0) {
        for (var tp = 1; tp <= maxTrapCor; tp++) {
          corredores.push(porTrap[tp] || { trap: tp, dogId: null, nome: null, vago: true, reserva: false, naoCorre: false, handicapM: null });
        }
      }

      var trapsRecentes = trapsRecentesParaDist(trapsPorDistPorPistaId[pInfo.id], dist, ehAusCor);
      var temStats = temStatsCao || !!trapsRecentes;
      var clima = normalizarClima(rc.w);

      // Confrontos diretos reais (H2H) pré-calculados no sync
      var h2hLista = null;
      if (Array.isArray(rc.h2h) && rc.h2h.length > 0) {
        h2hLista = rc.h2h.map(function (item) {
          if (!item || !item.a || !item.b || !Array.isArray(item.j) || !item.j.length) return null;
          return {
            a: inteiro(item.a),
            b: inteiro(item.b),
            vA: inteiro(item.vA) || 0,
            vB: inteiro(item.vB) || 0,
            empates: inteiro(item.e) || 0,
            jogos: item.j.map(function (jg) {
              return {
                data: jg.dt || null,
                pista: jg.p || null,
                dist: inteiro(jg.d),
                grade: jg.gr || null,
                posA: inteiro(jg.pA),
                posB: inteiro(jg.pB),
                calcA: u.num(jg.tA) > 0 ? arred2(u.num(jg.tA)) : null,
                calcB: u.num(jg.tB) > 0 ? arred2(u.num(jg.tB)) : null
              };
            })
          };
        }).filter(Boolean);
        if (!h2hLista.length) h2hLista = null;
      }

      var postPick = Array.isArray(rc.pp) ? rc.pp.map(inteiro).filter(function (x) { return x >= 1 && x <= maxTrapCor; }) : [];
      var statusTxt = rc.st === 'complete' ? 'Result' : rc.st === 'results_pending' ? 'Off' : 'Open';
      var corridaOut = {
        id: raceId,
        pistaId: pInfo.id,
        pista: pInfo.nome,
        pais: pInfo.pais,
        data: rc.dt,
        hora: hora,
        inicio: inicio,
        numero: num,
        titulo: null,
        grade: ehAusCor && G.motor.racehub && G.motor.racehub.normalizarGradeAus
          ? G.motor.racehub.normalizarGradeAus(rc.gr, null)
          : (rc.gr ? String(rc.gr).trim() : null),
        distancia: dist,
        tipo: rc.tp === 'H' ? 'H' : 'F',
        tipoDesc: rc.tp === 'H' ? 'Hurdles' : 'Flat',
        handicap: ehHpCor,
        premio: parsearPremio(rc.pr),
        postPick: postPick,
        nap: !!(postPick.length && rc.nap),
        statusTxt: statusTxt,
        corredores: corredores,
        stats: temStats ? { porCao: statsPorCao, trapsRecentes: trapsRecentes || {} } : null,
        fontes: {
          lista: ts,
          card: runnersArr.length > 0 ? ts : 0,
          form: temForm ? ts : 0,
          stats: temStats ? ts : 0
        }
      };
      if (clima) corridaOut.clima = clima;
      if (mercadoBfOut) corridaOut.mercadoBf = mercadoBfOut;
      if (h2hLista) corridaOut.h2h = h2hLista;

      corridasEmitidasIds[raceId] = corridaOut;
      lote.corridas.push(corridaOut);
    });

    // 2. Resultados oficiais (hoje + últimos 3 dias UK & Irlanda)
    resultadosRaw.forEach(function (res) {
      if (!res || !res.rid || !res.pista || !res.dt || !res.h || !Array.isArray(res.pos) || !res.pos.length) return;
      var pInfo = garantirPista(res.pista, res.reg, res.trId);
      if (!pInfo) return;
      var ehAusRes = pInfo.pais === 'AUS';
      var maxTrapRes = ehAusRes ? 8 : 6;
      var hora = String(res.h).slice(0, 5);
      var num = inteiro(res.num);
      var dist = inteiro(res.d);
      var grade = ehAusRes && G.motor.racehub && G.motor.racehub.normalizarGradeAus
        ? G.motor.racehub.normalizarGradeAus(res.gr, null)
        : (res.gr ? String(res.gr).trim() : null);
      if (grade && /^T\d?$/i.test(grade)) return; // ignora trials na aba de resultados oficiais

      var raceId = resolverRaceId(res.rid, chaveNome(pInfo.nome), res.dt, hora, num, res.rpId, pInfo.pais);
      var corridaEmit = corridasEmitidasIds[raceId] || corridasBanco[raceId] || null;
      var porTrapCard = Object.create(null);
      if (corridaEmit && Array.isArray(corridaEmit.corredores)) {
        corridaEmit.corredores.forEach(function (cr) { if (cr && cr.trap) porTrapCard[cr.trap] = cr; });
      }

      var inicio = ehAusRes ? (res.utc ? Date.parse(res.utc) : null) : u.ukParaUtc(res.dt, hora);
      if (!inicio && res.utc) inicio = Date.parse(res.utc);
      if (!inicio || !isFinite(inicio)) return;

      var gng = lerGoingGapi(res.gng);
      if (ehAusRes && gng === null) gng = 0;
      var premio = parsearPremio(res.pr);
      var tipo = res.tp === 'H' ? 'H' : 'F';
      var ehHpRes = !ehAusRes && !!(res.hp || /^HP\b/i.test(String(grade || '').trim()));
      var hpRecRes = Object.create(null);
      if (ehHpRes) {
        var gngSegRes = gng !== null ? gng / 100 : 0;
        var temPosRes = false;
        res.pos.forEach(function (pr) {
          var tpR2 = inteiro(pr && pr.t);
          var cV2 = u.num(pr && pr.c), rtV2 = u.num(pr && pr.rt);
          if (tpR2 && cV2 > 0 && rtV2 > 0) {
            var mC2 = Math.round((cV2 - rtV2 - gngSegRes) / 0.08) || 0;
            if (mC2 >= 0 && mC2 <= 60) {
              hpRecRes[tpR2] = mC2;
              if (mC2 > 0) temPosRes = true;
            }
          }
        });
        if (!temPosRes) hpRecRes = Object.create(null);
      }

      var tempoVenc = null, nomeVenc = null, nomeSeg = null;
      var contPos = Object.create(null);
      res.pos.forEach(function (p) {
        var posN = inteiro(p && p.p);
        if (posN >= 1 && posN <= maxTrapRes) {
          contPos[posN] = (contPos[posN] || 0) + 1;
          if (posN === 1) {
            if (!nomeVenc && p.n) nomeVenc = String(p.n).trim();
            var rt1 = u.num(p.rt) > 0 ? u.num(p.rt) : u.num(p.c);
            if (rt1 !== null && rt1 > 0 && (tempoVenc === null || rt1 < tempoVenc)) tempoVenc = arred2(rt1);
          } else if (posN === 2 && !nomeSeg && p.n) {
            nomeSeg = String(p.n).trim();
          }
        }
      });

      var ordem = [];
      var porTrapRes = Object.create(null);
      res.pos.forEach(function (p) {
        if (!p || !p.n) return;
        var trap = inteiro(p.t);
        if (!trap || trap < 1 || trap > maxTrapRes) return;
        var dogId = resolverDogId(p.did, p.n, porTrapCard, trap, p.rpDid, pInfo.pais);
        emitirCaoERuns(dogId, p.did, { n: p.n, tr: p.tr }, pInfo.nome);

        var posN = inteiro(p.p);
        var emp = !!(posN && contPos[posN] > 1);
        var sp = typeof p.sp === 'string' && p.sp.trim() ? p.sp.trim() : null;
        var spDec = u.num(p.spD);
        if (spDec === null && sp) {
          var spL = u.odds(sp);
          if (spL && spL.dec) spDec = arred2(spL.dec);
        }
        var cAdj = u.num(p.c);
        var rt = u.num(p.rt);
        var calc = cAdj > 0 ? arred2(cAdj) : (rt > 0 ? arred2(gng !== null ? rt + gng / 100 : rt) : null);
        var usouBruto = !(cAdj > 0) && rt > 0 && gng === null;
        var obsTxt = typeof p.obs === 'string' && p.obs ? p.obs : null;

        var linha = {
          pos: posN >= 1 && posN <= maxTrapRes ? posN : null,
          trap: trap,
          dogId: dogId,
          nome: String(p.n).trim(),
          sp: sp,
          spDec: spDec !== null && spDec > ODD_MIN_VALIDA ? arred2(spDec) : null,
          fav: !!p.fav,
          calc: calc,
          corposTxt: typeof p.by === 'string' && p.by ? p.by : null,
          obs: obsTxt,
          obsAbrev: obsTxt,
          treinador: p.tr ? String(p.tr).trim() : null
        };
        if (usouBruto) linha.calcBruto = true;
        if (u.num(p.sec) > 0) linha.split = arred2(u.num(p.sec));
        if (u.num(p.bfB) > ODD_MIN_VALIDA) linha.bfBack = arred2(u.num(p.bfB));
        ordem.push(linha);

        porTrapRes[trap] = {
          trap: trap,
          dogId: dogId,
          nome: String(p.n).trim(),
          vago: false,
          reserva: false,
          naoCorre: false,
          spPrev: sp,
          spPrevDec: linha.spDec,
          treinador: linha.treinador,
          handicapM: TEM.call(hpRecRes, trap) ? hpRecRes[trap] : null
        };

        // Também alimenta o histórico de runs (fonte 'resultado', precedência menor que 'dog'/'form')
        var runRes = {
          chave: res.dt + ' ' + hora + '|' + pInfo.id,
          raceId: raceId,
          data: res.dt,
          hora: hora,
          inicio: inicio,
          pistaId: pInfo.id,
          pista: pInfo.nome,
          dist: dist,
          estado: calc !== null && calc > 0 ? 'correu' : 'semtempo',
          trap: trap,
          split: u.num(p.sec) > 0 ? arred2(u.num(p.sec)) : null,
          curvas: typeof p.cur === 'string' ? p.cur : '',
          pos: posN >= 1 && posN <= maxTrapRes ? posN : null,
          empate: emp,
          posTxt: posTxtDe(posN, emp),
          corpos: u.num(p.cp) !== null && u.num(p.cp) >= 0 ? arred2(u.num(p.cp)) : null,
          byTxt: linha.corposTxt,
          outro: posN === 1 ? nomeSeg : nomeVenc,
          tempoVenc: tempoVenc,
          going: gng,
          peso: u.num(p.wt) > 0 ? Math.round(u.num(p.wt) * 10) / 10 : null,
          sp: sp || '',
          spDec: linha.spDec,
          fav: !!p.fav,
          grade: grade,
          calc: calc,
          obs: obsTxt || '',
          trial: false,
          tipo: tipo,
          fonte: 'resultado'
        };
        if (usouBruto) runRes.calcBruto = true;
        if (u.num(p.bfB) > ODD_MIN_VALIDA) runRes.bfBack = arred2(u.num(p.bfB));
        if (u.num(p.bfL) > ODD_MIN_VALIDA) runRes.bfLay = arred2(u.num(p.bfL));
        if (u.num(p.kmh) > 0) runRes.velKmh = arred2(u.num(p.kmh));
        lote.runs.push({ dogId: dogId, run: runRes });
      });

      var naoCorreram = [];
      (Array.isArray(res.nr) ? res.nr : []).forEach(function (nr) {
        if (!nr) return;
        var trap = inteiro(nr.t);
        var nome = nr.n ? String(nr.n).trim() : null;
        if (!trap && !nome) return;
        var dogId = nome ? resolverDogId(nr.did, nome, porTrapCard, trap) : null;
        naoCorreram.push({ trap: trap, dogId: dogId, nome: nome });
      });

      if (!ordem.length) return;

      lote.resultados.push({
        id: raceId,
        pistaId: pInfo.id,
        pista: pInfo.nome,
        pais: pInfo.pais,
        data: res.dt,
        hora: hora,
        inicio: inicio,
        numero: num,
        grade: grade,
        distancia: dist,
        going: gng,
        premio: premio,
        titulo: null,
        tempoVenc: tempoVenc,
        completo: true,
        ordem: ordem,
        naoCorreram: naoCorreram,
        forecast: lerCombinada(res.fc, maxTrapRes),
        tricast: lerCombinada(res.tc, maxTrapRes)
      });

      // Se esta corrida encerrada não veio em `corridas` nem existia no banco, cria registro básico (sem forjar fontes.form)
      if (!corridaEmit) {
        var corredoresRes = [];
        for (var t2 = 1; t2 <= maxTrapRes; t2++) {
          corredoresRes.push(porTrapRes[t2] || { trap: t2, dogId: null, nome: null, vago: true, reserva: false, naoCorre: false, handicapM: null });
        }
        var trapsRec = trapsRecentesParaDist(trapsPorDistPorPistaId[pInfo.id], dist, ehAusRes);
        var climaRes = normalizarClima(res.w);
        var corBasica = {
          id: raceId,
          pistaId: pInfo.id,
          pista: pInfo.nome,
          pais: pInfo.pais,
          data: res.dt,
          hora: hora,
          inicio: inicio,
          numero: num,
          titulo: null,
          grade: grade,
          distancia: dist,
          tipo: tipo,
          tipoDesc: tipo === 'H' ? 'Hurdles' : 'Flat',
          handicap: ehHpRes,
          premio: premio,
          postPick: [],
          nap: false,
          statusTxt: 'Result',
          corredores: corredoresRes,
          stats: trapsRec ? { porCao: {}, trapsRecentes: trapsRec } : null,
          fontes: { lista: ts, card: ts, form: 0, stats: trapsRec ? ts : 0 }
        };
        if (climaRes) corBasica.clima = climaRes;
        lote.corridas.push(corBasica);
      }
    });

    lote.vazio = !(lote.corridas.length || lote.resultados.length || lote.runs.length);
    return lote;
  }

  G.motor.greyhoundapi = {
    lerGoingGapi: lerGoingGapi,
    parsearPremio: parsearPremio,
    lerCombinada: lerCombinada,
    lerCioGapi: lerCioGapi,
    resolverPistaGapi: resolverPistaGapi,
    converterPacote: converterPacote
  };
})(typeof window !== 'undefined' ? (window.G = window.G || {}) : (globalThis.G = globalThis.G || {}));
