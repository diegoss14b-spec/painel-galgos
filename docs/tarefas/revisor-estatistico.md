# Tarefa: revisão estatística do modelo (com correção)

Você é o revisor estatístico independente de `fonte/motor/modelo.js`. Não confie no relatório do autor. Pode alterar `modelo.js` e `fonte/testes/modelo.test.js` (e arquivos seus em `ferramentas/modelo/revisao_estatistica/`).

Ataque, com código seu:
1. **Vazamento de futuro**: prove que nenhuma run com `inicio >= corrida.inicio` influencia a análise (teste de mutação: altere/adicione runs futuras e compare a saída inteira).
2. **Simulação**: desligando a parcela de "não completa" (ou pondo-a em zero num teste), a matriz de pares tem de bater com a fórmula fechada Φ((muB − muA)/sqrt(sigA² + sigB²)) dentro do erro de Monte Carlo (calcule o erro esperado: ~sqrt(p(1−p)/N)); pVencer/pTop3 têm de bater com uma simulação independente escrita por você (outro gerador, 200.000 amostras). Confira soma 1, simetria, determinismo, e que a semente muda quando o conjunto de corredores muda.
3. **Estimador**: reimplemente à mão, numa planilha de código separada, o tempo esperado de 5 cães reais (um com trânsito, um com trial, um com pausa, um com poucos dados, um sem base) seguindo a seção 10 do CONTRATO.md e compare centésimo a centésimo com `_prever`. Divergência = erro (do código ou do contrato: diga qual).
4. **Bancada**: rode `ferramentas/avaliacao/avaliar.js` com o candidato do painel e com o base (inclusive `--dobras 4`). Confira os números do relatório do autor. Calibração: cobertura de ±1σ entre 62% e 76%; faixas de confiança dos pares sem excesso sistemático de confiança (se o modelo diz 75% e acerta 60% com n razoável, os sigmas estão baixos: corrija de forma global e simples, e documente). Lembre que a amostra é pequena: não "corrija" ruído.
5. **Sanidade de comportamento**: monotonicidade (cão mais rápido → chance maior); retirar um cão redistribui; sigma maior → probabilidades mais próximas de 50%; dois cães idênticos → 50% (±MC); 6 cães idênticos → ~16.7% cada.
6. **Casos-limite numéricos**: sigma 0 ou negativo impossível; mu não finito impossível; pVencer nunca 0 exato (odd justa finita); corrida com 2 corredores; com 1 corredor (pVencer = 1, matriz vazia).
7. **Números do texto**: os números citados em `G.motor.sobre` batem com o que a bancada mede no código final?
Corrija o que achar, acrescente os testes que pegaram erro e rode tudo de novo (`node fonte/testes/modelo.test.js`, `node fonte/testes/telas.test.js amostras/capturas`).
