# ESQUEMA — `/card/blocks.sd`, aba Card (`params.tab == "card"`)

Blocos documentados: `card-header`, `card-title`, `card-tabs`, `card` (`dogs[]`).
Tudo abaixo vem de contagens feitas nos arquivos locais de captura. Quando o significado vem de conhecimento de domínio (corridas de galgos) e não dos dados, está marcado **(inferência)**.

---

## 0. Amostra e convenções

| Item | Valor |
|---|---|
| Arquivos `rota == "/card/blocks.sd"` e `tab == "card"` | **15**: b002, b006, c009, c012, c014, c016, c018, c020, c022, c024, c026, c028, c030, c043, c045 |
| Corridas distintas | **14** (b002 e b006 são a mesma corrida 2237169; `card` de b006 é idêntico ao de b002) |
| Registros em `card.dogs[]` | **81** nos 15 arquivos; **75** únicos por (race_id, trapNum); 75 `dogId` distintos (nenhum cão em duas corridas) |
| Arquivos com `card-header`/`card-title`/`card-tabs` | 14 de 15 (b006 pediu só `blocks=card`) |
| Pistas (aba card) | Monmore (track 4, GB) 12 corridas; Hove (5, GB) 1; Shelbourne Park (21, IRE) 1 |
| Datas | todas as corridas em 2026-11-28; capturas feitas em 2026-11-27 à noite (véspera): nenhuma corrida tinha sido disputada |
| Evidência complementar **[todas as abas]** | os três blocos de cabeçalho vêm **idênticos** nas abas `form` e `stats` da mesma corrida (comparação JSON: 0 diferenças nas 14 corridas capturadas em mais de uma aba, 32 arquivos). Por isso também usei os 21 arquivos form/stats: **35 arquivos com cabeçalhos, 17 corridas distintas, 6 reuniões** (acrescenta Central Park 70, Dunstall Park 99, Limerick 40) |

Convenções: `N/M` = N de M registros. "aba card" = só os 15 arquivos; "[todas as abas]" = os 35 arquivos / 17 corridas. Valores entre aspas são strings JSON; sem aspas são números JSON.

---

## 1. Invólucro e estrutura do corpo

Invólucro (arquivo de captura): `{rota, params, hash, status, corpo}`; `corpo` é uma **string** com o JSON da resposta.

| Aspecto | Observado |
|---|---|
| `params` (14/15) | `blocks`, `r_date`, `race_id`, `tab`, `track_id` com `blocks = "card-header,card-pager,card-tabs,card-title,card"` |
| `params` (1/15, b006) | `blocks = "card"`, sem `track_id` → corpo só com a chave `card` (recarga parcial do bloco) |
| `status` | 200 em 37/37 arquivos da rota `/card/blocks.sd`; mesmo assim `corpo == ""` em 1/37 (b005, `tab=tips`) |
| Chaves do corpo | `card-header`, `card-title`, `card-tabs`, `card` (14/14, nessa ordem); `card` (1/15) |
| `card-pager` | **pedido em 14/15 e nunca devolvido** (0/36 corpos da rota contêm a chave) |
| Texto bruto | `/` vem escapado como `\/` (transparente para `JSON.parse`); nenhuma entidade HTML e nenhum caractere não-ASCII nos 15 corpos; 3,9–5,9 KB |
| Ordem/conjunto de chaves | 1 único conjunto de 28 chaves em 81/81 cães; 1 único conjunto por bloco de cabeçalho em 35/35 |

Árvore:

```
corpo
├─ card-header { raceId, races{ "<courseId>": { meeting_abandoned, track, races[ {raceId, raceDate, raceTime} ], track_id, tv_id, tv_name } }, courseId, country, trackAbbrName }
├─ card-title  { postPick, napNum, raceSisStatusTopicD5, infoTopicD5, priceTopicD5, testingPriceTopic, distance, raceGrade, raceTypeDesc, raceDatetime, raceHour, raceMin, reserved, tvId, bagsCode, raceTitle }
├─ card-tabs   { raceId, raceDate, distance, raceStatus, raceTitle, bagsCode, trackName, trackCde, rpTrackShortName, trackId, country, typeDesc, raceGrade, selTrapNum, tvId, dangerTrapNum, fcastAltTrapNum, napNum, raceDateDate, raceDateTime }
└─ card        { dogs[ 28 campos ] }
```

---

## 2. Bloco `card-header` (reunião e programação)

Presente em 14/15 arquivos da aba card (35 arquivos em todas as abas).

| Caminho | Tipo | Formato | Cardinalidade / valores | Exemplos reais | Significado | Observações |
|---|---|---|---|---|---|---|
| `card-header.raceId` | string | 7 dígitos | 14 distintos (aba card) | `"2237169"`, `"2236757"`, `"2237096"` | id da corrida exibida | igual a `card-tabs.raceId` e a `params.race_id` em 35/35 |
| `card-header.races` | objeto | mapa `{ "<courseId>": reunião }` | sempre **1 chave** (35/35) | `{"2628510": {...}}` | reunião à qual a corrida pertence | a chave é `String(courseId)` em 35/35 |
| `card-header.races.<courseId>.meeting_abandoned` | inteiro | 0/1 | `0` em 17/17 corridas | `0` | reunião abandonada **(inferência: 1 = abandonada)** | só valor 0 na amostra |
| `card-header.races.<courseId>.track` | string | nome em Title Case | 3 distintos (6 em todas as abas) | `"Monmore"`, `"Hove"`, `"Shelbourne Park"` | nome da pista | `track.toUpperCase() == card-tabs.trackName` em 35/35 |
| `card-header.races.<courseId>.races` | array | lista de corridas | tamanho 12 (Monmore, Hove, Shelbourne, Dunstall), 13 (Central Park), 10 (Limerick) | — | **programação completa da reunião** | ordem crescente de hora (35/35) e de `raceId`, que são consecutivos (35/35); contém a própria corrida (35/35) |
| `card-header.races.<courseId>.races[].raceId` | string | 7 dígitos | 12 por reunião de Monmore | `"2237169"`, `"2237170"`, `"2237180"` | id de cada corrida da reunião | serve para navegar/baixar as outras corridas |
| `card-header.races.<courseId>.races[].raceDate` | string | `YYYY-MM-DD` (**só data**) | 1 distinto | `"2026-11-28"` | data da corrida | não confundir com `card-tabs.raceDate`, que tem data **e hora** |
| `card-header.races.<courseId>.races[].raceTime` | string | `HH:MM` 24 h, zero à esquerda nos minutos | 35 distintos (aba card) | `"11:01"`, `"18:06"`, `"22:24"` | hora de largada (hora de parede UK/IE) | intervalos entre corridas: 14–20 min |
| `card-header.races.<courseId>.track_id` | string | inteiro em string | `"4"` (12), `"5"`, `"21"` (+ `"70"`, `"99"`, `"40"`) | `"4"`, `"21"` | id da pista | igual a `card-tabs.trackId` em 35/35; note o snake_case |
| `card-header.races.<courseId>.tv_id` | string | — | `""` em 17/17 | `""` | canal de TV | sempre vazio na amostra |
| `card-header.races.<courseId>.tv_name` | string | — | `""` em 17/17 | `""` | nome do canal de TV | sempre vazio na amostra |
| `card-header.courseId` | **inteiro** | número | 3 distintos (6 em todas as abas) | `2628510` (Monmore), `2623604` (Hove), `119798` (Shelbourne) | **id da reunião/sessão** (não é o id da pista) | GB ≈ 2,62 milhões (4 valores), IRE ≈ 119,8 mil (2 valores); não aparece em nenhuma outra rota capturada |
| `card-header.country` | string | código | `"GB"` 13, `"IRE"` 1 (15 / 2 em todas as abas) | `"GB"`, `"IRE"` | país da pista | igual a `card-tabs.country` em 35/35 |
| `card-header.trackAbbrName` | string | abreviação com espaço | 3 distintos (6) | `"Mon"`, `"Hove"`, `"Shel Pk"` (+ `"Cent Pk"`, `"Duns Pk"`, `"Limrck"`) | abreviação da pista para o cabeçalho | é **diferente** de `trackCde` e de `rpTrackShortName` |

---

## 3. Bloco `card-title` (título da corrida, prognóstico, horário)

| Caminho | Tipo | Formato | Cardinalidade / valores | Exemplos reais | Significado | Observações |
|---|---|---|---|---|---|---|
| `card-title.postPick` | string | `^\d-\d-\d( \((nap\|nb)\))?$` | 14 distintos; sufixo ` (nap)` 1, ` (nb)` 1, sem sufixo 12 (15/1/1 em 17) | `"4-6-2"`, `"3-5-6 (nap)"`, `"6-3-2 (nb)"` | prognóstico do Racing Post: 1º-2º-3º por número de trap | os três números são `selTrapNum`-`dangerTrapNum`-`fcastAltTrapNum` em 17/17; `(nap)` = melhor aposta da reunião, `(nb)` = segunda melhor **(inferência)** |
| `card-title.napNum` | string | — | `""` em 17/17 | `""` | número do nap **(inferência)** | vazio **mesmo** na corrida cujo `postPick` traz `(nap)` |
| `card-title.raceSisStatusTopicD5` | string | `GREYHOUNDS/{YYYY-MM-DD}/{PISTA MAIÚSC.}/{HH:MM}/#SIS_STATUS` | 1 por corrida | `"GREYHOUNDS/2026-11-28/MONMORE/11:01/#SIS_STATUS"` | tópico de push (Diffusion) do status da corrida | padrão confirmado em 35/35; sem uso offline |
| `card-title.infoTopicD5` | string | `.../OUTRIGHT WINNER/#INFO/PREFERRED_BOOKMAKER` | 1 por corrida | `"GREYHOUNDS/2026-11-28/HOVE/18:06/OUTRIGHT WINNER/#INFO/PREFERRED_BOOKMAKER"` | tópico de push de informação de mercado | `PREFERRED_BOOKMAKER` é marcador literal a substituir pelo cliente |
| `card-title.priceTopicD5` | string | `.../OUTRIGHT WINNER/PREFERRED_DOG/PREFERRED_BOOKMAKER` | 1 por corrida | `"GREYHOUNDS/2026-11-28/SHELBOURNE PARK/19:34/OUTRIGHT WINNER/PREFERRED_DOG/PREFERRED_BOOKMAKER"` | tópico de push de cotações ao vivo | `PREFERRED_DOG` ↔ `dogs[].diffusionName` **(inferência)** |
| `card-title.testingPriceTopic` | string | idem | 1 por corrida | igual ao anterior | duplicata de teste | igual a `priceTopicD5` em 35/35 |
| `card-title.distance` | **inteiro** | metros | `480` 9, `264` 4, `500` 1 (+ `491`, `270` em todas as abas) | `480`, `264`, `500` | distância em **metros** | `== parseInt(card-tabs.distance)` em 35/35; ver §6(f) |
| `card-title.raceGrade` | string | letra(s)+número ou `OR` | A10 ×3, D4 ×3, OR ×2, A9, A8, A7, A6, A5, D3 (+ A1 em todas as abas) | `"A10"`, `"D4"`, `"OR"` | grade/classe da corrida | igual a `card-tabs.raceGrade` em 35/35 |
| `card-title.raceTypeDesc` | string | texto | `"Flat"` em 17/17 | `"Flat"` | tipo de corrida (plana) | igual a `card-tabs.typeDesc` em 35/35; nenhum hurdles na amostra |
| `card-title.raceDatetime` | **string** | epoch em **segundos**, 10 dígitos | 14 distintos | `"1795863660"`, `"1795889160"`, `"1795894440"` | instante da largada | múltiplo de 60 em 17/17; decodificado em UTC dá exatamente a hora de parede dos outros campos em 17/17 (ver §6(d)) |
| `card-title.raceHour` | string | `HH` | 11–14, 18, 19 (+17) | `"11"`, `"18"` | hora de parede | sem exemplo de hora < 10 |
| `card-title.raceMin` | string | `MM` com zero à esquerda | 13 distintos | `"01"`, `"07"`, `"34"` | minuto | `raceHour:raceMin == card-tabs.raceDateTime` em 35/35 |
| `card-title.reserved` | string | — | `""` em 17/17 | `""` | marca de reserva em nível de corrida **(inferência)** | sem exemplo preenchido |
| `card-title.tvId` | string | — | `""` em 17/17 | `""` | canal de TV | igual a `card-tabs.tvId` e `tv_id` |
| `card-title.bagsCode` | string | 1 letra | `"B"` 13, `"N"` 1 (15 / 2) | `"B"`, `"N"` | serviço de apostas da reunião: B = BAGS, N = nenhum; (S = SIS aparece só na lista de reuniões) | igual a `card-tabs.bagsCode` em 35/35; ver §6(f) |
| `card-title.raceTitle` | string | `Race N` ou nome | `"Race 1"`…`"Race 12"` (12) + 2 nomes | `"Race 1"`, `"Coral 500 Winner Of One - Div"`, `"Winter Racing Festival Juvenile 525"` | **título de exibição** | `Race N` com N = posição em `card-header…races[]` em 15/15; nome real só nas 2 corridas OR; ver §6(f) |

---

## 4. Bloco `card-tabs` (identificação da corrida e seleções)

| Caminho | Tipo | Formato | Cardinalidade / valores | Exemplos reais | Significado | Observações |
|---|---|---|---|---|---|---|
| `card-tabs.raceId` | string | 7 dígitos | 14 distintos | `"2237169"`, `"2237096"` | id da corrida | chave primária |
| `card-tabs.raceDate` | string | `YYYY-MM-DD HH:MM` (**data e hora**, sem segundos, sem fuso) | 14 distintos | `"2026-11-28 11:01"`, `"2026-11-28 19:34"` | data/hora de parede da largada | `== raceDateDate + " " + raceDateTime` em 35/35 |
| `card-tabs.distance` | **string** | inteiro em string | `"480"` 9, `"264"` 4, `"500"` 1 (+ `"491"`, `"270"`) | `"480"`, `"264"` | distância em metros | em `card-title` o mesmo valor é inteiro |
| `card-tabs.raceStatus` | inteiro | — | `0` em 17/17 | `0` | status da corrida **(inferência: 0 = ainda não corrida)** | a lista de reuniões usa outra codificação (`"O"`) para as mesmas 17 corridas |
| `card-tabs.raceTitle` | string | texto livre | `""` 12, nome 2 (13 / 4 em todas as abas) | `""`, `"Coral 500 Winner Of One - Div"`, `"Jenningsbet Best Odds Guaranteed Stakes"` | **nome cadastrado** da corrida (patrocínio/competição) | pode vir preenchido quando `card-title.raceTitle` é `Race N` (2/17) |
| `card-tabs.bagsCode` | string | 1 letra | `"B"` 13, `"N"` 1 | `"B"`, `"N"` | ver `card-title.bagsCode` | duplicado |
| `card-tabs.trackName` | string | MAIÚSCULAS | 3 (6) | `"MONMORE"`, `"HOVE"`, `"SHELBOURNE PARK"` | nome da pista | é o segmento de pista dos tópicos D5 |
| `card-tabs.trackCde` | string | 4 letras maiúsculas | 3 (6) | `"MONM"`, `"HOVE"`, `"SHEL"` (+ `"CENT"`, `"DUNS"`, `"LIME"`) | código da pista | — |
| `card-tabs.rpTrackShortName` | string | abreviação RP | 3 (6) | `"Monmr"`, `"Hove"`, `"ShelPk"` (+ `"CPark"`, `"DunPk"`, `"Limrk"`) | abreviação usada nas linhas de histórico | coincide com `shortTracName` das linhas de form da mesma pista (438/438) |
| `card-tabs.trackId` | string | inteiro em string | `"4"` 12, `"5"` 1, `"21"` 1 | `"4"`, `"21"` | id da pista | igual a `params.track_id` em 33/33 arquivos em que o parâmetro existe |
| `card-tabs.country` | string | código | `"GB"` 13, `"IRE"` 1 | `"GB"`, `"IRE"` | país | — |
| `card-tabs.typeDesc` | string | texto | `"Flat"` 17/17 | `"Flat"` | tipo de corrida | duplicado de `card-title.raceTypeDesc` |
| `card-tabs.raceGrade` | string | — | igual a `card-title.raceGrade` | `"A10"`, `"OR"` | grade | duplicado |
| `card-tabs.selTrapNum` | string | `"1"`–`"6"` | 6 distintos | `"4"`, `"1"`, `"6"` | **seleção** (1º do `postPick`) | sempre um trap presente em `dogs[]` (14/14) |
| `card-tabs.tvId` | string | — | `""` 17/17 | `""` | canal de TV | — |
| `card-tabs.dangerTrapNum` | string | `"1"`–`"6"` | 5 distintos | `"6"`, `"3"` | **perigo** (2º do `postPick`) | — |
| `card-tabs.fcastAltTrapNum` | string | `"1"`–`"6"` | 6 distintos | `"2"`, `"4"` | **alternativa para forecast/dupla** (3º do `postPick`) | — |
| `card-tabs.napNum` | string | — | `""` 17/17 | `""` | número do nap **(inferência)** | igual a `card-title.napNum`; nunca preenchido |
| `card-tabs.raceDateDate` | string | `YYYY-MM-DD` | 1 distinto | `"2026-11-28"` | parte de data | igual a `params.r_date` em 35/35 |
| `card-tabs.raceDateTime` | string | `HH:MM` | 14 distintos | `"11:01"`, `"18:06"` | parte de hora | igual a `card-header…races[].raceTime` da corrida em 35/35 |

---

## 5. Bloco `card` → `card.dogs[]` (um objeto por cão)

`card` tem uma única chave, `dogs` (array). Tamanho: **6 em 6 arquivos, 5 em 9 arquivos** (por corrida distinta: 5 com 6 cães, 9 com 5 cães). Ordem: `trapNum` crescente em 15/15. Estatísticas abaixo sobre os 75 cães únicos, salvo indicação.

| Caminho (`card.dogs[].…`) | Tipo | Formato | Cardinalidade / valores | Exemplos reais | Significado | Observações |
|---|---|---|---|---|---|---|
| `dogId` | string | 6 dígitos | 75 distintos (567642–602763) | `"599494"`, `"602762"`, `"576853"` | id do cão | chave para `/dog/blocks.sd?dog_id=` |
| `trackId` | string | inteiro em string | `"4"` 64, `"21"` 6, `"5"` 5 | `"4"`, `"21"` | id da **pista da corrida** | não é a pista do treinador: os 2 cães treinados em Romford na corrida de Hove têm `"5"` |
| `trapNum` | string | `"1"`–`"6"` | T1 14, T2 14, T3 13, T4 10, T5 11, T6 13 | `"1"`, `"6"` | número do trap (caixa) | **traps vazios não aparecem** (§6(a)); nunca indexar pelo índice do array |
| `dogName` | string | Title Case, 8–16 caracteres | 75 distintos; 1–3 palavras | `"Freyas Fancy"`, `"Pleasantsurprise"`, `"Cow Under Tree"` | nome do cão | só letras e espaços na amostra |
| `dogColor` | string | código de 1–4 letras | BK 36, BD 15, BE 12, BEBD 3, BKW 3, WBK 3, F 2, WF 1 | `"BK"`, `"BD"`, `"BEBD"` | cor da pelagem | BK=Black, BD=Brindled, BE=Blue, WF=White & Fawn (confirmado em `colorDesc` de `/dog`); F=Fawn, BEBD=Blue Brindled, WBK=White & Black, BKW=Black & White **(inferência)** |
| `dogSex` | string | 1 letra | `"D"` 39, `"B"` 36 | `"D"`, `"B"` | sexo: D = dog (macho), B = bitch (fêmea) | confirmado em `sexDescr` de `/dog` (11 cães) |
| `forecastComment` | string | frase em inglês, 37–55 caracteres | 75 distintos, 0 vazios | `"Expecting big odds but may not be totally out of it"`, `"Should be around when medals are presented"` | comentário curto do Racing Post | pode vir `""` (visto na aba form de Limerick/IRE, 6/6) |
| `chanceOfWin` | **número ou string vazia** | segundos com até 2 casas | float 67, inteiro 2 (`30`, `29`), `""` 6 | `30.26`, `30`, `15.98`, `""` | **tempo previsto de corrida em segundos** — não é porcentagem | menor = melhor; `""` nos 6/6 cães da corrida IRE; ver §6(b) |
| `trainerName` | string | iniciais + sobrenome | 20 distintos | `"P Curtin"`, `"A J Slater"`, `"K Billingham-Hine"` | treinador | hífen possível |
| `trainerLocation` | string | nome de pista ou país | `"Monmore"` 64, `"Hove"` 3, `"Ireland"` 3, `""` 3, `"Romford"` 2 | `"Monmore"`, `"Romford"`, `"Ireland"` | pista à qual o treinador é vinculado (GB) | IRE: `"Ireland"` ou `""` (3 e 3) |
| `forecast` | string | fração `N/D` (`^\d+/\d+$`) | 20 distintos | `"4/5"`, `"13/8"`, `"11/10"`, `"14/1"` | **SP previsto** (cotação prevista pelo RP), fracionária | 75/75 preenchidos na aba card; pode vir `""` (aba form de Limerick 6/6); ver §6(c) |
| `topSpeed` | string | inteiro `"0"`–`"100"` | 16 distintos: 0, 80, 81, 87, 89–100 | `"100"`, `"92"`, `"0"` | índice de velocidade **relativo à corrida** (melhor = 100) | exatamente um `"100"` por corrida (15/15); `"0"` = sem dado (3/75); ver §6(c) |
| `wideYn` | string | `""`, `"W"`, `"M"` | `""` 54, `"W"` 18, `"M"` 3 | `""`, `"W"`, `"M"` | preferência de corrida/seed: W = wide (por fora), M = middle (meio), vazio = rails/sem marca **(inferência)** | W só em T5 (6) e T6 (12); M só em T2–T4 (corrida OR de Hove) |
| `handicapMetre` | string | — | `""` 75/75 | `""` | metros de handicap | sem exemplo preenchido em nenhuma captura (também `""` em 478/478 linhas de form e 763/763 de `/dog`) |
| `diffusionName` | string | MAIÚSCULAS com `_` | 75 distintos | `"FREYAS_FANCY"`, `"COW_UNDER_TREE"` | nome do cão para os tópicos de push | `== dogName.toUpperCase().replace(/ /g,"_")` em 81/81 |
| `spotlightComment` | string | frase | 75 distintos | igual a `forecastComment` | comentário "spotlight" | **duplicata exata** de `forecastComment` em 81/81 |
| `nonRunner` | string | — | `""` 81/81 | `""` | não corredor | sem exemplo positivo; ver §6(a) |
| `reserved` | string | — | `""` 81/81 | `""` | cão reserva | sem exemplo positivo |
| `isVacant` | string | — | `""` 81/81 | `""` | trap vazio | sem exemplo positivo; trap vazio é **omitido** do array |
| `dateOfBirth` | string | `dMonYY` — dia **sem** zero à esquerda, mês em inglês de 3 letras, ano de 2 dígitos | 63 distintos; 45 com dia de 2 dígitos, 30 com 1 dígito, 0 com zero à esquerda | `"27Jun24"`, `"2Oct24"`, `"1Sep24"` | data de nascimento | anos 21–25 → século 20xx; ver §6(c) |
| `brt` | string | decimal, zeros finais cortados | 66 distintos; `"99.99"` 65, `"99.9"` 8, `"0"` 2 | `"30.32"`, `"29.7"`, `"0"` | **Best Recent Time**: melhor tempo calculado na mesma pista e distância em ≈ 3 meses | `"0"` = sem tempo; ver §6(c) |
| `bestTimeGrade` | string | — | `""` 81/81 | `""` | grade da corrida do `brt` | só vem preenchido na aba form |
| `bestTimeGradeDate` | string | — | `""` 81/81 | `""` | data da corrida do `brt` | só vem preenchido na aba form |
| `sire` | string | Title Case | 37 distintos | `"Kilara Icon"`, `"Ballymac Cashout"` | pai | — |
| `dam` | string | Title Case | 71 distintos | `"Lady Cleopatra"`, `"Droopys Request"` | mãe | — |
| `birthMonYY` | string | `MonYY` (5 caracteres) | 31 distintos | `"Jun24"`, `"Oct22"`, `"Jan21"` | mês/ano de nascimento | `== dateOfBirth` sem o dia em 81/81 |
| `dateOfSeason` | string | — | `""` 81/81 | `""` | data do último cio (fêmeas) | vazio na aba card mesmo para as 36 fêmeas; vem preenchido na aba form |
| `shortForm` | string | 4–6 caracteres de `1`–`6` e `T` | 75 distintos; tamanho 5 em 68, 4 em 6, 6 em 1 | `"16665"`, `"TTT6"`, `"25T1"`, `"413434"` | forma recente: colocações das últimas corridas, **mais antiga à esquerda, mais recente à direita** | T = trial; não corredor é omitido; empate vira código de 2 dígitos; ver §6(c) |

---

## 6. Respostas às perguntas específicas

### (a) Trap vazio, reserva e não corredor

- `isVacant`, `reserved` e `nonRunner` valem `""` em **81/81** cães. `card-title.reserved` vale `""` em 17/17. A amostra **não tem nenhum exemplo positivo** desses três indicadores.
- **Há corridas com menos de 6 cães**: 9 das 14 corridas distintas (8 das 12 de Monmore e a de Hove) têm 5 objetos em `dogs[]`.
- **Qual trap falta** (9 traps ausentes no total): T4 em 4 corridas (2237175, 2237177, 2237178, 2237180), T5 em 3 (2237170, 2237173, 2237179), T3 em 1 (2237174), T6 em 1 (2236757, Hove).
- **Como saber que está vazio**: apenas pela ausência. Não existe objeto-marcador. `vazios = {1..6} − {trapNum presentes}`.
- Nenhum outro bloco capturado sinaliza a vaga: na aba stats `vacantTraps == []` e `reservedTraps == []` em 4/4, incluindo 2 corridas com trap ausente (2237170 sem T5, 2237180 sem T4); a aba form da mesma corrida traz exatamente os mesmos traps (14/14 corridas).
- Entre abas o tipo muda para os mesmos campos (75 pares cão a cão): aba card `isVacant: ""`, aba form `isVacant: false` (booleano, 93/93); aba card `nonRunner: ""`, aba form `nonRunner: "Y"` em **93/93** cães — claramente não significa "não corredor" (todos têm cotação e prognóstico). `reserved` é `""` nas duas.
- Depois da corrida, o bloco de resultados tem campos próprios (`isNonRunner`, `isReserved`, `isVacant`, `reservename`, `reserveDogId`); vi 1 não corredor ali (`position: "N"`, `isNonRunner: "1"`, `isVacant: "0"`). Isso é de outro bloco, citado só como referência.
- Limite: não dá para afirmar, com estes arquivos, se um trap ausente é "vago" ou simplesmente uma corrida montada com 5 cães; o site não diferencia.

### (b) `chanceOfWin` é um TEMPO previsto em segundos, não uma porcentagem

| Evidência | Números |
|---|---|
| Faixa por distância | 480 m GB (43 cães): 29,00–30,31; 264 m (21): 15,81–16,52; 500 m (5): 29,43–29,70 |
| Mesma escala do `brt` | `brt` 480 m: 28,77–30,32; 264 m: 15,69–16,41; 500 m: 29,23–29,60 |
| Diferença `chanceOfWin − brt` (68 cães com ambos) | mín −0,29, máx +0,51, média +0,21, mediana +0,21; positivo em 63, zero em 1, negativo em 4 → é um tempo um pouco mais lento que o melhor tempo recente |
| Velocidade implícita | 480 m / 29,66 s = 16,2 m/s; 264 m / 16,10 s = 16,4 m/s |
| Soma por corrida | 180,63; 148,82; 178,99; 179,05; 146,17; 80,94; 147,54; 96,31; 81,31; 148,26; 79,58; 145,88; 148,04 → nunca ≈ 100 (a soma é ≈ nº de cães × tempo) |
| Entre cães da mesma corrida | variação de décimos de segundo (ex.: 29,82 a 30,31 na corrida 1) |
| Relação com o prognóstico | os 3 **menores** valores, em ordem crescente, são o `postPick` em **13/13** corridas com valor; o menor é `selTrapNum` em 13/13 e é (co)favorito do `forecast` em 11/13 |

- Tipos: número com 2 casas (63), 1 casa (4), inteiro (2: `30`, `29`), `""` (6). Menor = melhor.
- Corrida IRE (Shelbourne Park): `""` nos 6/6 cães, mas `postPick` existe (`"2-1-5"`).
- Existe valor mesmo para cão sem corrida na distância (Dhustone Nita: `brt "0"`, `chanceOfWin 29.88`) → é saída de modelo do Racing Post, não reproduzível a partir dos tempos expostos.
- Na aba form o mesmo campo vem `""` para 93/93 cães: só a aba card traz o valor.
- Empates: 2 corridas têm empate dentro do top 3/4 (2237171: T2 e T4 com 29,8; 2237179: T1, T2 e T4 com 15,98). Na segunda o 3º do `postPick` é T2, não T1 → o desempate não é "menor trap"; o valor interno tem mais precisão que as 2 casas publicadas.

### (c) Formatos

**`dateOfBirth` / `birthMonYY`**
- Aba card: `dMonYY`, dia **sem** zero à esquerda (30/75 com dia de 1 dígito, 0 com zero). `birthMonYY` = `MonYY`, sempre 5 caracteres, igual a `dateOfBirth` sem o dia (81/81).
- **Há variação entre blocos**: a aba form e `/dog` trazem o mesmo campo com zero à esquerda (`"02Oct24"`); card e form diferem em 30/75 cães, exatamente os de dia < 10.
- Ano de 2 dígitos: 21 (3), 22 (10), 23 (10), 24 (37), 25 (15). Idades na data da corrida: 1,33 a 5,85 anos.

**`forecast` (SP previsto)**
- Fração `N/D`. 20 valores, do mais curto ao mais longo: 4/6, 4/5, 11/10, 11/8, 6/4, 13/8, 2/1, 9/4, 5/2, 11/4, 3/1, 7/2, 4/1, 9/2, 5/1, 11/2, 6/1, 10/1, 12/1, 14/1.
- Probabilidade implícita `D/(N+D)`: soma por corrida de 123,0 % a 138,3 % (5 cães: 123,0–127,2 %; 6 cães: 125,4–138,3 %) → tem margem embutida, não soma 100.
- Sem exemplo de "evens" (`Evs` ou `1/1`). Pode vir `""` (Limerick/IRE na aba form, 6/6).

**`topSpeed`**
- String inteira. Exatamente um `"100"` por corrida (15/15 arquivos) → é normalizado dentro da corrida, não comparável entre corridas. Mínimo não nulo 80.
- `"0"` = sem dado (3/75): 2 cães sem `brt` e 1 cão com `brt` mas sem nenhuma das 5 últimas corridas na distância.
- Não é função de `brt`, `chanceOfWin` nem de parciais: testei 1.152 métricas candidatas (mín/máx/média/mediana de tempo calculado, parcial, velocidade e tempo do vencedor, por janelas de dias e de nº de corridas) com o histórico completo de 10 cães; nenhuma reproduz a ordem. Tratar como índice opaco.

**`brt`**
- Melhor tempo calculado na mesma pista e mesma distância numa janela de ≈ 3 meses: com o histórico completo de 11 cães, `min(calcRTimeS)` bate com `brt` em 11/11 para qualquer janela entre 79 e 95 dias; a data mais antiga de `bestTimeGradeDate` na aba form é de 91 dias → janela entre 91 e 95 dias.
- Zeros finais cortados na aba card (`"29.7"`); aba form mantém 2 casas (`"29.70"`) e usa `""` em vez de `"0"`. Numericamente iguais em 73/73.

**`shortForm`**
- Regra exata, confirmada em **75/75** contra as linhas de form da aba form: percorrer as corridas da mais antiga para a mais recente e concatenar: `T` se for trial (`trialFlag` T1–T4), nada se for não corredor (`rOutcomeId == "18"`, "NR"), senão o `rOutcomeId` cru.
- Logo: o caractere **mais à direita é a corrida mais recente**; `T` = trial (classificatória/treino cronometrado), presente em 29/75 cães; estreantes aparecem como `"TTT6"`, `"TTTT1"`.
- Tamanho 4 em 6 cães: 4 por causa de um NR omitido, 2 porque o cão só tem 4 corridas.
- Tamanho 6 em 1 cão: `"413434"` = 4, **13**, 4, 3, 4, onde `13` é o código de "=3rd" (empate em 3º). Códigos vistos nas linhas de form: `12` = "=2nd", `13` = "=3rd", `18` = "NR". A string é ambígua quando há empate.

**`wideYn`**: `""` 54, `"W"` 18, `"M"` 3. W só nos traps 5 e 6; M só nos traps 2–4 de uma corrida aberta. W = wide, M = middle **(inferência)**. O nome sugere Y/N, mas os valores são W/M/vazio.

**`handicapMetre`**: `""` em 81/81; nenhuma captura tem exemplo (formato desconhecido).

**`dateOfSeason`**: `""` em 81/81 na aba card. Na aba form, para os mesmos 75 cães, 17 diferem; no conjunto form (93 cães) só fêmeas têm valor: `"(Ssn DDMonYY)"` 7 (ex.: `"(Ssn 03Aug26)"`), `"(SsnSupp)"` 13, `"(Wlit 01Feb24)"` 1; fêmeas sem valor 25; machos 47/47 vazios. Ssn = season (cio), SsnSupp = cio suprimido, Wlit = pariu ninhada **(inferência)**.

**`dogSex`**: `"D"` 39, `"B"` 36. **`dogColor`**: 8 códigos (tabela §5).

### (d) Datas e horas — consistência e fuso

| Campo | Formato | Exemplo |
|---|---|---|
| `card-title.raceDatetime` | epoch em segundos, string | `"1795863660"` |
| `card-title.raceHour` / `raceMin` | `HH` / `MM` | `"11"` / `"01"` |
| `card-tabs.raceDate` | `YYYY-MM-DD HH:MM` | `"2026-11-28 11:01"` |
| `card-tabs.raceDateDate` / `raceDateTime` | `YYYY-MM-DD` / `HH:MM` | `"2026-11-28"` / `"11:01"` |
| `card-header…races[].raceDate` / `raceTime` | `YYYY-MM-DD` / `HH:MM` | `"2026-11-28"` / `"11:01"` |
| tópicos D5 | `…/YYYY-MM-DD/PISTA/HH:MM/…` | `GREYHOUNDS/2026-11-28/MONMORE/11:01/…` |

- **Consistência total**: todas as representações coincidem em 35/35 arquivos (17/17 corridas): `raceDate == raceDateDate + " " + raceDateTime`; `raceHour:raceMin == raceDateTime`; a entrada da corrida em `card-header` tem a mesma data e hora; os tópicos D5 também; `raceDateDate == params.r_date`.
- **Epoch**: `1795863660` → 2026-11-28 11:01:00 UTC. Decodificado em UTC, bate com a hora de parede em 17/17; segundos sempre 00.
- **Fuso**: as strings são hora de parede sem indicação de fuso. Em 2026-11-28 Reino Unido e Irlanda estão em GMT (UTC+0), então UTC, Europe/London e Europe/Dublin dão a mesma hora: **com esta amostra não dá para distinguir** se o epoch é o instante real ou "hora local rotulada como UTC". `raceDatetime` é o único campo epoch em todas as 59 capturas, e só existe para esta data.
- Indício de que as strings de parede são hora local do Reino Unido: no histórico de `/dog` (mesmo formato `YYYY-MM-DD HH:MM`), a primeira corrida matinal de Monmore aparece às 11:01 tanto no inverno (2025-12, 2026-02, 2026-11) quanto no verão (2025-07, 2026-06 a 2026-09); se fossem UTC, no verão apareceria 10:01.
- Corridas irlandesas usam a mesma hora de parede (Irlanda e Reino Unido têm o mesmo deslocamento o ano todo) **(inferência)**.

### (e) `postPick`, `selTrapNum`, `dangerTrapNum`, `fcastAltTrapNum`, `napNum`

- `postPick == selTrapNum + "-" + dangerTrapNum + "-" + fcastAltTrapNum` (+ sufixo opcional) em **17/17** corridas.
- Sufixos: nenhum 15, ` (nap)` 1 (2237177, `"3-5-6 (nap)"`), ` (nb)` 1 (2237179, `"6-3-2 (nb)"`).
- `napNum` é `""` em 17/17 nos dois blocos, inclusive na corrida do nap → o nap/nb só é recuperável pelo sufixo do `postPick`.
- Os três traps são sempre traps presentes em `dogs[]` (14/14).
- Origem: ordem crescente de `chanceOfWin` (13/13); na corrida IRE o trio existe sem `chanceOfWin` exposto.
- Na lista de reuniões, a única corrida comparável com seleção (Hove 2236757) tem `dogTrap: "4"` = `selTrapNum`.

### (f) `raceGrade`, tipo, `distance`, `bagsCode`, `raceStatus`, os dois `raceTitle`

- **`raceGrade`** (17 corridas): A10 ×3, D4 ×4, A7 ×2, OR ×2, A1, A5, A6, A8, A9, D3. A lista de reuniões do mesmo dia (267 corridas, outro bloco) tem 33 códigos: A1–A12, B1–B5, D1–D5, S1–S4, OR, OR1, OR3, ON2, ON3, KS, HP. Distâncias por prefixo nessa lista: A = 400–549 m; D = 245–280 m (25 de 26; a exceção é uma D4 irlandesa de 668 m); S = 575–712 m em GB (6) e 297–366 m na Irlanda (4); B = 450–460 m; OR = qualquer distância. A = padrão, D = sprint, S = stayers (GB), OR = open race, HP = handicap, KS = kennel sweepstake **(inferência para os nomes)**.
- **`raceTypeDesc` / `typeDesc`**: `"Flat"` em 17/17; iguais entre si. A lista tem `raceType: "F"` em 267/267 → nenhum hurdles naquele dia.
- **`distance`**: **metros**. `card-title.distance` (inteiro) = `card-tabs.distance` (string) em 35/35 = lista de reuniões sem o sufixo `m` (`"480m"`) em 17/17. As 2 corridas irlandesas com "525" no nome (jardas) têm `distance` 480 (525 jd = 480,06 m).
- **`bagsCode`**: `"B"` 15, `"N"` 2 (as duas IRE). Igual a `actBagsCde` da lista em 17/17. Na lista: `B` ↔ reuniões com `isBAGS=1` (119 corridas), `S` ↔ `isSIS=1` (49, inclui 2 pistas irlandesas), `N` ↔ `isIrish=1` ou `isProvincial=1` (99, inclui Sheffield/GB). Portanto N não significa "Irlanda".
- **`raceStatus`**: `0` (inteiro) em 17/17; todas as corridas eram futuras. Outros valores não observados.
- **Os dois `raceTitle` são coisas diferentes**:

| Caso | `card-title.raceTitle` | `card-tabs.raceTitle` | Corridas (de 17) |
|---|---|---|---|
| graduada sem nome | `"Race N"` | `""` | 13 |
| graduada com nome cadastrado | `"Race 1"` | `"Jenningsbet Best Odds Guaranteed Stakes"` (Dunstall, D4), `"Eamonn Butler Memorial A7/A8 525"` (Limerick, A7) | 2 |
| aberta (OR) | nome real | o mesmo nome | 2 |

  `card-title.raceTitle` é o título de exibição e coincide com o `raceTitle` da lista de reuniões em 17/17. `card-tabs.raceTitle` é o nome cadastrado, muitas vezes vazio. Em `Race N`, N é a posição da corrida em `card-header…races[]` (15/15). A regra "nome real só em OR" vale nas 17 corridas, mas não é geral: na lista, 22 corridas irlandesas graduadas e 8 ON mostram nome real.

### (g) `card-header.races`

- **Serve para montar a programação da reunião**: traz todas as corridas com `raceId`, `raceDate` e `raceTime`, em ordem. Comparado com a lista de reuniões: mesmos ids e horários em 17/17 corridas (6/6 reuniões).
- Não traz número, título, grade nem distância: número = índice + 1.
- **A chave numérica é o `courseId` = id da reunião (sessão), não da pista**. Evidências: é diferente de `track_id` (2628510 × `"4"`); a lista mostra **duas** reuniões de Monmore no mesmo dia (11:01–14:07 e 18:14–21:50, 12 corridas cada) e `card-header.races` das corridas da manhã contém só as 12 da manhã. O nome "id da reunião" é inferência; o número não aparece em nenhuma outra rota.
- O mapa tem sempre 1 chave (35/35). `courseId` é inteiro; a chave é string.

### (h) GB × IRE, corridas abertas, handicap, hurdles

| Aspecto | GB | IRE |
|---|---|---|
| Corridas na aba card | 13 (Monmore 12, Hove 1) | 1 (Shelbourne Park); + Limerick só nos cabeçalhos |
| `country` | `"GB"` | `"IRE"` |
| `chanceOfWin` | número em 69/69 cães | `""` em 6/6 |
| `postPick` e seleções | presentes | presentes (2/2) |
| `bagsCode` | `"B"` 15/15 | `"N"` 2/2 |
| `courseId` | ≈ 2,62 milhões | ≈ 119,8 mil |
| `trainerLocation` | nome de pista (69/69) | `"Ireland"` 3, `""` 3 |
| `distance` | metros | metros, embora o nome cite jardas ("525") |
| `forecast` | 69/69 preenchidos | Shelbourne 6/6 preenchidos; Limerick `""` 6/6 (aba form) |
| `brt` / `topSpeed` | presentes | presentes (5/6; 1 cão com `"0"`) |

- **Corridas abertas (OR)**: 2 na aba card. Diferenças: `card-title.raceTitle` traz o nome real; treinadores de outras pistas (Hove: 3 de Hove, 2 de Romford; nas graduadas de Monmore 64/64 locais); `wideYn "M"` só aparece ali; `shortForm` cheio de trials (`"TTTT1"`). Estrutura idêntica.
- **Handicap**: nenhum nos arquivos (`handicapMetre ""` em 81/81). A lista do dia tem 4 corridas de grade `HP`, nenhuma capturada.
- **Hurdles**: nenhum (`"Flat"` 17/17; `raceType "F"` 267/267 na lista).

---

## 7. Mesmos campos, abas diferentes (card × form), 75 pares cão a cão

`form.dogs[]` tem as mesmas 28 chaves (mais `forms`), mas preenchidas de outro jeito. Isto afeta quem for fundir as duas abas.

| Campo | Iguais | Aba card | Aba form | Qual usar |
|---|---|---|---|---|
| `chanceOfWin` | 6/75 | número | `""` sempre | card |
| `shortForm` | 0/75 | preenchido | `""` sempre | card |
| `spotlightComment` | 0/75 | = `forecastComment` | `""` sempre | card |
| `dateOfBirth` | 45/75 | `2Oct24` | `02Oct24` | qualquer, após normalizar |
| `brt` | 65/75 | `"29.7"`, `"0"` | `"29.70"`, `""` | qualquer, como número |
| `bestTimeGrade`, `bestTimeGradeDate` | 2/75 | `""` | `"A10"`, `"7Nov26"` | form |
| `dateOfSeason` | 58/75 | `""` | `"(Ssn 03Aug26)"` | form |
| `isVacant` | 0/75 | `""` | `false` | coagir para booleano |
| `nonRunner` | 0/75 | `""` | `"Y"` sempre | card (ignorar form) |
| demais 18 campos | 75/75 | — | — | qualquer |

---

## 8. Armadilhas

1. **`chanceOfWin` não é chance**: é tempo previsto em segundos; menor = melhor; soma nunca dá 100. Tipo misto: float, inteiro ou `""`.
2. **`chanceOfWin` vazio em corridas irlandesas** (6/6) e na aba form (93/93).
3. **Trap vazio some do array**: 9/14 corridas têm 5 cães; índice do array ≠ trap. `isVacant` nunca é preenchido.
4. **`nonRunner: "Y"` na aba form em 93/93 cães**: um teste de "verdadeiro" marcaria todos como não corredores.
5. **`isVacant` muda de tipo**: `""` (card) × `false` (form).
6. **`napNum` sempre vazio**: nap/nb só no sufixo de `postPick`, que precisa ser removido antes de separar os traps.
7. **Dois `raceTitle` diferentes**: `card-title` = exibição (`Race N`), `card-tabs` = nome cadastrado (pode ser `""`).
8. **Dois `raceDate` diferentes**: em `card-header…races[]` é só data; em `card-tabs` é data e hora.
9. **`distance` com tipos diferentes**: inteiro em `card-title`, string em `card-tabs` (e `"480m"` na lista).
10. **`courseId` não é pista**: é a reunião; inteiro no campo, string na chave; a mesma pista pode ter 2 reuniões no dia.
11. **Epoch em string e fuso indeterminado**: em novembro UTC = hora local; no horário de verão o comportamento é desconhecido.
12. **`new Date(epoch*1000)` mostra a hora no fuso do navegador**, não do Reino Unido.
13. **`brt "0"` e `topSpeed "0"` são "sem dado"**, não zero; `brt` vem sem zeros finais (`"29.7"`).
14. **`topSpeed` é relativo à corrida** (sempre há um 100): não comparar entre corridas.
15. **`shortForm`**: mais recente à direita; NR omitido (tamanho < 5); empate vira `12`/`13` (tamanho 6, ambíguo).
16. **`dateOfBirth` sem zero à esquerda** na aba card e com zero em form/`/dog`; ano de 2 dígitos; mês em inglês.
17. **`dateOfSeason`, `bestTimeGrade`, `bestTimeGradeDate` vazios na aba card** embora existam na aba form.
18. **`spotlightComment` duplica `forecastComment`** (81/81).
19. **`forecast` é fração com margem** (soma 123–138 %) e pode vir `""`.
20. **`card-pager` nunca vem**; corpo pode ter só `card` (b006) ou ser `""` com status 200 (b005).
21. **`params.track_id` pode faltar** (4 de 37 arquivos da rota: b003, b004, b005, b006): usar `card-tabs.trackId` ou `dogs[].trackId`.
22. **`dogs[].trackId` é a pista da corrida**, não a do treinador.
23. **Três abreviações de pista diferentes**: `trackAbbrName` ("Shel Pk"), `trackCde` ("SHEL"), `rpTrackShortName` ("ShelPk"); `trackName` em maiúsculas e `track` em Title Case.
24. **Mistura de snake_case e camelCase** dentro de `card-header` (`track_id`, `meeting_abandoned` × `raceId`, `courseId`).
25. **`wideYn` não é Y/N**: valores `""`, `"W"`, `"M"`.
26. **`bagsCode "N"` não é "Irlanda"**: é ausência de BAGS/SIS.
27. **Empate em `chanceOfWin`** não se resolve por menor trap (1 de 2 casos): usar `postPick` como vem.
28. **Cabeçalhos repetidos**: a mesma corrida chega em várias capturas (card, form, stats) com cabeçalhos idênticos.

---

## 9. Recomendações para o normalizador

1. Chave da corrida: `card-tabs.raceId`, com `params.race_id` do invólucro como reserva (corpo só com `card`). Deduplicar por `raceId`; fundir abas campo a campo conforme §7.
2. Aceitar corpo vazio, corpo parcial e ausência de `card-pager` sem erro.
3. Converter `""` → `null` em todos os campos; `"0"` → `null` em `brt` e `topSpeed`.
4. `chanceOfWin` → `tempoPrevistoS` (número ou null); calcular o ranking dentro da corrida, mas exibir `postPick` como fonte da ordem.
5. Traps: `Number(trapNum)`; montar um mapa por trap e calcular `trapsVazios = [1..6] − presentes`; exibir a linha "vago" na interface.
6. Flags: `ehVerdadeiro(v) = v === true || ["Y","1","true"].includes(String(v))`; aplicar a `isVacant` e `reserved`; para `nonRunner` usar **somente a aba card**.
7. `postPick`: `/^(\d)-(\d)-(\d)(?: \((nap|nb)\))?$/` → `selecao`, `perigo`, `alternativa`, `nap`, `nb`; conferir com `selTrapNum` etc.
8. Data/hora: guardar a hora de parede (`card-tabs.raceDate`) como verdade, interpretar como Europe/London, guardar o epoch à parte; exibir a string ou formatar com `timeZone: "Europe/London"`. Não usar `new Date("YYYY-MM-DD HH:MM")`. Quando houver captura em horário de verão, testar se `epoch` = parede lida como UTC ou parede − 1 h.
9. `dateOfBirth`: `/^(\d{1,2})([A-Z][a-z]{2})(\d{2})$/` com tabela de meses em inglês e ano `2000 + YY`; calcular idade em meses na data da corrida.
10. `forecast`: guardar a fração original, o decimal `N/D + 1` e a probabilidade implícita `D/(N+D)`; para comparar, normalizar pela soma da corrida.
11. `distance`: `card-title.distance` ou `parseInt(card-tabs.distance)`; unidade metros.
12. Título: `titulo = card-tabs.raceTitle || card-title.raceTitle`; `numero = índice em card-header…races[] + 1`.
13. Reunião: `idReuniao = String(courseId)`; programação = `card-header.races[idReuniao].races` (id, data, hora, número).
14. `shortForm`: exibir como string; para análise, preferir as linhas de form da aba form. Se for separar, tratar `T` como trial, cada dígito como colocação e marcar como ambíguo quando o tamanho passar de 5.
15. `topSpeed`: usar só dentro da corrida. `brt` e `tempoPrevistoS`: comparar só entre mesma pista e distância.
16. Tabelas de apoio: cores (BK, BD, BE, BEBD, BKW, WBK, F, WF), sexo (D, B), `wideYn` (W, M), `bagsCode` (B, S, N); valor desconhecido deve ser exibido cru, sem quebrar.
17. Não depender de: `napNum`, `tvId`/`tv_id`/`tv_name`, `handicapMetre`, `reserved`, `bestTimeGrade*` e `dateOfSeason` da aba card (todos sempre vazios na amostra), nem dos tópicos D5.

---

## 10. Apêndice — corridas da amostra

| raceId | Pista (id) | País | Hora | Nº | Dist. | Grade | `card-title.raceTitle` | Cães | Trap ausente | `postPick` | Σ `chanceOfWin` |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 2237169 | Monmore (4) | GB | 11:01 | 1 | 480 | A10 | Race 1 | 6 | — | 4-6-2 | 180,63 |
| 2237170 | Monmore (4) | GB | 11:18 | 2 | 480 | A10 | Race 2 | 5 | 5 | 1-3-4 | 148,82 |
| 2237171 | Monmore (4) | GB | 11:34 | 3 | 480 | A9 | Race 3 | 6 | — | 3-1-2 | 178,99 |
| 2237172 | Monmore (4) | GB | 11:52 | 4 | 480 | A10 | Race 4 | 6 | — | 5-3-2 | 179,05 |
| 2237173 | Monmore (4) | GB | 12:09 | 5 | 480 | A6 | Race 5 | 5 | 5 | 6-2-3 | 146,17 |
| 2237174 | Monmore (4) | GB | 12:26 | 6 | 264 | D4 | Race 6 | 5 | 3 | 4-1-6 | 80,94 |
| 2237175 | Monmore (4) | GB | 12:42 | 7 | 480 | A7 | Race 7 | 5 | 4 | 1-2-6 | 147,54 |
| 2237176 | Monmore (4) | GB | 12:59 | 8 | 264 | D4 | Race 8 | 6 | — | 5-2-4 | 96,31 |
| 2237177 | Monmore (4) | GB | 13:17 | 9 | 264 | D4 | Race 9 | 5 | 4 | 3-5-6 (nap) | 81,31 |
| 2237178 | Monmore (4) | GB | 13:33 | 10 | 480 | A8 | Race 10 | 5 | 4 | 6-1-3 | 148,26 |
| 2237179 | Monmore (4) | GB | 13:51 | 11 | 264 | D3 | Race 11 | 5 | 5 | 6-3-2 (nb) | 79,58 |
| 2237180 | Monmore (4) | GB | 14:07 | 12 | 480 | A5 | Race 12 | 5 | 4 | 1-2-3 | 145,88 |
| 2236757 | Hove (5) | GB | 18:06 | 1 | 500 | OR | Coral 500 Winner Of One - Div | 5 | 6 | 4-5-1 | 148,04 |
| 2237096 | Shelbourne Park (21) | IRE | 19:34 | 1 | 480 | OR | Winter Racing Festival Juvenile 525 | 6 | — | 2-1-5 | vazio |

Só cabeçalhos (abas form/stats): 2236986 Central Park (70, GB, 17:30, 491 m, A1, `Race 1`, `postPick 1-3-6`); 2237489 Dunstall Park (99, GB, 18:20, 270 m, D4, `Race 1`, `2-4-6`); 2237086 Limerick (40, IRE, 19:39, 480 m, A7, `Race 1`, `2-3-1`).

Scripts de apoio (mesmo diretório, todos somente leitura sobre as capturas, executados com `python3 -I`): `lib.py`, `inv.py`, `perfil.py`, `tabela.py`, `formatos.py`, `consist.py`, `consist2.py`, `cmp_form.py`, `cmp_meeting.py`, `cab_todas.py`, `lista_bags.py`, `grade_dist.py`, `epochs.py`, `fuso.py`, `shortform.py`, `shortform2.py`, `cow.py`, `brt.py`, `topspeed.py`, `topspeed2.py`, `topspeed3.py`, `going.py`, `season.py`, `extras.py`, `res_nr.py`, `misc.py`, `numeros.py`, `busca.py`, `final_stats.py`, `verifica.py`, `cobertura.py` (este último confirma que os 76 caminhos-folha da aba card têm linha própria neste arquivo).
