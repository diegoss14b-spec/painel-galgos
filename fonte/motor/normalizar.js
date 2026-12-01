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
  function montarRun(x, fonte) {
    var dh = dataHora(x.quando), pistaId = lerId(x.pistaId);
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

  /** item = { rota, params, corpo (string JSON), ts } -> lote, ou { vazio: true } quando não há nada aproveitável. */
  function normalizar(item) {
    try {
      if (!ehObjeto(item)) return { vazio: true };
      var rota = /\/(meeting|card|dog|results)\/blocks\.sd/i.exec(typeof item.rota === 'string' ? item.rota : '');
      if (!rota) return { vazio: true };
      var corpo = item.corpo;
      if (typeof corpo === 'string') {
        if (corpo.trim() === '') return { vazio: true };       // o site responde 200 com corpo vazio em algumas páginas
        try { corpo = JSON.parse(corpo); } catch (e) { return { vazio: true }; }
      }
      if (!ehObjeto(corpo)) return { vazio: true };
      var p = ehObjeto(item.params) ? item.params : {};
      // captura sem carimbo de hora ainda precisa marcar "esta página já foi capturada" em fontes (0 = não capturada)
      var ts = positivo(item.ts) === null ? 1 : Math.floor(positivo(item.ts));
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
    extras(st, inc);
  }

  // ---------- cão ----------
  var CAMPOS_CAO = ['nome', 'sexo', 'cor', 'nascimento', 'pai', 'mae', 'treinador', 'cio'];
  function juntarCao(st, inc) {
    var tsS = limpo(st.atualizado, 'n') || 0, tsI = inc.atualizado || 0;
    CAMPOS_CAO.forEach(function (k) { if (entra(st[k], inc[k], tsS, tsI)) st[k] = inc[k]; });      // campo não nulo mais novo vence
    st.completo = st.completo === true || inc.completo === true;       // ficha vitalícia capturada uma vez vale para sempre
    st.atualizado = Math.max(tsS, tsI);
    extras(st, inc);
  }

  // ---------- corrida ----------
  var CAMPOS_CORRIDA = ['pistaId', 'pista', 'pais', 'data', 'hora', 'numero', 'grade', 'distancia', 'tipo', 'tipoDesc', 'premio'];
  var CAMPOS_CORREDOR = ['nome', 'comentario', 'topSpeed', 'previsaoRP', 'formaCurta', 'treinador', 'semente', 'handicapM'];

  function novoCorredor(ic, trap) {
    var c = moldeCorredor(trap);
    Object.keys(ic).forEach(function (k) { if (k !== 'trap' && !vazio(ic[k])) c[k] = ic[k]; });
    c.vago = false; c.reserva = ic.reserva === true; c.naoCorre = ic.naoCorre === true;
    return c;
  }
  function juntarCorredor(sc, ic, tsS, tsI, tsCardS, tsCardI) {
    CAMPOS_CORREDOR.forEach(function (k) { if (entra(sc[k], ic[k], tsS, tsI)) sc[k] = ic[k]; });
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
    var troca;
    if (!ehObjeto(st.stats)) troca = true;
    else if (igual(st.stats, inc.stats)) troca = false;
    // a aba Stats (com carimbo em fontes.stats) vale mais que o cabeçalho da ficha do cão, que não traz trap+categoria
    else if (fi.stats > 0 && fs.stats > 0) troca = fi.stats !== fs.stats ? fi.stats > fs.stats : maior(st.stats, inc.stats) !== st.stats;
    else if (fi.stats > 0 || fs.stats > 0) troca = fi.stats > 0;
    else troca = maior(st.stats, inc.stats) !== st.stats;
    if (troca) st.stats = inc.stats;                           // retrato de um momento: troca inteiro, não mistura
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
  /** Precedência campo a campo: dog > form > resultado. A fonte menor só preenche o que falta. */
  function juntarRun(st, inc) {
    var ps = pesoFonte(st.fonte), pi = pesoFonte(inc.fonte);
    var manda = pi >= ps;                                      // fonte melhor, ou a mesma fonte capturada de novo
    // Exceção (dog/ESQUEMA 9.2): distância batida e grade de trial valem as da aba Form quando as fontes divergem.
    // O run não guarda de onde veio cada campo; então a ficha do cão nunca troca um valor que pode ter vindo do Form.
    var cede = inc.fonte === 'form' || (ps <= 1 && manda);
    CAMPOS_RUN.forEach(function (k) {
      var vi = inc[k];
      if (vi === null) return;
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
  function aplicarLote(banco, lote) {
    var m = { corridas: {}, caes: {}, runs: {}, resultados: {}, pistas: {} };
    lista(lote.pistas).forEach(function (x) { guardar(banco.pistas, x, moldePista, limparPista, juntarPista, null, m.pistas); });
    lista(lote.caes).forEach(function (x) { guardar(banco.caes, x, moldeCao, limparCao, juntarCao, 'cao', m.caes); });
    lista(lote.corridas).forEach(function (x) { guardar(banco.corridas, x, moldeCorrida, limparCorrida, juntarCorrida, 'corrida', m.corridas); });
    lista(lote.resultados).forEach(function (x) { guardar(banco.resultados, x, moldeResultado, limparResultado, juntarResultado, null, m.resultados); });
    lista(lote.runs).forEach(function (it) {
      if (!ehObjeto(it) || !ehObjeto(it.run)) return;
      var dogId = idLivre(it.dogId), inc = limparRun(it.run), ch = chaveDoRun(inc);
      if (dogId === null || ch === null) return;
      if (!proprio(banco.runs, dogId) || !ehObjeto(banco.runs[dogId])) banco.runs[dogId] = {};
      var mapa = banco.runs[dogId], st = proprio(mapa, ch) && ehObjeto(mapa[ch]) ? mapa[ch] : null, antes = null;
      if (st === it.run) return;
      if (st) antes = JSON.stringify(st);
      else { st = moldeRun(); mapa[ch] = st; }
      juntarRun(st, inc);
      st.chave = ch;                                           // deduplicação: uma linha por (cão, data e hora, pista)
      if (antes === null || JSON.stringify(st) !== antes) m.runs[dogId] = true;
    });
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
