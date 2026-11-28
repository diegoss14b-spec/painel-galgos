/* Gráficos do painel (G.g.*), desenhados em SVG/HTML sem bibliotecas.
   Regras seguidas: um único eixo por gráfico; linhas de 2px; marcadores com anel na cor da superfície;
   grade e eixos em fio fino e discreto; texto sempre na cor de texto (nunca na cor da série);
   legenda sempre que houver 2+ séries; dica ao passar o mouse; e uma visão em tabela para cada gráfico. */
(function (G) {
  'use strict';
  var h = G.h, s = G.s;
  var g = {};

  // ---------- utilidades ----------
  function passoBonito(bruto) {
    var p = Math.pow(10, Math.floor(Math.log10(bruto)));
    var f = bruto / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
  }
  /** Marcas "redondas" cobrindo [min, max] com cerca de n divisões. */
  function marcas(min, max, n) {
    if (!(max > min)) { max = min + 1; min = min - 1; }
    var passo = passoBonito((max - min) / Math.max(1, n));
    var ini = Math.floor(min / passo) * passo, fim = Math.ceil(max / passo) * passo;
    var lista = [];
    for (var v = ini; v <= fim + passo / 2; v += passo) lista.push(Math.round(v / passo) * passo);
    return { lista: lista, min: ini, max: fim, passo: passo };
  }
  function casasDe(passo) { return passo >= 1 ? 0 : passo >= 0.1 ? 1 : 2; }
  /** Chama fn(largura) quando o elemento entra na página e sempre que sua largura muda. */
  function aoMedir(el, fn) {
    var ultima = 0;
    function medir() { var w = Math.floor(el.clientWidth); if (w > 0 && w !== ultima) { ultima = w; fn(w); } }
    if (typeof ResizeObserver === 'function') { new ResizeObserver(medir).observe(el); }
    else { window.addEventListener('resize', medir); }
    (window.requestAnimationFrame || setTimeout)(medir);
  }
  /** Moldura comum: título, subtítulo, legenda e alternância gráfico/tabela. */
  function moldura(def, corpo, tabela) {
    var mostrandoTabela = false;
    var area = h('div', null, corpo);
    var botao = tabela ? h('button', { type: 'button', class: 'btn btn--fantasma btn--p', onclick: function () {
      mostrandoTabela = !mostrandoTabela;
      area.replaceChildren(mostrandoTabela ? tabela() : corpo);
      botao.textContent = mostrandoTabela ? 'Ver gráfico' : 'Ver tabela';
    } }, 'Ver tabela') : null;
    return h('figure', { class: 'grafico' },
      (def.titulo || botao) ? h('div', { class: 'grafico__cab' },
        h('div', null, def.titulo ? h('div', { class: 'grafico__titulo' }, def.titulo) : null, def.sub ? h('div', { class: 'grafico__sub' }, def.sub) : null), botao) : null,
      area,
      def.legenda && def.legenda.length ? h('div', { class: 'legenda' }, def.legenda.map(function (l) {
        return h('span', null, h('i', { class: l.forma || '', style: { background: l.cor } }), l.rotulo);
      })) : null);
  }
  function tabelaSimples(colunas, linhas) {
    return h('div', { class: 'rolagem-x' }, h('table', { class: 'tabela tabela--compacta' },
      h('thead', null, h('tr', null, colunas.map(function (c) { return h('th', { class: c.num ? 'num' : null }, c.rotulo); }))),
      h('tbody', null, linhas.map(function (l) { return h('tr', null, colunas.map(function (c, i) { return h('td', { class: c.num ? 'num' : null }, l[i]); })); }))));
  }

  // ---------- linha / tendência ----------
  /** Gráfico de linha.
      def: {
        titulo, sub, altura (padrão 220),
        series: [{ nome, cor ('var(--acento-marca)'), pontos: [{ x (número: ms ou índice), y, rotuloX ('21/11'), detalhe ('Monmore 480m A9 · T1 · 3º'), estado ('normal'|'trial'|'problema') }] }],
        formatoY: fn(v)->texto, tituloY, inverterY (true = valores menores no alto, usado para tempos: "mais rápido ↑"),
        referencias: [{ y, rotulo }], eixoX: 'tempo' | 'indice'
      } */
  g.linha = function (def) {
    var series = (def.series || []).filter(function (se) { return se.pontos && se.pontos.length; });
    var fy = def.formatoY || function (v) { return G.fmt.tempo(v); };
    var caixa = h('div', { style: { position: 'relative' } });
    if (!series.length) return moldura(def, h('p', { class: 'mudo' }, def.vazio || 'Sem dados suficientes para este gráfico.'));
    var legenda = [];
    if (series.length > 1) series.forEach(function (se) { legenda.push({ cor: se.cor, rotulo: se.nome }); });
    var temProblema = false, temTrial = false;
    series.forEach(function (se) { se.pontos.forEach(function (p) { if (p.estado === 'problema') temProblema = true; if (p.estado === 'trial') temTrial = true; }); });
    if (temProblema) legenda.push({ cor: 'var(--serio)', rotulo: 'corrida com problema de trânsito', forma: 'ponto' });
    if (temTrial) legenda.push({ cor: 'var(--dado-neutro)', rotulo: 'trial (treino cronometrado)', forma: 'ponto' });

    aoMedir(caixa, function (W) {
      var H = def.altura || 220, ml = 46, mr = series.length <= 2 ? 16 : 16, mt = 14, mb = 28;
      var xs = [], ys = [];
      series.forEach(function (se) { se.pontos.forEach(function (p) { xs.push(p.x); ys.push(p.y); }); });
      (def.referencias || []).forEach(function (r) { ys.push(r.y); });
      var xmin = Math.min.apply(null, xs), xmax = Math.max.apply(null, xs);
      if (xmax === xmin) { xmax += 1; xmin -= 1; }
      var my = marcas(Math.min.apply(null, ys), Math.max.apply(null, ys), 4);
      var X = function (v) { return ml + (v - xmin) / (xmax - xmin) * (W - ml - mr); };
      var Y = function (v) { var t = (v - my.min) / (my.max - my.min); return def.inverterY ? mt + t * (H - mt - mb) : H - mb - t * (H - mt - mb); };
      var svg = s('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'img', 'aria-label': (def.titulo || 'Gráfico') + (def.sub ? '. ' + def.sub : '') });
      // grade horizontal + rótulos do eixo Y
      my.lista.forEach(function (v) {
        svg.appendChild(s('line', { class: 'g-grade', x1: ml, x2: W - mr, y1: Y(v), y2: Y(v) }));
        svg.appendChild(s('text', { x: ml - 6, y: Y(v) + 4, 'text-anchor': 'end' }, fy(v)));
      });
      svg.appendChild(s('line', { class: 'g-eixo', x1: ml, x2: W - mr, y1: H - mb, y2: H - mb }));
      if (def.tituloY) svg.appendChild(s('text', { x: ml, y: 10, class: 'g-rotulo' }, def.tituloY));
      // rótulos do eixo X: primeiro, último e alguns do meio, sem sobrepor
      var todos = [];
      series.forEach(function (se) { se.pontos.forEach(function (p) { todos.push(p); }); });
      todos.sort(function (a, b) { return a.x - b.x; });
      var ultimoX = -1e9;
      todos.forEach(function (p, i) {
        var px = X(p.x);
        if (!p.rotuloX || (px - ultimoX < 52 && i !== todos.length - 1)) return;
        if (i === todos.length - 1 && px - ultimoX < 52) return;
        svg.appendChild(s('text', { x: px, y: H - mb + 16, 'text-anchor': px > W - mr - 24 ? 'end' : px < ml + 24 ? 'start' : 'middle' }, p.rotuloX));
        ultimoX = px;
      });
      // linhas de referência (traço ao fundo; rótulo desenhado após os pontos para nunca ficar encoberto)
      (def.referencias || []).forEach(function (r) {
        svg.appendChild(s('line', { x1: ml, x2: W - mr, y1: Y(r.y), y2: Y(r.y), stroke: 'var(--tinta-3)', 'stroke-width': 1, 'stroke-dasharray': '4 3' }));
      });
      // séries
      series.forEach(function (se) {
        var pts = se.pontos.slice().sort(function (a, b) { return a.x - b.x; });
        if (pts.length > 1) svg.appendChild(s('polyline', { points: pts.map(function (p) { return X(p.x).toFixed(1) + ',' + Y(p.y).toFixed(1); }).join(' '), fill: 'none', stroke: se.cor, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
        pts.forEach(function (p) {
          var cor = p.estado === 'problema' ? 'var(--serio)' : p.estado === 'trial' ? 'var(--dado-neutro)' : se.cor;
          svg.appendChild(s('circle', { cx: X(p.x), cy: Y(p.y), r: 4.5, fill: cor, stroke: 'var(--sup)', 'stroke-width': 2 }));
        });
        if (series.length === 2) {
          var fim = pts[pts.length - 1];
          svg.appendChild(s('text', { x: Math.min(X(fim.x), W - mr) - 8, y: Y(fim.y) - 9, 'text-anchor': 'end', class: 'g-rotulo' }, se.nome));
        }
      });
      (def.referencias || []).forEach(function (r) {
        svg.appendChild(s('text', { x: W - mr - 2, y: Y(r.y) - 5, 'text-anchor': 'end', class: 'g-rotulo' }, r.rotulo));
      });
      // mira + dica (o ponteiro só precisa acertar o X)
      var mira = s('line', { class: 'g-mira', y1: mt, y2: H - mb, visibility: 'hidden' });
      svg.appendChild(mira);
      var alvo = s('rect', { x: ml, y: mt, width: Math.max(1, W - ml - mr), height: H - mt - mb, fill: 'transparent' });
      function mover(e) {
        var r = svg.getBoundingClientRect();
        var px = (e.clientX - r.left) * (W / r.width);
        var melhor = null;
        todos.forEach(function (p) { var d = Math.abs(X(p.x) - px); if (!melhor || d < melhor.d) melhor = { d: d, p: p }; });
        if (!melhor) return;
        var xm = X(melhor.p.x);
        mira.setAttribute('x1', xm); mira.setAttribute('x2', xm); mira.setAttribute('visibility', 'visible');
        var linhas = [h('strong', null, melhor.p.rotuloX || '')];
        series.forEach(function (se) {
          se.pontos.forEach(function (p) {
            if (p.x !== melhor.p.x) return;
            linhas.push(h('div', { class: 'dica__linha' }, h('span', { class: 'dica__chave', style: { background: se.cor } }), h('strong', null, fy(p.y)), series.length > 1 ? h('span', { class: 'mudo' }, se.nome) : null));
            if (p.detalhe) linhas.push(h('div', { class: 'mudo' }, p.detalhe));
            if (p.estado === 'problema') linhas.push(h('div', null, '! corrida com problema de trânsito'));
            if (p.estado === 'trial') linhas.push(h('div', null, 'trial (treino cronometrado)'));
          });
        });
        G.c.mostrarDica(linhas, e.clientX, e.clientY);
      }
      alvo.addEventListener('pointermove', mover);
      alvo.addEventListener('pointerleave', function () { mira.setAttribute('visibility', 'hidden'); G.c.esconderDica(); });
      svg.appendChild(alvo);
      caixa.replaceChildren(svg);
    });

    return moldura({ titulo: def.titulo, sub: def.sub, legenda: legenda }, caixa, function () {
      var linhas = [];
      series.forEach(function (se) { se.pontos.slice().sort(function (a, b) { return b.x - a.x; }).forEach(function (p) { linhas.push([se.nome, p.rotuloX || '', fy(p.y), (p.detalhe || '') + (p.estado === 'problema' ? ' · com problema' : p.estado === 'trial' ? ' · trial' : '')]); }); });
      return tabelaSimples([{ rotulo: 'Série' }, { rotulo: 'Data' }, { rotulo: def.tituloY || 'Valor', num: true }, { rotulo: 'Detalhe' }], linhas);
    });
  };

  // ---------- intervalos (tempo esperado ± incerteza por cão) ----------
  /** Uma linha por cão: ponto no valor central e traço de baixo a alto.
      def: { titulo, sub, linhas: [{ rotulo: nó, centro, baixo, alto, dica: texto, apagado }], formato: fn, tituloX, menorEhMelhor (true põe os menores à ESQUERDA e avisa "mais rápido ←") } */
  g.intervalos = function (def) {
    var linhas = (def.linhas || []).filter(function (l) { return l.centro !== null && l.centro !== undefined && isFinite(l.centro); });
    var fx = def.formato || function (v) { return G.fmt.tempo(v); };
    if (!linhas.length) return moldura(def, h('p', { class: 'mudo' }, def.vazio || 'Sem dados suficientes para este gráfico.'));
    var AL = 30;
    var rotulos = h('div', { style: { display: 'grid', 'grid-auto-rows': AL + 'px', 'align-items': 'center', 'padding-top': '0px', 'min-width': '0' } }, linhas.map(function (l) { return h('div', { style: { 'min-width': '0', overflow: 'hidden', opacity: l.apagado ? '0.45' : null } }, l.rotulo); }));
    var plot = h('div', { style: { 'min-width': '0' } });
    var corpo = h('div', { style: { display: 'grid', 'grid-template-columns': 'minmax(110px, 190px) minmax(0, 1fr)', gap: '10px' } }, rotulos, plot);
    aoMedir(plot, function (W) {
      var H = linhas.length * AL + 26, ml = 6, mr = 44;
      var vals = [];
      linhas.forEach(function (l) { vals.push(l.baixo === undefined ? l.centro : l.baixo, l.alto === undefined ? l.centro : l.alto); });
      var mx = marcas(Math.min.apply(null, vals), Math.max.apply(null, vals), Math.max(2, Math.floor(W / 90)));
      var X = function (v) { return ml + (v - mx.min) / (mx.max - mx.min) * (W - ml - mr); };
      var svg = s('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'img', 'aria-label': def.titulo || 'Intervalos por cão' });
      mx.lista.forEach(function (v) {
        svg.appendChild(s('line', { class: 'g-grade', x1: X(v), x2: X(v), y1: 0, y2: linhas.length * AL }));
        svg.appendChild(s('text', { x: X(v), y: linhas.length * AL + 15, 'text-anchor': 'middle' }, fx(v)));
      });
      linhas.forEach(function (l, i) {
        var cy = i * AL + AL / 2;
        var grupo = s('g', { opacity: l.apagado ? 0.45 : 1 });
        if (l.baixo !== undefined && l.alto !== undefined) grupo.appendChild(s('line', { x1: X(l.baixo), x2: X(l.alto), y1: cy, y2: cy, stroke: 'var(--dado-neutro)', 'stroke-width': 4, 'stroke-linecap': 'round' }));
        grupo.appendChild(s('circle', { cx: X(l.centro), cy: cy, r: 5.5, fill: 'var(--acento-marca)', stroke: 'var(--sup)', 'stroke-width': 2 }));
        grupo.appendChild(s('text', { x: Math.min(W - 2, X(l.alto === undefined ? l.centro : l.alto) + 8), y: cy + 4, class: 'g-rotulo' }, fx(l.centro)));
        var alvo = s('rect', { x: 0, y: i * AL, width: W, height: AL, fill: 'transparent' });
        alvo.addEventListener('pointermove', function (e) { G.c.mostrarDica([h('strong', null, fx(l.centro)), l.baixo !== undefined ? h('div', { class: 'mudo' }, 'faixa provável: ' + fx(l.baixo) + ' a ' + fx(l.alto)) : null, l.dica ? h('div', null, l.dica) : null], e.clientX, e.clientY); });
        alvo.addEventListener('pointerleave', G.c.esconderDica);
        grupo.appendChild(alvo);
        svg.appendChild(grupo);
      });
      if (def.tituloX) svg.appendChild(s('text', { x: ml, y: H - 1, class: 'g-rotulo' }, def.tituloX));
      plot.replaceChildren(svg);
    });
    return moldura(def, corpo, def.tabela || null);
  };

  // ---------- barras horizontais (uma série, um tom) ----------
  /** def: { titulo, sub, itens: [{ rotulo (texto ou nó), valor (número), texto (como escrever o valor), nota, dica }], max } */
  g.barras = function (def) {
    var itens = (def.itens || []).filter(function (i) { return i.valor !== null && i.valor !== undefined && isFinite(i.valor); });
    if (!itens.length) return moldura(def, h('p', { class: 'mudo' }, def.vazio || 'Sem dados suficientes para este gráfico.'));
    var max = def.max || Math.max.apply(null, itens.map(function (i) { return i.valor; })) || 1;
    var grade = h('div', { style: { display: 'grid', 'grid-template-columns': 'minmax(70px, max-content) minmax(60px, 1fr) max-content', gap: '6px 10px', 'align-items': 'center', 'font-size': 'var(--t-13)' } });
    itens.forEach(function (it) {
      var barra = h('div', { style: { height: '14px', background: 'transparent' } }, h('div', { style: { height: '100%', width: Math.max(0.5, Math.min(100, it.valor / max * 100)).toFixed(1) + '%', background: 'var(--acento-marca)', 'border-radius': '0 4px 4px 0', 'min-width': '2px' } }));
      var linha = [h('div', { class: 'mudo', style: { 'min-width': '0' } }, it.rotulo), barra, h('div', { class: 'num forte' }, it.texto === undefined ? G.fmt.num(it.valor) : it.texto, it.nota ? h('span', { class: 'fraco', style: { 'font-weight': '400' } }, ' ' + it.nota) : null)];
      if (it.dica) G.c.dica(barra, it.dica);
      linha.forEach(function (n) { grade.appendChild(n); });
    });
    return moldura(def, grade);
  };

  // ---------- colunas pequenas (ex.: distribuição das colocações) ----------
  /** def: { titulo, sub, itens: [{ rotulo, valor, texto }] } */
  g.colunas = function (def) {
    var itens = def.itens || [];
    var max = Math.max.apply(null, itens.map(function (i) { return i.valor || 0; }).concat([1]));
    var AL = 84;
    var corpo = h('div', { style: { display: 'flex', 'align-items': 'flex-end', gap: '2px', height: (AL + 40) + 'px', 'max-width': (itens.length * 46) + 'px' } }, itens.map(function (it) {
      var altura = Math.round((it.valor || 0) / max * AL);
      var col = h('div', { style: { flex: '1 1 0', display: 'flex', 'flex-direction': 'column', 'align-items': 'center', 'justify-content': 'flex-end', height: '100%', 'min-width': '0' } },
        h('div', { class: 'num pequeno forte' }, it.texto === undefined ? String(it.valor || 0) : it.texto),
        h('div', { style: { width: '100%', 'max-width': '24px', height: Math.max(it.valor ? 2 : 0, altura) + 'px', background: 'var(--acento-marca)', 'border-radius': '4px 4px 0 0' } }),
        h('div', { style: { width: '100%', 'border-top': '1px solid var(--eixo)', 'text-align': 'center', 'padding-top': '3px' }, class: 'pequeno fraco' }, it.rotulo));
      if (it.dica) G.c.dica(col, it.dica);
      return col;
    }));
    return moldura(def, corpo);
  };

  // ---------- centelha (mini tendência dentro de tabelas) ----------
  /** valores: números em ordem cronológica. opc: { inverter: true (menor = melhor fica no alto), largura, altura, titulo } */
  g.centelha = function (valores, opc) {
    opc = opc || {};
    var vs = (valores || []).filter(function (v) { return v !== null && v !== undefined && isFinite(v); });
    var W = opc.largura || 72, H = opc.altura || 22, m = 4;
    if (vs.length < 2) return h('span', { class: 'fraco' }, '–');
    var min = Math.min.apply(null, vs), max = Math.max.apply(null, vs);
    if (max === min) { max += 0.01; min -= 0.01; }
    var X = function (i) { return m + i / (vs.length - 1) * (W - 2 * m); };
    var Y = function (v) { var t = (v - min) / (max - min); return opc.inverter ? m + t * (H - 2 * m) : H - m - t * (H - 2 * m); };
    var svg = s('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'img', 'aria-label': opc.titulo || 'tendência', style: { 'vertical-align': 'middle' } },
      s('polyline', { points: vs.map(function (v, i) { return X(i).toFixed(1) + ',' + Y(v).toFixed(1); }).join(' '), fill: 'none', stroke: 'var(--dado-neutro)', 'stroke-width': 1.5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }),
      s('circle', { cx: X(vs.length - 1), cy: Y(vs[vs.length - 1]), r: 3, fill: 'var(--acento-marca)', stroke: 'var(--sup)', 'stroke-width': 1.5 }));
    if (opc.titulo) svg.appendChild(s('title', null, opc.titulo));
    return svg;
  };

  g.marcas = marcas;
  G.g = g;
})(window.G);
