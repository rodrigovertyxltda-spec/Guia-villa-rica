// Pedido de material e cotação: alertas de quantidade, junção de pedidos iguais,
// texto da mensagem para a loja, resumo das propostas, aviso de cotação parada e placar de indicações.
// A cotação nasce 'pronta' e passa a 'enviada' no primeiro toque em "abrir no WhatsApp" ou em
// "simular resposta" (enviarCotacao). Enquanto está pronta, recebe pedidos novos do mesmo item e o
// pedido continua 'pedido'; enviada, o pedido passa a 'cotando' e a contagem das 2 horas começa.

import { vale, itemAtivo, porId, normalizar } from './modelo.js';
import { arredondar, vezes, formatarQuantidade } from './dinheiro.js';
import { ehDia, formatarDia, horasEntre } from './datas.js';
import { semDocumentos } from './privacidade.js';

/** @typedef {import('./modelo.js').Item} Item */
/** @typedef {import('./modelo.js').Pedido} Pedido */
/** @typedef {import('./modelo.js').LinhaDePedido} LinhaDePedido */
/** @typedef {import('./modelo.js').Cotacao} Cotacao */
/** @typedef {import('./modelo.js').Proposta} Proposta */
/** @typedef {import('./modelo.js').Compra} Compra */
/** @typedef {import('./modelo.js').Fornecedor} Fornecedor */
/** @typedef {import('./modelo.js').Obra} Obra */

/** Cotação sem resposta há mais de 2 horas ganha aviso. */
export const HORAS_SEM_RESPOSTA = 2;
/** Pedido que ainda não foi comprado nem cancelado. */
export const SITUACOES_EM_ABERTO = Object.freeze(['pedido', 'cotando']);
/** Frases fixas do alerta de quantidade. */
export const FRASE_ACIMA_DO_ESTIMADO = 'acima da estimativa';
export const FRASE_ACIMA_DO_PROJETO = 'acima do projeto';
export const FRASE_FORA_DA_LISTA = 'fora da lista da obra';
/** Quantas fotos (da lista escrita ou do material) um pedido leva. */
export const FOTOS_POR_PEDIDO = 5;
/** Linha que entra na mensagem da loja quando o pedido tem foto e o celular não manda arquivo junto. */
export const FRASE_TEM_FOTO = 'Tem foto da lista: peça para o comprador mandar.';
/** Raio padrão e raio ampliado das lojas credenciadas, em km. */
export const RAIO_PADRAO_KM = 15;
export const RAIO_AMPLIADO_KM = 30;

/**
 * Chave que diz se duas linhas pedem a mesma coisa: o item da lista, ou, fora da lista,
 * o código (ou a descrição) mais a unidade.
 * @param {LinhaDePedido} linha
 * @returns {string}
 */
export function chaveDaLinha(linha) {
  if (linha?.item) return `item:${linha.item}`;
  const nome = normalizar(linha?.codigo) || normalizar(linha?.descricao);
  return `livre:${nome}|${normalizar(linha?.unidade)}`;
}

/**
 * Junta linhas iguais somando as quantidades. Mantém a ordem da primeira vez que cada uma aparece.
 * @param {LinhaDePedido[]} linhas
 * @returns {LinhaDePedido[]}
 */
export function juntarLinhas(linhas) {
  const juntas = new Map();
  for (const linha of linhas || []) {
    const chave = chaveDaLinha(linha);
    const atual = juntas.get(chave);
    if (atual) atual.quantidade += Number(linha.quantidade) || 0;
    else juntas.set(chave, { ...linha, quantidade: Number(linha.quantidade) || 0 });
  }
  return [...juntas.values()];
}

function compradoPorItem(compras) {
  const mapa = new Map();
  for (const compra of compras || []) {
    if (!vale(compra)) continue;
    for (const linha of compra.itens || []) {
      if (linha.item) mapa.set(linha.item, (mapa.get(linha.item) ?? 0) + (Number(linha.quantidade) || 0));
    }
  }
  return mapa;
}

// Chave para casar a linha de uma compra com a linha de um pedido. A linha de compra não guarda a
// unidade: fora da lista da obra vale o código, ou a descrição.
function chaveDeCompra(linha) {
  if (linha?.item) return `item:${linha.item}`;
  return `livre:${normalizar(linha?.codigo) || normalizar(linha?.descricao)}`;
}

/**
 * O que ainda falta comprar de cada pedido. As compras registradas em uma cotação são repartidas entre os
 * pedidos dessa cotação na ordem em que vieram (o mais antigo recebe primeiro). Pedido cancelado não recebe
 * nada. Compra sem cotação (direto no balcão) não abate pedido nenhum.
 * @param {Pedido[]} pedidos na ordem em que devem receber
 * @param {Compra[]} compras
 * @returns {Map<string, LinhaDePedido[]>} por id do pedido, as linhas que faltam; lista vazia = pedido coberto
 */
export function faltaComprar(pedidos, compras) {
  const disponivel = new Map();
  for (const compra of compras || []) {
    if (!vale(compra) || !compra.cotacao) continue;
    if (!disponivel.has(compra.cotacao)) disponivel.set(compra.cotacao, new Map());
    const daCotacao = disponivel.get(compra.cotacao);
    for (const linha of compra.itens || []) {
      const chave = chaveDeCompra(linha);
      daCotacao.set(chave, (daCotacao.get(chave) ?? 0) + (Number(linha.quantidade) || 0));
    }
  }
  const falta = new Map();
  for (const pedido of pedidos || []) {
    if (!vale(pedido) || pedido.situacao === 'cancelado') continue;
    const daCotacao = disponivel.get(pedido.cotacao) ?? new Map();
    const linhas = [];
    for (const linha of juntarLinhas(pedido.itens)) {
      const chave = chaveDeCompra(linha);
      const tem = daCotacao.get(chave) ?? 0;
      const usa = Math.min(tem, linha.quantidade);
      if (usa > 0) daCotacao.set(chave, tem - usa);
      if (linha.quantidade - usa > 1e-9) linhas.push({ ...linha, quantidade: Number((linha.quantidade - usa).toFixed(6)) });
    }
    falta.set(pedido.id, linhas);
  }
  return falta;
}

function acharItem(linha, itens, mapa) {
  if (linha.item) return mapa.get(linha.item) ?? null;
  const codigo = normalizar(linha.codigo);
  if (!codigo) return null;
  return itens.find((item) => itemAtivo(item) && normalizar(item.codigo) === codigo) ?? null;
}

/**
 * Alertas de um pedido para o titular:
 * - item fora da lista da obra;
 * - item acima da quantidade da lista, somando o que já foi comprado e o que falta comprar dos outros
 *   pedidos em aberto. Para item estimado o texto diz "acima da estimativa";
 *   para item confirmado, "acima do projeto".
 * @param {LinhaDePedido[]} linhas itens do pedido
 * @param {{itens: Item[], pedidos?: Pedido[], compras?: Compra[], pedidoId?: string|null}} contexto
 *   pedidoId: o próprio pedido, para não contar duas vezes quando ele já está gravado
 * @returns {Array<{tipo: 'fora-da-lista'|'acima-da-quantidade', texto: string, frase: string, item: string|null,
 *   descricao: string, unidade: string, pedida: number, jaComprada?: number, emAberto?: number, naLista?: number, excesso?: number}>}
 */
export function alertasDoPedido(linhas, contexto) {
  const itens = contexto?.itens || [];
  const mapa = porId(itens);
  const comprado = compradoPorItem(contexto?.compras);
  const emAberto = new Map();
  // De pedido em aberto conta só o que falta comprar: a parte já comprada pela cotação dele está em "já comprado".
  const falta = faltaComprar(contexto?.pedidos, contexto?.compras);
  for (const pedido of contexto?.pedidos || []) {
    if (!vale(pedido) || !SITUACOES_EM_ABERTO.includes(pedido.situacao) || pedido.id === contexto?.pedidoId) continue;
    for (const linha of falta.get(pedido.id) ?? pedido.itens ?? []) {
      const item = acharItem(linha, itens, mapa);
      if (item) emAberto.set(item.id, (emAberto.get(item.id) ?? 0) + (Number(linha.quantidade) || 0));
    }
  }
  const alertas = [];
  for (const linha of juntarLinhas(linhas)) {
    const item = acharItem(linha, itens, mapa);
    const descricao = (item && itemAtivo(item) ? item.descricao : linha.descricao) || linha.codigo || 'item';
    const unidade = (item && itemAtivo(item) ? item.unidade : linha.unidade) || '';
    const pedida = Number(linha.quantidade) || 0;
    if (!item || !itemAtivo(item)) {
      alertas.push({
        tipo: 'fora-da-lista', texto: `${descricao}: ${FRASE_FORA_DA_LISTA}`, frase: FRASE_FORA_DA_LISTA,
        item: null, descricao, unidade, pedida,
      });
      continue;
    }
    const jaComprada = comprado.get(item.id) ?? 0;
    const outros = emAberto.get(item.id) ?? 0;
    const naLista = Number(item.quantidade) || 0;
    const total = jaComprada + outros + pedida;
    if (total > naLista + 1e-9) {
      const frase = item.origem === 'confirmado' ? FRASE_ACIMA_DO_PROJETO : FRASE_ACIMA_DO_ESTIMADO;
      const partes = [`pedido de ${formatarQuantidade(pedida)} ${unidade}`.trim()];
      if (jaComprada > 0) partes.push(`${formatarQuantidade(jaComprada)} já comprados`);
      if (outros > 0) partes.push(`${formatarQuantidade(outros)} em outros pedidos`);
      alertas.push({
        tipo: 'acima-da-quantidade',
        texto: `${descricao}: ${partes.join(', ')}; a lista tem ${formatarQuantidade(naLista)} ${unidade}`.trim() + ` (${frase})`,
        frase,
        item: item.id,
        descricao,
        unidade,
        pedida,
        jaComprada,
        emAberto: outros,
        naLista,
        excesso: total - naLista,
      });
    }
  }
  return alertas;
}

/**
 * Ids das fotos de um pedido: só texto não vazio, sem repetir, no máximo FOTOS_POR_PEDIDO.
 * @param {unknown} fotos
 * @returns {string[]}
 */
export function fotosDoPedido(fotos) {
  if (!Array.isArray(fotos)) return [];
  return [...new Set(fotos.filter((f) => typeof f === 'string' && f.trim() !== ''))].slice(0, FOTOS_POR_PEDIDO);
}

/**
 * Pedido por foto que ainda espera o comprador montar os itens (só a foto da lista, sem linha).
 * @param {Pedido|null|undefined} pedido
 * @returns {boolean}
 */
export function esperaItens(pedido) {
  return Boolean(pedido) && pedido.porFoto === true && (pedido.itens || []).length === 0
    && pedido.situacao === 'pedido' && !pedido.cotacao;
}

// A linha como fica no pedido. `material`: o material do catálogo (dados/materiais.json) que o leitor achou, para
// quem compra saber a bitola ou a medida (só um id de texto; quem não tem, não grava).
function linhaGravada(l) {
  return {
    item: l.item ?? null, codigo: l.codigo ?? '', descricao: l.descricao ?? '', unidade: l.unidade ?? '', quantidade: l.quantidade,
    ...(typeof l.material === 'string' && /^[a-z0-9-]{1,60}$/.test(l.material) ? { material: l.material } : {}),
  };
}

/**
 * Pedido novo, já com os alertas calculados. Linhas iguais dentro do pedido são somadas.
 * Pedido com foto (`fotos`: ids dos arquivos, até 5) pode vir sem linha: é o "pedido por foto" (`porFoto`),
 * e o comprador monta os itens depois (itensDoPedidoPorFoto). Sem linha e sem foto, não há pedido.
 * @param {{obra: string, quem: string, quemNome: string, itens: LinhaDePedido[], urgente?: boolean,
 *   paraQuando?: string|null, novoId: () => string, agora?: string, fotos?: string[]}} dados
 * @param {{itens: Item[], pedidos?: Pedido[], compras?: Compra[]}} contexto
 * @returns {Pedido}
 */
export function novoPedido(dados, contexto) {
  const linhas = juntarLinhas(dados.itens || []).filter((linha) => linha.quantidade > 0);
  const fotos = fotosDoPedido(dados.fotos);
  if (linhas.length === 0 && fotos.length === 0) throw new Error('o pedido precisa de pelo menos um item com quantidade');
  const extras = {};
  if (fotos.length) extras.fotos = fotos;
  if (linhas.length === 0) extras.porFoto = true;
  return {
    ...extras,
    id: dados.novoId(),
    obra: dados.obra,
    quem: dados.quem,
    quemNome: dados.quemNome ?? '',
    itens: linhas.map(linhaGravada),
    urgente: dados.urgente === true,
    paraQuando: ehDia(dados.paraQuando) ? dados.paraQuando : null,
    situacao: 'pedido',
    cotacao: null,
    alertas: alertasDoPedido(linhas, contexto).map(({ tipo, texto, frase, item }) => ({ tipo, texto, frase, item })),
    criadoEm: dados.agora ?? null,
  };
}

/**
 * O comprador montou os itens de um pedido por foto: o pedido ganha as linhas e os alertas (como um pedido
 * novo) e fica pronto para virar cotação (encaminharPedido). As fotos continuam no pedido.
 * @param {Pedido} pedido
 * @param {LinhaDePedido[]} linhas
 * @param {{itens: Item[], pedidos?: Pedido[], compras?: Compra[]}} contexto
 * @param {{agora?: string}} [opcoes]
 * @returns {Pedido}
 */
export function itensDoPedidoPorFoto(pedido, linhas, contexto, opcoes = {}) {
  if (!esperaItens(pedido)) throw new Error('só pedido por foto sem itens recebe os itens');
  const juntas = juntarLinhas(linhas || []).filter((linha) => linha.quantidade > 0);
  if (juntas.length === 0) throw new Error('o pedido precisa de pelo menos um item com quantidade');
  const outros = { ...contexto, pedidos: (contexto.pedidos || []).filter((p) => p.id !== pedido.id) };
  return {
    ...pedido,
    itens: juntas.map(linhaGravada),
    alertas: alertasDoPedido(juntas, outros).map(({ tipo, texto, frase, item }) => ({ tipo, texto, frase, item })),
    atualizadoEm: opcoes.agora ?? pedido.atualizadoEm,
  };
}

/**
 * Número da próxima cotação da obra (o app numera sozinho: 1, 2, 3…). Com número inicial (o que a casa já usava,
 * vindo dos dados de compra do cofre), a primeira cotação começa nele.
 * @param {Cotacao[]} cotacoes cotações da obra
 * @param {number} [inicial] primeiro número (1 quando não há)
 * @returns {number}
 */
export function proximoNumeroDeCotacao(cotacoes, inicial = 1) {
  let maior = 0;
  for (const cotacao of cotacoes || []) {
    if (Number.isFinite(Number(cotacao?.numero))) maior = Math.max(maior, Number(cotacao.numero));
  }
  const base = Number.isSafeInteger(Number(inicial)) && Number(inicial) > 1 ? Number(inicial) : 1;
  return Math.max(maior + 1, base);
}

/**
 * Cotação ainda pronta (não enviada) que já pede algum item deste pedido.
 * É nela que o pedido novo é juntado. Depois de enviada, o segundo pedido vira cotação nova.
 * @param {Pedido} pedido
 * @param {Cotacao[]} cotacoes
 * @returns {Cotacao|null}
 */
export function cotacaoParaJuntar(pedido, cotacoes) {
  const chaves = new Set((pedido.itens || []).map(chaveDaLinha));
  return (cotacoes || []).find((cotacao) => vale(cotacao) && cotacao.obra === pedido.obra
    && cotacao.situacao === 'pronta' && (cotacao.itens || []).some((linha) => chaves.has(chaveDaLinha(linha)))) ?? null;
}

/**
 * Junta um pedido em uma cotação pronta: soma as quantidades dos itens iguais e acrescenta os demais.
 * @param {Cotacao} cotacao
 * @param {Pedido} pedido
 * @param {{agora?: string}} [opcoes]
 * @returns {Cotacao}
 */
export function juntarPedidoNaCotacao(cotacao, pedido, opcoes = {}) {
  if ((cotacao.pedidos || []).includes(pedido.id)) return { ...cotacao };
  return {
    ...cotacao,
    pedidos: [...(cotacao.pedidos || []), pedido.id],
    itens: juntarLinhas([...(cotacao.itens || []), ...(pedido.itens || [])]),
    atualizadoEm: opcoes.agora ?? cotacao.atualizadoEm,
  };
}

/**
 * Lojas que recebem a cotação: as do titular e as indicadas pela equipe e, se o titular
 * ativou, as credenciadas dentro do raio da obra. Com categoria, só as lojas daquela categoria.
 * @param {Fornecedor[]} fornecedores
 * @param {Obra} obra
 * @param {{categoria?: string|null, credenciadas?: boolean, raioKm?: number}} [opcoes]
 *   credenciadas: padrão é o que a obra diz ('sempre' inclui; 'perguntar' e 'nunca' não incluem sem pedir)
 * @returns {Fornecedor[]}
 */
export function lojasParaCotacao(fornecedores, obra, opcoes = {}) {
  const categoria = normalizar(opcoes.categoria);
  const incluirCredenciadas = opcoes.credenciadas ?? obra?.lojasCredenciadas === 'sempre';
  const raio = Number(opcoes.raioKm ?? obra?.raioKm) || RAIO_PADRAO_KM;
  return (fornecedores || []).filter((loja) => {
    if (!vale(loja)) return false;
    if (loja.obra && obra?.id && loja.obra !== obra.id) return false;
    if (categoria && !(loja.categorias || []).some((c) => normalizar(c) === categoria)) return false;
    if (loja.origem === 'credenciado') {
      return incluirCredenciadas && Number.isFinite(Number(loja.distanciaKm)) && Number(loja.distanciaKm) <= raio;
    }
    return loja.origem === 'titular' || loja.origem === 'indicado';
  });
}

/**
 * O pedido vira cotação, sem etapa de aprovação. Se já existe cotação pronta (ainda não enviada)
 * com o mesmo item, o pedido é juntado nela; senão nasce uma cotação nova, 'pronta', com o número
 * seguinte da obra. O pedido continua 'pedido' até a cotação ser enviada (enviarCotacao).
 * @param {Pedido} pedido
 * @param {{cotacoes: Cotacao[], lojas?: string[], novoId: () => string, agora: string, numeroInicial?: number}} contexto
 *   cotacoes: as da obra; lojas: ids dos fornecedores que vão receber (para cotação nova);
 *   numeroInicial: primeiro número de cotação da casa (dados de compra do cofre), quando houver
 * @returns {{pedido: Pedido, cotacao: Cotacao, juntou: boolean}}
 */
export function encaminharPedido(pedido, contexto) {
  const existente = cotacaoParaJuntar(pedido, contexto.cotacoes);
  if (existente) {
    const cotacao = juntarPedidoNaCotacao(existente, pedido, { agora: contexto.agora });
    return { pedido: { ...pedido, situacao: 'pedido', cotacao: cotacao.id, atualizadoEm: contexto.agora }, cotacao, juntou: true };
  }
  const cotacao = {
    id: contexto.novoId(),
    obra: pedido.obra,
    numero: proximoNumeroDeCotacao((contexto.cotacoes || []).filter((c) => c.obra === pedido.obra), contexto.numeroInicial),
    pedidos: [pedido.id],
    itens: juntarLinhas(pedido.itens),
    lojas: [...new Set(contexto.lojas || [])],
    situacao: 'pronta',
    enviadaEm: null,
    criadoEm: contexto.agora,
  };
  return { pedido: { ...pedido, situacao: 'pedido', cotacao: cotacao.id, atualizadoEm: contexto.agora }, cotacao, juntou: false };
}

/**
 * Envio da cotação: o primeiro toque em "abrir no WhatsApp" ou em "simular resposta".
 * Vale uma vez por cotação (não por loja): a cotação passa de 'pronta' a 'enviada', ganha
 * `enviadaEm` (a contagem das 2 horas parte dele), deixa de receber pedidos novos, e os pedidos
 * dela que estavam 'pedido' passam a 'cotando'. É nesse toque que a tela debita os Tijolos.
 * Cotação que já foi enviada (ou respondida, comprada, cancelada) não muda: `enviou` vem false.
 * @param {Cotacao} cotacao
 * @param {Pedido[]} pedidos
 * @param {{agora: string}} opcoes
 * @returns {{cotacao: Cotacao, pedidos: Pedido[], enviou: boolean}} pedidos: só os que mudaram
 */
export function enviarCotacao(cotacao, pedidos, opcoes) {
  if (!vale(cotacao) || cotacao.situacao !== 'pronta') return { cotacao: { ...cotacao }, pedidos: [], enviou: false };
  const agora = opcoes?.agora ?? null;
  return {
    cotacao: { ...cotacao, situacao: 'enviada', enviadaEm: agora, atualizadoEm: agora ?? cotacao.atualizadoEm },
    pedidos: (pedidos || [])
      .filter((p) => vale(p) && (cotacao.pedidos || []).includes(p.id) && p.situacao === 'pedido')
      .map((p) => ({ ...p, situacao: 'cotando', atualizadoEm: agora ?? p.atualizadoEm })),
    enviou: true,
  };
}

function linhasDoComplemento(linhas) {
  return (Array.isArray(linhas) ? linhas : []).map((l) => String(l ?? '').trim()).filter(Boolean).slice(0, 10);
}

/**
 * Texto da mensagem de cotação para a loja: o que é, para quando, a cidade e que a compra
 * precisa de nota fiscal. Nunca leva CPF, CNPJ nem endereço completo: os dados da nota vão
 * só para a loja escolhida, na hora da compra.
 * @param {{cotacao: Cotacao, obra: Obra, pedidos?: Pedido[], complemento?: {instrucoes?: string[], assinatura?: string[]},
 *   avisoDeFoto?: boolean}} dados
 *   pedidos: os da cotação, para o prazo; complemento: instruções de cotação e assinatura da casa (até 10 linhas
 *   cada), que quem chama já limpou de endereço e de dado que não sai por link; avisoDeFoto: põe a linha
 *   FRASE_TEM_FOTO quando algum pedido da cotação tem foto (o celular não manda a foto junto com o texto)
 * @returns {string}
 */
export function mensagemDeCotacao(dados) {
  const { cotacao, obra } = dados;
  const dosPedidos = (dados.pedidos || []).filter((p) => vale(p) && (cotacao.pedidos || []).includes(p.id) && p.situacao !== 'cancelado');
  const urgente = dosPedidos.some((p) => p.urgente === true);
  const datas = dosPedidos.map((p) => p.paraQuando).filter(ehDia).sort();
  let quando = 'a combinar';
  if (urgente) quando = 'URGENTE: para hoje';
  else if (datas.length > 0) quando = formatarDia(datas[0]);
  const cidade = [obra?.cidade, obra?.uf].map((t) => String(t ?? '').trim()).filter(Boolean).join('/');
  const linhas = (cotacao.itens || []).map((linha) => {
    const quantidade = `${formatarQuantidade(Number(linha.quantidade) || 0)} ${linha.unidade ?? ''}`.trim();
    return `- ${quantidade} de ${linha.descricao || linha.codigo || 'item'}`;
  });
  const texto = [
    `Olá! Pedido de cotação nº ${cotacao.numero}.`,
    '',
    ...linhas,
    '',
    `Para quando: ${quando}`,
    `Cidade da obra: ${cidade || 'a informar'}`,
    'A compra precisa de nota fiscal.',
    'Pode responder com o preço de cada item, o prazo de entrega e o frete?',
  ];
  if (dados.avisoDeFoto === true && dosPedidos.some((p) => fotosDoPedido(p.fotos).length > 0)) texto.splice(linhas.length + 2, 0, '', FRASE_TEM_FOTO);
  // Instruções de cotação e assinatura da casa (dados de compra do cofre), já sem endereço, CPF nem Pix.
  const complemento = dados.complemento || {};
  const instrucoes = linhasDoComplemento(complemento.instrucoes);
  const assinatura = linhasDoComplemento(complemento.assinatura);
  if (instrucoes.length) texto.push(...instrucoes);
  if (assinatura.length) texto.push('', ...assinatura);
  return semDocumentos(texto.join('\n'));
}

/**
 * De onde vem a oferta: 'sua loja', 'indicada por Fulano' ou 'credenciada · 6 km'.
 * @param {Fornecedor|null|undefined} loja
 * @param {string} [origemLoja] origem gravada na resposta, se a loja não for achada
 * @returns {string}
 */
export function origemDaOferta(loja, origemLoja) {
  const origem = loja?.origem ?? origemLoja;
  if (origem === 'indicado') return loja?.indicadoPorNome ? `indicada por ${loja.indicadoPorNome}` : 'indicada';
  if (origem === 'credenciado') {
    const km = Number(loja?.distanciaKm);
    return Number.isFinite(km) && loja?.distanciaKm !== null ? `credenciada · ${formatarQuantidade(km, 1)} km` : 'credenciada';
  }
  return 'sua loja';
}

/**
 * Resumo da cotação para o titular: cada proposta com total, prazo, frete e origem, o menor
 * preço total entre as propostas recebidas e o menor preço de cada item.
 * O total da proposta é a soma de preço unitário × quantidade, mais o frete.
 * Proposta que não cobre todos os itens é "parcial" e só disputa o menor total se não houver completa.
 * No empate de total, vale o menor prazo.
 * @param {Cotacao} cotacao
 * @param {Proposta[]} propostas
 * @param {Fornecedor[]} fornecedores
 * @returns {{
 *   cotacao: string, numero: number, respostas: number,
 *   ofertas: Array<{proposta: string, loja: string, lojaNome: string, origem: string,
 *     itens: Array<{indice: number, preco: number, total: number}>, cotados: number, completa: boolean, parcial: boolean,
 *     totalDosItens: number, frete: number, total: number, prazoDias: number|null, simulado: boolean}>,
 *   menor: object|null, menorPrazo: object|null,
 *   porItem: Array<{indice: number, descricao: string, unidade: string, quantidade: number,
 *     menor: {proposta: string, loja: string, lojaNome: string, origem: string, preco: number, total: number}|null,
 *     respostas: number}>,
 *   semResposta: string[]
 * }}
 */
export function resumoDaCotacao(cotacao, propostas, fornecedores) {
  const lojas = porId(fornecedores);
  const linhas = cotacao.itens || [];
  // Se a mesma loja respondeu mais de uma vez, vale a resposta mais nova.
  const porLoja = new Map();
  for (const proposta of propostas || []) {
    if (!vale(proposta) || proposta.cotacao !== cotacao.id) continue;
    const chave = proposta.loja ?? proposta.id;
    const atual = porLoja.get(chave);
    if (!atual || String(proposta.recebidoEm ?? '') >= String(atual.recebidoEm ?? '')) porLoja.set(chave, proposta);
  }

  const prazoParaComparar = (o) => (o.prazoDias === null ? Infinity : o.prazoDias);
  const ofertas = [...porLoja.values()].map((proposta) => {
    const loja = lojas.get(proposta.loja);
    const precos = new Map();
    for (const p of proposta.precos || []) {
      const preco = Number(p.preco);
      if (Number.isInteger(p.indice) && p.indice >= 0 && p.indice < linhas.length && Number.isFinite(preco) && preco > 0) {
        precos.set(p.indice, arredondar(preco));
      }
    }
    const itens = [...precos.entries()].sort((a, b) => a[0] - b[0]).map(([indice, preco]) => ({
      indice, preco, total: vezes(Number(linhas[indice].quantidade) || 0, preco),
    }));
    const totalDosItens = itens.reduce((soma, i) => soma + i.total, 0);
    const frete = Math.max(0, arredondar(Number(proposta.frete) || 0));
    const prazo = Number(proposta.prazoDias);
    const completa = linhas.length > 0 && itens.length === linhas.length;
    return {
      proposta: proposta.id,
      loja: proposta.loja,
      lojaNome: loja?.nome ?? '',
      origem: origemDaOferta(loja, proposta.origemLoja),
      itens,
      cotados: itens.length,
      completa,
      parcial: itens.length > 0 && !completa,
      totalDosItens,
      frete,
      total: totalDosItens + frete,
      prazoDias: proposta.prazoDias === null || proposta.prazoDias === undefined || !Number.isFinite(prazo) ? null : prazo,
      simulado: proposta.simulado === true,
    };
  }).sort((a, b) => Number(b.completa) - Number(a.completa) || a.total - b.total
    || prazoParaComparar(a) - prazoParaComparar(b) || a.lojaNome.localeCompare(b.lojaNome, 'pt-BR'));

  const comPreco = ofertas.filter((o) => o.cotados > 0);
  const completas = comPreco.filter((o) => o.completa);
  const disputam = completas.length > 0 ? completas : comPreco;
  // Menor total; no empate, o menor prazo (proposta sem prazo perde o desempate).
  const menor = disputam.reduce((melhor, o) => (!melhor || o.total < melhor.total
    || (o.total === melhor.total && prazoParaComparar(o) < prazoParaComparar(melhor)) ? o : melhor), null);
  const comPrazo = ofertas.filter((o) => o.prazoDias !== null);
  const menorPrazo = comPrazo.reduce((melhor, o) => (!melhor || o.prazoDias < melhor.prazoDias ? o : melhor), null);

  const porItem = linhas.map((linha, indice) => {
    let melhor = null;
    let respostas = 0;
    for (const oferta of ofertas) {
      const doItem = oferta.itens.find((i) => i.indice === indice);
      if (!doItem) continue;
      respostas += 1;
      if (!melhor || doItem.preco < melhor.preco) {
        melhor = { proposta: oferta.proposta, loja: oferta.loja, lojaNome: oferta.lojaNome, origem: oferta.origem, preco: doItem.preco, total: doItem.total };
      }
    }
    return {
      indice, descricao: linha.descricao ?? '', unidade: linha.unidade ?? '', quantidade: Number(linha.quantidade) || 0,
      menor: melhor, respostas,
    };
  });

  const responderam = new Set(ofertas.map((o) => o.loja));
  return {
    cotacao: cotacao.id,
    numero: cotacao.numero,
    respostas: ofertas.length,
    ofertas,
    menor,
    menorPrazo,
    porItem,
    semResposta: (cotacao.lojas || []).filter((id) => !responderam.has(id)),
  };
}

/**
 * Diz se a cotação foi enviada e continua sem nenhuma proposta há mais de 2 horas.
 * A contagem parte de `enviadaEm`. Cotação pronta (ainda não enviada) não gera o aviso.
 * @param {Cotacao} cotacao
 * @param {Proposta[]} propostas
 * @param {string} agora instante ISO
 * @returns {boolean}
 */
export function cotacaoSemResposta(cotacao, propostas, agora) {
  if (!vale(cotacao) || cotacao.situacao !== 'enviada') return false;
  if ((propostas || []).some((o) => vale(o) && o.cotacao === cotacao.id)) return false;
  const horas = horasEntre(cotacao.enviadaEm, agora);
  return Number.isFinite(horas) && horas > HORAS_SEM_RESPOSTA;
}

/**
 * Cotações enviadas e sem proposta há mais de 2 horas.
 * @param {Cotacao[]} cotacoes
 * @param {Proposta[]} propostas
 * @param {string} agora
 * @returns {Cotacao[]}
 */
export function cotacoesSemResposta(cotacoes, propostas, agora) {
  return (cotacoes || []).filter((cotacao) => cotacaoSemResposta(cotacao, propostas, agora));
}

/**
 * Placar de indicações: para cada pessoa que indicou loja, quantas lojas indicou e quantas
 * cotações as lojas dela ganharam (cotação com compra registrada na loja indicada).
 * @param {{fornecedores: Fornecedor[], compras: Compra[]}} dados
 * @returns {Array<{membro: string, nome: string, lojas: number, cotacoesGanhas: number}>}
 */
export function placarDeIndicacoes(dados) {
  const placar = new Map();
  const donoDaLoja = new Map();
  for (const loja of dados?.fornecedores || []) {
    if (!vale(loja) || loja.origem !== 'indicado' || !loja.indicadoPor) continue;
    donoDaLoja.set(loja.id, loja.indicadoPor);
    const linha = placar.get(loja.indicadoPor) ?? { membro: loja.indicadoPor, nome: loja.indicadoPorNome ?? '', lojas: 0, ganhas: new Set() };
    linha.lojas += 1;
    if (!linha.nome && loja.indicadoPorNome) linha.nome = loja.indicadoPorNome;
    placar.set(loja.indicadoPor, linha);
  }
  for (const compra of dados?.compras || []) {
    if (!vale(compra) || !compra.cotacao || !donoDaLoja.has(compra.loja)) continue;
    placar.get(donoDaLoja.get(compra.loja)).ganhas.add(compra.cotacao);
  }
  return [...placar.values()]
    .map((linha) => ({ membro: linha.membro, nome: linha.nome, lojas: linha.lojas, cotacoesGanhas: linha.ganhas.size }))
    .sort((a, b) => b.cotacoesGanhas - a.cotacoesGanhas || a.nome.localeCompare(b.nome, 'pt-BR'));
}

/**
 * O que quem pediu pode ver: só os itens e o andamento. Sem preço, sem loja, sem alerta.
 * @param {Pedido} pedido
 * @returns {{id: string, itens: Array<{descricao: string, unidade: string, quantidade: number}>,
 *   urgente: boolean, paraQuando: string|null, situacao: string, criadoEm: string|null, fotos?: string[]}}
 */
export function visaoDeQuemPediu(pedido) {
  const visao = {
    id: pedido.id,
    itens: (pedido.itens || []).map((l) => ({ descricao: l.descricao, unidade: l.unidade, quantidade: l.quantidade })),
    urgente: pedido.urgente === true,
    paraQuando: pedido.paraQuando ?? null,
    situacao: pedido.situacao,
    criadoEm: pedido.criadoEm ?? null,
  };
  // As fotos são de quem pediu: aparecem para ele também (só quando há).
  const fotos = fotosDoPedido(pedido.fotos);
  if (fotos.length) visao.fotos = fotos;
  return visao;
}

/**
 * Cancela um pedido que ninguém comprou. Pedido já comprado ou recebido não pode ser cancelado.
 * @param {Pedido} pedido
 * @param {{agora?: string}} [opcoes]
 * @returns {Pedido}
 */
export function cancelarPedido(pedido, opcoes = {}) {
  if (!SITUACOES_EM_ABERTO.includes(pedido.situacao)) throw new Error('só pedido em aberto pode ser cancelado');
  return { ...pedido, situacao: 'cancelado', atualizadoEm: opcoes.agora ?? pedido.atualizadoEm };
}

/**
 * Cotação depois de um pedido cancelado: se não sobra pedido, a cotação é cancelada; se ela ainda
 * está pronta (não foi enviada), as quantidades do pedido cancelado saem da lista; se o que sobrou
 * já foi todo comprado, ela passa a "comprada".
 * @param {Cotacao} cotacao
 * @param {Pedido[]} pedidos todos os pedidos da cotação, já com o cancelado marcado
 * @param {{agora?: string}} [opcoes]
 * @returns {Cotacao}
 */
export function cotacaoSemPedidosCancelados(cotacao, pedidos, opcoes = {}) {
  const ativos = (pedidos || []).filter((p) => vale(p) && (cotacao.pedidos || []).includes(p.id) && p.situacao !== 'cancelado');
  const atualizadoEm = opcoes.agora ?? cotacao.atualizadoEm;
  if (ativos.length === 0) return { ...cotacao, situacao: 'cancelada', atualizadoEm };
  if (!ativos.some((p) => SITUACOES_EM_ABERTO.includes(p.situacao))) {
    return ['comprada', 'cancelada'].includes(cotacao.situacao) ? { ...cotacao } : { ...cotacao, situacao: 'comprada', atualizadoEm };
  }
  if (cotacao.situacao !== 'pronta') return { ...cotacao };
  return { ...cotacao, itens: juntarLinhas(ativos.flatMap((p) => p.itens || [])), atualizadoEm };
}

/**
 * A cotação aceita o registro de uma proposta (a resposta de uma loja, simulada ou digitada à mão)?
 * Só depois de enviada: a cotação pronta ainda não saiu para loja nenhuma, e a comprada ou cancelada já acabou.
 * @param {Cotacao|null|undefined} cotacao
 * @returns {boolean}
 */
export function aceitaProposta(cotacao) {
  return Boolean(cotacao) && cotacao.removido !== true && (cotacao.situacao === 'enviada' || cotacao.situacao === 'respondida');
}

/**
 * Situação da cotação depois que a proposta de uma loja é registrada.
 * Só cotação enviada recebe proposta: a pronta precisa passar antes por enviarCotacao.
 * @param {Cotacao} cotacao
 * @param {{agora?: string}} [opcoes]
 * @returns {Cotacao}
 */
export function cotacaoAposResposta(cotacao, opcoes = {}) {
  if (cotacao.situacao !== 'enviada') return { ...cotacao };
  return { ...cotacao, situacao: 'respondida', atualizadoEm: opcoes.agora ?? cotacao.atualizadoEm };
}

/**
 * "Comprei" em uma cotação. Dá para comprar só parte dos itens ou das quantidades: o que sobra continua em
 * aberto. Passa a "comprado" só o pedido que as compras da cotação cobrem inteiro (o mais antigo recebe
 * primeiro), e a cotação só passa a "comprada" quando não sobra pedido dela em aberto (o resto foi comprado
 * ou cancelado). A compra precisa trazer as linhas (item e quantidade): compra sem linha não cobre pedido.
 * @param {Cotacao} cotacao
 * @param {Pedido[]} pedidos os pedidos da cotação
 * @param {{agora?: string, compras: Compra[]}} opcoes compras: todas as compras já registradas nesta
 *   cotação, com a que acabou de ser feita
 * @returns {{cotacao: Cotacao, pedidos: Pedido[], falta: LinhaDePedido[]}} pedidos: só os que mudaram;
 *   falta: o que ainda não foi comprado dos pedidos que continuam em aberto
 */
export function aposCompra(cotacao, pedidos, opcoes = {}) {
  if (!Array.isArray(opcoes.compras)) throw new Error('aposCompra: faltam as compras da cotação');
  const atualizadoEm = opcoes.agora;
  const ordem = cotacao.pedidos || [];
  const daCotacao = (pedidos || [])
    .filter((p) => vale(p) && ordem.includes(p.id))
    .sort((a, b) => ordem.indexOf(a.id) - ordem.indexOf(b.id))
    .map((p) => ({ ...p, cotacao: cotacao.id }));
  const falta = faltaComprar(daCotacao, opcoes.compras.filter((c) => c?.cotacao === cotacao.id));
  const emAberto = daCotacao.filter((p) => SITUACOES_EM_ABERTO.includes(p.situacao));
  const cobertos = emAberto.filter((p) => falta.get(p.id).length === 0);
  const sobraram = emAberto.filter((p) => falta.get(p.id).length > 0);
  const temComprado = cobertos.length > 0 || daCotacao.some((p) => p.situacao === 'comprado' || p.situacao === 'chegou');
  const fechou = sobraram.length === 0 && temComprado && cotacao.situacao !== 'cancelada';
  return {
    cotacao: fechou ? { ...cotacao, situacao: 'comprada', atualizadoEm: atualizadoEm ?? cotacao.atualizadoEm } : { ...cotacao },
    pedidos: cobertos
      .map((coberto) => (pedidos || []).find((p) => p.id === coberto.id))
      .map((p) => ({ ...p, situacao: 'comprado', atualizadoEm: atualizadoEm ?? p.atualizadoEm })),
    falta: juntarLinhas(sobraram.flatMap((p) => falta.get(p.id))),
  };
}

/**
 * Chegada confirmada: os pedidos comprados da cotação passam a "chegou".
 * @param {Cotacao} cotacao
 * @param {Pedido[]} pedidos
 * @param {{agora?: string}} [opcoes]
 * @returns {Pedido[]} só os que mudaram
 */
export function aposChegada(cotacao, pedidos, opcoes = {}) {
  return (pedidos || [])
    .filter((p) => vale(p) && (cotacao.pedidos || []).includes(p.id) && p.situacao === 'comprado')
    .map((p) => ({ ...p, situacao: 'chegou', atualizadoEm: opcoes.agora ?? p.atualizadoEm }));
}
