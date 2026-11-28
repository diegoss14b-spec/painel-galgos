# Painel Galgos

Painel offline para analisar corridas de galgos do Reino Unido e da Irlanda. Ele é alimentado pelo que você
abre no site greyhoundbet.racingpost.com e mostra, para cada corrida, o ranking dos seis galgos, a chance de
vitória e de top 3, e a comparação A × B (qual de dois galgos chega na frente) com o porquê.

Tudo fica no seu computador. O painel não tem acesso à internet e não envia nada para lugar nenhum.

## Para começar

1. Abra `painel.html` no Chrome ou no Edge (duplo clique).
2. Vá em **Captura e dados** e arraste o botão **Captura Galgos** para a barra de favoritos. Só precisa fazer isso uma vez.
3. Clique em **Abrir o Racing Post em outra aba**. Deixe a aba do painel aberta.
4. Na aba do site, clique no favorito **Captura Galgos**. Aparece o selo "Captura Galgos ligada".
5. Navegue no site como sempre. Cada página aberta depois do clique entra no painel na hora.

O que abrir no site:

| No site | Entra no painel |
|---|---|
| Cards → Today | A agenda do dia, com todas as corridas |
| Uma corrida → aba **Form** | O principal: a forma dos galgos. É o que permite classificar e comparar |
| Uma corrida → abas Card e Stats | Comentário, SP previsto, tempo previsto e retrospecto na pista |
| Nome de um galgo | O histórico de vida dele |
| Results → pista → full meeting results | Os três primeiros de todas as corridas da reunião |
| Results → uma corrida | A ordem de chegada completa daquela corrida |

Se a página do site for recarregada, o selo some: clique no favorito de novo.

## Por que funciona assim

O Racing Post recusa programas que tentam baixar os dados sozinhos, e o painel respeita isso. O favorito
não faz nenhum pedido ao site: ele só guarda uma cópia do que o próprio site já carregou para você enquanto
você navega. Por isso é você quem abre as páginas.

Dica para os minutos antes da largada: na agenda do painel, cada corrida ainda sem análise tem o botão
**abrir Form no site**, que leva a aba do site direto para a aba Form daquela corrida; na tela da corrida,
**Abrir no site** faz o mesmo. Com a captura ligada, a corrida entra no painel na hora.

## Sem o favorito

- Se você abriu o site direto, sem passar pelo botão do painel, o selo de captura oferece **Baixar arquivo**.
  Arraste esse arquivo para a janela do painel.
- Quem usa Tampermonkey ou Violentmonkey pode instalar `captura-galgos.user.js`. Ele liga a captura sozinho
  toda vez que o site abre.

## O que o painel calcula e o que ele não promete

O tempo esperado de cada galgo é a média das últimas corridas dele na mesma pista e distância, com mais peso
para as mais recentes e descontando corridas em que ele teve problema de trânsito. As chances saem de uma
simulação em cima desses tempos. Os detalhes e os números estão na tela **Ajuda**.

Na calibração feita com os dados capturados (1.187 corridas de 93 galgos, quase todas de uma só pista):

- o erro típico da previsão de tempo foi de 0,25 s, da mesma ordem da diferença entre colocações vizinhas;
- em 83 confrontos diretos do passado, o galgo com melhor média chegou à frente em 64% dos casos;
- nos mesmos confrontos, o favorito do mercado (a odd menor) chegou à frente em 71%.

Ou seja: o painel organiza a análise e a deixa rápida e consistente, mas não há evidência de que ele ganhe das
casas de aposta. A tela **Resultados** acompanha os acertos e erros do modelo conforme você captura resultados.

## Arquivos

- `painel.html`: o painel inteiro. É o único arquivo necessário.
- `captura-galgos.user.js`: opcional, para Tampermonkey.
- `fonte/`: o código-fonte. Para remontar o painel depois de mudar algo: `node fonte/montar.js`.

Os dados das corridas pertencem ao Racing Post. O painel é para uso pessoal.
