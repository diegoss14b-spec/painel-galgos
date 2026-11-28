# Tarefa: tela "Resultados" — `fonte/ui/pag-resultados.js`

Arquivo seu: só `fonte/ui/pag-resultados.js` (registra a tela `resultados`).
Para quem é: o apostador quer saber, com honestidade, quanto o modelo do painel está acertando — e ver os resultados que capturou.
Dados: `G.banco.dados.resultados`, `G.banco.corrida(id)`, `G.banco.analise(id)` e `G.motor.placar(lista)` (seção 8 do contrato). A análise de uma corrida já corrida continua valendo: o motor só usa runs anteriores à largada.

- Endereço `#/resultados` (aceita `?data=YYYY-MM-DD`). Estado `G.ui('resultados', { escopo: 'tudo' | 'dia', data })`.
- Vazio (nenhum resultado): `c.vazio` explicando como capturar (no site: Results → a pista → "full meeting results" traz os três primeiros de todas as corridas; abrir uma corrida traz a ordem completa) com link para `#/dados`.
- Filtros numa linha: `c.grupo` "Tudo" / "Um dia" e, se "Um dia", `c.selecao` das datas que têm resultado.
- "Placar do modelo" (só com corridas que têm resultado E análise ok): `c.tiles` — "1º do modelo venceu" (acertos/de e %), "1º do modelo no top 3", "Confrontos A × B certos" (acertos/de e %), "Post Pick venceu" (referência), "Favorito do mercado venceu" (referência). Embaixo, uma linha honesta sobre o tamanho da amostra: com menos de 50 corridas, diga que ainda é pouco para concluir; lembre que, por sorte pura, o 1º de 6 venceria 1 em 6 e um confronto acertaria 1 em 2.
- "O modelo exagera na confiança?": tabela das `faixas` (confiança do modelo no confronto, nº de confrontos, acerto real %, acerto esperado % = esperado/pares) + `c.medidor` do acerto real; explique em uma frase como ler (se o real fica abaixo do esperado nas faixas altas, o modelo está confiante demais). Esconda faixas com 0 pares.
- Se houver resultados sem análise, um aviso curto: "N corridas têm resultado mas não tinham a aba Form capturada antes da largada; elas não entram no placar."
- "Corridas com resultado": `c.tabela` (id `tab-resultados`, ordenável, `limite: 50`, mais recentes primeiro): Data · Hora local · Pista · Corrida (link) · Cat. (`c.grade`) · Chegada (`c.ordemTraps` dos até 3 primeiros) · SP do vencedor · Resultado ("completo" ou "top 3", chip) · 1º do modelo (`c.cao` + chip acertou/errou; "sem análise" quando não houver) · Confrontos certos ("11 de 15"). Clique na linha abre a corrida.
- Exporte `G.telas.resultados = { montar: fn }` (função pura que devolve { lista para o placar, linhas }) para teste.
