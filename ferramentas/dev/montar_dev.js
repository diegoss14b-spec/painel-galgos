// Montagem provisória para ver as telas no navegador antes de o motor real existir (motor de mentira + dados de mentira).
const fs = require('fs'), path = require('path');
const W = process.argv[2], saida = process.argv[3];
const ler = (p) => fs.readFileSync(path.join(W, 'fonte', p), 'utf8');
const stub = fs.readFileSync(path.join(__dirname, 'stub_motor.js'), 'utf8');
const semente = "(function (G) { var orig = G.banco.iniciar; G.banco.iniciar = function () { return orig().then(function (b) { G.__semear(); return b; }); }; })(window.G);";
const ui = ['ui/nucleo.js', 'ui/componentes.js', 'ui/graficos.js', 'ui/banco.js', 'ui/ponte.js', 'ui/pag-corridas.js', 'ui/pag-corrida.js', 'ui/pag-dados.js', 'ui/pag-ajuda.js'];
const captura = ler('captura/captura.js').replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map((l) => l.trim()).filter(Boolean).join('\n');
const partes = [ler('motor/util.js'), stub, 'window.G.CAPTURA_FONTE = ' + JSON.stringify(captura) + ';'].concat(ui.map(ler)).concat([semente, ler('ui/inicio.js')]);
const js = partes.join('\n;\n').replace(/<\/(script)/gi, '<\\/$1');
const html = ler('ui/painel.modelo.html').replace('/*__CSS__*/', () => ler('ui/estilo.css')).replace('/*__JS__*/', () => js);
fs.writeFileSync(saida, html);
console.log('ok', (html.length / 1024).toFixed(0) + ' KB');
