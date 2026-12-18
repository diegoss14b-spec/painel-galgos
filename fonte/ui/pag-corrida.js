// Mesmo validador no painel e na CLI. O arquivo só contém eventos AvB.
(function () {
  'use strict';
  const esquema='avb-1', chave='galgos:historico:avb-1';
  const vazio=()=>({schema:esquema,quotes:[],results:[]});
  const id=q=>JSON.stringify([q.e,q.a,q.b]);
  function exigir(ok, texto) { if (!ok) throw Error(texto); }
  const texto=(v,n=120)=>typeof v==='string' && v.length>0 && v.length<=n && v.trim()===v && !/[\x00-\x1f]/.test(v);
  const tempo=t=>Number.isSafeInteger(t) && t>1e12 && t<4e12;
  const odd=n=>Number.isFinite(n) && n>1 && n<10000;
  function campos(o, lista) {
    const keys=lista.split(' ');
    exigir(o && Object.keys(o).length===keys.length && keys.every(k=>Object.hasOwn(o,k)), 'Campos inválidos.');
    return Object.fromEntries(keys.map(k=>[k,o[k]]));
  }
  function mesclar(arquivos, agora=Date.now()) {
    const j=vazio(), pares=new Map(), ultimos=new Map(), apurados=new Map(), eventos=new Map();
    const cotacoes=[], resultados=[];
    for (const file of arquivos) {
      exigir(file && file.schema===esquema && Array.isArray(file.quotes) && Array.isArray(file.results), 'Esperado arquivo AvB v1.');
      for (const q of file.quotes) cotacoes.push(campos(q,'e pista data start a b ia ib p modelo book t oa ob close'));
      for (const r of file.results) resultados.push(campos(r,'e a b ia ib t y reason'));
    }
    for (const q of cotacoes.sort((x,y)=>x.t-y.t)) {
      const k=id(q), bk=JSON.stringify([k,q.book]), ultimo=ultimos.get(bk);
      exigir(texto(q.e) && texto(q.pista) && /^\p{L}/u.test(q.pista) && texto(q.ia) && texto(q.ib) && q.ia!==q.ib, 'Identidade de corrida ou galgo inválida.');
      exigir(Number.isInteger(q.a) && Number.isInteger(q.b) && q.a>=1 && q.b<=10 && q.a<q.b, 'Boxes inválidos.');
      exigir(tempo(q.start) && tempo(q.t) && q.t<=agora && q.t<q.start, 'Somente antes da largada e com horário válido.');
      exigir(texto(q.data,10) && /^\d{4}-\d{2}-\d{2}$/.test(q.data) && Math.abs(Date.parse(q.data)-q.start)<36*3600000 &&
             new Date(q.data).toISOString().slice(0,10)===q.data,'Data de corrida inválida.');
      exigir(texto(q.book,40) && /^[\p{L}\d][\p{L}\d ._-]*$/u.test(q.book) && q.book===q.book.toLowerCase(), 'Informe a casa, sem dados pessoais.');
      exigir(odd(q.oa) && odd(q.ob), 'Digite as duas odds decimais maiores que 1.');
      exigir(Number.isFinite(q.p) && q.p>=0 && q.p<=1 && /^matriz_[a-f0-9]{8,16}$/.test(q.modelo) && typeof q.close==='boolean','Modelo ou marcador inválido.');
      const evento=JSON.stringify([q.data,q.start,q.pista]);
      exigir(!eventos.has(q.e) || eventos.get(q.e)===evento,'Horário ou pista divergente. Revise a corrida.');
      eventos.set(q.e,evento);
      const base=pares.get(k);
      exigir(!base || (base.ia===q.ia && base.ib===q.ib),'Galgo substituído. Não combine as cotações.');
      if (ultimo && ultimo.t===q.t) {
        exigir(JSON.stringify(ultimo)===JSON.stringify(q),'Duas cotações incompatíveis no mesmo instante.');
        continue;
      }
      if (ultimo && ultimo.oa===q.oa && ultimo.ob===q.ob && ultimo.close===q.close) continue;
      exigir(!ultimo || !ultimo.close,'Fechamento já registrado para esta casa.');
      exigir(!q.close || (ultimo && q.t>ultimo.t && q.start-q.t<=300000),'O fechamento exige captura anterior da mesma casa e até 5 min para largar.');
      if (!base) pares.set(k,q);
      else exigir(base.t!==q.t,'Duas primeiras casas no mesmo instante.');
      ultimos.set(bk,q);
      j.quotes.push(q);
    }
    for (const r of resultados.sort((a,b)=>a.t-b.t)) {
      const k=id(r), q=pares.get(k), anterior=apurados.get(k);
      exigir(q && q.ia===r.ia && q.ib===r.ib && tempo(r.t) && r.t>=q.start && r.t<=agora,'Resultado fora da corrida ou do prazo.');
      exigir((r.y===null && ['empate','devolucao','retirada','anulada'].includes(r.reason)) ||
             ([0,1].includes(r.y) && ['manual','painel'].includes(r.reason)), 'Resultado inválido.');
      exigir(!anterior || anterior.y===r.y,'Resultados incompatíveis. Revise os arquivos.');
      if (!anterior) { apurados.set(k,r); j.results.push(r); }
    }
    return j;
  }

  function prever(c,x,oa,ob,book,close,modelo,t) {
    const ordem=x.a.trap<x.b.trap;
    const [a,b]=ordem?[x.a,x.b]:[x.b,x.a];
    exigir(c.id && a.dogId && b.dogId && Number.isFinite(x.pA) && Number.isFinite(x.pB),'Sem identificadores ou previsão.');
    return {e:String(c.id),pista:c.pista,data:c.data,start:c.inicio,a:a.trap,b:b.trap,ia:String(a.dogId),ib:String(b.dogId),
      p:ordem?x.pA:x.pB,modelo,book:book.trim().toLowerCase().replace(/ +/g,' '),t,oa:ordem?oa:ob,ob:ordem?ob:oa,close};
  }
  function resultado(q,y,reason,t) {
    return {e:q.e,a:q.a,b:q.b,ia:q.ia,ib:q.ib,t,y,reason};
  }
  function apurar(q,res,t) {
    if (!res || String(res.id)!==q.e || !Array.isArray(res.ordem) || !res.completo || t<q.start ||
        (res.inicio && (res.inicio>t || res.inicio<=q.t))) return null;
    const retirado=d=>d && ([q.a,q.b].includes(d.trap) || [q.ia,q.ib].includes(String(d.dogId)));
    if ((res.naoCorreram||[]).some(retirado)) return resultado(q,null,'retirada',t);
    const pos=(trap,dog)=>{
      const candidatos=res.ordem.filter(x=>x.trap===trap || String(x.dogId)===dog);
      const a=candidatos[0];
      return candidatos.length===1 && !a.naoCorreu && a.trap===trap && String(a.dogId)===dog &&
             Number.isInteger(a.pos) && a.pos>0 && a.pos<=8 ? a.pos : null;
    };
    const a=pos(q.a,q.ia), b=pos(q.b,q.ib);
    if (!a || !b) return null;
    return a===b?resultado(q,null,'empate',t):resultado(q,Number(a<b),'painel',t);
  }

  if (typeof window==='undefined') {
    module.exports={vazio,mesclar,prever,resultado,apurar};
    if (require.main===module) {
      const fs=require('node:fs');
      process.stdout.write(JSON.stringify(mesclar(process.argv.slice(2).map(f=>JSON.parse(fs.readFileSync(f,'utf8'))))));
    }
    return;
  }
  const G=window.G, h=G.h, el=G.c;
  const ler=()=>mesclar([JSON.parse(localStorage.getItem(chave)||JSON.stringify(vazio()))]);
  async function gravar(novo) {
    const persistir=()=>{
      const j=ler(), unido=mesclar([j,novo]);
      localStorage.setItem(chave,JSON.stringify(unido));
      return unido.quotes.length+unido.results.length-j.quotes.length-j.results.length;
    };
    return navigator.locks ? navigator.locks.request(chave,persistir) : persistir();
  }
  let casa='', aviso='';
  const erro=e=>e.name==='QuotaExceededError'?'Espaço esgotado. Exporte o histórico antes de liberar espaço.':e.message;
  function decimal(id) {
    const s=document.getElementById(id).value.trim();
    return /^\d+([.,]\d+)?$/.test(s)?Number(s.replace(',','.')):NaN;
  }
  G.capturaAvb=function(c,x,st,modelo,analise) {
    if (/demo/i.test(G.NOME_BANCO||'')) return null;
    const campo=h('input',{id:'avb-casa',placeholder:'Casa',maxlength:40,value:casa,oninput:e=>{casa=e.target.value;}});
    const msg=h('span',{role:'status',id:'avb-status',class:'pequeno'});
    const salvar=async close=>{
      try {
        exigir(!G.banco.resultado(c.id) && !/demo/i.test(G.NOME_BANCO||'') &&
               !/simulad/i.test(G.banco.dados.meta?.exemploRotulo||''),'Resultado existente ou demonstração.');
        exigir(!st.fora?.length,'Restaure as exclusões manuais antes de gravar.');
        const a=decimal('odd-a'),b=decimal('odd-b');
        exigir(Number(document.getElementById('sel-a').value)===x.a.trap && Number(document.getElementById('sel-b').value)===x.b.trap,'Confira os galgos selecionados.');
        const q=prever(c,x,a,b,campo.value,close,modelo,Date.now());
        q.p=analise.matriz[q.a][q.b];
        const n=await gravar({...vazio(),quotes:[q]});
        msg.textContent=n?'Salvo às '+new Date(q.t).toLocaleTimeString()+' · sem margem para A '+(100*b/(a+b)).toFixed(2)+'%':'Preço já registrado.';
      } catch(e) { msg.textContent=erro(e); }
    };
    return h('div',{class:'pilha pilha--p'},
      h('div',{class:'linha'},el.campo('Casa do AvB',campo),
        el.botao('Gravar as duas odds',()=>salvar(false),{id:'avb-gravar',pequeno:true}),
        el.botao('Fechamento ≤ 5 min',()=>salvar(true),{id:'avb-fechar',pequeno:true})),
      h('span',{class:'fraco pequeno'},'Confira as duas odds simultâneas da mesma casa antes da largada. ',
        h('a',{href:'#/arquivoavb'},'Abrir histórico')),msg);
  };
  async function incluir(novo) {
    try { const n=await gravar(novo); aviso=n===1?'1 registro adicionado.':n+' registros adicionados.'; }
    catch(e) { aviso=erro(e); }
    G.atualizar();
  }
  function exportar() {
    const blob=new Blob([JSON.stringify(ler())],{type:'application/json'});
    const url=URL.createObjectURL(blob);
    const a=h('a',{href:url,download:'avb-'+Date.now()+'.json'});
    a.click(); setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  function render() {
    const titulo='Histórico AvB';
    let j;
    try { j=ler(); } catch(e) { return {titulo,corpo:h('p',null,'Histórico indisponível. '+erro(e))}; }
    const res=new Map(j.results.map(r=>[id(r),r]));
    const grupos=new Map();
    for (const q of j.quotes) {
      if (!grupos.has(id(q))) grupos.set(id(q),[]);
      grupos.get(id(q)).push(q);
    }
    const importar=async e=>{
      try {
        const f=e.target.files[0];
        if (!f) return;
        exigir(f.size<=10000000,'Arquivo maior que 10 MB.');
        await incluir(mesclar([JSON.parse(await f.text())]));
      } catch(ex) { aviso=erro(ex); G.atualizar(); }
    };
    const conferir=()=>{
      const resultados=[];
      for (const [k,[q]] of grupos) {
        if (res.has(k)) continue;
        const r=apurar(q,G.banco.resultado(q.e),Date.now());
        if (r) resultados.push(r);
      }
      return incluir({...vazio(),results:resultados});
    };
    const linha=qs=>{
      const q=qs[0], r=res.get(id(q));
      let estado=r?(r.y===null?r.reason:'Venceu #'+(r.y?q.a:q.b)+' · '+r.reason):'Pendente';
      let manual=null;
      if (!r && q.start<=Date.now()) {
        const op=h('select',{'aria-label':'Resultado do duelo',class:'avb-escolha'},
          h('option',{value:''},'Escolher resultado'),h('option',{value:'1'},'Venceu #'+q.a),
          h('option',{value:'0'},'Venceu #'+q.b),['empate','devolucao','retirada','anulada'].map(v=>h('option',{value:v},v)));
        manual=h('div',{class:'linha'},op,el.botao('Confirmar resultado',()=>{
          const v=op.value;
          if (!v || !window.confirm(q.pista+' · #'+q.a+' × #'+q.b+' · '+op.selectedOptions[0].text+'?')) return;
          const bin=v==='0'||v==='1';
          return incluir({...vazio(),results:[resultado(q,bin?Number(v):null,bin?'manual':v,Date.now())]});
        },{pequeno:true}));
      }
      return h('div',{class:'painel pilha pilha--p'},
        h('div',{class:'linha'},h('a',{href:G.url('corrida',q.e)+'?a='+q.a+'&b='+q.b},
          q.pista+' · '+new Date(q.start).toLocaleString()+' · #'+q.a+' × #'+q.b),el.chip(estado,'contorno')),
        manual,h('details',null,h('summary',null,qs.length+(qs.length===1?' cotação · ':' cotações · primeira ')+q.book+' · '+q.oa+' × '+q.ob),
          qs.map(s=>h('p',{class:'pequeno'},new Date(s.t).toLocaleString()+' · '+s.book+' · '+s.oa+' × '+s.ob+
            ' · modelo #'+s.a+' '+(s.p*100).toFixed(1)+'%'+(s.close?' · fechamento':'')))));
    };
    return {titulo,corpo:h('div',{class:'pilha'},
      h('p',null,grupos.size+(grupos.size===1?' duelo · ':' duelos · ')+j.quotes.length+(j.quotes.length===1?' cotação · ':' cotações · ')+(grupos.size-res.size)+((grupos.size-res.size)===1?' pendente. ':' pendentes. ')+'Dados salvos só neste navegador.'),
      h('div',{class:'linha'},el.botao('Apurar com o painel',conferir,{id:'avb-apurar'}),
        el.botao('Exportar JSON',exportar,{id:'avb-exportar'}),
        el.campo('Importar e combinar',h('input',{id:'avb-importar',type:'file',accept:'.json',onchange:importar}))),
      h('p',{role:'status',id:'avb-retorno'},aviso),
      h('p',{class:'mudo pequeno'},'Use resultados completos com os dois galgos confirmados. Registre devoluções e anulações antes da apuração geral.'),
      [...grupos.values()].reverse().map(linha))};
  }
  if (/demo/i.test(G.NOME_BANCO||'')) {
    document.querySelector('[data-pagina=arquivoavb]')?.remove();
    return;
  }
  G.registrar('arquivoavb',{titulo:'Histórico AvB',render});
})();

/* Tela de uma corrida: ranking, confrontos A × B, tempo esperado, ritmo, forma de cada galgo e resultado. */
(function (G) {
  'use strict';
  var h = G.h, c = G.c, f = G.fmt;

  function linkSite(corrida, aba, rotulo, primario) { return G.ponte.linkCorrida(corrida, aba, rotulo, 'btn' + (primario ? ' btn--primario' : '')); }

  /** Corridas da mesma reunião (mesma pista e data; uma pausa de mais de 2 h separa duas reuniões no mesmo dia). */
  function reuniao(corrida) {
    var lista = G.banco.corridasDoDia(corrida.data).filter(function (x) { return String(x.pistaId) === String(corrida.pistaId); });
    var sessoes = [[]];
    lista.forEach(function (x, i) {
      var ant = i ? lista[i - 1] : null;
      if (ant && x.inicio && ant.inicio && x.inicio - ant.inicio > 2 * 3600000) sessoes.push([]);
      sessoes[sessoes.length - 1].push(x);
    });
    for (var i = 0; i < sessoes.length; i++) { if (sessoes[i].some(function (x) { return x.id === corrida.id; })) return sessoes[i]; }
    return [corrida];
  }
  function linkResultadoSite(corrida, rotulo, primario) {
    if (corrida && typeof corrida.urlFonte === 'string' && /^https?:\/\//i.test(corrida.urlFonte)) {
      return h('a', { class: 'btn' + (primario ? ' btn--primario' : ''), href: corrida.urlFonte, target: '_blank', rel: 'noopener', title: 'Abre esta corrida no RaceHub' }, rotulo);
    }
    var url = G.ponte.urlResultado ? G.ponte.urlResultado(corrida) : (G.ponte.ORIGEM_SITE + '/results');
    return h('a', { class: 'btn' + (primario ? ' btn--primario' : ''), href: url, target: 'galgos_site', title: 'Abre o resultado desta corrida na aba do site. Com a captura ligada, ele entra no painel na hora.' }, rotulo);
  }

  function vizinhas(corrida) {
    var lista = reuniao(corrida);
    var i = lista.map(function (x) { return x.id; }).indexOf(corrida.id);
    return { anterior: i > 0 ? lista[i - 1] : null, proxima: i >= 0 && i < lista.length - 1 ? lista[i + 1] : null, indice: i, total: lista.length };
  }

  var COND_CLIMA = {
    clear: 'céu limpo', sunny: 'ensolarado', partly_cloudy: 'parc. nublado', cloudy: 'nublado',
    overcast: 'encoberto', light_rain: 'chuva fraca', rain: 'chuva', heavy_rain: 'chuva forte',
    drizzle: 'garoa', light_drizzle: 'garoa fraca', showers: 'pancadas', fog: 'neblina', mist: 'névoa', snow: 'neve'
  };
  function chipClima(cl) {
    if (!cl || typeof cl !== 'object') return null;
    var cond = cl.condicao ? (COND_CLIMA[String(cl.condicao).toLowerCase()] || String(cl.condicao).replace(/_/g, ' ')) : null;
    var partes = [];
    if (typeof cl.tempC === 'number' && isFinite(cl.tempC)) partes.push(cl.tempC.toFixed(0) + '°C');
    if (cond) partes.push(cond);
    if (typeof cl.ventoKph === 'number' && isFinite(cl.ventoKph)) partes.push('vento ' + Math.round(cl.ventoKph) + ' km/h' + (cl.ventoDir ? ' ' + cl.ventoDir : ''));
    if (!partes.length) return null;
    var dica = [];
    if (typeof cl.umidadePct === 'number') dica.push('Umidade: ' + cl.umidadePct + '%');
    if (typeof cl.rajadaKph === 'number') dica.push('Rajadas: ' + Math.round(cl.rajadaKph) + ' km/h');
    if (typeof cl.precipMm === 'number' && cl.precipMm > 0) dica.push('Chuva na hora: ' + cl.precipMm + ' mm');
    if (typeof cl.chuva6hMm === 'number') dica.push('Chuva 6h antes: ' + cl.chuva6hMm + ' mm');
    if (typeof cl.chuva24hMm === 'number') dica.push('Chuva 24h antes: ' + cl.chuva24hMm + ' mm');
    var molhado = (typeof cl.precipMm === 'number' && cl.precipMm >= 0.5) || (typeof cl.chuva24hMm === 'number' && cl.chuva24hMm >= 5);
    return c.chip(partes.join(' · '), molhado ? 'alerta' : 'contorno', dica.join(' · ') || 'Condições meteorológicas previstas para o horário da corrida');
  }

  function fatos(corrida, analise) {
    var dist = null;
    try { dist = G.motor.distancia(corrida.distancia, corrida.pais); } catch (e) { dist = null; }
    var fontes = corrida.fontes || {};
    var ondeHora = corrida.pais === 'AUS' ? ' na Austrália' : corrida.pais === 'IRE' ? ' na Irlanda' : ' no Reino Unido';
    var moeda = corrida.pais === 'AUS' ? 'A$' : corrida.pais === 'IRE' ? '€' : '£';
    var rotPick = corrida.pais === 'AUS' ? 'Seleção RaceHub' : 'Post Pick';
    var pfPista = G.banco && G.banco.perfilPista ? G.banco.perfilPista(corrida.pistaId, corrida.inicio) : null;
    return h('div', { class: 'linha' },
      c.largada(corrida.inicio),
      h('span', { class: 'num forte' }, f.hora(corrida.inicio)), h('span', { class: 'fraco' }, '(' + (corrida.hora || '–') + ondeHora + ')'),
      c.grade(corrida.grade, corrida.pais),
      corrida.distancia ? h('span', null, corrida.distancia + ' m', dist && dist.rotulo ? h('span', { class: 'fraco' }, ' · ' + dist.rotulo) : null) : null,
      corrida.tipo === 'H' ? c.chip('barreiras', 'info') : null,
      corrida.handicap ? c.chip('handicap', 'info', 'Largadas escalonadas: os tempos não são diretamente comparáveis') : null,
      pfPista && pfPista.rotulo ? c.chip(pfPista.rotulo, pfPista.tipo, pfPista.dica) : null,
      pfPista && pfPista.trapDestaque ? c.chip(pfPista.trapDestaque.rotulo, 'contorno', 'Caixa com taxa histórica de vitória acima do esperado nesta pista') : null,
      chipClima(corrida.clima),
      corrida.premio ? h('span', { class: 'mudo' }, 'prêmio ' + moeda + corrida.premio) : null,
      corrida.mercadoBf && corrida.mercadoBf.volume > 0 ? c.chip('Betfair £' + Number(corrida.mercadoBf.volume).toLocaleString('pt-BR'), 'contorno', 'Volume correspondido no mercado de vencedor da Betfair Exchange') : null,
      corrida.postPick && corrida.postPick.length ? h('span', { class: 'linha', style: { gap: '4px' } }, h('span', { class: 'mudo' }, rotPick), c.ordemTraps(corrida.postPick, 'Seleção dos analistas para os primeiros lugares', corrida.pais)) : null,
      h('span', { class: 'chips', style: { 'margin-left': 'auto' } },
        c.chip('Card', fontes.card ? 'bom' : 'contorno', fontes.card ? 'Aba Card capturada' : 'Aba Card ainda não capturada'),
        c.chip('Form', fontes.form ? 'bom' : 'contorno', fontes.form ? 'Aba Form capturada' : 'Aba Form ainda não capturada: é ela que permite analisar'),
        c.chip('Stats', fontes.stats ? 'bom' : 'contorno', fontes.stats ? 'Aba Stats capturada' : 'Aba Stats ainda não capturada (opcional)')));
  }

  // ---------- ranking ----------
  function tabelaRanking(corrida, analise, st) {
    var porRank = analise.caes.slice().sort(function (a, b) { return (a.fora ? 99 : a.rank || 98) - (b.fora ? 99 : b.rank || 98) || a.trap - b.trap; });
    var maxP = Math.max.apply(null, analise.caes.map(function (x) { return x.fora ? 0 : x.pVencer || 0; }).concat([0.01]));
    var bfRunners = corrida.mercadoBf && corrida.mercadoBf.runners ? corrida.mercadoBf.runners : null;
    var temBf = !!(bfRunners && Object.keys(bfRunners).length > 0);
    var colunas = [
      { chave: 'rank', rotulo: '#', classe: 'num', celula: function (d) { return d.fora ? '–' : d.rank + 'º'; } },
      { chave: 'cao', rotulo: 'Galgo', celula: function (d) {
        var marcaHpTxt = null;
        if (corrida.handicap && typeof d.handicapM === 'number' && isFinite(d.handicapM) && d.handicapM >= 0) {
          marcaHpTxt = (d.handicapM === 0 ? 'Scr' : ('R' + d.handicapM + 'm')) + (d.distEfetiva ? ' · ' + d.distEfetiva + ' m' : '');
        }
        return h('div', { class: 'pilha', style: { gap: '1px' } }, c.cao(d.trap, d.nome || 'Trap vago', d.dogId, { tam: 'g' }),
          h('span', { class: 'fraco pequeno', style: { 'padding-left': '37px' } }, [marcaHpTxt, d.sexo === 'B' ? 'fêmea' : d.sexo === 'D' ? 'macho' : null, d.peso ? f.peso(d.peso) : null].filter(Boolean).join(' · ') || (d.motivoFora || '')));
      } },
      { chave: 'idade', rotulo: 'Idade', dica: 'Idade no dia da corrida. Filhote: menos de 2 anos; jovem: 2 a 2 anos e meio; auge: 2 anos e meio a 4; veterano: 4 anos ou mais.', celula: function (d) {
        if (!d.idadeMeses) return h('span', { class: 'fraco' }, '–');
        var ROT = { filhote: 'filhote', jovem: 'jovem', auge: 'auge', veterano: 'veterano' };
        return h('div', { class: 'pilha', style: { gap: '0' } }, h('span', { class: 'num forte' }, f.idade(d.idadeMeses)), h('span', { class: 'fraco pequeno' }, ROT[d.faixaEtaria] || ''));
      } },
      { chave: 'mu', rotulo: 'Tempo esperado', classe: 'num', dica: 'Tempo que o modelo espera deste galgo nesta pista e distância. Menor é melhor. O ± é a incerteza.', celula: function (d) {
        if (d.fora || d.mu === null || d.mu === undefined) return '–';
        return h('span', null, h('span', { class: 'forte' }, f.tempo(d.mu)), h('span', { class: 'fraco' }, ' ±' + f.tempo(d.sigma)));
      } },
      { chave: 'pv', rotulo: 'Vencer', dica: 'Chance de vencer a corrida segundo o modelo', celula: function (d) { return d.fora ? '–' : c.medidor((d.pVencer || 0) / Math.max(maxP, 0.4), f.pct(d.pVencer)); } },
      { chave: 'odd', rotulo: 'Odd justa', classe: 'num', dica: 'Odd que corresponde à chance de vencer (1 ÷ chance). Uma odd oferecida acima disso tem valor segundo o modelo.', celula: function (d) { return d.fora ? '–' : h('span', { class: 'forte' }, f.odd(d.oddJusta)); } }
    ];
    if (temBf) {
      var bfRawTs = corrida.mercadoBf && corrida.mercadoBf.atualizadoEm;
      var bfTsMs = typeof bfRawTs === 'string' ? Date.parse(bfRawTs) : (typeof bfRawTs === 'number' ? (bfRawTs < 1e11 ? bfRawTs * 1000 : bfRawTs) : null);
      var bfPreLargada = !!(bfTsMs && corrida.inicio && isFinite(bfTsMs) && bfTsMs < corrida.inicio);
      colunas.push({
        chave: 'bf', rotulo: 'Betfair', classe: 'num',
        dica: 'Cotação na Betfair Exchange (Back / Lay). Em âmbar quando há divergência vs. Betfair pré-largada (descontando 5% de comissão e exigindo ≥ 2 corridas comparáveis — alerta de divergência, não selo de valor).',
        celula: function (d) {
          if (d.fora) return '–';
          var rbf = bfRunners[d.trap];
          if (!rbf || (!rbf.back && !rbf.lay)) return h('span', { class: 'fraco' }, '–');
          var oddLiq = rbf.back ? (1 + (rbf.back - 1) * 0.95) : null;
          var temDiv = !!(bfPreLargada && (d.nComp || 0) >= 2 && oddLiq && d.oddJusta && oddLiq > d.oddJusta * 1.05);
          var notaTs = (!bfPreLargada && bfTsMs && corrida.inicio) ? ' · captura pós-largada' : '';
          var dicaCel = 'Betfair Exchange' + notaTs + (temDiv ? (' · divergência vs. Betfair (líq. 5% com. ' + oddLiq.toFixed(2) + ' vs. justa ' + d.oddJusta.toFixed(2) + ')') : '');
          return h('span', { title: dicaCel },
            h('span', { class: temDiv ? 'forte' : null, style: temDiv ? { color: 'var(--alerta)' } : null }, rbf.back ? rbf.back.toFixed(2) : '–'),
            rbf.lay ? h('span', { class: 'fraco pequeno' }, ' / ' + rbf.lay.toFixed(2)) : null);
        }
      });
    }
    colunas.push(
      { chave: 't3', rotulo: 'Top 3', classe: 'num', dica: 'Chance de terminar entre os três primeiros (e a odd justa correspondente)', celula: function (d) { return d.fora ? '–' : h('span', null, h('span', { class: 'forte' }, f.pct(d.pTop3)), h('span', { class: 'fraco' }, ' · ' + f.odd(d.oddTop3))); } },
      { chave: 'reta', rotulo: 'Reta', dica: 'Índice de desgaste final na reta: positivo = cede posições (Fumante); negativo = avança nos metros finais', valor: function (d) { return d.fora ? null : d.desgasteMed; }, celula: function (d) { return d.fora ? '–' : c.desgaste(d); } },
      { chave: 'forma', rotulo: 'Últimos tempos', dica: 'Tempos calculados recentes nesta pista e distância (subindo = melhorando)', celula: function (d) {
        var runs = d.dogId ? G.banco.runsDe(d.dogId).filter(function (r) { return r.calc && r.inicio < corrida.inicio && String(r.pistaId) === String(corrida.pistaId) && Math.abs((r.dist || 0) - corrida.distancia) <= 5; }).slice(0, 6).reverse() : [];
        return g_centelha(runs);
      } },
      { chave: 'tags', rotulo: 'Leitura', classe: 'quebra', celula: function (d) {
        if (d.fora) return h('span', { class: 'mudo' }, d.motivoFora || 'fora');
        return c.chips((d.etiquetas || []).slice(0, 5).map(function (e) { return c.chip(e.texto, e.tipo, e.dica); }));
      } },
      { chave: 'acao', rotulo: '', celula: function (d) {
        if (!d.dogId || d.motivoFora === 'vago') return null;
        var retirado = st.fora.indexOf(d.trap) >= 0;
        return c.botao(retirado ? 'recolocar' : 'descartar', function () {
          st.fora = retirado ? st.fora.filter(function (t) { return t !== d.trap; }) : st.fora.concat([d.trap]);
          G.atualizar();
        }, { tipo: 'fantasma', pequeno: true, id: 'retirar-' + d.trap, titulo: retirado ? 'Voltar a incluir este galgo na análise' : 'Descartar este galgo e recalcular chances, Top 3 e AvBs' });
      } }
    );
    var tabela = c.tabela({
      id: 'tab-ranking',
      classeLinha: function (d) { return d.fora ? 'apagada' : ''; },
      colunas: colunas,
      linhas: porRank
    });
    if (!st.fora || !st.fora.length) return tabela;
    return h('div', { class: 'pilha pilha--p' },
      c.aviso('info',
        h('div', { class: 'linha linha--entre' },
          h('span', null, h('strong', null, st.fora.length === 1 ? '1 galgo descartado manualmente' : st.fora.length + ' galgos descartados manualmente'), ' (trap ' + st.fora.slice().sort(function (x, y) { return x - y; }).join(', ') + ') — chances, Top 3 e confrontos AvB recalculados.'),
          c.botao('Restaurar todos', function () { st.fora = []; G.atualizar(); }, { pequeno: true, id: 'restaurar-todos' }))),
      tabela);
  }
  function g_centelha(runs) {
    if (runs.length < 2) return h('span', { class: 'fraco' }, runs.length ? f.tempo(runs[0].calc) : '–');
    return h('span', { class: 'linha', style: { gap: '6px', 'flex-wrap': 'nowrap' } }, G.g.centelha(runs.map(function (r) { return r.calc; }), { inverter: true, titulo: runs.map(function (r) { return f.tempo(r.calc); }).join(' → ') }), h('span', { class: 'num fraco pequeno' }, f.tempo(runs[runs.length - 1].calc)));
  }

  // ---------- matriz e confronto ----------
  function sincronizarAbaAtiva(st) {
    if (!Array.isArray(st.abasAvb)) st.abasAvb = [];
    if (st.abasAvb.length && st.abaAvbIdx >= 0 && st.abaAvbIdx < st.abasAvb.length) {
      st.abasAvb[st.abaAvbIdx].a = st.a;
      st.abasAvb[st.abaAvbIdx].b = st.b;
      st.abasAvb[st.abaAvbIdx].oddA = st.oddA || '';
      st.abasAvb[st.abaAvbIdx].oddB = st.oddB || '';
    }
  }

  function selecionarParAvb(st, a, b, emNovaAba) {
    if (!Array.isArray(st.abasAvb)) st.abasAvb = [];
    sincronizarAbaAtiva(st);
    for (var i = 0; i < st.abasAvb.length; i++) {
      if (st.abasAvb[i].a === a && st.abasAvb[i].b === b) {
        st.abaAvbIdx = i;
        st.a = a; st.b = b;
        st.oddA = st.abasAvb[i].oddA || '';
        st.oddB = st.abasAvb[i].oddB || '';
        return;
      }
    }
    if (emNovaAba && st.abasAvb.length < 6) {
      st.abasAvb.push({ a: a, b: b, oddA: '', oddB: '' });
      st.abaAvbIdx = st.abasAvb.length - 1;
      st.a = a; st.b = b; st.oddA = ''; st.oddB = '';
      return;
    }
    st.a = a; st.b = b; st.oddA = ''; st.oddB = '';
    if (!st.abasAvb.length) {
      st.abasAvb.push({ a: a, b: b, oddA: '', oddB: '' });
      st.abaAvbIdx = 0;
    } else {
      sincronizarAbaAtiva(st);
    }
  }

  function matriz(analise, st) {
    var ativos = analise.caes.filter(function (d) { return !d.fora; });
    var tab = h('table', { class: 'matriz', id: 'matriz-avb' },
      h('thead', null, h('tr', null, h('th', { class: 'lin' }, 'vence →'), ativos.map(function (d) { return h('th', { scope: 'col' }, c.trap(d.trap, { tam: 'p' })); }))),
      h('tbody', null, ativos.map(function (a) {
        return h('tr', null, h('th', { scope: 'row', class: 'lin' }, c.cao(a.trap, a.nome, null, { semLink: true })),
          ativos.map(function (b) {
            if (a.trap === b.trap) return h('td', null, h('span', { class: 'cel cel--diag' }, '·'));
            var p = analise.matriz[a.trap] ? analise.matriz[a.trap][b.trap] : null;
            var sel = st.a === a.trap && st.b === b.trap;
            var botao = h('button', { type: 'button', class: 'cel ' + c.classeCel(p), id: 'cel-' + a.trap + '-' + b.trap, 'aria-pressed': String(sel),
              'aria-label': a.nome + ' vence ' + b.nome + ': ' + f.pct(p) + ', odd justa ' + f.odd(1 / p),
              onclick: function () { selecionarParAvb(st, a.trap, b.trap, false); G.atualizar(); } }, f.pct(p), h('small', null, f.odd(p ? 1 / p : null)));
            return h('td', null, botao);
          }));
      })));
    return h('div', { class: 'pilha pilha--p' }, h('div', { class: 'rolagem-x' }, tab),
      h('div', { class: 'linha linha--entre' }, c.escalaDiv(), h('span', { class: 'fraco pequeno' }, 'Cada célula: chance de o galgo da linha chegar à frente do galgo da coluna, e a odd justa. Clique para ver o porquê.')));
  }

  /** Odd mínima que o usuário aceita num confronto (preferência guardada no navegador; padrão 1.60). */
  function oddMinima() {
    var v = Number(String(G.lerPref ? G.lerPref('galgos:oddMinima', '1.60') : '1.60').replace(',', '.'));
    return isFinite(v) && v > 1 ? v : 1.6;
  }

  function melhores(analise, st) {
    var lista = (analise.melhoresConfrontos || []).slice(0, 6);
    if (!lista.length) return null;
    var porTrap = {};
    analise.caes.forEach(function (d) { porTrap[d.trap] = d; });
    var minima = oddMinima();
    return h('div', { class: 'pilha pilha--p' },
      h('div', { class: 'linha linha--entre' }, h('div', { class: 'rotulo' }, 'Confrontos mais claros'),
        h('label', { class: 'linha pequeno mudo', style: { gap: '6px' }, title: 'Confrontos em que a odd justa do favorito fica abaixo deste valor são marcados: se a casa pagar isso ou mais, o modelo vê valor.' }, 'Minha odd mínima',
          h('input', { type: 'text', inputmode: 'decimal', id: 'odd-minima', value: minima.toFixed(2), style: { width: '64px', 'min-height': '26px', padding: '2px 6px' }, onchange: function (e) { if (G.gravarPref) G.gravarPref('galgos:oddMinima', String(e.target.value).replace(',', '.')); G.atualizar(); } }))),
      lista.map(function (m) {
        var a = porTrap[m.a], b = porTrap[m.b];
        if (!a || !b || a.fora || b.fora || !(m.p > 0)) return null;
        var justa = 1 / m.p;
        return h('button', { type: 'button', class: 'btn', id: 'melhor-' + m.a + '-' + m.b, style: { 'justify-content': 'flex-start', 'flex-wrap': 'wrap', 'max-width': '100%', gap: '6px 8px', 'white-space': 'normal', 'text-align': 'left', 'font-weight': '500' }, onclick: function () { selecionarParAvb(st, m.a, m.b, false); G.atualizar(); } },
          c.trap(a.trap, { tam: 'p' }), h('span', { class: 'forte' }, a.nome), h('span', { class: 'fraco' }, 'vence'), c.trap(b.trap, { tam: 'p' }), h('span', null, b.nome),
          h('span', { class: 'num forte', style: { 'margin-left': 'auto' } }, f.pct(m.p)), h('span', { class: 'num fraco' }, 'justa ' + f.odd(justa)),
          justa <= minima ? c.chip('valor a ' + minima.toFixed(2) + ' ou mais', 'bom', 'A odd justa (' + f.odd(justa) + ') está abaixo da sua odd mínima: se a casa pagar ' + minima.toFixed(2) + ' ou mais neste galgo, o modelo vê valor.') : null);
      }));
  }

  function valorOdd(p, texto) {
    var o = Number(String(texto || '').replace(',', '.'));
    if (!texto || !isFinite(o) || o <= 1) return null;
    return { odd: o, ev: p * o - 1 };
  }

  function cartoesLadoALado(corrida, x) {
    function cardLado(d, sufixo) {
      var runs = d.dogId ? G.banco.runsDe(d.dogId).filter(function (r) { return !corrida.inicio || (r.inicio || 0) < corrida.inicio; }).slice(0, 5) : [];
      var rr = G.motor && G.motor.resumoRuns ? G.motor.resumoRuns(runs) : null;
      return h('div', { class: 'painel pilha pilha--p', style: { background: 'var(--sup-2)' } },
        h('div', { class: 'linha linha--entre' },
          c.cao(d.trap, d.nome, d.dogId, { pais: corrida.pais }),
          d.rank ? c.chip(d.rank + 'º no modelo · ' + f.pct(d.pVencer), d.rank <= 3 ? 'bom' : 'contorno') : null),
        c.def([
          ['Tempo esperado', d.mu ? f.tempo(d.mu) + '\u00a0s (±' + f.tempo(d.sigma) + ')' : '–'],
          ['Melhor / Secc.', (d.melhor ? f.tempo(d.melhor) + '\u00a0s' : '–') + ' · secc. ' + (d.splitMed ? f.tempo(d.splitMed) + '\u00a0s' : '–')],
          ['Chegada / Rec', (rr && rr.posMed !== null ? rr.posMed.toFixed(1) + 'º' : '–') + ' · rec ' + (d.recMed !== null && d.recMed !== undefined ? f.delta(d.recMed, 1) : '–')],
          ['Reta / Desgaste', c.desgaste(d)]
        ]),
        c.tabelaForma({ id: 'tab-avb-lado-' + sufixo, runs: runs, limite: 5, pistaId: corrida.pistaId, dist: corrida.distancia, pais: corrida.pais, compacta: true }));
    }
    return h('div', { class: 'grade-2', id: 'bloco-avb-lado-a-lado' }, cardLado(x.a, 'a'), cardLado(x.b, 'b'));
  }

  function blocoProtocoloTemposUk(corrida, compUk, st) {
    if (!compUk || !compUk.ok) return null;
    var conc = compUk.conclusao;
    var corVeredito = conc.preferido === 'A' ? 'bom' : conc.preferido === 'B' ? 'info' : 'contorno';
    var corConf = conc.confianca === 'alta' ? 'bom' : conc.confianca === 'moderada' ? 'info' : 'alerta';
    var rotConf = conc.confianca === 'alta' ? 'Confiança alta' : conc.confianca === 'moderada' ? 'Confiança moderada' : 'Confiança baixa';

    return h('div', { class: 'painel pilha pilha--p', id: 'prot-tempos-ab', style: { background: 'var(--sup-2)' } },
      h('div', { class: 'linha linha--entre' },
        h('div', { class: 'linha', style: { gap: '8px' } },
          h('div', { class: 'rotulo' }, 'Protocolo Técnico de Tempos — Galgo A × Galgo B (UK)'),
          c.chip(conc.veredito, corVeredito),
          c.chip(rotConf, corConf, conc.motivoConfianca)),
        c.botao('Copiar parecer A × B', function () { copiarTexto(compUk.textoFormatado); },
          { tipo: 'fantasma', pequeno: true, id: 'copiar-parecer-ab', titulo: 'Copia o parecer completo do Protocolo de Comparação Técnica de Tempos (Galgo A × Galgo B)' })),
      compUk.temposColocacoes.inversoes.length ? h('div', { class: 'aviso', style: { 'margin-top': '2px' } },
        h('span', { class: 'aviso__icone', 'aria-hidden': 'true' }, '★'),
        h('div', { class: 'cresce pilha pilha--p pequeno' },
          compUk.temposColocacoes.inversoes.map(function (inv) {
            return h('div', null, h('strong', null, 'Regra Principal (Tempo × Colocação): '), inv.texto);
          }))) : null,
      c.def([
        ['Melhores tempos', compUk.respostas.melhoresTempos.resumo],
        ['Tempo × colocação', compUk.respostas.relacaoTempoColocacao.resumo],
        ['Maior consistência', compUk.respostas.maiorConsistencia.resumo],
        ['Potencial competitivo', compUk.respostas.maiorPotencial.resumo],
        ['Conclusão direta', h('span', null, h('strong', null, conc.veredito + ' (' + rotConf.toLowerCase() + ') — '), conc.motivoConfianca)]
      ]),
      conc.notaDivergenciaSim ? h('p', { class: 'pequeno mudo' }, conc.notaDivergenciaSim) : null,
      h('details', { class: 'mais', id: 'det-prot-tempos-ab', open: !!st.verProtTemposAb, ontoggle: function (e) { st.verProtTemposAb = e.target.open; } },
        h('summary', null, 'Ver detalhamento completo (Tempos × Colocações · Comparabilidade · Histórico · Desempenho Real)'),
        h('div', { class: 'pilha pilha--p', style: { 'margin-top': '10px' } },
          h('div', { class: 'grade-2' },
            h('div', { class: 'painel pilha pilha--p' },
              h('div', { class: 'rotulo' }, 'Galgo A · #' + compUk.a.trap + ' ' + compUk.a.nome),
              c.def([
                ['Habitual / Melhor', (compUk.a.tempoHabitual ? f.tempo(compUk.a.tempoHabitual) + '\u00a0s' : '–') + ' · melhor ' + (compUk.a.melhor ? f.tempo(compUk.a.melhor) + '\u00a0s' + (compUk.a.picoIsolado ? ' (pico isolado)' : '') : '–')],
                ['Melhor em pódio', compUk.a.melhorPodioFmt],
                ['Melhor em 3º–6º', compUk.a.melhorAtrasFmt],
                ['Freq. competitiva', compUk.a.freqCompetitiva.de ? compUk.a.freqCompetitiva.n + ' de ' + compUk.a.freqCompetitiva.de + ' corridas' : 'sem base direta']
              ])),
            h('div', { class: 'painel pilha pilha--p' },
              h('div', { class: 'rotulo' }, 'Galgo B · #' + compUk.b.trap + ' ' + compUk.b.nome),
              c.def([
                ['Habitual / Melhor', (compUk.b.tempoHabitual ? f.tempo(compUk.b.tempoHabitual) + '\u00a0s' : '–') + ' · melhor ' + (compUk.b.melhor ? f.tempo(compUk.b.melhor) + '\u00a0s' + (compUk.b.picoIsolado ? ' (pico isolado)' : '') : '–')],
                ['Melhor em pódio', compUk.b.melhorPodioFmt],
                ['Melhor em 3º–6º', compUk.b.melhorAtrasFmt],
                ['Freq. competitiva', compUk.b.freqCompetitiva.de ? compUk.b.freqCompetitiva.n + ' de ' + compUk.b.freqCompetitiva.de + ' corridas' : 'sem base direta']
              ]))),
          h('div', { class: 'rotulo' }, 'Comparabilidade obrigatória'),
          h('ul', { class: 'motivos pequeno' }, compUk.comparabilidade.itens.map(function (it) { return h('li', null, it); })),
          compUk.historico.notas.length ? h('div', { class: 'rotulo' }, 'Sequência histórica e regularidade') : null,
          compUk.historico.notas.length ? h('ul', { class: 'motivos pequeno' }, compUk.historico.notas.map(function (n) { return h('li', null, n); })) : null,
          compUk.desempenhoReal.notas.length ? h('div', { class: 'rotulo' }, 'Desempenho real (split, curvas, remarks e reta)') : null,
          compUk.desempenhoReal.notas.length ? h('ul', { class: 'motivos pequeno' }, compUk.desempenhoReal.notas.map(function (n) { return h('li', null, n); })) : null)));
  }

  function confronto(corrida, analise, st) {
    var ativos = analise.caes.filter(function (d) { return !d.fora; });
    if (ativos.length < 2) return null;
    var trapsOk = ativos.map(function (d) { return d.trap; });
    if (!Array.isArray(st.abasAvb)) st.abasAvb = [];
    // filtra abas inválidas caso um galgo tenha sido descartado
    st.abasAvb = st.abasAvb.filter(function (ab) { return ab && trapsOk.indexOf(ab.a) >= 0 && trapsOk.indexOf(ab.b) >= 0 && ab.a !== ab.b; });
    if (trapsOk.indexOf(st.a) < 0 || trapsOk.indexOf(st.b) < 0 || st.a === st.b) {
      var m0 = (analise.melhoresConfrontos || []).filter(function (m) { return trapsOk.indexOf(m.a) >= 0 && trapsOk.indexOf(m.b) >= 0 && m.a !== m.b; })[0];
      st.a = m0 ? m0.a : trapsOk[0];
      st.b = m0 ? m0.b : trapsOk[1];
    }
    if (!st.abasAvb.length) {
      st.abasAvb.push({ a: st.a, b: st.b, oddA: st.oddA || '', oddB: st.oddB || '' });
      st.abaAvbIdx = 0;
    } else if (st.abaAvbIdx < 0 || st.abaAvbIdx >= st.abasAvb.length) {
      st.abaAvbIdx = 0;
      st.a = st.abasAvb[0].a; st.b = st.abasAvb[0].b;
      st.oddA = st.abasAvb[0].oddA || ''; st.oddB = st.abasAvb[0].oddB || '';
    }
    if (!analise.matriz[st.a] || typeof analise.matriz[st.a][st.b] !== 'number') return null;
    var x = G.motor.explicar(analise, st.a, st.b);
    var opcoes = ativos.map(function (d) { return { valor: d.trap, rotulo: d.trap + ' · ' + d.nome }; });
    var oa = valorOdd(x.pA, st.oddA), ob = valorOdd(x.pB, st.oddB);
    function blocoValor(v) {
      if (!v) return h('span', { class: 'fraco pequeno' }, 'digite a odd oferecida');
      var bom = v.ev > 0.02;
      return c.chip((v.ev >= 0 ? '+' : '−') + Math.abs(v.ev * 100).toFixed(0) + '% de valor esperado', bom ? 'bom' : v.ev < -0.02 ? 'critico' : 'alerta', 'Chance do modelo × odd oferecida − 1. Positivo: a odd paga mais do que o modelo acha justo.');
    }
    var margem = oa && ob ? (1 / oa.odd + 1 / ob.odd - 1) : null;

    var barraAbas = h('div', { class: 'abas-duelos' },
      st.abasAvb.map(function (ab, idx) {
        var pPar = analise.matriz[ab.a] ? analise.matriz[ab.a][ab.b] : null;
        var ativa = idx === st.abaAvbIdx;
        return h('span', { class: 'aba-duelo' + (ativa ? ' aba-duelo--ativa' : '') },
          h('button', { type: 'button', class: 'aba-duelo__ir', id: 'avb-aba-' + idx, onclick: function () {
            sincronizarAbaAtiva(st);
            st.abaAvbIdx = idx;
            st.a = ab.a; st.b = ab.b; st.oddA = ab.oddA || ''; st.oddB = ab.oddB || '';
            G.atualizar();
          } }, c.trap(ab.a, { tam: 'p', pais: corrida.pais }), '×', c.trap(ab.b, { tam: 'p', pais: corrida.pais }), pPar !== null ? h('span', { class: 'num' }, f.pct(pPar)) : null),
          st.abasAvb.length > 1 ? h('button', { type: 'button', class: 'aba-duelo__fechar', id: 'avb-fechar-' + idx, title: 'Fechar esta aba de duelo', onclick: function () {
            st.abasAvb.splice(idx, 1);
            if (st.abaAvbIdx >= st.abasAvb.length) st.abaAvbIdx = st.abasAvb.length - 1;
            var cur = st.abasAvb[st.abaAvbIdx];
            st.a = cur.a; st.b = cur.b; st.oddA = cur.oddA || ''; st.oddB = cur.oddB || '';
            G.atualizar();
          } }, '×') : null);
      }),
      st.abasAvb.length < 6 ? c.botao('+ Novo duelo', function () {
        sincronizarAbaAtiva(st);
        var cand = (analise.melhoresConfrontos || []).filter(function (m) {
          return trapsOk.indexOf(m.a) >= 0 && trapsOk.indexOf(m.b) >= 0 && m.a !== m.b &&
            !st.abasAvb.some(function (ab) { return (ab.a === m.a && ab.b === m.b) || (ab.a === m.b && ab.b === m.a); });
        })[0];
        var na = cand ? cand.a : trapsOk[0];
        var nb = cand ? cand.b : trapsOk[1];
        selecionarParAvb(st, na, nb, true);
        G.atualizar();
      }, { tipo: 'fantasma', pequeno: true, id: 'avb-nova-aba', titulo: 'Abrir outra aba de comparação A × B sem perder o duelo atual' }) : null,
      h('span', { style: { 'margin-left': 'auto' } },
        c.alternador('avb-lado-a-lado', 'Fichas lado a lado', !!st.ladoALado, function (v) { st.ladoALado = v; G.atualizar(); }, 'Exibe as últimas corridas e médias de A e B lado a lado')));

    var compUk = (G.banco && G.banco.compararTemposUk) ? G.banco.compararTemposUk(corrida.id, st.a, st.b, { fora: st.fora }) : null;

    var blocoH2H = null;
    if (Array.isArray(corrida.h2h) && corrida.h2h.length) {
      var parH2H = null;
      var invH2H = false;
      for (var hi = 0; hi < corrida.h2h.length; hi++) {
        var itemH = corrida.h2h[hi];
        if (itemH && itemH.a === x.a.trap && itemH.b === x.b.trap) { parH2H = itemH; invH2H = false; break; }
        if (itemH && itemH.a === x.b.trap && itemH.b === x.a.trap) { parH2H = itemH; invH2H = true; break; }
      }
      if (parH2H && Array.isArray(parH2H.jogos) && parH2H.jogos.length) {
        var vA = invH2H ? parH2H.vB : parH2H.vA;
        var vB = invH2H ? parH2H.vA : parH2H.vB;
        var empH = parH2H.empates || 0;
        blocoH2H = h('div', { class: 'painel pilha pilha--p', id: 'bloco-h2h', style: { background: 'var(--sup-2)' } },
          h('div', { class: 'linha linha--entre' },
            h('div', { class: 'rotulo' }, 'Confronto direto real (Head-to-Head)'),
            c.chip(x.a.nome + ' ' + vA + ' × ' + vB + ' ' + x.b.nome + (empH ? ' · ' + empH + ' emp.' : ''), vA > vB ? 'bom' : vB > vA ? 'info' : 'contorno')),
          h('ul', { class: 'motivos pequeno' }, parH2H.jogos.map(function (jg) {
            var pA = invH2H ? jg.posB : jg.posA;
            var pB = invH2H ? jg.posA : jg.posB;
            var tA = invH2H ? jg.calcB : jg.calcA;
            var tB = invH2H ? jg.calcA : jg.calcB;
            return h('li', null,
              h('strong', null, f.data(jg.data) + (jg.pista ? ' · ' + jg.pista : '') + (jg.dist ? ' ' + jg.dist + 'm' : '') + (jg.grade ? ' (' + jg.grade + ')' : '') + ': '),
              x.a.nome + ' ' + (pA ? pA + 'º' : '–') + (tA ? ' (' + f.tempo(tA) + 's)' : '') + ' × ' +
              x.b.nome + ' ' + (pB ? pB + 'º' : '–') + (tB ? ' (' + f.tempo(tB) + 's)' : ''));
          })));
      }
    }

    return h('div', { class: 'painel pilha', id: 'confronto' },
      barraAbas,
      h('div', { class: 'linha' },
        c.campo('Galgo A', c.selecao('sel-a', opcoes, st.a, function (v) { st.oddA = st.oddB = ''; st.a = Number(v); if (st.a === st.b) st.b = trapsOk.filter(function (t) { return t !== st.a; })[0]; sincronizarAbaAtiva(st); G.atualizar(); })),
        h('span', { class: 'fraco forte', style: { 'align-self': 'flex-end', 'padding-bottom': '6px' } }, '×'),
        c.campo('Galgo B', c.selecao('sel-b', opcoes, st.b, function (v) { st.oddA = st.oddB = ''; st.b = Number(v); if (st.a === st.b) st.a = trapsOk.filter(function (t) { return t !== st.b; })[0]; sincronizarAbaAtiva(st); G.atualizar(); })),
        c.botao('inverter', function () { var t = st.a; st.a = st.b; st.b = t; var o = st.oddA; st.oddA = st.oddB; st.oddB = o; sincronizarAbaAtiva(st); G.atualizar(); }, { tipo: 'fantasma', pequeno: true, id: 'inverter' })),
      h('div', { class: 'vs' },
        h('div', { class: 'vs__lado' }, c.cao(x.a.trap, x.a.nome, x.a.dogId, { tam: 'g' }), h('div', { class: 'vs__prob marcador-a' }, f.pct(x.pA)), h('div', { class: 'mudo num' }, 'odd justa ' + f.odd(x.oddJustaA))),
        h('div', { class: 'vs__meio' }, x.veredito === 'equilibrado' ? 'equilibrado' : '×'),
        h('div', { class: 'vs__lado vs__lado--b' }, c.cao(x.b.trap, x.b.nome, x.b.dogId, { tam: 'g' }), h('div', { class: 'vs__prob marcador-b' }, f.pct(x.pB)), h('div', { class: 'mudo num' }, 'odd justa ' + f.odd(x.oddJustaB)))),
      h('div', { class: 'barra-vs', role: 'img', 'aria-label': x.a.nome + ' ' + f.pct(x.pA) + ', ' + x.b.nome + ' ' + f.pct(x.pB) }, h('i', { class: 'a', style: { width: (x.pA * 100).toFixed(1) + '%' } }), h('i', { class: 'b', style: { width: (x.pB * 100).toFixed(1) + '%' } })),
      blocoH2H,
      st.ladoALado ? cartoesLadoALado(corrida, x) : null,
      blocoProtocoloTemposUk(corrida, compUk, st),
      h('div', { class: 'grade-2' },
        h('div', { class: 'pilha pilha--p' }, h('div', { class: 'rotulo' }, 'Por que'),
          x.motivos && x.motivos.length ? h('ul', { class: 'motivos' }, x.motivos.map(function (m) { return h('li', null, m); })) : h('p', { class: 'mudo' }, 'Sem diferenças claras entre os dois.'),
          x.ressalvas && x.ressalvas.length ? [h('div', { class: 'rotulo', style: { 'margin-top': '6px' } }, 'Cuidado'), h('ul', { class: 'motivos' }, x.ressalvas.map(function (m) { return h('li', null, m); }))] : null),
        h('div', { class: 'pilha pilha--p' }, h('div', { class: 'rotulo' }, 'A odd oferecida vale a pena?'),
          h('div', { class: 'linha' }, c.campo('Odd de ' + x.a.nome, h('input', { type: 'text', inputmode: 'decimal', id: 'odd-a', value: st.oddA || '', placeholder: 'ex.: 1.65', style: { width: '110px' }, oninput: function (e) { st.oddA = e.target.value; sincronizarAbaAtiva(st); G.atualizar(); } })), blocoValor(oa)),
          h('div', { class: 'linha' }, c.campo('Odd de ' + x.b.nome, h('input', { type: 'text', inputmode: 'decimal', id: 'odd-b', value: st.oddB || '', placeholder: 'ex.: 2.10', style: { width: '110px' }, oninput: function (e) { st.oddB = e.target.value; sincronizarAbaAtiva(st); G.atualizar(); } })), blocoValor(ob)),
          G.capturaAvb(corrida, x, st, 'matriz_44966d485c49a03a', analise),
          margem !== null ? h('span', { class: 'fraco pequeno' }, 'Margem da casa neste confronto: ' + (margem * 100).toFixed(1) + '%.') : null,
          h('span', { class: 'fraco pequeno' }, 'O valor esperado compara a odd com a chance estimada pelo modelo. É uma estimativa, não uma garantia.'))),
      h('details', { class: 'mais', id: 'det-fatores', open: st.verFatores, ontoggle: function (e) { st.verFatores = e.target.open; } }, h('summary', null, 'Comparar fator por fator'),
        h('div', { class: 'pilha pilha--p', style: { 'margin-top': '10px' } }, (x.fatores || []).map(function (ft) {
          return h('div', { class: 'fator' },
            h('div', { class: 'fator__a' + (ft.melhor === 'A' ? ' vence' : '') }, ft.a === null || ft.a === undefined ? '–' : String(ft.a)),
            h('div', { class: 'fator__nome', title: ft.texto || null }, ft.nome),
            h('div', { class: ft.melhor === 'B' ? 'vence' : null }, ft.b === null || ft.b === undefined ? '–' : String(ft.b)));
        }))));
  }

  // ---------- tempo esperado e ritmo ----------
  function graficoTempos(analise) {
    var linhas = analise.caes.filter(function (d) { return !d.fora && d.mu; }).sort(function (a, b) { return a.mu - b.mu; }).map(function (d) {
      return { rotulo: c.cao(d.trap, d.nome, null, { semLink: true }), centro: d.mu, baixo: d.mu - d.sigma, alto: d.mu + d.sigma, apagado: !!d.dadosFracos,
        dica: (d.nComp || 0) + ' corridas comparáveis · ' + (d.fonteTempo || '') + (d.dadosFracos && d.motivoFraco ? ' · ' + d.motivoFraco : '') };
    });
    return G.g.intervalos({ titulo: 'Tempo esperado de cada galgo', sub: 'ponto = tempo esperado; traço = faixa provável (± 1 desvio). Mais à esquerda = mais rápido. Traços que se sobrepõem indicam confronto aberto.', linhas: linhas, tituloX: 'segundos' });
  }

  function tabelaRitmo(analise) {
    var porTrap = {};
    analise.caes.forEach(function (d) { porTrap[d.trap] = d; });
    var ordem = (analise.ritmo || []).map(function (t) { return porTrap[t]; }).filter(function (d) { return d && !d.fora; });
    var ESTILO = { rails: 'por dentro (cerca)', meio: 'pelo meio', aberto: 'por fora' };
    return c.tabela({
      id: 'tab-ritmo', compacta: true, vazio: 'Sem tempos seccionais capturados para estimar a largada.',
      colunas: [
        { chave: 'ord', rotulo: 'Costuma chegar', classe: 'num', dica: 'Ordem pela posição média na primeira curva nas corridas recentes. É um retrospecto, não uma previsão: a largada varia muito de corrida para corrida.', celula: function (d) { return (ordem.indexOf(d) + 1) + 'º'; } },
        { chave: 'cao', rotulo: 'Galgo', celula: function (d) { return c.cao(d.trap, d.nome, d.dogId); } },
        { chave: 'split', rotulo: 'Seccional típico', classe: 'num', dica: 'Tempo típico até cruzar a linha pela primeira vez', celula: function (d) { return d.splitMed ? f.tempo(d.splitMed) + (d.nSplit ? ' (' + d.nSplit + ')' : '') : '–'; } },
        { chave: 'c1', rotulo: 'Pos. média na 1ª curva', classe: 'num', dica: 'Posição média na primeira curva nas corridas recentes nesta pista e distância', celula: function (d) { return d.posCurva1 ? f.num(d.posCurva1, 1) : '–'; } },
        { chave: 'pl', rotulo: 'Liderou a 1ª curva', celula: function (d) { return !d.lider || !d.lider.de ? '–' : c.medidor(d.lider.n / d.lider.de, d.lider.n + ' de ' + d.lider.de, { neutro: true }); } },
        { chave: 'estilo', rotulo: 'Onde corre', celula: function (d) { return d.estilo ? ESTILO[d.estilo] || d.estilo : '–'; } },
        { chave: 'coer', rotulo: 'Trap combina?', celula: function (d) { return d.trapCoerente === true ? c.chip('combina', 'bom', 'O trap de hoje combina com o lado da pista em que ele costuma correr') : d.trapCoerente === false ? c.chip('contra o estilo', 'alerta', 'O trap de hoje é do lado oposto ao que ele costuma correr: risco maior de trânsito') : '–'; } }
      ],
      linhas: ordem
    });
  }

  // ---------- forma por galgo ----------
  function regiaoAusDe(bx) { return bx >= 1 && bx <= 3 ? 'inside' : bx >= 4 && bx <= 5 ? 'middle' : bx >= 6 && bx <= 8 ? 'outside' : null; }

  function filtrarRunsCard(corrida, d, runs, st) {
    var tolDist = corrida.pais === 'AUS' ? 12 : 5;
    var filtradas = runs.filter(function (r) {
      if (st.fPista && String(r.pistaId) !== String(corrida.pistaId)) return false;
      if (st.fDist && (!corrida.distancia || Math.abs((r.dist || 0) - corrida.distancia) > tolDist)) return false;
      if (st.fCat && (!corrida.grade || String(r.grade || '') !== String(corrida.grade))) return false;
      if (st.fTrap) {
        if (corrida.pais === 'AUS') {
          var rgH = regiaoAusDe(d.trap), rgR = regiaoAusDe(r.trap);
          if (!rgH || rgR !== rgH) return false;
        } else if (r.trap !== d.trap) {
          return false;
        }
      }
      return true;
    });
    var lim = st.fLim === 'todas' ? filtradas.length : (Number(st.fLim) || 6);
    return { filtradas: filtradas, visiveis: filtradas.slice(0, lim) };
  }

  function blocoForma(corrida, d, st) {
    var cao = d.dogId ? G.banco.cao(d.dogId) : null;
    var todasRuns = d.dogId ? G.banco.runsDe(d.dogId).filter(function (r) { return !corrida.inicio || (r.inicio || 0) < corrida.inicio; }) : [];
    var recorte = filtrarRunsCard(corrida, d, todasRuns, st);
    var visiveis = recorte.visiveis;
    var rrVis = G.motor && G.motor.resumoRuns ? G.motor.resumoRuns(visiveis) : null;
    var temFiltroAtivo = !!(st.fPista || st.fDist || st.fCat || st.fTrap);
    var retiradoManual = st.fora && st.fora.indexOf(d.trap) >= 0;

    var corredor = (corrida.corredores || []).filter(function (x) { return x.trap === d.trap; })[0] || {};
    var pesoTxt = corredor.pesoAtual
      ? f.peso(corredor.pesoAtual) + (typeof corredor.pesoDelta === 'number' && corredor.pesoDelta !== 0 ? ' (' + f.delta(corredor.pesoDelta, 1) + ' kg)' : '')
      : null;
    var bfTxt = corredor.bfBack ? ('Betfair ' + corredor.bfBack.toFixed(2) + (corredor.bfLay ? ' / ' + corredor.bfLay.toFixed(2) : '')) : null;
    var linhaDados = [
      cao && cao.cor ? cao.cor : null,
      cao && cao.pai && cao.mae ? cao.pai + ' × ' + cao.mae : null,
      cao && cao.nascimento ? 'nasc. ' + f.data(cao.nascimento, true) : null,
      d.cio ? 'cio em ' + f.data(d.cio, true) : null,
      pesoTxt,
      typeof corredor.diasDescanso === 'number' ? corredor.diasDescanso + ' d descanso' : null,
      bfTxt
    ].filter(Boolean).join(' · ');
    var trSt = corredor.treinadorStats || (cao && cao.treinadorStats) || null;
    var trExtra = trSt && trSt.corridas12m > 0
      ? ' (' + Math.round(trSt.pct12m) + '% em 12m' + (trSt.pistaCorridas >= 10 ? ' · ' + Math.round(trSt.pistaPct) + '% pista' : '') + ')'
      : '';
    return h('div', { class: 'painel pilha pilha--p', id: 'forma-' + d.trap, style: retiradoManual ? { opacity: '0.58' } : null },
      h('div', { class: 'linha linha--entre linha--topo' },
        h('div', { class: 'pilha', style: { gap: '2px' } },
          h('div', { class: 'linha' },
            c.cao(d.trap, d.nome || 'Trap vago', d.dogId, { tam: 'g', pais: corrida.pais }),
            d.idadeMeses ? c.idade(d.idadeMeses, d.faixaEtaria) : null,
            d.fora ? c.chip(d.motivoFora || 'fora', 'alerta') : null),
          linhaDados ? h('span', { class: 'fraco pequeno' }, linhaDados) : null),
        h('div', { class: 'pilha', style: { gap: '4px', 'text-align': 'right', 'align-items': 'flex-end' } },
          h('div', { class: 'linha', style: { gap: '6px' } },
            corredor.treinador ? h('span', { class: 'mudo pequeno', title: trSt && trSt.corridas12m ? (trSt.vitorias12m + '/' + trSt.corridas12m + ' vitórias nos últimos 12 meses') : null }, 'Treinador: ' + corredor.treinador + trExtra) : null,
            d.dogId && d.motivoFora !== 'vago' ? c.botao(retiradoManual ? 'recolocar na análise' : 'descartar da análise', function () {
              st.fora = retiradoManual ? st.fora.filter(function (t) { return t !== d.trap; }) : st.fora.concat([d.trap]);
              G.atualizar();
            }, { tipo: 'fantasma', pequeno: true, id: 'forma-retirar-' + d.trap }) : null),
          corredor.brt ? h('span', { class: 'mudo pequeno num' }, 'Melhor tempo recente: ' + f.tempo(corredor.brt) + (corredor.brtGrade ? ' ' + corredor.brtGrade : '') + (corredor.brtData ? ' (' + f.data(corredor.brtData) + ')' : '')) : null)),
      corredor.comentario ? h('p', { class: 'mudo', style: { 'font-style': 'italic' } }, '“' + corredor.comentario + '” ', h('span', { class: 'fraco', style: { 'font-style': 'normal' } }, '— ' + (corrida.pais === 'AUS' ? 'RaceHub' : 'Racing Post') + (corredor.spPrev ? ' · ' + (corrida.pais === 'AUS' ? 'cotação prévia ' : 'SP previsto ') + corredor.spPrev : '') + (corredor.previsaoRP ? ' · tempo previsto ' + f.tempo(corredor.previsaoRP) : ''))) : null,
      !d.fora && d.ajustes && d.ajustes.length ? h('div', { class: 'chips' }, h('span', { class: 'fraco pequeno' }, 'Ajustes do modelo sobre o tempo base ' + f.tempo(d.base) + ':'), d.ajustes.map(function (a) { return c.chip(f.delta(a.seg) + ' s · ' + a.texto, a.seg > 0.004 ? 'alerta' : a.seg < -0.004 ? 'bom' : null); })) : null,
      rrVis && todasRuns.length ? h('div', { class: 'resumo-forma num' },
        h('span', { class: 'forte' }, (temFiltroAtivo ? 'Médias filtradas (' : 'Médias visíveis (') + visiveis.length + ' de ' + todasRuns.length + '):'),
        h('span', null, 'T.calc ', h('strong', null, f.tempo(rrVis.calcMed)), rrVis.melhorCalc ? h('span', { class: 'fraco' }, ' (melhor ' + f.tempo(rrVis.melhorCalc) + ')') : null),
        h('span', null, 'Secc. ', h('strong', null, f.tempo(rrVis.splitMed))),
        h('span', null, 'Pos. méd. ', h('strong', null, rrVis.posMed !== null ? rrVis.posMed.toFixed(1) + 'º' : '–'), rrVis.n ? h('span', { class: 'fraco' }, ' (' + rrVis.vit + '/' + rrVis.n + ' vit)') : null),
        h('span', null, 'Rec méd. ', h('strong', null, rrVis.recMed !== null ? f.delta(rrVis.recMed, 1) : '–')),
        h('span', { class: 'linha', style: { gap: '4px' } }, 'Reta:', c.desgaste(rrVis))) : null,
      c.tabelaForma({
        id: 'tab-forma-' + d.trap,
        runs: visiveis,
        pistaId: corrida.pistaId,
        dist: corrida.distancia,
        pais: corrida.pais,
        semApagar: temFiltroAtivo,
        vazio: temFiltroAtivo ? 'Nenhuma corrida deste galgo atende aos filtros selecionados acima.' : 'Nenhuma corrida deste galgo foi capturada ainda.'
      }));
  }

  function secaoForma(corrida, analise, st) {
    var temFiltro = !!(st.fPista || st.fDist || st.fCat || st.fTrap);
    var rotTrap = corrida.pais === 'AUS' ? 'Mesma região (In/Mid/Out)' : 'Mesmo trap';
    var barra = h('div', { class: 'barra-filtros painel', style: { padding: '10px 14px', 'align-items': 'center' } },
      h('span', { class: 'rotulo', style: { 'margin-right': '4px' } }, 'Filtrar histórico:'),
      c.alternador('f-hist-pista', 'Mesma pista', st.fPista, function (v) { st.fPista = v; G.atualizar(); }, 'Mostrar apenas corridas realizadas nesta mesma pista'),
      c.alternador('f-hist-dist', 'Mesma distância', st.fDist, function (v) { st.fDist = v; G.atualizar(); }, 'Mostrar apenas corridas nesta mesma distância'),
      c.alternador('f-hist-cat', 'Mesma categoria', st.fCat, function (v) { st.fCat = v; G.atualizar(); }, 'Mostrar apenas corridas na categoria atual (' + (corrida.grade || '–') + ')'),
      c.alternador('f-hist-trap', rotTrap, st.fTrap, function (v) { st.fTrap = v; G.atualizar(); }, corrida.pais === 'AUS' ? 'Mostrar apenas corridas na mesma região de boxes (Inside 1–3, Middle 4–5 ou Outside 6–8)' : 'Mostrar apenas corridas largando deste mesmo trap'),
      temFiltro ? c.botao('Limpar filtros', function () { st.fPista = false; st.fDist = false; st.fCat = false; st.fTrap = false; G.atualizar(); }, { tipo: 'fantasma', pequeno: true, id: 'f-hist-limpar' }) : null,
      h('span', { class: 'linha', style: { 'margin-left': 'auto', gap: '6px' } },
        h('span', { class: 'pequeno mudo' }, 'Corridas por card:'),
        c.grupo('f-hist-lim', [
          { chave: '3', rotulo: '3' },
          { chave: '5', rotulo: '5' },
          { chave: '6', rotulo: '6' },
          { chave: '10', rotulo: '10' },
          { chave: 'todas', rotulo: 'Todas' }
        ], st.fLim || '6', function (v) { st.fLim = v; G.atualizar(); })));
    return c.secao('Forma de cada galgo',
      temFiltro ? 'exibindo apenas corridas compatíveis com os filtros marcados (médias recalculadas)' : 'linhas apagadas = outra pista ou distância (não entram no tempo esperado)',
      barra,
      analise.caes.filter(function (d) { return d.dogId; }).map(function (d) { return blocoForma(corrida, d, st); }));
  }

  // ---------- estatísticas do site ----------
  function tabelaStats(corrida, analise) {
    var st = corrida.stats;
    if (!st || !st.porCao) return null;
    function vc(x) { return x && x.c ? x.v + '/' + x.c + ' (' + Math.round(x.v / x.c * 100) + '%)' : x && x.c === 0 ? '0/0' : '–'; }
    return c.tabela({
      id: 'tab-stats', compacta: true,
      legenda: 'Vitórias/corridas segundo o site (aba Stats).',
      colunas: [
        { chave: 'cao', rotulo: 'Galgo', celula: function (d) { return c.cao(d.trap, d.nome, d.dogId); } },
        { chave: 'p', rotulo: 'Na pista', classe: 'num', celula: function (d) { return vc((st.porCao[d.trap] || {}).pista); } },
        { chave: 't', rotulo: 'Neste trap', classe: 'num', celula: function (d) { return vc((st.porCao[d.trap] || {}).trap); } },
        { chave: 'g', rotulo: 'Nesta categoria', classe: 'num', celula: function (d) { return vc((st.porCao[d.trap] || {}).grade); } },
        { chave: 'tr', rotulo: 'Trap na pista (recente)', classe: 'num', dica: 'Retrospecto recente de todos os galgos que largaram deste trap nesta pista', celula: function (d) { return vc((st.trapsRecentes || {})[d.trap]); } }
      ],
      linhas: analise.caes.filter(function (d) { return d.dogId; })
    });
  }

  function copiarTexto(texto) {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(texto).then(function () { c.toast('Análise técnica copiada para a área de transferência.'); }, function () { copiarFallback(texto); });
        return;
      }
    } catch (e) {}
    copiarFallback(texto);
  }
  function copiarFallback(texto) {
    try {
      var ta = h('textarea', { style: { position: 'fixed', left: '-9999px', top: '0' } }, texto);
      document.body.appendChild(ta);
      if (ta.select) ta.select();
      if (document.execCommand) document.execCommand('copy');
      ta.remove();
      c.toast('Análise técnica copiada para a área de transferência.');
    } catch (e) {}
  }

  // ---------- MÉTODO GREYHOUNDS ANALYTICS (Formato Obrigatório A -> G) ----------
  function chipPerfilAnalytics(cod, rotulo) {
    if (cod === 'SPLIT') return c.chip('SPLIT', 'info', 'Larga rapidamente e busca assumir as primeiras posições');
    if (cod === 'RECUPERADOR') return c.chip('RECUPERADOR', 'bom', 'Ganha posições durante a corrida, especialmente nas curvas');
    if (cod === 'MANTENEDOR') return c.chip('MANTENEDOR', 'contorno', 'Conserva sua posição durante o percurso');
    if (cod === 'PERDEDOR_POSICAO') return c.chip('PERDEDOR DE POSIÇÃO', 'alerta', 'Costuma largar bem, mas perde rendimento ou posições ao longo da corrida');
    return h('span', { class: 'fraco pequeno', title: 'Sem histórico suficiente de curvas/percurso para classificar' }, rotulo || 'Sem evidência');
  }

  function secaoMetodoAnalytics(corrida, prot, st) {
    var an = prot && prot.analytics ? prot.analytics : null;
    if (!an) return null;
    var conc = an.conclusao;
    var corConf = conc.grauConfianca === 'Alta' ? 'bom' : conc.grauConfianca === 'Baixa' ? 'serio' : 'info';

    var blocoConclusao = h('div', { class: 'painel pilha pilha--p', id: 'ga-conclusao' },
      h('div', { class: 'linha linha--entre' },
        h('div', { class: 'linha', style: { gap: '8px' } },
          h('div', { class: 'rotulo' }, 'A & G. Identificação e Conclusão — Greyhounds Analytics'),
          c.chip('Confiança ' + conc.grauConfianca, corConf),
          conc.evitarCorrida ? c.chip('EVITAR CORRIDA', 'critico', conc.motivoEvitar || '') : c.chip('Vantagem técnica identificada', 'bom')),
        c.botao('Copiar relatório A–G', function () { copiarTexto(an.textoFormatado); },
          { tipo: 'fantasma', pequeno: true, id: 'copiar-analytics-sec', titulo: 'Copia o relatório completo A–G pronto para colar' })),
      conc.evitarCorrida ? c.aviso('alerta', h('strong', null, 'Recomendação técnica — Evitar corrida: '), conc.vereditoCorrida) : null,
      c.def([
        ['A. Corrida', an.identificacao.pista + (an.identificacao.numero ? ' · Corrida ' + an.identificacao.numero : '') + ' · ' + an.identificacao.distancia + ' m' + (an.identificacao.rotuloDistancia ? ' (' + an.identificacao.rotuloDistancia + ')' : '') + ' · Cat. ' + an.identificacao.categoria + ' · ' + an.identificacao.participantesAtivos + ' participantes'],
        ['Regra de categoria', an.identificacao.regraCategoria],
        ['Melhor seleção', conc.melhorSelecao],
        ['Melhor AVB (V1/V2)', conc.melhorAvb],
        ['Melhor Top 3', conc.melhorTop3],
        ['Veredito', conc.vereditoCorrida]
      ])
    );

    var tabPart = h('div', { class: 'painel pilha pilha--p', id: 'ga-participantes' },
      h('div', { class: 'rotulo' }, 'B. Análise dos participantes (Categoria, Tempos, Split, Perfil e Trap)'),
      c.tabela({
        id: 'tab-ga-participantes',
        compacta: true,
        colunas: [
          { chave: 'cao', rotulo: 'Trap / Galgo', valor: function (p) { return p.trap; }, celula: function (p) { return c.cao(p.trap, p.nome, p.dogId, { tam: 'p', pais: corrida.pais }); } },
          { chave: 'cat', rotulo: 'Categoria', celula: function (p) {
            if (p.desceCategoria) return c.chip(p.categoria, 'bom', 'Queda de nível: enfrenta adversários de nível inferior ao da última corrida');
            if (p.sobeCategoria) return c.chip(p.categoria, 'alerta', 'Subida de nível: enfrenta adversários de nível superior ao da última corrida');
            return h('span', null, p.categoria);
          } },
          { chave: 'melhor', rotulo: 'Melhor', classe: 'num', valor: function (p) { return p.melhorTempo; }, celula: function (p) { return h('span', { class: 'forte' }, p.melhorTempoFmt); } },
          { chave: 'split', rotulo: 'Split', classe: 'num', valor: function (p) { return p.split; }, celula: function (p) { return h('span', null, p.splitFmt, p.rankSplit === 1 ? h('span', { class: 'fraco pequeno' }, ' · 1º') : null); } },
          { chave: 'perfil', rotulo: 'Perfil de corrida', celula: function (p) { return chipPerfilAnalytics(p.perfilCodigo, p.perfil); } },
          { chave: 'trap', rotulo: 'Adaptação ao trap', classe: 'quebra', celula: function (p) { return h('span', { class: 'pequeno' }, p.adaptacaoTrap); } },
          { chave: 'pf', rotulo: 'Pontos fortes e fracos', classe: 'quebra', celula: function (p) { return h('span', { class: 'pequeno mudo' }, p.pontosResumo); } }
        ],
        linhas: an.participantes
      })
    );

    var blocoDinClass = h('div', { class: 'grade-2' },
      h('div', { class: 'painel pilha pilha--p', id: 'ga-dinamica' },
        h('div', { class: 'rotulo' }, 'C. Dinâmica provável (prioridade #1)'),
        c.def([
          ['Larga melhor', an.dinamica.quemLargaMelhor],
          ['Assume liderança', an.dinamica.quemAssumeLideranca],
          ['Recupera nas curvas', an.dinamica.quemRecupera],
          ['Pode perder posição', an.dinamica.quemPerde],
          ['Interferências', an.dinamica.interferenciasCurvas.join(' ')],
          ['Nível & Categoria', an.dinamica.resumoCategoria],
          ['Gênero & Sprint', an.dinamica.notaGeneroSprint]
        ])),
      h('div', { class: 'painel pilha pilha--p', id: 'ga-classificacao' },
        h('div', { class: 'rotulo' }, 'D. Classificação prevista & F. Top 3'),
        h('ol', { class: 'motivos', style: { 'list-style': 'none', 'padding-left': '0', margin: '0' } },
          an.classificacao.map(function (cl) {
            return h('li', { style: { 'padding': '4px 0', 'border-bottom': '1px solid var(--borda)' } },
              h('div', { class: 'linha linha--entre' },
                h('span', { class: 'linha', style: { gap: '6px' } },
                  h('span', { class: 'forte num' }, cl.posicao + 'º —'),
                  c.cao(cl.trap, cl.nome, cl.dogId, { tam: 'p', pais: corrida.pais }),
                  cl.posicao <= 3 ? c.chip('Top 3 · ' + f.pct(cl.pTop3), 'bom') : null),
                h('span', { class: 'num pequeno fraco' }, cl.tempoProjetado ? f.tempo(cl.tempoProjetado) + 's' : '')),
              cl.motivoResumo ? h('div', { class: 'pequeno mudo', style: { 'padding-left': '28px' } }, cl.motivoResumo) : null);
          })))
    );

    var blocoAvbsGa = h('div', { class: 'painel pilha pilha--p', id: 'ga-avbs' },
      h('div', { class: 'linha linha--entre' },
        h('div', { class: 'rotulo' }, 'E. Melhores AVBs (Seleção V1 / V2 · Dinâmica & Interferência de terceiros)'),
        h('span', { class: 'fraco pequeno' }, 'V1 = menor trap · V2 = maior trap')),
      an.avbs.map(function (av) {
        var corSel = !av.recomendado ? 'contorno' : av.forca === 'forte' ? 'bom' : 'info';
        var oddRefTxt = av.oddDisponivel ? ('odd ' + av.oddDisponivel.toFixed(2) + ' · justa ' + f.odd(av.oddJusta))
          : ('justa ' + f.odd(av.oddJusta) + (av.oddMercadoRef ? ' · ' + av.oddMercadoRef : ''));
        return h('div', { class: 'pilha pilha--p', style: { 'padding-bottom': '8px', 'border-bottom': '1px solid var(--borda)' } },
          h('div', { class: 'linha linha--entre' },
            h('span', { class: 'linha', style: { gap: '6px' } },
              c.cao(av.v1.trap, av.v1.nome + ' (V1)', av.v1.dogId, { tam: 'p', pais: corrida.pais }),
              h('span', { class: 'fraco forte' }, '×'),
              c.cao(av.v2.trap, av.v2.nome + ' (V2)', av.v2.dogId, { tam: 'p', pais: corrida.pais }),
              c.chip(av.recomendado ? ('Seleção: ' + av.selecao + ' · ' + av.probabilidadeFmt) : 'Sem vantagem', corSel),
              c.chip('Confiança ' + av.confianca, corSel),
              h('span', { class: 'num pequeno fraco' }, oddRefTxt)),
            c.botao('abrir duelo', function () {
              selecionarParAvb(st, av.favorito.trap, av.adversario.trap, false);
              G.atualizar();
              var el = document.getElementById('confronto');
              if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }, { tipo: 'fantasma', pequeno: true, id: 'ga-avb-' + av.v1.trap + '-' + av.v2.trap })),
          h('div', { class: 'pequeno mudo' }, av.justificativa + ' Risco: ' + av.risco));
      })
    );

    return c.secao('Método Greyhounds Analytics (A–G)',
      'prioridade: 1. Dinâmica · 2. Categoria · 3. Tempos · 4. Trap · 5. Perfil (SPLIT / RECUPERADOR / MANTENEDOR) · 6. Interferências',
      blocoConclusao,
      tabPart,
      blocoDinClass,
      blocoAvbsGa);
  }

  // ---------- ANÁLISE TÉCNICA DE CORRIDAS HP (HANDICAP — UK E IRLANDA) ----------
  function chipPerfilHp(cod, rotulo, inconstante) {
    var baseChip;
    if (cod === 'LARGADOR') baseChip = c.chip('Largador', 'info', 'Ganha posições logo na saída da caixa');
    else if (cod === 'RECUPERADOR') baseChip = c.chip('Recuperador (REC)', 'bom', 'Recupera posições durante a corrida, principalmente nas curvas');
    else if (cod === 'MANTENEDOR') baseChip = c.chip('Mantenedor', 'contorno', 'Conserva sua posição e ritmo durante o percurso');
    else if (cod === 'PERDEDOR_POSICOES') baseChip = c.chip('Perdedor de posições', 'alerta', 'Costuma perder terreno ou posições ao longo da prova');
    else baseChip = h('span', { class: 'fraco pequeno' }, rotulo || 'Sem dados suficientes');
    if (!inconstante) return baseChip;
    return h('span', { class: 'chips' }, baseChip, c.chip('Inconstante', 'alerta', 'Apresenta variações importantes de desempenho'));
  }

  function secaoProtocoloHp(corrida, prot, st) {
    var hp = prot && prot.protocoloHp ? prot.protocoloHp : null;
    if (!hp || !hp.ok) return null;
    var regNome = corrida.pais === 'IRE' ? 'Irlanda' : 'Reino Unido';

    // 1. Resumo técnico da corrida
    var blocoResumo = h('div', { class: 'painel pilha pilha--p', id: 'hp-resumo' },
      h('div', { class: 'linha linha--entre' },
        h('div', { class: 'linha', style: { gap: '8px' } },
          h('div', { class: 'rotulo' }, '1. Resumo técnico da corrida HP (' + regNome + ')'),
          c.chip(hp.temMarcasConhecidas ? 'Escalonamento confirmado' : 'Marcas pendentes no card', hp.temMarcasConhecidas ? 'bom' : 'alerta')),
        c.botao('Copiar Análise HP (1–10)', function () { copiarTexto(hp.textoFormatado); },
          { tipo: 'fantasma', pequeno: true, id: 'copiar-protocolo-hp-sec', titulo: 'Copia a análise completa de Handicap nas 10 seções obrigatórias' })),
      h('ul', { class: 'motivos pequeno' },
        hp.resumoTecnico.paragrafos.map(function (p) { return h('li', null, p); }),
        h('li', null, h('strong', null, 'Regra cronométrica: '), hp.resumoTecnico.regraTempos),
        hp.resumoTecnico.incertezas.length ? h('li', null, h('strong', null, 'Dados ausentes / limites: '), hp.resumoTecnico.incertezas.join(' ')) : null)
    );

    // 2. Tabela comparativa dos galgos (Seção 6 e 11.2)
    var blocoTabela = h('div', { class: 'painel pilha pilha--p', id: 'hp-tabela' },
      h('div', { class: 'rotulo' }, '2. Tabela comparativa dos galgos (Categoria real, Marca, Distância efetiva, Perfil, Curvas e Top 3)'),
      c.tabela({
        id: 'tab-hp-comparativa',
        compacta: true,
        colunas: [
          { chave: 'cao', rotulo: 'Trap / Galgo', valor: function (g) { return g.trap; }, celula: function (g) { return c.cao(g.trap, g.nome, g.dogId, { tam: 'p', pais: corrida.pais }); } },
          { chave: 'cat', rotulo: 'Categoria', celula: function (g) { return h('span', { class: 'pequeno forte' }, g.categoria); } },
          { chave: 'marca', rotulo: 'Distância & Largada', valor: function (g) { return g.handicapM !== null ? g.handicapM : -1; }, celula: function (g) {
            return h('div', { class: 'pilha', style: { gap: '2px' } },
              c.chip(g.marcaCurta, g.handicapM > 0 ? 'info' : 'contorno'),
              g.distEfetiva ? h('span', { class: 'num fraco pequeno' }, 'percorre ' + g.distEfetiva + ' m') : null);
          } },
          { chave: 'perfil', rotulo: 'Perfil & Tendência nas curvas', classe: 'quebra', celula: function (g) {
            return h('div', { class: 'pilha', style: { gap: '2px' } },
              chipPerfilHp(g.perfilCodigo, g.perfilBase, g.inconstante),
              h('span', { class: 'pequeno mudo' }, g.tendenciaCurvas));
          } },
          { chave: 'ritmo', rotulo: 'Largada & Recuperação', classe: 'quebra', celula: function (g) {
            return h('div', { class: 'pilha', style: { gap: '2px' } },
              h('span', { class: 'pequeno' }, h('strong', null, 'Saída: '), g.capacidadeLargada),
              h('span', { class: 'pequeno mudo' }, h('strong', null, 'Rec.: '), g.capacidadeRecuperacao));
          } },
          { chave: 'pf', rotulo: 'Pontos fortes, fracos e interferências', classe: 'quebra', celula: function (g) {
            return h('div', { class: 'pilha', style: { gap: '2px' } },
              h('span', { class: 'pequeno' }, '+ ' + g.pontosFortes),
              h('span', { class: 'pequeno mudo' }, '− ' + g.pontosFracos),
              h('span', { class: 'pequeno fraco' }, '! ' + g.possiveisInterferencias));
          } },
          { chave: 't3', rotulo: 'Chance Top 3', classe: 'num', valor: function (g) { return g.pTop3; }, celula: function (g) {
            var corT3 = /^Alta/.test(g.chanceTop3) ? 'bom' : /^Moderada/.test(g.chanceTop3) ? 'info' : 'contorno';
            return c.chip(g.chanceTop3, corT3);
          } }
        ],
        linhas: hp.tabelaComparativa
      })
    );

    // 3. Dinâmica e possíveis enroscos + 4. Categoria e distância
    var blocoDinCat = h('div', { class: 'grade-2' },
      h('div', { class: 'painel pilha pilha--p', id: 'hp-dinamica' },
        h('div', { class: 'rotulo' }, '3. Análise da dinâmica e possíveis enroscos (prioridade máxima)'),
        h('ul', { class: 'motivos pequeno' },
          hp.dinamicaEnroscos.interacoes.map(function (it) { return h('li', null, it); }),
          hp.dinamicaEnroscos.enroscos.map(function (en) {
            return h('li', null, h('strong', null, '⚠ Enrosco (' + en.onde + '): '), en.descricao);
          }),
          hp.dinamicaEnroscos.espacoLivre.map(function (el) {
            return h('li', null, h('strong', null, '✓ Espaço livre: '), el);
          }),
          hp.dinamicaEnroscos.terceirosInterferentes.map(function (tr) {
            return h('li', null, h('strong', null, 'Interferência de terceiros: '), tr);
          }))),
      h('div', { class: 'painel pilha pilha--p', id: 'hp-cat-dist' },
        h('div', { class: 'rotulo' }, '4. Análise de categoria e distância de largada'),
        c.def([
          ['Categoria mais forte', hp.categoriaDistancia.categoriaMaisForte],
          ['Categoria mais inferior', hp.categoriaDistancia.categoriaMaisInferior],
          ['Diferença de nível', hp.categoriaDistancia.diferencaNiveis],
          ['Mais próximo da chegada', hp.categoriaDistancia.maisProximoChegada],
          ['Maior distância', hp.categoriaDistancia.maiorDistancia],
          ['Compensação no Top 3', hp.categoriaDistancia.compensacaoInferiores]
        ]))
    );

    // 5. Capacidade de recuperação e ultrapassagem
    var blocoUltrapassagem = h('div', { class: 'painel pilha pilha--p', id: 'hp-ultrapassagem' },
      h('div', { class: 'linha linha--entre' },
        h('div', { class: 'rotulo' }, '5. Capacidade real de recuperação e ultrapassagem'),
        h('span', { class: 'fraco pequeno' }, 'avalia déficit em metros, tráfego intermediário e espaço físico')),
      h('p', { class: 'pequeno mudo' }, hp.recuperacaoUltrapassagem.sintese),
      c.tabela({
        id: 'tab-hp-ultrapassagem',
        compacta: true,
        colunas: [
          { chave: 'cao', rotulo: 'Galgo / Marca', celula: function (a) {
            return h('div', { class: 'linha', style: { gap: '6px' } },
              c.cao(a.trap, a.nome, null, { tam: 'p', semLink: true, pais: corrida.pais }),
              h('span', { class: 'num fraco pequeno' }, a.marcaTxt));
          } },
          { chave: 'alvo', rotulo: 'Desafio de alcance', classe: 'quebra', celula: function (a) { return h('span', { class: 'pequeno' }, a.alvoFrenteTxt); } },
          { chave: 'ritmo', rotulo: 'Ritmo & Vulnerabilidade da frente', classe: 'quebra', celula: function (a) {
            return h('span', { class: 'pequeno mudo' }, a.ritmoEAlcance + ' · ' + a.vulnerabilidadeFrente);
          } },
          { chave: 'esp', rotulo: 'Espaço físico', classe: 'quebra', celula: function (a) { return h('span', { class: 'pequeno' }, a.espacoDisponivel); } },
          { chave: 'viab', rotulo: 'Viabilidade', celula: function (a) {
            var corV = a.viabilidade === 'Alta' ? 'bom' : a.viabilidade === 'Comprometida' ? 'alerta' : 'info';
            return c.chip(a.viabilidade, corV, a.conclusao);
          } }
        ],
        linhas: hp.recuperacaoUltrapassagem.avaliacoes
      })
    );

    // 6. Simulação da corrida & 7. Classificação prevista
    var blocoSimClass = h('div', { class: 'grade-2' },
      h('div', { class: 'painel pilha pilha--p', id: 'hp-simulacao' },
        h('div', { class: 'rotulo' }, '6. Simulação mental da corrida'),
        c.def([
          ['Saída e 1ºs metros', hp.simulacao.saidaPrimeirosMetros],
          ['1ª e 2ª curvas', hp.simulacao.primeiraESegundaCurvas],
          ['Curvas 3–4 e recuperação', hp.simulacao.curvasFinaisERecuperacao],
          ['Trecho final', hp.simulacao.trechoFinal],
          ['Aproveita distância', hp.simulacao.quemAproveitaDistancia],
          ['Pode perder posições', hp.simulacao.quemPerdePosicoes],
          ['Pode ser prejudicado', hp.simulacao.quemPodeSerPrejudicado],
          ['Candidato a surpreender', hp.simulacao.quemPodeSurpreenderTop3]
        ]),
        c.aviso('info', h('strong', null, 'Cenário alternativo: '), hp.simulacao.cenarioAlternativo)),
      h('div', { class: 'painel pilha pilha--p', id: 'hp-classificacao' },
        h('div', { class: 'rotulo' }, '7. Classificação prevista (1º ao último)'),
        h('ol', { class: 'motivos', style: { 'list-style': 'none', 'padding-left': '0', margin: '0' } },
          hp.classificacaoPrevista.map(function (cl) {
            return h('li', { style: { 'padding': '6px 0', 'border-bottom': '1px solid var(--borda)' } },
              h('div', { class: 'linha linha--entre' },
                h('span', { class: 'linha', style: { gap: '6px' } },
                  h('span', { class: 'forte num' }, cl.posicao + 'º —'),
                  c.cao(cl.trap, cl.nome, cl.dogId, { tam: 'p', pais: corrida.pais }),
                  c.chip(cl.marcaTxt, cl.posicao <= 3 ? 'info' : 'contorno'),
                  cl.posicao <= 3 ? c.chip('Top 3 · ' + f.pct(cl.pTop3), 'bom') : null),
                h('span', { class: 'num pequeno fraco' }, cl.tempoLiquidoProjetado ? f.tempo(cl.tempoLiquidoProjetado) + 's líq.' : '')),
              h('div', { class: 'pequeno mudo', style: { 'padding-left': '28px' } }, cl.motivo));
          })))
    );

    // 8. Melhores AVBs (Head-to-Head)
    var blocoAvbsHp = h('div', { class: 'painel pilha pilha--p', id: 'hp-avbs' },
      h('div', { class: 'linha linha--entre' },
        h('div', { class: 'rotulo' }, '8. Melhores AVBs (Head-to-Head) — Handicap'),
        h('span', { class: 'fraco pequeno' }, 'considera vantagem de largada, tráfego e interferência de terceiros')),
      !hp.avbs.length
        ? h('p', { class: 'pequeno mudo' }, 'Dados insuficientes para destacar confronto direto com margem técnica clara.')
        : hp.avbs.map(function (av) {
          var corConf = av.grauConfianca === 'Alto' ? 'bom' : av.grauConfianca === 'Médio' ? 'info' : 'alerta';
          return h('div', { class: 'pilha pilha--p', style: { 'padding-bottom': '10px', 'border-bottom': '1px solid var(--borda)' } },
            h('div', { class: 'linha linha--entre' },
              h('span', { class: 'linha', style: { gap: '6px' } },
                c.cao(av.escolhido.trap, av.escolhido.nome, av.escolhido.dogId, { tam: 'p', pais: corrida.pais }),
                h('span', { class: 'fraco pequeno forte' }, 'vence'),
                c.cao(av.adversario.trap, av.adversario.nome, av.adversario.dogId, { tam: 'p', pais: corrida.pais }),
                c.chip('Confiança: ' + av.grauConfianca, corConf),
                c.chip(av.probabilidadeFmt + ' · justa ' + f.odd(av.oddJusta), 'contorno'),
                av.compensadoPelaLargada ? c.chip('Vantagem de largada supera categoria', 'info') : null),
              c.botao('abrir duelo', function () {
                selecionarParAvb(st, av.escolhido.trap, av.adversario.trap, false);
                G.atualizar();
                var el = document.getElementById('confronto');
                if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
              }, { tipo: 'fantasma', pequeno: true, id: 'hp-avb-' + av.escolhido.trap + '-' + av.adversario.trap })),
            h('ul', { class: 'motivos pequeno' },
              h('li', null, h('strong', null, 'Categorias & Distância: '), av.categoriasTxt + ' · ' + av.vantagemDistanciaTxt),
              h('li', null, h('strong', null, 'Dinâmica & Ultrapassagem: '), av.dinamicaConfronto + ' ' + av.capacidadeUltrapassagem),
              h('li', null, h('strong', null, 'Possíveis interferências: '), av.possibilidadeInterferencia),
              h('li', null, h('strong', null, 'Justificativa técnica: '), av.justificativa)));
        })
    );

    // 9. Top 3 — Seleções Finais & 10. Principais riscos e possíveis surpresas
    var blocoTop3ERiscos = h('div', { class: 'grade-2' },
      h('div', { class: 'painel pilha pilha--p', id: 'hp-top3' },
        h('div', { class: 'rotulo' }, '9. Top 3 — Seleções finais'),
        hp.top3.selecoes.map(function (s, idx) {
          return h('div', { class: 'pilha pilha--p', style: { 'padding-bottom': '8px', 'border-bottom': '1px solid var(--borda)' } },
            h('div', { class: 'linha linha--entre' },
              h('span', { class: 'linha', style: { gap: '6px' } },
                h('span', { class: 'forte num' }, (idx + 1) + ')'),
                c.cao(s.trap, s.nome, s.dogId, { tam: 'p', pais: corrida.pais }),
                c.chip(s.categoria, 'contorno')),
              h('span', { class: 'num pequeno fraco' }, s.distanciaLargada)),
            h('ul', { class: 'motivos pequeno' },
              h('li', null, h('strong', null, 'Principal vantagem: '), s.principalVantagem),
              h('li', null, h('strong', null, 'Principal risco: '), s.principalRisco),
              h('li', null, h('strong', null, 'Justificativa: '), s.justificativa)));
        }),
        hp.top3.notaNaoForcado ? c.aviso('alerta', h('strong', null, 'Rigor de seleção: '), hp.top3.notaNaoForcado) : null),
      h('div', { class: 'painel pilha pilha--p', id: 'hp-riscos' },
        h('div', { class: 'rotulo' }, '10. Principais riscos e possíveis surpresas'),
        h('ul', { class: 'motivos pequeno' },
          hp.riscosESurpresas.riscosPrincipais.map(function (r) { return h('li', null, h('strong', null, 'Risco: '), r); }),
          hp.riscosESurpresas.possiveisSurpresas.map(function (s) { return h('li', null, h('strong', null, 'Surpresa / Alternativa: '), s); })),
        h('p', { class: 'pequeno fraco' }, hp.riscosESurpresas.fatosVsHipoteses))
    );

    return c.secao('Análise Técnica — Corrida HP (Handicap ' + regNome + ')',
      '1. Dinâmica e bloqueios · 2. Categoria real · 3. Distância efetiva e marca de largada · 4. Viabilidade real de ultrapassagem',
      blocoResumo,
      blocoTabela,
      blocoDinCat,
      blocoUltrapassagem,
      blocoSimClass,
      blocoAvbsHp,
      blocoTop3ERiscos);
  }
  function secaoProtocoloAus(corrida, prot, st) {
    st.oddsVencedor = st.oddsVencedor || {};
    var temOddsDigitadas = Object.keys(st.oddsVencedor).some(function (k) { return !!st.oddsVencedor[k]; });

    // 1. Identificação, Dinâmica Coletiva e Ficha × Mercado
    var blocoIdentDin = h('div', { class: 'painel pilha pilha--p', id: 'prot-aus-ident' },
      h('div', { class: 'linha linha--entre' },
        h('div', { class: 'rotulo' }, '1. Identificação da corrida & Dinâmica provável'),
        c.chip('Controle de qualidade (11/11)', prot.consistencia.ok ? 'bom' : 'alerta', prot.consistencia.itens.join(' · '))),
      h('ul', { class: 'motivos pequeno' },
        prot.resumoCorrida.paragrafos.map(function (p) { return h('li', null, p); }),
        prot.dinamica.narrativa.map(function (n) { return h('li', null, h('strong', null, 'Dinâmica: '), n); }),
        prot.dinamica.notaSprint ? h('li', null, h('strong', null, 'Traçado: '), prot.dinamica.notaSprint) : null),
      h('div', { class: 'aviso', style: { 'margin-top': '4px' } },
        h('span', { class: 'aviso__icone', 'aria-hidden': 'true' }, 'i'),
        h('div', { class: 'cresce pilha pilha--p' },
          h('div', null, h('strong', null, 'Ficha × Mercado: '), prot.mercado.resumo),
          prot.mercado.divergencias.length > 1 ? h('div', { class: 'pequeno mudo' }, prot.mercado.divergencias.slice(1).map(function (dv) { return dv.texto; }).join(' ')) : null)),
      prot.resumoCorrida.incertezas.length ? h('div', { class: 'pequeno fraco' }, 'Limitações de comparabilidade: ' + prot.resumoCorrida.incertezas.join(' ')) : null
    );

    // 2. Pilar 1: Análise das Traps (Inside 1–3 | Middle 4–5 | Outside 6–8)
    var blocoTrapsAus = h('div', { class: 'painel pilha', id: 'prot-aus-traps' },
      h('div', { class: 'linha linha--entre' },
        h('div', { class: 'rotulo' }, '2. Pilar 1 — Análise das Traps (Inside 1–3 · Middle 4–5 · Outside 6–8)'),
        h('span', { class: 'fraco pequeno' }, 'preferência medida por tempos + colocações')),
      c.tabela({
        id: 'tab-traps-aus',
        compacta: true,
        colunas: [
          { chave: 'cao', rotulo: 'Participante', celula: function (t) { return c.cao(t.trap, t.nome, t.dogId, { tam: 'p' }); } },
          { chave: 'hoje', rotulo: 'Região hoje', celula: function (t) { return h('span', { class: 'pequeno' }, t.regiaoHoje); } },
          { chave: 'pref', rotulo: 'Preferência histórica', celula: function (t) { return h('span', { class: 'pequeno forte' }, t.preferencia); } },
          { chave: 'hist', rotulo: 'In / Mid / Out', classe: 'num', dica: 'Corridas registradas em Inside (1–3), Middle (4–5) e Outside (6–8)', celula: function (t) {
            return t.regioes.inside.n + ' / ' + t.regioes.middle.n + ' / ' + t.regioes.outside.n;
          } },
          { chave: 'adap', rotulo: 'Adaptação hoje', celula: function (t) {
            if (t.adaptacao === 'favoravel') return c.chip('favorável', 'bom', t.leitura);
            if (t.adaptacao === 'desfavoravel') return c.chip('fora da zona', 'alerta', t.leitura);
            if (t.adaptacao === 'incerta') return c.chip('amostra curta', 'contorno', t.leitura);
            return c.chip('neutra / mantém', 'contorno', t.leitura);
          } }
        ],
        linhas: prot.analiseTraps
      })
    );

    // 3. Pilar 2: Comparação de Tempos × Colocações e Hierarquia Nível 1/2/3
    var nv = prot.resumoCorrida.niveisComparacao;
    var blocoTemposPos = h('div', { class: 'painel pilha pilha--p', id: 'prot-aus-tempos' },
      h('div', { class: 'linha linha--entre' },
        h('div', { class: 'rotulo' }, '3. Pilar 2 — Tempos × Colocações & Comparabilidade'),
        h('span', { class: 'chips' },
          c.chip('Nível 1: ' + nv.n1, nv.n1 >= 5 ? 'bom' : 'contorno', 'Mesma pista e distância'),
          nv.n2 > 0 ? c.chip('Nível 2: ' + nv.n2, 'info', 'Outra pista, mesma distância e geometria') : null,
          nv.n3 > 0 ? c.chip('Nível 3: ' + nv.n3, 'alerta', 'Pista/distância diferentes — cautela') : null)),
      h('ul', { class: 'motivos pequeno' },
        prot.temposColocacoes.destaquesPotencial.map(function (d) {
          return h('li', null, h('strong', null, '★ Potencial superior à colocação: '), d.texto);
        }),
        prot.temposColocacoes.alertasPodioLento.map(function (a) {
          return h('li', null, h('strong', null, '⚠ Colocação em tempo mais fraco: '), a.texto);
        }),
        (!prot.temposColocacoes.destaquesPotencial.length && !prot.temposColocacoes.alertasPodioLento.length)
          ? h('li', null, 'Colocações recentes coerentes com os tempos registrados; nenhum pódio artificialmente lento nem chegada discreta em tempo de vitória detectados na amostra Nível 1.')
          : null)
    );

    // 4. Top 3 previsto + Ordem completa de chegada (1º ao 8º)
    var blocoTop3 = h('div', { class: 'painel pilha', id: 'prot-top3' },
      h('div', { class: 'rotulo' }, '4. Top 3 previsto (Traps + Tempos × Colocações)'),
      prot.top3.map(function (t) {
        return h('div', { class: 'pilha pilha--p', style: { 'padding-bottom': '8px', 'border-bottom': '1px solid var(--borda)' } },
          h('div', { class: 'linha linha--entre' },
            h('span', { class: 'linha', style: { gap: '8px' } },
              h('span', { class: 'forte num' }, t.pos + 'º'),
              c.cao(t.trap, t.nome, t.dogId)),
            h('span', { class: 'num pequeno mudo' }, 'Vitória ' + f.pct(t.pVencer) + ' · Top 3 ' + f.pct(t.pTop3))),
          h('ul', { class: 'motivos pequeno' },
            t.favoraveis.map(function (fv) { return h('li', null, fv); }),
            h('li', null, h('strong', null, 'Principal risco: '), t.riscoPrincipal)));
      })
    );

    var blocoOrdem = h('div', { class: 'painel pilha', id: 'prot-ordem' },
      h('div', { class: 'rotulo' }, '5. Ordem completa de chegada prevista'),
      c.tabela({
        id: 'tab-ordem-prevista',
        compacta: true,
        colunas: [
          { chave: 'pos', rotulo: 'Prev.', classe: 'num', celula: function (o) { return h('span', { class: 'forte' }, o.posPrevista + 'º'); } },
          { chave: 'cao', rotulo: 'Participante', celula: function (o) { return c.cao(o.trap, o.nome, o.dogId, { tam: 'p' }); } },
          { chave: 'proj', rotulo: 'Proj.', classe: 'num', celula: function (o) { return f.tempo(o.muTecnico) + ' s'; } },
          { chave: 'oddM', rotulo: 'Odd', classe: 'num', celula: function (o) { return o.oddMercado ? f.odd(o.oddMercado) : '–'; } },
          { chave: 'leit', rotulo: 'Região · Nível · Ritmo', classe: 'quebra', celula: function (o) { return h('span', { class: 'pequeno mudo' }, o.justificativaCurta); } }
        ],
        linhas: prot.ordemPrevista
      }),
      prot.resumoCorrida.reservas.length ? h('div', { class: 'pequeno mudo' },
        prot.resumoCorrida.reservas.map(function (rv) { return '[Reserva] ' + rv.nome + ': ' + rv.nota; }).join(' ')) : null,
      h('details', { class: 'mais', id: 'det-odds-mercado', open: !!st.verOddsMercado, ontoggle: function (e) { st.verOddsMercado = e.target.open; } },
        h('summary', null, 'Informar odds de vencedor da casa (opcional — leitura separada do mercado)'),
        h('div', { class: 'pilha pilha--p', style: { 'margin-top': '8px' } },
          h('div', { class: 'linha' }, prot.ordemPrevista.slice().sort(function (a, b) { return a.trap - b.trap; }).map(function (o) {
            return c.campo('B' + o.trap + ' ' + o.nome.slice(0, 10), h('input', {
              type: 'text', inputmode: 'decimal', id: 'odd-v-' + o.trap,
              value: st.oddsVencedor[o.trap] || '',
              placeholder: o.oddMercado ? o.oddMercado.toFixed(2) : 'odd',
              style: { width: '74px', 'min-height': '28px', padding: '2px 6px' },
              onchange: function (e) { st.oddsVencedor[o.trap] = e.target.value; G.atualizar(); }
            }));
          })),
          temOddsDigitadas ? h('div', null, c.botao('Limpar odds digitadas', function () { st.oddsVencedor = {}; G.atualizar(); }, { tipo: 'fantasma', pequeno: true, id: 'limpar-odds-v' })) : null))
    );

    // 5. Melhores AVBs Head-to-Head (respondendo às 6 perguntas da Seção 10)
    var blocoAvbs = h('div', { class: 'painel pilha', id: 'prot-avbs' },
      h('div', { class: 'linha linha--entre' },
        h('div', { class: 'rotulo' }, '6. Melhores AVBs / Head-to-Head (por ordem de confiança)'),
        h('span', { class: 'fraco pequeno' }, 'coerentes com Top 3 e ordem prevista')),
      prot.avbs.map(function (av) {
        var chipForca = av.forca === 'forte'
          ? c.chip('confiança alta · ' + f.pct(av.pA), 'bom')
          : av.forca === 'moderada'
            ? c.chip('confiança moderada · ' + f.pct(av.pA), 'info')
            : c.chip('sem vantagem clara (' + f.pct(av.pA) + '×' + f.pct(av.pB) + ')', 'contorno');
        return h('div', { class: 'pilha pilha--p', style: { 'padding-bottom': '10px', 'border-bottom': '1px solid var(--borda)' } },
          h('div', { class: 'linha linha--entre' },
            h('span', { class: 'linha', style: { gap: '6px' } },
              c.cao(av.a.trap, av.a.nome, av.a.dogId, { tam: 'p' }),
              h('span', { class: 'fraco pequeno forte' }, av.recomendado ? 'à frente de' : '×'),
              c.cao(av.b.trap, av.b.nome, av.b.dogId, { tam: 'p' }),
              chipForca,
              av.recomendado ? h('span', { class: 'num fraco pequeno' }, 'odd justa ' + f.odd(av.oddJustaA)) : null),
            c.botao('comparar duelo', function () { selecionarParAvb(st, av.a.trap, av.b.trap, false); G.atualizar(); var el = document.getElementById('confronto'); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); },
              { tipo: 'fantasma', pequeno: true, id: 'prot-avb-' + av.a.trap + '-' + av.b.trap })),
          h('ul', { class: 'motivos pequeno' },
            h('li', null, h('strong', null, 'Adaptação às traps: '), av.adaptacaoTraps),
            h('li', null, h('strong', null, 'Desempenho nos tempos: '), av.vantagemPrincipal),
            h('li', null, h('strong', null, 'Potencial de evolução: '), av.potencialEvolucao),
            h('li', null, h('strong', null, 'Dinâmica da corrida: '), av.influenciaCorrida),
            av.leituraMercadoPar ? h('li', null, h('strong', null, 'Mercado: '), av.leituraMercadoPar) : null,
            h('li', null, h('strong', null, 'Principal risco: '), av.riscoPrincipal)));
      })
    );

    // 6. Riscos/Surpresas + Conclusão de Maior Confiança & Controle de Qualidade (11 itens)
    var blocoConclusaoRiscos = h('div', { class: 'grade-2' },
      h('div', { class: 'painel pilha pilha--p' },
        h('div', { class: 'rotulo' }, '7. Principais riscos e candidatos a surpreender'),
        h('ul', { class: 'motivos pequeno' },
          prot.surpresasERiscos.candidatosSurpresa.map(function (s) {
            return h('li', null, h('strong', null, 'Pode surpreender (#' + s.trap + ' ' + s.nome + '): '), s.motivo);
          }),
          prot.surpresasERiscos.riscoSairTop3.map(function (r) {
            return h('li', null, h('strong', null, 'Atenção no Top 3 (#' + r.trap + ' ' + r.nome + '): '), r.motivo);
          }),
          (!prot.surpresasERiscos.candidatosSurpresa.length && !prot.surpresasERiscos.riscoSairTop3.length)
            ? h('li', null, 'Sem candidato oculto evidente fora os 3 primeiros; principal variável é o contorno da 1ª curva.')
            : null)),
      h('div', { class: 'painel pilha pilha--p' },
        h('div', { class: 'rotulo' }, '8. Conclusão & Escolhas de maior confiança'),
        h('p', { class: 'pequeno' }, h('strong', null, 'Indicação principal: '), prot.conclusao.melhorVencedor),
        prot.conclusao.avbsMaiorConfianca.length ? h('p', { class: 'pequeno' }, h('strong', null, 'Melhores AVBs: '), prot.conclusao.avbsMaiorConfianca.join(' · ')) : null,
        h('p', { class: 'pequeno mudo' }, prot.conclusao.sintese),
        h('details', { class: 'mais', id: 'det-cq-aus', open: !!st.verCqAus, ontoggle: function (e) { st.verCqAus = e.target.open; } },
          h('summary', null, 'Ver as 11 checagens do Controle de Qualidade'),
          h('ul', { class: 'motivos pequeno', style: { 'margin-top': '6px' } },
            prot.consistencia.itens.map(function (it) { return h('li', null, '✓ ' + it); }))))
    );

    // 7. Análise individual completa dos 8 participantes
    var fichasIndividuais = h('details', { class: 'mais painel', id: 'det-fichas-tecnicas', open: !!st.verFichasTecnicas, ontoggle: function (e) { st.verFichasTecnicas = e.target.open; } },
      h('summary', null, 'Ver análise individual completa dos participantes (Inside/Middle/Outside, Níveis 1–3, Splits, Resistência e Categoria)'),
      h('div', { class: 'pilha', style: { 'margin-top': '12px' } },
        prot.participantes.filter(function (p) { return !p.fora; }).map(function (p) {
          return h('div', { class: 'pilha pilha--p', style: { 'padding-bottom': '10px', 'border-bottom': '1px solid var(--borda)' } },
            h('div', { class: 'linha linha--entre' },
              h('span', { class: 'linha', style: { gap: '8px' } },
                c.cao(p.trap, p.nome, p.dogId),
                h('span', { class: 'pequeno mudo' }, p.sexoTxt + (p.idadeMeses ? ' · ' + f.idade(p.idadeMeses) : ''))),
              c.chip(p.posPrevista + 'º previsto', p.posPrevista <= 3 ? 'bom' : 'contorno')),
            c.def([
              ['1. Traps (Inside / Middle / Outside)', p.trapVizinhos.leitura],
              ['2. Tempos × colocações (' + ('Nível ' + p.comparabilidade.nivel) + ')', p.tempos.leitura],
              ['3. Splits e velocidade inicial', p.largada.leitura],
              ['4. Resistência e finalização', p.percurso.leitura],
              ['5. Categoria (complementar)', p.categoria.leitura],
              ['6. Histórico e regularidade', p.regularidade.leitura],
              ['7. Remarks e interferências', p.remarks.leitura],
              ['Limitações explícitas', p.incertezas.length ? p.incertezas.join(' ') : null]
            ]));
        }))
    );

    return c.secao('Protocolo Profissional Austrália — Traps & Tempos × Colocações',
      'pilares: adaptação regional (Inside 1–3, Middle 4–5, Outside 6–8) e qualidade dos tempos frente às colocações',
      blocoIdentDin,
      blocoTrapsAus,
      blocoTemposPos,
      h('div', { class: 'grade-2' }, blocoTop3, blocoOrdem),
      blocoAvbs,
      blocoConclusaoRiscos,
      fichasIndividuais);
  }

  // ---------- protocolo técnico completo (Top 3, dinâmica de vizinhos, curvas/resistência, mercado e AVBs) ----------
  function secaoProtocolo(corrida, prot, st) {
    if (!prot || !prot.ok) return null;
    if (prot.modo === 'AUS') return secaoProtocoloAus(corrida, prot, st);
    st.oddsVencedor = st.oddsVencedor || {};

    // 1. Dinâmica coletiva, mercado e incertezas
    var blocoDinamica = h('div', { class: 'painel pilha pilha--p', id: 'prot-resumo' },
      h('div', { class: 'linha linha--entre' },
        h('div', { class: 'rotulo' }, '1. Resumo técnico e dinâmica da corrida'),
        c.chip('Consistência verificada', prot.consistencia.ok ? 'bom' : 'alerta', prot.consistencia.itens.join(' · '))),
      h('ul', { class: 'motivos' },
        prot.dinamica.narrativa.map(function (n) { return h('li', null, n); }),
        prot.dinamica.notaSprint ? h('li', null, h('strong', null, 'Sprint: '), prot.dinamica.notaSprint) : null),
      h('div', { class: 'aviso', style: { 'margin-top': '4px' } },
        h('span', { class: 'aviso__icone', 'aria-hidden': 'true' }, 'i'),
        h('div', { class: 'cresce pilha pilha--p' },
          h('div', null, h('strong', null, 'Ficha × Mercado: '), prot.mercado.resumo),
          prot.mercado.divergencias.length > 1 ? h('div', { class: 'pequeno mudo' }, prot.mercado.divergencias.slice(1).map(function (dv) { return dv.texto; }).join(' ')) : null)),
      prot.resumoCorrida.incertezas.length ? h('div', { class: 'pequeno fraco' }, 'Limites explícitos dos dados: ' + prot.resumoCorrida.incertezas.join(' ')) : null
    );

    // 2. Top 3 fundamentado + Ordem completa prevista (e entrada opcional de odds de mercado)
    var blocoTop3 = h('div', { class: 'painel pilha', id: 'prot-top3' },
      h('div', { class: 'rotulo' }, '2. Top 3 previsto (com fatores e risco)'),
      prot.top3.map(function (t) {
        return h('div', { class: 'pilha pilha--p', style: { 'padding-bottom': '8px', 'border-bottom': '1px solid var(--borda)' } },
          h('div', { class: 'linha linha--entre' },
            h('span', { class: 'linha', style: { gap: '8px' } },
              h('span', { class: 'forte num' }, t.pos + 'º'),
              c.cao(t.trap, t.nome, t.dogId)),
            h('span', { class: 'num pequeno mudo' }, 'Top 3 ' + f.pct(t.pTop3) + ' · Vencer ' + f.pct(t.pVencer))),
          h('ul', { class: 'motivos pequeno' },
            t.favoraveis.map(function (fv) { return h('li', null, fv); }),
            h('li', null, h('strong', null, 'Risco principal: '), t.riscoPrincipal)));
      })
    );

    var temOddsDigitadas = Object.keys(st.oddsVencedor).some(function (k) { return !!st.oddsVencedor[k]; });
    var blocoOrdem = h('div', { class: 'painel pilha', id: 'prot-ordem' },
      h('div', { class: 'rotulo' }, '3. Ordem completa prevista'),
      c.tabela({
        id: 'tab-ordem-prevista',
        compacta: true,
        colunas: [
          { chave: 'pos', rotulo: 'Prev.', classe: 'num', celula: function (o) { return h('span', { class: 'forte' }, o.posPrevista + 'º'); } },
          { chave: 'cao', rotulo: 'Participante', celula: function (o) { return c.cao(o.trap, o.nome, o.dogId, { tam: 'p' }); } },
          { chave: 'proj', rotulo: 'Proj.', classe: 'num', dica: 'Tempo técnico projetado já considerando dinâmica de vizinhos e ritmo', celula: function (o) { return f.tempo(o.muTecnico) + ' s'; } },
          { chave: 'oddM', rotulo: 'Odd merc.', classe: 'num', celula: function (o) { return o.oddMercado ? f.odd(o.oddMercado) : '–'; } },
          { chave: 'leit', rotulo: 'Sustentação', classe: 'quebra', celula: function (o) { return h('span', { class: 'pequeno mudo' }, o.justificativaCurta); } }
        ],
        linhas: prot.ordemPrevista
      }),
      prot.resumoCorrida.reservas.length ? h('div', { class: 'pequeno mudo' },
        prot.resumoCorrida.reservas.map(function (rv) { return '[Reserva] ' + rv.nome + ': ' + rv.nota; }).join(' ')) : null,
      h('details', { class: 'mais', id: 'det-odds-mercado', open: !!st.verOddsMercado, ontoggle: function (e) { st.verOddsMercado = e.target.open; } },
        h('summary', null, 'Informar odds de vencedor da casa (opcional, para comparar ficha × mercado)'),
        h('div', { class: 'pilha pilha--p', style: { 'margin-top': '8px' } },
          h('div', { class: 'linha' }, prot.ordemPrevista.slice().sort(function (a, b) { return a.trap - b.trap; }).map(function (o) {
            return c.campo('T' + o.trap + ' ' + o.nome.slice(0, 10), h('input', {
              type: 'text', inputmode: 'decimal', id: 'odd-v-' + o.trap,
              value: st.oddsVencedor[o.trap] || '',
              placeholder: o.oddMercado ? o.oddMercado.toFixed(2) : 'odd',
              style: { width: '74px', 'min-height': '28px', padding: '2px 6px' },
              onchange: function (e) { st.oddsVencedor[o.trap] = e.target.value; G.atualizar(); }
            }));
          })),
          temOddsDigitadas ? h('div', null, c.botao('Limpar odds digitadas', function () { st.oddsVencedor = {}; G.atualizar(); }, { tipo: 'fantasma', pequeno: true, id: 'limpar-odds-v' })) : null))
    );

    // 3. Melhores AVBs pelo protocolo (do mais forte ao mais equilibrado)
    var blocoAvbs = h('div', { class: 'painel pilha', id: 'prot-avbs' },
      h('div', { class: 'linha linha--entre' },
        h('div', { class: 'rotulo' }, '4. Melhores AVBs técnicos (do mais forte ao mais equilibrado)'),
        h('span', { class: 'fraco pequeno' }, '100% alinhados com a ordem completa prevista')),
      prot.avbs.map(function (av) {
        var chipForca = av.forca === 'forte'
          ? c.chip('vantagem clara · ' + f.pct(av.pA), 'bom')
          : av.forca === 'moderada'
            ? c.chip('vantagem moderada · ' + f.pct(av.pA), 'info')
            : c.chip('sem vantagem clara (' + f.pct(av.pA) + '×' + f.pct(av.pB) + ')', 'contorno');
        return h('div', { class: 'pilha pilha--p', style: { 'padding-bottom': '10px', 'border-bottom': '1px solid var(--borda)' } },
          h('div', { class: 'linha linha--entre' },
            h('span', { class: 'linha', style: { gap: '6px' } },
              c.cao(av.a.trap, av.a.nome, av.a.dogId, { tam: 'p' }),
              h('span', { class: 'fraco pequeno forte' }, av.recomendado ? 'à frente de' : '×'),
              c.cao(av.b.trap, av.b.nome, av.b.dogId, { tam: 'p' }),
              chipForca,
              av.recomendado ? h('span', { class: 'num fraco pequeno' }, 'odd justa ' + f.odd(av.oddJustaA)) : null),
            c.botao('comparar duelo', function () { selecionarParAvb(st, av.a.trap, av.b.trap, false); G.atualizar(); var el = document.getElementById('confronto'); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); },
              { tipo: 'fantasma', pequeno: true, id: 'prot-avb-' + av.a.trap + '-' + av.b.trap })),
          h('ul', { class: 'motivos pequeno' },
            h('li', null, h('strong', null, 'Vantagem: '), av.vantagemPrincipal),
            h('li', null, h('strong', null, 'Traps, splits e terceiros: '), av.influenciaCorrida),
            av.notaSexo ? h('li', null, h('strong', null, 'Macho × fêmea: '), av.notaSexo) : null,
            av.leituraMercadoPar ? h('li', null, h('strong', null, 'Mercado: '), av.leituraMercadoPar) : null,
            h('li', null, h('strong', null, 'Risco relevante: '), av.riscoPrincipal)));
      })
    );

    // 4. Riscos, possíveis surpresas e checagem de consistência
    var blocoRiscosConsist = h('div', { class: 'grade-2' },
      h('div', { class: 'painel pilha pilha--p' },
        h('div', { class: 'rotulo' }, '5. Principais riscos e possíveis surpresas'),
        h('ul', { class: 'motivos pequeno' },
          prot.surpresasERiscos.candidatosSurpresa.map(function (s) {
            return h('li', null, h('strong', null, 'Pode surpreender (#' + s.trap + ' ' + s.nome + '): '), s.motivo);
          }),
          prot.surpresasERiscos.riscoSairTop3.map(function (r) {
            return h('li', null, h('strong', null, 'Atenção no Top 3 (#' + r.trap + ' ' + r.nome + '): '), r.motivo);
          }),
          (!prot.surpresasERiscos.candidatosSurpresa.length && !prot.surpresasERiscos.riscoSairTop3.length)
            ? h('li', null, 'Sem candidato óbvio de zebra oculta além da variação normal de largada e trânsito na 1ª curva.')
            : null)),
      h('div', { class: 'painel pilha pilha--p' },
        h('div', { class: 'rotulo' }, '6. Checagem de consistência'),
        h('ul', { class: 'motivos pequeno' },
          prot.consistencia.itens.map(function (it) { return h('li', null, '✓ ' + it); }),
          prot.consistencia.excecoesExplicadas.map(function (ex) { return h('li', null, ex); })))
    );

    // 5. Avaliação individual expansível dos 6 cães (os 9 critérios da Seção 2 do protocolo)
    var fichasIndividuais = h('details', { class: 'mais painel', id: 'det-fichas-tecnicas', open: !!st.verFichasTecnicas, ontoggle: function (e) { st.verFichasTecnicas = e.target.open; } },
      h('summary', null, 'Ver leitura técnica individual completa de cada galgo (categoria, curvas, resistência, vizinhos e remarks)'),
      h('div', { class: 'pilha', style: { 'margin-top': '12px' } },
        prot.participantes.filter(function (p) { return !p.fora; }).map(function (p) {
          return h('div', { class: 'pilha pilha--p', style: { 'padding-bottom': '10px', 'border-bottom': '1px solid var(--borda)' } },
            h('div', { class: 'linha linha--entre' },
              h('span', { class: 'linha', style: { gap: '8px' } },
                c.cao(p.trap, p.nome, p.dogId),
                h('span', { class: 'pequeno mudo' }, p.sexoTxt + (p.idadeMeses ? ' · ' + f.idade(p.idadeMeses) : ''))),
              c.chip(p.posPrevista + 'º previsto', p.posPrevista <= 3 ? 'bom' : 'contorno')),
            c.def([
              ['Categoria e classe', p.categoria.leitura],
              ['Tempos comparáveis', p.tempos.leitura],
              ['Split e largada', p.largada.leitura],
              ['Curvas e resistência', p.percurso.leitura],
              ['Trap e vizinhos', p.trapVizinhos.leitura],
              ['Remarks verificados', p.remarks.leitura],
              ['Incertezas explícitas', p.incertezas.length ? p.incertezas.join(' ') : null]
            ]));
        }))
    );

    var tcUk = prot.temposColocacoes;
    var blocoTemposUk = tcUk && (tcUk.destaquesPotencial.length || tcUk.alertasPodioLento.length || tcUk.alertasPicoIsolado.length)
      ? h('div', { class: 'painel pilha pilha--p', id: 'prot-uk-tempos-coloc' },
          h('div', { class: 'linha linha--entre' },
            h('div', { class: 'rotulo' }, 'Destaques de Tempos × Colocações (UK)'),
            h('span', { class: 'fraco pequeno' }, 'tempo avaliado em relação à colocação, sem olhar posição isolada')),
          h('ul', { class: 'motivos pequeno' },
            tcUk.destaquesPotencial.map(function (d) { return h('li', null, h('strong', null, '★ Potencial cronométrico: '), d.texto); }),
            tcUk.alertasPodioLento.map(function (a) { return h('li', null, h('strong', null, '⚠ Pódio em tempo mais lento: '), a.texto); }),
            tcUk.alertasPicoIsolado.map(function (p) { return h('li', null, h('strong', null, 'i Pico isolado vs habitual: '), p.texto); })))
      : null;

    return c.secao('Protocolo técnico — Top 3, dinâmica e AVBs',
      'análise da corrida como um conjunto (fatos da ficha × inferências × incertezas)',
      blocoDinamica,
      blocoTemposUk,
      h('div', { class: 'grade-2' }, blocoTop3, blocoOrdem),
      blocoAvbs,
      blocoRiscosConsist,
      fichasIndividuais);
  }

  // ---------- resultado ----------
  function blocoResultado(corrida, analise, prot) {
    var r = G.banco.resultado(corrida.id);
    if (!r || !r.ordem || !r.ordem.length) return null;
    var prev = (prot && prot.ok && prot.ordemPrevista[0]) ? prot.ordemPrevista[0].trap : (analise && analise.ok ? analise.ranking[0] : null);
    var venc = r.ordem.filter(function (o) { return o.pos === 1; })[0];
    var placar = null;
    try { placar = analise && analise.ok ? G.motor.placar([{ corrida: corrida, analise: analise, resultado: r }]) : null; } catch (e) { placar = null; }
    var posRev = prot && prot.posCorrida ? prot.posCorrida : null;
    return c.secao('Resultado', [r.completo ? null : 'só os três primeiros', r.tempoVenc ? 'tempo do vencedor ' + f.tempo(r.tempoVenc) : null, r.going !== null && r.going !== undefined ? 'going ' + (r.going === 0 ? 'N' : (r.going > 0 ? '+' : '') + r.going) : null].filter(Boolean).join(' · ') || null,
      prev && venc ? c.aviso(prev === venc.trap ? 'bom' : 'alerta', prev === venc.trap ? 'O 1º previsto venceu a corrida. ' : 'O 1º previsto não venceu a corrida. ',
        posRev ? 'Top 3 previsto acertou ' + posRev.acertosTop3 + ' de 3 no pódio' + (posRev.avbsAvaliados ? ' · AVBs sustentados: ' + posRev.avbsCertos + ' de ' + posRev.avbsAvaliados + ' certos.' : '.')
               : (placar && placar.pares.de ? 'Confrontos A × B certos nesta corrida: ' + placar.pares.acertos + ' de ' + placar.pares.de + '.' : null)) : null,
      posRev && (posRev.bemAvaliado.length || posRev.ponderadoDiferente.length) ? h('div', { class: 'painel grade-2' },
        h('div', { class: 'pilha pilha--p' },
          h('div', { class: 'rotulo' }, 'O que foi bem avaliado antes da largada'),
          posRev.bemAvaliado.length ? h('ul', { class: 'motivos pequeno' }, posRev.bemAvaliado.map(function (b) { return h('li', null, b); })) : h('p', { class: 'mudo pequeno' }, 'Desfecho divergente da leitura prévia.')),
        h('div', { class: 'pilha pilha--p' },
          h('div', { class: 'rotulo' }, 'O que pesou diferente na pista real'),
          posRev.ponderadoDiferente.length ? h('ul', { class: 'motivos pequeno' }, posRev.ponderadoDiferente.map(function (p) { return h('li', null, p); })) : h('p', { class: 'mudo pequeno' }, 'Ordem do pódio compatível com o cenário projetado.'))) : null,
      c.tabela({
        id: 'tab-resultado', compacta: true,
        colunas: [
          { chave: 'pos', rotulo: 'Pos', classe: 'num', celula: function (o) { return o.naoCorreu ? 'NR' : o.pos ? o.pos + 'º' : '–'; } },
          { chave: 'cao', rotulo: 'Galgo', celula: function (o) { return c.cao(o.trap, o.nome, o.dogId); } },
          { chave: 'dif', rotulo: 'Dif', classe: 'num', celula: function (o) { return o.corposTxt || '–'; } },
          { chave: 'calc', rotulo: 'T.calc', classe: 'num', celula: function (o) { return f.tempo(o.calc); } },
          { chave: 'sp', rotulo: 'SP', classe: 'num', celula: function (o) { return o.sp || '–'; } },
          { chave: 'obs', rotulo: 'Como correu', classe: 'quebra', celula: function (o) { return o.obsAbrev ? c.obs(o.obsAbrev) : (o.obs || '–'); } }
        ],
        linhas: r.ordem
      }),
      r.naoCorreram && r.naoCorreram.length ? h('p', { class: 'mudo pequeno' }, 'Não correram: ', r.naoCorreram.map(function (n) { return n.nome || ('trap ' + n.trap); }).join(', '), '.') : null,
      r.completo ? null : h('div', { class: 'linha' }, h('span', { class: 'mudo pequeno' }, 'Este resultado veio da página da reunião, que só traz os três primeiros. Para a ordem completa, tempos e observações:'), linkResultadoSite(corrida, 'Abrir o resultado no site')),
      (r.forecast || r.tricast) ? h('p', { class: 'mudo pequeno' },
        r.forecast ? 'Forecast ' + r.forecast.traps.join('-') + ': ' + (corrida.pais === 'IRE' ? '€' : '£') + r.forecast.valor + '  ' : null,
        r.tricast ? 'Tricast ' + r.tricast.traps.join('-') + ': ' + (corrida.pais === 'IRE' ? '€' : '£') + r.tricast.valor : null) : null);
  }

  // ---------- render ----------
  function render(ctx) {
    var corrida = G.banco.corrida(ctx.args[0]);
    if (!corrida) {
      return { titulo: 'Corrida não encontrada', corpo: c.vazio('Esta corrida não está no painel', 'Ela pode ter sido apagada, ou o endereço está incompleto.', h('a', { class: 'btn btn--primario', href: G.url('corridas') }, 'Ver as corridas')) };
    }
    var st = G.ui('corrida:' + corrida.id, {
      fora: [], a: null, b: null, oddA: '', oddB: '', abasAvb: [], abaAvbIdx: 0, ladoALado: false,
      fPista: false, fDist: false, fCat: false, fTrap: false, fLim: '6',
      oddsVencedor: {}, verOddsMercado: false, verFichasTecnicas: false, verFatores: false, verProtTemposAb: false
    });
    var chaveParUrl = (ctx.consulta.a && ctx.consulta.b) ? (ctx.consulta.a + '-' + ctx.consulta.b) : '';
    if (chaveParUrl && st.lidoDaUrl !== chaveParUrl) {
      selecionarParAvb(st, Number(ctx.consulta.a), Number(ctx.consulta.b), false);
      st.lidoDaUrl = chaveParUrl;
    }
    var analise = G.banco.analise(corrida.id, { fora: st.fora });
    var prot = analise && analise.ok && G.banco.protocolo ? G.banco.protocolo(corrida.id, {
      fora: st.fora,
      oddsVencedor: st.oddsVencedor || {},
      parSelecionado: st.a && st.b ? { a: st.a, b: st.b, oddA: st.oddA, oddB: st.oddB } : null
    }) : null;
    var viz = vizinhas(corrida);
    var urlAoVivo = './ao-vivo.html' + (corrida.pais ? '?pais=' + encodeURIComponent(corrida.pais) + (corrida.pista ? '&pista=' + encodeURIComponent(corrida.pista) : '') : '');
    var analytics = prot && prot.analytics ? prot.analytics : null;
    var protHp = prot && prot.protocoloHp ? prot.protocoloHp : null;
    var acoes = [
      viz.anterior ? h('a', { class: 'btn', href: G.url('corrida', viz.anterior.id), title: 'Corrida anterior desta reunião' }, '← ' + (viz.anterior.hora || '')) : null,
      viz.proxima ? h('a', { class: 'btn', href: G.url('corrida', viz.proxima.id), title: 'Próxima corrida desta reunião' }, (viz.proxima.hora || '') + ' →') : null,
      protHp ? c.botao('Copiar Análise HP (UK/IE)', function () { copiarTexto(protHp.textoFormatado); }, { tipo: 'primario', id: 'copiar-protocolo-hp', titulo: 'Copia a análise técnica completa de Handicap (HP — 10 seções obrigatórias)' }) : null,
      analytics ? c.botao('Copiar Greyhounds Analytics (A–G)', function () { copiarTexto(analytics.textoFormatado); }, { tipo: protHp ? undefined : 'primario', id: 'copiar-analytics', titulo: 'Copia o relatório completo no formato obrigatório A–G do Método Greyhounds Analytics' }) : null,
      prot && prot.ok ? c.botao('Copiar protocolo técnico', function () { copiarTexto(prot.textoFormatado); }, { id: 'copiar-analise', titulo: 'Copia o parecer técnico detalhado em texto pronto para enviar' }) : null,
      h('a', { class: 'btn', href: urlAoVivo, target: '_blank', rel: 'noopener', title: 'Abre a transmissão ao vivo em outra página fora do painel' }, 'Ao vivo ↗'),
      linkSite(corrida, 'form', 'Abrir no site'),
      corrida.inicio && corrida.inicio < Date.now() - 5 * 60000 && !(G.banco.resultado(corrida.id) || {}).completo ? linkResultadoSite(corrida, 'Resultado no site') : null
    ];
    var nomePista = corrida.pista || 'Pista';
    var titulo = nomePista + ' · ' + (corrida.numero ? 'Corrida ' + corrida.numero : corrida.titulo || 'Corrida') + ' · ' + f.hora(corrida.inicio);
    var migalha = [h('a', { href: G.url('corridas') + (corrida.data ? '?data=' + encodeURIComponent(corrida.data) : '') }, corrida.data ? 'Corridas de ' + f.data(corrida.data) : 'Corridas'), ' · ', nomePista];
    var corpo = [fatos(corrida, analise)];

    if (!analise || !analise.ok) {
      corpo.push(c.vazio('Falta a forma dos galgos desta corrida',
        'O painel já conhece a corrida, mas ainda não recebeu a aba Form, que traz as últimas corridas de cada galgo. Com a captura ligada, abra a aba Form desta corrida no site e a análise aparece aqui na hora.',
        linkSite(corrida, 'form', 'Abrir a aba Form no site', true), h('a', { class: 'btn', href: G.url('dados') }, 'Como ligar a captura')));
      if (corrida.corredores && corrida.corredores.length) {
        corpo.push(c.secao('Galgos inscritos', null, c.tabela({
          id: 'tab-inscritos', compacta: true,
          colunas: [
            { chave: 'cao', rotulo: 'Galgo', celula: function (x) { return c.cao(x.trap, x.nome || 'Trap vago', x.dogId); } },
            corrida.handicap ? { chave: 'hp', rotulo: 'Marca HP', classe: 'num', celula: function (x) {
              return typeof x.handicapM === 'number' && isFinite(x.handicapM) ? (x.handicapM === 0 ? 'Scr' : ('R' + x.handicapM + 'm')) : '–';
            } } : null,
            { chave: 'tr', rotulo: 'Treinador', celula: function (x) { return x.treinador || '–'; } },
            { chave: 'sp', rotulo: 'SP previsto', classe: 'num', celula: function (x) { return x.spPrev || '–'; } },
            { chave: 'prev', rotulo: 'Tempo previsto (RP)', classe: 'num', celula: function (x) { return f.tempo(x.previsaoRP); } },
            { chave: 'com', rotulo: 'Comentário do Racing Post', classe: 'quebra', celula: function (x) { return x.comentario || '–'; } }
          ].filter(Boolean),
          linhas: corrida.corredores
        })));
      }
      corpo.push(blocoResultado(corrida, null));
      return { titulo: titulo, migalha: migalha, acoes: acoes, corpo: corpo };
    }

    var conf = analise.confianca || {};
    var ROTULO_CONF = { alta: 'Confiança alta', media: 'Confiança média', baixa: 'Confiança baixa' };
    corpo.push(h('div', { class: 'linha' },
      c.chip(ROTULO_CONF[conf.nivel] || 'Confiança', conf.nivel === 'alta' ? 'bom' : conf.nivel === 'baixa' ? 'serio' : 'alerta', (conf.motivos || []).join(' · ')),
      (analise.avisos || []).map(function (a) { return h('span', { class: 'mudo pequeno' }, a); })));
    if (conf.nivel === 'baixa' && conf.motivos && conf.motivos.length) corpo.push(c.aviso('alerta', h('strong', null, 'Leia com cuidado: '), conf.motivos.join('; ') + '.'));

    corpo.push(c.secao('Ranking', 'do mais provável vencedor ao menos provável', tabelaRanking(corrida, analise, st)));
    if (protHp) {
      corpo.push(secaoProtocoloHp(corrida, prot, st));
    }
    corpo.push(secaoMetodoAnalytics(corrida, prot, st));
    corpo.push(h('details', { class: 'mais painel', id: 'det-prot-completo', open: !!st.verProtCompleto, ontoggle: function (e) { st.verProtCompleto = e.target.open; } },
      h('summary', null, 'Ver detalhamento expandido do Protocolo Técnico (fichas individuais, controle de qualidade e mercado)'),
      h('div', { class: 'pilha', style: { 'margin-top': '12px' } }, secaoProtocolo(corrida, prot, st))));
    corpo.push(c.secao('Confrontos A × B', 'quem chega na frente de quem',
      h('div', { class: 'grade-2' }, matriz(analise, st), melhores(analise, st)),
      confronto(corrida, analise, st)));
    corpo.push(h('div', { class: 'grade-2' },
      h('div', { class: 'painel' }, graficoTempos(analise)),
      h('div', { class: 'secao' }, h('div', { class: 'secao__cab' }, h('h2', null, 'Largada e primeira curva'), h('span', { class: 'mudo' }, 'retrospecto recente; quem lidera na primeira curva vence perto de metade das vezes')), tabelaRitmo(analise))));
    corpo.push(blocoResultado(corrida, analise, prot));
    corpo.push(secaoForma(corrida, analise, st));
    var stats = tabelaStats(corrida, analise);
    if (stats) corpo.push(c.secao('Retrospecto no site', null, stats));
    corpo.push(h('p', { class: 'fraco pequeno' }, 'As chances vêm de um modelo estatístico sobre tempos passados. Corrida de galgo tem trânsito, tropeços e dias ruins: nenhuma chance aqui é garantia. Aposte só o que pode perder.'));
    return { titulo: titulo, migalha: migalha, acoes: acoes, corpo: corrida.pais === 'AUS' ? h('div', { class: 'pilha aus-corrida' }, corpo) : corpo };
  }

  G.registrar('corrida', { titulo: 'Corrida', grupo: 'corridas', render: render });
})(window.G);
