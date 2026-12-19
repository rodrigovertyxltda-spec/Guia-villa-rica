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

export function criarEstimador({ opcoes, avulsos, sinapi, casa, obras, cobertura, reais = { itens: {} } }) {
  const UFS = sinapi.ufs;
  const comp = sinapi.composicoes;
  const BDI = { prov: obras.bdi.mediana / 100, min: obras.bdi.min / 100, max: obras.bdi.max / 100, n: obras.bdi.n };
  const ADM = casa.administracaoLocal.percentual / 100;
  const opcaoPorId = Object.fromEntries(opcoes.opcoes.map((o) => [o.id, o]));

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

  // ---------- perguntas ----------
  function perguntasDe(op) {
    return op.perguntas.map((p) => {
      if (!p.ref) return p;
      const [o, id] = p.ref.split('.');
      const achada = opcaoPorId[o].perguntas.find((x) => x.id === id);
      if (!achada) throw new Error(`pergunta ${p.ref} não existe`);
      return achada;
    });
  }
  // Pergunta que depende de outra (campo "so") só vale quando a outra foi respondida ou tem padrão.
  // Se a outra foi só suposta pela conta (_suposta), a dependente fica de fora: assim a tela e a conta concordam.
  function ativa(p, escolha) {
    if (!p.so) return true;
    return Object.entries(p.so).every(([q, ids]) => escolha[q] && !escolha[q]._suposta && ids.includes(escolha[q].id));
  }

  // opção que só vale a partir de uma área (ex.: reforma completa = casa inteira)
  const cabe = (o, ent) => !o.areaMin || (ent.area ?? Infinity) >= o.areaMin;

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
        try {
          const x = cobertura({ largura: ctx.largura, comprimento: ctx.comprimento, alturaPilar: ctx.alturaPilar ?? 5, telha: t.id, sistema });
          if (!r || x.totais.kg_aco_estrutura < r.totais.kg_aco_estrutura) r = x;
        } catch (erro) { /* esse sistema não fecha neste vão */ }
      }
      if (!r) throw new Error('galpão: nenhum sistema (pórtico ou treliça) fecha com essas medidas');
      const kgTesoura = sinapi.acoKgPorTesoura['92620'];
      const med = op.medido || {};
      const fm = (k) => (med[k] ? { fatorMedido: { fator: med[k].fator, n: med[k].n, explica: med[k].explica } } : {});
      linhas.push(linhaNova('92620', r.totais.kg_aco_estrutura / kgTesoura, 'estrutura', {
        nota: `${r.totais.kg_aco_estrutura} kg de aço da estrutura, a preço de kg da tesoura de aço oficial (${kgTesoura} kg por tesoura)`
          + (med.estrutura ? `, vezes ${med.estrutura.fator} (medido em ${med.estrutura.n} licitações reais de galpão)` : ''),
        kgAco: r.totais.kg_aco_estrutura, ...fm('estrutura') }));
      linhas.push(linhaNova(t.codTelha, r.totais.area_telha_m2, 'cobertura'));
      const notaFund = med.fundacao ? { nota: `sapata vezes ${med.fundacao.fator}: baldrame, fôrma, bloco e estaca medidos em ${med.fundacao.n} licitações reais` } : {};
      linhas.push(linhaNova('96556', r.fundacao.concreto_m3, 'fundacao', { ...fm('fundacao'), ...notaFund }));
      linhas.push(linhaNova('104918', r.fundacao.aco_ca50_kg, 'fundacao', { ...fm('fundacao'), ...notaFund }));
      linhas.push(linhaNova('96521', r.fundacao.concreto_m3 * 1.5, 'fundacao', { nota: 'escavação = 1,5 x volume das sapatas (conta de geometria, conferir)', revisar: true, ...fm('fundacao') }));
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
        const cabe = cods.find((c) => comp[c].contribuintes >= ctx.pessoas);
        const cod = cabe || cods[cods.length - 1];
        // Sumidouro maior que o maior código: as licitações reais usam um só, maior (área de infiltração pelo solo), não vários.
        const n = cabe || parte === 'sumidouro' ? 1 : Math.ceil(ctx.pessoas / comp[cod].contribuintes);
        if (!cabe) {
          avisos.push(parte === 'sumidouro'
            ? `Mais de ${comp[cod].contribuintes} pessoas: a conta usa o maior sumidouro oficial. O tamanho certo depende do solo: peça projeto ao engenheiro.`
            : `Mais de ${comp[cod].contribuintes} pessoas: a conta usa ${n} unidades de ${parte}. Peça projeto ao engenheiro.`);
        }
        const fmF = (op.medido || {})[fossa.material];
        const extraF = fmF ? { fatorMedido: { fator: fmF.fator, n: fmF.n, explica: fmF.explica } } : {};
        const notaF = `atende até ${comp[cod].contribuintes} pessoas (texto da própria composição oficial)` + (fmF ? `; vezes ${fmF.fator} (medido em ${fmF.n} licitações reais)` : '');
        linhas.push(linhaNova(cod, n, 'hidraulica', { nota: notaF, ...extraF }));
      }
    }
    // fator medido que depende do tamanho (ex.: terraplenagem de lote pequeno sai mais caro por m³ nas licitações)
    for (const fx of op.fatoresMedidos || []) {
      if (ent[fx.entrada] != null && ent[fx.entrada] <= fx.ate) {
        linhas = linhas.map((l) => ((fx.exceto || []).includes(l.cod) ? l : { ...l, fatorMedido: { fator: (l.fatorMedido ? l.fatorMedido.fator : 1) * fx.fator, n: fx.n, explica: fx.explica } }));
        if (fx.aviso) avisos.push(fx.aviso);
        if (fx.incerteza) incMedido.push(fx.incerteza);
      }
    }
    linhas = linhas.filter((l) => l.qtd > 1e-9);
    return { linhas, avisos, ctx, incMedido };
  }

  function direto(linhas, uf) {
    let total = 0;
    for (const l of linhas) total += l.qtd * valorLinha(l, uf).unit;
    return total;
  }

  // ---------- escolhas: respondidas ou supostas ----------
  function resolver(op, ent, respostas, uf) {
    const escolha = {};
    for (const p of perguntasDe(op)) {
      if (!ativa(p, escolha)) continue;
      const r = respostas[p.id];
      if (r != null) {
        const o = p.opcoes.find((x) => x.id === String(r));
        if (!o) throw new Error(`resposta "${r}" não existe na pergunta ${p.id}`);
        if (!cabe(o, ent)) throw new Error(o.explica || `"${o.texto}" precisa de pelo menos ${o.areaMin} m²`);
        escolha[p.id] = o;
      } else if (p.padrao != null) {
        escolha[p.id] = p.opcoes.find((x) => x.id === p.padrao);
      } else {
        // sem resposta e sem padrão: fica com a opção do meio (pelo custo)
        const tot = p.opcoes.filter((o) => cabe(o, ent)).map((o) => ({ o, t: direto(montar(op, ent, { ...escolha, [p.id]: o }).linhas, uf) }));
        tot.sort((a, b) => a.t - b.t);
        escolha[p.id] = { ...tot[(tot.length - 1) >> 1].o, _suposta: true };
      }
    }
    return escolha;
  }

  function conferirEntradas(op, entradas) {
    const ent = {};
    const presumidas = [];
    for (const e of op.entradas) {
      let v = entradas[e.id];
      if (v == null || v === '') {
        if (e.obrigatoria) throw new Error(`falta ${e.id}: ${e.texto}`);
        v = e.padrao;
        presumidas.push({ id: e.id, texto: e.texto, nome: e.nome, valor: v, unidade: e.unidade });
      }
      v = Number(v);
      if (!Number.isFinite(v)) throw new Error(`${e.id} precisa ser número`);
      if (v < e.min || v > e.max) throw new Error(`${e.id} fora do limite (${e.min} a ${e.max} ${e.unidade})`);
      ent[e.id] = v;
    }
    return { ent, presumidas };
  }

  function incertezaBase(op) {
    if (op.incerteza === 'backtest-casas') return obras.conferencia;
    return op.incerteza;
  }

  function pesosDasPerguntas(op, ent, uf) {
    const fatorAdm = op.administracaoLocal ? 1 + ADM : 1;
    const base = resolver(op, ent, {}, uf);
    const T = direto(montar(op, ent, base).linhas, uf) * fatorAdm;
    const pesos = {};
    for (const p of perguntasDe(op)) {
      // pergunta dependente: pesa com a pergunta de cima numa resposta em que ela vale;
      // cada resposta é refeita inteira, com as perguntas que dependem dela no padrão
      const resp = {};
      if (!ativa(p, base)) {
        for (const [q, ids] of Object.entries(p.so || {})) {
          const pai = perguntasDe(op).find((x) => x.id === q);
          resp[q] = ids.find((id) => cabe(pai.opcoes.find((o) => o.id === id), ent));
        }
        if (Object.values(resp).some((v) => v == null)) { pesos[p.id] = 0.01; continue; }
      }
      const ts = p.opcoes.filter((o) => cabe(o, ent)).map((o) => direto(montar(op, ent, resolver(op, ent, { ...resp, [p.id]: o.id }, uf)).linhas, uf) * fatorAdm);
      pesos[p.id] = (Math.max(...ts) - Math.min(...ts)) / T || 0.01;
    }
    return pesos;
  }

  // ---------- a estimativa ----------
  function estimar({ opcao, uf, entradas = {}, respostas = {} }) {
    const op = opcaoPorId[opcao];
    if (!op) throw new Error(`opção ${opcao} não existe`);
    if (!UFS.includes(uf)) throw new Error(`estado ${uf} não existe`);
    const { ent, presumidas } = conferirEntradas(op, entradas);
    const fatorAdm = op.administracaoLocal ? 1 + ADM : 1;
    const total = (esc) => direto(montar(op, ent, esc).linhas, uf) * fatorAdm;

    const escolha = resolver(op, ent, respostas, uf);
    const { linhas, avisos, incMedido } = montar(op, ent, escolha);
    const T = direto(linhas, uf) * fatorAdm;

    // quanto cada pergunta sem resposta ainda pode mexer no preço
    const faltam = [];
    for (const p of perguntasDe(op)) {
      if (!escolha[p.id] || respostas[p.id] != null) continue;
      // cada outra resposta é refeita inteira: as perguntas que dependem dela entram com o padrão
      const ts = p.opcoes.filter((o) => cabe(o, ent)).map((o) => total(resolver(op, ent, { ...respostas, [p.id]: o.id }, uf)));
      const baixo = Math.max(0, T - Math.min(...ts));
      const alto = Math.max(0, Math.max(...ts) - T);
      faltam.push({ id: p.id, texto: p.texto, supostoComo: escolha[p.id].texto, baixo, alto, impacto: baixo + alto });
    }
    faltam.sort((a, b) => b.impacto - a.impacto || a.id.localeCompare(b.id));

    // margens que ficam mesmo com tudo respondido
    const inc = incertezaBase(op);
    const fixasAbaixo = [inc.abaixo, (BDI.prov - BDI.min) / (1 + BDI.prov)];
    const fixasAcima = [inc.acima, (BDI.max - BDI.prov) / (1 + BDI.prov)];
    const revisar = new Set();
    const avisosFinais = [...(op.avisos || [])];
    // margem extra, conferência do engenheiro e aviso só valem para o que a pessoa respondeu;
    // o que não respondeu já entra na faixa pelas opções que faltam
    for (const [id, o] of Object.entries(escolha)) {
      if (respostas[id] == null) continue;
      if (o.incertezaExtra) { fixasAbaixo.push(o.incertezaExtra.abaixo); fixasAcima.push(o.incertezaExtra.acima); }
      if (o.revisarEngenheiro) revisar.add(`${id}: ${o.texto}`);
      if (o.aviso) avisosFinais.push(o.aviso);
    }
    for (const i of incMedido) { fixasAbaixo.push(i.abaixo); fixasAcima.push(i.acima); }
    if (op.revisarEngenheiro) revisar.add(op.titulo);
    if (op.faixaMedida && (ent.area < op.faixaMedida.areaMin || ent.area > op.faixaMedida.areaMax)) {
      const f = ent.area < op.faixaMedida.areaMin ? op.faixaMedida.menor : op.faixaMedida.maior;
      fixasAbaixo.push(f.abaixo);
      fixasAcima.push(f.acima);
      avisosFinais.push(`As obras reais conferidas têm perto de 54 m². Para ${ent.area} m² a margem fica maior: ${f.explica}`);
      revisar.add('casa fora da faixa de área medida');
    }
    // alerta por medida (ex.: desnível acima de 2 m pede muro de arrimo e engenheiro)
    for (const a of op.alertas || []) {
      if (!(ent[a.entrada] > a.maiorQue)) continue;
      avisosFinais.push(a.texto);
      if (a.revisarEngenheiro) revisar.add(a.texto);
      if (a.incerteza) { fixasAbaixo.push(a.incerteza.abaixo); fixasAcima.push(a.incerteza.acima); }
    }
    for (const a of avisos) avisosFinais.push(a);
    for (const e of presumidas.filter((x) => x.valor !== 0 && ativa(op.entradas.find((y) => y.id === x.id), escolha))) avisosFinais.push(`Usamos ${e.nome || e.texto.toLowerCase()} = ${e.valor} ${e.unidade}. Diga a medida certa para acertar a conta.`);

    const k = 1 + BDI.prov;
    const prov = T * k;
    const fixoAbaixo = quadratura(fixasAbaixo) * prov;
    const fixoAcima = quadratura(fixasAcima) * prov;
    const abaixo = quadratura([fixoAbaixo, ...faltam.map((f) => f.baixo * k)]);
    const acima = quadratura([fixoAcima, ...faltam.map((f) => f.alto * k)]);
    const centavos = (x) => Math.round(x);
    const referencia = { min: centavos(prov - abaixo), provavel: centavos(prov), max: centavos(prov + acima) };

    // termômetro: quanto do peso das perguntas já foi respondido. O peso de cada pergunta é
    // o quanto ela mexe no preço com todas as outras no padrão (fixo: não muda com as respostas).
    const pesos = pesosDasPerguntas(op, ent, uf);
    let pesoTotal = 0;
    let pesoRespondido = 0;
    for (const p of perguntasDe(op)) {
      if (!escolha[p.id]) continue;
      const w = pesos[p.id] ?? 0;
      pesoTotal += w;
      if (respostas[p.id] != null) pesoRespondido += w;
    }
    // as medidas obrigatórias já valem 25%; as perguntas enchem os outros 75%, pelo peso
    const pct = pesoTotal > 0 ? 25 + Math.round((75 * pesoRespondido) / pesoTotal) : 100;
    const [, nivel, rotulo] = NIVEIS.find(([m]) => pct >= m);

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
        fonte: l.cod.startsWith('R:') ? `medido em ${real(l.cod).n} licitações reais (PNCP), preço nacional${l.fatorMedido ? ` × ${l.fatorMedido.fator} medido em ${l.fatorMedido.n} licitações reais` : ''}` : v.planilha ? 'planilha da obra de referência, corrigida para o estado' : `SINAPI ${sinapi.mes} ${uf}${v.faltou ? ' (sem preço no estado: mediana do país)' : ''}${l.fatorMedido ? ` × ${l.fatorMedido.fator} medido em ${l.fatorMedido.n} licitações reais` : ''}`,
        ...(l.nota ? { nota: l.nota } : {}) };
    });
    if (op.administracaoLocal) porEtapa.administracao = T - T / fatorAdm;
    const etapas = Object.entries(porEtapa).map(([id, v]) => ({ id, nome: opcoes.etapas[id] || id, valor: centavos(v * k), pct: Math.round((1000 * v) / T) / 10 }))
      .sort((a, b) => b.valor - a.valor);
    if (faltouPreco) avisosFinais.push('Algum serviço não tem preço oficial neste estado; usamos a mediana do país.');

    const merc = opcoes.mercados[op.mercado];
    let mercado = { texto: merc.texto };
    if (op.mercado === 'licitacoes-casas' || merc.fatores) {
      const m = merc.fatores || obras.mercado;
      mercado = {
        min: centavos(referencia.min * m.min), provavel: centavos(prov * m.mediana), max: centavos(referencia.max * m.max),
        texto: merc.texto.replace('{min}', Math.round(m.min * 100)).replace('{max}', Math.round(m.max * 100)).replace('{med}', Math.round(m.mediana * 100)).replace('{n}', m.n),
      };
    }

    const fontes = [
      { texto: `SINAPI (Caixa), ${sinapi.mes}, ${uf}, sem desoneração`, link: 'https://www.caixa.gov.br/poder-publico/modernizacao-gestao/sinapi/Paginas/default.aspx' },
      { texto: `BDI de ${(BDI.prov * 100).toFixed(2).replace('.', ',')}%: mediana de ${BDI.n} licitações reais de casas no PNCP`, link: 'https://pncp.gov.br' },
    ];
    if (op.base.tipo === 'casa-referencia') fontes.push({ texto: `Quantidades da obra real: ${casa.fonte.obra}`, link: casa.fonte.pncp });
    if (linhas.some((l) => l.cod.startsWith('R:'))) fontes.push({ texto: reais.fonte, link: 'https://pncp.gov.br' });
    if (usouPlanilha) fontes.push({ texto: 'Poucos itens sem código oficial usam o preço da própria planilha da obra, corrigido para o estado', link: casa.fonte.pncp });

    return {
      opcao: op.id, titulo: op.titulo, uf, mes: sinapi.mes,
      referencia,
      ...(ent.area ? { porM2: { min: centavos(referencia.min / ent.area), provavel: centavos(prov / ent.area), max: centavos(referencia.max / ent.area) } } : {}),
      mercado,
      composicao: { direto: centavos(T / fatorAdm), administracaoLocal: centavos(T - T / fatorAdm), bdiPct: Math.round(BDI.prov * 10000) / 100 },
      precisao: {
        pct, nivel, rotulo,
        faixaPct: { abaixo: Math.round((100 * abaixo) / prov), acima: Math.round((100 * acima) / prov) },
        proxima: faltam[0] ? { id: faltam[0].id, texto: faltam[0].texto } : null,
        faltam: faltam.map((f) => ({ id: f.id, texto: f.texto, supostoComo: f.supostoComo, impacto: centavos(f.impacto * k) })),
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
  function formulario(opcao, respostas = {}) {
    const op = opcaoPorId[opcao];
    if (!op) throw new Error(`opção ${opcao} não existe`);
    const escolha = {};
    const perguntas = [];
    for (const p of perguntasDe(op)) {
      if (!ativa(p, escolha)) continue;
      const r = respostas[p.id];
      if (r != null) {
        const o = p.opcoes.find((x) => x.id === String(r));
        if (!o) throw new Error(`resposta "${r}" não existe na pergunta ${p.id}`);
        escolha[p.id] = o;
      } else if (p.padrao != null) {
        escolha[p.id] = p.opcoes.find((x) => x.id === p.padrao);
      }
      perguntas.push({ id: p.id, texto: p.texto, ajuda: p.ajuda, obrigatoria: !!p.obrigatoria, padrao: p.padrao ?? null,
        opcoes: p.opcoes.map((o) => ({ id: o.id, texto: o.texto, ...(o.areaMin ? { areaMin: o.areaMin } : {}) })) });
    }
    // medida que depende de uma resposta (campo "so") só aparece quando a resposta pede
    return { id: op.id, titulo: op.titulo, absorve: op.absorve, entradas: op.entradas.filter((e) => ativa(e, escolha)), perguntas };
  }

  // ---------- serviço avulso ----------
  const servicos = avulsos.grupos.flatMap((g) => g.servicos.map((s) => ({ ...s, grupo: g.id, grupoTitulo: g.titulo })));
  const semAcento = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  function buscarServicos(texto) {
    const palavras = semAcento(texto).split(/\s+/).filter((w) => w.length > 1);
    if (!palavras.length) return { servicos: [], semReferencia: [] };
    const bate = (t) => palavras.every((w) => semAcento(t).includes(w));
    return {
      servicos: servicos.filter((s) => bate(`${s.titulo} ${s.grupoTitulo}`)).map((s) => ({ id: s.id, titulo: s.titulo, grupo: s.grupo })),
      semReferencia: avulsos.semReferenciaOficial.filter(bate).map((t) => ({ titulo: t, texto: avulsos.textoSemReferencia })),
    };
  }
  function maisPedidos() {
    return avulsos.grupos.map((g) => ({ id: g.id, titulo: g.titulo,
      servicos: g.maisPedidos.slice(0, 6).map((id) => { const s = g.servicos.find((x) => x.id === id); return { id, titulo: s.titulo, pergunta: s.pergunta, un: s.un, opcoes: s.opcoes?.map((o) => ({ id: o.id, texto: o.texto })) }; }) }));
  }
  function estimarAvulso({ servico, uf, q = 1, opcao }) {
    const s = servicos.find((x) => x.id === servico);
    if (!s) throw new Error(`serviço ${servico} não existe`);
    if (!UFS.includes(uf)) throw new Error(`estado ${uf} não existe`);
    q = Number(q);
    if (!(q > 0 && q <= 10000)) throw new Error('quantidade fora do limite');
    let kit = s.kit;
    if (s.opcoes) {
      const o = opcao == null ? s.opcoes[0] : s.opcoes.find((x) => x.id === String(opcao));
      if (!o) throw new Error(`opção "${opcao}" não existe no serviço ${servico}`);
      kit = o.kit;
    }
    const linhas = kit.map((k) => linhaNova(k.cod, avaliar(k.qtd, { q }), s.grupo));
    const T = direto(linhas, uf);
    const k = 1 + BDI.prov;
    const prov = T * k;
    const inc = avulsos.incerteza;
    const abaixo = quadratura([inc.abaixo, (BDI.prov - BDI.min) / k]) * prov;
    const acima = quadratura([inc.acima, (BDI.max - BDI.prov) / k]) * prov;
    return {
      servico: s.id, titulo: s.titulo, uf, mes: sinapi.mes, q,
      referencia: { min: Math.round(prov - abaixo), provavel: Math.round(prov), max: Math.round(prov + acima) },
      mercado: { texto: opcoes.mercados['servico-pequeno'].texto },
      linhas: linhas.map((l) => { const v = valorLinha(l, uf); return { cod: l.cod, desc: l.desc, un: l.un, qtd: Math.round(l.qtd * 1000) / 1000, unitario: v.unit, valor: Math.round(l.qtd * v.unit) }; }),
      avisos: [s.aviso, s.nota].filter(Boolean),
      revisarEngenheiro: s.revisarEngenheiro ? [s.titulo] : [],
      fontes: [{ texto: `SINAPI (Caixa), ${sinapi.mes}, ${uf}, sem desoneração`, link: 'https://www.caixa.gov.br/poder-publico/modernizacao-gestao/sinapi/Paginas/default.aspx' }],
    };
  }

  return {
    ufs: UFS, mes: sinapi.mes,
    listarOpcoes: () => opcoes.opcoes.map((o) => ({ id: o.id, titulo: o.titulo, absorve: o.absorve })),
    formulario, estimar, estimarAvulso, buscarServicos, maisPedidos,
    _interno: { montar: (opcao, ent, respostas, uf) => { const op = opcaoPorId[opcao]; return montar(op, ent, resolver(op, ent, respostas, uf)); } },
  };
}
