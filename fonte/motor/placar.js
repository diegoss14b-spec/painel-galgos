/* Placar do modelo contra resultados capturados (`G.motor.placar`, seção 8 do CONTRATO.md).
   Funciona tanto com resultados completos quanto com resultados parciais (apenas top 3). */
(function (G) {
  'use strict';
  G.motor = G.motor || {};

  var LIMITES_FAIXAS = [[0.5, 0.55], [0.55, 0.6], [0.6, 0.65], [0.65, 0.7], [0.7, 0.8], [0.8, 1]];

  function arred3(x) { return Math.round(x * 1000) / 1000; }

  /** Determina quem chegou à frente entre dois participantes válidos ('A' | 'B' | null quando não é possível saber ou houve empate). */
  function quemChegouNaFrente(posA, posB, resultadoCompleto) {
    var temA = typeof posA === 'number' && posA >= 1 && posA <= 8;
    var temB = typeof posB === 'number' && posB >= 1 && posB <= 8;
    if (temA && temB) {
      if (posA === posB) return null;            // empate na chegada: par ignorado
      return posA < posB ? 'A' : 'B';
    }
    if (temA && !temB) {
      // Completo: B não completou (ficou atrás). Parcial (só top 3): se A está no top 3, B terminou de 4º para trás.
      return resultadoCompleto || posA <= 3 ? 'A' : null;
    }
    if (!temA && temB) {
      return resultadoCompleto || posB <= 3 ? 'B' : null;
    }
    return null;
  }

  function placar(lista) {
    var faixas = LIMITES_FAIXAS.map(function (f) {
      return { de: f[0], ate: f[1], pares: 0, acertos: 0, esperado: 0 };
    });
    var saida = {
      corridas: 0,
      vencedor: { acertos: 0, de: 0 },
      top3: { acertos: 0, de: 0 },
      postPick: { acertos: 0, de: 0 },
      favorito: { acertos: 0, de: 0 },
      pares: { acertos: 0, de: 0 },
      faixas: faixas,
      porCorrida: []
    };
    if (!Array.isArray(lista) || !lista.length) return saida;

    lista.forEach(function (item) {
      if (!item || typeof item !== 'object') return;
      var corrida = item.corrida || {};
      var analise = item.analise;
      var resultado = item.resultado;
      if (!analise || !analise.ok || !resultado || !Array.isArray(resultado.ordem) || !resultado.ordem.length) return;

      var nrTrap = Object.create(null), nrDog = Object.create(null);
      (resultado.naoCorreram || []).forEach(function (n) {
        if (!n) return;
        if (n.trap >= 1 && n.trap <= 10) nrTrap[n.trap] = true;
        if (n.dogId) nrDog[String(n.dogId)] = true;
      });

      var posPorTrap = Object.create(null), vencedores = [];
      resultado.ordem.forEach(function (l) {
        if (!l || !(l.trap >= 1 && l.trap <= 10)) return;
        if (typeof l.pos === 'number' && l.pos >= 1 && l.pos <= 8) {
          posPorTrap[l.trap] = l.pos;
          if (l.pos === 1) vencedores.push(l);
        }
      });
      if (!vencedores.length) return;

      saida.corridas++;

      // 1º do modelo, Post Pick e favorito do mercado
      var prevTrap = Array.isArray(analise.ranking) && analise.ranking.length ? analise.ranking[0] : null;
      var realTrap = vencedores[0].trap;
      var acertouVenc = false;

      if (prevTrap !== null && !nrTrap[prevTrap]) {
        saida.vencedor.de++;
        if (vencedores.some(function (v) { return v.trap === prevTrap; })) {
          saida.vencedor.acertos++;
          acertouVenc = true;
        }
        // Em resultado parcial só os 3 primeiros vêm em `ordem`: se o cão correu, sabemos se ficou no top 3!
        saida.top3.de++;
        var posPrev = posPorTrap[prevTrap];
        if (typeof posPrev === 'number' && posPrev >= 1 && posPrev <= 3) {
          saida.top3.acertos++;
        }
      }

      if (Array.isArray(corrida.postPick) && corrida.postPick.length > 0 && !nrTrap[corrida.postPick[0]]) {
        saida.postPick.de++;
        if (vencedores.some(function (v) { return v.trap === corrida.postPick[0]; })) {
          saida.postPick.acertos++;
        }
      }

      var temSpVencedor = vencedores.some(function (v) { return (v.sp && String(v.sp).trim() !== '') || (typeof v.spDec === 'number' && v.spDec > 1.05); });
      if (temSpVencedor) {
        saida.favorito.de++;
        if (vencedores.some(function (v) { return v.fav === true; })) {
          saida.favorito.acertos++;
        }
      } else if (corrida.oddsValidas !== false && Array.isArray(corrida.corredores) && corrida.corredores.length > 0) {
        var cardAtivos = corrida.corredores.filter(function (cr) {
          return cr && !cr.vago && !cr.naoCorre && !nrTrap[cr.trap] && !(cr.dogId && nrDog[String(cr.dogId)]) &&
            typeof cr.spPrevDec === 'number' && cr.spPrevDec > 1.05;
        });
        var somaInv = 0;
        cardAtivos.forEach(function (cr) { somaInv += 1 / cr.spPrevDec; });
        if (cardAtivos.length >= 4 && somaInv >= 0.96 && somaInv <= 1.65) {
          var minSpCard = Infinity;
          cardAtivos.forEach(function (cr) { if (cr.spPrevDec < minSpCard) minSpCard = cr.spPrevDec; });
          var trapsFavCard = {};
          cardAtivos.forEach(function (cr) { if (Math.abs(cr.spPrevDec - minSpCard) < 1e-6) trapsFavCard[cr.trap] = true; });
          saida.favorito.de++;
          if (vencedores.some(function (v) { return !!trapsFavCard[v.trap]; })) {
            saida.favorito.acertos++;
          }
        }
      }

      // Confrontos A × B entre os galgos que efetivamente largaram
      var participantes = (analise.caes || []).filter(function (d) {
        return d && !d.fora && !nrTrap[d.trap] && !(d.dogId && nrDog[String(d.dogId)]);
      });
      var completo = resultado.completo === true;
      var paresCertos = 0, paresTotal = 0, i, j, k;

      for (i = 0; i < participantes.length; i++) {
        for (j = i + 1; j < participantes.length; j++) {
          var tA = participantes[i].trap, tB = participantes[j].trap;
          var frente = quemChegouNaFrente(posPorTrap[tA], posPorTrap[tB], completo);
          if (frente === null) continue;

          var pAB = analise.matriz && analise.matriz[tA] ? analise.matriz[tA][tB] : null;
          if (typeof pAB !== 'number' || !isFinite(pAB) || pAB === 0.5) continue;

          var ladoFav = pAB > 0.5 ? 'A' : 'B';
          var pFav = pAB > 0.5 ? pAB : (1 - pAB);
          var acertouPar = ladoFav === frente;

          paresTotal++;
          saida.pares.de++;
          if (acertouPar) {
            paresCertos++;
            saida.pares.acertos++;
          }

          for (k = 0; k < faixas.length; k++) {
            if (pFav >= faixas[k].de && (pFav < faixas[k].ate || k === faixas.length - 1)) {
              faixas[k].pares++;
              if (acertouPar) faixas[k].acertos++;
              faixas[k].esperado = arred3(faixas[k].esperado + pFav);
              break;
            }
          }
        }
      }

      saida.porCorrida.push({
        raceId: String(corrida.id || resultado.id || ''),
        vencedorPrevisto: prevTrap,
        vencedorReal: realTrap,
        acertou: acertouVenc,
        paresCertos: paresCertos,
        paresTotal: paresTotal
      });
    });

    return saida;
  }

  G.motor.placar = placar;
})(typeof window !== 'undefined' ? (window.G = window.G || {}) : (globalThis.G = globalThis.G || {}));
