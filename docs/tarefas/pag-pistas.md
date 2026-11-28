# Tarefa: tela "Pistas" — `fonte/ui/pag-pistas.js`

Arquivo seu: só `fonte/ui/pag-pistas.js` (registra a tela `pistas`).
Para quem é: o apostador quer conhecer a pista — distâncias, categorias, tempos típicos por categoria e se algum trap anda vencendo mais.
Dados: `G.motor.pistaResumo(pistaId, G.banco.dados)` (seção 7b do contrato; cache por id + `G.estado.versaoDados`).

- `#/pistas` (lista): vazio com `c.vazio`. Tabela `tab-pistas` (ordenável): Pista (link `#/pistas/<id>`) · País (Reino Unido / Irlanda) · Corridas no painel · Com resultado · Distâncias (ex.: "264 m, 480 m, 630 m") · Próxima corrida (hora local + link). Calcule com uma varredura única de `G.banco.dados.corridas` (não chame `pistaResumo` para cada linha).
- `#/pistas/<id>` (detalhe; id inexistente → `c.vazio`): título = nome da pista; migalha = link "Pistas".
  - `c.tiles`: corridas no painel · resultados guardados · distâncias · categorias vistas.
  - "Traps": se houver `trapsRecentes`, `G.g.barras` com rótulo = `G.c.trap(n)`, valor = vitórias, texto "9 de 72 (13%)", `max` = maior valor, sub explicando que é o retrospecto recente do próprio site para a pista e que 1 em 6 (17%) seria o equilíbrio; avise quando o total for pequeno (< 60 corridas) que diferenças assim são normais. Se houver resultados guardados, tabela com largadas, vitórias e top 3 por trap contados no painel.
  - "Tempos por categoria": tabela de `temposPorGrade` (distância, categoria com `c.grade`, corridas, mediana do tempo do vencedor) — explique numa linha que serve para saber o que cada categoria costuma exigir; mostre só n >= 3.
  - "Distâncias" (`distancias` com a classe via rótulo de `G.motor.distancia`) e "Categorias" (`grades`), em `.grade-2`.
  - "Próximas corridas nesta pista": lista com link para cada corrida (hora local, corrida N, categoria, distância).
- Exporte `G.telas.pistas = { linhas: fn }` para teste.
