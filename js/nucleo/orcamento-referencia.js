// O orçamento da obra com os dois preços (docs/precos-oficiais.md, "Como ligar no orçamento").
// Em cada etapa, o orçamento usa a referência pública da UF da obra quando há (custo de referência de uma unidade
// × medida da etapa) MAIS o preço de loja dos itens que a referência não traz; senão, o preço de hoje (o de loja: a
// soma dos itens da etapa, js/nucleo/orcamento.js). O de-para diz, item por item, o que a referência de cada serviço
// traz (dentroDaReferencia) e o que não traz (foraDaReferencia, como caçamba, cumeeira e rufo).
// Ficam com o preço de loja: a etapa em que alguém da obra já confirmou, informou preço ou ajustou quantidade (o que
// a pessoa informou vale mais que a referência, e a referência não vê quantidade mudada à mão); a etapa com item a
// mais ou diferente do que o de-para conhece (código fora das duas listas ou repetido na etapa: item incluído depois
// ou trocado): sem saber se a referência traz o item, trocar a etapa pela referência poderia tirá-lo do total ou
// contá-lo duas vezes; a etapa de serviço sem as duas listas no de-para (a referência não traz tudo o que o serviço
// do app tem, como o piso cerâmico, que no app vem com o rodapé); e a etapa em que uma escolha do "Detalhar a obra"
// muda o preço de algum item (item.fatorDaEscolha: peça a mais, acabamento melhor): a referência não vê a escolha, e
// trocar a etapa por ela apagaria a escolha do total.
// A faixa por serviço das escolhas do "Detalhar a obra" (chão fraco, terreno em declive...) vale também na parte da
// referência: o topo da faixa da etapa sobe do mesmo jeito, use ela a referência ou o preço de loja.
// O padrão de acabamento (econômico, médio, alto) muda o preço de loja e não muda a referência. A referência entra
// no total só nos padrões de PADROES_COM_REFERENCIA_NO_TOTAL; nos outros, o total é o preço de loja e a referência
// fica ao lado ("Decidir com o dono", em docs/precos-oficiais.md).
// Nenhum item sai do total: cada item ativo ou entra pelo preço de loja, ou é um dos que a referência da etapa traz.
// O preço de loja da obra inteira continua calculado ao lado (nada se perde).
// Puro: recebe tudo por parâmetro (as tabelas e o de-para vêm de js/servicos/precos.js: referenciasDaUF).

import { orcamentoDaObra, orcadoPorEtapa, multiplicadorDaEscolha, FATOR_MINIMO, FATOR_MAXIMO } from './orcamento.js';
import { arredondar, somar } from './dinheiro.js';
import { itemAtivo } from './modelo.js';
import { referenciaDaObra, explicacaoDaReferenciaDaObra } from './precos-oficiais.js';

/**
 * Os padrões de acabamento em que a referência entra no total. Nos outros, o total é o preço de loja (com o
 * multiplicador do padrão) e a referência fica ao lado. Escolha do dono ("Decidir com o dono"); até ele decidir, só
 * o médio, o padrão em que o preço de loja não tem multiplicador.
 */
export const PADROES_COM_REFERENCIA_NO_TOTAL = Object.freeze(['medio']);

/** Por que a etapa ficou com o preço de loja mesmo tendo referência pública: alguém da obra pôs dado nela. */
export const DADO_DA_PESSOA = 'dado-da-pessoa';
/** Por que a etapa ficou com o preço de loja mesmo tendo referência pública: tem item a mais ou que o de-para não conhece. */
export const ITEM_NAO_CLASSIFICADO = 'item-nao-classificado';
/** Por que a etapa ficou com o preço de loja mesmo tendo referência pública: o de-para não tem as listas do serviço. */
export const SERVICO_SEM_LISTAS = 'servico-sem-listas';
/** Por que a etapa ficou com o preço de loja mesmo tendo referência pública: no padrão da obra, o total é o de loja. */
export const PADRAO_NO_PRECO_DE_LOJA = 'padrao-no-preco-de-loja';
/** Por que a etapa ficou com o preço de loja mesmo tendo referência pública: uma escolha do "Detalhar a obra" muda o preço dela. */
export const ESCOLHA_COM_PRECO = 'escolha-com-preco';

/** Frases fixas desta parte (sem número de preço, sem nome de tabela, sem recomendar). */
export const TEXTOS_DO_ORCAMENTO = Object.freeze({
  rotuloReferencia: 'Referência do seu estado',
  rotuloLoja: 'Preço de loja da obra inteira',
  foraDaReferencia: 'Nas etapas que usam a referência, os itens que ela não traz continuam com o preço de loja.',
  dadoDaPessoa: 'Nas etapas em que alguém da obra confirmou, informou preço ou ajustou quantidade, vale o preço de loja.',
  itemNaoClassificado: 'Nas etapas com item a mais ou diferente do que a referência descreve, vale o preço de loja.',
  servicoSemListas: 'Nas etapas em que a referência não traz tudo o que o serviço do app tem, vale o preço de loja.',
  padraoNoPrecoDeLoja: 'Neste padrão de acabamento, o total segue o preço de loja, que muda com o padrão; a referência pública é a mesma nos três padrões.',
  escolhaComPreco: 'Nas etapas em que uma escolha do "Detalhar a obra" muda o preço, vale o preço de loja.',
  nenhumaEtapaUsa: 'Nesta obra, nenhuma etapa usa a referência pública do estado agora.',
  // A frase só do Resumo da obra (achado da conferência da etapa B: seis frases técnicas viraram uma).
  restoNaLoja: 'Onde a referência não chega, vale o preço de loja de exemplo.',
  // A origem da faixa de custo quando a referência entra no total (achado da conferência da etapa B: a faixa dizia só
  // "preço de exemplo").
  origemDaFaixa: 'referência do estado + preço de loja de exemplo',
  // O selo do cabeçalho (Resumo e Orçamento) e o do "Por etapa" quando a referência entra no total (reconferência da
  // etapa B: "preço de exemplo" ali contradizia a origem do total).
  seloComReferencia: 'referência do estado + exemplo',
  // O título do bloco recolhido da aba Orçamento com os dois preços e as frases da referência.
  comoFoiCalculado: 'Como foi calculado',
});

/**
 * Onde ficou o preço de loja da obra inteira em relação ao total com a referência (o número grande da tela): a linha
 * única de comparação do Resumo (achado da conferência da etapa B: "9% abaixo" ao lado de três totais confundia).
 * Só explica: não diz qual é melhor.
 * @param {number} total centavos, o total com a referência
 * @param {number} loja centavos, o preço de loja da obra inteira
 * @returns {{loja: number, percentual: number, direcao: 'menos'|'mais'|'igual'}|null} percentual inteiro, sem sinal;
 *   direcao: o preço de loja dá a menos, a mais ou quase o mesmo (menos de 1%) que o total. null sem os dois.
 */
export function lojaPertoDoTotal(total, loja) {
  if (!(Number.isSafeInteger(total) && total > 0) || !(Number.isSafeInteger(loja) && loja > 0)) return null;
  const percentual = Math.abs(arredondar(((loja - total) / total) * 100));
  const direcao = percentual === 0 ? 'igual' : (loja < total ? 'menos' : 'mais');
  return { loja, percentual, direcao };
}

const ehObjeto = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const ehListaDeCodigos = (v) => Array.isArray(v) && v.every((c) => typeof c === 'string' && c !== '');

/**
 * A etapa tem dado posto por alguém da obra? (item confirmado, preço informado ou quantidade mexida por revisão)
 * @param {object[]} itensDaEtapa todos os itens da etapa, ativos ou não
 * @returns {boolean}
 */
export function etapaComDadoDaPessoa(itensDaEtapa) {
  return (Array.isArray(itensDaEtapa) ? itensDaEtapa : []).some((i) => ehObjeto(i) && (
    i.origem === 'confirmado'
    || (typeof i.precoInformado === 'number' && Number.isFinite(i.precoInformado))
    || ehObjeto(i.origemNaR00)));
}

/**
 * A etapa tem item com preço mudado por uma escolha do "Detalhar a obra" (item.fatorDaEscolha que muda o preço no
 * padrão da obra: js/nucleo/orcamento.js, multiplicadorDaEscolha)?
 * @param {object[]} itensDaEtapa todos os itens da etapa
 * @param {import('./orcamento.js').ContextoDePreco} contexto
 * @returns {boolean}
 */
export function etapaComEscolhaDePreco(itensDaEtapa, contexto) {
  return (Array.isArray(itensDaEtapa) ? itensDaEtapa : []).some((i) => ehObjeto(i) && itemAtivo(i) && ehObjeto(i.fatorDaEscolha)
    && multiplicadorDaEscolha(i.fatorDaEscolha, contexto?.multiplicadores?.[i.categoria] ?? 1) !== 1);
}

/**
 * O que a referência de um serviço traz e não traz, item por item (códigos de item de dados/composicoes.json).
 * @param {object|null|undefined} dePara dados/precos-oficiais/de-para.json
 * @param {string} servico chave do serviço (`telhamento`)
 * @returns {{dentro: Set<string>, fora: Set<string>}|null} null quando o de-para não tem as duas listas do serviço
 */
export function itensDaReferencia(dePara, servico) {
  const servicos = ehObjeto(dePara) && ehObjeto(dePara.servicos) ? dePara.servicos : null;
  const entrada = servicos && typeof servico === 'string' && Object.hasOwn(servicos, servico) ? servicos[servico] : null;
  if (!ehObjeto(entrada) || !ehListaDeCodigos(entrada.dentroDaReferencia) || !ehListaDeCodigos(entrada.foraDaReferencia)) return null;
  return { dentro: new Set(entrada.dentroDaReferencia), fora: new Set(entrada.foraDaReferencia) };
}

/**
 * Separa os itens ativos de uma etapa com referência: os que a referência traz (saem do preço de loja) e os que ela
 * não traz (continuam com o preço de loja). Item que o de-para não conhece, ou código repetido na etapa (o estimador
 * põe um item por código em cada etapa: o repetido foi incluído depois) → null (a etapa fica com o preço de loja).
 * Código nas duas listas conta como de fora (fica no preço de loja: na dúvida, o item não sai do total).
 * @returns {{dentro: object[], fora: object[]}|null}
 */
function separarItens(itensDaEtapa, listas) {
  const dentro = [];
  const fora = [];
  const vistos = new Set();
  for (const item of itensDaEtapa) {
    if (!itemAtivo(item)) continue;
    const codigo = typeof item.codigo === 'string' ? item.codigo : '';
    if (vistos.has(codigo)) return null;
    vistos.add(codigo);
    if (listas.fora.has(codigo)) fora.push(item);
    else if (listas.dentro.has(codigo)) dentro.push(item);
    else return null;
  }
  return { dentro, fora };
}

/**
 * O orçamento da obra escolhendo o preço de cada etapa: a referência pública da UF da obra (mais o preço de loja do
 * que ela não traz) quando há e o padrão da obra está em PADROES_COM_REFERENCIA_NO_TOTAL; senão, o de hoje.
 * Todas as telas que mostram o "Orçamento da obra" (o Resumo e a aba Orçamento) usam `orcamento` daqui, com as
 * mesmas entradas: o mesmo número nas duas.
 * @param {object[]} itens todos os itens da obra (ativos ou não: os retirados contam para saber se a etapa foi mexida)
 * @param {import('./orcamento.js').ContextoDePreco} contexto o contexto de preço da obra (bases.contextoDaObra)
 * @param {object[]} etapas as etapas da obra (id, servico, medida, unidade, como o estimador grava)
 * @param {string} uf a UF da obra (obra.uf)
 * @param {{tabelas: unknown[], dePara?: object|null, mes?: string|null, padrao?: string,
 *   faixas?: Array<{servicos: string|string[], maximo: number}>}} opcoes tabelas, dePara e mes
 *   de precos.referenciasDaUF(obra.uf); padrao: obra.padrao (sem ele, 'medio', o mesmo de contextoDePreco); faixas: a
 *   faixa por serviço das escolhas do "Detalhar a obra" (detalhes.escolhasDaObra(obra).faixas), a mesma que
 *   orcamentoDaObra recebe: sem referência no total, o orçamento é exatamente orcamentoDaObra(itens, contexto,
 *   { etapas, faixas }).
 *   Sem o de-para (ou sem as listas dentroDaReferencia e foraDaReferencia de um serviço), nenhuma etapa daquele
 *   serviço usa a referência: o orçamento fica no preço de hoje.
 * @returns {{
 *   total: number, confirmado: number, estimado: number, minimo: number, maximo: number, percentualConfirmado: number,
 *   orcamento: ReturnType<typeof orcamentoDaObra>, referenciaNoTotal: boolean, padrao: string,
 *   daReferencia: number, daLoja: number, foraDaReferencia: number, lojaDaObraInteira: number, etapasComReferencia: number,
 *   uf: string|null, mes: string|null, aConferir: boolean, fonteId: string|null,
 *   porEtapa: Record<string, {origem: 'referencia'|'loja', valor: number, referencia: number|null, foraDaReferencia: number,
 *     loja: number, motivo: string|null}>,
 *   explicacao: {mostrarValor: boolean, frases: string[]}
 * }} centavos.
 *   orcamento: o que a tela mostra no cartão "Orçamento da obra" (o formato de orcamentoDaObra: total, faixa,
 *   confirmado e estimado escolhidos aqui; material, mão de obra e itens sem preço, do preço de loja).
 *   referenciaNoTotal: a referência entrou no total (há etapa com referência e o padrão está na lista).
 *   daReferencia: a referência das etapas que têm (a linha "Referência do seu estado"), entre ou não no total;
 *   etapasComReferencia: quantas são.
 *   Com referenciaNoTotal: total = daReferencia + daLoja; daLoja = tudo o que não é coberto pela referência (as etapas
 *   sem referência, os itens sem etapa e os itens que a referência não traz, que somam foraDaReferencia).
 *   Sem: total = daLoja = lojaDaObraInteira, foraDaReferencia 0, e a etapa com referência fica com origem 'loja' e
 *   motivo PADRAO_NO_PRECO_DE_LOJA (com a referência dela em `referencia`).
 *   porEtapa.valor: o que a etapa soma no total (com a referência, referencia + foraDaReferencia; senão, o de loja).
 */
export function orcamentoComReferencia(itens, contexto, etapas, uf, opcoes = {}) {
  const todos = (Array.isArray(itens) ? itens : []).filter(ehObjeto);
  const lista = (Array.isArray(etapas) ? etapas : []).filter((e) => ehObjeto(e) && typeof e.id === 'string' && e.removido !== true);
  const padrao = typeof opcoes?.padrao === 'string' && opcoes.padrao !== '' ? opcoes.padrao : 'medio';
  const noTotal = PADROES_COM_REFERENCIA_NO_TOTAL.includes(padrao);
  const itensPorEtapa = new Map();
  for (const item of todos) {
    const chave = typeof item.etapa === 'string' ? item.etapa : '';
    if (!itensPorEtapa.has(chave)) itensPorEtapa.set(chave, []);
    itensPorEtapa.get(chave).push(item);
  }
  const busca = { mes: opcoes?.mes, tabelas: opcoes?.tabelas, dePara: opcoes?.dePara };
  // A faixa por serviço das escolhas do "Detalhar a obra" (só as que alargam o topo), a mesma de orcamentoDaObra.
  const faixas = (Array.isArray(opcoes?.faixas) ? opcoes.faixas : [])
    .filter((f) => ehObjeto(f) && typeof f.maximo === 'number' && Number.isFinite(f.maximo) && f.maximo > FATOR_MAXIMO);
  const porFaixa = { etapas: Array.isArray(etapas) ? etapas : [], faixas };
  const topoDoServico = (servico) => faixas.reduce((topo, f) => ((Array.isArray(f.servicos) ? f.servicos : [f.servicos]).includes(servico) ? Math.max(topo, f.maximo) : topo), FATOR_MAXIMO);
  const mexidas = new Set(lista.filter((e) => etapaComDadoDaPessoa(itensPorEtapa.get(e.id))).map((e) => e.id));
  const mexidasComReferencia = Object.keys(referenciaDaObra(lista.filter((e) => mexidas.has(e.id)), uf, busca).porEtapa).length;
  // A etapa com preço mudado por escolha do "Detalhar a obra" também fica com o preço de loja (a referência não vê a escolha).
  const comEscolha = new Set(lista.filter((e) => !mexidas.has(e.id) && etapaComEscolhaDePreco(itensPorEtapa.get(e.id), contexto)).map((e) => e.id));
  const comEscolhaComReferencia = Object.keys(referenciaDaObra(lista.filter((e) => comEscolha.has(e.id)), uf, busca).porEtapa).length;
  // Das etapas que têm referência, as de serviço sem as listas e as que têm item a mais ou que o de-para não conhece
  // ficam com o preço de loja.
  const candidatas = lista.filter((e) => !mexidas.has(e.id) && !comEscolha.has(e.id));
  const temReferencia = referenciaDaObra(candidatas, uf, busca).porEtapa;
  const semListas = new Set();
  const naoClassificadas = new Set();
  const cobertos = new Set();
  const deFora = new Map();
  for (const e of candidatas) {
    if (!Object.hasOwn(temReferencia, e.id)) continue;
    const listas = itensDaReferencia(opcoes?.dePara, e.servico);
    if (!listas) { semListas.add(e.id); continue; }
    const separados = separarItens(itensPorEtapa.get(e.id) ?? [], listas);
    if (!separados) { naoClassificadas.add(e.id); continue; }
    for (const item of separados.dentro) cobertos.add(item);
    deFora.set(e.id, separados.fora);
  }
  const orcado = orcadoPorEtapa(todos, contexto);
  // A comparação com a loja (as frases) usa, em cada etapa, só o preço de loja dos itens que a referência traz.
  const ref = referenciaDaObra(candidatas.filter((e) => !semListas.has(e.id) && !naoClassificadas.has(e.id)), uf, {
    ...busca, orcadoPorEtapa: orcadoPorEtapa([...cobertos], contexto),
  });
  const comReferencia = new Set(Object.keys(ref.porEtapa));
  const usaReferencia = noTotal && comReferencia.size > 0;
  const loja = orcamentoDaObra(todos, contexto, porFaixa);
  const daLojaParte = usaReferencia ? orcamentoDaObra(todos.filter((i) => !cobertos.has(i)), contexto, porFaixa) : loja;
  const daReferencia = somar([...comReferencia].map((id) => ref.porEtapa[id].referencia));
  const confirmado = daLojaParte.confirmado;
  const estimado = daLojaParte.estimado + (usaReferencia ? daReferencia : 0);
  const total = confirmado + estimado;
  const motivoSem = new Map(ref.semReferencia.map((s) => [s.etapa, s.motivo]));
  const porEtapa = {};
  for (const e of lista) {
    const deLoja = Object.hasOwn(orcado, e.id) ? orcado[e.id] : 0;
    if (comReferencia.has(e.id) && usaReferencia) {
      const referencia = ref.porEtapa[e.id].referencia;
      const fora = orcamentoDaObra(deFora.get(e.id) ?? [], contexto).total;
      porEtapa[e.id] = { origem: 'referencia', valor: referencia + fora, referencia, foraDaReferencia: fora, loja: deLoja, motivo: null };
    } else if (comReferencia.has(e.id)) {
      porEtapa[e.id] = { origem: 'loja', valor: deLoja, referencia: ref.porEtapa[e.id].referencia, foraDaReferencia: 0, loja: deLoja, motivo: PADRAO_NO_PRECO_DE_LOJA };
    } else {
      let motivo = motivoSem.get(e.id) ?? null;
      if (mexidas.has(e.id)) motivo = DADO_DA_PESSOA;
      else if (comEscolha.has(e.id)) motivo = ESCOLHA_COM_PRECO;
      else if (semListas.has(e.id)) motivo = SERVICO_SEM_LISTAS;
      else if (naoClassificadas.has(e.id)) motivo = ITEM_NAO_CLASSIFICADO;
      porEtapa[e.id] = { origem: 'loja', valor: deLoja, referencia: null, foraDaReferencia: 0, loja: deLoja, motivo };
    }
  }
  const foraDaReferencia = somar(Object.values(porEtapa).map((p) => p.foraDaReferencia));
  // Por que etapas que teriam referência ficaram com o preço de loja (só o que vale nesta obra).
  const porQueNaLoja = [
    mexidasComReferencia > 0 ? TEXTOS_DO_ORCAMENTO.dadoDaPessoa : '',
    comEscolhaComReferencia > 0 ? TEXTOS_DO_ORCAMENTO.escolhaComPreco : '',
    naoClassificadas.size > 0 ? TEXTOS_DO_ORCAMENTO.itemNaoClassificado : '',
    semListas.size > 0 ? TEXTOS_DO_ORCAMENTO.servicoSemListas : '',
  ].filter(Boolean);
  const explicacao = explicacaoDaReferenciaDaObra(ref);
  if (explicacao.mostrarValor) {
    if (!noTotal) explicacao.frases.push(TEXTOS_DO_ORCAMENTO.padraoNoPrecoDeLoja);
    if (foraDaReferencia > 0) explicacao.frases.push(TEXTOS_DO_ORCAMENTO.foraDaReferencia);
    explicacao.frases.push(...porQueNaLoja);
  } else if (ref.uf && ref.mes && porQueNaLoja.length) {
    // O estado tem referência, mas toda etapa que a teria ficou com o preço de loja por um desses motivos: dizer
    // "nenhuma etapa tem referência" seria falso.
    explicacao.frases = [TEXTOS_DO_ORCAMENTO.nenhumaEtapaUsa, ...porQueNaLoja];
  }
  // O Resumo da obra mostra só a fonte (com o mês e "a conferir") e uma frase; o resto fica na aba Orçamento.
  explicacao.curtas = explicacao.mostrarValor
    ? [explicacao.frases[0], noTotal ? TEXTOS_DO_ORCAMENTO.restoNaLoja : TEXTOS_DO_ORCAMENTO.padraoNoPrecoDeLoja]
    : explicacao.frases.slice(0, 1);
  const minimo = confirmado + arredondar(estimado * FATOR_MINIMO);
  // O topo da faixa: sem a referência no total, o de orcamentoDaObra (com a faixa por serviço das escolhas); com ela e
  // com faixa por serviço, a parte de loja como orcamentoDaObra a calcula mais cada etapa com referência até o topo do
  // serviço dela; sem faixa, a regra de sempre (estimado × FATOR_MAXIMO).
  const servicoDaEtapa = new Map(lista.map((e) => [e.id, e.servico]));
  const topoDaReferencia = () => arredondar([...comReferencia].reduce((soma, id) => soma + ref.porEtapa[id].referencia * topoDoServico(servicoDaEtapa.get(id)), 0));
  let maximo = loja.maximo;
  if (usaReferencia) maximo = faixas.length ? daLojaParte.maximo + topoDaReferencia() : confirmado + arredondar(estimado * FATOR_MAXIMO);
  const percentualConfirmado = total > 0 ? arredondar((confirmado / total) * 100) : daLojaParte.percentualConfirmado;
  return {
    total,
    confirmado,
    estimado,
    minimo,
    maximo,
    percentualConfirmado,
    orcamento: usaReferencia ? { ...loja, total, confirmado, estimado, minimo, maximo, percentualConfirmado } : loja,
    referenciaNoTotal: usaReferencia,
    padrao,
    daReferencia,
    daLoja: daLojaParte.total,
    foraDaReferencia,
    lojaDaObraInteira: loja.total,
    etapasComReferencia: comReferencia.size,
    uf: ref.uf,
    mes: ref.mes,
    aConferir: ref.aConferir,
    fonteId: ref.fonteId,
    porEtapa,
    explicacao,
  };
}
