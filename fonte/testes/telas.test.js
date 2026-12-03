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
const MOTOR = ['motor/util.js', 'motor/dominio.js', 'motor/remarks.js', 'motor/normalizar.js', 'motor/gbgb.js', 'motor/racehub.js', 'motor/perfil.js', 'motor/modelo.js', 'motor/protocolo-aus.js', 'motor/comparacao-uk.js', 'motor/protocolo.js', 'motor/placar.js'];
const UI = ['ui/nucleo.js', 'ui/componentes.js', 'ui/graficos.js', 'ui/banco.js', 'ui/ponte.js', 'ui/gbgb-sync.js', 'ui/aus-sync.js'];
const faltando = [];
MOTOR.concat(UI).forEach((arq) => { const c = path.join(FONTE, arq); if (fs.existsSync(c)) require(c); else faltando.push(arq); });
const paginas = fs.readdirSync(path.join(FONTE, 'ui')).filter((f) => /^pag-.*\.js$/.test(f)).sort();
paginas.forEach((f) => require(path.join(FONTE, 'ui', f)));
const G = globalThis.G;
G.CAPTURA_FONTE = '(function(){})();';

const falhas = [];
let desenhos = 0, cliques = 0;
const RUIM = /undefined|NaN|\[object Object\]|Infinity|function \(/;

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
const IDS_FORA = { 'abrir-site': 1, 'abrir-site-topo': 1, 'salvar-copia': 1, 'escolher-arquivo': 1, 'restaurar-copia': 1, 'remover-exemplo': 1, 'botao-tema': 1, 'apagar-antigas': 1, 'apagar-tudo': 1, 'baixar-userscript': 1, 'btn-sync-corridas': 1, 'btn-sync-gbgb': 1, 'btn-sync-gbgb-vazio': 1, 'btn-sync-gbgb-dados': 1, 'btn-sync-aus': 1, 'btn-sync-aus-vazio': 1, 'btn-sync-aus-dados': 1 };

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
