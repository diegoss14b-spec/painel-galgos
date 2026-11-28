# Revisão final — correção de lógica nas telas e na integração (só achados; NÃO altere arquivos)

Escopo: `fonte/ui/*.js` (todas as telas, núcleo, componentes, gráficos, banco, ponte, início) e a integração com o motor.
Rode primeiro: `node fonte/testes/telas.test.js amostras/capturas` e `node fonte/montar.js --exemplo amostras/capturas`. Depois leia cada tela inteira procurando erro de lógica que os testes não pegam. Use o DOM falso (`fonte/testes/dom-falso.js`) para escrever verificações suas em `ferramentas/revisao/correcao/`.
Procure, com prova (dados → saída errada):
- Números errados na tela: porcentagens que não batem com a análise, odds justas invertidas, tempos com casas erradas, idades calculadas na data errada (deve ser a data da corrida na tela da corrida, hoje na ficha), contagens (vitórias/corridas) que incluem trials ou não corredores, "dias desde a última" errado, ordenações invertidas (menor tempo = melhor), colunas ordenáveis que ordenam texto como número.
- Fuso e datas: hora local × hora do Reino Unido; "hoje" na virada do dia (o painel usa a data do Reino Unido para agrupar); corridas à meia-noite; horário de verão (teste sintético).
- Estado e navegação: filtros que somem ao redesenhar, seleção de confronto que aponta para galgo retirado/vago, par na URL (`?a=&b=`) inválido, voltar/avançar do navegador, tela de corrida/galgo/pista inexistente, foco perdido ao digitar (ids estáveis), rolagem que pula.
- Dados parciais: corrida só com programação; só com card; com form mas sem card; resultado parcial (top 3) × completo; trap vago; 5 corredores; galgo sem nascimento; galgo só com card × ficha completa; pista sem stats.
- Cache: análises ou agregados desatualizados depois de uma nova captura (a invalidação em `banco.js` cobre corridas afetadas por mudança de cão, resultado e corrida?); cache de módulo com chave errada.
- Exemplo embutido e primeira abertura; "Apagar tudo"; "Apagar corridas antigas"; importar arquivo de captura e cópia de segurança (ida e volta: exportar → apagar → importar reproduz o banco?).
- Componentes: `c.tabela` (ordenação, `limite`, linha clicável × links dentro), `c.dica` (some ao redesenhar?), gráficos com 0/1/2 pontos, valores iguais, valores nulos.
Para cada achado: arquivo:linha, passos/dados para reproduzir, o que aparece × o que deveria aparecer, gravidade, correção sugerida.
