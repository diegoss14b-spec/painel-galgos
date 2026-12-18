/* Teste de fumaça de TODAS as telas com dados reais, sem navegador.
   Uso: node fonte/testes/telas.test.js [pasta com capturas .json]   (padrão: amostras/capturas; ou variável GALGOS_CAP)
   Carrega o motor e a interface sobre um DOM mínimo, ingere as capturas, desenha cada tela para cada
   corrida/galgo/pista, clica nos botões seguros e falha se houver exceção ou texto quebrado
   ("undefined", "NaN", "[object Object]"). */
'use strict';
const fs = require('fs');
const path = require('path');
const dom = require('./dom-falso.js');

const FONTE = path.resolve(__dirname, '..');
const CAP = process.argv[2] || process.env.GALGOS_CAP || path.resolve(__dirname, '..', '..', 'amostras', 'capturas');
if (!CAP || !fs.existsSync(CAP)) { console.error('Informe a pasta de capturas: node fonte/testes/telas.test.js <pasta>'); process.exit(2); }

dom.instalar();
const MOTOR = ['motor/util.js', 'motor/dominio.js', 'motor/remarks.js', 'motor/normalizar.js', 'motor/gbgb.js', 'motor/greyhoundapi.js', 'motor/racehub.js', 'motor/perfil.js', 'motor/modelo.js', 'motor/metodo-analytics.js', 'motor/protocolo-aus.js', 'motor/comparacao-uk.js', 'motor/protocolo-hp.js', 'motor/protocolo.js', 'motor/placar.js'];
const UI = ['ui/nucleo.js', 'ui/componentes.js', 'ui/graficos.js', 'ui/banco.js', 'ui/ponte.js', 'ui/gbgb-sync.js', 'ui/uk-sync.js', 'ui/aus-sync.js'];
const faltando = [];
MOTOR.concat(UI).forEach((arq) => { const c = path.join(FONTE, arq); if (fs.existsSync(c)) require(c); else faltando.push(arq); });
const paginas = fs.readdirSync(path.join(FONTE, 'ui')).filter((f) => /^pag-.*\.js$/.test(f)).sort();
paginas.forEach((f) => require(path.join(FONTE, 'ui', f)));
const G = globalThis.G;
G.CAPTURA_FONTE = '(function(){})();';

const falhas = [];
let desenhos = 0, cliques = 0;
const RUIM = /\b(?:undefined|NaN)\b|\[object Object\]|-?\bInfinity\b(?!\s+[A-Z][a-z])|function \(/;

function texto(el) { return el.textContent.replace(/\s+/g, ' ').trim(); }

/** Desenha a tela do endereço dado pelo caminho real (G.desenhar) e confere o resultado. */
function abrir(hash, rotulo) {
  globalThis.location.hash = hash;
  try { G.desenhar(); } catch (e) { falhas.push(rotulo + ' ' + hash + ' -> exceção ao desenhar: ' + (e && e.stack || e)); return null; }
  desenhos++;
  const palco = document.getElementById('palco');
  const t = texto(palco);
  if (/Algo deu errado nesta tela/.test(t)) falhas.push(rotulo + ' ' + hash + ' -> a tela caiu no aviso de erro: ' + t.slice(0, 300));
  const m = RUIM.exec(t);
  if (m) falhas.push(rotulo + ' ' + hash + ' -> texto quebrado "' + m[0] + '" em: …' + t.slice(Math.max(0, m.index - 80), m.index + 60) + '…');
  palco.descendentes().forEach((e) => {
    ['title', 'aria-label', 'href', 'value', 'placeholder'].forEach((a) => { const v = e.getAttribute(a); if (v && RUIM.test(v) && !/^javascript:/.test(v)) falhas.push(rotulo + ' ' + hash + ' -> atributo ' + a + ' quebrado: ' + v.slice(0, 120)); });
  });
  return palco;
}

const NAO_CLICAR = /btn--perigo/;
const IDS_FORA = { 'abrir-site': 1, 'abrir-site-topo': 1, 'salvar-copia': 1, 'escolher-arquivo': 1, 'restaurar-copia': 1, 'remover-exemplo': 1, 'botao-tema': 1, 'apagar-antigas': 1, 'apagar-tudo': 1, 'baixar-userscript': 1, 'btn-sync-corridas': 1, 'btn-sync-gbgb': 1, 'btn-sync-gbgb-vazio': 1, 'btn-sync-gbgb-dados': 1, 'btn-sync-aus': 1, 'btn-sync-aus-vazio': 1, 'btn-sync-aus-dados': 1, 'btn-sync-uk': 1, 'btn-sync-uk-vazio': 1, 'btn-sync-uk-dados': 1 };

/** Clica em cada botão seguro da tela (um por vez, redesenhando) e confere que nada quebra. */
function clicarTudo(hash, rotulo, limite) {
  let palco = abrir(hash, rotulo);
  if (!palco) return;
  const ids = palco.descendentes().filter((e) => (e.tagName === 'BUTTON' || (e.tagName === 'TH' && / ord/.test(' ' + e.className))) && e.id && !IDS_FORA[e.id] && !NAO_CLICAR.test(e.className)).map((e) => e.id);
  const emFigura = (e) => { let n = e; while (n) { if (n.tagName === 'FIGURE') return true; n = n.parentNode; } return false; };   // o botão 'Ver tabela' dos gráficos guarda o próprio estado
  const semId = palco.descendentes().filter((e) => e.tagName === 'BUTTON' && !e.id && !NAO_CLICAR.test(e.className) && !emFigura(e)).length;
  if (semId) falhas.push(rotulo + ' ' + hash + ' -> ' + semId + ' botão(ões) sem id (todo controle precisa de id estável)');
  ids.slice(0, limite || 60).forEach((id) => {
    const alvo = document.getElementById(id);
    if (!alvo) return;
    try { alvo.click(); cliques++; } catch (e) { falhas.push(rotulo + ' ' + hash + ' -> exceção ao clicar em #' + id + ': ' + (e && e.stack || e)); return; }
    const depois = document.getElementById('palco');
    const t = texto(depois);
    if (/Algo deu errado nesta tela/.test(t)) falhas.push(rotulo + ' ' + hash + ' -> erro depois de clicar em #' + id + ': ' + t.slice(0, 200));
    const m = RUIM.exec(t);
    if (m) falhas.push(rotulo + ' ' + hash + ' -> texto quebrado "' + m[0] + '" depois de clicar em #' + id);
  });
  // cabeçalhos ordenáveis de tabela (não têm id): clica em cada um
  palco = document.getElementById('palco');
  const nTh = palco.descendentes().filter((e) => e.tagName === 'TH' && / ord/.test(' ' + e.className)).length;
  for (let i = 0; i < Math.min(nTh, 40); i++) {
    const th = document.getElementById('palco').descendentes().filter((e) => e.tagName === 'TH' && / ord/.test(' ' + e.className))[i];
    if (!th) break;
    try { th.click(); cliques++; } catch (e) { falhas.push(rotulo + ' ' + hash + ' -> exceção ao ordenar pela coluna ' + i + ': ' + (e && e.stack || e)); }
  }
  // campos de texto: digita algo
  document.getElementById('palco').descendentes().filter((e) => e.tagName === 'INPUT' && (e.getAttribute('type') === 'text' || e.getAttribute('type') === 'search') && e.id).map((e) => e.id).forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    try { el.value = '1.85'; el.disparar('input', { target: el }); const el2 = document.getElementById(id); if (el2) { el2.value = 'zzz'; el2.disparar('input', { target: el2 }); } const el3 = document.getElementById(id); if (el3) { el3.value = ''; el3.disparar('input', { target: el3 }); } }
    catch (e) { falhas.push(rotulo + ' ' + hash + ' -> exceção ao digitar em #' + id + ': ' + (e && e.stack || e)); }
  });
  // seletores: escolhe cada opção
  document.getElementById('palco').descendentes().filter((e) => e.tagName === 'SELECT' && e.id).map((e) => e.id).forEach((id) => {
    const sel = document.getElementById(id);
    if (!sel) return;
    const valores = sel.descendentes().filter((o) => o.tagName === 'OPTION').map((o) => o.getAttribute('value'));
    valores.slice(0, 8).forEach((v) => {
      const s2 = document.getElementById(id);
      if (!s2) return;
      try { s2.value = v; s2.disparar('change', { target: s2 }); } catch (e) { falhas.push(rotulo + ' ' + hash + ' -> exceção ao escolher "' + v + '" em #' + id + ': ' + (e && e.stack || e)); }
    });
  });
}

G.banco.iniciar().then(() => {
  // 1) telas com o banco vazio (estado inicial de quem abre o painel pela primeira vez)
  Object.keys(G.paginas).forEach((nome) => abrir('#/' + nome, 'vazio'));
  ['corrida', 'galgo', 'pistas'].forEach((nome) => { if (G.paginas[nome]) abrir('#/' + nome + '/999999999', 'vazio/inexistente'); });

  // 2) ingestão das capturas reais
  const arquivos = fs.readdirSync(CAP).filter((f) => f.endsWith('.json')).sort();
  const itens = [];
  arquivos.forEach((f) => { try { const it = JSON.parse(fs.readFileSync(path.join(CAP, f), 'utf8')); if (it && typeof it.corpo === 'string') itens.push({ rota: it.rota, params: it.params || {}, corpo: it.corpo, ts: it.ts || 1795824000000 }); } catch (e) { /* arquivo ilegível: ignora */ } });
  const resumo = G.banco.ingerir(itens, 'teste');
  const arqAus = path.resolve(__dirname, '..', '..', 'dados', 'aus-recente.json');
  if (fs.existsSync(arqAus) && G.motor.racehub) {
    try {
      const pacAus = JSON.parse(fs.readFileSync(arqAus, 'utf8'));
      const loteAus = G.motor.racehub.normalizarPacote(pacAus);
      if (loteAus && !loteAus.vazio) G.banco.mesclarLote(loteAus, 'teste-aus');
    } catch (e) { falhas.push('erro ao ingerir dados/aus-recente.json: ' + (e && e.message || e)); }
  }
  const arqUk = path.resolve(__dirname, '..', '..', 'dados', 'uk-recente.json');
  if (fs.existsSync(arqUk) && G.motor.greyhoundapi) {
    try {
      const pacUk = JSON.parse(fs.readFileSync(arqUk, 'utf8'));
      const loteUk = G.motor.greyhoundapi.converterPacote(pacUk, G.banco.dados);
      if (loteUk && !loteUk.vazio) G.banco.mesclarLote(loteUk, 'teste-uk');
    } catch (e) { falhas.push('erro ao ingerir dados/uk-recente.json: ' + (e && e.message || e)); }
  }
  const n = G.banco.contagens();
  console.log('ingestão:', JSON.stringify(resumo), '| banco:', JSON.stringify(n), '| módulos ausentes:', faltando.join(', ') || 'nenhum', '| telas:', Object.keys(G.paginas).join(', '));
  if (!n.corridas) falhas.push('nenhuma corrida no banco depois da ingestão');

  // 3) telas gerais
  ['corridas', 'scanner', 'galgos', 'resultados', 'pistas', 'dados', 'ajuda'].forEach((nome) => { if (G.paginas[nome]) clicarTudo('#/' + nome, nome, 80); });
  G.banco.datas().forEach((d) => { abrir('#/corridas?data=' + d.data, 'corridas por data'); if (G.paginas.resultados) abrir('#/resultados?data=' + d.data, 'resultados por data'); });

  // 4) cada corrida com forma (com cliques) e uma amostra das sem forma
  const corridas = Object.keys(G.banco.dados.corridas).map((id) => G.banco.dados.corridas[id]);
  const comForma = corridas.filter((c) => c.fontes && c.fontes.form);
  const semForma = corridas.filter((c) => !(c.fontes && c.fontes.form));
  if (G.paginas.corrida) {
    comForma.forEach((c, i) => { if (i < 4) clicarTudo('#/corrida/' + c.id, 'corrida', 70); else abrir('#/corrida/' + c.id, 'corrida'); });
    semForma.filter((c, i) => i % 25 === 0).forEach((c) => abrir('#/corrida/' + c.id, 'corrida sem forma'));
    Object.keys(G.banco.dados.resultados).forEach((id) => abrir('#/corrida/' + id, 'corrida com resultado'));
    if (comForma[0]) abrir('#/corrida/' + comForma[0].id + '?a=1&b=2', 'corrida com par na URL');
  }
  // coerência das análises (quando o modelo existe)
  if (G.motor.analisar) {
    comForma.forEach((c) => {
      const a = G.banco.analise(c.id);
      if (!a || !a.ok) { falhas.push('corrida ' + c.id + ' tem forma capturada mas a análise não ficou ok'); return; }
      const ativos = a.caes.filter((d) => !d.fora);
      const soma = ativos.reduce((s, d) => s + d.pVencer, 0);
      if (Math.abs(soma - 1) > 0.02) falhas.push('corrida ' + c.id + ': as chances de vencer somam ' + soma.toFixed(3));
      const soma3 = ativos.reduce((s, d) => s + d.pTop3, 0);
      if (Math.abs(soma3 - Math.min(3, ativos.length)) > 0.05) falhas.push('corrida ' + c.id + ': as chances de top 3 somam ' + soma3.toFixed(3));
      ativos.forEach((x) => ativos.forEach((y) => { if (x.trap !== y.trap) { const p = a.matriz[x.trap][y.trap], q = a.matriz[y.trap][x.trap]; if (!(p >= 0 && p <= 1) || Math.abs(p + q - 1) > 1e-6) falhas.push('corrida ' + c.id + ': matriz incoerente ' + x.trap + '×' + y.trap + ' = ' + p + ' / ' + q); } }));
      const b = G.motor.analisar(c, { cao: G.banco.cao, runsDe: G.banco.runsDe, pista: G.banco.pista, resultado: G.banco.resultado, parDaCategoria: G.banco.parDaCategoria, fora: [] });
      if (JSON.stringify(b.matriz) !== JSON.stringify(a.matriz)) falhas.push('corrida ' + c.id + ': a análise não é determinística');
    });
  }

  // 5) cada galgo com ficha completa (com cliques no primeiro) e uma amostra dos demais
  if (G.paginas.galgo) {
    const caes = Object.keys(G.banco.dados.caes).map((id) => G.banco.dados.caes[id]);
    caes.filter((c) => c.completo).forEach((c, i) => { if (i < 2) clicarTudo('#/galgo/' + c.id, 'galgo', 50); else abrir('#/galgo/' + c.id, 'galgo'); });
    caes.filter((c) => !c.completo).filter((c, i) => i % 7 === 0).forEach((c) => abrir('#/galgo/' + c.id, 'galgo só com card'));
  }
  // 6) cada pista
  if (G.paginas.pistas) Object.keys(G.banco.dados.pistas).forEach((id, i) => { if (i < 2) clicarTudo('#/pistas/' + id, 'pista', 30); else abrir('#/pistas/' + id, 'pista'); });

  // 7) GAL-01 + GAL-10 + GAL-11: idade real do pacote AUS separada de ultimoOk, corte temporal em parDaCategoria e aviso de demo simulado
  if (G.aus && typeof G.aus.infoIdade === 'function') {
    const agoraSim = Date.now();
    G.aus.estado.ultimoOk = agoraSim - 2 * 60000;          // consulta HTTP há 2 min
    G.aus.estado.ultimoGeradoEm = agoraSim - 240 * 60000;  // pacote estático congelado há 4 h (> 180 min -> critico!)
    const idInfo = G.aus.infoIdade(agoraSim);
    if (idInfo.nivel !== 'critico') falhas.push('GAL-01: pacote de 4h atrás deveria ter nivel=critico, veio ' + idInfo.nivel);
    const pDados = abrir('#/dados', 'dados com pacote AUS defasado');
    if (pDados && !/defasado/i.test(texto(pDados))) falhas.push('GAL-01: tela #/dados não exibiu alerta de pacote AUS defasado');
    const pRes = abrir('#/resultados', 'resultados com pacote AUS defasado');
    if (pRes && !/defasado/i.test(texto(pRes))) falhas.push('GAL-01: tela #/resultados não exibiu alerta de pacote AUS defasado');
    G.aus.estado.ultimoOk = 0;
    G.aus.estado.ultimoGeradoEm = 0;
  }

  // GAL-10: parDaCategoria distingue corridas AUS do mesmo dia/pista às 12:00 e corta corridas posteriores a `antesDe`
  const pidTestePar = 'au:pista-teste-par';
  for (let idx = 1; idx <= 10; idx++) {
    const ehFutura = idx > 5;
    const dt = ehFutura ? '2026-12-10' : '2026-11-10';
    const ini = Date.parse(dt + 'T12:00:00Z');
    const tv = ehFutura ? (29.00 + idx * 0.01) : (30.50 + idx * 0.01);
    G.banco.dados.runs['au:dog-par-' + idx] = {
      ['k' + idx]: {
        chave: 'k' + idx, data: dt, hora: '12:00', inicio: ini, pistaId: pidTestePar, pista: 'Teste Par',
        dist: 500, grade: 'G5', tempoVenc: tv, going: 0, trial: false, estado: 'correu', calc: tv, fonte: 'form'
      }
    };
  }
  G.estado.versaoDados++;
  const parGlobal = G.banco.parDaCategoria(pidTestePar, 500, 'G5');
  const parCortado = G.banco.parDaCategoria(pidTestePar, 500, 'G5', Date.parse('2026-12-01T00:00:00Z'), '2026-12-01');
  if (!parGlobal || parGlobal.n !== 10) falhas.push('GAL-10: parDaCategoria colapsou corridas AUS do mesmo dia (esperava n=10, veio ' + (parGlobal && parGlobal.n) + ')');
  if (!parCortado || parCortado.n !== 5 || parCortado.mediana < 30.50) falhas.push('GAL-10: parDaCategoria vazou corridas futuras no corte temporal');

  // 8) GAL-08 (6b): Scanner AvB inicia com "Ambos com ≥ 2 corridas comparáveis" (minComp >= 2) ativo por padrão e continua interativo
  const dataScTeste = '2026-11-20';
  const iniScTeste = Date.parse('2026-11-20T15:00:00Z');
  const pidSc = 'au:pista-scanner-6b';
  G.banco.dados.pistas[pidSc] = { id: pidSc, nome: 'Scanner Track', pais: 'AUS' };
  const mkRunsSc = (dogId, n, baseCalc) => {
    G.banco.dados.caes[dogId] = { id: dogId, nome: dogId, pais: 'AUS' };
    G.banco.dados.runs[dogId] = {};
    for (let k = 0; k < n; k++) {
      const ch = 'sc_' + dogId + '_' + k;
      G.banco.dados.runs[dogId][ch] = {
        chave: ch, data: '2026-11-0' + (k + 1), hora: '12:00', inicio: iniScTeste - (k + 5) * 86400000,
        pistaId: pidSc, pista: 'Scanner Track', dist: 500, grade: 'G5', estado: 'correu', trial: false, tipo: 'F',
        trap: 1, pos: 2, calc: baseCalc + k * 0.02, tempoVenc: 29.70, fonte: 'form'
      };
    }
  };
  mkRunsSc('au:sc-d1', 3, 29.75); // nComp = 3
  mkRunsSc('au:sc-d2', 3, 30.25); // nComp = 3
  mkRunsSc('au:sc-d3', 1, 30.85); // nComp = 1 (< 2: filtrado por padrão!)
  G.banco.dados.corridas['au:corr-sc-6b'] = {
    id: 'au:corr-sc-6b', pistaId: pidSc, pista: 'Scanner Track', pais: 'AUS', data: dataScTeste, hora: '19:00',
    inicio: iniScTeste, numero: 1, grade: 'G5', distancia: 500, tipo: 'F', fontes: { form: 1 },
    corredores: [
      { trap: 1, dogId: 'au:sc-d1', nome: 'Comp Forte', vago: false, naoCorre: false },
      { trap: 2, dogId: 'au:sc-d2', nome: 'Comp Medio', vago: false, naoCorre: false },
      { trap: 3, dogId: 'au:sc-d3', nome: 'Amostra Curta', vago: false, naoCorre: false }
    ]
  };
  G.estado.versaoDados++;

  delete G.estado.ui.scanner;
  abrir('#/scanner?data=' + dataScTeste, 'scanner padrão com minComp>=2');
  const stSc = G.ui('scanner');
  const chkMinComp = document.getElementById('sc-mincomp');
  if (!chkMinComp || chkMinComp.checked !== true || stSc.minComp !== 2) {
    falhas.push('GAL-08: Scanner AvB deveria iniciar com #sc-mincomp marcado e minComp=2, veio checked=' + (chkMinComp && chkMinComp.checked) + ', minComp=' + stSc.minComp);
  }
  const extrairContagemScanner = () => {
    const t0 = document.querySelector('#palco .tile .tile__valor');
    return t0 ? Number(texto(t0)) : NaN;
  };
  const nComFiltroComp = extrairContagemScanner();
  if (nComFiltroComp !== 1) {
    falhas.push('GAL-08: com minComp>=2 deveria listar apenas o par (1x2), veio ' + nComFiltroComp);
  }
  document.querySelectorAll('#tab-scanner-avb tbody tr a[href*="?a="]').forEach((lk) => {
    const href = lk.getAttribute('href') || '';
    const mPar = /#\/corrida\/([^?]+)\?a=(\d+)&b=(\d+)/.exec(href);
    if (!mPar) return;
    const anPar = G.banco.analise(decodeURIComponent(mPar[1]));
    if (!anPar || !anPar.ok) return;
    const cA = anPar.caes.find((d) => d.trap === Number(mPar[2]));
    const cB = anPar.caes.find((d) => d.trap === Number(mPar[3]));
    if (!cA || !cB || (cA.nComp || 0) < 2 || (cB.nComp || 0) < 2) {
      falhas.push('GAL-08: confronto com nComp < 2 apareceu com filtro padrão ligado: ' + href);
    }
  });
  // Desmarca interativamente #sc-mincomp: deve ir para modo personalizado (minComp=0) e incluir os pares contra trap 3 (nComp=1)
  if (chkMinComp) {
    chkMinComp.checked = false;
    chkMinComp.disparar('change', { target: chkMinComp });
    const chkDepois = document.getElementById('sc-mincomp');
    const nSemFiltroComp = extrairContagemScanner();
    if (stSc.minComp !== 0 || stSc.preset !== 'personalizado' || (chkDepois && chkDepois.checked !== false)) {
      falhas.push('GAL-08: desmarcar #sc-mincomp não relaxou minComp=0 / preset=personalizado');
    }
    if (nSemFiltroComp !== 3) {
      falhas.push('GAL-08: relaxar #sc-mincomp deveria listar os 3 pares (1x2, 1x3, 2x3), veio ' + nSemFiltroComp);
    }
    // Clicar no preset padrão religa minComp=2
    const btnPresetPadrao = document.getElementById('scanner-preset-padrao');
    if (btnPresetPadrao) btnPresetPadrao.click();
    if (stSc.minComp !== 2 || !document.getElementById('sc-mincomp').checked || extrairContagemScanner() !== 1) {
      falhas.push('GAL-08: clicar no preset padrão não religou minComp=2');
    }
  }

  // 8) Corrida HP (Handicap UK/IE): desenha secaoProtocoloHp completa (10 blocos + marcas no Ranking), confere IDs de todos os botões e clica em tudo
  const idHpTeste = 'uk:hp-teste';
  const dataHpTeste = '2026-12-18';
  G.banco.dados.pistas['uk:shef-hp'] = { id: 'uk:shef-hp', nome: 'Sheffield', pais: 'GB' };
  const caesHp = [
    { id: 'uk:hp-d1', trap: 1, nome: 'Crystal Front', hpM: 14, gr: 'A8', calc: 30.82, cur: '1112', obs: 'Rls,QAw,Ld-RnIn' },
    { id: 'uk:hp-d2', trap: 2, nome: 'Middle Fader', hpM: 8, gr: 'A6', calc: 30.48, cur: '1245', obs: 'Mid,EP,Fdd' },
    { id: 'uk:hp-d4', trap: 4, nome: 'Inside Guard', hpM: 4, gr: 'A4', calc: 30.05, cur: '2233', obs: 'Rls,EvCh' },
    { id: 'uk:hp-d6', trap: 6, nome: 'Rail Chaser', hpM: 0, gr: 'A2', calc: 29.70, cur: '6531', obs: 'SAw,Rls,RnOn' }
  ];
  caesHp.forEach((cg) => {
    G.banco.dados.caes[cg.id] = { id: cg.id, nome: cg.nome, sexo: 'D', completo: true };
    const runsObj = {};
    for (let k = 1; k <= 3; k++) {
      const dt = '2026-12-0' + k;
      runsObj[dt + ' 18:00|uk:shef-hp'] = {
        chave: dt + ' 18:00|uk:shef-hp', data: dt, hora: '18:00', inicio: G.util.ukParaUtc(dt, '18:00'),
        pistaId: 'uk:shef-hp', pista: 'Sheffield', dist: 500, estado: 'correu', trap: cg.trap,
        pos: k <= 2 ? 2 : 3, calc: cg.calc + (k - 2) * 0.04, tempoVenc: 29.75, going: 0,
        curvas: cg.cur, obs: cg.obs, grade: cg.gr, trial: false, tipo: 'F'
      };
    }
    G.banco.dados.runs[cg.id] = runsObj;
  });
  G.banco.dados.corridas[idHpTeste] = {
    id: idHpTeste, pistaId: 'uk:shef-hp', pista: 'Sheffield', pais: 'GB', data: dataHpTeste, hora: '19:18',
    inicio: G.util.ukParaUtc(dataHpTeste, '19:18'), numero: 6, grade: 'HP', distancia: 500, tipo: 'F', handicap: true,
    fontes: { lista: 1, card: 1, form: 1, stats: 0 },
    corredores: caesHp.map((cg) => ({ trap: cg.trap, dogId: cg.id, nome: cg.nome, vago: false, naoCorre: false, handicapM: cg.hpM }))
  };
  G.estado.versaoDados++;
  abrir('#/corrida/' + idHpTeste, 'corrida HP UK/IE conferência');
  ['hp-resumo', 'tab-hp-comparativa', 'hp-dinamica', 'hp-cat-dist', 'hp-ultrapassagem', 'hp-simulacao', 'hp-classificacao', 'hp-avbs', 'hp-top3', 'hp-riscos', 'copiar-protocolo-hp'].forEach((idSec) => {
    if (!document.getElementById(idSec)) falhas.push('HP UI: elemento #' + idSec + ' ausente na tela de corrida HP UK/IE');
  });
  clicarTudo('#/corrida/' + idHpTeste, 'corrida HP UK/IE');

  console.log('telas desenhadas:', desenhos, '| cliques simulados:', cliques, '| falhas:', falhas.length);
  if (falhas.length) {
    const unicas = Array.from(new Set(falhas));
    unicas.slice(0, 40).forEach((f) => console.error('FALHA: ' + f));
    if (unicas.length > 40) console.error('… e mais ' + (unicas.length - 40) + ' falhas');
    process.exitCode = 1;
    return;
  }
  console.log('ok: todas as telas desenharam sem erro');
}).catch((e) => { console.error('exceção no teste:', e && e.stack || e); process.exitCode = 1; });
