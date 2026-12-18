#!/usr/bin/env node
/* Monta o painel.html (um arquivo só, 100% offline) a partir dos fontes desta pasta.
   Uso:  node fonte/montar.js [--exemplo <pasta com capturas .json>] [--rotulo "texto"] [--atualizar-demo]
   Saídas (na pasta acima de fonte/): painel.html, index.html, captura-galgos.user.js (e demo.html / painel-demo.html com --atualizar-demo) */
'use strict';
const fs = require('fs');
const path = require('path');

const AQUI = __dirname;
const RAIZ = path.resolve(AQUI, '..');
const ler = (p) => fs.readFileSync(path.join(AQUI, p), 'utf8');

const MOTOR = ['motor/util.js', 'motor/dominio.js', 'motor/remarks.js', 'motor/normalizar.js', 'motor/gbgb.js', 'motor/greyhoundapi.js', 'motor/racehub.js', 'motor/perfil.js', 'motor/modelo.js', 'motor/metodo-analytics.js', 'motor/protocolo-aus.js', 'motor/comparacao-uk.js', 'motor/protocolo-hp.js', 'motor/protocolo.js', 'motor/placar.js'];
const UI = [
  'ui/nucleo.js', 'ui/componentes.js', 'ui/graficos.js', 'ui/banco.js', 'ui/ponte.js', 'ui/gbgb-sync.js', 'ui/uk-sync.js', 'ui/aus-sync.js',
  'ui/pag-corridas.js', 'ui/pag-scanner.js', 'ui/pag-corrida.js', 'ui/pag-galgos.js', 'ui/pag-galgo.js',
  'ui/pag-resultados.js', 'ui/pag-pistas.js', 'ui/pag-dados.js', 'ui/pag-ajuda.js',
  'ui/inicio.js',
];

function temFlag(nome) {
  return process.argv.indexOf(nome) >= 0;
}

function arg(nome) {
  const i = process.argv.indexOf(nome);
  return i >= 0 ? process.argv[i + 1] : null;
}

/** Deixa o código seguro para ir dentro de <script>…</script>. */
function paraScript(js) {
  return js.replace(/<\/(script)/gi, '<\\/$1');
}

/** JSON seguro para embutir em <script> (escapa <, U+2028 e U+2029 para compatibilidade ES2017). */
function jsonParaScript(valor) {
  return JSON.stringify(valor)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/** Enxuga o script de captura para caber num favorito: tira comentários de bloco e recuos. */
function enxugar(js) {
  return js.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map((l) => l.trim()).filter(Boolean).join('\n');
}

/** Roda o motor no Node sobre uma pasta de capturas e devolve o banco normalizado (para embutir como exemplo). */
function bancoDeExemplo(pasta) {
  globalThis.G = {};
  MOTOR.forEach((m) => { const c = path.join(AQUI, m); if (!fs.existsSync(c)) return; delete require.cache[require.resolve(c)]; require(c); });
  const motor = globalThis.G.motor;
  const banco = motor.bancoVazio();
  const arquivos = fs.readdirSync(pasta).filter((f) => f.endsWith('.json')).sort();
  let aceitos = 0;
  for (const nome of arquivos) {
    let item;
    try { item = JSON.parse(fs.readFileSync(path.join(pasta, nome), 'utf8')); } catch (e) { continue; }
    if (!item || typeof item.corpo !== 'string' || !item.corpo) continue;
    const lote = motor.normalizar({ rota: item.rota, params: item.params || {}, corpo: item.corpo, ts: item.ts || 0 });
    if (!lote || lote.vazio) continue;
    motor.mesclar(banco, lote);
    aceitos++;
  }
  banco.meta = Object.assign(banco.meta || {}, { capturas: aceitos });
  return { banco, aceitos, arquivos: arquivos.length };
}

function montar() {
  const css = ler('ui/estilo.css');
  const captura = enxugar(ler('captura/captura.js'));
  const partes = [];
  MOTOR.concat(UI).forEach((arq) => {
    const caminho = path.join(AQUI, arq);
    if (!fs.existsSync(caminho)) { console.warn('aviso: faltando ' + arq + ' (pulado)'); return; }
    partes.push('/* ===== ' + arq + ' ===== */\n' + fs.readFileSync(caminho, 'utf8').trim());
    if (arq === MOTOR[MOTOR.length - 1]) {
      // constantes embutidas ficam disponíveis logo depois do motor, antes da interface
      partes.push('window.G.CAPTURA_FONTE = ' + jsonParaScript(captura) + ';');
    }
  });

  const pastaExemplo = arg('--exemplo');
  let infoExemplo = 'sem exemplo embutido';
  if (pastaExemplo) {
    const r = bancoDeExemplo(path.resolve(pastaExemplo));
    const rotulo = arg('--rotulo') || 'dados capturados na criação do painel';
    partes.splice(partes.findIndex((p) => p.startsWith('window.G.CAPTURA_FONTE')) + 1, 0,
      'window.G.EXEMPLO = ' + jsonParaScript({ rotulo, dados: r.banco }) + ';');
    const n = r.banco;
    infoExemplo = `exemplo: ${r.aceitos}/${r.arquivos} capturas -> ${Object.keys(n.corridas).length} corridas, ${Object.keys(n.caes).length} galgos, ${Object.keys(n.resultados).length} resultados`;
  }

  const js = paraScript(partes.join('\n\n'));
  // funções no replace evitam que "$&" e afins dentro do código sejam interpretados
  const html = ler('ui/painel.modelo.html').replace('/*__CSS__*/', () => css).replace('/*__JS__*/', () => js);
  if (/https?:\/\/(?!greyhoundbet\.racingpost\.com|api\.gbgb\.org\.uk|racehub\.com\.au|diegoss14b-spec\.github\.io|www\.w3\.org)/.test(html.replace(/window\.G\.EXEMPLO = .*;\n/, ''))) {
    console.warn('aviso: há endereços externos no painel além das fontes previstas — confira.');
  }
  fs.writeFileSync(path.join(RAIZ, 'painel.html'), html);
  fs.writeFileSync(path.join(RAIZ, 'index.html'), html);

  if (temFlag('--atualizar-demo')) {
    const camDemo = path.join(RAIZ, 'demo.html');
    if (fs.existsSync(camDemo)) {
      const demoAnt = fs.readFileSync(camDemo, 'utf8');
      const mEx = /^window\.G\.EXEMPLO = .*$/m.exec(demoAnt);
      if (mEx) {
        const idxCap = partes.findIndex((p) => p.startsWith('window.G.CAPTURA_FONTE'));
        const partesDemo = partes.filter((p) => !p.startsWith('window.G.EXEMPLO = ') && !p.startsWith('window.G.NOME_BANCO = '));
        const posIns = partesDemo.findIndex((p) => p.startsWith('window.G.CAPTURA_FONTE')) + 1;
        partesDemo.splice(posIns > 0 ? posIns : idxCap + 1, 0,
          'window.G.NOME_BANCO = "painel-galgos-demo";\n' + mEx[0]);
        const jsDemo = paraScript(partesDemo.join('\n\n'));
        const htmlDemo = ler('ui/painel.modelo.html').replace('/*__CSS__*/', () => css).replace('/*__JS__*/', () => jsDemo);
        fs.writeFileSync(camDemo, htmlDemo);
        fs.writeFileSync(path.join(RAIZ, 'painel-demo.html'), htmlDemo);
      }
    }
  }

  const userscript = [
    '// ==UserScript==',
    '// @name         Captura Galgos (Painel Galgos)',
    '// @description  Copia para o Painel Galgos o que o próprio site carrega enquanto você navega. Não faz requisições.',
    '// @version      2.0',
    '// @match        https://greyhoundbet.racingpost.com/*',
    '// @run-at       document-start',
    '// @grant        none',
    '// ==/UserScript==',
    '',
    captura,
    '',
  ].join('\n');
  fs.writeFileSync(path.join(RAIZ, 'captura-galgos.user.js'), userscript);

  const kb = (n) => (n / 1024).toFixed(0) + ' KB';
  console.log(`painel.html: ${kb(Buffer.byteLength(html))} (css ${kb(css.length)}, js ${kb(js.length)}); favorito: ${kb(encodeURIComponent(captura).length)}; ${infoExemplo}`);
}

montar();
