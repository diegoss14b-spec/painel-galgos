/* Tela "Ajuda": como ler o painel, como o modelo calcula, limites e glossários. */
(function (G) {
  'use strict';
  var h = G.h, c = G.c;

  var COLUNAS = [
    ['Data / Pista / Dist', 'Quando, onde e em que distância (metros) foi a corrida.'],
    ['Trap / Box', 'Caixa de largada: no Reino Unido e Irlanda vão de 1 a 6 (1 vermelha, 2 azul, 3 branca, 4 preta, 5 laranja, 6 listrada); na Austrália vão de 1 a 8 (1 vermelha, 2 xadrez, 3 branca, 4 azul, 5 amarela, 6 verde, 7 preta, 8 rosa, mais reservas 9 e 10).'],
    ['Secc. (Split)', 'Tempo seccional: da abertura dos traps até cruzar a linha de chegada pela primeira vez. Mostra quem larga rápido.'],
    ['Curvas (Bends)', 'Posição do galgo em cada curva. "2111" = 2º na primeira curva e líder nas outras três.'],
    ['Pos (Fin)', 'Colocação final.'],
    ['Dif (By)', 'Corpos de diferença para o vencedor; se o galgo venceu, a diferença para o segundo. nk = pescoço, hd = cabeça, sh = focinho.'],
    ['Venc./2º', 'Nome do vencedor da corrida (ou do segundo colocado, se este galgo venceu).'],
    ['Observações (Remarks)', 'Resumo abreviado de como o galgo correu. Passe o mouse para ver a tradução; a lista completa está mais abaixo.'],
    ['T.venc (WnTm)', 'Tempo do vencedor da corrida.'],
    ['Going', 'Estado da pista naquele dia, em centésimos de segundo: negativo = pista lenta, positivo = pista rápida, N = normal.'],
    ['Peso', 'Peso do galgo na corrida, em kg. Variações de 1 kg ou mais merecem atenção.'],
    ['SP', 'Starting price: a odd de fechamento na pista, em fração inglesa (5/2 = 3.50 decimal). F = favorito, J = favorito dividido.'],
    ['Cat. (Grade)', 'Categoria da corrida. T = trial, um treino cronometrado.'],
    ['T.calc (CalTm)', 'Tempo calculado do galgo: tempo do vencedor + corpos de diferença, ajustado pelo estado da pista. É a medida que permite comparar corridas de dias diferentes. Menor é melhor.']
  ];

  function tabela2(cabA, cabB, linhas) {
    return h('div', { class: 'rolagem-x' }, h('table', { class: 'tabela' },
      h('thead', null, h('tr', null, h('th', null, cabA), h('th', null, cabB))),
      h('tbody', null, linhas.map(function (l) { return h('tr', null, h('td', { class: 'forte' }, l[0]), h('td', { class: 'quebra' }, l[1])); }))));
  }

  function secaoModelo() {
    var sobre = G.motor && G.motor.sobre;
    if (!sobre) return null;
    return c.secao('Como o modelo calcula', sobre.versao ? 'versão ' + sobre.versao : null,
      h('div', { class: 'pilha', style: { 'max-width': '78ch' } }, (sobre.resumo || []).map(function (p) { return h('p', null, p); })),
      sobre.parametros && sobre.parametros.length ? h('details', { class: 'mais' }, h('summary', null, 'Ver os números usados pelo modelo'),
        h('div', { style: { 'margin-top': '10px' } }, c.tabela({ id: 'tab-parametros', compacta: true, colunas: [
          { chave: 'n', rotulo: 'Parâmetro', celula: function (p) { return h('span', { class: 'forte' }, p.nome); } },
          { chave: 'v', rotulo: 'Valor', classe: 'num', celula: function (p) { return String(p.valor); } },
          { chave: 'e', rotulo: 'O que é', classe: 'quebra', celula: function (p) { return p.explicacao || ''; } }
        ], linhas: sobre.parametros }))) : null,
      sobre.limites && sobre.limites.length ? c.aviso('alerta', h('strong', null, 'Limites que você precisa conhecer'), h('ul', { class: 'motivos', style: { 'margin-top': '6px' } }, sobre.limites.map(function (l) { return h('li', null, l); }))) : null);
  }

  function secaoRemarks() {
    var gl = (G.motor && G.motor.remarks && G.motor.remarks.glossario) || [];
    if (!gl.length) return null;
    var st = G.ui('ajuda', { busca: '' });
    var q = st.busca.trim().toLowerCase();
    var ROT = { largada: 'largada', posicao: 'posição na pista', lideranca: 'liderança', problema: 'problema de trânsito', final: 'final de prova', outro: 'outro' };
    var linhas = gl.filter(function (t) { return !q || String(t.token).toLowerCase().indexOf(q) >= 0 || String(t.pt).toLowerCase().indexOf(q) >= 0; });
    return c.secao('Observações de corrida (remarks)', gl.length + ' abreviações',
      h('div', { class: 'barra-filtros' }, c.campo('Buscar abreviação ou significado', c.busca('busca-remarks', st.busca, 'ex.: Crd, largou', function (v) { st.busca = v; G.atualizar(); }))),
      c.tabela({ id: 'tab-remarks', compacta: true, limite: 40, vazio: 'Nenhuma abreviação com esse texto.', colunas: [
        { chave: 't', rotulo: 'Abreviação', valor: function (t) { return String(t.token); }, celula: function (t) { return h('span', { class: 'obs forte' }, t.token); } },
        { chave: 'c', rotulo: 'Tipo', valor: function (t) { return ROT[t.categoria] || t.categoria || ''; } },
        { chave: 'p', rotulo: 'Significado', classe: 'quebra', celula: function (t) { return t.pt; } },
        { chave: 'e', rotulo: 'Leitura', celula: function (t) { return t.efeito === 'negativo' ? c.chip('contra', 'serio') : t.efeito === 'positivo' ? c.chip('a favor', 'bom') : h('span', { class: 'fraco' }, 'neutro'); } }
      ], linhas: linhas }));
  }

  function secaoGrades() {
    var lista = (G.motor && G.motor.grades && G.motor.grades.lista) || [];
    if (!lista.length) return null;
    return c.secao('Categorias (grades)', 'quanto menor o número, mais forte a categoria',
      tabela2('Código', 'O que significa', lista.map(function (g) { return [g.codigo, g.explicacao]; })));
  }

  function render() {
    var corpo = [
      c.secao('Como ler o painel', null, h('div', { class: 'pilha', style: { 'max-width': '78ch' } },
        h('p', null, h('strong', null, 'Ranking. '), 'Para cada corrida com o histórico dos galgos capturado (priorizando a página individual de cada participante com todas as corridas da carreira, e usando a aba Form apenas como complemento), o painel estima o tempo esperado naquela pista e distância e a chance de vencer e de ficar no Top 3.'),
        h('p', null, h('strong', null, 'Confrontos A × B. '), 'A matriz mostra, para cada par de galgos, a chance de o galgo da linha chegar à frente do galgo da coluna. Azul = a favor, vermelho = contra, cinza = perto de 50%. Clique numa célula para ver o porquê, fator por fator.'),
        h('p', null, h('strong', null, 'Odd justa. '), 'É 1 dividido pela chance. Se o modelo dá 62,5% para um galgo no confronto, a odd justa é 1.60: uma odd oferecida acima disso tem valor segundo o modelo; abaixo, não. Digite a odd da casa no confronto para ver a conta.'),
        h('p', null, h('strong', null, 'Confiança. '), 'Cada corrida recebe um selo de confiança (alta, média ou baixa) conforme a quantidade e a qualidade dos dados: galgos com poucas corridas na pista, muito tempo parados ou vindos só de trials deixam a leitura mais fraca.'),
        h('p', null, h('strong', null, 'Retirar um galgo. '), 'Se um galgo não vai correr, use "retirar" no ranking: as chances dos outros são recalculadas na hora.'))),
      secaoModelo(),
      c.secao('Colunas da tabela de forma', 'as mesmas do site, na mesma ordem', tabela2('Coluna', 'O que é', COLUNAS)),
      secaoRemarks(),
      secaoGrades(),
      c.secao('Jogo responsável', null, h('div', { class: 'pilha', style: { 'max-width': '78ch' } },
        h('p', null, 'O painel organiza informação e faz contas; ele não prevê o futuro. Mesmo um confronto de 70% perde 3 vezes em cada 10. Defina antes quanto pode perder, não aumente a aposta para recuperar prejuízo e pare quando deixar de ser diversão.'),
        h('p', { class: 'mudo' }, 'Os dados das corridas são do Racing Post e ficam só neste computador, para uso pessoal.')))
    ];
    return { titulo: 'Ajuda', corpo: corpo };
  }

  G.registrar('ajuda', { titulo: 'Ajuda', render: render });
})(window.G);
