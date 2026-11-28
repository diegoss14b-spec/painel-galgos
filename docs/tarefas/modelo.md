# Tarefa: o modelo de análise (`fonte/motor/modelo.js`)

Arquivos seus: `fonte/motor/modelo.js` e `fonte/testes/modelo.test.js`. Fora do projeto, para a avaliação: `ferramentas/modelo/candidato_painel.js` e o que mais precisar dentro de `ferramentas/modelo/`.

Implemente exatamente o que o CONTRATO.md define nas seções 3 (API), 5 (Análise), 6 (Confronto) e 10 (especificação v1 do modelo, com os números da calibração). Exporta em `G.motor`: `analisar(corrida, acesso)`, `explicar(analise, trapA, trapB)`, `sobre`, e a função interna `_prever(cao, runsAnteriores, ctx)`.

## Estrutura pedida
- `G.motor._prever(cao, runs, ctx)` — núcleo puro e testável. `cao` = registro do Cão (pode ser null); `runs` = runs do cão do mais recente ao mais antigo (a função filtra `inicio < ctx.inicio` por conta própria, por segurança); `ctx = { pistaId, dist, tipo, grade, data, inicio, trap, pais, previsaoRP, brt }`. Devolve um objeto com tudo o que a análise precisa do cão: `{ mu, sigma, base, nComp, nTotal, fonteTempo, ajustes, usadas: [runs comparáveis usadas, com adj e peso], melhor, mediaUlt3, ultimo, tendencia, consistencia, splitMed, nSplit, posCurva1, lider, estilo, trapCoerente, problemasRecentes, vitorias, top3, diasParado, peso, pesoDelta, gradeAnterior, movimentoGrade, dadosFracos, motivoFraco, janelaEstendida }`.
- `analisar` chama `_prever` para cada corredor, resolve os casos "sem base" (precisa dos outros cães), roda UMA simulação de Monte Carlo determinística e monta a saída da seção 5 (inclusive etiquetas, confiança, avisos, ranking, ritmo, melhoresConfrontos).
- `explicar` monta o confronto da seção 6.
- Use `G.motor.remarks.ler` / `G.motor.remarks.ocorrencias`, `G.motor.grades.comparar`, `G.motor.distancia`, `G.motor.faixaEtaria`, `G.util.*` (aleatorio, semente, normal, phi, idadeMeses, diasEntre...).

## Regras
- Nunca usa informação do futuro: só runs com `inicio < corrida.inicio`.
- Determinístico: mesma entrada, mesma saída (semente = `G.util.semente(raceId + '|' + traps fora ordenados)`).
- Nunca lança por dado ruim (corredor sem dogId, cão sem runs, campos null, corrida sem distância...). Corrida sem nenhuma forma capturada (`!corrida.fontes.form` e nenhum cão com run) → `{ ok: false, falta: 'form', ... }` com `caes` preenchido só com o básico.
- Cães fora: `corredor.vago`, `corredor.naoCorre`, ou trap em `acesso.fora` (motivoFora 'vago' | 'não corre' | 'retirado por você'). Eles aparecem em `caes` com `fora: true` e não entram na simulação nem na matriz.
- `matriz[a][b]` é a frequência, na simulação, de A chegar antes de B; garanta `matriz[a][b] + matriz[b][a] === 1` (conte empates de tempo para um lado fixo ou evite-os; com contínuas não há empate real).
- Desempenho: `analisar` em menos de 20 ms por corrida num laptop (20.000 simulações × 6 cães). Meça e relate.
- Todos os textos (etiquetas, ajustes, avisos, motivos, ressalvas, `sobre`) em português do Brasil, curtos, concretos, sem jargão estatístico. Diga "0.21 s mais rápido", não "delta de mu". Tempos com ponto e 2 casas.

## Confronto (`explicar`) — fatores, na ordem em que devem ser avaliados
Para cada fator: `{ chave, nome, a, b, melhor: 'A'|'B'|null, peso: 0..1, texto }`. `a`/`b` são textos já formatados para exibir. Depois ordene por `peso` desc.
1. `tempo` "Tempo esperado": mu de cada um; melhor = menor; peso = min(1, |Δmu| / 0.30).
2. `media3` "Média das 3 últimas" e `melhor` "Melhor tempo recente" e `ultimo` "Última corrida" (calc comparáveis); peso = 0.5 × min(1, |Δ| / 0.30).
3. `regularidade` "Regularidade": desvio-padrão dos calc comparáveis (menor = mais regular); peso até 0.4.
4. `problemas` "Trânsito recente": `n de N` corridas com problema; melhor = menos; peso até 0.5.
5. `largada` "Seccional típico" (só quando os dois têm seccional na mesma pista+distância; menor = melhor; peso até 0.4), `curva1` "1ª curva": posição média e "liderou n de N" (peso até 0.4).
6. `forma` "Colocações recentes": vitórias e top 3 nas comparáveis recentes (peso até 0.35).
7. `idade` "Idade": '2a 5m (auge)'; melhor só quando um é veterano (>= 48 meses) e o outro não, ou quando um é filhote em evolução com tendência de melhora clara; peso até 0.25.
8. `categoria` "Categoria": 'desce de A8 para A9' etc.; melhor = quem desce quando o outro sobe/igual; peso até 0.3.
9. `trap` "Trap e estilo": 'T1, corre por dentro: combina' / 'T6, corre por dentro: contra o estilo'; peso até 0.25.
10. `parado` "Dias sem correr": melhor só se um tem >= 29 dias e o outro não; peso até 0.3.
11. `peso` "Peso": '32.0 kg (+0.4)'; melhor = null (informativo), a não ser |Δ próprio| >= 1.0 kg contra estável; peso até 0.15.
12. `dados` "Base de dados": 'n comparáveis' e fonte; melhor = quem tem base mais firme; peso até 0.3 (vira ressalva quando o favorito do par é o de base fraca).
13. `rp` "Racing Post": tempo previsto, SP previsto, presença no Post Pick; melhor = menor tempo previsto / menor SP; peso até 0.35. É uma referência externa, não entra no cálculo.
`motivos`: 3 a 5 frases a partir dos fatores de maior peso que favorecem o favorito do par (ex.: "Tempo esperado 0.21 s melhor (29.71 contra 29.92)", "Teve trânsito em só 1 das últimas 5; o adversário em 4", "Liderou a 1ª curva em 3 das últimas 5"). `ressalvas`: fatores de peso relevante que favorecem o outro lado, base fraca, confronto apertado ("A diferença é menor que a oscilação normal de um galgo de uma corrida para outra"), divergência com o Racing Post. `veredito`: 'equilibrado' se |pA − 0.5| < 0.05.

## Avaliação obrigatória na bancada
A bancada está em `ferramentas/avaliacao/` (leia o LEIA/relatório que houver lá e o `candidato_base.js`). Escreva `ferramentas/modelo/candidato_painel.js` que carrega os arquivos do motor do projeto e expõe `prever(entrada)` chamando `G.motor._prever` — assim a bancada avalia exatamente o código que vai no painel. Rode `node avaliar.js <candidato>` para o base e para o seu e relate T1 (MAE, RMSE, viés, cobertura de ±1σ e ±2σ) e T2 (acerto de pares com IC, Brier, calibração por faixa, e as referências: melhor tempo recente, última, mercado). Use também `--dobras 4`.
- Se alguma regra da seção 10 piorar claramente as métricas (fora do ruído, olhando as dobras), você pode ajustá-la — documente o que mudou, o porquê e os números antes/depois em "desvios_do_contrato". Não faça ajuste fino de constantes para ganhar centésimos: a amostra é pequena e concentrada numa pista; prefira o simples e o que tem sentido físico.
- A cobertura de ±1σ deve ficar perto de 68% (aceitável 62-76%); se ficar fora, corrija os sigmas de forma global e documente.
- Atualize os números citados em `G.motor.sobre` com o que a bancada medir no código final (acerto de pares do modelo e do mercado, erro típico).

## Testes (`node fonte/testes/modelo.test.js`)
Monte o banco com as capturas reais (`amostras/capturas`) via `normalizar` + `mesclar` e verifique, para TODAS as corridas com forma: ok; soma de pVencer = 1 (±0.01); soma de pTop3 = min(3, nº de corredores) (±0.03); matriz coerente; ranking coerente com pVencer; determinismo; nenhum NaN/undefined em nenhum campo (varra o objeto inteiro); todo texto não vazio e sem "undefined"/"NaN"; `explicar` para todos os pares (pA + pB = 1, fatores com `melhor` válido, motivos 1-5 frases). Casos sintéticos: corrida sem forma; 5 corredores; um cão sem nenhuma run; um cão só com trials; um cão com 1 comparável e previsão RP; todos sem base; retirar um trap com `acesso.fora` (as chances dos outros sobem e voltam a somar 1); monotonicidade (melhorar em 0.20 s os calc de um cão aumenta a chance dele); nenhuma run futura usada (acrescente uma run com data posterior à corrida e confira que nada muda). Meça o tempo médio de `analisar`.
