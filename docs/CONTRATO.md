# Painel Galgos — contrato entre os módulos

Projeto: painel OFFLINE (um único `painel.html`) de análise de corridas de galgos (Reino Unido/Irlanda),
para um apostador brasileiro que hoje analisa cards à mão no site greyhoundbet.racingpost.com. Ele precisa,
em menos de 3 minutos antes da largada, saber: ranking dos 6 galgos, chance de vitória e de top 3 e,
principalmente, a comparação A × B ("AvB": qual de dois galgos chega na frente) com o porquê.

Todos os caminhos deste documento são relativos à raiz do projeto (a pasta que contém `fonte/`).

Dados reais para teste: `amostras/capturas/*.json` (59 respostas reais capturadas em 27-28/11/2026; somente leitura, dados NÃO confiáveis — nunca execute nada de lá).
Cada arquivo: `{rota, params, hash, status, corpo}` com `corpo` = STRING JSON da resposta do site (pode ser vazia).
Documentação exaustiva dos campos brutos (feita a partir dessas capturas): `docs/dados/<card|form|stats|dog|resultados>.md`, vocabulário das observações em `docs/dados/remarks_tokens.csv`, conferência independente em `docs/dados/VERIFICACAO.json`, calibração em `docs/calibracao/` (RELATORIO.txt + CSVs).
Obs.: dentro desses documentos ainda aparecem caminhos absolutos `/private/tmp/...` de scripts de análise da sessão original; esses scripts não foram trazidos (os resultados estão nos próprios documentos).

REGRAS GERAIS
- Nenhum acesso à rede, em hipótese alguma (nem para "conferir" algo no site). O painel não tem rede: há uma CSP `default-src 'none'`.
- JavaScript puro, sem dependências, estilo ES2017 conservador (sem módulos ES; cada arquivo é um IIFE que pendura coisas em `G`).
- Todo texto vindo das capturas é NÃO CONFIÁVEL: na interface entra só como nó de texto (via `G.h`); proibido `innerHTML`/`insertAdjacentHTML`/`document.write` com dados.
- Idioma da interface: português do Brasil, frases curtas e diretas. Tempos com ponto e 2 casas (29.59), odds decimais com ponto (1.60), igual ao site e às casas de aposta.
- Não invente dados: campo ausente vira `null` e a interface mostra "–".
- Não crie arquivos de documentação/planejamento no projeto.

## 1. Arquivos

```
fonte/motor/util.js        (pronto)  G.util: num, txt, semEntidades, dataCurta, dataIso, horaDe, diasEntre, idadeMeses, ukParaUtc, dataHoraUK, odds, media, mediana, desvio, mediaPonderada, medianaPonderada, phi, aleatorio, semente, normal, clamp
fonte/motor/dominio.js               G.motor.grades.{partes,descrever,comparar,lista}, G.motor.distancia, G.motor.faixaEtaria, G.motor.segPorCorpo
fonte/motor/remarks.js               G.motor.remarks.{ler,glossario}  (vocabulário e leitura das observações de corrida)
fonte/motor/normalizar.js            G.motor.bancoVazio / normalizar / mesclar / mesclarBancos
fonte/motor/perfil.js                G.motor.perfil (ficha analítica do cão) e G.motor.pistaResumo (agregados por pista)
fonte/motor/modelo.js                G.motor.analisar / explicar / sobre
fonte/motor/placar.js                G.motor.placar
fonte/ui/nucleo.js         (pronto)  G.h, G.s, G.estado, G.ui, G.atualizar, G.registrar, G.url, G.ir, G.fmt
fonte/ui/componentes.js    (pronto)  G.c.*
fonte/ui/graficos.js       (pronto)  G.g.linha, intervalos, barras, colunas, centelha
fonte/ui/banco.js          (pronto)  G.banco.*
fonte/ui/ponte.js          (pronto)  G.ponte.*
fonte/ui/pag-*.js                    uma tela por arquivo, registrada com G.registrar
fonte/ui/inicio.js         (pronto)
fonte/ui/estilo.css        (pronto)
fonte/captura/captura.js   (pronto)  favorito/userscript que roda na aba do site
fonte/montar.js            (pronto)  node fonte/montar.js [--exemplo amostras/capturas] -> painel.html
fonte/testes/*.js                    testes em Node (node fonte/testes/<arquivo>.js; saem com código != 0 se falhar)
```
Arquivos do motor começam e terminam assim (funcionam no navegador e no Node):
```js
(function (G) {
  'use strict';
  var u = G.util;
  G.motor = G.motor || {};
  // ...
})(typeof window !== 'undefined' ? (window.G = window.G || {}) : (globalThis.G = globalThis.G || {}));
```
Ordem de carga (navegador e testes): util, dominio, remarks, normalizar, perfil, modelo, placar. Nos testes Node: `require('../motor/util.js'); require('../motor/dominio.js'); ...; const G = globalThis.G;`

## 2. Banco normalizado (o que o painel guarda)

```js
banco = { corridas: {}, caes: {}, runs: {}, resultados: {}, pistas: {}, meta: {} }   // G.motor.bancoVazio()
```
Todas as chaves são strings. Datas: `'YYYY-MM-DD'` (data do Reino Unido). Instantes: ms UTC (use `G.util.ukParaUtc(data, hora)`).

### Pista — `banco.pistas[pistaId]`
`{ id, nome ('Monmore'), abrev ('Monmr'), pais ('GB'|'IRE') }`

### Corrida — `banco.corridas[raceId]`
```js
{
  id, pistaId, pista, pais,
  data, hora ('HH:MM' do Reino Unido), inicio (ms UTC),
  numero (1..n dentro da reunião, ou null), titulo,
  grade ('A10','D4','OR'...), distancia (metros, número), tipo ('F' plano | 'H' barreiras), tipoDesc, handicap (bool),
  premio (número|null), postPick ([4,6,2] | []), nap (bool: o Post Pick marca '(nap)', a melhor aposta do dia), statusTxt,
  corredores: [                      // um por trap presente, ordenado por trap
    { trap (1..6), dogId, nome, vago (bool), reserva (bool), naoCorre (bool),
      spPrev ('10/1'|null), spPrevDec (11|null), comentario (texto RP|null), topSpeed (número|null),
      previsaoRP (tempo previsto pelo Racing Post em s|null), formaCurta ('16665'|null),
      treinador, semente ('W' = corredor de fora | 'M' = corredor do meio | null; vem de wideYn), handicapM (número|null), brt (melhor tempo recente em s|null), brtGrade, brtData }
  ],
  stats: null | { porCao: { [trap]: { pista: {v,c}, trap: {v,c}, grade: {v,c}, trapGrade: {v,c}|null } }, trapsRecentes: { [trap]: {v,c} } },
      // v = vitórias, c = corridas. porCao = carreira do cão NA PISTA de hoje (geral / saindo do trap de hoje / na categoria de hoje / trap+categoria).
      // trapsRecentes = vitórias de cada trap da pista numa janela recente; c = nº de corridas da janela (igual para os 6 traps).
  fontes: { lista: ts|0, card: ts|0, form: ts|0, stats: ts|0 }      // quais páginas já foram capturadas
}
```
### Cão — `banco.caes[dogId]`
`{ id, nome, sexo ('D' macho | 'B' fêmea), cor, nascimento ('YYYY-MM-DD'|null), pai, mae, treinador, cio ('YYYY-MM-DD' da última data de cio informada|null), completo (bool: ficha vitalícia capturada), atualizado (ts) }`

### Run (uma corrida no histórico de um cão) — `banco.runs[dogId][chave]`
```js
{
  chave,            // SEMPRE `${data} ${hora}|${pistaId}` (ex.: '2026-11-21 11:27|4'). NÃO use raceId como chave: em trials o id é da sessão e colide.
  raceId (string|null; null em trials), data, hora ('00:00' em trials), inicio (ms UTC),
  pistaId, pista (abreviação, ex. 'Monmr'), dist (m),
  estado: 'correu' | 'solo' | 'nr' | 'semtempo',   // solo = trial sozinho; nr = não correu (linha de não corredor); semtempo = correu mas sem tempo (queda etc.)
  trap (1..6|null), split (s|null), curvas ('2123' | '3-1-' | ''),
  pos (1..6|null), empate (bool), posTxt ('1st','=3rd',...), corpos (número de corpos de diferença para o vencedor — ou para o 2º, se venceu — |null), byTxt ('11½','nk','dis'... já sem entidades HTML),
  outro (nome do vencedor, ou do 2º se este cão venceu; 'Solo' em trial sozinho),
  tempoVenc (s|null), going (centésimos, ex. -40; 0 para 'N'; null se ausente),
  peso (kg|null), sp ('18/1'|''), spDec (número|null), fav (bool, tirado do sufixo F/J/C do SP),
  grade ('A10', 'T3' em trial...), calc (tempo calculado em s|null; '0.00' do site = null), obs ('Rls,Ld1-1/2,Crd3/4&4'),
  trial (bool), tipo ('F'|'H'), titulo, fonte ('form'|'dog'|'resultado')
}
```
Só `estado === 'correu'` com `calc` conta para tempos; estatísticas de carreira (vitórias/corridas) contam `estado === 'correu'` ou `'semtempo'` e `trial === false`.

### Resultado — `banco.resultados[raceId]`
```js
{ id, pistaId, pista, pais, data, hora, inicio, numero, grade, distancia, going (centésimos|null), premio, titulo, tempoVenc,
  completo (bool),   // false = só os 3 primeiros (página "full meeting results"); true = ordem inteira (página da corrida)
  ordem: [ { pos (1..6|null), trap, dogId, nome, sp, spDec, fav, calc (já somado going/100, para ficar comparável ao histórico|null), corposTxt, obs (comentário por extenso|null), obsAbrev (abreviado, vem no campo withdrawreason|null), treinador } ],   // só colocações conhecidas, por colocação
  naoCorreram: [ { trap, dogId, nome } ],
  forecast: { traps: [6,1], valor: 4.57 } | null, tricast: { traps: [6,1,4], valor: 8.70 } | null }
```
ATENÇÃO (ver docs/dados/resultados.md): a página da reunião traz só o top 3 de cada corrida ("linhas lite", com 9 campos vazios); a página de uma corrida completa só aquela corrida. Ao mesclar: valor não vazio nunca é trocado por vazio; linha completa prevalece sobre lite; `completo` só passa de false para true.
Cada linha de resultado COMPLETA também vira um Run (fonte 'resultado') no histórico do cão e atualiza o Cão (nascimento, sexo, pai, mãe quando vierem).

### Meta — `banco.meta`
`{ capturas, primeiraCaptura, ultimaCaptura, exemplo, exemploRotulo, temDadosProprios }`

## 3. Motor — API

```js
G.motor.bancoVazio()                      -> banco vazio
G.motor.normalizar(item)                  -> lote | { vazio: true }
   // item = { rota, params, corpo (string JSON), ts }. Nunca lança por dado ruim: devolve {vazio:true}.
   // lote = { corridas: [Corrida parcial], caes: [Cão parcial], runs: [{ dogId, run }], resultados: [Resultado], pistas: [Pista] }
G.motor.mesclar(banco, lote)              -> { corridas: [ids], caes: [ids], runs: [dogIds], resultados: [ids], pistas: [ids] }   // o que mudou
   // Mescla SEM perder informação: campo novo não-nulo substitui; nulo/'' nunca apaga valor existente;
   // corredores mesclados por trap; fontes[x] = ts mais recente; runs deduplicados por chave, com precedência dog > form > resultado campo a campo
   // (exceções documentadas em docs/dados/dog.md: grade de trial e distância batida vêm do form quando divergem).
G.motor.mesclarBancos(destino, origem)    -> void   // mesma política, banco inteiro (cópia de segurança, exemplo)

G.motor.remarks.ler(texto)                -> leitura das observações (seção 4)
G.motor.remarks.glossario                 -> [{ token, categoria, pt, efeito }]
G.motor.grades.partes(grade)              -> { familia, numero, bruto }
G.motor.grades.descrever(grade, pais)     -> { classe, nivel, rotulo, explicacao }
G.motor.grades.comparar(anterior, hoje)   -> 'sobe' (hoje é categoria mais forte) | 'desce' | 'igual' | null
G.motor.grades.lista                      -> [{ codigo, explicacao }]
G.motor.distancia(m)                      -> { classe: 'sprint'|'padrão'|'longa'|'maratona', curvas, rotulo }
G.motor.faixaEtaria(meses)                -> 'filhote' (<24) | 'jovem' (24-29) | 'auge' (30-47) | 'veterano' (48+) | null
G.motor.segPorCorpo(pais)                 -> 0.08 (GB) | 0.07 (IRE)
G.motor.sobre                             -> { versao, resumo: [parágrafos PT-BR], parametros: [{ nome, valor, explicacao }], limites: [frases] }   // descrição do modelo para a tela de Ajuda
G.motor.pistaResumo(pistaId, banco)       -> agregados da pista (seção 7b)

G.motor.analisar(corrida, acesso)         -> Analise (seção 5)
   // acesso = { cao(dogId), runsDe(dogId) -> runs do mais recente ao mais antigo, pista(id), resultado(raceId), fora: [traps retirados à mão],
   //            parDaCategoria(pistaId, dist, grade) -> { mediana, n } | null   (opcional; ver 10.5) }
   // Só usa runs com inicio < corrida.inicio (nunca informação do futuro).
G.motor.explicar(analise, trapA, trapB)   -> Confronto (seção 6)
G.motor.perfil(dogId, acesso)             -> Perfil do cão (seção 7)
G.motor.placar(lista)                     -> desempenho do modelo contra resultados (seção 8)
```

## 4. Leitura das observações — `G.motor.remarks.ler(texto)`

Entrada: string abreviada do site, ex. `'Rls,SAw,Crd1&3,RnOn'`. Saída:
```js
{
  bruto: 'Rls,SAw,Crd1&3,RnOn',
  tokens: [ { txt: 'Rls', base: 'Rls', categoria: 'posicao', pt: 'correu junto à cerca interna', efeito: 'neutro' },
            { txt: 'SAw', base: 'SAw', categoria: 'largada', pt: 'largou devagar', efeito: 'negativo' },
            { txt: 'Crd1&3', base: 'Crd', categoria: 'problema', pt: 'apertado na curva 1 e na curva 3', efeito: 'negativo', onde: ['c1','c3'], intensidade: 1 },
            { txt: 'RnOn', base: 'RnOn', categoria: 'final', pt: 'veio forte no fim', efeito: 'positivo' } ],
  estilo: 'rails' | 'meio' | 'aberto' | null,          // onde costuma correr (Rls / Mid / W; transições contam para o destino dominante)
  largada: 'rapida' | 'normal' | 'lenta' | 'muito_lenta' | null,
  liderou: bool,                                       // liderou em algum momento
  problemas: [ { base: 'Crd', onde: ['c1','c3'], intensidade: 0.5 | 1 | 2 } ],   // 0.5 = leve (Slt), 2 = forte (Bdly)
  gravidade: número >= 0,                              // soma ponderada dos problemas (0 = corrida limpa)
  limpa: bool,
  pt: 'correu junto à cerca interna; largou devagar; apertado nas curvas 1 e 3; veio forte no fim'   // tradução corrida
}
```
Categorias: `largada | posicao | lideranca | problema | final | outro`. Token desconhecido: categoria `outro`, `pt` = o próprio token, efeito `neutro`.

## 5. Análise de uma corrida — `G.motor.analisar(corrida, acesso)`

```js
{
  raceId, ok: bool,                         // ok=false quando não há forma capturada de nenhum cão (ver `falta`)
  falta: null | 'form',                     // o que falta capturar para analisar
  avisos: [ 'texto curto em PT-BR' ],       // ex.: 'Trap 5 vago', '2 cães sem corridas nesta pista e distância'
  confianca: { nivel: 'alta'|'media'|'baixa', pontos: 0..1, motivos: [texto] },
  pista, distancia, grade, classeDist,
  caes: [                                   // um por corredor da corrida (ordem de trap), inclusive vagos/retirados (fora=true)
    {
      trap, dogId, nome, fora (bool), motivoFora ('vago'|'não corre'|'retirado por você'|null),
      sexo, idadeMeses, faixaEtaria ('filhote'|'jovem'|'auge'|'veterano'|null),   // <24 | 24-29 | 30-47 | 48+
      peso (último, kg), pesoDelta (último − anterior), diasParado, cio (data|null), semanasDesdeCio,
      nComp (corridas comparáveis usadas), nTotal (corridas no histórico), fonteTempo ('pista+distância'|'previsão RP'|'melhor tempo recente'|'sem base'),
      base (tempo esperado antes dos ajustes, s), mu (tempo esperado final, s), sigma (incerteza, s),
      ajustes: [ { chave: 'problemas'|'transito'|'trial'|'parado'|'trap'|'poucos_dados'|..., seg: +0.05 (positivo = mais lento), texto: 'PT-BR curto' } ],
      melhor (melhor calc recente comparável), mediaUlt3, ultimo (calc da última comparável), tendencia (s por corrida; negativo = melhorando),
      splitMed (seccional típico, s|null), nSplit, posCurva1 (posição média na 1ª curva nas comparáveis recentes|null), lider: { n, de } (em quantas das comparáveis recentes liderou na 1ª curva),
      // NÃO existe probabilidade de liderar: na calibração o seccional recente não previu a ordem na 1ª curva (50-55% em pares). Mostramos só o retrospecto.
      estilo ('rails'|'meio'|'aberto'|null), trapCoerente (true|false|null),
      problemasRecentes: { n, de },         // corridas com problema nas últimas `de`
      consistencia (desvio-padrão dos calc comparáveis, s|null),
      gradeAnterior, movimentoGrade ('sobe'|'desce'|'igual'|null),   // 'sobe' = enfrenta categoria mais forte que na última
      vitorias: { n, de }, top3: { n, de }, // no histórico recente comparável
      rp: { previsao (s|null), spPrev, spPrevDec, comentario, topSpeed, noPostPick (1|2|3|null) },
      pVencer, pTop2, pTop3, posMedia, oddJusta (1/pVencer), oddTop3 (1/pTop3), rank (1 = melhor pVencer),
      etiquetas: [ { texto: 'larga na frente', tipo: 'bom'|'alerta'|'serio'|'info'|null, dica: 'explicação' } ],
      dadosFracos (bool), motivoFraco (texto|null)
    }
  ],
  matriz: { [trapA]: { [trapB]: P(A chega na frente de B) } },   // só entre cães que correm; P(A,B)+P(B,A)=1
  ranking: [traps por pVencer desc],
  ritmo: [traps ordenados pela posição média na 1ª curva (desempate: seccional típico; sem dado vai para o fim)],
  melhoresConfrontos: [ { a, b, p } ]       // pares ordenados por |p − 0.5| desc, com `a` sendo o favorito do par
}
```
Regras: determinístico (semente derivada do raceId) — a mesma entrada dá sempre os mesmos números. Probabilidades vêm de UMA simulação de Monte Carlo, para vitória, top 2, top 3 e pares serem coerentes entre si.

## 6. Confronto A × B — `G.motor.explicar(analise, trapA, trapB)`

```js
{
  a: <cão A da análise>, b: <cão B>, pA, pB, oddJustaA, oddJustaB,
  vantagemSeg: mu(B) − mu(A)  (positivo = A mais rápido), 
  fatores: [                                 // ordenados do mais para o menos importante
    { chave: 'tempo', nome: 'Tempo esperado', a: '29.71', b: '29.92', melhor: 'A'|'B'|null, peso: 0..1, texto: 'A é 0.21 s mais rápido no tempo esperado' },
    { chave: 'largada', nome: 'Largada (seccional)', ... }, { chave: 'curva1', ... }, { chave: 'regularidade', ... }, { chave: 'problemas', ... },
    { chave: 'idade', ... }, { chave: 'forma', ... }, { chave: 'categoria', ... }, { chave: 'trap', ... }, { chave: 'parado', ... }, { chave: 'peso', ... }, { chave: 'rp', nome: 'Previsão do Racing Post', ... }
  ],
  motivos: [ 'frases PT-BR prontas, do ponto de vista do favorito do par' ],     // 3 a 5 frases
  ressalvas: [ 'frases PT-BR sobre o que pode dar errado / dados fracos' ],
  veredito: 'A' | 'B' | 'equilibrado'        // 'equilibrado' quando |pA − 0.5| < 0.05
}
```

## 7. Perfil do cão — `G.motor.perfil(dogId, acesso)`

`acesso = { cao(id), runsDe(id), pista(id), corridas() -> lista de todas as Corridas do banco, agora (ms) }`. Na interface: `G.motor.perfil(id, { cao: G.banco.cao, runsDe: G.banco.runsDe, pista: G.banco.pista, corridas: function () { return Object.keys(G.banco.dados.corridas).map(function (k) { return G.banco.dados.corridas[k]; }); }, agora: Date.now() })`.
Contagens de carreira: só runs com `trial === false` e `estado` 'correu' ou 'semtempo'; vitória = `pos === 1`; top 3 = `pos <= 3`. Tempos: só `estado === 'correu'` com `calc`.

```js
{
  cao, runs (mais recente primeiro; cada run ganha `leitura` = remarks.ler(run.obs) e `idadeMeses`),
  resumo: { corridas, vitorias, top3, pVit, pTop3, trials, primeira, ultima, pistas: [..], diasParado },
  porPistaDist: [ { pistaId, pista, dist, n, melhor, mediana, ultimo, vit, top3 } ],     // ordenado por n desc
  porTrap: [ { trap, n, vit, top3, posMedia, calcMedioRel } ],                            // calcMedioRel = média de (calc − mediana do cão naquela pista+distância)
  porGrade: [ { grade, n, vit, top3, posMedia } ],
  porDistancia: [ { classe, n, vit, top3, posMedia } ],
  porIdade: [ { faixa, n, vit, top3, calcMedioRel } ],
  posicoes: [n1, n2, n3, n4, n5, n6],
  estilo, largada: { splitMed, rapidas, lentas, de }, problemas: { n, de, porTipo: {Crd: 3, ...} },
  pesos: [ { data, peso } ], proximaCorrida: { corrida, trap } | null   // a próxima corrida (inicio > agora) em que o cão aparece como corredor
}
```

## 7b. Resumo da pista — `G.motor.pistaResumo(pistaId, banco)`

```js
{ pista, corridas (no banco), resultados (no banco),
  distancias: [ { dist, classe, corridas } ], grades: [ { grade, corridas } ],
  trapsRecentes: { [trap]: { v, c } } | null,          // do bloco stats mais recente capturado para a pista (retrospecto do site)
  trapsNosResultados: [ { trap, largadas, vit, top3 } ], // contado nos resultados guardados
  temposPorGrade: [ { dist, grade, n, mediana (tempo do vencedor) } ],   // dos resultados e dos runs guardados (tempoVenc), n >= 3
  proximas: [Corrida] }
```

## 8. Placar do modelo — `G.motor.placar(lista)`

`lista = [ { corrida, analise, resultado } ]` (só corridas com análise ok e resultado). O resultado pode ser parcial (só top 3): um par A×B só é avaliado quando a ordem entre os dois é conhecida — os dois têm colocação, ou um está no top 3 e o outro correu (está nos corredores da análise, não está em `naoCorreram`) sem colocação conhecida (logo chegou atrás). Saída:
```js
{ corridas, vencedor: { acertos, de }, top3: { acertos, de } /* o 1º do modelo chegou no top 3 */,
  postPick: { acertos, de } /* 1ª escolha do Post Pick venceu */, favorito: { acertos, de } /* favorito do mercado (SP) venceu */,
  pares: { acertos, de } /* todos os pares A×B: o lado com p>0.5 chegou na frente */,
  faixas: [ { de: 0.5, ate: 0.55, pares, acertos, esperado } , ... 0.55-0.6, 0.6-0.65, 0.65-0.7, 0.7-0.8, 0.8-1 ],   // calibração dos pares
  porCorrida: [ { raceId, vencedorPrevisto (trap), vencedorReal (trap), acertou, paresCertos, paresTotal } ] }
```

## 9. Interface — o que já existe (leia os arquivos; são curtos)

- `G.h(tag, props, ...filhos)` cria HTML; `G.s(...)` cria SVG. Props: `class`, `style` (objeto), `dataset`, `on<evento>`, atributos. Texto é sempre nó de texto.
- `G.registrar(nome, { titulo, grupo, render(ctx) })`. `render` devolve `{ titulo, migalha, acoes, corpo }` (`corpo`: nó ou lista de nós). `ctx.args` = partes do endereço (`#/corrida/2237169` → `['2237169']`), `ctx.consulta` = parâmetros depois de `?`.
  `grupo`: nome do item do menu a acender (ex.: tela `corrida` usa `grupo: 'corridas'`).
- `G.ui(nomeDaTela, padroes)` devolve o estado de interface da tela (filtros, abas); mude o objeto e chame `G.atualizar()`. Campos de formulário precisam de `id` estável (o foco é preservado por id).
- `G.url('corrida', id)` → `'#/corrida/<id>'`; `G.ir(...)` navega.
- `G.fmt`: `tempo, delta, pct, odd, num, data, dataCurta, hora (ms→hora local), dataLocal, idade (meses→'2a 5m'), contagem (ms→'em 3 min'), peso, bytes`.
- `G.c`: `trap(n,{tam:'p'|'g',vago,fora}), cao(trap,nome,dogId,{tam,sufixo,semLink}), ordemTraps([..]), chip(texto,tipo,dica), chips([..]), medidor(frac,texto,{neutro}), aviso(tipo,...), vazio(titulo,texto,...acoes), tiles([{rotulo,valor,sufixo,nota}]), def([[termo,valor]]), secao(titulo,sub,...), painel(titulo,...), botao(rotulo,fn,{tipo,pequeno,id,titulo}), grupo(id,itens,atual,fn), abas(id,itens,atual,fn), campo(rotulo,controle), selecao(id,opcoes,atual,fn), busca(id,valor,dica,fn), marcavel(id,rotulo,marcado,fn), tabela({id,colunas,linhas,ordemInicial,aoClicar,classeLinha,compacta,legenda,vazio,limite}), dica(el,conteudo), mostrarDica/esconderDica, toast(texto), classeCel(p), escalaDiv(), obs(textoDasObservacoes) (realça problemas e traduz na dica), grade(grade, pais) (pílula com explicação), idade(meses, faixa), largada(inicioMs) (pílula 'larga em 12 min' que se atualiza sozinha), tabelaForma({id, runs, limite, pistaId, dist}) (tabela de forma no desenho do site)`.
- `G.g`: `linha({titulo,sub,series:[{nome,cor,pontos:[{x,y,rotuloX,detalhe,estado}]}],inverterY,tituloY,referencias,altura})`, `intervalos({titulo,sub,linhas:[{rotulo,centro,baixo,alto,dica,apagado}],tituloX})`, `barras({titulo,sub,itens:[{rotulo,valor,texto,nota,dica}],max})`, `colunas({titulo,itens:[{rotulo,valor,texto,dica}]})`, `centelha(valores,{inverter,titulo})`.
- `G.banco`: `dados` (o banco em memória), `corrida(id)`, `cao(id)`, `resultado(id)`, `pista(id)`, `runsDe(dogId)`, `datas()` → `[{data, corridas}]`, `corridasDoDia(data)`, `analise(raceId, {fora:[traps]})` (com cache), `contagens()`, `ingerir(itens, origem)`.
- Classes CSS disponíveis: ver `fonte/ui/estilo.css` (`.linha`, `.pilha`, `.grade-2`, `.grade-3`, `.painel`, `.secao`, `.tabela`, `.chip`, `.trap`, `.matriz`/`.cel`, `.aviso`, `.vazio`, `.tiles`, `.def`, `.medidor`, `.vs`, `.fator`, `.motivos`, `.rotulo`, `.mudo`, `.fraco`, `.num`, `.forte`, `.pequeno`, `.obs`...). Use os tokens (`var(--tinta)`, `var(--sup)`, …); nunca cores literais.
- Cores: a identidade do cão é SEMPRE a coleira do trap (`G.c.trap`). Em gráficos, cão não é identificado por cor de série; para comparar dois cães use `var(--serie-a)` e `var(--serie-b)` + nomes escritos. Série única: `var(--acento-marca)`. Estados (bom/alerta/sério/crítico) sempre com ícone + texto (`G.c.chip`).

## 10. Modelo — especificação v1 (decidida a partir da calibração; números em `docs/calibracao/`)

A calibração (1.187 corridas de 93 galgos, 85% em Monmore) mediu, em previsão só com o passado:
melhor estimador = média ponderada por recência (peso 0,8^i) das até 5 últimas corridas na mesma pista+distância (RMSE 0,252 s; "última" 0,302; "melhor das 5" 0,350 com viés +0,23);
ruído por classe: sprint 0,20 s, padrão 0,26 s, longa 0,30 s; problema de trânsito em 45% das corridas, custo médio +0,21 s (1 ocorrência +0,18; 2 +0,28; 3+ +0,35; Blk +0,48);
trap, peso, mudança de categoria e descanso até 28 dias: dentro do ruído; pausa de 29+ dias: +0,10 a +0,16 s (n pequeno);
seccional recente NÃO previu a ordem na 1ª curva (50-55%); em 83 pares, o cão de menor média chegou à frente em 63,9% (mercado/SP: 70,9%).

### 10.1 Corridas comparáveis do cão para a corrida R (pista P, distância D)
- run.inicio < R.inicio; estado 'correu'; calc presente; mesma pistaId; |dist − D| <= 5 m; mesmo tipo (plano/barreiras); grade do run não é handicap (HP).
- Janela: 120 dias antes de R. Se houver menos de 3, estender para 240 dias (etiqueta "dados antigos", sigma × 1,2).
- Primeiro corridas oficiais (não trial), as até 5 mais recentes. Se forem menos de 3, completar com trials (mais recentes) até 5.
### 10.2 Tempo ajustado de cada run
`adj = calc − desconto + ajusteTrial`
- desconto por problema de trânsito (de `remarks.ler(obs)` / `remarks.ocorrencias`): nº de ocorrências 1 → 0,18; 2 → 0,28; 3+ → 0,35; se houver bloqueio (Blk) usar pelo menos 0,48. Isso vale para a distância padrão e as longas. **Em sprint multiplicar por 0,5** (a replicação independente mediu custo menor no sprint, +0,157 contra +0,232, e o desconto integral piora o erro no sprint).
- ajusteTrial: sprint solo +0,20; sprint acompanhado +0,07; solo em outras distâncias +0,05; acompanhado em outras distâncias 0.
### 10.3 Tempo esperado
- `base` = média ponderada dos `adj` com peso 0,8^i (i = 0 a mais recente; trials com peso × 0,6).
- `mu = base + trânsito esperado + ajustes`:
  - trânsito esperado hoje = P(problema) × custo, com P(problema) = 0,23 + 0,31 × (fração das comparáveis com problema) e custo = 0,23 s (padrão e longas) ou 0,16 s (sprint) — de 0,05 a 0,12 s no padrão; cães que se metem em trânsito pagam mais.
  - pausa: dias desde a última corrida (qualquer pista, inclusive trial) >= 29 → +0,10 s (evidência fraca, n≈10; sem mexer no sigma).
  - trap contra o estilo (estilo 'rails' largando do 5-6, ou 'aberto' largando do 1-2; estilo = moda de Rls/Mid/W nas comparáveis, mínimo 3 corridas e 60% de pureza; na falta, `semente` do card: 'W' = aberto, 'M' = meio): +0,03 s. Evidência fraca: manter pequeno.
  - Sem ajuste em mu para: idade, peso, mudança de categoria, largada/seccional (viram etiquetas e fatores do confronto, não segundos). NUNCA comparar seccional entre pistas ou distâncias diferentes.
### 10.4 Incerteza
A replicação independente mostrou que os 0,20/0,26 s da calibração valem para veteranos muito regulares; para o cão típico de um card o erro é ~0,22 s (sprint) e ~0,31 s (padrão). Portanto:
- sigma base por classe de distância: sprint 0,22; padrão 0,31; longa 0,34; maratona 0,36 (longa e maratona são extrapolação).
- cão muito regular (>= 5 comparáveis usadas, todas corridas oficiais, e desvio-padrão próprio dos `adj` <= 0,17 no sprint / 0,22 nas demais): × 0,85.
- por nº de comparáveis usadas (trial conta 0,5): >= 4 → × 1,00; 3 → × 1,05; 2 → × 1,20; 1 → × 1,45.
- extras (cumulativos): menos de 24 meses × 1,10; desvio-padrão próprio dos `adj` > 1,3 × sigma base → × 1,20; janela estendida (dados de mais de 120 dias) × 1,15; trials na conta × 1,10. Teto: 0,65 s; piso: 0,15 s.
- Confira na bancada: a cobertura de ±1 sigma deve ficar entre 62% e 76% TANTO nos cães com ficha completa QUANTO nos cães só do card (a bancada separa os dois grupos). Se um grupo ficar fora, ajuste de forma simples e documente.
### 10.5 Poucos ou nenhum dado
Referências externas possíveis para um cão: (r1) `previsaoRP` do card (tempo previsto pelo Racing Post); (r2) par da categoria: `acesso.parDaCategoria(pistaId, dist, grade)` → `{ mediana, n }` (mediana do tempo do vencedor, ajustado pelo going, das corridas daquela pista+distância+categoria guardadas no painel; só vem quando n >= 5) — referência = mediana + 0,33 s (os cães correm em média 0,25-0,40 s acima do vencedor da categoria). `acesso.parDaCategoria` pode não existir: trate como ausente.
- `ref` = média das referências disponíveis (ou null).
- 1 ou 2 comparáveis e `ref` disponível: mu = (n × mu_proprio + 1,5 × ref) / (n + 1,5); ajuste 'poucos_dados' com texto explicando com o que foi combinado.
- 0 comparáveis, nesta ordem: (a) `ref` → mu = ref, sigma = 1,35 × sigma base, fonteTempo 'previsão RP' ou 'tempo típico da categoria' (ou as duas); (b) `brt` do card → mu = brt + 0,25 (o melhor tempo é otimista em +0,18 a +0,27 s), sigma = 1,5 × sigma base, fonteTempo 'melhor tempo recente'; (c) sem base → mu = mediana dos mu dos outros cães + 0,10, sigma = 2 × sigma base, fonteTempo 'sem base'. Em todos: `dadosFracos = true` com `motivoFraco`.
- Na amostra, 38% dos cães de um card não têm 3 corridas oficiais na pista+distância entre as linhas visíveis: este caminho é comum, não exceção. Trate-o com cuidado e deixe claro na tela (etiqueta e confiança).
### 10.6 Probabilidades
- Uma simulação de Monte Carlo com 20.000 corridas, semente derivada do raceId (+ traps fora): tempo_i = mu_i + sigma_i × N(0,1); com probabilidade 0,012 o cão "não completa" (tempo + 5 s). Daí saem pVencer, pTop2, pTop3, posMedia e a matriz de pares — tudo coerente entre si. Cães fora (vagos, não correm, retirados) não participam.
- oddJusta = 1/pVencer; oddTop3 = 1/pTop3 (limitar pVencer mínimo a 0,005 para não dividir por zero).
### 10.7 Confiança da corrida
- pontos = média, sobre os cães que correm, de: 1,0 (>= 4 comparáveis, sem multiplicador extra), 0,7 (3 comparáveis ou com extra), 0,4 (1-2), 0,15 (dados fracos). Penalidades: corrida de handicap ou barreiras × 0,6; menos de 5 corredores sem penalidade.
- nivel: 'alta' se pontos >= 0,8; 'media' se >= 0,55; senão 'baixa'. `motivos` lista o que pesou (ex.: '2 galgos com menos de 3 corridas nesta pista e distância').
### 10.8 Etiquetas (curtas, no máximo 6 por cão, as mais importantes primeiro)
Exemplos: 'melhor tempo esperado' (bom), 'filhote em evolução' (info, < 24 meses), 'veterano' (alerta, >= 48 meses), 'volta de pausa de N dias' (alerta), 'N de 5 com trânsito' (serio se >= 3), 'corridas limpas' (bom, 0 problemas em >= 4), 'costuma liderar' (bom, liderou a 1ª curva em >= 40% com >= 4 corridas), 'larga devagar' (alerta, largada lenta em >= 50%), 'sobe de categoria' / 'desce de categoria' (info), 'trap contra o estilo' (alerta), 'melhorando' / 'piorando' (tendência: inclinação dos calc comparáveis, |t| claro), 'poucos dados' (serio), 'só trials' (serio), 'peso +1.2 kg' (alerta se |Δ| >= 1 kg), 'fêmea: cio há N semanas' (info, quando houver data de cio nos últimos 6 meses), 'no Post Pick' (info).
### 10.9 `G.motor.sobre`
Texto honesto em PT-BR (4 a 6 parágrafos curtos) explicando o método acima em linguagem de leigo, com os números medidos, e `limites` incluindo obrigatoriamente: amostra de calibração pequena e concentrada numa pista; em 83 confrontos passados a ordem pelo tempo médio acertou 64% e o mercado (odd menor) 71% — não há evidência de que o modelo supere as casas; trânsito e quedas são imprevisíveis; probabilidades são estimativas.

## 11. Telas — o que já existe e padrões a seguir

Prontas (leia-as como referência de estilo antes de escrever uma tela nova): `fonte/ui/pag-corridas.js` (agenda), `fonte/ui/pag-corrida.js` (corrida), `fonte/ui/pag-dados.js`, `fonte/ui/pag-ajuda.js`.
Padrões:
- Um arquivo por tela, IIFE `(function (G) { 'use strict'; var h = G.h, c = G.c, f = G.fmt; ... G.registrar('nome', { titulo, grupo, render }); })(window.G);`
- `render(ctx)` é pura e síncrona; devolve `{ titulo, migalha, acoes, corpo }`. Estado da tela em `G.ui('nome', padroes)`; ao mudar, `G.atualizar()`.
- Resumo antes do detalhe: números de destaque (`c.tiles`) no topo só quando são o ponto da tela; filtros numa única linha (`.barra-filtros`) acima do que eles filtram; tabelas com `c.tabela` (ordenáveis, `limite` para listas longas).
- Estado vazio sempre desenhado com `c.vazio(titulo, texto, ação)`: diz o que vai aparecer ali e como conseguir (link para `#/dados`).
- Cão sempre com `c.cao(trap, nome, dogId)` quando houver trap, ou link `G.url('galgo', dogId)`; corrida sempre com link `G.url('corrida', raceId)`.
- Gráficos só com `G.g.*`. Tempos: `inverterY: true` e subtítulo dizendo "mais alto = mais rápido". Nunca dois eixos Y. Sem cores literais.
- Texto: português do Brasil, direto, sem jargão de programador; diga o que o número significa. Nada de travessões decorativos nem de frases de efeito.
- Cálculos pesados (varrer todos os cães/corridas) ficam em cache de módulo com chave `G.estado.versaoDados`.
- Todo campo de formulário com `id` estável. Nenhum `innerHTML`.
- Verificação mínima antes de entregar: `node --check` no arquivo e um teste em Node que monta o banco com as capturas reais (via `G.motor.normalizar` + `mesclar`), simula um DOM mínimo SE precisar, ou — mais simples — exporte as funções puras de preparação de dados da tela em `G.telas.<nome>` e teste-as com dados reais. A montagem completa é feita por `node fonte/montar.js --exemplo amostras/capturas` (gera `painel.html`); rode-a para garantir que o seu arquivo entra sem erro de sintaxe.
