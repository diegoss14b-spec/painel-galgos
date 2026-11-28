# ESQUEMA — bloco `dog` (`/dog/blocks.sd`) × linhas de forma do card (`/card/blocks.sd`, `tab=form`)

Análise feita em 2026-11-27 somente sobre as capturas locais (nenhuma requisição de rede).
Convenções: `N/M` = contagem observada nos arquivos; **inferência** = significado vindo de conhecimento de domínio, não demonstrado pelos dados; `""` = string vazia; "dog" = bloco dog; "card" = bloco form do card. Nas tabelas, "N distintos" conta também o valor vazio quando ele ocorre, salvo quando a célula diz "ids" ou lista os valores.

Índice: 0 Resumo · 1 Amostra · 2 Invólucro e estrutura · 3 `details.dogInfo` · 4 `details.forms[]` · 5 Linhas de forma do card · 6 Comparação campo a campo · 7 Investigações · 8 Esquema unificado `run` · 9 Deduplicação e precedência · 10 Armadilhas · Apêndices A (header), B (domínios), C (arquivos auxiliares)

---

## 0. Resumo

- `details.forms[]` é a forma **vitalícia** do cão: 4 a 179 linhas por cão (763 no total), em ordem decrescente de data, da última corrida até os primeiros trials de qualificação. Não há sinal de limite de linhas: os contadores do `header` (vitórias/corridas na pista, na trap e no grade) são reproduzidos exatamente a partir de `forms[]` em 33/33 casos.
- As linhas de forma do card são **exatamente o topo** dessa lista (as 5 mais recentes; 8 em um card): 11/11 cães, mesma ordem, 54/54 linhas casadas por `(dogId, raceTime)`.
- Nos dados crus as diferenças entre as fontes são de **nome** (10 campos renomeados), de **tipo/forma** (`""` × `null`, string × número, entidade HTML com e sem `;`) e 4 diferenças **de conteúdo**: grade de trial (`""` no dog × `T`/`T2`/`T3`/`T4` no card, 4/4 trials casados), `videoid`/`clipId` (`"1"` × `""`, 50/50 corridas casadas), `resultsAvailable` (0 × 1, 4/4 trials casados) e a distância batida (`by`) em 2/54 pares (¼ de corpo).
- Depois de normalizar (seção 8: grade de trial sintetizado; vídeo e `resultsAvailable` tratados como exclusivos do dog), 34 dos 36 campos comuns batem em 54/54 pares; só a distância batida diverge (2/54).
- `rInstId` é o mesmo número que `raceId` do card (54/54). Para corridas (NT) identifica a corrida; para trials é um id de **sessão de trials** (compartilhado por trials diferentes do mesmo dia) e às vezes vem vazio.
- Campos sem valor informativo na amostra: `favFlag` (sempre `"1"`), `countryCde` (sempre `"GB"`, inclusive numa pista irlandesa), `rTypeFlag` (sempre `"F"`), `handicapMetre`, `otherDHandicapMetre`, `dogInfo.health`, `dogInfo.healthDate`, `dogInfo.reserved` (sempre `""`).

---

## 1. Amostra e método

| Item | Valor |
|---|---|
| Arquivos de rota `/dog/blocks.sd` | 11 (c001, c033–c042), todos `status` 200, `corpo` de 6 617 a 144 655 caracteres |
| Cães cobertos | os 11 corredores das corridas `race_id` 2237169 (6 cães) e 2237170 (5 cães), Monmore, 2026-11-28 |
| Linhas em `details.forms[]` | 763 (por cão: 4, 22, 23, 26, 34, 41, 44, 93, 140, 157, 179) |
| Arquivos `/card/blocks.sd` com `tab=form` | 17 (b003, c010, c013, c015, c017, c019, c021, c023, c025, c027, c029, c031, c044, c046, c048, c049, c050) |
| Cães / linhas de forma nos cards | 93 cães, 478 linhas (5 por cão em 83 cães; 8 em 6 cães de um card; 4 em 3; 3 em 1) |
| Pares casados dog × card | 54 linhas dos 11 cães, casadas por `(dogId, raceTime)`; 0 linhas do card sem par |
| Conjunto de chaves | dog: 1 único conjunto de 40 chaves (763/763 linhas); card: 1 único conjunto de 32 chaves (478/478) |

Scripts usados: ver Apêndice C. Python sempre como `python3 -I`; `node` só para testar o normalizador de referência sobre o cache local.

---

## 2. Invólucro, parâmetros e estrutura de topo

Invólucro da captura (`{rota, params, hash, status, corpo}`):

| Caminho | Tipo | Exemplo | Observação |
|---|---|---|---|
| `rota` | string | `"/dog/blocks.sd"` | 11 arquivos |
| `params.dog_id` | string | `"602762"` | igual a `details.dogInfo.dogId` em 11/11 |
| `params.race_id` | string | `"2237169"` | corrida de **contexto** (de onde o usuário abriu a ficha); determina `dogInfo.trapNum` e todo o `header` |
| `params.r_date` | string `YYYY-MM-DD` | `"2026-11-28"` | data da corrida de contexto |
| `params.blocks` | string | `"header,details"` | sempre este valor (11/11) |
| `hash` | string | `"#dog/race_id=2237169&r_date=2026-11-28&dog_id=602762"` | — |
| `status` | number | `200` | 11/11 |
| `corpo` | string (JSON) | — | nunca vazio nos 11 arquivos dog (em outras rotas há 3/59 capturas com `corpo == ""`) |

Estrutura do `corpo` (ordem das chaves `details`, `header` em 11/11):

```
{
  "details": {
    "forms":   [ {40 campos}, ... ],     // 4..179 itens, ordem decrescente de raceTime (11/11)
    "dogInfo": { 16 campos }
  },
  "header": { ... }                       // estatísticas da corrida de contexto (Apêndice A)
}
```

---

## 3. `details.dogInfo` (objeto, 16 campos, 11 registros)

Todos os valores são **strings**. Comparação com o nível "cão" do card (`form.dogs[]`) nos 11 cães.

| # | Caminho | Tipo / formato | Distintos (11) | Exemplos reais | Significado | Observações |
|---|---|---|---|---|---|---|
| 1 | `details.dogInfo.dogName` | string, capitalização de título | 11 | `"Sugar Flytline"`, `"Bombay Lucky"` | Nome do cão | = `card.form.dogs[].dogName` 11/11 |
| 2 | `details.dogInfo.dogId` | string de 6 dígitos | 11 (569968–602762) | `"602762"`, `"576853"` | Id do cão | = `params.dog_id` 11/11; = `card.dogId` 11/11. Mesmo espaço de ids de `forms[].otherDogId` (que é **número**) |
| 3 | `details.dogInfo.dogColor` | string, código 2+ letras | 4: BK×5, BD×3, BE×2, WF×1 | `"BK"`, `"WF"` | Código da cor | = `card.dogColor` 11/11 (no card há 10 códigos nos 93 cães: BK, BD, BE, BEBD, F, WBK, BKW, WF, WBE, BEW) |
| 4 | `details.dogInfo.dogSex` | string 1 letra | 2: D×6, B×5 | `"D"`, `"B"` | Sexo: D = dog (macho), B = bitch (fêmea) | = `card.dogSex` 11/11; confirmado por `sexDescr` 11/11 |
| 5 | `details.dogInfo.health` | string | 1: `""`×11 | `""` | Estado de saúde/cio (**inferência** pelo nome) | sempre vazio, mesmo nas 3 cadelas com `card.dateOfSeason` preenchido (`"(Ssn 03Aug26)"`, `"(Ssn 08Jul25)"`, `"(SsnSupp)"`) |
| 6 | `details.dogInfo.healthDate` | string | 1: `""`×11 | `""` | Data do evento de saúde (**inferência**) | sempre vazio |
| 7 | `details.dogInfo.dateOfBirth` | string `DDMonYY` (dia com zero à esquerda, mês em inglês) | 11 | `"20May25"`, `"02Oct24"`, `"10Jul21"` | Data de nascimento | = `card.dateOfBirth` 11/11; `card.birthMonYY` = `dateOfBirth[2:]` 11/11 |
| 8 | `details.dogInfo.yearOfBirth` | string 4 dígitos | 5 (2021–2025) | `"2025"`, `"2022"` | Ano de nascimento | reconstrói `dateOfBirth` com #9 e #10 em 11/11 |
| 9 | `details.dogInfo.monthOfBirh` | string 1–2 dígitos, **sem** zero à esquerda | 8 (1–10) | `"5"`, `"10"` | Mês de nascimento | **chave com erro de grafia** (`Birh`, sem o `t`) |
| 10 | `details.dogInfo.dayOfBirth` | string 1–2 dígitos, sem zero à esquerda | 10 (2–27) | `"20"`, `"2"` | Dia de nascimento | — |
| 11 | `details.dogInfo.sireName` | string | 11 | `"Droopys Flytline"`, `"Pestana"` | Pai | = `card.sire` 11/11 (nome de chave diferente) |
| 12 | `details.dogInfo.damName` | string | 11 | `"Droopys Request"`, `"Love Honey"` | Mãe | = `card.dam` 11/11 (nome de chave diferente) |
| 13 | `details.dogInfo.colorDesc` | string | 4 | `"Black"`, `"Brindled"`, `"Blue"`, `"White & Fawn"` | Cor por extenso | BK→Black 5/5, BD→Brindled 3/3, BE→Blue 2/2, WF→White & Fawn 1/1. Contém `&` cru |
| 14 | `details.dogInfo.sexDescr` | string minúscula | 2 | `"dog"`, `"bitch"` | Sexo por extenso | D→dog 6/6, B→bitch 5/5 |
| 15 | `details.dogInfo.reserved` | string | 1: `""`×11 | `""` | Marca de reserva na corrida de contexto (**inferência**) | = `card.reserved` 11/11 (também `""`) |
| 16 | `details.dogInfo.trapNum` | string 1 dígito | 6 (1–6) | `"2"`, `"6"` | Trap do cão **na corrida de contexto** (`params.race_id`) | = `card.trapNum` 11/11. Não é atributo do cão |

Não existe em `dogInfo` (só no card): treinador (`trainerName`, `trainerLocation`), `brt`, `bestTimeGrade`, `bestTimeGradeDate`, `topSpeed`, `forecast`, `forecastComment`, `dateOfSeason`, `wideYn`, `diffusionName`, `isVacant`, `nonRunner`. Não há proprietário nem resumo de carreira em nenhuma das duas fontes.

---

## 4. `details.forms[]` (array de objetos, 40 campos, 763 linhas)

Uma linha = uma participação do cão (corrida ou trial). Ordem decrescente de `raceTime` em 11/11 cães. Tipos JSON: tudo string, **exceto** `resultsAvailable` (número), `otherDogId` (número ou `""`) e `goingType` (número quando negativo, string nos demais casos).

### 4.1 Tabela exaustiva

| # | Caminho (`details.forms[].…`) | Tipo / formato | Preenchimento e cardinalidade (763 linhas) | Exemplos reais | Significado | Observações |
|---|---|---|---|---|---|---|
| 1 | `rInstId` | string de 7 dígitos ou `""` | 757 preenchidos, 6 `""`; 710 ids distintos; faixa 1950927–2236432 | `"2236431"`, `"2235233"`, `""` | Id da instância de corrida | = `card.raceId` em 54/54 (lá é número). NT: identifica a corrida. Trial: id da sessão de trials (ver 7.1). Vazio só em trials (6/6) |
| 2 | `raceTime` | string `YYYY-MM-DD HH:MM` (16 caracteres) | 763; 715 distintos; 2022-12-27 00:00 a 2026-11-23 15:57 | `"2026-11-23 15:38"`, `"2026-11-16 00:00"` | Data e hora da corrida | Sem fuso (hora local da pista — **inferência**). `HH:MM == "00:00"` em 78/78 trials e 0/685 corridas: em trial a hora é desconhecida. = `card.raceTime` 54/54 |
| 3 | `rFormDatetime` | idem | idem | `"2026-11-23 15:38"` | Duplicata de `raceTime` | idêntico a `raceTime` em 763/763. Só existe no dog |
| 4 | `distMetre` | string inteira | 12 distintos: 480×551, 264×147, 630×49, 450×5, 253×2, 660×2, 650×2, 400, 210, 302, 684, 680 ×1 | `"480"`, `"264"`, `"630"` | Distância em metros | card: `distanceTitle` = este valor + `"m"` (54/54) |
| 5 | `rTypeFlag` | string 1 letra | 1 distinto: `"F"`×763 | `"F"` | Tipo de corrida; F = Flat, plana (**inferência**, coerente com `card-title.raceTypeDesc == "Flat"`) | constante; não há barreiras na amostra. Só existe no dog |
| 6 | `trialFlag` | string 2 caracteres | 5: NT×685, T3×37, T1×31, T2×9, T4×1 | `"NT"`, `"T3"`, `"T1"` | NT = corrida (not trial); Tn = trial com n cães | n confirmado: posição máxima observada T2→2º, T3→3º, T4→4º; T1 = solo (31/31 com `otherDTxt == "Solo"`). = `card.trialFlag` 54/54 |
| 7 | `trapNum` | string 1 dígito | 6: 3×190, 6×164, 4×151, 2×106, 5×105, 1×47 | `"2"`, `"1"`, `"4"` | Trap (caixa de largada) nessa corrida | card: `trap` (54/54) |
| 8 | `secTimeS` | string `N.NN`/`NN.NN` ou `""` | 603 preenchidos (4.00–16.09), 160 `""` | `"4.68"`, `"13.10"`, `""` | Tempo seccional (parcial) em segundos | Não comparável entre distâncias: 480 m → 4.40–6.00 (543 linhas); 630 m → 12.54–13.64 (49); 650–684 m → 13.56–16.09 (5); 400–450 m → 4.00–4.19 (6). Vazio em 147/147 linhas de 264 m (sprint), 5/5 NR e 22/31 T1. card: `sectionalTime` (54/54) |
| 9 | `bndPos` | string: 4 dígitos, `d-d-` ou `""` | 598 com 4 dígitos, 129 `d-d-`, 36 `""`; 226 distintos | `"6445"`, `"6-6-"`, `""`, `"6006"` | Posição do cão em cada curva (não inclui a chegada) | `d-d-` só em 264 m (129/129): 2 curvas. `""` = 31 T1 + 5 NR. Dígito `0` aparece em 1 linha (`"6006"`) = posição não registrada (**inferência**). Último dígito ≠ posição final em 306/597. = `card.bndPos` 54/54 |
| 10 | `rOutcomeDesc` | string | 9 distintos: 4th×154, 5th×131, 3rd×127, 2nd×127, 1st×94, 6th×93, `""`×31, NR×5, `=3rd`×1 | `"6th"`, `"=3rd"`, `"NR"`, `""` | Posição final por extenso | `""` = 31/31 trials solo (T1). `NR` = não correu. `=` na frente = empate (dead heat). card: `outcomeDesc` (lá `null` em vez de `""`) |
| 11 | `rOutcomeId` | string | 9 distintos: `"1"`…`"6"`, `""`×31, `"NR"`×5, `"3="`×1 | `"6"`, `"3="`, `"NR"`, `""` | Posição em forma curta | **Não é comparável com o card** fora de 1–6: no card `rOutcomeId` é código numérico (NR = `"18"`, `=3rd` = `"13"`, `=2nd` = `"12"`). Nos 54 pares (todos 1–6 ou vazio) é igual |
| 12 | `rpDistDesc` | string: `N`, `N a/b`, `a/b`, `shd`, `hd`, `nk`, `dist` ou `""` | 727 preenchidos, 36 `""`; 63 distintos: `N a/b`×486, `N`×161, `a/b`×30, shd×19, hd×12, nk×12, dist×7 | `"11 1/4"`, `"1/2"`, `"shd"`, `"dist"`, `""` | Distância em corpos (texto cru): do vencedor para o 2º quando o cão venceu; atrás do vencedor nos demais | `""` = 31 T1 + 5 NR. shd/hd/nk = short head/head/neck (**inferência**), equivalem a +0,01/+0,02/+0,03 s no tempo calculado (dog: 10/10, 7/7, 5/5; dog + card: 15/15, 14/14, 7/7). `dist` = "distance", margem grande sem número (**inferência**); em 6/7 linhas vem com `calcRTimeS "0.00"`. Só existe no dog; o card só traz a versão HTML (`by`) |
| 13 | `otherDTxt` | string | 762 preenchidos, 1 `""`; 500 distintos; `"Solo"`×31 | `"Flyhigh Spinner"`, `"Solo"`, `""` | Nome do "outro cão": o vencedor (se este cão perdeu) ou o 2º (se venceu) | Verificado na união das fontes: perdedor→vencedor 63/63; vencedor→2º 11/11. `"Solo"` em 31/31 T1. `""` em 1 linha NR. = `card.otherDTxt` 54/54 |
| 14 | `trackShortName` | string 5 caracteres no dog | 6: Monmr×749, Oxfrd×9, Sheff×2, Romfd×1, Thurl×1, Notts×1 | `"Monmr"`, `"Oxfrd"`, `"Thurl"` | Abreviatura da pista | card: `shortTracName` (**sem o `k`**), 4–6 caracteres (`"Hove"`, `"ShelPk"`); igual em 54/54 |
| 15 | `trackId` | string 1–2 dígitos | 6: 4×749, 7×9, 34×2, 11×1, 56×1, 33×1 | `"4"`, `"7"`, `"56"` | Id da pista | = `card.trackId` 54/54. Tabela no Apêndice B |
| 16 | `countryCde` | string 2 letras | 1: `"GB"`×763 | `"GB"` | País (significado exato desconhecido) | **Não é o país da pista**: a linha em Thurles (`trackId` 56, país `IRE` no bloco de reuniões) também traz `"GB"`. Só existe no dog |
| 17 | `rTypeCde` | string 1 caractere | 5: F×685, 3×37, 1×31, 2×9, 4×1 | `"F"`, `"3"`, `"1"` | F em corrida; em trial, o nº de cães | redundante com `trialFlag` em 763/763 (NT↔F, Tn↔n). card: `typeCde` (54/54) |
| 18 | `handicapMetre` | string | 1: `""`×763 | `""` | Handicap do cão em metros (**inferência**) | sempre vazio (também 478/478 no card) |
| 19 | `otherDHandicapMetre` | string | 1: `""`×763 | `""` | Handicap do outro cão (**inferência**) | sempre vazio (também 478/478 no card) |
| 20 | `winnersTimeS` | string `NN.NN` (5 caracteres) | 763; 272 distintos; 13.05–42.47 | `"30.10"`, `"16.54"`, `"29.63"` | Tempo real do **vencedor** da corrida/trial, em segundos, sem ajuste | Não é o tempo deste cão. Preenchido até em NR. Igual entre cães da mesma corrida NT (40/40 corridas compartilhadas). = card 54/54 |
| 21 | `goingType` | **misto**: número negativo, ou string `"+N"`, ou `"N"` | número×206 (−5 a −100), string×557 (`"N"`×267, `"+5"`…`"+60"`×290); 22 distintos | `-20` (número), `"+10"`, `"N"` | Correção de pista (going allowance) em centésimos de segundo; N = normal = 0 | `calcRTimeS` do vencedor = `winnersTimeS` + going/100 em 125/125. No card é **sempre string** (`"-20"`); 15/54 pares diferem só no tipo |
| 22 | `oddsDesc` | string `N/D` + sufixo opcional, `Evs…`, ou `""` | 680 preenchidos, 83 `""`; 59 distintos; sufixos: nenhum×595, F×70, J×13, C×2 | `"11/1"`, `"15/8F"`, `"2/1J"`, `"5/2C"`, `"EvsF"`, `""` | Preço de partida (SP) fracionário; F = favorito, J = favorito conjunto, C = co-favorito (**inferência** para os sufixos) | `""` = 78/78 trials + 5/5 NR. `100/30` aparece não reduzido (11 linhas). = card 54/54 |
| 23 | `oddsFrctnNumer` | string inteira ou `""` | 678 preenchidos (2–100), 85 `""`; 25 distintos | `"11"`, `"15"`, `"100"`, `""` | Numerador do SP | bate com o parse de `oddsDesc` em 678/678. Vazio também nas 2 linhas `"EvsF"`. Só existe no dog |
| 24 | `oddsFrctnDenom` | string inteira ou `""` | 678 preenchidos (1–30), 85 `""`; 11 distintos: 1×459, 2×97, 4×64, 8×31, 30×11, 11×7, 10×5, 6×2, 13, 5 | `"1"`, `"8"`, `"30"`, `""` | Denominador do SP | idem |
| 25 | `favFlag` | string | 1: `"1"`×763 | `"1"` | Desconhecido | **Não indica favorito**: é `"1"` em todas as linhas, incluindo trials, NR e as 595 linhas com SP sem sufixo. Só existe no dog |
| 26 | `rGradeCde` | string ou `""` | 685 preenchidos, 78 `""`; 17 distintos: A10×211, A9×129, D4×101, A8×86, A7×49, S3×29, A6×21, D3×15, S2×11, A5×9, S4×8, A4×8, OR×4, IV×2, A3×1, OR2×1 | `"A10"`, `"D4"`, `"S3"`, `"OR"`, `""` | Grade (categoria) da corrida | `""` em 78/78 trials — o card traz `T`/`T2`/`T3`/`T4` nesses casos. Em Monmore: A↔480 m (511/511), D↔264 m (116/116), S↔630 m (48/48). card: `gradeCde` |
| 27 | `calcRTimeS` | string `N.NN`/`NN.NN` | 763; 289 distintos; `"0.00"`×11; demais 13.05–43.43 | `"30.81"`, `"16.49"`, `"0.00"` | Tempo **calculado do cão**, já corrigido pelo going | `"0.00"` = sem tempo: 5 NR + 6 linhas com posição e `rpDistDesc == "dist"` (queda/impedido). card: `calcRTimes` (**`s` minúsculo**), 54/54 |
| 28 | `closeUpCmnt` | string, tokens separados por vírgula | 762 preenchidos, 1 `""`; 378 distintos; até 25 caracteres; 144 tokens distintos | `"SAw,Rls,Crd1&RnIn"`, `"Mid-Rls,(HT)"`, `"Lame"` | Comentário de corrida (abreviaturas) | Em NR traz o motivo (`Lame`, `In Season`, `Non Arrival`, `WtVartn`). Contém `&` cru em 87 linhas. = card 54/54 |
| 29 | `dWeightKgs` | string `NN.N` ou `""` | 758 preenchidos (24.4–40.6), 5 `""`; 131 distintos | `"32.0"`, `"26.3"`, `""` | Peso do cão em kg | `""` nas 5 linhas NR (no card o NR traz `"0.0"`). card: `weight` |
| 30 | `videoid` | string | 2: `"1"`×528, `""`×235 | `"1"`, `""` | Indicador de vídeo disponível (**inferência**) — não é um id | `"1"` só em NT a partir de 2024-10-09 (528/533 desde então; 0/152 antes; 0/78 trials). No card, as mesmas 50 corridas trazem `""` |
| 31 | `clipId` | string | idem | `"1"`, `""` | idem | idêntico a `videoid` em 763/763 |
| 32 | `raceTitle` | string ou `""` | 95 preenchidos, 668 `""`; `"Reserves"`×72; 20 outros títulos em 23 linhas; até 50 caracteres | `""`, `"Reserves"`, `"Owlerton Stadium Maiden Stayers"` | Título da corrida (texto livre, patrocínios) | `"Reserves"` ⇔ trial com `rInstId` (72/72); trial sem id ⇒ `""` (6/6). Contém `&` e `'` crus. card: `null` em vez de `""` |
| 33 | `raceGradeId` | string inteira ou `""` | 685 preenchidos (1–432), 78 `""`; 16 ids | `"15"`, `"45"`, `""` | Id numérico do grade | mapeamento 1:1 com `rGradeCde` (Apêndice B). `""` em 78/78 trials. = card 54/54 |
| 34 | `resultsAvailable` | **número** 0/1 | 1×685, 0×78 | `1`, `0` | Existe página de resultado para a corrida (**inferência**) | equivale a "não é trial" em 763/763. No card é sempre `1`, inclusive em trials |
| 35 | `shortDate` | string `DDMonYY` (7 caracteres) | 763; 482 distintos | `"23Nov26"`, `"04Nov26"` | Data curta para exibição | derivável de `raceTime` em 763/763. card: `resultDate` (54/54) |
| 36 | `by` | string com entidade HTML **com** `;` | 727 preenchidos, 36 `""`; 63 distintos; 516 linhas com entidade | `"11&frac14;"`, `"&frac12;"`, `"shd"`, `"6"`, `""` | `rpDistDesc` formatado para HTML | derivável de `rpDistDesc` em 763/763 (` 1/2`→`&frac12;` etc.). No card a entidade vem **sem** `;` (`"11&frac12"`) |
| 37 | `otherDogId` | **número** ou `""` | número×722 (540033–601572), `""`×41; 489 ids | `591159`, `600313`, `""` | Id do "outro cão" | `""` = 31 Solo + 1 NR sem nome + 9 linhas com nome mas sem id. Mesmo espaço de `dogId` (perdedor→vencedor 63/63). card: `null` em vez de `""` |
| 38 | `otherDogName` | string | idem #13 | `"Flyhigh Spinner"` | Duplicata de `otherDTxt` | idêntico em 763/763 |
| 39 | `remarks` | string | idem #28 | `"SAw,Rls,Crd1&RnIn"` | Duplicata de `closeUpCmnt` | idêntico em 763/763. Só existe no dog |
| 40 | `weight` | string | idem #29 | `"32.0"` | Duplicata de `dWeightKgs` | idêntico em 763/763 |

Ordem das chaves no JSON (fixa): `rInstId, raceTime, rFormDatetime, distMetre, rTypeFlag, trialFlag, trapNum, secTimeS, bndPos, rOutcomeDesc, rOutcomeId, rpDistDesc, otherDTxt, trackShortName, trackId, countryCde, rTypeCde, handicapMetre, otherDHandicapMetre, winnersTimeS, goingType, oddsDesc, oddsFrctnNumer, oddsFrctnDenom, favFlag, rGradeCde, calcRTimeS, closeUpCmnt, dWeightKgs, videoid, clipId, raceTitle, raceGradeId, resultsAvailable, shortDate, by, otherDogId, otherDogName, remarks, weight`.

### 4.2 Redundâncias internas do bloco dog (763/763 em todas)

| Campo derivado | Fonte | Regra |
|---|---|---|
| `rFormDatetime` | `raceTime` | idêntico |
| `shortDate` | `raceTime` | `strftime("%d%b%y")` |
| `by` | `rpDistDesc` | ` 1/2`→`&frac12;`, ` 1/4`→`&frac14;`, ` 3/4`→`&frac34;` |
| `otherDogName` | `otherDTxt` | idêntico |
| `remarks` | `closeUpCmnt` | idêntico |
| `weight` | `dWeightKgs` | idêntico |
| `clipId` | `videoid` | idêntico |
| `rTypeCde` | `trialFlag` | NT→F, Tn→n |
| `resultsAvailable` | `trialFlag` | NT→1, Tn→0 |
| `oddsFrctnNumer` / `oddsFrctnDenom` | `oddsDesc` | parse de `N/D` (678/678); vazios quando `Evs` |

### 4.3 Formatos validados (regex com 100 % de aderência nos preenchidos)

`raceTime` `^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$` 763/763 · `shortDate` `^\d{2}(Jan|…|Dec)\d{2}$` 763/763 · `rInstId` `^\d{7}$` 757/757 · `secTimeS` `^\d{1,2}\.\d{2}$` 603/603 · `winnersTimeS` `^\d{2}\.\d{2}$` 763/763 · `calcRTimeS` `^\d{1,2}\.\d{2}$` 763/763 · `dWeightKgs` `^\d{2}\.\d$` 758/758. Nenhuma string com espaço nas pontas nem caractere não-ASCII; entidades HTML só em `by`.

---

## 5. Linhas de forma do card: `form.dogs[].forms[]` (32 campos, 478 linhas)

Documentado aqui só o necessário para a comparação. O `dogId` da linha vem do pai (`form.dogs[].dogId`).

| # | Caminho (`form.dogs[].forms[].…`) | Tipo / formato | Preenchimento (478) | Exemplos reais | Equivalente no dog |
|---|---|---|---|---|---|
| 1 | `bndPos` | string | 4 dígitos×307, `d-d-`×126, `""`×45 | `"2123"`, `"2-2-"`, `""` | `bndPos` |
| 2 | `by` | string com entidade **sem** `;`, ou `null` | `null`×32 (28 T1 + 4 NR); 303 com entidade | `"11&frac12"`, `"&frac12"`, `"shd"`, `"dist"`, `null` | `by` / `rpDistDesc` |
| 3 | `calcRTimes` | string `NN.NN` | `"0.00"`×8; demais 15.66–41.33 | `"30.68"`, `"0.00"` | `calcRTimeS` |
| 4 | `clipId` | string | `""`×472, `"-1"`×6 | `""`, `"-1"` | `clipId` (semântica diferente) |
| 5 | `closeUpCmnt` | string ou `null` | `null`×8; 294 distintos | `"Rls,Ld1-1/2,Crd3/4&4"`, `"NnArrvl"`, `null` | `closeUpCmnt` / `remarks` |
| 6 | `handicapMetre` | string | `""`×478 | `""` | `handicapMetre` |
| 7 | `distanceTitle` | string `NNNm` | 18 distintos (260m–664m) | `"480m"`, `"264m"` | `distMetre` + `"m"` |
| 8 | `goingType` | **sempre string** | N×186, `+N`×158, `-N`×134 | `"-40"`, `"+10"`, `"N"` | `goingType` (tipo misto) |
| 9 | `gradeCde` | string, nunca vazia | 24 distintos; trials: T×28, T2×13, T3×26, T4×4 | `"A10"`, `"T"`, `"T3"`, `"OR3"`, `"ON2"` | `rGradeCde` (vazio em trials) |
| 10 | `oddsDesc` | string | `""`×77; sufixos F×50, J×11; `Evs`×1, `EvsF`×2 | `"18/1"`, `"11/8J"`, `"Evs"`, `""` | `oddsDesc` |
| 11 | `otherDHandicapMetre` | string | `""`×478 | `""` | `otherDHandicapMetre` |
| 12 | `otherDTxt` | string ou `null` | `null`×4 (os 4 NR); `"Solo"`×28 | `"Oreillys Ralph"`, `"Solo"`, `null` | `otherDTxt` |
| 13 | `otherDogId` | número ou `null` | `null`×79 (28 Solo + 4 NR + 47 com nome e sem id) | `600313`, `null` | `otherDogId` (`""` no dog) |
| 14 | `otherDogName` | string ou `null` | = `otherDTxt` 478/478 | `"Oreillys Ralph"` | `otherDogName` |
| 15 | `outcomeDesc` | string ou `null` | `null`×28 (T1); NR×4; `=3rd`×1; `=2nd`×1 | `"5th"`, `"NR"`, `"=2nd"`, `null` | `rOutcomeDesc` |
| 16 | `rOutcomeId` | string numérica ou `""` | `"1"`–`"6"`; `""`×28; `"18"`×4 (NR); `"13"`×1 (=3rd); `"12"`×1 (=2nd) | `"5"`, `"18"`, `"13"`, `""` | `rOutcomeId` (codificação diferente fora de 1–6) |
| 17 | `raceGradeId` | string | `""`×71 (trials) | `"15"`, `"433"`, `""` | `raceGradeId` |
| 18 | `raceId` | **número** ou `null` | `null`×16 (todos trials: Hove 8, Limerick 6, Central Park 2); 316 ids; 2204993–2236504 | `2235861`, `null` | `rInstId` (string / `""`) |
| 19 | `raceTime` | string `YYYY-MM-DD HH:MM` | 2025-11-19 a 2026-11-23 | `"2026-11-21 11:01"` | `raceTime` |
| 20 | `raceTitle` | string ou `null` | `null`×303; `"Reserves"`×55; 83 títulos distintos; até 55 caracteres | `null`, `"Reserves"`, `"Valley Maiden Sprint A"` | `raceTitle` (`""` no dog) |
| 21 | `resultDate` | string `DDMonYY` | derivável de `raceTime` 478/478 | `"21Nov26"` | `shortDate` |
| 22 | `resultsAvailable` | número | `1`×478 (inclusive nos 71 trials) | `1` | `resultsAvailable` (0 em trials no dog) |
| 23 | `sectionalTime` | string ou `""` | `""`×171; `"0.00"`×1; demais 1.27–14.08 | `"4.65"`, `"3.09"`, `""`, `"0.00"` | `secTimeS` |
| 24 | `shortTracName` | string 4–6 caracteres | 16 distintos | `"Monmr"`, `"ShelPk"`, `"Hove"` | `trackShortName` |
| 25 | `trackId` | string | 16 distintos | `"4"`, `"70"`, `"21"` | `trackId` |
| 26 | `trackName` | string maiúscula | 16 distintos | `"MONMORE"`, `"CENTRAL PARK"` | **não existe no dog** |
| 27 | `trap` | string 1 dígito | 1–6 | `"2"` | `trapNum` |
| 28 | `trialFlag` | string | NT×407, T1×28, T3×26, T2×13, T4×4 | `"NT"`, `"T3"` | `trialFlag` |
| 29 | `typeCde` | string | F×407, 1×28, 3×26, 2×13, 4×4 | `"F"`, `"3"` | `rTypeCde` |
| 30 | `videoid` | string | `""`×472, `"-1"`×6 (Valley 5/5, Doncaster 1/1) | `""`, `"-1"` | `videoid` (semântica diferente) |
| 31 | `weight` | string `NN.N` | `"0.0"`×5 (4 NR + 1); demais 23.5–38.7 | `"27.6"`, `"0.0"` | `dWeightKgs` / `weight` |
| 32 | `winnersTimeS` | string `NN.NN` | 15.55–40.51 | `"30.16"` | `winnersTimeS` |

Limite de linhas do card: 5 por cão (83/93 cães), 8 por cão num único card (race_id 2236986, Central Park, 6 cães), menos quando o cão tem menos corridas (4 linhas em 3 cães, 3 em 1). Sempre em ordem decrescente (93/93).

---

## 6. Comparação campo a campo (54 pares casados por `dogId` + `raceTime`)

Contagem de nomes: dog 40 = 21 com o mesmo nome + 10 renomeados + 9 sem par direto; card 32 = 21 + 10 + 1 (`trackName`).

### 6.1 Nomes diferentes para o mesmo dado

| dog | card | Igualdade estrita (valor e tipo) | Igual após normalizar | Diferença |
|---|---|---|---|---|
| `rInstId` | `raceId` | 0/54 | 54/54 | string × número; `""` × `null` |
| `distMetre` | `distanceTitle` | 0/54 | 54/54 | `"480"` × `"480m"` |
| `trapNum` | `trap` | 54/54 | 54/54 | só o nome |
| `secTimeS` | `sectionalTime` | 54/54 | 54/54 | só o nome |
| `rOutcomeDesc` | `outcomeDesc` | 53/54 | 54/54 | `""` × `null` (1 par, trial solo) |
| `trackShortName` | `shortTracName` | 54/54 | 54/54 | só o nome (card sem `k`) |
| `rTypeCde` | `typeCde` | 54/54 | 54/54 | só o nome |
| `rGradeCde` | `gradeCde` | 50/54 | 50/54 (54/54 se sintetizar) | os 4 trials: `""` × `"T3"` (2), `"T"` (1), `"T4"` (1) |
| `calcRTimeS` | `calcRTimes` | 54/54 | 54/54 | só o nome (`S` × `s`) |
| `shortDate` | `resultDate` | 54/54 | 54/54 | só o nome |
| `dWeightKgs` (e `weight`) | `weight` | 54/54 | 54/54 | alias |
| `rpDistDesc` (e `by`) | `by` | 12/54 | 52/54 | entidade com `;` × sem `;`; **2 pares com valor diferente** (6.3) |
| `closeUpCmnt` (e `remarks`) | `closeUpCmnt` | 54/54 | 54/54 | alias |

### 6.2 Mesmo nome nas duas fontes

| Campo | Igualdade estrita | Após normalizar | Diferença |
|---|---|---|---|
| `raceTime`, `trialFlag`, `bndPos`, `rOutcomeId`, `otherDTxt`, `otherDogName`, `trackId`, `handicapMetre`, `otherDHandicapMetre`, `winnersTimeS`, `oddsDesc`, `closeUpCmnt`, `weight`, `raceGradeId` | 54/54 | 54/54 | nenhuma |
| `otherDogId` | 52/54 | 54/54 | `""` × `null` (2 pares) |
| `goingType` | 39/54 | 54/54 | número negativo × string (15 pares: −20×6, −5×4, −10×2, −40, −30, −25) |
| `raceTitle` | 6/54 | 54/54 | `""` × `null` (48 pares) |
| `by` | 12/54 | 52/54 | ver 6.3 |
| `videoid`, `clipId` | 4/54 | 4/54 | 50 corridas NT: `"1"` × `""` (diferença real de conteúdo) |
| `resultsAvailable` | 50/54 | 50/54 | os 4 trials: `0` × `1` (diferença real de conteúdo) |

### 6.3 Divergência real de valor: distância batida (2/54 pares)

| Cão | Corrida | Posição | dog `rpDistDesc` | card `by` | Corpos implícitos pelo tempo, (calc − vencedor − going/100) / 0,08 |
|---|---|---|---|---|---|
| 599494 | 2235861, 2026-11-21 11:01 | 5th | `11 1/4` | `11&frac12` | 11,500 → bate com o card |
| 599954 | 2236431, 2026-11-23 15:38 | 4th | `6` | `6&frac14` | 6,250 → bate com o card |

Contexto: no dog, 14/626 linhas de perdedores com tempo têm `rpDistDesc` a ¼ de corpo ou mais do valor implícito pelo tempo; no card (pistas GB), 2/329. As duas fontes não são geradas pelo mesmo cálculo.

### 6.4 Campos que só existem em uma fonte

- Só no dog: `rFormDatetime`, `rTypeFlag`, `countryCde`, `oddsFrctnNumer`, `oddsFrctnDenom`, `favFlag`, `rpDistDesc` (texto cru), `remarks`, `dWeightKgs` (os dois últimos são aliases de campos que o card também tem).
- Só no card: `trackName` (nome longo da pista em maiúsculas).
- Informação exclusiva real do dog: SP já fracionado, `rTypeFlag`, `countryCde`, distância batida sem HTML, indicador de vídeo (`videoid == "1"`), `resultsAvailable` que distingue trial.
- Informação exclusiva real do card: `trackName` e o grade de trial (`T`, `T2`, `T3`, `T4`).

### 6.5 Diferenças observadas sem par casado (não há NR nem empate entre os 54 pares)

| Situação | dog (N linhas) | card (N linhas) |
|---|---|---|
| NR — `rOutcomeId` | `"NR"` (5/5) | `"18"` (4/4) |
| NR — peso | `""` (5/5) | `"0.0"` (4/4) |
| NR — `otherDTxt` | nome do vencedor em 4/5, `""` em 1/5 | `null` em 4/4 |
| NR — `by` | `""` (5/5) | `null` (4/4) |
| Empate — `rOutcomeId` | `"3="` para `=3rd` (1/1) | `"13"` para `=3rd` (1/1), `"12"` para `=2nd` (1/1) |
| Vídeo | `"1"` ou `""` | `""` ou `"-1"` |

---

## 7. Investigações

### 7.1 `rInstId` é o `raceId`?

- Sim para o par dog × card: mesmo número em 54/54 (string no dog, número no card).
- Mesmo espaço numérico dos `race_id` das outras rotas: `rInstId` vai até 2236432 (corrida de 2026-11-23); os `race_id` de `/results` de 2026-11-27 vão de 2236341 a 2237375 e os de `/meeting` de 2026-11-28 de 2236542 a 2237551. Dentro de uma reunião os ids são consecutivos na ordem dos páreos (Monmore 2026-11-23: 14:23→2236427, 14:41→2236428, 15:01→2236429, 15:38→2236431, 15:57→2236432). Nenhum `rInstId` da amostra aparece nas capturas de `/results` ou `/meeting` (datas diferentes), então a igualdade com o `race_id` de URL é **inferência** bem sustentada, não verificada diretamente.
- **Corridas (NT)**: 40 ids compartilhados por mais de um dos 11 cães, todos com campos de corrida idênticos entre os cães (data/hora, distância, pista, tempo do vencedor, going, grade, título) e sem colisão de trap ou de posição (0/40).
- **Trials**: o id é de uma **sessão de trials**, não de um trial. Os 5 ids de trial compartilhados entre cães no dog trazem trials diferentes (5/5 com `winnersTimeS` diferente, 3/5 com distância diferente). Exemplo nos cards: `raceId` 2234105 (Monmore, 2026-11-10) aparece em 5 cães com 4 trials distintos (264 m T3 16.41; 264 m T3 15.75; 264 m T1 15.69; 480 m T3 28.74). O título dessa "corrida" é sempre `"Reserves"` (dog 72/72, card 55/55).
- **Vazio**: 6/763 no dog (todos trials: Oxford 2023 ×4, Romford 2023 ×1, Monmore 2025 ×1) e `null` em 16/478 no card (todos trials: Hove 8, Limerick 6, Central Park 2).
- `(dogId, rInstId)` não serve como chave: no dog, 5 linhas do cão 576853 colidem em `""`; no card, 14 linhas de 5 cães colidem em `null`.
- Não é monotônico com a data entre reuniões (40 inversões em 756 linhas ordenadas por data); a reunião da noite pode ter ids menores que a da manhã do mesmo dia (Monmore 2026-11-21: manhã 2235861–2235872, noite 2235850–2235854).

### 7.2 `favFlag`

Sempre `"1"` (763/763), inclusive em 78 trials, 5 NR e 595 linhas cujo SP não tem sufixo de favorito. Não tem valor informativo. O favorito deve vir do sufixo de `oddsDesc`: F×70, J×13, C×2 no dog; F×50, J×11 no card. Em corridas compartilhadas, só um dos cães traz F (5/5 casos verificados).

### 7.3 `oddsFrctnNumer` / `oddsFrctnDenom`

- Batem com o parse de `oddsDesc` (`^(\d+)/(\d+)([A-Z]*)$`) em 678/678 linhas preenchidas.
- Vazios em 85 linhas: 83 sem SP (78 trials + 5 NR) **e** as 2 linhas `"EvsF"` (evens). O normalizador precisa tratar `Evs` como 1/1.
- Frações não reduzidas existem (`100/30` em 11 linhas). 43 frações distintas, de 8/13 a 50/1.
- Só existem no dog; para o card é preciso parsear `oddsDesc` (0 linhas sem parse nas duas fontes com as regras acima).

### 7.4 `countryCde`

Sempre `"GB"` (763/763). A única linha em pista irlandesa da amostra (Thurles, `trackId` 56, trial de 2026-04-07) também traz `"GB"`, embora o bloco de reuniões dê `country: "IRE"` para o `trackId` 56. Conclusão: não usar como país da pista; derivar o país de uma tabela `trackId → país`.

### 7.5 `rTypeFlag` / `rTypeCde`

- `rTypeFlag`: sempre `"F"` (763/763). Flat (**inferência**).
- `rTypeCde`: `"F"` em corridas (685/685); em trials é o número de cães do trial (`"1"`–`"4"`), sempre igual ao dígito de `trialFlag` (78/78). Redundante.
- No card: `typeCde` com os mesmos valores (54/54); não existe equivalente de `rTypeFlag`.

### 7.6 `videoid` / `clipId`

- No dog: indicadores, não ids. `"1"` em 528 linhas, todas NT; `""` em 235 (78 trials + 157 NT). Por data: 0/152 corridas antes de 2024-10-09; 528/533 a partir daí (as 5 exceções: Monmore 2025-12-26, 2026-07-07, 2026-08-01; Oxford 2025-11-02 e 2025-11-16). `videoid == clipId` em 763/763. O indicador é da corrida, não do cão: 3 das 5 linhas NR trazem `"1"`.
- No card: `""` em 472 linhas e `"-1"` em 6 (todas as 5 linhas de Valley e a única de Doncaster). Nas 50 corridas NT casadas, o dog diz `"1"` e o card diz `""`.
- Não há id de vídeo utilizável em nenhuma das fontes.

### 7.7 `resultsAvailable`

- dog: `1` em 685/685 corridas e `0` em 78/78 trials — equivale a "não é trial".
- card: `1` em 478/478, inclusive nos 71 trials e nas 16 linhas sem `raceId`. Não informativo.
- Nos 4 trials casados: dog `0` × card `1`.

### 7.8 Linhas sem posição / NR / DNF / desclassificado

| Caso | Como aparece no dog | Linhas dog | Como aparece no card | Linhas card |
|---|---|---|---|---|
| Trial solo (T1) | `rOutcomeDesc ""`, `rOutcomeId ""`, `rpDistDesc ""`, `bndPos ""`, `otherDTxt "Solo"`, `otherDogId ""`; tempo presente (`calcRTimeS` = `winnersTimeS` + going) | 31 (= 31/31 T1) | `outcomeDesc null`, `rOutcomeId ""`, `by null`, `otherDTxt "Solo"`, `otherDogId null` | 28 (= 28/28 T1) |
| Não correu (NR) | `rOutcomeDesc "NR"`, `rOutcomeId "NR"`, `calcRTimeS "0.00"`, `dWeightKgs ""`, `oddsDesc ""`, `secTimeS ""`, `bndPos ""`, `rpDistDesc ""`; motivo em `closeUpCmnt` (`Lame`×2, `In Season`, `Non Arrival`, `WtVartn`); `winnersTimeS`, grade e trap preenchidos | 5 (todas NT) | `outcomeDesc "NR"`, `rOutcomeId "18"`, `calcRTimes "0.00"`, `weight "0.0"`, `by null`, `otherDTxt null`; motivos `NnArrvl`×2, `Lame`, `ByStwds` | 4 (todas NT) |
| Terminou sem tempo (queda, impedido) | posição normal (`3rd`/`5th`/`6th`), `rpDistDesc "dist"`, `calcRTimeS "0.00"`; comentários `Blk&Fell1`, `Blk&FellStt`, `CrdRnUp,Blk&Fell1`, `Mid,Crd2,Blk3`, `Rls,Crd1,HitRls,Bd1/4`, `Rls,Crd1/4` | 6 | posição `6th`, `by "dist"`, `calcRTimes "0.00"` (3 linhas: `SAw,W,Blk&Fell1`, `Crd1&3/4,Crd&Fell4`, `KO1`) + 1 linha atípica de Shelbourne Park (`by "89"`, `weight "0.0"`, `closeUpCmnt null`) | 4 |
| Empate (dead heat) | `rOutcomeDesc "=3rd"`, `rOutcomeId "3="`, demais campos normais | 1 | `"=3rd"`/`"13"` e `"=2nd"`/`"12"` | 2 |
| Literal "DNF" | não ocorre | 0 | não ocorre | 0 |
| Desclassificado | nenhum marcador encontrado em posição ou comentário | 0 | nenhum | 0 |

Regras úteis: `calcRTimeS == "0.00"` ⇔ sem tempo (11 linhas no dog = 5 NR + 6 com posição; 8 no card = 4 NR + 4 com posição). `rpDistDesc == "dist"` não implica sem tempo: 1 das 7 linhas é um vencedor de trial "por distância" com tempo normal (29.85).

### 7.9 Trials

- Volume: dog 78/763 (T1 31, T2 9, T3 37, T4 1); card 71/478 (T1 28, T2 13, T3 26, T4 4).
- Marcas no dog (78/78 em todas): `trialFlag` ≠ NT; `rTypeCde` = dígito; `raceTime` termina em `00:00`; `rGradeCde ""`; `raceGradeId ""`; `oddsDesc ""`; `videoid ""`; `resultsAvailable 0`. `raceTitle` = `"Reserves"` em 72 (os que têm `rInstId`) e `""` em 6.
- Grade T: **só o card** traz (`gradeCde` = `T` para T1 28/28, `T2` 13/13, `T3` 26/26, `T4` 4/4). No dog o grade de trial é `""`; a regra `T1→"T"`, `Tn→"Tn"` reproduz o card em 71/71.
- Tempos de trial são coerentes com os de corrida: `calcRTimeS` = `winnersTimeS` + going/100 para o vencedor/solo (125/125 no dog incluindo corridas; 107/107 no card).
- Os trials entram na forma do card (4 dos 54 pares são trials) e no `brt` do card (cão 602762: `brt` 29.82 com `bestTimeGrade` `T3`).
- As linhas mais antigas de todos os 11 cães são trials (trials de qualificação — **inferência**).

### 7.10 Cobertura temporal e limite de linhas

| dogId | Nome | Nasc. | Linhas | Corridas (NT) | Trials | NR | Mais recente | Mais antiga | Idade na 1ª linha (dias) |
|---|---|---|---|---|---|---|---|---|---|
| 595638 | Seven Stars | 24Aug24 | 44 | 40 | 4 | 0 | 2026-11-21 18:14 | 2025-11-14 00:00 | 447 |
| 599494 | Freyas Fancy | 27Jun24 | 22 | 18 | 4 | 0 | 2026-11-21 11:01 | 2026-05-16 00:00 | 688 |
| 602762 | Sugar Flytline | 20May25 | 4 | 1 | 3 | 0 | 2026-11-23 15:38 | 2026-11-04 00:00 | 533 |
| 576853 | Bombay Lucky | 21Apr22 | 157 | 142 | 15 | 0 | 2026-11-21 13:17 | 2023-08-23 00:00 | 489 |
| 597149 | Yama Romeo | 23May24 | 34 | 28 | 6 | 0 | 2026-11-17 15:27 | 2026-01-21 00:00 | 608 |
| 569968 | Elderberry Flash | 10Jul21 | 179 | 165 | 14 | 3 | 2026-11-21 13:17 | 2022-12-27 00:00 | 535 |
| 599954 | Longacres Spider | 20Jan25 | 23 | 18 | 5 | 0 | 2026-11-23 15:38 | 2026-06-10 00:00 | 506 |
| 599499 | Dhustone Nita | 02Oct24 | 26 | 20 | 6 | 0 | 2026-11-14 13:51 | 2026-04-07 00:00 | 552 |
| 587143 | Blue Woody | 11Jul23 | 93 | 85 | 8 | 1 | 2026-11-21 12:09 | 2024-11-07 00:00 | 485 |
| 597250 | Swift Style | 07Sep24 | 41 | 37 | 4 | 0 | 2026-11-23 15:01 | 2026-01-28 00:00 | 508 |
| 579957 | Aero Dignity | 03Oct22 | 140 | 131 | 9 | 1 | 2026-11-23 15:57 | 2024-01-03 00:00 | 457 |

- Total 763 linhas; por ano: 2022 ×1, 2023 ×61, 2024 ×148, 2025 ×203, 2026 ×350. Faixa global 2022-12-27 a 2026-11-23.
- **Sem limite de linhas observado** (máximo 179; resposta de 144 655 caracteres, cerca de 800 por linha). Evidências de que a lista é a carreira completa: (a) a linha mais antiga de cada cão é um trial aos 15–23 meses de idade; (b) os contadores do `header` são reproduzidos por `forms[]` em 33/33 casos (Apêndice A); (c) o card mostra o topo exato da lista (11/11).
- Não há linha futura: a corrida de contexto (2026-11-28) não aparece em `forms[]`.
- Horário das corridas: 10h–21h; 0/685 corridas em minuto `:00` exato.

### 7.11 Relações entre os tempos (achado extra, útil para análise)

- Vencedor e trial solo: `calcRTimeS` = `winnersTimeS` + `goingType`/100, exato em 125/125 (dog) e 107/107 (card).
- Perdedores: `calcRTimeS` ≈ `winnersTimeS` + going/100 + k × corpos. Em Monmore k = 0,08 s por corpo (626/626 linhas do dog dentro de ±0,03 s do valor previsto; regressão só com Monmore: 0,0804, n=595).
- k depende do país da pista (card): pistas GB ≈ 0,080 (Monmore 0,0806 n=246; Central Park 0,0809 n=31; Dunstall Park 0,0801 n=30; Hove 0,0817 n=9; Romford 0,0800 n=5; Valley 0,0800 n=4); pistas irlandesas ≈ 0,070 (Limerick 0,0699 n=12; Shelbourne Park 0,0696 n=7; Galway 0,0698 n=6; Cork 0,0698 n=3; Newbridge 0,0698 n=2; Clonmel, Thurles n=1).
- O tempo real (sem correção) do próprio cão não vem em nenhum campo; pode ser estimado como `calcRTimeS` − going/100.
- `card.form.dogs[].brt` corresponde a um `calcRTimeS` de `forms[]` na mesma pista e distância (10/10 cães com `brt` preenchido; a data bate com `bestTimeGradeDate`); o único cão com `brt` vazio (599499) não corre a distância desde 2026-07-22. A janela exata é desconhecida.

---

## 8. Esquema unificado proposto: `run` (corrida do cão)

Um `run` = uma participação de um cão numa corrida ou trial. Implementação de referência testada: `normalizar_run.js` (funções `deDog`, `deCard`, `fundir`, `acumular`).

| Campo | Tipo | Origem no dog | Origem no card | Regra de normalização |
|---|---|---|---|---|
| `runKey` | string | — | — | `dogId + "\|" + raceDateTime + "\|" + trackId` (ex.: `"602762\|2026-11-23 15:38\|4"`) |
| `dogId` | number | `details.dogInfo.dogId` | `form.dogs[].dogId` | `Number()` (vem do pai, não da linha) |
| `raceId` | number ou null | `rInstId` | `raceId` | `""`/`null` → `null`. Em trial é id de sessão |
| `raceDateTime` | string `YYYY-MM-DD HH:MM` | `raceTime` | `raceTime` | manter como string local; não converter fuso |
| `raceDate` | string `YYYY-MM-DD` | idem | idem | `slice(0, 10)` |
| `timeKnown` | boolean | idem | idem | `false` quando termina em `00:00` |
| `trackId` | number | `trackId` | `trackId` | `Number()` |
| `trackShort` | string | `trackShortName` | `shortTracName` | — |
| `trackName` | string ou null | — | `trackName` | só o card tem |
| `isTrial` | boolean | `trialFlag` | `trialFlag` | `trialFlag !== "NT"` |
| `trialSize` | 1–4 ou null | `trialFlag` | `trialFlag` | dígito de `Tn` |
| `raceType` | string ou null | `rTypeFlag` | — | só o dog tem (sempre `"F"`) |
| `grade` | string ou null | `rGradeCde` | `gradeCde` | se vazio e trial: `T1→"T"`, `Tn→"Tn"` (igual ao card em 71/71) |
| `gradeId` | number ou null | `raceGradeId` | `raceGradeId` | `""` → `null` |
| `raceTitle` | string ou null | `raceTitle` | `raceTitle` | `""`/`null` → `null`; texto livre |
| `distanceM` | number | `distMetre` | `distanceTitle` | no card remover o `m` final |
| `trap` | number 1–6 | `trapNum` | `trap` | `Number()` |
| `status` | `"ran"`, `"solo"`, `"nr"`, `"notime"` (e `"unknown"` como reserva) | derivado | derivado | `NR` → `nr`; posição + tempo → `ran`; posição sem tempo → `notime`; T1 sem posição → `solo`; qualquer outro caso → `unknown` (0 linhas na amostra). Contagens: dog ran 721, solo 31, notime 6, nr 5; card ran 442, solo 28, notime 4, nr 4 |
| `position` | number 1–6 ou null | `rOutcomeDesc` | `outcomeDesc` | regex `^=?(\d)(st\|nd\|rd\|th)$`. **Não usar `rOutcomeId`** |
| `positionRaw` | string ou null | `rOutcomeDesc` | `outcomeDesc` | `""`/`null` → `null` |
| `deadHeat` | boolean | idem | idem | começa com `=` |
| `beatenRaw` | string ou null | `rpDistDesc` | `by` | no card: `&fracNN;?` → ` N/N`; resultado `"2 3/4"`, `"1/2"`, `"shd"`, `"dist"` |
| `beatenLengths` | number ou null | idem | idem | `N + a/b`; shd = 0,125, hd = 0,25, nk = 0,375 (calibrado pelos tempos); `dist` → `null` |
| `otherDogName` | string ou null | `otherDTxt` | `otherDTxt` | `"Solo"`, `""`, `null` → `null` |
| `otherDogId` | number ou null | `otherDogId` | `otherDogId` | `""`/`null` → `null` |
| `sectional` | number ou null | `secTimeS` | `sectionalTime` | `""` e `0` → `null` |
| `bendsRaw` | string ou null | `bndPos` | `bndPos` | — |
| `bends` | array de number ou null | `bndPos` | `bndPos` | `"6445"`→`[6,4,4,5]`; `"6-6-"`→`[6,6]`; dígito `0`→`null`; `""`→`[]` |
| `winnersTime` | number | `winnersTimeS` | `winnersTimeS` | segundos |
| `calcTime` | number ou null | `calcRTimeS` | `calcRTimes` | `0` → `null` |
| `going` | number | `goingType` | `goingType` | `"N"`→0; `"+10"`→10; `-20` ou `"-20"`→−20 (centésimos de segundo) |
| `spRaw` | string ou null | `oddsDesc` | `oddsDesc` | `""` → `null` |
| `spNum`, `spDen` | number ou null | `oddsDesc` (conferir com `oddsFrctnNumer`/`Denom`) | `oddsDesc` | parse `N/D`; `Evs` → 1/1 |
| `spDecimal` | number ou null | derivado | derivado | `spNum / spDen + 1` |
| `favourite` | `""`, `"F"`, `"J"`, `"C"` ou null | sufixo de `oddsDesc` | idem | `null` quando não há SP. Ignorar `favFlag` |
| `weightKg` | number ou null | `dWeightKgs` | `weight` | `""` e `0` → `null` |
| `remarks` | string ou null | `closeUpCmnt` | `closeUpCmnt` | `""`/`null` → `null`; tokens separados por vírgula |
| `hasVideo` | boolean ou null | `videoid === "1"` | — | card → `null` (campo não confiável) |
| `resultsAvailable` | boolean ou null | `resultsAvailable === 1` | — | card → `null` (constante) |
| `countryCde` | string ou null | `countryCde` | — | guardar só como dado cru; não usar como país da pista |
| `sources` | array | `"dog"` | `"card"` | fontes que contribuíram |
| `_conflitos` | array (opcional) | — | — | nomes dos campos em que as fontes divergiram |

Campos descartados de propósito: `rFormDatetime`, `shortDate`/`resultDate`, `by` do dog, `otherDogName`, `remarks`, `weight` do dog (duplicatas); `favFlag`, `handicapMetre`, `otherDHandicapMetre` (constantes); `rOutcomeId`, `rTypeCde`/`typeCde`, `clipId` (redundantes ou incoerentes entre fontes).

Resultado do teste (`node teste_normalizador.js cache.json`): 763 runs do dog + 478 do card → 1 187 runs na união (54 nas duas fontes, 709 só no dog, 424 só no card); `runKey` única em 763/763 e 478/478; 34 dos 36 campos comuns idênticos em 54/54 pares; os 2 restantes (`beatenRaw`, `beatenLengths`) divergem em 2 pares; resultado da fusão independe da ordem de chegada e reaplicar as mesmas capturas não altera nada.

---

## 9. Deduplicação e precedência

### 9.1 Chave

`runKey = dogId | raceTime (YYYY-MM-DD HH:MM) | trackId`

| Chave candidata | dog (763) | card (478) | Veredito |
|---|---|---|---|
| `(dogId, raceTime)` | 763 distintas | 478 distintas | única; casa 54/54 entre as fontes |
| `(dogId, raceTime, trackId)` | 763 | 478 | **recomendada** (protege contra dois eventos às `00:00` em pistas diferentes) |
| `(dogId, data)` | 763 | 478 | também única na amostra; serve de verificação (alertar se um cão tiver 2 runs no mesmo dia) |
| `(dogId, raceId)` | 759 (5 linhas colidem em `""`) | 469 (14 linhas colidem em `null`) | **não usar** como chave primária |
| `raceId` sozinho para agrupar cães | válido só em NT (40/40 consistentes) | idem | em trial o id é da sessão, não do trial |

Chave secundária: `raceId` (quando não nulo e `isTrial == false`) para ligar o run à corrida nas rotas de card e resultados. Para agrupar participantes de um mesmo trial, usar `(trackId, raceDate, distanceM, winnersTime)` — heurística.

### 9.2 Precedência quando as duas fontes têm o mesmo run

1. **Base: o dog vence.** É a lista completa, tem mais campos e os valores crus. Campo a campo, o primeiro valor não nulo ganha (o card preenche o que faltar).
2. **Exceções em que o card vence:** `trackName` (só existe lá); `grade` de trial (ou sintetizar pela regra de 8); `beatenRaw`/`beatenLengths` quando divergirem (2/2 divergências: o valor do card bate com o tempo calculado).
3. **Só do dog, nunca do card:** `hasVideo`, `resultsAvailable`, `countryCde`, `raceType`.
4. **Ignorar nas duas:** `rOutcomeId` para qualquer coisa além de 1–6; `favFlag`.
5. **Equivalências que não são conflito:** `""` ≡ `null`; número ≡ string numérica; `"N"` ≡ 0; entidade com e sem `;`.
6. **Mesma fonte capturada mais de uma vez:** a captura mais recente vence. O invólucro não tem carimbo de hora; usar a ordem de captura (ou acrescentar um timestamp no capturador).
7. Registrar em `_conflitos` todo campo em que as fontes divergirem depois de normalizadas, para auditoria.

---

## 10. Armadilhas

1. **`corpo` é uma string JSON**, não um objeto; pode ser `""` (3/59 capturas no conjunto, nenhuma do dog). Tratar antes de `JSON.parse`.
2. **Quase tudo é string**, inclusive números (`"480"`, `"30.10"`, `"2"`). Exceções no dog: `resultsAvailable` (número), `otherDogId` (número ou `""`), `goingType` (ver item 3). No card: `raceId` e `otherDogId` são número ou `null`.
3. **`goingType` tem tipo misto no dog**: número JSON quando negativo (206 linhas), string `"+10"` quando positivo (290), string `"N"` quando zero (267). No card é sempre string. `Number("+10")` funciona em JS, mas `"N"` vira `NaN`.
4. **Vazio é `""` no dog e `null` no card** (`raceTitle` 48/54 pares, `otherDogId` 2/54, `rOutcomeDesc` 1/54). Comparar sem normalizar gera falsos conflitos.
5. **`by` tem entidade HTML**, com `;` no dog (`"11&frac14;"`) e sem `;` no card (`"11&frac12"`): só 12/54 pares iguais ao comparar a string crua. Preferir `rpDistDesc` do dog e converter a entidade do card; não injetar como HTML.
6. **`by` pode divergir de verdade entre as fontes** em ¼ de corpo (2/54 pares). Para análise, usar tempos, não distâncias.
7. **`rOutcomeId` não é a posição nem é comparável entre fontes**: dog `"NR"`, `"3="`; card `"18"`, `"13"`, `"12"`. Derivar a posição de `rOutcomeDesc`/`outcomeDesc`.
8. **Empate** vem como `"=3rd"`/`"=2nd"`: um parse ingênuo de `parseInt` devolve `NaN`.
9. **`rInstId`/`raceId` pode ser vazio** (dog 6/763, card 16/478, sempre trial) e, em trial, **não identifica o trial**: é compartilhado por trials diferentes do mesmo dia (dog 5/5 ids compartilhados inconsistentes; card: 5 cães e 4 trials distintos no id 2234105).
10. **Trial tem hora `00:00`** (dog 78/78, card 71/71): hora desconhecida, não meia-noite. Não ordenar trial × corrida do mesmo dia pela hora.
11. **`"0.00"` e `"0.0"` significam ausente**: `calcRTimeS "0.00"` em 11 linhas do dog e 8 do card; `weight "0.0"` em 5 linhas do card (no dog o mesmo caso é `""`); `sectionalTime "0.00"` em 1 linha do card. Converter para `null`, senão viram recordes falsos em mínimos e médias.
12. **`winnersTimeS` é o tempo do vencedor**, não do cão, e não tem correção de going. O tempo do cão é `calcRTimeS`, que já inclui a correção.
13. **`secTimeS` não é comparável entre distâncias** (≈4,4–6,0 s em 480 m; ≈12,5–13,6 s em 630 m; até 16,09 s em 680 m) e não existe em sprints (147/147 linhas de 264 m).
14. **`bndPos` tem três formatos**: 4 dígitos, `d-d-` (sprint, 129 linhas) e `""`; pode conter `0` (1 linha). Não é número.
15. **`otherDTxt` muda de sentido com a posição**: é o vencedor para quem perdeu (63/63) e o 2º para quem venceu (11/11); `rpDistDesc` idem (margem de vitória × distância atrás do vencedor). `"Solo"` não é nome de cão (31/31 T1).
16. **`otherDogId` pode faltar mesmo com nome** (dog 9 linhas, todas em Monmore; card 47 linhas: 26 em pistas irlandesas, 7 em Romford, 5 em Valley, 4 em Monmore, 5 em outras).
17. **`favFlag` é constante** (`"1"` em 763/763): não usar. Favorito = sufixo `F`/`J`/`C` de `oddsDesc`.
18. **`oddsFrctnNumer`/`Denom` ficam vazios em `Evs`** (2/2 linhas `"EvsF"`), embora haja SP.
19. **`countryCde` é constante** (`"GB"` em 763/763, inclusive em Thurles, que é `IRE` no bloco de reuniões).
20. **`videoid`/`clipId` não são ids** e têm valores diferentes nas duas fontes para a mesma corrida (`"1"` × `""` em 50/50 corridas NT casadas; `"-1"` só no card).
21. **`resultsAvailable` do card é sempre 1**, mesmo em trial; só o do dog distingue (0 em 78/78 trials).
22. **Grade de trial é `""` no dog** e `T`/`T2`/`T3`/`T4` no card. Filtros do tipo `grade.startsWith("T")` só funcionam depois de sintetizar.
23. **Segundos por corpo dependem do país da pista**: ≈0,08 em GB e ≈0,07 na Irlanda. Não converter corpos em tempo com uma constante única.
24. **`dogInfo.trapNum` e todo o `header` são da corrida de contexto** (`params.race_id`), não do cão: `trapNum` = trap do card em 11/11 e o `header` é idêntico entre os cães da mesma corrida (6/6 e 5/5) e diferente entre as duas corridas. Nenhum cão foi capturado em dois contextos, então "muda conforme a corrida de onde a ficha foi aberta" é **inferência**.
25. **Erros de grafia nas chaves** (usar exatamente assim): `monthOfBirh`, `shortTracName`, `perfomance` (header), `calcRTimeS` no dog × `calcRTimes` no card.
26. **Campos duplicados dentro da mesma linha** (seção 4.2): escolher um e ignorar o outro; não tratar como dados independentes.
27. **`raceTitle` e `closeUpCmnt` são texto livre** com `&`, `'`, parênteses e até URLs de patrocinador (`"Join The Time Club www.timenutrition.ie"` no card): inserir sempre como texto (`textContent`), nunca como HTML.
28. **Datas curtas têm ano de 2 dígitos e mês em inglês** (`"23Nov26"`): usar `raceTime` para ordenar. `dogInfo.dateOfBirth` tem dia com zero; `dayOfBirth` e `monthOfBirh` não.
29. **`dogId` muda de tipo conforme o lugar**: string em `dogInfo.dogId`, `card.dogId` e `header.trapTrackRecords[].dogId`; número em `otherDogId`.
30. **O card não é a forma completa**: 5 linhas por cão (às vezes 8). Calcular estatísticas de carreira só a partir do dog.
31. **Contagens "oficiais" excluem trials e NR**: `header.dogPerformance.total` = linhas NT, na pista, sem NR (11/11). Estatísticas próprias devem seguir a mesma regra para bater com o site.
32. **Linha `NR` ainda tem trap, grade, tempo do vencedor e, às vezes, vídeo**: filtrar por `status`, não pela presença desses campos.
33. **`raceTime` não tem fuso**: é a hora local da pista (**inferência**); tratar como texto, sem `new Date()` com conversão implícita.
34. **Ids não são monotônicos com a data** entre reuniões (40 inversões em 756): ordenar por `raceTime`, não por `rInstId`.

---

## Apêndice A — `header` do bloco dog (resumo; fora do escopo principal)

Idêntico para todos os cães da mesma corrida de contexto (11 chaves; 6/6 cães de 2237169 e 5/5 de 2237170 com conteúdo igual). Descreve a corrida, não o cão.

| Caminho | Tipo | Exemplo | Significado verificado |
|---|---|---|---|
| `header.dogPerformance[]` | array de objetos, 1 por trap ocupada | `{"wins":"3","total":"18","num":"1","perfomance":16.67,"normalized":11,"vacant":"","hasRun":"18"}` | Vitórias e corridas do cão daquela trap **nesta pista**: `total` = nº de linhas NT, `trackId` da pista, sem NR; `wins` = nº de 1º lugares. Reproduzido por `forms[]` em 11/11 |
| `header.trapRecord[]` | idem | `{"wins":"3","total":"13","num":"1",…}` | Mesmo recorte, só as corridas em que o cão largou da trap atual. 11/11 |
| `header.recordAtThisGrade[]` | idem | `{"wins":"1","total":"8","num":"1",…}` | Mesmo recorte, só no grade da corrida (`header.raceGrade`). 11/11 |
| `header.recentTrapStats[]` | array de 6 | `{"wins":"16","total":"72","num":"1","perfomance":22.22,…}` | Vitórias por trap em 72 corridas (`total` = 72 nas 6 traps e as vitórias somam 72); "últimas corridas da pista" é **inferência** pelo nome. Não depende do cão |
| `header.trapTrackRecords[]` | array | `{"wins":"3","total":"13","num":"1","normalized":24,"dogId":"599494"}` | `trapRecord` com o `dogId` (string) de cada trap |
| `header.naMessages` | objeto de 5 strings | `{"all_time":"No previous form at Monmore", …, "annual_trap":"", "recent_trap":""}` | Mensagens para quando não há forma |
| `header.trackName` | string | `"Monmore"` | Pista da corrida de contexto |
| `header.raceTime` | string `HH.MM` (**ponto**, não dois-pontos) | `"11.01"`, `"11.18"` | Hora da corrida de contexto |
| `header.raceGrade` | string | `"A10"` | Grade da corrida de contexto |
| `header.reservedTraps`, `header.vacantTraps` | array | `[]` | Vazios nos 11 arquivos |

Detalhes dos itens: `wins`, `total`, `num`, `hasRun`, `vacant` são strings; `perfomance` (grafia da fonte) é número, ora inteiro ora decimal (= wins/total × 100); `normalized` é inteiro (= total / maior total × 100, arredondado).

## Apêndice B — Domínios

### B.1 Pistas vistas nas linhas de forma (dog + card)

| trackId | Abreviatura | Nome longo (card) | País no bloco de reuniões | Linhas dog | Linhas card |
|---|---|---|---|---|---|
| 4 | Monmr | MONMORE | GB | 749 | 312 |
| 5 | Hove | HOVE | GB | 0 | 23 |
| 7 | Oxfrd | — | não disponível na amostra | 9 | 0 |
| 11 | Romfd | ROMFORD | GB | 1 | 7 |
| 21 | ShelPk | SHELBOURNE PARK | IRE | 0 | 18 |
| 33 | Notts | — (NOTTINGHAM no bloco de reuniões) | GB | 1 | 0 |
| 34 | Sheff | — (SHEFFIELD no bloco de reuniões) | GB | 2 | 0 |
| 40 | Limrk | LIMERICK | IRE | 0 | 16 |
| 41 | Clnml | CLONMEL | IRE | 0 | 1 |
| 42 | Cork | CORK | IRE | 0 | 6 |
| 49 | Galway | GALWAY | IRE | 0 | 7 |
| 50 | Kilky | KILKENNY | IRE | 0 | 3 |
| 55 | Nwbrdg | NEWBRIDGE | IRE | 0 | 2 |
| 56 | Thurl | THURLES | IRE | 1 | 1 |
| 61 | Sland | SUNDERLAND | GB | 0 | 4 |
| 66 | Donc | DONCASTER | GB | 0 | 1 |
| 70 | CPark | CENTRAL PARK | GB | 0 | 42 |
| 73 | Vlley | VALLEY | não disponível na amostra | 0 | 5 |
| 99 | DunPk | DUNSTALL PARK | GB | 0 | 30 |

### B.2 Grade → `raceGradeId` (união das fontes, sem conflito)

OR=1, A1=6, A2=7, A3=8, A4=9, A5=10, A6=11, A7=12, A8=13, A9=14, A10=15, D1=42, D2=43, D3=44, D4=45, S2=115, S3=116, S4=117, IV=151, ON2=428, OR1=431, OR2=432, OR3=433. Trials: sem id (`""`).
Significado das letras (**inferência**, com apoio parcial dos dados de Monmore): A = distância padrão (480 m, 511/511), D = sprint (264 m, 116/116), S = stayers (630 m, 48/48), OR = open race, ON = open novice (só em pistas irlandesas na amostra), IV = intertrack/convite, T = trial.

### B.3 Abreviaturas mais frequentes em `closeUpCmnt` (dog, 144 tokens distintos)

Mid×313, SAw×231, W×177, MsdBrk×117, RnOn×90, Crd1×82, EP×71, EvCh×69, Rls×59, QAw×42, Rls-Mid×37, Mid-Rls×36, Crd3×35, Crd2×22, Crd1/4×22, FnWll×19, ALd×14, ClrRn×13, Ld1×12, Mid-W×12, LdNrLn×12, Ld4×11, VSAw×11.
Significados (**inferência**): Mid/Rls/W = correu pelo meio/pela cerca interna/por fora; SAw/VSAw/QAw = saída lenta/muito lenta/rápida; MsdBrk = perdeu a largada; EP = velocidade inicial; Crd/Bmp/Blk = apertado/tocado/bloqueado, seguido do número da curva; Ld/ALd/LdNrLn = liderou/sempre liderou/liderou perto da linha; RnOn/FnWll = terminou forte; EvCh = teve todas as chances; ClrRn = corrida limpa; Fell/KO = caiu/derrubado; (HT) = cronometragem manual.
Motivos de NR vistos: `Lame`, `In Season`, `Non Arrival`, `WtVartn` (dog); `NnArrvl`, `Lame`, `ByStwds` (card).

### B.4 Distância batida (`rpDistDesc`)

Valores no dog: inteiros `1`–`18`; mistos `N 1/4`, `N 1/2`, `N 3/4`; frações `1/2`, `3/4`; abreviaturas `shd` (19), `hd` (12), `nk` (12), `dist` (7). Equivalência em tempo observada nos perdedores do bloco dog (`calcRTimeS` − `winnersTimeS` − going/100): shd = 0,01 s (10/10), hd = 0,02 s (7/7), nk = 0,03 s (5/5), `1/2` = 0,04–0,05 s (12), `3/4` = 0,05–0,07 s (8), `1` = 0,06–0,09 s (19; moda 0,08). As abreviaturas aparecem tanto em vencedores (margem de vitória: shd 9, hd 5, nk 7) quanto em 2º e 3º.

## Apêndice C — Arquivos auxiliares (neste diretório)

| Arquivo | Conteúdo |
|---|---|
| `load.py` → `cache.json` | carrega os 11 arquivos dog e os 17 cards de forma num cache local |
| `profile.py` → `prof_dogforms.txt`, `prof_cardforms.txt`, `prof_doginfo.txt`, `prof_carddogs.txt` | perfil por campo (tipos, vazios, distintos, faixas, formatos) |
| `internal.py` | redundâncias internas do dog (4.2) |
| `keys.py`, `keys2.py` | chaves candidatas, ids compartilhados (9.1, 7.1) |
| `compare.py` → `pairs.json` | casamento dog × card e igualdade campo a campo (6) |
| `outcome.py`, `outcome2.py`, `outcome3.py` | linhas sem posição, NR, sem tempo, empates (7.8) |
| `odds.py` | SP, sufixos e `favFlag` (7.2, 7.3) |
| `times.py`, `lengths.py`, `bydev.py`, `bydev2.py`, `bydiff.py` | curvas, seccionais, relações de tempo, segundos por corpo, divergência de `by` (7.11, 6.3) |
| `coverage.py`, `header_check.py` | cobertura por cão e conferência com o `header` (7.10, Apêndice A) |
| `doginfo_cmp.py`, `tracks.py`, `idspace.py`, `grades.py`, `reserves.py`, `remarks.py`, `more.py`, `misc.py`, `cardn.py`, `other.py`, `final_nums.py`, `verif.py` | verificações pontuais citadas no texto (`tracks.py` e `idspace.py` leem também as outras rotas, só para país da pista e faixa de ids) |
| `inv.py`, `overview.py`, `show1.py`, `show_card.py` | inventário das 59 capturas e inspeção inicial |
| `patch_esquema.py`, `patch2.py` | correções pontuais aplicadas a este documento |
| `normalizar_run.js` | normalizador de referência (navegador ou node): `deDog`, `deCard`, `fundir`, `acumular` |
| `teste_normalizador.js` | teste do normalizador sobre `cache.json` |

Reproduzir: `python3 -I load.py <CAP> cache.json`, depois `python3 -I <script>.py cache.json` e `node teste_normalizador.js cache.json`.
