/* Conhecimento de domínio das corridas de galgos (Reino Unido/GBGB e Irlanda), sem DOM:
   categorias (grades), classes de distância, faixas de idade e segundos por corpo.
   Os textos são para leigo, em português do Brasil. O que é incerto fica dito como incerto ("em geral",
   "costuma"); código de família desconhecida cai na classe 'outra', com explicação genérica.

   Conferido nas capturas reais (43 códigos distintos):
   - Reino Unido: A em 400-500 m, B em 450-480 m (a distância padrão mais curta de Doncaster, Nottingham e
     Towcester), D em 238-305 m, S em 575-712 m; HP, IV, KS e OR em qualquer distância.
   - Irlanda: A em 457-549 m (500 a 600 jardas), S em 274-366 m (sprint) e D em 668-686 m (prova longa):
     S e D têm o sentido trocado em relação ao Reino Unido. As corridas que o título chama de A0, AA0, S0 ou
     DD0 (o topo das escalas) vêm com o código OR (15 corridas, sem exceção); A0 e AA0 nunca vêm como código.
   - Trials: 'T' (ou 'T1') = galgo sozinho; 'Tn' = n galgos (as posições nunca passam de n).
   - KS pagou de 250 a 500 libras, contra 150 a 175 da A1 nas mesmas pistas.
   Sem conferência possível (não aparecem nas capturas; texto genérico de propósito): M, E, H, P, N e IT.
   Tudo fica em G.motor. */
(function (G) {
  'use strict';
  var u = G.util;
  G.motor = G.motor || {};
  var grades = G.motor.grades = G.motor.grades || {};

  var SEP = ' · ';   // separador do rótulo: 'A10 · graduada padrão'
  var NEUTRA = 'Quanto menor o número, mais forte.';
  var PROVAVEL = 'Em geral, quanto menor o número, mais forte.';   // sentido da escala não conferido nas capturas

  function tem(obj, chave) { return Object.prototype.hasOwnProperty.call(obj, chave); }

  // ---------- país ----------
  var IRLANDA_NOMES = { IRE: 1, IE: 1, IRL: 1, EIRE: 1, IRELAND: 1, IRLANDA: 1 };
  var GB_NOMES = { GB: 1, UK: 1, GBR: 1, ENG: 1, SCO: 1, WAL: 1, 'GREAT BRITAIN': 1, 'UNITED KINGDOM': 1, 'REINO UNIDO': 1 };
  var AUS_NOMES = { AUS: 1, AU: 1, AUSTRALIA: 1, 'AUSTRÁLIA': 1 };
  /** 'IRE' | 'GB' | 'AUS' | null (país não informado ou não reconhecido). */
  function paisDe(pais) {
    if (typeof pais !== 'string') return null;
    var p = pais.trim().toUpperCase();
    if (tem(IRLANDA_NOMES, p)) return 'IRE';
    if (tem(GB_NOMES, p)) return 'GB';
    if (tem(AUS_NOMES, p)) return 'AUS';
    return null;
  }

  // ---------- leitura do código ----------
  /* Ruído que não faz parte de código nenhum: espaços, quebras de linha, caracteres de controle, invisíveis
     e marcas de direção do texto (que poderiam embaralhar o rótulo na tela). */
  var RUIDO = /[\s\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f]+/g;

  /** Separa o código em família (letras) e número: 'A10' -> A + 10; 'OR' -> OR + null; ' t3 ' -> T + 3.
      Aceita caixa baixa, espaços e os rótulos do próprio site ('Grade: (A3)', 'Open Race').
      Só letras de A a Z contam (nada de converter 'ß' em 'SS'); o que não tem cara de código devolve familia null. */
  function partes(grade) {
    var bruto = typeof grade === 'string' ? grade.trim() : (typeof grade === 'number' && isFinite(grade) ? String(grade) : '');
    var s = bruto.replace(RUIDO, '');
    var rotuloSite = /^grade:?\(([A-Za-z0-9]*)\)$/i.exec(s);
    if (rotuloSite) s = rotuloSite[1];
    else if (/^openrace$/i.test(s)) s = 'OR';
    var m = /^([A-Za-z]{1,6})(\d{1,3})?$/.exec(s);
    if (!m) return { familia: null, numero: null, bruto: bruto };
    return { familia: m[1].toUpperCase(), numero: m[2] === undefined ? null : parseInt(m[2], 10), bruto: bruto };
  }

  // ---------- frases de nível ----------
  /** Situa o número dentro de uma escala conhecida (primeiro = mais forte; topo = último degrau usual;
      acima = código que fica acima do primeiro, se houver). As escalas variam de pista para pista: a frase
      usa a escala usual, por isso fala em "costuma". */
  function fraseEscala(letra, numero, primeiro, topo, acima) {
    var forte = letra + primeiro;
    if (numero === null) return forte + ' é a mais forte; quanto maior o número, mais fraca.';
    var cod = letra + numero;
    if (numero < primeiro) return cod + ' fica acima de ' + forte + ', no topo da escala.';
    if (numero === primeiro) return forte + ' é a mais forte da escala' + (acima ? '; acima dela, só a ' + acima : '') + '.';
    var pos = (numero - primeiro) / (topo - primeiro);
    if (pos < 1 / 3) return forte + ' é a mais forte; ' + cod + ' fica entre as mais fortes.';
    if (pos <= 2 / 3) return forte + ' é a mais forte; ' + cod + ' fica no meio da escala, que costuma ir até ' + letra + topo + '.';
    return forte + ' é a mais forte; ' + cod + ' fica entre as mais fracas.';
  }
  function fraseAberta(numero) {
    if (numero === null) return 'Quando há número, ele indica a categoria da competição (OR1 é a mais importante).';
    if (numero === 1) return 'OR1 é a categoria mais alta: as competições mais importantes.';
    if (numero === 2) return 'OR1 é a categoria mais alta; OR2 vem logo abaixo.';
    if (numero === 3) return 'OR1 é a categoria mais alta; OR3 é a mais baixa das numeradas.';
    return 'Quanto menor o número, mais importante a competição.';
  }
  function nomeAberta(numero) { return numero === null ? 'corrida aberta' : 'corrida aberta, categoria ' + numero; }
  function trialSozinho(numero) { return numero === null || numero === 1; }
  function trialEmGrupo(numero) { return numero !== null && numero >= 2 && numero <= 6; }
  function nomeTrial(numero) {
    if (trialSozinho(numero)) return 'trial sozinho';
    if (trialEmGrupo(numero)) return 'trial com ' + numero + ' galgos';
    return 'trial';
  }
  function fraseTrial(numero) {
    var fim = ' O tempo serve só de referência.';
    if (trialSozinho(numero)) return 'Aqui o galgo correu sozinho.' + fim;
    if (trialEmGrupo(numero)) return 'O número indica quantos galgos participaram (aqui, ' + numero + ').' + fim;
    return 'O número costuma indicar quantos galgos participaram.' + fim;
  }

  // ---------- famílias ----------
  /* Cada família: classe, nome (fim do rótulo; texto ou função do número), texto (o que é a corrida) e
     escada = escala em que o número é comparável, com menor = mais forte (null: não se compara).
     Opcionais: primeiro/topo/acima (escala usual, para situar o número), ajuste (posição na escada = número + ajuste),
     frase (função do número) ou fraseFixa, semNivel (o número não é nível) e semPais (ressalva usada quando
     o país não foi informado e a letra muda de sentido na Irlanda). */
  var FAMILIAS = {
    A: { classe: 'graduada', nome: 'graduada padrão', escada: 'A', primeiro: 1, topo: 11,
      texto: 'Corrida graduada na distância padrão da pista (4 curvas).' },
    AA: { classe: 'graduada', nome: 'graduada padrão, topo', escada: 'A', ajuste: -1000,   // sempre acima de toda a escala A
      texto: 'Topo da escala irlandesa das corridas de 4 curvas (525 jardas, cerca de 480 m, ou distância próxima).',
      fraseFixa: 'Fica acima de A0 e de A1. No site, costuma aparecer como OR.' },
    B: { classe: 'graduada', nome: 'graduada, 2ª distância padrão', escada: 'B',
      texto: 'Corrida graduada na segunda distância padrão da pista (4 curvas), em pistas que têm duas.' },
    D: { classe: 'sprint', nome: 'sprint', escada: 'D', primeiro: 1, topo: 5,
      texto: 'Corrida graduada de sprint: distância curta, com 2 curvas.',
      semPais: 'Na Irlanda, o D costuma ser prova longa.' },
    S: { classe: 'fundo', nome: 'fundo', escada: 'S', primeiro: 1, topo: 6,
      texto: 'Corrida graduada de fundo (stayers): distância longa, em geral com 6 curvas.',
      semPais: 'Na Irlanda, o S é sprint.' },
    M: { classe: 'maratona', nome: 'maratona', escada: 'M',
      texto: 'Corrida graduada de maratona: distância muito longa, em geral com 8 curvas ou mais.' },
    E: { classe: 'fundo', nome: 'distância estendida', escada: 'E',
      texto: 'Corrida graduada em distância estendida, mais longa que a padrão da pista.' },
    H: { classe: 'barreiras', nome: 'barreiras', escada: 'H',
      texto: 'Corrida graduada com barreiras (obstáculos que os galgos saltam).' },
    P: { classe: 'filhotes', nome: 'filhotes', escada: 'P',
      texto: 'Corrida graduada para filhotes (puppies): galgos jovens, com até 2 anos.' },
    N: { classe: 'novatos', nome: 'novatos', escada: 'N', fraseFixa: PROVAVEL,
      texto: 'Corrida para novatos: galgos em início de carreira.' },
    ON: { classe: 'novatos', nome: 'aberta para novatos', escada: 'ON', fraseFixa: PROVAVEL,
      texto: 'Corrida aberta para novatos (open novice): galgos em início de carreira. Código usado na Irlanda.' },
    HP: { classe: 'handicap', nome: 'handicap', escada: null, semNivel: true,
      texto: 'Corrida com handicap: os galgos largam de pontos diferentes (os mais rápidos saem mais atrás). Por isso os tempos não são comparáveis com os de outras corridas.' },
    OR: { classe: 'aberta', escada: null, frase: fraseAberta, nome: nomeAberta,
      texto: 'Corrida aberta (open race): aceita galgos de qualquer pista e costuma ter o nível mais alto, acima das corridas graduadas.' },
    IT: { classe: 'outra', nome: 'inter-pistas', escada: null, semNivel: true,
      texto: 'Corrida inter-pistas (inter-track): galgos que representam pistas diferentes. Fica fora da escala normal de categorias.' },
    IV: { classe: 'outra', nome: 'por convite', escada: null, semNivel: true,
      texto: 'Corrida por convite (invitation): os galgos são convidados pela pista. Fica fora da escala normal de categorias.' },
    KS: { classe: 'outra', nome: 'kennel sweepstake', escada: null, semNivel: true,
      texto: 'Kennel sweepstake: corrida especial da pista. Fica fora da escala normal de categorias e costuma pagar prêmio maior que as corridas graduadas.' },
    T: { classe: 'trial', nome: nomeTrial, escada: null, semNivel: true, frase: fraseTrial,
      texto: 'Trial: treino cronometrado, sem apostas; não vale como corrida.' }
  };
  /* Na Irlanda quatro códigos mudam: a escala A começa em A0 (com a AA0 acima), S é sprint, D é prova longa
     e OR cobre também o topo das escalas graduadas. */
  var IRLANDA = {
    A: { classe: 'graduada', nome: 'graduada padrão', escada: 'A', primeiro: 0, topo: 10, acima: 'AA0',
      texto: 'Corrida graduada de 4 curvas, na distância padrão irlandesa (525 jardas, cerca de 480 m) ou perto dela.' },
    S: { classe: 'sprint', nome: 'sprint', escada: 'S',
      texto: 'Na Irlanda, o S indica corrida graduada de sprint: distância curta, com 2 curvas. No Reino Unido a mesma letra é fundo.' },
    D: { classe: 'fundo', nome: 'fundo', escada: 'D',
      texto: 'Na Irlanda, o D costuma indicar corrida graduada de distância longa (em geral, 6 curvas). No Reino Unido a mesma letra é sprint.' },
    OR: { classe: 'aberta', escada: null, nome: nomeAberta,
      frase: function (numero) { return numero === null ? '' : fraseAberta(numero); },
      texto: 'Na Irlanda, o site marca como OR as corridas abertas (open race) e também o topo das escalas graduadas (A0, AA0, S0, DD0). Costuma ser o nível mais alto da pista.' }
  };
  /* Na Austrália as grades numeradas convencionais seguem menor número = melhor nível competitivo:
     FFA (Free-For-All, elite acima das grades numeradas) -> Grade 1 (elite) -> Grade 2, 3 e 4 (avançadas) ->
     Grade 5 (intermediária) -> Grade 6 e Grade 7 (categorias de base) -> Maiden (condição especial sem vitórias).
     Além disso, as siglas de classe de reunião seguem Y (Country/Interior, mais baixo) < P (Provincial, intermediário) < C (City/Metropolitano, elite).
     Classificações especiais (Time-Graded por vitórias TGW, Tier 3 TIER, Restricted Win RW e Masters MST) consultam sua convenção própria. */
  var AUSTRALIA = {
    FFAC: { classe: 'aberta', nome: 'elite City (FFA Metropolitano)', escada: 'AU', posFixa: -0.35, semNivel: true, escalaEspecial: true, patamar: 'elite_ffa', classeReuniao: 'C',
      texto: 'Free-For-All City (Metropolitano): topo absoluto de elite e premiação nas corridas australianas.' },
    FFA: { classe: 'aberta', nome: 'elite (Free-For-All)', escada: 'AU', posFixa: 0, semNivel: true, escalaEspecial: true, patamar: 'elite_ffa',
      texto: 'Free-For-All (FFA / Open): categoria de elite na Austrália, acima das grades numeradas convencionais.' },
    FF: { classe: 'aberta', nome: 'elite (Free-For-All)', escada: 'AU', posFixa: 0, semNivel: true, escalaEspecial: true, patamar: 'elite_ffa',
      texto: 'Free-For-All (FFA / Open): categoria de elite na Austrália, acima das grades numeradas convencionais.' },
    FFAP: { classe: 'aberta', nome: 'elite Provincial (FFA Provincial)', escada: 'AU', posFixa: 0, semNivel: true, escalaEspecial: true, patamar: 'elite_ffa', classeReuniao: 'P',
      texto: 'Free-For-All Provincial: categoria aberta em reunião de nível Provincial (intermediário).' },
    FFAY: { classe: 'aberta', nome: 'elite Country (FFA Interior)', escada: 'AU', posFixa: 0.30, semNivel: true, escalaEspecial: true, patamar: 'elite_ffa', classeReuniao: 'Y',
      texto: 'Free-For-All Country (Interior): categoria aberta em reunião de nível Country (abaixo de Provincial e City).' },
    SE: { classe: 'aberta', nome: 'evento especial', escada: 'AU', posFixa: 0.5, semNivel: true, escalaEspecial: true, patamar: 'elite_especial',
      texto: 'Special Event na Austrália: prova especial ou eliminatória de alto nível.' },
    GC: { classe: 'graduada', nome: 'graduada City (Metropolitano)', escada: 'AU', primeiro: 1, topo: 7, ajuste: -0.35, classeReuniao: 'C',
      texto: 'Grade em reunião City (Cidade/Metropolitano — elite das corridas australianas, acima de Provincial P e Country Y).' },
    G: { classe: 'graduada', nome: 'graduada australiana', escada: 'AU', primeiro: 1, topo: 7,
      texto: 'Corrida graduada na Austrália (Grade 1 é elite; Grades 2 a 4 avançadas; Grade 5 intermediária; Grades 6 e 7 de base).' },
    GP: { classe: 'graduada', nome: 'graduada Provincial', escada: 'AU', primeiro: 1, topo: 7, ajuste: 0, classeReuniao: 'P',
      texto: 'Grade em reunião Provincial (nível intermediário na Austrália: acima de Country Y e abaixo de City C).' },
    GY: { classe: 'graduada', nome: 'graduada Country (Interior)', escada: 'AU', primeiro: 1, topo: 7, ajuste: 0.35, classeReuniao: 'Y',
      texto: 'Grade em reunião Country (Interior — nível mais baixo de reunião na Austrália, abaixo de Provincial P e City C).' },
    MX: { classe: 'graduada', nome: 'graduada mista', escada: 'AU', primeiro: 1, topo: 7, ajuste: 0.5,
      texto: 'Corrida mista entre duas grades próximas na Austrália (como Mixed 4/5, situada entre Grade 4 e Grade 5).' },
    CLSC: { classe: 'graduada', nome: 'classe City (Metropolitano)', escada: 'AU', posFixa: 3.5, semNivel: true, escalaEspecial: true, classeReuniao: 'C',
      texto: 'Classe C — City (Cidade/Metropolitano): nível técnico e premiação mais altos na Austrália (acima de P e Y).' },
    CLSP: { classe: 'graduada', nome: 'classe Provincial', escada: 'AU', posFixa: 5.0, semNivel: true, escalaEspecial: true, classeReuniao: 'P',
      texto: 'Classe P — Provincial: nível técnico e premiação intermediários na Austrália (acima de Y e abaixo de C).' },
    CLSY: { classe: 'graduada', nome: 'classe Country (Interior)', escada: 'AU', posFixa: 6.2, semNivel: true, escalaEspecial: true, classeReuniao: 'Y',
      texto: 'Classe Y — Country (Interior): nível técnico e premiação de entrada na Austrália (abaixo de P e C).' },
    TGW: { classe: 'graduada', nome: 'faixa por vitórias (Time-Graded)', escada: 'AU', invertida: true, semNivel: true, escalaEspecial: true, patamar: 'especial_vitorias',
      fraseFixa: 'Convenção especial por vitórias: quanto maior a faixa de vitórias, mais forte.',
      texto: 'Corrida Time-Graded por vitórias na Austrália (TG5+W fica acima de TG1-4W).' },
    RWC: { classe: 'novatos', nome: 'Novice City (Metropolitano)', escada: 'AU', posFixa: 5.20, semNivel: true, escalaEspecial: true, patamar: 'base', classeReuniao: 'C',
      texto: 'Novice / Restricted Win em reunião City (Metropolitano — acima de Provincial P e Country Y).' },
    RW: { classe: 'novatos', nome: 'vitórias restritas', escada: 'AU', posFixa: 5.5, semNivel: true, escalaEspecial: true, patamar: 'base',
      texto: 'Restricted Win / Novice na Austrália: categoria de base para galgos com poucas vitórias.' },
    RWP: { classe: 'novatos', nome: 'Novice Provincial', escada: 'AU', posFixa: 5.5, semNivel: true, escalaEspecial: true, patamar: 'base', classeReuniao: 'P',
      texto: 'Novice / Restricted Win em reunião Provincial (intermediário).' },
    RWY: { classe: 'novatos', nome: 'Novice Country (Interior)', escada: 'AU', posFixa: 5.80, semNivel: true, escalaEspecial: true, patamar: 'base', classeReuniao: 'Y',
      texto: 'Novice / Restricted Win em reunião Country (Interior — nível de entrada).' },
    T: { classe: 'trial', nome: nomeTrial, escada: null, semNivel: true, escalaEspecial: true, patamar: 'trial', frase: fraseTrial,
      texto: 'Trial: treino cronometrado, sem apostas; não vale como corrida.' },
    TIER: { classe: 'graduada', nome: 'reunião de acesso', escada: 'AU', posFixa: 6.4, semNivel: true, escalaEspecial: true, patamar: 'base',
      texto: 'Corrida de acesso (Tier 3 / Bottom Up / Rank Limit) na Austrália: categoria de base abaixo da Grade 5 regular.' },
    MDNC: { classe: 'novatos', nome: 'Maiden City (Metropolitano)', escada: 'AU', posFixa: 7.70, semNivel: true, escalaEspecial: true, patamar: 'maiden', classeReuniao: 'C',
      texto: 'Maiden City (Metropolitano): condição de galgos sem vitórias em reunião metropolitana.' },
    MDN: { classe: 'novatos', nome: 'sem vitórias (Maiden)', escada: 'AU', posFixa: 8, semNivel: true, escalaEspecial: true, patamar: 'maiden',
      texto: 'Maiden na Austrália: condição especial para galgos que ainda não venceram nenhuma corrida oficial.' },
    MDNP: { classe: 'novatos', nome: 'Maiden Provincial', escada: 'AU', posFixa: 8, semNivel: true, escalaEspecial: true, patamar: 'maiden', classeReuniao: 'P',
      texto: 'Maiden Provincial: condição de galgos sem vitórias em reunião provincial.' },
    MDNY: { classe: 'novatos', nome: 'Maiden Country (Interior)', escada: 'AU', posFixa: 8.30, semNivel: true, escalaEspecial: true, patamar: 'maiden', classeReuniao: 'Y',
      texto: 'Maiden Country (Interior): condição de galgos sem vitórias em reunião do interior.' },
    MST: { classe: 'outra', nome: 'veteranos (Masters)', escada: null, semNivel: true, escalaEspecial: true, patamar: 'masters',
      texto: 'Masters na Austrália: classificação especial reservada a galgos veteranos (fora da escada convencional).' }
  };

  function definicao(familia, pais) {
    if (pais === 'IRE' && tem(IRLANDA, familia)) return IRLANDA[familia];
    if (pais === 'AUS' && tem(AUSTRALIA, familia)) return AUSTRALIA[familia];
    return tem(FAMILIAS, familia) ? FAMILIAS[familia] : null;
  }
  /** Texto recebido, pronto para ir no rótulo: uma linha só, sem caracteres de controle ou invisíveis, no máximo
      12 caracteres. Devolve '' quando não sobra nada para mostrar. */
  function encurtar(texto) {
    var t = texto.replace(RUIDO, ' ').trim();
    if (t.length <= 12) return t;
    var corte = 12, ultimo = t.charCodeAt(corte - 1);
    if (ultimo >= 0xD800 && ultimo <= 0xDBFF) corte--;   // não parte ao meio um caractere que ocupa dois códigos
    return t.slice(0, corte) + '…';
  }

  // ---------- API das categorias ----------
  grades.partes = partes;

  /** Explica uma categoria para leigo: { classe, nivel, rotulo, explicacao }.
      `nivel` é o número do código (menor = mais forte) ou null quando o número não é nível (trial, handicap,
      corridas especiais) ou não existe. `pais` ('GB' | 'IRE') muda o sentido de S, D e OR; sem país vale o
      sentido do Reino Unido, com ressalva no texto de S e D. Nunca lança. */
  grades.descrever = function (grade, pais) {
    var p = partes(grade);
    var visivel = encurtar(p.bruto);
    if (!visivel) return { classe: 'outra', nivel: null, rotulo: 'sem categoria', explicacao: 'Categoria não informada.' };
    if (!p.familia) {
      return { classe: 'outra', nivel: null, rotulo: visivel + SEP + 'categoria não identificada',
        explicacao: 'O painel não reconhece este código de categoria.' };
    }
    var cod = p.familia + (p.numero === null ? '' : p.numero);
    var onde = paisDe(pais);
    var def = definicao(p.familia, onde);
    if (!def) {
      return { classe: 'outra', nivel: p.numero, rotulo: cod + SEP + 'categoria da pista',
        explicacao: 'Categoria ' + cod + ' da pista (o painel não conhece este código)' +
          (p.numero === null ? '.' : onde === 'AUS' ? '; classificação própria da pista (validar convenção antes de comparar).' : '; em geral, quanto menor o número, mais forte.') };
    }
    var frase = def.fraseFixa ? def.fraseFixa
      : def.frase ? def.frase(p.numero)
      : def.topo ? fraseEscala(p.familia, p.numero, def.primeiro, def.topo, def.acima)
      : def.escada ? NEUTRA : '';
    var ressalva = onde === null && def.semPais ? def.semPais : '';
    return {
      classe: def.classe,
      nivel: def.semNivel ? null : p.numero,
      rotulo: cod + SEP + (typeof def.nome === 'function' ? def.nome(p.numero) : def.nome),
      explicacao: [def.texto, frase, ressalva].filter(Boolean).join(' ')
    };
  };

  /** Posição do código na sua escada (menor = mais forte), ou null se não dá para comparar:
      código sem número, família que o painel não conhece (não se sabe o que o número quer dizer)
      e famílias sem escada (trial, aberta, handicap e corridas especiais). */
  function degrau(grade, pais) {
    var p = partes(grade);
    if (!p.familia) return null;
    if (pais === 'AUS' && tem(AUSTRALIA, p.familia)) {
      var da = AUSTRALIA[p.familia];
      if (!da.escada) return null;
      if (typeof da.posFixa === 'number') return { escada: da.escada, pos: da.posFixa };
      if (p.numero === null) return null;
      if (da.invertida) return { escada: da.escada, pos: 6.5 - 0.25 * Math.min(Math.max(p.numero, 0), 6) };
      return { escada: da.escada, pos: p.numero + (da.ajuste || 0) };
    }
    if (p.numero === null || !tem(FAMILIAS, p.familia)) return null;
    var def = FAMILIAS[p.familia];
    if (!def.escada) return null;
    return { escada: def.escada, pos: p.numero + (def.ajuste || 0) };
  }

  /** Movimento de categoria entre a corrida anterior e a de hoje: 'sobe' = hoje enfrenta categoria MAIS FORTE
      (UK/IE: A7->A6; AU: Maiden->G7->G6->G5->G4->G3->G2->G1->FFA, ou TGW1->TGW5 na convenção por vitórias);
      'desce' = hoje enfrenta categoria MAIS FRACA (UK/IE: A6->A7; AU: FFA->G1, G1->G5, G4->G5); 'igual';
      null quando não dá para comparar (trial, handicap, veteranos Masters, países diferentes ou código especial desconhecido). */
  grades.comparar = function (gradeAnterior, gradeHoje, paisAnterior, paisHoje) {
    var pa = paisDe(paisAnterior), ph = paisDe(paisHoje);
    if (pa && ph && pa !== ph) return null;
    var paisRef = (pa === 'AUS' || ph === 'AUS') ? 'AUS' : null;
    var antes = degrau(gradeAnterior, paisRef), hoje = degrau(gradeHoje, paisRef);
    if (!antes || !hoje || antes.escada !== hoje.escada) return null;
    return hoje.pos < antes.pos ? 'sobe' : hoje.pos > antes.pos ? 'desce' : 'igual';
  };

  /** Diferença quantitativa de degraus entre a categoria anterior e a de hoje (respeitando a região, a pista e
      a convenção de classificações especiais): > 0 indica queda de nível (enfrenta adversários de nível inferior hoje);
      < 0 indica subida de nível (enfrenta adversários de nível superior hoje); 0 indica mesmo nível; null se não comparável. */
  grades.diferencaDegraus = function (gradeAnterior, gradeHoje, paisAnterior, paisHoje) {
    var pa = paisDe(paisAnterior), ph = paisDe(paisHoje);
    if (pa && ph && pa !== ph) return null;
    var paisRef = (pa === 'AUS' || ph === 'AUS') ? 'AUS' : null;
    var antes = degrau(gradeAnterior, paisRef), hoje = degrau(gradeHoje, paisRef);
    if (!antes || !hoje || antes.escada !== hoje.escada) return null;
    return Math.round((hoje.pos - antes.pos) * 100) / 100;
  };

  /** Classifica o patamar funcional de uma categoria na sua região (ex. na Austrália: Maiden sem vitórias,
      Base G7/G6, Intermediária G5, Avançadas G4–G2, Elite G1 e FFA acima das grades numeradas). */
  grades.patamar = function (grade, pais) {
    var onde = paisDe(pais) || 'GB';
    var p = partes(grade);
    if (!p.familia) return { codigo: 'indefinido', rotulo: 'Categoria não informada', ehMaiden: false, ehFfa: false };
    if (onde === 'AUS') {
      var da = definicao(p.familia, 'AUS');
      if (!da) return { codigo: 'especial_pista', rotulo: 'Classificação própria da pista (' + p.familia + (p.numero !== null ? p.numero : '') + ')', ehMaiden: false, ehFfa: false };
      var sufReuniao = da.classeReuniao === 'C' ? ' · City/Metropolitano'
        : da.classeReuniao === 'P' ? ' · Provincial'
        : da.classeReuniao === 'Y' ? ' · Country/Interior' : '';
      if (da.patamar === 'maiden') return { codigo: 'maiden', rotulo: 'Maiden (condição sem vitórias' + sufReuniao + ')', ehMaiden: true, ehFfa: false, classeReuniao: da.classeReuniao || null };
      if (da.patamar === 'elite_ffa') return { codigo: 'elite_ffa', rotulo: 'Nível de elite (FFA — acima das grades numeradas' + sufReuniao + ')', ehMaiden: false, ehFfa: true, classeReuniao: da.classeReuniao || null };
      if (da.patamar === 'elite_especial') return { codigo: 'elite_especial', rotulo: 'Evento especial de elite', ehMaiden: false, ehFfa: false, classeReuniao: null };
      if (da.patamar === 'especial_vitorias') return { codigo: 'especial_vitorias', rotulo: 'Time-Graded por faixa de vitórias', ehMaiden: false, ehFfa: false, classeReuniao: null };
      if (da.patamar === 'base') return { codigo: 'base', rotulo: 'Categoria de base (' + da.nome + ')', ehMaiden: false, ehFfa: false, classeReuniao: da.classeReuniao || null };
      if (da.patamar === 'masters') return { codigo: 'masters', rotulo: 'Classificação especial Masters (veteranos)', ehMaiden: false, ehFfa: false, classeReuniao: null };
      if (da.patamar === 'trial') return { codigo: 'trial', rotulo: 'Trial (treino cronometrado)', ehMaiden: false, ehFfa: false, classeReuniao: null };
      if (da.classeReuniao && p.numero === null) {
        return { codigo: da.classeReuniao === 'C' ? 'elite' : da.classeReuniao === 'P' ? 'intermediaria' : 'base',
          rotulo: da.nome + ' (Y Country < P Provincial < C City)', ehMaiden: false, ehFfa: false, classeReuniao: da.classeReuniao };
      }
      if (p.familia === 'G' || p.familia === 'GC' || p.familia === 'GP' || p.familia === 'GY' || p.familia === 'MX') {
        var n = p.numero;
        if (n === 1) return { codigo: 'elite', rotulo: 'Nível de elite (Grade 1' + sufReuniao + ')', ehMaiden: false, ehFfa: false, classeReuniao: da.classeReuniao || null };
        if (n >= 2 && n <= 4) return { codigo: 'avancada', rotulo: 'Categoria avançada (Grade ' + n + sufReuniao + ')', ehMaiden: false, ehFfa: false, classeReuniao: da.classeReuniao || null };
        if (n === 5) return { codigo: 'intermediaria', rotulo: 'Categoria intermediária (Grade 5' + sufReuniao + ')', ehMaiden: false, ehFfa: false, classeReuniao: da.classeReuniao || null };
        if (n >= 6) return { codigo: 'base', rotulo: 'Categoria de base (Grade ' + n + sufReuniao + ')', ehMaiden: false, ehFfa: false, classeReuniao: da.classeReuniao || null };
      }
    }
    var def = definicao(p.familia, onde);
    if (!def) return { codigo: 'especial_pista', rotulo: 'Classificação própria da pista', ehMaiden: false, ehFfa: false };
    if (def.classe === 'aberta') return { codigo: 'elite_aberta', rotulo: 'Nível aberto / elite (' + p.familia + (p.numero !== null ? p.numero : '') + ')', ehMaiden: false, ehFfa: false };
    if (def.classe === 'trial') return { codigo: 'trial', rotulo: 'Trial (treino)', ehMaiden: false, ehFfa: false };
    if (def.classe === 'handicap') return { codigo: 'handicap', rotulo: 'Handicap (largada escalonada)', ehMaiden: false, ehFfa: false };
    if (def.classe === 'novatos' || def.classe === 'filhotes') return { codigo: 'base', rotulo: 'Categoria de entrada (' + def.nome + ')', ehMaiden: false, ehFfa: false };
    if (def.escada && p.numero !== null) {
      if (p.numero <= 2) return { codigo: 'topo', rotulo: 'Topo graduado (' + p.familia + p.numero + ')', ehMaiden: false, ehFfa: false };
      if (p.numero <= 5) return { codigo: 'avancada', rotulo: 'Nível graduado forte (' + p.familia + p.numero + ')', ehMaiden: false, ehFfa: false };
      if (p.numero <= 7) return { codigo: 'intermediaria', rotulo: 'Nível graduado intermediário (' + p.familia + p.numero + ')', ehMaiden: false, ehFfa: false };
      return { codigo: 'base', rotulo: 'Nível graduado de base (' + p.familia + p.numero + ')', ehMaiden: false, ehFfa: false };
    }
    return { codigo: 'especial', rotulo: typeof def.nome === 'function' ? def.nome(p.numero) : def.nome, ehMaiden: false, ehFfa: false };
  };

  /** Identifica a região (UK, Irlanda ou Austrália), a pista e o sistema de classificação antes de interpretar categorias.
      Consulta a convenção própria quando encontra classificações especiais (Maiden, FFA, Time-Graded, Tier 3, Open, Handicap). */
  grades.regraRegional = function (pais, grade, pista) {
    var onde = paisDe(pais) || 'GB';
    var regiaoNome = onde === 'AUS' ? 'Austrália (AU)' : onde === 'IRE' ? 'Irlanda (IE)' : 'Reino Unido (UK)';
    var pistaTxt = typeof pista === 'string' && pista.trim() ? ' · ' + pista.trim() : '';
    var p = partes(grade);
    var def = p.familia ? definicao(p.familia, onde) : null;
    var pat = grades.patamar(grade, onde);

    if (onde === 'AUS') {
      if (!p.familia) {
        return { pais: 'AUS', regiao: regiaoNome, patamar: pat, escalaComparavel: false, escalaEspecial: true,
          convencao: 'sem_categoria', resumo: regiaoNome + pistaTxt + ': categoria não informada.' };
      }
      if (!def) {
        return { pais: 'AUS', regiao: regiaoNome, patamar: pat, escalaComparavel: false, escalaEspecial: true,
          convencao: 'propria_pista', resumo: regiaoNome + pistaTxt + ' (' + p.familia + (p.numero !== null ? p.numero : '') + '): classificação especial da pista — sem comparação numérica automática.' };
      }
      if (!def.escada) {
        return { pais: 'AUS', regiao: regiaoNome, patamar: pat, escalaComparavel: false, escalaEspecial: true,
          convencao: 'especial_nao_graduada', resumo: regiaoNome + pistaTxt + ' (' + p.familia + ' — ' + pat.rotulo + '): convenção especial fora da escada graduada.' };
      }
      if (pat.ehMaiden) {
        return { pais: 'AUS', regiao: regiaoNome, patamar: pat, escalaComparavel: true, escalaEspecial: true,
          convencao: 'maiden_sem_vitoria', resumo: regiaoNome + pistaTxt + ': Maiden (condição de galgos ainda sem vitórias, abaixo de G7/G6 → G5 → G4–G2 → G1 → FFA).' };
      }
      if (pat.ehFfa) {
        return { pais: 'AUS', regiao: regiaoNome, patamar: pat, escalaComparavel: true, escalaEspecial: true,
          convencao: 'ffa_elite', resumo: regiaoNome + pistaTxt + ': FFA (categoria de elite, acima de Grade 1 e das demais grades numeradas).' };
      }
      if (daEhInvertida(def)) {
        return { pais: 'AUS', regiao: regiaoNome, patamar: pat, escalaComparavel: true, escalaEspecial: true,
          convencao: 'time_graded_vitorias', resumo: regiaoNome + pistaTxt + ': Time-Graded por faixa de vitórias (convenção própria: TG5+W > TG1-4W).' };
      }
      return { pais: 'AUS', regiao: regiaoNome, patamar: pat, escalaComparavel: true, escalaEspecial: !!def.escalaEspecial,
        convencao: 'grades_au', resumo: regiaoNome + pistaTxt + ' — ' + pat.rotulo + ' (hierarquia AU: FFA > G1 elite > G2–G4 avançadas > G5 intermediária > G6–G7 base > Maiden; classes C City > P Provincial > Y Country).' };
    }

    // Reino Unido (GB) e Irlanda (IRE)
    if (!p.familia) {
      return { pais: onde, regiao: regiaoNome, patamar: pat, escalaComparavel: false, escalaEspecial: true,
        convencao: 'sem_categoria', resumo: regiaoNome + pistaTxt + ': categoria não informada.' };
    }
    if (!def) {
      return { pais: onde, regiao: regiaoNome, patamar: pat, escalaComparavel: false, escalaEspecial: true,
        convencao: 'propria_pista', resumo: regiaoNome + pistaTxt + ' (' + p.familia + (p.numero !== null ? p.numero : '') + '): classificação própria da pista — sem comparação numérica automática.' };
    }
    if (!def.escada) {
      return { pais: onde, regiao: regiaoNome, patamar: pat, escalaComparavel: false, escalaEspecial: true,
        convencao: 'especial_nao_graduada', resumo: regiaoNome + pistaTxt + ' (' + pat.rotulo + '): classificação especial fora da escada graduada comum.' };
    }
    return { pais: onde, regiao: regiaoNome, patamar: pat, escalaComparavel: true, escalaEspecial: false,
      convencao: 'grades_uk_ie', resumo: regiaoNome + pistaTxt + ' — ' + pat.rotulo + ' (hierarquia UK/IE: menor número = superior, ex.: A1 > A2, A6 > A7).' };
  };

  function daEhInvertida(def) { return !!(def && def.invertida); }

  /** Resumo para a tela de ajuda: uma linha por família. */
  grades.lista = [
    { codigo: 'A1–A11', explicacao: 'Graduada na distância padrão da pista: 4 curvas, em geral de 400 a 500 m. É a corrida mais comum. A1 é a mais forte; algumas pistas vão até A12.' },
    { codigo: 'B1, B2…', explicacao: 'Graduada na segunda distância padrão (4 curvas), em pistas que têm duas.' },
    { codigo: 'D1–D5', explicacao: 'Sprint: distância curta, com 2 curvas (cerca de 240 a 300 m). D1 é a mais forte.' },
    { codigo: 'S1–S6', explicacao: 'Fundo (stayers): distância longa, em geral com 6 curvas (cerca de 575 a 715 m). S1 é a mais forte.' },
    { codigo: 'M1, M2…', explicacao: 'Maratona: distância muito longa, em geral com 8 curvas ou mais.' },
    { codigo: 'E1, E2…', explicacao: 'Distância estendida, mais longa que a padrão da pista.' },
    { codigo: 'H1, H2…', explicacao: 'Corrida com barreiras (obstáculos que os galgos saltam).' },
    { codigo: 'P1, P2…', explicacao: 'Filhotes (puppies): galgos jovens, com até 2 anos.' },
    { codigo: 'HP', explicacao: 'Handicap: os galgos largam de pontos diferentes (os mais rápidos saem mais atrás). Os tempos não são comparáveis com os de outras corridas.' },
    { codigo: 'OR, OR1–OR3', explicacao: 'Corrida aberta (open race): aceita galgos de qualquer pista e costuma ter o nível mais alto. Com número, indica a categoria da competição: OR1 é a mais importante.' },
    { codigo: 'IT', explicacao: 'Inter-pistas (inter-track): galgos que representam pistas diferentes. Fora da escala normal.' },
    { codigo: 'IV', explicacao: 'Por convite (invitation): os galgos são convidados pela pista. Fora da escala normal.' },
    { codigo: 'KS', explicacao: 'Kennel sweepstake: corrida especial da pista. Fora da escala normal; costuma pagar prêmio maior que as graduadas.' },
    { codigo: 'T, T1–T6', explicacao: 'Trial: treino cronometrado, sem apostas; não vale como corrida. O número diz quantos galgos participaram (T ou T1 = sozinho).' },
    { codigo: 'A0–A10 (Irlanda)', explicacao: 'Graduada irlandesa de 4 curvas, na distância padrão de 525 jardas (cerca de 480 m) ou perto dela. A0 é a mais forte; acima dela, só a AA0. No site, A0 e AA0 costumam aparecer como OR.' },
    { codigo: 'S e D (Irlanda)', explicacao: 'Na Irlanda as letras trocam de sentido: S é sprint (2 curvas) e D costuma ser prova longa (em geral, 6 curvas).' },
    { codigo: 'N1–N3 e ON (Irlanda)', explicacao: 'Novatos: galgos em início de carreira. ON é a corrida aberta para novatos (open novice). Em geral, quanto menor o número, mais forte.' },
    { codigo: 'FFA, G1–G7, C/P/Y (AUS)', explicacao: 'Na Austrália: FFA (elite) > G1 (elite) > G2–G4 (avançadas) > G5 (intermediária) > G6–G7 (base) > MDN (Maiden, sem vitórias). Classes de reunião: C (City/Metropolitano) > P (Provincial) > Y (Country/Interior).' }
  ];

  // ---------- distância ----------
  function metrosDe(v) {
    if (typeof v === 'string') {
      var m = /^\s*(\d+(?:[.,]\d+)?)\s*m?\s*$/i.exec(v);
      v = m ? u.num(m[1]) : null;
    }
    return typeof v === 'number' && isFinite(v) && v > 0 ? v : null;
  }

  /** Classe da distância em metros: < 330 sprint (2 curvas); 330–570 padrão (4); 571–780 longa (6); > 780 maratona (8).
      Aceita número, '480' ou '480m'. Sem distância válida: { classe: null, curvas: null, rotulo: '' }.
      `pais` é opcional: com 'IRE' o sprint vai até 400 m, porque as 400 jardas (366 m) de Dundalk são corridas
      de sprint (categoria S) e a distância de 4 curvas mais curta vista na Irlanda é 457 m.
      `curvas` é sempre o número típico da classe. O rótulo só afirma o que vale em qualquer pista; onde há
      exceção conhecida, ele diz as duas possibilidades:
      - 330 a 399 m sem país: '2 ou 4 curvas' (4 no Reino Unido; na Irlanda são sprints de 2);
      - 740 a 780 m: '6 ou 8 curvas' (em pista pequena já são 8: os 750 m de Romford são duas voltas);
      - maratona: '8 curvas ou mais'. */
  G.motor.distancia = function (metros, pais) {
    var m = metrosDe(metros);
    if (m === null) return { classe: null, curvas: null, rotulo: '' };
    var onde = paisDe(pais);
    var classe, curvas, texto = '';
    if (m < (onde === 'AUS' ? 415 : onde === 'IRE' ? 400 : 330)) { classe = 'sprint'; curvas = 2; if (onde === 'AUS' && m <= 366) texto = 'reta ou 1 curva'; }
    else if (m <= 570) { classe = 'padrão'; curvas = 4; if (onde === null && m < 400) texto = '2 ou 4 curvas'; }
    else if (m <= 780) { classe = 'longa'; curvas = 6; if (m >= 740) texto = '6 ou 8 curvas'; }
    else { classe = 'maratona'; curvas = 8; texto = '8 curvas ou mais'; }
    return { classe: classe, curvas: curvas, rotulo: classe + ', ' + (texto || curvas + ' curvas') };
  };

  // ---------- idade ----------
  /** Faixa etária pela idade em meses: 'filhote' (< 24) | 'jovem' (24 a < 30) | 'auge' (30 a < 48) | 'veterano' (>= 48) | null.
      Aceita número ou texto numérico; idade ausente, negativa ou inválida devolve null. */
  G.motor.faixaEtaria = function (meses) {
    var m = typeof meses === 'number' ? meses : (typeof meses === 'string' ? u.num(meses) : null);
    if (m === null || !isFinite(m) || m < 0) return null;
    if (m < 24) return 'filhote';
    if (m < 30) return 'jovem';
    if (m < 48) return 'auge';
    return 'veterano';
  };

  // ---------- corpos em tempo ----------
  /** Segundos por corpo de diferença: 0.08 no Reino Unido (e por padrão), 0.07 na Irlanda e na Austrália. */
  G.motor.segPorCorpo = function (pais) {
    var onde = paisDe(pais);
    return onde === 'IRE' || onde === 'AUS' ? 0.07 : 0.08;
  };
})(typeof window !== 'undefined' ? (window.G = window.G || {}) : (globalThis.G = globalThis.G || {}));
