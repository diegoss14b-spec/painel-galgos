#!/usr/bin/env node
/* Sincronizador incremental UK & Irlanda via GreyhoundAPI (plano Live).
   Lê a chave exclusivamente de process.env.GREYHOUNDAPI_KEY (nunca gravada nem logada).
   Gera/atualiza dados/uk-recente.json com:
     - Cards de hoje + próximos (GB e IE) com clima, pesos, handicap e corredores
     - Mercado ao vivo da Betfair Exchange (back / lay) para corridas abertas
     - Perfis completos dos galgos (nascimento, cio, linhagem, dono, carreira por grade)
     - Histórico completo de carreira (até 25 corridas por galgo com going, tempo ajustado,
       seccional, ranking de split na 1ª curva, peso, SP, Betfair, velocidade km/h e margem)
     - Confrontos diretos reais (Head-to-Head) pré-calculados entre rivais da mesma corrida
     - Estatísticas históricas oficiais de traps por pista e distância
     - Desempenho dos treinadores nos últimos 12 meses (geral e por pista)
     - Resultados oficiais completos de hoje e dos últimos 3 dias (GB e IE, com forecast/tricast)

   Uso:
     GREYHOUNDAPI_KEY=... node ferramentas/sincronizar-uk.js [--saida caminho] [--limite-caes N]
*/
'use strict';

const fs = require('fs');
const path = require('path');

const RAIZ = path.resolve(__dirname, '..');
const SAIDA_PADRAO = path.join(RAIZ, 'dados', 'uk-recente.json');
const BASE = 'https://api.greyhoundapi.com/v1';

// Respeita com folga o limite do plano Live (120 req/min), evitando rajadas 429
const MAX_REQ_POR_MIN = 88;
const JANELA_MS = 61000;
const ESPACAMENTO_MIN_MS = 250;
const CONCORRENCIA = 4;
const TIMEOUT_MS = 22000;
const MAX_RUNS_POR_CAO = 25;
const ORCAMENTO_GAPI_MS = 18 * 60000;
const ORCAMENTO_TOTAL_MS = 30 * 60000;
const TTL_PISTA_MS = 24 * 3600000;
const TTL_TREINADOR_MS = 24 * 3600000;
const TTL_PERFIL_MS = 6 * 3600000;
const TTL_RUNS_MS = 48 * 3600000;

function dormir(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function arred2(n) {
  return Math.round(n * 100) / 100;
}

function numVal(v) {
  if (typeof v === 'number') return isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v.trim());
    return isFinite(n) ? n : null;
  }
  return null;
}

function dataIsoLondres(tsMs) {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
  const p = {};
  fmt.formatToParts(new Date(tsMs)).forEach((x) => { p[x.type] = x.value; });
  return {
    data: `${p.year}-${p.month}-${p.day}`,
    hora: Number(p.hour === '24' ? 0 : p.hour)
  };
}

function somarDiasIso(iso, deltaDias) {
  const ms = Date.parse(iso + 'T12:00:00Z') + deltaDias * 86400000;
  return new Date(ms).toISOString().slice(0, 10);
}

/** Formata distância em corpos (arredondado para ¼ de corpo, 0,08 s = 1 corpo). */
function formatarCorpos(diffSeg) {
  if (typeof diffSeg !== 'number' || !isFinite(diffSeg) || diffSeg < 0) return { by: null, cp: null };
  if (diffSeg <= 0.015) return { by: 'shd', cp: 0.125 };
  if (diffSeg <= 0.025) return { by: 'hd', cp: 0.25 };
  if (diffSeg <= 0.038) return { by: 'nk', cp: 0.375 };
  const q = Math.round((diffSeg / 0.08) * 4) / 4;
  if (q <= 0) return { by: 'shd', cp: 0.125 };
  const inteiro = Math.floor(q);
  const resto = q - inteiro;
  const frac = resto === 0.25 ? '¼' : resto === 0.5 ? '½' : resto === 0.75 ? '¾' : '';
  return { by: (inteiro ? String(inteiro) : '') + frac, cp: q };
}

/** Limitador de janela deslizante (garante <= MAX_REQ_POR_MIN requisições por 61 s). */
function criarCliente(apiKey, fnFetch) {
  const fetchImpl = fnFetch || globalThis.fetch;
  const timestamps = [];
  let ultimoDisparo = 0;
  let totalChamadas = 0;
  let totalErros = 0;

  async function aguardarVaga() {
    while (true) {
      const agora = Date.now();
      while (timestamps.length && (agora - timestamps[0]) >= JANELA_MS) {
        timestamps.shift();
      }
      const esperaEspaco = ultimoDisparo ? (ESPACAMENTO_MIN_MS - (agora - ultimoDisparo)) : 0;
      if (timestamps.length < MAX_REQ_POR_MIN && esperaEspaco <= 0) {
        timestamps.push(agora);
        ultimoDisparo = agora;
        return;
      }
      const esperaJanela = timestamps.length >= MAX_REQ_POR_MIN ? (JANELA_MS - (agora - timestamps[0]) + 100) : 0;
      await dormir(Math.max(120, esperaEspaco, esperaJanela));
    }
  }

  async function get(caminho, tentativas = 6) {
    const url = caminho.startsWith('http') ? caminho : BASE + caminho;
    let ultimoErro = null;
    for (let t = 1; t <= tentativas; t++) {
      await aguardarVaga();
      totalChamadas++;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
      try {
        const resp = await fetchImpl(url, {
          headers: {
            'X-API-Key': apiKey,
            'Accept': 'application/json',
            'User-Agent': 'PainelGalgos-Sync/2.0'
          },
          signal: ctrl.signal
        });
        clearTimeout(timer);
        if (resp.status === 429) {
          const ra = Number(resp.headers && resp.headers.get ? resp.headers.get('retry-after') : 0);
          const pausa = (isFinite(ra) && ra > 0 ? ra * 1000 : Math.max(15000, 8000 * t)) + 500;
          await dormir(Math.min(pausa, 65000));
          ultimoErro = new Error('HTTP 429 (rate limit)');
          continue;
        }
        if (resp.status === 404) return null;
        if (resp.status === 401 || resp.status === 403) {
          const err = new Error(`HTTP ${resp.status} em ${caminho}`);
          err.fatal = resp.status === 401;
          throw err;
        }
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        return await resp.json();
      } catch (e) {
        clearTimeout(timer);
        if (e && e.fatal) throw e;
        ultimoErro = e;
        if (t < tentativas) await dormir(700 * t);
      }
    }
    totalErros++;
    throw ultimoErro || new Error(`Falha ao buscar ${caminho}`);
  }

  async function paginar(caminhoBase, maxPaginas = 12) {
    const sep = caminhoBase.includes('?') ? '&' : '?';
    const itens = [];
    const vistos = new Set();
    for (let page = 1; page <= maxPaginas; page++) {
      const json = await get(`${caminhoBase}${sep}limit=50&page=${page}`);
      if (!json || !Array.isArray(json.data) || json.data.length === 0) break;
      for (const it of json.data) {
        const rid = it && it.race_id ? String(it.race_id) : null;
        if (rid && vistos.has(rid)) continue;
        if (rid) vistos.add(rid);
        itens.push(it);
      }
      if (!json.meta || !json.meta.next_page) break;
    }
    return itens;
  }

  return {
    get,
    paginar,
    stats: () => ({ chamadas: totalChamadas, erros: totalErros })
  };
}

async function executarPool(tarefas, concorrencia) {
  let idx = 0;
  async function worker() {
    while (idx < tarefas.length) {
      const i = idx++;
      await tarefas[i]();
    }
  }
  const n = Math.max(1, Math.min(concorrencia, tarefas.length || 1));
  await Promise.all(Array.from({ length: n }, () => worker()));
}

function enxugarClima(w) {
  if (!w || typeof w !== 'object') return null;
  const br = w.before_race && typeof w.before_race === 'object' ? w.before_race : {};
  const obj = {
    t: numVal(w.temp_c),
    hum: numVal(w.humidity_pct),
    v: numVal(w.wind_kph),
    raj: numVal(w.gust_kph),
    dir: typeof w.wind_from === 'string' && w.wind_from ? w.wind_from : null,
    p: numVal(w.precip_mm),
    cond: typeof w.conditions === 'string' && w.conditions ? w.conditions : null,
    r6: numVal(br.rain_6h_mm),
    r24: numVal(br.rain_24h_mm)
  };
  if (obj.t === null && !obj.cond && obj.v === null && obj.r24 === null) return null;
  return obj;
}

function extrairDataHoraLocal(rc) {
  const loc = rc && rc.scheduled_start && typeof rc.scheduled_start.local === 'string'
    ? rc.scheduled_start.local
    : null;
  if (loc && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(loc)) {
    return { dt: loc.slice(0, 10), h: loc.slice(11, 16) };
  }
  const utc = rc && rc.scheduled_start && typeof rc.scheduled_start.utc === 'string'
    ? rc.scheduled_start.utc
    : null;
  if (utc) {
    const ms = Date.parse(utc);
    if (isFinite(ms)) {
      const d = dataIsoLondres(ms);
      const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', hour12: false });
      return { dt: d.data, h: fmt.format(new Date(ms)).replace(/^24:/, '00:') };
    }
  }
  return { dt: null, h: null };
}

function enxugarRunnerCard(ru) {
  if (!ru || !ru.dog_name || !ru.trap) return null;
  const wtObj = ru.weight && typeof ru.weight === 'object' ? ru.weight : {};
  const lastR = wtObj.last_race && typeof wtObj.last_race === 'object' ? wtObj.last_race : {};
  const wtKg = numVal(ru.weight_kg) !== null ? numVal(ru.weight_kg) : numVal(lastR.kg);
  const spObj = ru.sp && typeof ru.sp === 'object' ? ru.sp : null;
  const st = String(ru.runner_status || '').toLowerCase();
  const nr = (st === 'non_runner' || st === 'scratched' || st === 'withdrawn') ? 1 : 0;

  const out = {
    t: Number(ru.trap),
    did: ru.dog_id || null,
    n: String(ru.dog_name).trim(),
    sex: ru.sex || null,
    cor: ru.colour || null,
    nasc: typeof ru.born === 'string' && /^\d{4}-\d{2}-\d{2}/.test(ru.born) ? ru.born.slice(0, 10) : null,
    pai: ru.sire || null,
    mae: ru.dam || null,
    tr: ru.trainer && ru.trainer.name ? String(ru.trainer.name).trim() : null,
    trId: ru.trainer && ru.trainer.trainer_id ? ru.trainer.trainer_id : null,
    dono: ru.owner && ru.owner.name ? String(ru.owner.name).trim() : null,
    wt: wtKg !== null && wtKg > 0 ? Math.round(wtKg * 10) / 10 : null,
    dwt: numVal(wtObj.change_kg) !== null ? Math.round(numVal(wtObj.change_kg) * 10) / 10 : null,
    dUlt: numVal(lastR.days_before) !== null ? Math.round(numVal(lastR.days_before)) : null,
    hpM: numVal(ru.handicap_metres) > 0 ? numVal(ru.handicap_metres) : 0,
    sp: spObj && spObj.fraction ? String(spObj.fraction).trim() : null,
    spD: spObj && numVal(spObj.decimal) > 1.05 ? arred2(numVal(spObj.decimal)) : null,
    nr: nr
  };
  return out;
}

/** Analisa uma corrida completa (com `result.positions`) para extrair estatísticas de campo:
    tempo do vencedor, 1º/2º nomes, empates, menor SP (favorito) e ranking seccional na 1ª curva. */
function analisarPosicoesCorrida(positions) {
  const lista = Array.isArray(positions) ? positions : [];
  let tempoVenc = null, nomeVenc = null, nomeSeg = null, tempoSeg = null;
  let menorSp = Infinity;
  const contPos = Object.create(null);
  const comSplit = [];

  for (const p of lista) {
    if (!p) continue;
    const pos = numVal(p.position);
    const rt = numVal(p.run_time_s) > 0 ? numVal(p.run_time_s) : numVal(p.adjusted_time_s);
    if (pos !== null && pos >= 1 && pos <= 8) {
      contPos[pos] = (contPos[pos] || 0) + 1;
      if (pos === 1) {
        if (!nomeVenc && p.dog_name) nomeVenc = String(p.dog_name).trim();
        if (rt !== null && rt > 0 && (tempoVenc === null || rt < tempoVenc)) tempoVenc = rt;
      } else if (pos === 2) {
        if (!nomeSeg && p.dog_name) nomeSeg = String(p.dog_name).trim();
        if (rt !== null && rt > 0 && (tempoSeg === null || rt < tempoSeg)) tempoSeg = rt;
      }
    }
    const spD = p.sp && numVal(p.sp.decimal) > 1.05 ? numVal(p.sp.decimal) : null;
    if (spD !== null && spD < menorSp) menorSp = spD;
    const sec = numVal(p.sectional_s);
    if (sec !== null && sec > 0 && p.dog_id) {
      comSplit.push({ did: String(p.dog_id), sec });
    }
  }

  const posSplitPorDog = Object.create(null);
  if (comSplit.length >= 4) {
    comSplit.sort((a, b) => a.sec - b.sec);
    for (let i = 0; i < comSplit.length; i++) {
      posSplitPorDog[comSplit[i].did] = i + 1;
    }
  }

  return { tempoVenc, tempoSeg, nomeVenc, nomeSeg, menorSp, contPos, posSplitPorDog };
}

function extrairRunDoResultado(race, dogIdAlvo) {
  if (!race || !race.result || !Array.isArray(race.result.positions)) return null;
  const dh = extrairDataHoraLocal(race);
  if (!dh.dt || !race.track || !race.track.name) return null;
  const positions = race.result.positions;
  const alvo = positions.find((p) => p && String(p.dog_id) === String(dogIdAlvo));
  if (!alvo) return null;

  const info = analisarPosicoesCorrida(positions);
  const pos = numVal(alvo.position);
  const emp = (pos !== null && info.contPos[pos] > 1) ? 1 : 0;
  const rt = numVal(alvo.run_time_s) > 0 ? arred2(numVal(alvo.run_time_s)) : null;
  const adj = numVal(alvo.adjusted_time_s) > 0 ? arred2(numVal(alvo.adjusted_time_s)) : null;
  const spD = alvo.sp && numVal(alvo.sp.decimal) > 1.05 ? arred2(numVal(alvo.sp.decimal)) : null;
  const fav = (spD !== null && info.menorSp < Infinity && Math.abs(spD - info.menorSp) < 1e-6) ? 1 : 0;
  const bf = alvo.betfair && typeof alvo.betfair === 'object' ? alvo.betfair : {};
  const bfB = numVal(bf.back_price) > 1.05 ? arred2(numVal(bf.back_price)) : null;
  const bfL = numVal(bf.lay_price) > 1.05 ? arred2(numVal(bf.lay_price)) : null;

  let margem = { by: null, cp: null };
  if (pos === 1 && !emp && info.tempoVenc > 0 && info.tempoSeg > 0 && info.tempoSeg >= info.tempoVenc) {
    margem = formatarCorpos(info.tempoSeg - info.tempoVenc);
  } else if (pos !== null && pos > 1 && info.tempoVenc > 0) {
    const tAlvo = rt !== null ? rt : adj;
    if (tAlvo !== null && tAlvo >= info.tempoVenc) margem = formatarCorpos(tAlvo - info.tempoVenc);
  }

  const regRun = race.region || (race.track && race.track.region) || 'GB';
  const maxPosRun = regRun === 'AU' ? 8 : 6;
  const utcMs = race.scheduled_start && typeof race.scheduled_start.utc === 'string'
    ? Date.parse(race.scheduled_start.utc)
    : NaN;
  const wtBruto = numVal(alvo.weight_kg) > 0
    ? numVal(alvo.weight_kg)
    : (alvo.weight && numVal(alvo.weight.kg) > 0 ? numVal(alvo.weight.kg) : null);

  const out = {
    rid: race.race_id || null,
    dt: dh.dt,
    h: dh.h || '00:00',
    u: isFinite(utcMs) && utcMs > 0 ? Math.round(utcMs / 1000) : null,
    p: String(race.track.name).trim(),
    reg: regRun,
    d: numVal(race.distance_m) ? Math.round(numVal(race.distance_m)) : null,
    gr: race.grade ? String(race.grade).trim() : null,
    tp: /^hurd/i.test(String(race.race_type || '')) ? 'H' : 'F',
    t: numVal(alvo.trap) ? Math.round(numVal(alvo.trap)) : null,
    pos: pos !== null && pos >= 1 && pos <= maxPosRun ? Math.round(pos) : null,
    emp: emp,
    gng: typeof race.going === 'string' && race.going.trim() !== '' ? race.going.trim() : null,
    rt: rt,
    c: adj,
    sec: numVal(alvo.sectional_s) > 0 ? arred2(numVal(alvo.sectional_s)) : null,
    ps: info.posSplitPorDog[String(dogIdAlvo)] || null,
    wt: wtBruto !== null && wtBruto > 0 ? Math.round(wtBruto * 10) / 10 : null,
    sp: alvo.sp && alvo.sp.fraction ? String(alvo.sp.fraction).trim() : null,
    spD: spD,
    fav: fav,
    bfB: bfB,
    bfL: bfL,
    kmh: numVal(alvo.avg_speed_kmh) > 0 ? arred2(numVal(alvo.avg_speed_kmh)) : null,
    tv: info.tempoVenc !== null ? arred2(info.tempoVenc) : null,
    by: margem.by,
    cp: margem.cp,
    out: pos === 1 ? (emp ? null : info.nomeSeg) : info.nomeVenc
  };
  return out;
}

function enxugarResultadoCorrida(race) {
  if (!race || !race.race_id || !race.track || !race.track.name) return null;
  const res = race.result && typeof race.result === 'object' ? race.result : null;
  if (!res || !Array.isArray(res.positions) || !res.positions.length) return null;
  const dh = extrairDataHoraLocal(race);
  if (!dh.dt || !dh.h) return null;

  const info = analisarPosicoesCorrida(res.positions);
  const maxTrapRes = (race.region === 'AU' || (race.track && race.track.region === 'AU')) ? 8 : 6;
  const posOut = [];
  const nrOut = [];

  for (const p of res.positions) {
    if (!p || !p.dog_name) continue;
    const posN = numVal(p.position);
    const trapN = numVal(p.trap);
    if (!trapN || trapN < 1 || trapN > maxTrapRes) continue;
    if (posN === null || posN <= 0) {
      nrOut.push({ t: Math.round(trapN), did: p.dog_id || null, n: String(p.dog_name).trim() });
      continue;
    }
    const rt = numVal(p.run_time_s) > 0 ? arred2(numVal(p.run_time_s)) : null;
    const adj = numVal(p.adjusted_time_s) > 0 ? arred2(numVal(p.adjusted_time_s)) : null;
    const spD = p.sp && numVal(p.sp.decimal) > 1.05 ? arred2(numVal(p.sp.decimal)) : null;
    const fav = (spD !== null && info.menorSp < Infinity && Math.abs(spD - info.menorSp) < 1e-6) ? 1 : 0;
    const bf = p.betfair && typeof p.betfair === 'object' ? p.betfair : {};
    const emp = info.contPos[posN] > 1;
    let margem = { by: null, cp: null };
    if (posN === 1 && !emp && info.tempoVenc > 0 && info.tempoSeg > 0 && info.tempoSeg >= info.tempoVenc) {
      margem = formatarCorpos(info.tempoSeg - info.tempoVenc);
    } else if (posN > 1 && info.tempoVenc > 0) {
      const tCur = rt !== null ? rt : adj;
      if (tCur !== null && tCur >= info.tempoVenc) margem = formatarCorpos(tCur - info.tempoVenc);
    }
    posOut.push({
      p: Math.round(posN),
      t: Math.round(trapN),
      did: p.dog_id || null,
      n: String(p.dog_name).trim(),
      tr: p.trainer && p.trainer.name ? String(p.trainer.name).trim() : null,
      sp: p.sp && p.sp.fraction ? String(p.sp.fraction).trim() : null,
      spD: spD,
      fav: fav,
      sec: numVal(p.sectional_s) > 0 ? arred2(numVal(p.sectional_s)) : null,
      rt: rt,
      c: adj,
      wt: numVal(p.weight_kg) > 0 ? Math.round(numVal(p.weight_kg) * 10) / 10 : null,
      bfB: numVal(bf.back_price) > 1.05 ? arred2(numVal(bf.back_price)) : null,
      bfL: numVal(bf.lay_price) > 1.05 ? arred2(numVal(bf.lay_price)) : null,
      kmh: numVal(p.avg_speed_kmh) > 0 ? arred2(numVal(p.avg_speed_kmh)) : null,
      by: margem.by,
      cp: margem.cp
    });
  }

  if (!posOut.length) return null;
  posOut.sort((a, b) => a.p - b.p || a.t - b.t);

  return {
    rid: race.race_id,
    reg: race.region || (race.track && race.track.region) || 'GB',
    trId: race.track.track_id || null,
    pista: String(race.track.name).trim(),
    dt: dh.dt,
    h: dh.h,
    utc: race.scheduled_start && race.scheduled_start.utc ? race.scheduled_start.utc : null,
    num: numVal(race.race_number) ? Math.round(numVal(race.race_number)) : null,
    gr: race.grade ? String(race.grade).trim() : null,
    d: numVal(race.distance_m) ? Math.round(numVal(race.distance_m)) : null,
    tp: /^hurd/i.test(String(race.race_type || '')) ? 'H' : 'F',
    hp: (race.is_handicap || /^HP\b/i.test(String(race.grade || '').trim())) ? 1 : 0,
    gng: typeof race.going === 'string' && race.going.trim() !== '' ? race.going.trim() : null,
    pr: typeof res.prize_money === 'string' && res.prize_money ? res.prize_money : null,
    fc: typeof res.forecast_dividend === 'string' && res.forecast_dividend ? res.forecast_dividend : null,
    tc: typeof res.tricast_dividend === 'string' && res.tricast_dividend ? res.tricast_dividend : null,
    w: enxugarClima(res.weather || race.weather),
    pos: posOut,
    nr: nrOut
  };
}

/** Calcula confrontos diretos reais (H2H) entre todos os pares de uma corrida usando corridas passadas. */
function calcularH2HCorrida(rc, mapaCorridasPassadas, caesMap) {
  const runners = Array.isArray(rc.runners) ? rc.runners.filter((r) => r && r.did && !r.nr) : [];
  if (runners.length < 2) return [];
  const h2h = [];

  for (let i = 0; i < runners.length; i++) {
    for (let j = i + 1; j < runners.length; j++) {
      const rA = runners[i], rB = runners[j];
      const didA = String(rA.did), didB = String(rB.did);
      const runsA = (caesMap[didA] && Array.isArray(caesMap[didA].runs)) ? caesMap[didA].runs : [];
      const runsB = (caesMap[didB] && Array.isArray(caesMap[didB].runs)) ? caesMap[didB].runs : [];

      const byRidB = Object.create(null);
      for (const rb of runsB) {
        if (rb && rb.rid && rb.pos >= 1) byRidB[String(rb.rid)] = rb;
      }

      const jogos = [];
      const ridsVistos = new Set();

      const rcSec = rc.utc && isFinite(Date.parse(rc.utc)) ? Math.round(Date.parse(rc.utc) / 1000) : 0;

      // 1) Interseção direta nos históricos carregados de A e B
      for (const ra of runsA) {
        if (!ra || !ra.rid || !(ra.pos >= 1)) continue;
        if (rcSec > 0 && ra.u > 0 ? ra.u >= rcSec : (ra.dt > rc.dt || (ra.dt === rc.dt && ra.h >= rc.h))) continue;
        const rk = String(ra.rid);
        if (ridsVistos.has(rk)) continue;
        const rb = byRidB[rk] || (mapaCorridasPassadas[rk] && mapaCorridasPassadas[rk].pos[didB]);
        if (rb && rb.pos >= 1) {
          ridsVistos.add(rk);
          jogos.push({
            dt: ra.dt,
            p: ra.p,
            d: ra.d,
            gr: ra.gr,
            pA: ra.pos,
            pB: rb.pos,
            tA: ra.c || ra.rt || null,
            tB: rb.c || rb.rt || null
          });
        }
      }

      // 2) Complemento pelas corridas passadas onde B tem o registro completo de campo
      for (const rb of runsB) {
        if (!rb || !rb.rid || !(rb.pos >= 1)) continue;
        if (rcSec > 0 && rb.u > 0 ? rb.u >= rcSec : (rb.dt > rc.dt || (rb.dt === rc.dt && rb.h >= rc.h))) continue;
        const rk = String(rb.rid);
        if (ridsVistos.has(rk)) continue;
        const ra = mapaCorridasPassadas[rk] && mapaCorridasPassadas[rk].pos[didA];
        if (ra && ra.pos >= 1) {
          ridsVistos.add(rk);
          jogos.push({
            dt: rb.dt,
            p: rb.p,
            d: rb.d,
            gr: rb.gr,
            pA: ra.pos,
            pB: rb.pos,
            tA: ra.c || ra.rt || null,
            tB: rb.c || rb.rt || null
          });
        }
      }

      if (!jogos.length) continue;
      jogos.sort((x, y) => String(y.dt || '').localeCompare(String(x.dt || '')));
      let vA = 0, vB = 0, emp = 0;
      for (const jg of jogos) {
        if (jg.pA < jg.pB) vA++;
        else if (jg.pB < jg.pA) vB++;
        else emp++;
      }
      h2h.push({
        a: Math.min(rA.t, rB.t) === rA.t ? rA.t : rB.t,
        b: Math.min(rA.t, rB.t) === rA.t ? rB.t : rA.t,
        vA: rA.t < rB.t ? vA : vB,
        vB: rA.t < rB.t ? vB : vA,
        e: emp,
        j: jogos.slice(0, 6).map((jg) => (rA.t < rB.t ? jg : {
          dt: jg.dt, p: jg.p, d: jg.d, gr: jg.gr, pA: jg.pB, pB: jg.pA, tA: jg.tB, tB: jg.tA
        }))
      });
    }
  }
  return h2h;
}

const APELIDOS_PISTA_SYNC = {
  pelawgrange: 'starpelaw',
  pelaw: 'starpelaw',
  wolverhampton: 'dunstallpark',
  curraheenpark: 'cork',
  curraheen: 'cork',
  kilcohanpark: 'waterford',
  brightonhove: 'hove',
  brighton: 'hove',
  greatyarmouth: 'yarmouth',
  monmoregreen: 'monmore',
  thevalley: 'valley',
  kingdomgreyhoundstadium: 'tralee'
};

function chavePistaSync(s) {
  const k = String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  return APELIDOS_PISTA_SYNC[k] || k;
}

function slugRpDePista(nome) {
  const s = String(nome || '').trim();
  if (/^curraheen/i.test(s)) return 'cork';
  if (/^brighton/i.test(s)) return 'hove';
  if (/^wolverhampton/i.test(s)) return 'dunstall-park';
  if (/^pelaw/i.test(s)) return 'star-pelaw';
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || '_';
}

let _motorRpCarregado = null;
function obterMotorRp() {
  if (_motorRpCarregado) return _motorRpCarregado;
  globalThis.G = globalThis.G || {};
  for (const arq of ['util.js', 'dominio.js', 'remarks.js', 'normalizar.js', 'racehub.js', 'greyhoundapi.js']) {
    require(path.join(RAIZ, 'fonte', 'motor', arq));
  }
  _motorRpCarregado = globalThis.G.motor;
  return _motorRpCarregado;
}

function resolverPistaCanonicaSync(nome, reg) {
  const motor = obterMotorRp();
  if (motor && motor.greyhoundapi && typeof motor.greyhoundapi.resolverPistaGapi === 'function') {
    const p = motor.greyhoundapi.resolverPistaGapi(nome, reg || 'GB');
    if (p && p.id) return { id: String(p.id), nome: p.nome || nome };
  }
  const kn = chavePistaSync(nome);
  return { id: 'kn:' + kn, nome: String(nome || '').trim() };
}

function chaveNomeCaoRp(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
}

/** Casa nome de galgo considerando truncamento eventual de 16 caracteres na GreyhoundAPI. */
function casarNomeCaoRp(nomeA, nomeB) {
  const a = chaveNomeCaoRp(nomeA);
  const b = chaveNomeCaoRp(nomeB);
  if (!a || !b) return false;
  if (a === b) return true;
  const menor = a.length < b.length ? a : b;
  const maior = a.length < b.length ? b : a;
  return menor.length >= 12 && maior.startsWith(menor);
}

/** Consolida duplicatas `h: '00:00'` (vindas do RP com abreviação como `Newc`/`Towc`) dentro do run `HH:MM` da GreyhoundAPI. */
function consolidarRunsDuplicadosCao(listaRuns, regPadrao) {
  if (!Array.isArray(listaRuns) || !listaRuns.length) return { runs: [], removeuDuplicata: false };
  const trials = [];
  const porDiaPista = new Map();
  let removeuDuplicata = false;

  for (const r of listaRuns) {
    if (!r || !r.dt || !r.p) continue;
    const pCan = resolverPistaCanonicaSync(r.p, r.reg || regPadrao || 'GB');
    const ehTr = !!(r.tr || (r.gr && /^T\d?$/i.test(String(r.gr))));
    if (ehTr) {
      if (pCan.nome && !String(pCan.id).startsWith('rp:') && !String(pCan.id).startsWith('kn:')) r.p = pCan.nome;
      trials.push(r);
      continue;
    }
    const k = `${r.dt}|${pCan.id}`;
    if (!porDiaPista.has(k)) porDiaPista.set(k, { nomeCanon: pCan.nome, idCanon: pCan.id, itens: [] });
    porDiaPista.get(k).itens.push(r);
  }

  const oficiais = [];
  for (const grp of porDiaPista.values()) {
    const arr = grp.itens;
    const temCanon = !String(grp.idCanon).startsWith('rp:') && !String(grp.idCanon).startsWith('kn:');
    if (arr.length === 1) {
      if (temCanon && grp.nomeCanon) arr[0].p = grp.nomeCanon;
      oficiais.push(arr[0]);
      continue;
    }
    const comHora = arr.filter((x) => x.h && x.h !== '00:00');
    const semHora = arr.filter((x) => !x.h || x.h === '00:00');
    if (comHora.length >= 1 && semHora.length >= 1) {
      removeuDuplicata = true;
      for (const sh of semHora) {
        const alvo = comHora.find((ch) => !sh.t || !ch.t || sh.t === ch.t) || comHora[0];
        if (!alvo.cur && sh.cur) alvo.cur = sh.cur;
        if (!alvo.obs && sh.obs) alvo.obs = sh.obs;
        if (!alvo.rpRid && sh.rpRid) alvo.rpRid = sh.rpRid;
        if (!(alvo.sec > 0) && sh.sec > 0) alvo.sec = sh.sec;
        if (!alvo.by && sh.by) alvo.by = sh.by;
        if (alvo.cp === null && typeof sh.cp === 'number') alvo.cp = sh.cp;
        if (!alvo.out && sh.out) alvo.out = sh.out;
        if (!(alvo.wt > 0) && sh.wt > 0) alvo.wt = sh.wt;
        if (!alvo.sp && sh.sp) alvo.sp = sh.sp;
        if (!(alvo.spD > 1.05) && sh.spD > 1.05) alvo.spD = sh.spD;
        if (!alvo.gr && sh.gr) alvo.gr = sh.gr;
        if (!(alvo.c > 0) && sh.c > 0) alvo.c = sh.c;
      }
      for (const ch of comHora) {
        if (temCanon && grp.nomeCanon) ch.p = grp.nomeCanon;
        oficiais.push(ch);
      }
    } else {
      // Mesmo horário ou dois '00:00' idênticos: mescla em um único registro se mesmo trap
      const unicos = [];
      for (const it of arr) {
        if (temCanon && grp.nomeCanon) it.p = grp.nomeCanon;
        const dup = unicos.find((u) => u.h === it.h && (!u.t || !it.t || u.t === it.t));
        if (dup) {
          removeuDuplicata = true;
          if (!dup.cur && it.cur) dup.cur = it.cur;
          if (!dup.obs && it.obs) dup.obs = it.obs;
          if (!dup.rpRid && it.rpRid) dup.rpRid = it.rpRid;
        } else {
          unicos.push(it);
        }
      }
      oficiais.push(...unicos);
    }
  }

  const todos = oficiais.concat(trials);
  todos.sort((a, b) => String(b.dt || '').localeCompare(String(a.dt || '')) || String(b.h || '').localeCompare(String(a.h || '')));
  return { runs: todos.slice(0, MAX_RUNS_POR_CAO), removeuDuplicata };
}

const UA_RP = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

async function buscarRscRp(caminho, fnFetch) {
  const fetchImpl = fnFetch || globalThis.fetch;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 16000);
  try {
    const resp = await fetchImpl('https://greyhoundbet.racingpost.com' + caminho, {
      headers: { 'User-Agent': UA_RP, 'RSC': '1', 'Accept': 'text/x-component,*/*' },
      signal: ctrl.signal
    });
    clearTimeout(timer);
    if (!resp.ok) return null;
    return await resp.text();
  } catch (e) {
    clearTimeout(timer);
    return null;
  }
}

/** Mescla runs vindos do Racing Post (com `curvas`, `obs`, `rpRid` e trials) no histórico do cão usando ID canônico da pista. */
function mesclarRunsRpNoCao(caoObj, rpRuns, regPadrao) {
  if (!caoObj) return 0;
  const limpo = consolidarRunsDuplicadosCao(Array.isArray(caoObj.runs) ? caoObj.runs.slice() : [], regPadrao);
  const atuais = limpo.runs;
  if (!Array.isArray(rpRuns) || !rpRuns.length) {
    caoObj.runs = atuais;
    return limpo.removeuDuplicata ? 1 : 0;
  }
  let enriquecidos = limpo.removeuDuplicata ? 1 : 0;

  for (const rRp of rpRuns) {
    if (!rRp || !rRp.data || !rRp.pista) continue;
    const pRp = resolverPistaCanonicaSync(rRp.pista, regPadrao || 'GB');
    const ehTrRp = !!(rRp.trial || (rRp.grade && /^T\d?$/i.test(String(rRp.grade))));

    let alvo = null;
    if (!ehTrRp) {
      alvo = atuais.find((x) => x && !x.tr && x.dt === rRp.data && resolverPistaCanonicaSync(x.p, x.reg || regPadrao).id === pRp.id && (!rRp.trap || !x.t || x.t === rRp.trap));
      if (!alvo) {
        alvo = atuais.find((x) => x && !x.tr && x.dt === rRp.data && resolverPistaCanonicaSync(x.p, x.reg || regPadrao).id === pRp.id);
      }
    } else {
      alvo = atuais.find((x) => x && x.tr && x.dt === rRp.data && resolverPistaCanonicaSync(x.p, x.reg || regPadrao).id === pRp.id && (!rRp.trap || !x.t || x.t === rRp.trap));
    }

    if (alvo) {
      if (rRp.curvas && (!alvo.cur || rRp.curvas.length > alvo.cur.length)) { alvo.cur = rRp.curvas; enriquecidos++; }
      if (rRp.obs && (!alvo.obs || (/^\(\s*(?:R\d+|Scr)\s*\)/i.test(rRp.obs) && !/^\(\s*(?:R\d+|Scr)\s*\)/i.test(alvo.obs)))) {
        alvo.obs = rRp.obs;
        enriquecidos++;
      }
      if (rRp.raceId && /^\d+$/.test(String(rRp.raceId))) alvo.rpRid = String(rRp.raceId);
      if (ehTrRp) alvo.tr = 1;
      if (!(alvo.sec > 0) && rRp.split > 0) alvo.sec = arred2(rRp.split);
      if (!alvo.by && rRp.byTxt) alvo.by = rRp.byTxt;
      if (alvo.cp === null && typeof rRp.corpos === 'number') alvo.cp = arred2(rRp.corpos);
      if (!alvo.out && rRp.outro) alvo.out = rRp.outro;
      if (!(alvo.wt > 0) && rRp.peso > 0) alvo.wt = Math.round(rRp.peso * 10) / 10;
      if (!alvo.sp && rRp.sp) alvo.sp = rRp.sp;
      if (!(alvo.spD > 1.05) && rRp.spDec > 1.05) alvo.spD = arred2(rRp.spDec);
      if (!alvo.gr && rRp.grade) alvo.gr = rRp.grade;
      if (!(alvo.c > 0) && rRp.calc > 0) alvo.c = arred2(rRp.calc);
    } else {
      const temCanon = !String(pRp.id).startsWith('rp:') && !String(pRp.id).startsWith('kn:');
      atuais.push({
        rid: null,
        rpRid: rRp.raceId && /^\d+$/.test(String(rRp.raceId)) ? String(rRp.raceId) : null,
        dt: rRp.data,
        h: rRp.hora || '00:00',
        p: temCanon && pRp.nome ? pRp.nome : rRp.pista,
        reg: regPadrao || 'GB',
        d: rRp.dist || null,
        gr: rRp.grade || (ehTrRp ? 'T' : null),
        tp: rRp.tipo === 'H' ? 'H' : 'F',
        t: rRp.trap || null,
        pos: rRp.pos || null,
        emp: rRp.empate ? 1 : 0,
        gng: rRp.going !== null && rRp.going !== undefined ? String(rRp.going) : null,
        rt: null,
        c: rRp.calc > 0 ? arred2(rRp.calc) : null,
        sec: rRp.split > 0 ? arred2(rRp.split) : null,
        ps: null,
        cur: rRp.curvas || '',
        obs: rRp.obs || '',
        tr: ehTrRp ? 1 : 0,
        wt: rRp.peso > 0 ? Math.round(rRp.peso * 10) / 10 : null,
        sp: rRp.sp || null,
        spD: rRp.spDec > 1.05 ? arred2(rRp.spDec) : null,
        fav: rRp.fav ? 1 : 0,
        bfB: null,
        bfL: null,
        kmh: null,
        tv: rRp.tempoVenc > 0 ? arred2(rRp.tempoVenc) : null,
        by: rRp.byTxt || null,
        cp: typeof rRp.corpos === 'number' ? arred2(rRp.corpos) : null,
        out: rRp.outro || null
      });
      enriquecidos++;
    }
  }

  const finalConsolidado = consolidarRunsDuplicadosCao(atuais, regPadrao);
  caoObj.runs = finalConsolidado.runs.slice(0, MAX_RUNS_POR_CAO);
  return enriquecidos;
}

/** Enriquecimento automático via Racing Post Next.js RSC (`curvas`, `Rec`, `Observações`, `Post Pick`, `Comentários`, reservas e `Trials`). */
async function enriquecerComRacingPost(corridasLista, caesCache, datasAlvo, agora, fnFetch, opcRpPrazoMs) {
  const motor = obterMotorRp();

  // 0) Limpa imediatamente qualquer duplicata '00:00' residual em todos os cães do cache
  const caesComDuplicataRemovida = new Set();
  for (const [did, co] of Object.entries(caesCache || {})) {
    if (!co || !Array.isArray(co.runs) || !co.runs.length) continue;
    const cons = consolidarRunsDuplicadosCao(co.runs, 'GB');
    if (cons.removeuDuplicata) {
      co.runs = cons.runs;
      caesComDuplicataRemovida.add(did);
    }
  }

  const corridasUkIe = corridasLista.filter((c) => c && (c.reg === 'GB' || c.reg === 'IE') && datasAlvo.has(c.dt));
  if (!corridasUkIe.length) return { corridasRp: 0, caesRp: 0, duplicatasLimpas: caesComDuplicataRemovida.size };

  // 1) Lista agenda do Racing Post TANTO em /racecards quanto em /results (cobre corridas futuras, encerradas hoje e ontem!)
  const rpPorChave = new Map();
  const rotasAgenda = ['/racecards'];
  for (const dt of datasAlvo) {
    rotasAgenda.push(`/racecards/${dt}`);
    rotasAgenda.push(`/results/${dt}`);
  }
  const vistosAgenda = new Set();

  for (const rota of rotasAgenda) {
    if (vistosAgenda.has(rota)) continue;
    vistosAgenda.add(rota);
    const corpo = await buscarRscRp(rota, fnFetch);
    if (!corpo) {
      // Se a rota raiz /racecards respondeu 403/indisponível, aborta tentativas adicionais no RP para não desperdiçar tempo
      if (rota === '/racecards') break;
      continue;
    }
    const slugPorId = Object.create(null);
    for (const m of corpo.matchAll(/\/(racecards|results)\/(\d{4}-\d{2}-\d{2})\/([a-z0-9-]+)\/(\d{6,9})/g)) {
      slugPorId[m[4]] = { dt: m[2], slug: m[3] };
    }
    const lote = motor.normalizar({ rota: 'next:' + rota, params: { caminho: rota }, corpo, ts: agora });
    const registros = [].concat(lote.corridas || [], lote.resultados || []);
    for (const cr of registros) {
      if (!cr || !cr.id || !cr.data || !cr.pista) continue;
      const pidCan = resolverPistaCanonicaSync(cr.pista, cr.pais === 'IRE' ? 'IE' : 'GB').id;
      const sl = (slugPorId[cr.id] && slugPorId[cr.id].slug) || slugRpDePista(cr.pista);
      if (cr.hora) rpPorChave.set(`${pidCan}|${cr.data}|H:${cr.hora}`, { id: cr.id, slug: sl });
      if (cr.numero) rpPorChave.set(`${pidCan}|${cr.data}|N:${cr.numero}`, { id: cr.id, slug: sl });
    }
  }

  // Casa rpId nas corridas UK/IE e re-enriquece sempre que faltar rpDid em algum corredor ativo (ex.: entrada de reserva!)
  const paraBuscarCardForm = [];
  for (const c of corridasUkIe) {
    const pidCan = resolverPistaCanonicaSync(c.pista, c.reg).id;
    const achado = rpPorChave.get(`${pidCan}|${c.dt}|H:${c.h}`) || (c.num ? rpPorChave.get(`${pidCan}|${c.dt}|N:${c.num}`) : null);
    if (achado) {
      c.rpId = achado.id;
      c._rpSlug = achado.slug;
    }
    const faltaRunnerRp = (c.runners || []).some((ru) => {
      if (!ru || ru.nr) return false;
      if (!ru.rpDid) return true;
      const co = ru.did ? caesCache[String(ru.did)] : null;
      // Verifica se um reserva entrou no trap e herdou rpHref de outro galgo
      if (co && co.rpHref) {
        const slugHref = co.rpHref.split('/').pop() || '';
        if (slugHref && !casarNomeCaoRp(ru.n, slugHref)) return true;
      }
      return false;
    });
    if (c.rpId && (!c._rpOk || faltaRunnerRp)) {
      paraBuscarCardForm.push(c);
    }
  }

  // 2) Busca /card, /form e (se já encerrada / sem form) /results para descobrir todos os `/dogs/<rpDid>/<slug>` (incluindo reservas)
  const dogHrefsPorGapiDid = new Map(); // gapiDid -> { rpDid, href, reg }
  let corridasRpOk = 0;

  await executarPool(paraBuscarCardForm.map((c) => async () => {
    const slug = c._rpSlug || slugRpDePista(c.pista);
    const camCard = `/racecards/${c.dt}/${slug}/${c.rpId}`;
    const camForm = `${camCard}/form`;
    const camRes = `/results/${c.dt}/${slug}/${c.rpId}`;

    const [txtCard, txtForm] = await Promise.all([
      c.st === 'complete' ? Promise.resolve(null) : buscarRscRp(camCard, fnFetch),
      buscarRscRp(camForm, fnFetch)
    ]);

    const hrefPorRpDid = Object.create(null);
    const rpPorSlugNome = [];
    function coletarHrefsDogs(txt) {
      if (!txt) return;
      for (const m of txt.matchAll(/\/dogs\/(\d+)\/([a-z0-9-]+)/gi)) {
        const did = m[1], dSlug = m[2].toLowerCase();
        const href = `/dogs/${did}/${dSlug}`;
        hrefPorRpDid[did] = href;
        rpPorSlugNome.push({ rpDid: did, slug: dSlug, href });
      }
    }
    coletarHrefsDogs(txtCard);
    coletarHrefsDogs(txtForm);

    const runnerPorTrap = Object.create(null);
    for (const ru of (c.runners || [])) {
      if (ru && ru.t) runnerPorTrap[ru.t] = ru;
    }

    function encontrarRunnerCompativel(trap, nomeRp) {
      if (nomeRp) {
        const porNome = (c.runners || []).find((ru) => ru && casarNomeCaoRp(ru.n, nomeRp));
        if (porNome) return porNome;
      }
      const porTrap = trap ? runnerPorTrap[trap] : null;
      if (porTrap && (!nomeRp || casarNomeCaoRp(porTrap.n, nomeRp))) return porTrap;
      return null;
    }

    if (txtCard) {
      const lCard = motor.normalizar({ rota: 'next:' + camCard, params: { caminho: camCard }, corpo: txtCard, ts: agora });
      const cc = lCard && lCard.corridas && lCard.corridas[0];
      if (cc) {
        if (cc.handicap) c.hp = 1;
        if (Array.isArray(cc.postPick) && cc.postPick.length) { c.pp = cc.postPick; c.nap = cc.nap ? 1 : 0; }
        for (const cr of (cc.corredores || [])) {
          if (!cr || cr.vago) continue;
          const alvo = encontrarRunnerCompativel(cr.trap, cr.nome);
          if (!alvo) continue;
          if (cr.dogId && /^\d+$/.test(String(cr.dogId))) {
            alvo.rpDid = String(cr.dogId);
            if (alvo.did && caesCache[String(alvo.did)]) caesCache[String(alvo.did)].rpDid = String(cr.dogId);
          }
          if (cr.comentario) alvo.com = cr.comentario;
          if (cr.semente) alvo.sem = cr.semente;
          if (cr.topSpeed > 0) alvo.ts = cr.topSpeed;
          if (cr.spPrev) alvo.spRp = cr.spPrev;
          if (cr.spPrevDec > 1.05) alvo.spRpD = arred2(cr.spPrevDec);
          if (typeof cr.handicapM === 'number' && isFinite(cr.handicapM) && cr.handicapM >= 0 && (cc.handicap || c.hp || /^HP\b/i.test(String(c.gr || '')))) {
            if (!(typeof alvo.hpM === 'number' && alvo.hpM > 1)) alvo.hpM = cr.handicapM;
          }
        }
      }
    }

    let teveMatchForm = false;
    if (txtForm) {
      const lForm = motor.normalizar({ rota: 'next:' + camForm, params: { caminho: camForm }, corpo: txtForm, ts: agora });
      const cf = lForm && lForm.corridas && lForm.corridas[0];
      const runsPorRpDid = Object.create(null);
      for (const item of ((lForm && lForm.runs) || [])) {
        if (!item || !item.dogId || !item.run) continue;
        (runsPorRpDid[item.dogId] = runsPorRpDid[item.dogId] || []).push(item.run);
      }

      if (cf) {
        teveMatchForm = true;
        if (cf.handicap) c.hp = 1;
        if ((!c.pp || !c.pp.length) && Array.isArray(cf.postPick) && cf.postPick.length) {
          c.pp = cf.postPick; c.nap = cf.nap ? 1 : 0;
        }
        for (const cr of (cf.corredores || [])) {
          if (!cr || !cr.dogId) continue;
          const alvo = encontrarRunnerCompativel(cr.trap, cr.nome);
          if (!alvo) continue;
          const rpDid = String(cr.dogId);
          alvo.rpDid = rpDid;
          if (cr.semente && !alvo.sem) alvo.sem = cr.semente;
          if (typeof cr.handicapM === 'number' && isFinite(cr.handicapM) && cr.handicapM >= 0 && (cf.handicap || c.hp || /^HP\b/i.test(String(c.gr || '')))) {
            if (!(typeof alvo.hpM === 'number' && alvo.hpM > 1)) alvo.hpM = cr.handicapM;
          }
          if (alvo.did) {
            const gk = String(alvo.did);
            if (caesCache[gk]) {
              caesCache[gk].rpDid = rpDid;
              if (hrefPorRpDid[rpDid]) caesCache[gk].rpHref = hrefPorRpDid[rpDid];
              if (runsPorRpDid[rpDid]) mesclarRunsRpNoCao(caesCache[gk], runsPorRpDid[rpDid], c.reg);
            }
            if (hrefPorRpDid[rpDid]) {
              dogHrefsPorGapiDid.set(gk, { rpDid, href: hrefPorRpDid[rpDid], reg: c.reg });
            }
          }
        }
      }
    }

    // Se algum corredor ativo ainda ficou sem rpDid (corrida já encerrada ou reserva recém-promovido), consulta /results/...
    const aindaSemRp = (c.runners || []).some((ru) => ru && !ru.nr && !ru.rpDid);
    if (!teveMatchForm || aindaSemRp) {
      const txtRes = await buscarRscRp(camRes, fnFetch);
      coletarHrefsDogs(txtRes);
    }

    // Associa qualquer corredor restante pelo nome nos links `/dogs/<rpDid>/<slug>` coletados na página
    for (const ru of (c.runners || [])) {
      if (!ru || !ru.did) continue;
      const gk = String(ru.did);
      const co = caesCache[gk];
      const matchSlug = rpPorSlugNome.find((item) => casarNomeCaoRp(ru.n, item.slug));
      if (matchSlug) {
        ru.rpDid = matchSlug.rpDid;
        if (co) {
          co.rpDid = matchSlug.rpDid;
          co.rpHref = matchSlug.href;
        }
        dogHrefsPorGapiDid.set(gk, { rpDid: matchSlug.rpDid, href: matchSlug.href, reg: c.reg });
      }
    }

    if (teveMatchForm || rpPorSlugNome.length > 0) {
      c._rpOk = 1;
      corridasRpOk++;
    }
    delete c._rpSlug;
  }), 5);

  // Inclui também cães ativos que já tinham rpHref válido salvo no cache
  for (const c of corridasUkIe) {
    for (const ru of (c.runners || [])) {
      if (!ru || !ru.did) continue;
      const gk = String(ru.did);
      const co = caesCache[gk];
      if (co && co.rpHref && !dogHrefsPorGapiDid.has(gk)) {
        const slugSalvo = co.rpHref.split('/').pop() || '';
        if (!slugSalvo || casarNomeCaoRp(ru.n, slugSalvo)) {
          dogHrefsPorGapiDid.set(gk, { rpDid: co.rpDid, href: co.rpHref, reg: c.reg });
        } else {
          delete co.rpHref;
        }
      }
    }
  }

  // 2b) Fallback cirúrgico para reservas recém-promovidos que ainda não entraram no racecard do RP:
  //     consulta o resultado da última corrida oficial do próprio galgo (`/results/<dt>`) para descobrir seu `/dogs/<rpDid>/<slug>`!
  const reservasPendentes = [];
  for (const c of corridasUkIe) {
    for (const ru of (c.runners || [])) {
      if (!ru || ru.nr || !ru.did) continue;
      const gk = String(ru.did);
      if (dogHrefsPorGapiDid.has(gk)) continue;
      const co = caesCache[gk];
      if (!co || !Array.isArray(co.runs) || !co.runs.length) continue;
      const ult = co.runs.find((r) => r && !r.tr && r.dt && r.h && r.h !== '00:00' && r.p);
      if (ult) reservasPendentes.push({ ru, co, gk, ult, reg: c.reg });
    }
  }
  if (reservasPendentes.length > 0 && reservasPendentes.length <= 40) {
    const agendaPassadaCache = new Map();
    for (const item of reservasPendentes) {
      const dtP = item.ult.dt;
      if (!agendaPassadaCache.has(dtP)) {
        const mapaDt = new Map();
        const corpoDt = await buscarRscRp(`/results/${dtP}`, fnFetch);
        if (corpoDt) {
          const slugId = Object.create(null);
          for (const m of corpoDt.matchAll(/\/results\/(\d{4}-\d{2}-\d{2})\/([a-z0-9-]+)\/(\d{6,9})/g)) {
            slugId[m[3]] = m[2];
          }
          const lDt = motor.normalizar({ rota: `next:/results/${dtP}`, params: { caminho: `/results/${dtP}` }, corpo: corpoDt, ts: agora });
          for (const resR of (lDt.resultados || [])) {
            if (!resR || !resR.id || !resR.pista) continue;
            const pidP = resolverPistaCanonicaSync(resR.pista, resR.pais === 'IRE' ? 'IE' : 'GB').id;
            const slP = slugId[resR.id] || slugRpDePista(resR.pista);
            if (resR.hora) mapaDt.set(`${pidP}|${resR.hora}`, { id: resR.id, slug: slP });
          }
        }
        agendaPassadaCache.set(dtP, mapaDt);
      }
      const pidUlt = resolverPistaCanonicaSync(item.ult.p, item.ult.reg || item.reg).id;
      const achadoUlt = agendaPassadaCache.get(dtP).get(`${pidUlt}|${item.ult.h}`);
      if (!achadoUlt) continue;
      const txtResUlt = await buscarRscRp(`/results/${dtP}/${achadoUlt.slug}/${achadoUlt.id}`, fnFetch);
      if (!txtResUlt) continue;
      for (const m of txtResUlt.matchAll(/\/dogs\/(\d+)\/([a-z0-9-]+)/gi)) {
        if (casarNomeCaoRp(item.ru.n, m[2])) {
          const rpDid = m[1], href = `/dogs/${rpDid}/${m[2].toLowerCase()}`;
          item.ru.rpDid = rpDid;
          item.co.rpDid = rpDid;
          item.co.rpHref = href;
          dogHrefsPorGapiDid.set(item.gk, { rpDid, href, reg: item.reg });
          break;
        }
      }
    }
  }

  // 3) Busca ficha completa `/dogs/<rpDid>/<slug>` para garantir `curvas` e `obs` em todas as até 25 corridas da carreira!
  const tarefasDogRp = [];
  let caesRpOk = 0;
  const prazoRpMs = typeof opcRpPrazoMs === 'number' && opcRpPrazoMs > 0 ? opcRpPrazoMs : 0;
  for (const [gk, info] of dogHrefsPorGapiDid.entries()) {
    const co = caesCache[gk];
    if (!co) continue;
    const runs = Array.isArray(co.runs) ? co.runs : [];
    const oficiais = runs.filter((r) => r && !r.tr);
    const comCurOuObs = oficiais.filter((r) => r && (r.cur || r.obs)).length;
    const ultRunPerfil = co.car && co.car.ult ? co.car.ult : null;
    const rpFresco = !caesComDuplicataRemovida.has(gk) && co.rpRunsTs && (agora - co.rpRunsTs) < TTL_RUNS_MS && (!ultRunPerfil || !co.rpUlt || co.rpUlt >= ultRunPerfil);
    const metaMinima = Math.min(oficiais.length, 12);
    if (rpFresco && (oficiais.length === 0 || comCurOuObs >= metaMinima)) continue;

    tarefasDogRp.push(async () => {
      if (prazoRpMs > 0 && Date.now() >= prazoRpMs) return;
      const txtDog = await buscarRscRp(info.href, fnFetch);
      if (!txtDog) return;
      const lDog = motor.normalizar({ rota: 'next:' + info.href, params: { caminho: info.href, dog_id: info.rpDid }, corpo: txtDog, ts: agora });
      const listaRuns = ((lDog && lDog.runs) || []).map((x) => x && x.run).filter(Boolean);
      if (listaRuns.length > 0) {
        mesclarRunsRpNoCao(co, listaRuns, info.reg);
        co.rpRunsTs = agora;
        co.rpUlt = ultRunPerfil || (co.runs[0] && co.runs[0].dt) || null;
        caesRpOk++;
      }
    });
  }

  if (tarefasDogRp.length > 0) {
    console.log(`Enriquecendo curvas e observações (Racing Post) para ${tarefasDogRp.length} galgos...`);
    await executarPool(tarefasDogRp, 10);
  }

  return { corridasRp: corridasRpOk, caesRp: caesRpOk, duplicatasLimpas: caesComDuplicataRemovida.size };
}

// =====================================================================================
// FONTES OFICIAIS / PÚBLICAS RESILIENTES DE CURVAS E REMARKS (TIMEFORM + GBGB + GRI IE)
// =====================================================================================

const MESES_CURTOS_EN = {
  jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
  jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12'
};

const MAPA_PISTAS_GRI = {
  CML: 'Clonmel', CRK: 'Curraheen Park', DRY: 'Derry', DBP: 'Drumbo Park',
  DLK: 'Dundalk', ECY: 'Enniscorthy', GLY: 'Galway', HRX: 'Harolds Cross',
  KKY: 'Kilkenny', KWE: 'Kilkenny', LFD: 'Lifford', LMK: 'Limerick',
  LGD: 'Longford', MGR: 'Mullingar', NWB: 'Newbridge', SPK: 'Shelbourne Park',
  THR: 'Thurles Park', TRL: 'Tralee', TRS: 'Tralee', WFD: 'Waterford',
  WFE: 'Waterford', YGL: 'Youghal'
};

function decodificarHtmlBasico(s) {
  if (!s || typeof s !== 'string') return '';
  return s
    .replace(/&frac12;?/gi, '½')
    .replace(/&frac14;?/gi, '¼')
    .replace(/&frac34;?/gi, '¾')
    .replace(/&#x27;|&#39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/&amp;/gi, '&')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#42;/g, '')
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/\s+/g, ' ')
    .trim();
}

function limparTextoHtml(s) {
  if (!s || typeof s !== 'string') return '';
  return decodificarHtmlBasico(s.replace(/<[^>]+>/g, ' '));
}

async function buscarTextoHttp(url, fnFetch, timeoutMs = 16000, headersExtra = null) {
  const fetchImpl = fnFetch || globalThis.fetch;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const resp = await fetchImpl(url, {
      headers: Object.assign({
        'User-Agent': UA_RP,
        'Accept': 'text/html,application/json,*/*'
      }, headersExtra || {}),
      signal: ctrl.signal
    });
    clearTimeout(timer);
    if (!resp.ok) return null;
    return await resp.text();
  } catch (e) {
    clearTimeout(timer);
    return null;
  }
}

/** Faz o parse de uma página de racecard do Timeform UK (`/greyhound-racing/racecards/<pista>/<HHMM>/<YYYY-MM-DD>/<id>`),
    extraindo `postPick` (1-2-3), `comentario`, `semente`, `topSpeed` e as últimas 5 corridas/trials com `curvas` e `obs`. */
function parsearCardTimeformHtml(html) {
  if (!html || typeof html !== 'string') return null;
  obterMotorRp();
  const u = globalThis.G && globalThis.G.util ? globalThis.G.util : null;

  const postPick = [];
  const mTri = /class=["'][^"']*rpf-verdict-tri[^"']*["'][\s\S]*?<\/div>/i.exec(html);
  if (mTri) {
    for (const mt of mTri[0].matchAll(/trap-(\d)\.png["'][^>]*alt=["'](\d)["']|alt=["']([1-6])["'][^>]*trap/gi)) {
      const tp = Number(mt[2] || mt[1] || mt[3]);
      if (tp >= 1 && tp <= 6 && !postPick.includes(tp)) postPick.push(tp);
    }
  }
  if (!postPick.length) {
    for (const ms of html.matchAll(/class=["'][^"']*rpf-verdict-selection["'][\s\S]{0,400}?trap-([1-6])\.png/gi)) {
      const tp = Number(ms[1]);
      if (tp >= 1 && tp <= 6 && !postPick.includes(tp)) postPick.push(tp);
    }
  }

  const corredores = [];
  // Cada corredor abre com <tbody class="rpb"...> e contém uma <table> interna com seu próprio <tbody>
  const blocosRpb = html.split(/<tbody(?=\s[^>]*class=["'][^"']*\brpb\b)/i).slice(1);
  for (const bloco of blocosRpb) {
    const tagTbody = bloco.slice(0, bloco.indexOf('>') + 1);
    const corpoTb = bloco;
    const mTrap = /data-trap=["']([1-6])["']/i.exec(tagTbody);
    const mMstr = /data-mstr=["'](\d+)["']/i.exec(tagTbody);
    const trap = mTrap ? Number(mTrap[1]) : null;
    const topSpeed = mMstr && Number(mMstr[1]) > 0 ? Number(mMstr[1]) : null;
    const mNome = /<a[^>]*class=["'][^"']*rpb-greyhound[^"']*["'][^>]*>([\s\S]*?)<\/a>/i.exec(corpoTb);
    const nome = mNome ? limparTextoHtml(mNome[1]) : null;
    if (!trap || !nome) continue;

    const mSeed = /(?:title="[^"]*seed[^"]*"|title='[^']*seed[^']*')[^>]*>([\s\S]*?)<\/span>/i.exec(corpoTb);
    const seedTxt = mSeed ? limparTextoHtml(mSeed[1]) : '';
    const semente = /^wide/i.test(seedTxt) ? 'W' : /^mid/i.test(seedTxt) ? 'M' : null;

    const mCom = /class=["'][^"']*rpb-one-line-comment[^"']*["'][\s\S]*?<b[^>]*>([\s\S]*?)<\/b>/i.exec(corpoTb);
    const comentario = mCom ? limparTextoHtml(mCom[1]) : null;

    const runs = [];
    const mTabForm = /<table[^>]*class=["'][^"']*recent-form[^"']*["'][\s\S]*?<tbody>([\s\S]*?)<\/tbody>/i.exec(corpoTb);
    if (mTabForm) {
      for (const mTr of mTabForm[1].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
        const tds = [];
        for (const mTd of mTr[1].matchAll(/<td([^>]*)>([\s\S]*?)<\/td>/gi)) {
          const attrs = mTd[1] || '';
          const mTitle = /title="([^"]*)"|title='([^']*)'/i.exec(attrs);
          const rawTitle = mTitle ? (mTitle[1] !== undefined ? mTitle[1] : mTitle[2]) : '';
          tds.push({
            attrs,
            title: rawTitle ? decodificarHtmlBasico(rawTitle) : '',
            html: mTd[2],
            txt: limparTextoHtml(mTd[2])
          });
        }
        if (tds.length < 15) continue;
        const mDt = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(tds[0].txt);
        if (!mDt) continue;
        const dataIso = `${mDt[3]}-${mDt[2]}-${mDt[1]}`;
        const mHoraHref = /\/greyhound-racing\/results\/[a-z0-9-]+\/(\d{2})(\d{2})\//i.exec(tds[0].html);
        const hora = mHoraHref ? `${mHoraHref[1]}:${mHoraHref[2]}` : '00:00';
        const obsBruta = tds[0].title && !/^The date/i.test(tds[0].title) ? tds[0].title : '';

        const tipo = /^H/i.test(tds[1].txt) || /hurdle/i.test(tds[1].title) ? 'H' : 'F';
        const pista = (tds[2].title && !/^The short name/i.test(tds[2].title)) ? tds[2].title : tds[2].txt;
        const mDist = /(\d{3,4})/.exec(tds[3].txt);
        const dist = mDist ? Number(mDist[1]) : null;
        const grade = tds[4].txt || null;
        const trial = !!(grade && /^T\d?$/i.test(grade));
        const trapRun = Number(tds[7].txt) >= 1 && Number(tds[7].txt) <= 6 ? Number(tds[7].txt) : null;
        const split = numVal(tds[8].txt) > 0 ? arred2(numVal(tds[8].txt)) : null;
        const bendTxt = tds[9].txt.replace(/[^1-6-]/g, '');
        const curvas = /[1-6]/.test(bendTxt) ? bendTxt : '';
        const posRun = Number(tds[10].txt) >= 1 && Number(tds[10].txt) <= 6 ? Number(tds[10].txt) : null;
        const byTxt = tds[11].txt && tds[11].txt !== '-' ? tds[11].txt : null;
        const sp = tds[13].txt && tds[13].txt !== '-' && !/^0\.00/.test(tds[13].txt) ? tds[13].txt : null;
        const od = (u && sp) ? u.odds(sp) : null;
        const calc = numVal(tds[14].txt) > 0 ? arred2(numVal(tds[14].txt)) : null;

        runs.push({
          data: dataIso,
          hora,
          pista,
          dist,
          grade,
          trial,
          tipo,
          trap: trapRun,
          pos: posRun,
          split,
          curvas,
          obs: obsBruta,
          byTxt,
          sp,
          spDec: od && od.dec > 1.05 ? arred2(od.dec) : null,
          fav: !!(od && od.fav),
          calc
        });
      }
    }

    corredores.push({ trap, nome, topSpeed, semente, comentario, runs });
  }

  return { postPick: postPick.slice(0, 3), corredores };
}

/** Enriquece corridas abertas do Reino Unido (GB) via Timeform UK (1 requisição por corrida: curvas, remarks, comentários, semente e 1-2-3). */
async function enriquecerComTimeformUk(corridasLista, caesCache, datasAlvo, agora, fnFetch, prazoMs = 0) {
  const corridasGbPendentes = corridasLista.filter((c) => {
    if (!c || c.reg !== 'GB' || !datasAlvo.has(c.dt)) return false;
    const faltaDados = (c.runners || []).some((ru) => {
      if (!ru || ru.nr || !ru.did) return false;
      const co = caesCache[String(ru.did)];
      const oficiais = ((co && co.runs) || []).filter((r) => r && !r.tr).slice(0, 5);
      return oficiais.length > 0 && !oficiais.some((r) => r.cur && r.obs);
    });
    return !c._tfOk || faltaDados;
  });
  if (!corridasGbPendentes.length) return { corridasTf: 0, caesTf: 0 };

  const htmlLista = await buscarTextoHttp('https://www.timeform.com/greyhound-racing/racecards', fnFetch);
  if (!htmlLista) return { corridasTf: 0, caesTf: 0 };

  const tfPorChave = new Map();
  for (const m of htmlLista.matchAll(/\/greyhound-racing\/racecards\/([a-z0-9-]+)\/(\d{2})(\d{2})\/(\d{4}-\d{2}-\d{2})\/(\d+)/gi)) {
    const slug = m[1], hora = `${m[2]}:${m[3]}`, dt = m[4];
    const pidCan = resolverPistaCanonicaSync(slug.replace(/-/g, ' '), 'GB').id;
    tfPorChave.set(`${pidCan}|${dt}|H:${hora}`, m[0]);
  }
  if (!tfPorChave.size) return { corridasTf: 0, caesTf: 0 };

  const paraBuscar = [];
  for (const c of corridasGbPendentes) {
    const pidCan = resolverPistaCanonicaSync(c.pista, 'GB').id;
    const rotaTf = tfPorChave.get(`${pidCan}|${c.dt}|H:${c.h}`);
    if (rotaTf) paraBuscar.push({ corrida: c, rotaTf });
  }
  if (!paraBuscar.length) return { corridasTf: 0, caesTf: 0 };

  console.log(`Enriquecendo curvas, remarks e comentários via Timeform UK para ${paraBuscar.length} corridas...`);
  let corridasTf = 0, caesTf = 0;

  await executarPool(paraBuscar.map(({ corrida: c, rotaTf }) => async () => {
    if (prazoMs > 0 && Date.now() >= prazoMs) return;
    const htmlCard = await buscarTextoHttp('https://www.timeform.com' + rotaTf, fnFetch);
    if (!htmlCard) return;
    const parsed = parsearCardTimeformHtml(htmlCard);
    if (!parsed || !parsed.corredores.length) return;

    if ((!c.pp || !c.pp.length) && parsed.postPick.length) {
      c.pp = parsed.postPick;
    }

    let casouAlgum = false;
    for (const cr of parsed.corredores) {
      const alvo = (c.runners || []).find((ru) => ru && casarNomeCaoRp(ru.n, cr.nome)) ||
                   (c.runners || []).find((ru) => ru && ru.t === cr.trap && (!cr.nome || casarNomeCaoRp(ru.n, cr.nome)));
      if (!alvo) continue;
      casouAlgum = true;
      if (cr.comentario && !alvo.com) alvo.com = cr.comentario;
      if (cr.semente && !alvo.sem) alvo.sem = cr.semente;
      if (cr.topSpeed > 0 && !(alvo.ts > 0)) alvo.ts = cr.topSpeed;
      if (alvo.did && caesCache[String(alvo.did)] && cr.runs.length > 0) {
        const nEnr = mesclarRunsRpNoCao(caesCache[String(alvo.did)], cr.runs, 'GB');
        if (nEnr > 0) caesTf++;
      }
    }
    if (casouAlgum) {
      c._tfOk = 1;
      corridasTf++;
    }
  }), 6);

  return { corridasTf, caesTf };
}

function parsearDataGbgbSync(v) {
  if (!v || typeof v !== 'string') return null;
  const s = v.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

/** Enriquece remarks oficiais de carreira (até 25 corridas + reuniões encerradas hoje/ontem) via API pública oficial da GBGB (`api.gbgb.org.uk`). */
async function enriquecerComGbgbOficial(corridasLista, resultadosLista, caesCache, datasAlvo, agora, fnFetch, prazoMs = 0) {
  const motor = obterMotorRp();
  const u = globalThis.G && globalThis.G.util ? globalThis.G.util : null;
  const gapiMod = motor && motor.greyhoundapi ? motor.greyhoundapi : null;

  const gbgbIdPorNome = new Map();
  let reunioesGbgb = 0, caesGbgb = 0;

  // 1) Reuniões encerradas hoje/ontem na GBGB: preenche `obs` ("Como correu") nos resultados oficiais e coleta `gbgbId`
  const datasResGb = Array.from(datasAlvo).sort().slice(-2);
  for (const dt of datasResGb) {
    if (prazoMs > 0 && Date.now() >= prazoMs) break;
    const temResSemObs = (resultadosLista || []).some((r) => r && r.reg === 'GB' && r.dt === dt && (r.pos || []).some((p) => p && !p.obs));
    const temCorGbDia = corridasLista.some((c) => c && c.reg === 'GB' && c.dt === dt);
    if (!temResSemObs && !temCorGbDia) continue;

    const txtPag1 = await buscarTextoHttp(`https://api.gbgb.org.uk/api/results?page=1&itemsPerPage=200&date=${dt}&race_type=race`, fnFetch, 15000, { 'Accept': 'application/json' });
    if (!txtPag1) continue;
    let json1;
    try { json1 = JSON.parse(txtPag1); } catch (e) { continue; }
    const itens = Array.isArray(json1 && json1.items) ? json1.items.slice() : [];
    const pageCount = Math.min(6, Number(json1 && json1.meta && json1.meta.pageCount) || 1);
    for (let pg = 2; pg <= pageCount; pg++) {
      const txtP = await buscarTextoHttp(`https://api.gbgb.org.uk/api/results?page=${pg}&itemsPerPage=200&date=${dt}&race_type=race`, fnFetch, 15000, { 'Accept': 'application/json' });
      if (!txtP) break;
      try {
        const jP = JSON.parse(txtP);
        if (Array.isArray(jP && jP.items)) itens.push(...jP.items);
      } catch (e) { break; }
    }

    const meetingIds = [];
    for (const it of itens) {
      if (!it) continue;
      if (it.dogName && it.dogId) gbgbIdPorNome.set(chaveNomeCaoRp(it.dogName), Number(it.dogId));
      if (it.meetingId && !meetingIds.includes(String(it.meetingId))) meetingIds.push(String(it.meetingId));
    }

    await executarPool(meetingIds.map((mid) => async () => {
      if (prazoMs > 0 && Date.now() >= prazoMs) return;
      const txtM = await buscarTextoHttp(`https://api.gbgb.org.uk/api/results/meeting/${mid}`, fnFetch, 15000, { 'Accept': 'application/json' });
      if (!txtM) return;
      let arrM;
      try { arrM = JSON.parse(txtM); } catch (e) { return; }
      const listaM = Array.isArray(arrM) ? arrM : [arrM];
      for (const mObj of listaM) {
        if (!mObj || !mObj.trackName || !Array.isArray(mObj.races)) continue;
        const pidM = resolverPistaCanonicaSync(mObj.trackName, 'GB').id;
        const dtM = parsearDataGbgbSync(mObj.meetingDate) || dt;
        reunioesGbgb++;
        for (const rc of mObj.races) {
          if (!rc || !Array.isArray(rc.traps)) continue;
          const dtRc = parsearDataGbgbSync(rc.raceDate) || dtM;
          const horaRc = rc.raceTime ? String(rc.raceTime).slice(0, 5) : null;
          const numRc = numVal(rc.raceNumber);

          const resAlvo = (resultadosLista || []).find((r) =>
            r && r.reg === 'GB' && r.dt === dtRc &&
            resolverPistaCanonicaSync(r.pista, 'GB').id === pidM &&
            ((horaRc && r.h === horaRc) || (numRc && r.num === numRc))
          );

          for (const tr of rc.traps) {
            if (!tr || !tr.dogName) continue;
            if (tr.dogId) gbgbIdPorNome.set(chaveNomeCaoRp(tr.dogName), Number(tr.dogId));
            const obsTr = typeof tr.resultComment === 'string' && tr.resultComment.trim() ? tr.resultComment.trim() : null;
            if (resAlvo && obsTr && Array.isArray(resAlvo.pos)) {
              const pAlvo = resAlvo.pos.find((p) => p && (p.t === Number(tr.trapNumber) || casarNomeCaoRp(p.n, tr.dogName)));
              if (pAlvo && !pAlvo.obs) pAlvo.obs = obsTr;
            }
          }
        }
      }
    }), 5);
  }

  // 2) Histórico individual de 25 corridas na GBGB:
  //    Prioridade 1 (sem teto): galgos UK cujas últimas 5 corridas ainda estão sem remarks (ex.: reuniões matinais encerradas ou reservas)
  //    Prioridade 2 (até 220/ciclo): galgos UK já enriquecidos nas 5 recentes via Timeform que têm histórico profundo (6..25) sem remarks
  const tier1Gb = new Map();
  const tier2Gb = new Map();
  for (const c of corridasLista) {
    if (!c || c.reg !== 'GB' || !datasAlvo.has(c.dt)) continue;
    for (const ru of (c.runners || [])) {
      if (!ru || ru.nr || !ru.did) continue;
      const gk = String(ru.did);
      if (tier1Gb.has(gk) || tier2Gb.has(gk)) continue;
      const co = caesCache[gk];
      if (!co) continue;
      const oficiais = (Array.isArray(co.runs) ? co.runs : []).filter((r) => r && !r.tr);
      if (!oficiais.length) continue;
      const rec5 = oficiais.slice(0, 5);
      const comObsRec5 = rec5.filter((r) => r && r.obs && r.obs.trim()).length;
      const comObsTot = oficiais.filter((r) => r && r.obs && r.obs.trim()).length;
      const ultRun = (co.car && co.car.ult) || (oficiais[0] && oficiais[0].dt) || null;
      const fresco = co.gbgbTs && (agora - co.gbgbTs) < TTL_RUNS_MS && (!ultRun || !co.gbgbUlt || co.gbgbUlt >= ultRun);
      if (comObsTot >= oficiais.length) continue;

      if (comObsRec5 < Math.min(rec5.length, 3)) {
        if (!fresco || comObsRec5 === 0) tier1Gb.set(gk, { co, nome: co.nome || ru.n, ultRun });
      } else if (!fresco && comObsTot < Math.min(oficiais.length, 12)) {
        tier2Gb.set(gk, { co, nome: co.nome || ru.n, ultRun });
      }
    }
  }
  const dogsGbPendentes = new Map([...tier1Gb.entries()]);
  for (const [gk, val] of tier2Gb.entries()) {
    if (dogsGbPendentes.size >= tier1Gb.size + 220) break;
    dogsGbPendentes.set(gk, val);
  }

  if (dogsGbPendentes.size > 0) {
    console.log(`Enriquecendo remarks oficiais de carreira via GBGB API para ${dogsGbPendentes.size} galgos UK...`);
    await executarPool(Array.from(dogsGbPendentes.entries()).map(([, info]) => async () => {
      if (prazoMs > 0 && Date.now() >= prazoMs) return;
      const { co, nome, ultRun } = info;
      let gbgbId = co.gbgbId || gbgbIdPorNome.get(chaveNomeCaoRp(nome)) || null;

      if (!gbgbId && nome && nome.trim().length >= 3) {
        const txtAc = await buscarTextoHttp(`https://api.gbgb.org.uk/api/dogs/autocomplete/${encodeURIComponent(nome.trim())}`, fnFetch, 12000, { 'Accept': 'application/json' });
        if (txtAc) {
          try {
            const arrAc = JSON.parse(txtAc);
            if (Array.isArray(arrAc)) {
              const candidatos = arrAc.filter((x) => x && x.dogId && casarNomeCaoRp(x.dogName, nome));
              if (candidatos.length) {
                // Em caso de homônimo antigo (ex.: 2014 vs 2026), o maior dogId sequencial da GBGB é o galgo ativo atual
                candidatos.sort((a, b) => Number(b.dogId) - Number(a.dogId));
                gbgbId = Number(candidatos[0].dogId);
              }
            }
          } catch (e) {}
        }
      }
      if (!gbgbId) return;
      co.gbgbId = gbgbId;

      const txtHist = await buscarTextoHttp(`https://api.gbgb.org.uk/api/results/dog/${gbgbId}?page=1&itemsPerPage=25`, fnFetch, 14000, { 'Accept': 'application/json' });
      if (!txtHist) return;
      let jHist;
      try { jHist = JSON.parse(txtHist); } catch (e) { return; }
      const itensDog = Array.isArray(jHist && jHist.items) ? jHist.items : [];
      if (!itensDog.length) {
        co.gbgbTs = agora;
        return;
      }

      const runsGbgb = [];
      for (const it of itensDog) {
        if (!it || !it.trackName) continue;
        const dtIso = parsearDataGbgbSync(it.raceDate);
        if (!dtIso) continue;
        const hora = it.raceTime ? String(it.raceTime).slice(0, 5) : '00:00';
        const gr = it.raceClass ? String(it.raceClass).trim() : null;
        const trial = !!(gr && /^T\d?$/i.test(gr)) || /trial/i.test(String(it.raceType || ''));
        const sp = it.SP ? String(it.SP).trim() : null;
        const od = (u && sp) ? u.odds(sp) : null;
        const gng = gapiMod && gapiMod.lerGoingGapi ? gapiMod.lerGoingGapi(it.raceGoing) : numVal(it.raceGoing);
        runsGbgb.push({
          data: dtIso,
          hora,
          pista: String(it.trackName).trim(),
          dist: numVal(it.raceDistance) ? Math.round(numVal(it.raceDistance)) : null,
          grade: gr,
          trial,
          tipo: /^hurd/i.test(String(it.raceType || '')) ? 'H' : 'F',
          trap: numVal(it.trapNumber) ? Math.round(numVal(it.trapNumber)) : null,
          pos: numVal(it.resultPosition) >= 1 && numVal(it.resultPosition) <= 6 ? Math.round(numVal(it.resultPosition)) : null,
          split: numVal(it.resultSectionalTime) > 0 ? arred2(numVal(it.resultSectionalTime)) : null,
          curvas: '',
          obs: typeof it.resultComment === 'string' ? it.resultComment.trim() : '',
          byTxt: typeof it.resultBtnDistance === 'string' && it.resultBtnDistance.trim() ? it.resultBtnDistance.trim() : null,
          outro: typeof it.winnerOr2ndName === 'string' && it.winnerOr2ndName.trim() ? it.winnerOr2ndName.trim() : null,
          tempoVenc: numVal(it.raceWinTime) > 0 ? arred2(numVal(it.raceWinTime)) : null,
          going: gng,
          peso: numVal(it.resultDogWeight) > 0 ? Math.round(numVal(it.resultDogWeight) * 10) / 10 : null,
          sp,
          spDec: od && od.dec > 1.05 ? arred2(od.dec) : null,
          fav: !!(od && od.fav),
          calc: numVal(it.resultAdjustedTime) > 0 ? arred2(numVal(it.resultAdjustedTime)) : null
        });
      }

      if (runsGbgb.length > 0) {
        mesclarRunsRpNoCao(co, runsGbgb, 'GB');
        co.gbgbTs = agora;
        co.gbgbUlt = ultRun || (co.runs && co.runs[0] && co.runs[0].dt) || null;
        caesGbgb++;
      }
    }), 6);
  }

  return { reunioesGbgb, caesGbgb };
}

function parsearDataGri(s) {
  const m = /^(\d{1,2})-([A-Za-z]{3})-(\d{2,4})$/.exec(String(s || '').trim());
  if (!m) return null;
  const dia = m[1].padStart(2, '0');
  const mes = MESES_CURTOS_EN[m[2].toLowerCase()];
  if (!mes) return null;
  const ano = m[3].length === 2 ? ('20' + m[3]) : m[3];
  return `${ano}-${mes}-${dia}`;
}

function formatarByGri(s) {
  if (!s || typeof s !== 'string') return null;
  let p = s.split('/')[0].trim();
  if (!p || p === '-' || /^dis/i.test(p)) return p && /^dis/i.test(p) ? 'dist' : null;
  if (/^sh$/i.test(p)) return 'shd';
  if (/^(hd|nk|shd)$/i.test(p)) return p.toLowerCase();
  p = p.replace(/L$/i, '').trim();
  const m = /^(\d+)(?:\.(25|50?|75|00?))?$/.exec(p);
  if (m) {
    const intP = Number(m[1]);
    const dec = m[2] || '';
    const frac = dec === '25' ? '¼' : (dec === '5' || dec === '50') ? '½' : dec === '75' ? '¾' : '';
    return (intP > 0 ? String(intP) : '') + frac || null;
  }
  return p || null;
}

/** Faz o parse da ficha oficial da Greyhound Racing Ireland (`grireland.ie/.../greyhound-details/?gid=...`),
    extraindo histórico completo de carreira + trials com `curvas` (4 curvas), `obs` (`Rem`), `split`, `going`, `calc` e `semente`. */
function parsearFichaGriHtml(html) {
  if (!html || typeof html !== 'string') return { semente: null, runs: [] };
  const motor = obterMotorRp();
  const u = globalThis.G && globalThis.G.util ? globalThis.G.util : null;
  const gapiMod = motor && motor.greyhoundapi ? motor.greyhoundapi : null;

  const runs = [];
  let sementeRecente = null;

  for (const mTr of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const tds = [];
    for (const mTd of mTr[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)) {
      tds.push({ html: mTd[1], txt: limparTextoHtml(mTd[1]) });
    }
    if (tds.length < 18) continue;
    const dtIso = parsearDataGri(tds[0].txt);
    if (!dtIso) continue;

    const wtLbs = numVal(tds[1].txt);
    const pesoKg = (wtLbs !== null && wtLbs >= 40 && wtLbs <= 110) ? Math.round(wtLbs * 0.45359237 * 10) / 10 : null;

    const mDist = /^(\d{3,4})\s*([A-Za-z])?$/.exec(tds[2].txt);
    const jardas = mDist ? Number(mDist[1]) : null;
    const distM = jardas ? Math.round(jardas * 0.9144) : null;
    const sufDist = mDist && mDist[2] ? mDist[2].toUpperCase() : 'R';
    const trial = sufDist === 'T';
    const tipo = sufDist === 'H' ? 'H' : 'F';

    const mTrapImg = /alt=["']Trap\s*([1-6])["']|\/([1-6])_small\.gif/i.exec(tds[3].html);
    const trap = mTrapImg ? Number(mTrapImg[1] || mTrapImg[2]) : (Number(tds[3].txt) >= 1 && Number(tds[3].txt) <= 6 ? Number(tds[3].txt) : null);

    const split = numVal(tds[4].txt) > 0 ? arred2(numVal(tds[4].txt)) : null;
    const bendLimpo = tds[5].txt.replace(/[^1-6-]/g, '');
    const curvas = /[1-6]/.test(bendLimpo) && bendLimpo.length >= 2 ? bendLimpo : '';
    const pos = Number(tds[6].txt) >= 1 && Number(tds[6].txt) <= 6 ? Number(tds[6].txt) : null;
    const byTxt = formatarByGri(tds[7].txt);
    const outro = tds[8].txt || null;
    const mDogs = /^([1-6])D$/i.exec(tds[9].txt);
    const nDogsTrial = mDogs ? Number(mDogs[1]) : null;
    const tempoVenc = numVal(tds[10].txt) > 0 && numVal(tds[10].txt) < 90 ? arred2(numVal(tds[10].txt)) : null;
    const gng = gapiMod && gapiMod.lerGoingGapi ? gapiMod.lerGoingGapi(tds[11].txt) : null;
    const obs = tds[12].txt || '';
    const spBruto = tds[13].txt ? tds[13].txt.replace(/^EVS$/i, 'Evs') : null;
    const od = (u && spBruto) ? u.odds(spBruto) : null;
    const codPista = tds[14].txt.toUpperCase();
    const pista = MAPA_PISTAS_GRI[codPista] || tds[14].txt;
    const estNum = numVal(tds[15].txt.replace(/\*/g, ''));
    const calc = (estNum !== null && estNum > 0 && estNum < 90) ? arred2(estNum) : null;

    const seedCod = tds[16].txt.toUpperCase();
    if (!sementeRecente && (seedCod === 'W' || seedCod === 'M')) sementeRecente = seedCod;

    let grade = tds[17].txt || null;
    if (trial) {
      grade = nDogsTrial ? ('T' + nDogsTrial) : 'T';
    } else if (!grade && tds[18] && tds[18].txt) {
      grade = tds[18].txt;
    }

    if (!pista) continue;
    runs.push({
      data: dtIso,
      hora: '00:00',
      pista,
      dist: distM,
      grade,
      trial,
      tipo,
      trap,
      pos,
      split,
      curvas,
      obs,
      byTxt,
      outro,
      tempoVenc,
      going: gng !== null ? gng : null,
      peso: pesoKg,
      sp: od ? spBruto : null,
      spDec: od && od.dec > 1.05 ? arred2(od.dec) : null,
      fav: !!(od && od.fav),
      calc
    });
  }

  return { semente: sementeRecente, runs: runs.slice(0, MAX_RUNS_POR_CAO) };
}

/** Enriquece galgos ativos da Irlanda (IE) direto na Greyhound Racing Ireland (`grireland.ie` — curvas + remarks + trials). */
async function enriquecerComGriIrlanda(corridasLista, caesCache, datasAlvo, agora, fnFetch, prazoMs = 0) {
  const dogsIePendentes = new Map();
  for (const c of corridasLista) {
    if (!c || c.reg !== 'IE' || !datasAlvo.has(c.dt)) continue;
    for (const ru of (c.runners || [])) {
      if (!ru || ru.nr || !ru.did) continue;
      const gk = String(ru.did);
      const co = caesCache[gk];
      if (!co) continue;
      const oficiais = (Array.isArray(co.runs) ? co.runs : []).filter((r) => r && !r.tr);
      const comCurEObs = oficiais.filter((r) => r && r.cur && r.obs).length;
      const ultRun = (co.car && co.car.ult) || (oficiais[0] && oficiais[0].dt) || null;
      const fresco = co.griTs && (agora - co.griTs) < TTL_RUNS_MS && (!ultRun || !co.griUlt || co.griUlt >= ultRun);
      const metaMin = Math.min(oficiais.length, 8);
      if (fresco && (oficiais.length > 0 && comCurEObs >= metaMin)) continue;
      if (oficiais.length >= 3 && comCurEObs >= oficiais.length) continue;

      if (!dogsIePendentes.has(gk)) {
        dogsIePendentes.set(gk, { co, nome: co.nome || ru.n, ultRun, runnersCard: [ru] });
      } else {
        dogsIePendentes.get(gk).runnersCard.push(ru);
      }
    }
  }

  if (!dogsIePendentes.size) return { caesGri: 0 };
  console.log(`Enriquecendo curvas, remarks e trials via GRI Irlanda para ${dogsIePendentes.size} galgos IE...`);
  let caesGri = 0;

  await executarPool(Array.from(dogsIePendentes.values()).map((info) => async () => {
    if (prazoMs > 0 && Date.now() >= prazoMs) return;
    const nomeLimpo = String(info.nome || '').replace(/\s+\([A-Z]+\)\s*$/i, '').trim();
    if (nomeLimpo.length < 2) return;
    const url = `https://www.grireland.ie/results/greyhound-search/greyhound-details/?gid=${encodeURIComponent(nomeLimpo.toUpperCase())}`;
    const html = await buscarTextoHttp(url, fnFetch, 16000);
    if (!html) return;
    const parsed = parsearFichaGriHtml(html);
    if (parsed.semente) {
      for (const ru of info.runnersCard) {
        if (!ru.sem) ru.sem = parsed.semente;
      }
    }
    if (parsed.runs.length > 0) {
      mesclarRunsRpNoCao(info.co, parsed.runs, 'IE');
      info.co.griTs = agora;
      info.co.griUlt = info.ultRun || (info.co.runs && info.co.runs[0] && info.co.runs[0].dt) || null;
      caesGri++;
    } else {
      info.co.griTs = agora;
    }
  }), 6);

  return { caesGri };
}

/** Pipeline unificado de enriquecimento UK/IE: tenta Racing Post RSC e complementa automaticamente com Timeform UK + GBGB API + GRI Irlanda. */
async function enriquecerCurvasERemarksUkIe(corridasLista, resultadosLista, caesCache, datasAlvo, agora, fnFetch, prazoMs = 0) {
  const resRp = await enriquecerComRacingPost(corridasLista, caesCache, datasAlvo, agora, fnFetch, prazoMs);
  const resTf = await enriquecerComTimeformUk(corridasLista, caesCache, datasAlvo, agora, fnFetch, prazoMs);
  const resGb = await enriquecerComGbgbOficial(corridasLista, resultadosLista, caesCache, datasAlvo, agora, fnFetch, prazoMs);
  const resIe = await enriquecerComGriIrlanda(corridasLista, caesCache, datasAlvo, agora, fnFetch, prazoMs);
  return {
    corridasRp: resRp.corridasRp,
    caesRp: resRp.caesRp,
    duplicatasLimpas: resRp.duplicatasLimpas,
    corridasTf: resTf.corridasTf,
    caesTf: resTf.caesTf,
    reunioesGbgb: resGb.reunioesGbgb,
    caesGbgb: resGb.caesGbgb,
    caesGri: resIe.caesGri
  };
}

async function executarSincronizacao(opc = {}) {
  const apiKey = (opc.apiKey || process.env.GREYHOUNDAPI_KEY || '').trim();
  if (!apiKey) {
    const err = new Error('Variável de ambiente GREYHOUNDAPI_KEY não configurada.');
    err.codigoSaida = 1;
    throw err;
  }

  const destino = opc.saida || SAIDA_PADRAO;
  const inicioRealMs = Date.now();
  const agora = typeof opc.agora === 'number' ? opc.agora : inicioRealMs;
  const limiteCaes = typeof opc.limiteCaes === 'number' && opc.limiteCaes > 0 ? opc.limiteCaes : Infinity;
  const maxRunsNovos = typeof opc.maxRunsNovos === 'number' && opc.maxRunsNovos >= 0 ? opc.maxRunsNovos : 800;
  const prazoGapiMs = opc.agora ? 0 : (inicioRealMs + ORCAMENTO_GAPI_MS);
  const prazoTotalMs = opc.agora ? 0 : (inicioRealMs + ORCAMENTO_TOTAL_MS);
  const cliente = criarCliente(apiKey, opc.fetch);

  // Carrega cache anterior (se existir)
  let anterior = null;
  if (fs.existsSync(destino)) {
    try {
      anterior = JSON.parse(fs.readFileSync(destino, 'utf8'));
    } catch (e) {
      anterior = null;
    }
  }

  const pistasCache = Object.assign({}, (anterior && anterior.pistas) || {});
  const treinadoresCache = Object.assign({}, (anterior && anterior.treinadores) || {});
  const caesCache = Object.assign({}, (anterior && anterior.caes) || {});
  const corridasAntPorRid = Object.create(null);
  ((anterior && anterior.corridas) || []).forEach((c) => { if (c && c.rid) corridasAntPorRid[String(c.rid)] = c; });
  const resAntPorData = Object.create(null);
  ((anterior && anterior.resultados) || []).forEach((r) => {
    if (!r || !r.dt) return;
    if (!resAntPorData[r.dt]) resAntPorData[r.dt] = [];
    resAntPorData[r.dt].push(r);
  });

  const hojeUk = dataIsoLondres(agora).data;
  const ontemUk = somarDiasIso(hojeUk, -1);
  const d2Uk = somarDiasIso(hojeUk, -2);
  const d3Uk = somarDiasIso(hojeUk, -3);
  const amanhaUk = somarDiasIso(hojeUk, 1);
  const datasResultados = [d3Uk, d2Uk, ontemUk, hojeUk];
  const datasCorridasRetidas = new Set([ontemUk, hojeUk, amanhaUk]);

  // 1) Racecards de hoje + próximos (GB, IE e AU)
  const rawCardsPorRid = new Map();
  const falhasCards = [];
  for (const reg of ['GB', 'IE', 'AU']) {
    for (const ep of [`/racecards/today?region=${reg}`, `/racecards/upcoming?region=${reg}`]) {
      try {
        const lista = await cliente.paginar(ep);
        for (const rc of lista) {
          if (rc && rc.race_id) rawCardsPorRid.set(String(rc.race_id), rc);
        }
      } catch (e) {
        if (e && e.fatal) throw e;
        falhasCards.push(`${ep}: ${e.message}`);
        console.warn(`Aviso racecards ${ep}: ${e.message}`);
      }
    }
  }

  // 2) Resultados de hoje + últimos 3 dias (GB e IE), reaproveitando dias antigos já consolidados
  const resultadosPorRid = new Map();
  const mapaCorridasPassadas = Object.create(null);
  function registrarCampoPassado(race) {
    if (!race || !race.race_id || !race.result || !Array.isArray(race.result.positions)) return;
    const rk = String(race.race_id);
    if (!mapaCorridasPassadas[rk]) mapaCorridasPassadas[rk] = { pos: Object.create(null) };
    for (const p of race.result.positions) {
      if (!p || !p.dog_id || !(numVal(p.position) >= 1)) continue;
      mapaCorridasPassadas[rk].pos[String(p.dog_id)] = {
        pos: Math.round(numVal(p.position)),
        c: numVal(p.adjusted_time_s) > 0 ? arred2(numVal(p.adjusted_time_s)) : null,
        rt: numVal(p.run_time_s) > 0 ? arred2(numVal(p.run_time_s)) : null
      };
    }
  }

  for (const dt of datasResultados) {
    const ehPassadoFechado = (dt === d2Uk || dt === d3Uk);
    const cacheDia = resAntPorData[dt] || [];
    if (ehPassadoFechado && cacheDia.length >= 10) {
      for (const r of cacheDia) resultadosPorRid.set(String(r.rid), r);
      continue;
    }
    const regsDia = (dt === hojeUk || dt === ontemUk) ? ['GB', 'IE', 'AU'] : ['GB', 'IE'];
    for (const reg of regsDia) {
      // Na Austrália (UTC+8 a UTC+11), /results/today avança para amanhaUk a partir das 16h UTC; por isso usa data explícita + /results/today!
      const epsRes = (dt === hojeUk && reg === 'AU')
        ? [`/results?region=AU&date_from=${dt}&date_to=${dt}`, `/results/today?region=AU`]
        : [dt === hojeUk ? `/results/today?region=${reg}` : `/results?region=${reg}&date_from=${dt}&date_to=${dt}`];
      for (const ep of epsRes) {
        try {
          const lista = await cliente.paginar(ep);
          for (const race of lista) {
            registrarCampoPassado(race);
            const enx = enxugarResultadoCorrida(race);
            if (enx) resultadosPorRid.set(String(enx.rid), enx);
          }
        } catch (e) {
          if (e && e.fatal) throw e;
          console.warn(`Aviso results ${dt} ${reg}: ${e.message}`);
          // preserva cache anterior desse dia se a chamada falhou
          for (const r of cacheDia) {
            if (r.reg === reg && !resultadosPorRid.has(String(r.rid))) resultadosPorRid.set(String(r.rid), r);
          }
        }
      }
    }
  }

  // Monta lista consolidada de corridas: preserva todas as corridas da janela retida (ontem, hoje e amanhã)
  // para não perder cards encerrados quando a Austrália vira o dia antes de Londres!
  const corridasFinaisPorRid = new Map();
  for (const rid of Object.keys(corridasAntPorRid)) {
    const cAnt = corridasAntPorRid[rid];
    if (cAnt && datasCorridasRetidas.has(cAnt.dt) && Array.isArray(cAnt.runners) && cAnt.runners.length > 0) {
      const copia = Object.assign({}, cAnt);
      const resAnt = resultadosPorRid.get(rid);
      if (resAnt) {
        copia.st = 'complete';
        if (!copia.pr && resAnt.pr) copia.pr = resAnt.pr;
        if (!copia.gng && resAnt.gng) copia.gng = resAnt.gng;
      }
      corridasFinaisPorRid.set(rid, copia);
    }
  }
  // Aplica todas as corridas frescas de hoje + próximos (preservando enriquecimento RP do cache!)
  for (const [rid, rc] of rawCardsPorRid.entries()) {
    const dh = extrairDataHoraLocal(rc);
    if (!dh.dt || !dh.h || !datasCorridasRetidas.has(dh.dt)) continue;
    const ant = corridasAntPorRid[rid] || null;
    const antRunnerPorTrap = Object.create(null);
    if (ant && Array.isArray(ant.runners)) {
      ant.runners.forEach((ar) => { if (ar && ar.t) antRunnerPorTrap[ar.t] = ar; });
    }
    const runners = Array.isArray(rc.runners) ? rc.runners.map((ru) => {
      const enx = enxugarRunnerCard(ru);
      if (!enx) return null;
      const ar = antRunnerPorTrap[enx.t];
      if (ar && (!ar.did || ar.did === enx.did)) {
        if (ar.rpDid) enx.rpDid = ar.rpDid;
        if (ar.com) enx.com = ar.com;
        if (ar.sem) enx.sem = ar.sem;
        if (ar.ts) enx.ts = ar.ts;
        if (ar.spRp) enx.spRp = ar.spRp;
        if (ar.spRpD) enx.spRpD = ar.spRpD;
      }
      return enx;
    }).filter(Boolean) : [];
    const resCor = resultadosPorRid.get(rid) || null;
    const grCor = rc.grade ? String(rc.grade).trim() : null;
    const ativosFresh = runners.filter((r) => r && !r.nr);
    const hpUniforme1 = ativosFresh.length >= 3 && ativosFresh.every((r) => r.hpM === 1);
    const antAtivos = ant && Array.isArray(ant.runners) ? ant.runners.filter((r) => r && !r.nr) : [];
    const antUniforme1 = antAtivos.length >= 3 && antAtivos.every((r) => r.hpM === 1);
    const antTemHpReal = !antUniforme1 && antAtivos.some((r) => typeof r.hpM === 'number' && r.hpM > 0);
    if (hpUniforme1) {
      if (antTemHpReal) {
        for (const r of runners) {
          const ar = antRunnerPorTrap[r.t];
          r.hpM = (ar && typeof ar.hpM === 'number' && ar.hpM >= 0) ? ar.hpM : null;
        }
      } else {
        let recuperouDeRes = false;
        if (resCor && Array.isArray(resCor.pos) && resCor.pos.length) {
          const gngNum = Number(String(resCor.gng || rc.going || '0').replace(/[^0-9.+-]/g, '')) || 0;
          const gngS = gngNum / 100;
          const mapRec = Object.create(null);
          let temPositivo = false;
          for (const pr of resCor.pos) {
            if (pr && pr.t && pr.c > 0 && pr.rt > 0) {
              const mRec = Math.round((pr.c - pr.rt - gngS) / 0.08) || 0;
              if (mRec >= 0 && mRec <= 60) {
                mapRec[pr.t] = mRec;
                if (mRec > 0) temPositivo = true;
              }
            }
          }
          if (temPositivo) {
            for (const r of runners) {
              r.hpM = Object.prototype.hasOwnProperty.call(mapRec, r.t) ? mapRec[r.t] : null;
            }
            recuperouDeRes = true;
          }
        }
        if (!recuperouDeRes) {
          for (const r of runners) r.hpM = null;
        }
      }
    }
    const temHpRunnerReal = runners.some((r) => typeof r.hpM === 'number' && r.hpM > 0);
    const ehHpObj = !!(rc.is_handicap || /^HP\b/i.test(grCor || '') || temHpRunnerReal || (ant && ant.hp));
    const objCor = {
      rid: rc.race_id,
      rpId: ant && ant.rpId ? ant.rpId : null,
      reg: rc.region || (rc.track && rc.track.region) || 'GB',
      trId: rc.track && rc.track.track_id ? rc.track.track_id : null,
      pista: rc.track && rc.track.name ? String(rc.track.name).trim() : '',
      dt: dh.dt,
      h: dh.h,
      utc: rc.scheduled_start && rc.scheduled_start.utc ? rc.scheduled_start.utc : null,
      num: numVal(rc.race_number) ? Math.round(numVal(rc.race_number)) : null,
      gr: grCor,
      d: numVal(rc.distance_m) ? Math.round(numVal(rc.distance_m)) : null,
      tp: /^hurd/i.test(String(rc.race_type || '')) ? 'H' : 'F',
      hp: ehHpObj ? 1 : 0,
      gng: (typeof rc.going === 'string' && rc.going.trim()) ? rc.going.trim() : (resCor ? resCor.gng : null),
      pr: resCor ? resCor.pr : (ant ? ant.pr : null),
      pp: ant && ant.pp ? ant.pp : null,
      nap: ant && ant.nap ? ant.nap : 0,
      _rpOk: ant && ant._rpOk ? 1 : 0,
      _tfOk: ant && ant._tfOk ? 1 : 0,
      st: resCor ? 'complete' : (rc.status || 'scheduled'),
      w: enxugarClima(rc.weather) || (ant ? ant.w : null),
      mkt: ant && ant.mkt ? ant.mkt : null,
      h2h: [],
      runners: runners.length ? runners : (ant && ant.runners ? ant.runners : [])
    };
    corridasFinaisPorRid.set(rid, objCor);
  }

  // Se hoje falhou completamente em ambos GB e IE, preserva corridas de hoje do cache anterior
  const hojeNovas = Array.from(corridasFinaisPorRid.values()).filter((c) => c.dt === hojeUk);
  if (hojeNovas.length === 0 && falhasCards.length >= 2) {
    for (const rid of Object.keys(corridasAntPorRid)) {
      const cAnt = corridasAntPorRid[rid];
      if (cAnt && cAnt.dt === hojeUk) corridasFinaisPorRid.set(rid, Object.assign({}, cAnt));
    }
  }

  const corridasLista = Array.from(corridasFinaisPorRid.values());
  const resultadosLista = Array.from(resultadosPorRid.values());

  // 3) Coleta conjuntos únicos de pistas, treinadores e galgos ativos em 3 níveis estritos de prioridade:
  //    Nível 1: Reino Unido e Irlanda (GB/IE) de hoje/amanhã (corridas abertas primeiro, depois encerradas)
  //    Nível 2: Austrália (AU) abertas/futuras (ordenadas por largada)
  //    Nível 3: Austrália (AU) já encerradas de hoje+
  const trackIdsAtivos = new Map(); // track_id -> { nome, reg }
  const trainerIdsUkIe = new Set();
  const trainerIdsAus = new Set();
  const dogIdsAtivos = new Set(); // todos os cães em corridas retidas (hoje + próximos + ontem)
  const dogIdsTier1UkIe = new Set();
  const dogIdsTier2AusAb = new Set();
  const dogIdsTier3AusEnc = new Set();

  const corridasOrdenadasPrio = corridasLista.slice().sort((a, b) => {
    const aAb = a.st !== 'complete' ? 0 : 1;
    const bAb = b.st !== 'complete' ? 0 : 1;
    if (aAb !== bAb) return aAb - bAb;
    return String(a.dt || '').localeCompare(String(b.dt || '')) || String(a.h || '').localeCompare(String(b.h || ''));
  });

  for (const c of corridasOrdenadasPrio) {
    if (c.trId && c.pista) trackIdsAtivos.set(String(c.trId), { nome: c.pista, reg: c.reg });
    const ehUkIe = c.reg === 'GB' || c.reg === 'IE';
    const ehAberta = c.st !== 'complete';
    for (const ru of (c.runners || [])) {
      if (ru.did) {
        const dk = String(ru.did);
        dogIdsAtivos.add(dk);
        if (c.dt >= hojeUk) {
          if (ehUkIe) dogIdsTier1UkIe.add(dk);
          else if (ehAberta) dogIdsTier2AusAb.add(dk);
          else dogIdsTier3AusEnc.add(dk);
        }
      }
      if (ru.trId && c.dt >= hojeUk) {
        const tk = String(ru.trId);
        if (ehUkIe) trainerIdsUkIe.add(tk);
        else if (ehAberta || treinadoresCache[tk]) trainerIdsAus.add(tk);
      }
    }
  }
  const trainerIdsAtivos = new Set([...trainerIdsUkIe, ...trainerIdsAus]);
  const dogIdsHoje = new Set([...dogIdsTier1UkIe, ...dogIdsTier2AusAb, ...dogIdsTier3AusEnc]);
  for (const r of resultadosLista) {
    if (r.trId && r.pista && !trackIdsAtivos.has(String(r.trId))) {
      trackIdsAtivos.set(String(r.trId), { nome: r.pista, reg: r.reg });
    }
  }

  // 4) Track stats (/tracks/{id}/stats) — renova 1x a cada 24h
  const tarefasPistas = [];
  for (const [tid, info] of trackIdsAtivos.entries()) {
    const ant = pistasCache[tid];
    if (ant && ant.ts && (agora - ant.ts) < TTL_PISTA_MS && Array.isArray(ant.dists) && ant.dists.length > 0) continue;
    tarefasPistas.push(async () => {
      try {
        const j = await cliente.get(`/tracks/${tid}/stats`);
        const d = j && j.data ? j.data : null;
        if (!d || !Array.isArray(d.trap_stats)) return;
        const maxTpPista = info.reg === 'AU' ? 8 : 6;
        const dists = d.trap_stats
          .filter((x) => x && x.distance_m > 0 && x.races >= 10 && Array.isArray(x.traps))
          .map((x) => ({
            d: Math.round(x.distance_m),
            n: Math.round(x.races),
            t: x.traps.filter((tp) => tp && tp.trap >= 1 && tp.trap <= maxTpPista)
              .map((tp) => [tp.trap, Math.round(tp.wins || 0), arred2(numVal(tp.win_pct) || 0)])
          }));
        pistasCache[tid] = {
          id: Number(tid),
          nome: d.name || info.nome,
          reg: info.reg,
          ts: agora,
          dists
        };
      } catch (e) {
        console.warn(`Aviso track stats ${info.nome}: ${e.message}`);
      }
    });
  }
  await executarPool(tarefasPistas, CONCORRENCIA);

  // 5) Trainer stats (/trainers/{id}) — renova 1x a cada 24h (100% UK/IE + até 200 treinadores AUS novos por ciclo)
  const tarefasTreinadores = [];
  let trAusNovos = 0;
  for (const trId of trainerIdsAtivos) {
    const ant = treinadoresCache[trId];
    if (ant && ant.ts && (agora - ant.ts) < TTL_TREINADOR_MS) continue;
    if (!trainerIdsUkIe.has(trId)) {
      if (maxRunsNovos === 0 || trAusNovos >= 200) continue;
      trAusNovos++;
    }
    tarefasTreinadores.push(async () => {
      try {
        const j = await cliente.get(`/trainers/${trId}`);
        const d = j && j.data ? j.data : null;
        if (!d || !d.stats) return;
        const porPista = {};
        (Array.isArray(d.stats.by_track) ? d.stats.by_track : []).slice(0, 12).forEach((bt) => {
          if (bt && bt.track && bt.runners > 0) {
            porPista[bt.track] = [Math.round(bt.wins || 0), Math.round(bt.runners)];
          }
        });
        treinadoresCache[trId] = {
          id: Number(trId),
          nome: d.name || '',
          ts: agora,
          r12: Math.round(d.stats.runners_12m || 0),
          w12: Math.round(d.stats.wins_12m || 0),
          p12: arred2(numVal(d.stats.win_pct_12m) || 0),
          pistas: porPista
        };
      } catch (e) {
        console.warn(`Aviso trainer ${trId}: ${e.message}`);
      }
    });
  }
  await executarPool(tarefasTreinadores, CONCORRENCIA);

  // 6) Mercado Betfair Exchange (/races/{id}/market) para todas as corridas de hoje/amanhã (GB, IE e AU)
  const tarefasMercado = [];
  for (const c of corridasLista) {
    if (c.dt < hojeUk) continue;
    if (maxRunsNovos === 0 && c.reg === 'AU') continue;
    const iniMs = c.utc ? Date.parse(c.utc) : 0;
    const jaTemBf = !!(c.mkt && c.mkt.r && Object.keys(c.mkt.r).length >= 2);
    const encerrada = c.st === 'complete';
    if (encerrada && jaTemBf) continue;
    const perto = iniMs > 0 && (iniMs - agora) <= 120 * 60000 && (iniMs - agora) >= -60 * 60000;
    const futuraAberta = !encerrada && (!iniMs || (iniMs - agora) > 120 * 60000);
    const pendenteSemBf = (c.st === 'results_pending' || encerrada) && !jaTemBf;
    const ttlMktMs = perto ? 15 * 60000 : 90 * 60000;
    const mercadoVelho = !c.mkt || !c.mkt.ts || (agora - c.mkt.ts) >= ttlMktMs;
    if (!perto && !futuraAberta && !pendenteSemBf) continue;
    if (jaTemBf && !mercadoVelho) continue;

    tarefasMercado.push(async () => {
      try {
        const j = await cliente.get(`/races/${c.rid}/market`);
        const d = j && j.data ? j.data : null;
        if (!d || !Array.isArray(d.runners)) return;
        const mapaR = {};
        for (const rn of d.runners) {
          if (!rn || !rn.trap || !rn.betfair) continue;
          const b = numVal(rn.betfair.back_price);
          const l = numVal(rn.betfair.lay_price);
          if ((b !== null && b > 1.05) || (l !== null && l > 1.05)) {
            mapaR[String(rn.trap)] = [b > 1.05 ? arred2(b) : null, l > 1.05 ? arred2(l) : null];
          }
        }
        const volMkt = numVal(d.total_market_value);
        if (Object.keys(mapaR).length > 0) {
          c.mkt = {
            id: d.betfair_market_id || null,
            ts: agora,
            vol: volMkt !== null && volMkt > 0 ? Math.round(volMkt) : null,
            r: mapaR
          };
        }
      } catch (e) {
        console.warn(`Aviso market ${c.pista} ${c.h}: ${e.message}`);
      }
    });
  }
  await executarPool(tarefasMercado, CONCORRENCIA);

  // 7) Perfis em lote (/dogs/search?ids=...) — 50 galgos por chamada!
  const listaDogsHoje = Array.from(dogIdsHoje).slice(0, limiteCaes);
  const dogsPrecisaPerfil = listaDogsHoje.filter((did) => {
    const ant = caesCache[did];
    return !ant || !ant.profTs || (agora - ant.profTs) >= TTL_PERFIL_MS || !ant.car;
  });

  const chunksPerfil = [];
  for (let i = 0; i < dogsPrecisaPerfil.length; i += 50) {
    chunksPerfil.push(dogsPrecisaPerfil.slice(i, i + 50));
  }
  await executarPool(chunksPerfil.map((chunk) => async () => {
    try {
      const j = await cliente.get(`/dogs/search?ids=${chunk.join('-')}`);
      const arr = j && Array.isArray(j.data) ? j.data : [];
      for (const dg of arr) {
        if (!dg || !dg.dog_id) continue;
        const k = String(dg.dog_id);
        const ant = caesCache[k] || { id: dg.dog_id, runs: [] };
        const car = dg.career && typeof dg.career === 'object' ? {
          r: Math.round(dg.career.total_races || 0),
          w: Math.round(dg.career.total_wins || 0),
          p: arred2(numVal(dg.career.win_pct) || 0),
          ult: dg.career.last_run || null,
          dUlt: numVal(dg.career.days_since_last_run) !== null ? Math.round(numVal(dg.career.days_since_last_run)) : null,
          gr: (Array.isArray(dg.career.by_grade) ? dg.career.by_grade : [])
            .filter((g) => g && g.grade && g.races > 0)
            .map((g) => [String(g.grade), Math.round(g.races), Math.round(g.wins || 0)])
        } : (ant.car || null);

        caesCache[k] = Object.assign({}, ant, {
          id: dg.dog_id,
          nome: dg.name || ant.nome || '',
          sex: dg.sex || ant.sex || null,
          cor: dg.colour || ant.cor || null,
          nasc: typeof dg.born === 'string' && /^\d{4}-\d{2}-\d{2}/.test(dg.born) ? dg.born.slice(0, 10) : (ant.nasc || null),
          cio: typeof dg.season === 'string' ? dg.season.trim() : (ant.cio || ''),
          pai: dg.sire || ant.pai || null,
          mae: dg.dam || ant.mae || null,
          car: car,
          profTs: agora
        });
      }
    } catch (e) {
      console.warn(`Aviso dogs/search lote (${chunk.length}): ${e.message}`);
    }
  }), CONCORRENCIA);

  // Completa metadados básicos (dono, treinador) de cada runner no cache de cães
  for (const c of corridasLista) {
    for (const ru of (c.runners || [])) {
      if (!ru.did) continue;
      const k = String(ru.did);
      if (!caesCache[k]) caesCache[k] = { id: ru.did, nome: ru.n, runs: [] };
      if (ru.dono) caesCache[k].dono = ru.dono;
      if (ru.tr) caesCache[k].tr = ru.tr;
      if (ru.trId) caesCache[k].trId = ru.trId;
      if (!caesCache[k].nome && ru.n) caesCache[k].nome = ru.n;
      if (!caesCache[k].sex && ru.sex) caesCache[k].sex = ru.sex;
      if (!caesCache[k].cor && ru.cor) caesCache[k].cor = ru.cor;
      if (!caesCache[k].nasc && ru.nasc) caesCache[k].nasc = ru.nasc;
      if (!caesCache[k].pai && ru.pai) caesCache[k].pai = ru.pai;
      if (!caesCache[k].mae && ru.mae) caesCache[k].mae = ru.mae;
    }
  }

  console.log(`Cards: ${corridasLista.length} | Resultados (4d): ${resultadosLista.length} | Pistas novas: ${tarefasPistas.length} | Treinadores novos: ${tarefasTreinadores.length} | Mercados BF: ${tarefasMercado.length} | Perfis lote: ${chunksPerfil.length} (req=${cliente.stats().chamadas})`);

  // 8) Histórico completo de carreira (/results?dog_id=...&limit=25) — somente para galgos novos ou que correram de novo!
  //    Garante 100% de UK/IE (Tier 1) primeiro, depois AU abertas (Tier 2) até MAX_RUNS_NOVOS_CICLO e respeitando o orçamento de tempo!
  const MAX_RUNS_NOVOS_CICLO = isFinite(limiteCaes) ? limiteCaes : maxRunsNovos;
  let runsBuscados = 0, runsReaproveitados = 0, runsAdiadosOrcamento = 0;
  const tarefasRuns = [];
  for (const did of listaDogsHoje) {
    const cObj = caesCache[did];
    const runsAnt = cObj && Array.isArray(cObj.runs) ? cObj.runs : [];
    const ultRunCache = runsAnt.length ? runsAnt[0].dt : null;
    const ultRunPerfil = cObj && cObj.car && cObj.car.ult ? cObj.car.ult : null;
    const temCorridaNova = !!(ultRunPerfil && (!ultRunCache || ultRunPerfil > ultRunCache));
    const expirado = !cObj || !cObj.runsTs || (agora - cObj.runsTs) >= TTL_RUNS_MS;
    const totalCarreira = cObj && cObj.car && typeof cObj.car.r === 'number' ? cObj.car.r : null;
    if (totalCarreira === 0) {
      if (cObj) { cObj.runs = []; cObj.runsTs = agora; }
      runsReaproveitados++;
      continue;
    }
    const precisaBuscar = (!runsAnt.length && (totalCarreira === null || totalCarreira > 0)) || temCorridaNova || expirado;

    if (!precisaBuscar) {
      runsReaproveitados++;
      continue;
    }
    // Nunca pula galgos de UK/IE por teto numérico (a menos que --max-novos menor seja passado explicitamente), mas limita backfill AU por ciclo!
    const tetoAtingido = tarefasRuns.length >= MAX_RUNS_NOVOS_CICLO;
    if (tetoAtingido && (!dogIdsTier1UkIe.has(did) || typeof opc.maxRunsNovos === 'number')) {
      continue;
    }

    tarefasRuns.push(async () => {
      if (prazoGapiMs > 0 && Date.now() >= prazoGapiMs) {
        runsAdiadosOrcamento++;
        return;
      }
      try {
        const j = await cliente.get(`/results?dog_id=${did}&limit=${MAX_RUNS_POR_CAO}`);
        const races = j && Array.isArray(j.data) ? j.data : [];
        const novosRuns = [];
        for (const race of races) {
          registrarCampoPassado(race);
          const rn = extrairRunDoResultado(race, did);
          if (rn) novosRuns.push(rn);
        }
        novosRuns.sort((a, b) => String(b.dt).localeCompare(String(a.dt)) || String(b.h).localeCompare(String(a.h)));
        // Preserva curvas e observações já obtidas do Racing Post em runs anteriores
        if (runsAnt.length > 0) {
          for (const nr of novosRuns) {
            const pidNr = resolverPistaCanonicaSync(nr.p, nr.reg || 'GB').id;
            const antR = runsAnt.find((ar) => ar && ar.dt === nr.dt && resolverPistaCanonicaSync(ar.p, ar.reg || nr.reg || 'GB').id === pidNr && (!ar.t || !nr.t || ar.t === nr.t));
            if (antR) {
              if (antR.cur && !nr.cur) nr.cur = antR.cur;
              if (antR.obs && !nr.obs) nr.obs = antR.obs;
              if (antR.rpRid && !nr.rpRid) nr.rpRid = antR.rpRid;
            }
          }
          // Mantém trials do RP que não vêm no endpoint /results da GreyhoundAPI
          for (const ar of runsAnt) {
            if (ar && ar.tr) {
              const pidAr = resolverPistaCanonicaSync(ar.p, ar.reg || 'GB').id;
              if (!novosRuns.some((nr) => nr.dt === ar.dt && resolverPistaCanonicaSync(nr.p, nr.reg || ar.reg || 'GB').id === pidAr)) {
                novosRuns.push(ar);
              }
            }
          }
          novosRuns.sort((a, b) => String(b.dt).localeCompare(String(a.dt)) || String(b.h).localeCompare(String(a.h)));
        }
        if (!caesCache[did]) caesCache[did] = { id: Number(did) };
        if (novosRuns.length > 0 || !runsAnt.length) {
          caesCache[did].runs = novosRuns.slice(0, MAX_RUNS_POR_CAO);
        }
        caesCache[did].runsTs = agora;
        runsBuscados++;
        if (runsBuscados % 100 === 0) {
          console.log(`  ...históricos carregados: ${runsBuscados}/${tarefasRuns.length} (req=${cliente.stats().chamadas})`);
        }
      } catch (e) {
        console.warn(`Aviso histórico cão ${did}: ${e.message}`);
      }
    });
  }
  if (tarefasRuns.length > 0) {
    console.log(`Buscando históricos de carreira para ${tarefasRuns.length} galgos (${runsReaproveitados} em cache)...`);
  }
  await executarPool(tarefasRuns, CONCORRENCIA);

  // 8.5) Enriquecimento automático de curvas, Rec, observações, Post Pick e trials (RP + Timeform UK + GBGB API + GRI Irlanda)
  let resumoRp = { corridasRp: 0, caesRp: 0, corridasTf: 0, caesTf: 0, reunioesGbgb: 0, caesGbgb: 0, caesGri: 0 };
  if (!opc.pularRp) {
    try {
      resumoRp = await enriquecerCurvasERemarksUkIe(corridasLista, resultadosLista, caesCache, datasCorridasRetidas, agora, opc.fetchRp || opc.fetch, prazoTotalMs);
    } catch (e) {
      console.warn(`Aviso enriquecimento curvas/remarks UK/IE: ${e && e.message || e}`);
    }
  }

  // 9) Calcula confrontos diretos reais (H2H) para cada corrida retida
  let totalH2H = 0;
  for (const c of corridasLista) {
    c.h2h = calcularH2HCorrida(c, mapaCorridasPassadas, caesCache);
    totalH2H += c.h2h.length;
  }

  // 10) Poda caches para manter apenas dados relevantes (pistas, treinadores e galgos ativos)
  const pistasOut = {};
  for (const tid of trackIdsAtivos.keys()) {
    if (pistasCache[tid]) pistasOut[tid] = pistasCache[tid];
  }
  const treinadoresOut = {};
  for (const trId of trainerIdsAtivos) {
    if (treinadoresCache[trId]) treinadoresOut[trId] = treinadoresCache[trId];
  }
  const caesOut = {};
  for (const did of dogIdsAtivos) {
    if (caesCache[did]) caesOut[did] = caesCache[did];
  }

  corridasLista.sort((a, b) => String(a.dt).localeCompare(String(b.dt)) || String(a.h).localeCompare(String(b.h)) || String(a.pista).localeCompare(String(b.pista)));
  resultadosLista.sort((a, b) => String(a.dt).localeCompare(String(b.dt)) || String(a.h).localeCompare(String(b.h)) || String(a.pista).localeCompare(String(b.pista)));

  // Guardas de segurança contra pacote vazio ou encolhimento anormal
  if (corridasLista.length === 0 && resultadosLista.length === 0) {
    const err = new Error('Pacote UK/IE vazio (0 corridas e 0 resultados); gravação abortada.');
    err.codigoSaida = 2;
    throw err;
  }
  const hojeAntQtd = ((anterior && anterior.corridas) || []).filter((c) => c && c.dt === hojeUk).length;
  const hojeNovoQtd = corridasLista.filter((c) => c.dt === hojeUk).length;
  if (hojeAntQtd >= 10 && hojeNovoQtd < Math.ceil(hojeAntQtd * 0.5)) {
    const err = new Error(`Pacote UK/IE encolheu anormalmente hoje (${hojeNovoQtd} vs ${hojeAntQtd}); gravação abortada.`);
    err.codigoSaida = 2;
    throw err;
  }

  function assinatura(obj) {
    return JSON.stringify(obj, (k, v) => (k === 'ts' || k === 'profTs' || k === 'runsTs' || k === 'rpRunsTs' || k === 'gbgbTs' || k === 'griTs' || k === '_rpOk' || k === '_tfOk' || k === 'geradoEm' ? undefined : v));
  }

  const nucleoNovo = {
    pistas: pistasOut,
    treinadores: treinadoresOut,
    caes: caesOut,
    corridas: corridasLista,
    resultados: resultadosLista
  };
  const nucleoAnt = anterior ? {
    pistas: anterior.pistas || {},
    treinadores: anterior.treinadores || {},
    caes: anterior.caes || {},
    corridas: anterior.corridas || [],
    resultados: anterior.resultados || []
  } : null;

  const mudou = !nucleoAnt || assinatura(nucleoAnt) !== assinatura(nucleoNovo);
  const pacoteFinal = {
    v: 1,
    geradoEm: mudou ? agora : (anterior.geradoEm || agora),
    fonte: 'greyhoundapi-live',
    datas: Array.from(new Set(datasResultados.concat(corridasLista.map((c) => c.dt)))).sort(),
    pistas: pistasOut,
    treinadores: treinadoresOut,
    caes: caesOut,
    corridas: corridasLista,
    resultados: resultadosLista
  };

  const jsonTexto = JSON.stringify(pacoteFinal);
  // Verificação extra de segurança: jamais gravar a chave da API no JSON
  if (apiKey.length >= 12 && jsonTexto.includes(apiKey)) {
    throw new Error('Abortado: detecção de credencial no payload de saída.');
  }

  fs.mkdirSync(path.dirname(destino), { recursive: true });
  if (mudou || !fs.existsSync(destino)) {
    const tmp = `${destino}.tmp.${process.pid}`;
    fs.writeFileSync(tmp, jsonTexto);
    fs.renameSync(tmp, destino);
  }

  const stCli = cliente.stats();
  const kb = (fs.statSync(destino).size / 1024).toFixed(0);
  const totRuns = Object.values(caesOut).reduce((s, c) => s + ((c.runs && c.runs.length) || 0), 0);
  const totComCurvas = Object.values(caesOut).reduce((s, c) => s + ((c.runs || []).filter((r) => r && (r.cur || r.obs)).length), 0);
  console.log(
    `Sincronização GreyhoundAPI+RP concluída: ${corridasLista.length} corridas (${hojeNovoQtd} em ${hojeUk}), ` +
    `${resultadosLista.length} resultados, ${Object.keys(caesOut).length} galgos (${totRuns} runs, ${totComCurvas} c/ curvas/obs), ` +
    `${Object.keys(pistasOut).length} pistas, ${Object.keys(treinadoresOut).length} treinadores, ` +
    `${totalH2H} pares H2H | runs GAPI novos=${runsBuscados}, cache=${runsReaproveitados} | ` +
    `RP cards=${resumoRp.corridasRp || 0}, TF cards=${resumoRp.corridasTf || 0}, GBGB=${resumoRp.caesGbgb || 0} (${resumoRp.reunioesGbgb || 0} reun.), GRI IE=${resumoRp.caesGri || 0} | ` +
    `req GAPI=${stCli.chamadas} (erros=${stCli.erros}) | mudou=${mudou} | ${kb} KB`
  );

  return {
    pacote: pacoteFinal,
    mudou,
    corridas: corridasLista.length,
    resultados: resultadosLista.length,
    caes: Object.keys(caesOut).length,
    runs: totRuns,
    h2h: totalH2H,
    chamadas: stCli.chamadas
  };
}

/** Modo rápido `--so-rp`: deduplica e enriquece um `uk-recente.json` existente direto via RP + Timeform UK + GBGB API + GRI Irlanda sem exigir chave local. */
async function enriquecerPacoteExistenteRp(opc = {}) {
  const destino = opc.saida || SAIDA_PADRAO;
  const agora = typeof opc.agora === 'number' ? opc.agora : Date.now();
  if (!fs.existsSync(destino)) throw new Error('Pacote não encontrado em ' + destino);
  const pac = JSON.parse(fs.readFileSync(destino, 'utf8'));
  const corridasLista = Array.isArray(pac.corridas) ? pac.corridas : [];
  const resultadosLista = Array.isArray(pac.resultados) ? pac.resultados : [];
  const caesCache = pac.caes || {};
  const datasAlvo = new Set(corridasLista.filter((c) => c && (c.reg === 'GB' || c.reg === 'IE')).map((c) => c.dt));
  const resEnr = await enriquecerCurvasERemarksUkIe(corridasLista, resultadosLista, caesCache, datasAlvo, agora, opc.fetch);
  pac.geradoEm = agora;
  const tmp = `${destino}.tmp.${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(pac));
  fs.renameSync(tmp, destino);
  const totRuns = Object.values(caesCache).reduce((s, c) => s + ((c.runs && c.runs.length) || 0), 0);
  const totComObs = Object.values(caesCache).reduce((s, c) => s + ((c.runs || []).filter((r) => r && (r.cur || r.obs)).length), 0);
  const kb = (fs.statSync(destino).size / 1024).toFixed(0);
  console.log(
    `Enriquecimento UK/IE concluído: RP=${resEnr.corridasRp}/${resEnr.caesRp}, Timeform=${resEnr.corridasTf}/${resEnr.caesTf}, ` +
    `GBGB=${resEnr.caesGbgb} (${resEnr.reunioesGbgb} reun.), GRI IE=${resEnr.caesGri}, dupLimpas=${resEnr.duplicatasLimpas} | ` +
    `${totRuns} runs (${totComObs} c/ curvas/obs) | ${kb} KB`
  );
  return resEnr;
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const idxSaida = args.indexOf('--saida');
  const idxLim = args.indexOf('--limite-caes');
  const idxMaxNovos = args.indexOf('--max-novos');
  const soRp = args.includes('--so-rp');
  const prom = soRp
    ? enriquecerPacoteExistenteRp({ saida: idxSaida >= 0 ? args[idxSaida + 1] : undefined })
    : executarSincronizacao({
        saida: idxSaida >= 0 ? args[idxSaida + 1] : undefined,
        limiteCaes: idxLim >= 0 ? Number(args[idxLim + 1]) : undefined,
        maxRunsNovos: idxMaxNovos >= 0 ? Number(args[idxMaxNovos + 1]) : undefined
      });
  prom.catch((e) => {
    console.error('Erro em sincronizar-uk:', e && e.message ? e.message : e);
    process.exit(e && e.codigoSaida ? e.codigoSaida : 1);
  });
}

module.exports = {
  executarSincronizacao,
  enriquecerPacoteExistenteRp,
  enriquecerCurvasERemarksUkIe,
  parsearCardTimeformHtml,
  parsearFichaGriHtml,
  consolidarRunsDuplicadosCao,
  mesclarRunsRpNoCao,
  formatarCorpos,
  analisarPosicoesCorrida,
  extrairRunDoResultado,
  enxugarResultadoCorrida,
  calcularH2HCorrida,
  dataIsoLondres
};
