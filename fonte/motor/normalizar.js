/* Normalizador e mescla do banco do painel.
   normalizar(): resposta bruta do site (captura) -> lote de registros no formato do contrato.
   mesclar():    junta um lote ao banco sem perder informação e devolve só o que mudou de verdade.
   Sem DOM e sem rede. O texto das capturas é dado, nunca instrução; dado ruim vira { vazio: true }, nunca exceção. */
(function (G) {
  'use strict';
  var u = G.util;
  G.motor = G.motor || {};

  // ---------- utilitários ----------
  var TEM = Object.prototype.hasOwnProperty;
  // hasOwnProperty: 'constructor' e afins existem em todo objeto e não podem passar por registro guardado
  function proprio(o, k) { return o !== null && typeof o === 'object' && TEM.call(o, k); }
  function ehObjeto(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
  function lista(v) { return Array.isArray(v) ? v : []; }
  function vazio(v) { return v === null || v === undefined || v === ''; }
  /** Na mescla, lista vazia também quer dizer "não sei". */
  function semValor(v) { return vazio(v) || (Array.isArray(v) && v.length === 0); }
  /** Texto aparado ou null (número vira texto; objeto, lista e booleano não são texto). */
  function texto(v) {
    if (typeof v === 'number') return isFinite(v) ? String(v) : null;
    if (typeof v !== 'string') return null;
    var s = v.trim();
    return s === '' ? null : s;
  }
  /** Id do site: só dígitos. Qualquer outra coisa é dado ruim (e não pode virar chave de objeto). */
  function lerId(v) {
    var s = texto(v);
    return s !== null && /^\d{1,12}$/.test(s) ? s : null;
  }
  /** Id aceito na mescla (lotes montados à mão podem usar ids livres); '__proto__' e chaves de Object.prototype nunca viram id. */
  function idLivre(v) {
    var s = texto(v);
    return s === null || s === '__proto__' || (s in Object.prototype) ? null : s;
  }
  /** Cópia independente: o banco nunca guarda referência a objeto do lote (ou de outro banco). */
  function clonar(v) {
    if (v === undefined) return null;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    if (v === null || typeof v !== 'object') return v;
    return JSON.parse(JSON.stringify(v));
  }
  function igual(a, b) {
    if (a === b) return true;
    if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
    return JSON.stringify(a) === JSON.stringify(b);
  }
  /** Ordem fixa entre dois valores diferentes: desempata sem depender de quem chegou primeiro. */
  function maior(a, b) {
    if (typeof a === 'number' && typeof b === 'number') return b > a ? b : a;
    var sa = typeof a === 'string' ? a : JSON.stringify(a), sb = typeof b === 'string' ? b : JSON.stringify(b);
    if (sa === sb) return typeof b > typeof a ? b : a;
    return sb > sa ? b : a;
  }
  /** Nota de uma grafia: mista vale mais, e quanto mais maiúsculas, mais cuidada ("O'Sullivan" > "O'sullivan");
      depois TUDO MAIÚSCULO (códigos como 'A10'); por último tudo minúsculo. */
  function notaDaCaixa(s) {
    var mai = 0, min = 0, i, c;
    for (i = 0; i < s.length; i++) { c = s.charAt(i); if (c !== c.toLowerCase()) mai++; else if (c !== c.toUpperCase()) min++; }
    return mai && min ? 1000 + mai : mai ? 500 : 0;
  }
  /** true quando o valor que chega deve entrar no lugar do guardado. */
  function entra(vs, vi, tsS, tsI) {
    if (semValor(vi)) return false;            // vazio nunca apaga
    if (semValor(vs)) return true;
    if (igual(vs, vi)) return false;
    // mesmo texto com outra caixa (o card escreve "J O'neill", o resultado "J O'Neill"): não é novidade, é grafia;
    // fica sempre a mesma, para o registro não ir e voltar a cada página capturada
    if (typeof vs === 'string' && typeof vi === 'string' && vs.toLowerCase() === vi.toLowerCase()) {
      return notaDaCaixa(vi) !== notaDaCaixa(vs) ? notaDaCaixa(vi) > notaDaCaixa(vs) : vi > vs;
    }
    if (tsI !== tsS) return tsI > tsS;         // os dois têm valor: vale a captura mais nova
    return maior(vs, vi) !== vs;               // mesma idade: critério fixo
  }
  /** Marca ligada: true, 1, 'Y', '1'. (Nenhuma captura traz uma marca de reserva/não corredor ligada no card.) */
  function verdade(v) { return v === true || v === 1 || (typeof v === 'string' && /^(y|yes|1|true)$/i.test(v.trim())); }
  function arred2(n) { return Math.round(n * 100) / 100; }
  /** Número maior que zero ou null: no site "0", "0.0" e "0.00" querem dizer "sem dado". */
  function positivo(v) { var n = u.num(v); return n !== null && n > 0 ? n : null; }
  function lerTrap(v) { var n = u.num(v); return n !== null && n >= 1 && n <= 6 && Math.floor(n) === n ? n : null; }
  function lerTrapAte(v, max) { var n = u.num(v); return n !== null && n >= 1 && n <= (max || 6) && Math.floor(n) === n ? n : null; }
  function ehAusObj(o) {
    if (!ehObjeto(o)) return false;
    return o.pais === 'AUS' || /^au:/i.test(String(o.pistaId || '')) || /^au:/i.test(String(o.id || '')) || /^au:/i.test(String(o.raceId || ''));
  }
  /** Distância em metros, inteira ('480m', '480' ou 480). */
  function lerDist(v) {
    var n = typeof v === 'string' ? positivo(v.replace(/\s*m\s*$/i, '')) : positivo(v);
    return n === null ? null : Math.round(n);
  }
  function lerData(v) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(texto(v) || '');
    if (!m || +m[2] < 1 || +m[2] > 12 || +m[3] < 1 || +m[3] > 31) return null;
    var dt = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    if (dt.getUTCFullYear() !== +m[1] || dt.getUTCMonth() !== +m[2] - 1 || dt.getUTCDate() !== +m[3]) return null;
    return m[1] + '-' + m[2] + '-' + m[3];
  }
  function lerHora(v) {
    var h = u.horaDe(texto(v) || ''), m = h ? /^(\d{2}):(\d{2})$/.exec(h) : null;
    return m && +m[1] < 24 && +m[2] < 60 ? h : null;
  }
  /** 'YYYY-MM-DD HH:MM' -> { data, hora } (hora de parede do Reino Unido, como o site mostra). */
  function dataHora(v) {
    var s = texto(v) || '', data = lerData(s);
    return { data: data, hora: data && s.length > 10 ? lerHora(s.slice(10)) : null };
  }
  // u.ukParaUtc consulta o fuso de Londres a cada chamada (caro); as mesmas datas e horas se repetem aos milhares
  var INICIOS = {}, nInicios = 0;
  function inicioDe(data, hora) {
    data = lerData(data); hora = lerHora(hora);
    if (!data || !hora) return null;           // sem hora não há instante: melhor null do que meia-noite inventada
    var k = data + ' ' + hora, ms;
    if (TEM.call(INICIOS, k)) return INICIOS[k];
    ms = u.ukParaUtc(data, hora);
    ms = typeof ms === 'number' && isFinite(ms) ? ms : null;
    if (++nInicios > 20000) { INICIOS = {}; nInicios = 1; }    // a memória não cresce sem limite
    INICIOS[k] = ms;
    return ms;
  }
  /** 'SHELBOURNE PARK' -> 'Shelbourne Park' (mesma grafia que o site usa nos cards). */
  function capitalizar(v) {
    var s = texto(v);
    if (s === null) return null;
    return s.toLowerCase().replace(/(^|[\s-])([a-zà-ÿ])/g, function (m, a, b) { return a + b.toUpperCase(); });
  }
  function lerPais(v) { var s = (texto(v) || '').toUpperCase(); return /^[A-Z]{2,3}$/.test(s) ? s : null; }
  function lerSexo(v) {
    var s = (texto(v) || '').toUpperCase();
    return s === 'D' || s === 'DOG' ? 'D' : s === 'B' || s === 'BITCH' ? 'B' : null;
  }
  function lerCor(v) { var s = texto(v); return s === null ? null : s.toUpperCase(); }
  /** 'F' plano | 'H' barreiras, a partir de 'F', 'Flat', 'Hurdles'... */
  function lerTipo(v) { var s = texto(v) || ''; return /^h/i.test(s) ? 'H' : /^f/i.test(s) ? 'F' : null; }
  /** Grade 'HP' = corrida de handicap (leitura dos analistas; nenhuma corrida HP foi capturada em card ou resultado). */
  function ehHandicap(grade) { return /^HP/i.test(grade); }
  /** goingType: 'N' -> 0, '+10' -> 10, -40 (número, só na ficha do cão) -> -40; ausente -> null. */
  function lerGoing(v) {
    if (typeof v === 'number') return isFinite(v) ? v : null;
    var s = texto(v);
    if (s === null) return null;
    return /^n$/i.test(s) ? 0 : u.num(s);
  }
  /** Metros de handicap. Nenhuma captura traz o campo preenchido: aceita número, 'Scr' (largada normal) e 'R3'. */
  function lerHandicap(v) {
    var s = texto(v), n = u.num(s), m;
    if (s === null || n !== null) return n;
    if (/^scr/i.test(s)) return 0;
    m = /\d+(?:\.\d+)?/.exec(s);
    return m ? Number(m[0]) : null;
  }
  /** '(Ssn 03Aug26)' -> '2026-08-03'. '(SsnSupp)' (cio suprimido) e '(Wlit ...)' (ninhada) não são data de cio. */
  function lerCio(v) {
    var m = /^\(\s*Ssn\s+(\d{1,2}\s*[A-Za-z]{3}\s*\d{2,4})\s*\)$/i.exec(texto(v) || '');
    return m ? u.dataCurta(m[1]) : null;
  }

  // distância batida: três grafias da mesma coisa ('11&frac12' no card, '11&frac12;' e '11 1/2' na ficha do cão)
  var FRACAO = { '1/2': '½', '1/4': '¼', '3/4': '¾' };
  var VALOR_FRACAO = { '½': 0.5, '¼': 0.25, '¾': 0.75 };
  var CURTAS = { shd: 0.125, hd: 0.25, nk: 0.375 };   // calibrado pelos tempos: 0,01 / 0,02 / 0,03 s a 0,08 s por corpo
  function lerBy(v) {
    var s = texto(v), m;
    if (s === null) return { txt: null, corpos: null };
    s = u.semEntidades(s).replace(/&frac\d*;?/g, '').replace(/\s+/g, ' ').trim();
    m = /^(?:(\d{1,3}) )?(1\/2|1\/4|3\/4)$/.exec(s);
    if (m) s = (m[1] || '') + FRACAO[m[2]];
    if (s === '') return { txt: null, corpos: null };
    m = /^(\d{1,3})?([¼½¾])?$/.exec(s);
    if (m) return { txt: s, corpos: Number(m[1] || 0) + (m[2] ? VALOR_FRACAO[m[2]] : 0) };
    if (proprio(CURTAS, s.toLowerCase())) return { txt: s.toLowerCase(), corpos: CURTAS[s.toLowerCase()] };
    return { txt: s, corpos: null };            // 'dist', 'dis' e grafias não previstas: sem número (não é zero)
  }
  /** Corpos acumulados -> texto no ¼ de corpo de baixo, que é como o site arredonda nos históricos. */
  function textoCorpos(n) {
    var q = Math.floor(n * 4 + 1e-9) / 4, inteiro = Math.floor(q), resto = q - inteiro;
    if (q === 0) return 'shd';
    if (q === 0.25) return 'hd';
    return (inteiro ? String(inteiro) : '') + (resto === 0.25 ? '¼' : resto === 0.5 ? '½' : resto === 0.75 ? '¾' : '');
  }
  function ordinal(n) { return n + (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'); }

  // ---------- moldes: todo registro sai com todas as chaves, sempre na mesma ordem ----------
  function moldeFontes() { return { lista: 0, card: 0, form: 0, stats: 0 }; }
  function moldeCorrida(id) {
    return { id: id, pistaId: null, pista: null, pais: null, data: null, hora: null, inicio: null, numero: null, titulo: null,
      grade: null, distancia: null, tipo: null, tipoDesc: null, handicap: null, premio: null, postPick: [], nap: null, statusTxt: null,
      corredores: [], stats: null, fontes: moldeFontes() };
  }
  function moldeCorredor(trap) {
    return { trap: trap, dogId: null, nome: null, vago: false, reserva: false, naoCorre: false, spPrev: null, spPrevDec: null,
      comentario: null, topSpeed: null, previsaoRP: null, formaCurta: null, treinador: null, semente: null, handicapM: null,
      brt: null, brtGrade: null, brtData: null };
  }
  function corredorVago(trap) { var c = moldeCorredor(trap); c.vago = true; return c; }
  function moldeCao(id) {
    return { id: id, nome: null, sexo: null, cor: null, nascimento: null, pai: null, mae: null, treinador: null, cio: null, completo: false, atualizado: 0 };
  }
  function moldeRun() {
    return { chave: null, raceId: null, data: null, hora: null, inicio: null, pistaId: null, pista: null, dist: null, estado: null,
      trap: null, split: null, curvas: '', pos: null, empate: false, posTxt: null, corpos: null, byTxt: null, outro: null,
      tempoVenc: null, going: null, peso: null, sp: '', spDec: null, fav: false, grade: null, calc: null, obs: null,
      trial: false, tipo: null, titulo: null, fonte: null };
  }
  function moldeResultado(id) {
    return { id: id, pistaId: null, pista: null, pais: null, data: null, hora: null, inicio: null, numero: null, grade: null, distancia: null,
      going: null, premio: null, titulo: null, tempoVenc: null, completo: false, ordem: [], naoCorreram: [], forecast: null, tricast: null };
  }
  function moldeLinha() {
    return { pos: null, trap: null, dogId: null, nome: null, sp: null, spDec: null, fav: false, calc: null, corposTxt: null, obs: null, obsAbrev: null, treinador: null };
  }
  function moldePista(id) { return { id: id, nome: null, abrev: null, pais: null }; }

  // =====================================================================================
  // NORMALIZAR
  // =====================================================================================

  var GENERICO = /^race\s*\d+$/i;                // 'Race 7': título automático; um nome de verdade vale mais

  // ---------- linhas de forma (histórico do cão) ----------
  /** Monta um Run. As três fontes passam por aqui para saírem com exatamente o mesmo formato. */
  function lerPistaRun(v) {
    var id = lerId(v);
    if (id) return id;
    var s = texto(v);
    return s !== null && /^rp:[a-z0-9-]+$/i.test(s) ? s.toLowerCase() : null;
  }
  function montarRun(x, fonte) {
    var dh = dataHora(x.quando), pistaId = lerPistaRun(x.pistaId);
    if (!dh.data || !dh.hora || !pistaId) return null;       // sem data, hora ou pista não há chave
    var marca = (texto(x.trialFlag) || '').toUpperCase(), mT = /^T(\d)?$/.exec(marca), cde = texto(x.tipoCde) || '';
    var trial = mT !== null || (marca === '' && /^\d$/.test(cde));
    var tamanho = mT && mT[1] ? Number(mT[1]) : (trial && /^\d$/.test(cde) ? Number(cde) : null);
    // a posição vem do TEXTO ('1st', '=3rd', 'NR'): o código rOutcomeId não é posição (18 = NR, 13 = '=3rd')
    var posBruto = texto(x.posTxt), mPos = /^(=)?([1-6])(?:st|nd|rd|th)$/i.exec(posBruto || '');
    var pos = mPos ? Number(mPos[2]) : null;
    var calc = positivo(x.calc), outro = texto(x.outro);
    var estado = /^nr$/i.test(posBruto || '') ? 'nr'
      : pos !== null ? (calc !== null ? 'correu' : 'semtempo')
        : trial && (tamanho === 1 || outro === 'Solo') ? 'solo'
          : (calc !== null ? 'correu' : 'semtempo');
    var by = x.byPronto || lerBy(x.by);
    var spTxt = texto(x.sp), od = spTxt ? u.odds(spTxt) : null;
    var r = moldeRun();
    r.chave = dh.data + ' ' + dh.hora + '|' + pistaId;        // nunca o raceId: em trial ele é da sessão e colide
    r.raceId = trial ? null : lerId(x.raceId);
    r.data = dh.data; r.hora = dh.hora; r.inicio = inicioDe(dh.data, dh.hora);
    r.pistaId = pistaId; r.pista = texto(x.pista); r.dist = lerDist(x.dist);
    r.estado = estado;
    r.trap = lerTrap(x.trap); r.split = positivo(x.split); r.curvas = texto(x.curvas) || '';
    r.pos = pos; r.empate = !!(mPos && mPos[1]); r.posTxt = posBruto;
    // quem terminou sem tempo traz margem sem sentido (ex.: '89'): fica o texto, some o número
    r.corpos = estado === 'semtempo' ? null : by.corpos; r.byTxt = by.txt;
    r.outro = outro;
    r.tempoVenc = positivo(x.tempoVenc); r.going = lerGoing(x.going); r.peso = positivo(x.peso);
    r.sp = spTxt || ''; r.spDec = od ? od.dec : null; r.fav = od ? od.fav === true : false;
    // a ficha do cão manda a grade de trial vazia; a aba Form manda 'T' (solo) ou 'T2'..'T4' (regra confere em 71/71)
    r.grade = texto(x.grade) || (trial ? (tamanho !== null && tamanho > 1 ? 'T' + tamanho : 'T') : null);
    r.calc = calc; r.obs = texto(x.obs);
    r.trial = trial;
    r.tipo = lerTipo(x.tipo) || 'F';                           // o site só marca barreiras; sem marca é corrida plana
    r.titulo = texto(x.titulo); r.fonte = fonte;
    return r;
  }
  function campo(l, a, b) { return vazio(l[a]) ? l[b] : l[a]; }
  /** Linha de forma -> Run. Aceita os nomes da ficha do cão (details.forms) e os da aba Form (form.dogs[].forms). */
  function runDeLinha(l, fonte) {
    if (!ehObjeto(l)) return null;
    return montarRun({
      quando: campo(l, 'raceTime', 'rFormDatetime'), pistaId: l.trackId, pista: campo(l, 'trackShortName', 'shortTracName'),
      dist: campo(l, 'distMetre', 'distanceTitle'), raceId: campo(l, 'rInstId', 'raceId'), trialFlag: l.trialFlag,
      tipoCde: campo(l, 'rTypeCde', 'typeCde'), tipo: campo(l, 'rTypeFlag', 'typeCde'), trap: campo(l, 'trapNum', 'trap'),
      split: campo(l, 'secTimeS', 'sectionalTime'), curvas: l.bndPos, posTxt: campo(l, 'rOutcomeDesc', 'outcomeDesc'),
      by: campo(l, 'rpDistDesc', 'by'), outro: campo(l, 'otherDTxt', 'otherDogName'),
      tempoVenc: l.winnersTimeS, going: l.goingType, peso: campo(l, 'dWeightKgs', 'weight'), sp: l.oddsDesc,
      grade: campo(l, 'rGradeCde', 'gradeCde'), calc: campo(l, 'calcRTimeS', 'calcRTimes'),
      obs: campo(l, 'closeUpCmnt', 'remarks'), titulo: l.raceTitle
    }, fonte);
  }

  /** Runs de uma lista de linhas do mesmo cão (a aba Form é o topo da lista da ficha, na mesma ordem).
      Trial vem sempre com hora 00:00: dois trials do cão no mesmo dia e pista teriam a mesma chave e um apagaria o
      outro. O segundo da lista passa a 00:01 (e assim por diante), nas duas fontes do mesmo jeito. */
  function runsDaLista(linhas, fonte, dogId, lote) {
    var usadas = {}, vistos = {};
    lista(linhas).forEach(function (l) {
      var run = runDeLinha(l, fonte), minuto = 0, retrato;
      if (!run) return;
      retrato = JSON.stringify(run);
      if (proprio(vistos, retrato)) return;                    // linha repetida em qualquer posição, não outro trial
      vistos[retrato] = true;
      while (run.trial && proprio(usadas, run.chave) && minuto < 59) {
        minuto++;
        run.hora = '00:' + (minuto < 10 ? '0' : '') + minuto;
        run.chave = run.data + ' ' + run.hora + '|' + run.pistaId;
        run.inicio = inicioDe(run.data, run.hora);
      }
      usadas[run.chave] = true;
      lote.runs.push({ dogId: dogId, run: run });
    });
  }

  // ---------- estatísticas da aba Stats (e do cabeçalho da ficha do cão) ----------
  /** v = vitórias, c = corridas. Só guarda as contagens: percentuais e barras do site são derivados. */
  function lerStats(b) {
    if (!ehObjeto(b)) return null;
    var porCao = {}, recentes = {}, tem = false;
    function vc(it) { var v = u.num(it.wins), c = u.num(it.total); return v === null || c === null || v < 0 || c < 0 ? null : { v: v, c: c }; }
    function grupo(arr, nome) {
      lista(arr).forEach(function (it) {
        if (!ehObjeto(it)) return;
        var t = lerTrap(it.num), x = vc(it);             // indexa por 'num': trap sem cão some da lista
        if (t === null || x === null) return;
        // dogId fica junto para a mescla saber de QUAL cão são os números (uma reserva pode entrar no trap depois)
        if (!porCao[t]) porCao[t] = { dogId: null, pista: null, trap: null, grade: null, trapGrade: null };
        porCao[t][nome] = x;
        if (lerId(it.dogId)) porCao[t].dogId = lerId(it.dogId);
        tem = true;
      });
    }
    grupo(b.dogPerformance, 'pista');
    grupo(b.trapRecord, 'trap');
    grupo(b.recordAtThisGrade, 'grade');
    // mesmo nome, dois sentidos: no card é trap+categoria (sem dogId); na ficha do cão é cópia do "neste trap" (com dogId)
    var ttr = lista(b.trapTrackRecords);
    grupo(ttr, ttr.some(function (it) { return ehObjeto(it) && !vazio(it.dogId); }) ? 'trap' : 'trapGrade');
    lista(b.recentTrapStats).forEach(function (it) {
      if (!ehObjeto(it)) return;
      var t = lerTrap(it.num), x = vc(it);
      if (t !== null && x !== null) { recentes[t] = x; tem = true; }
    });
    return tem ? { porCao: porCao, trapsRecentes: recentes } : null;
  }

  // ---------- (a) programação do dia e itens de corrida das páginas de resultado ----------
  /** Corrida parcial a partir de um item de corrida (programação e resultados usam os mesmos nomes de campo). */
  function corridaDeItem(c, id, pistaId, nomePista) {
    var p = moldeCorrida(id), dh = dataHora(campo(c, 'raceDate', 'rTime'));
    p.pistaId = lerId(c.trackId) || pistaId;
    p.pista = nomePista || capitalizar(c.trackName);
    p.pais = lerPais(c.country);
    p.data = dh.data; p.hora = dh.hora; p.inicio = inicioDe(dh.data, dh.hora);
    p.titulo = texto(c.raceTitle);
    p.grade = texto(c.raceGrade) || texto(c.gradeDescription);
    p.distancia = lerDist(c.distance);
    p.tipo = lerTipo(c.raceType);
    p.handicap = p.grade ? ehHandicap(p.grade) : null;
    p.premio = positivo(campo(c, 'prizeSterling', 'racePrize'));
    p.statusTxt = texto(c.raceStatus) || texto(c.status);
    return p;
  }
  function lerProgramacao(corpo, ts, lote) {
    lista(corpo.list.items).forEach(function (r) {
      if (!ehObjeto(r)) return;
      var pistaId = lerId(r.track_id), nome = texto(r.track), pais = null;
      // o número recomeça em cada reunião: a mesma pista pode ter duas no dia (manhã e noite)
      lista(r.races).forEach(function (c, j) {
        var id = ehObjeto(c) ? lerId(c.raceId) : null;
        if (!id) return;
        var p = corridaDeItem(c, id, pistaId, nome);
        p.numero = j + 1;
        p.fontes.lista = ts;
        lote.corridas.push(p);                           // corredores ficam []: a programação não diz quem corre
        pistaId = pistaId || p.pistaId; nome = nome || p.pista; pais = pais || p.pais;
      });
      if (pistaId && nome) lote.pistas.push({ id: pistaId, nome: nome, abrev: texto(r.trackShortName), pais: pais });
    });
  }

  // ---------- (b) card: cabeçalhos, card, form e stats ----------
  function corredorDe(d, trap, dogId, doCard) {
    var c = moldeCorredor(trap), spTxt = texto(d.forecast), od = spTxt ? u.odds(spTxt) : null, semente = (texto(d.wideYn) || '').toUpperCase();
    c.dogId = dogId; c.nome = texto(d.dogName);
    // na aba Form estes campos vêm "Y"/false para todos os cães: só o bloco card é ouvido.
    // Trap dado como vago num item que ainda traz o cão = o cão não corre (ele fica na lista, com a marca).
    c.reserva = doCard ? verdade(d.reserved) : false;
    c.naoCorre = doCard ? verdade(d.nonRunner) || verdade(d.isVacant) : false;
    c.spPrev = spTxt; c.spPrevDec = od ? od.dec : null;
    c.comentario = texto(d.forecastComment) || texto(d.spotlightComment);
    c.topSpeed = positivo(d.topSpeed);                   // "0" = sem índice
    c.previsaoRP = positivo(d.chanceOfWin);              // apesar do nome, é o TEMPO previsto em segundos
    c.formaCurta = texto(d.shortForm);
    c.treinador = texto(d.trainerName);
    c.semente = semente === 'W' || semente === 'M' ? semente : null;
    c.handicapM = lerHandicap(d.handicapMetre);
    c.brt = positivo(d.brt);                             // "0" e "" = sem tempo recente
    c.brtGrade = texto(d.bestTimeGrade);
    c.brtData = u.dataCurta(d.bestTimeGradeDate);
    return c;
  }
  function caoDoCard(d, dogId, ts) {
    var c = moldeCao(dogId);
    c.nome = texto(d.dogName); c.sexo = lerSexo(d.dogSex); c.cor = lerCor(d.dogColor);
    c.nascimento = u.dataCurta(d.dateOfBirth);
    c.pai = texto(d.sire); c.mae = texto(d.dam); c.treinador = texto(d.trainerName);
    c.cio = lerCio(d.dateOfSeason);
    c.atualizado = ts;
    return c;
  }
  /** Só preenche o que falta (card e form da MESMA resposta falando do mesmo cão). */
  function completar(a, b) {
    Object.keys(b).forEach(function (k) { if (vazio(a[k]) && !vazio(b[k])) a[k] = b[k]; });
    return a;
  }
  function posicaoNaLista(corridas, id) {
    for (var i = 0; i < corridas.length; i++) { if (ehObjeto(corridas[i]) && lerId(corridas[i].raceId) === id) return i; }
    return -1;
  }
  function lerPostPick(tit, abas) {
    var m = /^\s*([1-6])\s*-\s*([1-6])\s*-\s*([1-6])\s*(?:\(\s*(nap|nb)\s*\))?\s*$/i.exec(texto(tit && tit.postPick) || '');
    if (m) return { traps: [Number(m[1]), Number(m[2]), Number(m[3])], nap: (m[4] || '').toLowerCase() === 'nap' };   // napNum vem sempre vazio
    var a = abas ? [lerTrap(abas.selTrapNum), lerTrap(abas.dangerTrapNum), lerTrap(abas.fcastAltTrapNum)] : [];
    if (a.length === 3 && a[0] !== null && a[1] !== null && a[2] !== null) return { traps: a, nap: null };
    return { traps: [], nap: null };
  }
  function lerCard(corpo, p, ts, lote) {
    var cab = ehObjeto(corpo['card-header']) ? corpo['card-header'] : null;
    var tit = ehObjeto(corpo['card-title']) ? corpo['card-title'] : null;
    var abas = ehObjeto(corpo['card-tabs']) ? corpo['card-tabs'] : null;
    var bCard = ehObjeto(corpo.card) ? lista(corpo.card.dogs) : [];
    var bForm = ehObjeto(corpo.form) ? lista(corpo.form.dogs) : [];
    var bStats = ehObjeto(corpo.stats) ? corpo.stats : null;
    // há resposta só com o bloco card, sem cabeçalhos e sem track_id: aí o id vem dos parâmetros
    var id = (abas && lerId(abas.raceId)) || (cab && lerId(cab.raceId)) || lerId(p.race_id);
    if (!id || (!cab && !tit && !abas && !bCard.length && !bForm.length && !bStats)) return;
    var c = moldeCorrida(id), reuniao = null, pos = -1, k, r;

    // reunião: a chave de card-header.races é o id da sessão (courseId), não o da pista
    if (cab && ehObjeto(cab.races)) {
      var chaves = Object.keys(cab.races);
      for (k = 0; k < chaves.length && !reuniao; k++) {
        r = cab.races[chaves[k]];
        if (ehObjeto(r) && posicaoNaLista(lista(r.races), id) >= 0) reuniao = r;
      }
      if (!reuniao && chaves.length === 1 && ehObjeto(cab.races[chaves[0]])) reuniao = cab.races[chaves[0]];
      if (reuniao) pos = posicaoNaLista(lista(reuniao.races), id);
    }
    var primeiro = ehObjeto(bCard[0]) ? bCard[0] : ehObjeto(bForm[0]) ? bForm[0] : {};
    c.pistaId = (abas && lerId(abas.trackId)) || (reuniao && lerId(reuniao.track_id)) || lerId(p.track_id) || lerId(primeiro.trackId);
    c.pista = (reuniao && texto(reuniao.track)) || (abas && capitalizar(abas.trackName)) || (bStats && texto(bStats.trackName));
    c.pais = (abas && lerPais(abas.country)) || (cab && lerPais(cab.country));
    var dh = dataHora(abas && abas.raceDate), entrada = reuniao && pos >= 0 ? reuniao.races[pos] : null;
    c.data = dh.data || (abas && lerData(abas.raceDateDate)) || (entrada && lerData(entrada.raceDate)) || lerData(p.r_date);
    c.hora = dh.hora || (abas && lerHora(abas.raceDateTime)) || (entrada && lerHora(entrada.raceTime)) ||
      (tit && !vazio(tit.raceHour) && !vazio(tit.raceMin) ? lerHora(tit.raceHour + ':' + tit.raceMin) : null) || (bStats && lerHora(bStats.raceTime));
    c.inicio = inicioDe(c.data, c.hora);
    c.numero = pos >= 0 ? pos + 1 : null;
    // card-tabs traz o nome cadastrado (quase sempre vazio); card-title, o título de exibição ('Race 3')
    c.titulo = (abas && texto(abas.raceTitle)) || (tit && texto(tit.raceTitle));
    c.grade = (tit && texto(tit.raceGrade)) || (abas && texto(abas.raceGrade)) || (bStats && texto(bStats.raceGrade));
    c.distancia = (tit && lerDist(tit.distance)) || (abas && lerDist(abas.distance));
    c.tipoDesc = (tit && texto(tit.raceTypeDesc)) || (abas && texto(abas.typeDesc));
    c.tipo = lerTipo(c.tipoDesc);
    var pp = lerPostPick(tit, abas);
    c.postPick = pp.traps; c.nap = pp.traps.length ? pp.nap : null;
    // no card o status é o inteiro 0 para as mesmas corridas que a programação marca com 'O' (aberta)
    if (abas && !vazio(abas.raceStatus)) c.statusTxt = abas.raceStatus === 0 || abas.raceStatus === '0' ? 'O' : texto(abas.raceStatus);

    var porTrap = {}, comHandicap = false;
    function ler(dogs, doCard) {
      var n = 0;
      dogs.forEach(function (d) {
        var trap = ehObjeto(d) ? lerTrap(d.trapNum) : null;
        if (trap === null) return;
        var dogId = lerId(d.dogId);
        if (!dogId) return;                              // item sem cão: o trap fica para a regra da ausência
        var novo = corredorDe(d, trap, dogId, doCard);
        if (!porTrap[trap] || porTrap[trap].vago) porTrap[trap] = novo;
        else if (porTrap[trap].dogId === dogId) completar(porTrap[trap], novo);
        else return;                                     // dois cães no mesmo trap na mesma resposta: fica o primeiro
        n++;
        if (novo.handicapM !== null && novo.handicapM > 0) comHandicap = true;       // alguém larga com metros de vantagem
        lote.caes.push(caoDoCard(d, dogId, ts));
        if (!doCard) runsDaLista(d.forms, 'form', dogId, lote);
      });
      return n;
    }
    // bloco vindo sem nenhum cão não informa nada (não pode esvaziar a corrida)
    if (ler(bCard, true)) c.fontes.card = ts;
    if (ler(bForm, false)) c.fontes.form = ts;
    if (c.fontes.card || c.fontes.form) {
      // trap sem cão simplesmente não vem: a vaga é marcada pela ausência
      for (k = 1; k <= 6; k++) c.corredores.push(porTrap[k] || corredorVago(k));
    }
    c.handicap = comHandicap ? true : c.grade ? ehHandicap(c.grade) : null;
    c.stats = lerStats(bStats);
    if (c.stats) c.fontes.stats = ts;
    if (!cab && !tit && !abas && !c.fontes.card && !c.fontes.form && !c.stats) return;    // blocos presentes, mas sem nada dentro
    lote.corridas.push(c);
    if (c.pistaId && c.pista) lote.pistas.push({ id: c.pistaId, nome: c.pista, abrev: abas ? texto(abas.rpTrackShortName) : null, pais: c.pais });
  }

  // ---------- (c) ficha do cão ----------
  function lerDog(corpo, p, ts, lote) {
    var det = corpo.details, info = ehObjeto(det.dogInfo) ? det.dogInfo : {};
    var dogId = lerId(info.dogId) || lerId(p.dog_id);
    var linhas = Array.isArray(det.forms) ? det.forms : null;
    if (!dogId || (!linhas && !texto(info.dogName))) return;
    var cao = moldeCao(dogId);
    cao.nome = texto(info.dogName);
    cao.sexo = lerSexo(info.dogSex) || lerSexo(info.sexDescr);
    cao.cor = lerCor(info.dogColor);
    cao.nascimento = u.dataCurta(info.dateOfBirth);
    if (!cao.nascimento && positivo(info.yearOfBirth) && positivo(info.monthOfBirh) && positivo(info.dayOfBirth)) {
      // 'monthOfBirh' é a grafia do site
      cao.nascimento = lerData(info.yearOfBirth + '-' + ('0' + info.monthOfBirh).slice(-2) + '-' + ('0' + info.dayOfBirth).slice(-2));
    }
    cao.pai = texto(info.sireName); cao.mae = texto(info.damName);
    cao.completo = linhas !== null;                      // details.forms é a carreira inteira do cão
    cao.atualizado = ts;
    lote.caes.push(cao);
    runsDaLista(linhas, 'dog', dogId, lote);

    // O header NÃO é do cão: são as estatísticas da corrida de onde a ficha foi aberta (params.race_id), iguais às da
    // aba Stats menos a medida trap+categoria. Só aproveita quando o próprio cabeçalho confirma este cão no trap informado.
    var cab = corpo.header, raceId = lerId(p.race_id), trap = lerTrap(info.trapNum);
    var st = ehObjeto(cab) && raceId && trap !== null ? lerStats(cab) : null;
    if (st && st.porCao[trap] && st.porCao[trap].dogId === dogId) {
      var c = moldeCorrida(raceId);
      c.pista = texto(cab.trackName); c.grade = texto(cab.raceGrade);
      c.data = lerData(p.r_date); c.hora = lerHora(cab.raceTime);          // aqui a hora vem com ponto: '11.01'
      c.inicio = inicioDe(c.data, c.hora);
      c.handicap = c.grade ? ehHandicap(c.grade) : null;
      c.stats = st;                                      // fontes.stats continua 0: a aba Stats não foi capturada
      lote.corridas.push(c);
    }
  }

  // ---------- (d) resultados ----------
  var ORDEM_STATUS = { O: 0, P: 1, R: 2 };       // aberta < resultado provisório < resultado final
  function pesoStatus(s) { return proprio(ORDEM_STATUS, s) ? ORDEM_STATUS[s] : -1; }

  /** Lista de resultados do dia: só o índice de reuniões e corridas (nenhum cão, nenhum resultado). */
  function lerListaResultados(corpo, lote) {
    var grupos = corpo.meetings.tracks, melhor = {}, ordem = [];
    Object.keys(grupos).forEach(function (g) {
      // apesar do nome, grupo.races é a lista de REUNIÕES; grupos vazios nem trazem a chave
      lista(ehObjeto(grupos[g]) ? grupos[g].races : null).forEach(function (r) {
        if (!ehObjeto(r)) return;
        var ids = lista(r.racesIds).map(lerId), corridas = lista(r.races);
        var pistaId = lerId(r.track_id), nome = texto(r.track), pais = null;
        corridas.forEach(function (c, j) {
          var id = ehObjeto(c) ? lerId(c.raceId) : null;
          if (!id) return;
          var p = corridaDeItem(c, id, pistaId, nome), pos = ids.indexOf(id);
          p.numero = (pos >= 0 ? pos : j) + 1;
          pistaId = pistaId || p.pistaId; nome = nome || p.pista; pais = pais || p.pais;
          // a mesma corrida pode vir em duas "reuniões" (uma fantasma, sem resultado): fica a com resultado, depois a maior
          var cand = { p: p, s: pesoStatus(p.statusTxt), n: corridas.length };
          if (!proprio(melhor, id)) { melhor[id] = cand; ordem.push(id); }
          else if (cand.s > melhor[id].s || (cand.s === melhor[id].s && cand.n > melhor[id].n)) melhor[id] = cand;
        });
        if (pistaId && nome) lote.pistas.push({ id: pistaId, nome: nome, abrev: texto(r.trackShortName), pais: pais });
      });
    });
    ordem.forEach(function (id) { lote.corridas.push(melhor[id].p); });
  }

  function aposta(mapa, id, campos, campoValor) {
    var x = ehObjeto(mapa) && proprio(mapa, id) ? lista(mapa[id])[0] : null;
    if (!ehObjeto(x)) return null;
    var traps = campos.map(function (k) { return lerTrap(x[k]); }), valor = u.num(x[campoValor]);
    return valor === null || traps.indexOf(null) >= 0 ? null : { traps: traps, valor: valor };
  }
  /** Resultado de uma corrida. Linha "lite" = uma das 3 primeiras, com 9 campos vazios; "completa" = página da corrida. */
  function resultadoDe(parcial, c, linhas, pedida, L, ts, lote) {
    var r = moldeResultado(parcial.id);
    ['pistaId', 'pista', 'pais', 'data', 'hora', 'inicio', 'numero', 'grade', 'distancia', 'premio', 'titulo'].forEach(function (k) { r[k] = parcial[k]; });
    r.going = lerGoing(c.goTypeNum);
    var colocados = [], nCompletas = 0;
    linhas.forEach(function (l) {
      if (!ehObjeto(l)) return;
      var trap = lerTrap(l.trap), dogId = lerId(l.dogId);
      if (trap === null && !dogId) return;
      var bruto = texto(l.position) || texto(l.finalROutcomeId) || texto(l.status) || '';
      if (r.tempoVenc === null) r.tempoVenc = positivo(l.winnersTimeS);       // repetido em todas as linhas da corrida
      if (verdade(l.isNonRunner) || /^(n|nr)$/i.test(bruto)) { r.naoCorreram.push({ trap: trap, dogId: dogId, nome: texto(l.name) }); return; }
      var x = moldeLinha(), mPos = /^=?([1-6])=?$/.exec(bruto), fract = texto(l.fract), od = fract ? u.odds(fract) : null;
      var marca = (texto(l.favFlag) || '').toUpperCase(), cru = positivo(l.calcRTimeS);
      // código de colocação desconhecido (nunca visto): o cão correu, mas a ordem só guarda colocações conhecidas;
      // ele também não é "não corredor" — fica só entre os corredores da corrida, como quem chegou atrás
      if (!mPos) return;
      if (!/^(F|J|C|JF|CF)$/.test(marca)) marca = '';
      x.pos = Number(mPos[1]);
      x.trap = trap; x.dogId = dogId; x.nome = texto(l.name);
      // o SP sai como nos históricos ('11/10F'): fração + marca de favorito
      x.sp = fract ? fract + (od && od.fav ? '' : marca) : null;
      x.spDec = od ? od.dec : null;
      x.fav = marca !== '' || (od ? od.fav === true : false);
      // INFERÊNCIA dos analistas (1 corrida completa na amostra): o calcRTimeS do resultado NÃO vem ajustado pelo going
      // (o vencedor traz exatamente o tempo real). Somando going/100 ele fica comparável ao tempo calculado dos históricos.
      x.calc = cru === null ? null : (r.going === null ? cru : arred2(cru + r.going / 100));
      x.corposTxt = lerBy(l.rpDistDesc).txt;             // distância para o cão imediatamente à frente
      x.obs = texto(l.comment);
      x.obsAbrev = texto(l.withdrawreason);              // apesar do nome, é o comentário abreviado da corrida
      x.treinador = texto(l.trainer);
      var completa = cru !== null || !!(x.obs || x.obsAbrev || texto(l.dogSex) || texto(l.dogDateOfBirth) || texto(l.dogSire) || texto(l.dogDam) || texto(l.dogColor));
      if (completa) nCompletas++;
      colocados.push({ x: x, l: l, completa: completa, empate: bruto.indexOf('=') >= 0 });
    });
    if (!colocados.length && !r.naoCorreram.length) return null;
    colocados.sort(function (a, b) { return a.x.pos - b.x.pos || (a.x.trap || 0) - (b.x.trap || 0); });
    r.naoCorreram.sort(function (a, b) { return (a.trap || 0) - (b.trap || 0); });
    r.ordem = colocados.map(function (o) { return o.x; });
    // ordem inteira: a corrida pedida na página de corrida (linhas completas) ou mais de 3 colocados; a página da
    // reunião traz só os 3 primeiros de cada corrida
    r.completo = (pedida && nCompletas > 0) || colocados.length > 3;
    r.forecast = aposta(L.forecasts, r.id, ['forecast1st', 'forecast2nd'], 'forecastMoney');
    r.tricast = aposta(L.tricasts, r.id, ['tricast1st', 'tricast2nd', 'tricast3rd'], 'tricastMoney');

    // cada linha completa entra também no histórico do cão e atualiza a ficha dele
    var nomeVenc = null, segundo = null, acum = 0, sabe = true, contPos = {};
    colocados.forEach(function (o) {
      contPos[o.x.pos] = (contPos[o.x.pos] || 0) + 1;
      if (o.x.pos === 1 && nomeVenc === null) nomeVenc = o.x.nome;
      if (o.x.pos === 2 && segundo === null) segundo = o;
    });
    colocados.forEach(function (o) {
      var x = o.x, by, m, emp = o.empate || contPos[x.pos] > 1;
      if (x.pos === 1) by = !emp && segundo ? lerBy(segundo.l.rpDistDesc) : { txt: null, corpos: null };   // vencedor isolado: vantagem sobre o 2º
      else {
        // o histórico guarda a distância ACUMULADA até o vencedor; o resultado traz a distância para o cão da frente
        m = lerBy(o.l.rpDistDesc);
        if (sabe && m.corpos !== null) acum += m.corpos; else if (!emp || m.corpos !== null) sabe = false;
        by = sabe ? { corpos: acum, txt: x.pos === 2 ? m.txt : textoCorpos(acum) } : { txt: null, corpos: null };
      }
      if (!o.completa || !x.dogId || !r.data || !r.hora || !r.pistaId) return;
      var run = montarRun({
        quando: r.data + ' ' + r.hora, pistaId: r.pistaId, pista: r.pista,   // o resultado não traz a abreviação: vai o nome
        dist: r.distancia, raceId: r.id, trialFlag: 'NT', tipo: c.raceType, trap: x.trap, split: o.l.splitTime, curvas: null,
        posTxt: (emp ? '=' : '') + ordinal(x.pos), byPronto: by, outro: x.pos === 1 ? (!emp && segundo ? segundo.x.nome : null) : nomeVenc,
        tempoVenc: r.tempoVenc, going: r.going, peso: null, sp: x.sp, grade: r.grade, calc: x.calc, obs: x.obsAbrev,
        titulo: r.titulo && !GENERICO.test(r.titulo) ? r.titulo : null
      }, 'resultado');
      if (run) lote.runs.push({ dogId: x.dogId, run: run });
      var cao = moldeCao(x.dogId);
      cao.nome = x.nome; cao.sexo = lerSexo(o.l.dogSex); cao.cor = lerCor(o.l.dogColor);
      cao.nascimento = lerData(o.l.dogDateOfBirth);      // a "hora" desse campo é lixo (repete o número do mês)
      cao.pai = capitalizar(o.l.dogSire); cao.mae = capitalizar(o.l.dogDam);   // aqui vêm em maiúsculas; no card, capitalizados
      cao.treinador = x.treinador;
      cao.atualizado = ts;
      lote.caes.push(cao);
    });
    return r;
  }
  /** Página da reunião (3 primeiros de cada corrida) ou página da corrida (a pedida vem completa). */
  function lerResultadosReuniao(corpo, p, ts, lote) {
    var L = corpo.list, t = L.track;
    var pistaId = lerId(t.track_id) || lerId(p.track_id), nome = texto(t.track), pais = null;
    var ids = lista(t.racesIds).map(lerId), linhasPor = ehObjeto(t.results) ? t.results : {}, pedida = lerId(p.race_id);
    // percorre races[] (ordem de corrida). Nunca Object.keys(results): chaves numéricas saem em ordem de id, não de horário
    lista(t.races).forEach(function (c, j) {
      var id = ehObjeto(c) ? lerId(c.raceId) : null;
      if (!id) return;
      var parcial = corridaDeItem(c, id, pistaId, nome), pos = ids.indexOf(id);
      parcial.numero = (pos >= 0 ? pos : j) + 1;
      pistaId = pistaId || parcial.pistaId; nome = nome || parcial.pista; pais = pais || parcial.pais;
      lote.corridas.push(parcial);
      var res = resultadoDe(parcial, c, proprio(linhasPor, id) ? lista(linhasPor[id]) : [], id === pedida, L, ts, lote);
      if (res) lote.resultados.push(res);
    });
    if (pistaId && nome) lote.pistas.push({ id: pistaId, nome: nome, abrev: texto(t.trackShortName), pais: pais });
  }

  // =====================================================================================
  // NOVO SITE RACING POST (Next.js App Router / RSC flight stream)
  // =====================================================================================

  // Tabela canônica das pistas UK e Irlanda (preserva os ids numéricos históricos do Racing Post,
  // garantindo compatibilidade com bancos existentes, amostras e sincronização GBGB).
  var PISTAS_RP_LISTA = [
    { id: '2',  pais: 'GB',  slug: 'crayford',        nome: 'Crayford',        abrev: 'Cryfd',  aliases: ['crayford', 'cryfd'] },
    { id: '3',  pais: 'GB',  slug: 'swindon',         nome: 'Swindon',         abrev: 'Swndn',  aliases: ['swindon', 'swndn'] },
    { id: '4',  pais: 'GB',  slug: 'monmore',         nome: 'Monmore',         abrev: 'Monmr',  aliases: ['monmore', 'monmr', 'monmoregreen'] },
    { id: '5',  pais: 'GB',  slug: 'hove',            nome: 'Hove',            abrev: 'Hove',   aliases: ['hove', 'brightonhove', 'brighton'] },
    { id: '6',  pais: 'GB',  slug: 'newcastle',       nome: 'Newcastle',       abrev: 'Nwcst',  aliases: ['newcastle', 'nwcst', 'newc'] },
    { id: '7',  pais: 'GB',  slug: 'oxford',          nome: 'Oxford',          abrev: 'Oxfrd',  aliases: ['oxford', 'oxfrd'] },
    { id: '11', pais: 'GB',  slug: 'romford',         nome: 'Romford',         abrev: 'Romfd',  aliases: ['romford', 'romfd'] },
    { id: '12', pais: 'GB',  slug: 'perry-barr',      nome: 'Perry Barr',      abrev: 'PBarr',  aliases: ['perrybarr', 'pbarr'] },
    { id: '16', pais: 'GB',  slug: 'yarmouth',        nome: 'Yarmouth',        abrev: 'Yrmth',  aliases: ['yarmouth', 'yrmth', 'greatyarmouth'] },
    { id: '21', pais: 'IRE', slug: 'shelbourne-park', nome: 'Shelbourne Park', abrev: 'ShelPk', aliases: ['shelbournepark', 'shelbourne', 'shelb', 'shelpk'] },
    { id: '33', pais: 'GB',  slug: 'nottingham',      nome: 'Nottingham',      abrev: 'Notts',  aliases: ['nottingham', 'notts'] },
    { id: '34', pais: 'GB',  slug: 'sheffield',       nome: 'Sheffield',       abrev: 'Sheff',  aliases: ['sheffield', 'sheff'] },
    { id: '40', pais: 'IRE', slug: 'limerick',        nome: 'Limerick',        abrev: 'Limrk',  aliases: ['limerick', 'limrk'] },
    { id: '41', pais: 'IRE', slug: 'clonmel',         nome: 'Clonmel',         abrev: 'Clnml',  aliases: ['clonmel', 'clnml'] },
    { id: '42', pais: 'IRE', slug: 'cork',            nome: 'Cork',            abrev: 'Cork',   aliases: ['cork', 'curraheenpark', 'curraheen'] },
    { id: '45', pais: 'IRE', slug: 'dundalk',         nome: 'Dundalk',         abrev: 'Dndlk',  aliases: ['dundalk', 'dndlk'] },
    { id: '49', pais: 'IRE', slug: 'galway',          nome: 'Galway',          abrev: 'Galway', aliases: ['galway', 'glwy'] },
    { id: '50', pais: 'IRE', slug: 'kilkenny',        nome: 'Kilkenny',        abrev: 'Kilky',  aliases: ['kilkenny', 'kilky'] },
    { id: '51', pais: 'IRE', slug: 'lifford',         nome: 'Lifford',         abrev: 'Lffrd',  aliases: ['lifford', 'lffrd', 'liffrd'] },
    { id: '53', pais: 'IRE', slug: 'mullingar',       nome: 'Mullingar',       abrev: 'Mullg',  aliases: ['mullingar', 'mullg', 'mllgr'] },
    { id: '55', pais: 'IRE', slug: 'newbridge',       nome: 'Newbridge',       abrev: 'Nwbrdg', aliases: ['newbridge', 'nwbrdg'] },
    { id: '56', pais: 'IRE', slug: 'thurles',         nome: 'Thurles',         abrev: 'Thurl',  aliases: ['thurles', 'thurl'] },
    { id: '57', pais: 'IRE', slug: 'tralee',          nome: 'Tralee',          abrev: 'Trlee',  aliases: ['tralee', 'trlee', 'trale', 'kingdomgreyhoundstadium'] },
    { id: '58', pais: 'IRE', slug: 'waterford',       nome: 'Waterford',       abrev: 'Wtrfd',  aliases: ['waterford', 'wtrfd', 'wford', 'kilcohanpark'] },
    { id: '59', pais: 'IRE', slug: 'youghal',         nome: 'Youghal',         abrev: 'Youghl', aliases: ['youghal', 'youghl', 'yghl'] },
    { id: '61', pais: 'GB',  slug: 'sunderland',      nome: 'Sunderland',      abrev: 'Sland',  aliases: ['sunderland', 'sland'] },
    { id: '66', pais: 'GB',  slug: 'doncaster',       nome: 'Doncaster',       abrev: 'Donc',   aliases: ['doncaster', 'donc'] },
    { id: '68', pais: 'GB',  slug: 'henlow',          nome: 'Henlow',          abrev: 'Henlw',  aliases: ['henlow', 'henlw'] },
    { id: '69', pais: 'GB',  slug: 'harlow',          nome: 'Harlow',          abrev: 'Hrlw',   aliases: ['harlow', 'hrlw', 'harlw'] },
    { id: '70', pais: 'GB',  slug: 'central-park',    nome: 'Central Park',    abrev: 'CPark',  aliases: ['centralpark', 'cpark'] },
    { id: '73', pais: 'GB',  slug: 'valley',          nome: 'Valley',          abrev: 'Vlley',  aliases: ['valley', 'vlley', 'thevalley'] },
    { id: '76', pais: 'GB',  slug: 'kinsley',         nome: 'Kinsley',         abrev: 'Knsly',  aliases: ['kinsley', 'knsly'] },
    { id: '86', pais: 'GB',  slug: 'star-pelaw',      nome: 'Star Pelaw',      abrev: 'SPelw',  aliases: ['starpelaw', 'pelawgrange', 'pelaw', 'spelw'] },
    { id: '94', pais: 'GB',  slug: 'suffolk-downs',   nome: 'Suffolk Downs',   abrev: 'Sfflk',  aliases: ['suffolkdowns', 'sfflk'] },
    { id: '98', pais: 'GB',  slug: 'towcester',       nome: 'Towcester',       abrev: 'Towcs',  aliases: ['towcester', 'towcs'] },
    { id: '99', pais: 'GB',  slug: 'dunstall-park',   nome: 'Dunstall Park',   abrev: 'DunPk',  aliases: ['dunstallpark', 'dunpk', 'wolverhampton'] }
  ];
  var PISTA_RP_POR_CHAVE = Object.create(null);
  PISTAS_RP_LISTA.forEach(function (p) {
    p.aliases.forEach(function (a) { PISTA_RP_POR_CHAVE[a] = p; });
  });
  var PISTAS_IRE_EXTRAS = { enniscorthy: 1, drumbopark: 1, drumbo: 1, derry: 1, longford: 1, haroldscross: 1, ennis: 1 };

  function chavePista(v) { return String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, ''); }
  function slugDeTexto(v) { return String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
  function resolverPistaNext(nome, slug, abrev, paisHint) {
    var k1 = chavePista(slug), k2 = chavePista(nome), k3 = chavePista(abrev);
    var ach = (k1 && PISTA_RP_POR_CHAVE[k1]) || (k2 && PISTA_RP_POR_CHAVE[k2]) || (k3 && PISTA_RP_POR_CHAVE[k3]) || null;
    if (ach) {
      return { id: ach.id, nome: texto(nome) || ach.nome, abrev: texto(abrev) || ach.abrev, pais: lerPais(paisHint) || ach.pais, slug: slugDeTexto(slug) || ach.slug };
    }
    var s = slugDeTexto(slug || nome || abrev);
    if (!s) return null;
    var pais = lerPais(paisHint) || (PISTAS_IRE_EXTRAS[chavePista(s)] ? 'IRE' : 'GB');
    return { id: 'rp:' + s, nome: texto(nome) || capitalizar(s.replace(/-/g, ' ')) || s, abrev: texto(abrev) || null, pais: pais, slug: s };
  }

  var CORES_NEXT = {
    black: 'BK', blue: 'BE', brindle: 'BD', brindled: 'BD', fawn: 'F', white: 'W', red: 'R', dun: 'D',
    'white & black': 'WBK', 'black & white': 'BKW', 'white & blue': 'WBE', 'blue & white': 'BEW',
    'white & brindle': 'WBD', 'white & brindled': 'WBD', 'brindle & white': 'BDW', 'brindled & white': 'BDW',
    'white & fawn': 'WF', 'fawn & white': 'FW', 'dark brindle': 'DKBD', 'dark brindled': 'DKBD',
    'blue brindle': 'BEBD', 'blue brindled': 'BEBD', 'blue fawn': 'BEF', 'red brindle': 'RBD',
    'red fawn': 'RF', 'white & red': 'WR', 'red & white': 'RW', 'white & dark brindle': 'WDKBD'
  };
  function lerCorNext(v) {
    var s = texto(v);
    if (s === null) return null;
    var k = s.toLowerCase().replace(/\s+/g, ' ');
    if (proprio(CORES_NEXT, k)) return CORES_NEXT[k];
    return s.toUpperCase().replace(/\s+/g, '');
  }
  function lerPremioNext(v) {
    var s = texto(v);
    if (s === null) return null;
    var m = /[£€$]?\s*(\d[\d,]*(?:\.\d+)?)/.exec(s);
    return m ? positivo(m[1].replace(/,/g, '')) : null;
  }

  // ---------- parser RSC (Next.js App Router Flight Stream) ----------
  function parsearRsc(corpo) {
    var mapa = Object.create(null), linhas = String(corpo || '').split('\n'), i, l, idx, id, resto, tem = false;
    for (i = 0; i < linhas.length; i++) {
      l = linhas[i];
      if (!l) continue;
      idx = l.indexOf(':');
      if (idx <= 0 || idx > 12) continue;
      id = l.slice(0, idx);
      if (!/^[0-9a-f]+$/i.test(id)) continue;
      resto = l.slice(idx + 1);
      if (!resto || resto.charAt(0) === 'I' || resto.charAt(0) === 'H' || resto.indexOf('HL[') === 0) continue;
      try { mapa[id] = JSON.parse(resto); tem = true; } catch (e) {}
    }
    return tem ? mapa : null;
  }
  function resolverNo(no, mapa, prof) {
    if (no === null || no === undefined || prof > 36) return no;
    if (typeof no === 'string') {
      var m1 = /^\$L?([0-9a-f]+)$/i.exec(no);
      if (m1 && proprio(mapa, m1[1])) return resolverNo(mapa[m1[1]], mapa, prof + 1);
      var m2 = /^\$([0-9a-f]+):(.+)$/i.exec(no);
      if (m2 && proprio(mapa, m2[1])) {
        var cur = mapa[m2[1]], partes = m2[2].split(':'), j;
        for (j = 0; j < partes.length && cur !== null && cur !== undefined; j++) {
          if (Array.isArray(cur) && cur[0] === '$' && partes[j] === 'props') cur = cur[3];
          else if (typeof cur === 'object' && proprio(cur, partes[j])) cur = cur[partes[j]];
          else cur = null;
        }
        return resolverNo(cur, mapa, prof + 1);
      }
      return no;
    }
    return no;
  }
  function ehEl(no, tag) {
    return Array.isArray(no) && no[0] === '$' && typeof no[1] === 'string' && no.length >= 4 && ehObjeto(no[3]) && (!tag || no[1] === tag);
  }
  function extrairTexto(no, mapa, prof) {
    if (no === null || no === undefined || prof > 32) return '';
    no = resolverNo(no, mapa, prof);
    if (typeof no === 'string') return no === '$undefined' ? '' : no;
    if (typeof no === 'number') return isFinite(no) ? String(no) : '';
    if (Array.isArray(no)) {
      if (no[0] === '$' && typeof no[1] === 'string' && no.length >= 4 && ehObjeto(no[3])) {
        if (no[1] === 'svg' || no[1] === 'style' || no[1] === 'script') return '';
        if (typeof no[3].value === 'string' && no[3].children === undefined) return no[3].value;
        return extrairTexto(no[3].children, mapa, prof + 1);
      }
      var s = '', i;
      for (i = 0; i < no.length; i++) s += extrairTexto(no[i], mapa, prof + 1);
      return s;
    }
    return '';
  }
  function andarArvore(no, mapa, fn, prof, visitados) {
    if (no === null || no === undefined || prof > 36) return;
    if (typeof no === 'string') {
      var m = /^\$L?([0-9a-f]+)$/i.exec(no);
      if (m && proprio(mapa, m[1])) {
        if (visitados[m[1]]) return;
        visitados[m[1]] = 1;
        andarArvore(mapa[m[1]], mapa, fn, prof + 1, visitados);
        delete visitados[m[1]];
      }
      return;
    }
    if (Array.isArray(no)) {
      if (no[0] === '$' && typeof no[1] === 'string' && no.length >= 4 && ehObjeto(no[3])) {
        if (no[1] === 'svg' || no[1] === 'style' || no[1] === 'footer' || no[1] === 'iframe') return;
        if (fn(no) === false) return;
        andarArvore(no[3].children, mapa, fn, prof + 1, visitados);
        return;
      }
      for (var i = 0; i < no.length; i++) andarArvore(no[i], mapa, fn, prof + 1, visitados);
    }
  }
  function acharElementos(mapa, pred) {
    var res = [], vistos = Object.create(null);
    Object.keys(mapa).forEach(function (k) {
      if (k === '0') return;
      andarArvore(mapa[k], mapa, function (el) {
        if (pred(el) && res.indexOf(el) < 0) res.push(el);
      }, 0, vistos);
    });
    return res;
  }
  function acharElementosEm(raiz, mapa, pred) {
    var res = [];
    andarArvore(raiz, mapa, function (el) {
      if (pred(el)) res.push(el);
    }, 0, Object.create(null));
    return res;
  }
  function rotaDoRsc(mapa) {
    if (ehObjeto(mapa['0']) && Array.isArray(mapa['0'].c)) {
      var joined = mapa['0'].c.join('/').split('?')[0];
      if (joined && joined.charAt(0) === '/') return joined;
    }
    return null;
  }
  function extrairTrapEl(el, mapa) {
    var ach = acharElementosEm(el, mapa, function (n) { return typeof n[3]['aria-label'] === 'string' && /^Trap\s+[1-6]$/i.test(n[3]['aria-label']); })[0];
    if (ach) {
      var m = /^Trap\s+([1-6])$/i.exec(ach[3]['aria-label']);
      if (m) return Number(m[1]);
    }
    return null;
  }
  function extrairMetaSpans(raiz, mapa) {
    var meta = { numero: null, grade: null, distancia: null, premio: null, tipo: null };
    acharElementosEm(raiz, mapa, function (el) {
      if (el[1] !== 'span') return;
      var k = el[2], tit = el[3].title, txt = extrairTexto(el, mapa, 0).trim();
      if (k === 'race') {
        var mr = /Race\s+(\d+)/i.exec(txt);
        if (mr) meta.numero = Number(mr[1]);
      } else if (k === 'grade' || tit === 'Grade') {
        var g = texto(txt.replace(/^Grade\s+/i, ''));
        if (g) meta.grade = g;
      } else if (k === 'distance' || tit === 'Distance') {
        var ds = txt.replace(/^Distance\s+/i, '').trim();
        if (/\bH\b|hurdle/i.test(ds)) meta.tipo = 'H';
        var dm = /(\d{2,4})\s*m/i.exec(ds);
        if (dm) meta.distancia = lerDist(dm[1]);
      } else if (k === 'prize' || tit === 'Winner prize') {
        var pr = lerPremioNext(txt.replace(/^Winner\s+prize\s+/i, ''));
        if (pr !== null) meta.premio = pr;
      }
    });
    if (!meta.tipo && meta.grade && /^H\d/i.test(meta.grade)) meta.tipo = 'H';
    return meta;
  }
  function extrairJsonLd(mapa) {
    var out = null;
    Object.keys(mapa).forEach(function (k) {
      if (out) return;
      andarArvore(mapa[k], mapa, function (el) {
        if (out) return false;
        if (el[1] === 'script' && el[3].type === 'application/ld+json' && ehObjeto(el[3].dangerouslySetInnerHTML) && typeof el[3].dangerouslySetInnerHTML.__html === 'string') {
          try {
            var o = JSON.parse(el[3].dangerouslySetInnerHTML.__html);
            if (ehObjeto(o) && o['@type'] === 'SportsEvent') out = o;
          } catch (e) {}
        }
      }, 0, Object.create(null));
    });
    return out;
  }
  function extrairCabecalhoCorridaNext(mapa, dataRota, slugRota, raceId) {
    var info = { data: dataRota, hora: null, pistaNome: null, pistaSlug: slugRota, numero: null, grade: null, distancia: null, premio: null, tipo: 'F', titulo: null, postPick: [], nap: null, statusTxt: null };
    var navItems = null;
    // DiffusionProvider (date, track, time, startsAt), RaceTimesNavList (items), header spans, Post Pick
    Object.keys(mapa).forEach(function (k) {
      if (k === '0') return;
      andarArvore(mapa[k], mapa, function (el) {
        var p = el[3];
        if (typeof p.date === 'string' && typeof p.track === 'string' && typeof p.time === 'string' && typeof p.startsAt === 'string') {
          info.data = lerData(p.date) || info.data;
          info.hora = lerHora(p.time) || info.hora;
          if (!info.pistaNome) info.pistaNome = capitalizar(p.track);
        }
        if (Array.isArray(p.items) && p.currentRaceId !== undefined && p.trackName) {
          navItems = p.items;
          if (texto(p.trackName)) info.pistaNome = texto(p.trackName);
        }
        if (el[1] === 'ol' && typeof p['aria-label'] === 'string') {
          var mpp = /Post\s+pick:\s*traps\s+([1-6])\s*,\s*([1-6])\s*,\s*([1-6])/i.exec(p['aria-label']);
          if (mpp) info.postPick = [Number(mpp[1]), Number(mpp[2]), Number(mpp[3])];
        }
        if (el[1] === 'p' && !info.postPick.length) {
          var t = extrairTexto(el, mapa, 0);
          var mp2 = /Post\s+Pick:\s*([1-6])\s*-\s*([1-6])\s*-\s*([1-6])(?:\s*\(\s*(nap|nb)\s*\))?/i.exec(t);
          if (mp2) {
            info.postPick = [Number(mp2[1]), Number(mp2[2]), Number(mp2[3])];
            if (mp2[4]) info.nap = mp2[4].toLowerCase() === 'nap';
          }
        }
      }, 0, Object.create(null));
    });
    // Header metadata spans (race, grade, distance, prize)
    var headers = acharElementos(mapa, function (el) {
      return el[1] === 'header' && extrairTexto(el, mapa, 0).indexOf('Grade') >= 0;
    });
    var raizMeta = headers[0] || null;
    if (!raizMeta) {
      var h1s = acharElementos(mapa, function (el) { return el[1] === 'div' && acharElementosEm(el, mapa, function (x) { return x[1] === 'h1'; }).length > 0 && extrairTexto(el, mapa, 0).indexOf('Distance') >= 0; });
      raizMeta = h1s[h1s.length - 1] || null;
    }
    if (raizMeta) {
      var ms = extrairMetaSpans(raizMeta, mapa);
      if (ms.numero !== null) info.numero = ms.numero;
      if (ms.grade) info.grade = ms.grade;
      if (ms.distancia) info.distancia = ms.distancia;
      if (ms.premio !== null) info.premio = ms.premio;
      if (ms.tipo) info.tipo = ms.tipo;
      if (!info.hora || !info.pistaNome) {
        var h1 = acharElementosEm(raizMeta, mapa, function (el) { return el[1] === 'h1'; })[0];
        if (h1) {
          var th1 = extrairTexto(h1, mapa, 0).trim();
          var mh1 = /^(\d{2}:\d{2})\s+(.+)$/.exec(th1);
          if (mh1) {
            if (!info.hora) info.hora = lerHora(mh1[1]);
            if (!info.pistaNome) info.pistaNome = texto(mh1[2]);
          }
        }
      }
    }
    if (Array.isArray(navItems)) {
      for (var i = 0; i < navItems.length; i++) {
        if (ehObjeto(navItems[i]) && lerId(navItems[i].raceId) === raceId) {
          if (info.numero === null) info.numero = i + 1;
          if (!info.hora) info.hora = lerHora(navItems[i].off);
          if (navItems[i].state === 'result') info.statusTxt = 'R';
          else if (navItems[i].state === 'open') info.statusTxt = 'O';
          break;
        }
      }
    }
    var ld = extrairJsonLd(mapa);
    if (ld) {
      if (!info.pistaNome && ehObjeto(ld.location)) info.pistaNome = texto(ld.location.name);
      if (typeof ld.name === 'string') {
        var idxTr = ld.name.indexOf(' - ');
        if (idxTr > 0) info.titulo = texto(ld.name.slice(idxTr + 3));
      }
      if (!info.hora && typeof ld.startDate === 'string') {
        var msd = /T(\d{2}:\d{2})/.exec(ld.startDate);
        if (msd) info.hora = lerHora(msd[1]);
      }
    }
    return info;
  }
  function montarCorridaCabNext(raceId, info, lote) {
    var c = moldeCorrida(raceId);
    var pista = resolverPistaNext(info.pistaNome, info.pistaSlug, null, null);
    if (pista) {
      c.pistaId = pista.id; c.pista = pista.nome; c.pais = pista.pais;
      lote.pistas.push(pista);
    }
    c.data = lerData(info.data);
    c.hora = lerHora(info.hora);
    c.inicio = inicioDe(c.data, c.hora);
    c.numero = info.numero;
    c.titulo = info.titulo;
    c.grade = info.grade;
    c.distancia = info.distancia;
    c.tipo = info.tipo || (c.grade && /^H\d/i.test(c.grade) ? 'H' : 'F');
    c.tipoDesc = c.tipo === 'H' ? 'Hurdles' : 'Flat';
    c.handicap = c.grade ? ehHandicap(c.grade) : null;
    c.premio = info.premio;
    c.postPick = info.postPick || [];
    c.nap = c.postPick.length ? info.nap : null;
    c.statusTxt = info.statusTxt;
    return c;
  }

  // ---------- parser da tabela de histórico (aba Form e página do Galgo) ----------
  function lerTabelaFormaNext(tabela, mapa, fonte, dogId, lote) {
    var thead = acharElementosEm(tabela, mapa, function (el) { return el[1] === 'thead'; })[0];
    var tbody = acharElementosEm(tabela, mapa, function (el) { return el[1] === 'tbody'; })[0];
    if (!tbody) return 0;
    var cols = {};
    if (thead) {
      var ths = acharElementosEm(thead, mapa, function (el) { return el[1] === 'th'; });
      ths.forEach(function (th, idx) {
        var h = extrairTexto(th, mapa, 0).trim().toLowerCase();
        if (h === 'date' || h.indexOf('date') === 0) cols.date = idx;
        else if (h === 'track' || h.indexOf('track') === 0) cols.track = idx;
        else if (h === 'dist' || h === 'dis' || h.indexOf('dis') === 0) cols.dist = idx;
        else if (h === 'trp' || h === 'trap' || h.indexOf('trp') === 0) cols.trap = idx;
        else if (h === 'split' || h === 'sec' || h.indexOf('split') === 0 || h.indexOf('sec') === 0) cols.split = idx;
        else if (h === 'bends' || h.indexOf('bend') === 0) cols.bends = idx;
        else if (h === 'pos' || h === 'fin' || h.indexOf('fin') === 0 || h.indexOf('pos') === 0) cols.pos = idx;
        else if (h === 'by') cols.by = idx;
        else if (h === '1st/2nd' || h === 'win/sec' || h.indexOf('win/sec') >= 0 || h.indexOf('1st/2nd') >= 0) cols.other = idx;
        else if (h === 'remarks' || h.indexOf('remark') === 0) cols.remarks = idx;
        else if (h === 'wntm' || h === 'wttm' || h.indexOf('wntm') === 0 || h.indexOf('wttm') === 0) cols.wntm = idx;
        else if (h === 'gng' || h === 'going' || h.indexOf('gng') === 0) cols.gng = idx;
        else if (h === 'wght' || h === 'weight' || h.indexOf('wght') === 0) cols.wght = idx;
        else if (h === 'sp') cols.sp = idx;
        else if (h === 'grade' || h === 'grd' || h.indexOf('grd') === 0 || h.indexOf('grade') === 0) cols.grade = idx;
        else if (h === 'caltm' || h.indexOf('caltm') === 0) cols.caltm = idx;
      });
    }
    if (cols.date === undefined) {
      cols = { date: 0, track: 1, dist: 2, trap: 3, split: 4, bends: 5, pos: 6, by: 7, other: 8, remarks: 9, wntm: 10, gng: 11, wght: 12, sp: 13, grade: 14, caltm: 15 };
    }
    var trs = acharElementosEm(tbody, mapa, function (el) { return el[1] === 'tr'; });
    var usadas = {}, vistos = {}, n = 0;
    trs.forEach(function (tr) {
      var tds = acharElementosEm(tr, mapa, function (el) { return el[1] === 'td'; });
      if (tds.length < 14) return;
      function cel(i) { return i !== undefined && tds[i] ? tds[i] : null; }
      function txt(i) { var td = cel(i); return td ? extrairTexto(td, mapa, 0).trim() : ''; }

      var tdDate = cel(cols.date), dataStr = txt(cols.date), data = null, slugLink = null, raceId = null;
      if (tdDate) {
        var linkRes = acharElementosEm(tdDate, mapa, function (el) { return typeof el[3].href === 'string' && el[3].href.indexOf('/results/') === 0; })[0];
        if (linkRes) {
          var mr = /^\/results\/(\d{4}-\d{2}-\d{2})\/([^\/?#]+)\/(\d+)/.exec(linkRes[3].href);
          if (mr) { data = lerData(mr[1]); slugLink = mr[2]; raceId = lerId(mr[3]); }
        }
      }
      if (!data) data = u.dataCurta(dataStr) || lerData(dataStr);
      if (!data) {
        var mDtResp = /(\d{1,2}\s+[A-Za-z]{3}\s+\d{4})/.exec(dataStr);
        if (mDtResp) data = u.dataCurta(mDtResp[1]);
      }
      if (!data) return;

      var tdTrack = cel(cols.track);
      var trackRaw = txt(cols.track);
      var ehTrialTrack = /\(T\)/i.test(trackRaw);
      var abrevTrack = texto(trackRaw.replace(/\s*\(T\)\s*/gi, ''));
      var titleTrack = tdTrack ? texto(tdTrack[3].title) : null;
      var pista = resolverPistaNext(titleTrack, slugLink, abrevTrack, null);
      if (!pista) return;

      var distRaw = txt(cols.dist);
      var grade = texto(txt(cols.grade));
      var trKey = typeof tr[2] === 'string' ? tr[2] : '';
      var ehTrial = ehTrialTrack || /^T\d*$/i.test(grade || '') || /^trial-/i.test(trKey);
      var trialFlag = ehTrial ? (grade && /^T\d$/i.test(grade) ? grade.toUpperCase() : 'T') : 'NT';
      var tipo = /\bH\b|hurdle/i.test(distRaw) || (grade && /^H\d/i.test(grade)) ? 'H' : 'F';

      var run = montarRun({
        quando: data + ' 00:00',
        pistaId: pista.id,
        pista: abrevTrack || pista.abrev || pista.nome,
        dist: distRaw.replace(/\s*H\s*$/i, ''),
        raceId: ehTrial ? null : raceId,
        trialFlag: trialFlag,
        tipoCde: tipo,
        tipo: tipo,
        trap: txt(cols.trap),
        split: txt(cols.split),
        curvas: txt(cols.bends),
        posTxt: txt(cols.pos),
        by: txt(cols.by),
        outro: txt(cols.other),
        tempoVenc: txt(cols.wntm),
        going: txt(cols.gng),
        peso: txt(cols.wght),
        sp: txt(cols.sp),
        grade: grade,
        calc: txt(cols.caltm),
        obs: txt(cols.remarks),
        titulo: null
      }, fonte);
      if (!run) return;
      var retrato = JSON.stringify(run);
      if (proprio(vistos, retrato)) return;
      vistos[retrato] = true;
      var minuto = 0;
      while (run.trial && proprio(usadas, run.chave) && minuto < 59) {
        minuto++;
        run.hora = '00:' + (minuto < 10 ? '0' : '') + minuto;
        run.chave = run.data + ' ' + run.hora + '|' + run.pistaId;
        run.inicio = inicioDe(run.data, run.hora);
      }
      usadas[run.chave] = true;
      lote.runs.push({ dogId: dogId, run: run });
      n++;
    });
    return n;
  }

  /** Lê linhas de carreira/forma quando o novo site do Racing Post envia `props.lines` em JSON (componente cliente). */
  function lerLinhasFormaPropsNext(lines, fonte, dogId, lote) {
    if (!Array.isArray(lines) || !lines.length) return 0;
    var n = 0, usadas = {}, vistos = {};
    lines.forEach(function (li) {
      if (!ehObjeto(li)) return;
      var data = null, slugLink = null, raceId = lerId(li.raceId);
      if (typeof li.resultPath === 'string') {
        var mr = /^\/results\/(\d{4}-\d{2}-\d{2})\/([^\/?#]+)\/(\d+)/.exec(li.resultPath);
        if (mr) {
          data = lerData(mr[1]);
          slugLink = mr[2];
          if (!raceId) raceId = lerId(mr[3]);
        }
      }
      if (!data && typeof li.date === 'string') {
        data = u.dataCurta(li.date) || lerData(li.date);
        if (!data) {
          var mDt = /(\d{1,2}\s+[A-Za-z]{3}\s+\d{4})/.exec(li.date);
          if (mDt) data = u.dataCurta(mDt[1]);
        }
      }
      if (!data) return;

      var trackRaw = typeof li.track === 'string' ? li.track : '';
      var ehTrialTrack = /\(T\)/i.test(trackRaw);
      var abrevTrack = texto(trackRaw.replace(/\s*\(T\)\s*/gi, ''));
      var titleTrack = texto(li.trackFull) || null;
      var pista = resolverPistaNext(titleTrack, slugLink, abrevTrack, null);
      if (!pista) return;

      var grade = texto(li.grade);
      var outro = ehObjeto(li.otherDog) ? texto(li.otherDog.name) : texto(li.otherDog);
      var ehTrial = ehTrialTrack || /^T\d*$/i.test(grade || '') || outro === 'Solo';
      var trialFlag = ehTrial ? (grade && /^T\d$/i.test(grade) ? grade.toUpperCase() : 'T') : 'NT';
      var distStr = li.distance !== null && li.distance !== undefined ? String(li.distance) : '';
      var tipo = li.hurdle === true || /\bH\b|hurdle/i.test(distStr) || (grade && /^H\d/i.test(grade)) ? 'H' : 'F';

      var run = montarRun({
        quando: data + ' 00:00',
        pistaId: pista.id,
        pista: abrevTrack || pista.abrev || pista.nome,
        dist: distStr.replace(/\s*H\s*$/i, ''),
        raceId: ehTrial ? null : raceId,
        trialFlag: trialFlag,
        tipoCde: tipo,
        tipo: tipo,
        trap: li.trap,
        split: li.sectional,
        curvas: li.bends,
        posTxt: li.position,
        by: li.beaten,
        outro: outro,
        tempoVenc: li.winnersTime,
        going: li.going,
        peso: li.weight,
        sp: li.sp,
        grade: grade,
        calc: li.time,
        obs: li.comment,
        titulo: texto(li.title)
      }, fonte);
      if (!run) return;
      var retrato = JSON.stringify(run);
      if (proprio(vistos, retrato)) return;
      vistos[retrato] = true;
      var minuto = 0;
      while (run.trial && proprio(usadas, run.chave) && minuto < 59) {
        minuto++;
        run.hora = '00:' + (minuto < 10 ? '0' : '') + minuto;
        run.chave = run.data + ' ' + run.hora + '|' + run.pistaId;
        run.inicio = inicioDe(run.data, run.hora);
      }
      usadas[run.chave] = true;
      lote.runs.push({ dogId: dogId, run: run });
      n++;
    });
    return n;
  }

  // ---------- (N1) /racecards/YYYY-MM-DD ----------
  function lerNextRacecardsDia(mapa, dataRota, ts, lote) {
    var porId = Object.create(null), ordem = [], pistasVistas = Object.create(null);
    function regPista(p) {
      if (p && !pistasVistas[p.id]) { pistasVistas[p.id] = 1; lote.pistas.push(p); }
    }
    function obter(id, data, slug, nome, pais) {
      if (!proprio(porId, id)) {
        var c = moldeCorrida(id);
        c.data = lerData(data) || dataRota;
        c.fontes.lista = ts;
        porId[id] = c;
        ordem.push(id);
      }
      var x = porId[id];
      var p = resolverPistaNext(nome, slug, null, pais);
      if (p) {
        if (!x.pistaId) x.pistaId = p.id;
        if (!x.pista) x.pista = p.nome;
        if (!x.pais || pais === 'IRE') x.pais = p.pais;
        regPista(p);
      }
      return x;
    }

    // 1. Seções por reunião (pgr, sis, irish)
    var secsMeet = acharElementos(mapa, function (el) {
      return el[1] === 'section' && (el[2] === 'pgr' || el[2] === 'sis' || el[2] === 'irish');
    });
    secsMeet.forEach(function (sec) {
      var paisSec = sec[2] === 'irish' ? 'IRE' : 'GB';
      var ulsTop = acharElementosEm(sec, mapa, function (el) { return el[1] === 'li' && typeof el[2] === 'string' && /-(pgr|sis|irish)$/i.test(el[2]); });
      ulsTop.forEach(function (meetLi) {
        var linkPista = acharElementosEm(meetLi, mapa, function (el) {
          return typeof el[3].href === 'string' && /^\/racecards\/\d{4}-\d{2}-\d{2}\/[^\/?#]+$/.test(el[3].href);
        })[0];
        if (!linkPista) return;
        var mp = /^\/racecards\/(\d{4}-\d{2}-\d{2})\/([^\/?#]+)$/.exec(linkPista[3].href);
        if (!mp) return;
        var nomePista = texto(extrairTexto(linkPista, mapa, 0));
        var raceLis = acharElementosEm(meetLi, mapa, function (el) { return el[1] === 'li' && lerId(el[2]) !== null; });
        raceLis.forEach(function (rli, idx) {
          var id = lerId(rli[2]);
          var a = acharElementosEm(rli, mapa, function (el) { return typeof el[3].href === 'string' && /\/(racecards|results)\//.test(el[3].href); })[0];
          var href = a ? a[3].href : '';
          var hora = lerHora(extrairTexto(a || rli, mapa, 0));
          var c = obter(id, mp[1], mp[2], nomePista, paisSec);
          if (hora && !c.hora) { c.hora = hora; c.inicio = inicioDe(c.data, c.hora); }
          if (c.numero === null) c.numero = idx + 1;
          c.statusTxt = href.indexOf('/results/') === 0 ? 'R' : (c.statusTxt || 'O');
        });
      });
    });

    // 2. Seção por horário (by-time) — traz grade, distância, prêmio e número de cada corrida
    var secTempo = acharElementos(mapa, function (el) { return el[1] === 'section' && el[3]['aria-labelledby'] === 'by-time'; })[0];
    if (secTempo) {
      var lis = acharElementosEm(secTempo, mapa, function (el) { return el[1] === 'li' && lerId(el[2]) !== null; });
      lis.forEach(function (li) {
        var id = lerId(li[2]);
        var aCorrida = acharElementosEm(li, mapa, function (el) { return typeof el[3].href === 'string' && /^\/(racecards|results)\/\d{4}-\d{2}-\d{2}\/[^\/?#]+\/\d+/.test(el[3].href); })[0];
        if (!aCorrida) return;
        var mc = /^\/(racecards|results)\/(\d{4}-\d{2}-\d{2})\/([^\/?#]+)\/(\d+)/.exec(aCorrida[3].href);
        if (!mc) return;
        var aPista = acharElementosEm(li, mapa, function (el) { return typeof el[3].href === 'string' && /^\/racecards\/\d{4}-\d{2}-\d{2}\/[^\/?#]+$/.test(el[3].href); })[0];
        var nomePista = aPista ? texto(extrairTexto(aPista, mapa, 0)) : null;
        var c = obter(id, mc[2], mc[3], nomePista, null);
        var strong = acharElementosEm(li, mapa, function (el) { return el[1] === 'strong'; })[0];
        var hora = strong ? lerHora(extrairTexto(strong, mapa, 0)) : null;
        if (hora) { c.hora = hora; c.inicio = inicioDe(c.data, c.hora); }
        var txtLi = extrairTexto(li, mapa, 0);
        var mNum = /Race\s+(\d+)/i.exec(txtLi);
        if (mNum) c.numero = Number(mNum[1]);
        var ms = extrairMetaSpans(li, mapa);
        if (ms.grade) { c.grade = ms.grade; c.handicap = ehHandicap(c.grade); }
        if (ms.distancia) c.distancia = ms.distancia;
        if (ms.premio !== null) c.premio = ms.premio;
        c.tipo = ms.tipo || (c.grade && /^H\d/i.test(c.grade) ? 'H' : 'F');
        c.statusTxt = mc[1] === 'results' ? 'R' : (c.statusTxt || 'O');
      });
    }

    ordem.forEach(function (id) { lote.corridas.push(porId[id]); });
  }

  // ---------- (N2) /racecards/YYYY-MM-DD/<slug> ----------
  function lerNextRacecardsReuniao(mapa, dataRota, slugRota, ts, lote) {
    var h1 = acharElementos(mapa, function (el) { return el[1] === 'h1'; })[0];
    var nomePista = h1 ? texto(extrairTexto(h1, mapa, 0).replace(/\s*Racecards\s*$/i, '')) : null;
    var pista = resolverPistaNext(nomePista, slugRota, null, null);
    var listaObj = null;
    Object.keys(mapa).forEach(function (k) {
      if (listaObj) return;
      andarArvore(mapa[k], mapa, function (el) {
        if (listaObj) return false;
        if (Array.isArray(el[3].races) && el[3].races.length && ehObjeto(el[3].races[0]) && el[3].races[0].raceId !== undefined) {
          listaObj = el[3];
        }
      }, 0, Object.create(null));
    });
    if (!listaObj) return;
    if (pista) lote.pistas.push(pista);
    var dataBase = lerData(listaObj.date) || dataRota;
    listaObj.races.forEach(function (r, idx) {
      if (!ehObjeto(r)) return;
      var id = lerId(r.raceId);
      if (!id) return;
      var c = moldeCorrida(id);
      if (pista) { c.pistaId = pista.id; c.pista = pista.nome; c.pais = pista.pais; }
      c.data = dataBase;
      c.hora = lerHora(r.time);
      c.inicio = inicioDe(c.data, c.hora);
      c.numero = positivo(r.number) || (idx + 1);
      c.titulo = texto(r.title);
      c.grade = texto(r.grade);
      c.distancia = lerDist(r.distance);
      c.tipo = c.grade && /^H\d/i.test(c.grade) ? 'H' : 'F';
      c.handicap = c.grade ? ehHandicap(c.grade) : null;
      c.premio = lerPremioNext(r.prize);
      c.statusTxt = r.state === 'result' ? 'R' : 'O';
      if (ehObjeto(r.postPick) && Array.isArray(r.postPick.forecast)) {
        var traps = r.postPick.forecast.map(lerTrap).filter(function (t) { return t !== null; });
        if (traps.length) { c.postPick = traps; c.nap = r.postPick.nap === true; }
      }
      c.fontes.lista = ts;
      lote.corridas.push(c);
    });
  }

  // ---------- (N3) /racecards/YYYY-MM-DD/<slug>/<raceId> (Card) ----------
  function lerNextCard(mapa, dataRota, slugRota, raceId, ts, lote) {
    var info = extrairCabecalhoCorridaNext(mapa, dataRota, slugRota, raceId);
    var cardProps = null;
    Object.keys(mapa).forEach(function (k) {
      if (cardProps) return;
      andarArvore(mapa[k], mapa, function (el) {
        if (cardProps) return false;
        if (Array.isArray(el[3].runners) && el[3].runners.length && ehObjeto(el[3].runners[0]) && el[3].runners[0].trap !== undefined) {
          cardProps = el[3];
        }
      }, 0, Object.create(null));
    });
    if (!cardProps) return;
    if (texto(cardProps.trackName)) info.pistaNome = texto(cardProps.trackName);
    var c = montarCorridaCabNext(raceId, info, lote);
    var porTrap = {}, comHandicap = false, nCaes = 0;
    cardProps.runners.forEach(function (d) {
      if (!ehObjeto(d)) return;
      var trap = lerTrap(d.trap);
      if (trap === null) return;
      var dogId = lerId(d.dogId);
      if (verdade(d.vacant) || !dogId) {
        porTrap[trap] = corredorVago(trap);
        return;
      }
      var cr = moldeCorredor(trap), spTxt = texto(d.forecast), od = spTxt ? u.odds(spTxt) : null;
      var sem = (texto(d.seeding) || '').toUpperCase();
      cr.dogId = dogId;
      cr.nome = texto(d.dogName);
      cr.reserva = verdade(d.reserve);
      cr.naoCorre = verdade(d.nonRunner);
      cr.spPrev = spTxt; cr.spPrevDec = od ? od.dec : null;
      cr.comentario = texto(d.spotlight);
      cr.topSpeed = positivo(d.topspeed);
      cr.formaCurta = texto(d.form);
      cr.treinador = texto(d.trainer);
      cr.semente = sem === 'W' || sem === 'WIDE' ? 'W' : sem === 'M' || sem === 'MIDDLE' ? 'M' : null;
      cr.handicapM = lerHandicap(d.handicap);
      cr.brt = positivo(d.bestTime);
      if (cr.handicapM !== null && cr.handicapM > 0) comHandicap = true;
      porTrap[trap] = cr;
      nCaes++;
      var cao = moldeCao(dogId);
      cao.nome = cr.nome;
      cao.cor = lerCorNext(d.colour);
      cao.treinador = cr.treinador;
      cao.atualizado = ts;
      lote.caes.push(cao);
    });
    if (!nCaes) return;
    for (var t = 1; t <= 6; t++) c.corredores.push(porTrap[t] || corredorVago(t));
    if (comHandicap) c.handicap = true;
    c.fontes.card = ts;
    lote.corridas.push(c);
  }

  // ---------- (N4) /racecards/YYYY-MM-DD/<slug>/<raceId>/form (Form) ----------
  function parsearLinhaCriacaoForm(s) {
    var out = { cor: null, sexo: null, pai: null, mae: null, nascimento: null, treinador: null, cio: null };
    var partes = String(s || '').split('·');
    partes.forEach(function (parte, idx) {
      var p = parte.trim();
      if (!p) return;
      var mTr = /^Trainer:\s*(.+)$/i.exec(p);
      if (mTr) { out.treinador = texto(mTr[1]); return; }
      var mCio = /(?:Season|Ssn)\s*\(?(\d{1,2}\s*[A-Za-z]{3}\s*\d{2,4})\)?/i.exec(p);
      if (mCio) { out.cio = u.dataCurta(mCio[1]); return; }
      if (idx === 0) {
        var m = /^([a-z\s&]+?)\s+([bd])\s+(.+?)\s+([A-Z][a-z]{2}\d{2,4})$/i.exec(p);
        if (m) {
          out.cor = lerCorNext(m[1]);
          out.sexo = m[2].toUpperCase();
          out.nascimento = u.dataCurta(m[4]);
          var sep = m[3].indexOf('-');
          if (sep > 0) {
            out.pai = texto(m[3].slice(0, sep));
            out.mae = texto(m[3].slice(sep + 1));
          }
        }
      }
    });
    return out;
  }
  function lerNextForm(mapa, dataRota, slugRota, raceId, ts, lote) {
    var info = extrairCabecalhoCorridaNext(mapa, dataRota, slugRota, raceId);
    var secoes = acharElementos(mapa, function (el) {
      return el[1] === 'section' && typeof el[2] === 'string' && /^dog-\d+$/.test(el[2]);
    });
    if (!secoes.length) return;
    var c = montarCorridaCabNext(raceId, info, lote);
    var porTrap = {}, nCaes = 0;
    secoes.forEach(function (sec) {
      var dogId = lerId(sec[2].slice(4));
      if (!dogId) return;
      var h2 = acharElementosEm(sec, mapa, function (el) { return el[1] === 'h2'; })[0];
      if (!h2) return;
      var trap = extrairTrapEl(h2, mapa);
      if (trap === null) return;
      var aDog = acharElementosEm(h2, mapa, function (el) { return typeof el[3].href === 'string' && el[3].href.indexOf('/dogs/') === 0; })[0];
      var nome = aDog ? texto(extrairTexto(aDog, mapa, 0)) : null;
      var semente = null;
      acharElementosEm(h2, mapa, function (el) {
        var t = typeof el[3].title === 'string' ? el[3].title : '';
        if (/wide\s+seed/i.test(t)) semente = 'W';
        else if (/middle\s+seed/i.test(t)) semente = 'M';
      });
      var cr = moldeCorredor(trap);
      cr.dogId = dogId; cr.nome = nome; cr.semente = semente;
      var cao = moldeCao(dogId);
      cao.nome = nome; cao.atualizado = ts;

      var ps = acharElementosEm(sec, mapa, function (el) { return el[1] === 'p'; });
      ps.forEach(function (pEl) {
        var tp = extrairTexto(pEl, mapa, 0).trim();
        if (!tp) return;
        if (tp.indexOf('Best recent:') === 0) {
          var mb = /^Best recent:\s*(\d+\.\d+)(?:\s+on\s+(\d{1,2}\s+[A-Za-z]{3}\s+\d{2,4}))?(?:\s+\(([^)]+)\))?/i.exec(tp);
          if (mb) {
            cr.brt = positivo(mb[1]);
            if (mb[2]) cr.brtData = u.dataCurta(mb[2]);
            if (mb[3]) cr.brtGrade = texto(mb[3]);
          }
        } else if (tp.indexOf('Trainer:') >= 0 || /\s+[bd]\s+.+-[^·]+\s+[A-Z][a-z]{2}\d{2}/i.test(tp)) {
          var cri = parsearLinhaCriacaoForm(tp);
          if (cri.cor) cao.cor = cri.cor;
          if (cri.sexo) cao.sexo = cri.sexo;
          if (cri.pai) cao.pai = cri.pai;
          if (cri.mae) cao.mae = cri.mae;
          if (cri.nascimento) cao.nascimento = cri.nascimento;
          if (cri.cio) cao.cio = cri.cio;
          if (cri.treinador) { cao.treinador = cri.treinador; cr.treinador = cri.treinador; }
        }
      });

      var tab = acharElementosEm(sec, mapa, function (el) { return el[1] === 'table'; })[0];
      if (tab) {
        lerTabelaFormaNext(tab, mapa, 'form', dogId, lote);
      } else {
        var elLinesF = acharElementosEm(sec, mapa, function (el) { return Array.isArray(el[3].lines) && el[3].lines.length > 0; })[0];
        if (elLinesF) lerLinhasFormaPropsNext(elLinesF[3].lines, 'form', dogId, lote);
      }
      porTrap[trap] = cr;
      lote.caes.push(cao);
      nCaes++;
    });
    if (!nCaes) return;
    for (var t = 1; t <= 6; t++) c.corredores.push(porTrap[t] || corredorVago(t));
    c.fontes.form = ts;
    lote.corridas.push(c);
  }

  // ---------- (N5) /racecards/YYYY-MM-DD/<slug>/<raceId>/stats (Stats) ----------
  function lerNextStats(mapa, dataRota, slugRota, raceId, ts, lote) {
    var MAPA_SEC = {
      dog_records: 'pista',
      trap_track_records: 'trap',
      class_records: 'grade',
      trap_class_records: 'trapGrade',
      recent_trap_stats: 'recentes'
    };
    var porCao = {}, recentes = {}, tem = false;
    var secoes = acharElementos(mapa, function (el) {
      return el[1] === 'section' && typeof el[2] === 'string' && proprio(MAPA_SEC, el[2]);
    });
    secoes.forEach(function (sec) {
      var alvo = MAPA_SEC[sec[2]];
      var trs = acharElementosEm(sec, mapa, function (el) { return el[1] === 'tr' && typeof el[2] === 'string' && /^\d-/.test(el[2]); });
      trs.forEach(function (tr) {
        var partes = tr[2].split('-');
        var trap = lerTrap(partes[0]);
        if (trap === null) return;
        var dogId = lerId(partes[1]);
        var tds = acharElementosEm(tr, mapa, function (el) { return el[1] === 'td'; });
        var mvc = null, j;
        for (j = 0; j < tds.length && !mvc; j++) {
          mvc = /^(\d+)\s*\/\s*(\d+)$/.exec(extrairTexto(tds[j], mapa, 0).trim());
        }
        if (!mvc) return;
        var vc = { v: Number(mvc[1]), c: Number(mvc[2]) };
        if (alvo === 'recentes') {
          recentes[trap] = vc;
          tem = true;
        } else {
          if (!porCao[trap]) porCao[trap] = { dogId: null, pista: null, trap: null, grade: null, trapGrade: null };
          porCao[trap][alvo] = vc;
          if (dogId) porCao[trap].dogId = dogId;
          tem = true;
        }
      });
    });
    if (!tem) return;
    var info = extrairCabecalhoCorridaNext(mapa, dataRota, slugRota, raceId);
    var c = montarCorridaCabNext(raceId, info, lote);
    c.stats = { porCao: porCao, trapsRecentes: recentes };
    c.fontes.stats = ts;
    lote.corridas.push(c);
  }

  // ---------- (N6) /racecards/YYYY-MM-DD/<slug>/<raceId>/predictor ----------
  function lerNextPredictor(mapa, dataRota, slugRota, raceId, ts, lote) {
    var rows = null;
    Object.keys(mapa).forEach(function (k) {
      if (rows) return;
      andarArvore(mapa[k], mapa, function (el) {
        if (rows) return false;
        if (Array.isArray(el[3].rows) && el[3].rows.length && ehObjeto(el[3].rows[0]) && el[3].rows[0].projectedSecs !== undefined) {
          rows = el[3].rows;
        }
      }, 0, Object.create(null));
    });
    if (!rows) return;
    var info = extrairCabecalhoCorridaNext(mapa, dataRota, slugRota, raceId);
    var c = montarCorridaCabNext(raceId, info, lote);
    var porTrap = {}, nCaes = 0;
    rows.forEach(function (r) {
      if (!ehObjeto(r)) return;
      var trap = lerTrap(r.trap), dogId = lerId(r.dogId);
      if (trap === null || !dogId) return;
      var cr = moldeCorredor(trap);
      cr.dogId = dogId; cr.nome = texto(r.dogName);
      cr.previsaoRP = positivo(r.projectedSecs) || positivo(r.projected);
      porTrap[trap] = cr;
      nCaes++;
      var cao = moldeCao(dogId);
      cao.nome = cr.nome; cao.cor = lerCorNext(r.colour); cao.atualizado = ts;
      lote.caes.push(cao);
    });
    if (!nCaes) return;
    for (var t = 1; t <= 6; t++) c.corredores.push(porTrap[t] || corredorVago(t));
    lote.corridas.push(c);
  }

  // ---------- (N7) /dogs/<dogId>/<slug> (Ficha vitalícia do galgo) ----------
  function lerNextDog(mapa, dogId, ts, lote) {
    var h1 = acharElementos(mapa, function (el) { return el[1] === 'h1'; })[0];
    var nome = h1 ? texto(extrairTexto(h1, mapa, 0)) : null;
    var dl = acharElementos(mapa, function (el) { return el[1] === 'dl' && extrairTexto(el, mapa, 0).indexOf('Sex') >= 0; })[0];
    var tab = acharElementos(mapa, function (el) {
      return el[1] === 'table' && extrairTexto(el, mapa, 0).indexOf('Career form') >= 0;
    })[0];
    var linesJson = null, labelDog = null;
    if (!tab) {
      Object.keys(mapa).forEach(function (k) {
        if (linesJson) return;
        andarArvore(mapa[k], mapa, function (el) {
          if (linesJson) return false;
          if (Array.isArray(el[3].lines) && ((el[3].lines.length > 0 && ehObjeto(el[3].lines[0]) && (el[3].lines[0].track !== undefined || el[3].lines[0].bends !== undefined)) || (typeof el[3].label === 'string' && /Career form/i.test(el[3].label)))) {
            linesJson = el[3].lines;
            if (typeof el[3].label === 'string') labelDog = el[3].label;
          }
        }, 0, Object.create(null));
      });
    }
    if (!nome && labelDog) {
      var mLb = /^Career\s+form\s+for\s+(.+)$/i.exec(labelDog.trim());
      if (mLb) nome = texto(mLb[1]);
    }
    if (!nome && !tab && !linesJson) return;
    var cao = moldeCao(dogId);
    cao.nome = nome;
    if (dl) {
      var divs = acharElementosEm(dl, mapa, function (el) { return el[1] === 'div'; });
      divs.forEach(function (dv) {
        var dt = acharElementosEm(dv, mapa, function (el) { return el[1] === 'dt'; })[0];
        var dd = acharElementosEm(dv, mapa, function (el) { return el[1] === 'dd'; })[0];
        if (!dt || !dd) return;
        var k = extrairTexto(dt, mapa, 0).trim().toLowerCase();
        var v = extrairTexto(dd, mapa, 0).trim();
        if (!v) return;
        if (k === 'sex') cao.sexo = lerSexo(v);
        else if (k === 'colour' || k === 'color') cao.cor = lerCorNext(v);
        else if (k === 'born') cao.nascimento = u.dataCurta(v) || lerData(v);
        else if (k === 'sire') cao.pai = texto(v);
        else if (k === 'dam') cao.mae = texto(v);
        else if (k === 'trainer') cao.treinador = texto(v);
      });
    }
    var lis = acharElementos(mapa, function (el) { return el[1] === 'li' && /Season\s*\(/i.test(extrairTexto(el, mapa, 0)); });
    if (lis[0]) {
      var mCio = /Season\s*\((\d{1,2}\s+[A-Za-z]{3}\s+\d{2,4})\)/i.exec(extrairTexto(lis[0], mapa, 0));
      if (mCio) cao.cio = u.dataCurta(mCio[1]);
    }
    cao.completo = !!(tab || linesJson);
    cao.atualizado = ts;
    lote.caes.push(cao);
    if (tab) lerTabelaFormaNext(tab, mapa, 'dog', dogId, lote);
    else if (linesJson) lerLinhasFormaPropsNext(linesJson, 'dog', dogId, lote);
  }

  // ---------- (N8) /results/YYYY-MM-DD (Lista de resultados do dia) ----------
  function lerNextResultadosDia(mapa, dataRota, lote) {
    var pistasVistas = Object.create(null);
    var lis = acharElementos(mapa, function (el) { return el[1] === 'li' && lerId(el[2]) !== null; });
    var vistos = Object.create(null);
    lis.forEach(function (li) {
      var id = lerId(li[2]);
      if (!id || vistos[id]) return;
      var aRes = acharElementosEm(li, mapa, function (el) { return typeof el[3].href === 'string' && /^\/results\/\d{4}-\d{2}-\d{2}\/[^\/?#]+\/\d+/.test(el[3].href); })[0];
      if (!aRes) return;
      var mr = /^\/results\/(\d{4}-\d{2}-\d{2})\/([^\/?#]+)\/(\d+)/.exec(aRes[3].href);
      if (!mr || mr[3] !== id) return;
      vistos[id] = 1;
      var aPista = acharElementosEm(li, mapa, function (el) { return typeof el[3].href === 'string' && /^\/results\/\d{4}-\d{2}-\d{2}\/[^\/?#]+$/.test(el[3].href); })[0];
      var nomePista = aPista ? texto(extrairTexto(aPista, mapa, 0)) : null;
      var pista = resolverPistaNext(nomePista, mr[2], null, null);
      var c = moldeCorrida(id);
      if (pista) {
        c.pistaId = pista.id; c.pista = pista.nome; c.pais = pista.pais;
        if (!pistasVistas[pista.id]) { pistasVistas[pista.id] = 1; lote.pistas.push(pista); }
      }
      c.data = lerData(mr[1]) || dataRota;
      var strong = acharElementosEm(li, mapa, function (el) { return el[1] === 'strong'; })[0];
      c.hora = strong ? lerHora(extrairTexto(strong, mapa, 0)) : null;
      c.inicio = inicioDe(c.data, c.hora);
      var mNum = /Race\s+(\d+)/i.exec(extrairTexto(li, mapa, 0));
      if (mNum) c.numero = Number(mNum[1]);
      var ms = extrairMetaSpans(li, mapa);
      if (ms.grade) { c.grade = ms.grade; c.handicap = ehHandicap(c.grade); }
      if (ms.distancia) c.distancia = ms.distancia;
      if (ms.premio !== null) c.premio = ms.premio;
      c.tipo = ms.tipo || (c.grade && /^H\d/i.test(c.grade) ? 'H' : 'F');
      c.statusTxt = 'R';
      lote.corridas.push(c);
    });
  }

  // ---------- (N9) /results/YYYY-MM-DD/<slug> (Resultados da reunião — top 3 de cada corrida) ----------
  function lerNextResultadosReuniao(mapa, dataRota, slugRota, lote) {
    var h1 = acharElementos(mapa, function (el) { return el[1] === 'h1'; })[0];
    var nomePista = h1 ? texto(extrairTexto(h1, mapa, 0).replace(/\s*Results\s*$/i, '')) : null;
    var pista = resolverPistaNext(nomePista, slugRota, null, null);
    if (pista) lote.pistas.push(pista);
    var lis = acharElementos(mapa, function (el) { return el[1] === 'li' && lerId(el[2]) !== null; });
    lis.forEach(function (li, idx) {
      var id = lerId(li[2]);
      var aRes = acharElementosEm(li, mapa, function (el) { return typeof el[3].href === 'string' && /^\/results\/\d{4}-\d{2}-\d{2}\/[^\/?#]+\/\d+$/.test(el[3].href); })[0];
      if (!aRes) return;
      var mr = /^\/results\/(\d{4}-\d{2}-\d{2})\/([^\/?#]+)\/(\d+)$/.exec(aRes[3].href);
      if (!mr || mr[3] !== id) return;
      var aria = typeof aRes[3]['aria-label'] === 'string' ? aRes[3]['aria-label'] : '';
      var strong = acharElementosEm(li, mapa, function (el) { return el[1] === 'strong'; })[0];
      var hora = (strong && lerHora(extrairTexto(strong, mapa, 0))) || (/^(\d{2}:\d{2})/.test(aria) ? lerHora(aria.slice(0, 5)) : null);
      var mNum = /race\s+(\d+)/i.exec(aria);
      var ms = extrairMetaSpans(li, mapa);
      var c = moldeCorrida(id);
      if (pista) { c.pistaId = pista.id; c.pista = pista.nome; c.pais = pista.pais; }
      c.data = lerData(mr[1]) || dataRota;
      c.hora = hora; c.inicio = inicioDe(c.data, c.hora);
      c.numero = mNum ? Number(mNum[1]) : (idx + 1);
      c.grade = ms.grade; c.distancia = ms.distancia; c.premio = ms.premio;
      c.tipo = ms.tipo || (c.grade && /^H\d/i.test(c.grade) ? 'H' : 'F');
      c.handicap = c.grade ? ehHandicap(c.grade) : null;
      c.statusTxt = 'R';
      lote.corridas.push(c);

      var ol = acharElementosEm(li, mapa, function (el) { return el[1] === 'ol'; })[0];
      if (!ol) return;
      var r = moldeResultado(id);
      ['pistaId', 'pista', 'pais', 'data', 'hora', 'inicio', 'numero', 'grade', 'distancia', 'premio', 'titulo'].forEach(function (k) { r[k] = c[k]; });
      var itens = acharElementosEm(ol, mapa, function (el) { return el[1] === 'li'; });
      itens.forEach(function (it) {
        var dogId = lerId(it[2]);
        var aDog = acharElementosEm(it, mapa, function (el) { return typeof el[3].href === 'string' && el[3].href.indexOf('/dogs/') === 0; })[0];
        if (!dogId && aDog) { var md = /^\/dogs\/(\d+)/.exec(aDog[3].href); if (md) dogId = lerId(md[1]); }
        var trap = extrairTrapEl(it, mapa);
        var txtIt = extrairTexto(it, mapa, 0);
        var mPos = /^=?([1-6])(?:st|nd|rd|th)/i.exec(txtIt.trim());
        if (!mPos) return;
        var l = moldeLinha();
        l.pos = Number(mPos[1]); l.trap = trap; l.dogId = dogId;
        l.nome = aDog ? texto(extrairTexto(aDog, mapa, 0)) : null;
        var oddsEl = acharElementosEm(it, mapa, function (el) { return typeof el[3].value === 'string' && el[3].children === undefined; })[0];
        if (oddsEl) {
          var spTxt = texto(oddsEl[3].value), od = spTxt ? u.odds(spTxt) : null;
          l.sp = spTxt; l.spDec = od ? od.dec : null; l.fav = od ? od.fav === true : false;
        }
        r.ordem.push(l);
      });
      if (r.ordem.length) {
        r.ordem.sort(porColocacao);
        r.completo = r.ordem.length > 3;
        lote.resultados.push(r);
      }
    });
  }

  // ---------- (N10) /results/YYYY-MM-DD/<slug>/<raceId> (Resultado completo de uma corrida) ----------
  function parsearApostaNext(txt) {
    var m = /([1-6](?:-[1-6]){1,2})\s+[£€$]?\s*(\d[\d,]*(?:\.\d+)?)/.exec(String(txt || ''));
    if (!m) return null;
    var traps = m[1].split('-').map(lerTrap), val = u.num(m[2].replace(/,/g, ''));
    return val === null || traps.indexOf(null) >= 0 ? null : { traps: traps, valor: val };
  }
  function lerNextResultadoCorrida(mapa, dataRota, slugRota, raceId, ts, lote) {
    var tab = acharElementos(mapa, function (el) {
      return el[1] === 'table' && extrairTexto(el, mapa, 0).indexOf('Finishing order') >= 0;
    })[0];
    if (!tab) return;
    var info = extrairCabecalhoCorridaNext(mapa, dataRota, slugRota, raceId);
    info.statusTxt = 'R';
    var c = montarCorridaCabNext(raceId, info, lote);
    lote.corridas.push(c);

    var r = moldeResultado(raceId);
    ['pistaId', 'pista', 'pais', 'data', 'hora', 'inicio', 'numero', 'grade', 'distancia', 'premio', 'titulo'].forEach(function (k) { r[k] = c[k]; });

    var dl = acharElementos(mapa, function (el) { return el[1] === 'dl' && extrairTexto(el, mapa, 0).indexOf('Win Time') >= 0; })[0];
    if (dl) {
      acharElementosEm(dl, mapa, function (el) { return el[1] === 'div'; }).forEach(function (dv) {
        var dt = acharElementosEm(dv, mapa, function (el) { return el[1] === 'dt'; })[0];
        var dd = acharElementosEm(dv, mapa, function (el) { return el[1] === 'dd'; })[0];
        if (!dt || !dd) return;
        var k = extrairTexto(dt, mapa, 0).trim().toLowerCase();
        var v = extrairTexto(dd, mapa, 0).trim();
        if (k === 'win time') r.tempoVenc = positivo(v.replace(/s$/i, ''));
        else if (k === 'going') r.going = lerGoing(v);
        else if (k === 'forecast') r.forecast = parsearApostaNext(v);
        else if (k === 'tricast') r.tricast = parsearApostaNext(v);
      });
    }

    var tbodies = acharElementosEm(tab, mapa, function (el) { return el[1] === 'tbody'; });
    var colocados = [];
    tbodies.forEach(function (tb) {
      var trs = acharElementosEm(tb, mapa, function (el) { return el[1] === 'tr'; });
      if (!trs.length) return;
      var tds = acharElementosEm(trs[0], mapa, function (el) { return el[1] === 'td'; });
      if (tds.length < 4) return;
      var posTxt = extrairTexto(tds[0], mapa, 0).trim();
      var trap = extrairTrapEl(tds[1], mapa) || lerTrap(extrairTexto(tds[1], mapa, 0));
      var aDog = acharElementosEm(tds[2], mapa, function (el) { return typeof el[3].href === 'string' && el[3].href.indexOf('/dogs/') === 0; })[0];
      var dogId = lerId(tb[2]);
      if (!dogId && aDog) { var md = /^\/dogs\/(\d+)/.exec(aDog[3].href); if (md) dogId = lerId(md[1]); }
      var nome = aDog ? texto(extrairTexto(aDog, mapa, 0)) : texto(extrairTexto(tds[2], mapa, 0));
      if (trap === null && !dogId) return;
      if (/^(n|nr)$/i.test(posTxt)) {
        r.naoCorreram.push({ trap: trap, dogId: dogId, nome: nome });
        return;
      }
      var mPos = /^(=)?([1-6])(?:st|nd|rd|th)?$/i.exec(posTxt);
      if (!mPos) return;
      var x = moldeLinha();
      x.pos = Number(mPos[2]); x.trap = trap; x.dogId = dogId; x.nome = nome;
      var spTxt = texto(extrairTexto(tds[3], mapa, 0)), od = spTxt ? u.odds(spTxt) : null;
      x.sp = spTxt; x.spDec = od ? od.dec : null; x.fav = od ? od.fav === true : false;
      var distTxt = tds[4] ? extrairTexto(tds[4], mapa, 0).trim() : '';
      x.corposTxt = lerBy(distTxt).txt;
      x.calc = tds[5] ? positivo(extrairTexto(tds[5], mapa, 0)) : null;
      var split = tds[6] ? positivo(extrairTexto(tds[6], mapa, 0)) : null;
      if (trs[1]) {
        var td2 = acharElementosEm(trs[1], mapa, function (el) { return el[1] === 'td'; });
        var det = td2[td2.length - 1];
        if (det) {
          var divs = acharElementosEm(det, mapa, function (el) { return el[1] === 'div'; });
          if (divs[0]) {
            var sp0 = acharElementosEm(divs[0], mapa, function (el) { return el[1] === 'span'; })[0];
            if (sp0) x.treinador = texto(extrairTexto(sp0, mapa, 0));
          }
          if (divs[1]) x.obs = texto(extrairTexto(divs[1], mapa, 0));
        }
      }
      colocados.push({ x: x, distTxt: distTxt, split: split, empate: !!mPos[1] });
    });
    if (!colocados.length && !r.naoCorreram.length) return;
    colocados.sort(function (a, b) { return a.x.pos - b.x.pos || (a.x.trap || 0) - (b.x.trap || 0); });
    r.naoCorreram.sort(function (a, b) { return (a.trap || 0) - (b.trap || 0); });
    r.ordem = colocados.map(function (o) { return o.x; });
    r.completo = true;
    lote.resultados.push(r);

    var nomeVenc = null, segundo = null, acum = 0, sabe = true, contPos = {};
    colocados.forEach(function (o) {
      contPos[o.x.pos] = (contPos[o.x.pos] || 0) + 1;
      if (o.x.pos === 1 && nomeVenc === null) nomeVenc = o.x.nome;
      if (o.x.pos === 2 && segundo === null) segundo = o;
    });
    colocados.forEach(function (o) {
      var x = o.x, by, m, emp = o.empate || contPos[x.pos] > 1;
      if (x.pos === 1) by = !emp && segundo ? lerBy(segundo.distTxt) : { txt: null, corpos: null };
      else {
        m = lerBy(o.distTxt);
        if (sabe && m.corpos !== null) acum += m.corpos; else if (!emp || m.corpos !== null) sabe = false;
        by = sabe ? { corpos: acum, txt: x.pos === 2 ? m.txt : textoCorpos(acum) } : { txt: null, corpos: null };
      }
      if (!x.dogId || !r.data || !r.hora || !r.pistaId) return;
      var run = montarRun({
        quando: r.data + ' ' + r.hora, pistaId: r.pistaId, pista: r.pista,
        dist: r.distancia, raceId: r.id, trialFlag: 'NT', tipo: c.tipo, trap: x.trap, split: o.split, curvas: null,
        posTxt: (emp ? '=' : '') + ordinal(x.pos), byPronto: by, outro: x.pos === 1 ? (!emp && segundo ? segundo.x.nome : null) : nomeVenc,
        tempoVenc: r.tempoVenc, going: r.going, peso: null, sp: x.sp, grade: r.grade, calc: x.calc, obs: x.obs,
        titulo: r.titulo && !GENERICO.test(r.titulo) ? r.titulo : null
      }, 'resultado');
      if (run) lote.runs.push({ dogId: x.dogId, run: run });
      var cao = moldeCao(x.dogId);
      cao.nome = x.nome; cao.treinador = x.treinador; cao.atualizado = ts;
      lote.caes.push(cao);
    });
  }

  function normalizarNextRsc(item, rotaBruta, ts) {
    if (typeof item.corpo !== 'string' || item.corpo.length < 200) return { vazio: true };
    var mapa = parsearRsc(item.corpo);
    if (!mapa) return { vazio: true };
    // Usa o caminho canônico do próprio RSC quando disponível (protege contra rota divergente)
    var cam = rotaDoRsc(mapa) || String(rotaBruta || '').replace(/^https?:\/\/[^\/]+/i, '');
    cam = cam.split('?')[0].split('#')[0].replace(/\/+$/, '');
    var lote = { corridas: [], caes: [], runs: [], resultados: [], pistas: [] };
    var m;
    if ((m = /^\/racecards\/(\d{4}-\d{2}-\d{2})$/.exec(cam))) {
      lerNextRacecardsDia(mapa, m[1], ts, lote);
    } else if ((m = /^\/racecards\/(\d{4}-\d{2}-\d{2})\/([^\/]+)$/.exec(cam))) {
      lerNextRacecardsReuniao(mapa, m[1], m[2], ts, lote);
    } else if ((m = /^\/racecards\/(\d{4}-\d{2}-\d{2})\/([^\/]+)\/(\d+)$/.exec(cam))) {
      lerNextCard(mapa, m[1], m[2], m[3], ts, lote);
    } else if ((m = /^\/racecards\/(\d{4}-\d{2}-\d{2})\/([^\/]+)\/(\d+)\/form$/i.exec(cam))) {
      lerNextForm(mapa, m[1], m[2], m[3], ts, lote);
    } else if ((m = /^\/racecards\/(\d{4}-\d{2}-\d{2})\/([^\/]+)\/(\d+)\/stats$/i.exec(cam))) {
      lerNextStats(mapa, m[1], m[2], m[3], ts, lote);
    } else if ((m = /^\/racecards\/(\d{4}-\d{2}-\d{2})\/([^\/]+)\/(\d+)\/predictor$/i.exec(cam))) {
      lerNextPredictor(mapa, m[1], m[2], m[3], ts, lote);
    } else if ((m = /^\/dogs\/(\d+)(?:\/[^\/]+)?$/i.exec(cam))) {
      lerNextDog(mapa, m[1], ts, lote);
    } else if ((m = /^\/results\/(\d{4}-\d{2}-\d{2})$/.exec(cam))) {
      lerNextResultadosDia(mapa, m[1], lote);
    } else if (/^\/results\/latest$/i.test(cam)) {
      lerNextResultadosDia(mapa, null, lote);
    } else if ((m = /^\/results\/(\d{4}-\d{2}-\d{2})\/([^\/]+)$/.exec(cam))) {
      lerNextResultadosReuniao(mapa, m[1], m[2], lote);
    } else if ((m = /^\/results\/(\d{4}-\d{2}-\d{2})\/([^\/]+)\/(\d+)$/.exec(cam))) {
      lerNextResultadoCorrida(mapa, m[1], m[2], m[3], ts, lote);
    }
    if (!lote.corridas.length && !lote.caes.length && !lote.runs.length && !lote.resultados.length && !lote.pistas.length) return { vazio: true };
    return lote;
  }

  /** item = { rota, params, corpo (string JSON ou RSC Next.js), ts } -> lote, ou { vazio: true } quando não há nada aproveitável. */
  function normalizar(item) {
    try {
      if (!ehObjeto(item)) return { vazio: true };
      var rotaStr = typeof item.rota === 'string' ? item.rota : '';
      var ts = positivo(item.ts) === null ? 1 : Math.floor(positivo(item.ts));
      var rota = /\/(meeting|card|dog|results)\/blocks\.sd/i.exec(rotaStr);
      if (!rota) {
        if (/\/(racecards|results|dogs)(\/|$)/i.test(rotaStr)) return normalizarNextRsc(item, rotaStr, ts);
        return { vazio: true };
      }
      var corpo = item.corpo;
      if (typeof corpo === 'string') {
        if (corpo.trim() === '') return { vazio: true };       // o site responde 200 com corpo vazio em algumas páginas
        try { corpo = JSON.parse(corpo); } catch (e) { return { vazio: true }; }
      }
      if (!ehObjeto(corpo)) return { vazio: true };
      var p = ehObjeto(item.params) ? item.params : {};
      var lote = { corridas: [], caes: [], runs: [], resultados: [], pistas: [] };
      // o tipo sai da rota E da forma do corpo: blocos pedidos nem sempre voltam, e voltam com nomes diferentes
      switch (rota[1].toLowerCase()) {
        case 'meeting': if (ehObjeto(corpo.list) && Array.isArray(corpo.list.items)) lerProgramacao(corpo, ts, lote); break;
        case 'card': lerCard(corpo, p, ts, lote); break;
        case 'dog': if (ehObjeto(corpo.details)) lerDog(corpo, p, ts, lote); break;
        default:
          if (ehObjeto(corpo.meetings) && ehObjeto(corpo.meetings.tracks)) lerListaResultados(corpo, lote);
          else if (ehObjeto(corpo.list) && ehObjeto(corpo.list.track)) lerResultadosReuniao(corpo, p, ts, lote);
      }
      if (!lote.corridas.length && !lote.caes.length && !lote.runs.length && !lote.resultados.length && !lote.pistas.length) return { vazio: true };
      return lote;
    } catch (e2) {
      return { vazio: true };                                  // última rede: formato inesperado não derruba o painel
    }
  }

  // =====================================================================================
  // MESCLAR
  // =====================================================================================

  // Quem vence quando duas capturas falam do mesmo registro:
  //  - vazio (null, '', lista vazia) nunca apaga o que já se sabe;
  //  - valores diferentes: vale a captura mais nova (corrida: fontes.*; cão: atualizado). Na mesma idade o desempate é
  //    fixo (não depende da ordem de chegada), para ordens diferentes de ingestão darem o mesmo banco;
  //  - casos com regra própria, que não dependem de idade: título com nome x 'Race N', status da corrida, grafia que só
  //    muda a caixa, run (fonte dog > form > resultado), linha de resultado (completa > lite);
  //  - resultado e pista não guardam carimbo de hora: ver juntarResultado e juntarPista.

  // ---------- porta de entrada: tudo o que vai ser guardado passa por aqui ----------
  // Lote feito à mão ou cópia de segurança estragada não pode sujar o banco: cada campo conhecido só entra com o tipo
  // certo (o resto vira null = "não sei"), e o que entra é sempre uma cópia, nunca o objeto de quem chamou.
  var T_PISTA = { nome: 't', abrev: 't', pais: 't' };
  var T_CAO = { nome: 't', sexo: ['D', 'B'], cor: 't', nascimento: 'data', pai: 't', mae: 't', treinador: 't', cio: 'data', completo: 'b', atualizado: 'n' };
  var T_CORRIDA = { pistaId: 'id', pista: 't', pais: 't', data: 'data', hora: 'hora', inicio: 'n', numero: 'n', titulo: 't', grade: 't', distancia: 'n',
    tipo: ['F', 'H'], tipoDesc: 't', handicap: 'b', premio: 'n', nap: 'b', statusTxt: 't' };
  var T_CORREDOR = { trap: 'trap', dogId: 'id', nome: 't', vago: 'b', reserva: 'b', naoCorre: 'b', spPrev: 't', spPrevDec: 'n', comentario: 't', topSpeed: 'n',
    previsaoRP: 'n', formaCurta: 't', treinador: 't', semente: ['W', 'M'], handicapM: 'n', brt: 'n', brtGrade: 't', brtData: 'data' };
  var T_RUN = { chave: 't', raceId: 'id', data: 'data', hora: 'hora', inicio: 'n', pistaId: 'id', pista: 't', dist: 'n', estado: ['correu', 'solo', 'nr', 'semtempo'],
    trap: 'trap', split: 'n', curvas: 't', pos: 'trap', empate: 'b', posTxt: 't', corpos: 'n', byTxt: 't', outro: 't', tempoVenc: 'n', going: 'n', peso: 'n',
    sp: 't', spDec: 'n', fav: 'b', grade: 't', calc: 'n', obs: 't', trial: 'b', tipo: ['F', 'H'], titulo: 't', fonte: ['form', 'dog', 'resultado'] };
  var T_RESULTADO = { pistaId: 'id', pista: 't', pais: 't', data: 'data', hora: 'hora', inicio: 'n', numero: 'n', grade: 't', distancia: 'n', going: 'n',
    premio: 'n', titulo: 't', tempoVenc: 'n', completo: 'b' };
  var T_LINHA = { pos: 'trap', trap: 'trap', dogId: 'id', nome: 't', sp: 't', spDec: 'n', fav: 'b', calc: 'n', corposTxt: 't', obs: 't', obsAbrev: 't', treinador: 't' };

  function limpo(v, tipo, maxTrap) {
    if (Array.isArray(tipo)) return typeof v === 'string' && tipo.indexOf(v) >= 0 ? v : null;      // um dos valores previstos
    switch (tipo) {
      case 't': return typeof v === 'string' && v !== '' ? v : null;
      case 'n': return typeof v === 'number' ? (isFinite(v) ? v : null) : typeof v === 'string' ? u.num(v) : null;
      case 'b': return typeof v === 'boolean' ? v : null;
      case 'id': return idLivre(v);
      case 'trap': return lerTrapAte(v, maxTrap || 6);          // traps e colocações: 1..6 (UK/IE) ou 1..10 (AUS)
      case 'data': return lerData(v);
      case 'hora': return lerHora(v);
    }
    return null;
  }
  /** Cópia só com tipos válidos. Campo que este código não conhece (banco de versão mais nova) segue junto, copiado. */
  function copiaLimpa(tipos, novo, aParte, maxTrap) {
    var o = {};
    Object.keys(tipos).forEach(function (k) { o[k] = limpo(novo[k], tipos[k], maxTrap); });
    Object.keys(novo).forEach(function (k) {
      // nomes que todo objeto já tem ('__proto__', 'constructor'...) nunca viram campo
      if (!(k in Object.prototype) && k !== 'id' && !proprio(tipos, k) && aParte.indexOf(k) < 0 && novo[k] !== undefined) o[k] = clonar(novo[k]);
    });
    return o;
  }
  function lerFontes(f) {
    var o = moldeFontes();
    if (ehObjeto(f)) Object.keys(o).forEach(function (k) { var n = limpo(f[k], 'n'); if (n !== null && n > 0) o[k] = n; });
    return o;
  }
  function limparVC(x) {
    var v = ehObjeto(x) ? limpo(x.v, 'n') : null, c = ehObjeto(x) ? limpo(x.c, 'n') : null;
    return v === null || c === null ? null : { v: v, c: c };
  }
  function limparStats(s, maxTrap) {
    if (!ehObjeto(s)) return null;
    var lim = maxTrap || 6;
    var o = { porCao: {}, trapsRecentes: {} }, tem = false, t, e;
    for (t = 1; t <= lim; t++) {
      e = ehObjeto(s.porCao) && proprio(s.porCao, t) ? s.porCao[t] : null;
      if (ehObjeto(e)) { o.porCao[t] = { dogId: idLivre(e.dogId), pista: limparVC(e.pista), trap: limparVC(e.trap), grade: limparVC(e.grade), trapGrade: limparVC(e.trapGrade) }; tem = true; }
      e = ehObjeto(s.trapsRecentes) && proprio(s.trapsRecentes, t) ? limparVC(s.trapsRecentes[t]) : null;
      if (e) { o.trapsRecentes[t] = e; tem = true; }
    }
    return tem ? o : null;
  }
  function limparCorredor(x, maxTrap) {
    var c = ehObjeto(x) ? copiaLimpa(T_CORREDOR, x, [], maxTrap) : null;
    return c && c.trap !== null ? c : null;
  }
  function limparCorrida(novo) {
    var maxTrap = ehAusObj(novo) ? 10 : 6;
    var c = copiaLimpa(T_CORRIDA, novo, ['postPick', 'corredores', 'stats', 'fontes'], maxTrap);
    c.postPick = lista(novo.postPick).map(function (v) { return lerTrapAte(v, maxTrap); }).filter(function (t) { return t !== null; });
    c.corredores = lista(novo.corredores).map(function (x) { return limparCorredor(x, maxTrap); }).filter(ehObjeto);
    c.stats = limparStats(novo.stats, maxTrap);
    c.fontes = lerFontes(novo.fontes);
    return c;
  }
  function limparAposta(x, maxTrap) {
    var traps = ehObjeto(x) ? lista(x.traps).map(function (v) { return lerTrapAte(v, maxTrap || 6); }) : [], valor = ehObjeto(x) ? limpo(x.valor, 'n') : null;
    return valor === null || !traps.length || traps.indexOf(null) >= 0 ? null : { traps: traps, valor: valor };
  }
  function limparLinha(x, maxTrap) {
    var l = ehObjeto(x) ? copiaLimpa(T_LINHA, x, [], maxTrap) : null;
    return l && (l.trap !== null || l.dogId !== null) ? l : null;
  }
  function limparResultado(novo) {
    var maxTrap = ehAusObj(novo) ? 10 : 6;
    var r = copiaLimpa(T_RESULTADO, novo, ['ordem', 'naoCorreram', 'forecast', 'tricast'], maxTrap);
    r.ordem = lista(novo.ordem).map(function (x) { return limparLinha(x, maxTrap); }).filter(ehObjeto);
    r.naoCorreram = lista(novo.naoCorreram).map(function (n) {
      var o = ehObjeto(n) ? { trap: lerTrapAte(n.trap, maxTrap), dogId: idLivre(n.dogId), nome: limpo(n.nome, 't') } : null;
      return o && (o.trap !== null || o.dogId !== null) ? o : null;
    }).filter(ehObjeto);
    r.forecast = limparAposta(novo.forecast, maxTrap);
    r.tricast = limparAposta(novo.tricast, maxTrap);
    return r;
  }
  function limparCao(novo) { return copiaLimpa(T_CAO, novo, []); }
  function limparPista(novo) { return copiaLimpa(T_PISTA, novo, []); }
  function limparRun(novo) { return copiaLimpa(T_RUN, novo, [], ehAusObj(novo) ? 10 : 6); }

  // Daqui para baixo, "inc" é sempre uma cópia já limpa (pode ser guardada sem copiar de novo).

  /** Campos fora do contrato que vieram junto: entram se ainda não existirem. */
  function extras(st, inc) {
    Object.keys(inc).forEach(function (k) { if (!proprio(st, k)) st[k] = inc[k]; });
  }

  // ---------- pista ----------
  function juntarPista(st, inc) {
    ['nome', 'abrev', 'pais'].forEach(function (k) { if (entra(st[k], inc[k], 0, 0)) st[k] = inc[k]; });
    if (proprio(inc, 'trapsPorDist') && Array.isArray(inc.trapsPorDist) && inc.trapsPorDist.length && !igual(st.trapsPorDist, inc.trapsPorDist)) {
      st.trapsPorDist = inc.trapsPorDist;
    }
    extras(st, inc);
  }

  // ---------- cão ----------
  var CAMPOS_CAO = ['nome', 'sexo', 'cor', 'nascimento', 'pai', 'mae', 'treinador', 'cio'];
  var EXTRAS_CAO_VIVOS = ['dono', 'carreira', 'diasDescanso', 'treinadorStats'];
  function juntarCao(st, inc) {
    var tsS = limpo(st.atualizado, 'n') || 0, tsI = inc.atualizado || 0;
    CAMPOS_CAO.forEach(function (k) {
      if (k === 'nascimento' && st.nascimento && inc.nascimento && st.nascimento.slice(0, 7) === inc.nascimento.slice(0, 7)) {
        var stAprox = st.nascimento.slice(8) === '15', incAprox = inc.nascimento.slice(8) === '15';
        if (stAprox !== incAprox) { if (!incAprox) st.nascimento = inc.nascimento; return; }
      }
      if (entra(st[k], inc[k], tsS, tsI)) st[k] = inc[k];
    });      // campo não nulo mais novo vence
    EXTRAS_CAO_VIVOS.forEach(function (k) {
      if (proprio(inc, k) && entra(st[k], inc[k], tsS, tsI)) st[k] = inc[k];
    });
    st.completo = st.completo === true || inc.completo === true;       // ficha vitalícia capturada uma vez vale para sempre
    st.atualizado = Math.max(tsS, tsI);
    extras(st, inc);
  }

  // ---------- corrida ----------
  var CAMPOS_CORRIDA = ['pistaId', 'pista', 'pais', 'data', 'hora', 'numero', 'grade', 'distancia', 'tipo', 'tipoDesc', 'premio'];
  var EXTRAS_CORRIDA_VIVOS = ['clima', 'mercadoBf', 'h2h'];
  var CAMPOS_CORREDOR = ['nome', 'comentario', 'topSpeed', 'previsaoRP', 'formaCurta', 'treinador', 'semente', 'handicapM'];
  var EXTRAS_CORREDOR_VIVOS = ['bfBack', 'bfLay', 'pesoAtual', 'pesoDelta', 'diasDescanso', 'treinadorStats', 'spFonte'];

  function novoCorredor(ic, trap) {
    var c = moldeCorredor(trap);
    Object.keys(ic).forEach(function (k) { if (k !== 'trap' && !vazio(ic[k])) c[k] = ic[k]; });
    c.vago = false; c.reserva = ic.reserva === true; c.naoCorre = ic.naoCorre === true;
    return c;
  }
  function juntarCorredor(sc, ic, tsS, tsI, tsCardS, tsCardI) {
    CAMPOS_CORREDOR.forEach(function (k) { if (entra(sc[k], ic[k], tsS, tsI)) sc[k] = ic[k]; });
    EXTRAS_CORREDOR_VIVOS.forEach(function (k) {
      if (proprio(ic, k) && entra(sc[k], ic[k], tsS, tsI)) sc[k] = ic[k];
    });
    // SP previsto: texto e decimal andam juntos
    if (entra(sc.spPrev, ic.spPrev, tsS, tsI)) { sc.spPrev = ic.spPrev; sc.spPrevDec = ic.spPrevDec; }
    else if (sc.spPrev === ic.spPrev && vazio(sc.spPrevDec) && !vazio(ic.spPrevDec)) sc.spPrevDec = ic.spPrevDec;
    // melhor tempo recente: grade e data só valem junto do tempo a que se referem
    if (entra(sc.brt, ic.brt, tsS, tsI)) { sc.brt = ic.brt; sc.brtGrade = ic.brtGrade; sc.brtData = ic.brtData; }
    else if (!vazio(ic.brt) && sc.brt === ic.brt) {
      if (entra(sc.brtGrade, ic.brtGrade, tsS, tsI)) sc.brtGrade = ic.brtGrade;
      if (entra(sc.brtData, ic.brtData, tsS, tsI)) sc.brtData = ic.brtData;
    }
    // reserva / não corre: só o bloco card informa; vale o card mais novo (na mesma idade fica o aviso)
    if (tsCardI > 0) {
      ['reserva', 'naoCorre'].forEach(function (k) {
        var vi = ic[k] === true;
        if (vi !== (sc[k] === true) && (tsCardI > tsCardS || (tsCardI === tsCardS && vi))) sc[k] = vi;
      });
    }
    extras(sc, ic);
  }
  function juntarCorredores(st, inc, fs, fi) {
    var porTrap = {}, saida = [], t;
    var maxTrap = (ehAusObj(st) || ehAusObj(inc)) ? 10 : 6;
    if (!inc.corredores.length) return;                        // quem só conhece a programação não mexe nos corredores
    var tsS = Math.max(fs.card, fs.form), tsI = Math.max(fi.card, fi.form);
    lista(st.corredores).forEach(function (c) {
      var t0 = ehObjeto(c) ? lerTrapAte(c.trap, maxTrap) : null;
      if (t0 !== null) { c.trap = t0; porTrap[t0] = c; }
    });
    inc.corredores.forEach(function (ic) {
      var trap = ic.trap, sc = porTrap[trap];
      var icVago = ic.vago === true || ic.dogId === null;
      if (!sc) { porTrap[trap] = icVago ? corredorVago(trap) : novoCorredor(ic, trap); return; }
      var scVago = sc.vago === true || vazio(sc.dogId);
      if (scVago && icVago) return;
      // cão de verdade ocupa o lugar do "vago" (e o inverso) só quando a captura do card/form é mais nova;
      // na mesma idade fica o cão, que é a informação mais rica
      if (scVago) { if (tsI >= tsS) porTrap[trap] = novoCorredor(ic, trap); return; }
      if (icVago) { if (tsI > tsS) porTrap[trap] = corredorVago(trap); return; }
      if (String(sc.dogId) === ic.dogId) { juntarCorredor(sc, ic, tsS, tsI, fs.card, fi.card); return; }
      // outro cão no mesmo trap = reserva que entrou: o mais novo substitui o antigo por inteiro, sem misturar campos
      if (tsI > tsS || (tsI === tsS && maior(String(sc.dogId), ic.dogId) !== String(sc.dogId))) porTrap[trap] = novoCorredor(ic, trap);
    });
    for (t = 1; t <= maxTrap; t++) { if (porTrap[t]) saida.push(porTrap[t]); }
    st.corredores = saida;
  }
  function juntarStats(st, inc, fs, fi) {
    if (!inc.stats) return;
    var antStats = (ehAusObj(st) || ehAusObj(inc)) && ehObjeto(st.stats) ? st.stats : null;
    var troca;
    if (!ehObjeto(st.stats)) troca = true;
    else if (igual(st.stats, inc.stats)) troca = false;
    // a aba Stats (com carimbo em fontes.stats) vale mais que o cabeçalho da ficha do cão, que não traz trap+categoria
    else if (fi.stats > 0 && fs.stats > 0) troca = fi.stats !== fs.stats ? fi.stats > fs.stats : maior(st.stats, inc.stats) !== st.stats;
    else if (fi.stats > 0 || fs.stats > 0) troca = fi.stats > 0;
    else troca = maior(st.stats, inc.stats) !== st.stats;
    if (troca) st.stats = inc.stats;                           // retrato de um momento: troca inteiro, não mistura
    // Na Austrália, RaceHub traz `porCao` vitalício e GreyhoundAPI traz `trapsRecentes` (8 boxes) + `grade`/`trapGrade`: preserva o complemento
    if (ehAusObj(st) || ehAusObj(inc)) {
      var comp = troca ? antStats : inc.stats;
      if (ehObjeto(st.stats) && ehObjeto(comp)) {
        if ((!ehObjeto(st.stats.trapsRecentes) || !Object.keys(st.stats.trapsRecentes).length) && ehObjeto(comp.trapsRecentes) && Object.keys(comp.trapsRecentes).length) {
          st.stats.trapsRecentes = clonar(comp.trapsRecentes);
        }
        if (ehObjeto(comp.porCao)) {
          if (!ehObjeto(st.stats.porCao)) st.stats.porCao = {};
          Object.keys(comp.porCao).forEach(function (tp) {
            var cE = comp.porCao[tp], sE = st.stats.porCao[tp];
            if (!ehObjeto(cE)) return;
            if (!ehObjeto(sE)) { st.stats.porCao[tp] = clonar(cE); return; }
            if (!cE.dogId || !sE.dogId || String(cE.dogId) === String(sE.dogId)) {
              ['pista', 'trap', 'grade', 'trapGrade'].forEach(function (k) { if (!sE[k] && cE[k]) sE[k] = clonar(cE[k]); });
            }
          });
        }
      }
    }
  }
  /** Estatística por cão só vale para o cão que está no trap: se entrou outro depois, aquela linha sai. */
  function conferirStats(st) {
    if (!ehObjeto(st.stats) || !ehObjeto(st.stats.porCao)) return;
    if (Math.max(st.fontes.card, st.fontes.form) < st.fontes.stats) return;    // stats mais novas que os corredores: ficam
    st.corredores.forEach(function (c) {
      var e = ehObjeto(c) && proprio(st.stats.porCao, c.trap) ? st.stats.porCao[c.trap] : null;
      if (ehObjeto(e) && !vazio(e.dogId) && !c.vago && !vazio(c.dogId) && String(e.dogId) !== String(c.dogId)) delete st.stats.porCao[c.trap];
    });
  }
  function juntarCorrida(st, inc) {
    var fs = lerFontes(st.fontes), fi = inc.fontes;
    // idade de cada lado: a captura mais recente entre as quatro páginas (resultados e ficha do cão não contam: 0)
    var tsS = Math.max(fs.lista, fs.card, fs.form, fs.stats), tsI = Math.max(fi.lista, fi.card, fi.form, fi.stats);
    CAMPOS_CORRIDA.forEach(function (k) { if (entra(st[k], inc[k], tsS, tsI)) st[k] = inc[k]; });
    EXTRAS_CORRIDA_VIVOS.forEach(function (k) {
      if (proprio(inc, k) && entra(st[k], inc[k], tsS, tsI)) st[k] = inc[k];
    });
    // título: nome de verdade vence 'Race N', venha de onde vier (a página de resultados troca nomes por 'Race N')
    if (inc.titulo !== null && !vazio(st.titulo) && GENERICO.test(st.titulo) !== GENERICO.test(inc.titulo)) { if (GENERICO.test(st.titulo)) st.titulo = inc.titulo; }
    else if (entra(st.titulo, inc.titulo, tsS, tsI)) st.titulo = inc.titulo;
    // status: corrida com resultado não volta a "aberta" porque uma captura antiga chegou depois
    if (inc.statusTxt !== null && pesoStatus(st.statusTxt) >= 0 && pesoStatus(inc.statusTxt) >= 0) { if (pesoStatus(inc.statusTxt) > pesoStatus(st.statusTxt)) st.statusTxt = inc.statusTxt; }
    else if (entra(st.statusTxt, inc.statusTxt, tsS, tsI)) st.statusTxt = inc.statusTxt;
    st.handicap = st.handicap === true || inc.handicap === true;
    // Post Pick e nap andam juntos (o nap só existe como sufixo do Post Pick)
    var ps = lista(st.postPick), pi = inc.postPick;
    if (pi.length && igual(ps, pi)) {
      if (inc.nap !== null && inc.nap !== (st.nap === true) && (tsI > tsS || (tsI === tsS && inc.nap))) st.nap = inc.nap;
    } else if (entra(ps, pi, tsS, tsI)) { st.postPick = pi; st.nap = inc.nap === true; }
    else if (!pi.length && !ps.length && inc.nap === true) st.nap = true;
    st.nap = st.nap === true;
    if (!Array.isArray(st.postPick)) st.postPick = [];
    juntarCorredores(st, inc, fs, fi);
    juntarStats(st, inc, fs, fi);
    st.fontes = { lista: Math.max(fs.lista, fi.lista), card: Math.max(fs.card, fi.card), form: Math.max(fs.form, fi.form), stats: Math.max(fs.stats, fi.stats) };
    // o instante sai sempre da data e da hora guardadas no fuso UK (salvo em corridas AUS, que já trazem UTC exato)
    if (ehAusObj(st) || ehAusObj(inc)) {
      if (entra(st.inicio, inc.inicio, tsS, tsI)) st.inicio = inc.inicio;
    } else {
      var ini = inicioDe(st.data, st.hora);
      if (ini !== null) st.inicio = ini;
      else if (entra(st.inicio, inc.inicio, tsS, tsI)) st.inicio = inc.inicio;
    }
    if (!Array.isArray(st.corredores)) st.corredores = [];
    conferirStats(st);
    extras(st, inc);
  }

  // ---------- run ----------
  var PESO_FONTE = { resultado: 1, form: 2, dog: 3 };
  var CAMPOS_RUN = ['raceId', 'data', 'hora', 'inicio', 'pistaId', 'pista', 'dist', 'estado', 'trap', 'split', 'curvas', 'outro',
    'tempoVenc', 'going', 'peso', 'calc', 'obs', 'trial', 'tipo', 'titulo'];
  function pesoFonte(f) { return typeof f === 'string' && proprio(PESO_FONTE, f) ? PESO_FONTE[f] : 0; }
  function ehHoraPlaceholderRun(r) {
    if (!r) return true;
    if (!r.hora || r.hora === '00:00') return true;
    // No RaceHub AUS, formEntries não trazem horário e usam '12:00' sem raceId (fonte 'form')
    if (r.hora === '12:00' && !r.raceId && r.fonte === 'form' && /^au:/i.test(String(r.pistaId || ''))) return true;
    return false;
  }
  /** Precedência campo a campo: dog > form > resultado. A fonte menor só preenche o que falta. */
  function juntarRun(st, inc) {
    var ps = pesoFonte(st.fonte), pi = pesoFonte(inc.fonte);
    var manda = pi >= ps;                                      // fonte melhor, ou a mesma fonte capturada de novo
    // Exceção (dog/ESQUEMA 9.2): distância batida e grade de trial valem as da aba Form quando as fontes divergem.
    // O run não guarda de onde veio cada campo; então a ficha do cão nunca troca um valor que pode ter vindo do Form.
    var cede = inc.fonte === 'form' || (ps <= 1 && manda);
    var incPl = ehHoraPlaceholderRun(inc), stTemHoraReal = !vazio(st.hora) && !ehHoraPlaceholderRun(st);
    CAMPOS_RUN.forEach(function (k) {
      var vi = inc[k];
      if (vi === null) return;
      // Em páginas Form/Dog sem horário ('00:00' no RP novo ou '12:00' sem raceId no RaceHub AUS), o placeholder nunca apaga uma hora real.
      if ((k === 'hora' || k === 'inicio') && !inc.trial && incPl && stTemHoraReal) return;
      if (vazio(st[k]) || (manda && st[k] !== vi)) st[k] = vi;
    });
    // posição: número, empate e texto andam juntos
    if (inc.pos !== null || inc.posTxt !== null) {
      if ((vazio(st.pos) && vazio(st.posTxt)) || (manda && (st.pos !== inc.pos || st.posTxt !== inc.posTxt || st.empate !== (inc.empate === true)))) {
        st.pos = inc.pos; st.posTxt = inc.posTxt; st.empate = inc.empate === true;
      }
    }
    // SP: texto, decimal e marca de favorito andam juntos
    if (inc.sp !== null) {
      if (vazio(st.sp) || (manda && st.sp !== inc.sp)) { st.sp = inc.sp; st.spDec = inc.spDec; st.fav = inc.fav === true; }
      else if (st.sp === inc.sp && vazio(st.spDec) && inc.spDec !== null) st.spDec = inc.spDec;
    }
    if (inc.byTxt !== null || inc.corpos !== null) {
      if ((vazio(st.byTxt) && vazio(st.corpos)) || (cede && (st.byTxt !== inc.byTxt || st.corpos !== inc.corpos))) { st.byTxt = inc.byTxt; st.corpos = inc.corpos; }
    }
    if (inc.grade !== null) {
      if (vazio(st.grade) || (st.grade !== inc.grade && (st.trial === true || inc.trial === true ? cede : manda))) st.grade = inc.grade;
    }
    st.empate = st.empate === true; st.fav = st.fav === true; st.trial = st.trial === true;
    if (vazio(st.sp)) st.sp = '';
    if (vazio(st.curvas)) st.curvas = '';
    if ((pi > ps || vazio(st.fonte)) && inc.fonte !== null) st.fonte = inc.fonte;
    extras(st, inc);
  }
  function chaveDoRun(run) {
    if (run.chave !== null && run.chave !== '__proto__' && !(run.chave in Object.prototype)) return run.chave;
    return run.data ? run.data + ' ' + (run.hora || '00:00') + '|' + (run.pistaId || '') : null;
  }

  // ---------- resultado ----------
  var CAMPOS_RES = ['pistaId', 'pista', 'pais', 'data', 'hora', 'numero', 'grade', 'distancia', 'going', 'premio', 'tempoVenc'];
  var CAMPOS_LINHA = ['pos', 'trap', 'dogId', 'nome', 'calc', 'corposTxt', 'obs', 'obsAbrev', 'treinador'];
  /** Completa = veio da página da corrida (tem tempo individual ou comentário). */
  function linhaCompleta(l) { return !vazio(l.calc) || !vazio(l.obs) || !vazio(l.obsAbrev); }
  function novaLinha(li) {
    var l = moldeLinha();
    Object.keys(li).forEach(function (k) { if (!vazio(li[k])) l[k] = li[k]; });
    l.fav = li.fav === true;
    return l;
  }
  function juntarLinha(ls, li) {
    var manda = linhaCompleta(li) || !linhaCompleta(ls);       // linha lite nunca troca o que a completa já disse
    CAMPOS_LINHA.forEach(function (k) {
      var vi = li[k];
      if (vi === null) return;
      if (vazio(ls[k]) || (manda && ls[k] !== vi)) ls[k] = vi;
    });
    if (li.sp !== null) {
      if (vazio(ls.sp) || (manda && ls.sp !== li.sp)) { ls.sp = li.sp; ls.spDec = li.spDec; ls.fav = li.fav === true; }
      else if (ls.sp === li.sp && vazio(ls.spDec) && li.spDec !== null) ls.spDec = li.spDec;
    } else if (vazio(ls.sp) && li.fav === true) ls.fav = true;
    extras(ls, li);
  }
  function textoDe(v) { return vazio(v) ? '' : String(v); }
  function porColocacao(a, b) {
    return (lerTrapAte(a.pos, 10) || 99) - (lerTrapAte(b.pos, 10) || 99) || (lerTrapAte(a.trap, 10) || 0) - (lerTrapAte(b.trap, 10) || 0) || (textoDe(a.dogId) < textoDe(b.dogId) ? -1 : textoDe(a.dogId) > textoDe(b.dogId) ? 1 : 0);
  }
  function juntarOrdem(st, inc) {
    var atual = lista(st.ordem).filter(ehObjeto);
    inc.ordem.forEach(function (li) {
      var alvo = -1, noTrap = -1, j;
      for (j = 0; j < atual.length && alvo < 0; j++) {
        if (li.dogId !== null && !vazio(atual[j].dogId) && String(atual[j].dogId) === li.dogId) alvo = j;
        else if (noTrap < 0 && li.trap !== null && atual[j].trap === li.trap) noTrap = j;
      }
      if (alvo < 0 && noTrap >= 0) {
        if (vazio(atual[noTrap].dogId) || li.dogId === null) alvo = noTrap;                 // mesma linha, um dos lados sem id
        else { if (linhaCompleta(li) || !linhaCompleta(atual[noTrap])) atual[noTrap] = novaLinha(li); return; }   // outro cão no trap
      }
      if (alvo >= 0) juntarLinha(atual[alvo], li); else atual.push(novaLinha(li));
    });
    atual.sort(porColocacao);                                  // sempre por colocação, chegue na ordem que chegar
    st.ordem = atual;
  }
  function juntarAusentes(st, inc) {
    var atual = lista(st.naoCorreram).filter(ehObjeto);
    inc.naoCorreram.forEach(function (n) {
      var achado = null;
      atual.forEach(function (a) {
        if (achado) return;
        if (n.dogId !== null && !vazio(a.dogId) ? String(a.dogId) === n.dogId : (n.trap !== null && a.trap === n.trap)) achado = a;
      });
      if (!achado) { atual.push(n); return; }
      ['trap', 'dogId', 'nome'].forEach(function (k) { if (vazio(achado[k]) && n[k] !== null) achado[k] = n[k]; });
    });
    // quem tem colocação conhecida correu: não pode ficar entre os que não correram
    atual = atual.filter(function (n) {
      return !st.ordem.some(function (l) { return !vazio(l.pos) && (!vazio(n.dogId) ? String(l.dogId) === String(n.dogId) : l.trap === n.trap); });
    });
    atual.sort(function (a, b) { return (lerTrapAte(a.trap, 10) || 0) - (lerTrapAte(b.trap, 10) || 0) || (textoDe(a.dogId) < textoDe(b.dogId) ? -1 : textoDe(a.dogId) > textoDe(b.dogId) ? 1 : 0); });
    st.naoCorreram = atual;
  }
  /** O resultado não guarda carimbo de hora: entre duas capturas do mesmo nível vale a que chegou por último. */
  function juntarResultado(st, inc) {
    CAMPOS_RES.forEach(function (k) { if (inc[k] !== null && st[k] !== inc[k]) st[k] = inc[k]; });
    if (inc.titulo !== null && (vazio(st.titulo) || GENERICO.test(st.titulo) || !GENERICO.test(inc.titulo))) st.titulo = inc.titulo;
    if (ehAusObj(st) || ehAusObj(inc)) {
      if (inc.inicio !== null) st.inicio = inc.inicio;
    } else {
      var ini = inicioDe(st.data, st.hora);
      if (ini !== null) st.inicio = ini;
      else if (vazio(st.inicio) && inc.inicio !== null) st.inicio = inc.inicio;
    }
    st.completo = st.completo === true || inc.completo === true;       // só sobe de false para true
    juntarOrdem(st, inc);
    juntarAusentes(st, inc);
    ['forecast', 'tricast'].forEach(function (k) { if (inc[k] !== null && !igual(st[k], inc[k])) st[k] = inc[k]; });
    extras(st, inc);
  }

  // ---------- aplicação de um lote ----------
  /** Retrato do registro para saber se mudou de verdade: carimbos de hora não contam como mudança. */
  function retrato(o, modo) {
    return JSON.stringify(o, function (k, v) {
      if (modo === 'corrida' && k === 'fontes' && ehObjeto(v)) return { lista: !!v.lista, card: !!v.card, form: !!v.form, stats: !!v.stats };
      if (modo === 'cao' && k === 'atualizado') return undefined;
      return v;
    });
  }
  function guardar(mapa, novo, molde, limpar, juntar, modo, marcas) {
    if (!ehObjeto(novo)) return;
    var id = idLivre(novo.id);
    if (id === null) return;
    var st = proprio(mapa, id) && ehObjeto(mapa[id]) ? mapa[id] : null, antes = null;
    if (st === novo) return;                                   // o próprio registro (banco mesclado com ele mesmo)
    if (st) antes = retrato(st, modo);
    else { st = molde(id); mapa[id] = st; }                    // registro novo entra pelo mesmo caminho da mescla: uma regra só
    juntar(st, limpar(novo));
    st.id = id;
    if (antes === null || retrato(st, modo) !== antes) marcas[id] = true;
  }
  function prepararBanco(banco) {
    ['corridas', 'caes', 'runs', 'resultados', 'pistas', 'meta'].forEach(function (k) { if (!ehObjeto(banco[k])) banco[k] = {}; });
  }
  function mesclarRunNoBanco(banco, dogIdBruto, runRaw, m) {
    var dogId = idLivre(dogIdBruto), inc = limparRun(runRaw), ch = chaveDoRun(inc);
    if (dogId === null || ch === null) return;
    if (!proprio(banco.runs, dogId) || !ehObjeto(banco.runs[dogId])) banco.runs[dogId] = {};
    var mapa = banco.runs[dogId], st = proprio(mapa, ch) && ehObjeto(mapa[ch]) ? mapa[ch] : null, antes = null;
    if (!st && !inc.trial) {
      // Mesma corrida oficial vinda de Form/Dog (hora placeholder '00:00' no RP ou '12:00' sem raceId no RaceHub AUS) e de Resultado/GBGB/GAPI (hora real): unifica por raceId ou por (data, pistaId, trap, dist).
      var ks = Object.keys(mapa), j, ex;
      for (j = 0; j < ks.length; j++) {
        ex = mapa[ks[j]];
        if (!ehObjeto(ex) || ex.trial || ex.data !== inc.data || String(ex.pistaId) !== String(inc.pistaId)) continue;
        var mesmoRid = !!(inc.raceId && ex.raceId === inc.raceId);
        var incPl = ehHoraPlaceholderRun(inc), exPl = ehHoraPlaceholderRun(ex);
        var umEhPlaceholder = incPl !== exPl;
        var ridCompativel = !inc.raceId || !ex.raceId || inc.raceId === ex.raceId || /^gapi:/.test(String(inc.raceId)) || /^gapi:/.test(String(ex.raceId)) || /^au:gapi-/.test(String(inc.raceId)) || /^au:gapi-/.test(String(ex.raceId));
        var trapCompativel = !inc.trap || !ex.trap || inc.trap === ex.trap;
        var distCompativel = !inc.dist || !ex.dist || Math.abs(inc.dist - ex.dist) <= 5;
        if (mesmoRid || (umEhPlaceholder && ridCompativel && trapCompativel && distCompativel)) {
          st = ex;
          if (!incPl && exPl) {
            antes = JSON.stringify(ex);
            delete mapa[ks[j]];
            ex.hora = inc.hora; ex.inicio = inc.inicio; ex.chave = ch;
            mapa[ch] = ex;
          } else {
            ch = ks[j];
          }
          break;
        }
      }
    }
    if (st === runRaw) return;
    if (st && antes === null) antes = JSON.stringify(st);
    if (!st) { st = moldeRun(); mapa[ch] = st; }
    var ridAntigo = st.raceId;
    juntarRun(st, inc);
    if (ridAntigo && !/^(?:au:)?gapi[-:]/.test(String(ridAntigo)) && /^(?:au:)?gapi[-:]/.test(String(st.raceId || ''))) st.raceId = ridAntigo;
    st.chave = ch;                                           // deduplicação: uma linha por (cão, data e hora, pista)
    // Auto-limpeza: se o banco local tinha sobra placeholder ('00:00|pistaId' ou '12:00|au:...|dist') duplicada da mesma corrida oficial, absorve e remove!
    if (!st.trial && !ehHoraPlaceholderRun(st) && st.data && st.pistaId) {
      Object.keys(mapa).forEach(function (kEx) {
        if (kEx === ch) return;
        var exP = mapa[kEx];
        if (!ehObjeto(exP) || exP.trial || exP.data !== st.data || String(exP.pistaId) !== String(st.pistaId)) return;
        if (!ehHoraPlaceholderRun(exP)) return;
        if (exP.trap && st.trap && exP.trap !== st.trap) return;
        if (exP.dist && st.dist && Math.abs(exP.dist - st.dist) > 5) return;
        if (exP.raceId && st.raceId && exP.raceId !== st.raceId && !/^(?:au:)?gapi[-:]/.test(String(exP.raceId)) && !/^(?:au:)?gapi[-:]/.test(String(st.raceId))) return;
        var ridCanon = (exP.raceId && !/^(?:au:)?gapi[-:]/.test(String(exP.raceId))) ? exP.raceId : st.raceId;
        juntarRun(st, exP);
        if (ridCanon) st.raceId = ridCanon;
        st.chave = ch;
        delete mapa[kEx];
        antes = null;
      });
    }
    if (antes === null || JSON.stringify(st) !== antes) m.runs[dogId] = true;
  }

  function chaveNomeAusDup(s) {
    return typeof s === 'string' ? s.toLowerCase().replace(/[^a-z0-9]+/g, '') : '';
  }

  /** Unifica registros `au:gapi-*` com seus equivalentes canônicos `au:<racehub>` quando os dois pacotes
      chegam fora de ordem ou quando o IndexedDB local já tinha `au:gapi-*` gravado antes do RaceHub. */
  function consolidarDuplicatasAusGapi(banco, m) {
    var canonPorChave = Object.create(null);
    var gapiIds = [];
    Object.keys(banco.corridas).forEach(function (cid) {
      var c = banco.corridas[cid];
      if (!ehObjeto(c) || c.pais !== 'AUS' || !c.pistaId || !c.data) return;
      if (/^au:gapi-/i.test(cid)) {
        gapiIds.push(cid);
      } else {
        if (c.numero) canonPorChave[c.pistaId + '|' + c.data + '|N' + c.numero] = c;
        if (c.hora) canonPorChave[c.pistaId + '|' + c.data + '|H' + c.hora] = c;
      }
    });
    if (!gapiIds.length) return;

    var dogMapGapiParaCanon = Object.create(null);
    gapiIds.forEach(function (gid) {
      var gCor = banco.corridas[gid];
      if (!ehObjeto(gCor)) return;
      var cCor = (gCor.hora && canonPorChave[gCor.pistaId + '|' + gCor.data + '|H' + gCor.hora])
        || (gCor.numero && canonPorChave[gCor.pistaId + '|' + gCor.data + '|N' + gCor.numero])
        || null;
      if (!cCor || cCor.id === gid) return;

      var canonTrapDog = Object.create(null);
      lista(cCor.corredores).forEach(function (cr) {
        if (ehObjeto(cr) && cr.trap && cr.dogId && !/^au:gapi-/i.test(String(cr.dogId))) {
          canonTrapDog[cr.trap] = { dogId: String(cr.dogId), kn: chaveNomeAusDup(cr.nome) };
        }
      });

      lista(gCor.corredores).forEach(function (gr) {
        if (!ehObjeto(gr) || !gr.trap || !gr.dogId) return;
        var gDid = String(gr.dogId);
        var alvo = canonTrapDog[gr.trap];
        if (!alvo || alvo.dogId === gDid) return;
        if (alvo.kn && gr.nome && chaveNomeAusDup(gr.nome) !== alvo.kn) return;
        dogMapGapiParaCanon[gDid] = alvo.dogId;
        gr.dogId = alvo.dogId;
        if (ehObjeto(gCor.stats) && ehObjeto(gCor.stats.porCao) && ehObjeto(gCor.stats.porCao[gr.trap])) {
          gCor.stats.porCao[gr.trap].dogId = alvo.dogId;
        }
      });

      var antesCanon = retrato(cCor, 'corrida');
      juntarCorrida(cCor, limparCorrida(gCor));
      cCor.id = String(cCor.id);
      delete banco.corridas[gid];
      m.corridas[gid] = true;
      if (retrato(cCor, 'corrida') !== antesCanon) m.corridas[cCor.id] = true;

      if (proprio(banco.resultados, gid) && ehObjeto(banco.resultados[gid])) {
        var gRes = banco.resultados[gid];
        lista(gRes.ordem).forEach(function (li) {
          if (ehObjeto(li) && li.dogId && dogMapGapiParaCanon[li.dogId]) li.dogId = dogMapGapiParaCanon[li.dogId];
        });
        lista(gRes.naoCorreram).forEach(function (nr) {
          if (ehObjeto(nr) && nr.dogId && dogMapGapiParaCanon[nr.dogId]) nr.dogId = dogMapGapiParaCanon[nr.dogId];
        });
        gRes.id = cCor.id;
        guardar(banco.resultados, gRes, moldeResultado, limparResultado, juntarResultado, null, m.resultados);
        delete banco.resultados[gid];
        m.resultados[gid] = true;
      }
    });

    Object.keys(dogMapGapiParaCanon).forEach(function (gDid) {
      var cDid = dogMapGapiParaCanon[gDid];
      if (!cDid || cDid === gDid) return;
      if (proprio(banco.caes, gDid) && ehObjeto(banco.caes[gDid])) {
        var gCao = clonar(banco.caes[gDid]);
        gCao.id = cDid;
        guardar(banco.caes, gCao, moldeCao, limparCao, juntarCao, 'cao', m.caes);
        delete banco.caes[gDid];
        m.caes[gDid] = true;
      }
      if (proprio(banco.runs, gDid) && ehObjeto(banco.runs[gDid])) {
        var runsG = valores(banco.runs[gDid]);
        runsG.forEach(function (rn) { mesclarRunNoBanco(banco, cDid, clonar(rn), m); });
        delete banco.runs[gDid];
        m.runs[gDid] = true;
      }
    });
  }

  function aplicarLote(banco, lote) {
    var m = { corridas: {}, caes: {}, runs: {}, resultados: {}, pistas: {} };
    lista(lote.pistas).forEach(function (x) { guardar(banco.pistas, x, moldePista, limparPista, juntarPista, null, m.pistas); });
    lista(lote.caes).forEach(function (x) { guardar(banco.caes, x, moldeCao, limparCao, juntarCao, 'cao', m.caes); });
    lista(lote.corridas).forEach(function (x) { guardar(banco.corridas, x, moldeCorrida, limparCorrida, juntarCorrida, 'corrida', m.corridas); });
    lista(lote.resultados).forEach(function (x) { guardar(banco.resultados, x, moldeResultado, limparResultado, juntarResultado, null, m.resultados); });
    lista(lote.runs).forEach(function (it) {
      if (!ehObjeto(it) || !ehObjeto(it.run)) return;
      mesclarRunNoBanco(banco, it.dogId, it.run, m);
    });
    consolidarDuplicatasAusGapi(banco, m);
    return { corridas: Object.keys(m.corridas), caes: Object.keys(m.caes), runs: Object.keys(m.runs), resultados: Object.keys(m.resultados), pistas: Object.keys(m.pistas) };
  }

  /** Junta um lote ao banco. Devolve só os ids que mudaram de verdade (o painel regrava apenas esses). */
  function mesclar(banco, lote) {
    if (!ehObjeto(banco) || !ehObjeto(lote) || lote.vazio) return { corridas: [], caes: [], runs: [], resultados: [], pistas: [] };
    prepararBanco(banco);
    return aplicarLote(banco, lote);
  }

  function valores(mapa) { return ehObjeto(mapa) ? Object.keys(mapa).map(function (k) { return mapa[k]; }) : []; }
  /** Mesma política de mesclar(), para um banco inteiro (cópia de segurança, exemplo embutido). */
  function mesclarBancos(destino, origem) {
    if (!ehObjeto(destino) || !ehObjeto(origem) || destino === origem) return;   // um banco com ele mesmo: nada a fazer
    prepararBanco(destino);
    var lote = { pistas: valores(origem.pistas), caes: valores(origem.caes), corridas: valores(origem.corridas), resultados: valores(origem.resultados), runs: [] };
    if (ehObjeto(origem.runs)) {
      Object.keys(origem.runs).forEach(function (dogId) {
        valores(origem.runs[dogId]).forEach(function (run) { lote.runs.push({ dogId: dogId, run: run }); });
      });
    }
    aplicarLote(destino, lote);
    // meta: soma as capturas, fica com a primeira mais antiga e a última mais nova; o que é verdadeiro continua verdadeiro
    var d = destino.meta, o = ehObjeto(origem.meta) ? origem.meta : {};
    Object.keys(o).forEach(function (k) {
      var a = d[k], b = o[k], na = limpo(a, 'n'), nb = limpo(b, 'n');
      if ((k in Object.prototype) || b === undefined) return;
      if (k === 'capturas') { if (na !== null || nb !== null) d[k] = (na || 0) + (nb || 0); }
      else if (k === 'primeiraCaptura') { if (nb !== null && nb > 0 && (na === null || na <= 0 || nb < na)) d[k] = nb; else if (!proprio(d, k)) d[k] = clonar(b); }
      else if (k === 'ultimaCaptura') { if (nb !== null && (na === null || nb > na)) d[k] = nb; else if (!proprio(d, k)) d[k] = clonar(b); }
      else if (typeof b === 'boolean' || typeof a === 'boolean') d[k] = a === true || b === true;
      else if (vazio(a) && !vazio(b)) d[k] = clonar(b);
      else if (!proprio(d, k)) d[k] = clonar(b);
    });
  }

  function bancoVazio() { return { corridas: {}, caes: {}, runs: {}, resultados: {}, pistas: {}, meta: {} }; }

  G.motor.bancoVazio = bancoVazio;
  G.motor.normalizar = normalizar;
  G.motor.mesclar = mesclar;
  G.motor.mesclarBancos = mesclarBancos;
})(typeof window !== 'undefined' ? (window.G = window.G || {}) : (globalThis.G = globalThis.G || {}));
