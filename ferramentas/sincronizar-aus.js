#!/usr/bin/env node
/* Sincronizador incremental da Austrália (RaceHub -> dados/aus-recente.json).
   - Baixa `part=form` apenas UMA vez por corrida (sem chamadas repetitivas para histórico pré-live).
   - Atualiza `part=core` apenas quando uma corrida encerra (`FINAL`), é nova ou está a <= 90 min da largada (retirados/odds).
   - Preserva reuniões íntegras do pacote anterior em falhas parciais de rede, grava atomicamente via `.tmp` e
     jamais sobrescreve um pacote válido por pacote vazio/encolhido (saindo com código != 0 em falha severa).
   - Se nada mudou desde a última execução, mantém o arquivo idêntico (zero commits vazios no GitHub Actions). */
'use strict';

const fs = require('fs');
const path = require('path');

const RAIZ = path.resolve(__dirname, '..');
const DESTINO = path.join(RAIZ, 'dados', 'aus-recente.json');
const BASE = 'https://racehub.com.au';
const CONCORRENCIA = 2;
const PAUSA_MS = 220;
const ODD_MIN_VALIDA = 1.05;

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
  if (Array.isArray(fe.formEntries)) return null;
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
    const sp = ru.odds.find((o) => o && o.bookmaker === 'SP' && Number(o.winOdds) > ODD_MIN_VALIDA) ||
      ru.odds.find((o) => o && Number(o.winOdds) > ODD_MIN_VALIDA);
    if (sp) odds = [{ bookmaker: sp.bookmaker || 'SP', winOdds: Number(sp.winOdds) }];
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

function temFormValido(runners, formConfirmada) {
  if (!Array.isArray(runners) || runners.length === 0) return false;
  if (runners.some((r) => r && Array.isArray(r.formEntries) && r.formEntries.length > 0)) return true;
  if (!formConfirmada) return false;
  const base = runners.filter((r) => r && !r.scratched);
  const lista = base.length ? base : runners;
  return lista.every((r) => !r || !r.last10 || !/[1-8]/.test(String(r.last10)));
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
    tabNo: pTab(r),
    runnerName: r.runnerName || null
  }));
}
function pTab(r) { return r.tabNo; }

async function executarEmLotes(tarefas, concorrencia, pausaMs) {
  let idx = 0;
  async function trabalhador() {
    while (idx < tarefas.length) {
      const atual = idx++;
      await tarefas[atual]();
      if (pausaMs > 0) await dormir(pausaMs);
    }
  }
  const workers = [];
  for (let i = 0; i < Math.min(concorrencia, tarefas.length); i++) workers.push(trabalhador());
  await Promise.all(workers);
}

async function executarSincronizacao(opc) {
  opc = opc || {};
  const buscar = opc.buscarJson || buscarJson;
  const destino = opc.destino || DESTINO;
  const agora = typeof opc.agora === 'number' ? opc.agora : Date.now();
  const pausaMs = typeof opc.pausaMs === 'number' ? opc.pausaMs : PAUSA_MS;

  let anterior = null;
  const cacheCorridas = Object.create(null);
  const reunioesAntPorData = Object.create(null);

  if (fs.existsSync(destino)) {
    try {
      anterior = JSON.parse(fs.readFileSync(destino, 'utf8'));
      (anterior.reunioes || []).forEach((m) => {
        if (!m || typeof m !== 'object') return;
        if (m.date) {
          if (!reunioesAntPorData[m.date]) reunioesAntPorData[m.date] = [];
          reunioesAntPorData[m.date].push(m);
        }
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
  const datas = opc.datas ? opc.datas.slice() : [ontemSyd.data];
  if (!opc.datas && !datas.includes(hojeSyd.data)) datas.push(hojeSyd.data);
  if (!opc.datas && hojeSyd.hora >= 16) {
    const amanhaSyd = dataIsoSydney(agora + 86400000);
    if (!datas.includes(amanhaSyd.data)) datas.push(amanhaSyd.data);
  }

  let chamadasCore = 0, chamadasForm = 0, reaproveitadas = 0;
  let tentativasSub = 0, falhasSub = 0;
  const datasFalharam = new Set();
  const reunioesSaida = [];
  const reunioesPreservadas = [];

  for (const dt of datas) {
    let jsonDia = null;
    try {
      jsonDia = await buscar(`${BASE}/api/meetings?date=${encodeURIComponent(dt)}`);
    } catch (e) {
      console.warn(`Aviso: falha ao listar reuniões de ${dt}: ${e.message}`);
      datasFalharam.add(dt);
    }

    const meetings = jsonDia && Array.isArray(jsonDia.meetings)
      ? jsonDia.meetings.filter((m) => m && m.raceType === 'GREYHOUND' && m.country === 'AU')
      : null;

    if (!meetings || (meetings.length === 0 && reunioesAntPorData[dt] && reunioesAntPorData[dt].length > 0)) {
      if (!datasFalharam.has(dt)) {
        console.warn(`Aviso: resposta vazia/inválida para ${dt} (anterior tinha ${(reunioesAntPorData[dt] || []).length} reuniões); preservando dados anteriores.`);
        datasFalharam.add(dt);
      }
    }

    if (datasFalharam.has(dt)) {
      (reunioesAntPorData[dt] || []).forEach((mAnt) => {
        if (mAnt && Array.isArray(mAnt.corridas) && mAnt.corridas.length > 0) {
          reunioesPreservadas.push(JSON.parse(JSON.stringify(mAnt)));
        }
      });
      continue;
    }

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

  if (datasFalharam.size === datas.length) {
    const err = new Error(`Falha na listagem de todas as datas (${datas.join(', ')}); mantendo pacote anterior intacto.`);
    err.codigoSaida = 2;
    throw err;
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
        const jaTemForm = !semRunners && temFormValido(ant.runners, !!ant._formOk);
        const eraFinalCompleta = !!(ant && ant.status === 'FINAL' && Array.isArray(ant.results) && ant.results.some((x) => x.dividendType === 'PLACING-1'));
        const ehStatusEncerrado = rResumo.status === 'FINAL' || rResumo.status === 'INTERIM' || rResumo.status === 'PAYING';
        const statusMudouEncerrado = ehStatusEncerrado && (!ant || ant.status !== rResumo.status);
        const faltaPlacingEncerrado = ehStatusEncerrado && !eraFinalCompleta && (!ant || !ant._coreTs || (agora - ant._coreTs) >= 10 * 60000);
        const virouFinal = statusMudouEncerrado || faltaPlacingEncerrado;
        const pertoDaLargada = rResumo.status === 'OPEN' && iniMs > 0 && (iniMs - agora) <= 90 * 60000 && (iniMs - agora) >= -30 * 60000;
        const coreVelho = !ant || !ant._coreTs || (agora - ant._coreTs) >= 18 * 60000;

        const precisaCore = semRunners || virouFinal || (pertoDaLargada && coreVelho);
        const precisaForm = !jaTemForm;

        let coreRace = null;
        let formBuscadaAgora = false;
        const formMap = Object.create(null);

        if (ant && Array.isArray(ant.runners)) {
          ant.runners.forEach((ru) => {
            if (ru && ru.tabNo && Array.isArray(ru.formEntries) && ru.formEntries.length > 0) {
              formMap[ru.tabNo] = ru.formEntries;
            }
          });
        }

        if (precisaCore) {
          tentativasSub++;
          try {
            const jCore = await buscar(`${BASE}/api/race?meetingId=${encodeURIComponent(m.id)}&raceNumber=${rNum}&part=core`);
            if (jCore && jCore.race) { coreRace = jCore.race; chamadasCore++; }
            else { falhasSub++; }
          } catch (e) {
            falhasSub++;
            console.warn(`Aviso core ${m.name} R${rNum}: ${e.message}`);
          }
        }

        if (precisaForm) {
          tentativasSub++;
          try {
            const jForm = await buscar(`${BASE}/api/race?meetingId=${encodeURIComponent(m.id)}&raceNumber=${rNum}&part=form`);
            if (jForm && Array.isArray(jForm.runners)) {
              jForm.runners.forEach((rf) => {
                if (rf && rf.tabNo) formMap[rf.tabNo] = rf.formEntries || [];
              });
              formBuscadaAgora = jForm.runners.length > 0;
              chamadasForm++;
            } else {
              falhasSub++;
            }
          } catch (e) {
            falhasSub++;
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
            _formOk: temFormValido(runnersLimpos, formBuscadaAgora || jaTemForm),
            _coreTs: agora
          };
        } else if (ant) {
          // Mantém o cache existente, injetando `formEntries` se `part=form` acabou de responder
          const copia = Object.assign({}, ant);
          copia.status = rResumo.status || ant.status;
          if ((formBuscadaAgora || Object.keys(formMap).length > 0) && Array.isArray(ant.runners)) {
            copia.runners = ant.runners.map((ru) => {
              const novas = ru && ru.tabNo && Array.isArray(formMap[ru.tabNo])
                ? formMap[ru.tabNo].slice(0, 8).map(enxugarFormEntry).filter(Boolean)
                : null;
              const finais = (novas && novas.length > 0) ? novas : (ru.formEntries || []);
              return Object.assign({}, ru, { formEntries: finais });
            });
          }
          copia._formOk = temFormValido(copia.runners, formBuscadaAgora || jaTemForm);
          if ((!copia.results || !copia.results.length) && Array.isArray(rResumo.results) && rResumo.results.length) {
            copia.results = enxugarResultados(rResumo.results);
          }
          saidaM.corridas[posIdx] = copia;
        } else {
          // Fallback mínimo se a chamada core falhou numa corrida inédita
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

  await executarEmLotes(tarefas, CONCORRENCIA, pausaMs);

  const reunioesNovas = reunioesSaida.map((p) => {
    p.saida.corridas = p.saida.corridas.filter(Boolean);
    return p.saida;
  }).filter((m) => m.corridas.length > 0);

  const reunioesProntas = reunioesPreservadas.concat(reunioesNovas).sort((a, b) => {
    return String(a.date || '').localeCompare(String(b.date || ''));
  });

  const totCorridas = reunioesProntas.reduce((s, m) => s + m.corridas.length, 0);
  const totComRunners = reunioesProntas.reduce((s, m) => s + m.corridas.filter((c) => Array.isArray(c.runners) && c.runners.length > 0).length, 0);
  const datasSet = new Set(datas);
  const corridasAntMesmasDatas = (anterior && Array.isArray(anterior.reunioes) ? anterior.reunioes : [])
    .filter((m) => m && datasSet.has(m.date))
    .reduce((s, m) => s + ((m.corridas || []).length), 0);

  if (reunioesProntas.length === 0 || totCorridas === 0 || totComRunners === 0) {
    const err = new Error(`Pacote AUS inválido/vazio (${reunioesProntas.length} reuniões, ${totCorridas} corridas, ${totComRunners} com inscritos); gravação abortada.`);
    err.codigoSaida = 2;
    throw err;
  }

  if (corridasAntMesmasDatas >= 10 && totCorridas < Math.ceil(corridasAntMesmasDatas * 0.5)) {
    const err = new Error(`Pacote AUS encolheu anormalmente (${totCorridas} corridas vs ${corridasAntMesmasDatas} no anterior para as mesmas datas); gravação abortada.`);
    err.codigoSaida = 2;
    throw err;
  }

  if (tentativasSub >= 10 && (falhasSub / tentativasSub) > 0.35) {
    const err = new Error(`Taxa severa de falhas em chamadas de corrida (${falhasSub}/${tentativasSub}); gravação abortada para preservar integridade.`);
    err.codigoSaida = 1;
    throw err;
  }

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

  fs.mkdirSync(path.dirname(destino), { recursive: true });
  if (mudou || !fs.existsSync(destino)) {
    const tmp = `${destino}.tmp.${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(pacoteFinal));
    fs.renameSync(tmp, destino);
  }

  const totFinal = reunioesProntas.reduce((s, m) => s + m.corridas.filter((c) => c.status === 'FINAL').length, 0);
  const kb = (fs.statSync(destino).size / 1024).toFixed(0);
  console.log(`Sincronização AUS concluída: ${reunioesProntas.length} reuniões, ${totCorridas} corridas (${totFinal} encerradas) | core=${chamadasCore}, form=${chamadasForm}, cache=${reaproveitadas}, falhas=${falhasSub}/${tentativasSub} | mudou=${mudou} | ${kb} KB`);
  return { pacote: pacoteFinal, mudou, totCorridas, totFinal, falhasSub, tentativasSub, datasFalharam: Array.from(datasFalharam) };
}

if (require.main === module) {
  executarSincronizacao().catch((e) => {
    console.error('Erro em sincronizar-aus:', e && e.message ? e.message : e);
    process.exit(e && e.codigoSaida ? e.codigoSaida : 1);
  });
}

module.exports = {
  executarSincronizacao,
  enxugarRunner,
  enxugarResultados,
  temFormValido,
  dataIsoSydney
};
