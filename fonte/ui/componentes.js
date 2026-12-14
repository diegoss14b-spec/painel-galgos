/* Componentes visuais compartilhados por todas as telas (G.c.*).
   Todos devolvem nós de DOM criados com G.h — nenhum usa innerHTML. */
(function (G) {
  'use strict';
  var h = G.h;
  var c = {};

  // ---------- identidade: coleiras e cães ----------
  /** Coleira do trap/box (1..6 UK/IE; 1..8 + reservas 9..10 AUS). opc: { tam: 'p'|'g', vago: bool, fora: bool, pais: string, titulo: string } */
  c.trap = function (n, opc) {
    opc = opc || {};
    var num = Number(n);
    var valido = num >= 1 && num <= 10;
    var ehAus = opc.pais === 'AUS';
    var rotBox = ehAus ? 'Box ' : 'Trap ';
    var classes = 'trap' + (valido ? ' t' + num : ' trap--vago') + (ehAus ? ' trap--aus' : '') + (opc.tam ? ' trap--' + opc.tam : '') + (opc.vago ? ' trap--vago' : '') + (opc.fora ? ' trap--fora' : '');
    return h('span', { class: classes, title: opc.titulo || (valido ? rotBox + num : rotBox + 'não informado'), 'aria-label': valido ? rotBox + num : rotBox + 'não informado' }, valido ? String(num) : '?');
  };

  /** Coleira + nome do cão (com link para a ficha quando há dogId). opc: { tam, sufixo: Node|string, semLink, pais } */
  c.cao = function (trap, nome, dogId, opc) {
    opc = opc || {};
    var rotulo = dogId && !opc.semLink ? h('a', { href: G.url('galgo', dogId), title: 'Abrir a ficha de ' + nome }, nome) : nome;
    return h('span', { class: 'cao' }, trap ? c.trap(trap, { tam: opc.tam, pais: opc.pais }) : null, h('span', { class: 'cao__nome' }, rotulo), opc.sufixo || null);
  };

  /** Sequência de coleiras pequenas (ordem de chegada, post pick...). */
  c.ordemTraps = function (traps, titulo, pais) {
    return h('span', { class: 'ordem', title: titulo || null }, (traps || []).map(function (t) { return c.trap(t, { tam: 'p', pais: pais }); }));
  };

  // ---------- pequenos blocos ----------
  var ICONES = { bom: '✓', alerta: '!', serio: '!', critico: '×', info: 'i' };
  /** Pílula de estado. tipo: 'bom'|'alerta'|'serio'|'critico'|'info'|'contorno'|undefined. Sempre com texto (nunca só cor). */
  c.chip = function (texto, tipo, titulo) {
    return h('span', { class: 'chip' + (tipo ? ' chip--' + tipo : ''), title: titulo || null }, ICONES[tipo] ? h('span', { 'aria-hidden': 'true' }, ICONES[tipo]) : null, texto);
  };
  c.chips = function (lista) { return h('span', { class: 'chips' }, lista); };

  /** Barra de proporção 0..1 com o valor escrito ao lado. opc: { neutro: bool, titulo } */
  c.medidor = function (frac, texto, opc) {
    opc = opc || {};
    var f = Math.max(0, Math.min(1, Number(frac) || 0));
    return h('span', { class: 'medidor' + (opc.neutro ? ' medidor--neutro' : ''), title: opc.titulo || null },
      h('span', { class: 'medidor__trilho' }, h('span', { class: 'medidor__nivel', style: { width: (f * 100).toFixed(1) + '%' } })),
      h('span', { class: 'medidor__valor' }, texto === undefined ? G.fmt.pct(f) : texto));
  };

  /** Faixa de aviso. tipo: 'info'|'alerta'|'critico'|'bom'. */
  c.aviso = function (tipo) {
    var filhos = Array.prototype.slice.call(arguments, 1);
    return h('div', { class: 'aviso' + (tipo && tipo !== 'info' ? ' aviso--' + tipo : ''), role: tipo === 'critico' ? 'alert' : 'note' },
      h('span', { class: 'aviso__icone', 'aria-hidden': 'true' }, ICONES[tipo] || 'i'), h('div', { class: 'cresce' }, filhos));
  };

  /** Estado vazio: diz o que vai aparecer e como conseguir. */
  c.vazio = function (titulo, texto) {
    var acoes = Array.prototype.slice.call(arguments, 2);
    return h('div', { class: 'vazio' }, h('h2', null, titulo), texto ? h('p', null, texto) : null, acoes.length ? h('div', { class: 'linha' }, acoes) : null);
  };

  /** Linha de números de destaque. lista: [{ rotulo, valor, sufixo, nota, titulo }] */
  c.tiles = function (lista) {
    return h('div', { class: 'tiles' }, lista.filter(Boolean).map(function (t) {
      return h('div', { class: 'tile', title: t.titulo || null },
        h('div', { class: 'tile__rotulo' }, t.rotulo),
        h('div', { class: 'tile__valor' }, t.valor, t.sufixo ? h('small', null, ' ' + t.sufixo) : null),
        t.nota ? h('div', { class: 'tile__nota' }, t.nota) : null);
    }));
  };

  /** Lista de pares termo/valor. pares: [[termo, valor], ...] (valor pode ser nó). Pares com valor vazio são omitidos. */
  c.def = function (pares) {
    var dl = h('dl', { class: 'def' });
    pares.forEach(function (p) {
      if (!p || p[1] === null || p[1] === undefined || p[1] === '') return;
      dl.appendChild(h('dt', null, p[0]));
      dl.appendChild(h('dd', null, p[1]));
    });
    return dl;
  };

  c.secao = function (titulo, sub) {
    var corpo = Array.prototype.slice.call(arguments, 2);
    return h('section', { class: 'secao' }, h('div', { class: 'secao__cab' }, h('h2', null, titulo), sub ? h('span', { class: 'mudo' }, sub) : null), corpo);
  };
  c.painel = function (titulo) {
    var corpo = Array.prototype.slice.call(arguments, 1);
    return h('div', { class: 'painel' }, titulo ? h('div', { class: 'painel__cab' }, typeof titulo === 'string' ? h('h3', null, titulo) : titulo) : null, corpo);
  };

  // ---------- controles ----------
  /** Botão. opc: { tipo: 'primario'|'fantasma'|'perigo', pequeno, titulo, id, desabilitado } */
  c.botao = function (rotulo, aoClicar, opc) {
    opc = opc || {};
    return h('button', { type: 'button', id: opc.id || null, class: 'btn' + (opc.tipo ? ' btn--' + opc.tipo : '') + (opc.pequeno ? ' btn--p' : ''), title: opc.titulo || null, disabled: !!opc.desabilitado, onclick: aoClicar }, rotulo);
  };
  /** Botão de filtro liga/desliga com id estável e aria-pressed. */
  c.alternador = function (id, rotulo, ativo, aoClicar, titulo) {
    return h('button', { type: 'button', id: id, class: 'btn btn--p btn-filtro' + (ativo ? ' btn-filtro--ativo' : ''), 'aria-pressed': String(!!ativo), title: titulo || null, onclick: function () { aoClicar(!ativo); } }, rotulo);
  };
  /** Grupo de botões exclusivos. itens: [{ chave, rotulo, titulo }] */
  c.grupo = function (id, itens, atual, aoMudar) {
    return h('div', { class: 'btn-grupo', role: 'group', id: id }, itens.map(function (it) {
      return h('button', { type: 'button', id: id + '-' + it.chave, 'aria-pressed': String(it.chave === atual), title: it.titulo || null, onclick: function () { aoMudar(it.chave); } }, it.rotulo);
    }));
  };
  /** Abas. itens: [{ chave, rotulo }] */
  c.abas = function (id, itens, atual, aoMudar) {
    return h('div', { class: 'abas', role: 'tablist', id: id }, itens.map(function (it) {
      return h('button', { type: 'button', role: 'tab', id: id + '-' + it.chave, 'aria-selected': String(it.chave === atual), onclick: function () { aoMudar(it.chave); } }, it.rotulo);
    }));
  };
  c.campo = function (rotulo, controle) { return h('label', { class: 'campo' }, h('span', null, rotulo), controle); };
  /** Caixa de seleção. opcoes: [{ valor, rotulo }] */
  c.selecao = function (id, opcoes, atual, aoMudar) {
    var sel = h('select', { id: id, onchange: function (e) { aoMudar(e.target.value); } }, opcoes.map(function (o) {
      return h('option', { value: o.valor, selected: String(o.valor) === String(atual) }, o.rotulo);
    }));
    sel.value = String(atual === undefined || atual === null ? '' : atual);
    return sel;
  };
  c.busca = function (id, valor, dicaTexto, aoDigitar) {
    return h('input', { type: 'search', id: id, value: valor || '', placeholder: dicaTexto || 'Buscar…', autocomplete: 'off', oninput: function (e) { aoDigitar(e.target.value); } });
  };
  c.marcavel = function (id, rotulo, marcado, aoMudar) {
    return h('label', { class: 'marcavel' }, h('input', { type: 'checkbox', id: id, checked: !!marcado, onchange: function (e) { aoMudar(e.target.checked); } }), rotulo);
  };

  // ---------- tabela ordenável ----------
  /** Tabela. def: {
        id, colunas: [{ chave, rotulo, classe: 'num'|'centro'|'quebra', valor(l) -> valor ordenável, celula(l) -> nó|texto, dica }],
        linhas, ordemInicial: { chave, dir: 1|-1 }, aoClicar(l), classeLinha(l), compacta, legenda, vazio: 'texto quando não há linhas', limite } */
  c.tabela = function (def) {
    var mem = G.ui('__tabelas');
    var ordem = mem[def.id] || def.ordemInicial || null;
    var linhas = def.linhas.slice();
    if (ordem) {
      var col = def.colunas.filter(function (x) { return x.chave === ordem.chave; })[0];
      if (col && col.valor) {
        linhas.sort(function (a, b) {
          var va = col.valor(a), vb = col.valor(b);
          var na = va === null || va === undefined || (typeof va === 'number' && !isFinite(va));
          var nb = vb === null || vb === undefined || (typeof vb === 'number' && !isFinite(vb));
          if (na && nb) return 0;
          if (na) return 1;   // vazios sempre no fim
          if (nb) return -1;
          if (typeof va === 'string' || typeof vb === 'string') return String(va).localeCompare(String(vb), 'pt-BR') * ordem.dir;
          return (va < vb ? -1 : va > vb ? 1 : 0) * ordem.dir;
        });
      }
    }
    var total = linhas.length;
    if (def.limite && linhas.length > def.limite && !mem[def.id + ':tudo']) linhas = linhas.slice(0, def.limite);
    var cab = h('tr', null, def.colunas.map(function (col) {
      var ordenavel = !!col.valor;
      var sort = ordem && ordem.chave === col.chave ? (ordem.dir > 0 ? 'ascending' : 'descending') : null;
      return h('th', {
        scope: 'col', class: (col.classe === 'quebra' ? '' : col.classe || '') + (ordenavel ? ' ord' : ''), title: col.dica || null, 'aria-sort': sort,
        tabindex: ordenavel ? '0' : null,
        onclick: ordenavel ? function () { mem[def.id] = { chave: col.chave, dir: ordem && ordem.chave === col.chave ? -ordem.dir : (col.dirInicial || 1) }; G.atualizar(); } : null,
        onkeydown: ordenavel ? function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.currentTarget.click(); } } : null
      }, col.rotulo);
    }));
    var corpo = linhas.map(function (l) {
      return h('tr', {
        class: ((def.aoClicar ? 'clicavel ' : '') + (def.classeLinha ? def.classeLinha(l) || '' : '')).trim() || null,
        onclick: def.aoClicar ? function (e) { if (e.target.closest('a,button,input,select,label')) return; def.aoClicar(l); } : null
      }, def.colunas.map(function (col) { return h('td', { class: col.classe || null }, col.celula ? col.celula(l) : (col.valor ? col.valor(l) : '')); }));
    });
    if (!corpo.length) corpo = [h('tr', null, h('td', { colspan: String(def.colunas.length), class: 'mudo' }, def.vazio || 'Nada para mostrar.'))];
    var tab = h('table', { class: 'tabela' + (def.compacta ? ' tabela--compacta' : ''), id: def.id }, def.legenda ? h('caption', null, def.legenda) : null, h('thead', null, cab), h('tbody', null, corpo));
    var caixa = h('div', { class: 'rolagem-x' }, tab);
    if (def.limite && total > def.limite) {
      var tudo = !!mem[def.id + ':tudo'];
      return h('div', { class: 'pilha pilha--p' }, caixa, h('div', null, c.botao(tudo ? 'Mostrar só ' + def.limite : 'Mostrar todas as ' + total + ' linhas', function () { mem[def.id + ':tudo'] = !tudo; G.atualizar(); }, { tipo: 'fantasma', pequeno: true, id: def.id + '-mais' })));
    }
    return caixa;
  };

  // ---------- dica flutuante (uma só para a página inteira, com suporte a mouse, teclado e toque) ----------
  var dicaEl = null, dicaToqueEl = null, ouvintesDicaGlobais = false;
  function contemNo(pai, filho) {
    var n = filho;
    while (n) { if (n === pai) return true; n = n.parentNode; }
    return false;
  }
  function garantirOuvintesDica() {
    if (ouvintesDicaGlobais) return;
    ouvintesDicaGlobais = true;
    try { window.addEventListener('scroll', function () { c.esconderDica(); }, { passive: true }); } catch (e) {}
    try {
      document.addEventListener('pointerdown', function (ev) {
        if (dicaToqueEl && !contemNo(dicaToqueEl, ev.target)) c.esconderDica();
      });
    } catch (e2) {}
  }
  function garantirDica() {
    garantirOuvintesDica();
    if (!dicaEl || !dicaEl.isConnected) { dicaEl = h('div', { class: 'dica', role: 'tooltip', hidden: true }); document.body.appendChild(dicaEl); }
    return dicaEl;
  }
  function posicionar(x, y) {
    var el = garantirDica();
    var r = el.getBoundingClientRect();
    var px = Math.min(Math.max(8, x + 14), Math.max(8, window.innerWidth - r.width - 8));
    var py = y + 18 + r.height > window.innerHeight ? Math.max(8, y - r.height - 12) : y + 18;
    el.style.left = px + 'px';
    el.style.top = py + 'px';
  }
  /** Mostra a dica flutuante em (x, y) de tela. conteudo: nó, texto ou lista de nós. */
  c.mostrarDica = function (conteudo, x, y) {
    var el = garantirDica();
    el.replaceChildren();
    (Array.isArray(conteudo) ? conteudo : [conteudo]).forEach(function (n) { if (n !== null && n !== undefined && n !== false) el.appendChild(n instanceof Node ? n : document.createTextNode(String(n))); });
    el.hidden = false;
    posicionar(x, y);
  };
  c.esconderDica = function () { dicaToqueEl = null; if (dicaEl) dicaEl.hidden = true; };
  /** Liga uma dica a um elemento (passar do mouse, foco do teclado e toque no celular). conteudo: nó/texto ou função que devolve isso.
      opc.semFoco: não cria parada de teclado (use quando a mesma informação está disponível de outro jeito na tela). */
  c.dica = function (el, conteudo, opc) {
    function abrir(x, y) { var v = typeof conteudo === 'function' ? conteudo() : conteudo; if (v) c.mostrarDica(v, x, y); }
    el.addEventListener('pointerenter', function (e) { if (e && e.pointerType === 'touch') return; abrir(e.clientX, e.clientY); });
    el.addEventListener('pointermove', function (e) { if (e && e.pointerType === 'touch') return; if (dicaEl && !dicaEl.hidden) posicionar(e.clientX, e.clientY); });
    el.addEventListener('pointerleave', function (e) { if (e && e.pointerType === 'touch') return; c.esconderDica(); });
    el.addEventListener('pointerup', function (e) {
      if (!e || e.pointerType !== 'touch' || /^(A|BUTTON|INPUT|SELECT|TEXTAREA|SUMMARY)$/.test(el.tagName)) return;
      if (dicaToqueEl === el && dicaEl && !dicaEl.hidden) { c.esconderDica(); return; }
      dicaToqueEl = el;
      var r = el.getBoundingClientRect();
      abrir(r.left, r.bottom - 8);
    });
    el.addEventListener('focus', function () { var r = el.getBoundingClientRect(); abrir(r.left, r.bottom - 12); });
    el.addEventListener('blur', c.esconderDica);
    if (!(opc && opc.semFoco) && !el.hasAttribute('tabindex') && !/^(A|BUTTON|INPUT|SELECT|TEXTAREA|SUMMARY)$/.test(el.tagName)) el.setAttribute('tabindex', '0');
    return el;
  };

  // ---------- recados rápidos ----------
  c.toast = function (texto, ms) {
    var caixa = document.getElementById('toasts');
    if (!caixa) { caixa = h('div', { class: 'toasts', id: 'toasts', 'aria-live': 'polite' }); document.body.appendChild(caixa); }
    var t = h('div', { class: 'toast' }, texto);
    caixa.appendChild(t);
    setTimeout(function () { t.remove(); }, ms || 4200);
  };

  // ---------- escala divergente (matriz A × B) ----------
  /** Classe de cor para a probabilidade p (0..1) de "linha vence coluna". */
  c.classeCel = function (p) {
    if (p === null || p === undefined || !isFinite(p)) return '';
    var d = p - 0.5, a = Math.abs(d);
    if (a < 0.03) return '';
    var passo = a < 0.08 ? 1 : a < 0.15 ? 2 : a < 0.25 ? 3 : 4;
    return 'cel--' + (d > 0 ? 'p' : 'n') + passo;
  };
  c.escalaDiv = function () {
    var passos = ['n4', 'n3', 'n2', 'n1', '0', 'p1', 'p2', 'p3', 'p4'];
    return h('div', { class: 'escala' }, h('span', null, 'perde'),
      h('span', { class: 'escala__faixa', 'aria-hidden': 'true' }, passos.map(function (p) { return h('i', { style: { background: 'var(--div-' + p + ')' } }); })),
      h('span', null, 'vence'), h('span', { class: 'fraco' }, '· cinza = perto de 50%'));
  };

  G.c = c;
})(window.G);

/* ---------- componentes que dependem do motor (observações, categoria, idade, tabela de forma) ---------- */
(function (G) {
  'use strict';
  var h = G.h, c = G.c;

  /** Observações de corrida abreviadas, com problemas e pontos positivos realçados e tradução na dica. */
  c.obs = function (texto) {
    var bruto = texto === null || texto === undefined ? '' : String(texto);
    if (!bruto) return h('span', { class: 'fraco' }, '–');
    var leitura = null;
    try { leitura = G.motor.remarks.ler(bruto); } catch (e) { leitura = null; }
    if (!leitura || !leitura.tokens || !leitura.tokens.length) return h('span', { class: 'obs' }, bruto);
    var el = h('span', { class: 'obs' });
    leitura.tokens.forEach(function (t, i) {
      if (i) el.appendChild(document.createTextNode(','));
      el.appendChild(t.categoria === 'problema' ? h('b', null, t.txt) : t.efeito === 'positivo' ? h('i', null, t.txt) : document.createTextNode(t.txt));
    });
    c.dica(el, function () {
      return [h('strong', null, bruto)].concat(leitura.tokens.map(function (t) { return h('div', null, h('span', { class: 'obs' }, t.txt), ' — ', t.pt); }));
    }, { semFoco: true });
    el.setAttribute('title', leitura.pt || bruto);   // a tradução também fica acessível sem mouse
    return el;
  };

  /** Pílula da categoria (grade) com explicação na dica. */
  c.grade = function (grade, pais) {
    if (!grade) return h('span', { class: 'fraco' }, '–');
    var d = null;
    try { d = G.motor.grades.descrever(grade, pais); } catch (e) { d = null; }
    var el = c.chip(String(grade), 'contorno');
    if (d && (d.rotulo || d.explicacao)) c.dica(el, [h('strong', null, d.rotulo || String(grade)), d.explicacao ? h('div', null, d.explicacao) : null]);
    return el;
  };

  var FAIXAS = { filhote: 'filhote (menos de 2 anos): ainda evoluindo', jovem: 'jovem (2 a 2 anos e meio): perto do auge', auge: 'no auge (2 anos e meio a 4 anos)', veterano: 'veterano (4 anos ou mais): tende a perder velocidade' };
  /** Idade escrita ('2a 5m') com a faixa etária na dica. */
  c.idade = function (meses, faixa) {
    if (meses === null || meses === undefined || !isFinite(meses)) return h('span', { class: 'fraco' }, '–');
    var el = h('span', { class: 'num' }, G.fmt.idade(meses));
    if (faixa && FAIXAS[faixa]) c.dica(el, FAIXAS[faixa]);
    return el;
  };
  c.FAIXAS = FAIXAS;

  /** Indicador visual de recuperação na corrida (1ª marca -> chegada): ▲ +N, ▼ −N ou ■ 0. */
  c.rec = function (r) {
    var rt = G.motor && G.motor.ritmoRun ? G.motor.ritmoRun(r) : null;
    if (!rt) return h('span', { class: 'fraco' }, '–');
    if (rt.rec > 0) {
      return h('span', { class: 'rec rec--sobe num', title: 'Ganhou ' + rt.rec + (rt.rec === 1 ? ' posição' : ' posições') + ' desde a 1ª marca (' + rt.c1 + 'º → ' + rt.pos + 'º)' }, '▲ +' + rt.rec);
    }
    if (rt.rec < 0) {
      var perdas = Math.abs(rt.rec);
      return h('span', { class: 'rec rec--cai num', title: 'Perdeu ' + perdas + (perdas === 1 ? ' posição' : ' posições') + ' desde a 1ª marca (' + rt.c1 + 'º → ' + rt.pos + 'º)' }, '▼ −' + perdas);
    }
    return h('span', { class: 'rec rec--igual num', title: 'Manteve a posição da 1ª marca (' + rt.c1 + 'º → ' + rt.pos + 'º)' }, '■ 0');
  };

  /** Selo compacto de desgaste na reta final ("Fumante" quando cede consistentemente; "Forte" quando avança). */
  c.desgaste = function (d) {
    if (!d || typeof d.desgasteMed !== 'number' || !isFinite(d.desgasteMed)) return h('span', { class: 'fraco' }, '–');
    var s = (d.desgasteMed > 0 ? '+' : d.desgasteMed < 0 ? '−' : '') + Math.abs(d.desgasteMed).toFixed(1);
    if (d.fumante) return c.chip('Fumante ' + s, 'alerta', 'Índice de desgaste final: cede em média ' + Math.abs(d.desgasteMed).toFixed(1) + ' posição(ões) na reta final');
    if (d.forteFim) return c.chip('Forte ' + s, 'bom', 'Avança em média ' + Math.abs(d.desgasteMed).toFixed(1) + ' posição(ões) na reta final');
    return h('span', { class: 'num mudo pequeno', title: 'Variação média de posições na reta final (positivo = cede; negativo = avança)' }, s);
  };

  /** Tabela de forma no mesmo desenho do site (uma linha por corrida do cão).
      opc: { id, runs, limite, pistaId, dist (realça as corridas na mesma pista e distância), compacta, pais, semApagar, vazio } */
  c.tabelaForma = function (opc) {
    var runs = opc.runs || [];
    var mesma = function (r) { return opc.pistaId && String(r.pistaId) === String(opc.pistaId) && opc.dist && Math.abs((r.dist || 0) - opc.dist) <= 5; };
    return c.tabela({
      id: opc.id, compacta: opc.compacta !== false, limite: opc.limite, vazio: opc.vazio || 'Nenhuma corrida deste galgo foi capturada ainda.',
      classeLinha: function (r) { return !opc.semApagar && opc.pistaId && !mesma(r) ? 'apagada' : ''; },
      colunas: [
        { chave: 'data', rotulo: 'Data', valor: function (r) { return r.inicio || 0; }, dirInicial: -1, celula: function (r) { return G.fmt.dataCurta(r.data); } },
        { chave: 'pista', rotulo: 'Pista', valor: function (r) { return r.pista || ''; } },
        { chave: 'dist', rotulo: 'Dist', classe: 'num', valor: function (r) { return r.dist; }, celula: function (r) { return r.dist ? r.dist + 'm' : '–'; } },
        { chave: 'trap', rotulo: 'Trap', classe: 'centro', valor: function (r) { return r.trap; }, celula: function (r) { return r.trap ? c.trap(r.trap, { tam: 'p', pais: opc.pais || (/^au:/i.test(String(r.pistaId || '')) ? 'AUS' : null) }) : '–'; } },
        { chave: 'split', rotulo: 'Secc.', classe: 'num', dica: 'Tempo seccional: da largada até cruzar a linha pela primeira vez', valor: function (r) { return r.split; }, celula: function (r) { return G.fmt.tempo(r.split); } },
        { chave: 'curvas', rotulo: 'Curvas', dica: 'Posição em cada curva (ou 1ª marca estimada pelo ranking de seccionais quando só há split)', celula: function (r) {
          if (r.curvas) return r.curvas;
          if (r.posSplit >= 1 && r.posSplit <= 6) return h('span', { class: 'fraco pequeno', title: 'Posição na 1ª marca estimada pelo ranking de seccionais da corrida (sem leitura completa das curvas)' }, '1ª:' + r.posSplit + 'º');
          return '–';
        } },
        { chave: 'rec', rotulo: 'Rec', classe: 'centro', dica: 'Posições ganhas (▲) ou perdidas (▼) da 1ª marca até a chegada', dirInicial: -1, valor: function (r) { var rt = G.motor && G.motor.ritmoRun ? G.motor.ritmoRun(r) : null; return rt ? rt.rec : null; }, celula: function (r) { return c.rec(r); } },
        { chave: 'pos', rotulo: 'Pos', classe: 'centro', valor: function (r) { return r.pos; }, celula: function (r) { return r.pos ? h('span', { class: r.pos === 1 ? 'forte' : null }, r.pos + 'º') : (r.posTxt || '–'); } },
        { chave: 'corpos', rotulo: 'Dif', classe: 'num', dica: 'Corpos de diferença para o vencedor (ou para o segundo, se venceu)', valor: function (r) { return r.corpos; }, celula: function (r) { return r.byTxt || '–'; } },
        { chave: 'outro', rotulo: 'Venc./2º', celula: function (r) { return r.outro || '–'; } },
        { chave: 'obs', rotulo: 'Observações', celula: function (r) { return c.obs(r.obs); } },
        { chave: 'tv', rotulo: 'T.venc', classe: 'num', dica: 'Tempo do vencedor', valor: function (r) { return r.tempoVenc; }, celula: function (r) { return G.fmt.tempo(r.tempoVenc); } },
        { chave: 'going', rotulo: 'Going', classe: 'num', dica: 'Estado da pista (going) em centésimos de segundo: negativo = pista lenta naquele dia, positivo = pista rápida, N = normal. O tempo calculado já desconta isso.', valor: function (r) { return r.going; }, celula: function (r) { return r.going === null || r.going === undefined ? '–' : r.going === 0 ? 'N' : (r.going > 0 ? '+' : '') + r.going; } },
        { chave: 'peso', rotulo: 'Peso', classe: 'num', valor: function (r) { return r.peso; }, celula: function (r) { return r.peso ? r.peso.toFixed(1) : '–'; } },
        { chave: 'sp', rotulo: 'SP', classe: 'num', dica: 'Odd de fechamento (starting price) e cotação Betfair Exchange quando disponível', valor: function (r) { return r.spDec; }, celula: function (r) {
          var txt = r.sp || (r.bfBack ? 'BF ' + r.bfBack.toFixed(2) : '–');
          var dicaBf = r.bfBack ? ('Betfair Back ' + r.bfBack.toFixed(2) + (r.bfLay ? ' / Lay ' + r.bfLay.toFixed(2) : '')) : null;
          return dicaBf ? h('span', { title: dicaBf }, txt) : txt;
        } },
        { chave: 'grade', rotulo: 'Cat.', celula: function (r) { return r.trial ? h('span', { class: 'fraco', title: 'Trial: treino cronometrado' }, r.grade || 'T') : (r.grade || '–'); } },
        { chave: 'calc', rotulo: 'T.calc', classe: 'num', dica: 'Tempo calculado do galgo, já ajustado pelo estado da pista. Menor é melhor.', valor: function (r) { return r.calc; }, celula: function (r) {
          var tit = r.velKmh ? ('Velocidade média: ' + r.velKmh.toFixed(1) + ' km/h') : null;
          return h('span', { class: 'forte', title: tit }, G.fmt.tempo(r.calc));
        } }
      ],
      linhas: runs
    });
  };
})(window.G);

/* ---------- contagem regressiva viva (atualiza sozinha, sem redesenhar a tela) ---------- */
(function (G) {
  'use strict';
  var h = G.h, c = G.c;
  function pintar(el) {
    var inicio = Number(el.dataset.inicio);
    if (!inicio) return;
    var min = (inicio - Date.now()) / 60000;
    var tipo = min > 0 && min <= 5 ? 'critico' : min > 0 && min <= 20 ? 'alerta' : min > 0 ? 'info' : '';
    el.className = 'chip' + (tipo ? ' chip--' + tipo : '');
    el.textContent = (min > 0 ? 'larga ' : 'largou ') + G.fmt.contagem(inicio);
  }
  /** Pílula "larga em 12 min" / "largou há 5 min" que se atualiza sozinha. */
  c.largada = function (inicioMs) {
    if (!inicioMs) return null;
    var el = h('span', { class: 'chip', dataset: { inicio: String(inicioMs) } });
    pintar(el);
    return el;
  };
  c.atualizarLargadas = function () { Array.prototype.forEach.call(document.querySelectorAll('[data-inicio]'), pintar); };
})(window.G);
