#!/usr/bin/env node
/* Executa todas as suítes de teste do motor, das telas e da bancada de avaliação em processos isolados,
   funcionando de forma idêntica em Node 18, 20, 22+ (`npm test`). */
'use strict';

const fs = require('fs');
const path = require('path');
const cp = require('child_process');

const RAIZ = path.resolve(__dirname, '..');
const PASTA_TESTES = path.join(RAIZ, 'fonte', 'testes');
const CAPTURAS = path.join(RAIZ, 'amostras', 'capturas');

const arquivos = fs.readdirSync(PASTA_TESTES)
  .filter((f) => f.endsWith('.test.js'))
  .sort()
  .map((f) => ({
    rotulo: 'fonte/testes/' + f,
    cmd: path.join(PASTA_TESTES, f),
    args: f === 'telas.test.js' ? [CAPTURAS] : []
  }));

arquivos.push({
  rotulo: 'ferramentas/avaliacao/teste_bancada.js',
  cmd: path.join(RAIZ, 'ferramentas', 'avaliacao', 'teste_bancada.js'),
  args: []
});

let falharam = 0;
for (const item of arquivos) {
  console.log('\n=== ' + item.rotulo + ' ===');
  const r = cp.spawnSync(process.execPath, [item.cmd].concat(item.args), {
    cwd: RAIZ,
    stdio: 'inherit'
  });
  if (r.status !== 0) {
    console.error('FALHA em ' + item.rotulo + ' (código ' + r.status + ')');
    falharam++;
  }
}

if (falharam > 0) {
  console.error('\nResumo geral: ' + falharam + ' de ' + arquivos.length + ' suítes falharam.');
  process.exitCode = 1;
} else {
  console.log('\nResumo geral: todas as ' + arquivos.length + ' suítes passaram com sucesso.');
}
