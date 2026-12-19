// Estimativa de custo das 14 opções de obra e do serviço avulso.
// Não lê arquivos: recebe os dados prontos (funciona no navegador e no Node).
// Valores em centavos (inteiros). Toda linha vem de uma composição oficial do SINAPI.
//
//   const est = criarEstimador({ opcoes, avulsos, sinapi, casa, obras, cobertura });
//   est.estimar({ opcao: 'casa', uf: 'GO', entradas: { area: 70 }, respostas: { padrao: 'medio' } });

// ---------- conta segura (sem eval) ----------
const FUNCOES = { sqrt: Math.sqrt, max: Math.max, min: Math.min, ceil: Math.ceil, floor: Math.floor, round: Math.round };

export function avaliar(expr, vars) {
  const s = String(expr);
  let i = 0;
  const pula = () => { while (s[i] === ' ') i++; };
  const erro = (m) => { throw new Error(`conta "${s}": ${m}`); };
  function soma() {
    let v = produto();
    for (;;) {
      pula();
      if (s[i] === '+') { i++; v += produto(); } else if (s[i] === '-') { i++; v -= produto(); } else return v;
    }
  }
  function produto() {
    let v = fator();
    for (;;) {
      pula();
      if (s[i] === '*') { i++; v *= fator(); } else if (s[i] === '/') { i++; v /= fator(); } else return v;
    }
  }
  function fator() {
    pula();
    if (s[i] === '-') { i++; return -fator(); }
    if (s[i] === '(') { i++; const v = soma(); pula(); if (s[i] !== ')') erro('falta )'); i++; return v; }
    const num = /^\d+(\.\d+)?/.exec(s.slice(i));
    if (num) { i += num[0].length; return Number(num[0]); }
    const nome = /^[a-zA-Z_]\w*/.exec(s.slice(i));
    if (!nome) erro(`não entendi na posição ${i}`);
    i += nome[0].length;
    pula();
    if (s[i] === '(') {
      const f = Object.hasOwn(FUNCOES, nome[0]) ? FUNCOES[nome[0]] : null;
      if (!f) erro(`função desconhecida ${nome[0]}`);
      i++;
      const args = [soma()];
      pula();
      while (s[i] === ',') { i++; args.push(soma()); pula(); }
      if (s[i] !== ')') erro('falta )');
      i++;
      return f(...args);
    }
    if (!Object.hasOwn(vars, nome[0])) erro(`não sei quanto vale ${nome[0]}`);
    return Number(vars[nome[0]]);
  }
  const v = soma();
  pula();
  if (i < s.length) erro(`sobrou "${s.slice(i)}"`);
  if (!Number.isFinite(v)) erro('resultado não é número');
  return v;
}

const quadratura = (lista) => Math.sqrt(lista.reduce((a, x) => a + x * x, 0));
const mediana = (l) => { const o = [...l].sort((a, b) => a - b); const m = o.length >> 1; return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2; };
const NIVEIS = [[90, 'alta', 'Estimativa afinada'], [60, 'media', 'Estimativa boa'], [0, 'baixa', 'Estimativa inicial']];
const proprio = (obj, k) => typeof k === 'string' && Object.hasOwn(obj, k);
const ehObjeto = (x) => x != null && typeof x === 'object' && !Array.isArray(x);
// número escrito do jeito brasileiro: 1,4 (nunca 1.4)
const br = (n) => String(Math.round(n * 1000) / 1000).replace('.', ',');
const licitacoes = (n) => (n === 1 ? '1 licitação real' : `${n} licitações reais`);
// Só aceita número de verdade ou texto decimal ("70", "70,5", "70.5"). Lista, hexadecimal e "1e2" ficam de fora.
function numero(v, nome) {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && /^\s*-?\d+([.,]\d+)?\s*$/.test(v)) return Number(v.trim().replace(',', '.'));
  throw new Error(`${nome} precisa ser número (exemplo: 70 ou 70,5)`);
}
// Margem para baixo como fator (nunca chega a zero): cada margem a vira (1 - a) e as folgas se juntam
// em quadratura no logaritmo. Com uma margem só, o fator é exatamente 1 - a.
const fatorAbaixo = (lista) => Math.exp(-quadratura(lista.map((a) => Math.log(1 - Math.min(Math.max(a, 0), 0.99)))));

export function criarEstimador({ opcoes, avulsos, sinapi, casa, obras, cobertura, reais = { itens: {} } }) {
  const UFS = sinapi.ufs;
  const comp = sinapi.composicoes;
  const BDI = { prov: obras.bdi.mediana / 100, min: obras.bdi.min / 100, max: obras.bdi.max / 100, n: obras.bdi.n };
  const ADM = casa.administracaoLocal.percentual / 100;
  const opcaoPorId = new Map(opcoes.opcoes.map((o) => [o.id, o]));
  const acharOpcao = (id) => {
    const op = typeof id === 'string' ? opcaoPorId.get(id) : null;
    if (!op) throw new Error(`opção ${String(id)} não existe`);
    return op;
  };
  const acharUf = (uf) => {
    const u = typeof uf === 'string' ? uf.trim().toUpperCase() : '';
    if (!UFS.includes(u)) throw new Error(`estado ${String(uf)} não existe`);
    return u;
  };

  // ---------- preços ----------
  // Código "R:nome": item sem preço no SINAPI (poço, caixa d'água metálica, energia solar), com o preço
  // medido em licitações reais (dados/precos-reais.json). O valor guardado já tem BDI; aqui ele vira
  // custo direto para o BDI do motor voltar ao mesmo valor. Preço nacional: não muda por estado.
  const real = (cod) => {
    const it = reais.itens[cod.slice(2)];
    if (!it) throw new Error(`item ${cod} fora de precos-reais.json`);
    return it;
  };
  function preco(cod, uf) {
    if (cod.startsWith('R:')) return { v: real(cod).valor / (1 + BDI.prov), faltou: false };
    const c = comp[cod];
    if (!c) throw new Error(`código ${cod} fora da tabela`);
    const v = c.c[UFS.indexOf(uf)];
    if (v != null) return { v, faltou: false };
    return { v: Math.round(mediana(c.c.filter((x) => x != null))), faltou: true };
  }
  function valorLinha(l, uf) {
    if (l.precoCentavosMG != null) {
      return { unit: Math.round(l.precoCentavosMG * sinapi.fatorEstadoPlanilha.valor[uf]), faltou: false, planilha: true };
    }
    const p = preco(l.cod, uf);
    // fator medido em licitações reais (ex.: kg de estrutura de galpão), sempre com a explicação na linha
    const f = l.fatorMedido ? l.fatorMedido.fator : 1;
    return { unit: p.v == null ? p.v : Math.round(p.v * f), faltou: p.faltou, planilha: false };
  }
  function linhaNova(cod, qtd, etapa, extra = {}) {
    if (cod.startsWith('R:')) { const it = real(cod); return { cod, qtd, etapa, un: it.un, desc: it.desc, origem: 'real', ...extra }; }
    const c = comp[cod];
    if (!c) throw new Error(`código ${cod} fora da tabela`);
    return { cod, qtd, etapa, un: c.un, desc: c.desc, origem: 'sinapi', ...extra };
  }
  const textoFator = (f) => (f.transicao
    ? ` × ${br(f.fator)} (ajuste de lote pequeno medido em ${licitacoes(f.n)}, diminuindo aos poucos acima de ${f.transicao})`
    : ` × ${br(f.fator)} medido em ${licitacoes(f.n)}`);
  function fonteDaLinha(l, v, uf) {
    const fm = l.fatorMedido ? textoFator(l.fatorMedido) : '';
    if (l.cod.startsWith('R:')) return `medido em ${licitacoes(real(l.cod).n)} (PNCP), preço nacional${fm}`;
    if (v.planilha) return 'planilha da obra de referência, corrigida para o estado';
    return `SINAPI ${sinapi.mes} ${uf}${v.faltou ? ' (sem preço no estado: mediana do país)' : ''}${fm}`;
  }

  // ---------- perguntas ----------
  function perguntasDe(op) {
    return op.perguntas.map((p) => {
      if (!p.ref) return p;
      const [o, id] = p.ref.split('.');
      const achada = opcaoPorId.get(o).perguntas.find((x) => x.id === id);
      if (!achada) throw new Error(`pergunta ${p.ref} não existe`);
      return achada;
    });
  }
  // Pergunta (ou medida) que depende de outra (campo "so") só vale quando a outra está com uma das respostas pedidas.
  function ativa(p, escolha) {
    if (!p.so) return true;
    return Object.entries(p.so).every(([q, ids]) => escolha[q] && ids.includes(escolha[q].id));
  }
  // a pessoa precisa responder antes de o valor do meio valer: marcada como obrigatória ou sem resposta padrão
  const precisaResponder = (p) => !!p.obrigatoria || p.padrao == null;

  // opção que só vale a partir de uma área (ex.: reforma completa = casa inteira)
  const cabe = (o, ent) => !o.areaMin || (ent.area ?? Infinity) >= o.areaMin;

  // conta da cobertura do galpão: a mesma para vários cenários, guardada para não refazer
  const memoCobertura = new Map();
  function coberturaGuardada(args) {
    const chave = JSON.stringify(args);
    if (!memoCobertura.has(chave)) {
      if (memoCobertura.size > 400) memoCobertura.clear();
      let r = null;
      try { r = cobertura(args); } catch (erro) { /* esse sistema não fecha neste vão */ }
      memoCobertura.set(chave, r);
    }
    return memoCobertura.get(chave);
  }

  // ---------- montar a lista de serviços ----------
  function montar(op, ent, escolha) {
    // pavimentos vale 1 em toda opção que usa a pergunta de telhado da casa (ampliação, telhado)
    const ctx = { pavimentos: 1, ...(op.variaveis || {}), ...ent };
    const avisos = [];
    const ativas = [];
    const vistas = {};
    for (const p of perguntasDe(op)) {
      if (!escolha[p.id] || !ativa(p, vistas)) continue;
      vistas[p.id] = escolha[p.id];
      ativas.push(p);
    }
    for (const p of ativas) for (const ef of escolha[p.id].efeitos) if (ef.tipo === 'variavel') ctx[ef.nome] = ef.valor;
    for (const [k, expr] of Object.entries(op.contas || {})) ctx[k] = avaliar(expr, ctx);

    let linhas = [];
    const b = op.base;
    if (b.tipo === 'casa-referencia') {
      for (const l of casa.linhas) {
        if (b.regras && !b.regras.includes(l.regra)) continue;
        if ((b.etapas || b.cods) && !((b.etapas || []).includes(l.etapa) || (b.cods || []).includes(l.cod))) continue;
        const mult = l.regra === 'm2' ? ctx.area : l.regra === 'banheiro' ? (ctx.banheiros ?? 1) : 1;
        linhas.push({ ...l, qtd: l.qtd * mult });
      }
    } else if (b.tipo === 'galpao') {
      if (!cobertura) throw new Error('galpão precisa do motor de cobertura');
      const t = escolha.telha;
      // só pórtico ou treliça: as telhas oficiais são para telhado de até 2 águas (nunca arco)
      let r = null;
      for (const sistema of op.sistemas || ['portico', 'trelica']) {
        const x = coberturaGuardada({ largura: ctx.largura, comprimento: ctx.comprimento, alturaPilar: ctx.alturaPilar ?? 5, telha: t.id, sistema });
        if (x && (!r || x.totais.kg_aco_estrutura < r.totais.kg_aco_estrutura)) r = x;
      }
      if (!r) throw new Error('galpão: nenhum sistema (pórtico ou treliça) fecha com essas medidas');
      const kgTesoura = sinapi.acoKgPorTesoura['92620'];
      const med = op.medido || {};
      const fm = (k) => (med[k] ? { fatorMedido: { fator: med[k].fator, n: med[k].n, explica: med[k].explica } } : {});
      linhas.push(linhaNova('92620', r.totais.kg_aco_estrutura / kgTesoura, 'estrutura', {
        nota: `${r.totais.kg_aco_estrutura} kg de aço da estrutura, a preço de kg da tesoura de aço oficial (${kgTesoura} kg por tesoura)`
          + (med.estrutura ? `, vezes ${br(med.estrutura.fator)} (medido em ${licitacoes(med.estrutura.n)} de galpão)` : ''),
        kgAco: r.totais.kg_aco_estrutura, ...fm('estrutura') }));
      linhas.push(linhaNova(t.codTelha, r.totais.area_telha_m2, 'cobertura'));
      // Sapata só pela carga para baixo: é contra ela que o fator medido da fundação foi calculado.
      // (A fundação que também segura o vento, "com_arrancamento", é outra conta e não leva esse fator.)
      const fv = r.fundacao.sapata_carga_vertical || r.fundacao;
      const notaFund = med.fundacao ? { nota: `sapata vezes ${br(med.fundacao.fator)}: baldrame, fôrma, bloco e estaca medidos em ${licitacoes(med.fundacao.n)}` } : {};
      linhas.push(linhaNova('96556', fv.concreto_m3, 'fundacao', { ...fm('fundacao'), ...notaFund }));
      linhas.push(linhaNova('104918', fv.aco_ca50_kg, 'fundacao', { ...fm('fundacao'), ...notaFund }));
      linhas.push(linhaNova('96521', fv.concreto_m3 * 1.5, 'fundacao', { nota: 'escavação = 1,5 x volume das sapatas (conta de geometria, conferir)', revisar: true, ...fm('fundacao') }));
      for (const a of r.avisos) if (!avisos.includes(a)) avisos.push(a);
    }
    for (const l of op.linhas || []) linhas.push(linhaNova(l.cod, avaliar(l.qtd, ctx), l.etapa, l.grupo ? { grupo: l.grupo } : {}));

    const fossa = { material: 'premoldado', filtro: false };
    const incMedido = [];
    for (const p of ativas) {
      for (const ef of escolha[p.id].efeitos) {
        switch (ef.tipo) {
          case 'variavel': break;
          case 'trocar':
            linhas = linhas.map((l) => (ef.de.includes(l.cod)
              ? { ...linhaNova(ef.para, l.qtd * (ef.fator ?? 1), l.etapa), regra: l.regra, grupo: l.grupo, trocadoDe: l.cod }
              : l));
            break;
          case 'remover':
            linhas = linhas.filter((l) => !((ef.cods || []).includes(l.cod) || (ef.etapas || []).includes(l.etapa) || (l.grupo && (ef.grupos || []).includes(l.grupo))));
            break;
          case 'multiplicar':
            linhas = linhas.map((l) => (((ef.cods || []).includes(l.cod) || (ef.etapas || []).includes(l.etapa)) ? { ...l, qtd: l.qtd * ef.fator } : l));
            break;
          case 'somar':
            for (const n of ef.linhas) linhas.push(linhaNova(n.cod, avaliar(n.qtd, ctx), n.etapa, n.grupo ? { grupo: n.grupo } : {}));
            break;
          case 'incluirRegra': {
            const vezes = avaliar(ef.vezes, ctx);
            for (const l of casa.linhas) if (l.regra === ef.regra) linhas.push({ ...l, qtd: l.qtd * vezes });
            break;
          }
          // fator medido em licitações reais para a resposta de outra pergunta (ex.: reforma de banheiro de uso coletivo)
          case 'medido': {
            const m = (op.medido || {})[(escolha[ef.pergunta] || {}).id];
            if (m) linhas = linhas.map((l) => ({ ...l, fatorMedido: { fator: m.fator, n: m.n, explica: m.explica } }));
            if (m && m.incerteza) incMedido.push(m.incerteza);
            break;
          }
          case 'fossa': fossa.material = ef.material; break;
          case 'fossaFiltro': fossa.filtro = true; break;
          default: throw new Error(`efeito desconhecido ${ef.tipo}`);
        }
      }
    }
    if (op.porContribuintes) {
      const tabela = op.porContribuintes[fossa.material];
      const partes = fossa.filtro ? ['tanque', 'filtro', 'sumidouro'] : ['tanque', 'sumidouro'];
      for (const parte of partes) {
        const cods = tabela[parte];
        const serve = cods.find((c) => comp[c].contribuintes >= ctx.pessoas);
        const cod = serve || cods[cods.length - 1];
        // Sumidouro maior que o maior código: as licitações reais usam um só, maior (área de infiltração pelo solo), não vários.
        const n = serve || parte === 'sumidouro' ? 1 : Math.ceil(ctx.pessoas / comp[cod].contribuintes);
        if (!serve) {
          avisos.push(parte === 'sumidouro'
            ? `Mais de ${comp[cod].contribuintes} pessoas: a conta usa o maior sumidouro oficial. O tamanho certo depende do solo: peça projeto ao engenheiro.`
            : `Mais de ${comp[cod].contribuintes} pessoas: a conta usa ${n} unidades de ${parte}. Peça projeto ao engenheiro.`);
        }
        const fmF = (op.medido || {})[fossa.material];
        const extraF = fmF ? { fatorMedido: { fator: fmF.fator, n: fmF.n, explica: fmF.explica } } : {};
        const notaF = `atende até ${comp[cod].contribuintes} pessoas (texto da própria composição oficial)` + (fmF ? `; vezes ${br(fmF.fator)} (medido em ${licitacoes(fmF.n)})` : '');
        linhas.push(linhaNova(cod, n, 'hidraulica', { nota: notaF, ...extraF }));
      }
    }
    // Fator medido que depende do tamanho (ex.: terraplenagem de lote pequeno sai mais caro por m³ nas licitações).
    // Até o limite medido vale o fator inteiro. Acima dele o fator desce aos poucos (fator x limite ÷ medida, nunca
    // abaixo de 1): o lote um pouco maior nunca sai mais barato que o lote do limite, e não existe degrau.
    for (const fx of op.fatoresMedidos || []) {
      const medida = ent[fx.entrada];
      if (medida == null) continue;
      const f = medida <= fx.ate ? fx.fator : Math.max(1, (fx.fator * fx.ate) / medida);
      if (!(f > 1)) continue;
      const cheio = medida <= fx.ate;
      const un = (op.entradas.find((e) => e.id === fx.entrada) || {}).unidade || '';
      linhas = linhas.map((l) => ((fx.exceto || []).includes(l.cod) ? l : { ...l, fatorMedido: {
        // na descida o fator não é arredondado (o texto mostra 3 casas): senão o arredondamento faria o preço oscilar centavos
        fator: cheio ? Math.round((l.fatorMedido ? l.fatorMedido.fator : 1) * f * 1000) / 1000 : (l.fatorMedido ? l.fatorMedido.fator : 1) * f, n: fx.n, explica: fx.explica,
        ...(cheio ? {} : { transicao: `${fx.ate.toLocaleString('pt-BR')} ${un}`.trim() }) } }));
      const aviso = cheio ? fx.aviso : fx.avisoTransicao;
      if (aviso) avisos.push(aviso);
      if (fx.incerteza) incMedido.push(fx.incerteza);
    }
    linhas = linhas.filter((l) => l.qtd > 1e-9);
    return { linhas, avisos, ctx, incMedido };
  }

  function direto(linhas, uf) {
    let total = 0;
    for (const l of linhas) total += l.qtd * valorLinha(l, uf).unit;
    return total;
  }

  // ---------- respostas ----------
  function conferirRespostas(op, respostas) {
    if (respostas == null) return {};
    if (!ehObjeto(respostas)) throw new Error('as respostas precisam vir como lista de pergunta e resposta');
    const ps = perguntasDe(op);
    const limpas = {};
    for (const [id, r] of Object.entries(respostas)) {
      if (r == null || r === '') continue;
      const p = ps.find((x) => x.id === id);
      if (!p) throw new Error(`"${op.titulo}" não tem a pergunta "${id}"`);
      if (!p.opcoes.some((x) => x.id === String(r))) throw new Error(p.foraDaLista || `resposta "${r}" não existe na pergunta ${p.id}`);
      limpas[id] = String(r);
    }
    return limpas;
  }
  function opcaoRespondida(p, r, ent) {
    const o = p.opcoes.find((x) => x.id === r);
    if (!cabe(o, ent)) throw new Error(o.explica || `"${o.texto}" precisa de pelo menos ${o.areaMin} m²`);
    return o;
  }

  // ---------- medidas ----------
  function conferirEntradas(op, entradas, respostas) {
    if (entradas == null) entradas = {};
    if (!ehObjeto(entradas)) throw new Error('as medidas precisam vir como lista de nome e valor');
    for (const id of Object.keys(entradas)) {
      if (!op.entradas.some((e) => e.id === id)) throw new Error(`"${op.titulo}" não usa a medida "${id}"`);
    }
    // medida com "so" que uma resposta dada desligou: a tela escondeu o campo. O valor mandado não entra em nada
    // (nem na conta, nem na faixa, nem no termômetro): o resultado é igual ao de quem não mandou o campo.
    const podeValer = (e) => !e.so || Object.entries(e.so).every(([q, ids]) => respostas[q] == null || ids.includes(respostas[q]));
    const ent = {};
    const presumidas = [];
    for (const e of op.entradas) {
      const bruto = entradas[e.id];
      const presumir = () => { ent[e.id] = Number(e.padrao); presumidas.push({ id: e.id, texto: e.texto, nome: e.nome, valor: e.padrao, unidade: e.unidade }); };
      if (bruto == null || bruto === '') {
        if (e.obrigatoria) throw new Error(`falta ${e.id}: ${e.texto}`);
        presumir();
        continue;
      }
      if (!e.obrigatoria && !podeValer(e)) { presumir(); continue; }
      try {
        const v = numero(bruto, e.id);
        if (v < e.min || v > e.max) throw new Error(`${e.id} fora do limite (${br(e.min)} a ${br(e.max)} ${e.unidade})`);
        if (e.inteiro && !Number.isInteger(v)) throw new Error(`${e.id} precisa ser número inteiro (${e.texto})`);
        ent[e.id] = v;
      } catch (erro) {
        if (podeValer(e) || e.obrigatoria) throw erro;
        presumir();
        continue;
      }
    }
    // as mesmas medidas, com as que dependem de resposta (campo "so") no valor padrão: é a régua do termômetro,
    // que assim não muda quando a tela mostra ou esconde um campo
    const entRegua = { ...ent };
    for (const e of op.entradas) if (e.so && !e.obrigatoria) entRegua[e.id] = Number(e.padrao);
    return { ent, presumidas, entRegua };
  }

  // ---------- cenários: toda combinação de respostas que ainda pode acontecer ----------
  function cenarios(op, ent, respostas) {
    const ps = perguntasDe(op);
    const lista = [];
    const anda = (i, escolha) => {
      if (i === ps.length) { lista.push(escolha); return; }
      const p = ps[i];
      if (!ativa(p, escolha)) { anda(i + 1, escolha); return; }
      const r = respostas[p.id];
      const possiveis = r != null ? [opcaoRespondida(p, r, ent)] : p.opcoes.filter((o) => cabe(o, ent));
      for (const o of possiveis) anda(i + 1, { ...escolha, [p.id]: o });
    };
    anda(0, {});
    return lista;
  }

  // conta de cada cenário, guardada por opção + estado + medidas (as respostas só escolhem entre cenários já contados)
  const memoCenarios = new Map();
  function guardados(op, uf, ent) {
    const chave = `${op.id}|${uf}|${JSON.stringify(ent)}`;
    let g = memoCenarios.get(chave);
    if (!g) {
      if (memoCenarios.size >= 12) memoCenarios.delete(memoCenarios.keys().next().value);
      g = { contas: new Map(), larguraInicio: null };
      memoCenarios.set(chave, g);
    }
    return g;
  }
  function contaDoCenario(op, ent, uf, escolha, g) {
    let chave = '';
    for (const k in escolha) chave += `${k}=${escolha[k].id};`;
    let r = g.contas.get(chave);
    if (!r) {
      const m = montar(op, ent, escolha);
      let total = 0;
      let comBdi = 0;
      for (const l of m.linhas) {
        const v = l.qtd * valorLinha(l, uf).unit;
        total += v;
        if (!l.cod.startsWith('R:')) comBdi += v; // preço medido (R:) já veio com o BDI da obra: não tem folga de BDI
      }
      r = { T: total * (op.administracaoLocal ? 1 + ADM : 1), parteBdi: total > 0 ? comBdi / total : 0, incMedido: m.incMedido };
      g.contas.set(chave, r);
    }
    return r;
  }

  // ---------- escolhas: respondidas, padrão ou (pergunta sem padrão) a opção do meio pelo custo ----------
  // A opção do meio já entra com as perguntas que dependem dela no padrão: responder a mesma opção não muda o valor.
  function resolver(op, ent, respostas, uf, g = guardados(op, uf, ent), supostas = []) {
    const escolha = {};
    for (const p of perguntasDe(op)) {
      if (!ativa(p, escolha)) continue;
      const r = respostas[p.id];
      const padrao = p.padrao != null ? p.opcoes.find((x) => x.id === p.padrao) : null;
      if (r != null) {
        escolha[p.id] = opcaoRespondida(p, r, ent);
      } else if (padrao && cabe(padrao, ent)) {
        escolha[p.id] = padrao;
      } else {
        const tot = p.opcoes.filter((o) => cabe(o, ent))
          .map((o) => ({ o, t: contaDoCenario(op, ent, uf, resolver(op, ent, { ...respostas, [p.id]: o.id }, uf, g), g).T }));
        tot.sort((a, b) => a.t - b.t);
        escolha[p.id] = tot[(tot.length - 1) >> 1].o;
        supostas.push(p.id);
      }
    }
    return escolha;
  }

  // ---------- margens que ficam mesmo com tudo respondido ----------
  // Casa fora da faixa de área medida: a margem extra cresce aos poucos (sem degrau). Para baixo, chega inteira
  // na área da obra real pequena; para cima não há obra medida, então usa a mesma distância em proporção.
  function pesoForaDaFaixa(op, ent) {
    const fm = op.faixaMedida;
    if (!fm || ent.area == null) return null;
    const proporcao = fm.areaMin / fm.menor.areaObra - 1;
    if (ent.area < fm.areaMin) return { f: fm.menor, peso: Math.min(1, (fm.areaMin - ent.area) / (fm.areaMin - fm.menor.areaObra)) };
    if (ent.area > fm.areaMax) return { f: fm.maior, peso: Math.min(1, (ent.area / fm.areaMax - 1) / proporcao) };
    return null;
  }
  // Margem da opção em volta da CONTA do motor. Quando a margem foi medida em volta da mediana das obras
  // (campo medianaRazao: as obras reais ficaram, em mediana, a tantas vezes a conta), ela é trazida para
  // a conta: a obra mais barata ficou a mediana x (1 - abaixo) da conta e a mais cara a mediana x (1 + acima).
  function margemDaOpcao(op, ent) {
    const c = op.incerteza === 'backtest-casas' ? obras.conferencia : op.incerteza;
    const med = c.medianaRazao ?? 1;
    const ab = [c.abaixo];
    const ac = [c.acima];
    const fora = pesoForaDaFaixa(op, ent);
    if (fora) { ab.push(fora.peso * fora.f.abaixo); ac.push(fora.peso * fora.f.acima); }
    return { abaixo: Math.max(0, 1 - med * (1 - Math.min(quadratura(ab), 0.99))), acima: Math.max(0, med * (1 + quadratura(ac)) - 1) };
  }
  const entradaAtiva = (op, id, escolha) => { const e = op.entradas.find((x) => x.id === id); return !e || ativa(e, escolha); };
  const alertasDe = (op, ent, escolha) => (op.alertas || []).filter((a) => ent[a.entrada] > a.maiorQue && entradaAtiva(op, a.entrada, escolha));
  function margens(op, ent, escolha, conta, base) {
    const ab = [base.abaixo, (conta.parteBdi * (BDI.prov - BDI.min)) / (1 + BDI.prov)];
    const ac = [base.acima, (conta.parteBdi * (BDI.max - BDI.prov)) / (1 + BDI.prov)];
    // margem extra da opção que está na conta, respondida ou não (o padrão também entra)
    for (const k in escolha) { const x = escolha[k].incertezaExtra; if (x) { ab.push(x.abaixo); ac.push(x.acima); } }
    for (const i of conta.incMedido) { ab.push(i.abaixo); ac.push(i.acima); }
    for (const a of alertasDe(op, ent, escolha)) if (a.incerteza) { ab.push(a.incerteza.abaixo); ac.push(a.incerteza.acima); }
    return { baixo: fatorAbaixo(ab), alto: 1 + quadratura(ac) };
  }

  // ---------- a estimativa ----------
  function estimar(pedido) {
    if (!ehObjeto(pedido)) throw new Error('diga a opção de obra, o estado e as medidas');
    const op = acharOpcao(pedido.opcao);
    const uf = acharUf(pedido.uf);
    const respostas = conferirRespostas(op, pedido.respostas);
    const { ent, presumidas, entRegua } = conferirEntradas(op, pedido.entradas, respostas);
    const g = guardados(op, uf, ent);
    const fatorAdm = op.administracaoLocal ? 1 + ADM : 1;
    const k = 1 + BDI.prov;
    const centavos = (x) => Math.round(x);

    // o valor do meio: respostas dadas, o padrão no resto
    const supostas = [];
    const escolha = resolver(op, ent, respostas, uf, g, supostas);
    const { linhas, avisos } = montar(op, ent, escolha);
    const T = contaDoCenario(op, ent, uf, escolha, g).T;
    const prov = T * k;

    // a faixa: do cenário mais barato ao mais caro entre tudo o que as perguntas sem resposta ainda deixam acontecer,
    // cada um com a sua margem. Cada resposta tira cenários, então o mínimo só sobe e o máximo só desce.
    const base = margemDaOpcao(op, ent);
    const extremos = (resp) => {
      let min = Infinity, max = -Infinity, tMin = Infinity, tMax = -Infinity;
      for (const c of cenarios(op, ent, resp)) {
        const conta = contaDoCenario(op, ent, uf, c, g);
        const m = margens(op, ent, c, conta, base);
        min = Math.min(min, conta.T * k * m.baixo);
        max = Math.max(max, conta.T * k * m.alto);
        tMin = Math.min(tMin, conta.T);
        tMax = Math.max(tMax, conta.T);
      }
      return { min, max, largura: tMin > 0 ? Math.log(tMax / tMin) : Infinity };
    };
    const agora = extremos(respostas);
    const referencia = { min: Math.max(1, centavos(agora.min)), provavel: centavos(prov), max: centavos(agora.max) };

    // perguntas que ainda faltam, com o quanto cada uma sozinha pode mexer no valor do meio
    const faltam = [];
    // pergunta que depende de uma opção que ninguém escolheu (a do meio de pergunta sem padrão) não aparece ainda:
    // a tela também não mostra; ela já está dentro da faixa pelos cenários
    const escondidas = new Set(supostas);
    for (const p of perguntasDe(op)) {
      if (!escolha[p.id] || respostas[p.id] != null) continue;
      if (p.so && Object.keys(p.so).some((q) => escondidas.has(q))) { escondidas.add(p.id); continue; }
      const ts = p.opcoes.filter((o) => cabe(o, ent)).map((o) => contaDoCenario(op, ent, uf, resolver(op, ent, { ...respostas, [p.id]: o.id }, uf, g), g).T);
      const baixo = Math.max(0, T - Math.min(...ts));
      const alto = Math.max(0, Math.max(...ts) - T);
      faltam.push({ id: p.id, texto: p.texto, supostoComo: escolha[p.id].texto, impacto: baixo + alto, obrigatoria: precisaResponder(p), semPadrao: supostas.includes(p.id) });
    }
    faltam.sort((a, b) => Number(b.obrigatoria) - Number(a.obrigatoria) || b.impacto - a.impacto || a.id.localeCompare(b.id));
    const obrigatorias = faltam.filter((f) => f.obrigatoria);

    // termômetro: quanto da largura que as perguntas abriam já fechou. As medidas valem 25%; as respostas enchem
    // os outros 75%. Como cada resposta só tira cenários, ele nunca anda para trás; 100% só sem pergunta aberta.
    // A largura do começo é medida com as medidas que dependem de resposta no valor padrão (entRegua): campo que a
    // tela esconde não mexe no termômetro, e ele não cai quando uma resposta faz o campo sumir.
    const gRegua = guardados(op, uf, entRegua);
    if (gRegua.larguraInicio == null) {
      let tMin = Infinity, tMax = -Infinity;
      for (const c of cenarios(op, entRegua, {})) { const t = contaDoCenario(op, entRegua, uf, c, gRegua).T; tMin = Math.min(tMin, t); tMax = Math.max(tMax, t); }
      gRegua.larguraInicio = tMin > 0 ? Math.log(tMax / tMin) : Infinity;
    }
    const larguraInicio = gRegua.larguraInicio;
    let pct = 100;
    if (faltam.length) {
      const fechou = larguraInicio > 0 && Number.isFinite(larguraInicio) ? 1 - Math.min(1, agora.largura / larguraInicio) : 1;
      pct = Math.min(99, 25 + Math.floor(75 * fechou));
      if (obrigatorias.length) pct = Math.min(pct, 59);
    }
    // o rótulo não pode prometer mais que a faixa mostrada: faixa larga (limites em opcoes.termometro.faixaLarga)
    // não ganha "boa" nem "afinada", mesmo com tudo respondido
    const faixaFrac = { abaixo: (prov - referencia.min) / prov, acima: (referencia.max - prov) / prov };
    const lim = opcoes.termometro.faixaLarga;
    const larga = faixaFrac.abaixo > lim.abaixo || faixaFrac.acima > lim.acima;
    const pelasRespostas = obrigatorias.length ? NIVEIS[NIVEIS.length - 1] : NIVEIS.find(([m]) => pct >= m);
    // a faixa larga segurou o rótulo (sem ela seria "boa" ou "afinada"): a saída diz isso e explica
    const faixaLarga = larga && pelasRespostas[1] !== 'baixa';
    const [, nivel, rotulo] = faixaLarga ? [0, 'baixa', faltam.length ? 'Estimativa inicial' : lim.rotuloTudoRespondido] : pelasRespostas;

    // avisos, conferência do engenheiro: valem para tudo o que está na conta, respondido ou padrão
    const revisar = new Set();
    const avisosFinais = [];
    const avisosDoValor = [];
    for (const f of obrigatorias) {
      avisosFinais.push(f.semPadrao
        ? `Falta responder: "${f.texto}" Enquanto isso, o valor do meio é só uma ideia (conta feita como "${f.supostoComo}").`
        : `Falta responder: "${f.texto}" A conta supõe "${f.supostoComo}"; a resposta pode mudar muito o valor.`);
    }
    avisosDoValor.push(...avisosFinais);
    for (const a of op.avisos || []) {
      if (typeof a === 'string') avisosFinais.push(a);
      else if (ativa(a, escolha)) avisosFinais.push(a.texto);
    }
    for (const [id, o] of Object.entries(escolha)) {
      if (supostas.includes(id)) continue; // opção do meio de pergunta sem padrão: ninguém escolheu
      if (o.revisarEngenheiro) revisar.add(`${id}: ${o.texto}`);
      if (o.aviso) avisosFinais.push(o.aviso);
      // escolha sem obra real conferida: o aviso anda junto do valor do meio
      if (o.aviso && o.incertezaExtra) avisosDoValor.push(o.aviso);
    }
    if (op.revisarEngenheiro) revisar.add(op.titulo);
    const fora = pesoForaDaFaixa(op, ent);
    if (fora) {
      avisosFinais.push(`As obras reais conferidas têm ${br(casa.fonte.areaConstruidaM2)} m². Para ${br(ent.area)} m² a margem fica maior: ${fora.f.explica}`);
      revisar.add('casa fora da faixa de área medida');
    }
    // muitos banheiros em casa do tamanho das obras conferidas (ou menor), que têm um banheiro só
    const nBanheiros = op.faixaMedida && escolha.banheiros ? Number(escolha.banheiros.id) : 1;
    if (nBanheiros > 1 && ent.area <= op.faixaMedida.areaMax) {
      avisosFinais.push(`As casas reais conferidas (de ${br(casa.fonte.areaConstruidaM2)} m²) têm 1 banheiro. Você marcou ${nBanheiros} banheiros em ${br(ent.area)} m²: confira na planta se cabem.`);
    }
    // alerta por medida (ex.: desnível acima de 1,5 m pede muro de arrimo e engenheiro)
    for (const a of alertasDe(op, ent, escolha)) {
      avisosFinais.push(a.texto);
      if (a.revisarEngenheiro) revisar.add(a.texto);
    }
    for (const a of avisos) avisosFinais.push(a);
    for (const e of presumidas.filter((x) => x.valor !== 0 && entradaAtiva(op, x.id, escolha))) {
      const nome = e.nome || e.texto.toLowerCase();
      // "número de andares = 1" já diz a unidade; nos outros a unidade vem depois do valor
      const palavras = nome.toLowerCase().split(/[^a-zà-ú0-9²³]+/);
      const un = palavras.includes(String(e.unidade).toLowerCase()) || (e.unidade === 'm' && palavras.includes('metros')) ? '' : ` ${e.unidade}`;
      avisosFinais.push(`Usamos ${nome} = ${br(e.valor)}${un}. Diga a medida certa para acertar a conta.`);
    }

    // etapas
    const porEtapa = {};
    let faltouPreco = false;
    let usouPlanilha = false;
    const saida = linhas.map((l) => {
      const v = valorLinha(l, uf);
      faltouPreco ||= v.faltou;
      usouPlanilha ||= v.planilha;
      const valor = l.qtd * v.unit;
      porEtapa[l.etapa] = (porEtapa[l.etapa] || 0) + valor;
      return { cod: l.cod, desc: l.desc, un: l.un, etapa: l.etapa, qtd: Math.round(l.qtd * 1000) / 1000, unitario: v.unit, valor: centavos(valor),
        fonte: fonteDaLinha(l, v, uf),
        ...(l.nota ? { nota: l.nota } : {}) };
    });
    if (op.administracaoLocal) porEtapa.administracao = T - T / fatorAdm;
    const etapas = Object.entries(porEtapa).map(([id, v]) => ({ id, nome: opcoes.etapas[id] || id, valor: centavos(v * k), pct: Math.round((1000 * v) / T) / 10 }))
      .sort((a, b) => b.valor - a.valor);
    if (faltouPreco) avisosFinais.push('Algum serviço não tem preço oficial neste estado; usamos a mediana do país.');

    // mercado: uma conta só, igual à frase. O valor do meio vezes o que as licitações fecharam (mínimo, mediana, máximo).
    // Com menos licitações que o mínimo para medir, o número sai dos casos gravados e vem marcado como "poucas licitações".
    const merc = opcoes.mercados[op.mercado];
    let mercado = { texto: merc.texto };
    const razoes = (merc.casos || []).map((c) => c.razao).filter((x) => x > 0);
    const poucos = !merc.fatores && razoes.length > 0 && merc.textoPoucas;
    if (merc.fatores || poucos) {
      const m = merc.fatores || { min: Math.min(...razoes), mediana: mediana(razoes), max: Math.max(...razoes), n: razoes.length };
      const modelo = poucos ? merc.textoPoucas : merc.texto;
      mercado = {
        min: Math.max(1, centavos(prov * m.min)), provavel: centavos(prov * m.mediana), max: centavos(prov * m.max), n: m.n,
        ...(m.n < (merc.minimoParaMedir || 5) ? { poucasLicitacoes: true } : {}),
        texto: modelo.replace('{min}', Math.round(m.min * 100)).replace('{max}', Math.round(m.max * 100)).replace('{med}', Math.round(m.mediana * 100)).replace('{n}', m.n),
      };
    }

    // fontes: só o que a conta usou de verdade
    const temSinapi = linhas.some((l) => !l.cod.startsWith('R:') && l.precoCentavosMG == null);
    const temMedido = linhas.some((l) => l.cod.startsWith('R:'));
    const soMedido = temMedido && linhas.every((l) => l.cod.startsWith('R:'));
    const fontes = [];
    if (temSinapi) fontes.push({ texto: `SINAPI (Caixa), ${sinapi.mes}, ${uf}, sem desoneração`, link: 'https://www.caixa.gov.br/poder-publico/modernizacao-gestao/sinapi/Paginas/default.aspx' });
    if (!soMedido) fontes.push({ texto: `BDI de ${(BDI.prov * 100).toFixed(2).replace('.', ',')}%: mediana de ${BDI.n} licitações reais de casas no PNCP`, link: 'https://pncp.gov.br' });
    if (op.base.tipo === 'casa-referencia') fontes.push({ texto: `Quantidades da obra real: ${casa.fonte.obra}`, link: casa.fonte.pncp });
    if (temMedido) fontes.push({ texto: reais.fonte, link: 'https://pncp.gov.br' });
    if (usouPlanilha) fontes.push({ texto: 'Poucos itens sem código oficial usam o preço da própria planilha da obra, corrigido para o estado', link: casa.fonte.pncp });

    const composicao = soMedido
      ? { precoMedido: true, direto: null, administracaoLocal: 0, bdiPct: null, explica: 'Preço medido em licitações reais, já com o BDI de cada obra: aqui não há custo direto nem BDI separados.' }
      : { direto: centavos(T / fatorAdm), administracaoLocal: centavos(T - T / fatorAdm), bdiPct: Math.round(BDI.prov * 10000) / 100,
        ...(temMedido ? { explica: 'Parte da conta usa preço medido em licitações reais, que já vinha com BDI: o BDI só pesa nos serviços do SINAPI.' } : {}) };

    return {
      opcao: op.id, titulo: op.titulo, uf, mes: sinapi.mes,
      referencia: { ...referencia, ...(obrigatorias.length ? { provavelSuposto: true } : {}), avisos: [...new Set(avisosDoValor)] },
      ...(ent.area ? { porM2: { min: Math.max(1, centavos(referencia.min / ent.area)), provavel: centavos(prov / ent.area), max: centavos(referencia.max / ent.area) } } : {}),
      mercado,
      composicao,
      precisao: {
        pct, nivel, rotulo,
        faixaPct: { abaixo: Math.round(100 * faixaFrac.abaixo), acima: Math.round(100 * faixaFrac.acima) },
        ...(faixaLarga ? { faixaLarga: true, explicaFaixa: faltam.length ? lim.explicaComPergunta : lim.explica } : {}),
        proxima: faltam[0] ? { id: faltam[0].id, texto: faltam[0].texto } : null,
        obrigatorias: obrigatorias.map((f) => ({ id: f.id, texto: f.texto })),
        faltam: faltam.map((f) => ({ id: f.id, texto: f.texto, supostoComo: f.supostoComo, impacto: centavos(f.impacto * k), ...(f.obrigatoria ? { obrigatoria: true } : {}) })),
        entradasPresumidas: presumidas.map((e) => e.id),
      },
      etapas,
      linhas: saida,
      avisos: [...new Set(avisosFinais)],
      revisarEngenheiro: [...revisar],
      fontes,
    };
  }

  // ---------- perguntas para a tela ----------
  function formulario(opcao, respostas) {
    const op = acharOpcao(opcao);
    const dadas = conferirRespostas(op, respostas);
    const escolha = {};
    const perguntas = [];
    for (const p of perguntasDe(op)) {
      if (!ativa(p, escolha)) continue;
      const r = dadas[p.id];
      if (r != null) escolha[p.id] = p.opcoes.find((x) => x.id === r);
      else if (p.padrao != null) escolha[p.id] = p.opcoes.find((x) => x.id === p.padrao);
      perguntas.push({ id: p.id, texto: p.texto, ajuda: p.ajuda, obrigatoria: precisaResponder(p), padrao: p.padrao ?? null,
        opcoes: p.opcoes.map((o) => ({ id: o.id, texto: o.texto, ...(o.areaMin ? { areaMin: o.areaMin } : {}) })) });
    }
    // as que a pessoa precisa responder vêm primeiro (a ordem das outras não muda)
    perguntas.sort((a, b) => Number(b.obrigatoria) - Number(a.obrigatoria));
    // medida que depende de uma resposta (campo "so") só aparece quando a resposta pede
    return { id: op.id, titulo: op.titulo, absorve: op.absorve, entradas: op.entradas.filter((e) => ativa(e, escolha)), perguntas };
  }

  // ---------- serviço avulso ----------
  const servicos = avulsos.grupos.flatMap((g) => g.servicos.map((s) => ({ ...s, grupo: g.id, grupoTitulo: g.titulo })));
  const semAcento = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  // palavra sem plural: tomadas -> tomada, instalações -> instalacao, canais -> canal
  const raiz = (w) => (w.length <= 3 ? w : w.replace(/oes$/, 'ao').replace(/aes$/, 'ao').replace(/ais$/, 'al').replace(/eis$/, 'el').replace(/([rz])es$/, '$1').replace(/s$/, ''));
  const palavrasDe = (t) => semAcento(t).split(/[^a-z0-9]+/).filter((w) => w.length > 2).map(raiz);

  // Palavra de ação ou de ligação ("trocar", "instalar", "novo", "quero"): não diz qual é o serviço.
  const DE_ACAO = new Set(['trocar', 'troca', 'instalar', 'instalacao', 'colocar', 'por', 'botar', 'passar', 'fazer', 'mudar', 'substituir',
    'consertar', 'arrumar', 'novo', 'nova', 'quero', 'queria', 'preciso', 'com', 'para', 'uma', 'umas', 'dois', 'duas', 'meu', 'minha'].map(raiz));
  const indice = servicos.map((s) => {
    const doTitulo = palavrasDe(s.titulo);
    return { s, palavras: new Set([...doTitulo, ...palavrasDe(s.grupoTitulo)]), nome: doTitulo.find((w) => !DE_ACAO.has(w)) };
  });

  // Busca: vale a palavra de coisa do pedido ("torneira", "vidro"), sem plural e sem palavra de até 2 letras.
  // Palavra de ação só conta quando o pedido não tem palavra de coisa. Nenhum serviço que bate com palavra de coisa
  // é cortado. Ordem: primeiro quem tem a palavra como nome do serviço (1ª palavra do título), depois o que mais bate
  // (palavra rara pesa mais que palavra comum).
  function buscarServicos(texto) {
    const todas = [...new Set(palavrasDe(typeof texto === 'string' ? texto : ''))];
    if (!todas.length) return { servicos: [], semReferencia: [] };
    const deCoisa = todas.filter((w) => !DE_ACAO.has(w));
    const palavras = deCoisa.length ? deCoisa : todas;
    const igual = (x, w) => x === w || (w.length >= 4 && x.startsWith(w));
    const bate = (conjunto, w) => { for (const x of conjunto) if (igual(x, w)) return true; return false; };
    const peso = Object.fromEntries(palavras.map((w) => [w, 1 / Math.max(1, indice.filter((i) => bate(i.palavras, w)).length)]));
    const achados = indice.map((i, ordem) => ({ s: i.s, ordem, nome: palavras.some((w) => igual(i.nome, w)) ? 1 : 0,
      pontos: palavras.reduce((a, w) => a + (bate(i.palavras, w) ? peso[w] : 0), 0) })).filter((x) => x.pontos > 0);
    const semRef = avulsos.semReferenciaOficial.map((t) => ({ t, p: new Set(palavrasDe(t)) })).filter((x) => palavras.some((w) => bate(x.p, w)));
    return {
      servicos: achados.sort((a, b) => b.nome - a.nome || b.pontos - a.pontos || a.ordem - b.ordem).map((x) => ({ id: x.s.id, titulo: x.s.titulo, grupo: x.s.grupo })),
      semReferencia: semRef.map((x) => ({ titulo: x.t, texto: avulsos.textoSemReferencia })),
    };
  }
  function maisPedidos() {
    return avulsos.grupos.map((g) => ({ id: g.id, titulo: g.titulo,
      servicos: g.maisPedidos.slice(0, 6).map((id) => { const s = g.servicos.find((x) => x.id === id); return { id, titulo: s.titulo, pergunta: s.pergunta, un: s.un, opcoes: s.opcoes?.map((o) => ({ id: o.id, texto: o.texto })) }; }) }));
  }
  function estimarAvulso(pedido) {
    if (!ehObjeto(pedido)) throw new Error('diga o serviço, o estado e a quantidade');
    const s = servicos.find((x) => x.id === pedido.servico);
    if (!s) throw new Error(`serviço ${String(pedido.servico)} não existe`);
    const uf = acharUf(pedido.uf);
    let q;
    try { q = numero(pedido.q ?? 1, 'quantidade'); } catch (erro) { throw new Error('quantidade precisa ser número (exemplo: 2 ou 2,5)'); }
    if (!(q > 0 && q <= 10000)) throw new Error('quantidade fora do limite (mais que 0, até 10.000)');
    if (s.un === 'un' && !Number.isInteger(q)) throw new Error(`quantidade precisa ser número inteiro: ${s.pergunta || s.titulo}`);
    let kit = s.kit;
    if (s.opcoes) {
      const o = pedido.opcao == null ? s.opcoes[0] : s.opcoes.find((x) => x.id === String(pedido.opcao));
      if (!o) throw new Error(`opção "${pedido.opcao}" não existe no serviço ${s.id}`);
      kit = o.kit;
    }
    const linhas = kit.map((item) => linhaNova(item.cod, avaliar(item.qtd, { q }), s.grupo));
    const T = direto(linhas, uf);
    const k = 1 + BDI.prov;
    const prov = T * k;
    const inc = avulsos.incerteza;
    const baixo = fatorAbaixo([inc.abaixo, (BDI.prov - BDI.min) / k]);
    const acima = quadratura([inc.acima, (BDI.max - BDI.prov) / k]) * prov;
    return {
      servico: s.id, titulo: s.titulo, uf, mes: sinapi.mes, q,
      referencia: { min: Math.max(1, Math.round(prov * baixo)), provavel: Math.round(prov), max: Math.round(prov + acima),
        // a margem do avulso não foi medida em obra real: a saída diz isso ao lado da faixa
        medida: inc.medida !== false, avisos: inc.medida === false && inc.explica ? [inc.explica] : [] },
      mercado: { texto: opcoes.mercados['servico-pequeno'].texto },
      linhas: linhas.map((l) => { const v = valorLinha(l, uf); return { cod: l.cod, desc: l.desc, un: l.un, qtd: Math.round(l.qtd * 1000) / 1000, unitario: v.unit, valor: Math.round(l.qtd * v.unit), fonte: fonteDaLinha(l, v, uf) }; }),
      avisos: [s.aviso, s.nota].filter(Boolean),
      revisarEngenheiro: s.revisarEngenheiro ? [s.titulo] : [],
      fontes: [
        { texto: `SINAPI (Caixa), ${sinapi.mes}, ${uf}, sem desoneração`, link: 'https://www.caixa.gov.br/poder-publico/modernizacao-gestao/sinapi/Paginas/default.aspx' },
        { texto: `BDI de ${(BDI.prov * 100).toFixed(2).replace('.', ',')}%: mediana de ${BDI.n} licitações reais de casas no PNCP`, link: 'https://pncp.gov.br' },
      ],
    };
  }

  return {
    ufs: UFS, mes: sinapi.mes,
    listarOpcoes: () => opcoes.opcoes.map((o) => ({ id: o.id, titulo: o.titulo, absorve: o.absorve })),
    formulario, estimar, estimarAvulso, buscarServicos, maisPedidos,
    _interno: { montar: (opcao, ent, respostas, uf) => { const op = acharOpcao(opcao); return montar(op, ent, resolver(op, ent, conferirRespostas(op, respostas), uf)); } },
  };
}
