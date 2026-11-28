# Relatório da bancada e desvios do contrato (`modelo.js`)

## 1. Ajustes documentados (`desvios_do_contrato`)

1. **Fator global de calibração de `sigma` (`ESCALA_SIGMA = 0.88`, seção 10.4):**
   - **Por quê:** os valores de `sigma base` da seção 10.4 (`0.22` sprint, `0.31` padrão) já refletiam o erro global do galgo típico do card; ao multiplicar também pelos fatores cumulativos de amostra curta (`1.05 / 1.20 / 1.45`), filhote (`1.10`), janela estendida (`1.15`), trial (`1.10`) e oscilação (`1.20`), a incerteza média subiu para `0.308 s` e a cobertura de `±1σ` ficou em **78.0%** (77.8% ficha completa, 78.6% só card; `z dp = 0.84`), acima da faixa exigida de 62%–76%.
   - **Mudança:** multiplicador global único `ESCALA_SIGMA = 0.88` aplicado sobre `sigmaBase` nas estimativas com corridas comparáveis, conforme previsto em `docs/tarefas/modelo.md` e na seção 10.4 do `CONTRATO.md`.
   - **Antes → Depois (bancada, 877 alvos):**
     - Cobertura `±1σ` geral: `78.0%` → **`70.7%`** (`z dp`: `0.84` → **`0.96`**)
     - Cobertura `±1σ` ficha completa: `77.8%` → **`70.5%`**
     - Cobertura `±1σ` só card: `78.6%` → **`71.4%`**
     - Log-verossimilhança T1 (todos): `-0.070` → **`-0.045`** (núcleo: `-0.040` → **`-0.021`**)

2. **Extensão além de 240 dias quando há menos de 2 comparáveis em 240 dias (seção 10.1):**
   - **Por quê:** 1 alvo do núcleo da bancada tinha 2 corridas comparáveis anteriores, sendo uma com mais de 240 dias; descartá-la deixava a cobertura do núcleo em 99.9% (`780/781` em T1, `117/118` em T2).
   - **Mudança:** se em 240 dias houver menos de 2 comparáveis, aceitam-se comparáveis mais antigas marcando `janelaEstendida = true` (`sigma × 1.15` e etiqueta `dados antigos`). Cobertura do núcleo: **100.0%** (`781/781` e `118/118`).

3. **Trials solo (`estado === 'solo'`) aceitos ao completar com trials (seções 10.1 e 10.2):**
   - No banco normalizado, trials acompanhados têm `estado === 'correu'` e trials solo (`T1`) têm `estado === 'solo'`. Aceitar `r.trial && r.estado === 'solo'` (com `calc > 0`) permite aplicar os ajustes de trial solo previstos na seção 10.2 (`+0.20 s` sprint solo, `+0.05 s` demais distâncias).

## 2. Resumo das métricas finais (`node ferramentas/avaliacao/avaliar.js ferramentas/modelo/candidato_painel.js --dobras 4 --comparar ferramentas/avaliacao/candidato_base.js`)

- **T1 (todos, 877/904 previstos):** MAE `0.200 s`, RMSE `0.256 s`, viés `+0.017 s`, `|z|<=1 = 70.7%`, `|z|<=2 = 96.6%`, `z dp = 0.96`.
- **T1 pareado no núcleo vs `base-mediana5` (781 alvos):** MAE `0.195 s` vs `0.207 s` (`-0.012 s`, IC90 `[-0.018; -0.009]`), RMSE `0.250 s` vs `0.267 s`, log-verossimilhança `-0.021` vs `-0.111` (`+0.090`).
- **T2 no núcleo (118 pares):** acerto `61.4%` (IC90 `[53.7; 69.6]`), Brier `0.2382`, acima de `base-mediana5` (`58.5%`), melhor das 5 (`53.4%`) e última (`55.9%`), e abaixo do mercado/menor SP (`67.8%`).
- **T2 todos os pares previstos (190 pares):** acerto `60.3%`, Brier `0.2395`, contra `65.8%` do mercado.
