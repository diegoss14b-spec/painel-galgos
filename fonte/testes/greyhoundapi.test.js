/* Testes do conversor GreyhoundAPI Live (UK + Irlanda) e helpers do sincronizador.
   Uso: node fonte/testes/greyhoundapi.test.js */
'use strict';
const assert = require('assert');
const path = require('path');

globalThis.G = {};
const FONTE = path.resolve(__dirname, '..');
['motor/util.js', 'motor/dominio.js', 'motor/remarks.js', 'motor/normalizar.js', 'motor/greyhoundapi.js', 'motor/racehub.js', 'motor/perfil.js', 'motor/modelo.js', 'motor/metodo-analytics.js', 'motor/protocolo-aus.js', 'motor/comparacao-uk.js', 'motor/protocolo-hp.js', 'motor/protocolo.js'].forEach((arq) => {
  require(path.join(FONTE, arq));
});
const syncUk = require(path.resolve(__dirname, '..', '..', 'ferramentas', 'sincronizar-uk.js'));

const G = globalThis.G;
const gapi = G.motor.greyhoundapi;
let passou = 0;
function teste(nome, fn) {
  try { fn(); passou++; }
  catch (e) { console.error('FALHA:', nome, '\n', e && e.stack || e); process.exitCode = 1; }
}

// 1. Parsers básicos
teste('lerGoingGapi interpreta formatos GB e IE corretamente', () => {
  assert.strictEqual(gapi.lerGoingGapi('20'), 20);
  assert.strictEqual(gapi.lerGoingGapi('-10'), -10);
  assert.strictEqual(gapi.lerGoingGapi('0'), 0);
  assert.strictEqual(gapi.lerGoingGapi('N'), 0);
  assert.strictEqual(gapi.lerGoingGapi('Normal'), 0);
  assert.strictEqual(gapi.lerGoingGapi('-.40 Slow'), -40);
  assert.strictEqual(gapi.lerGoingGapi('+.10 Fast'), 10);
  assert.strictEqual(gapi.lerGoingGapi('-0.20 Slow'), -20);
  assert.strictEqual(gapi.lerGoingGapi(''), null);
  assert.strictEqual(gapi.lerGoingGapi('Sand'), null);
  assert.strictEqual(gapi.lerGoingGapi(null), null);
});

teste('parsearPremio, lerCombinada e lerCioGapi', () => {
  assert.strictEqual(gapi.parsearPremio('1st €275 | 2nd €75 | 3rd €40'), 275);
  assert.strictEqual(gapi.parsearPremio('1st £300 | Others £65'), 300);
  assert.strictEqual(gapi.parsearPremio(''), null);

  assert.deepStrictEqual(gapi.lerCombinada('(2-4) £8.15'), { traps: [2, 4], valor: 8.15 });
  assert.deepStrictEqual(gapi.lerCombinada('(1-2-3) €23.26'), { traps: [1, 2, 3], valor: 23.26 });
  assert.strictEqual(gapi.lerCombinada('(2-4-1) £0.00'), null);

  assert.strictEqual(gapi.lerCioGapi('2026-08-03'), '2026-08-03');
  assert.strictEqual(gapi.lerCioGapi('08.Jn.26'), '2026-06-08');
  assert.strictEqual(gapi.lerCioGapi('(Ssn 03Aug26)'), '2026-08-03');
  assert.strictEqual(gapi.lerCioGapi('Unknown'), null);
  assert.strictEqual(gapi.lerCioGapi('Suppressed'), null);
  assert.strictEqual(gapi.lerCioGapi(''), null);
});

teste('resolverPistaGapi mapeia pistas canônicas UK/IE e fallback consistente', () => {
  const h = gapi.resolverPistaGapi('Harlow', 'GB');
  assert.strictEqual(h.id, '69');
  assert.strictEqual(h.pais, 'GB');

  const w = gapi.resolverPistaGapi('Wolverhampton', 'GB');
  assert.strictEqual(w.id, '99');
  assert.strictEqual(w.nome, 'Dunstall Park');

  const y = gapi.resolverPistaGapi('Youghal', 'IE');
  assert.strictEqual(y.id, '59');
  assert.strictEqual(y.pais, 'IRE');

  const c = gapi.resolverPistaGapi('Curraheen Park', 'IE');
  assert.strictEqual(c.id, '42');
  assert.strictEqual(c.pais, 'IRE');

  const d = gapi.resolverPistaGapi('Derry', 'IE');
  assert.strictEqual(d.id, 'rp:derry');
  assert.strictEqual(d.pais, 'IRE');
});

// 2. Helpers puros do sincronizador
teste('helpers do sincronizador calculam corpos, posSplit e H2H real', () => {
  assert.deepStrictEqual(syncUk.formatarCorpos(0.01), { by: 'shd', cp: 0.125 });
  assert.deepStrictEqual(syncUk.formatarCorpos(0.02), { by: 'hd', cp: 0.25 });
  assert.deepStrictEqual(syncUk.formatarCorpos(0.10), { by: '1¼', cp: 1.25 });

  const raceMock = {
    race_id: 9001,
    region: 'GB',
    track: { track_id: 3159831863, name: 'Harlow', region: 'GB' },
    distance_m: 415,
    grade: 'A7',
    race_type: 'Flat',
    going: '20',
    scheduled_start: { local: '2026-12-09T13:54:00+00:00', utc: '2026-12-09T13:54:00Z' },
    result: {
      prize_money: '1st £120 | Others £45',
      forecast_dividend: '(2-3) £9.40',
      tricast_dividend: '(2-3-1) £27.10',
      positions: [
        { position: 1, trap: 2, dog_id: 101, dog_name: 'Salems Banshee', trainer: { name: 'S A Clark' }, sp: { fraction: '11/4', decimal: 3.75 }, sectional_s: 4.94, run_time_s: 27.02, adjusted_time_s: 27.22, weight_kg: 26.6, avg_speed_kmh: 55.29, betfair: { back_price: 4.7, lay_price: 4.8 } },
        { position: 2, trap: 3, dog_id: 102, dog_name: 'Tommys Birdy', trainer: { name: 'J Doe' }, sp: { fraction: '2/1', decimal: 3.0 }, sectional_s: 4.88, run_time_s: 27.12, adjusted_time_s: 27.32, weight_kg: 28.0, avg_speed_kmh: 54.9 },
        { position: 3, trap: 1, dog_id: 103, dog_name: 'Fast Lad', trainer: { name: 'A Smith' }, sp: { fraction: '5/1', decimal: 6.0 }, sectional_s: 5.02, run_time_s: 27.30, adjusted_time_s: 27.50, weight_kg: 31.1 },
        { position: 4, trap: 4, dog_id: 104, dog_name: 'Late Runner', trainer: { name: 'B Jones' }, sp: { fraction: '8/1', decimal: 9.0 }, sectional_s: 5.15, run_time_s: 27.42, adjusted_time_s: 27.62, weight_kg: 32.0 }
      ]
    }
  };

  const run1 = syncUk.extrairRunDoResultado(raceMock, 101);
  assert.strictEqual(run1.pos, 1);
  assert.strictEqual(run1.ps, 2); // 4.94 foi 2º split (4.88 foi 1º)
  assert.strictEqual(run1.by, '1¼');
  assert.strictEqual(run1.out, 'Tommys Birdy');
  assert.strictEqual(run1.bfB, 4.7);
  assert.strictEqual(run1.kmh, 55.29);

  const run2 = syncUk.extrairRunDoResultado(raceMock, 102);
  assert.strictEqual(run2.pos, 2);
  assert.strictEqual(run2.ps, 1);
  assert.strictEqual(run2.fav, 1); // menor SP (3.0)
  assert.strictEqual(run2.out, 'Salems Banshee');

  const h2h = syncUk.calcularH2HCorrida(
    { dt: '2026-12-14', h: '10:32', runners: [{ t: 2, did: 101, nr: 0 }, { t: 3, did: 102, nr: 0 }] },
    {},
    { '101': { runs: [run1] }, '102': { runs: [run2] } }
  );
  assert.strictEqual(h2h.length, 1);
  assert.strictEqual(h2h[0].a, 2);
  assert.strictEqual(h2h[0].b, 3);
  assert.strictEqual(h2h[0].vA, 1);
  assert.strictEqual(h2h[0].vB, 0);
  assert.strictEqual(h2h[0].j[0].pA, 1);
  assert.strictEqual(h2h[0].j[0].pB, 2);
});

// 3. Conversão completa + unificação com Racing Post + análise e protocolo + atualização de campos vivos
teste('converterPacote unifica com banco existente, alimenta modelo/protocolo e atualiza Betfair/clima', () => {
  const banco = G.motor.bancoVazio();
  // Pré-popula com captura existente do Racing Post (ids numéricos RP!)
  G.motor.mesclar(banco, {
    vazio: false,
    pistas: [{ id: '69', nome: 'Harlow', abrev: 'Hrlw', pais: 'GB' }],
    caes: [{ id: '555111', nome: 'Salems Banshee', sexo: 'B', atualizado: 1797000000000 }],
    corridas: [{
      id: '2240100', pistaId: '69', pista: 'Harlow', pais: 'GB', data: '2026-12-14', hora: '10:32',
      numero: 1, grade: 'A7', distancia: 415, tipo: 'F',
      corredores: [{ trap: 2, dogId: '555111', nome: 'Salems Banshee', vago: false, reserva: false, naoCorre: false }],
      fontes: { lista: 1797000000000, card: 1797000000000, form: 0, stats: 0 }
    }],
    resultados: [],
    runs: []
  });

  function mkRuns(baseT) {
    return [
      { rid: 8001, dt: '2026-12-09', h: '13:54', p: 'Harlow', reg: 'GB', d: 415, gr: 'A7', tp: 'F', t: 2, pos: 1, emp: 0, gng: '20', rt: baseT - 0.2, c: baseT, sec: 4.94, ps: 2, wt: 26.6, sp: '11/4', spD: 3.75, fav: 0, bfB: 4.2, bfL: 4.3, kmh: 55.2, tv: baseT - 0.2, by: '1¼', cp: 1.25, out: 'Rival X' },
      { rid: 8002, dt: '2026-12-02', h: '14:12', p: 'Harlow', reg: 'GB', d: 415, gr: 'A7', tp: 'F', t: 2, pos: 2, emp: 0, gng: '0', rt: baseT + 0.15, c: null, sec: 4.99, ps: 3, wt: 26.4, sp: '3/1', spD: 4.0, fav: 0, tv: baseT + 0.05, by: '1¼', cp: 1.25, out: 'Winner Y' },
      { rid: 8003, dt: '2026-11-25', h: '11:30', p: 'Harlow', reg: 'GB', d: 415, gr: 'A6', tp: 'F', t: 1, pos: 3, emp: 0, gng: '-10', rt: baseT + 0.30, c: baseT + 0.20, sec: 5.01, ps: 4, wt: 26.5, sp: '5/1', spD: 6.0, fav: 0, tv: baseT + 0.02, by: '2¼', cp: 2.25, out: 'Winner Z' }
    ];
  }

  const pacote = {
    v: 1,
    geradoEm: 1797260000000,
    fonte: 'greyhoundapi-live',
    pistas: {
      '3159831863': {
        id: 3159831863, nome: 'Harlow', reg: 'GB',
        dists: [{ d: 415, n: 12000, t: [[1, 2100, 17.5], [2, 1950, 16.25], [3, 1900, 15.83], [4, 2050, 17.08], [5, 1800, 15.0], [6, 2200, 18.33]] }]
      }
    },
    treinadores: {
      '4236643945': { id: 4236643945, nome: 'S A Clark', r12: 1321, w12: 237, p12: 17.94, pistas: { Harlow: [186, 1106] } }
    },
    caes: {
      '10564159': { id: 10564159, nome: 'Salems Banshee', sex: 'b', cor: 'f', nasc: '2024-09-01', cio: '2026-08-03', pai: 'Orchestrate', mae: 'Stellas Fruity', dono: 'Miss S A Clark', tr: 'S A Clark', trId: 4236643945, car: { r: 33, w: 5, p: 15.15, ult: '2026-12-09', dUlt: 5, gr: [['A7', 20, 4], ['A6', 13, 1]] }, runs: mkRuns(27.10) },
      '711487834': { id: 711487834, nome: 'Tommys Birdy', sex: 'b', cor: 'bk', nasc: '2023-05-01', cio: '', pai: 'Sire B', mae: 'Dam B', dono: 'Mr B', tr: 'J Doe', car: { r: 40, w: 6, p: 15.0, ult: '2026-12-08', dUlt: 6, gr: [['A7', 25, 4]] }, runs: mkRuns(27.35) },
      '1399706255': { id: 1399706255, nome: 'Besties Boy', sex: 'd', cor: 'bk', nasc: '2023-01-01', cio: '', pai: 'Sire C', mae: 'Dam C', tr: 'A Smith', car: { r: 22, w: 3, p: 13.6, ult: '2026-12-07', dUlt: 7, gr: [['A7', 12, 2]] }, runs: mkRuns(27.55) }
    },
    corridas: [
      {
        rid: 3267191490, reg: 'GB', trId: 3159831863, pista: 'Harlow', dt: '2026-12-14', h: '10:32',
        utc: '2026-12-14T10:32:00Z', num: 1, gr: 'A7', d: 415, tp: 'F', hp: 0, gng: '', pr: '1st £120', st: 'scheduled',
        w: { t: 10.4, hum: 88, v: 15.5, raj: 28.8, dir: 'SW', p: 0, cond: 'overcast', r6: 0.2, r24: 0.2 },
        mkt: { id: '1.266841125', ts: 1797260000000, r: { '2': [3.4, 3.5], '3': [4.2, 4.4], '4': [6.8, 7.2] } },
        h2h: [{ a: 2, b: 3, vA: 2, vB: 1, e: 0, j: [{ dt: '2026-12-01', p: 'Harlow', d: 415, gr: 'A7', pA: 1, pB: 3, tA: 27.10, tB: 27.38 }] }],
        runners: [
          { t: 2, did: 10564159, n: 'Salems Banshee', sex: 'b', cor: 'f', nasc: '2024-09-01', tr: 'S A Clark', trId: 4236643945, dono: 'Miss S A Clark', wt: 26.6, dwt: 0.6, dUlt: 5, hpM: 0, nr: 0 },
          { t: 3, did: 711487834, n: 'Tommys Birdy', sex: 'b', cor: 'bk', nasc: '2023-05-01', tr: 'J Doe', wt: 28.0, dwt: -0.2, dUlt: 6, hpM: 0, nr: 0 },
          { t: 4, did: 1399706255, n: 'Besties Boy', sex: 'd', cor: 'bk', nasc: '2023-01-01', tr: 'A Smith', wt: 31.2, dwt: 0.0, dUlt: 7, hpM: 0, nr: 0 }
        ]
      }
    ],
    resultados: [
      {
        rid: 4174256435, reg: 'IE', trId: 2176379294, pista: 'Youghal', dt: '2026-12-14', h: '11:09',
        utc: '2026-12-14T11:09:00Z', num: 1, gr: 'A6', d: 480, tp: 'F', hp: 0, gng: '-.40 Slow',
        pr: '1st €275 | 2nd €75', fc: '(4-2) €11.50', tc: '(4-2-1) €35.00',
        pos: [
          { p: 1, t: 4, did: 3709916007, n: 'Glenfinn Wild', tr: 'K Cronin', sp: '5/2', spD: 3.5, fav: 1, rt: 30.52, c: 30.12, wt: 29.5, kmh: 56.62, by: '2', cp: 2 },
          { p: 2, t: 2, did: 3709916008, n: 'Irish Rival', tr: 'M Walsh', sp: '4/1', spD: 5.0, fav: 0, rt: 30.68, c: 30.28, wt: 30.1, by: '2', cp: 2 }
        ],
        nr: []
      }
    ]
  };

  const lote = gapi.converterPacote(pacote, banco);
  assert.strictEqual(lote.vazio, false);
  G.motor.mesclar(banco, lote);

  // Unificou com o raceId e dogId já existentes do Racing Post!
  const cor = banco.corridas['2240100'];
  assert.ok(cor, 'deve unificar a corrida no id RP 2240100');
  assert.strictEqual(cor.fontes.form > 0, true);
  assert.strictEqual(cor.fontes.stats > 0, true);
  assert.strictEqual(cor.clima.tempC, 10.4);
  assert.strictEqual(cor.mercadoBf.runners[2].back, 3.4);
  assert.strictEqual(cor.h2h.length, 1);
  assert.strictEqual(cor.stats.trapsRecentes[6].v, 2200);
  assert.strictEqual(cor.stats.porCao[2].grade.v, 4);

  const cao = banco.caes['555111'];
  assert.ok(cao, 'deve unificar o galgo no id RP 555111');
  assert.strictEqual(cao.dono, 'Miss S A Clark');
  assert.strictEqual(cao.cio, '2026-08-03');
  assert.strictEqual(cao.carreira.corridas, 33);
  assert.strictEqual(cao.treinadorStats.corridas12m, 1321);

  const pista = banco.pistas['69'];
  assert.ok(pista && Array.isArray(pista.trapsPorDist) && pista.trapsPorDist[0].dist === 415);

  // Resultado da Irlanda (IE -> IRE) com going -.40 Slow -> -40 e forecast/tricast
  const resIe = banco.resultados['gapi:4174256435'];
  assert.ok(resIe);
  assert.strictEqual(resIe.pais, 'IRE');
  assert.strictEqual(resIe.pistaId, '59');
  assert.strictEqual(resIe.going, -40);
  assert.strictEqual(resIe.premio, 275);
  assert.deepStrictEqual(resIe.forecast, { traps: [4, 2], valor: 11.5 });

  // Motor analisa + protocolo + comparação técnica UK sem NaN/undefined
  const acesso = {
    cao: (id) => banco.caes[id] || null,
    runsDe: (id) => Object.values(banco.runs[id] || {}).sort((a, b) => (b.inicio || 0) - (a.inicio || 0)),
    pista: (id) => banco.pistas[id] || null,
    resultado: (id) => banco.resultados[id] || null
  };
  const an = G.motor.analisar(cor, acesso);
  assert.strictEqual(an.ok, true);
  assert.strictEqual(an.ranking[0], 2, 'Salems Banshee (27.10s) deve liderar o ranking');
  const prot = G.motor.protocolo(cor, an, acesso, {});
  assert.strictEqual(prot.ok, true);
  assert.ok(!/undefined|NaN/.test(JSON.stringify(an)));
  assert.ok(!/undefined|NaN/.test(prot.textoFormatado));

  const compUk = G.motor.compararTemposUk(cor, an, acesso, 2, 3);
  assert.strictEqual(compUk.ok, true);
  assert.strictEqual(compUk.conclusao.preferido, 'A');

  // Atualização mais recente (20 min depois) deve atualizar Betfair Exchange e clima!
  const pacote2 = JSON.parse(JSON.stringify(pacote));
  pacote2.geradoEm = 1797261200000;
  pacote2.corridas[0].mkt.r['2'] = [2.9, 2.98];
  pacote2.corridas[0].w.t = 11.2;
  const lote2 = gapi.converterPacote(pacote2, banco);
  G.motor.mesclar(banco, lote2);
  assert.strictEqual(banco.corridas['2240100'].mercadoBf.runners[2].back, 2.9);
  assert.strictEqual(banco.corridas['2240100'].clima.tempC, 11.2);
});

// 4. Enriquecimento RP (curvas, observações, trials, Post Pick) + Austrália (8 boxes) + Método Greyhounds Analytics (A-G)
teste('converterPacote preserva curvas/obs do RP, suporta AU 8 boxes e gera Método Greyhounds Analytics (A-G, V1/V2, perfis e evitar)', () => {
  const banco = G.motor.bancoVazio();
  const pacote = {
    v: 1,
    geradoEm: 1797300000000,
    fonte: 'greyhoundapi-live',
    pistas: {
      '294818340': {
        id: 294818340, nome: 'Bet Nation Angle Park', reg: 'AU',
        dists: [{ d: 342, n: 4664, t: [[1, 1097, 23.52], [2, 801, 17.17], [3, 137, 2.94], [4, 722, 15.48], [5, 596, 12.78], [6, 206, 4.42], [7, 559, 11.99], [8, 539, 11.56]] }]
      }
    },
    caes: {
      '201': {
        id: 201, rpDid: '590001', nome: 'Split Master', sex: 'd', cor: 'bk', nasc: '2024-01-01',
        runs: [
          { dt: '2026-12-08', h: '14:00', p: 'Sheffield', reg: 'GB', d: 500, gr: 'A5', t: 1, pos: 1, gng: '0', c: 29.10, sec: 4.25, cur: '1111', obs: 'Rls,QAw,ALd' },
          { dt: '2026-12-01', h: '14:00', p: 'Sheffield', reg: 'GB', d: 500, gr: 'A5', t: 1, pos: 2, gng: '0', c: 29.18, sec: 4.28, cur: '1112', obs: 'Rls,EP,Ld1' },
          { dt: '2026-11-24', h: '14:00', p: 'Sheffield', reg: 'GB', d: 500, gr: 'A5', t: 2, pos: 1, gng: '0', c: 29.14, sec: 4.26, cur: '1111', obs: 'QAw,ALd' }
        ]
      },
      '202': {
        id: 202, rpDid: '590002', nome: 'Late Closer', sex: 'b', cor: 'f', nasc: '2023-08-01',
        runs: [
          { dt: '2026-12-08', h: '14:20', p: 'Sheffield', reg: 'GB', d: 500, gr: 'A6', t: 5, pos: 2, gng: '0', c: 29.45, sec: 4.48, cur: '6543', obs: 'SAw,RnOn' },
          { dt: '2026-12-01', h: '14:20', p: 'Sheffield', reg: 'GB', d: 500, gr: 'A6', t: 6, pos: 1, gng: '0', c: 29.40, sec: 4.45, cur: '5432', obs: 'SAw,FnWll' },
          { dt: '2026-11-24', h: '14:20', p: 'Sheffield', reg: 'GB', d: 500, gr: 'A6', t: 5, pos: 3, gng: '0', c: 29.52, sec: 4.50, cur: '6543', obs: 'SAw,RnOn' }
        ]
      },
      '203': {
        id: 203, rpDid: '590003', nome: 'Fading Front', sex: 'd', cor: 'bd', nasc: '2023-04-01',
        runs: [
          { dt: '2026-12-08', h: '14:40', p: 'Sheffield', reg: 'GB', d: 500, gr: 'A6', t: 3, pos: 5, gng: '0', c: 29.85, sec: 4.30, cur: '1135', obs: 'QAw,Fd' },
          { dt: '2026-12-01', h: '14:40', p: 'Sheffield', reg: 'GB', d: 500, gr: 'A6', t: 3, pos: 4, gng: '0', c: 29.80, sec: 4.31, cur: '1234', obs: 'EP,EvCh' },
          { dt: '2026-11-24', h: '14:40', p: 'Sheffield', reg: 'GB', d: 500, gr: 'A6', t: 4, pos: 5, gng: '0', c: 29.88, sec: 4.29, cur: '2245', obs: 'Fd' }
        ]
      }
    },
    corridas: [
      {
        rid: 77701, rpId: '2240537', reg: 'GB', pista: 'Sheffield', dt: '2026-12-15', h: '11:01',
        utc: '2026-12-15T11:01:00Z', num: 1, gr: 'A6', d: 500, tp: 'F', hp: 0, pp: [1, 5, 3], nap: 1,
        runners: [
          { t: 1, did: 201, rpDid: '590001', n: 'Split Master', com: 'Drops in grade, clear early', sem: 'M', ts: 98 },
          { t: 3, did: 203, rpDid: '590003', n: 'Fading Front', com: 'Needs to stay', sem: 'M', ts: 90 },
          { t: 5, did: 202, rpDid: '590002', n: 'Late Closer', com: ' finishes strongly', sem: 'W', ts: 94 }
        ]
      },
      {
        rid: 88801, reg: 'AU', trId: 294818340, pista: 'Bet Nation Angle Park', dt: '2026-12-15', h: '11:35',
        utc: '2026-12-15T01:05:00Z', num: 1, gr: 'G5', d: 342, tp: 'F', hp: 0,
        w: { t: 24.5, cond: 'clear', v: 12.0 },
        mkt: { id: '1.999', ts: 1797300000000, r: { '1': [2.1, 2.2], '8': [4.5, 4.7] } },
        runners: [
          { t: 1, did: 901, n: 'Aus Box One' },
          { t: 8, did: 908, n: 'Aus Box Eight' }
        ]
      }
    ],
    resultados: []
  };

  const lote = gapi.converterPacote(pacote, banco);
  G.motor.mesclar(banco, lote);

  // Corrida UK recebeu rpId numérico, Post Pick, comentários, curvas e remarks!
  const cUk = banco.corridas['2240537'];
  assert.ok(cUk);
  assert.deepStrictEqual(cUk.postPick, [1, 5, 3]);
  assert.strictEqual(cUk.nap, true);
  const runs201 = Object.values(banco.runs['590001']);
  assert.strictEqual(runs201[0].curvas, '1111');
  assert.strictEqual(runs201[0].obs, 'Rls,QAw,ALd');

  // Corrida AU mapeada para 'au:angle-park' com 8 boxes, stats de 8 boxes, clima e Betfair!
  const pAu = banco.pistas['au:angle-park'];
  assert.ok(pAu && pAu.pais === 'AUS');
  assert.strictEqual(pAu.trapsPorDist[0].traps[8].pct, 11.56);
  const cAu = banco.corridas['au:gapi-88801'];
  assert.ok(cAu && cAu.corredores.length === 8);
  assert.strictEqual(cAu.mercadoBf.runners[8].back, 4.5);

  // Método Greyhounds Analytics completo (A -> G)
  const acesso = {
    cao: (id) => banco.caes[id] || null,
    runsDe: (id) => Object.values(banco.runs[id] || {}).sort((a, b) => (b.inicio || 0) - (a.inicio || 0)),
    pista: (id) => banco.pistas[id] || null,
    resultado: (id) => banco.resultados[id] || null
  };
  const an = G.motor.analisar(cUk, acesso);
  const prot = G.motor.protocolo(cUk, an, acesso, {});
  assert.ok(prot.analytics, 'prot.analytics deve estar preenchido');
  const ga = prot.analytics;

  const p1 = ga.participantes.find((x) => x.trap === 1);
  const p3 = ga.participantes.find((x) => x.trap === 3);
  const p5 = ga.participantes.find((x) => x.trap === 5);
  assert.strictEqual(p1.perfilCodigo, 'SPLIT');
  assert.strictEqual(p1.desceCategoria, true); // A5 -> A6!
  assert.strictEqual(p5.perfilCodigo, 'RECUPERADOR');
  assert.strictEqual(p3.perfilCodigo, 'PERDEDOR_POSICAO');

  // Classificação no formato obrigatório "1º — Trap 1 — Split Master"
  assert.strictEqual(ga.classificacao[0].linhaFormatada, '1º — Trap 1 — Split Master');

  // AVBs com seleção V1 / V2 explícita
  const avb15 = ga.avbs.find((x) => x.v1.trap === 1 && x.v2.trap === 5);
  assert.ok(avb15);
  assert.strictEqual(avb15.selecao, 'V1');
  const avb35 = ga.avbs.find((x) => x.v1.trap === 3 && x.v2.trap === 5);
  assert.ok(avb35);
  assert.strictEqual(avb35.selecao, 'V2'); // #5 Late Closer vence #3 Fading Front -> V2!

  // Texto A -> G completo e sem valores quebrados
  ['A. IDENTIFICAÇÃO', 'B. ANÁLISE DOS PARTICIPANTES', 'C. DINÂMICA PROVÁVEL', 'D. CLASSIFICAÇÃO PREVISTA', 'E. MELHORES AVBs', 'F. TOP 3', 'G. CONCLUSÃO'].forEach((sec) => {
    assert.ok(ga.textoFormatado.includes(sec), 'Falta seção ' + sec);
  });
  assert.ok(!/undefined|NaN|\[object Object\]/.test(ga.textoFormatado));
});

// 7. Deduplicação de abreviações do Racing Post ('Newc' === 'Newcastle', 'Towc' === 'Towcester') + auto-limpeza de '00:00' no banco
teste('unifica abreviações RP (Newc/Towc/Mulgr) com corridas HH:MM da GreyhoundAPI e auto-limpa duplicatas 00:00 do IndexedDB', () => {
  assert.strictEqual(gapi.resolverPistaGapi('Newc', 'GB').id, '6');
  assert.strictEqual(gapi.resolverPistaGapi('Newcastle', 'GB').id, '6');
  assert.strictEqual(gapi.resolverPistaGapi('Towc', 'GB').id, '98');
  assert.strictEqual(gapi.resolverPistaGapi('Towcester', 'GB').id, '98');
  assert.strictEqual(gapi.resolverPistaGapi('Mulgr', 'IE').id, '53');

  // 1) mesclarRunsRpNoCao em sincronizar-uk.js: funde 'Newc' 00:00 dentro de 'Newcastle' 11:27 sem duplicar!
  const syncUk = require('../../ferramentas/sincronizar-uk.js');
  const caoObj = {
    id: 1381497006,
    runs: [
      { rid: 412142237, dt: '2026-12-08', h: '11:27', p: 'Newcastle', reg: 'GB', d: 480, gr: 'A4', tp: 'F', t: 1, pos: 6, c: 30.19, sec: 4.72 },
      { rid: null, rpRid: '2238964', dt: '2026-12-08', h: '00:00', p: 'Newc', reg: 'GB', d: 480, gr: 'A4', tp: 'F', t: 1, pos: 6, c: 30.19, cur: '6666', obs: 'Fcd-Ck1', tr: 0 }
    ]
  };
  syncUk.mesclarRunsRpNoCao(caoObj, [
    { data: '2026-12-08', hora: '00:00', pista: 'Newc', dist: 480, grade: 'A4', trap: 1, pos: 6, calc: 30.19, curvas: '6666', obs: 'Fcd-Ck1', raceId: '2238964', trial: false }
  ], 'GB');
  assert.strictEqual(caoObj.runs.length, 1, 'Não pode duplicar corrida oficial 11:27 + 00:00');
  assert.strictEqual(caoObj.runs[0].h, '11:27');
  assert.strictEqual(caoObj.runs[0].p, 'Newcastle');
  assert.strictEqual(caoObj.runs[0].cur, '6666');
  assert.strictEqual(caoObj.runs[0].obs, 'Fcd-Ck1');
  assert.strictEqual(caoObj.runs[0].rpRid, '2238964');

  // 2) Auto-cura no navegador (mesclar): se o IndexedDB antigo já tinha '2026-12-08 00:00|6' e '2026-12-08 11:27|6' separados, funde e apaga a sobra 00:00!
  const banco = G.motor.bancoVazio();
  banco.runs['592570'] = {
    '2026-12-08 00:00|6': {
      chave: '2026-12-08 00:00|6', raceId: '2238964', data: '2026-12-08', hora: '00:00', inicio: Date.parse('2026-12-08T00:00:00Z'),
      pistaId: '6', pista: 'Newcastle', dist: 480, estado: 'correu', trap: 1, split: 4.72, curvas: '6666', pos: 6, posTxt: '6th',
      empate: false, grade: 'A4', calc: 30.19, obs: 'Fcd-Ck1', trial: false, tipo: 'F', fonte: 'dog', sp: '3/1', spDec: 4, fav: false
    }
  };
  const pac = {
    v: 1, geradoEm: 1797350000000, pistas: {}, treinadores: {},
    caes: { '1381497006': { id: 1381497006, rpDid: '592570', runs: caoObj.runs } },
    corridas: [{ rid: 991, rpId: '2240443', reg: 'GB', pista: 'Newcastle', dt: '2026-12-15', h: '11:09', utc: '2026-12-15T11:09:00Z', num: 1, gr: 'A4', d: 480, tp: 'F', runners: [{ t: 1, did: 1381497006, rpDid: '592570', n: 'Whitehills Magic' }] }],
    resultados: []
  };
  const lote = gapi.converterPacote(pac, banco);
  const mud = G.motor.mesclar(banco, lote);
  const chavesRuns = Object.keys(banco.runs['592570']);
  assert.deepStrictEqual(chavesRuns, ['2026-12-08 11:27|6'], 'Deve apagar a duplicata 00:00|6 e manter apenas 11:27|6');
  assert.strictEqual(banco.runs['592570']['2026-12-08 11:27|6'].curvas, '6666');
  assert.strictEqual(banco.runs['592570']['2026-12-08 11:27|6'].obs, 'Fcd-Ck1');
  assert.strictEqual(banco.runs['592570']['2026-12-08 11:27|6'].raceId, '2238964');
  assert.ok(mud.runs.includes('592570'), 'Deve marcar runs[592570] como alterado para regravar o IndexedDB');
});

// 8. Unificação completa Austrália (RaceHub + GreyhoundAPI Live) sem duplicatas em qualquer ordem de chegada
teste('unifica corridas, galgos e runs AUS entre RaceHub e GreyhoundAPI Live em qualquer ordem (zero duplicatas, PIR + 25 runs + Betfair volume + treinador 12m)', () => {
  const pacAus = {
    geradoEm: 1797351000000,
    reunioes: [{
      country: 'AU', state: 'SA', track: 'Angle Park', date: '2026-12-15',
      corridas: [{
        raceId: 'rh_ap_r1', raceNumber: 1, distance: 342, raceClass: 'Grade 5',
        startTime: '2026-12-15T01:05:00.000Z', status: 'OPEN',
        runners: [
          {
            tabNo: 1, boxNumber: 1, entityId: 'dog_mabel', name: "MABEL'S MAGIC", sex: 'B', trainer: 'Kevin Bewley',
            odds: [{ bookmaker: 'SP', winOdds: 1.75 }],
            stats: { trackDistance: { t: 10, w: 4 }, trackDistanceBox: { t: 4, w: 2 } },
            formEntries: [
              { date: '2026-11-29', track: 'Angle Park', distance: 342, grade: 'Grade 5', box: 1, finishPosition: 1, raceTime: 19.65, winTime: 19.65, firstSec: 4.58, pir: '211', weight: 27.1, startingPrice: 2.1 }
            ]
          },
          {
            tabNo: 3, boxNumber: 3, entityId: 'dog_osprey', name: 'OSPREY CHRONOS', sex: 'D', trainer: 'Kevin Bewley',
            odds: [{ bookmaker: 'SP', winOdds: 6.5 }],
            formEntries: []
          }
        ]
      }]
    }]
  };

  const pacUkAu = {
    v: 1, geradoEm: 1797352000000,
    pistas: {
      '294818340': { id: 294818340, nome: 'Angle Park', reg: 'AU', dists: [{ d: 342, n: 4664, t: [[1, 1097, 23.52], [3, 600, 12.86]] }] }
    },
    treinadores: {
      '3260100080': { id: 3260100080, nome: 'Kevin Bewley', r12: 1062, w12: 191, p12: 17.98, pistas: { 'Angle Park': [102, 557] } }
    },
    caes: {
      '2759197276': {
        id: 2759197276, nome: "Mabel's Magic", tr: 'Kevin Bewley', trId: 3260100080,
        car: { r: 19, w: 7, p: 36.84, ult: '2026-11-29', dUlt: 15, gr: [['G5', 13, 2], ['G6', 4, 4]] },
        runs: [
          { rid: 3823981314, dt: '2026-11-29', h: '20:15', u: Math.round(Date.parse('2026-11-29T09:45:00Z') / 1000), p: 'Angle Park', reg: 'AU', d: 342, gr: 'G5', tp: 'F', t: 1, pos: 1, rt: 19.65, sec: 4.58, ps: 1, wt: 27.1, bfB: 2.24, bfL: 2.30, kmh: 62.66, tv: 19.65 },
          { rid: 3800000001, dt: '2026-10-10', h: '19:30', u: Math.round(Date.parse('2026-10-10T09:00:00Z') / 1000), p: 'Angle Park', reg: 'AU', d: 342, gr: 'G6', tp: 'F', t: 8, pos: 7, rt: 20.31, sec: 4.71, ps: 6, wt: 27.0, tv: 19.80 }
        ]
      }
    },
    corridas: [{
      rid: 952340697, reg: 'AU', trId: 294818340, pista: 'Angle Park', dt: '2026-12-15', h: '11:35',
      utc: '2026-12-15T01:05:00Z', num: 1, gr: 'G5', d: 342, tp: 'F',
      w: { t: 29.8, cond: 'mainly clear', v: 9.4 },
      mkt: { id: '1.2519', ts: 1797352000000, vol: 4820, r: { '1': [1.80, 1.82], '3': [8.40, 8.80] } },
      h2h: [{ a: 1, b: 3, vA: 2, vB: 0, e: 0, j: [{ dt: '2026-11-29', p: 'Angle Park', d: 342, gr: 'G5', pA: 1, pB: 5, tA: 19.65, tB: 20.06 }] }],
      runners: [
        { t: 1, did: 2759197276, n: "Mabel's Magic", tr: 'Kevin Bewley', trId: 3260100080, wt: 27.1, dUlt: 15 },
        { t: 3, did: 1007230553, n: 'Osprey Chronos', tr: 'Kevin Bewley', trId: 3260100080, wt: 32.4, dUlt: 7 }
      ]
    }],
    resultados: []
  };

  // Testa AMBAS as ordens: (A) GreyhoundAPI primeiro -> RaceHub depois, e (B) RaceHub primeiro -> GreyhoundAPI depois
  for (const gapiPrimeiro of [true, false]) {
    const b = G.motor.bancoVazio();
    if (gapiPrimeiro) {
      G.motor.mesclar(b, gapi.converterPacote(pacUkAu, b));
      G.motor.mesclar(b, G.motor.racehub.normalizarPacote(pacAus));
    } else {
      G.motor.mesclar(b, G.motor.racehub.normalizarPacote(pacAus));
      G.motor.mesclar(b, gapi.converterPacote(pacUkAu, b));
    }
    const idsCor = Object.keys(b.corridas);
    assert.deepStrictEqual(idsCor, ['au:rh_ap_r1'], 'Não deve sobrar au:gapi-* duplicado (gapiPrimeiro=' + gapiPrimeiro + ')');
    const cor = b.corridas['au:rh_ap_r1'];
    assert.strictEqual(cor.mercadoBf.volume, 4820);
    assert.strictEqual(cor.mercadoBf.runners[1].back, 1.80);
    assert.strictEqual(cor.clima.tempC, 29.8);
    assert.ok(cor.h2h && cor.h2h.length === 1);
    assert.ok(cor.stats.trapsRecentes[1] && cor.stats.porCao[1].pista, 'Deve preservar trapsRecentes GAPI + porCao RaceHub');

    const cao = b.caes['au:dog_mabel'];
    assert.ok(cao && !b.caes['au:gapi-2759197276'], 'Galgo AUS unificado sem sobra au:gapi-*');
    assert.strictEqual(cao.carreira.corridas, 19);
    assert.strictEqual(cao.treinadorStats.corridas12m, 1062);

    const runs = Object.values(b.runs['au:dog_mabel']);
    assert.strictEqual(runs.length, 2, 'Run de 2026-11-29 do RaceHub (12:00) e da GAPI (20:15) devem fundir numa única linha + run extra #2 da GAPI');
    const r29 = runs.find((r) => r.data === '2026-11-29');
    assert.strictEqual(r29.curvas, '211', 'Preserva PIR do RaceHub');
    assert.strictEqual(r29.hora, '20:15', 'Usa horário local real da GAPI');
    assert.strictEqual(r29.inicio, Date.parse('2026-11-29T09:45:00Z'), 'Usa UTC exato da GAPI');
    assert.strictEqual(r29.bfBack, 2.24);
    assert.ok(!r29.calcBruto, 'Corridas AUS têm going=0 e nunca marcam calcBruto');
    const r10 = runs.find((r) => r.data === '2026-10-10');
    assert.strictEqual(r10.pos, 7, 'Suporta 7º/8º colocados na Austrália');
    assert.strictEqual(r10.going, 0);
    assert.ok(!r10.calcBruto);
  }
});

// 9. Corridas Handicap (HP) na GreyhoundAPI: Scr (0m), rejeição do placeholder [1,1,1,1,1,1], recuperação via CalTm e remarks (Rxx)/(Scr)
teste('converterPacote preserva Scr=0m em corridas HP, rejeita placeholder [1,1,1,1,1,1] recuperando marcas via CalTm e lê remarks (R18)/(Scr)', () => {
  const lr18 = G.motor.remarks.ler('(R18) ALd,Rls-Mid');
  assert.strictEqual(lr18.liderou, true);
  assert.strictEqual(lr18.estilo, 'meio');
  assert.strictEqual(lr18.limpa, true);

  const lrScr = G.motor.remarks.ler('(Scr) SAw,Crd1');
  assert.strictEqual(lrScr.largada, 'lenta');
  assert.strictEqual(lrScr.limpa, false);
  assert.strictEqual(lrScr.problemas.length, 1);

  const b = G.motor.bancoVazio();
  const pacHp = {
    v: 1,
    geradoEm: 1797420000000,
    fonte: 'greyhoundapi-live',
    pistas: {},
    caes: {
      '501': { id: 501, nome: 'Crystal Callie', sex: 'b', runs: [{ dt: '2026-12-01', h: '14:00', p: 'Sheffield', reg: 'GB', d: 500, gr: 'A8', t: 1, pos: 3, gng: '0', c: 30.83, obs: 'Rls,EP' }] },
      '505': { id: 505, nome: 'Be My Lass', sex: 'b', runs: [{ dt: '2026-12-01', h: '15:00', p: 'Sheffield', reg: 'GB', d: 500, gr: 'A2', t: 5, pos: 1, gng: '0', c: 29.69, obs: 'Mid,RnOn' }] },
      '506': { id: 506, nome: 'Dusty Path', sex: 'd', runs: [{ dt: '2026-12-03', h: '16:00', p: 'Sheffield', reg: 'GB', d: 500, gr: 'HP', t: 6, pos: 1, gng: '0', c: 29.80, obs: '(Scr) LdRnIn' }] }
    },
    corridas: [
      // Pré-corrida com hp=0 na GAPI mas gr='HP' e dois cães no Scratch (hpM=0)
      {
        rid: 901, rpId: '2241214', reg: 'GB', pista: 'Sheffield', dt: '2026-12-18', h: '19:18',
        utc: '2026-12-18T19:18:00Z', num: 4, gr: 'HP', d: 500, tp: 'F', hp: 0, st: 'scheduled',
        runners: [
          { t: 1, did: 501, n: 'Crystal Callie', hpM: 14 },
          { t: 5, did: 505, n: 'Be My Lass', hpM: 0 },
          { t: 6, did: 506, n: 'Dusty Path', hpM: 0 }
        ]
      },
      // Pós-corrida em que a GAPI sobrescreveu todos os runners com hpM=1, mas o resultado traz c e rt oficiais (going -10)
      {
        rid: 902, rpId: '2240846', reg: 'GB', pista: 'Sheffield', dt: '2026-12-17', h: '11:19',
        utc: '2026-12-17T11:19:00Z', num: 1, gr: 'HP', d: 500, tp: 'F', hp: 0, st: 'complete', gng: '-10',
        runners: [
          { t: 1, did: 601, n: 'Baby Bono', hpM: 1 },
          { t: 3, did: 603, n: 'Cape Liberty', hpM: 1 },
          { t: 4, did: 604, n: 'Black Pear Ace', hpM: 1 },
          { t: 6, did: 606, n: 'Trickys Matilda', hpM: 1 }
        ]
      }
    ],
    resultados: [
      {
        rid: 902, reg: 'GB', pista: 'Sheffield', dt: '2026-12-17', h: '11:19', utc: '2026-12-17T11:19:00Z',
        num: 1, gr: 'HP', d: 500, tp: 'F', hp: 0, gng: '-10',
        pos: [
          { p: 1, t: 3, did: 603, n: 'Cape Liberty', rt: 29.84, c: 30.38 },
          { p: 2, t: 6, did: 606, n: 'Trickys Matilda', rt: 29.98, c: 29.88 },
          { p: 3, t: 4, did: 604, n: 'Black Pear Ace', rt: 30.05, c: 30.43 },
          { p: 6, t: 1, did: 601, n: 'Baby Bono', rt: 30.47, c: 31.49 }
        ],
        nr: []
      }
    ]
  };

  G.motor.mesclar(b, gapi.converterPacote(pacHp, b));

  const cPre = b.corridas['2241214'];
  assert.strictEqual(cPre.handicap, true);
  assert.strictEqual(cPre.corredores.find((x) => x.trap === 1).handicapM, 14);
  assert.strictEqual(cPre.corredores.find((x) => x.trap === 5).handicapM, 0, 'Scr (0m) deve permanecer 0 e não null');
  assert.strictEqual(cPre.corredores.find((x) => x.trap === 6).handicapM, 0, 'Scr (0m) deve permanecer 0 e não null');

  const cPos = b.corridas['2240846'];
  assert.strictEqual(cPos.handicap, true);
  assert.deepStrictEqual(
    [1, 3, 4, 6].map((t) => cPos.corredores.find((x) => x.trap === t).handicapM),
    [14, 8, 6, 0],
    'Deve ignorar placeholder [1,1,1,1] e recuperar marcas exatas [14, 8, 6, 0] via CalTm'
  );
});

// 10. Fallback resiliente multi-fonte (Timeform UK + GBGB API + GRI Irlanda) quando o Racing Post responde 403 + dialetos de remarks
teste('parsearCardTimeformHtml, parsearFichaGriHtml e remarks.ler cobrem UK e Irlanda quando o Racing Post bloqueia com 403', () => {
  // Dialetos GBGB e GRI Irlanda no leitor de remarks
  const lrGbgb = G.motor.remarks.ler('QuickAw,Rails,Bumped1,FcdTCk3,LedRunIn');
  assert.strictEqual(lrGbgb.largada, 'rapida');
  assert.strictEqual(lrGbgb.estilo, 'rails');
  assert.strictEqual(lrGbgb.liderou, true);
  assert.strictEqual(lrGbgb.problemas.length, 2);

  const lrGri = G.motor.remarks.ler('VSlaw,MsdBk,BmpRu,BBlk 3,LdNrL');
  assert.strictEqual(lrGri.largada, 'muito_lenta');
  assert.strictEqual(lrGri.liderou, true);
  assert.strictEqual(lrGri.problemas.length, 2);

  // Parser Timeform UK (com <table> interna dentro de <tbody class="rpb">)
  const htmlTf = `
    <div class="rpf-verdict-tri">
      <img class="rpf-verdict-selection-trap" src="/img/trap-3.png" alt="3" />
      <img class="rpf-verdict-selection-trap" src="/img/trap-1.png" alt="1" />
      <img class="rpf-verdict-selection-trap" src="/img/trap-4.png" alt="4" />
    </div>
    <table>
      <tbody class="rpb" data-trap="1" data-mstr="72">
        <tr><td><a class="rpb-greyhound">POLICIA</a></td></tr>
        <tr><td><span title="The greyhound's seed">Middle</span></td></tr>
        <tr><td class="rpb-one-line-comment"><b>Strong claims from the inside.</b></td></tr>
        <tr class="rpb-recent-form"><td>
          <table class="recent-form"><tbody>
            <tr>
              <td class="recent-form-meeting-date" title="Rls,EP,Chl4"><a href="/greyhound-racing/results/towcester/1755/2026-12-12/1">12/12/2026</a></td>
              <td title="Flat">F</td><td title="Towcester">Tow</td><td>500m</td><td>A5</td><td></td><td>89</td>
              <td>1</td><td>3.83</td><td>1223</td><td>4</td><td>1&frac12;</td><td>1.02</td><td>13/2</td><td>28.80</td><td>80</td><td>72</td>
            </tr>
          </tbody></table>
        </td></tr>
      </tbody>
    </table>`;
  const tf = syncUk.parsearCardTimeformHtml(htmlTf);
  assert.deepStrictEqual(tf.postPick, [3, 1, 4]);
  assert.strictEqual(tf.corredores.length, 1);
  assert.strictEqual(tf.corredores[0].semente, 'M');
  assert.strictEqual(tf.corredores[0].comentario, 'Strong claims from the inside.');
  assert.strictEqual(tf.corredores[0].runs.length, 1);
  assert.strictEqual(tf.corredores[0].runs[0].curvas, '1223');
  assert.strictEqual(tf.corredores[0].runs[0].obs, 'Rls,EP,Chl4');
  assert.strictEqual(tf.corredores[0].runs[0].hora, '17:55');

  // Parser GRI Irlanda (20 colunas com jardas -> metros, peso lbs -> kg, curvas e remarks)
  const htmlGri = `
    <table>
      <tr>
        <td>12-Dec-26</td><td>72 &nbsp;</td><td>525R</td>
        <td><img src="/static/img/igb/traps/1_small.gif" alt="Trap 1" /></td>
        <td>2.27</td><td>3322</td><td>1</td><td>3.5L</td><td>Hawkfield Derby</td><td>6D</td>
        <td>29.03</td><td>-.30 Slow</td><td>FcdCk4,LdNrL</td><td>5/2</td><td>SPK</td>
        <td>29.03&#42;</td><td>W</td><td>A1</td><td>A2</td><td></td>
      </tr>
    </table>`;
  const gri = syncUk.parsearFichaGriHtml(htmlGri);
  assert.strictEqual(gri.semente, 'W');
  assert.strictEqual(gri.runs.length, 1);
  assert.strictEqual(gri.runs[0].pista, 'Shelbourne Park');
  assert.strictEqual(gri.runs[0].dist, 480);
  assert.strictEqual(gri.runs[0].curvas, '3322');
  assert.strictEqual(gri.runs[0].obs, 'FcdCk4,LdNrL');
  assert.strictEqual(gri.runs[0].byTxt, '3½');
  assert.strictEqual(gri.runs[0].going, -30);
  assert.strictEqual(gri.runs[0].spDec, 3.5);
});

if (!process.exitCode) {
  console.log('greyhoundapi.test.js: ' + passou + ' testes passaram.');
}
