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
  /* Na Austrália as corridas usam Grade 1 a Grade 5 (ou até 7), Free For All (FFA/FF/NG/Open), Special Event (SE),
     Mixed (MX), Time-Graded por vitórias (TGW, onde maior nº de vitórias = mais forte), Restricted Win/Novice (RW),
     Maiden (MDN), Tier 3/Bottom Up/Rank Limit (TIER) e Masters (MST). */
  var AUSTRALIA = {
    FFA: { classe: 'aberta', nome: 'aberta (Free For All)', escada: 'AU', posFixa: 0, semNivel: true,
      texto: 'Free For All (ou Open/NG): nível mais alto da pista na Austrália, acima de Grade 1 a Grade 5.' },
    FF: { classe: 'aberta', nome: 'aberta (Free For All)', escada: 'AU', posFixa: 0, semNivel: true,
      texto: 'Free For All (ou Open/NG): nível mais alto da pista na Austrália, acima de Grade 1 a Grade 5.' },
    SE: { classe: 'aberta', nome: 'evento especial', escada: 'AU', posFixa: 1.5, semNivel: true,
      texto: 'Special Event na Austrália: prova especial ou eliminatória de maior premiação.' },
    G: { classe: 'graduada', nome: 'graduada australiana', escada: 'AU', primeiro: 1, topo: 7,
      texto: 'Corrida graduada na Austrália (Grade 1 é a mais forte; Grade 5 a Grade 7 são as de entrada).' },
    MX: { classe: 'graduada', nome: 'graduada mista', escada: 'AU', primeiro: 1, topo: 7,
      texto: 'Corrida mista entre duas categorias próximas na Austrália (como Mixed 4/5).' },
    TGW: { classe: 'graduada', nome: 'faixa por vitórias (Time-Graded)', escada: 'AU', invertida: true, semNivel: true,
      fraseFixa: 'Aqui o número indica a faixa de vitórias: quanto maior o número, mais forte.',
      texto: 'Corrida Time-Graded por vitórias na Austrália (TG5+W fica acima de TG1-4W).' },
    RW: { classe: 'novatos', nome: 'vitórias restritas', escada: 'AU', posFixa: 5.5, semNivel: true,
      texto: 'Restricted Win / Novice na Austrália: galgos em início de carreira, com poucas vitórias.' },
    T: { classe: 'trial', nome: nomeTrial, escada: null, semNivel: true, frase: fraseTrial,
      texto: 'Trial: treino cronometrado, sem apostas; não vale como corrida.' },
    TIER: { classe: 'graduada', nome: 'reunião de acesso', escada: 'AU', posFixa: 6.4, semNivel: true,
      texto: 'Corrida de acesso (Tier 3 / Bottom Up / Rank Limit) na Austrália, abaixo da Grade 5 regular.' },
    MDN: { classe: 'novatos', nome: 'estreantes (Maiden)', escada: 'AU', posFixa: 8, semNivel: true,
      texto: 'Maiden na Austrália: corrida exclusiva para galgos que ainda não venceram nenhuma prova.' },
    MST: { classe: 'outra', nome: 'veteranos (Masters)', escada: null, semNivel: true,
      texto: 'Masters na Austrália: corrida reservada a galgos veteranos.' }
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
          (p.numero === null ? '.' : '; em geral, quanto menor o número, mais forte.') };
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
      (número menor); 'desce' = mais fraca; 'igual'; null quando não dá para comparar (trial, aberta, handicap,
      famílias diferentes, família desconhecida, código sem número). Os países são opcionais: se os dois forem
      informados e diferentes, devolve null (as escalas não são as mesmas).
      Limite conhecido: a função não sabe a pista; A8 de uma pista e A8 de outra saem como 'igual'. */
  grades.comparar = function (gradeAnterior, gradeHoje, paisAnterior, paisHoje) {
    var pa = paisDe(paisAnterior), ph = paisDe(paisHoje);
    if (pa && ph && pa !== ph) return null;
    var paisRef = pa === 'AUS' && ph === 'AUS' ? 'AUS' : null;
    var antes = degrau(gradeAnterior, paisRef), hoje = degrau(gradeHoje, paisRef);
    if (!antes || !hoje || antes.escada !== hoje.escada) return null;
    return hoje.pos < antes.pos ? 'sobe' : hoje.pos > antes.pos ? 'desce' : 'igual';
  };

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
    { codigo: 'FFA, G1–G5, MDN (AUS)', explicacao: 'Na Austrália (8 boxes): FFA é o topo da pista; depois vêm G1 a G5 (quanto menor o número, mais forte), RW (poucas vitórias) e MDN (Maiden, sem vitórias).' }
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
