# ESQUEMA — bloco `stats` (aba Stats do card) e bloco `header` (ficha do cão)

Origem: capturas locais do app greyhoundbet.racingpost.com (somente leitura, nenhuma requisição de rede).
Convenções deste documento:

- **verificado** = contado/medido nos arquivos (sempre com "N de M");
- **inferência** = conhecimento de domínio ou dedução plausível, sem prova nos dados;
- caminhos JSON são relativos ao `corpo` já decodificado (`json.loads(wrapper["corpo"])`);
- `[]` = "cada item do array".

---

## 0. Amostra analisada

| Bloco | Rota / filtro | Arquivos | Corridas distintas |
|---|---|---|---|
| `stats` | `/card/blocks.sd`, `params.tab == "stats"` | 4 (`b004`, `c011`, `c032`, `c047`) | 4 |
| `header` | `/dog/blocks.sd` | 11 (`c001`, `c033`…`c042`) | 2 (só 2 headers distintos) |

Corridas cobertas (todas com `r_date = 2026-11-28`):

| Arquivo stats | race_id | Pista (trackId) | Grade | Dist. | Hora | Corredores | Fichas de cão capturadas |
|---|---|---|---|---|---|---|---|
| `b004` | 2237169 | Monmore (4) | A10 | 480 m | 11:01 | 6 (traps 1-6) | 6 de 6 (`c033`…`c038`) |
| `c011` | 2237170 | Monmore (4) | A10 | 480 m | 11:18 | 5 (sem trap 5) | 5 de 5 (`c001`, `c039`…`c042`) |
| `c032` | 2237180 | Monmore (4) | A5 | 480 m | 14:07 | 5 (sem trap 4) | 0 |
| `c047` | 2237096 | Shelbourne Park (21) | OR | 480 m | 19:34 | 6 (traps 1-6) | 0 |

Limites da amostra: só 2 pistas, só corridas "Flat", nenhuma reserva, nenhum trap marcado como vago, nenhum empate em 1º, nenhuma pista de 8 traps. Tudo que depende desses casos está em "Não observado" (seção 12).

---

## 1. Resumo em uma tela

Os dois blocos carregam **a mesma família de 5 listas** (uma linha por trap), mais metadados da corrida. São estatísticas **da corrida** (todos os corredores), não de um cão isolado — inclusive dentro da ficha do cão.

| Medida real (verificada) | Universo | `card.stats` | `dog.header` | Painel do site |
|---|---|---|---|---|
| **M1** vitórias/corridas do cão **na pista de hoje** | cão × pista | `dogPerformance` | `dogPerformance` | 1/5 Dogs Performance |
| **M2** idem, **saindo do trap de hoje** | cão × pista × trap | `trapRecord` (forma B, com `dogId`) | `trapRecord` (forma A′) **e** `trapTrackRecords` (forma B, cópia) | 2/5 Trap Record |
| **M3** idem, **no grade/classe de hoje** | cão × pista × grade | `recordAtThisGrade` | `recordAtThisGrade` | 3/5 Record in this Class |
| **M4** idem, **trap de hoje E grade de hoje** | cão × pista × trap × grade | `trapTrackRecords` (forma A) | **ausente** | 4/5 ou 5/5 (título não capturado) |
| **M5** vitórias de cada trap **na pista, janela recente** (todos os cães) | pista × trap | `recentTrapStats` | `recentTrapStats` | 4/5 ou 5/5 (título não capturado) |

Regra de contagem comum a M1–M4 (verificada, seção 6): só corridas oficiais (`trialFlag == "NT"`), só na pista da corrida de hoje (`trackId`), excluindo não-corredor (`rOutcomeId == "NR"`); vitória = `rOutcomeId == "1"`; todas as distâncias e toda a carreira.

**O nome `trapTrackRecords` significa coisas diferentes nos dois blocos** (M4 no card, cópia de M2 na ficha do cão). É a principal armadilha.

---

## 2. Invólucro e contexto

### 2.1 Invólucro da captura (igual nos 59 arquivos)

| Campo | Tipo | Exemplo (stats) | Exemplo (dog) | Observação |
|---|---|---|---|---|
| `rota` | string | `"/card/blocks.sd"` | `"/dog/blocks.sd"` | |
| `params.blocks` | string CSV | `"card-header,card-pager,card-tabs,card-title,stats"` | `"header,details"` | `card-pager` é pedido mas **não vem** no corpo (4 de 4) |
| `params.tab` | string | `"stats"` | ausente | filtro da aba |
| `params.race_id` | string numérica | `"2237169"` | `"2237170"` | corrida de contexto; presente em 4/4 e 11/11 |
| `params.r_date` | string `YYYY-MM-DD` | `"2026-11-28"` | `"2026-11-28"` | |
| `params.track_id` | string numérica | `"4"`, `"21"` | ausente | presente em 3 de 4 stats (falta em `b004`); o corpo é igual com ou sem |
| `params.dog_id` | string numérica | ausente | `"599494"` | |
| `hash` | string | `"#card/race_id=2237169&r_date=2026-11-28&tab=stats"` | `"#dog/race_id=2237169&r_date=2026-11-28&dog_id=599494"` | fragmento de rota do app |
| `status` | int | `200` | `200` | 200 em 59/59, inclusive nos 3 corpos vazios (nenhum deles é stats/dog) |
| `corpo` | string JSON | `{"stats":{…},"card-header":{…},"card-title":{…},"card-tabs":{…}}` | `{"details":{…},"header":{…}}` | ordem das chaves como mostrado |

O invólucro **não tem carimbo de hora da captura**. As estatísticas mudam a cada resultado novo; hoje só o mtime do arquivo indica quando foram lidas.

### 2.2 O bloco `stats` não se identifica sozinho

`stats` não contém `raceId`, `trackId`, data nem distância. Para amarrar:

| Precisa de | Onde buscar | Tipo / exemplo |
|---|---|---|
| id da corrida | `params.race_id` ou `card-tabs.raceId` | string `"2237169"` |
| id da pista | `card-tabs.trackId` (ou `params.track_id` quando existe) | string `"4"` |
| data | `params.r_date` ou `card-tabs.raceDateDate` | `"2026-11-28"` |
| distância | `card-title.distance` (int `480`) ou `card-tabs.distance` (string `"480"`) | tipos diferentes nos dois blocos irmãos |
| cão de cada trap | `stats.trapRecord[].dogId` (ou `card.dogs[].trapNum/dogId` da aba Card) | string `"599494"` |

Na ficha do cão (`/dog/blocks.sd`) não há `trackId` da corrida de hoje em lugar nenhum: só `header.trackName` ("Monmore"). Os `forms` usam `trackId` ("4") e `trackShortName` ("Monmr"). Para recalcular as medidas a partir dos forms é preciso um mapa nome → id (ex.: lista de reuniões: `track_id 4 ↔ "Monmore"`, `21 ↔ "Shelbourne Park"`) ou o card da mesma corrida.

Variantes do nome da pista (verificado): `stats.trackName` / `header.trackName` = `"Monmore"`, `"Shelbourne Park"` (capitalizado, igual à lista de reuniões); `card-tabs.trackName` = `"MONMORE"`, `"SHELBOURNE PARK"` (maiúsculas; `upper()` bate em 4/4); `card-tabs.rpTrackShortName` = `"Monmr"`, `"ShelPk"`.

---

## 3. Formas dos itens das listas

Três formas de objeto aparecem:

| Forma | Chaves (nesta ordem) | Onde |
|---|---|---|
| **A** (card, genérica) | `wins, total, num, performance, normalized, vacant, hasRun` | `stats.dogPerformance`, `stats.recentTrapStats`, `stats.recordAtThisGrade`, `stats.trapTrackRecords` — 90 itens em 4 arquivos |
| **A′** (dog, genérica) | `wins, total, num, perfomance, normalized, vacant, hasRun` | `header.dogPerformance`, `header.trapRecord`, `header.recordAtThisGrade`, `header.recentTrapStats` — 249 itens em 11 arquivos (45 nos 2 headers distintos) |
| **B** (com cão) | `wins, total, num, normalized, dogId` | `stats.trapRecord` (22 itens) e `header.trapTrackRecords` (61 itens; 11 distintos) |

Diferenças A × A′: nome da chave de percentual (`performance` × `perfomance`, erro de grafia só na ficha do cão), tipo/arredondamento do percentual (int truncado × número com 2 casas) e valor de `vacant` (`0` × `""`).
A forma B não tem percentual, nem `vacant`, nem `hasRun`.

---

## 4. `card.stats` — campo a campo (4 arquivos)

Ordem das chaves de topo (4 de 4): `raceGrade, raceTime, trackName, vacantTraps, reservedTraps, naMessages, dogPerformance, recentTrapStats, recordAtThisGrade, trapTrackRecords, trapRecord` (11 chaves, nenhuma extra).

### 4.1 Escalares e listas de topo

| Caminho | Tipo | Formato | Distintos / faixa | Exemplos reais | Significado | Observações |
|---|---|---|---|---|---|---|
| `stats.raceGrade` | string | código de grade | 3: `"A10"`×2, `"A5"`×1, `"OR"`×1 | `"A10"`, `"A5"`, `"OR"` | grade/classe da corrida de hoje; é o filtro de M3 e M4 | igual a `card-tabs.raceGrade` e `card-title.raceGrade` (4/4) |
| `stats.raceTime` | string | `HH:MM` (dois-pontos) | 4 distintos | `"11:01"`, `"14:07"`, `"19:34"` | hora da corrida | igual a `card-tabs.raceDateTime` (4/4); hora local da pista (inferência) |
| `stats.trackName` | string | nome capitalizado | 2: `"Monmore"`×3, `"Shelbourne Park"`×1 | idem | pista da corrida | ≠ `card-tabs.trackName` (maiúsculas) |
| `stats.vacantTraps` | array | — | sempre `[]` (4/4) | `[]` | lista de traps vagos (inferência pelo nome) | vazio mesmo nas 2 corridas com trap ausente (`c011`, `c032`); tipo dos elementos **não observado** |
| `stats.reservedTraps` | array | — | sempre `[]` (4/4) | `[]` | lista de traps com reserva (inferência pelo nome) | tipo dos elementos **não observado** |
| `stats.naMessages` | objeto | 5 chaves fixas | — | ver 4.2 | textos "sem histórico" por painel | |
| `stats.dogPerformance` | array de forma A | 1 item por corredor | tamanhos 6,5,5,6 (22 itens) | ver 4.3 | **M1** | ordenado por `num` crescente (4/4) |
| `stats.recentTrapStats` | array de forma A | 1 item por trap da pista | sempre 6 (24 itens) | ver 4.4 | **M5** | tem 6 itens mesmo com 5 corredores |
| `stats.recordAtThisGrade` | array de forma A | 1 item por corredor | 6,5,5,6 (22) | ver 4.5 | **M3** | |
| `stats.trapTrackRecords` | array de forma A | 1 item por corredor | 6,5,5,6 (22) | ver 4.6 | **M4** (trap + grade) | nome enganoso; na ficha do cão o mesmo nome é M2 |
| `stats.trapRecord` | array de forma **B** | 1 item por corredor | 6,5,5,6 (22) | ver 4.7 | **M2** | único grupo com `dogId` no card |

### 4.2 `stats.naMessages`

| Caminho | Tipo | Distintos | Exemplos reais | Significado | Observações |
|---|---|---|---|---|---|
| `stats.naMessages.all_time` | string | 2 | `"No previous form at Monmore"`, `"No previous form at Shelbourne Park"` | texto para cão sem corrida na pista (M1) | termina com `stats.trackName` (4/4) |
| `stats.naMessages.trap` | string | 2 | `"No previous form from this trap at Monmore"` | texto para M2 com total 0 | o próprio texto confirma "at <pista>" |
| `stats.naMessages.at_this_grade` | string | 2 | `"No previous form in this grade at Monmore"` | texto para M3 com total 0 | idem |
| `stats.naMessages.annual_trap` | string | 1 | `""` (4/4) | sem texto | chave sugere "trap anual"; nenhum grupo observado corresponde a um período anual |
| `stats.naMessages.recent_trap` | string | 1 | `""` (4/4) | sem texto | por nome, liga-se a `recentTrapStats` (inferência) |

As mensagens são montadas no servidor com o nome da pista; não há texto para M4. Uso provável: exibir quando `total == "0"` (inferência; a amostra não tem tela).

### 4.3 `stats.dogPerformance[]` — M1 (22 itens)

| Caminho | Tipo | Formato | Distintos / faixa | Exemplos reais | Significado | Observações |
|---|---|---|---|---|---|---|
| `…[].num` | string | inteiro em string | 6: `"1"`…`"6"` (1,2,3,6 ×4; 4,5 ×3) | `"1"`, `"5"`, `"6"` | número do trap na corrida de hoje = o corredor daquele trap | conjunto igual aos traps de `card.dogs` (4/4); **não** é índice do array |
| `…[].wins` | string | inteiro em string | 12 distintos, 0–22 | `"3"`, `"10"`, `"22"` | vitórias do cão na pista | |
| `…[].total` | string | inteiro em string | 17 distintos, 1–162 | `"18"`, `"139"`, `"162"` | corridas oficiais do cão na pista (sem NR) | mediana 19; nenhum 0 na amostra |
| `…[].performance` | number (int) | 0–100 | 17 distintos, 0–75 | `16` (3/18), `7` (10/139), `75` (3/4) | `floor(100*wins/total)` | truncado, não arredondado (5/28 → `17`, não 18) |
| `…[].normalized` | number (int) | 0–100 | 15 distintos, 1–100 | `11`, `86`, `100` | `round(100*total/maior total do grupo)` — tamanho da barra | **não é taxa de vitória** |
| `…[].vacant` | number (int) | — | sempre `0` (22/22) | `0` | marca de trap vago (inferência) | valor verdadeiro nunca observado |
| `…[].hasRun` | string | inteiro em string | igual a `total` (22/22) | `"18"`, `"162"` | número de corridas (redundante) | apesar do nome, não é booleano |

Exemplos completos: `{"wins":"3","total":"18","num":"1","performance":16,"normalized":11,"vacant":0,"hasRun":"18"}` · `{"wins":"18","total":"162","num":"5","performance":11,"normalized":100,"vacant":0,"hasRun":"162"}` · `{"wins":"3","total":"4","num":"1","performance":75,"normalized":50,"vacant":0,"hasRun":"4"}`.

### 4.4 `stats.recentTrapStats[]` — M5 (24 itens)

| Caminho | Tipo | Distintos / faixa | Exemplos reais | Significado | Observações |
|---|---|---|---|---|---|
| `…[].num` | string | `"1"`…`"6"`, 4 vezes cada | `"1"`, `"4"` | número do trap **da pista** (não um cão) | sempre 6 itens, inclusive para trap sem corredor hoje |
| `…[].wins` | string | 8 distintos, 5–16 | `"16"`, `"11"`, `"5"` | corridas vencidas por aquele trap na janela | soma dos 6 = `total` (4/4: 72, 72, 72, 42) |
| `…[].total` | string | 2: `"72"`×18 (Monmore), `"42"`×6 (Shelbourne) | `"72"`, `"42"` | **número de corridas na janela**, igual para os 6 traps | não é "vezes em que o trap teve corredor" (ver 7.5) |
| `…[].performance` | number (int) | 8 distintos, 11–23 | `22` (16/72), `15` (11/72), `11` (5/42) | `floor(100*wins/total)` | esperado sem viés ≈ 16 |
| `…[].normalized` | number (int) | sempre `100` (24/24) | `100` | barra cheia (totais iguais) | sem informação |
| `…[].vacant` | number (int) | sempre `0` (24/24) | `0` | — | |
| `…[].hasRun` | string | igual a `total` (24/24) | `"72"` | redundante | |

Valores por pista: Monmore `16/72, 11/72, 11/72, 14/72, 10/72, 10/72` (idêntico em `b004`, `c011`, `c032`); Shelbourne Park `10/42, 7/42, 8/42, 6/42, 6/42, 5/42`.

### 4.5 `stats.recordAtThisGrade[]` — M3 (22 itens)

| Caminho | Tipo | Distintos / faixa | Exemplos reais | Significado | Observações |
|---|---|---|---|---|---|
| `…[].num` | string | `"1"`…`"6"` | `"3"` | trap de hoje = corredor | |
| `…[].wins` | string | 7 distintos, 0–10 (`"0"` em 11 de 22) | `"1"`, `"7"`, `"10"` | vitórias do cão na pista em corridas com o mesmo código de grade | |
| `…[].total` | string | 10 distintos, 0–88 | `"8"`, `"88"`, `"0"` | corridas do cão na pista nesse grade | mediana 4; 3 de 22 com 0; 13 de 22 com menos de 5 |
| `…[].performance` | number (int) | 10 distintos, 0–66 | `12` (1/8), `35` (5/14), `66` (2/3) | `floor(100*wins/total)`; `0` quando `total` é 0 | |
| `…[].normalized` | number (int) | 15 distintos, 0–100 | `9`, `81`, `100` | barra relativa ao maior `total` do grupo | `0` quando `total` é 0 |
| `…[].vacant` | number (int) | sempre `0` | `0` | — | |
| `…[].hasRun` | string | igual a `total` | `"8"`, `"0"` | redundante | |

Item sem histórico: `{"wins":"0","total":"0","num":"6","performance":0,"normalized":0,"vacant":0,"hasRun":"0"}`.

### 4.6 `stats.trapTrackRecords[]` — M4, trap + grade (22 itens)

| Caminho | Tipo | Distintos / faixa | Exemplos reais | Significado | Observações |
|---|---|---|---|---|---|
| `…[].num` | string | `"1"`…`"6"` | `"3"` | trap de hoje = corredor | |
| `…[].wins` | string | 5 distintos, 0–5 (`"0"` em 16 de 22) | `"1"`, `"3"`, `"5"` | vitórias do cão na pista, saindo do trap de hoje **e** no grade de hoje | |
| `…[].total` | string | 8 distintos, 0–32 | `"5"`, `"32"`, `"0"` | corridas nessa interseção | mediana 1; 10 de 22 com 0; 18 de 22 com menos de 5 |
| `…[].performance` | number (int) | 6 distintos, 0–50 | `20` (1/5), `9` (3/32), `33` (5/15) | `floor(100*wins/total)` | |
| `…[].normalized` | number (int) | 7 distintos, 0–100 | `16`, `47`, `100` | barra relativa ao maior `total` do grupo | |
| `…[].vacant` | number (int) | sempre `0` | `0` | — | |
| `…[].hasRun` | string | igual a `total` | `"5"`, `"0"` | redundante | |

Sempre ≤ M2 e ≤ M3 do mesmo cão, em vitórias e em corridas (22 de 22).

### 4.7 `stats.trapRecord[]` — M2, forma B (22 itens)

| Caminho | Tipo | Distintos / faixa | Exemplos reais | Significado | Observações |
|---|---|---|---|---|---|
| `…[].num` | string | `"1"`…`"6"` | `"1"` | trap de hoje | |
| `…[].wins` | string | 6 distintos, 0–6 | `"3"`, `"5"`, `"6"` | vitórias do cão na pista saindo do trap de hoje | |
| `…[].total` | string | 17 distintos, 0–55 | `"13"`, `"55"`, `"0"` | corridas do cão na pista nesse trap | mediana 8,5; 5 de 22 com 0 |
| `…[].normalized` | number (int) | 14 distintos, 0–100 | `24`, `67`, `100` | barra relativa ao maior `total` do grupo | |
| `…[].dogId` | string | 22 distintos, `"569968"`…`"602762"` | `"599494"`, `"576853"` | id do cão que corre naquele trap | bate com `card.dogs[trapNum].dogId` em 4/4 corridas |

Sem `performance`, `vacant` e `hasRun`: o percentual precisa ser calculado. Exemplo: `{"wins":"3","total":"13","num":"1","normalized":24,"dogId":"599494"}`.

---

## 5. `dog.header` — campo a campo (11 arquivos, 2 headers distintos)

Ordem das chaves de topo (11 de 11): `dogPerformance, trapRecord, recordAtThisGrade, recentTrapStats, trapTrackRecords, naMessages, trackName, raceTime, reservedTraps, vacantTraps, raceGrade`.

O header é **por corrida**, não por cão: os 6 arquivos da corrida 2237169 têm headers idênticos entre si (mesmos valores, mesmos tipos, mesma ordem de chaves), e os 5 da corrida 2237170 também — 1 header distinto por corrida. Para achar a linha do cão da ficha: `num == details.dogInfo.trapNum` (ou `header.trapTrackRecords[].dogId == params.dog_id`; as duas formas concordam em 11/11).

### 5.1 Escalares e listas de topo

| Caminho | Tipo | Formato | Distintos | Exemplos reais | Significado | Observações |
|---|---|---|---|---|---|---|
| `header.trackName` | string | capitalizado | 1: `"Monmore"` (11/11) | `"Monmore"` | pista da corrida de contexto | igual ao do card |
| `header.raceTime` | string | `HH.MM` (**ponto**) | 2: `"11.01"`×6, `"11.18"`×5 | `"11.01"` | hora da corrida de contexto | no card é `"11:01"`; trocar `.` por `:` bate em 11/11. Não converter para número (`"11.10"` viraria 11.1) |
| `header.raceGrade` | string | código de grade | 1: `"A10"` (11/11) | `"A10"` | grade da corrida de contexto | igual ao card (11/11) |
| `header.vacantTraps` | array | — | sempre `[]` (11/11) | `[]` | ver 4.1 | vazio também na corrida sem trap 5 |
| `header.reservedTraps` | array | — | sempre `[]` (11/11) | `[]` | ver 4.1 | |
| `header.naMessages` | objeto | 5 chaves | idêntico ao do card da mesma corrida (2/2) | `{"all_time":"No previous form at Monmore", …, "annual_trap":"", "recent_trap":""}` | ver 4.2 | |
| `header.dogPerformance` | array de forma A′ | 1 por corredor | tamanhos 6 (×6 arquivos) e 5 (×5) | ver 5.2 | **M1** | mesmos `num/wins/total/normalized` do card (2/2 corridas) |
| `header.trapRecord` | array de forma A′ | 1 por corredor | 6 / 5 | ver 5.2 | **M2** | no card este nome tem forma B |
| `header.recordAtThisGrade` | array de forma A′ | 1 por corredor | 6 / 5 | ver 5.2 | **M3** | |
| `header.recentTrapStats` | array de forma A′ | 1 por trap da pista | sempre 6 | ver 5.2 | **M5** | |
| `header.trapTrackRecords` | array de forma **B** | 1 por corredor | 6 / 5 | ver 5.3 | **cópia de M2** com `dogId` | no card este nome é M4 |

### 5.2 Itens de forma A′ (`dogPerformance`, `trapRecord`, `recordAtThisGrade`, `recentTrapStats`)

Contagens sobre os 2 headers distintos (11 itens por grupo de cão, 12 em `recentTrapStats`).

| Caminho | Tipo | Distintos / faixa | Exemplos reais | Significado | Observações |
|---|---|---|---|---|---|
| `header.<grupo>[].num` | string | `"1"`…`"6"` | `"1"`, `"6"` | trap (corredor em M1–M3; trap da pista em M5) | |
| `header.<grupo>[].wins` | string | M1 0–22; M2 0–6; M3 0–10; M5 10–16 | `"3"`, `"18"`, `"16"` | vitórias | iguais às do card |
| `header.<grupo>[].total` | string | M1 1–162; M2 1–55; M3 0–88; M5 `"72"` | `"18"`, `"55"`, `"72"` | corridas | iguais às do card |
| `header.<grupo>[].perfomance` | number (float **ou** int) | M1 0–17.86 (9 float, 2 int); M2 0–23.08; M3 0–50 (5 float, 6 int); M5 13.89–22.22 | `16.67` (3/18), `7.19` (10/139), `12.5` (1/8), `25` (1/4), `0` | `round(100*wins/total, 2)` | grafia errada (falta um "r"); vem sem zeros à direita (`12.5`, `13.1`), inteiro quando exato |
| `header.<grupo>[].normalized` | number (int) | M1 1–100; M2 2–100; M3 0–100; M5 sempre 100 | `11`, `86`, `100` | barra relativa ao maior `total` do grupo | igual ao do card |
| `header.<grupo>[].vacant` | string | sempre `""` (249/249 itens nos 11 arquivos) | `""` | marca de trap vago (inferência) | no card é `0` (number) |
| `header.<grupo>[].hasRun` | string | igual a `total` (249/249) | `"18"`, `"0"` | redundante | |

Exemplos completos: `{"wins":"3","total":"18","num":"1","perfomance":16.67,"normalized":11,"vacant":"","hasRun":"18"}` · `{"wins":"1","total":"4","num":"6","perfomance":25,"normalized":5,"vacant":"","hasRun":"4"}` · `{"wins":"16","total":"72","num":"1","perfomance":22.22,"normalized":100,"vacant":"","hasRun":"72"}`.

### 5.3 `header.trapTrackRecords[]` — forma B, cópia de M2

| Caminho | Tipo | Distintos / faixa | Exemplos reais | Significado | Observações |
|---|---|---|---|---|---|
| `…[].num` | string | `"1"`…`"6"` | `"3"` | trap de hoje | |
| `…[].wins` | string | 0–6 | `"3"`, `"5"` | = `header.trapRecord[].wins` | 11 de 11 itens iguais |
| `…[].total` | string | 1–55 | `"13"`, `"55"` | = `header.trapRecord[].total` | 11 de 11 |
| `…[].normalized` | number (int) | 2–100 | `24`, `100` | = `header.trapRecord[].normalized` | 11 de 11 |
| `…[].dogId` | string | 11 distintos | `"599494"`, `"579957"` | id do cão do trap | = `stats.trapRecord[].dogId` do card (11 de 11) |

Este grupo é item a item idêntico a `card.stats.trapRecord` da mesma corrida (mesma forma, mesmos valores, 2 de 2 corridas).

---

## 6. Semântica verificada de cada grupo

### 6.1 Definição operacional (reproduz os números a partir de `details.forms`)

Seja `F` a lista `details.forms` do cão, `T` o `trackId` da corrida de hoje, `K` o trap de hoje (`details.dogInfo.trapNum`) e `G` o grade de hoje (`header.raceGrade`).

```
base = [f for f in F if f.trialFlag == "NT" and f.trackId == T and f.rOutcomeId != "NR"]
venceu(f) = (f.rOutcomeId == "1")

M1 dogPerformance      = base
M2 trapRecord          = [f in base if f.trapNum == K]
M3 recordAtThisGrade   = [f in base if f.rGradeCde == G]
M4 trapTrackRecords*   = [f in base if f.trapNum == K and f.rGradeCde == G]     (* só no card)
wins = quantos venceram ; total = tamanho da lista
```

### 6.2 Confirmação com a forma vitalícia (11 cães com ficha completa)

| dog_id | Nome | Trap | M1 site | M2 site | M3 site | M4 site (card) | Recalculado dos forms |
|---|---|---|---|---|---|---|---|
| 595638 | Seven Stars | 1 | 5/40 | 0/9 | 2/4 | 0/0 | igual nos 4 |
| 599494 | Freyas Fancy | 1 | 3/18 | 3/13 | 1/8 | 1/5 | igual nos 4 |
| 602762 | Sugar Flytline | 2 | 0/1 | 0/1 | 0/1 | 0/1 | igual nos 4 |
| 576853 | Bombay Lucky | 3 | 10/139 | 5/55 | 7/88 | 3/32 | igual nos 4 |
| 597149 | Yama Romeo | 4 | 5/28 | 1/15 | 3/13 | 1/5 | igual nos 4 |
| 569968 | Elderberry Flash | 5 | 18/162 | 6/37 | 10/71 | 5/15 | igual nos 4 |
| 599954 | Longacres Spider | 6 | 2/18 | 2/14 | 1/4 | 1/4 | igual nos 4 |
| 599499 | Dhustone Nita | 2 | 2/20 | 1/11 | 1/5 | 0/4 | igual nos 4 |
| 587143 | Blue Woody | 3 | 11/84 | 5/40 | 0/1 | 0/0 | igual nos 4 |
| 597250 | Swift Style | 4 | 6/37 | 2/17 | 5/14 | 2/4 | igual nos 4 |
| 579957 | Aero Dignity | 6 | 22/126 | 1/8 | 0/0 | 0/0 | igual nos 4 |

**Batem 44 de 44 comparações** (11 cães × 4 medidas), vitórias e corridas. Arquivo: `saida_26_verifica_final.txt`.

### 6.3 Por que cada cláusula da regra é necessária (hipóteses rejeitadas)

| Hipótese alternativa | Acertos | Contra-exemplo |
|---|---|---|
| M1 incluindo trials | 0 de 11 | 602762: daria 1/4, site mostra 0/1 (3 dos 4 forms são trials T1/T3) |
| M1 sem excluir `NR` | 9 de 11 | 569968: 18/165 × 18/162 (3 forms NR); 587143: 11/85 × 11/84 |
| M2 sem excluir `NR` | 10 de 11 | 587143: 5/41 × 5/40 (NR no trap 3) |
| M3 sem excluir `NR` | 10 de 11 | 569968: 10/73 × 10/71 (2 NR em A10) |
| M1 em todas as pistas | 9 de 11 | 576853: 11/142 × 10/139 (3 corridas em Oxford); 579957: 22/130 × 22/126 |
| M2 em todas as pistas | 9 de 11 | 576853: 6/57 × 5/55; 579957: 1/9 × 1/8 |
| M4 = trap + distância | 1 de 11 | 576853: 4/42 × 3/32 |
| M4 = trap nos últimos 365 / 180 / 90 dias | 1 / 1 / 2 de 11 | 569968: 1/6 × 5/15 |
| M4 = trap no ano civil | 1 de 11 | 599494: 3/13 × 1/5 |

Para M3 e M4, "na pista" × "todas as pistas" não se distingue nos 11 cães vitalícios (nenhum correu A10 fora de Monmore). A distinção vem dos últimos 5 forms da aba Form (cães sem ficha vitalícia):

| Cão (corrida) | Evidência nos últimos 5 forms | Site | Conclusão |
|---|---|---|---|
| Droopys Unreal, trap 2 (Shelbourne, OR) | 4 corridas OR em Cork, 2 vitórias | M3 = 0/5 | M3 não conta outras pistas |
| Shebeen Flyer, trap 6 (Shelbourne, OR) | 3 corridas OR em Limerick/Kilkenny (1 vitória), 2 delas do trap 6 | M3 = 0/1, M4 = 0/1 | M3 e M4 só na pista |
| Droopys Monk, trap 5 (Shelbourne, OR) | 1 corrida OR do trap 5 em Cork | M2 = 0/0, M4 = 0/0 | M2 e M4 só na pista |
| Traumatised, trap 5 (Monmore, A5) | 1 corrida do trap 5 em Shelbourne | M1 = 0/1, M2 = 0/0 | M1 e M2 só na pista |

São 7 refutações da leitura "todas as pistas" em 4 cães. As frases de `naMessages` dizem o mesmo ("…from this trap **at Monmore**", "…in this grade **at Monmore**").

### 6.4 Checagens adicionais nas corridas sem ficha vitalícia

- Limite inferior: para os 22 corredores das 4 corridas, o que se conta nos últimos 5 forms (regra 6.1) nunca excede o que o site mostra — **88 de 88** checagens, 0 violações (`saida_13_parcial_formtab.txt`).
- Igualdade exata quando os 5 forms cobrem tudo, nos 11 cães sem ficha: 8 casos com total > 0, entre eles Portumna Levi (Shelbourne, trap 3: M1 1/5, M2 0/3, M3 0/1, M4 0/1 — os quatro batem) e Cash Buyer (trap 4: M1 2/4; um trial T2 vencido fica de fora e uma corrida S2 de 320 m entra, confirmando "sem trials, todas as distâncias").
- Invariantes de subconjunto nos 22 corredores: M2 ≤ M1, M3 ≤ M1, M4 ≤ M2, M4 ≤ M3 e `M2 + M3 − M4 ≤ M1` (corridas e vitórias) — **22 de 22** cada (`saida_30_invariantes.txt`).

### 6.5 Detalhes da regra

- Trial × corrida oficial: nos 763 forms das 11 fichas, `trialFlag == "NT"` ⇔ `rTypeCde == "F"` ⇔ `resultsAvailable == 1` ⇔ `rGradeCde != ""` (763 de 763). Trials têm `trialFlag` `T1`–`T4`.
- `NR` (não-corredor): 5 forms, todos `NT`, com `rOutcomeDesc "NR"`, `calcRTimeS "0.00"`, peso vazio e motivo em `closeUpCmnt` (`"Lame"`, `"In Season"`, `"WtVartn"`, `"Non Arrival"`). **Não contam** como corrida.
- Corrida terminada com queda/muito atrás (`rpDistDesc "dist"`, `calcRTimeS "0.00"`, mas com colocação 3–6): 6 forms; **contam** como corrida.
- Empate: 1 form com `rOutcomeId "3="` (`"=3rd"`): conta como corrida, não como vitória. Empate em 1º não foi observado.
- Grade comparado por igualdade exata do código (`"A10"` ≠ `"A9"`); mapa código ↔ `raceGradeId` é 1:1 nos dados (`A10`↔15, `A5`↔10, `OR`↔1, `OR2`↔432…). Não se sabe se `OR`, `OR1`, `OR2`… são tratados como a mesma classe.
- Carreira inteira, sem corte de data: 569968 tem forms desde 2022-12-27 e bate com 162 corridas.

---

## 7. `recentTrapStats` (M5) — o que se sabe

1. **É da pista, não do cão**: sempre 6 itens (`num` 1–6), mesmo quando a corrida tem 5 corredores (`c011` sem trap 5, `c032` sem trap 4).
2. **Independe da corrida e do grade**: idêntico nas 3 corridas de Monmore (A10 11:01, A10 11:18, A5 14:07). Independência de distância não é testável (as 3 são de 480 m).
3. **`total` é igual nos 6 traps** e **a soma das vitórias é igual a `total`** (4 de 4: 16+11+11+14+10+10 = 72; 10+7+8+6+6+5 = 42). Logo `total` é o número de corridas na janela e cada corrida contribui com 1 vencedor.
4. **`total` não é o número de vezes em que o trap teve corredor**: 8 das 12 corridas de Monmore de 28/11 (manhã) têm um trap ausente; se o denominador fosse ocupação, os 6 totais difeririam (inferência forte). Consequência: `performance` aqui é "fatia das corridas vencidas pelo trap", ligeiramente menor que a taxa por largada.
5. **Janela**: tamanho não declarado em lugar nenhum. Monmore = 72 corridas, Shelbourne Park = 42.
   - Limite verificado: desde 2026-11-09 há pelo menos 75 corridas oficiais distintas de Monmore nos forms capturados (> 72), portanto a janela **não alcança 09/11** — tem menos de 19 dias (`saida_21_janela_monmore.txt`).
   - Inferência: Monmore corre ~6 reuniões de 12 corridas por semana (padrão visto nos forms: seg, ter, qua, qui e duas no sábado) → 72 ≈ 7 dias. A agenda de resultados do site também lista 7 dias. Não confirmável sem os resultados de 24–27/11.
   - Shelbourne em 27/11 (arquivo de resultados `c051`): 10 corridas, vencedores por trap 2,4,1,2,0,1 — compatível (≤ 10,7,8,6,6,5), mas não prova que o dia esteja incluído.
6. Vale o mesmo valor nos dois blocos (card e ficha do cão), 2 de 2 corridas.

---

## 8. Fórmulas dos campos derivados

| Campo | Fórmula verificada | Acertos | Alternativas rejeitadas |
|---|---|---|---|
| `performance` (card) | `floor(100 * wins / total)`, int; `0` se `total == 0` | 90 de 90 | arredondar para o inteiro mais próximo: 72 de 90 |
| `perfomance` (dog) | `round(100 * wins / total, 2)`; inteiro JSON quando exato; `0` se `total == 0` | 45 de 45 | truncar em 2 casas: 28 de 45 |
| `normalized` | `round_half_up(100 * total / max(total do mesmo grupo na mesma corrida))` | 112 de 112 (card) + 56 de 56 (dog) | `100*wins/total`: 20 de 112; `100*total/soma`: 19 de 112; arredondamento bancário: 105 de 112 |
| `hasRun` | `== total` (string) | 90 de 90 + 45 de 45 | — |
| `vacant` | constante: `0` (card) / `""` (dog) | 90 de 90 + 45 de 45 | — |

`normalized` com todos os totais do grupo iguais a 0 não foi observado (nenhum grupo assim nas 4 corridas).

Mesmo cão, dois percentuais: 5/28 → `performance 17` no card e `perfomance 17.86` na ficha; 1/8 → `12` × `12.5`; 5/14 → `35` × `35.71`.

---

## 9. Diferenças entre os dois blocos

| Aspecto | `card.stats` | `dog.header` |
|---|---|---|
| Chave de percentual | `performance` | `perfomance` (grafia errada; 0 ocorrências de `performance` nas 11 fichas e 0 de `perfomance` nos 4 cards) |
| Tipo do percentual | int truncado | número com até 2 casas (float ou int) |
| `vacant` | `0` (number) | `""` (string) |
| `raceTime` | `"11:01"` | `"11.01"` |
| `trapRecord` | forma B (`dogId`, sem percentual) | forma A′ (com `perfomance`, `vacant`, `hasRun`) |
| `trapTrackRecords` | forma A — **M4, trap + grade** | forma B — **cópia de M2** (trap), com `dogId` |
| Medida M4 (trap + grade) | presente | **ausente** |
| Onde está o `dogId` | `trapRecord[]` | `trapTrackRecords[]` |
| Ordem das chaves de topo | escalares primeiro, grupos depois | grupos primeiro, escalares depois |
| Ordem dos grupos | dogPerformance, recentTrapStats, recordAtThisGrade, trapTrackRecords, trapRecord | dogPerformance, trapRecord, recordAtThisGrade, recentTrapStats, trapTrackRecords |
| Valores de M1, M2, M3, M5 e `normalized` | — | idênticos aos do card da mesma corrida (2 de 2 corridas, todos os itens) |

Matriz de igualdade de `(num, wins, total)` entre grupos, igual nas 2 corridas com os dois blocos:

| | hdr.dogPerformance | hdr.trapRecord | hdr.recordAtThisGrade | hdr.recentTrapStats | hdr.trapTrackRecords |
|---|---|---|---|---|---|
| stats.dogPerformance | **igual** | – | – | – | – |
| stats.trapRecord | – | **igual** | – | – | **igual** |
| stats.recordAtThisGrade | – | – | **igual** | – | – |
| stats.recentTrapStats | – | – | – | **igual** | – |
| stats.trapTrackRecords | – | – | – | – | – (sem equivalente) |

---

## 10. Armadilhas

1. **`trapTrackRecords` tem dois significados.** No card é M4 (cão no trap de hoje **e** no grade de hoje; ex. corrida 2237169: `1/5, 0/1, 3/32, 1/5, 5/15, 1/4`). Na ficha do cão é cópia de M2 (`3/13, 0/1, 5/55, 1/15, 6/37, 2/14`). Normalizar pelo nome mistura as duas coisas.
2. **`trapRecord` muda de forma.** Card: sem percentual, com `dogId`. Ficha: com `perfomance`, sem `dogId`. Um leitor que espere `performance` em todo grupo recebe `undefined` no card.
3. **`perfomance` (sem o segundo "r")** só na ficha do cão; `performance` só no card. Ler `item.performance ?? item.perfomance`, ou melhor, recalcular.
4. **Os dois percentuais não são comparáveis sem recalcular**: truncado inteiro × 2 casas arredondadas (17 × 17.86).
5. **`normalized` não é taxa de acerto nem valor normalizado de desempenho**: é o comprimento da barra de "corridas" relativo ao cão com mais corridas daquele grupo, naquela corrida. Não compara entre grupos nem entre corridas. Em `recentTrapStats` é sempre 100.
6. **Contagens são strings** (`wins`, `total`, `num`, `hasRun`, `dogId`). Em JS, `"0"` é verdadeiro: `if (item.total)` ou `if (item.hasRun)` passa com zero corridas; `"139" < "18"` na ordenação de strings. Converter com `Number()` antes de qualquer teste.
7. **`hasRun` não é booleano**: é o mesmo número de `total`, em string.
8. **`vacant` tem tipos diferentes** (`0` × `""`) e nunca apareceu com valor verdadeiro; `vacantTraps`/`reservedTraps` vieram `[]` em 15 de 15 respostas, mesmo com trap ausente. Não usar esses campos para detectar trap vago: comparar os `num` presentes com 1–6.
9. **Trap ausente some das listas de cão**: `c011` e `c032` têm 5 itens (sem o trap 5 / 4). O índice do array não é `trap − 1`; indexar sempre por `num`. `recentTrapStats` continua com 6.
10. **O header da ficha é da corrida inteira**, repetido em cada ficha (6 e 5 cópias idênticas na amostra). Gravar como atributo do cão duplica dados e perde o contexto (trap, grade e pista de hoje). O mesmo cão em outra corrida terá outro header.
11. **`raceTime` com ponto na ficha** (`"11.01"`) e dois-pontos no card (`"11:01"`); tratar como texto.
12. **As estatísticas só valem para a pista de hoje.** Um cão recém-transferido aparece com 0/0 ou 0/1 mesmo com carreira longa em outra pista (Droopys Unreal: 0/5 em OR em Shelbourne, com 2 vitórias OR recentes em Cork).
13. **Trials não contam, `NR` não conta.** Contar `details.forms` sem esses filtros superestima (602762: 4 forms, 1 corrida).
14. **Amostras minúsculas**: em M4, 10 de 22 corredores têm 0 corridas e 18 de 22 têm menos de 5; em M3, 13 de 22 têm menos de 5. `performance` 50 pode ser 2/4; 0 pode ser 0/0 ou 0/5.
15. **`performance == 0` é ambíguo**: vale tanto para "nunca correu" (`total "0"`) quanto para "correu e nunca venceu". Distinguir por `total`.
16. **`recentTrapStats.total` é número de corridas da janela, igual nos 6 traps**, não largadas por trap; e a janela não é informada (72 em Monmore, 42 em Shelbourne).
17. **`stats` não traz ids**: sem `race_id`/`trackId`/data dentro do bloco. Guardar junto os `params` do invólucro e `card-tabs`.
18. **Nome da pista em três grafias** (`Monmore`, `MONMORE`, `Monmr`); juntar por `trackId`.
19. **Grade por igualdade exata de código**: `raceGrade "OR"` reúne corridas abertas muito diferentes; `A10` é específico. O valor de M3 tem pesos diferentes conforme o tipo de grade.
20. **Sem carimbo de captura**: os números mudam a cada reunião; duas capturas da mesma corrida em dias diferentes não precisam bater.
21. **`naMessages.annual_trap` existe mas nenhum grupo é anual** (hipóteses de 365 dias / ano civil para M4: 1 de 11). Não rotular nada como "último ano".
22. **`rInstId` vazio em trials antigos** (6 forms em 2 fichas): não deduplicar forms só por `rInstId` ao recalcular.

---

## 11. Rótulos curtos sugeridos (PT-BR)

| Medida | Grupo (card / dog) | Rótulo curto | Legenda |
|---|---|---|---|
| M1 | `dogPerformance` / `dogPerformance` | **Na pista** | vitórias/corridas do cão em <pista> (carreira) |
| M2 | `trapRecord` / `trapRecord` | **Neste trap** | vitórias/corridas do cão em <pista> saindo do trap de hoje |
| M3 | `recordAtThisGrade` / `recordAtThisGrade` | **Nesta classe** | vitórias/corridas do cão em <pista> no grade de hoje |
| M4 | `trapTrackRecords` (só card) | **Trap + classe** | vitórias/corridas do cão em <pista>, trap de hoje e grade de hoje |
| M5 | `recentTrapStats` / `recentTrapStats` | **Traps da pista (recente)** | corridas vencidas por cada trap em <pista> nas últimas N corridas |
| — | `header.trapTrackRecords` (dog) | não exibir | duplicata de "Neste trap" |

Títulos originais conhecidos: "1/5 - Dogs Performance", "2/5 - Trap Record", "3/5 - Record in this Class". Os títulos 4/5 e 5/5 não estão nas capturas; pelos dados correspondem a M4 e M5, em ordem desconhecida.

---

## 12. Não observado / em aberto

| Ponto | Situação |
|---|---|
| Títulos e ordem dos painéis 4/5 e 5/5 | não capturados; conferir na tela com os números da seção 13 |
| Janela exata de `recentTrapStats` | desconhecida; < 19 dias em Monmore (verificado), ~7 dias (inferência) |
| `recentTrapStats` por distância | não testável (todas as corridas de 480 m) |
| Conteúdo de `vacantTraps` / `reservedTraps` e `vacant` verdadeiro | nunca preenchidos |
| Corrida com reserva (`dogInfo.reserved`, `card.dogs[].reserved`) | sempre `""` |
| Empate em 1º (`rOutcomeId "1="`?) contar como vitória | não observado |
| Pistas com 8 traps, corridas com barreiras ou handicap | não observadas |
| `OR` × `OR1`/`OR2` como mesma classe | não testável |
| `/dog/blocks.sd` sem `race_id` (ficha aberta fora de um card) | não capturado; o header pode vir diferente ou vazio |
| `normalized` quando todos os totais do grupo são 0 | não observado |
| Comportamento em corrida já disputada (aba de resultados) | não capturado |

---

## 13. Valores brutos das 4 respostas `stats` (referência)

Formato `trap:vitórias/corridas`.

**`b004` — 2237169, Monmore, A10, 11:01**
- dogPerformance: `1:3/18 2:0/1 3:10/139 4:5/28 5:18/162 6:2/18`
- trapRecord: `1:3/13 2:0/1 3:5/55 4:1/15 5:6/37 6:2/14`
- recordAtThisGrade: `1:1/8 2:0/1 3:7/88 4:3/13 5:10/71 6:1/4`
- trapTrackRecords: `1:1/5 2:0/1 3:3/32 4:1/5 5:5/15 6:1/4`
- recentTrapStats: `1:16/72 2:11/72 3:11/72 4:14/72 5:10/72 6:10/72`

**`c011` — 2237170, Monmore, A10, 11:18 (sem trap 5)**
- dogPerformance: `1:5/40 2:2/20 3:11/84 4:6/37 6:22/126`
- trapRecord: `1:0/9 2:1/11 3:5/40 4:2/17 6:1/8`
- recordAtThisGrade: `1:2/4 2:1/5 3:0/1 4:5/14 6:0/0`
- trapTrackRecords: `1:0/0 2:0/4 3:0/0 4:2/4 6:0/0`
- recentTrapStats: igual a `b004`

**`c032` — 2237180, Monmore, A5, 14:07 (sem trap 4)**
- dogPerformance: `1:2/11 2:12/56 3:12/53 5:0/1 6:9/30`
- trapRecord: `1:1/6 2:6/27 3:1/3 5:0/0 6:6/23`
- recordAtThisGrade: `1:0/5 2:1/4 3:0/1 5:0/1 6:0/0`
- trapTrackRecords: `1:0/2 2:0/3 3:0/0 5:0/0 6:0/0`
- recentTrapStats: igual a `b004`

**`c047` — 2237096, Shelbourne Park, OR, 19:34**
- dogPerformance: `1:3/4 2:3/8 3:1/5 4:2/4 5:2/8 6:3/4`
- trapRecord: `1:0/0 2:0/0 3:0/3 4:0/0 5:0/0 6:1/2`
- recordAtThisGrade: `1:2/3 2:0/5 3:0/1 4:0/0 5:2/8 6:0/1`
- trapTrackRecords: `1:0/0 2:0/0 3:0/1 4:0/0 5:0/0 6:0/1`
- recentTrapStats: `1:10/42 2:7/42 3:8/42 4:6/42 5:6/42 6:5/42`

Headers das fichas: corrida 2237169 = valores de `b004` (com `trapTrackRecords` = linha de trapRecord); corrida 2237170 = valores de `c011` (idem).

---

## 14. Recomendações para o normalizador

1. **Modelo canônico por corrida**, não por cão:

```
EstatisticasCorrida {
  raceId, rDate, trackId, trackName, raceGrade, raceTime ("HH:MM"),
  fonte: "card.stats" | "dog.header", capturadoEm,
  corredores: { [trap]: {
      dogId,
      naPista:    { vitorias, corridas },        // M1
      nesteTrap:  { vitorias, corridas },        // M2
      nestaClasse:{ vitorias, corridas },        // M3
      trapClasse: { vitorias, corridas } | null  // M4: null quando a fonte é dog.header
  } },
  trapsDaPista: { [1..6]: { vitorias, corridasNaJanela } }   // M5
}
```

2. **Mapear por bloco de origem, nunca só pelo nome do grupo**:

| Destino | de `card.stats` | de `dog.header` |
|---|---|---|
| naPista | `dogPerformance` | `dogPerformance` |
| nesteTrap | `trapRecord` | `trapRecord` |
| nestaClasse | `recordAtThisGrade` | `recordAtThisGrade` |
| trapClasse | `trapTrackRecords` | — (deixar `null`; ou recalcular dos forms) |
| trapsDaPista | `recentTrapStats` | `recentTrapStats` |
| dogId por trap | `trapRecord[].dogId` | `trapTrackRecords[].dogId` |

Um teste de forma evita erro silencioso: se o item de `trapTrackRecords` tem `dogId`, é a cópia de M2 (ficha); se tem `performance`/`hasRun`, é M4 (card).

3. **Guardar só `wins` e `total` como inteiros e recalcular o percentual** (`wins/total`, `null` quando `total == 0`). Descartar `performance`, `perfomance`, `normalized`, `hasRun`, `vacant`.
4. **Indexar por `Number(num)`**; traps ausentes ficam sem entrada. Detectar trap vago por ausência, não por `vacantTraps`.
5. **Deduplicar o header das fichas por `race_id`**; se houver card e ficha da mesma corrida, preferir o card (tem M4) e usar a ficha só como conferência (M1, M2, M3, M5 devem ser iguais).
6. **Normalizar `raceTime`** trocando `.` por `:`; manter texto.
7. **Anexar contexto do invólucro** (`params.race_id`, `params.r_date`, `card-tabs.trackId`, `card-title.distance`) e um carimbo de captura (acrescentar ao capturador).
8. **Conferência automática quando houver `details.forms`**: recalcular M1–M4 com a regra 6.1 e sinalizar divergência. A mesma rotina permite medidas que o site não dá (na distância, colocações, em todas as pistas, últimos N).
9. **Exibir sempre "vitórias/corridas" junto do percentual** e marcar amostras pequenas (sugestão: esmaecer abaixo de 5 corridas; mostrar "sem histórico" quando `total == 0`, que é o papel de `naMessages`).
10. **Em M5 mostrar `vitorias/corridasNaJanela`** com a referência de 1/6 (16,7%) e deixar explícito que a janela é "recente, tamanho não informado" (72 em Monmore, 42 em Shelbourne).
11. **Tolerar campos ausentes e tipos trocados**: `performance` ou `perfomance`; `vacant` `0`, `""` ou outro valor; `vacantTraps`/`reservedTraps` com conteúdo de tipo desconhecido; grupos com menos de 6 itens.

---

## 15. Reprodutibilidade

Scripts e saídas estão neste diretório (todos rodam com `python3 -I <script> <dir das capturas>`):

| Script | O que faz | Saída |
|---|---|---|
| `03_stats_compacto.py` | imprime os 4 blocos `stats` | `saida_03_stats_compacto.txt` |
| `05_dog_overview.py` | resumo de cada ficha (header + contagem de forms) | `saida_05_dog_overview.txt` |
| `07_verifica.py` | testa todas as hipóteses contra a forma vitalícia | `saida_07_verifica.txt` |
| `09_perfil.py` | tipos, distintos e faixas de cada campo | `saida_09_perfil.txt` |
| `10_formulas.py` | fórmulas de `performance`, `perfomance`, `normalized`, `hasRun` | `saida_10_formulas.txt` |
| `11_cruzamento.py` | card × ficha da mesma corrida | `saida_11_cruzamento.txt` |
| `13_parcial_formtab.py`, `29_parcial_contagem.py` | checagens com os últimos 5 forms | `saida_13_…`, `saida_29_…` |
| `21_janela.py` | limite da janela de `recentTrapStats` | `saida_21_janela_*.txt` |
| `22_consistencia.py` | metadados e mapa trap → dogId | `saida_22_consistencia.txt` |
| `26_verifica_final.py` | tabela 11 cães × 4 medidas | `saida_26_verifica_final.txt` |
| `30_invariantes.py` | invariantes de subconjunto | `saida_30_invariantes.txt` |
