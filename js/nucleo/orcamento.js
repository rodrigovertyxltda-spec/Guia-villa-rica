// Orçamento em três camadas: preço de mercado (tabela de exemplo), orçamento da obra
// (quantidade vigente × preço) e custo real (compras e pagamentos registrados).
// Compra e pagamento nunca mudam o orçamento: aparecem ao lado, na planilha.

import { itemAtivo, vale, porId, rotulo, SELO_PRECO_DE_EXEMPLO, SELO_REFERENCIA } from './modelo.js';
import { arredondar, vezes, somar, repartir } from './dinheiro.js';
import { noPeriodo, diaDoInstante } from './datas.js';
import { avancoDaObra, ordenarEtapas, percentualDaEtapa } from './cronograma.js';
import { montarCsv, dinheiro, numero } from './csv.js';
import { saldoDoVale } from './folha.js';

export { saldoDoVale };

/** @typedef {import('./modelo.js').Obra} Obra */
/** @typedef {import('./modelo.js').Item} Item */
/** @typedef {import('./modelo.js').Compra} Compra */
/** @typedef {import('./modelo.js').Pagamento} Pagamento */
/** @typedef {import('./modelo.js').Combinado} Combinado */
/** @typedef {import('./modelo.js').Vale} Vale */

/** A faixa de custo só mexe na parte estimada. */
export const FATOR_MINIMO = 0.85;
export const FATOR_MAXIMO = 1.2;

/**
 * Tudo que é preciso para dar preço a um item: a tabela do mês da obra e os
 * multiplicadores do padrão dela.
 * @typedef {object} ContextoDePreco
 * @property {string|null} mes mês de referência da tabela
 * @property {string|null} regiao
 * @property {Record<string, {descricao?: string, unidade?: string, preco: number, categoria?: string}>} tabela
 * @property {{material: number, 'mao-de-obra': number}} multiplicadores
 * @property {boolean} exemplo a tabela é de exemplo
 * @property {Record<string, Record<string, {preco: number}>>} [meses] a tabela inteira, mês a mês (para o
 *   alerta de compra acima do preço, que olha o mês que valia quando a compra foi registrada)
 */

/**
 * Monta o contexto de preço de uma obra.
 * A obra do pacote de conteúdo que ainda não tem tabela de preços (tabelaPrecos null) não recebe NENHUM preço
 * de exemplo: o contexto dela sai sem tabela, sem os meses e sem a marca de exemplo. Nela só vale o preço que
 * a pessoa informou, como foi digitado (o multiplicador do padrão é só do preço de tabela).
 * @param {Obra} obra
 * @param {import('./modelo.js').TabelaDePrecos} precos conteúdo de dados/precos-exemplo.json
 * @param {import('./modelo.js').Padroes} padroes conteúdo de dados/padroes.json
 * @returns {ContextoDePreco}
 */
export function contextoDePreco(obra, precos, padroes) {
  const mes = mesDaTabelaDaObra(obra);
  const doPadrao = padroes?.[obra?.padrao] ?? {};
  const fator = (categoria) => {
    const valor = Number(doPadrao[categoria]);
    return Number.isFinite(valor) && valor > 0 ? valor : 1;
  };
  const multiplicadores = { material: fator('material'), 'mao-de-obra': fator('mao-de-obra') };
  if (obra && !obraUsaExemplo(obra)) {
    return { mes: null, regiao: null, tabela: {}, multiplicadores, exemplo: false, meses: {} };
  }
  return {
    mes,
    regiao: obra?.tabelaPrecos?.regiao ?? precos?.regiao ?? null,
    tabela: (mes && precos?.meses?.[mes]) || {},
    multiplicadores,
    exemplo: precos?.exemplo !== false,
    meses: precos?.meses && typeof precos.meses === 'object' ? precos.meses : {},
  };
}

/**
 * Mês da tabela de preços que vale na obra agora ('AAAA-MM'), ou null se a obra não tem tabela
 * (é o caso da obra do pacote). É este valor que a compra guarda em `tabelaMes` quando é registrada.
 * @param {Obra|null|undefined} obra
 * @returns {string|null}
 */
export function mesDaTabelaDaObra(obra) {
  const mes = obra?.tabelaPrecos?.mes;
  return typeof mes === 'string' && mes ? mes : null;
}

/**
 * A virada do mês da tabela vale para esta obra? Só para a obra aberta que já tem tabela de preços.
 * Obra fechada é arquivo e não muda; obra sem tabela (a do pacote) continua sem: a virada não cria tabela nela.
 * @param {Obra|null|undefined} obra
 * @returns {boolean}
 */
export function obraEntraNaViradaDoMes(obra) {
  if (!obra || obra.removido || obra.situacao === 'fechada') return false;
  return Boolean(obra.tabelaPrecos && typeof obra.tabelaPrecos === 'object');
}

/**
 * A obra tem número que vem de preço ou de índice de exemplo?
 * Vale para toda obra, menos a do pacote de conteúdo que ainda não tem tabela de preços:
 * nela as quantidades vêm do pacote e só entra preço que a pessoa informou.
 * É esta resposta que decide se a tela e o documento da obra mostram "preço de exemplo".
 * @param {Obra|null|undefined} obra
 * @returns {boolean}
 */
export function obraUsaExemplo(obra) {
  if (!obra) return false;
  return !(obra.pacote === true && !obra.tabelaPrecos);
}

/**
 * O mesmo contexto, com a tabela de outro mês (os multiplicadores do padrão não mudam).
 * Sem a tabela daquele mês, devolve o contexto como veio.
 * @param {ContextoDePreco} contexto
 * @param {string|null|undefined} mes 'AAAA-MM'
 * @returns {ContextoDePreco}
 */
export function contextoNoMes(contexto, mes) {
  if (!mes || !contexto || mes === contexto.mes) return contexto;
  const tabela = contexto.meses && Object.hasOwn(contexto.meses, mes) ? contexto.meses[mes] : null;
  return tabela ? { ...contexto, mes, tabela } : contexto;
}

/**
 * Meses que a tabela tem, do mais antigo ao mais novo.
 * @param {import('./modelo.js').TabelaDePrecos} precos
 * @returns {string[]}
 */
export function mesesDaTabela(precos) {
  return Object.keys(precos?.meses ?? {}).sort();
}

/**
 * Mês seguinte da tabela (para a virada do mês), ou null se a obra já está no último.
 * @param {import('./modelo.js').TabelaDePrecos} precos
 * @param {string|null} mesAtual
 * @returns {string|null}
 */
export function proximoMesDaTabela(precos, mesAtual) {
  return mesesDaTabela(precos).find((mes) => mes > String(mesAtual ?? '')) ?? null;
}

/**
 * Quanto a escolha da conversa "Detalhar a obra" multiplica o preço de tabela de um item (`item.fatorDaEscolha`, que
 * vem de js/nucleo/detalhes.js pelo banco dados/detalhes.json). Sem escolha, 1. Nunca negativo nem zero.
 * - acréscimo (peça a mais, mais quantidade, outro sistema de obra): multiplica sempre, em todo padrão;
 * - troca de acabamento: menor que 1 multiplica; maior que 1 só paga o que passa do multiplicador do padrão (fica o
 *   maior dos dois, nunca os dois multiplicados), porque o padrão alto já paga parte do acabamento melhor.
 * @param {{acrescimo?: number, troca?: number}|null|undefined} fator
 * @param {number} [doPadrao] o multiplicador do padrão para a categoria do item
 * @returns {number}
 */
export function multiplicadorDaEscolha(fator, doPadrao = 1) {
  if (!fator || typeof fator !== 'object') return 1;
  const positivo = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 1);
  const acrescimo = positivo(fator.acrescimo);
  const troca = positivo(fator.troca);
  const padrao = positivo(doPadrao);
  const daTroca = troca > 1 ? Math.max(1, troca / Math.max(1, padrao)) : troca;
  return acrescimo * daTroca;
}

/**
 * Preço unitário de um item.
 * - 'tabela': preço da tabela do mês da obra × multiplicador do padrão para a categoria (× a escolha da conversa
 *   "Detalhar a obra", quando o item tem `fatorDaEscolha`: ver multiplicadorDaEscolha);
 * - 'informado': o código não está na tabela e alguém digitou o preço;
 * - 'sem-preco': sem preço de referência e sem preço digitado.
 * @param {Item} item
 * @param {ContextoDePreco} contexto
 * @returns {{preco: number|null, origem: 'tabela'|'informado'|'sem-preco'}}
 */
export function precoDoItem(item, contexto) {
  const daTabela = contexto?.tabela?.[item?.codigo];
  if (daTabela && Number.isFinite(Number(daTabela.preco)) && Number(daTabela.preco) >= 0) {
    const categoria = item.categoria || daTabela.categoria || 'material';
    const fator = contexto.multiplicadores?.[categoria] ?? 1;
    const daEscolha = item.fatorDaEscolha ? multiplicadorDaEscolha(item.fatorDaEscolha, fator) : 1;
    return { preco: arredondar(Number(daTabela.preco) * fator * daEscolha), origem: 'tabela' };
  }
  const informado = item?.precoInformado;
  if (typeof informado === 'number' && Number.isFinite(informado) && informado >= 0) {
    return { preco: arredondar(informado), origem: 'informado' };
  }
  return { preco: null, origem: 'sem-preco' };
}

/**
 * Valor orçado de um item: quantidade × preço. Sem preço, valor nulo (fica fora do total).
 * Item retirado ou removido vale zero.
 * @param {Item} item
 * @param {ContextoDePreco} contexto
 * @returns {{valor: number|null, preco: number|null, origem: 'tabela'|'informado'|'sem-preco'}}
 */
export function valorDoItem(item, contexto) {
  const { preco, origem } = precoDoItem(item, contexto);
  if (!itemAtivo(item)) return { valor: 0, preco, origem };
  if (preco === null) return { valor: null, preco, origem };
  return { valor: vezes(Number(item.quantidade) || 0, preco), preco, origem };
}

/**
 * Orçamento da obra: um número só, soma de quantidade × preço dos itens ativos.
 * percentualConfirmado = valor dos itens confirmados ÷ orçamento. Com orçamento zero (obra sem
 * preços, como as do pacote de conteúdo), vale a contagem: itens confirmados ÷ itens ativos.
 * A faixa vai de FATOR_MINIMO a FATOR_MAXIMO da parte estimada. Com `faixasPorServico` (as escolhas do "Detalhar a
 * obra", js/nucleo/detalhes.js: chão fraco, terreno em declive, vão grande...), o topo da faixa dos itens estimados das
 * etapas daqueles serviços vai até o `maximo` da escolha (o maior que valer); o total e o mínimo não mudam.
 * @param {Item[]} itens
 * @param {ContextoDePreco} contexto
 * @param {{etapas?: Array<{id: string, servico?: string}>, faixas?: Array<{servicos: string|string[], maximo: number}>}} [faixasPorServico]
 *   etapas: as etapas da obra (o serviço de cada item vem da etapa dele); faixas: os efeitos "faixa" das escolhas
 * @returns {{
 *   total: number, confirmado: number, estimado: number, minimo: number, maximo: number,
 *   percentualConfirmado: number, material: number, maoDeObra: number,
 *   semPreco: number, itensSemPreco: string[], comPrecoInformado: number, itens: number,
 *   exemplo: boolean, mes: string|null
 * }}
 */
export function orcamentoDaObra(itens, contexto, faixasPorServico = null) {
  let confirmado = 0;
  let estimado = 0;
  let material = 0;
  let maoDeObra = 0;
  let comPrecoInformado = 0;
  let contados = 0;
  let itensConfirmados = 0;
  const itensSemPreco = [];
  for (const item of itens || []) {
    if (!itemAtivo(item)) continue;
    contados += 1;
    if (item.origem === 'confirmado') itensConfirmados += 1;
    const { valor, origem } = valorDoItem(item, contexto);
    if (valor === null) { itensSemPreco.push(item.id); continue; }
    if (origem === 'informado') comPrecoInformado += 1;
    if (item.origem === 'confirmado') confirmado += valor; else estimado += valor;
    if (item.categoria === 'mao-de-obra') maoDeObra += valor; else material += valor;
  }
  const total = confirmado + estimado;
  const topoPorServico = topoDaFaixaPorServico(itens, contexto, faixasPorServico);
  return {
    total,
    confirmado,
    estimado,
    minimo: confirmado + arredondar(estimado * FATOR_MINIMO),
    maximo: confirmado + (topoPorServico ?? arredondar(estimado * FATOR_MAXIMO)),
    percentualConfirmado: total > 0
      ? arredondar((confirmado / total) * 100)
      : (contados > 0 ? arredondar((itensConfirmados / contados) * 100) : 0),
    material,
    maoDeObra,
    semPreco: itensSemPreco.length,
    itensSemPreco,
    comPrecoInformado,
    itens: contados,
    exemplo: contexto?.exemplo !== false,
    mes: contexto?.mes ?? null,
  };
}

/**
 * O topo da parte estimada com a faixa por serviço (veja orcamentoDaObra), em centavos, ou null quando nenhuma faixa
 * mexe em item nenhum (aí vale estimado × FATOR_MAXIMO). Fator de faixa só positivo e só para alargar o topo.
 */
function topoDaFaixaPorServico(itens, contexto, faixasPorServico) {
  const faixas = (Array.isArray(faixasPorServico?.faixas) ? faixasPorServico.faixas : [])
    .filter((f) => f && typeof f.maximo === 'number' && Number.isFinite(f.maximo) && f.maximo > FATOR_MAXIMO);
  if (!faixas.length) return null;
  const servicoDaEtapa = new Map((Array.isArray(faixasPorServico.etapas) ? faixasPorServico.etapas : [])
    .filter((e) => e && e.id).map((e) => [e.id, e.servico]));
  let noTopo = 0;
  let mudou = false;
  for (const item of itens || []) {
    if (!itemAtivo(item) || item.origem === 'confirmado') continue;
    const { valor } = valorDoItem(item, contexto);
    if (valor === null) continue;
    const servico = servicoDaEtapa.get(item.etapa) ?? '';
    let topo = FATOR_MAXIMO;
    for (const f of faixas) if ((Array.isArray(f.servicos) ? f.servicos : [f.servicos]).includes(servico)) topo = Math.max(topo, f.maximo);
    if (topo !== FATOR_MAXIMO) mudou = true;
    noTopo += valor * topo;
  }
  return mudou ? arredondar(noTopo) : null;
}

/**
 * Valor orçado de cada item ativo (nulo quando o item está sem preço).
 * @param {Item[]} itens
 * @param {ContextoDePreco} contexto
 * @returns {Record<string, number|null>}
 */
export function orcadoPorItem(itens, contexto) {
  const mapa = {};
  for (const item of itens || []) if (itemAtivo(item)) mapa[item.id] = valorDoItem(item, contexto).valor;
  return mapa;
}

/**
 * Valor orçado de cada etapa. Itens sem etapa ficam na chave ''.
 * @param {Item[]} itens
 * @param {ContextoDePreco} contexto
 * @returns {Record<string, number>}
 */
export function orcadoPorEtapa(itens, contexto) {
  const mapa = {};
  for (const item of itens || []) {
    if (!itemAtivo(item)) continue;
    const { valor } = valorDoItem(item, contexto);
    const chave = item.etapa || '';
    mapa[chave] = (mapa[chave] ?? 0) + (valor ?? 0);
  }
  return mapa;
}

/**
 * Valor líquido de uma compra: o valor pago menos o que foi devolvido, nunca abaixo de zero.
 * @param {Compra} compra
 * @returns {number}
 */
export function valorLiquidoDaCompra(compra) {
  const valor = arredondar(Number(compra?.valor) || 0);
  const devolvido = arredondar(Number(compra?.devolucao?.valor) || 0);
  return Math.max(0, valor - Math.max(0, devolvido));
}

/**
 * Custo real da obra: o que foi registrado em compras e em pagamentos.
 * - compra com itens ligados conta no item e na etapa do item; o valor pago (já sem a
 *   devolução) é repartido entre as linhas na proporção do valor de cada uma;
 * - compra sem itens, ou linha sem item da lista, conta como "não distribuída";
 * - pagamento pago por diária e por fixo conta em mão de obra da obra, sem etapa;
 * - pagamento pago por empreitada e por m² conta nas etapas do combinado, em partes iguais;
 * - vale ainda não descontado é dinheiro que já saiu: conta como adiantamento, sem etapa.
 * @param {{compras?: Compra[], pagamentos?: Pagamento[], combinados?: Combinado[], vales?: Vale[], itens?: Item[]}} dados
 * @returns {{
 *   total: number,
 *   compras: {total: number, material: number, servico: number, devolvido: number, naoDistribuido: number},
 *   maoDeObra: {total: number, semEtapa: number, adiantamentos: number,
 *               porForma: {diaria: number, empreitada: number, m2: number, fixo: number}},
 *   porEtapa: Record<string, number>, porItem: Record<string, number>,
 *   maoDeObraPorEtapa: Record<string, number>, quantidadePorItem: Record<string, number>
 * }}
 */
export function custoReal(dados) {
  const itens = porId(dados?.itens);
  const combinados = porId(dados?.combinados);
  const compras = { total: 0, material: 0, servico: 0, devolvido: 0, naoDistribuido: 0 };
  const maoDeObra = { total: 0, semEtapa: 0, adiantamentos: 0, porForma: { diaria: 0, empreitada: 0, m2: 0, fixo: 0 } };
  const porEtapa = {};
  const porItem = {};
  const maoDeObraPorEtapa = {};
  const quantidadePorItem = {};
  const acrescentar = (mapa, chave, valor) => { mapa[chave] = (mapa[chave] ?? 0) + valor; };

  for (const compra of dados?.compras || []) {
    if (!vale(compra)) continue;
    const liquido = valorLiquidoDaCompra(compra);
    compras.total += liquido;
    compras.devolvido += arredondar(Number(compra.valor) || 0) - liquido;
    if (compra.tipo === 'servico') compras.servico += liquido; else compras.material += liquido;
    const linhas = Array.isArray(compra.itens) ? compra.itens : [];
    if (linhas.length === 0) { compras.naoDistribuido += liquido; continue; }
    const partes = repartir(liquido, linhas.map((l) => Number(l.valor) || 0));
    linhas.forEach((linha, i) => {
      const item = linha.item ? itens.get(linha.item) : null;
      if (!item) { compras.naoDistribuido += partes[i]; return; }
      acrescentar(porItem, item.id, partes[i]);
      acrescentar(quantidadePorItem, item.id, Number(linha.quantidade) || 0);
      if (item.etapa) acrescentar(porEtapa, item.etapa, partes[i]);
    });
  }

  for (const pagamento of dados?.pagamentos || []) {
    if (!vale(pagamento) || pagamento.situacao !== 'pago') continue;
    for (const linha of pagamento.linhas || []) {
      const valor = arredondar(Number(linha.valor) || 0);
      if (valor === 0) continue;
      maoDeObra.total += valor;
      if (Object.prototype.hasOwnProperty.call(maoDeObra.porForma, linha.forma)) maoDeObra.porForma[linha.forma] += valor;
      const etapas = (linha.forma === 'empreitada' || linha.forma === 'm2')
        ? (combinados.get(linha.combinado)?.etapas ?? []).filter(Boolean)
        : [];
      if (etapas.length === 0) { maoDeObra.semEtapa += valor; continue; }
      repartir(valor, etapas.map(() => 1)).forEach((parte, i) => {
        acrescentar(porEtapa, etapas[i], parte);
        acrescentar(maoDeObraPorEtapa, etapas[i], parte);
      });
    }
  }

  for (const valeDado of dados?.vales || []) {
    if (!vale(valeDado)) continue;
    const saldo = saldoDoVale(valeDado);
    maoDeObra.adiantamentos += saldo;
    maoDeObra.semEtapa += saldo;
    maoDeObra.total += saldo;
  }

  return {
    total: compras.total + maoDeObra.total,
    compras,
    maoDeObra,
    porEtapa,
    porItem,
    maoDeObraPorEtapa,
    quantidadePorItem,
  };
}

/**
 * Dinheiro que saiu em um período: compras (já sem devolução) pela data da compra,
 * pagamentos pagos pelo dia do pagamento e vales pelo dia do vale.
 * A soma de todos os períodos é igual ao custo real da obra.
 * @param {{compras?: Compra[], pagamentos?: Pagamento[], vales?: Vale[]}} dados
 * @param {{de: string|null, ate: string}} periodo
 * @returns {{compras: number, pagamentos: number, vales: number, total: number}}
 */
export function gastoDoPeriodo(dados, periodo) {
  const compras = somar((dados?.compras || [])
    .filter((c) => vale(c) && noPeriodo(diaDoInstante(c.data), periodo))
    .map(valorLiquidoDaCompra));
  const pagamentos = somar((dados?.pagamentos || [])
    .filter((p) => vale(p) && p.situacao === 'pago' && noPeriodo(diaDoInstante(p.pagoEm), periodo))
    .map((p) => Number(p.valor) || 0));
  const vales = somar((dados?.vales || [])
    .filter((v) => vale(v) && noPeriodo(diaDoInstante(v.dia), periodo))
    .map((v) => Number(v.valor) || 0));
  return { compras, pagamentos, vales, total: compras + pagamentos + vales };
}

/**
 * Linhas de compra em que o preço pago por unidade ficou acima do preço de referência da tabela.
 * A comparação usa o mês de tabela que valia na obra quando a compra foi registrada (compra.tabelaMes);
 * sem esse mês na compra (ou sem a tabela dele no contexto), usa o mês do contexto.
 * Compra sem itens não gera alerta. Com período, olha só as compras feitas nele.
 * @param {{compras?: Compra[], itens?: Item[]}} dados
 * @param {ContextoDePreco} contexto
 * @param {{de: string|null, ate: string}} [periodo]
 * @returns {Array<{compra: string, item: string, descricao: string, unidade: string, quantidade: number,
 *   precoPago: number, precoDeReferencia: number, diferenca: number}>}
 */
export function itensCompradosAcimaDoPreco(dados, contexto, periodo) {
  const itens = porId(dados?.itens);
  const achados = [];
  for (const compra of dados?.compras || []) {
    if (!vale(compra)) continue;
    if (periodo && !noPeriodo(diaDoInstante(compra.data), periodo)) continue;
    for (const linha of compra.itens || []) {
      const item = linha.item ? itens.get(linha.item) : null;
      const quantidade = Number(linha.quantidade) || 0;
      if (!item || quantidade <= 0) continue;
      const referencia = precoDoItem(item, contextoNoMes(contexto, compra.tabelaMes));
      if (referencia.origem !== 'tabela') continue;
      const precoPago = arredondar((Number(linha.valor) || 0) / quantidade);
      if (precoPago > referencia.preco) {
        achados.push({
          compra: compra.id,
          item: item.id,
          descricao: item.descricao,
          unidade: item.unidade,
          quantidade,
          precoPago,
          precoDeReferencia: referencia.preco,
          diferenca: precoPago - referencia.preco,
        });
      }
    }
  }
  return achados;
}

/**
 * A planilha "Orçado × realizado" da obra, por etapa e por item, com o andamento.
 * É só leitura dos dados: nada aqui muda orçamento, compra ou etapa.
 * @param {{obra: Obra, locais?: import('./modelo.js').Local[], etapas?: import('./modelo.js').Etapa[],
 *   itens?: Item[], compras?: Compra[], pagamentos?: Pagamento[], combinados?: Combinado[], vales?: Vale[],
 *   faixas?: object[]}} dados
 *   faixas: a faixa por serviço das escolhas do "Detalhar a obra" (detalhes.escolhasDaObra), para a faixa de custo da
 *   planilha ser a mesma do Resumo e do Orçamento
 * @param {ContextoDePreco} contexto
 * @returns {object} veja os campos no corpo da função
 */
export function planilha(dados, contexto) {
  const locais = porId(dados?.locais);
  const itens = (dados?.itens || []).filter(vale);
  const orcamento = orcamentoDaObra(itens, contexto, { etapas: dados?.etapas, faixas: dados?.faixas });
  const real = custoReal(dados);
  const orcadoEtapa = orcadoPorEtapa(itens, contexto);
  const etapasOrdenadas = ordenarEtapas(dados?.etapas, dados?.locais);
  const idsDeEtapa = new Set(etapasOrdenadas.map((e) => e.id));

  const linhaDoItem = (item) => {
    const { valor, preco, origem } = valorDoItem(item, contexto);
    const realizado = real.porItem[item.id] ?? 0;
    return {
      item: item.id,
      codigo: item.codigo ?? '',
      descricao: item.descricao ?? '',
      unidade: item.unidade ?? '',
      quantidade: Number(item.quantidade) || 0,
      categoria: item.categoria,
      origem: item.origem,
      confirmadoPor: item.confirmadoPor ?? null,
      ativo: itemAtivo(item),
      preco,
      origemDoPreco: origem,
      orcado: valor,
      realizado,
      quantidadeComprada: real.quantidadePorItem[item.id] ?? 0,
      saldo: (valor ?? 0) - realizado,
    };
  };
  // Item retirado só aparece se já teve compra: o gasto não some da planilha.
  const mostra = (item) => itemAtivo(item) || (real.porItem[item.id] ?? 0) > 0;

  const etapas = etapasOrdenadas.map((etapa) => {
    const orcado = orcadoEtapa[etapa.id] ?? 0;
    const realizado = real.porEtapa[etapa.id] ?? 0;
    return {
      etapa: etapa.id,
      nome: etapa.nome ?? '',
      local: etapa.local ?? null,
      localNome: locais.get(etapa.local)?.nome ?? '',
      ordem: etapa.ordem ?? 0,
      situacao: etapa.situacao,
      percentual: percentualDaEtapa(etapa),
      orcado,
      realizado,
      maoDeObraPaga: real.maoDeObraPorEtapa[etapa.id] ?? 0,
      saldo: orcado - realizado,
      itens: itens.filter((i) => i.etapa === etapa.id && mostra(i)).map(linhaDoItem),
    };
  });

  const itensSemEtapa = itens.filter((i) => !idsDeEtapa.has(i.etapa) && mostra(i)).map(linhaDoItem);
  const orcadoSemEtapa = somar(itensSemEtapa.map((l) => (l.ativo ? l.orcado : 0)));
  // Realizado sem etapa: compras de item que não está em nenhuma etapa da lista (inclusive
  // item removido) e mão de obra lançada em etapa que não existe mais.
  const todosOsItens = porId(dados?.itens);
  let realizadoSemEtapa = 0;
  for (const [itemId, valor] of Object.entries(real.porItem)) {
    if (!idsDeEtapa.has(todosOsItens.get(itemId)?.etapa)) realizadoSemEtapa += valor;
  }
  for (const [etapaId, valor] of Object.entries(real.maoDeObraPorEtapa)) {
    if (!idsDeEtapa.has(etapaId)) realizadoSemEtapa += valor;
  }

  const realizado = real.total;
  const doPacote = dados?.obra?.pacote === true;
  return {
    obra: { id: dados?.obra?.id ?? null, nome: dados?.obra?.nome ?? '' },
    // Obra do pacote: as quantidades são do projeto (não estimadas). Sem tabela de preços, nenhum item tem preço:
    // os valores orçados saem como "sem preço de referência", nunca como R$ 0,00.
    doPacote,
    semReferencia: doPacote && orcamento.total === 0 && orcamento.semPreco > 0,
    exemplo: orcamento.exemplo,
    selo: SELO_PRECO_DE_EXEMPLO,
    referencia: SELO_REFERENCIA,
    mesDaTabela: orcamento.mes,
    resumo: {
      orcado: orcamento.total,
      confirmado: orcamento.confirmado,
      estimado: orcamento.estimado,
      minimo: orcamento.minimo,
      maximo: orcamento.maximo,
      percentualConfirmado: orcamento.percentualConfirmado,
      semPreco: orcamento.semPreco,
      realizado,
      saldo: orcamento.total - realizado,
      avanco: avancoDaObra(etapasOrdenadas, orcadoEtapa),
      compras: real.compras.total,
      maoDeObra: real.maoDeObra.total,
    },
    etapas,
    semEtapa: { itens: itensSemEtapa, orcado: orcadoSemEtapa, realizado: realizadoSemEtapa },
    comprasNaoDistribuidas: real.compras.naoDistribuido,
    maoDeObraSemEtapa: real.maoDeObra.semEtapa,
    adiantamentos: real.maoDeObra.adiantamentos,
    devolvido: real.compras.devolvido,
  };
}

/** Texto no lugar de valor orçado quando a obra do pacote não tem preço de referência. */
export const SEM_PRECO_DE_REFERENCIA = 'sem preço de referência';

/**
 * O aviso da planilha (CSV e PDF). Obra do pacote: as quantidades vêm do projeto, então o aviso de "quantidades
 * estimadas" não vale para ela.
 * @param {ReturnType<typeof planilha>} p
 * @returns {string}
 */
export function avisoDaPlanilha(p) {
  const precos = p.exemplo ? `Valores orçados com ${p.selo}${p.mesDaTabela ? `, tabela de ${p.mesDaTabela}` : ''}.` : '';
  if (p.doPacote) return [precos, 'Quantidades do projeto da obra.', p.semReferencia ? 'Sem tabela de preços: os itens estão sem preço de referência.' : ''].filter(Boolean).join(' ');
  return [precos, `Quantidades estimadas são ${p.referencia}.`].filter(Boolean).join(' ');
}

/**
 * Exporta a planilha em CSV: ponto e vírgula, números em pt-BR, campos escapados.
 * Todo valor calculado com preço de exemplo leva o selo no título da coluna.
 * @param {ReturnType<typeof planilha>} dadosDaPlanilha
 * @param {{bom?: boolean}} [opcoes]
 * @returns {string}
 */
export function planilhaCsv(dadosDaPlanilha, opcoes = {}) {
  const p = dadosDaPlanilha;
  const selo = p.exemplo ? ` (${p.selo})` : '';
  const r = p.resumo;
  const orcado = (valor) => (p.semReferencia ? SEM_PRECO_DE_REFERENCIA : dinheiro(valor));
  const linhas = [
    ['Orçado × realizado', p.obra.nome],
    ['Aviso', avisoDaPlanilha(p)],
    [],
    ['Resumo', 'Valor'],
    [`Orçamento da obra${selo}`, orcado(r.orcado)],
    [`Parte confirmada${selo}`, orcado(r.confirmado)],
    [`Parte estimada${selo}`, orcado(r.estimado)],
    [`Faixa de custo: mínimo${selo}`, orcado(r.minimo)],
    [`Faixa de custo: máximo${selo}`, orcado(r.maximo)],
    ['Confirmado (%)', numero(r.percentualConfirmado)],
    ['Itens sem preço de referência (fora do total)', numero(r.semPreco)],
    ['Realizado', dinheiro(r.realizado)],
    [`Saldo (orçado − realizado)${selo}`, orcado(r.saldo)],
    ['Avanço da obra (%)', numero(r.avanco)],
    [],
    ['Local', 'Etapa', 'Situação', 'Andamento (%)', 'Código', 'Item', 'Unidade', 'Quantidade', 'Origem',
      `Preço unitário${selo}`, `Orçado${selo}`, 'Realizado', `Saldo${selo}`],
  ];
  const linhaDoItem = (localNome, etapaNome, item) => [
    localNome, etapaNome, item.ativo ? '' : 'retirado', '', item.codigo, item.descricao, item.unidade,
    numero(item.quantidade), item.origem === 'confirmado' && item.confirmadoPor
      ? `confirmado por ${item.confirmadoPor}`
      : rotulo('origem', item.origem),
    item.preco === null ? 'sem preço de referência' : dinheiro(item.preco),
    item.orcado === null ? '' : dinheiro(item.orcado),
    dinheiro(item.realizado),
    item.orcado === null ? '' : dinheiro(item.saldo),
  ];
  for (const etapa of p.etapas) {
    linhas.push([
      etapa.localNome, etapa.nome, rotulo('situacaoDaEtapa', etapa.situacao), numero(etapa.percentual),
      '', 'Total da etapa', '', '', '', '', orcado(etapa.orcado), dinheiro(etapa.realizado), orcado(etapa.saldo),
    ]);
    for (const item of etapa.itens) linhas.push(linhaDoItem(etapa.localNome, etapa.nome, item));
    if (etapa.maoDeObraPaga > 0) {
      linhas.push([etapa.localNome, etapa.nome, '', '', '', 'Mão de obra paga por medição', '', '', '', '', '',
        dinheiro(etapa.maoDeObraPaga), '']);
    }
  }
  if (p.semEtapa.itens.length > 0 || p.semEtapa.realizado > 0) {
    linhas.push(['', 'Sem etapa', '', '', '', 'Total sem etapa', '', '', '', '',
      orcado(p.semEtapa.orcado), dinheiro(p.semEtapa.realizado), orcado(p.semEtapa.orcado - p.semEtapa.realizado)]);
    for (const item of p.semEtapa.itens) linhas.push(linhaDoItem('', 'Sem etapa', item));
  }
  linhas.push(['', '', '', '', '', 'Compras não distribuídas', '', '', '', '', '', dinheiro(p.comprasNaoDistribuidas), '']);
  linhas.push(['', '', '', '', '', 'Mão de obra sem etapa (diária, fixo e adiantamentos)', '', '', '', '', '',
    dinheiro(p.maoDeObraSemEtapa), '']);
  linhas.push(['', '', '', '', '', 'Total da obra', '', '', '', '', orcado(r.orcado), dinheiro(r.realizado), orcado(r.saldo)]);
  return montarCsv(linhas, opcoes);
}
