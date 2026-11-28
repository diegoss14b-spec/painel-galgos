// Exercita as telas já escritas (corridas, corrida, dados, ajuda) com um motor de mentira que devolve
// objetos no formato do contrato. Serve para pegar erros das telas antes de o motor real existir.
'use strict';
const path = require('path');
const W = process.argv[2];
const dom = require(path.join(W, 'fonte/testes/dom-falso.js'));
dom.instalar();
require(path.join(W, 'fonte/motor/util.js'));
const G = globalThis.G;
const agora = Date.now();
function cao(trap, i) {
  const fora = trap === 5;
  return { trap, dogId: fora ? null : String(100 + trap), nome: fora ? null : 'Galgo ' + trap, fora, motivoFora: fora ? 'vago' : null, sexo: trap % 2 ? 'D' : 'B', idadeMeses: 20 + trap * 7, faixaEtaria: 'auge', peso: 30 + trap, pesoDelta: 0.2, diasParado: 7, cio: null, semanasDesdeCio: null,
    nComp: 5, nTotal: 20, fonteTempo: 'pista+distância', base: 29.5 + trap * 0.05, mu: 29.6 + trap * 0.05, sigma: 0.26, ajustes: [{ chave: 'transito', seg: 0.08, texto: 'trânsito esperado' }], melhor: 29.4, mediaUlt3: 29.6, ultimo: 29.7, tendencia: -0.02,
    splitMed: 4.6, nSplit: 5, posCurva1: trap, lider: { n: 1, de: 5 }, estilo: 'rails', trapCoerente: trap < 3, problemasRecentes: { n: 2, de: 5 }, consistencia: 0.2, gradeAnterior: 'A9', movimentoGrade: 'igual', vitorias: { n: 1, de: 5 }, top3: { n: 3, de: 5 },
    rp: { previsao: 29.8, spPrev: '5/2', spPrevDec: 3.5, comentario: 'x', topSpeed: 90, noPostPick: null }, pVencer: fora ? 0 : 0.2, pTop2: 0.4, pTop3: fora ? 0 : 0.6, posMedia: 3, oddJusta: 5, oddTop3: 1.67, rank: fora ? null : trap > 5 ? 5 : trap,
    etiquetas: [{ texto: 'corridas limpas', tipo: 'bom', dica: 'sem trânsito' }, { texto: 'veterano', tipo: 'alerta', dica: '4 anos ou mais' }], dadosFracos: trap === 6, motivoFraco: trap === 6 ? 'só 1 corrida comparável' : null };
}
function analiseFalsa(corrida, acesso) {
  if (corrida.id === '2') return { raceId: '2', ok: false, falta: 'form', avisos: [], caes: [] };
  const caes = [1, 2, 3, 4, 5, 6].map(cao);
  (acesso.fora || []).forEach((t) => { caes[t - 1].fora = true; caes[t - 1].motivoFora = 'retirado por você'; });
  const ativos = caes.filter((d) => !d.fora);
  const matriz = {};
  ativos.forEach((a) => { matriz[a.trap] = {}; ativos.forEach((b) => { if (a.trap !== b.trap) matriz[a.trap][b.trap] = a.trap < b.trap ? 0.6 + 0.03 * (b.trap - a.trap) : 0.4 - 0.03 * (a.trap - b.trap); }); });
  return { raceId: corrida.id, ok: true, falta: null, avisos: ['Trap 5 vago'], confianca: { nivel: 'media', pontos: 0.7, motivos: ['1 galgo com poucos dados'] }, pista: corrida.pista, distancia: 480, grade: 'A10', classeDist: 'padrão', caes, matriz,
    ranking: ativos.map((d) => d.trap), ritmo: ativos.map((d) => d.trap), melhoresConfrontos: [{ a: 1, b: 6, p: 0.75 }, { a: 1, b: 4, p: 0.69 }, { a: 2, b: 6, p: 0.72 }].filter((m) => !caes[m.a - 1].fora && !caes[m.b - 1].fora) };
}
G.motor = {
  bancoVazio: () => ({ corridas: {}, caes: {}, runs: {}, resultados: {}, pistas: {}, meta: {} }), normalizar: () => ({ vazio: true }), mesclar: () => ({}), mesclarBancos() {},
  analisar: analiseFalsa,
  explicar: (an, a, b) => { const A = an.caes[a - 1], B = an.caes[b - 1]; const p = an.matriz[a][b]; return { a: A, b: B, pA: p, pB: 1 - p, oddJustaA: 1 / p, oddJustaB: 1 / (1 - p), vantagemSeg: 0.1, fatores: [{ chave: 'tempo', nome: 'Tempo esperado', a: '29.65', b: '29.90', melhor: 'A', peso: 0.8, texto: 'A é 0.25 s mais rápido' }, { chave: 'idade', nome: 'Idade', a: '2a 3m', b: null, melhor: null, peso: 0.1, texto: '' }], motivos: ['Tempo esperado 0.25 s melhor'], ressalvas: ['Diferença pequena'], veredito: Math.abs(p - 0.5) < 0.05 ? 'equilibrado' : p > 0.5 ? 'A' : 'B' }; },
  placar: () => ({ corridas: 1, vencedor: { acertos: 1, de: 1 }, top3: { acertos: 1, de: 1 }, postPick: { acertos: 0, de: 1 }, favorito: { acertos: 0, de: 1 }, pares: { acertos: 7, de: 9 }, faixas: [], porCorrida: [] }),
  remarks: { ler: (t) => ({ bruto: t, tokens: String(t).split(',').map((x) => ({ txt: x, base: x, categoria: /Crd/.test(x) ? 'problema' : 'posicao', pt: 'tradução de ' + x, efeito: /RnOn/.test(x) ? 'positivo' : 'neutro' })), pt: 'tradução' }), glossario: [{ token: 'Crd', categoria: 'problema', pt: 'apertado', efeito: 'negativo' }, { token: 'RnOn', categoria: 'final', pt: 'veio forte no fim', efeito: 'positivo' }] },
  grades: { descrever: (g) => ({ classe: 'graduada', nivel: 10, rotulo: g + ' · graduada', explicacao: 'explicação' }), lista: [{ codigo: 'A1–A11', explicacao: 'graduada' }] },
  distancia: () => ({ classe: 'padrão', curvas: 4, rotulo: 'padrão, 4 curvas' }),
  sobre: { versao: '1', resumo: ['parágrafo'], parametros: [{ nome: 'sigma', valor: 0.26, explicacao: 'x' }], limites: ['limite'] },
};
G.CAPTURA_FONTE = '(function(){})();';
['nucleo', 'componentes', 'graficos', 'banco', 'ponte', 'pag-corridas', 'pag-corrida', 'pag-dados', 'pag-ajuda'].forEach((f) => require(path.join(W, 'fonte/ui', f + '.js')));
G.lerPref = (k, p) => p; G.gravarPref = () => {};

const falhas = [];
function abrir(hash) {
  globalThis.location.hash = hash;
  try { G.desenhar(); } catch (e) { falhas.push(hash + ' exceção: ' + (e.stack || e)); return null; }
  const palco = document.getElementById('palco'); const t = palco.textContent.replace(/\s+/g, ' ');
  if (/Algo deu errado/.test(t)) falhas.push(hash + ' -> ' + t.slice(0, 400));
  const m = /undefined|NaN|\[object Object\]|Infinity/.exec(t); if (m) falhas.push(hash + ' texto quebrado: …' + t.slice(Math.max(0, m.index - 100), m.index + 40));
  return palco;
}
G.banco.iniciar().then(() => {
  const d = G.banco.dados;
  const hoje = new Date(agora).toISOString().slice(0, 10);
  d.pistas['4'] = { id: '4', nome: 'Monmore', abrev: 'Monmr', pais: 'GB' };
  const corredores = [1, 2, 3, 4, 6].map((t) => ({ trap: t, dogId: String(100 + t), nome: 'Galgo ' + t, vago: false, reserva: false, naoCorre: false, spPrev: '5/2', spPrevDec: 3.5, comentario: 'comentário', topSpeed: 90, previsaoRP: 29.8, formaCurta: '12345', treinador: 'T Silva', semente: null, handicapM: null, brt: 29.4, brtGrade: 'A9', brtData: '2026-11-01' }));
  corredores.splice(4, 0, { trap: 5, dogId: null, nome: null, vago: true });
  d.corridas['1'] = { id: '1', pistaId: '4', pista: 'Monmore', pais: 'GB', data: hoje, hora: '11:01', inicio: agora + 600000, numero: 1, titulo: 'Race 1', grade: 'A10', distancia: 480, tipo: 'F', tipoDesc: 'Flat', handicap: false, premio: 105, postPick: [4, 6, 2], nap: false, statusTxt: '', corredores, stats: { porCao: { 1: { pista: { v: 3, c: 18 }, trap: { v: 1, c: 5 }, grade: { v: 0, c: 0 }, trapGrade: null } }, trapsRecentes: { 1: { v: 9, c: 72 } } }, fontes: { lista: 1, card: 1, form: 1, stats: 1 } };
  d.corridas['2'] = { id: '2', pistaId: '4', pista: 'Monmore', pais: 'GB', data: hoje, hora: '11:18', inicio: agora + 1600000, numero: 2, titulo: 'Race 2', grade: 'A9', distancia: 480, tipo: 'F', corredores: [], stats: null, fontes: { lista: 1, card: 0, form: 0, stats: 0 }, postPick: [] };
  d.corridas['3'] = { id: '3', pistaId: '4', pista: 'Monmore', pais: 'GB', data: hoje, hora: '18:14', inicio: agora + 9 * 3600000, numero: 1, titulo: 'Race 1', grade: 'D2', distancia: 264, tipo: 'F', corredores: [], stats: null, fontes: { lista: 1 }, postPick: [] };
  [1, 2, 3, 4, 6].forEach((t) => {
    d.caes[100 + t] = { id: String(100 + t), nome: 'Galgo ' + t, sexo: 'D', cor: 'bk', nascimento: '2024-06-27', pai: 'Pai', mae: 'Mãe', treinador: 'T Silva', cio: null, completo: t === 1, atualizado: 1 };
    d.runs[100 + t] = {};
    for (let k = 0; k < 7; k++) { const ini = agora - (k + 1) * 7 * 86400000; const data = new Date(ini).toISOString().slice(0, 10); d.runs[100 + t][data + ' 11:27|4'] = { chave: data + ' 11:27|4', raceId: String(9000 + k), data, hora: '11:27', inicio: ini, pistaId: k === 5 ? '70' : '4', pista: 'Monmr', dist: 480, estado: 'correu', trap: t, split: 4.6, curvas: '2123', pos: (k % 6) + 1, empate: false, posTxt: '1st', corpos: 2.5, byTxt: '2½', outro: 'Rival', tempoVenc: 29.5, going: k % 2 ? -10 : 0, peso: 30.1, sp: '5/2F', spDec: 3.5, fav: true, grade: 'A9', calc: 29.6 + k * 0.03, obs: 'Rls,Crd1,RnOn', trial: k === 6, tipo: 'F', titulo: '', fonte: 'form' }; }
  });
  d.resultados['1'] = { id: '1', pistaId: '4', pista: 'Monmore', data: hoje, hora: '11:01', completo: false, tempoVenc: 29.5, going: -10, ordem: [{ pos: 1, trap: 1, dogId: '101', nome: 'Galgo 1', sp: '5/2F', spDec: 3.5, fav: true, calc: null, corposTxt: null, obs: null, obsAbrev: null }, { pos: 2, trap: 4, dogId: '104', nome: 'Galgo 4', sp: '3/1', spDec: 4 }, { pos: 3, trap: 2, dogId: '102', nome: 'Galgo 2', sp: '7/2', spDec: 4.5 }], naoCorreram: [], forecast: { traps: [1, 4], valor: 12.5 }, tricast: null };
  G.estado.versaoDados++;
  ['#/corridas', '#/corrida/1', '#/corrida/1?a=1&b=6', '#/corrida/2', '#/corrida/999', '#/dados', '#/ajuda'].forEach(abrir);
  // cliques na tela da corrida
  abrir('#/corrida/1');
  const ids = document.getElementById('palco').descendentes().filter((e) => e.tagName === 'BUTTON' && e.id).map((e) => e.id);
  let cliques = 0;
  ids.forEach((id) => { const el = document.getElementById(id); if (!el) return; try { el.click(); cliques++; } catch (e) { falhas.push('clique #' + id + ': ' + (e.stack || e)); } const t = document.getElementById('palco').textContent; if (/Algo deu errado|undefined|NaN/.test(t)) falhas.push('depois do clique #' + id + ': texto quebrado'); });
  G.estado.ui = {}; abrir('#/corrida/1');   // estado limpo (o laço acima retirou todos os galgos)
  ['odd-a', 'odd-b', 'odd-minima'].forEach((id) => { const el = document.getElementById(id); if (!el) { falhas.push('campo #' + id + ' não encontrado'); return; } el.value = '1.85'; el.disparar('input', { target: el }); el.disparar('change', { target: el }); });
  const t = document.getElementById('palco').textContent.replace(/\s+/g, ' ');
  if (!/valor esperado/.test(t)) falhas.push('a conta de valor esperado não apareceu depois de digitar a odd');
  // vistas da agenda
  abrir('#/corridas'); ['vista-pista', 'vista-hora', 'filtro-analise', 'filtro-futuras'].forEach((id) => { const el = document.getElementById(id); if (el) { if (el.tagName === 'INPUT') { el.checked = true; el.disparar('change', { target: el }); } else el.click(); cliques++; } else falhas.push('controle #' + id + ' não encontrado'); });
  console.log('botões na corrida:', ids.length, '| cliques:', cliques, '| trecho da corrida:', document.getElementById('palco').textContent.replace(/\s+/g, ' ').slice(0, 160));
  if (falhas.length) { Array.from(new Set(falhas)).slice(0, 25).forEach((f) => console.error('FALHA: ' + f)); process.exit(1); }
  console.log('ok: telas escritas até aqui funcionam com o motor de mentira');
});
