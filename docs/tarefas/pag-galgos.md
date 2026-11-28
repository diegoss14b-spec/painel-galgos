# Tarefa: tela "Galgos" (lista) — `fonte/ui/pag-galgos.js`

Arquivo seu: só `fonte/ui/pag-galgos.js` (registra a tela `galgos`).
Para quem é: um apostador que quer achar um galgo pelo nome e ver de relance idade, forma e quando corre.

- Endereço `#/galgos`. Estado em `G.ui('galgos', { busca: '', sexo: '', faixa: '', soCompletos: false, soComCorrida: false })`.
- Vazio (nenhum cão no banco): `c.vazio` explicando que os galgos aparecem quando se abre a aba Form de uma corrida ou a ficha de um galgo no site (link para `#/dados`).
- Topo: `c.tiles` com: galgos no painel; com ficha completa (histórico de vida capturado); com corrida marcada (hoje ou depois); corridas no histórico (soma).
- Filtros numa linha: busca por nome (`c.busca`, id `busca-galgo`, filtra enquanto digita, sem acento/maiúscula), sexo (Todos/Machos/Fêmeas), idade (Todas/Filhote/Jovem/Auge/Veterano, via `G.motor.faixaEtaria`), marcáveis "Só com ficha completa" e "Só com corrida marcada".
- Tabela (`c.tabela`, id `tab-galgos`, `limite: 60`, ordenável, ordem inicial: próxima corrida mais cedo primeiro e depois nome): Galgo (nome com link para `#/galgo/<id>`; chip pequeno "ficha completa" quando `completo`) · Idade (`c.idade`, calculada hoje) · Sexo · Treinador · Corridas (oficiais no histórico) · Vitórias (n e %) · Última corrida (data · pista) · Melhor tempo (melhor calc na pista+distância mais frequente dele, escrito "29.45 · Monmr 480m") · Últimos tempos (`G.g.centelha` dos até 6 calc mais recentes nessa mesma pista+distância, `inverter: true`) · Próxima corrida (link "Monmore 08:01 · T3" para a corrida, com a hora local via `G.fmt.hora`; "–" se não houver).
- Os agregados por cão (contagens, melhor tempo, próxima corrida) são calculados uma vez por versão dos dados: cache de módulo com chave `G.estado.versaoDados` (o banco pode ter milhares de cães). NÃO chame `G.motor.perfil` para cada cão da lista (é pesado): calcule só o necessário varrendo `G.banco.runsDe(id)`; para "próxima corrida" construa um índice dogId → corrida varrendo `G.banco.dados.corridas` uma vez.
- Exporte as funções puras de preparação em `G.telas = G.telas || {}; G.telas.galgos = { linhas: fn }` para teste.
