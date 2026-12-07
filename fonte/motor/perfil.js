/* Agregados analíticos por galgo (`G.motor.perfil`) e por pista (`G.motor.pistaResumo`),
   seguindo as seções 7 e 7b do CONTRATO.md. Sem DOM e sem rede. */
(function (G) {
  'use strict';
  var u = G.util;
  G.motor = G.motor || {};

  var TEM = Object.prototype.hasOwnProperty;
  var ORDEM_DIST = ['sprint', 'padrão', 'longa', 'maratona'];
  var ORDEM_IDADE = ['filhote', 'jovem', 'auge', 'veterano'];

  function arred2(x) { return Math.round(x * 100) / 100; }
  function arred3(x) { return Math.round(x * 1000) / 1000; }

  var _fmtDataUK = null;
  try {
    _fmtDataUK = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' });
  } catch (e) {}

  function dataHojeUK(agoraMs) {
    if (_fmtDataUK) {
      try {
        var p = {};
        _fmtDataUK.formatToParts(new Date(agoraMs)).forEach(function (x) { p[x.type] = x.value; });
        return p.year + '-' + p.month + '-' + p.day;
      } catch (e) {}
    }
    return new Date(agoraMs).toISOString().slice(0, 10);
  }

  /** Ficha analítica completa de um galgo (seção 7 do contrato). */
  function perfil(dogId, acesso) {
    if (dogId === null || dogId === undefined || dogId === '' || !acesso || typeof acesso.cao !== 'function') return null;
    var id = String(dogId);
    if (id === '__proto__' || (id in Object.prototype)) return null;
    var cao = acesso.cao(id);
    if (!cao || typeof cao !== 'object') return null;

    var agora = typeof acesso.agora === 'number' && isFinite(acesso.agora) ? acesso.agora : Date.now();
    var hojeIso = dataHojeUK(agora);
    var runsCruas = typeof acesso.runsDe === 'function' ? acesso.runsDe(id) : [];
    if (!Array.isArray(runsCruas)) runsCruas = [];

    var runsOrdenadas = runsCruas.filter(function (r) { return r && typeof r === 'object'; }).slice().sort(function (a, b) {
      var d = (b.inicio || 0) - (a.inicio || 0);
      if (d !== 0) return d;
      var ca = String(a.chave || ''), cb = String(b.chave || '');
      return ca < cb ? 1 : ca > cb ? -1 : 0;
    });

    // Copia cada run acrescentando `leitura` e `idadeMeses`, sem mutar o banco
    var runs = runsOrdenadas.map(function (r) {
      var copia = {};
      Object.keys(r).forEach(function (k) { copia[k] = r[k]; });
      copia.leitura = G.motor.remarks.ler(r.obs || '');
      var im = cao.nascimento && r.data ? u.idadeMeses(cao.nascimento, r.data) : null;
      copia.idadeMeses = im !== null ? arred2(im) : null;
      return copia;
    });

    function nomePistaDe(r) {
      var p = typeof acesso.pista === 'function' && r.pistaId ? acesso.pista(r.pistaId) : null;
      return (p && p.nome) || r.pista || String(r.pistaId || '');
    }
    function paisPistaDe(r) {
      var p = typeof acesso.pista === 'function' && r.pistaId ? acesso.pista(r.pistaId) : null;
      return p && p.pais ? p.pais : null;
    }

    // Contagens de carreira: só trial === false e estado 'correu' ou 'semtempo'
    var oficiais = runs.filter(function (r) {
      return r.trial === false && (r.estado === 'correu' || r.estado === 'semtempo');
    });
    var nTrials = runs.filter(function (r) { return r.trial === true && r.estado !== 'nr'; }).length;
    var participacoes = runs.filter(function (r) { return r.estado !== 'nr'; });

    var ehAusCao = cao.pais === 'AUS' || oficiais.some(function (r) { return (r.pos && r.pos > 6) || (r.trap && r.trap > 6) || /^au:/i.test(String(r.pistaId || '')); });
    var maxColoc = ehAusCao ? 8 : 6;
    var nCorridas = oficiais.length, nVit = 0, nTop3 = 0;
    var posicoes = ehAusCao ? [0, 0, 0, 0, 0, 0, 0, 0] : [0, 0, 0, 0, 0, 0];
    var pistasSet = Object.create(null), pistasLista = [];

    participacoes.forEach(function (r) {
      var np = nomePistaDe(r);
      if (np && !pistasSet[np]) { pistasSet[np] = true; pistasLista.push(np); }
    });

    oficiais.forEach(function (r) {
      if (r.pos === 1) nVit++;
      if (typeof r.pos === 'number' && r.pos >= 1 && r.pos <= 3) nTop3++;
      if (typeof r.pos === 'number' && r.pos >= 1 && r.pos <= maxColoc) posicoes[r.pos - 1]++;
    });

    var ultimaData = participacoes.length ? participacoes[0].data : null;
    var primeiraData = participacoes.length ? participacoes[participacoes.length - 1].data : null;
    var diasParado = ultimaData && hojeIso ? u.diasEntre(ultimaData, hojeIso) : null;
    if (diasParado !== null && diasParado < 0) diasParado = 0;

    // Agrupamento por pista + distância (oficiais; tempos apenas estado === 'correu' com calc > 0)
    var mapaPD = Object.create(null), chavesPD = [];
    oficiais.forEach(function (r) {
      if (!r.pistaId || !r.dist) return;
      var k = String(r.pistaId) + '|' + r.dist;
      if (!mapaPD[k]) {
        mapaPD[k] = { pistaId: String(r.pistaId), pista: nomePistaDe(r), dist: r.dist, n: 0, vit: 0, top3: 0, calcs: [] };
        chavesPD.push(k);
      }
      var g = mapaPD[k];
      g.n++;
      if (r.pos === 1) g.vit++;
      if (typeof r.pos === 'number' && r.pos >= 1 && r.pos <= 3) g.top3++;
      if (r.estado === 'correu' && typeof r.calc === 'number' && r.calc > 0) g.calcs.push(r.calc);
    });

    // Mediana própria por pista+distância (só grupos com >= 3 corridas com tempo, para calcMedioRel)
    var medianaRefPD = Object.create(null);
    var porPistaDist = chavesPD.map(function (k) {
      var g = mapaPD[k];
      var med = g.calcs.length ? arred2(u.mediana(g.calcs)) : null;
      if (g.calcs.length >= 3 && med !== null) medianaRefPD[k] = u.mediana(g.calcs);
      return {
        pistaId: g.pistaId,
        pista: g.pista,
        dist: g.dist,
        n: g.n,
        melhor: g.calcs.length ? Math.min.apply(null, g.calcs) : null,
        mediana: med,
        ultimo: g.calcs.length ? g.calcs[0] : null,
        vit: g.vit,
        top3: g.top3
      };
    });
    porPistaDist.sort(function (a, b) {
      return b.n - a.n || String(a.pista).localeCompare(String(b.pista)) || (a.dist - b.dist);
    });

    function relDe(r) {
      if (r.estado !== 'correu' || typeof r.calc !== 'number' || !(r.calc > 0) || !r.pistaId || !r.dist) return null;
      var k = String(r.pistaId) + '|' + r.dist;
      return medianaRefPD[k] !== undefined ? (r.calc - medianaRefPD[k]) : null;
    }

    // porTrap (1..6 UK/IE ou 1..10 AUS com n > 0)
    var accTrap = {};
    oficiais.forEach(function (r) {
      if (typeof r.trap !== 'number' || r.trap < 1 || r.trap > 10) return;
      var g = accTrap[r.trap];
      if (!g) g = accTrap[r.trap] = { trap: r.trap, n: 0, vit: 0, top3: 0, posicoes: [], rels: [] };
      g.n++;
      if (r.pos === 1) g.vit++;
      if (typeof r.pos === 'number' && r.pos >= 1 && r.pos <= 3) g.top3++;
      if (typeof r.pos === 'number' && r.pos >= 1 && r.pos <= 8) g.posicoes.push(r.pos);
      var rl = relDe(r);
      if (rl !== null) g.rels.push(rl);
    });
    var porTrap = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].filter(function (t) { return !!accTrap[t]; }).map(function (t) {
      var g = accTrap[t];
      return {
        trap: t,
        n: g.n,
        vit: g.vit,
        top3: g.top3,
        posMedia: g.posicoes.length ? arred2(u.media(g.posicoes)) : null,
        calcMedioRel: g.rels.length ? arred3(u.media(g.rels)) : null
      };
    });

    // porPista (vitórias e corridas totais na pista, somando todas as distâncias)
    var accPista = Object.create(null), chavesPista = [];
    oficiais.forEach(function (r) {
      if (!r.pistaId) return;
      var pid0 = String(r.pistaId);
      if (!accPista[pid0]) {
        accPista[pid0] = { pistaId: pid0, pista: nomePistaDe(r), n: 0, vit: 0, top3: 0, posicoes: [] };
        chavesPista.push(pid0);
      }
      var gp = accPista[pid0];
      gp.n++;
      if (r.pos === 1) gp.vit++;
      if (typeof r.pos === 'number' && r.pos >= 1 && r.pos <= 3) gp.top3++;
      if (typeof r.pos === 'number' && r.pos >= 1 && r.pos <= 8) gp.posicoes.push(r.pos);
    });
    var porPista = chavesPista.map(function (pid0) {
      var gp = accPista[pid0];
      return {
        pistaId: gp.pistaId,
        pista: gp.pista,
        n: gp.n,
        vit: gp.vit,
        top3: gp.top3,
        pVit: gp.n > 0 ? arred3(gp.vit / gp.n) : 0,
        pTop3: gp.n > 0 ? arred3(gp.top3 / gp.n) : 0,
        posMedia: gp.posicoes.length ? arred2(u.media(gp.posicoes)) : null
      };
    }).sort(function (a, b) { return b.n - a.n || String(a.pista).localeCompare(String(b.pista)); });

    // porCondicao (desempenho em diferentes condições de pista / Going: rápida > +10, normal -10..+10, lenta < -10)
    var ORDEM_COND = ['rapida', 'normal', 'lenta'];
    var ROTULO_COND = { rapida: 'Pista rápida (going > +10)', normal: 'Pista normal (going −10 a +10)', lenta: 'Pista lenta/pesada (going < −10)' };
    var accCond = {};
    oficiais.forEach(function (r) {
      if (typeof r.going !== 'number' || !isFinite(r.going)) return;
      var cd = r.going > 10 ? 'rapida' : r.going < -10 ? 'lenta' : 'normal';
      var gc = accCond[cd];
      if (!gc) gc = accCond[cd] = { condicao: cd, rotulo: ROTULO_COND[cd], n: 0, vit: 0, top3: 0, posicoes: [], rels: [] };
      gc.n++;
      if (r.pos === 1) gc.vit++;
      if (typeof r.pos === 'number' && r.pos >= 1 && r.pos <= 3) gc.top3++;
      if (typeof r.pos === 'number' && r.pos >= 1 && r.pos <= 8) gc.posicoes.push(r.pos);
      var rlc = relDe(r);
      if (rlc !== null) gc.rels.push(rlc);
    });
    var porCondicao = ORDEM_COND.filter(function (cd) { return !!accCond[cd]; }).map(function (cd) {
      var gc = accCond[cd];
      return {
        condicao: gc.condicao,
        rotulo: gc.rotulo,
        n: gc.n,
        vit: gc.vit,
        top3: gc.top3,
        pVit: gc.n > 0 ? arred3(gc.vit / gc.n) : 0,
        pTop3: gc.n > 0 ? arred3(gc.top3 / gc.n) : 0,
        posMedia: gc.posicoes.length ? arred2(u.media(gc.posicoes)) : null,
        calcMedioRel: gc.rels.length ? arred3(u.media(gc.rels)) : null
      };
    });

    // porGrade (ordenado por n desc)
    var accGrade = Object.create(null), chavesGrade = [];
    oficiais.forEach(function (r) {
      if (!r.grade) return;
      var k = String(r.grade);
      if (!accGrade[k]) { accGrade[k] = { grade: k, n: 0, vit: 0, top3: 0, posicoes: [] }; chavesGrade.push(k); }
      var g = accGrade[k];
      g.n++;
      if (r.pos === 1) g.vit++;
      if (typeof r.pos === 'number' && r.pos >= 1 && r.pos <= 3) g.top3++;
      if (typeof r.pos === 'number' && r.pos >= 1 && r.pos <= 8) g.posicoes.push(r.pos);
    });
    var porGrade = chavesGrade.map(function (k) {
      var g = accGrade[k];
      return { grade: g.grade, n: g.n, vit: g.vit, top3: g.top3, posMedia: g.posicoes.length ? arred2(u.media(g.posicoes)) : null };
    }).sort(function (a, b) { return b.n - a.n || String(a.grade).localeCompare(String(b.grade)); });

    // porDistancia (na ordem sprint, padrão, longa, maratona)
    var accDist = {};
    oficiais.forEach(function (r) {
      var cl = G.motor.distancia(r.dist, paisPistaDe(r)).classe;
      if (!cl) return;
      var g = accDist[cl];
      if (!g) g = accDist[cl] = { classe: cl, n: 0, vit: 0, top3: 0, posicoes: [] };
      g.n++;
      if (r.pos === 1) g.vit++;
      if (typeof r.pos === 'number' && r.pos >= 1 && r.pos <= 3) g.top3++;
      if (typeof r.pos === 'number' && r.pos >= 1 && r.pos <= 8) g.posicoes.push(r.pos);
    });
    var porDistancia = ORDEM_DIST.filter(function (cl) { return !!accDist[cl]; }).map(function (cl) {
      var g = accDist[cl];
      return { classe: cl, n: g.n, vit: g.vit, top3: g.top3, posMedia: g.posicoes.length ? arred2(u.media(g.posicoes)) : null };
    });

    // porIdade (na ordem filhote, jovem, auge, veterano)
    var accIdade = {};
    oficiais.forEach(function (r) {
      var fx = G.motor.faixaEtaria(r.idadeMeses);
      if (!fx) return;
      var g = accIdade[fx];
      if (!g) g = accIdade[fx] = { faixa: fx, n: 0, vit: 0, top3: 0, rels: [] };
      g.n++;
      if (r.pos === 1) g.vit++;
      if (typeof r.pos === 'number' && r.pos >= 1 && r.pos <= 3) g.top3++;
      var rl = relDe(r);
      if (rl !== null) g.rels.push(rl);
    });
    var porIdade = ORDEM_IDADE.filter(function (fx) { return !!accIdade[fx]; }).map(function (fx) {
      var g = accIdade[fx];
      return {
        faixa: fx,
        n: g.n,
        vit: g.vit,
        top3: g.top3,
        calcMedioRel: g.rels.length ? arred3(u.media(g.rels)) : null
      };
    });

    // Estilo, largada e problemas nas 10 corridas oficiais mais recentes
    var ult10 = oficiais.slice(0, 10);
    var contEst = { rails: 0, meio: 0, aberto: 0 }, totEst = 0;
    var rapidas = 0, lentas = 0, nComProb = 0, porTipoProb = {};
    ult10.forEach(function (r) {
      var e = r.leitura.estilo;
      if (e && TEM.call(contEst, e)) { contEst[e]++; totEst++; }
      var lg = r.leitura.largada;
      if (lg === 'rapida') rapidas++;
      else if (lg === 'lenta' || lg === 'muito_lenta') lentas++;
      if (!r.leitura.limpa) nComProb++;
      r.leitura.problemas.forEach(function (p) {
        if (p && p.base && p.base !== '__proto__' && !(p.base in Object.prototype)) {
          porTipoProb[p.base] = (porTipoProb[p.base] || 0) + 1;
        }
      });
    });

    var estilo = null;
    if (totEst >= 3) {
      estilo = 'rails';
      if (contEst.meio > contEst[estilo]) estilo = 'meio';
      if (contEst.aberto > contEst[estilo]) estilo = 'aberto';
    }

    // Seccional mediano na pista+distância mais frequente (nas até 10 mais recentes dessa combinação)
    var splitMed = null;
    if (porPistaDist.length > 0) {
      var pdPrincipal = porPistaDist[0];
      var splitsPD = oficiais.filter(function (r) {
        return String(r.pistaId) === pdPrincipal.pistaId && r.dist === pdPrincipal.dist && typeof r.split === 'number' && r.split > 0;
      }).slice(0, 10).map(function (r) { return r.split; });
      if (splitsPD.length) splitMed = arred2(u.mediana(splitsPD));
    }

    // Pesos em ordem cronológica (mais antiga primeiro)
    var pesos = [];
    for (var ip = runs.length - 1; ip >= 0; ip--) {
      if (typeof runs[ip].peso === 'number' && runs[ip].peso > 0 && runs[ip].data) {
        pesos.push({ data: runs[ip].data, peso: runs[ip].peso });
      }
    }

    // Próxima corrida (inicio > agora em que o cão aparece como corredor não vago)
    var proximaCorrida = null;
    var todasCorridas = typeof acesso.corridas === 'function' ? acesso.corridas() : [];
    if (Array.isArray(todasCorridas)) {
      todasCorridas.forEach(function (c) {
        if (!c || typeof c.inicio !== 'number' || !(c.inicio > agora) || !Array.isArray(c.corredores)) return;
        for (var j = 0; j < c.corredores.length; j++) {
          var cor = c.corredores[j];
          if (cor && !cor.vago && !cor.naoCorre && String(cor.dogId) === id) {
            if (!proximaCorrida || c.inicio < proximaCorrida.corrida.inicio) {
              proximaCorrida = { corrida: c, trap: cor.trap };
            }
            break;
          }
        }
      });
    }

    return {
      cao: cao,
      runs: runs,
      resumo: {
        corridas: nCorridas,
        vitorias: nVit,
        top3: nTop3,
        pVit: nCorridas > 0 ? arred3(nVit / nCorridas) : 0,
        pTop3: nCorridas > 0 ? arred3(nTop3 / nCorridas) : 0,
        trials: nTrials,
        primeira: primeiraData,
        ultima: ultimaData,
        pistas: pistasLista,
        diasParado: diasParado
      },
      porPista: porPista,
      porPistaDist: porPistaDist,
      porTrap: porTrap,
      porGrade: porGrade,
      porDistancia: porDistancia,
      porCondicao: porCondicao,
      porIdade: porIdade,
      posicoes: posicoes,
      estilo: estilo,
      largada: { splitMed: splitMed, rapidas: rapidas, lentas: lentas, de: ult10.length },
      problemas: { n: nComProb, de: ult10.length, porTipo: porTipoProb },
      pesos: pesos,
      proximaCorrida: proximaCorrida
    };
  }

  /** Resumo agregado de uma pista (seção 7b do contrato). */
  function pistaResumo(pistaId, banco, agora) {
    if (pistaId === null || pistaId === undefined || pistaId === '' || !banco || typeof banco !== 'object') return null;
    var pid = String(pistaId);
    if (pid === '__proto__' || (pid in Object.prototype)) return null;

    var objPista = banco.pistas && TEM.call(banco.pistas, pid) ? banco.pistas[pid] : null;
    var mapaCorridas = banco.corridas && typeof banco.corridas === 'object' ? banco.corridas : {};
    var mapaRes = banco.resultados && typeof banco.resultados === 'object' ? banco.resultados : {};
    var mapaRuns = banco.runs && typeof banco.runs === 'object' ? banco.runs : {};
    var agoraMs = typeof agora === 'number' && isFinite(agora) ? agora : Date.now();

    var corridasPista = [];
    Object.keys(mapaCorridas).forEach(function (id) {
      var c = mapaCorridas[id];
      if (c && String(c.pistaId) === pid) corridasPista.push(c);
    });

    var resPista = [];
    Object.keys(mapaRes).forEach(function (id) {
      var r = mapaRes[id];
      if (r && String(r.pistaId) === pid) resPista.push(r);
    });

    if (!objPista && !corridasPista.length && !resPista.length) return null;
    if (!objPista) {
      var ref = corridasPista[0] || resPista[0];
      objPista = { id: pid, nome: ref.pista || ('Pista ' + pid), abrev: null, pais: ref.pais || null };
    }
    var pais = objPista.pais || null;

    // Distâncias, categorias, trapsRecentes (do stats mais recente) e próximas corridas
    var contDist = Object.create(null), contGrade = Object.create(null);
    var melhorStats = null, tsMelhorStats = -1, iniMelhorStats = -1;
    var proximas = [];

    corridasPista.forEach(function (c) {
      if (typeof c.distancia === 'number' && c.distancia > 0) {
        contDist[c.distancia] = (contDist[c.distancia] || 0) + 1;
      }
      if (c.grade) {
        contGrade[c.grade] = (contGrade[c.grade] || 0) + 1;
      }
      if (c.stats && c.stats.trapsRecentes && Object.keys(c.stats.trapsRecentes).length) {
        var ts = c.fontes && c.fontes.stats ? c.fontes.stats : 0;
        var ini = c.inicio || 0;
        if (ts > tsMelhorStats || (ts === tsMelhorStats && ini > iniMelhorStats)) {
          tsMelhorStats = ts;
          iniMelhorStats = ini;
          melhorStats = c.stats.trapsRecentes;
        }
      }
      if (typeof c.inicio === 'number' && c.inicio > agoraMs) proximas.push(c);
    });

    proximas.sort(function (a, b) { return (a.inicio || 0) - (b.inicio || 0); });

    var distancias = Object.keys(contDist).map(Number).sort(function (a, b) { return a - b; }).map(function (d) {
      return { dist: d, classe: G.motor.distancia(d, pais).classe, corridas: contDist[d] };
    });
    var grades = Object.keys(contGrade).map(function (g) {
      return { grade: g, corridas: contGrade[g] };
    }).sort(function (a, b) { return b.corridas - a.corridas || String(a.grade).localeCompare(String(b.grade)); });

    // Contagem por trap nos resultados guardados
    var nBoxesPista = pais === 'AUS' ? 8 : 6;
    var listaBoxes = [];
    for (var b = 1; b <= nBoxesPista; b++) listaBoxes.push(b);
    var accTraps = {};
    for (var t = 1; t <= nBoxesPista; t++) accTraps[t] = { trap: t, largadas: 0, vit: 0, top3: 0 };

    resPista.forEach(function (r) {
      var nrTraps = {};
      (r.naoCorreram || []).forEach(function (n) { if (n && n.trap) nrTraps[n.trap] = true; });
      var corrida = mapaCorridas[r.id];
      if (r.completo) {
        (r.ordem || []).forEach(function (l) {
          if (l && l.trap >= 1 && l.trap <= nBoxesPista) accTraps[l.trap].largadas++;
        });
      } else if (corrida && Array.isArray(corrida.corredores) && corrida.corredores.length) {
        corrida.corredores.forEach(function (cor) {
          if (cor && !cor.vago && !cor.naoCorre && !nrTraps[cor.trap] && cor.trap >= 1 && cor.trap <= nBoxesPista) {
            accTraps[cor.trap].largadas++;
          }
        });
      } else {
        for (var tr = 1; tr <= nBoxesPista; tr++) {
          if (!nrTraps[tr]) accTraps[tr].largadas++;
        }
      }
      (r.ordem || []).forEach(function (l) {
        if (!l || !(l.trap >= 1 && l.trap <= nBoxesPista)) return;
        if (l.pos === 1) accTraps[l.trap].vit++;
        if (typeof l.pos === 'number' && l.pos >= 1 && l.pos <= 3) accTraps[l.trap].top3++;
      });
    });
    var trapsNosResultados = resPista.length ? listaBoxes.map(function (tr) { return accTraps[tr]; }) : [];

    // Tempos do vencedor ajustados pelo going (tempoVenc + going/100), deduplicados por corrida
    var corridasVistas = Object.create(null), temposDG = Object.create(null);
    function regTempo(chaveUnica, dist, grade, tVenc, going) {
      if (!chaveUnica || !(dist > 0) || !grade || /^T/i.test(String(grade)) || !(tVenc > 0) || going === null || going === undefined) return;
      if (corridasVistas[chaveUnica]) return;
      corridasVistas[chaveUnica] = true;
      var k = dist + '|' + grade;
      if (!temposDG[k]) temposDG[k] = { dist: dist, grade: String(grade), tempos: [] };
      temposDG[k].tempos.push(tVenc + going / 100);
    }

    resPista.forEach(function (r) {
      var ch = r.id ? 'id:' + r.id : (r.data && r.hora ? 'dh:' + r.data + ' ' + r.hora : null);
      regTempo(ch, r.distancia, r.grade, r.tempoVenc, r.going);
    });
    Object.keys(mapaRuns).forEach(function (dogId) {
      var m = mapaRuns[dogId];
      if (!m || typeof m !== 'object') return;
      Object.keys(m).forEach(function (chRun) {
        var r = m[chRun];
        if (!r || r.trial || String(r.pistaId) !== pid) return;
        var ch = r.raceId ? 'id:' + r.raceId : (r.data && r.hora ? 'dh:' + r.data + ' ' + r.hora : null);
        regTempo(ch, r.dist, r.grade, r.tempoVenc, r.going);
      });
    });

    var temposPorGrade = [];
    Object.keys(temposDG).forEach(function (k) {
      var g = temposDG[k];
      if (g.tempos.length >= 3) {
        temposPorGrade.push({
          dist: g.dist,
          grade: g.grade,
          n: g.tempos.length,
          mediana: arred2(u.mediana(g.tempos))
        });
      }
    });
    temposPorGrade.sort(function (a, b) {
      return a.dist - b.dist || a.mediana - b.mediana || String(a.grade).localeCompare(String(b.grade));
    });

    return {
      pista: objPista,
      corridas: corridasPista.length,
      resultados: resPista.length,
      distancias: distancias,
      grades: grades,
      trapsRecentes: melhorStats,
      trapsNosResultados: trapsNosResultados,
      temposPorGrade: temposPorGrade,
      proximas: proximas
    };
  }

  /** Classifica o perfil estatístico de uma pista (confirmação de favoritos, variância/trânsito e trap de destaque)
      usando apenas resultados e corridas reais guardados no banco (cortados em `< antesDe` quando informado em replays).
      Exige >= 8 corridas para rotular o perfil. */
  function perfilPista(pistaId, banco, antesDe) {
    if (pistaId === null || pistaId === undefined || pistaId === '' || !banco || typeof banco !== 'object') return null;
    var pid = String(pistaId);
    if (pid === '__proto__' || (pid in Object.prototype)) return null;

    var temCorte = typeof antesDe === 'number' && isFinite(antesDe) && antesDe > 0;
    var dataCorteIso = temCorte ? new Date(antesDe).toISOString().slice(0, 10) : null;

    var objPista = banco.pistas && TEM.call(banco.pistas, pid) ? banco.pistas[pid] : null;
    var mapaCorridas = banco.corridas && typeof banco.corridas === 'object' ? banco.corridas : {};
    var mapaRes = banco.resultados && typeof banco.resultados === 'object' ? banco.resultados : {};
    var mapaRuns = banco.runs && typeof banco.runs === 'object' ? banco.runs : {};
    var ehAus = (objPista && objPista.pais === 'AUS') || /^au:/i.test(pid);

    var favCorridas = Object.create(null);
    var nFav = 0, vitFav = 0, top3Fav = 0;

    // 1. Resultados completos/parciais da pista
    Object.keys(mapaRes).forEach(function (rid) {
      var r = mapaRes[rid];
      if (!r || String(r.pistaId) !== pid || !Array.isArray(r.ordem) || r.ordem.length < 3) return;
      if (temCorte && !(typeof r.inicio === 'number' && r.inicio < antesDe)) return;
      var comSp = r.ordem.filter(function (o) { return o && !o.naoCorreu && typeof o.spDec === 'number' && o.spDec > 1; });
      var favTrap = null, favPos = null;
      if (comSp.length >= 4) {
        var menorSp = Math.min.apply(null, comSp.map(function (o) { return o.spDec; }));
        var favs = comSp.filter(function (o) { return Math.abs(o.spDec - menorSp) < 1e-6; });
        favTrap = favs[0].trap;
        favPos = favs.some(function (o) { return o.pos === 1; }) ? 1
          : favs.some(function (o) { return typeof o.pos === 'number' && o.pos >= 1 && o.pos <= 3; }) ? 2 : 4;
      } else {
        var cor = mapaCorridas[rid];
        if (cor && Array.isArray(cor.postPick) && cor.postPick.length > 0 && r.completo) {
          favTrap = cor.postPick[0];
          var itemPP = r.ordem.filter(function (o) { return o && o.trap === favTrap && !o.naoCorreu; })[0];
          if (itemPP && typeof itemPP.pos === 'number') favPos = itemPP.pos;
        }
      }
      if (favTrap !== null && favPos !== null) {
        var chRes = r.data && r.hora ? (r.data + '|' + r.hora) : ('id:' + rid);
        favCorridas[chRes] = true;
        favCorridas['id:' + rid] = true;
        nFav++;
        if (favPos === 1) vitFav++;
        if (favPos >= 1 && favPos <= 3) top3Fav++;
      }
    });

    // 2. Corridas históricas em `runs` nesta pista onde o favorito está marcado (`r.fav === true`) e trânsito (`obs`)
    var nObs = 0, nComTransito = 0;
    Object.keys(mapaRuns).forEach(function (dogId) {
      var m = mapaRuns[dogId];
      if (!m || typeof m !== 'object') return;
      Object.keys(m).forEach(function (k) {
        var r = m[k];
        if (!r || r.trial || r.estado === 'nr' || String(r.pistaId) !== pid) return;
        if (temCorte) {
          if (!(typeof r.inicio === 'number' && r.inicio < antesDe)) return;
          if ((r.hora === '00:00' || (r.fonte === 'form' && r.hora === '12:00' && ehAus)) && dataCorteIso && typeof r.data === 'string' && r.data >= dataCorteIso) return;
        }
        if (r.obs && String(r.obs).trim() && G.motor.remarks) {
          nObs++;
          if (!G.motor.remarks.ler(r.obs).limpa) nComTransito++;
        }
        if (r.fav && typeof r.pos === 'number' && r.pos >= 1) {
          var ch = r.raceId ? ('id:' + r.raceId) : (r.data ? (r.data + '|' + (r.hora || '') + '|' + (r.dist || '')) : null);
          if (ch && !favCorridas[ch]) {
            favCorridas[ch] = true;
            nFav++;
            if (r.pos === 1) vitFav++;
            if (r.pos <= 3) top3Fav++;
          }
        }
      });
    });

    // 3. Viés de trap (quando houver janela suficiente >= 24 corridas)
    var trapDestaque = null;
    var nBoxes = ehAus ? 8 : 6;
    var limiarTrap = ehAus ? 0.21 : 0.25;
    var accTrap = {};
    for (var ti = 1; ti <= nBoxes; ti++) accTrap[ti] = { larg: 0, vit: 0 };
    Object.keys(mapaRes).forEach(function (rid) {
      var r = mapaRes[rid];
      if (!r || String(r.pistaId) !== pid || !Array.isArray(r.ordem)) return;
      if (temCorte && !(typeof r.inicio === 'number' && r.inicio < antesDe)) return;
      r.ordem.forEach(function (o) {
        if (!o || o.naoCorreu || !(o.trap >= 1 && o.trap <= nBoxes)) return;
        accTrap[o.trap].larg++;
        if (o.pos === 1) accTrap[o.trap].vit++;
      });
    });
    var melhorT = null, melhorTx = 0;
    for (var tj = 1; tj <= nBoxes; tj++) {
      if (accTrap[tj].larg >= 6) {
        var tx = accTrap[tj].vit / accTrap[tj].larg;
        if (tx >= limiarTrap && tx > melhorTx) { melhorTx = tx; melhorT = tj; }
      }
    }
    if (melhorT !== null) {
      trapDestaque = { trap: melhorT, taxa: arred3(melhorTx), rotulo: (ehAus ? 'Box ' : 'Trap ') + melhorT + ' forte (' + Math.round(melhorTx * 100) + '%)' };
    }

    var taxaFav = nFav > 0 ? arred3(vitFav / nFav) : null;
    var taxaTop3 = nFav > 0 ? arred3(top3Fav / nFav) : null;
    var taxaTransito = nObs >= 15 ? arred3(nComTransito / nObs) : null;

    if (nFav < 8) {
      return {
        codigo: 'amostra_curta',
        rotulo: null,
        tipo: 'contorno',
        nFav: nFav,
        taxaFav: taxaFav,
        taxaTop3: taxaTop3,
        taxaTransito: taxaTransito,
        trapDestaque: trapDestaque,
        dica: 'Amostra ainda pequena nesta pista (' + nFav + ' corridas com favorito apurado).'
      };
    }

    var pctFav = Math.round(taxaFav * 100);
    var pctT3 = Math.round(taxaTop3 * 100);
    var notaTr = taxaTransito !== null ? ' · trânsito em ' + Math.round(taxaTransito * 100) + '% das corridas' : '';

    if (taxaFav >= (ehAus ? 0.36 : 0.37)) {
      return {
        codigo: 'favoritos',
        rotulo: 'Boa p/ favoritos',
        tipo: 'bom',
        nFav: nFav,
        taxaFav: taxaFav,
        taxaTop3: taxaTop3,
        taxaTransito: taxaTransito,
        trapDestaque: trapDestaque,
        dica: 'Favoritos venceram ' + pctFav + '% das ' + nFav + ' corridas apuradas nesta pista (Top 3 em ' + pctT3 + '%' + notaTr + ').'
      };
    }
    if (taxaFav <= (ehAus ? 0.21 : 0.24) || (taxaTransito !== null && taxaTransito >= 0.56 && taxaFav < 0.31)) {
      return {
        codigo: 'variancia',
        rotulo: 'Alta variância',
        tipo: 'alerta',
        nFav: nFav,
        taxaFav: taxaFav,
        taxaTop3: taxaTop3,
        taxaTransito: taxaTransito,
        trapDestaque: trapDestaque,
        dica: 'Favoritos venceram apenas ' + pctFav + '% de ' + nFav + ' corridas apuradas nesta pista (Top 3 em ' + pctT3 + '%' + notaTr + ') — exija margem maior nos confrontos AvB.'
      };
    }
    return {
      codigo: 'equilibrada',
      rotulo: 'Pista equilibrada · Top 3 & AvB',
      tipo: 'info',
      nFav: nFav,
      taxaFav: taxaFav,
      taxaTop3: taxaTop3,
      taxaTransito: taxaTransito,
      trapDestaque: trapDestaque,
      dica: 'Confirmação regular de favoritos (' + pctFav + '% de vitória e ' + pctT3 + '% no Top 3 em ' + nFav + ' corridas apuradas' + notaTr + ').'
    };
  }

  /** Extrai o resumo completo da carreira e estatísticas individuais de um galgo antes de uma corrida-alvo,
      priorizando a página individual do galgo (`cao.completo` / `fonte === 'dog'`) sobre o formulário resumido (`aba Form`).
      Analisa todo o histórico disponível sem limitar a 5–6 corridas, mantendo corte temporal estrito (< corrida.inicio). */
  function resumoCarreiraCorrida(corrida, caoBanco, runsBrutas, trapHoje, statsCao) {
    corrida = corrida && typeof corrida === 'object' ? corrida : {};
    var pistaHoje = corrida.pistaId !== null && corrida.pistaId !== undefined ? String(corrida.pistaId) : '';
    var distHoje = u.num(corrida.distancia) || 0;
    var gradeHoje = corrida.grade ? String(corrida.grade) : null;
    var paisHoje = corrida.pais || (/^au:/i.test(pistaHoje) ? 'AUS' : 'GB');
    var tipoHoje = corrida.tipo === 'H' ? 'H' : 'F';
    var tolDist = paisHoje === 'AUS' ? 10 : 5;
    var iniAlvo = typeof corrida.inicio === 'number' && isFinite(corrida.inicio) ? corrida.inicio : null;
    var dataAlvo = typeof corrida.data === 'string' && corrida.data ? corrida.data : null;
    var raceIdAlvo = corrida.id !== null && corrida.id !== undefined ? String(corrida.id) : null;
    var trapNum = u.num(trapHoje);

    var ant = (Array.isArray(runsBrutas) ? runsBrutas : []).filter(function (r) {
      if (!r || typeof r !== 'object') return false;
      if (raceIdAlvo && !r.trial && r.raceId !== null && r.raceId !== undefined && String(r.raceId) === raceIdAlvo) return false;
      if (iniAlvo !== null) {
        if (typeof r.inicio !== 'number' || !isFinite(r.inicio) || !(r.inicio < iniAlvo)) return false;
        if (r.hora === '00:00' && dataAlvo && typeof r.data === 'string' && r.data >= dataAlvo) return false;
        if (r.fonte === 'form' && r.hora === '12:00' && /^au:/i.test(String(r.pistaId || '')) && dataAlvo && typeof r.data === 'string' && r.data >= dataAlvo) return false;
        return true;
      }
      if (dataAlvo) return typeof r.data === 'string' && r.data < dataAlvo;
      return false;
    }).slice().sort(function (a, b) {
      return (b.inicio || 0) - (a.inicio || 0);
    });

    var temRunDog = ant.some(function (r) { return r.fonte === 'dog'; });
    var fichaCompleta = !!(caoBanco && caoBanco.completo) || temRunDog || paisHoje === 'AUS';
    var participacoes = ant.filter(function (r) { return r.estado !== 'nr'; });
    var nNR = ant.length - participacoes.length;
    var oficiais = participacoes.filter(function (r) {
      return !r.trial && (r.estado === 'correu' || r.estado === 'semtempo');
    });
    var trials = participacoes.filter(function (r) { return !!r.trial; });

    var fontePrincipal = participacoes.length === 0 ? 'sem_historico'
      : fichaCompleta ? 'pagina_individual'
      : 'aba_form_complementar';

    // 1. Aproveitamento geral na carreira
    var vGeral = 0, t3Geral = 0;
    oficiais.forEach(function (r) {
      if (r.pos === 1) vGeral++;
      if (typeof r.pos === 'number' && r.pos >= 1 && r.pos <= 3) t3Geral++;
    });
    var geral = {
      c: oficiais.length,
      v: vGeral,
      top3: t3Geral,
      pVit: oficiais.length > 0 ? arred3(vGeral / oficiais.length) : null,
      pTop3: oficiais.length > 0 ? arred3(t3Geral / oficiais.length) : null,
      trials: trials.length,
      nr: nNR
    };

    // 2. Vitórias totais na pista (todas as distâncias) + pista e distância de hoje
    var naPistaRuns = pistaHoje ? oficiais.filter(function (r) { return String(r.pistaId) === pistaHoje; }) : [];
    var vPista = naPistaRuns.filter(function (r) { return r.pos === 1; }).length;
    var t3Pista = naPistaRuns.filter(function (r) { return typeof r.pos === 'number' && r.pos >= 1 && r.pos <= 3; }).length;
    var cPista = naPistaRuns.length;
    var fontePista = 'carreira';
    if (statsCao && statsCao.pista && typeof statsCao.pista.c === 'number' && statsCao.pista.c > cPista) {
      cPista = statsCao.pista.c;
      vPista = statsCao.pista.v;
      fontePista = 'stats_site';
    }
    var naPista = {
      c: cPista,
      v: vPista,
      top3: t3Pista,
      pVit: cPista > 0 ? arred3(vPista / cPista) : null,
      fonte: fontePista
    };

    var compPD = oficiais.filter(function (r) {
      var tipoR = r.tipo === 'H' ? 'H' : 'F';
      var hp = /^HP/i.test(String(r.grade || ''));
      return pistaHoje && String(r.pistaId) === pistaHoje && distHoje > 0 && Math.abs((r.dist || 0) - distHoje) <= tolDist && tipoR === tipoHoje && !hp;
    });
    var compComTempo = compPD.filter(function (r) { return !r.calcBruto && typeof r.calc === 'number' && r.calc > 0; });
    var calcsPD = compComTempo.map(function (r) { return r.calc; });
    var pesosRecPD = calcsPD.map(function (_, idx) { return idx < 6 ? 1 : Math.max(0.15, Math.pow(0.85, idx - 5)); });
    var splitsPD = compPD.filter(function (r) { return typeof r.split === 'number' && r.split > 0; }).map(function (r) { return r.split; });
    var splitsRecPD = splitsPD.slice(0, 6);

    var naPistaDistancia = {
      c: compPD.length,
      v: compPD.filter(function (r) { return r.pos === 1; }).length,
      top3: compPD.filter(function (r) { return typeof r.pos === 'number' && r.pos >= 1 && r.pos <= 3; }).length,
      melhorCalc: calcsPD.length ? Math.min.apply(null, calcsPD) : null,
      medianaCarreira: calcsPD.length ? arred2(u.mediana(calcsPD)) : null,
      habitualPonderado: calcsPD.length ? arred2(u.medianaPonderada(calcsPD, pesosRecPD)) : null,
      mediaRecente: calcsPD.length ? arred2(u.media(calcsPD.slice(0, Math.min(4, calcsPD.length)))) : null,
      desvioCarreira: calcsPD.length >= 2 ? arred2(u.desvio(calcsPD)) : null,
      nSplit: splitsPD.length,
      melhorSplit: splitsPD.length ? Math.min.apply(null, splitsPD) : null,
      splitMedCarreira: splitsPD.length ? arred2(u.mediana(splitsPD)) : null,
      splitMedRecente: splitsRecPD.length ? arred2(u.mediana(splitsRecPD)) : null
    };

    // 3. Vitórias e aproveitamento por Trap (no trap de hoje na pista, na carreira e melhor trap histórico)
    var porTrapMap = {};
    oficiais.forEach(function (r) {
      if (typeof r.trap !== 'number' || r.trap < 1 || r.trap > 10) return;
      var gt = porTrapMap[r.trap];
      if (!gt) gt = porTrapMap[r.trap] = { trap: r.trap, c: 0, v: 0, top3: 0, posList: [] };
      gt.c++;
      if (r.pos === 1) gt.v++;
      if (typeof r.pos === 'number' && r.pos >= 1 && r.pos <= 3) gt.top3++;
      if (typeof r.pos === 'number' && r.pos >= 1 && r.pos <= 8) gt.posList.push(r.pos);
    });
    var listaTraps = Object.keys(porTrapMap).map(Number).sort(function (a, b) { return a - b; }).map(function (t) {
      var gt = porTrapMap[t];
      return {
        trap: t,
        c: gt.c,
        v: gt.v,
        top3: gt.top3,
        pVit: gt.c > 0 ? arred3(gt.v / gt.c) : null,
        posMedia: gt.posList.length ? arred2(u.media(gt.posList)) : null
      };
    });
    var trapsComAmostra = listaTraps.filter(function (x) { return x.c >= 3; });
    trapsComAmostra.sort(function (a, b) { return (a.posMedia || 9) - (b.posMedia || 9) || (b.pVit || 0) - (a.pVit || 0); });
    var melhorTrapCarreira = trapsComAmostra.length ? trapsComAmostra[0].trap : null;

    var noTrapPistaRuns = (pistaHoje && trapNum) ? naPistaRuns.filter(function (r) { return r.trap === trapNum; }) : [];
    var cTrapPista = noTrapPistaRuns.length;
    var vTrapPista = noTrapPistaRuns.filter(function (r) { return r.pos === 1; }).length;
    var t3TrapPista = noTrapPistaRuns.filter(function (r) { return typeof r.pos === 'number' && r.pos >= 1 && r.pos <= 3; }).length;
    var fonteTrap = 'carreira';
    if (statsCao && statsCao.trap && typeof statsCao.trap.c === 'number' && statsCao.trap.c > cTrapPista) {
      cTrapPista = statsCao.trap.c;
      vTrapPista = statsCao.trap.v;
      fonteTrap = 'stats_site';
    }
    var gtHojeGeral = trapNum && porTrapMap[trapNum] ? porTrapMap[trapNum] : null;
    var noTrap = {
      trap: trapNum,
      cPista: cTrapPista,
      vPista: vTrapPista,
      top3Pista: t3TrapPista,
      cGeral: gtHojeGeral ? gtHojeGeral.c : cTrapPista,
      vGeral: gtHojeGeral ? gtHojeGeral.v : vTrapPista,
      top3Geral: gtHojeGeral ? gtHojeGeral.top3 : t3TrapPista,
      melhorTrapCarreira: melhorTrapCarreira,
      fonte: fonteTrap,
      porTrap: listaTraps
    };

    // 4. Vitórias por distância e categoria (toda a carreira, incluindo classes superiores e outras distâncias)
    var naGradePistaRuns = (pistaHoje && gradeHoje) ? naPistaRuns.filter(function (r) { return r.grade === gradeHoje; }) : [];
    var cGradePista = naGradePistaRuns.length;
    var vGradePista = naGradePistaRuns.filter(function (r) { return r.pos === 1; }).length;
    var t3GradePista = naGradePistaRuns.filter(function (r) { return typeof r.pos === 'number' && r.pos >= 1 && r.pos <= 3; }).length;
    var calcsGradePista = naGradePistaRuns.filter(function (r) { return !r.calcBruto && r.calc > 0; }).map(function (r) { return r.calc; });
    if (statsCao && statsCao.grade && typeof statsCao.grade.c === 'number' && statsCao.grade.c > cGradePista) {
      cGradePista = statsCao.grade.c;
      vGradePista = statsCao.grade.v;
    }

    var naMesmaFaixaDist = distHoje > 0 ? oficiais.filter(function (r) { return r.dist && Math.abs(r.dist - distHoje) <= 15; }) : [];
    var supCarreira = [];
    var melhorCatVencida = null;
    if (gradeHoje && G.motor.grades && typeof G.motor.grades.comparar === 'function') {
      oficiais.forEach(function (r) {
        if (!r.grade) return;
        var cmp = G.motor.grades.comparar(r.grade, gradeHoje, paisHoje, paisHoje);
        if (cmp === 'desce') supCarreira.push(r); // r.grade era MAIS FORTE que gradeHoje
        if (r.pos === 1) {
          if (!melhorCatVencida) melhorCatVencida = r.grade;
          else if (G.motor.grades.comparar(r.grade, melhorCatVencida, paisHoje, paisHoje) === 'desce') {
            melhorCatVencida = r.grade;
          }
        }
      });
    }
    var supCalcs = supCarreira.filter(function (r) {
      return !r.calcBruto && r.calc > 0 && pistaHoje && String(r.pistaId) === pistaHoje && distHoje > 0 && Math.abs((r.dist || 0) - distHoje) <= tolDist;
    }).map(function (r) { return r.calc; });
    var supPos = supCarreira.filter(function (r) { return typeof r.pos === 'number' && r.pos >= 1 && r.pos <= 8; }).map(function (r) { return r.pos; });

    var naCategoria = {
      grade: gradeHoje,
      cPista: cGradePista,
      vPista: vGradePista,
      top3Pista: t3GradePista,
      melhorCalc: calcsGradePista.length ? Math.min.apply(null, calcsGradePista) : null,
      melhorCategoriaVencida: melhorCatVencida,
      naFaixaDistancia: {
        c: naMesmaFaixaDist.length,
        v: naMesmaFaixaDist.filter(function (r) { return r.pos === 1; }).length,
        top3: naMesmaFaixaDist.filter(function (r) { return typeof r.pos === 'number' && r.pos >= 1 && r.pos <= 3; }).length
      },
      emSuperiores: {
        c: supCarreira.length,
        v: supCarreira.filter(function (r) { return r.pos === 1; }).length,
        top3: supCarreira.filter(function (r) { return typeof r.pos === 'number' && r.pos >= 1 && r.pos <= 3; }).length,
        posMedia: supPos.length ? arred2(u.media(supPos)) : null,
        melhorCalc: supCalcs.length ? Math.min.apply(null, supCalcs) : null
      }
    };

    // Capacidade em outras distâncias (curtas/sprints vs longas/stayers)
    var maisLongasRuns = distHoje > 0 ? oficiais.filter(function (r) { return r.dist && r.dist >= distHoje + 40; }) : [];
    var maisCurtasRuns = distHoje > 0 ? oficiais.filter(function (r) { return r.dist && r.dist <= distHoje - 40; }) : [];
    var posLongas = maisLongasRuns.filter(function (r) { return r.pos >= 1 && r.pos <= 8; }).map(function (r) { return r.pos; });
    var posCurtas = maisCurtasRuns.filter(function (r) { return r.pos >= 1 && r.pos <= 8; }).map(function (r) { return r.pos; });
    var outrasDistancias = {
      maisLongas: {
        c: maisLongasRuns.length,
        v: maisLongasRuns.filter(function (r) { return r.pos === 1; }).length,
        top3: maisLongasRuns.filter(function (r) { return r.pos >= 1 && r.pos <= 3; }).length,
        posMedia: posLongas.length ? arred2(u.media(posLongas)) : null,
        maxDist: maisLongasRuns.length ? Math.max.apply(null, maisLongasRuns.map(function (r) { return r.dist; })) : null
      },
      maisCurtas: {
        c: maisCurtasRuns.length,
        v: maisCurtasRuns.filter(function (r) { return r.pos === 1; }).length,
        top3: maisCurtasRuns.filter(function (r) { return r.pos >= 1 && r.pos <= 3; }).length,
        posMedia: posCurtas.length ? arred2(u.media(posCurtas)) : null,
        minDist: maisCurtasRuns.length ? Math.min.apply(null, maisCurtasRuns.map(function (r) { return r.dist; })) : null
      }
    };

    // 5. Desempenho em diferentes condições de pista (Going: rápida > +10, normal -10..+10, lenta < -10)
    var medRefPD = {};
    var gruposRef = {};
    oficiais.forEach(function (r) {
      if (!r.pistaId || !r.dist || r.calcBruto || !(r.calc > 0)) return;
      var kpd = String(r.pistaId) + '|' + r.dist;
      (gruposRef[kpd] = gruposRef[kpd] || []).push(r.calc);
    });
    Object.keys(gruposRef).forEach(function (kpd) {
      if (gruposRef[kpd].length >= 3) medRefPD[kpd] = u.mediana(gruposRef[kpd]);
    });

    var condMap = {
      rapida: { c: 0, v: 0, top3: 0, posList: [], relList: [] },
      normal: { c: 0, v: 0, top3: 0, posList: [], relList: [] },
      lenta: { c: 0, v: 0, top3: 0, posList: [], relList: [] }
    };
    oficiais.forEach(function (r) {
      if (typeof r.going !== 'number' || !isFinite(r.going)) return;
      var cd = r.going > 10 ? 'rapida' : r.going < -10 ? 'lenta' : 'normal';
      var gc = condMap[cd];
      gc.c++;
      if (r.pos === 1) gc.v++;
      if (typeof r.pos === 'number' && r.pos >= 1 && r.pos <= 3) gc.top3++;
      if (typeof r.pos === 'number' && r.pos >= 1 && r.pos <= 8) gc.posList.push(r.pos);
      var kpd = r.pistaId && r.dist ? (String(r.pistaId) + '|' + r.dist) : '';
      if (!r.calcBruto && r.calc > 0 && medRefPD[kpd] !== undefined) {
        gc.relList.push(r.calc - medRefPD[kpd]);
      }
    });
    function fecharCond(gc) {
      return {
        c: gc.c,
        v: gc.v,
        top3: gc.top3,
        pVit: gc.c > 0 ? arred3(gc.v / gc.c) : null,
        posMedia: gc.posList.length ? arred2(u.media(gc.posList)) : null,
        calcMedioRel: gc.relList.length ? arred3(u.media(gc.relList)) : null
      };
    }
    var condSaida = {
      rapida: fecharCond(condMap.rapida),
      normal: fecharCond(condMap.normal),
      lenta: fecharCond(condMap.lenta),
      melhorCondicao: null
    };
    var condsValidas = ['rapida', 'normal', 'lenta'].filter(function (k) { return condSaida[k].c >= 3; });
    if (condsValidas.length >= 2) {
      condsValidas.sort(function (a, b) {
        var ra = condSaida[a].calcMedioRel !== null ? condSaida[a].calcMedioRel : ((condSaida[a].posMedia || 4) - 3.5) * 0.1;
        var rb = condSaida[b].calcMedioRel !== null ? condSaida[b].calcMedioRel : ((condSaida[b].posMedia || 4) - 3.5) * 0.1;
        return ra - rb;
      });
      condSaida.melhorCondicao = condsValidas[0];
    }

    // 6. Peso habitual/de vitória (Wght) e resposta como favorito (SP)
    var pesosTodos = participacoes.filter(function (r) { return typeof r.peso === 'number' && r.peso > 0; }).map(function (r) { return r.peso; });
    var pesosVit = oficiais.filter(function (r) { return r.pos === 1 && typeof r.peso === 'number' && r.peso > 0; }).map(function (r) { return r.peso; });
    var favRuns = oficiais.filter(function (r) { return r.fav === true; });
    var pesoCarreira = {
      ultimo: pesosTodos.length ? pesosTodos[0] : null,
      medianaCarreira: pesosTodos.length >= 3 ? arred2(u.mediana(pesosTodos)) : null,
      mediaVitorias: pesosVit.length >= 2 ? arred2(u.media(pesosVit)) : null
    };
    var mercadoCarreira = {
      vezesFavorito: favRuns.length,
      vitoriasFavorito: favRuns.filter(function (r) { return r.pos === 1; }).length
    };

    // 7. Evolução recente vs padrão histórico da carreira na mesma pista e distância
    var evolucao = { tipo: 'amostra_curta', deltaRecenteVsCarreira: null, resumo: null };
    if (compComTempo.length >= 6) {
      var rec3 = compComTempo.slice(0, 3);
      var antigas = compComTempo.slice(3);
      var medAntigas = u.mediana(antigas.map(function (r) { return r.calc; }));
      var medRec3 = u.media(rec3.map(function (r) { return r.calc; }));
      var delta = arred2(medRec3 - medAntigas); // negativo = recente mais rápido que histórico anterior
      var recComProb = G.motor.remarks ? rec3.filter(function (r) { return !G.motor.remarks.ler(r.obs || '').limpa; }).length : 0;
      var limiar = distHoje > 0 && distHoje < 330 ? 0.08 : 0.12;
      evolucao.deltaRecenteVsCarreira = delta;
      if (delta <= -limiar) {
        evolucao.tipo = 'evolucao_recente';
        evolucao.resumo = 'Em evolução frente à carreira: últimas 3 na pista/distância (' + medRec3.toFixed(2) + ' s) estão ' + Math.abs(delta).toFixed(2) + ' s mais rápidas que sua mediana anterior (' + medAntigas.toFixed(2) + ' s em ' + antigas.length + ' corridas).';
      } else if (delta >= limiar && recComProb >= 2) {
        evolucao.tipo = 'abaixo_do_padrao_com_trafego';
        evolucao.resumo = 'Padrão de carreira superior ao resumo recente: mediana anterior de ' + medAntigas.toFixed(2) + ' s (' + antigas.length + ' corridas), enquanto as últimas marcas (' + medRec3.toFixed(2) + ' s) tiveram interferência em ' + recComProb + '/3.';
      } else if (delta >= limiar + 0.04 && recComProb === 0) {
        evolucao.tipo = 'queda_recente_limpa';
        evolucao.resumo = 'Alerta de queda recente: últimas 3 corridas limpas (' + medRec3.toFixed(2) + ' s) estão +' + delta.toFixed(2) + ' s acima da mediana anterior da carreira (' + medAntigas.toFixed(2) + ' s).';
      } else {
        evolucao.tipo = 'regular_na_carreira';
        evolucao.resumo = 'Forma recente (' + medRec3.toFixed(2) + ' s) consistente com o padrão histórico da carreira (' + medAntigas.toFixed(2) + ' s em ' + compComTempo.length + ' corridas na pista/distância).';
      }
    }

    return {
      fichaCompleta: fichaCompleta,
      fontePrincipal: fontePrincipal,
      nRegistros: participacoes.length,
      geral: geral,
      naPista: naPista,
      naPistaDistancia: naPistaDistancia,
      noTrap: noTrap,
      naCategoria: naCategoria,
      outrasDistancias: outrasDistancias,
      condicoes: condSaida,
      pesoCarreira: pesoCarreira,
      mercadoCarreira: mercadoCarreira,
      evolucao: evolucao
    };
  }

  G.motor.perfil = perfil;
  G.motor.pistaResumo = pistaResumo;
  G.motor.perfilPista = perfilPista;
  G.motor.resumoCarreiraCorrida = resumoCarreiraCorrida;
})(typeof window !== 'undefined' ? (window.G = window.G || {}) : (globalThis.G = globalThis.G || {}));
