# Tarefa: agregados (`perfil.js` e `placar.js`)

Arquivos seus: `fonte/motor/perfil.js`, `fonte/motor/placar.js`, `fonte/testes/perfil.test.js`, `fonte/testes/placar.test.js`.

## `perfil.js` — exporta `G.motor.perfil(dogId, acesso)` e `G.motor.pistaResumo(pistaId, banco)`
Seções 7 e 7b do CONTRATO.md, à risca (nomes de campo exatos; as telas dependem deles).
- `perfil`: runs do mais recente ao mais antigo, cada uma com `leitura` (= `G.motor.remarks.ler(run.obs)`) e `idadeMeses` (pela data de nascimento do cão). Contagens de carreira só com `trial === false` e estado 'correu' ou 'semtempo'. `porPistaDist` com melhor/mediana/último calc (só 'correu' com calc), ordenado por n desc. `porTrap`, `porGrade`, `porDistancia` (classe via `G.motor.distancia`), `porIdade` (faixa via `G.motor.faixaEtaria`, na ordem filhote, jovem, auge, veterano) — `calcMedioRel` = média de (calc − mediana do cão naquela pista+distância), só em grupos pista+distância com >= 3 corridas. `posicoes` = contagem de 1º a 6º. `estilo` = moda de `leitura.estilo` nas 10 corridas oficiais mais recentes (null se menos de 3 com estilo). `largada` = { splitMed (mediana dos seccionais na pista+distância mais frequente), rapidas, lentas, de } nas 10 mais recentes. `problemas` = { n, de, porTipo } nas 10 mais recentes. `pesos` cronológico. `proximaCorrida` = primeira corrida com `inicio > acesso.agora` em que o cão é corredor (não vago).
- Cão inexistente → null. Cão sem runs → estrutura completa com zeros/listas vazias (nunca lança).
- `pistaResumo`: varre `banco.corridas`, `banco.resultados` e `banco.runs` (use `tempoVenc + going/100` como tempo do vencedor ajustado, uma vez por corrida — deduplicar por raceId ou por chave+pista). `trapsRecentes` vem do `corrida.stats.trapsRecentes` da corrida mais recente daquela pista que tiver stats. `proximas` = corridas da pista com inicio > agora (aceite um 3º parâmetro opcional `agora`).
## `placar.js` — exporta `G.motor.placar(lista)`
Seção 8 do contrato, com resultado parcial (só top 3). Detalhes:
- `vencedorPrevisto` = `analise.ranking[0]`; vencedor real = linha com `pos === 1` de `resultado.ordem`.
- `top3`: o 1º do modelo terminou com pos <= 3.
- `postPick`: `corrida.postPick[0]` venceu (só conta quando há postPick). `favorito`: o vencedor tem `fav === true` (só conta quando o vencedor tem SP conhecido).
- Pares: use os cães que correm segundo a análise (não fora) e que não estão em `resultado.naoCorreram`. Ordem conhecida entre A e B quando: os dois têm pos (pos diferentes); ou um tem pos <= 3 e o outro não tem pos em resultado parcial (`completo === false`) — nesse caso o outro chegou atrás. Com resultado completo, cão sem pos (não completou) fica atrás de todos os que têm pos. Empate de pos → par ignorado.
- Para cada par avaliável: p = probabilidade do lado que o modelo favorece (>= 0.5); acerto se esse lado chegou à frente; p exatamente 0.5 → par ignorado. `faixas` por p com `esperado` = soma dos p da faixa.
- Lista vazia → estrutura com zeros (nunca lança, nunca divide por zero).
## Testes
Com as capturas reais (`amostras/capturas`) via `normalizar` + `mesclar`: `perfil` para todos os cães (nenhuma exceção; para os 11 com ficha completa, `resumo.corridas` e `resumo.vitorias` NA PISTA batem com o retrospecto do site quando houver `stats.porCao` daquela corrida — veja `docs/dados/stats.md`: regra confirmada 44 de 44); `pistaResumo` para todas as pistas. `placar`: não há corrida com análise E resultado nas capturas, então monte casos sintéticos com análises de mentira (objeto mínimo com `ranking`, `caes`, `matriz`) e resultados completos e parciais, inclusive empate, não corredor e lista vazia, conferindo cada contagem à mão.
