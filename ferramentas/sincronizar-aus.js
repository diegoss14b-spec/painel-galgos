#!/usr/bin/env node
/* Sincronizador incremental da Austrália (RaceHub -> dados/aus-recente.json).
   - Baixa `part=form` apenas UMA vez por corrida (sem chamadas repetitivas para histórico pré-live).
   - Atualiza `part=core` apenas quando uma corrida encerra (`FINAL`), é nova ou está a <= 90 min da largada (retirados/odds).
   - Se nada mudou desde a última execução, mantém o arquivo idêntico (zero commits vazios no GitHub Actions). */
'use strict';

const fs = require('fs');
const path = require('path');

const RAIZ = path.resolve(__dirname, '..');
const DESTINO = path.join(RAIZ, 'dados', 'aus-recente.json');
const BASE = 'https://racehub.com.au';
const CONCORRENCIA = 2;
const PAUSA_MS = 220;

function dormir(ms) { return new Promise((r) => setTimeout(r, ms)); }

function dataIsoSydney(ms) {
  const partes = {};
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Australia/Sydney',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false
  }).formatToParts(new Date(ms)).forEach((p) => { partes[p.type] = p.value; });
  return {
    data: `${partes.year}-${partes.month}-${partes.day}`,
    hora: Number(partes.hour === '24' ? 0 : partes.hour)
  };
}

async function buscarJson(url, tentativas = 4) {
  for (let i = 0; i <= tentativas; i++) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 15000);
      const res = await fetch(url, {
        headers: {
          'Accept': 'application/json',
          'User-Agent': 'PainelGalgosSync/1.0 (+https://github.com/diegoss14b-spec/painel-galgos)'
        },
        signal: ctrl.signal
      });
      clearTimeout(timer);
      if (res.status === 429) {
        const espera = 3000 * (i + 1);
        if (i < tentativas) { await dormir(espera); continue; }
      }
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } catch (e) {
      if (i === tentativas) throw e;
      await dormir(800 * (i + 1));
    }
  }
}

function enxugarFormEntry(fe) {
  if (!fe || typeof fe !== 'object') return null;
  return {
    date: fe.date || null,
    track: fe.track || null,
    distance: fe.distance || null,
    grade: fe.grade || null,
    gradeCode: fe.gradeCode || null,
    box: fe.box || null,
    finishPosition: fe.finishPosition || null,
    margin: fe.margin !== undefined ? fe.margin : null,
    raceTime: fe.raceTime || null,
    winTime: fe.winTime || null,
    firstSec: fe.firstSec || null,
    pir: fe.pir || null,
    weight: fe.weight || null,
    startingPrice: fe.startingPrice !== undefined && fe.startingPrice !== null ? fe.startingPrice : (fe.sp || null),
    winner: fe.winner || null
  };
}

function enxugarStats(st) {
  if (!st || typeof st !== 'object') return null;
  const out = {};
  ['track', 'box', 'trackDistance', 'trackBox', 'trackDistanceBox'].forEach((k) => {
    if (st[k] && typeof st[k].t === 'number') out[k] = { t: st[k].t, w: st[k].w || 0 };
  });
  return Object.keys(out).length ? out : null;
}

function enxugarRunner(ru, formEntries) {
  let odds = [];
  if (Array.isArray(ru.odds) && ru.odds.length) {
    const sp = ru.odds.find((o) => o && o.bookmaker === 'SP' && o.winOdds > 1) || ru.odds.find((o) => o && o.winOdds > 1);
    if (sp) odds = [{ bookmaker: sp.bookmaker || 'SP', winOdds: sp.winOdds }];
  }
  return {
    entityId: ru.entityId || ru.id || null,
    tabNo: ru.tabNo || null,
    boxNumber: ru.boxNumber || ru.barrierDraw || null,
    name: ru.name || null,
    sex: ru.sex || null,
    colour: ru.colour || null,
    dob: ru.dob || null,
    sireName: ru.sireName || null,
    damName: ru.damName || null,
    trainer: ru.trainer || null,
    bestTime: ru.bestTime || null,
    last10: ru.last10 || null,
    formComments: ru.formComments || ru.analysis || null,
    scratched: !!ru.scratched,
    emergency: !!ru.emergency,
    odds: odds,
    stats: enxugarStats(ru.statsJson || ru.stats),
    formEntries: (formEntries || []).slice(0, 8).map(enxugarFormEntry).filter(Boolean)
  };
}

function enxugarResultados(results) {
  if (!Array.isArray(results) || !results.length) return [];
  const placings = results.filter((r) => r && /^PLACING-\d+$/.test(String(r.dividendType || '')));
  if (placings.length > 0) {
    return placings.map((p) => ({
      dividendType: p.dividendType,
      position: p.position,
      tabNo: p.tabNo,
      runnerName: p.runnerName || null,
      margin: p.margin !== undefined ? p.margin : null,
      raceTime: p.raceTime || null,
      startingPrice: p.startingPrice || null
    }));
  }
  return results.filter((r) => r && !r.dividendType && r.position >= 1 && r.position <= 8).map((r) => ({
    position: r.position,
    tabNo: r.tabNo,
    runnerName: r.runnerName || null
  }));
}

async function executarEmLotes(tarefas, concorrencia) {
  let idx = 0;
  async function trabalhador() {
    while (idx < tarefas.length) {
      const atual = idx++;
      await tarefas[atual]();
      if (PAUSA_MS > 0) await dormir(PAUSA_MS);
    }
  }
  const workers = [];
  for (let i = 0; i < Math.min(concorrencia, tarefas.length); i++) workers.push(trabalhador());
  await Promise.all(workers);
}

async function main() {
  const agora = Date.now();
  let anterior = null;
  const cacheCorridas = Object.create(null);

  if (fs.existsSync(DESTINO)) {
    try {
      anterior = JSON.parse(fs.readFileSync(DESTINO, 'utf8'));
      (anterior.reunioes || []).forEach((m) => {
        (m.corridas || []).forEach((c) => {
          if (c && c.raceId) cacheCorridas[c.raceId] = c;
        });
      });
    } catch (e) {
      anterior = null;
    }
  }

  const hojeSyd = dataIsoSydney(agora);
  const ontemSyd = dataIsoSydney(agora - 86400000);
  const datas = [ontemSyd.data];
  if (!datas.includes(hojeSyd.data)) datas.push(hojeSyd.data);
  if (hojeSyd.hora >= 16) {
    const amanhaSyd = dataIsoSydney(agora + 86400000);
    if (!datas.includes(amanhaSyd.data)) datas.push(amanhaSyd.data);
  }

  let chamadasCore = 0, chamadasForm = 0, reaproveitadas = 0;
  const reunioesSaida = [];

  for (const dt of datas) {
    let jsonDia;
    try {
      jsonDia = await buscarJson(`${BASE}/api/meetings?date=${encodeURIComponent(dt)}`);
    } catch (e) {
      console.warn(`Aviso: falha ao listar reuniões de ${dt}: ${e.message}`);
      continue;
    }

    const meetings = (jsonDia.meetings || []).filter((m) => m && m.raceType === 'GREYHOUND' && m.country === 'AU');
    for (const m of meetings) {
      const reuniaoObj = {
        id: m.id,
        name: m.name,
        track: m.track || m.name,
        state: m.state || null,
        country: 'AU',
        date: m.date || dt,
        racePathBase: m.racePathBase || null,
        corridas: []
      };
      reunioesSaida.push({ meta: m, saida: reuniaoObj });
    }
  }

  const tarefas = [];
  for (const par of reunioesSaida) {
    const m = par.meta;
    const saidaM = par.saida;
    const races = Array.isArray(m.races) ? m.races : [];

    races.forEach((rResumo, posIdx) => {
      saidaM.corridas[posIdx] = null;
      tarefas.push(async () => {
        const rid = rResumo.id;
        const rNum = rResumo.raceNumber;
        const ant = cacheCorridas[rid] || null;
        const iniMs = rResumo.startTime ? Date.parse(rResumo.startTime) : 0;

        const semRunners = !ant || !Array.isArray(ant.runners) || ant.runners.length === 0;
        const jaTemForm = !!(ant && ant._formOk && !semRunners);
        const eraFinalCompleta = !!(ant && ant.status === 'FINAL' && Array.isArray(ant.results) && ant.results.some((x) => x.dividendType === 'PLACING-1'));
        const virouFinal = (rResumo.status === 'FINAL' || rResumo.status === 'INTERIM' || rResumo.status === 'PAYING') && !eraFinalCompleta;
        const pertoDaLargada = rResumo.status === 'OPEN' && iniMs > 0 && (iniMs - agora) <= 90 * 60000 && (iniMs - agora) >= -30 * 60000;
        const coreVelho = !ant || !ant._coreTs || (agora - ant._coreTs) >= 18 * 60000;

        const precisaCore = semRunners || virouFinal || (pertoDaLargada && coreVelho);
        const precisaForm = !jaTemForm;

        let coreRace = null;
        let formMap = Object.create(null);

        if (ant && Array.isArray(ant.runners)) {
          ant.runners.forEach((ru) => {
            if (ru && ru.tabNo && Array.isArray(ru.formEntries)) formMap[ru.tabNo] = ru.formEntries;
          });
        }

        if (precisaCore) {
          try {
            const jCore = await buscarJson(`${BASE}/api/race?meetingId=${encodeURIComponent(m.id)}&raceNumber=${rNum}&part=core`);
            if (jCore && jCore.race) { coreRace = jCore.race; chamadasCore++; }
          } catch (e) {
            console.warn(`Aviso core ${m.name} R${rNum}: ${e.message}`);
          }
        }

        if (precisaForm) {
          try {
            const jForm = await buscarJson(`${BASE}/api/race?meetingId=${encodeURIComponent(m.id)}&raceNumber=${rNum}&part=form`);
            if (jForm && Array.isArray(jForm.runners)) {
              jForm.runners.forEach((rf) => {
                if (rf && rf.tabNo) formMap[rf.tabNo] = rf.formEntries || [];
              });
              chamadasForm++;
            }
          } catch (e) {
            console.warn(`Aviso form ${m.name} R${rNum}: ${e.message}`);
          }
        }

        if (!precisaCore && !precisaForm) reaproveitadas++;

        if (coreRace) {
          const runnersLimpos = (coreRace.runners || []).map((ru) => enxugarRunner(ru, formMap[ru.tabNo] || []));
          const resFonte = (coreRace.results && coreRace.results.length) ? coreRace.results : (rResumo.results || []);
          saidaM.corridas[posIdx] = {
            raceId: rid,
            raceNumber: rNum,
            raceName: coreRace.raceName || rResumo.raceName || null,
            distance: coreRace.distance || rResumo.distance || null,
            raceClass: coreRace.raceClass || rResumo.raceClass || null,
            prizeMoney: coreRace.prizeMoney || rResumo.prizeMoney || null,
            startTime: coreRace.startTime || rResumo.startTime || null,
            status: coreRace.status || rResumo.status || 'OPEN',
            tip1: coreRace.tip1 || null,
            tip2: coreRace.tip2 || null,
            tip3: coreRace.tip3 || null,
            runners: runnersLimpos,
            results: enxugarResultados(resFonte),
            _formOk: Object.keys(formMap).length > 0 || runnersLimpos.length > 0,
            _coreTs: agora
          };
        } else if (ant) {
          // Mantém o que já estava em cache, apenas atualizando status/resumo se necessário
          const copia = Object.assign({}, ant);
          copia.status = rResumo.status || ant.status;
          if ((!copia.results || !copia.results.length) && Array.isArray(rResumo.results) && rResumo.results.length) {
            copia.results = enxugarResultados(rResumo.results);
          }
          saidaM.corridas[posIdx] = copia;
        } else {
          // Fallback mínimo se a chamada core falhou
          saidaM.corridas[posIdx] = {
            raceId: rid,
            raceNumber: rNum,
            raceName: rResumo.raceName || null,
            distance: rResumo.distance || null,
            raceClass: rResumo.raceClass || null,
            prizeMoney: rResumo.prizeMoney || null,
            startTime: rResumo.startTime || null,
            status: rResumo.status || 'OPEN',
            runners: [],
            results: enxugarResultados(rResumo.results || []),
            _formOk: false,
            _coreTs: 0
          };
        }
      });
    });
  }

  await executarEmLotes(tarefas, CONCORRENCIA);

  const reunioesProntas = reunioesSaida.map((p) => {
    p.saida.corridas = p.saida.corridas.filter(Boolean);
    return p.saida;
  }).filter((m) => m.corridas.length > 0);

  // Compara sem os carimbos voláteis (_coreTs / geradoEm) para evitar commits sem mudança real
  function assinatura(reunioes) {
    return JSON.stringify(reunioes, (k, v) => (k === '_coreTs' ? undefined : v));
  }

  const mudou = !anterior || assinatura(anterior.reunioes || []) !== assinatura(reunioesProntas);
  const pacoteFinal = {
    geradoEm: mudou ? agora : (anterior.geradoEm || agora),
    datas: datas,
    reunioes: reunioesProntas
  };

  fs.mkdirSync(path.dirname(DESTINO), { recursive: true });
  if (mudou || !fs.existsSync(DESTINO)) {
    fs.writeFileSync(DESTINO, JSON.stringify(pacoteFinal));
  }

  const totCorridas = reunioesProntas.reduce((s, m) => s + m.corridas.length, 0);
  const totFinal = reunioesProntas.reduce((s, m) => s + m.corridas.filter((c) => c.status === 'FINAL').length, 0);
  const kb = (fs.statSync(DESTINO).size / 1024).toFixed(0);
  console.log(`Sincronização AUS concluída: ${reunioesProntas.length} reuniões, ${totCorridas} corridas (${totFinal} encerradas) | core=${chamadasCore}, form=${chamadasForm}, cache=${reaproveitadas} | mudou=${mudou} | ${kb} KB`);
}

main().catch((e) => {
  console.error('Erro fatal em sincronizar-aus:', e);
  process.exit(1);
});
