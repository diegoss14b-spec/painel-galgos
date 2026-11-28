# ESQUEMA — Programação do dia e Resultados (greyhoundbet.racingpost.com)

Documento gerado a partir de capturas reais (somente leitura, sem rede). Todas as contagens ("N de M") foram medidas nos arquivos listados na seção 0; as tabelas de campos são geradas por script (`gen_tables.py` + `gen_esquema.py`, neste diretório) diretamente dos dados, e o script falha se algum campo existente não estiver documentado. Quando o significado vem de conhecimento de domínio e não dos dados, está marcado como **inferência**.

Convenções de caminho: `[]` = elemento de lista; `{raceId}` e `{g}` = chave variável de objeto; `''` = string vazia. "Vazio" = `''`, `null`, `[]` ou `{}`.

Sumário: 0 Arquivos e rotas · 1 Programação · 2 Lista de resultados · 3 Resultado da reunião · 4 Página da reunião × página da corrida · 5 Ligações (raceId, dogId, reunião) · 6 GB × IRE · 7 Armadilhas · 8 Recomendações para o normalizador · Apêndices A–G.

---

## 0. Arquivos e rotas

Das 59 capturas, 11 pertencem a este tema: 7 de `/meeting/blocks.sd` e 4 de `/results/blocks.sd`. Duas vieram com corpo vazio e foram ignoradas.

| Arquivo(s) | `rota` | `params` (além de `blocks`) | `blocks` | `corpo` | Conteúdo |
|---|---|---|---|---|---|
| `001_`, `c005_`, `c006_`, `c007_`, `c008_` | `/meeting/blocks.sd` | `r_date=2026-11-28`, `view=meetings` | `header,list` | 146 621 caracteres; as 5 cópias são idênticas (mesmo md5) | Programação de 28/11: 25 reuniões, 267 corridas, 22 pistas |
| `b001_`, `c052_` | `/meeting/blocks.sd` | `track_id`, `r_date`, `race_id`, `r_time`, `tab=card` (+ `races_ids` em b001) | `header,tips,list` | **vazio** (`''`) com `status` 200 | Ignorados (2 de 7 respostas de `/meeting`) |
| `c002_` | `/results/blocks.sd` | `r_date=2026-11-27` | `header,meetings` | 118 182 | Lista de resultados de 27/11: 23 reuniões, 223 linhas de corrida (221 `raceId` distintos), 20 pistas |
| `c003_` | `/results/blocks.sd` | `track_id=70`, `r_date=2026-11-27`, `r_time=11:09` | `header,list` | 30 593 | Reunião Central Park (GB, BAGS): 12 corridas, 36 linhas de cão |
| `c051_` | `/results/blocks.sd` | `track_id=21`, `r_date=2026-11-27`, `r_time=19:34` | `header,list` | 25 652 | Reunião Shelbourne Park (IRE, SIS): 10 corridas, 31 linhas de cão |
| `c004_` | `/results/blocks.sd` | `race_id=2236881`, `track_id=70`, `r_date=2026-11-27`, `r_time=11:09` | `meetingHeader,results-meeting-pager,list` | 33 075 | Mesma reunião do c003 vista pela página da corrida 2236881: 12 corridas, 39 linhas de cão |

Mapa página do site → requisição → resposta (campo `hash` do invólucro):

| Página (`hash`) | Requisição | Chaves de topo da resposta |
|---|---|---|
| `#meeting-list/r_date=D` | `/meeting/blocks.sd?r_date=D&view=meetings&blocks=header,list` | `list`, `header` (aqui `header` é uma **lista**) |
| `#meeting-races/track_id=T&r_date=D&race_id=R&…&r_time=HH:MM&tab=card` | `/meeting/blocks.sd?…&blocks=header,tips,list` | corpo vazio nas 2 capturas |
| `#results-list/r_date=D` | `/results/blocks.sd?r_date=D&blocks=header,meetings` | `meetings`, `header` (aqui `header` é um **objeto**) |
| `#result-meeting/track_id=T&r_date=D&r_time=HH:MM` | `/results/blocks.sd?track_id=T&r_date=D&r_time=HH:MM&blocks=header,list` | `list`, `header` |
| `#result-meeting-result/race_id=R&track_id=T&r_date=D&r_time=HH:MM` | `/results/blocks.sd?race_id=R&track_id=T&r_date=D&r_time=HH:MM&blocks=meetingHeader,results-meeting-pager,list` | `list`, `meetingHeader` (o bloco `results-meeting-pager` é pedido mas **não vem** na resposta) |

`r_time` = `HH:MM` da primeira corrida da reunião (`firstRace`): confere com `list.track.firstRace` nas 3 respostas de resultado (c003 11:09, c004 11:09, c051 19:34) e com `firstRace` da programação nos 2 pedidos vazios (Monmore 11:01, Romford 11:09). Ressalva: nas 3 capturas que têm `race_id` e `r_time` juntos (c004, b001, c052) a corrida pedida é a primeira da reunião, então a amostra não distingue "hora da reunião" de "hora da corrida" nesse caso; nas 2 sem `race_id` (c003, c051) é inequivocamente a hora da primeira corrida.

Momento da captura: os arquivos foram gravados entre 2026-11-28 00:05 e 00:16 UTC (21:05–21:16 de 27/11 no relógio da máquina, que está em UTC−3). Nesse momento o site já tratava 28/11 como "hoje" (ver 1.6).

---

## 1. Programação — `/meeting/blocks.sd?r_date=…&view=meetings&blocks=header,list`

Uma única resposta traz **todas** as reuniões e **todas** as corridas do dia (25 reuniões, 267 corridas), mas nenhum cão (exceto a seleção opcional, ver 1.10).

### 1.1 Estrutura

```
{
  "list": {
    "items": [                                  ← 25 reuniões, em ordem alfabética de pista
      { …24 campos da reunião…,
        "races": [ { …28 campos da corrida… } ] ← 8 a 14 corridas, em ordem de horário
      }
    ],
    "isBAGS", "isSIS", "isNonBagsSis", "isProvincial", "isIrish",
    "isSkyTv", "isGreyhoundTv", "isTurfTv", "isAtTheRacesTv":  "1" ou "",
    "meetingsAvailable": 1,
    "next_race": { "race_id": "2237325", "r_date": "2026-11-28" }
  },
  "header": [ { "day": "2026-11-28", "racesAvailable": true }, … ×7 ]
}
```

Totais: 25 reuniões (14 GB + 11 IRE), 22 pistas, 267 corridas (162 GB + 105 IRE), todas com data 2026-11-28, horários de 10:32 a 22:45. `list.items[]` está em ordem alfabética de `track` (25/25); para a mesma pista, a reunião mais cedo vem primeiro (3/3).

### 1.2 `header[]` (seletor de dias)

| Caminho | Tipo | Formato | Presença; vazios | Cardinalidade / valores | Exemplos reais | Significado | Observações |
|---|---|---|---|---|---|---|---|
| `header[].day` | string | `YYYY-MM-DD` | 7/7; vazios 0 | 7 distintos; faixa '2026-11-28'..'2026-12-04' | `'2026-11-28'`, `'2026-11-29'`, `'2026-11-30'` | Data de cada dia navegável (hoje + 6 dias). | 7 itens consecutivos; o 1º é a data pedida em `r_date`. |
| `header[].racesAvailable` | bool | booleano JSON | 7/7; vazios 0 | `true`×6, `false`×1 | `true`, `false` | Há programação publicada para o dia. | 6 `true` + 1 `false` (o 7º dia, 2026-12-04). |

### 1.3 `list` (nível raiz)

| Caminho | Tipo | Formato | Presença; vazios | Cardinalidade / valores | Exemplos reais | Significado | Observações |
|---|---|---|---|---|---|---|---|
| `list.isBAGS` | string | `'1'` | 1/1; vazios 0 | `'1'`×1 | `'1'` | Existe ao menos uma reunião BAGS/PGR no dia. | Igual ao OR do flag homônimo dos itens (10 reuniões). |
| `list.isSIS` | string | `'1'` | 1/1; vazios 0 | `'1'`×1 | `'1'` | Existe ao menos uma reunião SIS no dia. | OR dos itens (5 reuniões). |
| `list.isNonBagsSis` | string | sempre vazio | 1/1; vazios 1 | `''`×1 | — | Existe reunião 'Main Non-BAGS Cards'. | Nenhuma no dia (0 reuniões). |
| `list.isProvincial` | string | `'1'` | 1/1; vazios 0 | `'1'`×1 | `'1'` | Existe reunião 'Provincial'. | OR dos itens (1 reunião). |
| `list.isIrish` | string | `'1'` | 1/1; vazios 0 | `'1'`×1 | `'1'` | Existe reunião irlandesa não-SIS. | OR dos itens (9 reuniões). |
| `list.isSkyTv` | string | sempre vazio | 1/1; vazios 1 | `''`×1 | — | Existe reunião com Sky TV. | Sempre `''`. |
| `list.isGreyhoundTv` | string | sempre vazio | 1/1; vazios 1 | `''`×1 | — | Existe reunião com Greyhound TV. | Sempre `''`. |
| `list.isTurfTv` | string | sempre vazio | 1/1; vazios 1 | `''`×1 | — | Existe reunião com Turf TV. | Sempre `''`. |
| `list.isAtTheRacesTv` | string | sempre vazio | 1/1; vazios 1 | `''`×1 | — | Existe reunião com At The Races. | Sempre `''`. |
| `list.meetingsAvailable` | int | inteiro JSON | 1/1; vazios 0 | `1`×1 | `1` | Há reuniões na data pedida. | Inferência: 0 quando o dia não tem programação (não observado). |

`list.next_race`:

| Caminho | Tipo | Formato | Presença; vazios | Cardinalidade / valores | Exemplos reais | Significado | Observações |
|---|---|---|---|---|---|---|---|
| `list.next_race.race_id` | string | dígitos em string (7) | 1/1; vazios 0 | `'2237325'`×1 | `'2237325'` | raceId da próxima corrida a largar. | = corrida de menor `raceDate` do dia (Doncaster 10:32) — captura feita 00:05 UTC de 28/11, antes da 1ª corrida. |
| `list.next_race.r_date` | string | `YYYY-MM-DD` | 1/1; vazios 0 | `'2026-11-28'`×1 | `'2026-11-28'` | Data da próxima corrida. | Formato `YYYY-MM-DD`. |

### 1.4 `list.items[]` — reunião (25 campos)

| Caminho | Tipo | Formato | Presença; vazios | Cardinalidade / valores | Exemplos reais | Significado | Observações |
|---|---|---|---|---|---|---|---|
| `list.items[].track_id` | string | dígitos em string (1–2) | 25/25; vazios 0 | 22 distintos; faixa numérica '4'..'99' | `'70'`, `'42'`, `'66'` | Identificador numérico da pista (string). | 22 pistas em 25 reuniões (3 pistas aparecem 2×). Igual a `races[].trackId` em 267/267. É o `track_id` das rotas do site. |
| `list.items[].track` | string | texto livre | 25/25; vazios 0 | 22 distintos; comprimento 4..15 | `'Central Park'`, `'Cork'`, `'Doncaster'` | Nome da pista em Title Case. | `races[].trackName` é o mesmo nome em MAIÚSCULAS (267/267). |
| `list.items[].meeting_abandoned` | int | inteiro JSON | 25/25; vazios 0 | `0`×25 | `0` | Reunião abandonada (inferência: 1 = abandonada). | Sempre 0 na amostra. |
| `list.items[].debug` | bool | booleano JSON | 25/25; vazios 0 | `true`×25 | `true` | Flag interna. | Sempre `true`; ignorar. |
| `list.items[].tv_id` | string | sempre vazio | 25/25; vazios 25 | `''`×25 | — | Canal de TV. | Sempre vazio. |
| `list.items[].tv_name` | string | sempre vazio | 25/25; vazios 25 | `''`×25 | — | Nome do canal de TV. | Sempre vazio. |
| `list.items[].title` | string | texto livre | 25/25; vazios 0 | `'Graded Races'`×15, `'Mixed Races'`×8, `'Open Races'`×2 | `'Mixed Races'`, `'Graded Races'`, `'Open Races'` | Tipo da reunião, derivado das grades das corridas. | Regra verificada em 25/25: 'Open Races' se todas as grades começam com `OR`; 'Graded Races' se nenhuma; 'Mixed Races' se há mistura. |
| `list.items[].tvShortName` | string | código alfanumérico curto ou `''` | 25/25; vazios 10 | `'PGR'`×10, `''`×10, `'SIS'`×5 | `'PGR'`, `'SIS'` | Rótulo do serviço de transmissão/apostas. | 'PGR' ⇔ `isBAGS='1'` (10/10); 'SIS' ⇔ `isSIS='1'` (5/5); `''` nos demais (10/10). |
| `list.items[].firstRace` | string | `YYYY-MM-DD HH:MM` | 25/25; vazios 0 | 22 distintos; faixa '2026-11-28 10:32'..'2026-11-28 19:55' | `'2026-11-28 17:30'`, `'2026-11-28 19:55'`, `'2026-11-28 10:32'` | Horário da 1ª corrida da reunião. | = min(`races[].raceDate`) em 25/25. `HH:MM` daqui é o `r_time` que as rotas do site usam para identificar a reunião. |
| `list.items[].lastRace` | string | `YYYY-MM-DD HH:MM` | 25/25; vazios 0 | 22 distintos; faixa '2026-11-28 13:03'..'2026-11-28 22:45' | `'2026-11-28 21:30'`, `'2026-11-28 22:14'`, `'2026-11-28 13:03'` | Horário da última corrida. | = max(`races[].raceDate`) em 25/25. |
| `list.items[].isSkyTv` | string | sempre vazio | 25/25; vazios 25 | `''`×25 | — | Flag de TV. | Sempre `''`. |
| `list.items[].isGreyhoundTv` | string | sempre vazio | 25/25; vazios 25 | `''`×25 | — | Flag de TV. | Sempre `''`. |
| `list.items[].isTurfTv` | string | sempre vazio | 25/25; vazios 25 | `''`×25 | — | Flag de TV. | Sempre `''`. |
| `list.items[].isAtTheRacesTv` | string | sempre vazio | 25/25; vazios 25 | `''`×25 | — | Flag de TV. | Sempre `''`. |
| `list.items[].isBAGS` | string | `'1'` ou `''` | 25/25; vazios 15 | `''`×15, `'1'`×10 | `'1'` | Categoria BAGS (rotulada 'PGR'). | Flags de categoria são one-hot: exatamente 1 dos 5 (`isBAGS`,`isSIS`,`isNonBagsSis`,`isProvincial`,`isIrish`) por reunião em 25/25. |
| `list.items[].isSIS` | string | `'1'` ou `''` | 25/25; vazios 20 | `''`×20, `'1'`×5 | `'1'` | Categoria SIS. | Inclui 2 reuniões IRLANDESAS (Thurles, Youghal) além de 3 britânicas. |
| `list.items[].isNonBagsSis` | string | sempre vazio | 25/25; vazios 25 | `''`×25 | — | Categoria 'Main Non-BAGS Cards' (nome vem do grupo 3 da lista de resultados). | Sempre `''` na amostra. |
| `list.items[].isProvincial` | string | `'1'` ou `''` | 25/25; vazios 24 | `''`×24, `'1'`×1 | `'1'` | Categoria 'Provincial'. | 1 reunião (Sheffield, GB, `actBagsCde='N'`). |
| `list.items[].isIrish` | string | `'1'` ou `''` | 25/25; vazios 16 | `''`×16, `'1'`×9 | `'1'` | Categoria irlandesa SEM cobertura SIS. | 9 reuniões; NÃO identifica todas as irlandesas (11 reuniões têm `country='IRE'`). |
| `list.items[].isNonBetting` | string | sempre vazio | 25/25; vazios 25 | `''`×25 | — | Reunião sem apostas (inferência). | Sempre `''`. |
| `list.items[].allCardsFinal` | string | `'1'` | 25/25; vazios 0 | `'1'`×25 | `'1'` | Todos os cards da reunião estão finalizados (inferência). | Sempre `'1'`. |
| `list.items[].bestBet` | null | sempre vazio | 25/25; vazios 25 | `null`×25 | — | Melhor aposta da reunião. | Sempre `null`. |
| `list.items[].nextBestBet` | null | sempre vazio | 25/25; vazios 25 | `null`×25 | — | Segunda melhor aposta. | Sempre `null`. |
| `list.items[].races` | array | lista | 25/25; vazios 0 | 25 valores; tamanho 8..14 | `[{"trackId": "70", "trackShortName": "",…`, `[{"trackId": "42", "trackShortName": "",…`, `[{"trackId": "66", "trackShortName": "",…` | Corridas da reunião, em ordem de horário. | Ordenado por `raceDate` crescente em 25/25; ver 1.5. |
| `list.items[].racesCount` | int | inteiro JSON | 25/25; vazios 0 | `12`×9, `10`×6, `8`×4, `9`×3, `13`×2, `14`×1 | `13`, `10`, `9` | Número de corridas. | = `len(races)` em 25/25. |

### 1.5 `list.items[].races[]` — corrida (28 campos)

| Caminho | Tipo | Formato | Presença; vazios | Cardinalidade / valores | Exemplos reais | Significado | Observações |
|---|---|---|---|---|---|---|---|
| `list.items[].races[].trackId` | string | dígitos em string (1–2) | 267/267; vazios 0 | 22 distintos; faixa numérica '4'..'99' | `'70'`, `'42'`, `'66'` | Id da pista. | = `track_id` da reunião (267/267). |
| `list.items[].races[].trackShortName` | string | sempre vazio | 267/267; vazios 267 | `''`×267 | — | Nome curto da pista. | Sempre vazio aqui. |
| `list.items[].races[].trackName` | string | texto em MAIÚSCULAS | 267/267; vazios 0 | 22 distintos; comprimento 4..15 | `'CENTRAL PARK'`, `'CORK'`, `'DONCASTER'` | Nome da pista em MAIÚSCULAS. | = `upper(track)` (267/267). |
| `list.items[].races[].trackCde` | string | sempre vazio | 267/267; vazios 267 | `''`×267 | — | Código da pista. | Sempre vazio aqui. |
| `list.items[].races[].raceId` | string | dígitos em string (7) | 267/267; vazios 0 | 267 distintos; faixa numérica '2236542'..'2237551' | `'2236986'`, `'2236987'`, `'2236988'` | Identificador único da corrida (string de 7 dígitos). | 267 distintos. Chave de ligação com card (`race_id`), resultados e históricos. NÃO é contíguo nem crescente dentro da reunião em 2/25 reuniões. |
| `list.items[].races[].raceDate` | string | `YYYY-MM-DD HH:MM` | 267/267; vazios 0 | 212 distintos; faixa '2026-11-28 10:32'..'2026-11-28 22:45' | `'2026-11-28 17:30'`, `'2026-11-28 17:50'`, `'2026-11-28 18:10'` | Data/hora programada `YYYY-MM-DD HH:MM` (sem segundos, sem fuso). | Hora local do Reino Unido/Irlanda (inferência); na amostra coincide com UTC (ver 1.6). |
| `list.items[].races[].sortBagsCde` | string | dígitos em string (2) | 267/267; vazios 0 | `'99'`×267 | `'99'` | Código de ordenação (desconhecido). | Sempre `'99'`. |
| `list.items[].races[].showMeeting` | string | código de 1 caractere | 267/267; vazios 0 | `'N'`×267 | `'N'` | Desconhecido. | Sempre `'N'`. |
| `list.items[].races[].actBagsCde` | string | código de 1 caractere | 267/267; vazios 0 | `'B'`×119, `'N'`×99, `'S'`×49 | `'B'`, `'N'`, `'S'` | Serviço da corrida: `B`=BAGS, `S`=SIS, `N`=nenhum. | Uniforme dentro da reunião (25/25). Igual ao `bagsCode` do card (17/17 corridas comparadas). |
| `list.items[].races[].raceStatus` | string | código de 1 caractere | 267/267; vazios 0 | `'O'`×267 | `'O'` | Estado da corrida: `O` = aberta/não corrida. | Sempre `'O'` (letra O). Nos resultados aparecem `R` e `P`. No card o campo homônimo é o inteiro `0`. |
| `list.items[].races[].raceTitle` | string | texto livre | 267/267; vazios 0 | 90 distintos; comprimento 6..52 | `'Race 1'`, `'Race 2'`, `'Race 3'` | Título: `'Race N'` genérico ou nome do páreo. | 'Race N' em 185/267 (N = posição na reunião em 185/185); nomeado em 82/267. Texto livre: repete-se dentro da reunião (5/25 reuniões), tem espaços duplos (2) e erros de digitação. |
| `list.items[].races[].distance` | string | `NNNm` | 267/267; vazios 0 | 35 distintos; comprimento 4..4 | `'491m'`, `'277m'`, `'664m'` | Distância em metros com sufixo `m`. | Regex `^\d{3}m$` em 267/267. Nos resultados o mesmo dado vem SEM o `m`. |
| `list.items[].races[].raceGrade` | string | código alfanumérico curto | 267/267; vazios 0 | 33 distintos; comprimento 2..3 | `'A1'`, `'D4'`, `'D1'` | Código da grade. | Ver apêndice B. |
| `list.items[].races[].country` | string | código alfanumérico curto | 267/267; vazios 0 | `'GB'`×162, `'IRE'`×105 | `'GB'`, `'IRE'` | País da pista. | Uniforme dentro da reunião (25/25). É o campo confiável para GB × IRE. |
| `list.items[].races[].raceType` | string | código de 1 caractere | 267/267; vazios 0 | `'F'`×267 | `'F'` | Tipo: `F` = Flat (card: `typeDesc='Flat'`). | Sempre `'F'`; outros (ex.: obstáculos) não observados. |
| `list.items[].races[].raceStartedDatetime` | string | sempre vazio | 267/267; vazios 267 | `''`×267 | — | Horário de largada. | Sempre vazio antes da corrida. |
| `list.items[].races[].tvId` | string | sempre vazio | 267/267; vazios 267 | `''`×267 | — | Canal de TV. | Sempre vazio. |
| `list.items[].races[].tvName` | string | sempre vazio | 267/267; vazios 267 | `''`×267 | — | Nome do canal. | Sempre vazio. |
| `list.items[].races[].prizeSterling` | int | inteiro JSON | 267/267; vazios 0 | 48 distintos; faixa 50..10000 | `210`, `105`, `155` | Prêmio da corrida (inteiro). | Moeda não indicada (o nome sugere libras, mas vale também para pistas irlandesas). Inferência: prêmio do vencedor. |
| `list.items[].races[].bestBet` | string | sempre vazio | 267/267; vazios 267 | `''`×267 | — | Marca de melhor aposta. | Sempre vazio. |
| `list.items[].races[].dogTrap` | string | dígitos em string (1) ou `''` | 267/267; vazios 255 | `''`×255, `'4'`×4, `'1'`×4, `'2'`×3, `'6'`×1 | `'4'`, `'2'`, `'1'` | Trap do cão selecionado (palpite do Racing Post). | Preenchido em 12/267 corridas (todas da reunião de Hove). Confere com `selTrapNum` do card em 1/1. |
| `list.items[].races[].dogId` | string | dígitos em string (6) ou `''` | 267/267; vazios 255 | 13 distintos; faixa numérica '584300'..'602258' | `'600350'`, `'593283'`, `'594449'` | dogId do cão selecionado. | Idem; mesmo espaço de ids do card (1/1 conferido). |
| `list.items[].races[].dogName` | string | texto livre ou `''` | 267/267; vazios 255 | 13 distintos; comprimento 10..16 | `'Epic Poppy'`, `'Carrigoon Milo'`, `'Exotic Princess'` | Nome do cão selecionado. | Idem. |
| `list.items[].races[].selectionStrength` | string | dígitos em string (1) ou `''` | 267/267; vazios 255 | `''`×255, `'2'`×6, `'4'`×3, `'3'`×3 | `'2'`, `'4'`, `'3'` | Força da seleção (inferência: confiança/estrelas). | `'2'`×6, `'3'`×3, `'4'`×3 (só Hove). |
| `list.items[].races[].clipId` | string | sempre vazio | 267/267; vazios 267 | `''`×267 | — | Id de vídeo. | Sempre vazio. |
| `list.items[].races[].starsQty` | string | sempre vazio | 267/267; vazios 267 | `''`×267 | — | Estrelas. | Sempre vazio. |
| `list.items[].races[].gradeTitle` | string | texto livre | 267/267; vazios 0 | 31 distintos; comprimento 9..12 | `'Grade: (A1)'`, `'Grade: (D4)'`, `'Grade: (D1)'` | Rótulo de exibição da grade. | `'Open Race'` quando `raceGrade` começa com `OR` (54/54); senão `'Grade: (X)'` (213/213). |
| `list.items[].races[].distanceTitle` | string | `NNNm` | 267/267; vazios 0 | 35 distintos; comprimento 4..4 | `'491m'`, `'277m'`, `'664m'` | Rótulo de exibição da distância. | = `distance` em 267/267. |

### 1.6 Horário e fuso

- Formato `YYYY-MM-DD HH:MM` em 267/267 (`raceDate`) e 50/50 (`firstRace`/`lastRace`): sem segundos, sem indicação de fuso. Não é ISO-8601 (espaço no lugar do `T`).
- Evidência de fuso (cruzando com as respostas de card): `card-title.raceDatetime` (epoch em segundos) convertido para UTC é igual a `card-tabs.raceDate` em 35/35 respostas de card (31 GB + 4 IRE), e `card-tabs.raceDate` é igual ao `raceDate` da programação em 35/35. Logo, nesta amostra, `raceDate` = UTC.
- **Inferência**: o horário é a hora local do Reino Unido/Irlanda (Europe/London = Europe/Dublin). Em novembro isso coincide com UTC; no horário de verão britânico (fim de março a fim de outubro) será UTC+1. A amostra só cobre o inverno e não permite distinguir "UTC" de "hora local" — o normalizador deve preferir o epoch do card quando existir.
- "Hoje" do site é a data do Reino Unido, não a do usuário: às 00:05 UTC de 28/11 (21:05 de 27/11 em UTC−3) a programação padrão já era a de 28/11 (`header[0].day`) e a resposta de resultados informava `currentDate='Nov 28'`.
- Intervalo entre corridas consecutivas da mesma reunião (242 intervalos): 12 min×1, 13 min×1, 14 min×4, 15 min×45, 16 min×27, 17 min×35, 18 min×40, 19 min×16, 20 min×73.
- `raceStartedDatetime` está vazio em 267/267 antes da corrida; depois dela é apenas cópia de `raceDate` (223/223 na lista de resultados) — não existe horário real de largada nos dados.

### 1.7 Flags e categorias

Os cinco flags de categoria são mutuamente exclusivos (exatamente um com `'1'` em 25/25 reuniões) e andam junto com `tvShortName` e `actBagsCde`:

| Flag com `'1'` | `tvShortName` | `races[].actBagsCde` | `races[].country` | Reuniões | Corridas | Pistas |
|---|---|---|---|---|---|---|
| `isBAGS` | `'PGR'` | `B` | `GB` | 10 | 119 | Central Park, Dunstall Park, Hove, Monmore, Newcastle, Romford, Towcester, Yarmouth |
| `isIrish` | `''` | `N` | `IRE` | 9 | 89 | Cork, Dundalk, Galway, Lifford, Limerick, Mullingar, Shelbourne Park, Tralee, Waterford |
| `isSIS` | `'SIS'` | `S` | `GB` | 3 | 33 | Doncaster, Star Pelaw |
| `isSIS` | `'SIS'` | `S` | `IRE` | 2 | 16 | Thurles, Youghal |
| `isProvincial` | `''` | `N` | `GB` | 1 | 10 | Sheffield |

- Os flags do nível raiz (`list.isBAGS` etc.) são o OU lógico dos flags das reuniões (9/9 flags conferem): servem para saber quais filtros existem no dia.
- `isIrish` **não** significa "pista irlandesa": 2 das 11 reuniões irlandesas (Thurles, Youghal) estão em `isSIS`. Para país, use `races[].country`.
- A categoria é da **reunião**, não da pista: Sheffield é `isProvincial` em 28/11 mas aparece no grupo PGR (`actBagsCde='B'`) nos resultados de 27/11; Shelbourne Park e Mullingar estão no grupo SIS em 27/11 e são `isIrish` em 28/11 (apêndice A).
- Correspondência com os grupos da lista de resultados (**inferência** pelos nomes e por `actBagsCde`): `isBAGS` ↔ grupo `1` 'PGR'; `isSIS` ↔ `2` 'SIS'; `isNonBagsSis` ↔ `3` 'Main Non-BAGS Cards'; `isProvincial` ↔ `4` 'Provincial'; `isIrish` ↔ `5` 'Irish Results'.
- Siglas (**inferência**): BAGS = serviço de corridas diurnas para casas de apostas; PGR = Premier Greyhound Racing; SIS = Sports Information Services.
- Flags de TV (`isSkyTv`, `isGreyhoundTv`, `isTurfTv`, `isAtTheRacesTv`), `isNonBetting`, `tv_id`, `tv_name`: sempre vazios (25/25).

### 1.8 Pistas com DUAS reuniões no mesmo dia

3 das 22 pistas têm duas reuniões em 28/11:

| Pista (`track_id`) | 1ª reunião | 2ª reunião | `title` | Categoria |
|---|---|---|---|---|
| Doncaster (66) | 10:32–13:03, 10 corridas, ids 2237325–2237334 | 18:11–20:34, 9 corridas, ids 2237225–2237233 | Graded / Graded | SIS / SIS |
| Monmore (4) | 11:01–14:07, 12 corridas, ids 2237169–2237180 | 18:14–21:50, 12 corridas, ids 2237478–2237484, 2236542, 2237485–2237488 | Graded / Mixed | BAGS / BAGS |
| Romford (11) | 11:09–14:14, 12 corridas, ids 2237258–2237269 | 18:42–22:20, 12 corridas, ids 2237270–2237281 | Graded / Graded | BAGS / BAGS |

Como distinguir:

- São itens **separados** de `list.items[]` com o mesmo `track_id` e o mesmo `track`. Não existe id de reunião no JSON da programação.
- Diferem em `firstRace`/`lastRace` (as janelas não se sobrepõem em 3/3), nos `raceId` (conjuntos disjuntos) e a numeração `'Race N'` recomeça em 1 em cada reunião. `title`, flags e `tvShortName` podem ser idênticos (Doncaster, Romford), então não servem como chave.
- Chave recomendada: `track_id` + `firstRace` (única em 25/25 na programação e em 23/23 na lista de resultados). É o mesmo par que o site usa nas rotas (`track_id` + `r_time`).
- O card expõe um id de reunião (`card-header.courseId`, ex.: 2628510 para Monmore manhã; a lista `card-header.races.{courseId}.races[]` tem exatamente os 12 ids da reunião da manhã), mas esse id não aparece nem na programação nem nos resultados.
- A ordem dos ids não indica a sessão: em Doncaster a reunião da **noite** tem ids menores que a da manhã.

### 1.9 `next_race`

`list.next_race = {race_id: '2237325', r_date: '2026-11-28'}` aponta para a corrida de menor `raceDate` do dia (Doncaster 10:32). É a única observação (5 cópias idênticas), feita antes da primeira corrida; **inferência**: ao longo do dia aponta para a próxima corrida ainda não largada. Serve para destacar "próxima corrida", mas o painel offline deve recalcular a partir de `raceDate` e do relógio.

### 1.10 Seleção por corrida (`dogTrap`, `dogId`, `dogName`, `selectionStrength`)

Preenchidos em 12/267 corridas — as 12 da reunião de Hove ('Open Races'); vazios nas outras 24 reuniões. Na corrida 2236757 a programação traz trap 4 / `dogId` 600350 / 'Epic Poppy', e o card da mesma corrida tem esse cão no trap 4, com `card-tabs.selTrapNum='4'` e `card-title.postPick='4-5-1'`. Os outros 5 cards conferidos têm `selTrapNum` preenchido mas a programação não traz seleção. Não conte com esses campos; quando existirem, são o primeiro palpite do card.

### 1.11 Valores observados (programação)

- Grades (`raceGrade`): 33 códigos; ver apêndice B. `gradeTitle` é só o rótulo de exibição.
- Distâncias: 35 valores, de 245 m a 777 m; ver apêndice C.
- Prêmio: Programação: GB 90..1000 (mediana 155); IRE 50..10000 (mediana 260). Lista de resultados: GB 80..500 (mediana 135); IRE 75..2250 (mediana 310).
- Títulos nomeados (não `'Race N'`): Programação: GB 33/162, IRE 49/105. Lista de resultados: GB 14/138, IRE 33/85.
- `actBagsCde` por país: Programação: GB/B=119, GB/N=10, GB/S=33, IRE/N=89, IRE/S=16. Lista de resultados: GB/B=106, GB/S=32, IRE/N=60, IRE/S=25.
- Constantes sem valor analítico: `debug=true`, `sortBagsCde='99'`, `showMeeting='N'`, `raceType='F'`, `raceStatus='O'`, `allCardsFinal='1'`, `meeting_abandoned=0`.

---

## 2. Lista de resultados — `/results/blocks.sd?r_date=…&blocks=header,meetings`

### 2.1 Estrutura

```
{
  "meetings": {
    "tracks": {
      "1": { "title": "PGR",                 "races": [ reunião ×9 ] },
      "2": { "title": "SIS",                 "races": [ reunião ×6 ] },
      "5": { "title": "Irish Results",       "races": [ reunião ×8 ] },
      "3": { "title": "Main Non-BAGS Cards" },      ← grupo vazio: sem a chave "races"
      "4": { "title": "Provincial" }                ← idem
    },
    "resultMeetingsAvailable": 1
  },
  "header": { "dates": [ {db, date, day, active} ×7 ], "currentDate": "Nov 28", "selectedDate": "Nov 27" }
}

reunião = { "races": [ corrida ×1..14 (26 campos) ], "title", "title_test", "trackShortName", "track", "track_id",
            "firstRace", "lastRace", "meeting_abandoned", "racesCount", "racesIds": [...], "tv_id", "tv_name",
            "resultsCount", "resultsTotal" }
```

Atenção ao nome: `meetings.tracks.{g}.races[]` é a lista de **reuniões** do grupo; as corridas estão em `…races[].races[]`. Esta resposta não traz nenhum cão nem resultado — só o índice de reuniões/corridas e o estado de cada corrida.

Totais: 5 grupos (3 com reuniões), 23 reuniões (12 GB + 11 IRE), 20 pistas, 223 linhas de corrida (138 GB + 85 IRE) = 221 `raceId` distintos. `meetings.resultMeetingsAvailable` = `1` (inteiro).

### 2.2 `header` (igual nas 4 respostas de `/results`)

O objeto `header` desta resposta é idêntico ao `header` de c003/c051 e ao `meetingHeader` de c004.

| Caminho | Tipo | Formato | Presença; vazios | Cardinalidade / valores | Exemplos reais | Significado | Observações |
|---|---|---|---|---|---|---|---|
| `header.dates[].db` | string | `YYYY-MM-DD` | 7/7; vazios 0 | 7 distintos; faixa '2026-11-21'..'2026-11-27' | `'2026-11-27'`, `'2026-11-26'`, `'2026-11-25'` | Data no formato de banco `YYYY-MM-DD`. | 7 dias: a data selecionada e os 6 anteriores (27→21/11). |
| `header.dates[].date` | string | `Mon DD` (inglês, sem ano) | 7/7; vazios 0 | 7 distintos; comprimento 6..6 | `'Nov 27'`, `'Nov 26'`, `'Nov 25'` | Data de exibição `'Mon DD'` (inglês, sem ano). | — |
| `header.dates[].day` | string | texto livre | 7/7; vazios 0 | 7 distintos; comprimento 6..9 | `'Friday'`, `'Thursday'`, `'Wednesday'` | Dia da semana em inglês. | — |
| `header.dates[].active` | int | inteiro JSON | 7/7; vazios 0 | `1`×7 | `1` | Dia selecionável. | Sempre 1. |

| Caminho | Tipo | Formato | Presença; vazios | Cardinalidade / valores | Exemplos reais | Significado | Observações |
|---|---|---|---|---|---|---|---|
| `header.currentDate` | string | `Mon DD` (inglês, sem ano) | 1/1; vazios 0 | `'Nov 28'`×1 | `'Nov 28'` | Data corrente DO SERVIDOR (`'Mon DD'`). | 'Nov 28' em capturas gravadas 00:10 UTC de 28/11 (21:10 de 27/11 em UTC−3): é a data do Reino Unido, não a local. |
| `header.selectedDate` | string | `Mon DD` (inglês, sem ano) | 1/1; vazios 0 | `'Nov 27'`×1 | `'Nov 27'` | Data selecionada (`'Mon DD'`). | = `r_date` pedido (2026-11-27). |

### 2.3 `meetings.tracks.{g}` — grupo

| Caminho | Tipo | Formato | Presença; vazios | Cardinalidade / valores | Exemplos reais | Significado | Observações |
|---|---|---|---|---|---|---|---|
| `meetings.tracks.{g}.title` | string | texto livre | 5/5; vazios 0 | `'PGR'`×1, `'SIS'`×1, `'Irish Results'`×1, `'Main Non-BAGS Cards'`×1, `'Provincial'`×1 | `'PGR'`, `'SIS'`, `'Irish Results'` | Nome do grupo/categoria. | Chaves `{g}` na ordem do texto: '1' PGR, '2' SIS, '5' Irish Results, '3' Main Non-BAGS Cards, '4' Provincial. |
| `meetings.tracks.{g}.races` | array | lista | 3/5; vazios 0 | 3 valores; tamanho 6..9 | `[{"races": [{"actBagsCde": "B", "clipId"…`, `[{"races": [{"actBagsCde": "S", "clipId"…`, `[{"races": [{"actBagsCde": "N", "clipId"…` | Lista de REUNIÕES do grupo (apesar do nome). | AUSENTE nos grupos vazios (2/5: grupos 3 e 4). Tamanhos: 9, 6, 8. |

A ordem das chaves no texto é `1, 2, 5, 3, 4`. Em JavaScript, `Object.keys()` devolve chaves inteiras em ordem numérica crescente (`1, 2, 3, 4, 5`), ou seja, a ordem de exibição do site se perde ao fazer `JSON.parse`. Dentro de cada grupo, as reuniões vêm por `firstRace` decrescente nos grupos 1 e 2 (9/9 e 6/6), mas não no grupo 5 — não dependa da ordem.

### 2.4 `meetings.tracks.{g}.races[]` — reunião (15 campos)

| Caminho | Tipo | Formato | Presença; vazios | Cardinalidade / valores | Exemplos reais | Significado | Observações |
|---|---|---|---|---|---|---|---|
| `meetings.tracks.{g}.races[].races` | array | lista | 23/23; vazios 0 | 23 valores; tamanho 1..14 | `[{"actBagsCde": "B", "clipId": "-1", "co…`, `[{"actBagsCde": "B", "clipId": "-1", "co…`, `[{"actBagsCde": "B", "clipId": "-1", "co…` | Corridas da reunião (ordem de horário). | Ordenado por `raceDate` em 23/23. |
| `meetings.tracks.{g}.races[].title` | string | texto livre | 23/23; vazios 0 | `'Graded Races'`×18, `'Mixed Races'`×4, `'Open Races'`×1 | `'Open Races'`, `'Graded Races'`, `'Mixed Races'` | Tipo da reunião. | Mesma regra da programação (23/23). |
| `meetings.tracks.{g}.races[].title_test` | string | texto livre | 23/23; vazios 0 | 23 distintos; comprimento 2..32 | `'OR,OR3'`, `'A2,HP,A6,A3,IV,A4,A7,A5,D3,A1'`, `'D5,A2,D4,A6,A3,D3,HP,A7,A4,D2'` | Grades distintas da reunião, separadas por vírgula, na ordem de 1ª aparição. | Conferido em 23/23. |
| `meetings.tracks.{g}.races[].trackShortName` | null | sempre vazio | 23/23; vazios 23 | `null`×23 | — | Nome curto da pista. | Sempre `null` (na resposta da reunião é `''`). |
| `meetings.tracks.{g}.races[].track` | string | texto livre | 23/23; vazios 0 | 20 distintos; comprimento 4..15 | `'Romford'`, `'Sunderland'`, `'Sheffield'` | Nome da pista (Title Case). | 20 pistas em 23 reuniões (Galway, Harlow e Cork 2× cada). |
| `meetings.tracks.{g}.races[].track_id` | string | dígitos em string (1–2) | 23/23; vazios 0 | 20 distintos; faixa numérica '5'..'98' | `'11'`, `'61'`, `'34'` | Id da pista. | Mesmo espaço de ids da programação. |
| `meetings.tracks.{g}.races[].firstRace` | string | `YYYY-MM-DD HH:MM` | 23/23; vazios 0 | 22 distintos; faixa '2026-11-27 10:32'..'2026-11-27 21:50' | `'2026-11-27 18:33'`, `'2026-11-27 18:23'`, `'2026-11-27 18:18'` | Horário da 1ª corrida. | = min(raceDate) em 23/23. `(track_id, firstRace)` é único em 23/23 e seu `HH:MM` é o `r_time` da rota da reunião. |
| `meetings.tracks.{g}.races[].lastRace` | string | `YYYY-MM-DD HH:MM` | 23/23; vazios 0 | 23 distintos; faixa '2026-11-27 13:12'..'2026-11-27 22:16' | `'2026-11-27 22:13'`, `'2026-11-27 22:03'`, `'2026-11-27 21:58'` | Horário da última corrida. | = max(raceDate) em 23/23. |
| `meetings.tracks.{g}.races[].meeting_abandoned` | int | inteiro JSON | 23/23; vazios 0 | `0`×23 | `0` | Reunião abandonada. | Sempre 0. |
| `meetings.tracks.{g}.races[].racesCount` | int | inteiro JSON | 23/23; vazios 0 | 8 distintos; faixa 1..14 | `12`, `10`, `7` | Número de corridas. | = `len(races)` = `len(racesIds)` em 23/23. |
| `meetings.tracks.{g}.races[].racesIds` | array | lista | 23/23; vazios 0 | 23 valores; tamanho 1..14 | `["2236781", "2236782", "2236783", "22367…`, `["2236999", "2237000", "2237001", "22370…`, `["2237182", "2237183", "2237184", "22371…` | raceIds na ordem das corridas. | = `[r.raceId for r in races]` em 23/23. Use esta lista para ordenar. |
| `meetings.tracks.{g}.races[].tv_id` | string | sempre vazio | 23/23; vazios 23 | `''`×23 | — | Canal de TV. | Sempre vazio. |
| `meetings.tracks.{g}.races[].tv_name` | string | sempre vazio | 23/23; vazios 23 | `''`×23 | — | Nome do canal. | Sempre vazio. |
| `meetings.tracks.{g}.races[].resultsCount` | int | inteiro JSON | 23/23; vazios 0 | 8 distintos; faixa 0..14 | `12`, `10`, `7` | Corridas com resultado. | = nº de corridas com `raceStatus` em {R,P} (23/23). 0 na reunião 'fantasma' de Cork. |
| `meetings.tracks.{g}.races[].resultsTotal` | int | inteiro JSON | 23/23; vazios 0 | 8 distintos; faixa 0..14 | `12`, `10`, `7` | Idem. | = `resultsCount` em 23/23. |

### 2.5 `meetings.tracks.{g}.races[].races[]` — corrida (26 campos)

| Caminho | Tipo | Formato | Presença; vazios | Cardinalidade / valores | Exemplos reais | Significado | Observações |
|---|---|---|---|---|---|---|---|
| `meetings.tracks.{g}.races[].races[].actBagsCde` | string | código de 1 caractere | 223/223; vazios 0 | `'B'`×106, `'N'`×60, `'S'`×57 | `'B'`, `'S'`, `'N'` | Serviço: `B`/`S`/`N`. | Grupo 1 (PGR) = `B` 106/106; grupo 2 (SIS) = `S` 57/57; grupo 5 (Irish Results) = `N` 60/60. |
| `meetings.tracks.{g}.races[].races[].clipId` | string | inteiro com sinal, em string ou `''` | 223/223; vazios 85 | `'-1'`×138, `''`×85 | `'-1'` | Id do clipe de vídeo. | `'-1'` em GB (138/138), `''` em IRE (85/85). O id real só vem na resposta da reunião. |
| `meetings.tracks.{g}.races[].races[].comments` | string | sempre vazio | 223/223; vazios 223 | `''`×223 | — | Comentário da corrida. | Sempre vazio. |
| `meetings.tracks.{g}.races[].races[].country` | string | código alfanumérico curto | 223/223; vazios 0 | `'GB'`×138, `'IRE'`×85 | `'GB'`, `'IRE'` | País. | 138 GB + 85 IRE. |
| `meetings.tracks.{g}.races[].races[].distance` | string | dígitos em string (3) | 223/223; vazios 0 | 33 distintos; faixa numérica '238'..'750' | `'400'`, `'575'`, `'750'` | Distância em metros SEM sufixo. | Regex `^\d{3}$` em 223/223 (na programação: `'480m'`). |
| `meetings.tracks.{g}.races[].races[].endSec` | string | sempre vazio | 223/223; vazios 223 | `''`×223 | — | Fim do trecho de vídeo. | Sempre vazio aqui. |
| `meetings.tracks.{g}.races[].races[].goTypeNum` | string | sempre vazio | 223/223; vazios 223 | `''`×223 | — | Going. | Sempre vazio aqui (preenchido na resposta da reunião). |
| `meetings.tracks.{g}.races[].races[].gradeDescription` | string | código alfanumérico curto | 223/223; vazios 0 | 29 distintos; comprimento 2..3 | `'OR'`, `'OR3'`, `'A2'` | Grade. | = `raceGrade` em 223/223. |
| `meetings.tracks.{g}.races[].races[].rTime` | string | `YYYY-MM-DD HH:MM` | 223/223; vazios 0 | 191 distintos; faixa '2026-11-27 10:32'..'2026-11-27 22:16' | `'2026-11-27 18:33'`, `'2026-11-27 18:53'`, `'2026-11-27 19:13'` | Data/hora da corrida. | = `raceDate` em 223/223. |
| `meetings.tracks.{g}.races[].races[].raceDate` | string | `YYYY-MM-DD HH:MM` | 223/223; vazios 0 | 191 distintos; faixa '2026-11-27 10:32'..'2026-11-27 22:16' | `'2026-11-27 18:33'`, `'2026-11-27 18:53'`, `'2026-11-27 19:13'` | Data/hora `YYYY-MM-DD HH:MM`. | Mesmo formato da programação. |
| `meetings.tracks.{g}.races[].races[].raceGrade` | string | código alfanumérico curto | 223/223; vazios 0 | 29 distintos; comprimento 2..3 | `'OR'`, `'OR3'`, `'A2'` | Código da grade. | Ver apêndice B. |
| `meetings.tracks.{g}.races[].races[].raceId` | string | dígitos em string (7) | 223/223; vazios 0 | 221 distintos; faixa numérica '2236341'..'2237375' | `'2236781'`, `'2236782'`, `'2236783'` | Id da corrida. | 223 linhas, 221 distintos: `2236491` e `2236492` (Cork) aparecem em 2 reuniões. |
| `meetings.tracks.{g}.races[].races[].racePrize` | int | inteiro JSON | 223/223; vazios 0 | 46 distintos; faixa 75..2250 | `300`, `500`, `170` | Prêmio (inteiro). | Mesmo dado de `prizeSterling`; na resposta da reunião vira string decimal. |
| `meetings.tracks.{g}.races[].races[].raceStartedDatetime` | string | `YYYY-MM-DD HH:MM` | 223/223; vazios 0 | 191 distintos; faixa '2026-11-27 10:32'..'2026-11-27 22:16' | `'2026-11-27 18:33'`, `'2026-11-27 18:53'`, `'2026-11-27 19:13'` | Horário de largada. | = `raceDate` em 223/223 (cópia do programado, não horário real). |
| `meetings.tracks.{g}.races[].races[].raceStatus` | string | código de 1 caractere | 223/223; vazios 0 | `'R'`×118, `'P'`×103, `'O'`×2 | `'R'`, `'P'`, `'O'` | Estado: `R`, `P` ou `O`. | `R` ⇔ BAGS ou grade `OR*` (118/118); `P` ⇔ corrida graduada não-BAGS (103/103); `O` = sem resultado (2). Ver 2.6. |
| `meetings.tracks.{g}.races[].races[].raceTitle` | string | texto livre | 223/223; vazios 0 | 55 distintos; comprimento 6..54 | `'Romford Rewind Stakes'`, `'Neon Hounds Stakes'`, `'Romford Friday Night 500 Maiden - Heat 1'` | Título. | Para corridas `P` nomeadas, a resposta da reunião troca o título por 'Race N' (4/4). |
| `meetings.tracks.{g}.races[].races[].raceType` | string | código de 1 caractere | 223/223; vazios 0 | `'F'`×223 | `'F'` | Tipo. | Sempre `'F'`. |
| `meetings.tracks.{g}.races[].races[].startSec` | string | sempre vazio | 223/223; vazios 223 | `''`×223 | — | Início do trecho de vídeo. | Sempre vazio aqui. |
| `meetings.tracks.{g}.races[].races[].status` | string | código de 1 caractere | 223/223; vazios 0 | `'R'`×118, `'P'`×103, `'O'`×2 | `'R'`, `'P'`, `'O'` | Estado. | = `raceStatus` em 223/223. |
| `meetings.tracks.{g}.races[].races[].time` | string | `YYYY-MM-DD HH:MM` | 223/223; vazios 0 | 191 distintos; faixa '2026-11-27 10:32'..'2026-11-27 22:16' | `'2026-11-27 18:33'`, `'2026-11-27 18:53'`, `'2026-11-27 19:13'` | Data/hora. | = `raceDate` em 223/223. |
| `meetings.tracks.{g}.races[].races[].trackId` | string | dígitos em string (1–2) | 223/223; vazios 0 | 20 distintos; faixa numérica '5'..'98' | `'11'`, `'61'`, `'34'` | Id da pista. | = `track_id` da reunião (223/223). |
| `meetings.tracks.{g}.races[].races[].trackName` | string | texto em MAIÚSCULAS | 223/223; vazios 0 | 20 distintos; comprimento 4..15 | `'ROMFORD'`, `'SUNDERLAND'`, `'SHEFFIELD'` | Pista em MAIÚSCULAS. | = `upper(track)` (223/223). |
| `meetings.tracks.{g}.races[].races[].trackShortName` | string | sempre vazio | 223/223; vazios 223 | `''`×223 | — | Nome curto. | Sempre vazio. |
| `meetings.tracks.{g}.races[].races[].tvId` | string | sempre vazio | 223/223; vazios 223 | `''`×223 | — | TV. | Sempre vazio. |
| `meetings.tracks.{g}.races[].races[].tvName` | string | sempre vazio | 223/223; vazios 223 | `''`×223 | — | TV. | Sempre vazio. |
| `meetings.tracks.{g}.races[].races[].videoid` | string | inteiro com sinal, em string ou `''` | 223/223; vazios 85 | `'-1'`×138, `''`×85 | `'-1'` | Id de vídeo. | = `clipId` em 223/223. |

### 2.6 Estados `R`, `P`, `O`

| Grupo | País | actBagsCde | Grade | `R` | `P` | `O` |
|---|---|---|---|---|---|---|
| 1 PGR | GB | B | OR* | 12 | 0 | 0 |
| 1 PGR | GB | B | graduada | 94 | 0 | 0 |
| 2 SIS | GB | S | graduada | 0 | 32 | 0 |
| 2 SIS | IRE | S | OR* | 6 | 0 | 0 |
| 2 SIS | IRE | S | graduada | 0 | 19 | 0 |
| 5 Irish Results | IRE | N | OR* | 6 | 0 | 0 |
| 5 Irish Results | IRE | N | graduada | 0 | 52 | 2 |
| **Total** | | | | **118** | **103** | **2** |

- Regra observada em 221/221 corridas com resultado: `R` ⇔ corrida BAGS (`actBagsCde='B'`) **ou** grade começando por `OR`; `P` ⇔ corrida graduada fora do BAGS (SIS ou sem serviço). Não é efeito de horário: reuniões SIS da manhã (Harlow 10:32) ainda estavam em `P` às 00:10 UTC do dia seguinte, enquanto a reunião BAGS que terminou às 22:13 já estava em `R`.
- `O` é o mesmo código das corridas ainda não corridas da programação (267/267 lá): corrida sem resultado.
- **Inferência**: `R` = resultado completo do Racing Post; `P` = resultado parcial/provisório vindo de outro feed. Diferenças mensuráveis na amostra: (a) nas corridas `P` a resposta da reunião troca o título nomeado por `'Race N'` (4/4); (b) nenhuma outra diferença nas linhas top-3 (SP, distâncias e tempo do vencedor presentes nas 12 linhas `P` de c051). Não há nenhuma corrida `P` em versão completa na amostra, então não se sabe se comentário, tempo calculado e pedigree existem para elas.
- `raceStatus` = `status` em 223/223; `resultsCount` = número de corridas em `R` ou `P` em 23/23 reuniões.

### 2.7 Mesma pista em mais de uma "reunião"

| Pista | Reuniões na lista | O que é |
|---|---|---|
| Harlow (69) | SIS 10:32–14:11 (14 corridas) e SIS 18:11–21:09 (11 corridas) | Duas sessões reais (manhã e noite), como na programação |
| Galway (49) | SIS 19:51–21:31 (7 corridas, 'Race 1'…'Race 7') e Irish Results 21:50 (1 corrida, de novo 'Race 1', `actBagsCde='N'`) | A mesma noite dividida em duas reuniões por serviço (SIS × não-SIS) |
| Cork (42) | Irish Results 19:42–22:05 (10 corridas, todas `P`) e Irish Results 19:57–20:13 (2 corridas, `O`, `resultsCount=0`) | Reunião "fantasma": as 2 corridas (2236491, 2236492) são as mesmas que já estão, com resultado, na reunião de 10 corridas |

Consequências: 223 linhas ≠ 221 corridas; a mesma corrida pode aparecer com estados diferentes (`O` e `P`); `(track_id, firstRace)` continua único (23/23) e é a chave correta de reunião.

---

## 3. Resultado da reunião — `/results/blocks.sd?track_id=…&r_date=…&r_time=…`

Vale para as duas variantes de `blocks` (`header,list` e `meetingHeader,results-meeting-pager,list`); as diferenças estão na seção 4.

### 3.1 Estrutura

```
{
  "list": {
    "forecasts": { "{raceId}": [ { raceId, forecast1st, forecast2nd, forecastMoney } ] },
    "tricasts":  { "{raceId}": [ { raceId, tricast1st, tricast2nd, tricast3rd, tricastMoney } ] },
    "deadHeats": [],
    "sp":        { "TOTAL_SP": 0, "TRACK_ID": "70", "R_DATE": "2026-11-27" },
    "track": {
      "track_id", "track", "meeting_abandoned", "tv_id", "tv_name",
      "races":   [ corrida ×N (33 campos) ],
      "title": 0, "trackShortName": "", "firstRace", "lastRace", "racesCount", "racesIds": [...], "resultsCount",
      "results": { "{raceId}": [ linha de cão (31 campos; +isVacant no não corredor) ] }
    }
  },
  "header" (ou "meetingHeader"): { dates[7], currentDate, selectedDate }
}
```

`list.track.races[]`, `list.track.racesIds[]` e as chaves de `list.track.results` cobrem **todas** as corridas da reunião (12/12 e 10/10) e estão na mesma ordem no texto (3/3 respostas).

### 3.2 `list.track` (14 campos; N = 2 respostas distintas: c003 e c051)

| Caminho | Tipo | Formato | Presença; vazios | Cardinalidade / valores | Exemplos reais | Significado | Observações |
|---|---|---|---|---|---|---|---|
| `list.track.track_id` | string | dígitos em string (2) | 2/2; vazios 0 | `'70'`×1, `'21'`×1 | `'70'`, `'21'` | Id da pista. | = parâmetro `track_id`. |
| `list.track.track` | string | texto livre | 2/2; vazios 0 | `'Central Park'`×1, `'Shelbourne Park'`×1 | `'Central Park'`, `'Shelbourne Park'` | Nome da pista. | — |
| `list.track.meeting_abandoned` | int | inteiro JSON | 2/2; vazios 0 | `0`×2 | `0` | Reunião abandonada. | Sempre 0. |
| `list.track.tv_id` | string | sempre vazio | 2/2; vazios 2 | `''`×2 | — | TV. | Vazio. |
| `list.track.tv_name` | string | sempre vazio | 2/2; vazios 2 | `''`×2 | — | TV. | Vazio. |
| `list.track.races` | array | lista | 2/2; vazios 0 | 2 valores; tamanho 10..12 | `[{"raceId": "2236881", "rTime": "2026-11…`, `[{"raceId": "2236341", "rTime": "2026-11…` | Corridas da reunião (todas), em ordem de horário. | 12 (c003) e 10 (c051); ver 3.3. |
| `list.track.title` | int | inteiro JSON | 2/2; vazios 0 | `0`×2 | `0` | Tipo da reunião. | Aqui vem o INTEIRO `0` (na lista vem 'Graded Races' etc.). |
| `list.track.trackShortName` | string | sempre vazio | 2/2; vazios 2 | `''`×2 | — | Nome curto. | `''` (na lista vem `null`). |
| `list.track.firstRace` | string | `YYYY-MM-DD HH:MM` | 2/2; vazios 0 | `'2026-11-27 11:09'`×1, `'2026-11-27 19:34'`×1 | `'2026-11-27 11:09'`, `'2026-11-27 19:34'` | Horário da 1ª corrida. | `HH:MM` = parâmetro `r_time` (2/2). |
| `list.track.lastRace` | string | `YYYY-MM-DD HH:MM` | 2/2; vazios 0 | `'2026-11-27 14:14'`×1, `'2026-11-27 21:54'`×1 | `'2026-11-27 14:14'`, `'2026-11-27 21:54'` | Horário da última corrida. | — |
| `list.track.racesCount` | int | inteiro JSON | 2/2; vazios 0 | `12`×1, `10`×1 | `12`, `10` | Número de corridas. | = `len(races)`. |
| `list.track.racesIds` | array | lista | 2/2; vazios 0 | 2 valores; tamanho 10..12 | `["2236881", "2236882", "2236883", "22368…`, `["2236341", "2236342", "2236496", "22364…` | raceIds em ordem de corrida. | Igual ao `racesIds` da lista de resultados (2/2). Use para ordenar. |
| `list.track.resultsCount` | int | inteiro JSON | 2/2; vazios 0 | `12`×1, `10`×1 | `12`, `10` | Corridas com resultado. | = `racesCount` (2/2). |
| `list.track.results` | object | objeto | 2/2; vazios 0 | 2 valores; tamanho 10..12 | `{"2236881": [{"raceId": "2236881", "posi…`, `{"2236341": [{"raceId": "2236341", "posi…` | Objeto `{raceId: [linhas de cão]}`. | Uma chave por corrida (12 e 10). Só top-3 (+ não corredores) por corrida, exceto a corrida pedida em `race_id` (ver 3.4/3.7). |

### 3.3 `list.track.races[]` — corrida (33 campos)

c004 repete as 12 corridas de c003 com 1 única diferença em 396 campos: `raceReplayFileName` da corrida pedida.

| Caminho | Tipo | Formato | GB — c003 Central Park (N=12) | IRE — c051 Shelbourne Park (N=10) | Significado | Observações |
|---|---|---|---|---|---|---|
| `list.track.races[].raceId` | string | dígitos em string (7) | 12/12; vazios 0 — 12 distintos; faixa numérica '2236881'..'2236892'; ex.: `'2236881'`, `'2236882'`, `'2236883'` | 10/10; vazios 0 — 10 distintos; faixa numérica '2236341'..'2237065'; ex.: `'2236341'`, `'2236342'`, `'2236496'` | Id da corrida. | String de 7 dígitos. |
| `list.track.races[].rTime` | string | `YYYY-MM-DD HH:MM` | 12/12; vazios 0 — 12 distintos; faixa '2026-11-27 11:09'..'2026-11-27 14:14'; ex.: `'2026-11-27 11:09'`, `'2026-11-27 11:27'`, `'2026-11-27 11:43'` | 10/10; vazios 0 — 10 distintos; faixa '2026-11-27 19:34'..'2026-11-27 21:54'; ex.: `'2026-11-27 19:34'`, `'2026-11-27 19:48'`, `'2026-11-27 20:03'` | Data/hora. | = `raceDate` (22/22). |
| `list.track.races[].raceDate` | string | `YYYY-MM-DD HH:MM` | 12/12; vazios 0 — 12 distintos; faixa '2026-11-27 11:09'..'2026-11-27 14:14'; ex.: `'2026-11-27 11:09'`, `'2026-11-27 11:27'`, `'2026-11-27 11:43'` | 10/10; vazios 0 — 10 distintos; faixa '2026-11-27 19:34'..'2026-11-27 21:54'; ex.: `'2026-11-27 19:34'`, `'2026-11-27 19:48'`, `'2026-11-27 20:03'` | Data/hora programada `YYYY-MM-DD HH:MM`. | — |
| `list.track.races[].goTypeNum` | string | inteiro com sinal, em string | 12/12; vazios 0 — `'-10'`×7, `'-20'`×5 | 10/10; vazios 0 — `'0'`×10 | Going allowance em centésimos de segundo (inferência). | GB: `'-10'` nas 7 corridas de 277 m e `'-20'` nas 5 de 491 m; IRE: `'0'` 10/10. Vazio na lista de resultados. |
| `list.track.races[].distance` | string | dígitos em string (3) | 12/12; vazios 0 — `'277'`×7, `'491'`×5 | 10/10; vazios 0 — `'480'`×7, `'503'`×1, `'686'`×1, `'549'`×1 | Distância em metros, sem sufixo. | — |
| `list.track.races[].raceTitle` | string | texto livre | 12/12; vazios 0 — 12 distintos; comprimento 6..7; ex.: `'Race 1'`, `'Race 2'`, `'Race 3'` | 10/10; vazios 0 — 10 distintos; comprimento 6..41; ex.: `'Race 1'`, `'Race 2'`, `'Race 3'` | Título. | Nas corridas `P` vem 'Race N' mesmo quando a lista de resultados traz o nome (4/4 em c051). |
| `list.track.races[].raceType` | string | código de 1 caractere | 12/12; vazios 0 — `'F'`×12 | 10/10; vazios 0 — `'F'`×10 | Tipo. | `'F'`. |
| `list.track.races[].raceStatus` | string | código de 1 caractere | 12/12; vazios 0 — `'R'`×12 | 10/10; vazios 0 — `'R'`×6, `'P'`×4 | Estado `R`/`P`. | Igual ao da lista de resultados (22/22). |
| `list.track.races[].actBagsCde` | string | código de 1 caractere | 12/12; vazios 0 — `'B'`×12 | 10/10; vazios 0 — `'S'`×10 | Serviço. | — |
| `list.track.races[].trackName` | string | texto em MAIÚSCULAS | 12/12; vazios 0 — `'CENTRAL PARK'`×12 | 10/10; vazios 0 — `'SHELBOURNE PARK'`×10 | Pista em MAIÚSCULAS. | — |
| `list.track.races[].trackShortName` | string | sempre vazio | 12/12; vazios 12 — `''`×12 | 10/10; vazios 10 — `''`×10 | Nome curto. | Vazio. |
| `list.track.races[].trackId` | string | dígitos em string (2) | 12/12; vazios 0 — `'70'`×12 | 10/10; vazios 0 — `'21'`×10 | Id da pista. | — |
| `list.track.races[].country` | string | código alfanumérico curto | 12/12; vazios 0 — `'GB'`×12 | 10/10; vazios 0 — `'IRE'`×10 | País. | — |
| `list.track.races[].racePrize` | string | decimal com 2 casas, em string | 12/12; vazios 0 — 8 distintos; faixa numérica '105.00'..'210.00'; ex.: `'105.00'`, `'210.00'`, `'150.00'` | 10/10; vazios 0 — `'2000.00'`×4, `'2250.00'`×3, `'1000.00'`×2, `'1500.00'`×1 | Prêmio como STRING decimal. | `'105.00'` aqui × inteiro `105` na lista (22/22 divergem só no tipo). |
| `list.track.races[].gradeDescription` | string | código alfanumérico curto | 12/12; vazios 0 — 10 distintos; comprimento 2..2; ex.: `'D4'`, `'A1'`, `'A4'` | 10/10; vazios 0 — `'OR'`×6, `'A3'`×2, `'A2'`×1, `'A1'`×1 | Grade. | = `raceGrade`. |
| `list.track.races[].raceGrade` | string | código alfanumérico curto | 12/12; vazios 0 — 10 distintos; comprimento 2..2; ex.: `'D4'`, `'A1'`, `'A4'` | 10/10; vazios 0 — `'OR'`×6, `'A3'`×2, `'A2'`×1, `'A1'`×1 | Grade. | — |
| `list.track.races[].time` | string | `YYYY-MM-DD HH:MM` | 12/12; vazios 0 — 12 distintos; faixa '2026-11-27 11:09'..'2026-11-27 14:14'; ex.: `'2026-11-27 11:09'`, `'2026-11-27 11:27'`, `'2026-11-27 11:43'` | 10/10; vazios 0 — 10 distintos; faixa '2026-11-27 19:34'..'2026-11-27 21:54'; ex.: `'2026-11-27 19:34'`, `'2026-11-27 19:48'`, `'2026-11-27 20:03'` | Data/hora. | = `raceDate`. |
| `list.track.races[].raceStartedDatetime` | string | `YYYY-MM-DD HH:MM` | 12/12; vazios 0 — 12 distintos; faixa '2026-11-27 11:09'..'2026-11-27 14:14'; ex.: `'2026-11-27 11:09'`, `'2026-11-27 11:27'`, `'2026-11-27 11:43'` | 10/10; vazios 0 — 10 distintos; faixa '2026-11-27 19:34'..'2026-11-27 21:54'; ex.: `'2026-11-27 19:34'`, `'2026-11-27 19:48'`, `'2026-11-27 20:03'` | Largada. | = `raceDate` (cópia do programado). |
| `list.track.races[].comments` | string | sempre vazio | 12/12; vazios 12 — `''`×12 | 10/10; vazios 10 — `''`×10 | Comentário da corrida. | Vazio 22/22. |
| `list.track.races[].tvId` | string | sempre vazio | 12/12; vazios 12 — `''`×12 | 10/10; vazios 10 — `''`×10 | TV. | Vazio. |
| `list.track.races[].tvName` | string | sempre vazio | 12/12; vazios 12 — `''`×12 | 10/10; vazios 10 — `''`×10 | TV. | Vazio. |
| `list.track.races[].status` | string | código de 1 caractere | 12/12; vazios 0 — `'R'`×12 | 10/10; vazios 0 — `'R'`×6, `'P'`×4 | Estado. | = `raceStatus`. |
| `list.track.races[].videoid` | string | dígitos em string (7) ou `''` | 12/12; vazios 0 — 12 distintos; faixa numérica '1601677'..'1601688'; ex.: `'1601677'`, `'1601678'`, `'1601679'` | 10/10; vazios 10 — `''`×10 | Id do vídeo/replay. | GB: id de 7 dígitos; IRE: `''`. (Na lista: `'-1'` / `''`.) |
| `list.track.races[].tVProvider` | string | texto livre ou `''` | 12/12; vazios 0 — `'Perform'`×12 | 10/10; vazios 10 — `''`×10 | Provedor de vídeo. | GB `'Perform'`; IRE `''`. |
| `list.track.races[].isActiveVideo` | bool | booleano JSON | 12/12; vazios 0 — `true`×12 | 10/10; vazios 0 — `false`×10 | Há replay. | GB `true`; IRE `false`. |
| `list.track.races[].raceReplayVideoUrl` | string | texto livre ou `''` | 12/12; vazios 0 — `'ATR Replay'`×12 | 10/10; vazios 10 — `''`×10 | Rótulo do replay. | GB `'ATR Replay'`; IRE `''`. |
| `list.track.races[].raceReplayFileName` | string | dígitos em string (7) ou `''` | 12/12; vazios 0 — 12 distintos; faixa numérica '1601677'..'1601688'; ex.: `'1601677'`, `'1601678'`, `'1601679'` | 10/10; vazios 10 — `''`×10 | Arquivo do replay. | GB: = `videoid`; na página de corrida (c004) a corrida pedida traz uma URL tokenizada (URL-encoded) — não persistir. IRE: vazio. |
| `list.track.races[].raceReplayATR` | bool / string | booleano JSON ou `''` | 12/12; vazios 0 — `true`×12 | 10/10; vazios 10 — `''`×10 | Replay ATR. | TIPO MISTO: `true` (bool) em GB, `''` (string) em IRE. |
| `list.track.races[].clipId` | string | dígitos em string (7) ou `''` | 12/12; vazios 0 — 12 distintos; faixa numérica '1601677'..'1601688'; ex.: `'1601677'`, `'1601678'`, `'1601679'` | 10/10; vazios 10 — `''`×10 | Id do clipe. | = `videoid`. |
| `list.track.races[].startSec` | string | `'0'`/`'1'` ou `''` | 12/12; vazios 0 — `'0'`×12 | 10/10; vazios 10 — `''`×10 | Início do clipe. | GB `'0'`; IRE `''`. |
| `list.track.races[].endSec` | string | `'1'` ou `''` | 12/12; vazios 0 — `'1'`×12 | 10/10; vazios 10 — `''`×10 | Fim do clipe. | GB `'1'`; IRE `''`. |
| `list.track.races[].debug` | bool | booleano JSON | 12/12; vazios 0 — `true`×12 | 10/10; vazios 0 — `true`×10 | Flag interna. | Sempre `true`. |
| `list.track.races[].platform` | string | texto livre | 12/12; vazios 0 — `'unknown'`×12 | 10/10; vazios 0 — `'unknown'`×10 | Plataforma detectada. | Sempre `'unknown'`. |

### 3.4 `list.track.results.{raceId}[]` — linha de cão (31 campos + `isVacant`)

Existem duas "densidades" de linha com as **mesmas chaves**:

- **LITE**: as 3 primeiras colocações (e os não corredores) de cada corrida. 9 campos vêm vazios: `dogSex`, `dogDateOfBirth`, `dogSire`, `dogDam`, `comment`, `withdrawreason`, `calcRTimeS`, `dogColor`, `trainer`.
- **COMPLETA**: todos os cães da corrida pedida em `race_id` (só na página da corrida), com esses 9 campos preenchidos.

Base: 73 linhas = 67 lite (c003: 36; c051: 31) + 6 completas (c004, corrida 2236881); 70 `dogId` distintos (3 cães aparecem nas duas densidades). As linhas vêm em ordem de chegada, com o não corredor por último.

| Caminho | Tipo | Formato | LITE — top-3 (N=67: c003 36 + c051 31) | COMPLETA — corrida 2236881 de c004 (N=6) | Significado | Observações |
|---|---|---|---|---|---|---|
| `list.track.results.{raceId}[].raceId` | string | dígitos em string (7) | 67/67; vazios 0 — 22 distintos; faixa numérica '2236341'..'2237065'; ex.: `'2236881'`, `'2236882'`, `'2236883'` | 6/6; vazios 0 — `'2236881'`×6 | Id da corrida. | = chave do objeto `results` (73/73). |
| `list.track.results.{raceId}[].position` | string | código de 1 caractere | 67/67; vazios 0 — `'1'`×22, `'2'`×22, `'3'`×22, `'N'`×1 | 6/6; vazios 0 — `'1'`×1, `'2'`×1, `'3'`×1, `'4'`×1, `'5'`×1, `'6'`×1 | Colocação final: `'1'`..`'6'`; `'N'` = não corredor. | String. LITE só traz 1–3 (e `N`). Outros códigos (queda, desclassificação, empate) não observados. |
| `list.track.results.{raceId}[].trap` | string | dígitos em string (1) | 67/67; vazios 0 — `'6'`×14, `'2'`×14, `'4'`×13, `'3'`×11, `'1'`×10, `'5'`×5 | 6/6; vazios 0 — `'6'`×1, `'1'`×1, `'4'`×1, `'5'`×1, `'2'`×1, `'3'`×1 | Número do trap (caixa) `'1'`..`'6'`. | String. Mantido também para o não corredor. |
| `list.track.results.{raceId}[].resultHandicap` | string | sempre vazio | 67/67; vazios 67 — `''`×67 | 6/6; vazios 6 — `''`×6 | Handicap em metros (inferência). | Vazio 73/73. |
| `list.track.results.{raceId}[].name` | string | texto livre | 67/67; vazios 0 — 67 distintos; comprimento 7..16; ex.: `'Queen Athena'`, `'Scilly Paris'`, `'Snodland Sniper'` | 6/6; vazios 0 — `'Queen Athena'`×1, `'Scilly Paris'`×1, `'Snodland Sniper'`×1, `'Barnora Alexa'`×1, `'Swift Picky'`×1, `'Ebony Trend'`×1 | Nome do cão (Title Case). | No card o mesmo cão vem em `dogName`. |
| `list.track.results.{raceId}[].dogSex` | string | código de 1 caractere ou `''` | 67/67; vazios 67 — `''`×67 | 6/6; vazios 0 — `'B'`×6 | Sexo: `B` = fêmea (bitch); `D` = macho (inferência pelo card). | Só na versão completa. |
| `list.track.results.{raceId}[].dogDateOfBirth` | string | `YYYY-MM-DD HH:MM` ou `''` | 67/67; vazios 67 — `''`×67 | 6/6; vazios 0 — `'2025-06-22 06:00'`×1, `'2025-05-15 05:00'`×1, `'2022-11-11 11:00'`×1, `'2021-09-04 09:00'`×1, `'2024-09-02 09:00'`×1, `'2021-10-09 10:00'`×1 | Nascimento `YYYY-MM-DD HH:00`. | A parte da HORA é lixo: `HH` = número do mês em 6/6. Usar só a data. Só na versão completa. |
| `list.track.results.{raceId}[].dogSire` | string | texto em MAIÚSCULAS ou `''` | 67/67; vazios 67 — `''`×67 | 6/6; vazios 0 — `'DROOPYS FLYTLINE'`×1, `'DROOPYS GOT IT'`×1, `'BURGESS BUCKS'`×1, `'DOROTAS WILDCAT'`×1, `'SERENE ACE'`×1, `'CONFIDENT RANKIN'`×1 | Pai (MAIÚSCULAS). | Só na versão completa. No card vem em Title Case (`sire`). |
| `list.track.results.{raceId}[].dogDam` | string | texto em MAIÚSCULAS ou `''` | 67/67; vazios 67 — `''`×67 | 6/6; vazios 0 — `'QUEEN JONI'`×1, `'MILLBANK JADE'`×1, `'YAHOO ZARA'`×1, `'EMERALD BREEZE'`×1, `'SWIFT JEZEBEL'`×1, `'BLUE TREND'`×1 | Mãe (MAIÚSCULAS). | Só na versão completa. |
| `list.track.results.{raceId}[].msgTimeOff` | string | `YYYY-MM-DD HH:MM` | 67/67; vazios 0 — 22 distintos; faixa '2026-11-27 11:09'..'2026-11-27 21:54'; ex.: `'2026-11-27 11:09'`, `'2026-11-27 11:27'`, `'2026-11-27 11:43'` | 6/6; vazios 0 — `'2026-11-27 11:09'`×6 | Horário da corrida. | = `raceDate` da corrida em 73/73 (não é horário real de largada). |
| `list.track.results.{raceId}[].status` | string | código de 1 caractere | 67/67; vazios 0 — `'1'`×22, `'2'`×22, `'3'`×22, `'N'`×1 | 6/6; vazios 0 — `'1'`×1, `'2'`×1, `'3'`×1, `'4'`×1, `'5'`×1, `'6'`×1 | Colocação/estado. | = `position` em 73/73. |
| `list.track.results.{raceId}[].reservename` | string | sempre vazio | 67/67; vazios 67 — `''`×67 | 6/6; vazios 6 — `''`×6 | Nome do reserva. | Vazio 73/73 (nenhum reserva na amostra). |
| `list.track.results.{raceId}[].dogId` | string | dígitos em string (6) | 67/67; vazios 0 — 67 distintos; faixa numérica '571772'..'602787'; ex.: `'602623'`, `'601224'`, `'583834'` | 6/6; vazios 0 — `'602623'`×1, `'601224'`×1, `'583834'`×1, `'569145'`×1, `'598676'`×1, `'575869'`×1 | Id do cão (string de 6 dígitos). | Mesmo espaço de ids do card/histórico (1 exemplo conferido: 575494). |
| `list.track.results.{raceId}[].reserveDogId` | string | sempre vazio | 67/67; vazios 67 — `''`×67 | 6/6; vazios 6 — `''`×6 | Id do reserva. | Vazio 73/73. |
| `list.track.results.{raceId}[].comment` | string | texto livre ou `''` | 67/67; vazios 67 — `''`×67 | 6/6; vazios 0 — `'wide, led first'`×1, `'rails, slow away, ran on'`×1, `'middle, early pace, led to first'`×1, `'middle to wide, challenged to first'`×1, `'rails to middle, very slow away, slightl…'`×1, `'middle, slightly crowded half'`×1 | Comentário de corrida por extenso (inglês, minúsculas). | Só na versão completa. |
| `list.track.results.{raceId}[].withdrawreason` | string | texto livre ou `''` | 67/67; vazios 67 — `''`×67 | 6/6; vazios 0 — `'Wide,Ld1'`×1, `'Rls,SAw,RanOn'`×1, `'Mid,EP,LdTo1'`×1, `'MidToWide,ChlTo1'`×1, `'RlsToMid,VSAw,SltCrd 1/2'`×1, `'Mid,SltCrd 1/2'`×1 | Comentário ABREVIADO da corrida (nome enganoso). | Ex.: `'Rls,SAw,RanOn'` ↔ comment 'rails, slow away, ran on'. Vazio até no não corredor (lite). Só na versão completa. |
| `list.track.results.{raceId}[].calcRTimeS` | string / float | número JSON ou `''` | 67/67; vazios 67 — `''`×67 | 6/6; vazios 0 — `17.01`×1, `17.05`×1, `17.25`×1, `17.38`×1, `17.39`×1, `17.67`×1 | Tempo calculado do cão em segundos. | TIPO MISTO: float na completa, `''` na lite. Vencedor = `winnersTimeS`; demais ≈ +0,08 s por corpo acumulado (6/6 dentro de ±0,02 s). NÃO ajustado pelo going (inferência; ver 3.5). |
| `list.track.results.{raceId}[].dogColor` | string | texto livre ou `''` | 67/67; vazios 67 — `''`×67 | 6/6; vazios 0 — `'bk'`×5, `'be'`×1 | Cor (minúsculas): `bk` preto, `be` azul (inferência). | Só na versão completa. No card vem em maiúsculas. |
| `list.track.results.{raceId}[].fract` | string | fração `N/D` ou `'Evs'` ou `''` | 67/67; vazios 1 — 26 distintos; comprimento 3..6; ex.: `'11/10'`, `'9/4'`, `'7/2'` | 6/6; vazios 0 — `'11/10'`×1, `'9/4'`×1, `'7/2'`×1, `'14/1'`×1, `'5/1'`×1, `'25/1'`×1 | SP (starting price) fracionário `N/D` ou `'Evs'`. | `''` para não corredor. Mesmo preço pode vir como `'10/3'` (GB) ou `'100/30'` (IRE). |
| `list.track.results.{raceId}[].trainer` | string | texto livre ou `''` | 67/67; vazios 66 — `''`×66, `'J McGee'`×1 | 6/6; vazios 0 — `'B O'Sullivan'`×2, `'M Mavrias'`×2, `'L Pearce'`×1, `'J Luckhurst'`×1 | Treinador. | Só na versão completa — e, na lite, apenas no registro do não corredor (1/67). |
| `list.track.results.{raceId}[].favFlag` | string | código de 1 caractere ou `''` | 67/67; vazios 49 — `''`×49, `'F'`×15, `'J'`×3 | 6/6; vazios 5 — `''`×5, `'F'`×1 | Favorito: `F` = favorito; `J` = co-favorito; `''` = não. | Na lite o outro co-favorito pode estar fora do top-3 (c003 2236882 tem um único `J`). |
| `list.track.results.{raceId}[].rpDistDesc` | string | corpos: `shd`/`hd`/`nk`/`N`/`N/D`/`N N/D` ou `''` | 67/67; vazios 23 — 18 distintos; comprimento 1..5; ex.: `'1/2'`, `'2 1/2'`, `'5 3/4'` | 6/6; vazios 1 — `''`×1, `'1/2'`×1, `'2 1/2'`×1, `'1 1/2'`×1, `'shd'`×1, `'3 1/2'`×1 | Distância para o cão IMEDIATAMENTE à frente. | `''` para o vencedor (23/23) e para o não corredor. Valores: `shd`, `hd`, `nk`, frações (`1/2`, `3/4`) e mistos (`2 1/2`, `5 3/4`). |
| `list.track.results.{raceId}[].splitTime` | string | sempre vazio | 67/67; vazios 67 — `''`×67 | 6/6; vazios 6 — `''`×6 | Parcial (sectional). | Vazio 73/73 — o resultado não traz parciais. |
| `list.track.results.{raceId}[].winnersTimeS` | string | decimal com 2 casas, em string | 67/67; vazios 0 — 22 distintos; faixa numérica '16.58'..'42.19'; ex.: `'17.01'`, `'29.66'`, `'17.21'` | 6/6; vazios 0 — `'17.01'`×6 | Tempo do vencedor `SS.cc` (string). | Repetido em todas as linhas da corrida (73/73), inclusive no não corredor. |
| `list.track.results.{raceId}[].raceStatus` | string | código de 1 caractere | 67/67; vazios 0 — `'R'`×55, `'P'`×12 | 6/6; vazios 0 — `'R'`×6 | Estado da corrida. | = `raceStatus` da corrida (73/73). |
| `list.track.results.{raceId}[].rStatusCde` | string | código de 1 caractere | 67/67; vazios 0 — `'R'`×55, `'P'`×12 | 6/6; vazios 0 — `'R'`×6 | Estado da corrida. | = `raceStatus` (73/73). |
| `list.track.results.{raceId}[].finalROutcomeId` | string | código de 1 caractere | 67/67; vazios 0 — `'1'`×22, `'2'`×22, `'3'`×22, `'N'`×1 | 6/6; vazios 0 — `'1'`×1, `'2'`×1, `'3'`×1, `'4'`×1, `'5'`×1, `'6'`×1 | Código do resultado final. | = `position` em 73/73 (`'N'` para não corredor). |
| `list.track.results.{raceId}[].reserveYn` | string | sempre vazio | 67/67; vazios 67 — `''`×67 | 6/6; vazios 6 — `''`×6 | É reserva. | Vazio 73/73. |
| `list.track.results.{raceId}[].isNonRunner` | string | `'0'`/`'1'` | 67/67; vazios 0 — `'0'`×66, `'1'`×1 | 6/6; vazios 0 — `'0'`×6 | Não corredor: `'1'`/`'0'` (string). | `'1'` em 1/73 (Gallant Captain, trap 6, corrida 2236497). |
| `list.track.results.{raceId}[].isReserved` | string | `'0'`/`'1'` | 67/67; vazios 0 — `'0'`×67 | 6/6; vazios 0 — `'0'`×6 | Reserva: `'0'`. | Sempre `'0'`. |
| `list.track.results.{raceId}[].videoid` | string | dígitos em string (7) ou `''` | 67/67; vazios 31 — 13 distintos; faixa numérica '1601677'..'1601688'; ex.: `'1601677'`, `'1601678'`, `'1601679'` | 6/6; vazios 0 — `'1601677'`×6 | Id do vídeo. | = `videoid` da corrida (73/73); vazio nas 31 linhas irlandesas. |
| `list.track.results.{raceId}[].isVacant` | string | `'0'`/`'1'` | 1/67; vazios 0 — `'0'`×1 | chave ausente | Trap vago. | Chave PRESENTE SÓ no registro do não corredor (1/73), valor `'0'`. |

### 3.5 Formatos em detalhe

**`fract` (SP)** — 27 valores distintos em 73 linhas: `'7/2'`×9, `'7/1'`×6, `'5/1'`×5, `'4/1'`×4, `'5/2'`×4, `'6/4'`×4, `'9/4'`×4, `'11/10'`×3, `'11/2'`×3, `'2/1'`×3, `'3/1'`×3, `'6/1'`×3, `'11/8'`×2, `'13/8'`×2, `'14/1'`×2, `'15/8'`×2, `'4/5'`×2, `'8/1'`×2, `'9/2'`×2, `''`×1, `'10/3'`×1, `'100/30'`×1, `'12/1'`×1, `'25/1'`×1, `'5/6'`×1, `'9/1'`×1, `'Evs'`×1.
- Sempre fração `N/D` em string, ou o literal `'Evs'` (= 1/1), ou `''` (não corredor). Nenhum valor fora desse padrão em 73/73.
- O mesmo preço aparece com grafias diferentes: `'10/3'` (GB) e `'100/30'` (IRE). Compare pelo valor numérico, nunca pelo texto.
- Conversões: decimal = N/D + 1; probabilidade implícita = D/(N+D). A soma das probabilidades implícitas ×100 dos 6 cães da corrida completa dá 127,79 = `sp.TOTAL_SP` (conferido).

**`favFlag`** — `'F'` ×16, `'J'` ×3, `''` ×54. Nas 17 corridas lite que têm algum flag, o cão marcado tem sempre o menor SP entre os listados. `'J'` (co-favorito) vem em par quando ambos estão no top-3 (c051 2236575: dois `6/4`) e sozinho quando o outro co-favorito ficou fora do top-3 (c003 2236882). 5 corridas lite não têm nenhum flag (presumivelmente o favorito ficou fora do top-3; não há como conferir sem a corrida completa).

**`position` / `status` / `finalROutcomeId`** — os três são iguais em 73/73. Valores: `'1'`…`'6'` (strings) e `'N'` (não corredor). Outros desfechos (queda, desclassificação, empate, corrida anulada) não ocorrem na amostra — trate qualquer valor não numérico como "sem colocação" e guarde o código bruto.

**`rpDistDesc`** — 18 valores distintos: `''`×24, `'1/2'`×9, `'2'`×6, `'2 1/2'`×6, `'shd'`×5, `'1 1/2'`×4, `'nk'`×3, `'3'`×2, `'3 1/2'`×2, `'3/4'`×2, `'4 1/2'`×2, `'hd'`×2, `'1 1/4'`×1, `'2 1/4'`×1, `'4 3/4'`×1, `'5'`×1, `'5 3/4'`×1, `'7 1/4'`×1.
- É a distância para o cão **imediatamente à frente** (não acumulada até o vencedor): vazio para o vencedor (23/23) e para o não corredor.
- Gramática: `shd` (short head), `hd` (head), `nk` (neck), inteiro (`2`), fração (`1/2`, `3/4`) ou misto com espaço (`2 1/2`, `5 3/4`), em corpos (lengths). Texto puro, sem entidades HTML (nos históricos de card/cão o campo equivalente `by` vem com entidades como `&frac14;`).
- **Inferência** para conversão numérica: `shd`≈0,05, `hd`≈0,1, `nk`≈0,25 corpo (a amostra não permite fixar esses três valores).

**Tempos**
- `winnersTimeS`: string `SS.cc` (5 caracteres em 73/73; 16.58 a 42.19), repetida em todas as linhas da corrida.
- `calcRTimeS`: número JSON na linha completa (6/6), `''` na lite (67/67). Para o vencedor é igual a `winnersTimeS` (17.01); para os demais ≈ `winnersTimeS` + 0,08 s × corpos acumulados (6/6 dentro de ±0,02 s).
- `goTypeNum` (por corrida): `'-10'` nas 7 corridas de 277 m e `'-20'` nas 5 de 491 m de Central Park; `'0'` nas 10 de Shelbourne Park. **Inferência**: going allowance em centésimos de segundo.
- Diferença importante (**inferência** apoiada em dados): nos históricos (`/dog`, `details.forms[]`) `calcRTimeS` = `winnersTimeS` + 0,08 × corpos + going/100 em 719/721 linhas (±0,02 s), e exatamente `winnersTimeS` + going/100 em 59/59 vencedores com going ≠ 0. No resultado, o vencedor tem `calcRTimeS` = `winnersTimeS` apesar de `goTypeNum='-10'`. Portanto o `calcRTimeS` do resultado **não** está ajustado pelo going; para comparar com o histórico use `calcRTimeS + goTypeNum/100` (evidência do lado do resultado: 1 corrida, 6 cães).
- `splitTime` (parcial/sectional) está vazio em 73/73: o resultado não traz parciais.
- `msgTimeOff` = `raceDate` da corrida em 73/73.

**Comentário de corrida** — só nas linhas completas:

| pos | trap | `comment` (por extenso) | `withdrawreason` (abreviado) | `rpDistDesc` | `calcRTimeS` | `fract` | `favFlag` |
|---|---|---|---|---|---|---|---|
| 1 | 6 | wide, led first | `Wide,Ld1` | `''` | 17.01 | 11/10 | `'F'` |
| 2 | 1 | rails, slow away, ran on | `Rls,SAw,RanOn` | `'1/2'` | 17.05 | 9/4 | `''` |
| 3 | 4 | middle, early pace, led to first | `Mid,EP,LdTo1` | `'2 1/2'` | 17.25 | 7/2 | `''` |
| 4 | 5 | middle to wide, challenged to first | `MidToWide,ChlTo1` | `'1 1/2'` | 17.38 | 14/1 | `''` |
| 5 | 2 | rails to middle, very slow away, slightly crowded half | `RlsToMid,VSAw,SltCrd 1/2` | `'shd'` | 17.39 | 5/1 | `''` |
| 6 | 3 | middle, slightly crowded half | `Mid,SltCrd 1/2` | `'3 1/2'` | 17.67 | 25/1 | `''` |

`withdrawreason` é o comentário abreviado (mesmo vocabulário do `closeUpCmnt`/`remarks` dos históricos); `comment` é a expansão por extenso. Na linha lite do não corredor `withdrawreason` está vazio — o campo não traz motivo de retirada em nenhuma das 73 linhas.

**Não corredor** — 1 caso (c051, corrida 2236497, trap 6, 'Gallant Captain'): `position`=`status`=`finalROutcomeId`=`'N'`, `isNonRunner='1'`, `fract=''`, `favFlag=''`, `rpDistDesc=''`, `winnersTimeS` preenchido com o tempo do vencedor, `trainer` preenchido ('J McGee' — único `trainer` não vazio em 67 linhas lite) e a chave extra `isVacant='0'` (presente só nessa linha). Aparece na resposta lite além do top-3 (a corrida tem 4 linhas) e por último.

**Reservas** — nenhum caso: `reservename`, `reserveDogId`, `reserveYn` vazios e `isReserved='0'` em 73/73. O comportamento com reserva é desconhecido.

**Handicap** — `resultHandicap` vazio em 73/73.

**Ausentes no resultado** — a linha de resultado não tem nenhum campo de peso do cão, de posições nas curvas nem de parcial preenchida; nos históricos de card/cão esses dados existem (`weight`/`dWeightKgs`, `bndPos`, `sectionalTime`/`secTimeS`). Quem precisar deles para a corrida de ontem só os terá quando o cão voltar a aparecer num card.

### 3.6 `forecasts`, `tricasts`, `deadHeats`, `sp`

| Caminho | Tipo | Formato | Presença; vazios | Cardinalidade / valores | Exemplos reais | Significado | Observações |
|---|---|---|---|---|---|---|---|
| `list.forecasts.{raceId}[].raceId` | string | dígitos em string (7) | 21/21; vazios 0 | 21 distintos; faixa numérica '2236342'..'2237065' | `'2236881'`, `'2236882'`, `'2236883'` | Id da corrida. | = chave. |
| `list.forecasts.{raceId}[].forecast1st` | string | dígitos em string (1) | 21/21; vazios 0 | `'6'`×6, `'4'`×6, `'2'`×5, `'3'`×2, `'1'`×2 | `'6'`, `'3'`, `'4'` | Trap do 1º. | = trap de `position=1` em 21/21. |
| `list.forecasts.{raceId}[].forecast2nd` | string | dígitos em string (1) | 21/21; vazios 0 | `'1'`×5, `'2'`×4, `'3'`×4, `'5'`×4, `'6'`×2, `'4'`×2 | `'1'`, `'6'`, `'2'` | Trap do 2º. | = trap de `position=2` em 21/21. |
| `list.forecasts.{raceId}[].forecastMoney` | string | decimal com 2 casas, em string | 21/21; vazios 0 | 21 distintos; faixa numérica '4.57'..'63.72' | `'4.57'`, `'12.68'`, `'12.50'` | Dividendo do forecast (string decimal, 2 casas). | Inferência: Computer Straight Forecast para aposta de 1 unidade. |

| Caminho | Tipo | Formato | Presença; vazios | Cardinalidade / valores | Exemplos reais | Significado | Observações |
|---|---|---|---|---|---|---|---|
| `list.tricasts.{raceId}[].raceId` | string | dígitos em string (7) | 20/20; vazios 0 | 20 distintos; faixa numérica '2236342'..'2237065' | `'2236881'`, `'2236882'`, `'2236883'` | Id da corrida. | = chave. |
| `list.tricasts.{raceId}[].tricast1st` | string | dígitos em string (1) | 20/20; vazios 0 | `'4'`×6, `'6'`×5, `'2'`×5, `'3'`×2, `'1'`×2 | `'6'`, `'3'`, `'4'` | Trap do 1º. | Confere com as posições em 20/20. |
| `list.tricasts.{raceId}[].tricast2nd` | string | dígitos em string (1) | 20/20; vazios 0 | `'1'`×5, `'3'`×4, `'5'`×4, `'2'`×3, `'6'`×2, `'4'`×2 | `'1'`, `'6'`, `'3'` | Trap do 2º. | — |
| `list.tricasts.{raceId}[].tricast3rd` | string | dígitos em string (1) | 20/20; vazios 0 | `'4'`×5, `'6'`×5, `'3'`×4, `'2'`×4, `'1'`×2 | `'4'`, `'6'`, `'3'` | Trap do 3º. | — |
| `list.tricasts.{raceId}[].tricastMoney` | string | decimal com 2 casas, em string | 20/20; vazios 0 | 20 distintos; faixa numérica '8.70'..'252.29' | `'8.70'`, `'44.55'`, `'20.23'` | Dividendo do tricast (string decimal). | Inferência: Computer Tricast para 1 unidade. |

| Caminho | Tipo | Formato | Presença; vazios | Cardinalidade / valores | Exemplos reais | Significado | Observações |
|---|---|---|---|---|---|---|---|
| `list.sp.TOTAL_SP` | int×2 / float×1 | número JSON | 3/3; vazios 0 | `0`×2, `127.79`×1 | `0`, `127.79` | Percentual total do livro (overround) da corrida PEDIDA. | `0` (int) nas páginas de reunião (2/2); `127.79` (float) na página de corrida = Σ 100/(SP+1) dos 6 cães (conferido). |
| `list.sp.TRACK_ID` | string | dígitos em string (2) | 3/3; vazios 0 | `'70'`×2, `'21'`×1 | `'70'`, `'21'` | Id da pista. | = parâmetro `track_id`. |
| `list.sp.R_DATE` | string | `YYYY-MM-DD` | 3/3; vazios 0 | `'2026-11-27'`×3 | `'2026-11-27'` | Data. | = parâmetro `r_date`. |

- `forecasts` e `tricasts` são objetos indexados por `raceId`, e cada valor é uma **lista** (sempre com 1 elemento: 21/21 e 20/20). **Inferência**: mais de um elemento em caso de empate.
- Cobertura incompleta: c003 tem forecast em 12/12 corridas e tricast em 11/12 (falta 2236884); c051 tem forecast e tricast em 9/10 (falta 2236341, a primeira corrida, estado `P`). Não há campo que explique a ausência.
- Os traps de `forecast1st/2nd` e `tricast1st/2nd/3rd` conferem com as colocações 1/2/3 em 21/21 e 20/20.
- `deadHeats` é `[]` nas 3 respostas — estrutura desconhecida quando houver empate.
- `sp` tem chaves em MAIÚSCULAS; `TOTAL_SP` só é diferente de zero na página da corrida.

### 3.7 Completude — uma resposta traz o resultado completo de todas as corridas?

**Não.** Contagens:

| Resposta | Corridas em `races[]` | Chaves em `results` | Linhas de cão | Linhas por corrida | Não corredores | Linhas com dados completos (comment/calcRTimeS) | `sp.TOTAL_SP` |
|---|---|---|---|---|---|---|---|
| c003 — `header,list`, Central Park (GB) | 12 | 12 | 36 | 3 linhas em 12 corrida(s) | 0 | 0 | 0 |
| c051 — `header,list`, Shelbourne Park (IRE) | 10 | 10 | 31 | 3 linhas em 9 corrida(s), 4 linhas em 1 corrida(s) | 1 | 0 | 0 |
| c004 — `meetingHeader,results-meeting-pager,list`, `race_id=2236881` | 12 | 12 | 39 | 3 linhas em 11 corrida(s), 6 linhas em 1 corrida(s) | 0 | 6 | 127.79 |

- A página da reunião (`header,list`) traz todas as corridas (12/12 e 10/10) mas só as 3 primeiras colocações de cada uma (22/22 corridas com exatamente 3 colocados), mais os não corredores, e sem comentário, tempo individual, treinador ou pedigree.
- A página da corrida (`meetingHeader,results-meeting-pager,list`) traz o resultado completo (6 cães, 9 campos adicionais, `TOTAL_SP`) **apenas** da corrida pedida em `race_id`; as outras 11 corridas vêm idênticas à versão lite (11/11 iguais campo a campo às de c003).
- Para ter o resultado completo de uma reunião de N corridas são necessárias N respostas da página de corrida (uma por `race_id`). Com as capturas atuais só existe 1 corrida completa (2236881) de 22 corridas com resultado, e nenhuma irlandesa.

---

## 4. Página da reunião (`header,list`) × página da corrida (`meetingHeader,results-meeting-pager,list`)

Comparação direta c003 × c004 (mesma reunião: Central Park, 27/11, 11:09):

| Aspecto | `header,list` (c003) | `meetingHeader,results-meeting-pager,list` (c004, `race_id=2236881`) |
|---|---|---|
| Parâmetros | `track_id`, `r_date`, `r_time` | os mesmos + `race_id` |
| Chaves de topo | `list`, `header` | `list`, `meetingHeader` (conteúdo idêntico ao `header`); nenhuma chave `results-meeting-pager` |
| Chaves de `list` e de `list.track` | iguais | iguais |
| `list.track` (escalares), `racesIds` | — | idênticos (0 diferenças) |
| `list.track.races[]` | 12 corridas, 33 campos | as mesmas 12; 1 diferença em 396 campos: `raceReplayFileName` da corrida pedida passa de `'1601677'` para uma URL tokenizada (URL-encoded) de vídeo |
| `list.track.results` | 12 chaves, 36 linhas (3 por corrida) | 12 chaves, 39 linhas: 6 na corrida pedida + 3 em cada uma das outras 11 |
| Linhas da corrida pedida | 3 linhas lite | 6 linhas completas; nos 3 cães em comum mudam 9 campos (`dogSex`, `dogDateOfBirth`, `dogSire`, `dogDam`, `comment`, `withdrawreason`, `calcRTimeS`, `dogColor`, `trainer`) |
| Linhas das outras corridas | lite | lite, idênticas (11/11 corridas) |
| `list.forecasts` / `list.tricasts` | 12 / 11 corridas | idênticos |
| `list.deadHeats` | `[]` | `[]` |
| `list.sp.TOTAL_SP` | `0` (inteiro) | `127.79` (overround da corrida pedida) |

Resumo: a página da corrida é um **superconjunto** da página da reunião para a corrida pedida e um espelho para as demais. Como reconhecer no normalizador: `params.race_id` presente no invólucro, chave de topo `meetingHeader`, `sp.TOTAL_SP > 0`, e linhas com `calcRTimeS` numérico.

---

## 5. Ligações: resultado ↔ corrida do card ↔ cão

### 5.1 Corrida (`raceId`)

| Onde | Caminho | Tipo |
|---|---|---|
| Programação | `list.items[].races[].raceId`; `list.next_race.race_id` | string (7 dígitos) |
| Lista de resultados | `meetings.tracks.{g}.races[].races[].raceId`; `…races[].racesIds[]` | string |
| Resultado da reunião | `list.track.races[].raceId`; `list.track.racesIds[]`; chaves de `list.track.results`, `list.forecasts`, `list.tricasts`; `raceId` dentro de cada linha/forecast/tricast | string |
| Card | parâmetro `race_id`; `card-header.raceId`; `card-tabs.raceId`; `card-header.races.{courseId}.races[].raceId` | string |
| Histórico no card | `form.dogs[].forms[].raceId` | **inteiro** (462/478 linhas) ou `null` (16/478, todas de trials) |
| Histórico na página do cão | `details.forms[].rInstId` | string (763/763) — outro nome para o mesmo id |

- `form…raceId` (inteiro) = `rInstId` (string) em 29/29 linhas de histórico presentes tanto no card quanto na página do mesmo cão. Normalizar sempre para string.
- Card ↔ programação: para as 17 corridas com card capturado, `distance`, `raceGrade`, `trackId`, `trackName`, `country`, `raceTitle`, `raceDate` e `actBagsCde` (= `bagsCode`) conferem em 17/17. Só mudam a codificação de `raceType` (`'F'` × `typeDesc='Flat'`) e de `raceStatus` (`'O'` letra × inteiro `0`).
- Resultado ↔ card: **inferência** — mesmo nome de campo, mesmo formato e mesma faixa numérica (resultados de 27/11: 2236341–2237375; programação de 28/11: 2236542–2237551; históricos até 23/11: até 2236504), e a lista de resultados contém corridas no estado `O`, o mesmo código das corridas futuras. A amostra não tem nenhuma corrida presente ao mesmo tempo em card e em resultado, então a igualdade não pôde ser conferida linha a linha.

**Os `raceId` dos resultados de 2026-11-27 aparecem em algum outro arquivo? Não.** Os 221 ids distintos (lista + reuniões) têm 0 ocorrências nos outros 55 arquivos (52 com corpo): nem como valor JSON (string ou inteiro, em qualquer caminho) nem como substring do texto bruto. A interseção com os 267 ids da programação de 28/11 é vazia, e os históricos de card/cão terminam em 2026-11-23 (478 linhas em cards, 763 em páginas de cão). Só aparecem em: c002 (`raceId`, `racesIds`), c003/c004 (12 ids) e c051 (10 ids).

### 5.2 Cão (`dogId`)

| Onde | Caminho | Tipo |
|---|---|---|
| Resultado | `list.track.results.{raceId}[].dogId` | string (6 dígitos, 73/73) |
| Programação (seleção) | `list.items[].races[].dogId` | string ou `''` |
| Card | `card.dogs[].dogId`, `form.dogs[].dogId` | string |
| Histórico | `forms[].otherDogId` (o outro cão: vencedor ou segundo) | **inteiro** (card: 399/478, `null` em 79; página do cão: 722/763, `''` em 41) |
| Página do cão | parâmetro `dog_id`; `details.dogInfo.dogId` | string |

- Evidência de espaço único de ids: o 3º colocado da corrida 2236882 (`dogId '575494'`, 'Harriestown Lee') aparece como `otherDogId: 575494` / `otherDogName: 'Harriestown Lee'` num histórico do card c048; a seleção de Hove na programação (`'600350'`, 'Epic Poppy') é o cão do trap 4 do card c043. Cruzamentos existentes na amostra: dos 70 `dogId` de resultado, 1 aparece fora dos resultados (575494); dos 12 `dogId` de seleção da programação, 2 aparecem em cards (600350 como cão de c043/c044; 592200 como `otherDogId` em c048).
- Nome: `name` no resultado × `dogName` no card (ambos em Title Case); pai/mãe em MAIÚSCULAS no resultado × Title Case no card; cor em minúsculas no resultado × maiúsculas no card. Compare sem diferenciar caixa; prefira sempre `dogId`.

### 5.3 Trap e reunião

- Trap: `trap` (resultado) ↔ `trapNum` (card) ↔ `dogTrap` (programação) ↔ `forecast1st`/`tricast1st`… — todos strings `'1'`…`'6'`.
- Reunião: não há id comum. Use (`track_id`, data, `HH:MM` de `firstRace`), que é exatamente (`track_id`, `r_date`, `r_time`) das rotas. `card-header.courseId` identifica a reunião só dentro do card.

### 5.4 Receita de junção

1. Corrida: `String(raceId)` como chave primária em todas as fontes.
2. Linha de resultado ↔ cão do card: (`raceId`, `dogId`); se o `dogId` do trap divergir do card (**inferência**: reserva correu no lugar), registre os dois e una por (`raceId`, `trap`).
3. Linha de resultado ↔ histórico futuro do cão: `raceId` = `rInstId`/`forms[].raceId`.
4. Reunião ↔ corridas: `racesIds[]` (resultado) ou `races[]` (programação); nunca pela ordem das chaves de objeto.

---

## 6. Diferenças GB × IRE

| Aspecto | GB | IRE | Evidência |
|---|---|---|---|
| `country` | `'GB'` | `'IRE'` (3 letras) | Programação: 162 / 105 corridas, 14 / 11 reuniões. Lista de resultados: 138 / 85 linhas, 12 / 11 reuniões |
| Flag de categoria | `isBAGS` (10), `isSIS` (3), `isProvincial` (1) | `isIrish` (9), `isSIS` (2) | 25 reuniões; `isIrish` cobre só 9 de 11 irlandesas |
| `actBagsCde` | `B`, `S`, `N` | `S`, `N` (nunca `B`) | Programação: GB/B=119, GB/N=10, GB/S=33, IRE/N=89, IRE/S=16. Lista de resultados: GB/B=106, GB/S=32, IRE/N=60, IRE/S=25. |
| Grupo na lista de resultados | `1` PGR (9 reuniões), `2` SIS (3) | `2` SIS (3), `5` Irish Results (8) | Uma mesma noite irlandesa pode ficar dividida entre os grupos 2 e 5 (Galway) |
| Distâncias | Métricas nativas (programação: 25 valores, 245–712 m) | Jardas convertidas: m = round(jardas × 0,9144); 480 m (= 525 jd) em 78/105 corridas da programação e 60/85 da lista | Todo título irlandês com número de jardas confere: 36/36 (programação) e 27/27 (lista). Apêndice C |
| Grades | `A1`–`A12`, `B1`–`B5`, `D1`–`D5`, `S1`–`S4`, `HP`, `KS`, `IV`, `OR`, `OR1`, `OR3` | `A1`–`A8`, `S1`–`S7`, `D3`, `D4`, `ON2`, `ON3`, `OR` | Apêndice B (37 códigos no total) |
| Títulos nomeados | minoria | cerca de metade | Programação: GB 33/162, IRE 49/105. Lista de resultados: GB 14/138, IRE 33/85. |
| Prêmio | valores menores | valores maiores, mesma unidade aparente | Programação: GB 90..1000 (mediana 155); IRE 50..10000 (mediana 260). Lista de resultados: GB 80..500 (mediana 135); IRE 75..2250 (mediana 310). Moeda não indicada em nenhum campo |
| `raceStatus` nos resultados | `R` 106 (todas BAGS), `P` 32 (todas SIS) | `P` 71, `R` 12 (só grade `OR`), `O` 2 | Tabela 2.6 |
| `raceTitle` na resposta da reunião | igual ao da lista (12/12) | trocado por `'Race N'` nas 4 corridas `P` nomeadas (4/10) | c003 × c002; c051 × c002 |
| Vídeo na lista (`clipId`, `videoid`) | `'-1'` (138/138) | `''` (85/85) | c002 |
| Vídeo na resposta da reunião | `videoid`/`clipId` de 7 dígitos, `tVProvider='Perform'`, `isActiveVideo=true`, `raceReplayVideoUrl='ATR Replay'`, `raceReplayATR=true` (bool), `startSec='0'`, `endSec='1'` (12/12) | tudo `''`, `isActiveVideo=false`, `raceReplayATR=''` (string) (10/10) | c003 × c051 |
| `goTypeNum` | `'-10'` (277 m) e `'-20'` (491 m) | `'0'` (10/10) | Não dá para saber se `'0'` irlandês é "normal" ou "sem informação" |
| Grafia de SP | `'10/3'` | `'100/30'`, `'Evs'`, `'5/6'` | 73 linhas |
| Não corredor | 0 em 36 linhas | 1 em 31 linhas | c003 × c051 |
| Duas reuniões na mesma pista | sessões reais manhã + noite (Doncaster, Monmore, Romford; Harlow) | divisão por serviço na mesma noite (Galway) e reunião fantasma (Cork) | 1.8 e 2.7 |
| Corridas por reunião (programação) | 9–14 (12 em 8/14) | 8–13 | apêndice D |
| Linha completa de resultado | 6 linhas (1 corrida) | **nenhuma** na amostra | não se sabe se comentário/tempo calculado/pedigree existem para a Irlanda |

---

## 7. Armadilhas

1. **Resultado incompleto por resposta.** A página da reunião traz só o top-3 (+ não corredores): c003 12 corridas / 36 linhas; c051 10 corridas / 31 linhas. A página da corrida completa só a corrida pedida: c004 39 linhas = 6 + 11×3. Não existe resposta com todas as corridas completas (3.7).
2. **Linhas lite têm as mesmas chaves das completas, só que vazias** (9 campos, 67/67 linhas; `trainer` preenchido em 1). Um normalizador ingênuo que grave "a última resposta vista" apaga dados completos ao reprocessar a página da reunião.
3. **`calcRTimeS` tem tipo misto**: número JSON na linha completa (6/6), `''` na lite (67/67). `Number('')` em JavaScript dá `0`, não `NaN`.
4. **`dogDateOfBirth` tem hora falsa**: `'2025-06-22 06:00'`, `'2022-11-11 11:00'` — a "hora" é o número do mês em 6/6. Use só `YYYY-MM-DD`.
5. **`withdrawreason` não é motivo de retirada**: contém o comentário abreviado da corrida (6/6 linhas completas) e está vazio até no não corredor.
6. **`position` não é sempre número**: `'N'` para não corredor (1/73), com `fract=''`. `status` e `finalROutcomeId` repetem o mesmo valor (73/73).
7. **Chave que só existe às vezes**: `isVacant` aparece apenas na linha do não corredor (1/73).
8. **Objetos indexados por id numérico** (`results`, `forecasts`, `tricasts`, `meetings.tracks`): em JavaScript as chaves inteiras são iteradas em ordem numérica crescente, não na ordem do texto. `tracks` vem como `1,2,5,3,4`. E a ordem numérica dos `raceId` não é a ordem das corridas: na programação de 28/11, 2/25 reuniões têm ids fora da ordem de horário (Monmore noite: …2237484, **2236542**, 2237485…; Yarmouth: 2237151–54, **2236977–80**, 2237155–56) — quando essas reuniões tiverem resultado, `Object.keys(results)` embaralhará as corridas. Nos resultados de 27/11 os ids são não contíguos em 3/23 reuniões (Shelbourne Park, Cork, Kilkenny) mas ainda crescentes (23/23), então o problema não aparece nessa amostra. Ordene sempre por `racesIds[]`/`races[]`.
9. **`tracks.{g}.races[]` são reuniões, não corridas**, e os grupos vazios não têm a chave `races` (2/5).
10. **Corrida duplicada na lista de resultados**: 223 linhas, 221 `raceId`; 2236491 e 2236492 (Cork) aparecem em duas reuniões, uma vez com `O` e outra com `P`. A reunião fantasma tem `resultsCount=0`.
11. **Mesma pista dividida em duas reuniões na mesma noite** (Galway: 7 corridas no grupo SIS + 1 no grupo Irish Results, ambas começando em 'Race 1').
12. **Não há id de reunião** na programação nem nos resultados; `title` e flags não distinguem as duas sessões de Doncaster ou Romford. Chave = `track_id` + `firstRace`.
13. **Mesmo dado, formatos diferentes entre endpoints**: distância `'491m'` (programação) × `'277'` (resultados) × inteiro `491` (`card-title.distance`); prêmio inteiro `prizeSterling` (programação) × inteiro `racePrize` (lista) × string `'105.00'` (reunião); `title` string (lista) × inteiro `0` (reunião); `trackShortName` `null` (lista) × `''` (reunião); `raceReplayATR` `true` (GB) × `''` (IRE); `TOTAL_SP` inteiro `0` × float; `raceStatus` `'O'` (programação) × inteiro `0` (card); `header` lista (programação) × objeto (resultados).
14. **`raceTitle` muda entre respostas**: 4/4 corridas `P` nomeadas de Shelbourne Park viram `'Race 1'`, `'Race 2'`, `'Race 3'`, `'Race 6'` na resposta da reunião. Além disso, o título não é único dentro da reunião (5/25 reuniões da programação têm títulos repetidos; ex.: 3× 'Time Nutrition Tri-Distance Semi-Final'), tem espaços duplos (2 casos) e erros de digitação ('Ladrbokes 480 Maiden', 'Ladbrokes 480 (dup)').
15. **`isIrish` ≠ país**: 9 de 11 reuniões irlandesas; as outras 2 têm `isSIS='1'`. E a categoria muda de um dia para o outro na mesma pista (Sheffield: BAGS em 27/11, Provincial em 28/11).
16. **Horários sem fuso e "hoje" britânico**: `raceDate` é hora do Reino Unido (na amostra = UTC, 35/35 cards); às 21:05 de 27/11 em UTC−3 o site já estava em 28/11 (`currentDate='Nov 28'`). `new Date('2026-11-28 17:30')` em JavaScript interpreta como hora **local** do navegador (erro de 3 h no Brasil) e o formato com espaço não é garantido em todos os motores.
17. **Não existe horário real de largada**: `raceStartedDatetime`, `rTime`, `time` (223/223) e `msgTimeOff` (73/73) são cópias de `raceDate`.
18. **Forecast/tricast podem faltar**: tricast em 11/12 corridas (c003); forecast e tricast em 9/10 (c051). São listas dentro de objetos (`forecasts[raceId][0]`).
19. **Sem parciais e sem going na lista**: `splitTime` vazio em 73/73; `goTypeNum` vazio em 223/223 na lista de resultados (só vem na resposta da reunião).
20. **`calcRTimeS` do resultado não é comparável ao dos históricos** sem somar `goTypeNum/100` (3.5; inferência com 1 corrida completa).
21. **URL tokenizada de vídeo** em `raceReplayFileName` da corrida pedida (página da corrida): é credencial temporária de streaming; não persistir nem exibir.
22. **Corpo vazio com status 200**: 2 de 7 respostas de `/meeting` (`blocks=header,tips,list`). `JSON.parse('')` lança exceção.
23. **Seleção só às vezes**: `dogTrap`/`dogId`/`dogName`/`selectionStrength` preenchidos em 12/267 corridas (1 reunião de 25).
24. **Distâncias irlandesas são jardas convertidas**: 480 m = 525 jd, 503 = 550, 526 = 575, 549 = 600, 686 = 750, 777 = 850. Comparar tempos de 480 m irlandeses com 480 m britânicos é legítimo em metros, mas as pistas e padrões são diferentes.
25. **Prêmio sem moeda**: `prizeSterling`/`racePrize` são usados também para pistas irlandesas (até 10000 em Shelbourne Park). Não assuma libras para IRE.
26. **`R` × `P`**: 103 de 221 corridas com resultado estão em `P`, inclusive todas as SIS britânicas. O significado é inferido e não se sabe se `P` vira `R` depois (só há uma captura).
27. **SP com grafias equivalentes**: `'10/3'` e `'100/30'`; `'Evs'` não é fração.
28. **`favFlag='J'` pode vir sozinho** no top-3 (o outro co-favorito fora da lista: c003 2236882) e 5 de 22 corridas lite não têm nenhum favorito marcado — o favorito só é conhecido com certeza na corrida completa.
29. **Bloco pedido ≠ bloco devolvido**: `results-meeting-pager` não aparece; `meetingHeader` e `header` têm o mesmo conteúdo com nomes diferentes.
30. **`resultsCount`/`racesCount` são do agrupamento, não da pista**: Galway tem 7 + 1, Cork 10 + 2 (sendo 2 repetidas).
31. **Amostra pequena para o resultado completo**: 6 linhas, 1 corrida, 1 pista britânica, todas fêmeas (`dogSex='B'` 6/6), sem não corredor, reserva, empate ou handicap. Qualquer regra sobre a linha completa deve ser tolerante a valores novos.

---

## 8. Recomendações para o normalizador

**Entrada**
1. Ignore invólucros com `corpo` vazio ou só espaços (registre no log). Detecte o tipo pela forma, não por `blocks`: `list.items` → programação; `meetings.tracks` → lista de resultados; `list.track` → resultado de reunião (com `params.race_id` ou chave `meetingHeader` → página de corrida).
2. Deduplicar respostas idênticas (a programação foi capturada 5 vezes com o mesmo conteúdo).

**Chaves**
3. Corrida: `String(raceId)`. Cão: `String(dogId)`. Reunião: `track_id + '|' + data + '|' + HH:MM de firstRace`. Converta inteiros (`forms[].raceId`, `otherDogId`) para string antes de comparar.
4. Na lista de resultados, deduplicar corridas por `raceId` preferindo o estado com resultado (`R`/`P`) ao `O`, e descartar reuniões com `resultsCount = 0` cujas corridas já existam em outra reunião da mesma pista.

**Fusão incremental de resultados**
5. Guarde as linhas por (`raceId`, `dogId`). Ao fundir, um valor não vazio nunca é substituído por vazio; uma linha completa sempre prevalece sobre a lite.
6. Marque cada corrida com um nível de completude: `lite` (só top-3) ou `completa` (veio como corrida pedida: `params.race_id == raceId`, linhas com `calcRTimeS` numérico). Mostre no painel "X de N corridas completas" por reunião, porque o usuário precisa abrir cada corrida no site para completar.
7. Não derive "número de corredores" a partir de linhas lite.

**Ordem**
8. Itere `racesIds[]` (resultado) ou `races[]` (programação); nunca `Object.keys(results)`. Para grupos, use uma ordem fixa própria (`1, 2, 5, 3, 4`) ou ordene por nome.

**Conversões**
9. Data/hora: faça o parse manual de `YYYY-MM-DD HH:MM` como hora de Europe/London e converta para o fuso do usuário (ex.: `Intl.DateTimeFormat` com `timeZone`), guardando também o texto original. "Hoje" = data em Europe/London.
10. Distância: inteiro em metros (remover o `m`). Para IRE, opcionalmente guarde `jardas = round(m / 0,9144)` arredondado ao múltiplo de 5 para exibição.
11. Prêmio: `Number(...)` cobre inteiro e `'105.00'`. Não rotule a moeda.
12. SP (`fract`): guarde o texto, numerador, denominador, decimal (N/D + 1) e probabilidade implícita; `'Evs'` → 1/1; `''` → nulo.
13. `position`: inteiro quando `^\d+$`; caso contrário nulo + código bruto (`'N'`). `isNonRunner`/`isReserved`/`isVacant`: `=== '1'`, tratando ausência como falso.
14. `favFlag`: enum `F`/`J`/nenhum. `rpDistDesc`: guardar texto + corpos numéricos (shd/hd/nk por tabela) + acumulado até o vencedor (somando na ordem de chegada; só confiável na corrida completa).
15. Tempos: `winnersTimeS` → número; `calcRTimeS` → número ou nulo (`''` → nulo, não `0`); `goTypeNum` → inteiro ou nulo; campo derivado `tempoAjustado = calcRTimeS + goTypeNum/100` marcado como inferência.
16. `dogDateOfBirth` → só a data. Nomes de cão/pai/mãe/cor: normalizar caixa para comparação.
17. Título: se a resposta da reunião trouxer `'Race N'` e a lista (ou a programação) tiver um título nomeado para o mesmo `raceId`, mantenha o nomeado; guarde também o número de ordem da corrida (posição em `racesIds`).

**Semântica**
18. País por `country`; serviço por `actBagsCde` (`B`/`S`/`N`); não use `isIrish` como país nem assuma categoria fixa por pista.
19. Estado da corrida como enum aberto (`O`, `R`, `P`, outros): aceitar valores desconhecidos; reprocessar corridas `P` se forem capturadas de novo.
20. Forecast/tricast opcionais; ler todos os elementos da lista.
21. Overround: usar `sp.TOTAL_SP` quando > 0, ou recalcular a partir dos SP apenas em corridas completas.

**Higiene**
22. Não persistir `raceReplayFileName` quando começar por `http`/`https%3A` (token de vídeo), nem os campos constantes (`debug`, `platform`, `sortBagsCde`, `showMeeting`).
23. Validar por esquema tolerante: campos novos ou ausentes não devem derrubar o processamento (ex.: `isVacant`, `races` ausente em grupos vazios, `deadHeats` não vazio).

**Modelo normalizado sugerido**

| Entidade | Chave | Campos principais | Fontes |
|---|---|---|---|
| Reunião | `trackId`, `data`, `horaPrimeira` | pista, país, serviço (`B`/`S`/`N`), categoria, tipo (Graded/Mixed/Open), `firstRace`, `lastRace`, nº de corridas, nº com resultado, abandonada | `list.items[]`; `meetings.tracks.{g}.races[]`; `list.track` |
| Corrida | `raceId` | reunião, ordem, horário (UK + local), título, grade, distância (m), tipo, prêmio, estado (`O`/`R`/`P`), going, completude do resultado, forecast, tricast, overround, id de vídeo | `…races[]` das três respostas; `forecasts`; `tricasts`; `sp` |
| Linha de resultado | `raceId`, `dogId` | trap, colocação (ou código), nome, SP (texto/decimal/probabilidade), favorito, distância para o da frente, acumulada, tempo do vencedor, tempo calculado, comentário (extenso/abreviado), treinador, sexo, nascimento, pai, mãe, cor, não corredor, reserva | `list.track.results.{raceId}[]` |

---

## Apêndice A — Pistas (`track_id` ↔ nome ↔ país) e reuniões observadas

29 pistas na união das duas datas.

| track_id | Pista | País | Programação 2026-11-28: horário (nº corridas) categoria | Resultados 2026-11-27: horário (nº corridas) grupo |
|---|---|---|---|---|
| 4 | Monmore | GB | 11:01–14:07 (12) PGR; 18:14–21:50 (12) PGR | — |
| 5 | Hove | GB | 18:06–21:46 (12) PGR | 11:01–14:07 (12) PGR |
| 6 | Newcastle | GB | 14:28–18:01 (12) PGR | 14:36–18:02 (12) PGR |
| 11 | Romford | GB | 11:09–14:14 (12) PGR; 18:42–22:20 (12) PGR | 18:33–22:13 (12) PGR |
| 16 | Yarmouth | GB | 19:08–21:48 (10) PGR | — |
| 21 | Shelbourne Park | IRE | 19:34–22:24 (12) Irish | 19:34–21:54 (10) SIS |
| 33 | Nottingham | GB | — | 18:08–21:48 (12) PGR |
| 34 | Sheffield | GB | 19:30–22:03 (10) Provincial | 18:18–21:58 (12) PGR |
| 40 | Limerick | IRE | 19:39–22:06 (10) Irish | — |
| 41 | Clonmel | IRE | — | 19:30–21:45 (10) Irish Results |
| 42 | Cork | IRE | 19:55–22:14 (10) Irish | 19:57–20:13 (2) Irish Results; 19:42–22:05 (10) Irish Results |
| 45 | Dundalk | IRE | 19:50–21:50 (9) Irish | 20:50–22:14 (8) Irish Results |
| 49 | Galway | IRE | 19:50–22:00 (8) Irish | 19:51–21:31 (7) SIS; 21:50–21:50 (1) Irish Results |
| 50 | Kilkenny | IRE | — | 19:30–21:30 (10) Irish Results |
| 51 | Lifford | IRE | 19:45–22:45 (13) Irish | — |
| 53 | Mullingar | IRE | 19:50–22:03 (8) Irish | 11:13–13:12 (8) SIS |
| 55 | Newbridge | IRE | — | 20:00–22:06 (8) Irish Results |
| 56 | Thurles | IRE | 19:00–20:45 (8) SIS | — |
| 57 | Tralee | IRE | 19:46–22:01 (10) Irish | 19:46–22:16 (11) Irish Results |
| 58 | Waterford | IRE | 19:50–22:14 (9) Irish | — |
| 59 | Youghal | IRE | 13:49–15:53 (8) SIS | — |
| 61 | Sunderland | GB | — | 18:23–22:03 (12) PGR |
| 66 | Doncaster | GB | 10:32–13:03 (10) SIS; 18:11–20:34 (9) SIS | — |
| 69 | Harlow | GB | — | 18:11–21:09 (11) SIS; 10:32–14:11 (14) SIS |
| 70 | Central Park | GB | 17:30–21:30 (13) PGR | 11:09–14:14 (12) PGR |
| 76 | Kinsley | GB | — | 14:29–17:18 (10) PGR |
| 86 | Star Pelaw | GB | 17:47–21:31 (14) SIS | 14:26–16:18 (7) SIS |
| 98 | Towcester | GB | 14:18–17:55 (12) PGR | 14:23–17:49 (12) PGR |
| 99 | Dunstall Park | GB | 18:20–21:54 (12) PGR | — |

## Apêndice B — Grades (`raceGrade`), contagem de corridas

| Grade | Programação GB | Programação IRE | Resultados GB | Resultados IRE |
|---|---|---|---|---|
| `A1` | 7 | 10 | 4 | 7 |
| `A2` | 7 | 10 | 10 | 6 |
| `A3` | 7 | 17 | 7 | 16 |
| `A4` | 9 | 14 | 8 | 8 |
| `A5` | 11 | 7 | 8 | 8 |
| `A6` | 7 | 4 | 10 | 3 |
| `A7` | 3 | 3 | 17 | 4 |
| `A8` | 7 | 3 | 5 | 0 |
| `A9` | 5 | 0 | 0 | 0 |
| `A10` | 3 | 0 | 1 | 0 |
| `A11` | 2 | 0 | 0 | 0 |
| `A12` | 1 | 0 | 0 | 0 |
| `B1` | 2 | 0 | 0 | 0 |
| `B2` | 2 | 0 | 1 | 0 |
| `B3` | 1 | 0 | 0 | 0 |
| `B4` | 1 | 0 | 1 | 0 |
| `B5` | 1 | 0 | 1 | 0 |
| `D1` | 2 | 0 | 3 | 0 |
| `D2` | 6 | 0 | 5 | 0 |
| `D3` | 8 | 0 | 11 | 1 |
| `D4` | 7 | 1 | 9 | 0 |
| `D5` | 2 | 0 | 15 | 0 |
| `HP` | 4 | 0 | 7 | 0 |
| `IV` | 0 | 0 | 2 | 0 |
| `KS` | 16 | 0 | 0 | 0 |
| `ON2` | 0 | 6 | 0 | 7 |
| `ON3` | 0 | 7 | 0 | 2 |
| `OR` | 23 | 19 | 9 | 12 |
| `OR1` | 6 | 0 | 0 | 0 |
| `OR3` | 6 | 0 | 3 | 0 |
| `S1` | 1 | 2 | 0 | 1 |
| `S2` | 2 | 0 | 1 | 3 |
| `S3` | 1 | 0 | 0 | 1 |
| `S4` | 2 | 2 | 0 | 0 |
| `S5` | 0 | 0 | 0 | 1 |
| `S6` | 0 | 0 | 0 | 2 |
| `S7` | 0 | 0 | 0 | 3 |

`gradeDescription` (resultados) = `raceGrade` em 223/223 e 22/22. Significado das letras (**inferência**): `A` distância padrão, `B` padrão alternativa, `D` sprint, `S` stayers, `OR` open race (com subníveis `OR1`, `OR3`), `ON` open/novice irlandês, `HP` handicap, `KS` e `IV` não identificados.

## Apêndice C — Distâncias (metros), contagem de corridas

| Metros | Programação GB | Programação IRE | Resultados GB | Resultados IRE | Jardas equivalentes (só IRE; m = round(jd×0,9144)) |
|---|---|---|---|---|---|
| 238 | 0 | 0 | 15 | 0 | — |
| 245 | 4 | 0 | 4 | 0 | — |
| 261 | 0 | 0 | 2 | 0 | — |
| 264 | 7 | 0 | 0 | 0 | — |
| 268 | 0 | 0 | 3 | 0 | — |
| 270 | 7 | 0 | 6 | 0 | — |
| 274 | 0 | 0 | 0 | 3 | 300 |
| 275 | 8 | 0 | 0 | 0 | — |
| 277 | 6 | 0 | 7 | 0 | — |
| 280 | 3 | 0 | 4 | 0 | — |
| 285 | 2 | 0 | 0 | 0 | — |
| 290 | 0 | 0 | 1 | 0 | — |
| 297 | 0 | 5 | 0 | 3 | 325 |
| 302 | 0 | 1 | 0 | 1 | 330 |
| 305 | 0 | 0 | 2 | 0 | — |
| 320 | 0 | 5 | 0 | 3 | 350 |
| 366 | 0 | 2 | 0 | 5 | 400 |
| 400 | 19 | 0 | 7 | 0 | — |
| 415 | 0 | 0 | 10 | 0 | — |
| 435 | 8 | 0 | 3 | 0 | — |
| 450 | 5 | 0 | 10 | 0 | — |
| 457 | 0 | 0 | 0 | 1 | 500 |
| 460 | 4 | 0 | 2 | 0 | — |
| 462 | 7 | 0 | 7 | 0 | — |
| 480 | 33 | 78 | 11 | 60 | 525 |
| 483 | 6 | 0 | 0 | 0 | — |
| 491 | 8 | 0 | 5 | 0 | — |
| 500 | 13 | 0 | 32 | 0 | — |
| 503 | 0 | 6 | 0 | 1 | 550 |
| 515 | 6 | 0 | 0 | 0 | — |
| 521 | 0 | 0 | 0 | 3 | 570 |
| 526 | 0 | 2 | 0 | 1 | 575 |
| 549 | 0 | 3 | 0 | 1 | 600 |
| 575 | 5 | 0 | 4 | 0 | — |
| 590 | 2 | 0 | 0 | 0 | — |
| 630 | 3 | 0 | 0 | 0 | — |
| 640 | 1 | 0 | 1 | 0 | — |
| 659 | 1 | 0 | 0 | 0 | — |
| 664 | 1 | 0 | 0 | 0 | — |
| 668 | 0 | 1 | 0 | 0 | 730 |
| 680 | 0 | 0 | 1 | 0 | — |
| 686 | 0 | 1 | 0 | 3 | 750 |
| 695 | 2 | 0 | 0 | 0 | — |
| 712 | 1 | 0 | 0 | 0 | — |
| 750 | 0 | 0 | 1 | 0 | — |
| 777 | 0 | 1 | 0 | 0 | 850 |

## Apêndice D — Programação de 2026-11-28: as 25 reuniões

| # | track_id | Pista | title | Categoria (flag) | tvShortName | actBagsCde | País | firstRace | lastRace | Corridas | raceIds (ordem de corrida) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 | 70 | Central Park | Mixed Races | isBAGS | PGR | B | GB | 17:30 | 21:30 | 13 | 2236986–2236998 |
| 1 | 42 | Cork | Mixed Races | isIrish | '' | N | IRE | 19:55 | 22:14 | 10 | 2237377–2237386 |
| 2 | 66 | Doncaster | Graded Races | isSIS | SIS | S | GB | 10:32 | 13:03 | 10 | 2237325–2237334 |
| 3 | 66 | Doncaster | Graded Races | isSIS | SIS | S | GB | 18:11 | 20:34 | 9 | 2237225–2237233 |
| 4 | 45 | Dundalk | Mixed Races | isIrish | '' | N | IRE | 19:50 | 21:50 | 9 | 2237388–2237396 |
| 5 | 99 | Dunstall Park | Graded Races | isBAGS | PGR | B | GB | 18:20 | 21:54 | 12 | 2237489–2237500 |
| 6 | 49 | Galway | Graded Races | isIrish | '' | N | IRE | 19:50 | 22:00 | 8 | 2237078–2237085 |
| 7 | 5 | Hove | Open Races | isBAGS | PGR | B | GB | 18:06 | 21:46 | 12 | 2236757–2236768 |
| 8 | 51 | Lifford | Mixed Races | isIrish | '' | N | IRE | 19:45 | 22:45 | 13 | 2237397–2237409 |
| 9 | 40 | Limerick | Graded Races | isIrish | '' | N | IRE | 19:39 | 22:06 | 10 | 2237086–2237095 |
| 10 | 4 | Monmore | Graded Races | isBAGS | PGR | B | GB | 11:01 | 14:07 | 12 | 2237169–2237180 |
| 11 | 4 | Monmore | Mixed Races | isBAGS | PGR | B | GB | 18:14 | 21:50 | 12 | 2237478–2237484, 2236542, 2237485–2237488 |
| 12 | 53 | Mullingar | Graded Races | isIrish | '' | N | IRE | 19:50 | 22:03 | 8 | 2237410–2237417 |
| 13 | 6 | Newcastle | Graded Races | isBAGS | PGR | B | GB | 14:28 | 18:01 | 12 | 2237540–2237551 |
| 14 | 11 | Romford | Graded Races | isBAGS | PGR | B | GB | 11:09 | 14:14 | 12 | 2237258–2237269 |
| 15 | 11 | Romford | Graded Races | isBAGS | PGR | B | GB | 18:42 | 22:20 | 12 | 2237270–2237281 |
| 16 | 34 | Sheffield | Graded Races | isProvincial | '' | N | GB | 19:30 | 22:03 | 10 | 2237234–2237243 |
| 17 | 21 | Shelbourne Park | Open Races | isIrish | '' | N | IRE | 19:34 | 22:24 | 12 | 2237096–2237107 |
| 18 | 86 | Star Pelaw | Mixed Races | isSIS | SIS | S | GB | 17:47 | 21:31 | 14 | 2237244–2237257 |
| 19 | 56 | Thurles | Mixed Races | isSIS | SIS | S | IRE | 19:00 | 20:45 | 8 | 2237505–2237512 |
| 20 | 98 | Towcester | Graded Races | isBAGS | PGR | B | GB | 14:18 | 17:55 | 12 | 2237306–2237317 |
| 21 | 57 | Tralee | Graded Races | isIrish | '' | N | IRE | 19:46 | 22:01 | 10 | 2237419–2237428 |
| 22 | 58 | Waterford | Mixed Races | isIrish | '' | N | IRE | 19:50 | 22:14 | 9 | 2237430–2237438 |
| 23 | 16 | Yarmouth | Graded Races | isBAGS | PGR | B | GB | 19:08 | 21:48 | 10 | 2237151–2237154, 2236977–2236980, 2237155–2237156 |
| 24 | 59 | Youghal | Graded Races | isSIS | SIS | S | IRE | 13:49 | 15:53 | 8 | 2237440–2237447 |

## Apêndice E — Lista de resultados de 2026-11-27: as 23 reuniões

| Grupo | track_id | Pista | title | title_test | País | actBagsCde | firstRace | lastRace | racesCount | resultsCount | status das corridas | raceIds |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 PGR | 11 | Romford | Open Races | OR,OR3 | GB | B | 18:33 | 22:13 | 12 | 12 | R×12 | 2236781–2236792 |
| 1 PGR | 61 | Sunderland | Graded Races | A2,HP,A6,A3,IV,A4,A7,A5,D3,A1 | GB | B | 18:23 | 22:03 | 12 | 12 | R×12 | 2236999–2237010 |
| 1 PGR | 34 | Sheffield | Graded Races | D5,A2,D4,A6,A3,D3,HP,A7,A4,D2 | GB | B | 18:18 | 21:58 | 12 | 12 | R×12 | 2237182–2237193 |
| 1 PGR | 33 | Nottingham | Graded Races | A2,A4,B2,A3,A5,HP,A7,S2,A6,D3,D4 | GB | B | 18:08 | 21:48 | 12 | 12 | R×12 | 2236720–2236731 |
| 1 PGR | 6 | Newcastle | Graded Races | A2,HP,D3,A6,A3,A8,A7 | GB | B | 14:36 | 18:02 | 12 | 12 | R×12 | 2237194–2237205 |
| 1 PGR | 76 | Kinsley | Graded Races | A4,A7,D3,A8,D2,A6,D4,A5 | GB | B | 14:29 | 17:18 | 10 | 10 | R×10 | 2237122–2237131 |
| 1 PGR | 98 | Towcester | Graded Races | D5,A7,B4,A8,D2,A6,D3,B5,D4,D1,A5 | GB | B | 14:23 | 17:49 | 12 | 12 | R×12 | 2237213–2237224 |
| 1 PGR | 70 | Central Park | Graded Races | D4,A1,A4,D1,A5,D2,A3,D3,A2,D5 | GB | B | 11:09 | 14:14 | 12 | 12 | R×12 | 2236881–2236892 |
| 1 PGR | 5 | Hove | Graded Races | A10,A7,A2,A3,A6,A4,A5,A1 | GB | B | 11:01 | 14:07 | 12 | 12 | R×12 | 2237139–2237150 |
| 2 SIS | 49 | Galway | Graded Races | A7,S7,A6,S6,A5,A3,A2 | IRE | S | 19:51 | 21:31 | 7 | 7 | P×7 | 2237037–2237043 |
| 2 SIS | 21 | Shelbourne Park | Mixed Races | A3,A2,OR,A1 | IRE | S | 19:34 | 21:54 | 10 | 10 | P×4 R×6 | 2236341–2236342, 2236496–2236497, 2236574–2236576, 2237063–2237065 |
| 2 SIS | 69 | Harlow | Graded Races | D5,A7,D4,D3,A5 | GB | S | 18:11 | 21:09 | 11 | 11 | P×11 | 2236943–2236953 |
| 2 SIS | 86 | Star Pelaw | Graded Races | A2,D4,D1,HP,A1,D5,D2 | GB | S | 14:26 | 16:18 | 7 | 7 | P×7 | 2237206–2237212 |
| 2 SIS | 53 | Mullingar | Graded Races | A5,A6,A3,A4,A7 | IRE | S | 11:13 | 13:12 | 8 | 8 | P×8 | 2237368–2237375 |
| 2 SIS | 69 | Harlow | Graded Races | A7,D5,D3,D4,A6 | GB | S | 10:32 | 14:11 | 14 | 14 | P×14 | 2236929–2236942 |
| 5 Irish Results | 45 | Dundalk | Mixed Races | ON2,S5,A3,S7,S2,S1,OR,A5 | IRE | N | 20:50 | 22:14 | 8 | 8 | P×7 R×1 | 2237029–2237036 |
| 5 Irish Results | 55 | Newbridge | Graded Races | S6,A3,S2,A2 | IRE | N | 20:00 | 22:06 | 8 | 8 | P×8 | 2237055–2237062 |
| 5 Irish Results | 49 | Galway | Graded Races | A5 | IRE | N | 21:50 | 21:50 | 1 | 1 | P×1 | 2237044 |
| 5 Irish Results | 42 | Cork | Graded Races | ON2,ON3 | IRE | N | 19:57 | 20:13 | 2 | 0 | O×2 | 2236491–2236492 |
| 5 Irish Results | 57 | Tralee | Mixed Races | A5,A4,OR,A1,A2,A3 | IRE | N | 19:46 | 22:16 | 11 | 11 | P×8 R×3 | 2237066–2237076 |
| 5 Irish Results | 42 | Cork | Graded Races | ON2,ON3,A7,D3,A4,S2,A3 | IRE | N | 19:42 | 22:05 | 10 | 10 | P×10 | 2236490–2236492, 2237022–2237028 |
| 5 Irish Results | 50 | Kilkenny | Graded Races | A7,A5,A6,A4,A3,A1,A2 | IRE | N | 19:30 | 21:30 | 10 | 10 | P×10 | 2236494, 2237046–2237054 |
| 5 Irish Results | 41 | Clonmel | Mixed Races | ON2,S7,A4,OR,S3,A2,A5 | IRE | N | 19:30 | 21:45 | 10 | 10 | P×8 R×2 | 2237011–2237020 |

## Apêndice F — Corridas das duas reuniões com resultado (versão lite)

Central Park, GB, BAGS (c003):

| # | raceId | hora | status | grade | dist | going | prêmio | título | top-3 (pos-trap nome SP fav dist) | winnersTimeS | forecast | tricast |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 2236881 | 11:09 | R | D4 | 277 | -10 | 105.00 | Race 1 | 1-T6 Queen Athena 11/10 F; 2-T1 Scilly Paris 9/4 [1/2]; 3-T4 Snodland Sniper 7/2 [2 1/2] | 17.01 | 6-1 4.57 | 6-1-4 8.70 |
| 2 | 2236882 | 11:27 | R | A1 | 491 | -20 | 210.00 | Race 2 | 1-T3 Ballymac Pyramid 3/1; 2-T1 Burgess Sailor 5/2 J [5 3/4]; 3-T6 Harriestown Lee 6/1 [shd] | 29.66 | 3-1 12.68 | 3-1-6 44.55 |
| 3 | 2236883 | 11:43 | R | D4 | 277 | -10 | 105.00 | Race 3 | 1-T4 Darley Devaletta 9/4; 2-T6 Hollyoak Dally 7/2 [nk]; 3-T3 Eire Jeff 11/8 F [shd] | 17.21 | 4-6 12.50 | 4-6-3 20.23 |
| 4 | 2236884 | 12:01 | R | A4 | 491 | -20 | 150.00 | Race 4 | 1-T6 Notorious Sue 7/2; 2-T2 Russmur Dancer 7/2 [7 1/4]; 3-T5 Aghaburren Pete 6/4 F [hd] | 29.78 | 6-2 19.70 | ausente |
| 5 | 2236885 | 12:18 | R | D1 | 277 | -10 | 155.00 | Race 5 | 1-T2 Drumdoit Dorgu 5/2; 2-T1 Scilly Grace 9/2 [1/2]; 3-T6 Earls Diamond 2/1 F [2 1/4] | 16.79 | 2-1 14.80 | 2-1-6 30.92 |
| 6 | 2236886 | 12:34 | R | A5 | 491 | -20 | 145.00 | Race 6 | 1-T6 Hollyhill Melody 7/2; 2-T3 Hollyoak Prince 6/4 F [3/4]; 3-T2 Hollyoak Ronald 5/2 [hd] | 30.79 | 6-3 12.37 | 6-3-2 24.55 |
| 7 | 2236887 | 12:51 | R | D2 | 277 | -10 | 130.00 | Race 7 | 1-T4 Front Dilemma 6/1; 2-T5 Catunda Flo 9/1 [2 1/2]; 3-T2 Bumble Brie 2/1 F [2] | 16.74 | 4-5 63.72 | 4-5-2 157.42 |
| 8 | 2236888 | 13:08 | R | A3 | 491 | -20 | 160.00 | Race 8 | 1-T6 Drombeg Jacob 4/5 F; 2-T1 Swift Paxton 7/1 [shd]; 3-T3 Dapper Beth 15/8 [1/2] | 29.93 | 6-1 9.78 | 6-1-3 15.30 |
| 9 | 2236889 | 13:26 | R | D3 | 277 | -10 | 105.00 | Race 9 | 1-T4 Scary Moll Dolls 8/1; 2-T3 Pearces Rose 5/1 [1/2]; 3-T2 Barnfield Honey 7/1 [2] | 16.95 | 4-3 58.44 | 4-3-2 252.29 |
| 10 | 2236890 | 13:42 | R | A2 | 491 | -20 | 170.00 | Race 10 | 1-T6 Devonshire Ace 7/2; 2-T2 Beach Bonzo 5/2 [1 1/4]; 3-T4 Beach Time 10/3 [1/2] | 29.72 | 6-2 16.42 | 6-2-4 43.32 |
| 11 | 2236891 | 13:59 | R | D3 | 277 | -10 | 105.00 | Race 11 | 1-T3 Hollyoak Stormzy 6/1; 2-T4 Pearces Bluebell 9/4 [3]; 3-T2 Russmur Sabbath 8/1 [4 3/4] | 16.58 | 3-4 26.87 | 3-4-2 114.46 |
| 12 | 2236892 | 14:14 | R | D5 | 277 | -10 | 105.00 | Race 12 | 1-T4 Hollyoak Peace 11/8 F; 2-T2 Dunbolg Stream 7/1 [nk]; 3-T6 Closed Route 4/1 [shd] | 17.49 | 4-2 14.13 | 4-2-6 39.75 |

Shelbourne Park, IRE, SIS (c051):

| # | raceId | hora | status | grade | dist | going | prêmio | título | top-3 (pos-trap nome SP fav dist) | winnersTimeS | forecast | tricast |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 2236341 | 19:34 | P | A3 | 480 | 0 | 2000.00 | Race 1 | 1-T3 Beranmays Blue Evs F; 2-T2 Elles Granda 4/1 [5]; 3-T1 Running Saint 5/1 [2 1/2] | 28.12 | ausente | ausente |
| 2 | 2236342 | 19:48 | P | A3 | 480 | 0 | 2000.00 | Race 2 | 1-T6 Tollstone Flash 7/2; 2-T4 No Other Way 13/8 F [3 1/2]; 3-T3 Selomie 9/2 [2 1/2] | 28.71 | 6-4 13.44 | 6-4-3 40.04 |
| 3 | 2236496 | 20:03 | P | A2 | 480 | 0 | 2000.00 | Race 3 | 1-T4 King Urban 2/1; 2-T1 Fercullen Ryan 100/30 [2 1/2]; 3-T6 Highview Mike 14/1 [4 1/2] | 28.50 | 4-1 11.61 | 4-1-6 61.46 |
| 4 | 2236497 | 20:18 | R | OR | 480 | 0 | 1000.00 | Winter Racing Festival On Sis A0 525 | 1-T1 Fancy Fada 4/1; 2-T5 Droopys Mezza 15/8 F [1/2]; 3-T4 Ballymac Jayah 5/1 [2]; N-T6 Gallant Captain (sem SP) | 28.58 | 1-5 15.74 | 1-5-4 48.59 |
| 5 | 2236574 | 20:32 | R | OR | 480 | 0 | 2250.00 | Winter Racing Festival A0 525 Final | 1-T2 Hackney Plan 3/1; 2-T5 Text Amiright 3/1 [2]; 3-T3 Jacktavern Romeo 11/2 [2] | 28.39 | 2-5 15.81 | 2-5-3 53.65 |
| 6 | 2236575 | 20:48 | P | A1 | 503 | 0 | 2000.00 | Race 6 | 1-T2 Ashwood Ozzy 6/4 J; 2-T6 Faypoint Buzz 6/4 J [1/2]; 3-T1 Ballyhoe Merl 7/2 [1/2] | 30.17 | 2-6 5.00 | 2-6-1 10.72 |
| 7 | 2236576 | 21:06 | R | OR | 686 | 0 | 1000.00 | Winter Racing Festival Novice 750 | 1-T2 Klassy Katie 7/1; 2-T5 Uncle Keith 11/10 F [nk]; 3-T4 Clashroe Ted 7/1 [1 1/2] | 42.19 | 2-5 23.92 | 2-5-4 84.66 |
| 8 | 2237063 | 21:24 | R | OR | 480 | 0 | 2250.00 | Winter Racing Festival A0 Bitch 525 Final | 1-T1 Droopys Honor 13/8 F; 2-T2 Ballymac Jetaway 11/2 [1 1/2]; 3-T4 Clonbrien Taylor 5/1 [3] | 28.31 | 1-2 10.48 | 1-2-4 33.07 |
| 9 | 2237064 | 21:40 | R | OR | 549 | 0 | 2250.00 | Winter Racing Festival A0/A1 600 Final | 1-T4 Outlaw Oscar 11/2; 2-T3 Droopys Winsome 4/5 F [3/4]; 3-T1 Zippy Major 7/1 [2] | 32.78 | 4-3 14.57 | 4-3-1 45.76 |
| 10 | 2237065 | 21:54 | R | OR | 480 | 0 | 1500.00 | Good Night And Safe Home Aa0 525 | 1-T2 Connemara Lady 4/1; 2-T3 Swords Style 5/6 F [1 1/2]; 3-T6 Drumdoit Audrey 12/1 [4 1/2] | 28.23 | 2-3 10.18 | 2-3-6 41.67 |

## Apêndice G — Registros de exemplo (reais)

Reunião da programação (`list.items[0]`, corridas omitidas):

```json
{
 "track_id": "70",
 "track": "Central Park",
 "meeting_abandoned": 0,
 "debug": true,
 "tv_id": "",
 "tv_name": "",
 "title": "Mixed Races",
 "tvShortName": "PGR",
 "firstRace": "2026-11-28 17:30",
 "lastRace": "2026-11-28 21:30",
 "isSkyTv": "",
 "isGreyhoundTv": "",
 "isTurfTv": "",
 "isAtTheRacesTv": "",
 "isBAGS": "1",
 "isSIS": "",
 "isNonBagsSis": "",
 "isProvincial": "",
 "isIrish": "",
 "isNonBetting": "",
 "allCardsFinal": "1",
 "bestBet": null,
 "nextBestBet": null,
 "races": [
  "… 13 corridas …"
 ],
 "racesCount": 13
}
```

Corrida da programação com seleção (`list.items[7].races[0]`, Hove):

```json
{
 "trackId": "5",
 "trackShortName": "",
 "trackName": "HOVE",
 "trackCde": "",
 "raceId": "2236757",
 "raceDate": "2026-11-28 18:06",
 "sortBagsCde": "99",
 "showMeeting": "N",
 "actBagsCde": "B",
 "raceStatus": "O",
 "raceTitle": "Coral 500 Winner Of One - Div",
 "distance": "500m",
 "raceGrade": "OR",
 "country": "GB",
 "raceType": "F",
 "raceStartedDatetime": "",
 "tvId": "",
 "tvName": "",
 "prizeSterling": 300,
 "bestBet": "",
 "dogTrap": "4",
 "dogId": "600350",
 "dogName": "Epic Poppy",
 "selectionStrength": "2",
 "clipId": "",
 "starsQty": "",
 "gradeTitle": "Open Race",
 "distanceTitle": "500m"
}
```

Reunião da lista de resultados (corridas omitidas):

```json
{
 "races": [
  "… 12 corridas …"
 ],
 "title": "Open Races",
 "title_test": "OR,OR3",
 "trackShortName": null,
 "track": "Romford",
 "track_id": "11",
 "firstRace": "2026-11-27 18:33",
 "lastRace": "2026-11-27 22:13",
 "meeting_abandoned": 0,
 "racesCount": 12,
 "racesIds": [
  "2236781",
  "2236782",
  "2236783",
  "2236784",
  "2236785",
  "2236786",
  "2236787",
  "2236788",
  "2236789",
  "2236790",
  "2236791",
  "2236792"
 ],
 "tv_id": "",
 "tv_name": "",
 "resultsCount": 12,
 "resultsTotal": 12
}
```

Corrida da lista de resultados:

```json
{
 "actBagsCde": "B",
 "clipId": "-1",
 "comments": "",
 "country": "GB",
 "distance": "400",
 "endSec": "",
 "goTypeNum": "",
 "gradeDescription": "OR",
 "rTime": "2026-11-27 18:33",
 "raceDate": "2026-11-27 18:33",
 "raceGrade": "OR",
 "raceId": "2236781",
 "racePrize": 300,
 "raceStartedDatetime": "2026-11-27 18:33",
 "raceStatus": "R",
 "raceTitle": "Romford Rewind Stakes",
 "raceType": "F",
 "startSec": "",
 "status": "R",
 "time": "2026-11-27 18:33",
 "trackId": "11",
 "trackName": "ROMFORD",
 "trackShortName": "",
 "tvId": "",
 "tvName": "",
 "videoid": "-1"
}
```

Corrida na resposta da página da corrida (`list.track.races[0]` de c004; URL de vídeo omitida):

```json
{
 "raceId": "2236881",
 "rTime": "2026-11-27 11:09",
 "raceDate": "2026-11-27 11:09",
 "goTypeNum": "-10",
 "distance": "277",
 "raceTitle": "Race 1",
 "raceType": "F",
 "raceStatus": "R",
 "actBagsCde": "B",
 "trackName": "CENTRAL PARK",
 "trackShortName": "",
 "trackId": "70",
 "country": "GB",
 "racePrize": "105.00",
 "gradeDescription": "D4",
 "raceGrade": "D4",
 "time": "2026-11-27 11:09",
 "raceStartedDatetime": "2026-11-27 11:09",
 "comments": "",
 "tvId": "",
 "tvName": "",
 "status": "R",
 "videoid": "1601677",
 "tVProvider": "Perform",
 "isActiveVideo": true,
 "raceReplayVideoUrl": "ATR Replay",
 "raceReplayFileName": "https%3A%2F%2F…(URL tokenizada omitida)",
 "raceReplayATR": true,
 "clipId": "1601677",
 "startSec": "0",
 "endSec": "1",
 "debug": true,
 "platform": "unknown"
}
```

Linha LITE (c003, corrida 2236881, 1º colocado):

```json
{
 "raceId": "2236881",
 "position": "1",
 "trap": "6",
 "resultHandicap": "",
 "name": "Queen Athena",
 "dogSex": "",
 "dogDateOfBirth": "",
 "dogSire": "",
 "dogDam": "",
 "msgTimeOff": "2026-11-27 11:09",
 "status": "1",
 "reservename": "",
 "dogId": "602623",
 "reserveDogId": "",
 "comment": "",
 "withdrawreason": "",
 "calcRTimeS": "",
 "dogColor": "",
 "fract": "11/10",
 "trainer": "",
 "favFlag": "F",
 "rpDistDesc": "",
 "splitTime": "",
 "winnersTimeS": "17.01",
 "raceStatus": "R",
 "rStatusCde": "R",
 "finalROutcomeId": "1",
 "reserveYn": "",
 "isNonRunner": "0",
 "isReserved": "0",
 "videoid": "1601677"
}
```

A mesma linha na versão COMPLETA (c004):

```json
{
 "raceId": "2236881",
 "position": "1",
 "trap": "6",
 "resultHandicap": "",
 "name": "Queen Athena",
 "dogSex": "B",
 "dogDateOfBirth": "2025-06-22 06:00",
 "dogSire": "DROOPYS FLYTLINE",
 "dogDam": "QUEEN JONI",
 "msgTimeOff": "2026-11-27 11:09",
 "status": "1",
 "reservename": "",
 "dogId": "602623",
 "reserveDogId": "",
 "comment": "wide, led first",
 "withdrawreason": "Wide,Ld1",
 "calcRTimeS": 17.01,
 "dogColor": "bk",
 "fract": "11/10",
 "trainer": "B O'Sullivan",
 "favFlag": "F",
 "rpDistDesc": "",
 "splitTime": "",
 "winnersTimeS": "17.01",
 "raceStatus": "R",
 "rStatusCde": "R",
 "finalROutcomeId": "1",
 "reserveYn": "",
 "isNonRunner": "0",
 "isReserved": "0",
 "videoid": "1601677"
}
```

Não corredor (c051, corrida 2236497):

```json
{
 "raceId": "2236497",
 "position": "N",
 "trap": "6",
 "resultHandicap": "",
 "name": "Gallant Captain",
 "dogSex": "",
 "dogDateOfBirth": "",
 "dogSire": "",
 "dogDam": "",
 "msgTimeOff": "2026-11-27 20:18",
 "status": "N",
 "reservename": "",
 "dogId": "593414",
 "reserveDogId": "",
 "comment": "",
 "withdrawreason": "",
 "calcRTimeS": "",
 "dogColor": "",
 "fract": "",
 "trainer": "J McGee",
 "favFlag": "",
 "rpDistDesc": "",
 "splitTime": "",
 "winnersTimeS": "28.58",
 "raceStatus": "R",
 "rStatusCde": "R",
 "finalROutcomeId": "N",
 "reserveYn": "",
 "isNonRunner": "1",
 "isReserved": "0",
 "videoid": "",
 "isVacant": "0"
}
```
