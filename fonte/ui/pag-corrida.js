/* Tela de uma corrida: ranking, confrontos A × B, tempo esperado, ritmo, forma de cada galgo e resultado. */
(function (G) {
  'use strict';
  var h = G.h, c = G.c, f = G.fmt;

  function linkSite(corrida, aba, rotulo, primario) { return G.ponte.linkCorrida(corrida, aba, rotulo, 'btn' + (primario ? ' btn--primario' : '')); }

  /** Corridas da mesma reunião (mesma pista e data; uma pausa de mais de 2 h separa duas reuniões no mesmo dia). */
  function reuniao(corrida) {
    var lista = G.banco.corridasDoDia(corrida.data).filter(function (x) { return String(x.pistaId) === String(corrida.pistaId); });
    var sessoes = [[]];
    lista.forEach(function (x, i) {
      var ant = i ? lista[i - 1] : null;
      if (ant && x.inicio && ant.inicio && x.inicio - ant.inicio > 2 * 3600000) sessoes.push([]);
      sessoes[sessoes.length - 1].push(x);
    });
    for (var i = 0; i < sessoes.length; i++) { if (sessoes[i].some(function (x) { return x.id === corrida.id; })) return sessoes[i]; }
    return [corrida];
  }
  function linkResultadoSite(corrida, rotulo, primario) {
    var primeira = reuniao(corrida)[0] || corrida;
    var url = G.ponte.ORIGEM_SITE + '/#result-meeting-result/race_id=' + encodeURIComponent(String(corrida.id || '')) + '&track_id=' + encodeURIComponent(String(corrida.pistaId || '')) + '&r_date=' + encodeURIComponent(String(corrida.data || '')) + '&r_time=' + encodeURIComponent(String(primeira.hora || corrida.hora || ''));
    return h('a', { class: 'btn' + (primario ? ' btn--primario' : ''), href: url, target: 'galgos_site', title: 'Abre o resultado desta corrida na aba do site. Com a captura ligada, ele entra no painel na hora.' }, rotulo);
  }

  function vizinhas(corrida) {
    var lista = reuniao(corrida);
    var i = lista.map(function (x) { return x.id; }).indexOf(corrida.id);
    return { anterior: i > 0 ? lista[i - 1] : null, proxima: i >= 0 && i < lista.length - 1 ? lista[i + 1] : null, indice: i, total: lista.length };
  }

  function fatos(corrida, analise) {
    var dist = null;
    try { dist = G.motor.distancia(corrida.distancia, corrida.pais); } catch (e) { dist = null; }
    var fontes = corrida.fontes || {};
    return h('div', { class: 'linha' },
      c.largada(corrida.inicio),
      h('span', { class: 'num forte' }, f.hora(corrida.inicio)), h('span', { class: 'fraco' }, '(' + (corrida.hora || '–') + ' no Reino Unido)'),
      c.grade(corrida.grade, corrida.pais),
      corrida.distancia ? h('span', null, corrida.distancia + ' m', dist && dist.rotulo ? h('span', { class: 'fraco' }, ' · ' + dist.rotulo) : null) : null,
      corrida.tipo === 'H' ? c.chip('barreiras', 'info') : null,
      corrida.handicap ? c.chip('handicap', 'info', 'Largadas escalonadas: os tempos não são diretamente comparáveis') : null,
      corrida.premio ? h('span', { class: 'mudo' }, 'prêmio ' + (corrida.pais === 'IRE' ? '€' : '£') + corrida.premio) : null,
      corrida.postPick && corrida.postPick.length ? h('span', { class: 'linha', style: { gap: '4px' } }, h('span', { class: 'mudo' }, 'Post Pick'), c.ordemTraps(corrida.postPick, 'Seleção do Racing Post para 1º, 2º e 3º')) : null,
      h('span', { class: 'chips', style: { 'margin-left': 'auto' } },
        c.chip('Card', fontes.card ? 'bom' : 'contorno', fontes.card ? 'Aba Card capturada' : 'Aba Card ainda não capturada'),
        c.chip('Form', fontes.form ? 'bom' : 'contorno', fontes.form ? 'Aba Form capturada' : 'Aba Form ainda não capturada: é ela que permite analisar'),
        c.chip('Stats', fontes.stats ? 'bom' : 'contorno', fontes.stats ? 'Aba Stats capturada' : 'Aba Stats ainda não capturada (opcional)')));
  }

  // ---------- ranking ----------
  function tabelaRanking(corrida, analise, st) {
    var porRank = analise.caes.slice().sort(function (a, b) { return (a.fora ? 99 : a.rank || 98) - (b.fora ? 99 : b.rank || 98) || a.trap - b.trap; });
    var maxP = Math.max.apply(null, analise.caes.map(function (x) { return x.fora ? 0 : x.pVencer || 0; }).concat([0.01]));
    return c.tabela({
      id: 'tab-ranking',
      classeLinha: function (d) { return d.fora ? 'apagada' : ''; },
      colunas: [
        { chave: 'rank', rotulo: '#', classe: 'num', celula: function (d) { return d.fora ? '–' : d.rank + 'º'; } },
        { chave: 'cao', rotulo: 'Galgo', celula: function (d) {
          return h('div', { class: 'pilha', style: { gap: '1px' } }, c.cao(d.trap, d.nome || 'Trap vago', d.dogId, { tam: 'g' }),
            h('span', { class: 'fraco pequeno', style: { 'padding-left': '37px' } }, [d.sexo === 'B' ? 'fêmea' : d.sexo === 'D' ? 'macho' : null, d.peso ? f.peso(d.peso) : null].filter(Boolean).join(' · ') || (d.motivoFora || '')));
        } },
        { chave: 'idade', rotulo: 'Idade', dica: 'Idade no dia da corrida. Filhote: menos de 2 anos; jovem: 2 a 2 anos e meio; auge: 2 anos e meio a 4; veterano: 4 anos ou mais.', celula: function (d) {
          if (!d.idadeMeses) return h('span', { class: 'fraco' }, '–');
          var ROT = { filhote: 'filhote', jovem: 'jovem', auge: 'auge', veterano: 'veterano' };
          return h('div', { class: 'pilha', style: { gap: '0' } }, h('span', { class: 'num forte' }, f.idade(d.idadeMeses)), h('span', { class: 'fraco pequeno' }, ROT[d.faixaEtaria] || ''));
        } },
        { chave: 'mu', rotulo: 'Tempo esperado', classe: 'num', dica: 'Tempo que o modelo espera deste galgo nesta pista e distância. Menor é melhor. O ± é a incerteza.', celula: function (d) {
          if (d.fora || d.mu === null || d.mu === undefined) return '–';
          return h('span', null, h('span', { class: 'forte' }, f.tempo(d.mu)), h('span', { class: 'fraco' }, ' ±' + f.tempo(d.sigma)));
        } },
        { chave: 'pv', rotulo: 'Vencer', dica: 'Chance de vencer a corrida segundo o modelo', celula: function (d) { return d.fora ? '–' : c.medidor((d.pVencer || 0) / Math.max(maxP, 0.4), f.pct(d.pVencer)); } },
        { chave: 'odd', rotulo: 'Odd justa', classe: 'num', dica: 'Odd que corresponde à chance de vencer (1 ÷ chance). Uma odd oferecida acima disso tem valor segundo o modelo.', celula: function (d) { return d.fora ? '–' : h('span', { class: 'forte' }, f.odd(d.oddJusta)); } },
        { chave: 't3', rotulo: 'Top 3', classe: 'num', dica: 'Chance de terminar entre os três primeiros (e a odd justa correspondente)', celula: function (d) { return d.fora ? '–' : h('span', null, h('span', { class: 'forte' }, f.pct(d.pTop3)), h('span', { class: 'fraco' }, ' · ' + f.odd(d.oddTop3))); } },
        { chave: 'forma', rotulo: 'Últimos tempos', dica: 'Tempos calculados recentes nesta pista e distância (subindo = melhorando)', celula: function (d) {
          var runs = d.dogId ? G.banco.runsDe(d.dogId).filter(function (r) { return r.calc && r.inicio < corrida.inicio && String(r.pistaId) === String(corrida.pistaId) && Math.abs((r.dist || 0) - corrida.distancia) <= 5; }).slice(0, 6).reverse() : [];
          return g_centelha(runs);
        } },
        { chave: 'tags', rotulo: 'Leitura', classe: 'quebra', celula: function (d) {
          if (d.fora) return h('span', { class: 'mudo' }, d.motivoFora || 'fora');
          return c.chips((d.etiquetas || []).slice(0, 5).map(function (e) { return c.chip(e.texto, e.tipo, e.dica); }));
        } },
        { chave: 'acao', rotulo: '', celula: function (d) {
          if (!d.dogId || d.motivoFora === 'vago') return null;
          var retirado = st.fora.indexOf(d.trap) >= 0;
          return c.botao(retirado ? 'recolocar' : 'retirar', function () {
            st.fora = retirado ? st.fora.filter(function (t) { return t !== d.trap; }) : st.fora.concat([d.trap]);
            G.atualizar();
          }, { tipo: 'fantasma', pequeno: true, id: 'retirar-' + d.trap, titulo: retirado ? 'Voltar a contar este galgo' : 'Não vai correr? Retire para recalcular as chances' });
        } }
      ],
      linhas: porRank
    });
  }
  function g_centelha(runs) {
    if (runs.length < 2) return h('span', { class: 'fraco' }, runs.length ? f.tempo(runs[0].calc) : '–');
    return h('span', { class: 'linha', style: { gap: '6px', 'flex-wrap': 'nowrap' } }, G.g.centelha(runs.map(function (r) { return r.calc; }), { inverter: true, titulo: runs.map(function (r) { return f.tempo(r.calc); }).join(' → ') }), h('span', { class: 'num fraco pequeno' }, f.tempo(runs[runs.length - 1].calc)));
  }

  // ---------- matriz e confronto ----------
  function matriz(analise, st) {
    var ativos = analise.caes.filter(function (d) { return !d.fora; });
    var tab = h('table', { class: 'matriz', id: 'matriz-avb' },
      h('thead', null, h('tr', null, h('th', { class: 'lin' }, 'vence →'), ativos.map(function (d) { return h('th', { scope: 'col' }, c.trap(d.trap, { tam: 'p' })); }))),
      h('tbody', null, ativos.map(function (a) {
        return h('tr', null, h('th', { scope: 'row', class: 'lin' }, c.cao(a.trap, a.nome, null, { semLink: true })),
          ativos.map(function (b) {
            if (a.trap === b.trap) return h('td', null, h('span', { class: 'cel cel--diag' }, '·'));
            var p = analise.matriz[a.trap] ? analise.matriz[a.trap][b.trap] : null;
            var sel = st.a === a.trap && st.b === b.trap;
            var botao = h('button', { type: 'button', class: 'cel ' + c.classeCel(p), id: 'cel-' + a.trap + '-' + b.trap, 'aria-pressed': String(sel),
              'aria-label': a.nome + ' vence ' + b.nome + ': ' + f.pct(p) + ', odd justa ' + f.odd(1 / p),
              onclick: function () { st.a = a.trap; st.b = b.trap; G.atualizar(); } }, f.pct(p), h('small', null, f.odd(p ? 1 / p : null)));
            return h('td', null, botao);
          }));
      })));
    return h('div', { class: 'pilha pilha--p' }, h('div', { class: 'rolagem-x' }, tab),
      h('div', { class: 'linha linha--entre' }, c.escalaDiv(), h('span', { class: 'fraco pequeno' }, 'Cada célula: chance de o galgo da linha chegar à frente do galgo da coluna, e a odd justa. Clique para ver o porquê.')));
  }

  /** Odd mínima que o usuário aceita num confronto (preferência guardada no navegador; padrão 1.60). */
  function oddMinima() {
    var v = Number(String(G.lerPref ? G.lerPref('galgos:oddMinima', '1.60') : '1.60').replace(',', '.'));
    return isFinite(v) && v > 1 ? v : 1.6;
  }

  function melhores(analise, st) {
    var lista = (analise.melhoresConfrontos || []).slice(0, 6);
    if (!lista.length) return null;
    var porTrap = {};
    analise.caes.forEach(function (d) { porTrap[d.trap] = d; });
    var minima = oddMinima();
    return h('div', { class: 'pilha pilha--p' },
      h('div', { class: 'linha linha--entre' }, h('div', { class: 'rotulo' }, 'Confrontos mais claros'),
        h('label', { class: 'linha pequeno mudo', style: { gap: '6px' }, title: 'Confrontos em que a odd justa do favorito fica abaixo deste valor são marcados: se a casa pagar isso ou mais, o modelo vê valor.' }, 'Minha odd mínima',
          h('input', { type: 'text', inputmode: 'decimal', id: 'odd-minima', value: minima.toFixed(2), style: { width: '64px', 'min-height': '26px', padding: '2px 6px' }, onchange: function (e) { if (G.gravarPref) G.gravarPref('galgos:oddMinima', String(e.target.value).replace(',', '.')); G.atualizar(); } }))),
      lista.map(function (m) {
        var a = porTrap[m.a], b = porTrap[m.b];
        if (!a || !b || a.fora || b.fora || !(m.p > 0)) return null;
        var justa = 1 / m.p;
        return h('button', { type: 'button', class: 'btn', id: 'melhor-' + m.a + '-' + m.b, style: { 'justify-content': 'flex-start', 'flex-wrap': 'wrap', 'max-width': '100%', gap: '6px 8px', 'white-space': 'normal', 'text-align': 'left', 'font-weight': '500' }, onclick: function () { st.a = m.a; st.b = m.b; G.atualizar(); } },
          c.trap(a.trap, { tam: 'p' }), h('span', { class: 'forte' }, a.nome), h('span', { class: 'fraco' }, 'vence'), c.trap(b.trap, { tam: 'p' }), h('span', null, b.nome),
          h('span', { class: 'num forte', style: { 'margin-left': 'auto' } }, f.pct(m.p)), h('span', { class: 'num fraco' }, 'justa ' + f.odd(justa)),
          justa <= minima ? c.chip('valor a ' + minima.toFixed(2) + ' ou mais', 'bom', 'A odd justa (' + f.odd(justa) + ') está abaixo da sua odd mínima: se a casa pagar ' + minima.toFixed(2) + ' ou mais neste galgo, o modelo vê valor.') : null);
      }));
  }

  function valorOdd(p, texto) {
    var o = Number(String(texto || '').replace(',', '.'));
    if (!texto || !isFinite(o) || o <= 1) return null;
    return { odd: o, ev: p * o - 1 };
  }

  function confronto(analise, st) {
    var ativos = analise.caes.filter(function (d) { return !d.fora; });
    if (ativos.length < 2) return null;
    var trapsOk = ativos.map(function (d) { return d.trap; });
    if (trapsOk.indexOf(st.a) < 0 || trapsOk.indexOf(st.b) < 0 || st.a === st.b) {
      // escolhe um par válido: o confronto mais claro entre os galgos que correm, ou os dois primeiros
      var m0 = (analise.melhoresConfrontos || []).filter(function (m) { return trapsOk.indexOf(m.a) >= 0 && trapsOk.indexOf(m.b) >= 0 && m.a !== m.b; })[0];
      st.a = m0 ? m0.a : trapsOk[0];
      st.b = m0 ? m0.b : trapsOk[1];
    }
    if (!analise.matriz[st.a] || typeof analise.matriz[st.a][st.b] !== 'number') return null;
    var x = G.motor.explicar(analise, st.a, st.b);
    var opcoes = ativos.map(function (d) { return { valor: d.trap, rotulo: d.trap + ' · ' + d.nome }; });
    var oa = valorOdd(x.pA, st.oddA), ob = valorOdd(x.pB, st.oddB);
    function blocoValor(v) {
      if (!v) return h('span', { class: 'fraco pequeno' }, 'digite a odd oferecida');
      var bom = v.ev > 0.02;
      return c.chip((v.ev >= 0 ? '+' : '−') + Math.abs(v.ev * 100).toFixed(0) + '% de valor esperado', bom ? 'bom' : v.ev < -0.02 ? 'critico' : 'alerta', 'Chance do modelo × odd oferecida − 1. Positivo: a odd paga mais do que o modelo acha justo.');
    }
    var margem = oa && ob ? (1 / oa.odd + 1 / ob.odd - 1) : null;
    return h('div', { class: 'painel pilha', id: 'confronto' },
      h('div', { class: 'linha' },
        c.campo('Galgo A', c.selecao('sel-a', opcoes, st.a, function (v) { st.a = Number(v); if (st.a === st.b) st.b = trapsOk.filter(function (t) { return t !== st.a; })[0]; G.atualizar(); })),
        h('span', { class: 'fraco forte', style: { 'align-self': 'flex-end', 'padding-bottom': '6px' } }, '×'),
        c.campo('Galgo B', c.selecao('sel-b', opcoes, st.b, function (v) { st.b = Number(v); if (st.a === st.b) st.a = trapsOk.filter(function (t) { return t !== st.b; })[0]; G.atualizar(); })),
        c.botao('inverter', function () { var t = st.a; st.a = st.b; st.b = t; var o = st.oddA; st.oddA = st.oddB; st.oddB = o; G.atualizar(); }, { tipo: 'fantasma', pequeno: true, id: 'inverter' })),
      h('div', { class: 'vs' },
        h('div', { class: 'vs__lado' }, c.cao(x.a.trap, x.a.nome, x.a.dogId, { tam: 'g' }), h('div', { class: 'vs__prob marcador-a' }, f.pct(x.pA)), h('div', { class: 'mudo num' }, 'odd justa ' + f.odd(x.oddJustaA))),
        h('div', { class: 'vs__meio' }, x.veredito === 'equilibrado' ? 'equilibrado' : '×'),
        h('div', { class: 'vs__lado vs__lado--b' }, c.cao(x.b.trap, x.b.nome, x.b.dogId, { tam: 'g' }), h('div', { class: 'vs__prob marcador-b' }, f.pct(x.pB)), h('div', { class: 'mudo num' }, 'odd justa ' + f.odd(x.oddJustaB)))),
      h('div', { class: 'barra-vs', role: 'img', 'aria-label': x.a.nome + ' ' + f.pct(x.pA) + ', ' + x.b.nome + ' ' + f.pct(x.pB) }, h('i', { class: 'a', style: { width: (x.pA * 100).toFixed(1) + '%' } }), h('i', { class: 'b', style: { width: (x.pB * 100).toFixed(1) + '%' } })),
      h('div', { class: 'grade-2' },
        h('div', { class: 'pilha pilha--p' }, h('div', { class: 'rotulo' }, 'Por que'),
          x.motivos && x.motivos.length ? h('ul', { class: 'motivos' }, x.motivos.map(function (m) { return h('li', null, m); })) : h('p', { class: 'mudo' }, 'Sem diferenças claras entre os dois.'),
          x.ressalvas && x.ressalvas.length ? [h('div', { class: 'rotulo', style: { 'margin-top': '6px' } }, 'Cuidado'), h('ul', { class: 'motivos' }, x.ressalvas.map(function (m) { return h('li', null, m); }))] : null),
        h('div', { class: 'pilha pilha--p' }, h('div', { class: 'rotulo' }, 'A odd oferecida vale a pena?'),
          h('div', { class: 'linha' }, c.campo('Odd de ' + x.a.nome, h('input', { type: 'text', inputmode: 'decimal', id: 'odd-a', value: st.oddA || '', placeholder: 'ex.: 1.65', style: { width: '110px' }, oninput: function (e) { st.oddA = e.target.value; G.atualizar(); } })), blocoValor(oa)),
          h('div', { class: 'linha' }, c.campo('Odd de ' + x.b.nome, h('input', { type: 'text', inputmode: 'decimal', id: 'odd-b', value: st.oddB || '', placeholder: 'ex.: 2.10', style: { width: '110px' }, oninput: function (e) { st.oddB = e.target.value; G.atualizar(); } })), blocoValor(ob)),
          margem !== null ? h('span', { class: 'fraco pequeno' }, 'Margem da casa neste confronto: ' + (margem * 100).toFixed(1) + '%.') : null,
          h('span', { class: 'fraco pequeno' }, 'O valor esperado compara a odd com a chance estimada pelo modelo. É uma estimativa, não uma garantia.'))),
      h('details', { class: 'mais', id: 'det-fatores', open: st.verFatores, ontoggle: function (e) { st.verFatores = e.target.open; } }, h('summary', null, 'Comparar fator por fator'),
        h('div', { class: 'pilha pilha--p', style: { 'margin-top': '10px' } }, (x.fatores || []).map(function (ft) {
          return h('div', { class: 'fator' },
            h('div', { class: 'fator__a' + (ft.melhor === 'A' ? ' vence' : '') }, ft.a === null || ft.a === undefined ? '–' : String(ft.a)),
            h('div', { class: 'fator__nome', title: ft.texto || null }, ft.nome),
            h('div', { class: ft.melhor === 'B' ? 'vence' : null }, ft.b === null || ft.b === undefined ? '–' : String(ft.b)));
        }))));
  }

  // ---------- tempo esperado e ritmo ----------
  function graficoTempos(analise) {
    var linhas = analise.caes.filter(function (d) { return !d.fora && d.mu; }).sort(function (a, b) { return a.mu - b.mu; }).map(function (d) {
      return { rotulo: c.cao(d.trap, d.nome, null, { semLink: true }), centro: d.mu, baixo: d.mu - d.sigma, alto: d.mu + d.sigma, apagado: !!d.dadosFracos,
        dica: (d.nComp || 0) + ' corridas comparáveis · ' + (d.fonteTempo || '') + (d.dadosFracos && d.motivoFraco ? ' · ' + d.motivoFraco : '') };
    });
    return G.g.intervalos({ titulo: 'Tempo esperado de cada galgo', sub: 'ponto = tempo esperado; traço = faixa provável (± 1 desvio). Mais à esquerda = mais rápido. Traços que se sobrepõem indicam confronto aberto.', linhas: linhas, tituloX: 'segundos' });
  }

  function tabelaRitmo(analise) {
    var porTrap = {};
    analise.caes.forEach(function (d) { porTrap[d.trap] = d; });
    var ordem = (analise.ritmo || []).map(function (t) { return porTrap[t]; }).filter(function (d) { return d && !d.fora; });
    var ESTILO = { rails: 'por dentro (cerca)', meio: 'pelo meio', aberto: 'por fora' };
    return c.tabela({
      id: 'tab-ritmo', compacta: true, vazio: 'Sem tempos seccionais capturados para estimar a largada.',
      colunas: [
        { chave: 'ord', rotulo: 'Costuma chegar', classe: 'num', dica: 'Ordem pela posição média na primeira curva nas corridas recentes. É um retrospecto, não uma previsão: a largada varia muito de corrida para corrida.', celula: function (d) { return (ordem.indexOf(d) + 1) + 'º'; } },
        { chave: 'cao', rotulo: 'Galgo', celula: function (d) { return c.cao(d.trap, d.nome, d.dogId); } },
        { chave: 'split', rotulo: 'Seccional típico', classe: 'num', dica: 'Tempo típico até cruzar a linha pela primeira vez', celula: function (d) { return d.splitMed ? f.tempo(d.splitMed) + (d.nSplit ? ' (' + d.nSplit + ')' : '') : '–'; } },
        { chave: 'c1', rotulo: 'Pos. média na 1ª curva', classe: 'num', dica: 'Posição média na primeira curva nas corridas recentes nesta pista e distância', celula: function (d) { return d.posCurva1 ? f.num(d.posCurva1, 1) : '–'; } },
        { chave: 'pl', rotulo: 'Liderou a 1ª curva', celula: function (d) { return !d.lider || !d.lider.de ? '–' : c.medidor(d.lider.n / d.lider.de, d.lider.n + ' de ' + d.lider.de, { neutro: true }); } },
        { chave: 'estilo', rotulo: 'Onde corre', celula: function (d) { return d.estilo ? ESTILO[d.estilo] || d.estilo : '–'; } },
        { chave: 'coer', rotulo: 'Trap combina?', celula: function (d) { return d.trapCoerente === true ? c.chip('combina', 'bom', 'O trap de hoje combina com o lado da pista em que ele costuma correr') : d.trapCoerente === false ? c.chip('contra o estilo', 'alerta', 'O trap de hoje é do lado oposto ao que ele costuma correr: risco maior de trânsito') : '–'; } }
      ],
      linhas: ordem
    });
  }

  // ---------- forma por galgo ----------
  function blocoForma(corrida, d) {
    var cao = d.dogId ? G.banco.cao(d.dogId) : null;
    var runs = d.dogId ? G.banco.runsDe(d.dogId).filter(function (r) { return !corrida.inicio || (r.inicio || 0) < corrida.inicio; }) : [];
    var linhaDados = [
      cao && cao.cor ? cao.cor : null,
      cao && cao.pai && cao.mae ? cao.pai + ' × ' + cao.mae : null,
      cao && cao.nascimento ? 'nasc. ' + f.data(cao.nascimento, true) : null,
      d.cio ? 'cio em ' + f.data(d.cio, true) : null
    ].filter(Boolean).join(' · ');
    var corredor = (corrida.corredores || []).filter(function (x) { return x.trap === d.trap; })[0] || {};
    return h('div', { class: 'painel pilha pilha--p', id: 'forma-' + d.trap },
      h('div', { class: 'linha linha--entre linha--topo' },
        h('div', { class: 'pilha', style: { gap: '2px' } },
          h('div', { class: 'linha' }, c.cao(d.trap, d.nome || 'Trap vago', d.dogId, { tam: 'g' }), d.idadeMeses ? c.idade(d.idadeMeses, d.faixaEtaria) : null, d.fora ? c.chip(d.motivoFora || 'fora', 'alerta') : null),
          linhaDados ? h('span', { class: 'fraco pequeno' }, linhaDados) : null),
        h('div', { class: 'pilha', style: { gap: '2px', 'text-align': 'right', 'align-items': 'flex-end' } },
          corredor.treinador ? h('span', { class: 'mudo pequeno' }, 'Treinador: ' + corredor.treinador) : null,
          corredor.brt ? h('span', { class: 'mudo pequeno num' }, 'Melhor tempo recente: ' + f.tempo(corredor.brt) + (corredor.brtGrade ? ' ' + corredor.brtGrade : '') + (corredor.brtData ? ' (' + f.data(corredor.brtData) + ')' : '')) : null)),
      corredor.comentario ? h('p', { class: 'mudo', style: { 'font-style': 'italic' } }, '“' + corredor.comentario + '” ', h('span', { class: 'fraco', style: { 'font-style': 'normal' } }, '— Racing Post' + (corredor.spPrev ? ' · SP previsto ' + corredor.spPrev : '') + (corredor.previsaoRP ? ' · tempo previsto ' + f.tempo(corredor.previsaoRP) : ''))) : null,
      !d.fora && d.ajustes && d.ajustes.length ? h('div', { class: 'chips' }, h('span', { class: 'fraco pequeno' }, 'Ajustes do modelo sobre o tempo base ' + f.tempo(d.base) + ':'), d.ajustes.map(function (a) { return c.chip(f.delta(a.seg) + ' s · ' + a.texto, a.seg > 0.004 ? 'alerta' : a.seg < -0.004 ? 'bom' : null); })) : null,
      c.tabelaForma({ id: 'tab-forma-' + d.trap, runs: runs, limite: 6, pistaId: corrida.pistaId, dist: corrida.distancia }));
  }

  // ---------- estatísticas do site ----------
  function tabelaStats(corrida, analise) {
    var st = corrida.stats;
    if (!st || !st.porCao) return null;
    function vc(x) { return x && x.c ? x.v + '/' + x.c + ' (' + Math.round(x.v / x.c * 100) + '%)' : x && x.c === 0 ? '0/0' : '–'; }
    return c.tabela({
      id: 'tab-stats', compacta: true,
      legenda: 'Vitórias/corridas segundo o site (aba Stats).',
      colunas: [
        { chave: 'cao', rotulo: 'Galgo', celula: function (d) { return c.cao(d.trap, d.nome, d.dogId); } },
        { chave: 'p', rotulo: 'Na pista', classe: 'num', celula: function (d) { return vc((st.porCao[d.trap] || {}).pista); } },
        { chave: 't', rotulo: 'Neste trap', classe: 'num', celula: function (d) { return vc((st.porCao[d.trap] || {}).trap); } },
        { chave: 'g', rotulo: 'Nesta categoria', classe: 'num', celula: function (d) { return vc((st.porCao[d.trap] || {}).grade); } },
        { chave: 'tr', rotulo: 'Trap na pista (recente)', classe: 'num', dica: 'Retrospecto recente de todos os galgos que largaram deste trap nesta pista', celula: function (d) { return vc((st.trapsRecentes || {})[d.trap]); } }
      ],
      linhas: analise.caes.filter(function (d) { return d.dogId; })
    });
  }

  // ---------- resultado ----------
  function blocoResultado(corrida, analise) {
    var r = G.banco.resultado(corrida.id);
    if (!r || !r.ordem || !r.ordem.length) return null;
    var prev = analise && analise.ok ? analise.ranking[0] : null;
    var venc = r.ordem.filter(function (o) { return o.pos === 1; })[0];
    var placar = null;
    try { placar = analise && analise.ok ? G.motor.placar([{ corrida: corrida, analise: analise, resultado: r }]) : null; } catch (e) { placar = null; }
    return c.secao('Resultado', [r.completo ? null : 'só os três primeiros', r.tempoVenc ? 'tempo do vencedor ' + f.tempo(r.tempoVenc) : null, r.going !== null && r.going !== undefined ? 'going ' + (r.going === 0 ? 'N' : (r.going > 0 ? '+' : '') + r.going) : null].filter(Boolean).join(' · ') || null,
      prev && venc ? c.aviso(prev === venc.trap ? 'bom' : 'alerta', prev === venc.trap ? 'O primeiro do ranking do modelo venceu. ' : 'O primeiro do ranking do modelo não venceu. ',
        placar && placar.pares.de ? 'Confrontos A × B certos nesta corrida: ' + placar.pares.acertos + ' de ' + placar.pares.de + '.' : null) : null,
      c.tabela({
        id: 'tab-resultado', compacta: true,
        colunas: [
          { chave: 'pos', rotulo: 'Pos', classe: 'num', celula: function (o) { return o.naoCorreu ? 'NR' : o.pos ? o.pos + 'º' : '–'; } },
          { chave: 'cao', rotulo: 'Galgo', celula: function (o) { return c.cao(o.trap, o.nome, o.dogId); } },
          { chave: 'dif', rotulo: 'Dif', classe: 'num', celula: function (o) { return o.corposTxt || '–'; } },
          { chave: 'calc', rotulo: 'T.calc', classe: 'num', celula: function (o) { return f.tempo(o.calc); } },
          { chave: 'sp', rotulo: 'SP', classe: 'num', celula: function (o) { return o.sp || '–'; } },
          { chave: 'obs', rotulo: 'Como correu', classe: 'quebra', celula: function (o) { return o.obsAbrev ? c.obs(o.obsAbrev) : (o.obs || '–'); } }
        ],
        linhas: r.ordem
      }),
      r.naoCorreram && r.naoCorreram.length ? h('p', { class: 'mudo pequeno' }, 'Não correram: ', r.naoCorreram.map(function (n) { return n.nome || ('trap ' + n.trap); }).join(', '), '.') : null,
      r.completo ? null : h('div', { class: 'linha' }, h('span', { class: 'mudo pequeno' }, 'Este resultado veio da página da reunião, que só traz os três primeiros. Para a ordem completa, tempos e observações:'), linkResultadoSite(corrida, 'Abrir o resultado no site')),
      (r.forecast || r.tricast) ? h('p', { class: 'mudo pequeno' }, r.forecast ? 'Forecast ' + r.forecast.traps.join('-') + ': £' + r.forecast.valor + '  ' : null, r.tricast ? 'Tricast ' + r.tricast.traps.join('-') + ': £' + r.tricast.valor : null) : null);
  }

  // ---------- render ----------
  function render(ctx) {
    var corrida = G.banco.corrida(ctx.args[0]);
    if (!corrida) {
      return { titulo: 'Corrida não encontrada', corpo: c.vazio('Esta corrida não está no painel', 'Ela pode ter sido apagada, ou o endereço está incompleto.', h('a', { class: 'btn btn--primario', href: G.url('corridas') }, 'Ver as corridas')) };
    }
    var st = G.ui('corrida:' + corrida.id, { fora: [], a: null, b: null, oddA: '', oddB: '', verFatores: false });
    if (ctx.consulta.a && ctx.consulta.b && !st.lidoDaUrl) { st.a = Number(ctx.consulta.a); st.b = Number(ctx.consulta.b); st.lidoDaUrl = true; }
    var analise = G.banco.analise(corrida.id, { fora: st.fora });
    var viz = vizinhas(corrida);
    var acoes = [
      viz.anterior ? h('a', { class: 'btn', href: G.url('corrida', viz.anterior.id), title: 'Corrida anterior desta reunião' }, '← ' + (viz.anterior.hora || '')) : null,
      viz.proxima ? h('a', { class: 'btn', href: G.url('corrida', viz.proxima.id), title: 'Próxima corrida desta reunião' }, (viz.proxima.hora || '') + ' →') : null,
      linkSite(corrida, 'form', 'Abrir no site'),
      corrida.inicio && corrida.inicio < Date.now() - 5 * 60000 && !(G.banco.resultado(corrida.id) || {}).completo ? linkResultadoSite(corrida, 'Resultado no site') : null
    ];
    var nomePista = corrida.pista || 'Pista';
    var titulo = nomePista + ' · ' + (corrida.numero ? 'Corrida ' + corrida.numero : corrida.titulo || 'Corrida') + ' · ' + f.hora(corrida.inicio);
    var migalha = [h('a', { href: G.url('corridas') + (corrida.data ? '?data=' + encodeURIComponent(corrida.data) : '') }, corrida.data ? 'Corridas de ' + f.data(corrida.data) : 'Corridas'), ' · ', nomePista];
    var corpo = [fatos(corrida, analise)];

    if (!analise || !analise.ok) {
      corpo.push(c.vazio('Falta a forma dos galgos desta corrida',
        'O painel já conhece a corrida, mas ainda não recebeu a aba Form, que traz as últimas corridas de cada galgo. Com a captura ligada, abra a aba Form desta corrida no site e a análise aparece aqui na hora.',
        linkSite(corrida, 'form', 'Abrir a aba Form no site', true), h('a', { class: 'btn', href: G.url('dados') }, 'Como ligar a captura')));
      if (corrida.corredores && corrida.corredores.length) {
        corpo.push(c.secao('Galgos inscritos', null, c.tabela({
          id: 'tab-inscritos', compacta: true,
          colunas: [
            { chave: 'cao', rotulo: 'Galgo', celula: function (x) { return c.cao(x.trap, x.nome || 'Trap vago', x.dogId); } },
            { chave: 'tr', rotulo: 'Treinador', celula: function (x) { return x.treinador || '–'; } },
            { chave: 'sp', rotulo: 'SP previsto', classe: 'num', celula: function (x) { return x.spPrev || '–'; } },
            { chave: 'prev', rotulo: 'Tempo previsto (RP)', classe: 'num', celula: function (x) { return f.tempo(x.previsaoRP); } },
            { chave: 'com', rotulo: 'Comentário do Racing Post', classe: 'quebra', celula: function (x) { return x.comentario || '–'; } }
          ],
          linhas: corrida.corredores
        })));
      }
      corpo.push(blocoResultado(corrida, null));
      return { titulo: titulo, migalha: migalha, acoes: acoes, corpo: corpo };
    }

    var conf = analise.confianca || {};
    var ROTULO_CONF = { alta: 'Confiança alta', media: 'Confiança média', baixa: 'Confiança baixa' };
    corpo.push(h('div', { class: 'linha' },
      c.chip(ROTULO_CONF[conf.nivel] || 'Confiança', conf.nivel === 'alta' ? 'bom' : conf.nivel === 'baixa' ? 'serio' : 'alerta', (conf.motivos || []).join(' · ')),
      (analise.avisos || []).map(function (a) { return h('span', { class: 'mudo pequeno' }, a); })));
    if (conf.nivel === 'baixa' && conf.motivos && conf.motivos.length) corpo.push(c.aviso('alerta', h('strong', null, 'Leia com cuidado: '), conf.motivos.join('; ') + '.'));

    corpo.push(c.secao('Ranking', 'do mais provável vencedor ao menos provável', tabelaRanking(corrida, analise, st)));
    corpo.push(c.secao('Confrontos A × B', 'quem chega na frente de quem',
      h('div', { class: 'grade-2' }, matriz(analise, st), melhores(analise, st)),
      confronto(analise, st)));
    corpo.push(h('div', { class: 'grade-2' },
      h('div', { class: 'painel' }, graficoTempos(analise)),
      h('div', { class: 'secao' }, h('div', { class: 'secao__cab' }, h('h2', null, 'Largada e primeira curva'), h('span', { class: 'mudo' }, 'retrospecto recente; quem lidera na primeira curva vence perto de metade das vezes')), tabelaRitmo(analise))));
    corpo.push(blocoResultado(corrida, analise));
    corpo.push(c.secao('Forma de cada galgo', 'linhas apagadas = outra pista ou distância (não entram no tempo esperado)', analise.caes.filter(function (d) { return d.dogId; }).map(function (d) { return blocoForma(corrida, d); })));
    var stats = tabelaStats(corrida, analise);
    if (stats) corpo.push(c.secao('Retrospecto no site', null, stats));
    corpo.push(h('p', { class: 'fraco pequeno' }, 'As chances vêm de um modelo estatístico sobre tempos passados. Corrida de galgo tem trânsito, tropeços e dias ruins: nenhuma chance aqui é garantia. Aposte só o que pode perder.'));
    return { titulo: titulo, migalha: migalha, acoes: acoes, corpo: corpo };
  }

  G.registrar('corrida', { titulo: 'Corrida', grupo: 'corridas', render: render });
})(window.G);
