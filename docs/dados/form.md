# ESQUEMA — bloco `form` (aba Form de uma corrida)

Rota `/card/blocks.sd` com `params.tab == "form"`. Cada resposta traz os cães de UMA corrida futura e, para cada cão, as suas últimas corridas/trials ("linhas de forma").

## 0. Base empírica e convenções

- **Amostra**: 17 capturas (15 de pistas GB: 12 Monmore, 1 Hove, 1 Central Park, 1 Dunstall Park; 2 IRE: Shelbourne Park, Limerick), todas de corridas de 2026-11-28, capturadas na véspera (data de modificação dos arquivos: 2026-11-27). **93 cães** (81 em cards GB, 12 em cards IRE) e **478 linhas de forma** (424 em pistas GB, 54 em pistas IRE).
- "N de M" = contagem observada nos arquivos. O que não foi observado é dito como "não observado" (não como "não existe").
- "N distintos" conta também o valor vazio/nulo quando ele ocorre. `valor`×N = N ocorrências.
- **inferência** = significado vindo de conhecimento de domínio (corridas de galgos), não demonstrável só com os dados.
- "País da linha" não é um campo: foi derivado de `trackId` usando o campo `country` dos blocos meeting/results das mesmas capturas (IRE = 21, 40, 41, 42, 45, 49, 50, 51, 53, 55, 56, 57, 58, 59). A pista 73 (Valley) não aparece nesses blocos: GB por inferência.
- Entidades HTML aparecem neste documento sempre dentro de código (`&frac12`) para não serem renderizadas.
- Scripts que produziram cada número: Anexo B. Regras de parsing executáveis: `normaliza_form_ref.js` (0 falhas nas 478 linhas).

## 1. Invólucro e estrutura

```
arquivo  = { rota, params, hash, status, corpo }          // corpo é STRING com JSON (pode vir "")
corpo    = { "card-header": {...}, "card-title": {...}, "card-tabs": {...},
             "form": { "dogs": [ CAO, ... ] } }
CAO      = { 28 campos escalares, "forms": [ LINHA, ... ] }   // 29 chaves
LINHA    = { 32 campos escalares }
```

| Fato | Evidência |
|---|---|
| `status` 200 e `corpo` não vazio | 17 de 17 (em outras rotas das capturas há `corpo == ""` com status 200: 3 de 59 arquivos) |
| Chaves de topo do corpo | exatamente `card-header`, `card-title`, `card-tabs`, `form` em 17 de 17. `card-pager` é pedido em `params.blocks` e **nunca** volta (0 de 17) |
| `form` | objeto com a única chave `dogs` (17 de 17) |
| `form.dogs` | array ordenado por `trapNum` crescente (17 de 17); 6 itens em 8 arquivos, 5 itens em 9 |
| Chaves dos cães | as mesmas 29 chaves nos 93 cães (1 único conjunto) |
| Chaves das linhas | as mesmas 32 chaves nas 478 linhas (1 único conjunto). Não há chave opcional: ausência é `""`, `null`, `"0.00"`, `"0.0"` ou `"0"` |
| `params.track_id` | opcional: 1 arquivo (b003) foi pedido sem `track_id` e voltou com a mesma estrutura |
| Um cão por arquivo | os 93 `dogId` são distintos; nenhum cão aparece em 2 arquivos |

Campos de contexto (fora do escopo, mas necessários para interpretar o bloco): `card-tabs.trackId` (string), `card-tabs.distance` (string `"480"`; em `card-title.distance` é número `480`), `card-tabs.country` (`"GB"` ou `"IRE"`), `card-tabs.raceDate` (`"2026-11-28 11:01"`), `card-tabs.raceGrade` (`"A10"`), `card-title.raceDatetime` (epoch em string; `"1795863660"` = 2026-11-28T11:01Z).

### 1.1 Exemplos reais (verbatim das capturas; os comentários `//` são deste documento)

```jsonc
// cabeçalho do cão (arquivo b003, trap 1) — `forms` omitido
{"bestTimeGrade": "A10", "bestTimeGradeDate": "31Oct26", "birthMonYY": "Jun24", "brt": "30.32", "chanceOfWin": "", "dam": "Lady Cleopatra", "dateOfBirth": "27Jun24", "dateOfSeason": "", "diffusionName": "FREYAS_FANCY", "dogColor": "BD", "dogId": "599494", "dogName": "Freyas Fancy", "dogSex": "B", "forecast": "10/1", "forecastComment": "Expecting big odds but may not be totally out of it", "handicapMetre": "", "isVacant": false, "nonRunner": "Y", "reserved": "", "shortForm": "", "sire": "Kilara Icon", "spotlightComment": "", "topSpeed": "81", "trackId": "4", "trainerLocation": "Monmore", "trainerName": "P Curtin", "trapNum": "1", "wideYn": ""}
// linha de corrida, não-vencedor (5º): by = distância ao vencedor; otherDogName = vencedor
{"bndPos": "2123", "by": "11&frac12", "calcRTimes": "30.68", "clipId": "", "closeUpCmnt": "Rls,Ld1-1/2,Crd3/4&4", "handicapMetre": "", "distanceTitle": "480m", "goingType": "-40", "gradeCde": "A10", "oddsDesc": "18/1", "otherDHandicapMetre": "", "otherDTxt": "Oreillys Ralph", "otherDogId": 600313, "otherDogName": "Oreillys Ralph", "outcomeDesc": "5th", "rOutcomeId": "5", "raceGradeId": "15", "raceId": 2235861, "raceTime": "2026-11-21 11:01", "raceTitle": null, "resultDate": "21Nov26", "resultsAvailable": 1, "sectionalTime": "4.65", "shortTracName": "Monmr", "trackId": "4", "trackName": "MONMORE", "trap": "2", "trialFlag": "NT", "typeCde": "F", "videoid": "", "weight": "27.6", "winnersTimeS": "30.16"}
// linha de corrida, vencedor: by = vantagem sobre o 2º; otherDogName = 2º colocado
{"bndPos": "1111", "by": "shd", "calcRTimes": "29.70", "clipId": "", "closeUpCmnt": "QAw,Mid,HldOn", "handicapMetre": "", "distanceTitle": "480m", "goingType": "N", "gradeCde": "A10", "oddsDesc": "11/4", "otherDHandicapMetre": "", "otherDTxt": "Final Episode", "otherDogId": 593249, "otherDogName": "Final Episode", "outcomeDesc": "1st", "rOutcomeId": "1", "raceGradeId": "15", "raceId": 2233342, "raceTime": "2026-11-07 11:19", "raceTitle": null, "resultDate": "07Nov26", "resultsAvailable": 1, "sectionalTime": "4.49", "shortTracName": "Monmr", "trackId": "4", "trackName": "MONMORE", "trap": "4", "trialFlag": "NT", "typeCde": "F", "videoid": "", "weight": "38.7", "winnersTimeS": "29.70"}
// sprint (264 m): bndPos com hífens, sectionalTime vazio
{"bndPos": "4-3-", "by": "1&frac14", "calcRTimes": "16.36", "clipId": "", "closeUpCmnt": "W,EvCh", "handicapMetre": "", "distanceTitle": "264m", "goingType": "N", "gradeCde": "D4", "oddsDesc": "12/1", "otherDHandicapMetre": "", "otherDTxt": "Aero Bamboo", "otherDogId": 586540, "otherDogName": "Aero Bamboo", "outcomeDesc": "2nd", "rOutcomeId": "2", "raceGradeId": "45", "raceId": 2233347, "raceTime": "2026-11-07 12:42", "raceTitle": null, "resultDate": "07Nov26", "resultsAvailable": 1, "sectionalTime": "", "shortTracName": "Monmr", "trackId": "4", "trackName": "MONMORE", "trap": "6", "trialFlag": "NT", "typeCde": "F", "videoid": "", "weight": "34.0", "winnersTimeS": "16.25"}
// trial solo: by/outcomeDesc/otherDogId nulos, hora 00:00, sem odds
{"bndPos": "", "by": null, "calcRTimes": "16.49", "clipId": "", "closeUpCmnt": "Mid-Rls", "handicapMetre": "", "distanceTitle": "264m", "goingType": "-5", "gradeCde": "T", "oddsDesc": "", "otherDHandicapMetre": "", "otherDTxt": "Solo", "otherDogId": null, "otherDogName": "Solo", "outcomeDesc": null, "rOutcomeId": "", "raceGradeId": "", "raceId": 2233075, "raceTime": "2026-11-04 00:00", "raceTitle": "Reserves", "resultDate": "04Nov26", "resultsAvailable": 1, "sectionalTime": "", "shortTracName": "Monmr", "trackId": "4", "trackName": "MONMORE", "trap": "4", "trialFlag": "T1", "typeCde": "1", "videoid": "", "weight": "32.2", "winnersTimeS": "16.54"}
// não correu (NR): calcRTimes "0.00", weight "0.0", motivo em closeUpCmnt
{"bndPos": "", "by": null, "calcRTimes": "0.00", "clipId": "", "closeUpCmnt": "Lame", "handicapMetre": "", "distanceTitle": "480m", "goingType": "+40", "gradeCde": "A10", "oddsDesc": "", "otherDHandicapMetre": "", "otherDTxt": null, "otherDogId": null, "otherDogName": null, "outcomeDesc": "NR", "rOutcomeId": "18", "raceGradeId": "15", "raceId": 2229274, "raceTime": "2026-10-15 21:23", "raceTitle": null, "resultDate": "15Oct26", "resultsAvailable": 1, "sectionalTime": "", "shortTracName": "Monmr", "trackId": "4", "trackName": "MONMORE", "trap": "5", "trialFlag": "NT", "typeCde": "F", "videoid": "", "weight": "0.0", "winnersTimeS": "28.81"}
```

## 2. `form.dogs[]` — cabeçalho do cão (N = 93)

Todos os campos estão presentes em 93 de 93. Tipo JSON: string, salvo `isVacant` (boolean) e `forms` (array).

| Caminho | Tipo e formato | Cardinalidade / faixa | Exemplos reais | Significado | Observações |
|---|---|---|---|---|---|
| `form.dogs[].dogId` | string, 6 dígitos | 93 distintos; 565766–602763 | `"599494"`, `"602762"`, `"576853"` | id do cão no Racing Post | string aqui; `forms[].otherDogId` (mesmo espaço de ids) é **número** |
| `form.dogs[].dogName` | string, Title Case, só letras e espaços | 93 distintos; 8–16 caracteres | `"Freyas Fancy"`, `"Sugar Flytline"`, `"Pleasantsurprise"` | nome do cão | sem apóstrofos/hífens na amostra (0 de 93) |
| `form.dogs[].diffusionName` | string, MAIÚSCULAS com `_` | 93 distintos | `"FREYAS_FANCY"`, `"YAMA_ROMEO"` | nome usado nos tópicos de preço ao vivo (inferência) | igual a `dogName` em maiúsculas com espaço→`_` em 93 de 93 |
| `form.dogs[].trapNum` | string, 1 dígito `"1"`–`"6"` | 1×17, 2×17, 3×16, 6×16, 5×14, 4×13 | `"1"`, `"4"`, `"6"` | trap (box) do cão NESTA corrida | traps sem cão simplesmente não têm item (seção 4-j) |
| `form.dogs[].trackId` | string numérica | 6 valores: `"4"`×64, `"21"`, `"70"`, `"99"`, `"40"`×6 cada, `"5"`×5 | `"4"`, `"21"` | pista DA CORRIDA do card (não do cão) | igual a `card-tabs.trackId` em 93 de 93 |
| `form.dogs[].dogSex` | `"D"` ou `"B"` | D×47, B×46 | `"B"`, `"D"` | D = dog (macho), B = bitch (fêmea) (inferência) | |
| `form.dogs[].dogColor` | string, código | 10 valores (A.10): `BK`×49, `BD`×16, `BE`×13 ... | `"BD"`, `"BK"`, `"WBK"` | cor da pelagem: BK black, BD brindle, BE blue, F fawn, W white, combinações (inferência) | |
| `form.dogs[].dateOfBirth` | string `DDMmmYY`, dia COM zero à esquerda | 79 distintos; sempre 7 caracteres | `"27Jun24"`, `"01Jul24"`, `"20May25"` | nascimento | no bloco card o mesmo campo vem SEM zero (`"2Oct24"`): 30 de 75 pares diferem só por isso. Idade na data do card: 1,33 a 5,85 anos |
| `form.dogs[].birthMonYY` | string `MmmYY` | 32 distintos | `"Jun24"`, `"May25"` | mês/ano de nascimento | igual a `dateOfBirth[2:]` em 93 de 93 (redundante) |
| `form.dogs[].sire` | string | 43 distintos | `"Kilara Icon"`, `"Ballymac Cashout"` (15 cães) | pai | |
| `form.dogs[].dam` | string | 89 distintos | `"Lady Cleopatra"`, `"Restless Lass"` | mãe | |
| `form.dogs[].trainerName` | string `Iniciais Sobrenome` | 34 distintos | `"P Curtin"`, `"K Billingham-Hine"`, `"J O'neill"` | treinador | pode ter hífen e apóstrofo |
| `form.dogs[].trainerLocation` | string ou `""` | 7 valores (A.16): `Monmore`×64, `""`×9, `Central Park`×6, `Dunstall Park`×6, `Hove`×3, `Ireland`×3, `Romford`×2 | `"Monmore"`, `"Ireland"`, `""` | pista-base do treinador | vazio só em cards IRE (9 de 12); nos 81 cães GB sempre preenchido |
| `form.dogs[].brt` | string `DD.DD` ou `""` | 78 distintos; 15.69–30.75; `""`×4 | `"30.32"`, `"29.82"`, `"15.97"` | melhor `calcRTimes` do cão NA PISTA E DISTÂNCIA DO CARD nos últimos ~3 meses, trials incluídos ("best recent time": sigla por inferência; definição verificada, seção 4-j) | `""` quando não há corrida recente nessa pista+distância. No bloco card vem sem zero final (`"29.7"`) e `"0"` no lugar de `""` |
| `form.dogs[].bestTimeGrade` | string (código de grade) ou `""` | 17 valores (A.13); `""`×4 | `"A10"`, `"D4"`, `"T3"`, `"T1"` | grade da corrida em que o `brt` foi feito | trial solo aparece como `"T1"` aqui, mas `"T"` em `forms[].gradeCde`. No bloco card vem sempre `""` (81 de 81) |
| `form.dogs[].bestTimeGradeDate` | string `DMmmYY`, dia SEM zero à esquerda, ou `""` | 38 distintos; 61 com 7 caracteres, 28 com 6, 4 vazios | `"31Oct26"`, `"7Nov26"`, `"3Oct26"` | data da corrida do `brt` | formato diferente de `resultDate`/`dateOfBirth` (que têm zero). Idade máxima observada: 91 dias |
| `form.dogs[].dateOfSeason` | string entre parênteses ou `""` | 10 valores (A.12): `""`×72, `(SsnSupp)`×13, `(Ssn DDMmmYY)`×7, `(Wlit DDMmmYY)`×1 | `"(Ssn 03Aug26)"`, `"(SsnSupp)"`, `"(Wlit 01Feb24)"` | cio da fêmea: Ssn = data do último cio, SsnSupp = cio suprimido, Wlit = pariu ninhada (inferência) | só em fêmeas (21 de 46; 0 de 47 machos); `""` nos 12 cães de cards IRE. No bloco card vem sempre `""` |
| `form.dogs[].topSpeed` | string inteira | 16 valores: `"0"`×9 e `"80"`–`"100"` (A.14) | `"81"`, `"100"`, `"0"` | rating de velocidade relativo à corrida: o melhor da corrida = 100 (16 de 17 corridas têm máximo 100) (nome/escala por inferência) | `"0"` = sem rating (os 6 cães de Limerick, 2 de Monmore, 1 de Shelbourne). Não é função monotônica de `brt` |
| `form.dogs[].forecast` | string `N/D` ou `""` | 21 valores (A.15); `""`×6 | `"10/1"`, `"7/2"`, `"4/5"` | preço previsto (betting forecast) do Racing Post (inferência) | nunca tem sufixo F/J (0 de 87). Vazio nos 6 cães de Limerick. Soma das probabilidades implícitas por corrida: 1,23 a 1,38 |
| `form.dogs[].forecastComment` | string ou `""` | 88 distintos; 37–55 caracteres; `""`×6 | `"Expecting big odds but may not be totally out of it"`, `"Punters know there's a bit of risk with tardy starters"` | comentário editorial do cão | vazio junto com `forecast` (Limerick). Contém apóstrofos |
| `form.dogs[].wideYn` | `""`, `"W"` ou `"M"` | `""`×65, `W`×22, `M`×6 | `"W"`, `"M"`, `""` | preferência de raia: W = wide (corre aberto), M = middle; vazio = sem marcação (inferência) | W só em traps 5 e 6 (22 de 22); M em traps 2–6 |
| `form.dogs[].nonRunner` | string | `"Y"` em 93 de 93 | `"Y"` | (deveria marcar não-corredor) | **constante, não confiável** — ver 4-a |
| `form.dogs[].isVacant` | **boolean** | `false` em 93 de 93 | `false` | (deveria marcar trap vazio) | constante; no bloco card é string `""` |
| `form.dogs[].reserved` | string | `""` em 93 de 93 | `""` | (deveria marcar reserva) | constante |
| `form.dogs[].handicapMetre` | string | `""` em 93 de 93 | `""` | metros de handicap em corrida de handicap (inferência) | nenhuma corrida de handicap na amostra |
| `form.dogs[].chanceOfWin` | string | `""` em 93 de 93 | `""` | chance de vitória | **vazio neste bloco**; no bloco card é número (ex.: `30.26`) em 75 de 81 |
| `form.dogs[].shortForm` | string | `""` em 93 de 93 | `""` | resumo das últimas posições | **vazio neste bloco**; no bloco card vem preenchido (`"16665"`, `"TTT6"`) |
| `form.dogs[].spotlightComment` | string | `""` em 93 de 93 | `""` | comentário | **vazio neste bloco**; no bloco card é igual a `forecastComment` (81 de 81) |
| `form.dogs[].forms` | array de LINHA | 3 a 8 itens: 5×83, 8×6, 4×3, 3×1 | — | últimas corridas/trials | mais recente primeiro (seção 4-i) |

## 3. `form.dogs[].forms[]` — linha de forma (N = 478)

Todos os campos presentes em 478 de 478. Tipos JSON mistos: `raceId` e `otherDogId` são **número ou null**; `resultsAvailable` é número; `by`, `closeUpCmnt`, `outcomeDesc`, `otherDogName`, `otherDTxt`, `raceTitle` são **string ou null**; os demais são sempre string.

### 3.1 Identificação da corrida

| Caminho | Tipo e formato | Cardinalidade / faixa | Exemplos reais | Significado | Observações |
|---|---|---|---|---|---|
| `...forms[].raceId` | número inteiro ou `null` | 316 distintos não nulos (276 de corridas + 40 de trials); `null`×16; 2204993–2236504 | `2235861`, `2232169`, `null` | id da corrida | `null` só em trials (16 de 71). **Em trial o id é da sessão de trials (pista+dia), não do trial**: 9 ids são compartilhados por trials diferentes (tempo/distância distintos). Em corridas é consistente: 89 ids aparecem em 2+ cães com 0 divergências nos campos da corrida. Não é cronológico (37 inversões em 406 pares) |
| `...forms[].raceTime` | string `YYYY-MM-DD HH:MM` (16 caracteres) | 316 distintos; `2025-11-19 00:00` a `2026-11-23 18:02` | `"2026-11-21 11:01"`, `"2026-11-10 00:00"` | data e hora programada da corrida, como exibida (hora local por inferência; a linha não traz epoch para conferir o fuso) | hora `00:00` em 71 de 71 trials e em 0 de 407 corridas |
| `...forms[].resultDate` | string `DDMmmYY`, dia COM zero | 73 distintos | `"21Nov26"`, `"07Nov26"`, `"03Jul26"` | data para exibição | igual à data de `raceTime` em 478 de 478 (redundante). Meses em inglês |
| `...forms[].raceTitle` | string ou `null` | 84 distintos; `null`×303; `"Reserves"`×55 | `null`, `"Reserves"`, `"Coral 500 Maiden Trophy Final"`, `"Shelbourne Park Museum AA0 Maiden 525"` | título/patrocínio da corrida | `"Reserves"` só em trials (55 de 55). Corridas em pistas GB: `null` em 287 de 371. Pistas IRE: sempre preenchido em corridas (36 de 36) e traz a distância em jardas em 30 delas |
| `...forms[].trackId` | string numérica | 16 valores (A.6) | `"4"`, `"70"`, `"21"` | pista da linha | pode diferir da pista do card: 40 de 478 linhas |
| `...forms[].shortTracName` | string | 16 valores, 1:1 com `trackId` | `"Monmr"`, `"CPark"`, `"ShelPk"` | nome curto da pista | a chave é `shortTracName` (sem o "k") |
| `...forms[].trackName` | string MAIÚSCULA | 16 valores, 1:1 com `trackId` | `"MONMORE"`, `"CENTRAL PARK"` | nome da pista | |
| `...forms[].distanceTitle` | string `DDDm` | 18 valores: 260m–664m (A.6) | `"480m"`, `"264m"`, `"630m"` | distância em metros | sempre 3 dígitos + `m`. Corridas IRE em jardas chegam convertidas (525y→`480m`) |
| `...forms[].gradeCde` | string | 24 valores (A.2) | `"A10"`, `"D4"`, `"OR"`, `"T3"`, `"T"` | grade da corrida ou tipo do trial | trial: `"T"` (solo), `"T2"`, `"T3"`, `"T4"` |
| `...forms[].raceGradeId` | string numérica ou `""` | 20 ids + `""`×71 | `"15"`, `"45"`, `"1"`, `""` | id numérico da grade | `""` em 71 de 71 trials e 0 de 407 corridas. Mapa 1:1 com `gradeCde` (A.2) |
| `...forms[].trialFlag` | `NT`, `T1`, `T2`, `T3`, `T4` | NT×407, T1×28, T3×26, T2×13, T4×4 | `"NT"`, `"T1"`, `"T3"` | NT = corrida; Tn = trial com n cães (T1 = solo) (n por inferência, coerente com as posições vistas) | |
| `...forms[].typeCde` | `F`, `1`, `2`, `3`, `4` | F×407, 1×28, 3×26, 2×13, 4×4 | `"F"`, `"1"` | F = corrida (Flat, por inferência); dígito = nº de cães do trial | redundante: `trialFlag == "T"+typeCde`, e `NT` quando `F`, em 478 de 478 |
| `...forms[].resultsAvailable` | número | `1` em 478 de 478 | `1` | resultado disponível | constante neste bloco (no bloco dog é `0` nos trials) |
| `...forms[].clipId` | string | `""`×472, `"-1"`×6 | `""`, `"-1"` | id de replay | `"-1"` só nas linhas de Valley (5 de 5) e Doncaster (1 de 1). Sem id utilizável neste bloco |
| `...forms[].videoid` | string | idem `clipId` (iguais em 478 de 478) | `""`, `"-1"` | id de vídeo | idem |

### 3.2 Desempenho do cão na corrida

| Caminho | Tipo e formato | Cardinalidade / faixa | Exemplos reais | Significado | Observações |
|---|---|---|---|---|---|
| `...forms[].trap` | string, 1 dígito | `"1"`–`"6"`: 2×96, 1×84, 4×75, 5×75, 6×75, 3×73 | `"2"`, `"6"` | trap do cão naquela corrida | **sem colchetes** e sem marca de reserva (0 de 478) |
| `...forms[].outcomeDesc` | string ou `null` | 10 valores (A.4) | `"1st"`, `"5th"`, `"=3rd"`, `"NR"`, `null` | posição final | `null` = trial solo (28 de 28). `"NR"` = não correu (4). `"=2nd"`/`"=3rd"` = empate (2) |
| `...forms[].rOutcomeId` | string | 10 valores (A.4) | `"5"`, `"1"`, `"18"`, `""` | código do resultado | **não é a posição**: `"18"` = NR, `"12"` = `=2nd`, `"13"` = `=3rd`, `""` = solo. Use `outcomeDesc` |
| `...forms[].by` | string ou `null` | 65 valores (A.1); `null`×32 | `"11&frac12"`, `"&frac34"`, `"2"`, `"shd"`, `"dist"`, `null` | **vencedor**: vantagem sobre o 2º. **Demais**: distância ACUMULADA atrás do vencedor, em corpos (lengths) | entidade HTML **sem `;`**. Formatos e regra: seção 5.1 |
| `...forms[].otherDogName` | string ou `null` | 297 distintos; `"Solo"`×28; `null`×4 | `"Oreillys Ralph"`, `"Solo"`, `null` | o OUTRO cão: para o vencedor é o 2º colocado; para os demais é o vencedor | verificado: não-vencedor→vencedor em 51 de 51 pares checáveis; vencedor→2º em 8 de 8. `null` só em NR |
| `...forms[].otherDTxt` | string ou `null` | idem | idem | texto de exibição do outro cão | idêntico a `otherDogName` em 478 de 478 |
| `...forms[].otherDogId` | número ou `null` | 250 distintos; `null`×79 | `600313`, `593901`, `null` | `dogId` do outro cão | `null` nos 28 solos e 4 NR, e também em **47 linhas com nome preenchido** (32 corridas + 15 trials): IRE 18 de 36 corridas; GB só fora de Monmore/Central Park/Dunstall/Hove (Valley 5, Romford 5, Sunderland 3, Doncaster 1). Não use como chave obrigatória |
| `...forms[].winnersTimeS` | string `DD.DD` | 221 distintos; 15.55–40.51 | `"30.16"`, `"29.72"`, `"15.72"` | tempo REAL do vencedor da corrida, em segundos (no trial solo: o tempo do próprio cão) | sempre preenchido, inclusive em NR |
| `...forms[].goingType` | `"N"` ou inteiro com sinal obrigatório | 15 valores, −40 a +40 em passos de 5 (A.5); N×186 | `"-40"`, `"+10"`, `"N"`, `"+5"` | ajuste de pista em centésimos de segundo a SOMAR ao tempo real para obter o tempo calculado; N = 0 | sinal verificado (seção 4-e). Negativo = pista lenta, positivo = pista rápida (nomes por inferência). É por corrida, não por reunião: até 8 valores distintos na mesma pista+dia |
| `...forms[].calcRTimes` | string `DD.DD` ou `"0.00"` | 264 distintos; 15.66–41.33; `"0.00"`×8 | `"30.68"`, `"30.32"`, `"0.00"` | tempo CALCULADO do cão: tempo dele corrigido pelo `goingType` | `"0.00"` = sem tempo (4 NR, 3 `by == "dist"`, 1 linha IRE incompleta). Resolução 0,01 s: mais fino que `by` |
| `...forms[].sectionalTime` | string `D.DD` ou `DD.DD`, ou `""` | 119 distintos; 1.27–14.08; `""`×171; `"0.00"`×1 | `"4.65"`, `"13.10"`, `""` | parcial do cão até o primeiro ponto de cronometragem (definição do ponto por inferência) | ausências: seção 4-d. **Não comparável entre pistas/distâncias** (A.9) |
| `...forms[].bndPos` | string de 4 caracteres ou `""` | 145 distintos; `DDDD`×307, `D-D-`×126, `""`×45 | `"2123"`, `"6-6-"`, `"1111"`, `""` | posição do cão em pontos sucessivos da corrida (curvas, por inferência) | seção 4-c |
| `...forms[].closeUpCmnt` | string ou `null` | 295 distintos; 1–25 caracteres; `null`×8 | `"Rls,Ld1-1/2,Crd3/4&4"`, `"SAw"`, `"NnArrvl"` | comentário de corrida em abreviações separadas por vírgula | contém `&` literal (43 linhas) que NÃO é entidade HTML; `(HT)` = cronometragem manual (inferência). `null` só em pistas IRE (8). Em NR traz o motivo: `NnArrvl`×2, `Lame`, `ByStwds` |
| `...forms[].oddsDesc` | string ou `""` | 62 valores (A.7); `""`×77 | `"18/1"`, `"5/4F"`, `"2/1J"`, `"EvsF"`, `""` | preço de partida (SP) fracionário | seção 4-g |
| `...forms[].weight` | string `DD.D` ou `"0.0"` | 131 distintos; 23.5–38.7; `"0.0"`×5 | `"27.6"`, `"35.0"`, `"0.0"` | peso do cão no dia, em kg | `"0.0"` = sem peso (4 NR + 1 linha incompleta). Machos 27.4–38.7 (média 32,9), fêmeas 23.5–31.4 (média 26,6) |
| `...forms[].handicapMetre` | string | `""` em 478 de 478 | `""` | metros de handicap do cão (inferência) | sem corridas de handicap na amostra |
| `...forms[].otherDHandicapMetre` | string | `""` em 478 de 478 | `""` | metros de handicap do outro cão (inferência) | idem |

Glossário dos tokens mais comuns de `closeUpCmnt` (**inferência**; contagens em A.17): `SAw` slow away, `QAw` quick away, `MsdBrk` missed break, `EP` early pace, `Rls` rails, `Mid` middle, `W` wide, `Crd` crowded, `Bmp` bumped, `Blk` baulked, `Fcd-Ck` forced to check, `Stmb` stumbled, `Ld` led, `ALd` always led, `RnOn` ran on, `EvCh` every chance, `ClrRn` clear run, `HldOn` held on, `Fell` fell, `(HT)` hand timed. Sufixos: dígito = curva (`Crd1`), fração = ponto da volta (`1/4`, `1/2`, `3/4`), `RnUp` = reta inicial, `RnIn` = reta final, `NrLn` = perto da linha; `&` junta locais (`Crd1&3`), `-` indica trecho (`Ld1-NrLn`).

## 4. Investigações (a)–(k)

### (a) `nonRunner`

- No bloco **form**: `"Y"` em **93 de 93** cães (e `isVacant` `false`, `reserved` `""`).
- No bloco **card** da mesma corrida (14 das 17 corridas têm arquivo card): os mesmos cães (75 de 75 casados por `dogId` e trap) têm `nonRunner == ""`. No total, o card tem `""` em 81 de 81.
- Conclusão: no **form o campo é uma constante e não é confiável** (diria que todos os cães são não-corredores, na véspera da corrida). No **card** ele nunca está marcado na amostra: não há caso positivo para confirmar que marca não-corredores, mas não contradiz nada. O único marcador de não-corredor com caso positivo nas capturas está no bloco **results** (`isNonRunner == "1"` em 1 de 106) e, no histórico, `outcomeDesc == "NR"` (4 linhas).

### (b) `by` — formatos e conversão em corpos

Formatos (478 linhas; lista completa em A.1):

| Formato | Linhas | Exemplos |
|---|---|---|
| inteiro + fração: `N&fracXY` | 275 | `11&frac12`, `6&frac14`, `2&frac34` |
| inteiro: `N` | 109 | `2`, `18`, `89` |
| `null` | 32 | 28 trials solo + 4 NR |
| fração pura: `&fracXY` | 28 | `&frac12`×15, `&frac34`×13 (nunca `&frac14` sozinho) |
| `hd` | 13 | |
| `shd` | 12 | |
| `nk` | 6 | |
| `dist` | 3 | todos 6º lugar com queda/nocaute (`Blk&Fell1`, `Crd&Fell4`, `KO1`) |

- Entidades usadas: `&frac12`×119, `&frac14`×96, `&frac34`×88 — **sempre sem `;`** (0 de 446). No bloco dog o mesmo campo vem **com** `;` (`2&frac12;`).
- **Não observados** em 478 linhas (nem nas 763 do bloco dog): `sh`, `dh`, `dis`, `dnf`, caracteres já decodificados (`½`), `""`. Nos 2 empates (`=2nd`, `=3rd`) o `by` é numérico normal (`&frac12`, `3&frac12`), sem `dh`.
- Valor aberrante: `89` em 1 linha IRE incompleta (`calcRTimes "0.00"`, peso `"0.0"`, sem odds, sem comentário).
- Regra de conversão: seção 5.1.

### (c) `bndPos`

- Três formas, sempre 4 caracteres ou vazio: `DDDD` (307), `D-D-` (126), `""` (45). Dígitos de 1 a 6.
- Relação com a distância (A.8): **todas** as linhas com posições em 400–664 m são `DDDD`, inclusive as 13 de 575/630/664 m; **todas** as linhas com posições em sprints de 260–320 m são `D-D-` (só os caracteres 1 e 3 preenchidos). O campo não cresce com o número de curvas: corridas longas continuam com 4 posições. Inferência: 4 curvas na distância padrão, 2 no sprint; nas de 6 curvas só 4 pontos são registrados.
- Vazio (45): 28 de 28 trials solo; 4 de 4 NR; 11 trials T2/T3, todos em pistas IRE; 2 corridas IRE (1 linha incompleta, 1 em Newbridge). Trials IRE: vazio em 18 de 18. Trials GB T2/T3/T4: preenchido em 32 de 32.
- 1º caractere = posição inicial: o cão com `1` na 1ª posição tem a menor `sectionalTime` entre os cães conhecidos da mesma corrida em 10 de 10 corridas com 3+ cães.
- O último dígito **não** é a posição final: igual a ela em 158 de 305 linhas `DDDD` (diferença de até 1 posição em 267 de 305); em `D-D-`, 66 de 126.

### (d) `sectionalTime` ausente

172 de 478 linhas sem parcial utilizável (171 `""` + 1 `"0.00"`):

| Situação | Linhas sem parcial |
|---|---|
| Sprints (< 400 m): **nunca** há parcial — 151 de 151 (113 corridas, 35 trials, 2 NR, 1 `"0.00"`) | 151 |
| Trials em pistas IRE de 400 m ou mais (12 de 12) | 12 |
| Comentário com `(HT)` (6 de 6: 5 corridas + 1 trial) | 6 |
| NR em 400 m ou mais | 2 |
| Linha IRE incompleta (`calcRTimes "0.00"`) | 1 |

Em corridas de 400 m ou mais que não caem nesses casos a parcial existe em 283 de 283. Trials GB de 400 m ou mais: 23 de 24 têm parcial (o que falta é o `(HT)`). A parcial é individual do cão (valores diferentes entre cães da mesma corrida em 59 de 61 corridas com 2+ cães). A escala muda por pista e distância (Limerick 480 m: 1.33–1.54; Monmore 480 m: 4.40–4.87; Monmore 630 m: 12.80–13.53).

### (e) `calcRTimes` × `winnersTimeS` × `goingType` × `by`

Fórmula testada: `calc = winnersTimeS + corpos × k + going/100`.

| Grupo | Resultado |
|---|---|
| Vencedores (`rOutcomeId == "1"`: 61 corridas + 18 trials) | `calc == winnersTimeS + going/100` em **79 de 79** (52 com going ≠ N). Com o sinal invertido só 27 de 79 fechariam |
| Trials solo | `calc == winnersTimeS + going/100` em **28 de 28** |
| Não-vencedores, `by` numérico, pistas **GB** (317) | **k = 0,08 s/corpo**: exato em 171 (53,9%); erro de até 0,01 s em 315 (99,4%); até 0,02 s em 316; pior caso 0,03 s. Mínimos quadrados: `0,0033 + 0,08007 × corpos` |
| Não-vencedores, `by` numérico, pistas **IRE** (32) | **k = 0,07 s/corpo**: exato em 15; igual a `by × 0,07` truncado a 2 casas em 29 de 32; erro de até 0,02 s em 32 de 32. Mínimos quadrados: `−0,0029 + 0,07005 × corpos`. Com k = 0,08: 0 de 32 dentro de 0,01 s |
| Não-vencedores com `shd` / `hd` / `nk` (14, todos GB) | tempo atrás do vencedor = 0,01 s (5 de 5) / 0,02 s (7 de 7) / 0,03 s (2 de 2) |
| `calcRTimes == "0.00"` | 8 linhas: 4 NR, 3 `dist`, 1 `by == "89"` |

- **Sinal do going**: `"-40"` soma −0,40 s (ex.: 30.16 + 11,5 × 0,08 − 0,40 = 30.68); `"+10"` soma +0,10 s.
- **Por que só 54% exato em GB**: o tempo tem resolução de 0,01 s (⅛ de corpo) e o `by` de ¼ de corpo (0,02 s). Quando o tempo atrás do vencedor é centésimo PAR, `by × 0,08` fecha em 171 de 172; quando é ÍMPAR (145 linhas), `by` é o quarto de corpo de baixo em 129 e o de cima em 15. Ou seja, `by` ≈ `floor(Δt / 0,02) / 4` em 300 de 317. Conclusão: **`by` é uma versão arredondada do tempo; `calcRTimes` não é reconstruível a partir de `by`** (e o inverso sim, com ¼ de corpo de tolerância).
- **Vencedor**: `otherDogName` é o 2º colocado e `by` é a vantagem sobre ele (o `by` do vencedor é igual ao `by` do 2º em 8 de 8 corridas onde os dois aparecem). **Não-vencedor**: `otherDogName` é o vencedor (51 de 51) e `by` é a distância acumulada até ele, não até o cão imediatamente à frente: em 72 corridas com 2+ não-vencedores conhecidos, `by` cresce estritamente com a posição em 101 de 101 pares.

### (f) `trialFlag`, `typeCde`, `gradeCde`, `raceGradeId`, `distanceTitle`

- `trialFlag` × `typeCde`: correspondência perfeita (A.3). `NT`/`F` ×407; `T1`/`1` ×28; `T3`/`3` ×26; `T2`/`2` ×13; `T4`/`4` ×4.
- `gradeCde` (24 valores, contagem de linhas): `D4`×84, `A10`×55, `A9`×55, `A8`×34, `OR`×31, `A1`×30, `T`×28, `T3`×26, `A6`×21, `D3`×20, `A5`×16, `A7`×16, `T2`×13, `OR3`×10, `ON2`×7, `A4`×6, `A2`×5, `S4`×4, `T4`×4, `OR1`×4, `D1`×3, `S3`×2, `S2`×2, `D2`×2.
- Em trials, `gradeCde` repete o tipo: `T` (solo, não `T1`), `T2`, `T3`, `T4`.
- `raceGradeId`: `""` em todos os trials; nas corridas, mapa fixo: OR=1, A1=6, A2=7, A4=9, A5=10, A6=11, A7=12, A8=13, A9=14, A10=15, D1=42, D2=43, D3=44, D4=45, S2=115, S3=116, S4=117, ON2=428, OR1=431, OR3=433 (ids 8 e 432 não observados; A3 e OR2 por inferência).
- Letra da grade × distância: `A` só em 480/491/500 m; `D` só em 264/270/277 m; `S` em 630 m (GB) **e em 320 m (IRE)**; `OR*` em qualquer distância (260–664 m); `ON2` só IRE. Significados (inferência): A = graduada na distância padrão, D = sprint, S = stayers em GB / sprint em IRE, OR = open race, ON = novice open, T = trial.
- `distanceTitle`: sempre `DDDm`; 18 valores: 480m×250, 264m×105, 491m×34, 270m×26, 500m×20, 630m×7, 277m×6, 320m×5, 260m×4, 450m×4, 575m×4, 400m×3, 285m×3, 664m×2, 274m×2, 460m×1, 503m×1, 483m×1.

### (g) `oddsDesc`

| Formato | Linhas | Exemplos |
|---|---|---|
| `N/D` | 339 | `7/1`, `11/4`, `100/30`, `10/3`, `4/5` |
| `N/D` + `F` | 48 | `5/4F`, `10/11F`, `4/9F` |
| `N/D` + `J` | 11 | `2/1J`, `6/4J`, `11/10J` |
| `Evs` / `EvsF` | 1 / 2 | |
| `""` | 77 | 71 de 71 trials, 4 de 4 NR, 2 corridas IRE |

- Faixa: 4/9 a 50/1. Denominadores vistos: 1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 13, 15, 30. `100/30` (9) e `10/3` (1) coexistem.
- `F` = favorito, `J` = co-favorito (joint): em 31 corridas com 2+ cães conhecidos, o cão com F/J tem sempre o menor preço (0 violações). Em pistas IRE só `F` (2). No bloco dog aparece também `C` (`5/2C`, 2 de 763): não observado aqui.
- Sem espaços, sem decimais, sem `/1` omitido. `forecast` do cabeçalho usa o mesmo `N/D`, sem sufixo.

### (h) `weight`, `trap`, `raceTime`, `resultDate`, pista

- `weight`: `DD.D` em kg (473) ou `"0.0"` (5). Em pistas IRE, os 53 pesos são todos múltiplos de libra inteira ÷ 2,2 (ex.: 83 lb → 37.7; granularidade ≈ 0,45 kg); em GB são décimos de kg quaisquer.
- `trap`: 1 dígito `"1"`–`"6"` em 478 de 478; **sem colchetes**.
- `raceTime`: `YYYY-MM-DD HH:MM`; trials com `00:00`. Corridas IRE só entre 19:00 e 21:59; GB entre 11h e 21h.
- `resultDate`: `DDMmmYY` com zero à esquerda (124 linhas começam com `0`); mesma data de `raceTime` em 478 de 478.
- `trackId` / `shortTracName` / `trackName`: 16 pistas, relação 1:1:1 (A.6). País não vem na linha.

### (i) Linhas por cão e ordem

- Mínimo **3**, máximo **8**, média **5,14**. Distribuição: 5 linhas em 83 cães, 8 em 6, 4 em 3, 3 em 1.
- Os 6 cães com 8 linhas são os 6 do arquivo de Central Park (c048); nada nos blocos de cabeçalho distingue esse arquivo dos demais (motivo não determinável; inferência: configuração por reunião). **Não assuma 5.**
- Os 4 cães com menos de 5 são estreantes (nascidos entre maio e julho de 2025; para 1 deles o bloco dog confirma que a carreira inteira tem 4 linhas).
- Ordem: `raceTime` estritamente decrescente em 93 de 93 cães (**mais recente primeiro**), sem empates. `shortForm` do bloco card lê na ordem inversa (mais antiga à esquerda) e pula as NR.
- As linhas são as N primeiras do histórico completo do bloco dog (11 de 11 cães conferidos, 54 linhas).
- Trials e NR ocupam vaga: 71 linhas são trials (38 de 93 cães têm ao menos um) e 4 são NR.
- Alcance: a linha mais recente tem de 5 a 29 dias antes da corrida do card; a mais antiga, de 24 a 374 dias.

### (j) Campos de cabeçalho e trap sem cão

- `brt`: definição verificada com o histórico completo de 11 cães (bloco dog): é o **menor `calcRTimes` na pista e distância do card dentro de ~3 meses, incluindo trials** (11 de 11 batem com janelas de 80 a 95 dias; com 100 dias já falha). Nas 93 fichas: a corrida do `brt` é uma das linhas visíveis em 63 (em 2 delas há um tempo melhor visível, porém antigo demais: 94 e 161 dias); é mais antiga que as linhas visíveis em 26; `""` em 4 (cães sem corrida recente na pista+distância do card: 1 trocando de distância, 3 vindos de outra pista). Idade máxima do `brt`: 91 dias.
- `bestTimeGrade` / `bestTimeGradeDate`: grade e data dessa corrida; vazios junto com `brt` (4 de 4). Grade de trial solo é `T1` aqui e `T` na linha (7 de 7 casos visíveis).
- `dateOfSeason`: só fêmeas; `(SsnSupp)`×13, `(Ssn data)`×7, `(Wlit data)`×1, vazio em 25 fêmeas e nos 47 machos.
- `topSpeed`: `"0"` (9) ou 80–100; máximo 100 em 16 de 17 corridas (a 17ª é Limerick, toda `"0"`).
- `forecast` / `forecastComment`: vazios juntos nos 6 cães de Limerick; preenchidos nos outros 87.
- `wideYn`: `""`×65, `W`×22, `M`×6.
- `handicapMetre` `""`, `reserved` `""`, `isVacant` `false`: constantes em 93 de 93.
- **Trap sem cão**: o item simplesmente **não existe** em `dogs[]` (9 de 17 arquivos têm 5 cães; faltam os traps 3, 4×4, 5×3 e 6). Não há item-placeholder nem `isVacant: true`. O bloco card omite os mesmos traps, e o bloco stats traz `vacantTraps: []` mesmo nas 2 corridas de 5 cães conferidas. Detecte por diferença: `{1..6} − traps presentes`.

### (k) GB × IRE

| Aspecto | Pistas GB | Pistas IRE |
|---|---|---|
| Segundos por corpo (k) | 0,08 | 0,07 |
| Distâncias (`distanceTitle`) | 260, 264, 270, 277, 285, 400, 450, 460, 480, 483, 491, 500, 575, 630, 664 m | só 274, 320, 480, 503 m — conversões de jardas: o título traz `525` em 28 linhas de 480 m, `350` em 1 de 320 m e `550` em 1 de 503 m (274 m = 300 jardas por inferência) |
| Grades | A1–A10 (A3 não observada nas linhas), D1–D4, S2–S4 (630 m), OR, OR1, OR3 | OR, A1, A2, A6, A7, A8, ON2, S2 (320 m) |
| Trials | T1×21, T3×25, T4×4, T2×3 | T2×10, T1×7, T3×1 |
| `raceTitle` em corridas | `null` em 287 de 371 | preenchido em 36 de 36 |
| `goingType == "N"` | 146 de 424 (34%) | 40 de 54 (74%); nenhum valor ±5/±10 |
| `closeUpCmnt` `null` | 0 de 424 | 8 de 54 (6 solos, 1 T2, 1 linha incompleta) |
| `bndPos` e `sectionalTime` em trials | `bndPos` em 32 de 32 trials T2–T4; parcial em 23 de 24 trials de 400 m ou mais | ambos vazios em 18 de 18 |
| `otherDogId` em corridas | `null` em 14 de 367 com nome | `null` em 18 de 36 |
| `weight` | décimos de kg | libra inteira ÷ 2,2 (53 de 53) |
| Sufixo de odds | F×48, J×11 | F×2 |
| Vocabulário de `closeUpCmnt` | `SAw`, `QAw`, `Crd1`, `Mid`, `Rls`, `EvCh` ... (123 tokens) | 35 tokens, 18 exclusivos (`EvAw`, `FAw`, `A3rd`, `NvrShwd`, `DrewClr`, `KO1` ...) |
| Cabeçalho (card IRE) | — | `trainerLocation` `""` ou `"Ireland"`; `dateOfSeason` sempre `""`; `brt` vazio em 3 de 12; Limerick sem `forecast`, sem comentário e `topSpeed "0"` nos 6 cães |

Cães mudam de país: 1 linha IRE num card GB e 4 linhas GB num card IRE. O k a usar é o da pista DA LINHA, não o do card.

## 5. Regras de conversão

### 5.1 `by` → corpos

```
null / ""                          -> sem valor (trial solo ou NR)
^(\d+)?(&frac(12|14|34))?;?$       -> inteiro (0 se ausente) + {12: 0.5, 14: 0.25, 34: 0.75}
                                      (exigir ao menos um dos dois grupos; o ';' final é opcional)
shd                                -> 0.125   (0,01 s em 5 de 5 não-vencedores GB)
hd                                 -> 0.25    (0,02 s em 7 de 7)
nk                                 -> 0.375   (0,03 s em 2 de 2)
dist                               -> sem valor numérico; marcar "distância"/não completou
outros (sh, dh, dis...)            -> não observados; tratar como desconhecido, não como 0
```

- `shd`/`hd`/`nk` = ⅛, ¼ e ⅜ de corpo: é a equivalência que reproduz os tempos em pistas GB. Em pistas IRE não há não-vencedor com esses valores na amostra (usar os mesmos é inferência). `hd` ocupa o lugar de ¼: `&frac14` nunca aparece sozinho.
- Descarte o `by` quando `calcRTimes == "0.00"` (caso `89`).
- Sinal: para o vencedor `by` é vantagem (positiva); para os demais é desvantagem. Não some nem compare os dois sem separar.
- Para exibir: troque a entidade por ½ ¼ ¾ por substituição de string; **não** passe os outros campos por um decodificador HTML.

### 5.2 Tempo e distância derivados

```
going_s   = 0 se goingType == "N", senão Number(goingType) / 100
seg_atras = calcRTimes − going_s − winnersTimeS        (0 para vencedor e solo; exato, 0,01 s)
corpos    = seg_atras / k,  k = 0,08 (pista GB) ou 0,07 (pista IRE)
tempo_real_do_cao = calcRTimes − going_s
```

### 5.3 Demais campos

- **Datas** `DDMmmYY` / `DMmmYY`: um único regex `^(\d{1,2})([A-Z][a-z]{2})(\d{2})$`, ano = 2000 + YY, meses em inglês. Para as linhas prefira `raceTime` (ISO).
- **`outcomeDesc`**: `^(=)?(\d)(st|nd|rd|th)$` → posição e empate; `NR` → não correu; `null` → trial solo.
- **`oddsDesc` / `forecast`**: `^(\d+)/(\d+)([A-Z]*)$` ou `^Evs([A-Z]*)$`; decimal = N/D + 1; `""` → nulo.
- **`bndPos`**: manter só os dígitos → 0, 2 ou 4 posições.
- **`distanceTitle`**: `parseInt` (descarta o `m`).
- **`dateOfSeason`**: `(SsnSupp)` ou `^\((Ssn|Wlit) (data)\)$`.
- **Nulos disfarçados**: `calcRTimes "0.00"`, `weight "0.0"`, `sectionalTime ""` ou `"0.00"`, `topSpeed "0"`, `brt ""`, `raceGradeId ""`, `clipId`/`videoid` `""` ou `"-1"`.

## 6. Diferenças para os outros blocos (mesmo dado, outra forma)

| Dado | bloco form | bloco card | bloco dog (`details.forms[]`) |
|---|---|---|---|
| `nonRunner` / `isVacant` | `"Y"` / `false` | `""` / `""` | — |
| `chanceOfWin`, `shortForm`, `spotlightComment` | sempre `""` | preenchidos | — |
| `bestTimeGrade(+Date)`, `dateOfSeason` | preenchidos | sempre `""` | — |
| `brt` | `"29.70"`, `""` | `"29.7"`, `"0"` | — |
| `dateOfBirth` | `"02Oct24"` (com zero) | `"2Oct24"` (sem zero) | `"02Oct24"` (igual ao form em 11 de 11) |
| nomes de campos da linha | `calcRTimes`, `sectionalTime`, `raceId`, `gradeCde`, `outcomeDesc`, `typeCde`, `trap`, `shortTracName`, `resultDate`, `distanceTitle` | — | `calcRTimeS`, `secTimeS`, `rInstId`, `rGradeCde`, `rOutcomeDesc`, `rTypeCde`, `trapNum`, `trackShortName`, `shortDate`, `distMetre` |
| `by` | `2&frac12` (sem `;`), `null` | — | `2&frac12;` (com `;`), `""`; e ainda `rpDistDesc` `"2 1/2"` |
| valor de `by` | — | — | difere do form em 2 de 53 linhas comparáveis (`11&frac12` × `11&frac14;`; `6&frac14` × `6`); nos dois casos o valor do form é o coerente com `calcRTimes` |
| `rOutcomeId` | `"18"` (NR), `"13"` (=3rd) | — | `"NR"`, `"3="` |
| grade de trial | `"T"`, `"T2"`, `"T3"`, `"T4"` | — | `""` |
| `raceId` | número | — | string (`rInstId`) |
| `distanceTitle` | `"480m"` | — | `"480"` |
| `goingType` | sempre string | — | string ou **número** (206 de 763) |
| `raceTitle` vazio | `null` | — | `""` |
| `weight` em NR | `"0.0"` | — | `""` |
| `resultsAvailable` em trial | `1` | — | `0` |
| `clipId` / `videoid` | `""` ou `"-1"` | — | `"1"` ou `""` |
| país da pista | ausente | `card-tabs.country` (só da corrida do card) | `countryCde` |

Campos idênticos entre form e dog nas 54 linhas comparadas: `calcRTimes`, `winnersTimeS`, `sectionalTime`, `bndPos`, `closeUpCmnt`, `oddsDesc`, `weight`, `trap`, `raceTime`, `resultDate`, `trialFlag`, `typeCde`, `raceGradeId`, `otherDogName`.

## 7. Armadilhas

1. **`nonRunner: "Y"` em todos os cães** (93 de 93). Ignorar no form.
2. **`&frac12` sem ponto-e-vírgula** (303 valores). Um regex que exija `;` não casa nada; o bloco dog manda com `;`. Aceite os dois.
3. **`by` do vencedor não é atraso**: é a vantagem sobre o 2º. E `otherDogName` troca de papel (2º para o vencedor, vencedor para os demais).
4. **`rOutcomeId` não é posição**: `18` = NR, `12`/`13` = empate em 2º/3º, `""` = solo. `Number(rOutcomeId)` daria "18º lugar".
5. **`"0.00"` e `"0.0"` são nulos**, não tempos nem pesos (8 e 5 linhas). Um `min()` ingênuo de `calcRTimes` devolve 0.
6. **`calcRTimes` não sai de `by`**: em pistas GB a conta fecha exata só em 54% das linhas (erro de 0,01 s nas demais). Use o tempo, não o `by`, para métricas.
7. **k depende do país da pista da linha** (0,08 GB, 0,07 IRE) e o país não vem na linha.
8. **Trials misturados às corridas** (71 de 478 linhas): sem odds, hora `00:00`, grade `T*`, `raceGradeId ""`. Trial solo tem `by`, `outcomeDesc` e `otherDogId` nulos e `otherDogName == "Solo"`; `winnersTimeS` é o tempo do próprio cão.
9. **`raceId` de trial não identifica o trial** (id da sessão; 9 de 40 ids compartilhados por trials diferentes) e pode ser `null` (16). Chave segura da linha: `dogId + raceTime` (única em 478 de 478).
10. **Trap vazio não é sinalizado**: o item some do array (9 de 17 arquivos). Índice do array ≠ trap.
11. **Quantidade de linhas varia** (3 a 8); linhas NR e trials ocupam vaga.
12. **`sectionalTime` não é comparável entre pistas** (1.27 a 14.08) e não existe em sprints (0 de 151).
13. **`bndPos` de sprint tem hífens** (`6-6-`) e o último dígito não é a posição final.
14. **Datas curtas com e sem zero à esquerda**: `resultDate` e `dateOfBirth` com zero (`07Nov26`), `bestTimeGradeDate` sem zero (`7Nov26`); no card `dateOfBirth` também sem zero.
15. **Tipos mistos**: `dogId` string × `otherDogId` número; `raceId` número ou null; `isVacant` boolean aqui e string no card; `card-tabs.distance` string × `card-title.distance` número.
16. **`&` literal em `closeUpCmnt`** (`Crd1&2`, 43 linhas): não é entidade. Não decodifique HTML nesse campo; escape ao inserir em HTML.
17. **Grade `S` muda de sentido**: 630 m em GB, 320 m em IRE (mesmo `raceGradeId` 115). Trial solo é `T` na linha e `T1` em `bestTimeGrade`.
18. **`dist` e `89`**: `by` sem equivalente em corpos; vêm com `calcRTimes "0.00"` (no bloco dog há 1 `dist` com tempo válido).
19. **`otherDogId` nulo com nome preenchido** (47 linhas): não dá para ligar sempre o outro cão por id.
20. **Campos vazios só neste bloco** (`chanceOfWin`, `shortForm`, `spotlightComment`): buscar no card. E o inverso (`bestTimeGrade`, `dateOfSeason`) só existe aqui.
21. **`brt` é relativo à corrida do card** (pista + distância + ~3 meses): não é "melhor tempo do cão" e não serve para comparar cães de corridas diferentes.
22. **`goingType` exige o sinal** (`"+10"`) e `"N"` não é número; no bloco dog pode chegar como número.
23. **`corpo` pode vir `""`** com status 200 (visto em outras rotas): checar antes de `JSON.parse`.
24. **O mesmo `by` pode diferir entre blocos**: em 2 de 53 linhas comparáveis o bloco dog traz ¼ de corpo a menos que o form (seção 6). Ao mesclar, escolha uma fonte por linha em vez de misturar campos.
25. **Blocos pedidos podem não voltar**: `card-pager` é pedido em 17 de 17 e não vem em nenhum. Não trate a ausência de um bloco como erro.

## 8. Recomendações para o normalizador

1. Abrir o invólucro com proteção: `corpo` vazio ou sem `form.dogs` → resultado vazio, sem exceção.
2. Indexar cães por `dogId`; converter `trapNum` para número; calcular `trapsVazios = {1..6} − presentes`.
3. Ignorar `nonRunner`, `isVacant`, `reserved`, `handicapMetre`, `chanceOfWin`, `shortForm`, `spotlightComment` deste bloco; completar os três últimos com o bloco card.
4. Posição pela `outcomeDesc` (seção 5.3), nunca por `rOutcomeId`.
5. Guardar `by` em três formas: texto para exibir, corpos (número ou nulo) e o papel (vantagem do vencedor × atraso).
6. Calcular `segAtras` e `tempoReal` a partir de `calcRTimes`, `goingType`, `winnersTimeS` (seção 5.2) e usar isso nas análises.
7. Manter uma tabela `trackId → país` (alimentada pelos blocos meeting/results) para escolher k; pista desconhecida → GB com aviso.
8. Marcar `trial` (`trialFlag != "NT"`), `solo` e `naoCorreu`, e excluir essas linhas de médias de posição, odds e tempos de corrida (ou tratá-las à parte).
9. Chave de deduplicação de linha: `dogId + raceTime`. Chave de corrida: `raceId` só quando `trialFlag == "NT"`.
10. Ao juntar com o bloco dog, mapear os nomes de campo (seção 6) e normalizar `by` (com e sem `;`, `""` × `null`), `rOutcomeId` e grade de trial antes de comparar.
11. Normalizar `sectionalTime` apenas dentro de (pista, distância).
12. Converter nulos disfarçados (seção 5.3) antes de qualquer agregação.
13. Não fixar o número de linhas nem o de cães; preservar a ordem recebida (mais recente primeiro).
14. Na exibição, escapar todo texto (`closeUpCmnt`, nomes, comentários) e trocar apenas as três entidades de fração do `by`.
15. Registrar (log) qualquer `by`, `oddsDesc`, `outcomeDesc`, `goingType` ou `bndPos` que não case com os padrões: a amostra é de 17 corridas e formatos como `dh`, `sh`, sufixo `C` e empate em 1º não apareceram.

## Anexo A — valores distintos com contagem (gerado por `s40_gera_anexo.py`)

Base: 17 arquivos, 93 cães, 478 linhas de forma. Contagens são de linhas (`forms[]`) salvo indicação.

### A.1 `by` — os 65 valores distintos

Entidade HTML sempre SEM ponto-e-vírgula final neste bloco (0 de 446 valores com `;`).

| valor bruto | linhas | corpos (regra da seção 5) | em linhas de 1º (rOutcomeId=1) | nas demais linhas |
|---|---|---|---|---|
| `null` | 32 | — | 0 | 32 |
| `shd` | 12 | 0.125 | 7 | 5 |
| `hd` | 13 | 0.25 | 6 | 7 |
| `nk` | 6 | 0.375 | 4 | 2 |
| `&frac12` | 15 | 0.5 | 7 | 8 |
| `&frac34` | 13 | 0.75 | 6 | 7 |
| `1` | 14 | 1 | 2 | 12 |
| `1&frac14` | 14 | 1.25 | 2 | 12 |
| `1&frac12` | 17 | 1.5 | 5 | 12 |
| `1&frac34` | 18 | 1.75 | 8 | 10 |
| `2` | 19 | 2 | 2 | 17 |
| `2&frac14` | 18 | 2.25 | 1 | 17 |
| `2&frac12` | 22 | 2.5 | 6 | 16 |
| `2&frac34` | 12 | 2.75 | 1 | 11 |
| `3` | 11 | 3 | 3 | 8 |
| `3&frac14` | 5 | 3.25 | 0 | 5 |
| `3&frac12` | 6 | 3.5 | 0 | 6 |
| `3&frac34` | 14 | 3.75 | 2 | 12 |
| `4` | 12 | 4 | 3 | 9 |
| `4&frac14` | 8 | 4.25 | 0 | 8 |
| `4&frac12` | 14 | 4.5 | 3 | 11 |
| `4&frac34` | 11 | 4.75 | 1 | 10 |
| `5` | 9 | 5 | 2 | 7 |
| `5&frac14` | 6 | 5.25 | 0 | 6 |
| `5&frac12` | 12 | 5.5 | 1 | 11 |
| `5&frac34` | 5 | 5.75 | 0 | 5 |
| `6` | 14 | 6 | 4 | 10 |
| `6&frac14` | 17 | 6.25 | 0 | 17 |
| `6&frac12` | 8 | 6.5 | 1 | 7 |
| `6&frac34` | 7 | 6.75 | 0 | 7 |
| `7` | 4 | 7 | 0 | 4 |
| `7&frac14` | 7 | 7.25 | 0 | 7 |
| `7&frac12` | 8 | 7.5 | 1 | 7 |
| `7&frac34` | 1 | 7.75 | 0 | 1 |
| `8` | 6 | 8 | 0 | 6 |
| `8&frac14` | 5 | 8.25 | 0 | 5 |
| `8&frac12` | 6 | 8.5 | 0 | 6 |
| `8&frac34` | 3 | 8.75 | 0 | 3 |
| `9` | 6 | 9 | 1 | 5 |
| `9&frac14` | 7 | 9.25 | 0 | 7 |
| `9&frac34` | 1 | 9.75 | 0 | 1 |
| `10` | 2 | 10 | 0 | 2 |
| `10&frac14` | 4 | 10.25 | 0 | 4 |
| `10&frac12` | 1 | 10.5 | 0 | 1 |
| `10&frac34` | 1 | 10.75 | 0 | 1 |
| `11` | 2 | 11 | 0 | 2 |
| `11&frac14` | 2 | 11.25 | 0 | 2 |
| `11&frac12` | 2 | 11.5 | 0 | 2 |
| `12` | 2 | 12 | 0 | 2 |
| `12&frac14` | 2 | 12.25 | 0 | 2 |
| `12&frac12` | 1 | 12.5 | 0 | 1 |
| `12&frac34` | 1 | 12.75 | 0 | 1 |
| `13` | 2 | 13 | 0 | 2 |
| `13&frac12` | 2 | 13.5 | 0 | 2 |
| `13&frac34` | 1 | 13.75 | 0 | 1 |
| `14` | 2 | 14 | 0 | 2 |
| `14&frac12` | 2 | 14.5 | 0 | 2 |
| `15&frac12` | 1 | 15.5 | 0 | 1 |
| `16` | 1 | 16 | 0 | 1 |
| `16&frac12` | 1 | 16.5 | 0 | 1 |
| `17&frac14` | 1 | 17.25 | 0 | 1 |
| `17&frac12` | 1 | 17.5 | 0 | 1 |
| `18` | 2 | 18 | 0 | 2 |
| `89` | 1 | 89 | 0 | 1 |
| `dist` | 3 | — | 0 | 3 |

### A.2 `gradeCde` — os 24 valores distintos

| gradeCde | linhas | GB | IRE | raceGradeId | trialFlag | distâncias |
|---|---|---|---|---|---|---|
| `D4` | 84 | 84 | 0 | `45` | NT | 264m×61, 270m×23 |
| `A10` | 55 | 55 | 0 | `15` | NT | 480m×55 |
| `A9` | 55 | 55 | 0 | `14` | NT | 480m×55 |
| `A8` | 34 | 32 | 2 | `13` | NT | 480m×34 |
| `OR` | 31 | 20 | 11 | `1` | NT | 260m×4, 277m×2, 400m×1, 460m×1, 480m×10, 483m×1, 491m×4, 500m×4, 503m×1, 575m×3 |
| `A1` | 30 | 23 | 7 | `6` | NT | 480m×7, 491m×21, 500m×2 |
| `T` | 28 | 21 | 7 | `""` | T1 | 264m×13, 277m×1, 285m×3, 320m×2, 450m×1, 480m×6, 491m×1, 500m×1 |
| `T3` | 26 | 25 | 1 | `""` | T3 | 264m×8, 270m×2, 320m×1, 400m×2, 480m×8, 500m×5 |
| `A6` | 21 | 19 | 2 | `11` | NT | 480m×21 |
| `D3` | 20 | 20 | 0 | `44` | NT | 264m×20 |
| `A5` | 16 | 16 | 0 | `10` | NT | 480m×16 |
| `A7` | 16 | 11 | 5 | `12` | NT | 480m×16 |
| `T2` | 13 | 3 | 10 | `""` | T2 | 264m×1, 270m×1, 274m×2, 320m×1, 480m×7, 500m×1 |
| `OR3` | 10 | 10 | 0 | `433` | NT | 491m×3, 500m×4, 575m×1, 664m×2 |
| `ON2` | 7 | 0 | 7 | `428` | NT | 480m×7 |
| `A4` | 6 | 6 | 0 | `9` | NT | 480m×6 |
| `A2` | 5 | 4 | 1 | `7` | NT | 480m×1, 491m×4 |
| `S4` | 4 | 4 | 0 | `117` | NT | 630m×4 |
| `T4` | 4 | 4 | 0 | `""` | T4 | 480m×1, 500m×3 |
| `OR1` | 4 | 4 | 0 | `431` | NT | 450m×3, 491m×1 |
| `D1` | 3 | 3 | 0 | `42` | NT | 277m×3 |
| `S3` | 2 | 2 | 0 | `116` | NT | 630m×2 |
| `S2` | 2 | 1 | 1 | `115` | NT | 320m×1, 630m×1 |
| `D2` | 2 | 2 | 0 | `43` | NT | 264m×2 |

### A.3 `trialFlag` × `typeCde` × `gradeCde`

| trialFlag | typeCde | gradeCde | linhas | GB | IRE |
|---|---|---|---|---|---|
| `NT` | `F` | (grade de corrida) | 407 | 371 | 36 |
| `T1` | `1` | `T` | 28 | 21 | 7 |
| `T3` | `3` | `T3` | 26 | 25 | 1 |
| `T2` | `2` | `T2` | 13 | 3 | 10 |
| `T4` | `4` | `T4` | 4 | 4 | 0 |

### A.4 `outcomeDesc` × `rOutcomeId`

| outcomeDesc | rOutcomeId | linhas |
|---|---|---|
| `2nd` | `2` | 86 |
| `4th` | `4` | 82 |
| `1st` | `1` | 79 |
| `5th` | `5` | 72 |
| `3rd` | `3` | 68 |
| `6th` | `6` | 57 |
| `null` | `""` | 28 |
| `NR` | `18` | 4 |
| `=3rd` | `13` | 1 |
| `=2nd` | `12` | 1 |

### A.5 `goingType` — 15 valores

| goingType | segundos somados | linhas | GB | IRE |
|---|---|---|---|---|
| `-40` | -0.40 | 4 | 3 | 1 |
| `-30` | -0.30 | 5 | 5 | 0 |
| `-25` | -0.25 | 1 | 1 | 0 |
| `-20` | -0.20 | 51 | 42 | 9 |
| `-15` | -0.15 | 6 | 4 | 2 |
| `-10` | -0.10 | 42 | 42 | 0 |
| `-5` | -0.05 | 25 | 25 | 0 |
| `N` | +0.00 | 186 | 146 | 40 |
| `+5` | +0.05 | 28 | 28 | 0 |
| `+10` | +0.10 | 74 | 74 | 0 |
| `+15` | +0.15 | 1 | 1 | 0 |
| `+20` | +0.20 | 31 | 29 | 2 |
| `+25` | +0.25 | 1 | 1 | 0 |
| `+30` | +0.30 | 18 | 18 | 0 |
| `+40` | +0.40 | 5 | 5 | 0 |

### A.6 pistas das linhas (`trackId`, `shortTracName`, `trackName`) e distâncias

*País não vem na linha: derivado de `trackId` pelo campo `country` dos blocos meeting/results das mesmas capturas (73/Valley não aparece lá: GB por inferência).

| trackId | shortTracName | trackName | país* | linhas | distanceTitle × linhas |
|---|---|---|---|---|---|
| `4` | `Monmr` | `MONMORE` | GB | 312 | 264m×105, 480m×200, 630m×7 |
| `70` | `CPark` | `CENTRAL PARK` | GB | 42 | 277m×6, 491m×34, 664m×2 |
| `99` | `DunPk` | `DUNSTALL PARK` | GB | 30 | 270m×26, 480m×4 |
| `5` | `Hove` | `HOVE` | GB | 23 | 285m×3, 500m×20 |
| `21` | `ShelPk` | `SHELBOURNE PARK` | IRE | 18 | 320m×1, 480m×17 |
| `40` | `Limrk` | `LIMERICK` | IRE | 16 | 320m×4, 480m×11, 503m×1 |
| `11` | `Romfd` | `ROMFORD` | GB | 7 | 400m×3, 575m×4 |
| `49` | `Galway` | `GALWAY` | IRE | 7 | 480m×7 |
| `42` | `Cork` | `CORK` | IRE | 6 | 480m×6 |
| `73` | `Vlley` | `VALLEY` | GB | 5 | 260m×4, 460m×1 |
| `61` | `Sland` | `SUNDERLAND` | GB | 4 | 450m×4 |
| `50` | `Kilky` | `KILKENNY` | IRE | 3 | 274m×2, 480m×1 |
| `55` | `Nwbrdg` | `NEWBRIDGE` | IRE | 2 | 480m×2 |
| `66` | `Donc` | `DONCASTER` | GB | 1 | 483m×1 |
| `41` | `Clnml` | `CLONMEL` | IRE | 1 | 480m×1 |
| `56` | `Thurl` | `THURLES` | IRE | 1 | 480m×1 |

### A.7 `oddsDesc` — os 62 valores distintos

| valor | linhas |
|---|---|
| `""` | 77 |
| `4/9F` | 1 |
| `8/15F` | 1 |
| `8/13F` | 1 |
| `4/6F` | 1 |
| `4/5` | 1 |
| `4/5F` | 1 |
| `5/6F` | 3 |
| `10/11F` | 4 |
| `Evs` | 1 |
| `EvsF` | 2 |
| `11/10F` | 1 |
| `11/10J` | 1 |
| `6/5F` | 2 |
| `5/4` | 2 |
| `5/4F` | 3 |
| `11/8` | 1 |
| `11/8F` | 5 |
| `11/8J` | 1 |
| `6/4F` | 9 |
| `6/4J` | 2 |
| `13/8` | 3 |
| `13/8F` | 3 |
| `7/4` | 2 |
| `7/4F` | 4 |
| `7/4J` | 2 |
| `15/8` | 3 |
| `15/8F` | 2 |
| `2/1` | 8 |
| `2/1F` | 4 |
| `2/1J` | 2 |
| `9/4` | 7 |
| `9/4F` | 1 |
| `5/2` | 14 |
| `5/2F` | 2 |
| `5/2J` | 2 |
| `11/4` | 22 |
| `11/4J` | 1 |
| `3/1` | 18 |
| `100/30` | 9 |
| `10/3` | 1 |
| `7/2` | 12 |
| `4/1` | 20 |
| `9/2` | 18 |
| `5/1` | 26 |
| `6/1` | 38 |
| `13/2` | 1 |
| `7/1` | 24 |
| `15/2` | 1 |
| `8/1` | 18 |
| `9/1` | 12 |
| `10/1` | 6 |
| `11/1` | 8 |
| `12/1` | 17 |
| `14/1` | 4 |
| `16/1` | 10 |
| `18/1` | 2 |
| `20/1` | 13 |
| `25/1` | 5 |
| `28/1` | 4 |
| `33/1` | 6 |
| `50/1` | 3 |

### A.8 `bndPos` — padrão por classe de distância e tipo de linha

Padrões (D = dígito 1–6): `DDDD`×307, `D-D-`×126, `""`×45.

| distância | tipo | `DDDD` | `D-D-` | `""` |
|---|---|---|---|---|
| 400–503 m | NR | 0 | 0 | 2 |
| 400–503 m | corrida | 274 | 0 | 2 |
| 400–503 m | trial T1 | 0 | 0 | 9 |
| 400–503 m | trial T2 | 1 | 0 | 7 |
| 400–503 m | trial T3 | 15 | 0 | 0 |
| 400–503 m | trial T4 | 4 | 0 | 0 |
| 575–664 m | corrida | 13 | 0 | 0 |
| sprint (260–320 m) | NR | 0 | 0 | 2 |
| sprint (260–320 m) | corrida | 0 | 114 | 0 |
| sprint (260–320 m) | trial T1 | 0 | 0 | 19 |
| sprint (260–320 m) | trial T2 | 0 | 2 | 3 |
| sprint (260–320 m) | trial T3 | 0 | 10 | 1 |

### A.9 `sectionalTime` por pista e distância

| pista | distância | preenchidas | vazias/0.00 | mín | máx |
|---|---|---|---|---|---|
| `CPark` | 277m | 0 | 6 | — | — |
| `CPark` | 491m | 34 | 0 | 2.97 | 3.20 |
| `CPark` | 664m | 2 | 0 | 12.87 | 13.20 |
| `Clnml` | 480m | 0 | 1 | — | — |
| `Cork` | 480m | 6 | 0 | 3.25 | 3.48 |
| `Donc` | 483m | 1 | 0 | 4.24 | 4.24 |
| `DunPk` | 270m | 0 | 26 | — | — |
| `DunPk` | 480m | 4 | 0 | 3.22 | 3.41 |
| `Galway` | 480m | 5 | 2 | 3.46 | 3.58 |
| `Hove` | 285m | 0 | 3 | — | — |
| `Hove` | 500m | 19 | 1 | 3.44 | 3.60 |
| `Kilky` | 274m | 0 | 2 | — | — |
| `Kilky` | 480m | 1 | 0 | 4.29 | 4.29 |
| `Limrk` | 320m | 0 | 4 | — | — |
| `Limrk` | 480m | 8 | 3 | 1.33 | 1.54 |
| `Limrk` | 503m | 1 | 0 | 3.11 | 3.11 |
| `Monmr` | 264m | 0 | 105 | — | — |
| `Monmr` | 480m | 194 | 6 | 4.40 | 4.87 |
| `Monmr` | 630m | 7 | 0 | 12.80 | 13.53 |
| `Nwbrdg` | 480m | 2 | 0 | 1.27 | 1.31 |
| `Romfd` | 400m | 3 | 0 | 3.80 | 3.95 |
| `Romfd` | 575m | 3 | 1 | 13.98 | 14.08 |
| `ShelPk` | 320m | 0 | 1 | — | — |
| `ShelPk` | 480m | 10 | 7 | 2.02 | 2.22 |
| `Sland` | 450m | 4 | 0 | 5.03 | 5.10 |
| `Thurl` | 480m | 1 | 0 | 1.88 | 1.88 |
| `Vlley` | 260m | 0 | 4 | — | — |
| `Vlley` | 460m | 1 | 0 | 5.61 | 5.61 |

### A.10 `dogColor` — 10 valores (contagem de cães, N=93)

| valor | cães |
|---|---|
| `BK` | 49 |
| `BD` | 16 |
| `BE` | 13 |
| `BEBD` | 3 |
| `BKW` | 3 |
| `F` | 3 |
| `WBK` | 3 |
| `BEW` | 1 |
| `WBE` | 1 |
| `WF` | 1 |

### A.11 `wideYn` — 3 valores (contagem de cães, N=93)

| valor | cães |
|---|---|
| `W` | 22 |
| `M` | 6 |
| `""` | 65 |

### A.12 `dateOfSeason` — 10 valores (contagem de cães, N=93)

| valor | cães |
|---|---|
| `(SsnSupp)` | 13 |
| `(Ssn 01Jun26)` | 1 |
| `(Ssn 03Aug26)` | 1 |
| `(Ssn 04Aug26)` | 1 |
| `(Ssn 08Jul25)` | 1 |
| `(Ssn 14Jan26)` | 1 |
| `(Ssn 18Jun26)` | 1 |
| `(Ssn 23Dec25)` | 1 |
| `(Wlit 01Feb24)` | 1 |
| `""` | 72 |

### A.13 `bestTimeGrade` — 17 valores (contagem de cães, N=93)

| valor | cães |
|---|---|
| `D4` | 16 |
| `A10` | 13 |
| `A9` | 9 |
| `T3` | 9 |
| `T1` | 8 |
| `A1` | 7 |
| `A8` | 6 |
| `A7` | 4 |
| `OR3` | 4 |
| `A6` | 3 |
| `A3` | 2 |
| `D3` | 2 |
| `ON2` | 2 |
| `OR` | 2 |
| `A2` | 1 |
| `A5` | 1 |
| `""` | 4 |

### A.14 `topSpeed` — 16 valores (contagem de cães, N=93)

| valor | cães |
|---|---|
| `0` | 9 |
| `80` | 1 |
| `81` | 1 |
| `87` | 1 |
| `89` | 3 |
| `90` | 2 |
| `91` | 3 |
| `92` | 6 |
| `93` | 5 |
| `94` | 6 |
| `95` | 6 |
| `96` | 7 |
| `97` | 10 |
| `98` | 10 |
| `99` | 7 |
| `100` | 16 |

### A.15 `forecast` — 21 valores (contagem de cães, N=93)

| valor | cães |
|---|---|
| `3/1` | 12 |
| `7/2` | 10 |
| `6/1` | 9 |
| `5/1` | 8 |
| `9/4` | 7 |
| `2/1` | 6 |
| `9/2` | 6 |
| `14/1` | 5 |
| `11/4` | 4 |
| `4/1` | 4 |
| `5/2` | 4 |
| `11/2` | 2 |
| `11/8` | 2 |
| `13/8` | 2 |
| `10/1` | 1 |
| `11/10` | 1 |
| `12/1` | 1 |
| `4/5` | 1 |
| `4/6` | 1 |
| `6/4` | 1 |
| `""` | 6 |

### A.16 `trainerLocation` — 7 valores (contagem de cães, N=93)

| valor | cães |
|---|---|
| `Monmore` | 64 |
| `Central Park` | 6 |
| `Dunstall Park` | 6 |
| `Hove` | 3 |
| `Ireland` | 3 |
| `Romford` | 2 |
| `""` | 9 |

### A.17 `closeUpCmnt` — tokens (separados por vírgula) com 3+ ocorrências, de 141 tokens distintos

| token | ocorrências |
|---|---|
| `Mid` | 137 |
| `Rls` | 93 |
| `SAw` | 77 |
| `W` | 75 |
| `Crd1` | 68 |
| `EP` | 63 |
| `RnOn` | 49 |
| `QAw` | 48 |
| `EvCh` | 43 |
| `MsdBrk` | 32 |
| `Mid-W` | 27 |
| `Rls-Mid` | 26 |
| `ALd` | 24 |
| `Mid-Rls` | 16 |
| `Crd3` | 12 |
| `ClrRn` | 10 |
| `LdNrLn` | 9 |
| `EvAw` | 9 |
| `Crd1/4` | 8 |
| `Blk1` | 8 |
| `Fcd-Ck1` | 8 |
| `Ld3` | 8 |
| `Crd1&2` | 7 |
| `Bmp1` | 7 |
| `(HT)` | 6 |
| `Ld1` | 5 |
| `Crd1&1/4` | 5 |
| `Ld2` | 5 |
| `HldOn` | 4 |
| `Crd1&3` | 4 |
| `FnWll` | 4 |
| `CrdRnIn` | 4 |
| `LckdEP` | 4 |
| `VSAw` | 3 |
| `Ld1-NrLn` | 3 |
| `LdRnIn` | 3 |
| `Ld4` | 3 |
| `CrdRnUp` | 3 |
| `StmbStt` | 3 |
| `Ld-1/2` | 3 |

### A.18 arquivos analisados

| arquivo | race_id | pista | país | dist | grade | data/hora | cães | traps presentes | linhas por cão |
|---|---|---|---|---|---|---|---|---|---|
| `b003` | 2237169 | MONMORE | GB | 480 | A10 | 2026-11-28 11:01 | 6 | 1,2,3,4,5,6 | 5,4,5,5,5,5 |
| `c010` | 2237170 | MONMORE | GB | 480 | A10 | 2026-11-28 11:18 | 5 | 1,2,3,4,6 | 5,5,5,5,5 |
| `c013` | 2237171 | MONMORE | GB | 480 | A9 | 2026-11-28 11:34 | 6 | 1,2,3,4,5,6 | 5,5,5,5,5,5 |
| `c015` | 2237172 | MONMORE | GB | 480 | A10 | 2026-11-28 11:52 | 6 | 1,2,3,4,5,6 | 5,5,5,5,5,5 |
| `c017` | 2237173 | MONMORE | GB | 480 | A6 | 2026-11-28 12:09 | 5 | 1,2,3,4,6 | 5,5,5,5,5 |
| `c019` | 2237174 | MONMORE | GB | 264 | D4 | 2026-11-28 12:26 | 5 | 1,2,4,5,6 | 5,5,5,5,5 |
| `c021` | 2237175 | MONMORE | GB | 480 | A7 | 2026-11-28 12:42 | 5 | 1,2,3,5,6 | 5,5,5,5,5 |
| `c023` | 2237176 | MONMORE | GB | 264 | D4 | 2026-11-28 12:59 | 6 | 1,2,3,4,5,6 | 5,5,5,5,5,5 |
| `c025` | 2237177 | MONMORE | GB | 264 | D4 | 2026-11-28 13:17 | 5 | 1,2,3,5,6 | 5,5,5,5,5 |
| `c027` | 2237178 | MONMORE | GB | 480 | A8 | 2026-11-28 13:33 | 5 | 1,2,3,5,6 | 5,5,5,5,5 |
| `c029` | 2237179 | MONMORE | GB | 264 | D3 | 2026-11-28 13:51 | 5 | 1,2,3,4,6 | 5,5,5,4,5 |
| `c031` | 2237180 | MONMORE | GB | 480 | A5 | 2026-11-28 14:07 | 5 | 1,2,3,5,6 | 5,5,5,5,5 |
| `c044` | 2236757 | HOVE | GB | 500 | OR | 2026-11-28 18:06 | 5 | 1,2,3,4,5 | 5,5,5,5,5 |
| `c046` | 2237096 | SHELBOURNE PARK | IRE | 480 | OR | 2026-11-28 19:34 | 6 | 1,2,3,4,5,6 | 5,5,5,5,5,5 |
| `c048` | 2236986 | CENTRAL PARK | GB | 491 | A1 | 2026-11-28 17:30 | 6 | 1,2,3,4,5,6 | 8,8,8,8,8,8 |
| `c049` | 2237489 | DUNSTALL PARK | GB | 270 | D4 | 2026-11-28 18:20 | 6 | 1,2,3,4,5,6 | 5,5,5,5,5,5 |
| `c050` | 2237086 | LIMERICK | IRE | 480 | A7 | 2026-11-28 19:39 | 6 | 1,2,3,4,5,6 | 5,5,3,5,5,4 |

## Anexo B — reprodutibilidade

Tudo roda offline, só lendo as capturas: `python3 -I <script> <este diretório>` (os scripts importam `comum.py`, que contém o caminho das capturas).

| Script | O que mede | Usado em |
|---|---|---|
| `s01_inventario.py` | inventário dos 59 arquivos por rota/tab, corpos vazios | 0, 1 |
| `s02_estrutura.py`, `s03_perfil.py` | estrutura e perfil de todos os campos (tipos, vazios, distintos) → `saida_s03_perfil.txt` | 2, 3 |
| `s04_nonrunner.py`, `s05_form_vs_card.py`, `s35_card_extra.py` | `nonRunner` e cabeçalho: form × card | 4-a, 6 |
| `s06_by.py` | formatos de `by` | 4-b |
| `s12_bnd.py` | `bndPos` × distância × trial | 4-c |
| `s13_sect.py`, `s28_chaves.py` | `sectionalTime` ausente; chaves e `raceId` | 4-d, 3.1 |
| `s07_calc.py`, `s08_calc2.py`, `s09_corridas.py`, `s10_mapa_resid_by.py`, `s11_ire.py`, `s25_formula_final.py` | fórmula do `calcRTimes`, k por país, sinal do going, papel de `otherDogName` | 4-e |
| `s37_by_acumulado.py` | `by` acumulado: monotonicidade com a posição dentro da corrida | 4-e |
| `s14_grades.py` | `trialFlag`, `typeCde`, `gradeCde`, `raceGradeId`, `distanceTitle` | 4-f |
| `s15_odds.py` | `oddsDesc` | 4-g |
| `s16_misc.py`, `s32_extras.py`, `s36_ultimos.py` | peso, trap, datas, pistas, linhas por cão, ordem, faixas | 4-h, 4-i |
| `s19_cabecalho.py`, `s20_cabecalho2.py`, `s33_brt_def.py`, `s27_vacant.py`, `s34_stats_vacant.py` | cabeçalho, definição do `brt`, trap vazio | 4-j |
| `s18_paises.py`, `s21_gb_ire.py`, `s29_gb_ire2.py` | país por `trackId`, GB × IRE | 4-k |
| `s22_dogblock.py`, `s23_dog_vs_form.py`, `s24_by_3fontes.py`, `s26_dog_extra.py`, `s31_dog_formula.py` | conferência com o bloco dog | 6 |
| `s40_gera_anexo.py` | gera o Anexo A (`anexo_valores.md`) | Anexo A |
| `s42_exemplos.py` | extrai os exemplos verbatim da seção 1.1 (`exemplos.md`) | 1.1 |
| `s50_confere_afirmacoes.py`, `s51_confere_afirmacoes2.py` | **157 asserts** que recalculam as contagens citadas neste documento (117 + 40, todos passam) | todo o documento |
| `normaliza_form_ref.js` + `valida_ref.js` | normalizador de referência (regras da seção 5) e validação: 17 arquivos, 93 cães, 478 linhas, 0 valores não reconhecidos (`node valida_ref.js <dir das capturas>`) | 5, 8 |
| `exemplo_saida_ref.js` | imprime a saída normalizada de 1 cão, para conferência visual | 8 |
| `s41_monta_esquema.py` | concatena `ESQUEMA_corpo.md` + `anexo_valores.md` + `anexo_b.md` → `ESQUEMA.md` | — |

Limites da amostra: 17 corridas de um único dia, 12 delas de Monmore; 54 linhas em pistas IRE; nenhuma corrida de handicap ou com obstáculos; nenhum não-corredor, reserva ou trap marcado como vazio; nenhum empate em 1º lugar. O que este documento chama de constante (`nonRunner`, `isVacant`, `reserved`, `handicapMetre`, `resultsAvailable`) é constante **nesta amostra**.
