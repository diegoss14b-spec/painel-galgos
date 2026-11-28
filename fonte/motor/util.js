/* Utilidades puras do motor (sem DOM): datas, odds, distâncias em corpos e estatística.
   Funcionam igual no navegador e no Node (testes). Tudo fica em G.util. */
(function (G) {
  'use strict';
  var u = {};

  // ---------- números e textos ----------
  /** Converte para número finito ou null ('' / null / 'N' / texto -> null). */
  u.num = function (v) {
    if (v === null || v === undefined || v === '') return null;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    var s = String(v).trim().replace(',', '.');
    if (s === '' || !/^[+-]?(\d+\.?\d*|\.\d+)$/.test(s)) return null;
    var n = Number(s);
    return isFinite(n) ? n : null;
  };
  /** Texto aparado; null/undefined viram ''. */
  u.txt = function (v) { return v === null || v === undefined ? '' : String(v).trim(); };
  /** Decodifica as poucas entidades HTML que aparecem nos dados (&frac12; &amp; ...) sem usar o DOM. */
  var ENT = { '&frac12;': '½', '&frac14;': '¼', '&frac34;': '¾', '&amp;': '&', '&nbsp;': ' ', '&quot;': '"', '&#39;': "'", '&apos;': "'", '&lt;': '<', '&gt;': '>' };
  u.semEntidades = function (v) {
    return u.txt(v).replace(/&(frac12|frac14|frac34|amp|nbsp|quot|#39|apos|lt|gt);?/g, function (m, nome) { return ENT['&' + nome + ';'] || m; });
  };
  u.clamp = function (x, a, b) { return Math.max(a, Math.min(b, x)); };

  // ---------- datas ----------
  var MES = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  /** '21Nov26' | '2Oct24' | '02Oct24' -> '2026-11-21'. Sem dia ('Jun24') -> dia 15. Inválido -> null. */
  u.dataCurta = function (v) {
    var s = u.txt(v);
    var m = /^(\d{1,2})?\s*([A-Za-z]{3})\s*(\d{2}|\d{4})$/.exec(s);
    if (!m) return null;
    var mes = MES[m[2].toLowerCase()];
    if (!mes) return null;
    var ano = Number(m[3]);
    if (ano < 100) ano += ano > 70 ? 1900 : 2000;
    var dia = m[1] ? Number(m[1]) : 15;
    if (dia < 1 || dia > 31) return null;
    var dt = new Date(Date.UTC(ano, mes - 1, dia));
    if (dt.getUTCFullYear() !== ano || dt.getUTCMonth() !== mes - 1 || dt.getUTCDate() !== dia) return null;
    return ano + '-' + p2(mes) + '-' + p2(dia);
  };
  /** Aceita 'YYYY-MM-DD', 'YYYY-MM-DD HH:MM[:SS]' ou formato curto do site; devolve 'YYYY-MM-DD' ou null. */
  u.dataIso = function (v) {
    var s = u.txt(v);
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    if (m) {
      var ano = +m[1], mes = +m[2], dia = +m[3];
      if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;
      var dt = new Date(Date.UTC(ano, mes - 1, dia));
      if (dt.getUTCFullYear() !== ano || dt.getUTCMonth() !== mes - 1 || dt.getUTCDate() !== dia) return null;
      return m[1] + '-' + m[2] + '-' + m[3];
    }
    return u.dataCurta(s);
  };
  /** Extrai 'HH:MM' de 'YYYY-MM-DD HH:MM', 'HH:MM' ou 'HH.MM'. */
  u.horaDe = function (v) {
    var m = /(\d{1,2})[:.](\d{2})(?::\d{2})?\s*$/.exec(u.txt(v));
    return m ? p2(Number(m[1])) + ':' + m[2] : null;
  };
  /** Dias entre duas datas ISO (b - a), inteiro. */
  u.diasEntre = function (a, b) {
    var da = Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10));
    var db = Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10));
    return Math.round((db - da) / 86400000);
  };
  /** Idade em meses (com fração) de um cão nascido em `nasc` na data `em` (ambas ISO). */
  u.idadeMeses = function (nasc, em) {
    if (!nasc || !em) return null;
    var d = u.diasEntre(nasc, em);
    return d < 0 ? null : d / 30.4375;
  };
  /** Deslocamento (minutos) do horário do Reino Unido/Irlanda em relação ao UTC num instante UTC (0 no inverno, 60 no verão). */
  var FMT_UK = null, FMT_UK_FALHOU = false;
  u.deslocUK = function (msUtc) {
    try {
      if (!FMT_UK && !FMT_UK_FALHOU) {
        FMT_UK = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
      }
      if (!FMT_UK) return u.horarioVeraoUK(msUtc) ? 60 : 0;
      var p = {};
      FMT_UK.formatToParts(new Date(msUtc)).forEach(function (x) { p[x.type] = x.value; });
      var comoUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute);
      return Math.round((comoUtc - msUtc) / 60000);
    } catch (e) {
      FMT_UK_FALHOU = true;
      return u.horarioVeraoUK(msUtc) ? 60 : 0;
    }
  };
  /** Regra do horário de verão britânico (último domingo de março, 01:00 UTC, ao último domingo de outubro, 01:00 UTC). */
  u.horarioVeraoUK = function (msUtc) {
    var d = new Date(msUtc), ano = d.getUTCFullYear();
    function ultimoDomingo(mes) { var x = new Date(Date.UTC(ano, mes + 1, 0, 1, 0)); x.setUTCDate(x.getUTCDate() - x.getUTCDay()); return x.getTime(); }
    return msUtc >= ultimoDomingo(2) && msUtc < ultimoDomingo(9);
  };
  /** Data e hora locais do Reino Unido ('YYYY-MM-DD', 'HH:MM') -> instante em ms UTC. */
  u.ukParaUtc = function (dataIso, hora) {
    if (!dataIso) return null;
    var h = /^(\d{1,2}):(\d{2})/.exec(hora || '00:00') || [0, '0', '00'];
    var chute = Date.UTC(+dataIso.slice(0, 4), +dataIso.slice(5, 7) - 1, +dataIso.slice(8, 10), +h[1], +h[2]);
    return chute - u.deslocUK(chute - 3600000) * 60000;
  };
  /** 'YYYY-MM-DD HH:MM' (hora do Reino Unido) -> ms UTC. */
  u.dataHoraUK = function (v) {
    var d = u.dataIso(v), h = u.horaDe(v);
    return d ? u.ukParaUtc(d, h || '00:00') : null;
  };

  // ---------- odds ----------
  /** '11/10F' | '5/2J' | 'EvsF' | '100/30' | '7/1' -> { num, den, dec, prob, fav, texto } ou null. dec = odd decimal. */
  u.odds = function (v) {
    var s = u.txt(v).replace(/\s+/g, '');
    if (!s) return null;
    var fav = /[0-9s](F|JF|J|CF|C)$/i.test(s);
    var corpo = s.replace(/(JF|CF|F|J|C)$/i, '');
    var num, den;
    if (/^(evs?|evens?)$/i.test(corpo)) { num = 1; den = 1; }
    else {
      var m = /^(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/.exec(corpo);
      if (!m) return null;
      num = Number(m[1]); den = Number(m[2]);
      if (!den) return null;
    }
    var dec = num / den + 1;
    return { num: num, den: den, dec: dec, prob: 1 / dec, fav: fav, texto: s };
  };

  // ---------- estatística ----------
  u.soma = function (xs) { var t = 0; for (var i = 0; i < xs.length; i++) t += xs[i]; return t; };
  u.media = function (xs) { return xs.length ? u.soma(xs) / xs.length : null; };
  u.mediana = function (xs) {
    if (!xs.length) return null;
    var o = xs.slice().sort(function (a, b) { return a - b; }), m = o.length >> 1;
    return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
  };
  u.desvio = function (xs) {
    if (xs.length < 2) return null;
    var m = u.media(xs), t = 0;
    for (var i = 0; i < xs.length; i++) t += (xs[i] - m) * (xs[i] - m);
    return Math.sqrt(t / (xs.length - 1));
  };
  /** Média ponderada; devolve null se a soma dos pesos for zero. */
  u.mediaPonderada = function (xs, ws) {
    var a = 0, b = 0;
    for (var i = 0; i < xs.length; i++) { a += xs[i] * ws[i]; b += ws[i]; }
    return b > 0 ? a / b : null;
  };
  /** Mediana ponderada (valor em que a soma dos pesos cruza a metade). */
  u.medianaPonderada = function (xs, ws) {
    if (!xs.length) return null;
    var pares = xs.map(function (x, i) { return [x, ws[i]]; }).sort(function (a, b) { return a[0] - b[0]; });
    var total = 0, i;
    for (i = 0; i < pares.length; i++) total += pares[i][1];
    if (total <= 0) return null;
    var acc = 0;
    for (i = 0; i < pares.length; i++) {
      acc += pares[i][1];
      if (acc >= total / 2) {
        if (acc === total / 2 && i + 1 < pares.length) return (pares[i][0] + pares[i + 1][0]) / 2;
        return pares[i][0];
      }
    }
    return pares[pares.length - 1][0];
  };
  /** Distribuição normal acumulada padrão Φ(z) (aproximação de Abramowitz-Stegun, erro < 1e-7). */
  u.phi = function (z) {
    var t = 1 / (1 + 0.2316419 * Math.abs(z));
    var d = 0.3989422804014327 * Math.exp(-z * z / 2);
    var p = d * t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
    return z >= 0 ? 1 - p : p;
  };
  /** Gerador pseudoaleatório determinístico (mulberry32) a partir de uma semente inteira. */
  u.aleatorio = function (semente) {
    var a = semente >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  /** Semente inteira estável a partir de um texto. */
  u.semente = function (texto) {
    var hsh = 2166136261;
    var s = String(texto);
    for (var i = 0; i < s.length; i++) { hsh ^= s.charCodeAt(i); hsh = Math.imul(hsh, 16777619); }
    return hsh >>> 0;
  };
  /** Amostrador normal padrão (Box-Muller) sobre um gerador uniforme. */
  u.normal = function (rnd) {
    var guardado = null;
    return function () {
      if (guardado !== null) { var g = guardado; guardado = null; return g; }
      var a = 0, b = 0;
      while (a === 0) a = rnd();
      b = rnd();
      var r = Math.sqrt(-2 * Math.log(a)), th = 6.283185307179586 * b;
      guardado = r * Math.sin(th);
      return r * Math.cos(th);
    };
  };

  G.util = u;
})(typeof window !== 'undefined' ? (window.G = window.G || {}) : (globalThis.G = globalThis.G || {}));
