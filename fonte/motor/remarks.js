/* Leitura das observações de corrida ("remarks"): vocabulário embutido, tradução para português e síntese
   (estilo, largada, liderança e problemas de trânsito). Entende a abreviação das formas (W, RnOn, Rls-Mid, Ld-1),
   a dos resultados (Wide, RanOn, RlsToMid, LdTo1) e o texto por extenso ('rails, slow away, ran on').
   O texto vem das capturas e é só dado: nada aqui lança, e o que não for entendido vira token 'outro'
   (se trouxer uma palavra de trânsito conhecida, ainda conta como problema: ver `resgatar`).
   Fica em G.motor.remarks: ler(texto), ocorrencias(leitura) e glossario. */
(function (G) {
  'use strict';
  G.motor = G.motor || {};

  // As strings reais têm até 5 tokens curtos (o maior tem 21 caracteres); os limites existem só para lixo não travar o painel.
  var MAX_TOKENS = 40, MAX_TOKEN = 64;

  var CATEGORIA = { larg: 'largada', pos: 'posicao', mov: 'posicao', lid: 'lideranca', prob: 'problema', fim: 'final', outro: 'outro' };
  var EFEITO = { '+': 'positivo', '-': 'negativo', '0': 'neutro' };
  var HT = 'tempo cronometrado à mão';
  var tem = Object.prototype.hasOwnProperty;

  // ---------------------------------------------------------------------------------------------
  // Vocabulário. Cada token-base tem a frase que entra na tradução. `aux` é o verbo que falta quando
  // a frase é um particípio ('apertado' -> 'foi apertado'); sem `aux` a frase já é um verbo ('caiu').
  // ---------------------------------------------------------------------------------------------
  var BASES = [];    // definições na ordem de registo (viram o glossário)
  var LEXICO = {};   // 1ª letra -> grafias; a maior casa primeiro (Fcd-Ckd antes de Fcd-Ck)

  function grafia(g, def) {
    var l = g.charAt(0);
    (LEXICO[l] = LEXICO[l] || []).push({ g: g, def: def });
  }
  function base(token, tipo, efeito, frase, ingles, extra) {
    var d = { token: token, tipo: tipo, categoria: CATEGORIA[tipo], efeito: EFEITO[efeito], frase: frase, ingles: ingles, aux: '' }, k;
    for (k in extra) if (tem.call(extra, k)) d[k] = extra[k];
    BASES.push(d);
    grafia(token, d);
    (d.grafias || []).forEach(function (g) { grafia(g, d); });
  }

  // Largada. `saida` alimenta o campo de síntese; `ritmo` marca os que falam da velocidade até a 1ª curva,
  // que só decidem a largada quando não há token da saída das caixas (SAw,EP = largou devagar).
  base('QAw', 'larg', '+', 'largou rápido', 'quick away', { saida: 'rapida', grafias: ['QuickAw', 'QAway', 'QuickAway', 'QckAw'] });
  base('VQAw', 'larg', '+', 'largou muito rápido', 'very quick away', { saida: 'rapida', grafias: ['VQuickAw', 'VQAway', 'VQuickAway'] });
  base('FAw', 'larg', '+', 'largou rápido', 'fast away', { saida: 'rapida', grafias: ['FastAw', 'FAway', 'FastAway'] });
  base('EvAw', 'larg', '0', 'largou junto com os outros', 'even away', { saida: 'normal', grafias: ['EvenAw', 'EvAway', 'EvenAway', 'ModAw', 'ModAway'] });
  base('SAw', 'larg', '-', 'largou devagar', 'slow away', { saida: 'lenta', grafias: ['SlowAw', 'SAway', 'SlowAway', 'SlAw', 'Slaw'] });
  base('VSAw', 'larg', '-', 'largou muito devagar', 'very slow away', { saida: 'muito_lenta', grafias: ['VSlowAw', 'VSAway', 'VSlowAway', 'VSlAw', 'VSlaw'] });
  base('MsdBrk', 'larg', '-', 'largou atrasado', 'missed break', { saida: 'lenta', glosa: 'largou atrasado: perdeu o tempo da largada', grafias: ['MissedBrk', 'MissedBreak', 'MsdBreak', 'MsdBk'] });
  base('EP', 'larg', '+', 'mostrou velocidade no início', 'early pace', { saida: 'rapida', ritmo: true, glosa: 'mostrou velocidade no início, até a 1ª curva', grafias: ['EPace', 'EarlyP', 'EarlyPace'] });
  base('LckdEP', 'larg', '-', 'faltou velocidade no início', 'lacked early pace', { saida: 'lenta', ritmo: true, grafias: ['LckEP', 'LackedEP', 'LckdEPace'] });

  // Linha de corrida. `frase` vale com local (MidRnIn = pelo meio na reta final); `longa` quando é a linha da prova toda.
  base('Rls', 'pos', '0', 'junto à cerca', 'rails', { longa: 'por dentro, junto à cerca', de: 'da cerca', para: 'para a cerca', estilo: 'rails', aux: 'ficou ', grafias: ['Rails'] });
  base('Mid', 'pos', '0', 'pelo meio', 'middle', { longa: 'pelo meio da pista', de: 'do meio', para: 'para o meio', estilo: 'meio', aux: 'ficou ', grafias: ['Middle'] });
  base('W', 'pos', '0', 'aberto', 'wide', { longa: 'aberto, por fora', de: 'de fora', para: 'para fora', estilo: 'aberto', aux: 'ficou ', grafias: ['Wide'], nota: 'nos resultados: Wide' });
  base('VW', 'pos', '-', 'muito aberto', 'very wide', { longa: 'muito aberto, bem por fora', de: 'de bem por fora', para: 'para bem por fora', estilo: 'aberto', aux: 'ficou ', grafias: ['VWide'] });
  // 'ToRls' só é palavra no começo do token; no meio, 'To' liga origem e destino (MidToRls).
  base('ToRls', 'mov', '0', 'buscou a cerca', 'to rails', { soInicio: true, grafias: ['ToRails'] });
  base('RnW', 'mov', '-', 'abriu', 'ran wide', { glosa: 'abriu no local indicado', grafias: ['RanW', 'RanWide', 'RL'] });
  base('CutIn', 'mov', '0', 'cortou para dentro', 'cut in', { glosa: 'cortou para dentro no local indicado' });

  // Liderança e colocação. `faixa`: o formato decide o sentido (Ld3 assumiu, Ld-3 liderou até, Ld1-3 de/até).
  base('Ld', 'lid', '+', 'liderou', 'led', { lidera: true, faixa: true, grafias: ['Led'], exemplo: 'Ld3 = assumiu a ponta na curva 3; Ld-3 ou LdTo3 = liderou até a curva 3; Ld1-3 = liderou da curva 1 até a curva 3' });
  base('ALd', 'lid', '+', 'liderou de ponta a ponta', 'always led', { lidera: true, grafias: ['ALed', 'AlwaysLed'] });
  base('SnLd', 'lid', '+', 'logo assumiu a ponta', 'soon led', { lidera: true, faixa: true, grafias: ['SnLed', 'SoonLed'] });
  base('DispLd', 'lid', '0', 'disputou a ponta', 'disputed lead', { lidera: true, grafias: ['DispLead', 'DisputedLead'] });
  base('DrewClr', 'lid', '+', 'abriu vantagem', 'drew clear', { lidera: true, grafias: ['DrewClear'] });
  base('Chl', 'lid', '+', 'desafiou o líder', 'challenged', { glosa: 'desafiou o líder no local indicado', grafias: ['Challenged'] });
  base('Cght', 'lid', '0', 'alcançado', 'caught', { aux: 'foi ', glosa: 'foi alcançado', grafias: ['Caught'], exemplo: 'Ld-CghtNrLn = liderou até perto da chegada, onde foi alcançado' });
  base('AHandy', 'lid', '0', 'correu sempre perto dos líderes', 'always handy', { grafias: ['AlwaysHandy'] });

  // Problemas de trânsito: o mesmo conjunto que a calibração usou para medir o custo em tempo.
  // `grave` pesa 2 na gravidade (bloqueio, queda, batida na cerca, tropeço).
  // `forte` é a frase com "badly" quando 'muito ...' ou '... feio' soaria estranho ('muito bloqueado').
  base('Crd', 'prob', '-', 'apertado', 'crowded', { aux: 'foi ', glosa: 'apertado entre os adversários', grafias: ['Crowded'] });
  base('CrdW', 'prob', '-', 'apertado e levado para fora', 'crowded wide', { aux: 'foi ', grafias: ['CrowdedWide'] });
  base('Bmp', 'prob', '-', 'levou um tranco', 'bumped', { grafias: ['Bumped'] });
  base('Blk', 'prob', '-', 'bloqueado', 'baulked', { aux: 'foi ', grave: true, glosa: 'bloqueado por outro galgo', forte: 'bloqueado em cheio', grafias: ['Baulked', 'Balked'] });
  base('Imp', 'prob', '-', 'atrapalhado', 'impeded', { aux: 'foi ', glosa: 'atrapalhado por outro galgo', grafias: ['Impeded'] });
  base('Stmb', 'prob', '-', 'tropeçou', 'stumbled', { grave: true, grafias: ['Stb', 'Stumbled'] });
  base('Fcd-Ck', 'prob', '-', 'forçado a frear', 'forced to check', { aux: 'foi ', grafias: ['Fcd-Ckd', 'FcdCkd', 'FcdCk', 'FcdToCk', 'FcdToCkd', 'FcdTCk', 'FcdTCkd', 'ForcedToCk', 'ForcedTCk'], nota: 'também Fcd-Ckd', forte: 'forçado a frear bruscamente' });
  base('Ckd', 'prob', '-', 'freou', 'checked', { grafias: ['Ck', 'Checked'], forte: 'freou bruscamente' });
  base('FcdW', 'prob', '-', 'forçado a abrir', 'forced wide', { aux: 'foi ', forte: 'forçado a abrir muito', grafias: ['FcdWide', 'ForcedWide'] });
  base('HitRls', 'prob', '-', 'bateu na cerca', 'hit rails', { grave: true, forte: 'bateu forte na cerca', grafias: ['HitRails'] });
  base('Awk', 'prob', '-', 'desajeitado', 'awkward', { aux: 'ficou ', glosa: 'desajeitado no local indicado', grafias: ['Awkward'] });
  base('Fell', 'prob', '-', 'caiu', 'fell', { grave: true });
  base('KO', 'prob', '-', 'derrubado', 'knocked over', { aux: 'foi ', grave: true, forte: 'derrubado com violência', grafias: ['KnockedOver'] });
  base('Bd', 'prob', '-', 'derrubado', 'brought down', { aux: 'foi ', grave: true, glosa: 'derrubado por outro galgo', nota: 'leitura provável', forte: 'derrubado com violência' });

  // Final de prova.
  base('RnOn', 'fim', '+', 'veio forte no fim', 'ran on', { grafias: ['RanOn'], nota: 'nos resultados: RanOn' });
  base('FnWll', 'fim', '+', 'terminou bem', 'finished well', { grafias: ['FinWll', 'FinWl', 'FnWl', 'FinishedWell'] });
  base('StydWll', 'fim', '+', 'aguentou bem a distância', 'stayed well', { grafias: ['StayedWell'] });
  base('StydOn', 'fim', '+', 'manteve o ritmo até o fim', 'stayed on', { grafias: ['StayedOn'] });
  base('HldOn', 'fim', '+', 'segurou a ponta até o fim', 'held on', { lidera: true, grafias: ['HeldOn'] });
  base('Fdd', 'fim', '-', 'cansou no fim', 'faded', { grafias: ['Fd', 'Faded'] });
  base('Wknd', 'fim', '-', 'perdeu força no fim', 'weakened', { grafias: ['Weakened'] });
  base('EvCh', 'fim', '0', 'teve todas as chances', 'every chance', { glosa: 'teve todas as chances: correu sem desculpa', grafias: ['EveryChance', 'EvChance'] });
  base('CmAgn', 'fim', '+', 'reagiu depois de ser ultrapassado', 'came again', { grafias: ['CmAg', 'CameAgain'] });
  base('NvrShwd', 'fim', '-', 'nunca apareceu na disputa', 'never showed', { grafias: ['NvShw', 'NvrShw', 'NeverShowed'] });
  base('GngWll', 'fim', '+', 'vinha bem', 'going well', { grafias: ['GoingWell'] });
  base('Outp', 'fim', '-', 'não acompanhou o ritmo', 'outpaced', { grafias: ['OutP', 'Outpaced'] });

  // Outros: corrida limpa e motivos de retirada (linhas de não corredor).
  base('ClrRn', 'outro', '0', 'teve corrida limpa, sem trânsito', 'clear run', { grafias: ['ClrRun', 'ClearRun'] });
  base('MsdTrbl', 'outro', '+', 'escapou da confusão', 'missed trouble', { grafias: ['MissedTrbl', 'MissedTrouble'] });
  base('Lame', 'outro', '0', 'retirado por estar manco', 'lame');
  base('NnArrvl', 'outro', '0', 'retirado: não compareceu', 'non arrival', { grafias: ['Non Arrival', 'NonArrival'] });
  base('In Season', 'outro', '0', 'retirada por estar no cio', 'in season', { grafias: ['InSeason'] });
  base('WtVartn', 'outro', '0', 'retirado por variação de peso', 'weight variation');
  base('ByStwds', 'outro', '0', 'retirado pelos comissários', 'by stewards');

  // Modificadores de intensidade (prefixo em SltCrd1, sufixo em StmbSltStt).
  grafia('Slt', { mod: 'Slt' });
  grafia('Bdly', { mod: 'Bdly' });

  Object.keys(LEXICO).forEach(function (l) { LEXICO[l].sort(function (a, b) { return b.g.length - a.g.length; }); });

  var POR_TOKEN = {};   // token-base -> definição (só chaves do vocabulário acima)
  BASES.forEach(function (d) { POR_TOKEN[d.token] = d; });

  // Locais do percurso, na ordem em que aparecem: largada, reta inicial, curva 1, 1/4, curva 2, 1/2, curva 3, 3/4, curva 4, reta final, linha.
  // `cod` é o código público (campo `onde`). As caixas contam como 'largada' e a linha de chegada como 'reta_final';
  // a diferença fica só na tradução. Curvas vão até a 8: as capturas só têm até a 6 (provas de 575 a 630 m), mas as
  // maratonas têm 8 curvas e 'Crd7' não pode virar token desconhecido (o problema sumiria da conta).
  var LOCAL = {
    Stt: { cod: 'largada', em: 'na largada', de: 'da largada', ate: 'até a largada' },
    Trps: { cod: 'largada', em: 'na saída das caixas', de: 'da saída das caixas', ate: 'até a saída das caixas' },
    RnUp: { cod: 'subida', em: 'na reta inicial', de: 'da reta inicial', ate: 'até a reta inicial' },
    '1/4': { cod: '1/4', em: 'a 1/4 do percurso', de: 'de 1/4 do percurso', ate: 'até 1/4 do percurso' },
    '1/2': { cod: '1/2', em: 'na metade do percurso', de: 'da metade', ate: 'até a metade' },
    '3/4': { cod: '3/4', em: 'a 3/4 do percurso', de: 'de 3/4 do percurso', ate: 'até 3/4 do percurso' },
    RnIn: { cod: 'reta_final', em: 'na reta final', de: 'da reta final', ate: 'até a reta final' },
    NrLn: { cod: 'reta_final', em: 'perto da chegada', de: 'de perto da chegada', ate: 'até perto da chegada' }
  };
  // grafias previstas para o dialeto dos resultados, da GBGB e da GRI Irlanda (NrL, Ri, Ru, BS)
  LOCAL.RunUp = LOCAL.RnUp;
  LOCAL.RunIn = LOCAL.RnIn;
  LOCAL.NrL = LOCAL.NrLn;
  LOCAL.Ri = LOCAL.RnIn;
  LOCAL.RI = LOCAL.RnIn;
  LOCAL.Ru = LOCAL.RnUp;
  LOCAL.RU = LOCAL.RnUp;
  LOCAL.BS = LOCAL['1/2'];
  (function () {
    for (var n = 1; n <= 8; n++) LOCAL[n] = { cod: 'c' + n, curva: n, em: 'na curva ' + n, de: 'da curva ' + n, ate: 'até a curva ' + n };
  })();

  // Texto por extenso dos resultados: cada expressão vale o símbolo abreviado equivalente ('' = palavra ignorada).
  var EXTENSO = {
    'rails': 'Rls', 'middle': 'Mid', 'wide': 'W', 'very wide': 'VW', 'ran wide': 'RnW', 'cut in': 'CutIn', 'moved to rails': 'ToRls',
    'quick away': 'QAw', 'quickly away': 'QAw', 'very quick away': 'VQAw', 'very quickly away': 'VQAw', 'fast away': 'FAw',
    'even away': 'EvAw', 'evenly away': 'EvAw', 'slow away': 'SAw', 'slowly away': 'SAw', 'very slow away': 'VSAw', 'very slowly away': 'VSAw',
    'missed break': 'MsdBrk', 'early pace': 'EP', 'lacked early pace': 'LckdEP',
    'led': 'Ld', 'always led': 'ALd', 'soon led': 'SnLd', 'disputed lead': 'DispLd', 'drew clear': 'DrewClr', 'challenged': 'Chl',
    'caught': 'Cght', 'always handy': 'AHandy',
    'crowded': 'Crd', 'crowded wide': 'CrdW', 'bumped': 'Bmp', 'baulked': 'Blk', 'balked': 'Blk', 'impeded': 'Imp', 'stumbled': 'Stmb',
    'forced to check': 'Fcd-Ck', 'checked': 'Ckd', 'forced wide': 'FcdW', 'hit rails': 'HitRls', 'awkward': 'Awk', 'fell': 'Fell',
    'knocked over': 'KO', 'brought down': 'Bd', 'slightly': 'Slt', 'badly': 'Bdly',
    'ran on': 'RnOn', 'finished well': 'FnWll', 'stayed well': 'StydWll', 'stayed on': 'StydOn', 'held on': 'HldOn', 'faded': 'Fdd',
    'weakened': 'Wknd', 'every chance': 'EvCh', 'came again': 'CmAgn', 'never showed': 'NvrShwd', 'going well': 'GngWll', 'outpaced': 'Outp',
    'clear run': 'ClrRn', 'missed trouble': 'MsdTrbl', 'lame': 'Lame', 'non arrival': 'NnArrvl', 'in season': 'In Season',
    'weight variation': 'WtVartn', 'by stewards': 'ByStwds', 'hand timed': '(HT)', '(ht)': '(HT)',
    'to': '-', 'and': '&', '&': '&', 'from': 'Fr', 'at': '', 'the': '', 'bend': '', 'bends': '',
    '1/4': '1/4', '1/2': '1/2', '3/4': '3/4',
    'quarter': '1/4', 'half': '1/2', 'halfway': '1/2', 'three quarters': '3/4', 'three-quarters': '3/4',
    'start': 'Stt', 'traps': 'Trps', 'run up': 'RnUp', 'run-up': 'RnUp', 'run in': 'RnIn', 'run-in': 'RnIn', 'near line': 'NrLn'
  };
  // Curvas ('first', '1', '1st') e colocações ('always second', 'soon 3rd'), geradas para não faltar nenhuma.
  (function () {
    var ORD = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'], SUF = ['st', 'nd', 'rd'], n, nome, curto;
    for (n = 1; n <= 8; n++) {
      nome = ORD[n - 1];
      curto = n + (SUF[n - 1] || 'th');
      EXTENSO[nome] = EXTENSO[String(n)] = EXTENSO[curto] = String(n);
      if (n >= 2 && n <= 6) {
        EXTENSO['always ' + nome] = EXTENSO['always ' + curto] = 'A' + curto;
        EXTENSO['soon ' + nome] = EXTENSO['soon ' + curto] = 'Sn' + curto;
      }
    }
  })();

  // ---------------------------------------------------------------------------------------------
  // Varredura: um token (entre vírgulas) vira átomos — palavra, local, ligação, modificador, (HT).
  // ---------------------------------------------------------------------------------------------
  var MINUSCULA = /[a-z]/;
  var RE_COLOCADO = /^(A|Sn) ?([1-6])(st|nd|rd|th)(?![a-z])|^([1-6])(st|nd|rd|th)(?![a-z])/;               // A2nd, A 2nd, Sn2nd, 2ndFr1-4
  var RE_LOCAL = /^(?:(RnUp|RnIn|NrLn|NrL|Stt|Trps|RunUp|RunIn|Ri|RI|Ru|RU|BS)(?![a-z])|(1\/4|1\/2|3\/4)(?![0-9])|([1-8])(?![0-9a-z\/]))/;
  // LdTo1, 2ndFr1-4. O dialeto dos resultados põe espaço antes de fração ('SltCrd 1/2'): 'LdTo 1/2' também tem de valer.
  var RE_ATE_DESDE = /^(To|Frm|Fr)(?= ?[A-Z0-9])/;

  /** Palavra do vocabulário que começa na posição i (não pode continuar em minúscula: o W de Wknd não é "wide"). */
  function casar(s, i) {
    var lista = LEXICO[s.charAt(i)], k, g;
    if (!lista) return null;
    for (k = 0; k < lista.length; k++) {
      g = lista[k].g;
      if (s.substr(i, g.length) === g && !MINUSCULA.test(s.charAt(i + g.length)) && (i === 0 || !lista[k].def.soInicio)) return lista[k];
    }
    return null;
  }
  function ehProblema(p) { return !!p && p.def.tipo === 'prob'; }

  /** Colocação sem liderar: A2nd (sempre em 2º), Sn2nd (logo em 2º), 2nd (em 2º no trecho). */
  function colocado(prefixo, n, sufixo) {
    var frase = prefixo === 'A' ? 'correu sempre em ' + n + 'º' : prefixo === 'Sn' ? 'logo ficou em ' + n + 'º' : 'em ' + n + 'º';
    return { token: prefixo + n + sufixo, tipo: 'lid', categoria: 'lideranca', efeito: 'neutro', frase: frase, aux: prefixo ? '' : 'ficou ' };
  }

  /** Devolve os átomos do token ou null se houver qualquer pedaço fora do vocabulário (o token inteiro fica sem leitura).
      Cada átomo leva `esp`: veio depois de espaço (ou abre o token); serve para não emendar palavras coladas. */
  function varrer(s) {
    var at = [], i = 0, n = s.length, esp = true, c, m, p;
    function por(a, salto) { a.esp = esp; esp = false; at.push(a); i += salto; }
    while (i < n) {
      c = s.charAt(i);
      if (c === ' ') { esp = true; i++; continue; }
      if (c === '&' || c === '-') { por({ t: 'c', v: c }, 1); continue; }
      if (c === '(' && s.substr(i, 4) === '(HT)') { por({ t: 'ht' }, 4); continue; }
      // a colocação só abre o token (2ndFr1-4, A 2nd); no meio, um dígito é sempre local
      if (i === 0 && (m = RE_COLOCADO.exec(s.substr(0, 7)))) { por({ t: 'w', def: colocado(m[1] || '', m[2] || m[4], m[3] || m[5]) }, m[0].length); continue; }
      p = casar(s, i);
      if (p) {
        // 'BdBmp1' é "badly bumped"; 'Bd1/4' é o cão derrubado
        if (p.def.token === 'Bd' && ehProblema(casar(s, i + 2))) { por({ t: 'm', v: 'Bdly' }, 2); continue; }
        por(p.def.mod ? { t: 'm', v: p.def.mod } : { t: 'w', def: p.def }, p.g.length);
        continue;
      }
      if (c === 'B' && ehProblema(casar(s, i + 1))) { por({ t: 'm', v: 'Bdly' }, 1); continue; }           // BCrd1 = badly crowded
      if ((m = RE_LOCAL.exec(s.substr(i, 6)))) { por({ t: 'l', k: m[1] || m[2] || m[3] }, m[0].length); continue; }
      if ((m = RE_ATE_DESDE.exec(s.substr(i, 5)))) { por({ t: 'c', v: m[1] === 'To' ? '-' : 'Fr' }, m[1].length); continue; }
      return null;
    }
    return at;
  }

  /** Frase por extenso (minúsculas) -> átomos, pela expressão mais longa primeiro; null se alguma palavra não for conhecida. */
  function porExtenso(frase) {
    var pal = frase.replace(/[.;:!]+$/, '').split(' '), at = [], i = 0, n, chave, simbolo, parte;
    while (i < pal.length) {
      simbolo = null;
      for (n = Math.min(3, pal.length - i); n >= 1 && simbolo === null; n--) {
        chave = pal.slice(i, i + n).join(' ');
        if (tem.call(EXTENSO, chave)) { simbolo = EXTENSO[chave]; i += n; }
      }
      if (simbolo === null) return null;
      if (simbolo === '') continue;
      parte = simbolo === 'Fr' ? [{ t: 'c', v: 'Fr' }] : varrer(simbolo);
      if (!parte) return null;
      at = at.concat(parte);
    }
    return at.length ? at : null;
  }

  // ---------------------------------------------------------------------------------------------
  // Interpretação: átomos -> eventos { def, mod, locais, de, ate, para, fim }.
  // ---------------------------------------------------------------------------------------------
  /** Devolve { eventos, ht } ou null quando a sequência não faz sentido (ligação solta, local sem palavra...). */
  function interpretar(at) {
    var evs = [], cur = null, mod = null, lig = null, ht = false, i, a, ant, e, prox, pts;
    if (!at) return null;
    for (i = 0; i < at.length; i++) {
      a = at[i];
      if (a.t === 'ht') { ht = true; continue; }
      if (a.t === 'c') {
        if (!cur || lig) return null;
        lig = a.v;
        continue;
      }
      if (a.t === 'm') {
        ant = at[i - 1];
        if (at[i + 1] && at[i + 1].t === 'w') {                                  // prefixo da palavra seguinte: SltCrd1
          if (mod) return null;
          mod = a.v;
        } else if (cur && !lig && !cur.mod && ant && ant.t === 'w') cur.mod = a.v;   // sufixo da palavra anterior: StmbSltStt
        else return null;
        continue;
      }
      if (a.t === 'w') {
        if (cur && lig === '-' && !mod && cur.def.tipo === 'pos' && a.def.tipo === 'pos' && !cur.para && !temLocal(cur)) {
          cur.para = a.def;                                                      // Rls-Mid, MidToWide: origem e destino
          lig = null;
          continue;
        }
        e = { def: a.def, mod: mod, lig: lig, locais: [], de: null, ate: null, para: null, fim: null, junto: false, narrado: false };
        if (cur && lig === '-' && cur.def.faixa && !cur.ate && !cur.fim) cur.fim = e;   // Ld1-Crd3: liderou até ser apertado
        evs.push(e);
        cur = e; mod = null; lig = null;
        continue;
      }
      // local
      if (!cur || mod) return null;
      if (lig === '-') {
        if (cur.ate) return null;
        cur.ate = a.k;
        if (!cur.de && cur.locais.length) cur.de = cur.locais.pop();             // Ld1-4: o 1 passa a ser o início da faixa
      } else if (lig === 'Fr') cur.de = a.k;
      else cur.locais.push(a.k);
      lig = null;
    }
    if (lig || mod) return null;
    if (!evs.length) return ht ? { eventos: evs, ht: true } : null;
    // Blk&Fell1, Crd&Ld4: quem vem antes (com "&" ou colado) sem local próprio aconteceu no local do seguinte
    for (i = evs.length - 2; i >= 0; i--) {
      e = evs[i]; prox = evs[i + 1];
      if (prox.lig === '-' || temLocal(e) || e.fim || e.para) continue;
      pts = prox.locais.length ? prox.locais : (prox.de ? [prox.de] : []);
      if (pts.length) { e.locais = pts.slice(); e.junto = !prox.de && !prox.ate && !prox.fim; }
    }
    // quem encerrou a liderança dá o "até": Ld1-Crd3 = da curva 1 até a curva 3
    evs.forEach(function (x) {
      if (!x.fim) return;
      if (!x.de && x.locais.length) x.de = x.locais.pop();
      if (x.fim.locais.length) x.ate = x.fim.locais[0];
    });
    return { eventos: evs, ht: ht };
  }
  function temLocal(e) { return e.locais.length > 0 || !!e.de || !!e.ate; }

  /** Códigos públicos dos locais de um evento, sem repetir: 'c1'..'c8', 'largada', 'subida', 'reta_final', '1/4', '1/2', '3/4'. */
  function ondeDe(e) {
    var chaves = (e.de ? [e.de] : []).concat(e.ate ? [e.ate] : [], e.locais), out = [];
    chaves.forEach(function (k) { var c = LOCAL[k].cod; if (out.indexOf(c) < 0) out.push(c); });
    return out;
  }
  /** 0.5 = leve (Slt), 2 = forte (Bdly ou tipo grave), 1 = normal. O modificador escrito manda sobre o tipo. */
  function intensidadeDe(e) { return e.mod === 'Slt' ? 0.5 : e.mod === 'Bdly' ? 2 : e.def.grave ? 2 : 1; }

  // ---------------------------------------------------------------------------------------------
  // Tradução.
  // ---------------------------------------------------------------------------------------------
  function lista(xs) { return xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' e ' + xs[xs.length - 1]; }
  function em(chaves) {
    var soCurvas = chaves.length > 1 && chaves.every(function (k) { return !!LOCAL[k].curva; });
    if (soCurvas) return 'nas curvas ' + lista(chaves.map(function (k) { return String(LOCAL[k].curva); }));
    return lista(chaves.map(function (k) { return LOCAL[k].em; }));
  }
  function ondeFrase(e) {
    var p = [];
    if (e.de && e.ate) p.push(LOCAL[e.de].de + ' ' + LOCAL[e.ate].ate);
    else if (e.ate) p.push(LOCAL[e.ate].ate);
    else if (e.de) p.push('a partir ' + LOCAL[e.de].de);
    if (e.locais.length) p.push(em(e.locais));
    return p.length ? ' ' + p.join(' e ') : '';
  }
  function graduar(frase, mod, verbo) {
    if (mod === 'Slt') return verbo ? frase + ' de leve' : 'levemente ' + frase;
    if (mod === 'Bdly') return verbo ? frase + ' feio' : 'muito ' + frase;
    return frase;
  }
  /** A frase do evento já é um verbo? (linha de corrida sem local vira 'correu ...') */
  function ehVerbo(e) { return e.def.tipo === 'pos' ? !temLocal(e) : !e.def.aux; }
  function nucleo(e) {
    var d = e.def;
    if (d.tipo === 'pos') {
      if (e.para) return 'correu ' + d.de + ' ' + e.para.para;
      return temLocal(e) ? graduar(d.frase, e.mod, false) : 'correu ' + graduar(d.longa, e.mod, false);
    }
    if (d.faixa) {
      if (d.token === 'SnLd') return d.frase + (e.ate || e.fim ? ' e liderou' : '');
      return e.ate || e.fim || !temLocal(e) ? 'liderou' : 'assumiu a ponta';     // LdNrLn assumiu; Ld-NrLn liderou até
    }
    return graduar(d.frase, e.mod, !d.aux);
  }
  /** Como a liderança terminou: 'liderou da curva 1 até a curva 3, onde foi apertado'. */
  function desfecho(e) {
    var f = e.fim, n;
    if (!f) return '';
    f.narrado = true;
    n = (ehVerbo(f) ? '' : f.def.aux) + nucleo(f);
    if (f.locais.length === 1 && e.ate) return ', onde ' + n;
    if (f.locais.length > 1) return ' e ' + n + ' ' + em(f.locais);
    return ', depois ' + n;
  }
  function narrar(evs) {
    var partes = [], i = 0, ant = null, grupo, nucleos, k, n, ult;
    while (i < evs.length) {
      if (evs[i].narrado) { i++; continue; }
      // eventos que dividem o mesmo local saem numa frase só: 'bloqueado e caiu na curva 1'
      grupo = [evs[i]];
      while (grupo[grupo.length - 1].junto && evs[i + grupo.length]) grupo.push(evs[i + grupo.length]);
      nucleos = [];
      for (k = 0; k < grupo.length; k++) {
        n = nucleo(grupo[k]);
        if (ant && ehVerbo(ant) && !ehVerbo(grupo[k])) n = grupo[k].def.aux + n;   // depois de verbo: 'desafiou o líder e foi apertado'
        nucleos.push(n);
        ant = grupo[k];
      }
      ult = grupo[grupo.length - 1];
      partes.push(lista(nucleos) + ondeFrase(ult) + desfecho(ult));
      i += grupo.length;
    }
    return lista(partes);
  }

  // ---------------------------------------------------------------------------------------------
  // Token público e leitura.
  // ---------------------------------------------------------------------------------------------
  function desconhecido(txt) {
    var curto = txt.length > MAX_TOKEN ? txt.slice(0, MAX_TOKEN - 1) + '…' : txt;
    return { pub: { txt: txt, base: curto, categoria: 'outro', pt: curto, efeito: 'neutro' }, eventos: [] };
  }

  var RE_MARCA_HP = /^\(\s*(R\d+(?:\.\d+)?|Scr)\s*\)\s*/i;
  function rotuloMarcaHp(cod) {
    return /^scr$/i.test(cod) ? 'largou do scratch (0 m)' : 'largou com ' + cod.slice(1) + ' m de vantagem';
  }

  function lerToken(txt) {
    var mHp = RE_MARCA_HP.exec(txt);
    if (mHp) {
      var codHp = /^scr$/i.test(mHp[1]) ? 'Scr' : mHp[1].toUpperCase();
      var restoHp = txt.slice(mHp[0].length).trim();
      if (!restoHp) {
        return { pub: { txt: txt, base: '(' + codHp + ')', categoria: 'outro', pt: rotuloMarcaHp(codHp), efeito: 'neutro' }, eventos: [] };
      }
      var subHp = lerToken(restoHp);
      subHp.pub.txt = txt;
      subHp.pub.pt = rotuloMarcaHp(codHp) + '; ' + subHp.pub.pt;
      return subHp;
    }
    var limpo, an = null, evs, probs, principal, t, onde, i;
    if (txt.length <= MAX_TOKEN) {
      limpo = txt.replace(/\s+/g, ' ')
        .replace(/^Cm ?, ?Agn/, 'CmAgn')                                         // 'Cm,Agn(HT)': CmAgn partido por vírgula na origem
        .replace(/^(Rls|Rails|Mid|Middle|W|Wide|VW|VWide)(?:T|-)?(Rls|Rails|Mid|Middle|W|Wide|VW|VWide)$/, '$1-$2');
      an = interpretar(varrer(limpo)) || interpretar(porExtenso(limpo.toLowerCase()));
    }
    if (!an) return desconhecido(txt);
    evs = an.eventos;
    if (!evs.length) return { pub: { txt: txt, base: '(HT)', categoria: 'outro', pt: HT, efeito: 'neutro' }, eventos: evs };
    probs = evs.filter(function (e) { return e.def.tipo === 'prob'; });
    // um token com problema é mostrado como problema (o mais forte); o texto traduz tudo o que ele diz
    principal = evs[0];
    if (probs.length) {
      principal = probs[0];
      for (i = 1; i < probs.length; i++) if (intensidadeDe(probs[i]) > intensidadeDe(principal)) principal = probs[i];
    }
    t = {
      txt: txt,
      base: principal.para ? principal.def.token + '-' + principal.para.token : principal.def.token,
      categoria: principal.def.categoria,
      pt: narrar(evs) + (an.ht ? ' (' + HT + ')' : ''),
      efeito: probs.length ? 'negativo' : principal.para || (principal.def.faixa && (principal.ate || principal.fim)) ? 'neutro' : principal.def.efeito
    };
    onde = ondeDe(principal);
    if (probs.length || onde.length) t.onde = onde;
    if (probs.length) t.intensidade = intensidadeDe(principal);
    return { pub: t, eventos: evs };
  }

  /** Separa por vírgula sem montar listas gigantes: no máximo MAX_TOKENS partes, o resto vai inteiro na última. */
  function separar(s) {
    var partes = [], pos = 0, fim, p, i;
    while (pos < s.length && partes.length < MAX_TOKENS) {
      fim = s.indexOf(',', pos);
      if (fim < 0) fim = s.length;
      p = s.slice(pos, fim).trim();
      if (p) partes.push(p);
      pos = fim + 1;
    }
    for (i = pos; i < s.length; i++) {
      if (s.charCodeAt(i) !== 44 && s.charCodeAt(i) > 32) { partes.push(s.slice(pos).trim()); break; }
    }
    // 'Cm,Agn(HT)' é um token só (CmAgn) que a origem partiu com vírgula
    for (i = 0; i < partes.length - 1; i++) {
      if (partes[i] === 'Cm' && partes[i + 1].slice(0, 3) === 'Agn') partes.splice(i, 2, 'Cm,' + partes[i + 1]);
    }
    return partes;
  }

  var ORDEM_SAIDA = { rapida: 0, normal: 1, lenta: 2, muito_lenta: 3 };
  function pior(a, b) { return a === null || ORDEM_SAIDA[b] > ORDEM_SAIDA[a] ? b : a; }

  /** Lê as observações de uma corrida. Aceita qualquer coisa: o que não for texto com conteúdo dá a leitura vazia.
      Devolve { bruto, tokens: [{ txt, base, categoria, pt, efeito, onde?, intensidade? }], estilo, largada, liderou,
      problemas: [{ base, onde, intensidade }], gravidade, limpa, pt }; cada chamada devolve objetos novos. */
  function ler(texto) {
    var r = { bruto: '', tokens: [], estilo: null, largada: null, liderou: false, problemas: [], gravidade: 0, limpa: true, pt: '' };
    var saida = null, ritmo = null, buscouCerca = false, frases = [];
    if (typeof texto !== 'string') return r;
    r.bruto = texto.trim();
    separar(r.bruto).forEach(function (txt) {
      var lido = lerToken(txt), evs = lido.eventos, unico = evs.length === 1 ? evs[0] : null;
      r.tokens.push(lido.pub);
      frases.push(lido.pub.pt);
      // estilo: só a linha declarada para a prova toda (sem local); numa transição vale o destino
      if (unico && unico.def.tipo === 'pos' && !temLocal(unico)) r.estilo = (unico.para || unico.def).estilo;
      if (unico && unico.def.token === 'ToRls' && !temLocal(unico)) buscouCerca = true;
      evs.forEach(function (e) {
        var d = e.def, onde;
        if (d.lidera) r.liderou = true;
        if (d.tipo === 'larg') { if (d.ritmo) ritmo = pior(ritmo, d.saida); else saida = pior(saida, d.saida); }
        if (d.tipo === 'prob') {
          onde = ondeDe(e);
          r.problemas.push({ base: d.token, onde: onde, intensidade: intensidadeDe(e) });
          r.gravidade += intensidadeDe(e) * Math.max(1, onde.length);
        }
      });
    });
    if (r.estilo === null && buscouCerca) r.estilo = 'rails';
    if (r.tokens.length) r.largada = saida || ritmo || 'normal';
    r.limpa = r.problemas.length === 0;
    r.pt = frases.join('; ');
    return r;
  }

  /** Nº de ocorrências de trânsito contadas por local (Crd1&3 = 2; Blk&Fell1 = 2; Crd sem local = 1), como na calibração. */
  function ocorrencias(leitura) {
    var ps = leitura && leitura.problemas, n = 0, i;
    if (!Array.isArray(ps)) return 0;
    for (i = 0; i < ps.length; i++) if (ps[i]) n += Math.max(1, Array.isArray(ps[i].onde) ? ps[i].onde.length : 0);
    return n;
  }

  // ---------------------------------------------------------------------------------------------
  // Glossário para a tela de ajuda: tokens-base, mais os locais, modificadores e ligações.
  // ---------------------------------------------------------------------------------------------
  var glossario = BASES.map(function (d) {
    var pt = d.glosa || (d.tipo === 'pos' ? 'correu ' + d.longa : d.frase);
    pt += ' (' + d.ingles + (d.nota ? '; ' + d.nota : '') + ')' + (d.exemplo ? '. ' + d.exemplo : '');
    return { token: d.token, categoria: d.categoria, pt: pt, efeito: d.efeito };
  });
  [
    ['Rls-Mid', 'posicao', 'correu da cerca para o meio (rails to middle; nos resultados: RlsToMid)'],
    ['Mid-Rls', 'posicao', 'correu do meio para a cerca (middle to rails; nos resultados: MidToRls)'],
    ['Mid-W', 'posicao', 'correu do meio para fora (middle to wide; nos resultados: MidToWide)'],
    ['W-Mid', 'posicao', 'correu de fora para o meio (wide to middle)'],
    ['A2nd', 'lideranca', 'correu sempre em 2º (always 2nd)'],
    ['A3rd', 'lideranca', 'correu sempre em 3º (always 3rd)'],
    ['Sn2nd', 'lideranca', 'logo ficou em 2º (soon 2nd)'],
    ['2nd', 'lideranca', 'em 2º no trecho indicado. 2ndFr1-4 = em 2º da curva 1 até a curva 4 (vale para 3rd, 4th...)'],
    ['(HT)', 'outro', HT + ', menos preciso (hand timed)'],
    ['1 a 8', 'outro', 'local: número da curva (maratonas têm 8). Crd3 = apertado na curva 3'],
    ['1/4', 'outro', 'local: a 1/4 do percurso, entre as curvas 1 e 2'],
    ['1/2', 'outro', 'local: metade do percurso, entre as curvas 2 e 3'],
    ['3/4', 'outro', 'local: a 3/4 do percurso, entre as curvas 3 e 4'],
    ['Stt', 'outro', 'local: na largada (start)'],
    ['Trps', 'outro', 'local: na saída das caixas (traps)'],
    ['RnUp', 'outro', 'local: reta inicial, da largada até a curva 1 (run-up)'],
    ['RnIn', 'outro', 'local: reta final (run-in)'],
    ['NrLn', 'outro', 'local: perto da linha de chegada (near line)'],
    ['Slt', 'outro', 'intensidade: levemente (slightly). SltCrd1 = levemente apertado na curva 1'],
    ['Bdly', 'outro', 'intensidade: muito, feio (badly)'],
    ['&', 'outro', 'ligação "e": vários locais (Crd1&3) ou dois acontecimentos no mesmo local (Blk&Fell1)'],
    ['-', 'outro', 'ligação "até" ou "para": Ld1-3 = liderou da curva 1 até a curva 3; Rls-Mid = da cerca para o meio. Nos resultados aparece como To'],
    ['Fr', 'outro', 'ligação "desde" (from): 2ndFr1-4 = em 2º da curva 1 até a curva 4']
  ].forEach(function (x) { glossario.push({ token: x[0], categoria: x[1], pt: x[2], efeito: 'neutro' }); });
  glossario.sort(function (a, b) {
    var x = a.token.toLowerCase(), y = b.token.toLowerCase();
    if (a.categoria !== b.categoria) return a.categoria < b.categoria ? -1 : 1;
    return x < y ? -1 : x > y ? 1 : a.token < b.token ? -1 : a.token > b.token ? 1 : 0;
  });

  G.motor.remarks = { ler: ler, ocorrencias: ocorrencias, glossario: glossario };
})(typeof window !== 'undefined' ? (window.G = window.G || {}) : (globalThis.G = globalThis.G || {}));
