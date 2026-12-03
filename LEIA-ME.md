# Painel Galgos

Painel de análise técnica de corridas de galgos do **Reino Unido, Irlanda e Austrália**. Armazena o banco localmente no navegador (`IndexedDB`) e calcula, para cada corrida, o tempo esperado e a incerteza por galgo, o ranking técnico, o Top 3, o protocolo especializado por circuito e a matriz de confrontos diretos A × B (`Galgo A vence Galgo B`).

## Fontes de dados e rede

- **Reino Unido & Irlanda (pré-live e fichas):** alimentado localmente pelo que você abre no site `greyhoundbet.racingpost.com` (via favorito ou script Tampermonkey). O capturador passivo não faz requisições extras ao Racing Post.
- **Reino Unido (resultados oficiais):** sincronização automática opcional a cada 20 minutos via API pública oficial da GBGB (`https://api.gbgb.org.uk/api/results`).
- **Austrália (8 boxes + reservas 9 e 10):** sincronização automática a cada 20 minutos a partir do pacote estático `dados/aus-recente.json` publicado no próprio GitHub Pages (atualizado via GitHub Actions).
- Quando sem internet, o painel continua funcionando com todos os dados já guardados no navegador.

## Para capturar corridas do Reino Unido e Irlanda

1. Abra o painel no navegador (`index.html` / `painel.html` ou pelo GitHub Pages).
2. Vá em **Captura e dados** e arraste o botão **Captura Galgos** para a barra de favoritos (ou instale `captura-galgos.user.js` no Tampermonkey / Violentmonkey).
3. Clique em **Abrir o Racing Post em outra aba** e mantenha a aba do painel aberta.
4. Na aba do site, clique no favorito **Captura Galgos** (aparece o selo `"Captura Galgos ligada"`).
5. Navegue normalmente: cada página aberta entra no painel na hora.

| No site | Entra no painel |
|---|---|
| Cards → Today | A agenda do dia, com todas as corridas |
| Uma corrida → aba **Form** | O principal: o histórico recente dos galgos para classificar e comparar |
| Uma corrida → abas Card e Stats | Comentário, SP previsto, tempo previsto e retrospecto na pista |
| Nome de um galgo | O histórico completo de carreira |
| Results → pista → full meeting results | Os três primeiros de todas as corridas da reunião |
| Results → uma corrida | A ordem de chegada completa daquela corrida |

## O que o painel calcula e seus limites

O tempo esperado de cada galgo parte das últimas corridas oficiais comparáveis na mesma pista e distância, descontando atrasos por tráfego registrado nas observações e aplicando ajustes cautelares documentados na tela **Ajuda**. As probabilidades vêm de simulação de Monte Carlo determinística (`20.000` carreiras por corrida).

Na bancada de avaliação sem vazamento temporal sobre as corridas britânicas capturadas (`1.187` corridas de `93` galgos, `808/904` alvos concentrados em Monmore):

- o erro absoluto médio da previsão de tempo no núcleo foi de `0,195 s` (contra `0,207 s` da mediana simples);
- nos `118` confrontos diretos do núcleo, o modelo acertou `61,4%` contra `67,8%` do favorito do mercado (menor SP).

Ou seja: o painel organiza a leitura cronométrica e tática de forma transparente e consistente, sem prometer bater as cotações de fechamento das casas. A tela **Resultados** acompanha continuamente os acertos e a calibração das faixas sobre os resultados recebidos.

## Comandos locais (desenvolvimento e testes)

- Rodar toda a suíte de testes e a bancada: `npm test`
- Remontar os artefatos (`index.html`, `painel.html`, `demo.html`, `painel-demo.html`, `captura-galgos.user.js`): `npm run build`
