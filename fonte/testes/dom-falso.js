/* DOM mínimo para rodar as telas do painel no Node, sem navegador.
   Cobre só o que a interface usa (criar elementos, atributos, eventos, texto). Serve para pegar
   exceções e textos errados ("undefined", "NaN") em todas as telas com dados reais.
   Uso: const dom = require('./dom-falso.js'); dom.instalar(); ...carregar fonte/ui/*.js... */
'use strict';

class No {
  constructor() { this.parentNode = null; this.childNodes = []; }
  get isConnected() { let n = this; while (n) { if (n === globalThis.document.documentElement) return true; n = n.parentNode; } return false; }
  get firstChild() { return this.childNodes[0] || null; }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
}

class Texto extends No {
  constructor(t) { super(); this.nodeType = 3; this.data = String(t); }
  get textContent() { return this.data; }
  set textContent(v) { this.data = String(v); }
}

class Elemento extends No {
  constructor(tag, ns) {
    super();
    this.nodeType = 1;
    this.namespaceURI = ns || 'http://www.w3.org/1999/xhtml';
    this.tagName = ns ? tag : String(tag).toUpperCase();
    this.atributos = {};
    this.ouvintes = {};
    this.dataset = {};
    this.value = '';
    this.checked = false;
    const estilo = { setProperty(k, v) { estilo[k] = v; } };
    this.style = estilo;
    this.shadowRoot = null;
  }
  get children() { return this.childNodes.filter((n) => n.nodeType === 1); }
  get id() { return this.atributos.id || ''; }
  set id(v) { this.atributos.id = String(v); }
  get className() { return this.atributos.class || ''; }
  set className(v) { this.atributos.class = String(v); }
  get hidden() { return 'hidden' in this.atributos; }
  set hidden(v) { if (v) this.atributos.hidden = ''; else delete this.atributos.hidden; }
  get open() { return 'open' in this.atributos; }
  get clientWidth() { return 640; }
  get clientHeight() { return 320; }
  setAttribute(k, v) { this.atributos[k] = String(v); if (k === 'value') this.value = String(v); if (k === 'checked') this.checked = true; }
  getAttribute(k) { return k in this.atributos ? this.atributos[k] : null; }
  hasAttribute(k) { return k in this.atributos; }
  removeAttribute(k) { delete this.atributos[k]; }
  appendChild(n) { if (n.parentNode) n.parentNode.removeChild(n); n.parentNode = this; this.childNodes.push(n); return n; }
  removeChild(n) { const i = this.childNodes.indexOf(n); if (i >= 0) { this.childNodes.splice(i, 1); n.parentNode = null; } return n; }
  replaceChildren(...nos) {
    this.childNodes.forEach((n) => { n.parentNode = null; });
    this.childNodes = [];
    const pôr = (n) => { if (n === null || n === undefined) return; if (Array.isArray(n)) { n.forEach(pôr); return; } this.appendChild(n instanceof No ? n : new Texto(n)); };
    nos.forEach(pôr);
  }
  addEventListener(tipo, fn) { (this.ouvintes[tipo] = this.ouvintes[tipo] || []).push(fn); }
  removeEventListener(tipo, fn) { this.ouvintes[tipo] = (this.ouvintes[tipo] || []).filter((f) => f !== fn); }
  /** Dispara um evento (para os testes simularem cliques e digitação). */
  disparar(tipo, extra) {
    const ev = Object.assign({ type: tipo, target: this, currentTarget: this, clientX: 10, clientY: 10, key: '', preventDefault() {}, stopPropagation() {} }, extra || {});
    (this.ouvintes[tipo] || []).slice().forEach((fn) => fn.call(this, ev));
  }
  click() { this.disparar('click'); }
  focus() { globalThis.document.activeElement = this; }
  blur() {}
  setSelectionRange() {}
  getBoundingClientRect() { return { left: 0, top: 0, right: 640, bottom: 320, width: 640, height: 320 }; }
  attachShadow() { this.shadowRoot = new Elemento('shadow-root'); this.shadowRoot.parentNode = this; return this.shadowRoot; }
  closest(sel) {
    const tags = sel.split(',').map((s) => s.trim().toUpperCase());
    let n = this;
    while (n && n.nodeType === 1) { if (tags.indexOf(n.tagName) >= 0) return n; n = n.parentNode; }
    return null;
  }
  get textContent() { return this.childNodes.map((n) => n.textContent).join(''); }
  set textContent(v) { this.replaceChildren(); if (v !== null && v !== undefined && v !== '') this.appendChild(new Texto(v)); }
  /** Todos os descendentes (elementos), em ordem de documento. */
  descendentes() { const out = []; const ir = (n) => { n.childNodes.forEach((f) => { if (f.nodeType === 1) { out.push(f); ir(f); } }); }; ir(this); return out; }
  querySelectorAll(sel) { return this.descendentes().filter((e) => casa(e, sel)); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
}

/** Seletores simples: tag, .classe, #id, [attr], [data-x], listas com vírgula e descendente com espaço (só o último termo é testado). */
function casa(el, seletor) {
  return seletor.split(',').some((parte) => {
    const termo = parte.trim().split(/\s+/).pop();
    const m = /^([a-zA-Z0-9-]*)((?:[.#][\w-]+|\[[^\]]+\])*)$/.exec(termo);
    if (!m) return false;
    if (m[1] && el.tagName.toUpperCase() !== m[1].toUpperCase()) return false;
    const resto = m[2].match(/[.#][\w-]+|\[[^\]]+\]/g) || [];
    return resto.every((r) => {
      if (r[0] === '.') return (' ' + el.className + ' ').indexOf(' ' + r.slice(1) + ' ') >= 0;
      if (r[0] === '#') return el.id === r.slice(1);
      const a = /^\[([\w-]+)(?:=["']?([^"'\]]*)["']?)?\]$/.exec(r);
      if (!a) return false;
      let valor = el.getAttribute(a[1]);
      if (valor === null && a[1].indexOf('data-') === 0) {
        const chave = a[1].slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase());
        valor = chave in el.dataset ? el.dataset[chave] : null;
      }
      return a[2] === undefined ? valor !== null : valor === a[2];
    });
  });
}

function instalar(opc) {
  opc = opc || {};
  const doc = {
    documentElement: new Elemento('html'),
    activeElement: null,
    title: '',
    readyState: 'complete',
    hidden: false,
    createElement: (t) => new Elemento(t),
    createElementNS: (ns, t) => new Elemento(t, ns),
    createTextNode: (t) => new Texto(t),
    addEventListener() {},
    getElementById(id) { return doc.documentElement.descendentes().filter((e) => e.id === id)[0] || null; },
    querySelectorAll(sel) { return doc.documentElement.querySelectorAll(sel); },
    querySelector(sel) { return doc.documentElement.querySelector(sel); },
  };
  doc.body = new Elemento('body');
  doc.documentElement.appendChild(doc.body);
  const palco = new Elemento('div'); palco.id = 'palco'; doc.body.appendChild(palco);
  const pe = new Elemento('div'); pe.id = 'trilho-pe'; doc.body.appendChild(pe);
  const memoria = {};
  const g = globalThis;
  g.document = doc;
  g.Node = No;
  g.location = { hash: opc.hash || '', href: 'file:///painel.html', origin: 'null', hostname: '' };
  g.localStorage = { getItem: (k) => (k in memoria ? memoria[k] : null), setItem: (k, v) => { memoria[k] = String(v); }, removeItem: (k) => { delete memoria[k]; } };
  g.requestAnimationFrame = (fn) => { fn(); return 0; };   // síncrono: os gráficos desenham na hora
  g.ResizeObserver = undefined;
  g.addEventListener = () => {};
  g.removeEventListener = () => {};
  g.scrollTo = () => {};
  g.scrollY = 0;
  g.innerWidth = 1280;
  g.innerHeight = 800;
  g.indexedDB = undefined;
  g.window = g;
  return doc;
}

/** Achata o que uma tela devolve em `corpo` (nó, lista, nulos) dentro de um elemento-raiz. */
function embrulhar(corpo) {
  const raiz = new Elemento('main');
  const pôr = (n) => { if (n === null || n === undefined || n === false || n === true) return; if (Array.isArray(n)) { n.forEach(pôr); return; } raiz.appendChild(n instanceof No ? n : new Texto(n)); };
  pôr(corpo);
  return raiz;
}

module.exports = { instalar, embrulhar, Elemento, Texto, No };
